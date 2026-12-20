import { createInitialAIState, updateMonsterAI } from './ai';
import {
  AttackKind,
  AttackSpec,
  BEST_ATTACKS,
  BEST_MAX_HP,
  COMBO_BUFFER_WINDOW,
  DIFFICULTY_CONFIGS,
  Difficulty,
  FIGHTER_BODY_H,
  FIGHTER_BODY_W,
  FIGHTER_CROUCH_H,
  Fighter,
  GameEvent,
  GameSnapshot,
  GRAVITY,
  GROUND_Y,
  InputBuffer,
  InputState,
  JUMP_VELOCITY,
  MONSTER_ATTACKS,
  Particle,
  POWER_COOLDOWN_SECONDS,
  Projectile,
  ROUND_DURATION_SECONDS,
  RUN_HOLD_THRESHOLD,
  RUN_SPEED,
  STAGE_LEFT,
  STAGE_RIGHT,
  WALK_SPEED_BACK,
  WALK_SPEED_FWD,
  WORLD_WIDTH,
} from './types';

const MAX_PROJECTILES = 12;
const MAX_PARTICLES = 180;
const MAX_TEXTS = 18;
const DEFEND_DAMAGE_MULT = 0.22; // reduces 78% of damage when blocking

function createFighter(id: 'best' | 'monster', difficulty: Difficulty): Fighter {
  const isBest = id === 'best';
  const maxHp = isBest ? BEST_MAX_HP : DIFFICULTY_CONFIGS[difficulty].monsterMaxHp;
  return {
    id,
    name: isBest ? 'BEST' : 'MONSTER',
    x: isBest ? 340 : 940,
    y: 0,
    vx: 0,
    vy: 0,
    facing: isBest ? 1 : -1,
    hp: maxHp,
    displayHp: maxHp,
    maxHp,
    state: 'idle',
    stateTime: 0,
    animTime: 0,
    hitRegistered: false,
    multiHitTick: 0,
    forwardHoldTime: 0,
    isRunning: false,
    attackCooldown: 0,
    powerCooldown: 0, // starts ready for BEST!
    powerMaxCooldown: POWER_COOLDOWN_SECONDS,
    flashTimer: 0,
    squashX: 1,
    squashY: 1,
    comboCount: 0,
    comboResetTimer: 0,
    lastHitByAttackId: -1,
    hitstunDur: 0,
    blockstunDur: 0,
    blockedFlashTimer: 0,
    invulnTimer: 0,
    stepDustTimer: 0,
  };
}

export function createInputBuffer(): InputBuffer {
  return {
    jumpTimer: 0,
    attackTimer: 0,
    powerTimer: 0,
    downRecentTimer: 0,
    forwardRecentTimer: 0,
    prevUp: false,
    prevAttack: false,
    prevPower: false,
  };
}

export function createGameSnapshot(difficulty: Difficulty = 'normal', phase: GameSnapshot['phase'] = 'title'): GameSnapshot {
  return {
    phase,
    difficulty,
    timer: ROUND_DURATION_SECONDS,
    best: createFighter('best', difficulty),
    monster: createFighter('monster', difficulty),
    ai: createInitialAIState(),
    projectiles: Array.from({ length: MAX_PROJECTILES }, () => ({
      active: false,
      uid: 0,
      owner: 'best',
      kind: 'fireball',
      x: 0,
      y: 0,
      vx: 0,
      width: 64,
      height: 56,
      life: 0,
      maxLife: 1,
      damage: 0,
      chipDamage: 0,
      knockbackX: 0,
      knockbackY: 0,
      hitApplied: false,
      tickTimer: 0,
      ticksLeft: 0,
      facing: 1,
    })),
    particles: Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      life: 0,
      maxLife: 0.4,
      color: '#fff',
      alpha: 1,
      gravity: 0,
      kind: 'spark',
    })),
    texts: Array.from({ length: MAX_TEXTS }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -70,
      text: '',
      color: '#fff',
      life: 0,
      maxLife: 0.8,
      scale: 1,
    })),
    hitstopTimer: 0,
    koSlowTimer: 0,
    koDelayTimer: 0,
    shakeTrauma: 0,
    cameraX: WORLD_WIDTH / 2,
    cameraZoom: 1,
    bannerText: '',
    bannerTimer: 0,
    elapsedTime: 0,
    nextUid: 1,
    damageDealt: 0,
    damageTaken: 0,
    maxCombo: 0,
    specialsUsed: 0,
    firesUsed: 0,
    lowsUsed: 0,
    blocksLanded: 0,
    stats: null,
    events: [],
    ambientTime: 0,
  };
}

export function startMatch(snap: GameSnapshot, difficulty?: Difficulty) {
  const diff = difficulty ?? snap.difficulty;
  const fresh = createGameSnapshot(diff, 'playing');
  Object.assign(snap, fresh);
  snap.bannerText = 'LAWAN!';
  snap.bannerTimer = 1.2;
  snap.events.push({ type: 'round_start' });
}

export function spawnParticle(
  snap: GameSnapshot,
  opts: Partial<Omit<Particle, 'active'>> & { x: number; y: number }
) {
  for (let i = 0; i < snap.particles.length; i++) {
    const p = snap.particles[i];
    if (!p.active) {
      p.active = true;
      p.x = opts.x;
      p.y = opts.y;
      p.vx = opts.vx ?? 0;
      p.vy = opts.vy ?? 0;
      p.size = opts.size ?? 5;
      p.life = opts.life ?? 0.35;
      p.maxLife = opts.maxLife ?? p.life;
      p.color = opts.color ?? '#fde047';
      p.alpha = opts.alpha ?? 1;
      p.gravity = opts.gravity ?? 0;
      p.kind = opts.kind ?? 'spark';
      return;
    }
  }
}

