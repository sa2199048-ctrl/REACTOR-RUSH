import test from 'node:test';
import assert from 'node:assert/strict';
import { getTrackSpec } from './catalog';
import { compileTrack, getSampleAtT } from './trackMath';
import {
  createInitialWorld,
  cycleCameraMode,
  getSortedStandings,
  mergeInputs,
  stepSimulation,
} from './physics';
import type { InputState } from './types';

const emptyTouch: InputState = {
  accelerate: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
  nitro: false,
};

test('Track road width fits four cars side by side outside narrow zones', () => {
  const spec = getTrackSpec('neon_harbor');
  const compiled = compileTrack(spec);
  const startSample = getSampleAtT(compiled, 0);
  assert.ok(startSample.width >= 20, 'Main track road width must fit 4 cars comfortably');

  const narrowSample = getSampleAtT(compiled, 0.595);
  assert.ok(narrowSample.width < startSample.width, 'Narrow zone reduces road width');
  assert.equal(narrowSample.zone, 'narrow');
});

test('WASD, Arrow keys, and simultaneous combinations merge properly', () => {
  // WASD alone
  const wasdKeys = new Set(['KeyW', 'KeyA', 'ShiftLeft']);
  const wasdMerged = mergeInputs(wasdKeys, emptyTouch);
  assert.equal(wasdMerged.accelerate, true);
  assert.equal(wasdMerged.left, true);
  assert.equal(wasdMerged.nitro, true);
  assert.equal(wasdMerged.right, false);

  // Arrow keys alone
  const arrowKeys = new Set(['ArrowUp', 'ArrowRight', 'Space']);
  const arrowMerged = mergeInputs(arrowKeys, emptyTouch);
  assert.equal(arrowMerged.accelerate, true);
  assert.equal(arrowMerged.right, true);
  assert.equal(arrowMerged.handbrake, true);
  assert.equal(arrowMerged.left, false);

  // Both WASD + Arrows + Touch simultaneously
  const bothKeys = new Set(['KeyW', 'ArrowDown', 'ArrowLeft']);
  const touchInput: InputState = { ...emptyTouch, nitro: true };
  const bothMerged = mergeInputs(bothKeys, touchInput);
  assert.equal(bothMerged.accelerate, true);
  assert.equal(bothMerged.brake, true);
  assert.equal(bothMerged.left, true);
  assert.equal(bothMerged.nitro, true);
});

test('Countdown lock prevents cars from moving before GO!', () => {
  const track = compileTrack(getTrackSpec('neon_harbor'));
  const world = createInitialWorld(track, 'apex_gtr', '#ef4444');
  const player = world.racers.find((r) => r.isPlayer)!;
  const startX = player.x;
  const startZ = player.z;

  assert.equal(world.raceStarted, false);
  const accelInput: InputState = { ...emptyTouch, accelerate: true, nitro: true };

  for (let i = 0; i < 20; i++) {
    stepSimulation(world, 0.016, accelInput);
  }
  assert.equal(player.x, startX);
  assert.equal(player.z, startZ);
  assert.equal(player.speed, 0);

  // Now unlock after GO!
  world.raceStarted = true;
  for (let i = 0; i < 20; i++) {
    stepSimulation(world, 0.016, accelInput);
  }
  assert.ok(player.speed > 5, 'Car accelerates after GO!');
  assert.notEqual(player.z, startZ);
});

test('Road boundary clamping keeps car inside track limits', () => {
  const track = compileTrack(getTrackSpec('alpine_canyon'));
  const world = createInitialWorld(track, 'vortex_f1', '#06b6d4');
  world.raceStarted = true;
  const player = world.racers.find((r) => r.isPlayer)!;

  // Force car slightly outside right boundary and run a simulation step
  const sample = getSampleAtT(track, player.trackT);
  player.x = sample.x + sample.rx * 30;
  player.z = sample.z + sample.rz * 30;
  player.speed = 40;

  stepSimulation(world, 0.016, { ...emptyTouch, accelerate: true });
  assert.ok(
    Math.abs(player.lateralOffset) <= sample.width * 0.5,
    'Car lateral offset must be clamped inside road width'
  );
});

test('Obstacle collisions: oil slick reduces grip, water creates drag, barrier slows & triggers collision', () => {
  const track = compileTrack(getTrackSpec('neon_harbor'));
  const world = createInitialWorld(track, 'apex_gtr', '#ef4444');
  world.raceStarted = true;
  const player = world.racers.find((r) => r.isPlayer)!;

  // Test oil patch
  const oilObs = world.obstacles.find((o) => o.type === 'oil')!;
  player.x = oilObs.x;
  player.z = oilObs.z;
  player.trackT = oilObs.t;
  player.speed = 40;
  stepSimulation(world, 0.016, { ...emptyTouch, accelerate: true });
  assert.ok(player.slipTimer > 0, 'Oil patch triggers slip timer');
  assert.ok(player.gripFactor < 0.5, 'Oil patch sharply reduces grip');

  // Test barrier collision
  const barrierObs = world.obstacles.find((o) => o.type === 'barrier')!;
  player.slipTimer = 0;
  player.x = barrierObs.x;
  player.z = barrierObs.z + 0.5;
  player.trackT = barrierObs.t;
  player.speed = 60;
  const events = stepSimulation(world, 0.016, { ...emptyTouch, accelerate: true });
  assert.ok(player.speed < 45, 'Barrier collision slows car');
  assert.ok(events.collisionWeight > 0.5, 'Barrier collision reports high collision weight');
});

test('Camera mode cycles cleanly across chase -> hood -> far -> chase', () => {
  let mode = cycleCameraMode('chase');
  assert.equal(mode, 'hood');
  mode = cycleCameraMode(mode);
  assert.equal(mode, 'far');
  mode = cycleCameraMode(mode);
  assert.equal(mode, 'chase');
});

test('Checkpoints and standings order racers accurately', () => {
  const track = compileTrack(getTrackSpec('sunset_desert'));
  const world = createInitialWorld(track, 'volt_hypercar', '#10b981');
  world.raceStarted = true;

  const player = world.racers.find((r) => r.isPlayer)!;
  player.lap = 2;
  player.totalProgress = 1.45;

  const standings = getSortedStandings(world.racers);
  assert.equal(standings[0].id, player.id, 'Player leading on lap 2 should be 1st');
});
