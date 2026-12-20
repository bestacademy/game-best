import {
  AIState,
  DIFFICULTY_CONFIGS,
  Difficulty,
  Fighter,
  InputState,
  Projectile,
} from './types';

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function recordMove(ai: AIState, move: string) {
  ai.moveHistory.push(move);
  if (ai.moveHistory.length > 3) {
    ai.moveHistory.shift();
  }
}

function recentlyUsed(ai: AIState, move: string, lookback = 2): boolean {
  const slice = ai.moveHistory.slice(-lookback);
  return slice.includes(move);
}

export function createInitialAIState(): AIState {
  return {
    decisionTimer: 0.35,
    intent: 'idle',
    intentTimer: 0.35,
    moveHistory: [],
    postAttackPause: 0,
    specialCooldown: 6.5,
    jumpCooldown: 2.0,
    strafeDir: -1,
  };
}

/**
 * Computes Monster's virtual input + combat intent.
 * Pure function so it is deterministic and unit-testable with a seeded rng.
 */
export function updateMonsterAI(
  ai: AIState,
  monster: Fighter,
  best: Fighter,
  projectiles: Projectile[],
  difficulty: Difficulty,
  dt: number,
  rng: () => number = Math.random
): { input: InputState; triggeredAttack: 'normal' | 'low' | 'special' | null } {
  const cfg = DIFFICULTY_CONFIGS[difficulty];
  ai.specialCooldown = Math.max(0, ai.specialCooldown - dt);
  ai.jumpCooldown = Math.max(0, ai.jumpCooldown - dt);
  ai.postAttackPause = Math.max(0, ai.postAttackPause - dt);
  ai.decisionTimer = Math.max(0, ai.decisionTimer - dt);
  ai.intentTimer = Math.max(0, ai.intentTimer - dt);

  const input: InputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    attack: false,
    power: false,
  };

  let triggeredAttack: 'normal' | 'low' | 'special' | null = null;

  if (monster.state === 'ko' || best.state === 'ko') {
    return { input, triggeredAttack };
  }

  const dx = best.x - monster.x;
  const dist = Math.abs(dx);
  const towardBest = dx >= 0 ? 'right' : 'left';
  const awayBest = dx >= 0 ? 'left' : 'right';

  // Detect incoming danger (BEST attacking up close, active beam, or approaching fireball)
  const incomingProjectile = projectiles.some(
    p =>
      p.active &&
      p.owner === 'best' &&
      ((p.vx > 0 && p.x < monster.x && monster.x - p.x < 340) ||
        (p.vx < 0 && p.x > monster.x && p.x - monster.x < 340) ||
        p.kind === 'beam')
  );
  const bestAttackingClose =
    (best.state === 'attack' || best.state === 'low_attack' || best.state === 'special') &&
    dist < (best.state === 'special' ? 920 : 210);

  const isBusy =
    monster.state === 'attack' ||
    monster.state === 'low_attack' ||
    monster.state === 'special' ||
    monster.state === 'hitstun' ||
    monster.state === 'blockstun';

  if (isBusy) {
    return { input, triggeredAttack };
  }

  // Reactive defense or dodge jump when danger appears
  if ((incomingProjectile || bestAttackingClose) && ai.decisionTimer <= 0.14 && monster.y >= -1) {
    const roll = rng();
    if (incomingProjectile && best.state === 'fire_attack' && ai.jumpCooldown <= 0 && roll < 0.42) {
      input.up = true;
      input[towardBest] = true;
      ai.jumpCooldown = randRange(rng, 2.5, 4.2);
      ai.decisionTimer = randRange(rng, cfg.reactionMin, cfg.reactionMax);
      return { input, triggeredAttack };
    }
    if (roll < cfg.blockChance) {
      ai.intent = 'defend';
      ai.intentTimer = randRange(rng, 0.28, 0.55);
      ai.decisionTimer = randRange(rng, 0.26, 0.42);
      input.down = true;
      return { input, triggeredAttack };
    }
  }

  // Pick a new tactical decision when timer expires
  if (ai.decisionTimer <= 0 || ai.intentTimer <= 0) {
    const monsterHpRatio = monster.hp / Math.max(1, monster.maxHp);
    const bestHpRatio = best.hp / Math.max(1, best.maxHp);
    const desperate = monsterHpRatio < 0.35;
    const aggressiveBoost = desperate ? 0.12 : bestHpRatio < 0.35 ? 0.1 : 0;

    if (ai.postAttackPause > 0) {
      // Natural breathing room after attacks: circle, brief retreat, or guard
      const r = rng();
      if (dist < 165 && r < 0.45) {
        ai.intent = 'retreat';
        ai.intentTimer = randRange(rng, 0.24, 0.42);
      } else if (r < 0.72) {
        ai.intent = 'circle';
        ai.strafeDir = rng() < 0.5 ? -1 : 1;
        ai.intentTimer = randRange(rng, 0.28, 0.52);
      } else {
        ai.intent = 'idle';
        ai.intentTimer = randRange(rng, 0.18, 0.34);
      }
      ai.decisionTimer = ai.intentTimer;
    } else if (dist > 310) {
      // Far away: mostly close in, sometimes leap-pounce
      const r = rng();
      if (ai.jumpCooldown <= 0 && r < 0.22 + (desperate ? 0.1 : 0)) {
        ai.intent = 'jump';
        ai.intentTimer = 0.45;
        ai.jumpCooldown = randRange(rng, 2.8, 4.6);
        recordMove(ai, 'jump');
      } else {
        ai.intent = 'approach';
        ai.intentTimer = randRange(rng, 0.34, 0.62);
      }
      ai.decisionTimer = randRange(rng, cfg.reactionMin, cfg.reactionMax);
    } else if (dist > 175) {
      // Mid-range footsies: close distance, special eruption, low leap, or defend
      const r = rng();
      if (
        ai.specialCooldown <= 0 &&
        dist < 255 &&
        !recentlyUsed(ai, 'special', 2) &&
        r < 0.30 + aggressiveBoost
      ) {
        ai.intent = 'special';
        ai.intentTimer = 0.2;
        recordMove(ai, 'special');
      } else if (ai.jumpCooldown <= 0 && r < 0.24) {
        ai.intent = 'jump';
        ai.intentTimer = 0.42;
        ai.jumpCooldown = randRange(rng, 3.0, 5.0);
        recordMove(ai, 'jump');
      } else if (r < 0.68 + cfg.aggression * 0.2) {
        ai.intent = 'approach';
        ai.intentTimer = randRange(rng, 0.24, 0.44);
      } else {
        ai.intent = 'circle';
        ai.intentTimer = randRange(rng, 0.25, 0.42);
      }
      ai.decisionTimer = randRange(rng, cfg.reactionMin, cfg.reactionMax);
    } else {
      // Close combat range: choose varied attacks, occasional block or retreat
      const r = rng();
      const attackProb = Math.min(0.88, cfg.aggression + aggressiveBoost);
      if (r < attackProb) {
        // Choose among normal, low, special — avoiding repeating the exact last attack!
        const candidates: Array<'normal' | 'low' | 'special'> = [];
        if (!recentlyUsed(ai, 'normal', 1)) candidates.push('normal');
        if (!recentlyUsed(ai, 'low', 1)) candidates.push('low');
        if (ai.specialCooldown <= 0 && !recentlyUsed(ai, 'special', 2)) candidates.push('special');
        if (candidates.length === 0) {
          candidates.push(ai.moveHistory[ai.moveHistory.length - 1] === 'low' ? 'normal' : 'low');
        }
        // Weight special slightly lower unless desperate or close to ready
        let choice: 'normal' | 'low' | 'special' = candidates[Math.floor(rng() * candidates.length)];
        if (choice === 'special' && rng() < 0.42 && candidates.length > 1) {
          const nonSpec = candidates.filter(c => c !== 'special');
          choice = nonSpec[Math.floor(rng() * nonSpec.length)];
        }
        ai.intent = choice === 'normal' ? 'attack' : choice;
        ai.intentTimer = 0.22;
        recordMove(ai, choice);
      } else if (r < attackProb + 0.16) {
        ai.intent = 'defend';
        ai.intentTimer = randRange(rng, 0.28, 0.48);
      } else {
        ai.intent = 'retreat';
        ai.intentTimer = randRange(rng, 0.22, 0.38);
      }
      ai.decisionTimer = randRange(rng, cfg.reactionMin, cfg.reactionMax);
    }
  }

  // Translate current intent into controls / attack trigger
  switch (ai.intent) {
    case 'approach':
      input[towardBest] = true;
      break;
    case 'retreat':
      input[awayBest] = true;
      break;
    case 'circle':
      if (dist > 235) input[towardBest] = true;
      else if (dist < 135) input[awayBest] = true;
      break;
    case 'defend':
      input.down = true;
      break;
    case 'jump':
      if (monster.y >= -1) {
        input.up = true;
      }
      input[towardBest] = true;
      ai.intent = 'approach';
      ai.intentTimer = 0.25;
      break;
    case 'attack':
    case 'low':
    case 'special':
      if (monster.y >= -1) {
        triggeredAttack = ai.intent === 'attack' ? 'normal' : ai.intent;
        if (ai.intent === 'special') {
          ai.specialCooldown = cfg.specialCooldown;
        }
        ai.postAttackPause = randRange(rng, cfg.postAttackPauseMin, cfg.postAttackPauseMax);
        ai.intent = 'idle';
        ai.intentTimer = 0.2;
        ai.decisionTimer = ai.postAttackPause;
      }
      break;
    default:
      break;
  }

  return { input, triggeredAttack };
}