export function spawnBurst(
  snap: GameSnapshot,
  x: number,
  y: number,
  count: number,
  colors: string[],
  speedMin: number,
  speedMax: number,
  kind: Particle['kind'] = 'spark',
  gravity = 420,
  rng: () => number = Math.random
) {
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const speed = speedMin + rng() * (speedMax - speedMin);
    spawnParticle(snap, {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (kind === 'debris' ? 140 : 40),
      size: kind === 'flame' ? 8 + rng() * 14 : 3.5 + rng() * 6,
      life: 0.22 + rng() * 0.28,
      maxLife: 0.5,
      color: colors[i % colors.length],
      alpha: 1,
      gravity,
      kind,
    });
  }
}

export function spawnFloatingText(
  snap: GameSnapshot,
  x: number,
  y: number,
  text: string,
  color: string,
  scale = 1
) {
  for (let i = 0; i < snap.texts.length; i++) {
    const t = snap.texts[i];
    if (!t.active) {
      t.active = true;
      t.x = x;
      t.y = y;
      t.vy = -78;
      t.text = text;
      t.color = color;
      t.life = 0.78;
      t.maxLife = 0.78;
      t.scale = scale;
      return;
    }
  }
}

export function getHurtbox(f: Fighter) {
  const crouching = f.state === 'defend' || f.state === 'low_attack';
  const h = crouching ? FIGHTER_CROUCH_H : FIGHTER_BODY_H;
  const w = f.id === 'monster' ? FIGHTER_BODY_W + 22 : FIGHTER_BODY_W;
  return {
    x: f.x - w / 2,
    y: GROUND_Y + f.y - h,
    w,
    h,
  };
}

export function getAttackHitbox(f: Fighter, spec: AttackSpec) {
  const x = f.facing === 1 ? f.x + spec.reachX : f.x - spec.reachX - spec.reachW;
  const y = GROUND_Y + f.y + spec.offsetY;
  return { x, y, w: spec.reachW, h: spec.height };
}

export function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Resolves BEST's attack command cleanly so combos never clash with plain attacks:
 * - BAWAH + ATTACK -> low_attack
 * - MAJU + ATTACK  -> fire_attack
 * - ATTACK         -> normal attack
 */
export function resolveBestAttackKind(input: InputState, buffer: InputBuffer, facing: 1 | -1): AttackKind {
  const holdingDown = input.down || buffer.downRecentTimer > 0;
  const holdingForward =
    (facing === 1 ? input.right : input.left) || buffer.forwardRecentTimer > 0;

  // Low attack takes priority if down is held/buffered (prevents accidental fireball while defending/crouching)
  if (holdingDown) return 'low';
  if (holdingForward) return 'fire';
  return 'normal';
}

function getBestSpec(state: Fighter['state']): AttackSpec | null {
  switch (state) {
    case 'attack': return BEST_ATTACKS.normal;
    case 'low_attack': return BEST_ATTACKS.low;
    case 'fire_attack': return BEST_ATTACKS.fire;
    case 'special': return BEST_ATTACKS.special;
    default: return null;
  }
}

function getMonsterSpec(state: Fighter['state']): AttackSpec | null {
  switch (state) {
    case 'attack': return MONSTER_ATTACKS.normal;
    case 'low_attack': return MONSTER_ATTACKS.low;
    case 'special': return MONSTER_ATTACKS.special;
    default: return null;
  }
}

function spawnProjectile(snap: GameSnapshot, owner: Fighter, kind: 'fireball' | 'beam') {
  for (let i = 0; i < snap.projectiles.length; i++) {
    const p = snap.projectiles[i];
    if (!p.active) {
      p.active = true;
      p.uid = snap.nextUid++;
      p.owner = owner.id;
      p.kind = kind;
      p.facing = owner.facing;
      p.hitApplied = false;
      if (kind === 'fireball') {
        p.x = owner.x + owner.facing * 68;
        p.y = GROUND_Y + owner.y - 108;
        p.vx = owner.facing * 690;
        p.width = 76;
        p.height = 60;
        p.life = 1.6;
        p.maxLife = 1.6;
        p.damage = BEST_ATTACKS.fire.damage;
        p.chipDamage = BEST_ATTACKS.fire.chipDamage;
        p.knockbackX = BEST_ATTACKS.fire.knockbackX;
        p.knockbackY = BEST_ATTACKS.fire.knockbackY;
        p.ticksLeft = 1;
        p.tickTimer = 0;
      } else {
        p.x = owner.x + owner.facing * 64;
        p.y = GROUND_Y + owner.y - 104;
        p.vx = 0;
        p.width = 860;
        p.height = 108;
        p.life = 0.62;
        p.maxLife = 0.62;
        p.damage = BEST_ATTACKS.special.damage;
        p.chipDamage = BEST_ATTACKS.special.chipDamage;
        p.knockbackX = BEST_ATTACKS.special.knockbackX;
        p.knockbackY = BEST_ATTACKS.special.knockbackY;
        p.ticksLeft = 4;
        p.tickTimer = 0.02;
      }
      return p;
    }
  }
  return null;
}

