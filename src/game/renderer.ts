import { SPRITE_ATLAS, SpriteFrame, SpriteSheetMeta } from './spriteAtlas';
import {
  BEST_ATTACKS,
  Fighter,
  GameSnapshot,
  GROUND_Y,
  MONSTER_ATTACKS,
  Projectile,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './types';

interface LoadedSheet {
  meta: SpriteSheetMeta;
  img: HTMLImageElement;
  ready: boolean;
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  phase: number;
}

export class ArenaRenderer {
  private bestSheets: Record<keyof typeof SPRITE_ATLAS.best, LoadedSheet>;
  private monsterSheets: Record<keyof typeof SPRITE_ATLAS.monster, LoadedSheet>;
  private fxBlue: LoadedSheet;
  private embers: Ember[] = [];
  private loadedCount = 0;
  private totalCount = 0;
  public onLoadProgress?: (loaded: number, total: number) => void;

  // Offscreen cached arena sky/backdrop layers & radial glow sprite for super-smooth 60 FPS mobile performance
  private skyCanvas: HTMLCanvasElement | null = null;
  private lanternGlow: HTMLCanvasElement | null = null;
  private vignetteCache: { w: number; h: number; normal: CanvasGradient; low: CanvasGradient } | null = null;

  constructor() {
    const load = (meta: SpriteSheetMeta): LoadedSheet => {
      this.totalCount++;
      const img = new Image();
      const entry: LoadedSheet = { meta, img, ready: false };
      img.onload = () => {
        entry.ready = true;
        this.loadedCount++;
        this.onLoadProgress?.(this.loadedCount, this.totalCount);
      };
      img.src = meta.url;
      return entry;
    };

    this.bestSheets = {
      walk: load(SPRITE_ATLAS.best.walk),
      jump: load(SPRITE_ATLAS.best.jump),
      lowKick: load(SPRITE_ATLAS.best.lowKick),
      defend: load(SPRITE_ATLAS.best.defend),
      attack: load(SPRITE_ATLAS.best.attack),
      special: load(SPRITE_ATLAS.best.special),
      ko: load(SPRITE_ATLAS.best.ko),
    };

    this.monsterSheets = {
      walk: load(SPRITE_ATLAS.monster.walk),
      jump: load(SPRITE_ATLAS.monster.jump),
      low: load(SPRITE_ATLAS.monster.low),
      attack: load(SPRITE_ATLAS.monster.attack),
      defend: load(SPRITE_ATLAS.monster.defend),
      special: load(SPRITE_ATLAS.monster.special),
      ko: load(SPRITE_ATLAS.monster.ko),
    };

    this.fxBlue = load(SPRITE_ATLAS.fx.blue);

    // Pre-allocate ambient drifting embers (zero GC!)
    for (let i = 0; i < 36; i++) {
      this.embers.push({
        x: Math.random() * WORLD_WIDTH,
        y: Math.random() * (GROUND_Y + 40),
        vx: -14 - Math.random() * 22,
        vy: -12 - Math.random() * 28,
        r: 1.5 + Math.random() * 2.8,
        a: 0.25 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.buildBackdropCache();
    this.buildLanternGlowCache();
  }

  private buildLanternGlowCache() {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const gctx = c.getContext('2d');
    if (!gctx) return;
    const g = gctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, 'rgba(255, 200, 95, 0.56)');
    g.addColorStop(1, 'rgba(255, 110, 30, 0)');
    gctx.fillStyle = g;
    gctx.beginPath();
    gctx.arc(64, 64, 60, 0, Math.PI * 2);
    gctx.fill();
    this.lanternGlow = c;
  }

  public isReady(): boolean {
    return this.loadedCount >= this.totalCount;
  }

  private buildBackdropCache() {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = WORLD_WIDTH + 200;
    c.height = WORLD_HEIGHT;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const w = c.width;
    const h = c.height;

    // 1. Dramatic golden-dusk arcade fighting sky
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, '#161124');
    sky.addColorStop(0.28, '#36192e');
    sky.addColorStop(0.55, '#8c2d25');
    sky.addColorStop(0.78, '#d96926');
    sky.addColorStop(1, '#f4b860');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, GROUND_Y);

    // Low blazing sunset sun behind mountains
    const sunX = w * 0.5;
    const sunY = GROUND_Y - 255;
    const sunHalo = ctx.createRadialGradient(sunX, sunY, 20, sunX, sunY, 340);
    sunHalo.addColorStop(0, 'rgba(255, 246, 204, 0.98)');
    sunHalo.addColorStop(0.24, 'rgba(255, 198, 98, 0.78)');
    sunHalo.addColorStop(0.55, 'rgba(235, 95, 38, 0.30)');
    sunHalo.addColorStop(1, 'rgba(235, 95, 38, 0)');
    ctx.fillStyle = sunHalo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 340, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff5cf';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 82, 0, Math.PI * 2);
    ctx.fill();

    // Stylized dusk cloud streaks
    ctx.fillStyle = 'rgba(255, 185, 120, 0.16)';
    for (let i = 0; i < 9; i++) {
      const cx = (i * 195 + 60) % w;
      const cy = 90 + (i % 4) * 52;
      ctx.beginPath();
      ctx.roundRect(cx, cy, 170 + (i % 3) * 65, 12 + (i % 2) * 8, 8);
      ctx.fill();
    }

    // Distant jagged mountains
    ctx.fillStyle = '#2d1828';
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(0, 390);
    ctx.lineTo(140, 295);
    ctx.lineTo(290, 365);
    ctx.lineTo(440, 260);
    ctx.lineTo(610, 345);
    ctx.lineTo(760, 278);
    ctx.lineTo(930, 342);
    ctx.lineTo(1090, 245);
    ctx.lineTo(1260, 338);
    ctx.lineTo(w, 290);
    ctx.lineTo(w, GROUND_Y);
    ctx.closePath();
    ctx.fill();

    // Mid-distance martial arts temple/pagoda silhouette on left & right
    const drawPagoda = (px: number, py: number, scale: number) => {
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(scale, scale);
      ctx.fillStyle = '#1f101a';
      ctx.fillRect(-52, -70, 104, 70);
      for (let tier = 0; tier < 3; tier++) {
        const ty = -70 - tier * 42;
        const rw = 88 - tier * 18;
        ctx.beginPath();
        ctx.moveTo(-rw, ty + 6);
        ctx.quadraticCurveTo(0, ty - 26, rw, ty + 6);
        ctx.lineTo(rw - 14, ty + 14);
        ctx.lineTo(-rw + 14, ty + 14);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(-rw * 0.56, ty - 30, rw * 1.12, 34);
      }
      // Spire
      ctx.fillRect(-3, -230, 6, 48);
      // Warm lit window slits
      ctx.fillStyle = 'rgba(255, 198, 92, 0.72)';
      ctx.fillRect(-16, -42, 32, 24);
      ctx.fillRect(-12, -88, 24, 16);
      ctx.restore();
    };
    drawPagoda(220, 442, 0.92);
    drawPagoda(w - 220, 442, 0.92);

    // Closer warm misty mountain ridge
    const ridgeGrad = ctx.createLinearGradient(0, 380, 0, GROUND_Y);
    ridgeGrad.addColorStop(0, '#3a1a22');
    ridgeGrad.addColorStop(1, '#211015');
    ctx.fillStyle = ridgeGrad;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(0, 435);
    ctx.lineTo(240, 412);
    ctx.lineTo(480, 448);
    ctx.lineTo(740, 402);
    ctx.lineTo(1000, 442);
    ctx.lineTo(1240, 410);
    ctx.lineTo(w, 432);
    ctx.lineTo(w, GROUND_Y);
    ctx.closePath();
    ctx.fill();

    // Warm horizon glow band separating arena wall from sky
    const hGlow = ctx.createLinearGradient(0, GROUND_Y - 120, 0, GROUND_Y);
    hGlow.addColorStop(0, 'rgba(249, 152, 65, 0)');
    hGlow.addColorStop(1, 'rgba(249, 152, 65, 0.28)');
    ctx.fillStyle = hGlow;
    ctx.fillRect(0, GROUND_Y - 120, w, 120);

    // Stone courtyard balustrade wall
    const wallTop = GROUND_Y - 82;
    ctx.fillStyle = '#2d1c19';
    ctx.fillRect(0, wallTop, w, 82);
    // Wall coping stones
    ctx.fillStyle = '#4e332b';
    ctx.fillRect(0, wallTop - 8, w, 10);
    ctx.fillStyle = '#6c483c';
    ctx.fillRect(0, wallTop - 8, w, 3);
    // Balustrade carved panels
    ctx.fillStyle = '#231512';
    for (let x = 24; x < w - 24; x += 96) {
      ctx.fillRect(x, wallTop + 14, 68, 52);
      ctx.strokeStyle = 'rgba(214, 158, 92, 0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 6, wallTop + 20, 56, 40);
    }

    // Fighting stage floor (rich sandstone courtyard slabs with crisp perspective lines!)
    const floorGrad = ctx.createLinearGradient(0, GROUND_Y - 40, 0, h);
    floorGrad.addColorStop(0, '#5a3a2c');
    floorGrad.addColorStop(0.28, '#462b21');
    floorGrad.addColorStop(0.65, '#2b1814');
    floorGrad.addColorStop(1, '#190d0b');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, GROUND_Y - 40, w, h - (GROUND_Y - 40));

    // Bright ground edge highlight so fighters' feet pop cleanly!
    const edgeLight = ctx.createLinearGradient(0, GROUND_Y - 44, 0, GROUND_Y + 46);
    edgeLight.addColorStop(0, 'rgba(255, 198, 122, 0.25)');
    edgeLight.addColorStop(0.5, 'rgba(255, 198, 122, 0.08)');
    edgeLight.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = edgeLight;
    ctx.fillRect(0, GROUND_Y - 44, w, 90);

    // Perspective stone slab lines radiating from arena center vanishing point
    const vpX = w * 0.5;
    const vpY = GROUND_Y - 260;
    ctx.strokeStyle = 'rgba(18, 8, 6, 0.55)';
    ctx.lineWidth = 2.5;
    for (let i = -9; i <= 9; i++) {
      const bx = vpX + i * 165;
      ctx.beginPath();
      ctx.moveTo(vpX + i * 44, GROUND_Y - 40);
      ctx.lineTo(bx, h);
      ctx.stroke();
    }
    // Horizontal stone slab seams
    const rows = [GROUND_Y - 22, GROUND_Y + 12, GROUND_Y + 52, GROUND_Y + 98];
    for (const ry of rows) {
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(w, ry);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 200, 140, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, ry + 2);
      ctx.lineTo(w, ry + 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(18, 8, 6, 0.55)';
      ctx.lineWidth = 2.5;
    }

    // Center fighting ring circle emblem painted subtly onto the stone floor
    ctx.save();
    ctx.translate(vpX, GROUND_Y + 8);
    ctx.scale(1, 0.22);
    ctx.strokeStyle = 'rgba(245, 178, 72, 0.24)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 260, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 232, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    this.skyCanvas = c;
  }

  public render(ctx: CanvasRenderingContext2D, canvasW: number, canvasH: number, snap: GameSnapshot) {
    ctx.save();
    // Fill black letterbox base (viewport cover scale fills whole screen smoothly)
    ctx.fillStyle = '#140c0a';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Cover scaling keeping full fighting ground & head height cleanly framed in landscape!
    const scaleX = canvasW / WORLD_WIDTH;
    const scaleY = canvasH / WORLD_HEIGHT;
    const baseScale = Math.max(scaleX, scaleY * 0.92);
    const drawScale = Math.min(scaleX, scaleY) * 1.0;
    // Choose a balanced cover/fit hybrid so neither fighters nor edge controls ever clip on phones or wide desktops
    const aspect = canvasW / Math.max(1, canvasH);
    const useScale = aspect > 1.9 ? baseScale * 0.9 : Math.max(drawScale, Math.min(scaleX, scaleY * 1.08));

    // Apply decaying trauma^2 camera shake
    const shakeAmt = snap.shakeTrauma * snap.shakeTrauma * 18;
    const shakeX = shakeAmt > 0.2 ? (Math.sin(snap.ambientTime * 97) * shakeAmt) : 0;
    const shakeY = shakeAmt > 0.2 ? (Math.cos(snap.ambientTime * 83) * shakeAmt * 0.72) : 0;

    // Transform into virtual 1280x720 world space centered on cameraX
    ctx.translate(canvasW / 2 + shakeX, canvasH * 0.53 + shakeY);
    ctx.scale(useScale * snap.cameraZoom, useScale * snap.cameraZoom);
    ctx.translate(-snap.cameraX, -WORLD_HEIGHT * 0.53);

    // 1. Cached Sunset Dojo Courtyard backdrop with subtle parallax shift
    if (this.skyCanvas) {
      const parallaxOffset = (snap.cameraX - WORLD_WIDTH / 2) * 0.28;
      ctx.drawImage(this.skyCanvas, -100 + parallaxOffset, 0);
    }

    // 2. Dynamic foreground dojo pillars, swaying banners & glowing lanterns
    this.drawDynamicDojoProps(ctx, snap.ambientTime);

    // 3. Ambient floating sunset embers
    this.drawAmbientEmbers(ctx, snap.ambientTime);

    // 4. Special floor shockwave / aura lighting under fighters
    this.drawFloorAuras(ctx, snap);

    // 5. Ground contact shadows (scale/soften smoothly with jump height!)
    this.drawShadow(ctx, snap.best);
    this.drawShadow(ctx, snap.monster);

    // 6. Draw fighters (draw non-attacking fighter first so active attack overlaps cleanly!)
    const bestAttacking =
      snap.best.state === 'attack' ||
      snap.best.state === 'low_attack' ||
      snap.best.state === 'fire_attack' ||
      snap.best.state === 'special';
    if (bestAttacking) {
      this.drawMonster(ctx, snap.monster, snap.ambientTime);
      this.drawBest(ctx, snap.best, snap.ambientTime);
    } else {
      this.drawBest(ctx, snap.best, snap.ambientTime);
      this.drawMonster(ctx, snap.monster, snap.ambientTime);
    }

    // 7. Draw active projectiles & electric-blue Kamehameha beam
    for (let i = 0; i < snap.projectiles.length; i++) {
      const p = snap.projectiles[i];
      if (!p.active) continue;
      if (p.kind === 'fireball') this.drawFireball(ctx, p, snap.ambientTime);
      else this.drawBeam(ctx, p, snap.ambientTime);
    }

    // 8. Pooled hit sparks, dust puffs, flames, shockwave rings
    this.drawParticles(ctx, snap);

    // 9. Floating combat callouts (HIT!, BLOK!, API!, COMBO!)
    this.drawFloatingTexts(ctx, snap);

    // 10. Subtle warm-dark vignette + low-HP crimson edge warning
    ctx.restore();
    this.drawScreenVignette(ctx, canvasW, canvasH, snap);
  }

  private drawDynamicDojoProps(ctx: CanvasRenderingContext2D, t: number) {
    const pillarXs = [82, 370, 910, 1198];
    const wallTop = GROUND_Y - 82;

    for (let i = 0; i < pillarXs.length; i++) {
      const px = pillarXs[i];
      const isOuter = i === 0 || i === 3;
      const pw = isOuter ? 38 : 26;
      const ph = isOuter ? 320 : 196;
      const py = wallTop - ph + 12;

      // Vermilion lacquer pillar
      const grad = ctx.createLinearGradient(px - pw / 2, 0, px + pw / 2, 0);
      grad.addColorStop(0, '#3a0e0d');
      grad.addColorStop(0.35, '#8f2419');
      grad.addColorStop(0.65, '#681912');
      grad.addColorStop(1, '#260808');
      ctx.fillStyle = grad;
      ctx.fillRect(px - pw / 2, py, pw, ph);

      // Gold collar bands
      ctx.fillStyle = '#c88b33';
      ctx.fillRect(px - pw / 2 - 2, py + 12, pw + 4, 6);
      ctx.fillRect(px - pw / 2 - 2, wallTop - 16, pw + 4, 8);

      // Swaying glowing paper lantern (uses cached glow image!)
      const sway = Math.sin(t * 1.9 + i * 1.7) * 5;
      const lx = px + (i % 2 === 0 ? 22 : -22) + sway;
      const ly = py + (isOuter ? 64 : 42);
      if (this.lanternGlow) {
        ctx.drawImage(this.lanternGlow, lx - 58, ly - 58, 116, 116);
      }
      // Cord
      ctx.strokeStyle = '#1b0f0c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, py + 18);
      ctx.lineTo(lx, ly - 16);
      ctx.stroke();
      // Lantern body
      ctx.fillStyle = '#e04f26';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 12, 16, sway * 0.02, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd67d';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 7, 10, sway * 0.02, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#20100c';
      ctx.fillRect(lx - 6, ly - 17, 12, 3);
      ctx.fillRect(lx - 6, ly + 14, 12, 3);

      // Outer crimson dojo banners gently rippling
      if (isOuter) {
        const bx = i === 0 ? px + 26 : px - 58;
        const ripple = Math.sin(t * 2.8 + i) * 7;
        ctx.fillStyle = '#7c1816';
        ctx.beginPath();
        ctx.moveTo(bx, py + 24);
        ctx.lineTo(bx + 32, py + 24);
        ctx.lineTo(bx + 32 + ripple, py + 150);
        ctx.lineTo(bx + 16 + ripple * 0.85, py + 132);
        ctx.lineTo(bx + ripple, py + 150);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#e5a94c';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  private drawAmbientEmbers(ctx: CanvasRenderingContext2D, t: number) {
    ctx.save();
    for (let i = 0; i < this.embers.length; i++) {
      const e = this.embers[i];
      const ex = ((e.x + e.vx * t) % WORLD_WIDTH + WORLD_WIDTH) % WORLD_WIDTH;
      const ey = ((e.y + e.vy * t) % (GROUND_Y + 30) + (GROUND_Y + 30)) % (GROUND_Y + 30);
      const pulse = 0.65 + 0.35 * Math.sin(t * 3.4 + e.phase);
      ctx.globalAlpha = e.a * pulse;
      ctx.fillStyle = i % 3 === 0 ? '#fef08a' : '#fb923c';
      ctx.beginPath();
      ctx.arc(ex, ey, e.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFloorAuras(ctx: CanvasRenderingContext2D, snap: GameSnapshot) {
    if (snap.best.state === 'special') {
      const a = 0.45 + 0.25 * Math.sin(snap.ambientTime * 28);
      const g = ctx.createRadialGradient(snap.best.x, GROUND_Y - 6, 10, snap.best.x, GROUND_Y - 6, 150);
      g.addColorStop(0, `rgba(56, 189, 248, ${a})`);
      g.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(snap.best.x, GROUND_Y - 6, 150, 42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (snap.monster.state === 'special') {
      // Visible telegraph glow ring on floor while Monster winds up fire eruption!
      const prog = Math.min(1, snap.monster.stateTime / MONSTER_ATTACKS.special.windupEnd);
      const g = ctx.createRadialGradient(snap.monster.x, GROUND_Y - 4, 14, snap.monster.x, GROUND_Y - 4, 185);
      g.addColorStop(0, `rgba(239, 68, 68, ${0.28 + prog * 0.42})`);
      g.addColorStop(0.65, `rgba(251, 146, 60, ${0.18 + prog * 0.26})`);
      g.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(snap.monster.x, GROUND_Y - 4, 185, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      if (prog < 1) {
        ctx.strokeStyle = `rgba(253, 224, 71, ${0.4 + prog * 0.5})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(snap.monster.x, GROUND_Y - 4, 60 + prog * 120, 14 + prog * 28, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  private drawShadow(ctx: CanvasRenderingContext2D, f: Fighter) {
    const heightFactor = Math.max(0.32, 1 - Math.abs(f.y) / 360);
    const rx = (f.id === 'monster' ? 84 : 58) * heightFactor;
    const ry = 14 * heightFactor;
    ctx.save();
    ctx.fillStyle = `rgba(10, 4, 4, ${0.52 * heightFactor})`;
    ctx.beginPath();
    ctx.ellipse(f.x, GROUND_Y + 4, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawSprite(
    ctx: CanvasRenderingContext2D,
    sheet: LoadedSheet,
    frameIdx: number,
    f: Fighter,
    extraScale = 1,
    tiltRad = 0,
    yOffset = 0,
    alpha = 1
  ) {
    if (!sheet.ready) return;
    const clampedIdx = Math.max(0, Math.min(sheet.meta.frames.length - 1, frameIdx));
    const fr: SpriteFrame = sheet.meta.frames[clampedIdx];

    ctx.save();
    ctx.globalAlpha = alpha;
    // Anchor directly at character's planted foot center
    ctx.translate(f.x, GROUND_Y + f.y + yOffset);

    if (f.state !== 'ko' && tiltRad !== 0) {
      ctx.rotate(tiltRad * f.facing);
    }

    // Horizontal flip when facing opposite native orientation
    // BEST native sprites face RIGHT (+1); MONSTER native sprites face LEFT (-1)!
    const nativeDir = f.id === 'best' ? 1 : -1;
    const flipX = f.facing === nativeDir ? 1 : -1;
    ctx.scale(flipX * f.squashX * extraScale, f.squashY * extraScale);

    // Subtle crisp breathing scale on idle
    if (f.state === 'idle') {
      const breath = 1 + Math.sin(f.animTime * 4.2) * 0.018;
      ctx.scale(1 / Math.sqrt(breath), breath);
    }

    // Draw sprite aligned strictly by (ax, ay) so height & ground position never jitter!
    const drawX = -fr.ax;
    const drawY = -fr.ay;
    ctx.drawImage(sheet.img, fr.x, fr.y, fr.w, fr.h, drawX, drawY, fr.w, fr.h);

    // Crisp hit flash overlay (emissive white/gold tint!)
    if (f.flashTimer > 0) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.75, f.flashTimer * 10)})`;
      ctx.fillRect(drawX - 4, drawY - 4, fr.w + 8, fr.h + 8);
    }
    ctx.restore();
  }

  private drawBest(ctx: CanvasRenderingContext2D, f: Fighter, t: number) {
    let sheet = this.bestSheets.walk;
    let idx = 0;
    let tilt = 0;
    let scale = 1.08;

    switch (f.state) {
      case 'idle':
        // Crisp martial-arts ready stance (frame 0 of best_lowkick!)
        sheet = this.bestSheets.lowKick;
        idx = 0;
        break;
      case 'walk': {
        sheet = this.bestSheets.walk;
        const seq = [1, 2, 3, 4, 5, 6];
        const fps = 10.5;
        idx = seq[Math.floor(f.animTime * fps) % seq.length];
        break;
      }
      case 'run': {
        sheet = this.bestSheets.walk;
        const seq = [1, 2, 3, 4, 5, 6];
        const fps = 17.5;
        idx = seq[Math.floor(f.animTime * fps) % seq.length];
        tilt = 0.14; // athletic forward sprint lean!
        break;
      }
      case 'jump': {
        sheet = this.bestSheets.jump;
        if (f.stateTime < 0.08) idx = 1;
        else if (f.vy < -180) idx = 2;
        else if (f.vy < 120) idx = 3;
        else if (f.vy < 460) idx = 4;
        else idx = 5;
        break;
      }
      case 'defend':
      case 'blockstun': {
        sheet = this.bestSheets.defend;
        if (f.blockedFlashTimer > 0) {
          idx = 7; // impact flash shield!
        } else if (f.stateTime < 0.12) {
          idx = Math.min(4, Math.floor((f.stateTime / 0.12) * 5));
        } else {
          const hold = [5, 6, 8, 9];
          idx = hold[Math.floor(f.animTime * 11) % hold.length];
        }
        break;
      }
      case 'low_attack': {
        sheet = this.bestSheets.lowKick;
        const p = Math.min(0.999, f.stateTime / BEST_ATTACKS.low.duration);
        idx = Math.floor(p * 12);
        break;
      }
      case 'attack': {
        sheet = this.bestSheets.attack;
        // Skip frame 7 which had the tiny vertical beam-edge arc
        const seq = [0, 1, 2, 3, 4, 5, 6, 8];
        const p = Math.min(0.999, f.stateTime / BEST_ATTACKS.normal.duration);
        idx = seq[Math.floor(p * seq.length)];
        break;
      }
      case 'fire_attack': {
        sheet = this.bestSheets.attack;
        const seq = [0, 2, 3, 4, 5, 6, 8];
        const p = Math.min(0.999, f.stateTime / BEST_ATTACKS.fire.duration);
        idx = seq[Math.floor(p * seq.length)];
        // Warm fiery hand glow during cast windup!
        if (p < 0.55) {
          ctx.save();
          const gx = f.x + f.facing * 52;
          const gy = GROUND_Y + f.y - 98;
          const fg = ctx.createRadialGradient(gx, gy, 4, gx, gy, 54);
          fg.addColorStop(0, 'rgba(255, 240, 160, 0.85)');
          fg.addColorStop(0.45, 'rgba(251, 146, 60, 0.48)');
          fg.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(gx, gy, 54, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'special': {
        sheet = this.bestSheets.special;
        const p = f.stateTime / BEST_ATTACKS.special.duration;
        if (p < 0.32) {
          const charge = [0, 1, 2, 3, 4];
          idx = charge[Math.min(4, Math.floor((p / 0.32) * 5))];
        } else if (p < 0.86) {
          idx = Math.floor(t * 16) % 2 === 0 ? 5 : 6;
        } else {
          idx = 8;
        }
        break;
      }
      case 'hitstun':
        sheet = this.bestSheets.jump;
        idx = 1;
        tilt = -0.22;
        break;
      case 'ko': {
        sheet = this.bestSheets.ko;
        const fallDur = 0.92;
        if (f.stateTime < fallDur) {
          idx = Math.min(10, Math.floor((f.stateTime / fallDur) * 11));
        } else {
          // Gently loop the knocked-out dizzy stars frames [10, 11, 12]
          const loopIdx = Math.floor((f.stateTime - fallDur) * 5.5) % 3;
          idx = 10 + loopIdx;
        }
        break;
      }
    }

    // Subtle speed lines while sprinting
    if (f.state === 'run') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 240, 210, 0.42)';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 3; i++) {
        const sy = GROUND_Y - 150 + i * 44;
        const sx = f.x - f.facing * (54 + ((t * 280 + i * 37) % 45));
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - f.facing * 32, sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    this.drawSprite(ctx, sheet, idx, f, scale, tilt);
  }

  private drawMonster(ctx: CanvasRenderingContext2D, f: Fighter, _t: number) {
    let sheet = this.monsterSheets.walk;
    let idx = 0;
    let tilt = 0;
    const scale = 1.05;

    switch (f.state) {
      case 'idle':
        sheet = this.monsterSheets.walk;
        idx = 0;
        break;
      case 'walk':
        sheet = this.monsterSheets.walk;
        idx = Math.floor(f.animTime * 9) % 6;
        break;
      case 'jump':
        sheet = this.monsterSheets.jump;
        if (f.stateTime < 0.09) idx = 0;
        else if (f.vy < -220) idx = 1;
        else if (f.vy < 80) idx = 2;
        else if (f.vy < 360) idx = 3;
        else idx = 4;
        break;
      case 'defend':
      case 'blockstun':
        sheet = this.monsterSheets.defend;
        if (f.blockedFlashTimer > 0) idx = 3; // fiery block flash!
        else if (f.stateTime < 0.12) idx = Math.min(2, Math.floor((f.stateTime / 0.12) * 3));
        else idx = Math.floor(f.animTime * 8) % 2 === 0 ? 2 : 4;
        break;
      case 'attack': {
        sheet = this.monsterSheets.attack;
        const p = Math.min(0.999, f.stateTime / MONSTER_ATTACKS.normal.duration);
        idx = Math.floor(p * 6);
        break;
      }
      case 'low_attack': {
        sheet = this.monsterSheets.low;
        const p = Math.min(0.999, f.stateTime / MONSTER_ATTACKS.low.duration);
        idx = Math.floor(p * 6);
        break;
      }
      case 'special': {
        sheet = this.monsterSheets.special;
        const p = Math.min(0.999, f.stateTime / MONSTER_ATTACKS.special.duration);
        idx = Math.floor(p * 6);
        break;
      }
      case 'hitstun':
        sheet = this.monsterSheets.jump;
        idx = 1;
        tilt = -0.18;
        break;
      case 'ko': {
        sheet = this.monsterSheets.ko;
        const fallDur = 0.88;
        idx = f.stateTime < fallDur
          ? Math.min(5, Math.floor((f.stateTime / fallDur) * 6))
          : 5;
        break;
      }
    }

    // Telegraph warning flash before heavy Monster attacks
    if (
      (f.state === 'special' && f.stateTime < MONSTER_ATTACKS.special.windupEnd) ||
      (f.state === 'low_attack' && f.stateTime < MONSTER_ATTACKS.low.windupEnd * 0.85)
    ) {
      const pulse = 0.5 + 0.5 * Math.sin(f.stateTime * 34);
      ctx.save();
      const g = ctx.createRadialGradient(f.x, GROUND_Y + f.y - 110, 12, f.x, GROUND_Y + f.y - 110, 130);
      g.addColorStop(0, `rgba(255, 220, 90, ${0.28 * pulse})`);
      g.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, GROUND_Y + f.y - 110, 130, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this.drawSprite(ctx, sheet, idx, f, scale, tilt);
  }

  private drawFireball(ctx: CanvasRenderingContext2D, p: Projectile, t: number) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.facing, 1);

    // Outer molten orange glow
    const pulse = 1 + Math.sin(t * 42) * 0.1;
    const g = ctx.createRadialGradient(6, 0, 6, 0, 0, 62 * pulse);
    g.addColorStop(0, 'rgba(255, 250, 210, 0.96)');
    g.addColorStop(0.32, 'rgba(251, 146, 60, 0.88)');
    g.addColorStop(0.68, 'rgba(220, 38, 38, 0.48)');
    g.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(-6, 0, 68 * pulse, 44 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stylized fiery comet tail
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.quadraticCurveTo(6, -24, -56, -12 + Math.sin(t * 36) * 5);
    ctx.lineTo(-42, 0);
    ctx.lineTo(-64, 14 - Math.sin(t * 32) * 5);
    ctx.quadraticCurveTo(4, 24, 26, 0);
    ctx.closePath();
    ctx.fill();

    // White-gold blazing core
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.ellipse(8, 0, 22 * pulse, 15 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();

    // Overlay real FX bolt shape faintly tinted additive for extra punch
    if (this.fxBlue.ready) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.25;
      const fr = this.fxBlue.meta.frames[2];
      ctx.drawImage(this.fxBlue.img, fr.x, fr.y, fr.w, fr.h, -58, -32, 92, 64);
    }

    ctx.restore();
  }

  private drawBeam(ctx: CanvasRenderingContext2D, p: Projectile, t: number) {
    ctx.save();
    const lifeFrac = Math.min(1, p.life / 0.18);
    const beamH = (92 + Math.sin(t * 58) * 14) * lifeFrac;

    ctx.translate(p.x, p.y);
    ctx.scale(p.facing, 1);

    // Outer ambient electric glow spanning beam length
    const glow = ctx.createLinearGradient(0, -beamH * 0.9, 0, beamH * 0.9);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0)');
    glow.addColorStop(0.25, `rgba(56, 189, 248, ${0.52 * lifeFrac})`);
    glow.addColorStop(0.5, `rgba(224, 242, 254, ${0.95 * lifeFrac})`);
    glow.addColorStop(0.75, `rgba(56, 189, 248, ${0.52 * lifeFrac})`);
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-10, -beamH * 0.9, p.width, beamH * 1.8);

    // Crisp bright inner beam core
    ctx.fillStyle = `rgba(255, 255, 255, ${0.94 * lifeFrac})`;
    ctx.fillRect(0, -beamH * 0.24, p.width - 20, beamH * 0.48);

    // Stretch & tile the REAL uploaded blue energy beam sprite from fx_blue!
    if (this.fxBlue.ready) {
      const fr = this.fxBlue.meta.frames[5];
      ctx.globalAlpha = 0.92 * lifeFrac;
      ctx.drawImage(this.fxBlue.img, fr.x, fr.y, fr.w, fr.h, -18, -beamH * 0.85, p.width * 0.72, beamH * 1.7);
      // Swirling burst at BEST's hands
      const burst = this.fxBlue.meta.frames[0];
      const bs = (146 + Math.sin(t * 48) * 18) * lifeFrac;
      ctx.drawImage(this.fxBlue.img, burst.x, burst.y, burst.w, burst.h, -bs * 0.36, -bs * 0.5, bs, bs);
      // Impact wave cap at beam front
      const cap = this.fxBlue.meta.frames[3];
      ctx.drawImage(this.fxBlue.img, cap.x, cap.y, cap.w, cap.h, p.width * 0.62, -beamH * 0.95, 165, beamH * 1.9);
    }

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, snap: GameSnapshot) {
    ctx.save();
    for (let i = 0; i < snap.particles.length; i++) {
      const p = snap.particles[i];
      if (!p.active) continue;
      const frac = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = p.alpha * frac;
      if (p.kind === 'ring') {
        const r = p.size * (1.35 - frac * 0.9);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4 + frac * 6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'spark') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * (0.7 + frac * 0.6), p.size * 0.45, Math.atan2(p.vy, p.vx), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.6 + frac * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, snap: GameSnapshot) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < snap.texts.length; i++) {
      const ft = snap.texts[i];
      if (!ft.active) continue;
      const frac = Math.max(0, ft.life / ft.maxLife);
      const pop = frac > 0.8 ? 1 + (frac - 0.8) * 1.4 : 1;
      const fontSize = Math.round(32 * ft.scale * pop);
      ctx.globalAlpha = Math.min(1, frac * 1.6);
      ctx.font = `800 italic ${fontSize}px "Barlow Condensed", sans-serif`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(15, 8, 6, 0.92)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  private drawScreenVignette(ctx: CanvasRenderingContext2D, w: number, h: number, snap: GameSnapshot) {
    if (!this.vignetteCache || this.vignetteCache.w !== w || this.vignetteCache.h !== h) {
      const r0 = Math.min(w, h) * 0.34;
      const r1 = Math.max(w, h) * 0.72;
      const normal = ctx.createRadialGradient(w / 2, h / 2, r0, w / 2, h / 2, r1);
      normal.addColorStop(0, 'rgba(0,0,0,0)');
      normal.addColorStop(1, 'rgba(14, 7, 6, 0.32)');
      const low = ctx.createRadialGradient(w / 2, h / 2, r0, w / 2, h / 2, r1);
      low.addColorStop(0, 'rgba(0,0,0,0)');
      low.addColorStop(1, 'rgba(185, 28, 28, 0.36)');
      this.vignetteCache = { w, h, normal, low };
    }
    const lowHp = snap.phase === 'playing' && snap.best.hp <= 28 && snap.best.hp > 0;
    if (lowHp) {
      ctx.save();
      ctx.globalAlpha = 0.65 + 0.35 * Math.sin(snap.ambientTime * 7);
      ctx.fillStyle = this.vignetteCache.low;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else {
      ctx.fillStyle = this.vignetteCache.normal;
      ctx.fillRect(0, 0, w, h);
    }
  }
}
