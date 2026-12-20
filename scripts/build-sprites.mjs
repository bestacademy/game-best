import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SRC_DIR = 'public/assets/aistudio';
const OUT_DIR = 'public/assets/sprites';
fs.mkdirSync(OUT_DIR, { recursive: true });

// Minimal pure-Node PNG encoder (RGBA8) so we don't depend on extra npm packages
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ -1) >>> 0;
}
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function loadRGBA(filename) {
  const buf = execFileSync('convert', [
    path.join(SRC_DIR, filename),
    '-alpha', 'set',
    '-depth', '8',
    'rgba:-'
  ], { maxBuffer: 64 * 1024 * 1024 });
  return { w: 1536, h: 1024, data: Buffer.from(buf) };
}

// Flood-fill remove neutral light-gray/white baked checkerboard background from opaque RGB sheets
function removeCheckerboard(rgba, w, h, seedStep = 0) {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;

  function isCheckerBg(idx) {
    const p = idx * 4;
    const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
    const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const sat = max - min;
    const lum = (r + g + b) / 3;
    // Baked checkerboards are pure white (~252) and pale neutral gray (~225-242), very low saturation
    return (lum >= 205 && sat <= 20) || (lum >= 235 && sat <= 32);
  }

  function push(x, y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (visited[i]) return;
    if (isCheckerBg(i)) {
      visited[i] = 1;
      queue[tail++] = i;
    }
  }

  // Seed outer borders
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  // Seed internal cell borders to catch gaps surrounded by sprites/flames
  if (seedStep > 0) {
    for (let x = seedStep; x < w; x += seedStep) {
      for (let y = 0; y < h; y++) push(x, y);
    }
    for (let y = 512; y < h; y += 512) {
      for (let x = 0; x < w; x++) push(x, y);
    }
  }
  // Seed small bright pure-gray/white patches enclosed by flames (not monster teeth/claws/eyes)
  // Using flood fill only from outer edges + center seams prevents removing teeth/horns/eyes!

  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    const y = (i / w) | 0;
    rgba[i * 4 + 3] = 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }

  // Soft 1px edge defringe for pixels adjacent to newly cleared transparency (reduces white halo!)
  const alphaCopy = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alphaCopy[i] = rgba[i * 4 + 3];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (alphaCopy[i] === 0) continue;
      const hasZeroN =
        alphaCopy[i - 1] === 0 || alphaCopy[i + 1] === 0 ||
        alphaCopy[i - w] === 0 || alphaCopy[i + w] === 0;
      if (hasZeroN) {
        const p = i * 4;
        const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const lum = (r + g + b) / 3;
        if (lum >= 195 && (max - min) <= 26) {
          rgba[p + 3] = 0;
        } else if (lum >= 165 && (max - min) <= 28) {
          rgba[p + 3] = Math.min(rgba[p + 3], 120);
        }
      }
    }
  }
}

// Clean faint dust alpha on pre-transparent sheets
function cleanAlphaNoise(rgba, w, h) {
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3];
    if (a < 20) {
      rgba[i * 4 + 3] = 0;
    }
  }
}

// Find optimal vertical split x between [approx - margin, approx + margin] minimizing column alpha weight
function findMinColSplit(rgba, w, y0, y1, approx, margin) {
  let bestX = approx;
  let bestScore = Infinity;
  const xStart = Math.max(0, approx - margin);
  const xEnd = Math.min(w - 1, approx + margin);
  for (let x = xStart; x <= xEnd; x++) {
    let score = 0;
    for (let y = y0; y <= y1; y++) {
      score += rgba[(y * w + x) * 4 + 3];
    }
    // tiny tiebreaker toward approx center
    score += Math.abs(x - approx) * 0.5;
    if (score < bestScore) {
      bestScore = score;
      bestX = x;
    }
  }
  return bestX;
}

