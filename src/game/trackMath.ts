import type { MiniMapPoint, TrackControlPoint, TrackFeatureZone, TrackSpec } from './types';

export interface TrackSample {
  t: number; // 0..1
  x: number;
  y: number;
  z: number;
  tx: number; // tangent x (unit)
  ty: number; // tangent y
  tz: number; // tangent z (unit)
  rx: number; // right vector x (unit, horizontal)
  rz: number; // right vector z (unit, horizontal)
  width: number;
  zone: TrackFeatureZone['type'] | null;
}

export interface CompiledTrack {
  spec: TrackSpec;
  samples: TrackSample[];
  totalLength: number;
  miniMapPoints: MiniMapPoint[];
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  checkpointTs: number[];
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function sampleClosedSpline(points: TrackControlPoint[], tNormalized: number): TrackControlPoint {
  const n = points.length;
  const wrapped = ((tNormalized % 1) + 1) % 1;
  const scaled = wrapped * n;
  const idx = Math.floor(scaled);
  const localT = scaled - idx;

  const p0 = points[(idx - 1 + n) % n];
  const p1 = points[idx % n];
  const p2 = points[(idx + 1) % n];
  const p3 = points[(idx + 2) % n];

  return {
    x: catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
    y: catmullRom(p0.y, p1.y, p2.y, p3.y, localT),
    z: catmullRom(p0.z, p1.z, p2.z, p3.z, localT),
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function getZoneAndWidthAtT(
  spec: TrackSpec,
  t: number
): { width: number; zone: TrackFeatureZone['type'] | null } {
  const wrapped = ((t % 1) + 1) % 1;
  let width = spec.baseRoadWidth;
  let activeZone: TrackFeatureZone['type'] | null = null;

  for (const z of spec.zones) {
    if (wrapped >= z.startT && wrapped <= z.endT) {
      activeZone = z.type;
      if (z.type === 'narrow') {
        // Smooth taper in and out over 18% of zone length
        const span = z.endT - z.startT;
        const margin = Math.min(0.02, span * 0.25);
        const inBlend = smoothstep(z.startT, z.startT + margin, wrapped);
        const outBlend = smoothstep(z.endT, z.endT - margin, wrapped);
        const blend = Math.min(inBlend, outBlend);
        width = spec.baseRoadWidth - (spec.baseRoadWidth - spec.narrowRoadWidth) * blend;
      }
    }
  }
  return { width, zone: activeZone };
}

export function compileTrack(spec: TrackSpec, sampleCount = 360): CompiledTrack {
  const rawPoints: TrackControlPoint[] = [];
  for (let i = 0; i < sampleCount; i++) {
    rawPoints.push(sampleClosedSpline(spec.controlPoints, i / sampleCount));
  }

  let totalLength = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const samples: TrackSample[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const prev = rawPoints[(i - 1 + sampleCount) % sampleCount];
    const curr = rawPoints[i];
    const next = rawPoints[(i + 1) % sampleCount];

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;

    // Right vector in XZ plane: tangent x up(0,1,0) => (-tz, 0, tx) normalized
    const hLen = Math.hypot(tx, tz) || 1;
    const rx = -tz / hLen;
    const rz = tx / hLen;

    const t = i / sampleCount;
    const { width, zone } = getZoneAndWidthAtT(spec, t);

    samples.push({
      t,
      x: curr.x,
      y: curr.y,
      z: curr.z,
      tx,
      ty,
      tz,
      rx,
      rz,
      width,
      zone,
    });

    const segDx = next.x - curr.x;
    const segDy = next.y - curr.y;
    const segDz = next.z - curr.z;
    totalLength += Math.hypot(segDx, segDy, segDz);

    if (curr.x < minX) minX = curr.x;
    if (curr.x > maxX) maxX = curr.x;
    if (curr.z < minZ) minZ = curr.z;
    if (curr.z > maxZ) maxZ = curr.z;
  }

  const miniMapPoints: MiniMapPoint[] = [];
  const step = Math.max(1, Math.floor(sampleCount / 90));
  for (let i = 0; i < sampleCount; i += step) {
    miniMapPoints.push({ x: samples[i].x, z: samples[i].z });
  }

  const checkpointTs: number[] = [];
  for (let c = 1; c <= spec.checkpoints; c++) {
    checkpointTs.push(c / (spec.checkpoints + 1));
  }

  return {
    spec,
    samples,
    totalLength,
    miniMapPoints,
    bounds: { minX, maxX, minZ, maxZ },
    checkpointTs,
  };
}

export function getSampleAtT(track: CompiledTrack, tNormalized: number): TrackSample {
  const n = track.samples.length;
  const wrapped = ((tNormalized % 1) + 1) % 1;
  const fIdx = wrapped * n;
  const i0 = Math.floor(fIdx) % n;
  const i1 = (i0 + 1) % n;
  const alpha = fIdx - Math.floor(fIdx);

  const a = track.samples[i0];
  const b = track.samples[i1];

  const tx = a.tx + (b.tx - a.tx) * alpha;
  const ty = a.ty + (b.ty - a.ty) * alpha;
  const tz = a.tz + (b.tz - a.tz) * alpha;
  const tLen = Math.hypot(tx, ty, tz) || 1;
  const ntx = tx / tLen;
  const nty = ty / tLen;
  const ntz = tz / tLen;
  const hLen = Math.hypot(ntx, ntz) || 1;

  return {
    t: wrapped,
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
    z: a.z + (b.z - a.z) * alpha,
    tx: ntx,
    ty: nty,
    tz: ntz,
    rx: -ntz / hLen,
    rz: ntx / hLen,
    width: a.width + (b.width - a.width) * alpha,
    zone: alpha < 0.5 ? a.zone : b.zone,
  };
}

export interface TrackProjection {
  t: number;
  lateralOffset: number;
  distanceSq: number;
  sample: TrackSample;
}

export function projectOntoTrack(
  track: CompiledTrack,
  x: number,
  z: number,
  hintT?: number
): TrackProjection {
  const n = track.samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintT !== undefined) {
    // Search a local window first (+/- 12% of track) to handle overpasses/close turns safely
    const centerIdx = Math.floor((((hintT % 1) + 1) % 1) * n);
    const windowRadius = Math.floor(n * 0.12);
    for (let offset = -windowRadius; offset <= windowRadius; offset++) {
      const idx = (centerIdx + offset + n) % n;
      const s = track.samples[idx];
      const dx = x - s.x;
      const dz = z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
  } else {
    for (let i = 0; i < n; i++) {
      const s = track.samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  // Refine continuously between neighbors
  const sCurr = track.samples[bestIdx];
  const sNext = track.samples[(bestIdx + 1) % n];
  const segX = sNext.x - sCurr.x;
  const segZ = sNext.z - sCurr.z;
  const segLenSq = segX * segX + segZ * segZ || 1;
  const proj = ((x - sCurr.x) * segX + (z - sCurr.z) * segZ) / segLenSq;
  const clampedProj = Math.max(-0.5, Math.min(1.5, proj));
  const refinedT = (((bestIdx + clampedProj) / n) % 1 + 1) % 1;
  const sample = getSampleAtT(track, refinedT);

  const relX = x - sample.x;
  const relZ = z - sample.z;
  // Signed lateral offset along sample right vector
  const lateralOffset = relX * sample.rx + relZ * sample.rz;

  return {
    t: refinedT,
    lateralOffset,
    distanceSq: relX * relX + relZ * relZ,
    sample,
  };
}

/**
 * Signed forward progress delta along closed loop [0, 1)
 */
export function forwardWrappedDelta(fromT: number, toT: number): number {
  let d = toT - fromT;
  if (d < -0.5) d += 1;
  if (d > 0.5) d -= 1;
  return d;
}
