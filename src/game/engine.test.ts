import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGameSnapshot,
  createInputBuffer,
  resolveBestAttackKind,
  startMatch,
  stepGame,
} from './engine';
import { updateMonsterAI } from './ai';
import { InputState, POWER_COOLDOWN_SECONDS, STAGE_RIGHT } from './types';

function idleInput(): InputState {
  return { left: false, right: false, up: false, down: false, attack: false, power: false };
}

function stepSeconds(
  snap: ReturnType<typeof createGameSnapshot>,
  inputFn: (t: number) => InputState,
  buffer: ReturnType<typeof createInputBuffer>,
  seconds: number,
  rng: () => number = () => 0.5
) {
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    stepGame(snap, inputFn(i * dt), buffer, dt, rng);
  }
}

test('resolveBestAttackKind cleanly distinguishes normal, low, and fire combos', () => {
  const buf = createInputBuffer();
  assert.equal(resolveBestAttackKind({ ...idleInput(), attack: true }, buf, 1), 'normal');
  assert.equal(resolveBestAttackKind({ ...idleInput(), down: true, attack: true }, buf, 1), 'low');
  assert.equal(resolveBestAttackKind({ ...idleInput(), right: true, attack: true }, buf, 1), 'fire');
  // Holding backward while attacking does NOT trigger fire attack
  assert.equal(resolveBestAttackKind({ ...idleInput(), left: true, attack: true }, buf, 1), 'normal');
  // When facing left, left is forward!
  assert.equal(resolveBestAttackKind({ ...idleInput(), left: true, attack: true }, buf, -1), 'fire');
});

test('hold forward escalates BEST from walk to faster run', () => {
  const snap = createGameSnapshot('normal', 'playing');
  const buf = createInputBuffer();
  snap.monster.x = STAGE_RIGHT; // keep far away

  // Step 0.12s holding right -> walking
  stepSeconds(snap, () => ({ ...idleInput(), right: true }), buf, 0.12);
  assert.equal(snap.best.state, 'walk');
  assert.equal(snap.best.isRunning, false);
  const walkVx = snap.best.vx;

  // Continue holding right past 0.26s threshold -> running faster!
  stepSeconds(snap, () => ({ ...idleInput(), right: true }), buf, 0.25);
  assert.equal(snap.best.state, 'run');
  assert.equal(snap.best.isRunning, true);
  assert.ok(snap.best.vx > walkVx * 1.4, `Expected run vx (${snap.best.vx}) > walk vx (${walkVx})`);
});

test('BEST jump arcs upward and lands cleanly on floor y=0', () => {
  const snap = createGameSnapshot('normal', 'playing');
  const buf = createInputBuffer();
  snap.monster.x = 1100;

  stepSeconds(snap, (t) => ({ ...idleInput(), up: t < 0.05 }), buf, 0.25);
  assert.ok(snap.best.y < -80, `Expected BEST airborne, got y=${snap.best.y}`);
  assert.equal(snap.best.state, 'jump');

  stepSeconds(snap, () => idleInput(), buf, 0.9);
  assert.equal(snap.best.y, 0);
  assert.equal(snap.best.state, 'idle');
});

test('BAWAH + ATTACK triggers low attack combo and hits close Monster', () => {
  const snap = createGameSnapshot('normal', 'playing');
  const buf = createInputBuffer();
  snap.best.x = 500;
  snap.monster.x = 605;
  snap.monster.state = 'idle';
  snap.ai.decisionTimer = 5;
  snap.ai.intentTimer = 5;
  const startHp = snap.monster.hp;

  stepSeconds(
    snap,
    (t) => ({ ...idleInput(), down: t < 0.15, attack: t >= 0.02 && t < 0.08 }),
    buf,
    0.45,
    () => 0.99
  );
  assert.equal(snap.lowsUsed, 1);
  assert.ok(snap.monster.hp < startHp, 'Low kick must reduce Monster HP');
});

test('MAJU + ATTACK launches fireball projectile that travels and damages Monster', () => {
  const snap = createGameSnapshot('normal', 'playing');
  const buf = createInputBuffer();
  snap.best.x = 240;
  snap.monster.x = 760;
  snap.ai.decisionTimer = 5;
  snap.ai.intentTimer = 5;
  const startHp = snap.monster.hp;

  stepSeconds(
    snap,
    (t) => ({ ...idleInput(), right: t < 0.18, attack: t >= 0.04 && t < 0.1 }),
    buf,
    0.25,
    () => 0.99
  );
  assert.equal(snap.firesUsed, 1);
  assert.ok(
    snap.projectiles.some((p) => p.active && p.kind === 'fireball'),
    'Expected active fireball projectile'
  );

  // Let fireball fly across the arena and hit Monster
  stepSeconds(snap, () => idleInput(), buf, 1.1, () => 0.99);
  assert.ok(snap.monster.hp < startHp, 'Fireball must hit and damage Monster');
});

