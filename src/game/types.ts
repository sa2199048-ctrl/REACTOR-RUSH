export type CarArchetype = 'coupe' | 'formula' | 'muscle' | 'hypercar';

export interface CarSpec {
  id: string;
  name: string;
  category: string;
  archetype: CarArchetype;
  defaultColor: string;
  accentColor: string;
  topSpeedKmh: number;
  acceleration: number; // 1..100 rating
  handling: number; // 1..100 rating
  nitroPower: number; // 1..100 rating
  maxSpeedUnits: number; // internal world units/sec
  accelForce: number;
  turnRate: number; // rad/sec base
  grip: number;
}

export type TrackTheme = 'night_city' | 'alpine_day' | 'desert_sunset';

export type ObstacleType = 'cone' | 'barrier' | 'oil' | 'water' | 'construction';

export interface TrackFeatureZone {
  startT: number; // 0..1
  endT: number; // 0..1
  type: 'bridge' | 'tunnel' | 'narrow';
  label?: string;
}

export interface TrackObstacleDef {
  id: string;
  t: number; // 0..1 along track spline
  lateralFrac: number; // -0.8..0.8 of halfWidth
  type: ObstacleType;
  radius: number;
}

export interface TrackControlPoint {
  x: number;
  y: number;
  z: number;
}

export interface TrackSpec {
  id: string;
  name: string;
  location: string;
  theme: TrackTheme;
  difficulty: 'Rookie' | 'Pro' | 'Extreme';
  laps: number;
  baseRoadWidth: number;
  narrowRoadWidth: number;
  checkpoints: number; // excluding start/finish
  trafficCount: number;
  skyColor: string;
  fogColor: string;
  groundColor: string;
  controlPoints: TrackControlPoint[];
  zones: TrackFeatureZone[];
  obstacles: TrackObstacleDef[];
}

export type CameraMode = 'chase' | 'hood' | 'far';

export type GameScreen =
  | 'title'
  | 'garage'
  | 'select'
  | 'instructions'
  | 'countdown'
  | 'playing'
  | 'paused'
  | 'gameover';

export type RaceMode = 'solo' | 'multiplayer';

export interface InputState {
  accelerate: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  nitro: boolean;
}

export interface ActiveObstacle {
  id: string;
  type: ObstacleType;
  t: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  radius: number;
  knocked: boolean;
  knockTimer: number;
  vx: number;
  vz: number;
}

export interface TrafficVehicle {
  id: string;
  t: number;
  lateralOffset: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  color: string;
  radius: number;
}

export interface RacerState {
  id: string;
  name: string;
  carId: string;
  color: string;
  isPlayer: boolean;
  isRemote: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number; // radians, 0 = +Z, Math.PI = -Z
  speed: number; // signed forward speed (world units/sec)
  steerAngle: number; // visual wheel steer angle
  wheelSpin: number;
  nitro: number; // 0..100
  isNitroActive: boolean;
  gripFactor: number; // 1.0 normal, <1.0 on oil/water
  slipTimer: number;
  splashTimer: number;
  impactFlashTimer: number;
  trackT: number; // 0..1 closest spline parameter
  lateralOffset: number; // meters from center (+ right, - left)
  lap: number; // 1..totalLaps
  nextCheckpoint: number; // 0..checkpoints-1, or checkpoints for finish line
  totalProgress: number; // continuous lap + trackT for ranking
  finished: boolean;
  finishTimeMs: number | null;
  bestLapMs: number | null;
  lapStartMs: number;
  topSpeedKmh: number;
  aiTargetLane: number;
  aiSpeedScale: number;
}

export interface MiniMapPoint {
  x: number;
  z: number;
}

export interface HudSnapshot {
  speedKmh: number;
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTimeMs: number;
  nitro: number;
  isNitroActive: boolean;
  checkpointIndex: number;
  totalCheckpoints: number;
  progressPct: number;
  cameraMode: CameraMode;
  countdownValue: number | 'GO' | null;
  surfaceWarning: 'OIL SLICK!' | 'HYDROPLANE' | 'NARROW ZONE' | 'COLLISION' | null;
  racers: Array<{
    id: string;
    name: string;
    x: number;
    z: number;
    isPlayer: boolean;
    color: string;
    position: number;
    finished: boolean;
    finishTimeMs: number | null;
  }>;
  traffic: Array<{ x: number; z: number }>;
}

export interface RaceResults {
  trackName: string;
  carName: string;
  mode: RaceMode;
  position: number;
  totalRacers: number;
  totalTimeMs: number;
  bestLapMs: number | null;
  topSpeedKmh: number;
  standings: Array<{
    id: string;
    name: string;
    carName: string;
    isPlayer: boolean;
    position: number;
    finishTimeMs: number;
  }>;
}

export interface RoomPlayer {
  id: string;
  name: string;
  carId: string;
  color: string;
  ready: boolean;
  isHost: boolean;
}

export interface RoomState {
  code: string;
  trackId: string;
  status: 'lobby' | 'racing';
  players: RoomPlayer[];
}
