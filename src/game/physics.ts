import { CAR_CATALOG, getCarSpec } from './catalog';
import { CompiledTrack, getSampleAtT, projectOntoTrack } from './trackMath';
import type {
  ActiveObstacle,
  CameraMode,
  InputState,
  RacerState,
  TrafficVehicle,
} from './types';

export interface SimWorld {
  track: CompiledTrack;
  racers: RacerState[];
  obstacles: ActiveObstacle[];
  traffic: TrafficVehicle[];
  raceStarted: boolean;
  elapsedRaceMs: number;
  lastSurfaceWarning: 'OIL SLICK!' | 'HYDROPLANE' | 'NARROW ZONE' | 'COLLISION' | null;
  surfaceWarningTimer: number;
}

export function mergeInputs(keys: Set<string>, touch: InputState): InputState {
  const accelerate =
    touch.accelerate || keys.has('KeyW') || keys.has('ArrowUp');
  const brake =
    touch.brake || keys.has('KeyS') || keys.has('ArrowDown');
  const left =
    touch.left || keys.has('KeyA') || keys.has('ArrowLeft');
  const right =
    touch.right || keys.has('KeyD') || keys.has('ArrowRight');
  const handbrake =
    touch.handbrake || keys.has('Space');
  const nitro =
    touch.nitro || keys.has('ShiftLeft') || keys.has('ShiftRight');

  return { accelerate, brake, left, right, handbrake, nitro };
}

export function cycleCameraMode(current: CameraMode): CameraMode {
  if (current === 'chase') return 'hood';
  if (current === 'hood') return 'far';
  return 'chase';
}

