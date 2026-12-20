export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type FighterId = 'best' | 'monster';

export type FighterState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'defend'
  | 'attack'
  | 'low_attack'
  | 'fire_attack'
  | 'special'
  | 'hitstun'
  | 'blockstun'
  | 'ko';

export type AttackKind = 'normal' | 'low' | 'fire' | 'special';

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;
  power: boolean;
}

export interface InputBuffer {
  jumpTimer: number;
  attackTimer: number;
  powerTimer: number;
  downRecentTimer: number;
  forwardRecentTimer: number;
  prevUp: boolean;
  prevAttack: boolean;
  prevPower: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AttackSpec {
  id: AttackKind;
  duration: number;
  windupEnd: number;
  activeEnd: number;
  damage: number;
  chipDamage: number;
  knockbackX: number;
  knockbackY: number;
  hitstun: number;
  blockstun: number;
  reachX: number;
  reachW: number;
  offsetY: number;
  height: number;
  hitstop: number;
  shake: number;
  isLow: boolean;
  isProjectile?: boolean;
  isBeam?: boolean;
}

export interface Fighter {
  id: FighterId;
  name: string;
  x: number;
  y: number; // 0 = ground floor, negative = above ground (Canvas Y-down coordinates)
  vx: number;
  vy: number;
  facing: 1 | -1; // 1 = right, -1 = left
  hp: number;
  displayHp: number; // delayed trailing damage bar value
  maxHp: number;
  state: FighterState;
  stateTime: number;
  animTime: number;
  hitRegistered: boolean;
  multiHitTick: number;
  forwardHoldTime: number;
  isRunning: boolean;
  attackCooldown: number;
  powerCooldown: number; // seconds remaining (0 = ready)
  powerMaxCooldown: number; // 40 seconds for BEST
  flashTimer: number; // white emissive hit flash
  squashX: number;
  squashY: number;
  comboCount: number;
  comboResetTimer: number;
  lastHitByAttackId: number;
  hitstunDur: number;
  blockstunDur: number;
  blockedFlashTimer: number;
  invulnTimer: number;
  stepDustTimer: number;
}

export interface Projectile {
  active: boolean;
  uid: number;
  owner: FighterId;
  kind: 'fireball' | 'beam';
  x: number;
  y: number;
  vx: number;
  width: number;
  height: number;
  life: number;
  maxLife: number;
  damage: number;
  chipDamage: number;
  knockbackX: number;
  knockbackY: number;
  hitApplied: boolean;
  tickTimer: number;
  ticksLeft: number;
  facing: 1 | -1;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  alpha: number;
  gravity: number;
  kind: 'spark' | 'dust' | 'flame' | 'ring' | 'debris';
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface AIState {
  decisionTimer: number;
  intent: 'idle' | 'approach' | 'retreat' | 'circle' | 'defend' | 'attack' | 'low' | 'special' | 'jump';
  intentTimer: number;
  moveHistory: string[];
  postAttackPause: number;
  specialCooldown: number;
  jumpCooldown: number;
  strafeDir: 1 | -1;
}

export type GameEventType =
  | 'jump'
  | 'land'
  | 'step'
  | 'attack_swing'
  | 'low_attack'
  | 'fire_cast'
  | 'special_cast'
  | 'hit_light'
  | 'hit_heavy'
  | 'block'
  | 'ko'
  | 'victory'
  | 'defeat'
  | 'round_start'
  | 'monster_roar';

export interface GameEvent {
  type: GameEventType;
  x?: number;
  y?: number;
  power?: number;
}

export interface MatchStats {
  winner: FighterId | 'draw';
  reason: 'ko' | 'timeout';
  elapsedSeconds: number;
  bestHpLeft: number;
  monsterHpLeft: number;
  damageDealt: number;
  damageTaken: number;
  maxCombo: number;
  specialsUsed: number;
  firesUsed: number;
  lowsUsed: number;
  blocksLanded: number;
}

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  monsterMaxHp: number;
  monsterDmgMult: number;
  reactionMin: number;
  reactionMax: number;
  blockChance: number;
  aggression: number; // 0..1
  postAttackPauseMin: number;
  postAttackPauseMax: number;
  specialCooldown: number;
}

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const STAGE_LEFT = 76;
export const STAGE_RIGHT = WORLD_WIDTH - 76;
export const GROUND_Y = 588; // exact visual baseline where fighters stand

export const BEST_MAX_HP = 100;
export const POWER_COOLDOWN_SECONDS = 40;
export const ROUND_DURATION_SECONDS = 99;
export const GRAVITY = 2350;
export const JUMP_VELOCITY = -900;
export const WALK_SPEED_FWD = 285;
export const WALK_SPEED_BACK = 225;
export const RUN_SPEED = 475;
export const RUN_HOLD_THRESHOLD = 0.26; // hold forward for 0.26s to transition walk -> run
export const COMBO_BUFFER_WINDOW = 0.14; // generous 140ms buffer so touch combos feel effortless
export const FIGHTER_BODY_W = 86;
export const FIGHTER_BODY_H = 166;
export const FIGHTER_CROUCH_H = 118;

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Mudah',
    monsterMaxHp: 110,
    monsterDmgMult: 0.72,
    reactionMin: 0.42,
    reactionMax: 0.72,
    blockChance: 0.16,
    aggression: 0.42,
    postAttackPauseMin: 0.85,
    postAttackPauseMax: 1.35,
    specialCooldown: 14,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    monsterMaxHp: 135,
    monsterDmgMult: 1.0,
    reactionMin: 0.24,
    reactionMax: 0.46,
    blockChance: 0.32,
    aggression: 0.62,
    postAttackPauseMin: 0.48,
    postAttackPauseMax: 0.92,
    specialCooldown: 10.5,
  },
  hard: {
    id: 'hard',
    label: 'Sulit',
    monsterMaxHp: 165,
    monsterDmgMult: 1.24,
    reactionMin: 0.14,
    reactionMax: 0.30,
    blockChance: 0.48,
    aggression: 0.80,
    postAttackPauseMin: 0.28,
    postAttackPauseMax: 0.56,
    specialCooldown: 8.2,
  },
};