function applyHit(
  snap: GameSnapshot,
  attacker: Fighter,
  defender: Fighter,
  damage: number,
  chipDamage: number,
  knockbackX: number,
  knockbackY: number,
  hitstun: number,
  blockstun: number,
  hitstop: number,
  shake: number,
  impactX: number,
  impactY: number,
  label?: string,
  rng: () => number = Math.random
) {
  if (defender.state === 'ko' || defender.invulnTimer > 0) return;

  const isBlocking = defender.state === 'defend' || defender.state === 'blockstun';
  const mult = attacker.id === 'monster' ? DIFFICULTY_CONFIGS[snap.difficulty].monsterDmgMult : 1;

  if (isBlocking) {
    const finalChip = Math.max(1, Math.round(Math.min(chipDamage, damage * DEFEND_DAMAGE_MULT) * mult));
    defender.hp = Math.max(1, defender.hp - finalChip); // guarding can't KO unless huge unblocked hit
    defender.state = 'blockstun';
    defender.stateTime = 0;
    defender.blockstunDur = blockstun;
    defender.blockedFlashTimer = 0.24;
    defender.vx = attacker.facing * knockbackX * 0.48;
    snap.hitstopTimer = Math.max(snap.hitstopTimer, hitstop * 0.65);
    snap.shakeTrauma = Math.min(1, snap.shakeTrauma + shake * 0.45);
    if (defender.id === 'best') snap.blocksLanded++;
    spawnBurst(snap, impactX, impactY, 8, ['#38bdf8', '#e0f2fe', '#93c5fd'], 90, 260, 'spark', 260, rng);
    spawnFloatingText(snap, defender.x, GROUND_Y + defender.y - 165, 'BLOK!', '#38bdf8', 0.95);
    snap.events.push({ type: 'block', x: impactX, y: impactY });
    return;
  }

  const finalDamage = Math.max(1, Math.round(damage * mult));
  defender.hp = Math.max(0, defender.hp - finalDamage);
  defender.flashTimer = 0.085;
  defender.squashX = 0.88;
  defender.squashY = 1.12;
  defender.vx = attacker.facing * knockbackX;
  if (defender.y < -1 || knockbackY < -140) {
    defender.vy = knockbackY;
  }

  attacker.comboCount++;
  attacker.comboResetTimer = 1.5;
  if (attacker.id === 'best') {
    snap.damageDealt += finalDamage;
    if (attacker.comboCount > snap.maxCombo) snap.maxCombo = attacker.comboCount;
  } else {
    snap.damageTaken += finalDamage;
  }

  snap.hitstopTimer = Math.max(snap.hitstopTimer, hitstop);
  snap.shakeTrauma = Math.min(1, snap.shakeTrauma + shake);

  const heavy = finalDamage >= 12 || knockbackX >= 340;
  spawnBurst(
    snap,
    impactX,
    impactY,
    heavy ? 20 : 12,
    heavy ? ['#fef08a', '#fb923c', '#ef4444', '#ffffff'] : ['#bae6fd', '#38bdf8', '#ffffff'],
    110,
    heavy ? 430 : 290,
    'spark',
    380,
    rng
  );
  spawnParticle(snap, {
    x: impactX,
    y: impactY,
    size: heavy ? 56 : 38,
    life: 0.2,
    maxLife: 0.2,
    color: heavy ? '#fb923c' : '#38bdf8',
    alpha: 0.9,
    kind: 'ring',
  });

  const txt = label ?? (attacker.comboCount >= 2 ? `${attacker.comboCount} HIT! -${finalDamage}` : `-${finalDamage}`);
  spawnFloatingText(
    snap,
    defender.x,
    GROUND_Y + defender.y - 178,
    txt,
    heavy ? '#fde047' : '#ffffff',
    heavy ? 1.2 : 1.0
  );

  snap.events.push({ type: heavy ? 'hit_heavy' : 'hit_light', x: impactX, y: impactY });

  if (defender.hp <= 0) {
    triggerKO(snap, defender, attacker);
  } else {
    defender.state = 'hitstun';
    defender.stateTime = 0;
    defender.hitstunDur = hitstun;
    defender.isRunning = false;
  }
}

function triggerKO(snap: GameSnapshot, loser: Fighter, winner: Fighter) {
  loser.hp = 0;
  loser.state = 'ko';
  loser.stateTime = 0;
  loser.vx = winner.facing * 260;
  loser.vy = -260;
  loser.flashTimer = 0.22;
  snap.koSlowTimer = 0.45;
  snap.koDelayTimer = 1.65;
  snap.hitstopTimer = 0.14;
  snap.shakeTrauma = 1;
  snap.bannerText = 'K.O.!';
  snap.bannerTimer = 1.6;
  snap.events.push({ type: 'ko', x: loser.x, y: GROUND_Y - 110 });
  spawnBurst(snap, loser.x, GROUND_Y + loser.y - 100, 28, ['#fef08a', '#fb923c', '#ef4444', '#ffffff'], 160, 520, 'spark', 460);

  const isVictory = winner.id === 'best';
  snap.stats = {
    winner: winner.id,
    reason: 'ko',
    elapsedSeconds: Math.round(snap.elapsedTime),
    bestHpLeft: Math.round(snap.best.hp),
    monsterHpLeft: Math.round(snap.monster.hp),
    damageDealt: snap.damageDealt,
    damageTaken: snap.damageTaken,
    maxCombo: snap.maxCombo,
    specialsUsed: snap.specialsUsed,
    firesUsed: snap.firesUsed,
    lowsUsed: snap.lowsUsed,
    blocksLanded: snap.blocksLanded,
  };
  // Phase flips after dramatic KO delay in updateGame
  void isVictory;
}