// Remove tiny isolated floating specks (like stray pebbles or neighbor edge pixels) inside a frame crop
function keepMainContent(src, sw, sh, minComponentPixels = 180) {
  const visited = new Uint8Array(sw * sh);
  const queue = new Int32Array(sw * sh);
  const mask = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const i = y * sw + x;
      if (visited[i] || src[i * 4 + 3] < 24) continue;
      let head = 0, tail = 0;
      visited[i] = 1;
      queue[tail++] = i;
      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % sw, cy = (cur / sw) | 0;
        const nb = [cur - 1, cur + 1, cur - sw, cur + sw];
        if (cx > 0 && !visited[nb[0]] && src[nb[0] * 4 + 3] >= 24) { visited[nb[0]] = 1; queue[tail++] = nb[0]; }
        if (cx < sw - 1 && !visited[nb[1]] && src[nb[1] * 4 + 3] >= 24) { visited[nb[1]] = 1; queue[tail++] = nb[1]; }
        if (cy > 0 && !visited[nb[2]] && src[nb[2] * 4 + 3] >= 24) { visited[nb[2]] = 1; queue[tail++] = nb[2]; }
        if (cy < sh - 1 && !visited[nb[3]] && src[nb[3] * 4 + 3] >= 24) { visited[nb[3]] = 1; queue[tail++] = nb[3]; }
      }
      if (tail >= minComponentPixels) {
        for (let k = 0; k < tail; k++) mask[queue[k]] = 1;
      }
    }
  }
  for (let i = 0; i < sw * sh; i++) {
    if (!mask[i] && src[i * 4 + 3] > 0) src[i * 4 + 3] = 0;
  }
}

function cropFrame(sheet, x0, y0, x1, y1, filterSpecks = 120) {
  const cw = Math.max(1, x1 - x0);
  const ch = Math.max(1, y1 - y0);
  const buf = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const srcOff = ((y0 + y) * sheet.w + x0) * 4;
    sheet.data.copy(buf, y * cw * 4, srcOff, srcOff + cw * 4);
  }
  if (filterSpecks > 0) keepMainContent(buf, cw, ch, filterSpecks);

  // Tight bounding box
  let tx0 = cw, ty0 = ch, tx1 = -1, ty1 = -1;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      if (buf[(y * cw + x) * 4 + 3] > 28) {
        if (x < tx0) tx0 = x;
        if (x > tx1) tx1 = x;
        if (y < ty0) ty0 = y;
        if (y > ty1) ty1 = y;
      }
    }
  }
  if (tx1 < tx0 || ty1 < ty0) {
    return { w: 4, h: 4, data: Buffer.alloc(64), anchorX: 2, anchorY: 2, bodyH: 4 };
  }
  const tw = tx1 - tx0 + 1;
  const th = ty1 - ty0 + 1;
  const out = Buffer.alloc(tw * th * 4);
  for (let y = 0; y < th; y++) {
    const sOff = ((ty0 + y) * cw + tx0) * 4;
    buf.copy(out, y * tw * 4, sOff, sOff + tw * 4);
  }
  return { w: tw, h: th, data: out };
}

// Estimate horizontal body center using opaque non-glow character pixels
// For BEST: maroon/red shirt/pants (r > b + 40 && r > g + 25) or dark brown hair (r<85, g<65, b<65)
// For MONSTER: vibrant green skin (g > r + 20 && g > b + 25)
function computeCharacterAnchor(frame, kind, anchorBottomMode = 'bottom') {
  const { w, h, data } = frame;
  let sumX = 0, count = 0;
  let minBodyY = h, maxBodyY = 0;
  let minBodyX = w, maxBodyX = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const a = data[p + 3];
      if (a < 180) continue;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      let match = false;
      if (kind === 'best') {
        const isMaroon = r > 100 && r > g + 35 && r > b + 25;
        const isHair = r < 90 && g < 70 && b < 70 && (r + g + b) > 35;
        const isSkin = r > 180 && g > 120 && b > 80 && r > b + 30 && g > b;
        match = isMaroon || isHair || isSkin;
      } else if (kind === 'monster') {
        const isGreen = g > 95 && g > r + 18 && g > b + 28;
        match = isGreen;
      } else {
        match = true;
      }
      if (match) {
        sumX += x;
        count++;
        if (y < minBodyY) minBodyY = y;
        if (y > maxBodyY) maxBodyY = y;
        if (x < minBodyX) minBodyX = x;
        if (x > maxBodyX) maxBodyX = x;
      }
    }
  }
  const anchorX = count > 200 ? Math.round(sumX / count) : Math.round(w / 2);
  const bodyH = count > 200 ? Math.max(40, maxBodyY - minBodyY + 1) : h;
  const anchorY = anchorBottomMode === 'bodyBottom' && count > 200 ? maxBodyY : (h - 1);
  return { anchorX, anchorY, bodyH };
}