export const BEST_ATTACKS: Record<AttackKind, AttackSpec> = {
  normal: {
    id: 'normal',
    duration: 0.44,
    windupEnd: 0.12,
    activeEnd: 0.28,
    damage: 9,
    chipDamage: 2,
    knockbackX: 250,
    knockbackY: -90,
    hitstun: 0.26,
    blockstun: 0.16,
    reachX: 20,
    reachW: 132,
    offsetY: -132,
    height: 82,
    hitstop: 0.042,
    shake: 0.32,
    isLow: false,
  },
  low: {
    id: 'low',
    duration: 0.52,
    windupEnd: 0.14,
    activeEnd: 0.34,
    damage: 11,
    chipDamage: 2,
    knockbackX: 280,
    knockbackY: -165,
    hitstun: 0.32,
    blockstun: 0.18,
    reachX: 16,
    reachW: 148,
    offsetY: -86,
    height: 76,
    hitstop: 0.052,
    shake: 0.42,
    isLow: true,
  },
  fire: {
    id: 'fire',
    duration: 0.54,
    windupEnd: 0.16,
    activeEnd: 0.26,
    damage: 13,
    chipDamage: 3,
    knockbackX: 330,
    knockbackY: -120,
    hitstun: 0.34,
    blockstun: 0.20,
    reachX: 46,
    reachW: 80,
    offsetY: -128,
    height: 68,
    hitstop: 0.055,
    shake: 0.45,
    isLow: false,
    isProjectile: true,
  },
  special: {
    id: 'special',
    duration: 1.08,
    windupEnd: 0.34,
    activeEnd: 0.90,
    damage: 9, // ticks 4 times for up to 36 massive damage!
    chipDamage: 2,
    knockbackX: 460,
    knockbackY: -260,
    hitstun: 0.42,
    blockstun: 0.24,
    reachX: 52,
    reachW: 880,
    offsetY: -148,
    height: 116,
    hitstop: 0.068,
    shake: 0.85,
    isLow: false,
    isBeam: true,
  },
};

export const MONSTER_ATTACKS: Record<'normal' | 'low' | 'special', AttackSpec> = {
  normal: {
    id: 'normal',
    duration: 0.62,
    windupEnd: 0.24, // readable windup telegraph
    activeEnd: 0.42,
    damage: 11,
    chipDamage: 2,
    knockbackX: 310,
    knockbackY: -130,
    hitstun: 0.28,
    blockstun: 0.18,
    reachX: 20,
    reachW: 162,
    offsetY: -162,
    height: 126,
    hitstop: 0.052,
    shake: 0.48,
    isLow: false,
  },
  low: {
    id: 'low',
    duration: 0.68,
    windupEnd: 0.28,
    activeEnd: 0.46,
    damage: 12,
    chipDamage: 2,
    knockbackX: 300,
    knockbackY: -200,
    hitstun: 0.34,
    blockstun: 0.20,
    reachX: 16,
    reachW: 174,
    offsetY: -96,
    height: 88,
    hitstop: 0.056,
    shake: 0.56,
    isLow: true,
  },
  special: {
    id: 'special',
    duration: 0.96,
    windupEnd: 0.40, // dramatic fiery crouch telegraph
    activeEnd: 0.68,
    damage: 18,
    chipDamage: 4,
    knockbackX: 460,
    knockbackY: -310,
    hitstun: 0.42,
    blockstun: 0.26,
    reachX: -48,
    reachW: 268,
    offsetY: -210,
    height: 210,
    hitstop: 0.078,
    shake: 0.88,
    isLow: false,
  },
};

export interface GameSnapshot {
  phase: GamePhase;
  difficulty: Difficulty;
  timer: number;
  best: Fighter;
  monster: Fighter;
  ai: AIState;
  projectiles: Projectile[];
  particles: Particle[];
  texts: FloatingText[];
  hitstopTimer: number;
  koSlowTimer: number;
  koDelayTimer: number;
  shakeTrauma: number;
  cameraX: number;
  cameraZoom: number;
  bannerText: string;
  bannerTimer: number;
  elapsedTime: number;
  nextUid: number;
  damageDealt: number;
  damageTaken: number;
  maxCombo: number;
  specialsUsed: number;
  firesUsed: number;
  lowsUsed: number;
  blocksLanded: number;
  stats: MatchStats | null;
  events: GameEvent[];
  ambientTime: number;
}