function resolveTimeOut(snap: GameSnapshot) {
  const bestPct = snap.best.hp / snap.best.maxHp;
  const monPct = snap.monster.hp / snap.monster.maxHp;
  const winner: 'best' | 'monster' | 'draw' =
    bestPct > monPct ? 'best' : monPct > bestPct ? 'monster' : 'draw';
  snap.stats = {
    winner,
    reason: 'timeout',
    elapsedSeconds: ROUND_DURATION_SECONDS,
    bestHpLeft: Math.round(snap.best.hp),
    monsterHpLeft: Math.round(snap.monster.hp),
    damageDealt: snap.damageDealt,
    damageTaken: snap.damageTaken,
    maxCombo: snap.maxCombo,
    specialsUsed: snap.specialsUsed,
    firesUsed: snap.firesUsed,
    lowsUsed: snap.lowsUsed,
    blocksLanded: snap.blocksLanded,
  };
  snap.bannerText = winner === 'best' ? 'WAKTU HABIS!' : 'WAKTU HABIS!';
  snap.bannerTimer = 1.4;
  if (winner === 'best') {
    snap.monster.state = 'ko';
    snap.monster.stateTime = 0;
    snap.monster.vx = 0;
  } else if (winner === 'monster') {
    snap.best.state = 'ko';
    snap.best.stateTime = 0;
    snap.best.vx = 0;
  }
  snap.phase = winner === 'best' ? 'victory' : 'defeat';
  snap.events.push({ type: winner === 'best' ? 'victory' : 'defeat' });
}

function updateFighterVisuals(f: Fighter, rawDt: number) {
  f.flashTimer = Math.max(0, f.flashTimer - rawDt);
  f.blockedFlashTimer = Math.max(0, f.blockedFlashTimer - rawDt);
  f.invulnTimer = Math.max(0, f.invulnTimer - rawDt);
  // Smooth trailing damage bar
  if (f.displayHp > f.hp) {
    f.displayHp = Math.max(f.hp, f.displayHp - rawDt * 42);
  } else {
    f.displayHp = f.hp;
  }
  // Exponentially damp squash & stretch back to (1, 1)
  const damp = Math.min(1, rawDt * 14);
  f.squashX += (1 - f.squashX) * damp;
  f.squashY += (1 - f.squashY) * damp;
}

function updateBodyPhysics(snap: GameSnapshot, f: Fighter, dt: number) {
  f.x += f.vx * dt;
  const wasAirborne = f.y < -0.5;
  if (f.y < 0 || f.vy < 0) {
    f.vy += GRAVITY * dt;
    f.y += f.vy * dt;
    if (f.y >= 0) {
      f.y = 0;
      f.vy = 0;
      if (wasAirborne) {
        f.squashX = 1.2;
        f.squashY = 0.82;
        spawnBurst(snap, f.x, GROUND_Y - 4, 6, ['#e7d8c1', '#c7b299'], 40, 140, 'dust', 220);
        snap.events.push({ type: 'land', x: f.x, y: GROUND_Y });
      }
      if (f.state === 'jump') {
        f.state = 'idle';
        f.stateTime = 0;
      }
    }
  }
  // Arena walls
  if (f.x < STAGE_LEFT) {
    f.x = STAGE_LEFT;
    if (f.vx < 0) f.vx = 0;
  }
  if (f.x > STAGE_RIGHT) {
    f.x = STAGE_RIGHT;
    if (f.vx > 0) f.vx = 0;
  }
}

function separateFighters(a: Fighter, b: Fighter) {
  // Only push apart when roughly on same vertical elevation
  if (Math.abs(a.y - b.y) > 105) return;
  const minDist = 86;
  const dx = b.x - a.x;
  const abs = Math.abs(dx);
  if (abs < minDist) {
    const push = (minDist - abs) * 0.5;
    const dir = dx >= 0 ? 1 : -1;
    a.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, a.x - dir * push));
    b.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, b.x + dir * push));
  }
}

function canFaceOpponent(f: Fighter): boolean {
  return (
    f.state === 'idle' ||
    f.state === 'walk' ||
    f.state === 'run' ||
    f.state === 'defend' ||
    f.state === 'jump'
  );
}

/**
 * Main fixed/clamped simulation tick.
 * Calling with deterministic dt + rng enables clean unit testing!
 */