test('POWER special move deals multi-hit beam damage and enforces 40s cooldown', () => {
  const snap = createGameSnapshot('normal', 'playing');
  const buf = createInputBuffer();
  snap.best.x = 240;
  snap.monster.x = 620;
  snap.ai.decisionTimer = 5;
  snap.ai.intentTimer = 5;
  const startHp = snap.monster.hp;

  assert.equal(snap.best.powerCooldown, 0);
  stepSeconds(snap, (t) => ({ ...idleInput(), power: t < 0.08 }), buf, 1.25, () => 0.99);
  assert.equal(snap.specialsUsed, 1);
  assert.ok(snap.monster.hp <= startHp - 20, `Expected heavy beam damage, hp=${snap.monster.hp}/${startHp}`);
  assert.ok(
    snap.best.powerCooldown > POWER_COOLDOWN_SECONDS - 2.0,
    `Expected ~40s cooldown, got ${snap.best.powerCooldown}`
  );

  // Attempting to cast POWER again during cooldown does NOT fire another special
  stepSeconds(snap, (t) => ({ ...idleInput(), power: t < 0.08 }), buf, 0.5, () => 0.99);
  assert.equal(snap.specialsUsed, 1);
});

test('DEFEND reduces incoming damage significantly compared to unguarded hit', () => {
  const runHitTest = (blocking: boolean) => {
    const snap = createGameSnapshot('normal', 'playing');
    const buf = createInputBuffer();
    snap.best.x = 500;
    snap.monster.x = 610;
    snap.monster.state = 'attack';
    snap.monster.stateTime = 0.22; // just before active window
    snap.monster.facing = -1;
    snap.monster.hitRegistered = false;
    snap.ai.decisionTimer = 5;
    snap.ai.intentTimer = 5;
    const startHp = snap.best.hp;
    stepSeconds(snap, () => ({ ...idleInput(), down: blocking }), buf, 0.35, () => 0.99);
    return startHp - snap.best.hp;
  };

  const unguardedDmg = runHitTest(false);
  const blockedDmg = runHitTest(true);
  assert.ok(unguardedDmg >= 8, `Expected unguarded damage >= 8, got ${unguardedDmg}`);
  assert.ok(blockedDmg < unguardedDmg * 0.5, `Expected blocked (${blockedDmg}) < 50% of unguarded (${unguardedDmg})`);
});

test('Monster AI approaches when far, attacks with variety, and tracks facing', () => {
  const snap = createGameSnapshot('hard', 'playing');
  snap.best.x = 200;
  snap.monster.x = 850;
  snap.ai.decisionTimer = 0;

  const far = updateMonsterAI(snap.ai, snap.monster, snap.best, [], 'hard', 0.016, () => 0.8);
  assert.equal(far.input.left, true, 'Monster should move left toward BEST when far away');

  // Close combat variety check (never repeat exact same attack back to back)
  snap.monster.x = 320;
  snap.ai.postAttackPause = 0;
  const seen = new Set<string>();
  for (let i = 0; i < 8; i++) {
    snap.ai.decisionTimer = 0;
    snap.ai.intentTimer = 0;
    snap.ai.postAttackPause = 0;
    const out = updateMonsterAI(snap.ai, snap.monster, snap.best, [], 'hard', 0.016, () => 0.1 + (i % 3) * 0.15);
    if (out.triggeredAttack) seen.add(out.triggeredAttack);
  }
  assert.ok(seen.size >= 2, `Expected AI attack variety >= 2 moves, saw: ${[...seen].join(', ')}`);
});

test('Match reaches victory on KO and restart cleanly resets HP, timer, and cooldown', () => {
  const snap = createGameSnapshot('easy', 'playing');
  const buf = createInputBuffer();
  snap.best.x = 400;
  snap.monster.x = 500;
  snap.monster.hp = 5;
  snap.ai.decisionTimer = 5;
  snap.ai.intentTimer = 5;

  stepSeconds(snap, (t) => ({ ...idleInput(), attack: t < 0.06 }), buf, 2.3, () => 0.99);
  assert.equal(snap.phase, 'victory');
  assert.equal(snap.monster.state, 'ko');
  assert.ok(snap.monster.stateTime > 0.5, 'Expected KO sprite animation to advance');
  assert.ok(snap.stats !== null && snap.stats.winner === 'best');

  startMatch(snap, 'normal');
  assert.equal(snap.phase, 'playing');
  assert.equal(snap.best.hp, 100);
  assert.equal(snap.monster.hp, 135);
  assert.equal(snap.best.powerCooldown, 0);
  assert.equal(Math.round(snap.timer), 99);
});

test('BEST enters and stays in ko state when defeated', () => {
  const snap = createGameSnapshot('normal', 'playing');
  const buf = createInputBuffer();
  snap.best.x = 500;
  snap.best.hp = 5;
  snap.monster.x = 605;
  snap.monster.state = 'attack';
  snap.monster.stateTime = 0.22;
  snap.monster.facing = -1;
  snap.monster.hitRegistered = false;
  snap.ai.decisionTimer = 5;
  snap.ai.intentTimer = 5;

  stepSeconds(snap, () => idleInput(), buf, 2.3, () => 0.99);
  assert.equal(snap.phase, 'defeat');
  assert.equal(snap.best.state, 'ko');
  assert.ok(snap.best.stateTime > 0.5, 'Expected BEST KO sprite animation to advance');
});