// Compute nearest-neighbor/bilinear downscale to keep atlases crisp & fast to download
function resizeRGBA(src, sw, sh, dw, dh) {
  const out = Buffer.alloc(dw * dh * 4);
  const xRatio = sw / dw;
  const yRatio = sh / dh;
  for (let y = 0; y < dh; y++) {
    const sy = y * yRatio;
    const y0 = Math.floor(sy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < dw; x++) {
      const sx = x * xRatio;
      const x0 = Math.floor(sx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const fx = sx - x0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      // premultiplied alpha interpolation prevents dark/white fringe halos!
      const a00 = src[i00 + 3], a10 = src[i10 + 3], a01 = src[i01 + 3], a11 = src[i11 + 3];
      const a = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
      const di = (y * dw + x) * 4;
      if (a > 0.5) {
        const r = (src[i00] * a00 * w00 + src[i10] * a10 * w10 + src[i01] * a01 * w01 + src[i11] * a11 * w11) / a;
        const g = (src[i00 + 1] * a00 * w00 + src[i10 + 1] * a10 * w10 + src[i01 + 1] * a01 * w01 + src[i11 + 1] * a11 * w11) / a;
        const b = (src[i00 + 2] * a00 * w00 + src[i10 + 2] * a10 * w10 + src[i01 + 2] * a01 * w01 + src[i11 + 2] * a11 * w11) / a;
        out[di] = Math.round(r);
        out[di + 1] = Math.round(g);
        out[di + 2] = Math.round(b);
        out[di + 3] = Math.round(a);
      }
    }
  }
  return out;
}

// Shelf pack frames into a single sheet PNG
function packFrames(name, frames, maxWidth = 2048, pad = 4) {
  let x = pad, y = pad, rowH = 0;
  let sheetW = 0;
  const placed = [];
  for (const f of frames) {
    if (x + f.w + pad > maxWidth && x > pad) {
      x = pad;
      y += rowH + pad;
      rowH = 0;
    }
    placed.push({ ...f, px: x, py: y });
    x += f.w + pad;
    if (x > sheetW) sheetW = x;
    if (f.h > rowH) rowH = f.h;
  }
  const sheetH = y + rowH + pad;
  const canvas = Buffer.alloc(sheetW * sheetH * 4);
  const meta = [];
  for (const p of placed) {
    for (let r = 0; r < p.h; r++) {
      const sOff = r * p.w * 4;
      const dOff = ((p.py + r) * sheetW + p.px) * 4;
      p.data.copy(canvas, dOff, sOff, sOff + p.w * 4);
    }
    meta.push({
      x: p.px, y: p.py, w: p.w, h: p.h,
      ax: p.ax, ay: p.ay,
    });
  }
  const outPath = path.join(OUT_DIR, `${name}.png`);
  const png = encodePNG(sheetW, sheetH, canvas);
  fs.writeFileSync(outPath, png);
  console.log(`Wrote ${outPath} (${sheetW}x${sheetH}, ${frames.length} frames, ${Math.round(png.length / 1024)}KB)`);
  return { url: `/assets/sprites/${name}.png`, width: sheetW, height: sheetH, frames: meta };
}

// Normalize every frame so the character body height matches TARGET_BODY_H (keeps character size rock-steady!)
function normalizeFrame(raw, kind, targetBodyH, bottomMode = 'bottom') {
  const { anchorX, anchorY, bodyH } = computeCharacterAnchor(raw, kind, bottomMode);
  const scale = targetBodyH / Math.max(40, bodyH);
  const dw = Math.max(4, Math.round(raw.w * scale));
  const dh = Math.max(4, Math.round(raw.h * scale));
  const data = resizeRGBA(raw.data, raw.w, raw.h, dw, dh);
  return {
    w: dw,
    h: dh,
    data,
    ax: Math.round(anchorX * scale),
    ay: Math.round(anchorY * scale),
  };
}

// Extract normalized frame by explicit scale factor (for effects/beams or consistent sheet scaling)
function scaleFrame(raw, scale, kind = 'fx', bottomMode = 'bottom') {
  const { anchorX, anchorY } = computeCharacterAnchor(raw, kind, bottomMode);
  const dw = Math.max(4, Math.round(raw.w * scale));
  const dh = Math.max(4, Math.round(raw.h * scale));
  const data = resizeRGBA(raw.data, raw.w, raw.h, dw, dh);
  return {
    w: dw,
    h: dh,
    data,
    ax: Math.round(anchorX * scale),
    ay: Math.round(anchorY * scale),
  };
}

// Compute consistent scale using median body height across frames of a sheet (prevents crouch/jump from shrinking/growing!)
function normalizeSheetByMedian(rawFrames, kind, targetBodyH, bottomMode = 'bottom', forceFullBottom = false) {
  const infos = rawFrames.map(f => computeCharacterAnchor(f, kind, bottomMode));
  const heights = infos.map(i => i.bodyH).sort((a, b) => a - b);
  const medH = heights[Math.floor(heights.length / 2)] || 300;
  const scale = targetBodyH / medH;
  return rawFrames.map((f, idx) => {
    const info = infos[idx];
    const dw = Math.max(4, Math.round(f.w * scale));
    const dh = Math.max(4, Math.round(f.h * scale));
    const data = resizeRGBA(f.data, f.w, f.h, dw, dh);
    const ayPx = forceFullBottom ? (f.h - 1) : info.anchorY;
    return {
      w: dw,
      h: dh,
      data,
      ax: Math.round(info.anchorX * scale),
      ay: Math.round(ayPx * scale),
    };
  });
}

function sliceUniformGrid(sheet, rows, cols, yRanges = null, smartSplit = true, speckMin = 120) {
  const frames = [];
  for (let r = 0; r < rows; r++) {
    const y0 = yRanges ? yRanges[r][0] : Math.floor((r * sheet.h) / rows);
    const y1 = yRanges ? yRanges[r][1] : Math.floor(((r + 1) * sheet.h) / rows);
    const splits = [0];
    for (let c = 1; c < cols; c++) {
      const approx = Math.round((c * sheet.w) / cols);
      splits.push(smartSplit ? findMinColSplit(sheet.data, sheet.w, y0, y1 - 1, approx, 28) : approx);
    }
    splits.push(sheet.w);
    for (let c = 0; c < cols; c++) {
      frames.push(cropFrame(sheet, splits[c], y0, splits[c + 1], y1, speckMin));
    }
  }
  return frames;
}

const BEST_H = 188;    // Standardized visual height of BEST on-canvas
const MONSTER_H = 216; // Slightly larger imposing BOSS height

const atlas = { best: {}, monster: {}, fx: {} };

// ---------- 1. BEST WALK (2x4 = 8 frames) ----------
console.log('\nProcessing BEST...');
const bestJalanSheet = loadRGBA('best_jalan_ce4bbf3d.png');
cleanAlphaNoise(bestJalanSheet.data, bestJalanSheet.w, bestJalanSheet.h);
const bestWalkRaw = sliceUniformGrid(bestJalanSheet, 2, 4, [[0, 505], [505, 1024]], true, 200);
const bestWalkNorm = normalizeSheetByMedian(bestWalkRaw, 'best', BEST_H, 'bodyBottom', false);
atlas.best.walk = packFrames('best_walk', bestWalkNorm);

// ---------- 2. BEST JUMP (2x4 = 8 frames) ----------
const bestLompatSheet = loadRGBA('best_lompat_746f5d7a.png');
cleanAlphaNoise(bestLompatSheet.data, bestLompatSheet.w, bestLompatSheet.h);
const bestJumpRaw = sliceUniformGrid(bestLompatSheet, 2, 4, [[0, 512], [512, 1024]], true, 350);
// For jump, use bodyBottom so jumping sprite feet match floor at take-off/land
const bestJumpNorm = normalizeSheetByMedian(bestJumpRaw, 'best', BEST_H, 'bodyBottom', false);
atlas.best.jump = packFrames('best_jump', bestJumpNorm);

// ---------- 3. BEST LOW KICK (3x5, take 12 non-empty frames) ----------
const bestLowSheet = loadRGBA('best_serang_bawah_23f08845.png');
cleanAlphaNoise(bestLowSheet.data, bestLowSheet.w, bestLowSheet.h);
const bestLowAll = sliceUniformGrid(bestLowSheet, 3, 5, [[0, 348], [348, 692], [692, 1024]], true, 160);
const bestLowRaw = bestLowAll.slice(0, 12);
const bestLowNorm = normalizeSheetByMedian(bestLowRaw, 'best', BEST_H, 'bodyBottom', false);
atlas.best.lowKick = packFrames('best_lowkick', bestLowNorm);

// ---------- 4. BEST DEFEND / SHIELD (3x5 = 15 frames) ----------
const bestDefSheet = loadRGBA('best_menahan_serangan_e7ac20ca.png');
cleanAlphaNoise(bestDefSheet.data, bestDefSheet.w, bestDefSheet.h);
const bestDefRaw = sliceUniformGrid(bestDefSheet, 3, 5, [[0, 350], [350, 686], [686, 1024]], true, 80);
// Normalize by frame 0's body height so shield aura doesn't throw off scale!
const bestDefRefH = computeCharacterAnchor(bestDefRaw[0], 'best', 'bodyBottom').bodyH;
const bestDefScale = BEST_H / bestDefRefH;
const bestDefNorm = bestDefRaw.map(f => scaleFrame(f, bestDefScale, 'best', 'bodyBottom'));
atlas.best.defend = packFrames('best_defend', bestDefNorm);

// ---------- 5. BEST ATTACK / FIRE (from best_nyerang_56fd13f7.png) ----------
const bestAtkSheet = loadRGBA('best_nyerang_56fd13f7.png');
cleanAlphaNoise(bestAtkSheet.data, bestAtkSheet.w, bestAtkSheet.h);
// Row 0: 5 crisp charge frames
const atkRow0 = sliceUniformGrid(bestAtkSheet, 1, 5, [[20, 370]], true, 100);
// Row 1: exact manual clean windows from inspection: pose0 [0..308], pose1 [308..572], beam [572..985], releasePose [985..1285], recovery [1285..1536]
const atkRefH = computeCharacterAnchor(atkRow0[0], 'best', 'bodyBottom').bodyH;
const atkScale = BEST_H / atkRefH;
const atkR1_0 = cropFrame(bestAtkSheet, 0, 385, 308, 705, 100);
const atkR1_1 = cropFrame(bestAtkSheet, 308, 385, 576, 705, 100);
const atkR1_rel = cropFrame(bestAtkSheet, 1052, 385, 1280, 705, 100);
const atkR1_rec = cropFrame(bestAtkSheet, 1282, 385, 1536, 705, 100);
const bestAtkNorm = [...atkRow0, atkR1_0, atkR1_1, atkR1_rel, atkR1_rec].map(f => scaleFrame(f, atkScale, 'best', 'bodyBottom'));
atlas.best.attack = packFrames('best_attack', bestAtkNorm);

// ---------- 6. BEST SPECIAL / JURUS (from best_jurus_5f907429.png) ----------
const bestJurusSheet = loadRGBA('best_jurus_5f907429.png');
cleanAlphaNoise(bestJurusSheet.data, bestJurusSheet.w, bestJurusSheet.h);
const jurRow0 = sliceUniformGrid(bestJurusSheet, 1, 5, [[10, 355]], true, 100);
const jurRefH = computeCharacterAnchor(jurRow0[0], 'best', 'bodyBottom').bodyH;
const jurScale = BEST_H / jurRefH;
const jurR1_0 = cropFrame(bestJurusSheet, 0, 360, 290, 670, 100);
const jurR1_1 = cropFrame(bestJurusSheet, 290, 360, 560, 670, 100);
const jurR1_rel = cropFrame(bestJurusSheet, 1052, 360, 1285, 670, 100);
const jurR1_rec = cropFrame(bestJurusSheet, 1285, 360, 1536, 670, 100);
const bestJurusNorm = [...jurRow0, jurR1_0, jurR1_1, jurR1_rel, jurR1_rec].map(f => scaleFrame(f, jurScale, 'best', 'bodyBottom'));
atlas.best.special = packFrames('best_special', bestJurusNorm);

// ---------- 7. BLUE BEAM & EXPLOSION FX (from best_jurus_5f907429.png row 2 + row 1 beam!) ----------
const beamRaw = cropFrame(bestJurusSheet, 540, 365, 995, 665, 80);
// Keep only blue/cyan/white energy pixels in beam segment (drop any sliver of maroon/skin/hair)
for (let i = 0; i < beamRaw.w * beamRaw.h; i++) {
  const p = i * 4;
  if (beamRaw.data[p + 3] === 0) continue;
  const r = beamRaw.data[p], g = beamRaw.data[p + 1], b = beamRaw.data[p + 2];
  if (r > b + 12 || (r < 90 && g < 90 && b < 90)) {
    beamRaw.data[p + 3] = 0;
  }
}
const fxFrames = [
  cropFrame(bestJurusSheet, 0, 672, 310, 1006, 60),    // 0: energy burst
  cropFrame(bestJurusSheet, 318, 672, 622, 1006, 60),  // 1: swirl ring
  cropFrame(bestJurusSheet, 628, 672, 952, 1006, 60),  // 2: projectile bolt
  cropFrame(bestJurusSheet, 958, 672, 1212, 1006, 60), // 3: impact wave
  cropFrame(bestJurusSheet, 1218, 672, 1536, 1006, 60),// 4: ground eruption
  beamRaw,                                             // 5: wide beam segment
];
const fxNorm = fxFrames.map((f, i) => {
  const s = i === 5 ? 0.56 : 0.48;
  const dw = Math.max(8, Math.round(f.w * s));
  const dh = Math.max(8, Math.round(f.h * s));
  return { w: dw, h: dh, data: resizeRGBA(f.data, f.w, f.h, dw, dh), ax: Math.round(dw / 2), ay: Math.round(dh / 2) };
});
atlas.fx.blue = packFrames('fx_blue', fxNorm);

// ---------- 8. MONSTER WALK (2x3, strip checkerboard!) ----------
console.log('\nProcessing MONSTER...');
const monWalkSheet = loadRGBA('monster_jalan_b24183cb.png');
removeCheckerboard(monWalkSheet.data, monWalkSheet.w, monWalkSheet.h, 512);
const monWalkRaw = sliceUniformGrid(monWalkSheet, 2, 3, [[0, 512], [512, 1024]], true, 300);
const monWalkNorm = normalizeSheetByMedian(monWalkRaw, 'monster', MONSTER_H, 'bodyBottom', false);
atlas.monster.walk = packFrames('monster_walk', monWalkNorm);

// ---------- 9. MONSTER JUMP (2x3, pre-transparent) ----------
const monJumpSheet = loadRGBA('monster_lompat_92c71c39.png');
cleanAlphaNoise(monJumpSheet.data, monJumpSheet.w, monJumpSheet.h);
const monJumpRaw = sliceUniformGrid(monJumpSheet, 2, 3, [[0, 512], [512, 1024]], true, 250);
const monRefH = computeCharacterAnchor(monWalkRaw[0], 'monster', 'bodyBottom').bodyH;
const monJumpRef = computeCharacterAnchor(monJumpRaw[0], 'monster', 'bodyBottom').bodyH;
const monJumpNorm = normalizeSheetByMedian(monJumpRaw, 'monster', MONSTER_H * 0.96, 'bodyBottom', false);
atlas.monster.jump = packFrames('monster_jump', monJumpNorm);

// ---------- 10. MONSTER LOW SLAM (2x3, pre-transparent) ----------
const monLowSheet = loadRGBA('monster_serangan_bawah_79d7a777.png');
cleanAlphaNoise(monLowSheet.data, monLowSheet.w, monLowSheet.h);
const monLowRaw = sliceUniformGrid(monLowSheet, 2, 3, [[0, 512], [512, 1024]], true, 200);
const monLowRefH = computeCharacterAnchor(monLowRaw[0], 'monster', 'bodyBottom').bodyH;
const monLowScale = MONSTER_H / monLowRefH;
const monLowNorm = monLowRaw.map(f => scaleFrame(f, monLowScale, 'monster', 'bodyBottom'));
atlas.monster.low = packFrames('monster_low', monLowNorm);

// ---------- 11. MONSTER FIRE CLAW ATTACK (2x3, strip checkerboard!) ----------
const monAtkSheet = loadRGBA('monster_nyerang_a83bdb79.png');
removeCheckerboard(monAtkSheet.data, monAtkSheet.w, monAtkSheet.h, 512);
const monAtkRaw = sliceUniformGrid(monAtkSheet, 2, 3, [[0, 504], [504, 1024]], true, 200);
const monAtkRefH = computeCharacterAnchor(monAtkRaw[0], 'monster', 'bodyBottom').bodyH;
const monAtkScale = MONSTER_H / monAtkRefH;
const monAtkNorm = monAtkRaw.map(f => scaleFrame(f, monAtkScale, 'monster', 'bodyBottom'));
atlas.monster.attack = packFrames('monster_attack', monAtkNorm);

// ---------- 12. MONSTER DEFEND SHIELD (2x3, pre-transparent) ----------
const monDefSheet = loadRGBA('monster_menahan_serangan_9a8d9348.png');
cleanAlphaNoise(monDefSheet.data, monDefSheet.w, monDefSheet.h);
const monDefRaw = sliceUniformGrid(monDefSheet, 2, 3, [[0, 502], [502, 1024]], true, 200);
const monDefRefH = computeCharacterAnchor(monDefRaw[0], 'monster', 'bodyBottom').bodyH;
const monDefScale = MONSTER_H / monDefRefH;
const monDefNorm = monDefRaw.map(f => scaleFrame(f, monDefScale, 'monster', 'bodyBottom'));
atlas.monster.defend = packFrames('monster_defend', monDefNorm);

// ---------- 13. MONSTER SPECIAL FIRE ERUPTION (2x3, strip checkerboard!) ----------
const monJurusSheet = loadRGBA('moster_jurus_37dc315a.png');
removeCheckerboard(monJurusSheet.data, monJurusSheet.w, monJurusSheet.h, 512);
const monJurusRaw = sliceUniformGrid(monJurusSheet, 2, 3, [[0, 446], [446, 1024]], true, 160);
const monJurRefH = computeCharacterAnchor(monJurusRaw[0], 'monster', 'bodyBottom').bodyH;
const monJurScale = MONSTER_H / monJurRefH;
const monJurusNorm = monJurusRaw.map(f => scaleFrame(f, monJurScale, 'monster', 'bodyBottom'));
atlas.monster.special = packFrames('monster_special', monJurusNorm);

// ---------- Generate TypeScript Atlas Module ----------
const ts = `// Auto-generated by scripts/build-sprites.mjs — normalized transparent sprite sheets.
export interface SpriteFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  ax: number;
  ay: number;
}

export interface SpriteSheetMeta {
  url: string;
  width: number;
  height: number;
  frames: SpriteFrame[];
}

export const SPRITE_ATLAS = ${JSON.stringify(atlas, null, 2)} as const;

export type BestAnimKey = keyof typeof SPRITE_ATLAS.best;
export type MonsterAnimKey = keyof typeof SPRITE_ATLAS.monster;
`;
fs.mkdirSync('src/game', { recursive: true });
fs.writeFileSync('src/game/spriteAtlas.ts', ts);
console.log('\nWrote src/game/spriteAtlas.ts successfully!');