export function createInitialWorld(
  track: CompiledTrack,
  playerCarId: string,
  playerColor: string,
  playerName = 'YOU',
  remotePlayers: Array<{ id: string; name: string; carId: string; color: string }> = []
): SimWorld {
  const racers: RacerState[] = [];
  const totalSlots = 4;

  // Grid positions behind start line (t=0): staggered 2x2 grid
  const gridSlots = [
    { t: 0.986, lateral: -3.8 },
    { t: 0.986, lateral: 3.8 },
    { t: 0.974, lateral: -3.8 },
    { t: 0.974, lateral: 3.8 },
  ];

  const aiNames = ['K. Tanaka', 'M. Vance', 'L. Rossi', 'S. Lindqvist'];
  const aiColors = ['#3b82f6', '#f59e0b', '#10b981', '#a855f7'];

  // Player starts P4 on grid (slot 3) in solo, or ordered slot in multiplayer
  const participants: Array<{
    id: string;
    name: string;
    carId: string;
    color: string;
    isPlayer: boolean;
    isRemote: boolean;
  }> = [];

  for (const rp of remotePlayers.slice(0, 3)) {
    participants.push({
      id: rp.id,
      name: rp.name,
      carId: rp.carId,
      color: rp.color,
      isPlayer: false,
      isRemote: true,
    });
  }

  // Fill remaining AI slots up to 3 opponents
  let aiIdx = 0;
  while (participants.length < totalSlots - 1) {
    const aiCar = CAR_CATALOG[(aiIdx + 1) % CAR_CATALOG.length];
    participants.push({
      id: `ai_${aiIdx + 1}`,
      name: aiNames[aiIdx % aiNames.length],
      carId: aiCar.id,
      color: aiColors[aiIdx % aiColors.length],
      isPlayer: false,
      isRemote: false,
    });
    aiIdx++;
  }

  // Player in last grid slot
  participants.push({
    id: 'player',
    name: playerName,
    carId: playerCarId,
    color: playerColor,
    isPlayer: true,
    isRemote: false,
  });

  participants.forEach((p, idx) => {
    const slot = gridSlots[idx];
    const sample = getSampleAtT(track, slot.t);
    const x = sample.x + sample.rx * slot.lateral;
    const z = sample.z + sample.rz * slot.lateral;
    const heading = Math.atan2(sample.tx, sample.tz);

    racers.push({
      id: p.id,
      name: p.name,
      carId: p.carId,
      color: p.color,
      isPlayer: p.isPlayer,
      isRemote: p.isRemote,
      x,
      y: sample.y,
      z,
      vx: 0,
      vz: 0,
      heading,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      nitro: 100,
      isNitroActive: false,
      gripFactor: 1,
      slipTimer: 0,
      splashTimer: 0,
      impactFlashTimer: 0,
      trackT: slot.t,
      lateralOffset: slot.lateral,
      lap: 1,
      nextCheckpoint: 0,
      totalProgress: slot.t - 1, // slightly behind line
      finished: false,
      finishTimeMs: null,
      bestLapMs: null,
      lapStartMs: 0,
      topSpeedKmh: 0,
      aiTargetLane: (idx % 2 === 0 ? -1 : 1) * (2.5 + idx * 0.8),
      aiSpeedScale: 0.87 + idx * 0.035,
    });
  });

  // Build world obstacles from track spec
  const obstacles: ActiveObstacle[] = track.spec.obstacles.map((def) => {
    const s = getSampleAtT(track, def.t);
    const lateral = def.lateralFrac * (s.width * 0.5);
    return {
      id: def.id,
      type: def.type,
      t: def.t,
      x: s.x + s.rx * lateral,
      y: s.y,
      z: s.z + s.rz * lateral,
      heading: Math.atan2(s.tx, s.tz),
      radius: def.radius,
      knocked: false,
      knockTimer: 0,
      vx: 0,
      vz: 0,
    };
  });

  // Build moving traffic vehicles spread across track (never on starting grid t > 0.92 or t < 0.12)
  const trafficColors = ['#cbd5e1', '#64748b', '#94a3b8', '#e2e8f0', '#475569'];
  const traffic: TrafficVehicle[] = [];
  const count = track.spec.trafficCount;
  for (let i = 0; i < count; i++) {
    const t = 0.15 + (i / Math.max(1, count)) * 0.72;
    const s = getSampleAtT(track, t);
    const laneSide = i % 2 === 0 ? 1 : -1;
    const lateralOffset = laneSide * (s.width * 0.27);
    traffic.push({
      id: `traffic_${i}`,
      t,
      lateralOffset,
      speed: 20 + (i % 3) * 4,
      x: s.x + s.rx * lateralOffset,
      y: s.y,
      z: s.z + s.rz * lateralOffset,
      heading: Math.atan2(s.tx, s.tz),
      color: trafficColors[i % trafficColors.length],
      radius: 1.9,
    });
  }

  return {
    track,
    racers,
    obstacles,
    traffic,
    raceStarted: false,
    elapsedRaceMs: 0,
    lastSurfaceWarning: null,
    surfaceWarningTimer: 0,
  };
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export interface StepEvents {
  collisionWeight: number; // 0..1
  splash: boolean;
  lapCompleted: boolean;
  finished: boolean;
  checkpointReached: boolean;
}

export function stepSimulation(
  world: SimWorld,
  rawDt: number,
  playerInput: InputState
): StepEvents {
  const dt = Math.min(rawDt, 0.05);
  const events: StepEvents = {
    collisionWeight: 0,
    splash: false,
    lapCompleted: false,
    finished: false,
    checkpointReached: false,
  };

  if (world.surfaceWarningTimer > 0) {
    world.surfaceWarningTimer = Math.max(0, world.surfaceWarningTimer - dt);
    if (world.surfaceWarningTimer === 0) {
      world.lastSurfaceWarning = null;
    }
  }

  // Update knocked cones & reset them after a few seconds
  for (const obs of world.obstacles) {
    if (obs.knocked) {
      obs.x += obs.vx * dt;
      obs.z += obs.vz * dt;
      obs.vx *= Math.exp(-3.5 * dt);
      obs.vz *= Math.exp(-3.5 * dt);
      obs.knockTimer -= dt;
      if (obs.knockTimer <= 0) {
        // Respawn at original track spot for next lap
        const def = world.track.spec.obstacles.find((o) => o.id === obs.id);
        if (def) {
          const s = getSampleAtT(world.track, def.t);
          const lat = def.lateralFrac * (s.width * 0.5);
          obs.x = s.x + s.rx * lat;
          obs.y = s.y;
          obs.z = s.z + s.rz * lat;
          obs.knocked = false;
          obs.vx = 0;
          obs.vz = 0;
        }
      }
    }
  }

  // Cars are strictly locked before GO!
  if (!world.raceStarted) {
    return events;
  }

  world.elapsedRaceMs += dt * 1000;

  // Move traffic vehicles along track spline
  for (const tv of world.traffic) {
    const dtParam = (tv.speed * dt) / Math.max(100, world.track.totalLength);
    tv.t = (tv.t + dtParam) % 1;
    const s = getSampleAtT(world.track, tv.t);
    const maxLat = s.width * 0.5 - 2.3;
    const clampedLat = Math.max(-maxLat, Math.min(maxLat, tv.lateralOffset));
    tv.x = s.x + s.rx * clampedLat;
    tv.y = s.y;
    tv.z = s.z + s.rz * clampedLat;
    tv.heading = Math.atan2(s.tx, s.tz);
  }

  // Step each racer
  for (const racer of world.racers) {
    if (racer.isRemote) {
      // Remote multiplayer racers are updated via network snapshots; just spin wheels
      racer.wheelSpin += racer.speed * dt * 1.4;
      continue;
    }

    const carSpec = getCarSpec(racer.carId);
    const input = racer.isPlayer
      ? racer.finished
        ? { accelerate: false, brake: true, left: false, right: false, handbrake: false, nitro: false }
        : playerInput
      : computeAiInput(world, racer);

    if (racer.slipTimer > 0) racer.slipTimer = Math.max(0, racer.slipTimer - dt);
    if (racer.splashTimer > 0) racer.splashTimer = Math.max(0, racer.splashTimer - dt);
    if (racer.impactFlashTimer > 0) racer.impactFlashTimer = Math.max(0, racer.impactFlashTimer - dt);

    // Determine effective grip
    let grip = carSpec.grip;
    if (racer.slipTimer > 0) {
      grip = 0.34;
    } else if (racer.splashTimer > 0) {
      grip = 0.68;
    }
    if (input.handbrake) {
      grip *= 0.62;
    }
    racer.gripFactor = grip;

    // Nitro handling
    const canNitro = input.nitro && racer.nitro > 1 && input.accelerate && !racer.finished;
    racer.isNitroActive = canNitro;
    if (canNitro) {
      racer.nitro = Math.max(0, racer.nitro - 28 * dt);
    } else {
      racer.nitro = Math.min(100, racer.nitro + 6.5 * dt);
    }

    const nitroBoost = canNitro ? 1 + (carSpec.nitroPower / 100) * 0.36 : 1;
    const topSpeed = carSpec.maxSpeedUnits * nitroBoost * (racer.isPlayer ? 1 : racer.aiSpeedScale);

    // Longitudinal acceleration / braking
    if (input.accelerate) {
      const accelFactor = canNitro ? 1.45 : 1.0;
      racer.speed += carSpec.accelForce * accelFactor * dt;
    } else if (input.brake) {
      if (racer.speed > 1.5) {
        racer.speed -= carSpec.accelForce * 1.65 * dt;
      } else {
        // Reverse
        racer.speed -= carSpec.accelForce * 0.75 * dt;
      }
    } else {
      // Natural rolling resistance
      racer.speed *= Math.exp(-0.95 * dt);
    }

    if (input.handbrake && racer.speed > 4) {
      racer.speed *= Math.exp(-1.4 * dt);
    }

    // Water drag
    if (racer.splashTimer > 0) {
      racer.speed *= Math.exp(-0.85 * dt);
    }

    // Clamp max forward and reverse speed
    racer.speed = Math.max(-22, Math.min(topSpeed, racer.speed));

    // Track speed stat
    const kmh = Math.round((Math.abs(racer.speed) / carSpec.maxSpeedUnits) * carSpec.topSpeedKmh);
    if (racer.isPlayer && kmh > racer.topSpeedKmh) {
      racer.topSpeedKmh = kmh;
    }

    // Steering
    let steerInput = 0;
    if (input.left) steerInput += 1;
    if (input.right) steerInput -= 1;

    // Smooth visual steering angle
    const targetSteerAngle = steerInput * 0.42;
    racer.steerAngle += (targetSteerAngle - racer.steerAngle) * Math.min(1, 14 * dt);

    const speedRatio = Math.min(1, Math.abs(racer.speed) / 14);
    const reverseSign = racer.speed >= -0.1 ? 1 : -1;
    const handbrakeTurnBoost = input.handbrake ? 1.28 : 1.0;
    const slipYawWobble =
      racer.slipTimer > 0 ? Math.sin(world.elapsedRaceMs * 0.015) * 0.65 : 0;

    racer.heading = normalizeAngle(
      racer.heading +
        (steerInput * carSpec.turnRate * speedRatio * reverseSign * handbrakeTurnBoost +
          slipYawWobble) *
          dt
    );

    // Lateral velocity blending for drift / oil grip feel
    const forwardX = Math.sin(racer.heading);
    const forwardZ = Math.cos(racer.heading);
    const targetVx = forwardX * racer.speed;
    const targetVz = forwardZ * racer.speed;

    const lateralBlend = Math.min(1, (2.2 + grip * 10.5) * dt);
    racer.vx += (targetVx - racer.vx) * lateralBlend;
    racer.vz += (targetVz - racer.vz) * lateralBlend;

    racer.x += racer.vx * dt;
    racer.z += racer.vz * dt;
    racer.wheelSpin += racer.speed * dt * 1.4;

    // Project onto track spline & enforce road boundaries
    const prevT = racer.trackT;
    const proj = projectOntoTrack(world.track, racer.x, racer.z, prevT);
    const sample = proj.sample;
    const halfWidth = sample.width * 0.5;
    const carHalfWidth = 1.15;
    const maxLateral = halfWidth - carHalfWidth;

    if (racer.isPlayer && sample.zone === 'narrow') {
      if (!world.lastSurfaceWarning) {
        world.lastSurfaceWarning = 'NARROW ZONE';
        world.surfaceWarningTimer = 0.6;
      }
    }

    if (Math.abs(proj.lateralOffset) > maxLateral) {
      const clampedLat = Math.sign(proj.lateralOffset) * maxLateral;
      racer.x = sample.x + sample.rx * clampedLat;
      racer.z = sample.z + sample.rz * clampedLat;

      // Gently align heading along road and apply barrier scrape friction
      const roadHeading = Math.atan2(sample.tx, sample.tz);
      const diff = normalizeAngle(roadHeading - racer.heading);
      racer.heading = normalizeAngle(racer.heading + diff * 0.35);
      racer.speed *= 0.88;
      racer.vx = Math.sin(racer.heading) * racer.speed;
      racer.vz = Math.cos(racer.heading) * racer.speed;
      racer.lateralOffset = clampedLat;
      if (racer.isPlayer && Math.abs(racer.speed) > 16) {
        events.collisionWeight = Math.max(events.collisionWeight, 0.35);
      }
    } else {
      racer.lateralOffset = proj.lateralOffset;
    }

    racer.y = sample.y;
    racer.trackT = proj.t;

    // Check obstacle collisions
    for (const obs of world.obstacles) {
      if (obs.knocked) continue;
      const dx = racer.x - obs.x;
      const dz = racer.z - obs.z;
      const hitDist = obs.radius + 1.15;
      const dSq = dx * dx + dz * dz;
      if (dSq < hitDist * hitDist) {
        if (obs.type === 'cone') {
          obs.knocked = true;
          obs.knockTimer = 4.0;
          const len = Math.sqrt(dSq) || 1;
          obs.vx = (-dx / len) * Math.max(12, Math.abs(racer.speed) * 0.8);
          obs.vz = (-dz / len) * Math.max(12, Math.abs(racer.speed) * 0.8);
          racer.speed *= 0.94;
          if (racer.isPlayer) events.collisionWeight = Math.max(events.collisionWeight, 0.2);
        } else if (obs.type === 'oil') {
          if (racer.slipTimer <= 0.1) {
            racer.slipTimer = 1.35;
            racer.gripFactor = 0.34;
            if (racer.isPlayer) {
              world.lastSurfaceWarning = 'OIL SLICK!';
              world.surfaceWarningTimer = 1.35;
            }
          }
        } else if (obs.type === 'water') {
          if (racer.splashTimer <= 0.1) {
            racer.splashTimer = 0.85;
            racer.gripFactor = 0.68;
            if (racer.isPlayer) {
              events.splash = true;
              world.lastSurfaceWarning = 'HYDROPLANE';
              world.surfaceWarningTimer = 0.9;
            }
          }
        } else {
          // barrier or construction zone: solid deflection
          const dist = Math.sqrt(dSq) || 0.01;
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = hitDist - dist + 0.15;
          racer.x += nx * overlap;
          racer.z += nz * overlap;
          racer.speed *= 0.54;
          racer.vx = Math.sin(racer.heading) * racer.speed + nx * 6;
          racer.vz = Math.cos(racer.heading) * racer.speed + nz * 6;
          racer.impactFlashTimer = 0.25;
          if (racer.isPlayer) {
            events.collisionWeight = Math.max(events.collisionWeight, 0.85);
            world.lastSurfaceWarning = 'COLLISION';
            world.surfaceWarningTimer = 0.7;
          }
        }
      }
    }

    // Check moving traffic vehicle collisions
    for (const tv of world.traffic) {
      const dx = racer.x - tv.x;
      const dz = racer.z - tv.z;
      const hitDist = tv.radius + 1.25;
      const dSq = dx * dx + dz * dz;
      if (dSq < hitDist * hitDist) {
        const dist = Math.sqrt(dSq) || 0.01;
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = hitDist - dist + 0.2;
        racer.x += nx * overlap;
        racer.z += nz * overlap;
        racer.speed *= 0.52;
        racer.vx = Math.sin(racer.heading) * racer.speed + nx * 8;
        racer.vz = Math.cos(racer.heading) * racer.speed + nz * 8;
        racer.impactFlashTimer = 0.28;
        if (racer.isPlayer) {
          events.collisionWeight = Math.max(events.collisionWeight, 0.95);
          world.lastSurfaceWarning = 'COLLISION';
          world.surfaceWarningTimer = 0.75;
        }
      }
    }

    // Checkpoint & Lap progression
    updateCheckpointAndLap(world, racer, prevT, events);
  }

  // Racer-to-racer collision separation
  for (let i = 0; i < world.racers.length; i++) {
    for (let j = i + 1; j < world.racers.length; j++) {
      const a = world.racers[i];
      const b = world.racers[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const minDist = 2.4;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist) {
        const dist = Math.sqrt(dSq) || 0.01;
        const nx = dx / dist;
        const nz = dz / dist;
        const push = (minDist - dist) * 0.52;
        if (!a.isRemote) {
          a.x -= nx * push;
          a.z -= nz * push;
          a.speed *= 0.96;
        }
        if (!b.isRemote) {
          b.x += nx * push;
          b.z += nz * push;
          b.speed *= 0.96;
        }
        if (a.isPlayer || b.isPlayer) {
          events.collisionWeight = Math.max(events.collisionWeight, 0.45);
        }
      }
    }
  }

  return events;
}

function updateCheckpointAndLap(
  world: SimWorld,
  racer: RacerState,
  prevT: number,
  events: StepEvents
): void {
  if (racer.finished) return;
  const cpTs = world.track.checkpointTs;
  const currT = racer.trackT;

  if (racer.nextCheckpoint < cpTs.length) {
    const targetCp = cpTs[racer.nextCheckpoint];
    // Check if passed targetCp going forward
    if (
      (prevT <= targetCp && currT >= targetCp && currT - prevT < 0.3) ||
      Math.abs(currT - targetCp) < 0.035
    ) {
      racer.nextCheckpoint++;
      if (racer.isPlayer) events.checkpointReached = true;
    }
  } else {
    // Waiting to cross finish line (t wraps from >0.82 to <0.18)
    if (prevT > 0.82 && currT < 0.18) {
      const lapDuration = world.elapsedRaceMs - racer.lapStartMs;
      if (racer.bestLapMs === null || lapDuration < racer.bestLapMs) {
        racer.bestLapMs = lapDuration;
      }
      racer.lapStartMs = world.elapsedRaceMs;

      if (racer.lap >= world.track.spec.laps) {
        racer.finished = true;
        racer.finishTimeMs = world.elapsedRaceMs;
        racer.totalProgress = world.track.spec.laps + 1;
        if (racer.isPlayer) events.finished = true;
      } else {
        racer.lap++;
        racer.nextCheckpoint = 0;
        if (racer.isPlayer) events.lapCompleted = true;
      }
    }
  }

  if (!racer.finished) {
    // Smooth monotonic progress within current lap
    const startGrace = racer.lap === 1 && racer.nextCheckpoint === 0 && currT > 0.85 ? currT - 1 : currT;
    racer.totalProgress = (racer.lap - 1) + startGrace;
  }
}

function computeAiInput(world: SimWorld, racer: RacerState): InputState {
  const lookAheadT = (racer.trackT + 0.032) % 1;
  const ahead = getSampleAtT(world.track, lookAheadT);

  // Avoid nearby solid obstacles or traffic ahead
  let targetLane = racer.aiTargetLane;
  const maxLane = ahead.width * 0.5 - 2.4;
  targetLane = Math.max(-maxLane, Math.min(maxLane, targetLane));

  for (const obs of world.obstacles) {
    if (obs.knocked || obs.type === 'cone') continue;
    const dx = obs.x - racer.x;
    const dz = obs.z - racer.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 24) {
      const obsProj = projectOntoTrack(world.track, obs.x, obs.z, obs.t);
      if (Math.abs(obsProj.lateralOffset - targetLane) < 3.6) {
        targetLane = obsProj.lateralOffset >= 0 ? -maxLane * 0.65 : maxLane * 0.65;
      }
    }
  }

  const targetX = ahead.x + ahead.rx * targetLane;
  const targetZ = ahead.z + ahead.rz * targetLane;
  const desiredHeading = Math.atan2(targetX - racer.x, targetZ - racer.z);
  const diff = normalizeAngle(desiredHeading - racer.heading);

  const sharpTurn = Math.abs(diff) > 0.55;
  const useNitro = Math.abs(diff) < 0.14 && racer.nitro > 45;

  return {
    accelerate: !sharpTurn || racer.speed < 36,
    brake: sharpTurn && racer.speed > 55,
    left: diff > 0.07,
    right: diff < -0.07,
    handbrake: false,
    nitro: useNitro,
  };
}

export function getSortedStandings(racers: RacerState[]): RacerState[] {
  return [...racers].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}