export function stepGame(
  snap: GameSnapshot,
  playerInput: InputState,
  buffer: InputBuffer,
  rawDt: number,
  rng: () => number = Math.random
) {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  snap.ambientTime += dt;

  // Decay camera trauma in real time so shake feels crisp during hitstop!
  snap.shakeTrauma = Math.max(0, snap.shakeTrauma - dt * 2.6);
  snap.bannerTimer = Math.max(0, snap.bannerTimer - dt);

  // Update visual timers even on title/paused/ko
  updateFighterVisuals(snap.best, dt);
  updateFighterVisuals(snap.monster, dt);

  // Always animate drifting title screen idling
  if (snap.phase === 'title') {
    snap.best.animTime += dt;
    snap.monster.animTime += dt;
    return;
  }

  if (snap.phase === 'paused') {
    return;
  }

  if (snap.phase === 'victory' || snap.phase === 'defeat') {
    if (snap.best.state === 'ko') snap.best.stateTime += dt;
    if (snap.monster.state === 'ko') snap.monster.stateTime += dt;
    snap.best.animTime += dt;
    snap.monster.animTime += dt;
    return;
  }

  // Update floating texts & particles smoothly
  for (let i = 0; i < snap.texts.length; i++) {
    const t = snap.texts[i];
    if (!t.active) continue;
    t.y += t.vy * dt;
    t.vy *= 0.94;
    t.life -= dt;
    if (t.life <= 0) t.active = false;
  }
  for (let i = 0; i < snap.particles.length; i++) {
    const p = snap.particles[i];
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.vx *= 0.96;
  }

  // Sim hitstop freeze (keeps flashes/shake alive!)
  if (snap.hitstopTimer > 0) {
    snap.hitstopTimer = Math.max(0, snap.hitstopTimer - dt);
    return;
  }

  // Dramatic slow-mo on KO
  const timeScale = snap.koSlowTimer > 0 ? 0.35 : 1;
  snap.koSlowTimer = Math.max(0, snap.koSlowTimer - dt);
  const simDt = dt * timeScale;

  // Handle post-KO delay transition to victory / defeat screen
  if (snap.koDelayTimer > 0) {
    snap.koDelayTimer -= dt;
    updateBodyPhysics(snap, snap.best, simDt);
    updateBodyPhysics(snap, snap.monster, simDt);
    snap.best.stateTime += simDt;
    snap.monster.stateTime += simDt;
    snap.best.animTime += simDt;
    snap.monster.animTime += simDt;
    if (snap.koDelayTimer <= 0 && snap.stats) {
      snap.phase = snap.stats.winner === 'best' ? 'victory' : 'defeat';
      snap.events.push({ type: snap.phase === 'victory' ? 'victory' : 'defeat' });
    }
    return;
  }

  snap.elapsedTime += simDt;
  snap.timer = Math.max(0, snap.timer - simDt);
  if (snap.timer <= 0) {
    resolveTimeOut(snap);
    return;
  }

  const best = snap.best;
  const monster = snap.monster;

  // Update power cooldown (exact 40-second recharge!)
  best.powerCooldown = Math.max(0, best.powerCooldown - simDt);
  best.attackCooldown = Math.max(0, best.attackCooldown - simDt);
  monster.attackCooldown = Math.max(0, monster.attackCooldown - simDt);

  if (best.comboResetTimer > 0) {
    best.comboResetTimer -= simDt;
    if (best.comboResetTimer <= 0) best.comboCount = 0;
  }
  if (monster.comboResetTimer > 0) {
    monster.comboResetTimer -= simDt;
    if (monster.comboResetTimer <= 0) monster.comboCount = 0;
  }

  // Edge detection & combo input buffering for BEST
  const upJust = playerInput.up && !buffer.prevUp;
  const atkJust = playerInput.attack && !buffer.prevAttack;
  const pwrJust = playerInput.power && !buffer.prevPower;
  buffer.prevUp = playerInput.up;
  buffer.prevAttack = playerInput.attack;
  buffer.prevPower = playerInput.power;

  if (upJust) buffer.jumpTimer = 0.13;
  else buffer.jumpTimer = Math.max(0, buffer.jumpTimer - dt);

  if (atkJust) buffer.attackTimer = COMBO_BUFFER_WINDOW;
  else buffer.attackTimer = Math.max(0, buffer.attackTimer - dt);

  if (pwrJust) buffer.powerTimer = 0.14;
  else buffer.powerTimer = Math.max(0, buffer.powerTimer - dt);

  if (playerInput.down) buffer.downRecentTimer = COMBO_BUFFER_WINDOW;
  else buffer.downRecentTimer = Math.max(0, buffer.downRecentTimer - dt);

  const forwardHeld = best.facing === 1 ? playerInput.right : playerInput.left;
  if (forwardHeld) buffer.forwardRecentTimer = COMBO_BUFFER_WINDOW;
  else buffer.forwardRecentTimer = Math.max(0, buffer.forwardRecentTimer - dt);

  // Maintain facing toward each other automatically
  if (canFaceOpponent(best)) {
    best.facing = monster.x >= best.x ? 1 : -1;
  }
  if (canFaceOpponent(monster)) {
    monster.facing = best.x >= monster.x ? 1 : -1;
  }

  // ---------- BEST STATE UPDATE ----------
  best.stateTime += simDt;
  best.animTime += simDt;

  if (best.state === 'ko') {
    // Stay in KO defeated animation
  } else if (best.state === 'hitstun') {
    best.vx *= Math.pow(0.06, simDt);
    if (best.stateTime >= best.hitstunDur) {
      best.state = best.y < -1 ? 'jump' : 'idle';
      best.stateTime = 0;
    }
  } else if (best.state === 'blockstun') {
    best.vx *= Math.pow(0.04, simDt);
    if (best.stateTime >= best.blockstunDur) {
      best.state = playerInput.down ? 'defend' : 'idle';
      best.stateTime = 0;
    }
  } else if (
    best.state === 'attack' ||
    best.state === 'low_attack' ||
    best.state === 'fire_attack' ||
    best.state === 'special'
  ) {
    const spec = getBestSpec(best.state)!;
    best.vx *= Math.pow(0.02, simDt);
    // Fireball spawn at release frame
    if (best.state === 'fire_attack' && !best.hitRegistered && best.stateTime >= spec.windupEnd) {
      best.hitRegistered = true;
      spawnProjectile(snap, best, 'fireball');
      snap.firesUsed++;
      snap.events.push({ type: 'fire_cast', x: best.x + best.facing * 60, y: GROUND_Y + best.y - 108 });
      spawnBurst(snap, best.x + best.facing * 64, GROUND_Y + best.y - 108, 12, ['#fb923c', '#fde047', '#ef4444'], 90, 260, 'flame', -80, rng);
    }
    // Special beam spawn at release frame
    if (best.state === 'special' && !best.hitRegistered && best.stateTime >= spec.windupEnd) {
      best.hitRegistered = true;
      spawnProjectile(snap, best, 'beam');
      snap.specialsUsed++;
      snap.shakeTrauma = Math.min(1, snap.shakeTrauma + 0.55);
      snap.bannerText = 'JURUS!';
      snap.bannerTimer = 0.72;
      snap.events.push({ type: 'special_cast', x: best.x, y: GROUND_Y + best.y - 108 });
    }
    // Melee active hit check (normal & low)
    if (
      (best.state === 'attack' || best.state === 'low_attack') &&
      !best.hitRegistered &&
      best.stateTime >= spec.windupEnd &&
      best.stateTime <= spec.activeEnd
    ) {
      const hb = getAttackHitbox(best, spec);
      const target = getHurtbox(monster);
      if (rectsOverlap(hb, target)) {
        best.hitRegistered = true;
        const ix = (Math.max(hb.x, target.x) + Math.min(hb.x + hb.w, target.x + target.w)) / 2;
        const iy = (Math.max(hb.y, target.y) + Math.min(hb.y + hb.h, target.y + target.h)) / 2;
        applyHit(
          snap,
          best,
          monster,
          spec.damage,
          spec.chipDamage,
          spec.knockbackX,
          spec.knockbackY,
          spec.hitstun,
          spec.blockstun,
          spec.hitstop,
          spec.shake,
          ix,
          iy,
          best.state === 'low_attack' ? `BAWAH! -${spec.damage}` : undefined,
          rng
        );
      }
    }
    if (best.stateTime >= spec.duration) {
      best.state = best.y < -1 ? 'jump' : 'idle';
      best.stateTime = 0;
      best.attackCooldown = 0.08;
    }
  } else {
    // Neutral / Mobile states: Idle, Walk, Run, Jump, Defend
    const onGround = best.y >= -0.5;
    // Trigger Special Power (40s cooldown!)
    if (buffer.powerTimer > 0 && best.powerCooldown <= 0 && onGround) {
      buffer.powerTimer = 0;
      buffer.attackTimer = 0;
      best.state = 'special';
      best.stateTime = 0;
      best.animTime = 0;
      best.vx = 0;
      best.isRunning = false;
      best.hitRegistered = false;
      best.powerCooldown = best.powerMaxCooldown;
      best.invulnTimer = 0.35; // brief startup armor on super move
      spawnBurst(snap, best.x, GROUND_Y - 90, 14, ['#38bdf8', '#e0f2fe', '#fde047'], 80, 260, 'spark', -60, rng);
    } else if (buffer.attackTimer > 0 && best.attackCooldown <= 0) {
      buffer.attackTimer = 0;
      const kind = resolveBestAttackKind(playerInput, buffer, best.facing);
      if (kind === 'low' && onGround) {
        best.state = 'low_attack';
        snap.lowsUsed++;
        best.vx = best.facing * 90;
        snap.events.push({ type: 'low_attack', x: best.x, y: GROUND_Y });
      } else if (kind === 'fire') {
        best.state = 'fire_attack';
        best.vx = 0;
        snap.events.push({ type: 'attack_swing', x: best.x, y: GROUND_Y - 100 });
      } else {
        best.state = 'attack';
        best.vx = best.facing * 60;
        snap.events.push({ type: 'attack_swing', x: best.x, y: GROUND_Y - 100 });
      }
      best.stateTime = 0;
      best.animTime = 0;
      best.isRunning = false;
      best.hitRegistered = false;
    } else if (buffer.jumpTimer > 0 && onGround) {
      buffer.jumpTimer = 0;
      best.vy = JUMP_VELOCITY;
      best.y = -2;
      best.state = 'jump';
      best.stateTime = 0;
      best.animTime = 0;
      best.squashX = 0.84;
      best.squashY = 1.18;
      best.isRunning = false;
      if (playerInput.right) best.vx = WALK_SPEED_FWD * 1.18;
      else if (playerInput.left) best.vx = -WALK_SPEED_BACK * 1.15;
      else best.vx = 0;
      spawnBurst(snap, best.x, GROUND_Y - 4, 6, ['#e7d8c1', '#c7b299'], 50, 140, 'dust', 180, rng);
      snap.events.push({ type: 'jump', x: best.x, y: GROUND_Y });
    } else if (playerInput.down && onGround) {
      if (best.state !== 'defend') {
        best.state = 'defend';
        best.stateTime = 0;
        best.animTime = 0;
      }
      best.vx = 0;
      best.forwardHoldTime = 0;
      best.isRunning = false;
    } else {
      const moveDir = (playerInput.right ? 1 : 0) - (playerInput.left ? 1 : 0);
      if (!onGround) {
        best.state = 'jump';
        // Slight responsive air control
        if (moveDir !== 0) {
          best.vx += (moveDir * WALK_SPEED_FWD - best.vx) * Math.min(1, simDt * 4.5);
        }
      } else if (moveDir !== 0) {
        const movingForward = moveDir === best.facing;
        if (movingForward) {
          best.forwardHoldTime += simDt;
          best.isRunning = best.forwardHoldTime >= RUN_HOLD_THRESHOLD;
          best.vx = moveDir * (best.isRunning ? RUN_SPEED : WALK_SPEED_FWD);
          best.state = best.isRunning ? 'run' : 'walk';
          if (best.isRunning) {
            best.stepDustTimer -= simDt;
            if (best.stepDustTimer <= 0) {
              best.stepDustTimer = 0.09;
              spawnParticle(snap, {
                x: best.x - best.facing * 26,
                y: GROUND_Y - 8,
                vx: -best.facing * (70 + rng() * 50),
                vy: -25 - rng() * 35,
                size: 8 + rng() * 8,
                life: 0.28,
                maxLife: 0.28,
                color: '#d6c3a5',
                alpha: 0.65,
                gravity: -20,
                kind: 'dust',
              });
            }
          }
        } else {
          best.forwardHoldTime = 0;
          best.isRunning = false;
          best.vx = moveDir * WALK_SPEED_BACK;
          best.state = 'walk';
        }
      } else {
        best.forwardHoldTime = 0;
        best.isRunning = false;
        best.vx *= Math.pow(0.002, simDt);
        if (Math.abs(best.vx) < 8) best.vx = 0;
        best.state = 'idle';
      }
    }
  }

  // ---------- MONSTER AI UPDATE ----------
  const aiOut = updateMonsterAI(snap.ai, monster, best, snap.projectiles, snap.difficulty, simDt, rng);
  const monInput = aiOut.input;

  monster.stateTime += simDt;
  monster.animTime += simDt;

  if (monster.state === 'ko') {
    // Stay in KO defeated animation
  } else if (monster.state === 'hitstun') {
    monster.vx *= Math.pow(0.05, simDt);
    if (monster.stateTime >= monster.hitstunDur) {
      monster.state = monster.y < -1 ? 'jump' : 'idle';
      monster.stateTime = 0;
    }
  } else if (monster.state === 'blockstun') {
    monster.vx *= Math.pow(0.04, simDt);
    if (monster.stateTime >= monster.blockstunDur) {
      monster.state = monInput.down ? 'defend' : 'idle';
      monster.stateTime = 0;
    }
  } else if (monster.state === 'attack' || monster.state === 'low_attack' || monster.state === 'special') {
    const spec = getMonsterSpec(monster.state)!;
    monster.vx *= Math.pow(0.02, simDt);
    // Forward lunge during monster claw swipe
    if (monster.state === 'attack' && monster.stateTime >= spec.windupEnd && monster.stateTime <= spec.activeEnd) {
      monster.vx = monster.facing * 120;
    }
    if (
      !monster.hitRegistered &&
      monster.stateTime >= spec.windupEnd &&
      monster.stateTime <= spec.activeEnd
    ) {
      const hb = getAttackHitbox(monster, spec);
      const target = getHurtbox(best);
      if (rectsOverlap(hb, target)) {
        monster.hitRegistered = true;
        const ix = (Math.max(hb.x, target.x) + Math.min(hb.x + hb.w, target.x + target.w)) / 2;
        const iy = (Math.max(hb.y, target.y) + Math.min(hb.y + hb.h, target.y + target.h)) / 2;
        applyHit(
          snap,
          monster,
          best,
          spec.damage,
          spec.chipDamage,
          spec.knockbackX,
          spec.knockbackY,
          spec.hitstun,
          spec.blockstun,
          spec.hitstop,
          spec.shake,
          ix,
          iy,
          monster.state === 'special' ? 'AMUKAN API!' : undefined,
          rng
        );
      }
    }
    if (monster.state === 'special' && monster.stateTime >= spec.windupEnd && monster.stateTime <= spec.activeEnd) {
      if (rng() < 0.6) {
        spawnParticle(snap, {
          x: monster.x + (rng() - 0.5) * 190,
          y: GROUND_Y - 12 - rng() * 90,
          vx: (rng() - 0.5) * 180,
          vy: -140 - rng() * 190,
          size: 8 + rng() * 14,
          life: 0.34,
          maxLife: 0.34,
          color: rng() < 0.5 ? '#fb923c' : '#fde047',
          alpha: 0.9,
          gravity: -120,
          kind: 'flame',
        });
      }
    }
    if (monster.stateTime >= spec.duration) {
      monster.state = monster.y < -1 ? 'jump' : 'idle';
      monster.stateTime = 0;
    }
  } else {
    const onGround = monster.y >= -0.5;
    if (aiOut.triggeredAttack && onGround) {
      monster.state = aiOut.triggeredAttack === 'normal' ? 'attack' : aiOut.triggeredAttack === 'low' ? 'low_attack' : 'special';
      monster.stateTime = 0;
      monster.animTime = 0;
      monster.vx = 0;
      monster.hitRegistered = false;
      if (monster.state === 'special') {
        snap.events.push({ type: 'monster_roar', x: monster.x, y: GROUND_Y - 120 });
        spawnBurst(snap, monster.x, GROUND_Y - 90, 12, ['#fb923c', '#ef4444', '#fde047'], 80, 220, 'flame', -120, rng);
      } else {
        snap.events.push({ type: 'attack_swing', x: monster.x, y: GROUND_Y - 100 });
      }
    } else if (monInput.up && onGround) {
      monster.vy = JUMP_VELOCITY * 0.92;
      monster.y = -2;
      monster.state = 'jump';
      monster.stateTime = 0;
      monster.animTime = 0;
      const moveDir = (monInput.right ? 1 : 0) - (monInput.left ? 1 : 0);
      monster.vx = moveDir * 310;
      snap.events.push({ type: 'jump', x: monster.x, y: GROUND_Y });
    } else if (monInput.down && onGround) {
      if (monster.state !== 'defend') {
        monster.state = 'defend';
        monster.stateTime = 0;
        monster.animTime = 0;
      }
      monster.vx = 0;
    } else {
      const moveDir = (monInput.right ? 1 : 0) - (monInput.left ? 1 : 0);
      if (!onGround) {
        monster.state = 'jump';
      } else if (moveDir !== 0) {
        const speed = moveDir === monster.facing ? 235 : 185;
        monster.vx = moveDir * speed;
        monster.state = 'walk';
      } else {
        monster.vx *= Math.pow(0.002, simDt);
        monster.state = 'idle';
      }
    }
  }

  // ---------- PHYSICS & SEPARATION ----------
  updateBodyPhysics(snap, best, simDt);
  updateBodyPhysics(snap, monster, simDt);
  separateFighters(best, monster);

  // ---------- PROJECTILES & BEAM COLLISIONS ----------
  for (let i = 0; i < snap.projectiles.length; i++) {
    const p = snap.projectiles[i];
    if (!p.active) continue;
    p.life -= simDt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    const target = p.owner === 'best' ? monster : best;
    const owner = p.owner === 'best' ? best : monster;

    if (p.kind === 'fireball') {
      p.x += p.vx * simDt;
      // Trail embers
      if (rng() < 0.85) {
        spawnParticle(snap, {
          x: p.x - p.facing * 20,
          y: p.y + (rng() - 0.5) * 26,
          vx: -p.facing * (70 + rng() * 90),
          vy: (rng() - 0.5) * 70 - 30,
          size: 7 + rng() * 10,
          life: 0.24,
          maxLife: 0.24,
          color: rng() < 0.5 ? '#fb923c' : '#fde047',
          alpha: 0.9,
          gravity: -120,
          kind: 'flame',
        });
      }
      if (p.x < -80 || p.x > WORLD_WIDTH + 80) {
        p.active = false;
        continue;
      }
      const pRect = {
        x: p.x - p.width / 2,
        y: p.y - p.height / 2,
        w: p.width,
        h: p.height,
      };
      const tRect = getHurtbox(target);
      if (rectsOverlap(pRect, tRect)) {
        p.active = false;
        applyHit(
          snap,
          owner,
          target,
          p.damage,
          p.chipDamage,
          p.knockbackX,
          p.knockbackY,
          0.34,
          0.2,
          0.056,
          0.52,
          p.x,
          p.y,
          `API! -${p.damage}`,
          rng
        );
        spawnBurst(snap, p.x, p.y, 16, ['#ef4444', '#fb923c', '#fde047', '#ffffff'], 120, 380, 'flame', -80, rng);
      }
    } else if (p.kind === 'beam') {
      // Anchor beam to owner's hands
      p.x = owner.x + p.facing * 64;
      p.y = GROUND_Y + owner.y - 104;
      p.tickTimer -= simDt;
      if (p.ticksLeft > 0 && p.tickTimer <= 0) {
        const bx = p.facing === 1 ? p.x : p.x - p.width;
        const bRect = { x: bx, y: p.y - p.height / 2, w: p.width, h: p.height };
        const tRect = getHurtbox(target);
        if (rectsOverlap(bRect, tRect)) {
          p.ticksLeft--;
          p.tickTimer = 0.13;
          const isFinal = p.ticksLeft === 0;
          applyHit(
            snap,
            owner,
            target,
            p.damage,
            p.chipDamage,
            isFinal ? p.knockbackX : 120,
            isFinal ? p.knockbackY : -60,
            0.38,
            0.22,
            isFinal ? 0.072 : 0.025,
            isFinal ? 0.8 : 0.35,
            target.x,
            p.y,
            isFinal ? 'LEDAKAN!' : `JURUS! -${p.damage}`,
            rng
          );
          spawnBurst(snap, target.x, p.y, 14, ['#38bdf8', '#e0f2fe', '#ffffff'], 110, 360, 'spark', 200, rng);
        } else {
          p.tickTimer = 0.05;
        }
      }
    }
  }

  // Smooth camera tracking mid-point between both fighters
  const midX = (best.x + monster.x) * 0.5;
  const clampedTarget = Math.max(WORLD_WIDTH * 0.43, Math.min(WORLD_WIDTH * 0.57, midX));
  snap.cameraX += (clampedTarget - snap.cameraX) * Math.min(1, simDt * 5.5);
  const spread = Math.abs(best.x - monster.x);
  const targetZoom = spread < 440 ? 1.07 : spread < 650 ? 1.03 : 1.0;
  snap.cameraZoom += (targetZoom - snap.cameraZoom) * Math.min(1, simDt * 3.0);
}
