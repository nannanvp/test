import { fbm2, hash01, type Random, type VoxelGrid } from '../voxels/grid';
import { VOXEL } from '../voxels/palette';
import type { WorldAnchors } from './buildWorld';

/**
 * Terrain owns the static world plan: every semantic coordinate the pagoda,
 * landmarks and buildWorld orchestration need lives here so builder modules
 * can import it without creating runtime cycles.
 *
 * World is 112 x 96 x 112. The floating island is centred at (56, 56) with a
 * noisy rim, a sheer east cliff (the cliffside the pagoda clings to), a
 * terraced plateau, a lower koi pond basin, and a carved waterfall gorge that
 * exits through the south rim as a free-falling ribbon of water.
 */

export const WORLD_SEED = 0x4b554d4f;

export interface Point2 {
  x: number;
  z: number;
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface TerrainContext {
  readonly seed: number;
  readonly rng: Random;
  readonly anchors: WorldAnchors;
}

const TAU = Math.PI * 2;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function smooth01(t: number): number {
  return t * t * (3 - 2 * t);
}

function smoothstep(e0: number, e1: number, x: number): number {
  return smooth01(clamp01((x - e0) / (e1 - e0)));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ---------------------------------------------------------------------------
// Island shell
// ---------------------------------------------------------------------------

export const ISLAND = Object.freeze({
  cx: 56,
  cz: 56,
  baseR: 45,
  rNoise: 3.5,
  baseSurfaceY: 35,
  cliffSectorHalfAngle: 0.5,
  cliffR: 41.8,
  cliffNoise: 0.6,
});

export function islandEdgeRadius(theta: number, seed: number): number {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const noisy = ISLAND.baseR + (fbm2(c * 1.9 + 11.3, s * 1.9 + 7.7, 3, seed + 101) - 0.5) * 2 * ISLAND.rNoise;
  let a = theta % TAU;
  if (a > Math.PI) a -= TAU;
  if (a < -Math.PI) a += TAU;
  // The east side is blended into a sheer cliff so the pagoda veranda always
  // cantilevers over a consistent drop at x ~= 98.
  const w = clamp01((ISLAND.cliffSectorHalfAngle - Math.abs(a)) / 0.18);
  if (w <= 0) return noisy;
  const cliff = ISLAND.cliffR + (fbm2(c * 3.1 + 5.2, s * 3.1 + 9.1, 2, seed + 211) - 0.5) * 2 * ISLAND.cliffNoise;
  return noisy + (cliff - noisy) * smooth01(w);
}

export function islandExitPoint(seed: number): Point3 {
  const angle = GORGE.exitAngle;
  const r = islandEdgeRadius(angle, seed);
  return {
    x: ISLAND.cx + r * Math.cos(angle),
    y: ISLAND.baseSurfaceY,
    z: ISLAND.cz + r * Math.sin(angle),
  };
}

// ---------------------------------------------------------------------------
// Water: koi pond lobes, connecting neck, waterfall gorge
// ---------------------------------------------------------------------------

export interface PondLobe {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  floorY: number;
  waterY: number;
}

export const POND_LOBES: readonly PondLobe[] = [
  { cx: 46, cz: 60, rx: 14, rz: 11, floorY: 28, waterY: 32 },
  { cx: 28, cz: 42, rx: 9, rz: 7, floorY: 28, waterY: 32 },
];

export const POND_NECK = Object.freeze({ ax: 36, az: 51, bx: 30, bz: 46, halfWidth: 1.7 });

export const ISLET = Object.freeze({ cx: 41, cz: 56, r: 2.6, topY: 34 });

export const GORGE = Object.freeze({
  waypoints: [
    { x: 46.5, z: 71 },
    { x: 47.5, z: 80 },
    { x: 48.5, z: 90 },
  ] as readonly Point2[],
  exitAngle: 1.71,
  startHalfWidth: 3.4,
  endHalfWidth: 2.6,
  startFloorY: 29,
  endFloorY: 27,
  startWaterY: 32,
  endWaterY: 30,
  fallBottomY: 7,
});

export interface PondFieldSample {
  inside: boolean;
  edgeD: number;
  floorY: number;
  waterY: number;
}

export function pondField(x: number, z: number): PondFieldSample {
  let minEdgeD = Infinity;
  for (const lobe of POND_LOBES) {
    const d = Math.hypot((x - lobe.cx) / lobe.rx, (z - lobe.cz) / lobe.rz);
    minEdgeD = Math.min(minEdgeD, d);
    if (d <= 1) return { inside: true, edgeD: d, floorY: lobe.floorY, waterY: lobe.waterY };
  }
  const neck = POND_NECK;
  const dx = neck.bx - neck.ax;
  const dz = neck.bz - neck.az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? clamp01(((x - neck.ax) * dx + (z - neck.az) * dz) / len2) : 0;
  const px = neck.ax + dx * t;
  const pz = neck.az + dz * t;
  const neckD = Math.hypot(x - px, z - pz);
  if (neckD <= neck.halfWidth) {
    return { inside: true, edgeD: neckD / neck.halfWidth, floorY: 28, waterY: 32 };
  }
  return { inside: false, edgeD: minEdgeD, floorY: 28, waterY: 32 };
}

// ---------------------------------------------------------------------------
// Plateau, veranda shelf, circulation, landmark spots
// ---------------------------------------------------------------------------

export const PLATEAU = Object.freeze({
  cx: 84,
  cz: 66,
  rx: 17,
  rz: 15,
  rise: 9,
  terrace: 3,
  topSurfaceY: 44,
});

export const PAGODA_SPOT = Object.freeze({ cx: 86, cz: 66, surfaceY: 44 });

export const VERANDA = Object.freeze({
  deckY: 45,
  minX: 94,
  maxX: 106,
  minZ: 61,
  maxZ: 71,
  stiltRowsX: [95, 98, 101, 104] as readonly number[],
  stiltColsZ: [62, 66, 70] as readonly number[],
});

export const VERANDA_SHELF = Object.freeze({
  cx: 101.5,
  cz: 66,
  topY: 40,
  rx: 6,
  rz: 7.5,
});

export const STAIRS = Object.freeze({
  waypoints: [
    { x: 63, z: 83 },
    { x: 68, z: 81 },
    { x: 72, z: 77 },
    { x: 75, z: 73 },
    { x: 77, z: 69 },
    { x: 78, z: 66 },
  ] as readonly Point2[],
  fromY: 35,
  toY: 44,
});

export const APPROACH_PATH = Object.freeze({
  points: [
    { x: 58, z: 93 },
    { x: 57, z: 89 },
    { x: 58, z: 86 },
    { x: 58, z: 84 },
    { x: 57, z: 80 },
    { x: 56, z: 76 },
    { x: 55, z: 72 },
  ] as readonly Point2[],
});

export const SHORE_WALK = Object.freeze({
  points: [
    { x: 55, z: 72 },
    { x: 60, z: 70 },
    { x: 62, z: 64 },
    { x: 61, z: 58 },
    { x: 58, z: 52 },
    { x: 54, z: 48 },
    { x: 50, z: 47 },
    { x: 46, z: 47.5 },
    { x: 42, z: 47.5 },
    { x: 40, z: 48 },
  ] as readonly Point2[],
});

export const STEPPING_STONES = Object.freeze({
  stones: [
    { x: 60, z: 57.5 },
    { x: 57, z: 57 },
    { x: 54, z: 56.5 },
    { x: 51, z: 56 },
    { x: 48, z: 55.5 },
    { x: 45, z: 56 },
  ] as readonly Point2[],
});

export const TORII_SPOT = Object.freeze({ x: 58, z: 84, pillarDX: 3 });

export const BRIDGE_SPAN = Object.freeze({
  ax: 28.5,
  az: 53.9,
  bx: 37.5,
  bz: 43.1,
  endY: 35,
  crownRise: 4,
});

export const TORO_SPOTS = Object.freeze([
  { x: 41, z: 56 }, // islet
  { x: 54, z: 79 }, // approach path
  { x: 67, z: 79 }, // stair foot
] as readonly Point2[]);

export const SAKURA_SPOTS = Object.freeze([
  { x: 41, z: 78 },
  { x: 36, z: 34 },
  { x: 72, z: 80 },
  { x: 78, z: 88 },
] as readonly Point2[]);

export const PINE_SPOTS = Object.freeze([
  { x: 80, z: 82 },
  { x: 28, z: 82 },
] as readonly Point2[]);

export const BAMBOO_GROVE = Object.freeze({ cx: 25, cz: 32, r: 5, targetStalks: 13 });

export interface FlattenPad {
  x: number;
  z: number;
  r: number;
  y: number;
}

/** Discs that force the surface to an exact level so structures rest on terrain. */
export const FLATTEN_PADS: readonly FlattenPad[] = Object.freeze([
  { x: 58, z: 84, r: 5, y: 35 }, // torii forecourt
  { x: 54, z: 79, r: 2.2, y: 35 }, // toro lantern
  { x: 67, z: 79, r: 2.2, y: 35 }, // toro lantern
  { x: 41, z: 78, r: 2.6, y: 35 }, // sakura
  { x: 36, z: 34, r: 2.6, y: 35 }, // sakura
  { x: 72, z: 80, r: 2.6, y: 35 }, // sakura
  { x: 78, z: 88, r: 2.6, y: 35 }, // sakura
  { x: 80, z: 82, r: 2.6, y: 35 }, // pine
  { x: 28, z: 82, r: 2.6, y: 35 }, // pine
  { x: 25, z: 32, r: 5.5, y: 35 }, // bamboo grove
  { x: 28.5, z: 53.9, r: 2.4, y: 35 }, // bridge abutment
  { x: 37.5, z: 43.1, r: 2.4, y: 35 }, // bridge abutment
]);

// ---------------------------------------------------------------------------
// Surface helpers
// ---------------------------------------------------------------------------

export function scanSurfaceY(grid: VoxelGrid, x: number, z: number, fromY = 62): number {
  for (let y = fromY; y >= 0; y -= 1) {
    if (grid.get(x, y, z) !== VOXEL.AIR) return y;
  }
  return -1;
}

function baseSurfaceY(x: number, z: number, seed: number): number {
  const h = ISLAND.baseSurfaceY + Math.round((fbm2(x * 0.05, z * 0.05, 3, seed) - 0.5) * 4);
  const dE = Math.hypot((x - PLATEAU.cx) / PLATEAU.rx, (z - PLATEAU.cz) / PLATEAU.rz);
  if (dE >= 1.14) return h;
  // Terraced plateau: quantised rise with noisy terrace edges.
  const rise =
    PLATEAU.rise * (1 - smoothstep(0.5, 1.05, dE)) + (fbm2(x * 0.11, z * 0.11, 2, seed + 7) - 0.5) * 2.2;
  const riseQ = PLATEAU.terrace * Math.max(0, Math.round(rise / PLATEAU.terrace));
  return riseQ > 0 ? ISLAND.baseSurfaceY + riseQ : h;
}

function stratumId(depth: number, x: number, y: number, z: number, d: number, seed: number): number {
  const wob = (fbm2((x + y * 0.6) * 0.07, (z - y * 0.4) * 0.07, 2, seed + 53) - 0.5) * 2.4;
  if (depth === 0) {
    if (d > 0.93) return VOXEL.MOSSY_GRANITE;
    if (fbm2(x * 0.13, z * 0.13, 2, seed + 307) > 0.66) return VOXEL.MOSSY_GRANITE;
    return VOXEL.MOSS;
  }
  if (depth <= 4 + wob) return VOXEL.EARTH;
  if (depth <= 11 + wob * 1.4) return VOXEL.SLATE_TILE;
  return VOXEL.BASALT;
}

interface GorgeSample {
  t: number;
  dist: number;
}

function makeGorgeField(exit: Point3): (x: number, z: number) => GorgeSample | null {
  const points: readonly Point2[] = [...GORGE.waypoints, { x: exit.x, z: exit.z }];
  const segments: Array<{ ax: number; az: number; dx: number; dz: number; len2: number; t0: number; tSpan: number }> = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    total += Math.sqrt(len2);
    segments.push({ ax: a.x, az: a.z, dx, dz, len2, t0: total, tSpan: Math.sqrt(len2) });
  }
  // Recompute t0/tSpan as normalised cumulative lengths.
  let acc = 0;
  for (const seg of segments) {
    const len = Math.sqrt(seg.len2);
    seg.t0 = acc;
    acc += len;
    seg.tSpan = len;
  }
  const totalLen = acc;

  return (x: number, z: number): GorgeSample | null => {
    let bestDist = Infinity;
    let bestT = 0;
    for (const seg of segments) {
      const t = seg.len2 > 0 ? clamp01(((x - seg.ax) * seg.dx + (z - seg.az) * seg.dz) / seg.len2) : 0;
      const px = seg.ax + seg.dx * t;
      const pz = seg.az + seg.dz * t;
      const dist = Math.hypot(x - px, z - pz);
      if (dist < bestDist) {
        bestDist = dist;
        bestT = (seg.t0 + seg.tSpan * t) / totalLen;
      }
    }
    if (!Number.isFinite(bestDist)) return null;
    return { t: clamp01(bestT), dist: bestDist };
  };
}

function levelColumnTo(grid: VoxelGrid, x: number, z: number, targetY: number): void {
  const topY = scanSurfaceY(grid, x, z);
  if (topY < 0) return;
  if (topY > targetY) {
    for (let y = targetY + 1; y <= topY; y += 1) {
      if (grid.get(x, y, z) !== VOXEL.AIR && grid.getTag(x, y, z) !== 'water') grid.set(x, y, z, VOXEL.AIR);
    }
  } else if (topY < targetY) {
    for (let y = topY + 1; y < targetY; y += 1) {
      if (grid.get(x, y, z) === VOXEL.AIR) grid.set(x, y, z, VOXEL.EARTH);
    }
  }
  grid.set(x, targetY, z, VOXEL.FLAGSTONE);
}

function stampPath(grid: VoxelGrid, points: readonly Point2[], step: number, width: number): void {
  let carry = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len === 0) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    let s = carry;
    while (s <= len) {
      const px = a.x + ux * s;
      const pz = a.z + uz * s;
      const offsets = width >= 2 ? [-0.6, 0, 0.6] : [0];
      for (const off of offsets) {
        const cx = Math.round(px + nx * off);
        const cz = Math.round(pz + nz * off);
        const topY = scanSurfaceY(grid, cx, cz);
        if (topY < 32 || topY > 36) continue;
        const mat = grid.get(cx, topY, cz);
        if (mat === VOXEL.MOSS || mat === VOXEL.EARTH || mat === VOXEL.MOSSY_GRANITE) {
          grid.set(cx, topY, cz, VOXEL.FLAGSTONE);
        }
      }
      s += step;
    }
    carry = s - step - len;
  }
}

// ---------------------------------------------------------------------------
// Main build
// ---------------------------------------------------------------------------

export function buildTerrain(grid: VoxelGrid, ctx: TerrainContext): void {
  const { seed, rng, anchors } = ctx;
  const exit = islandExitPoint(seed);
  const gorgeAt = makeGorgeField(exit);

  // -- Pass A: island body with strata, plateau terraces, shore ring, pads ---
  for (let z = 0; z < grid.size.z; z += 1) {
    for (let x = 0; x < grid.size.x; x += 1) {
      const dx = x - ISLAND.cx;
      const dz = z - ISLAND.cz;
      const dist = Math.hypot(dx, dz);
      const edgeR = islandEdgeRadius(Math.atan2(dz, dx), seed);
      if (dist > edgeR + 0.9) continue;

      const d = clamp01(dist / edgeR);
      let surface = baseSurfaceY(x, z, seed);

      // shore ring: beach step into the pond
      const field = pondField(x, z);
      if (!field.inside && field.edgeD > 1 && field.edgeD <= 1.24 && surface > 34) surface = 34;

      // flatten pads always win so structures rest on level terrain
      for (const pad of FLATTEN_PADS) {
        if ((x - pad.x) ** 2 + (z - pad.z) ** 2 <= pad.r * pad.r) surface = pad.y;
      }

      const thickness = 3 + 26 * Math.pow(Math.max(0, 1 - Math.pow(d, 1.8)), 1.15);
      const bottomY = Math.max(2, Math.round(surface - thickness + (fbm2(x * 0.09, z * 0.09, 3, seed + 31) - 0.5) * 5));
      for (let y = bottomY; y <= surface; y += 1) {
        grid.set(x, y, z, stratumId(surface - y, x, y, z, d, seed));
      }
    }
  }

  // -- Pass A2: underside stalactites ----------------------------------------
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const x = Math.round(ISLAND.cx + (rng.next() * 2 - 1) * 22);
    const z = Math.round(ISLAND.cz + (rng.next() * 2 - 1) * 22);
    const dist = Math.hypot(x - ISLAND.cx, z - ISLAND.cz);
    const edgeR = islandEdgeRadius(Math.atan2(z - ISLAND.cz, x - ISLAND.cx), seed);
    if (dist > edgeR * 0.55) continue;
    const surface = scanSurfaceY(grid, x, z);
    if (surface < 0) continue;
    const d = clamp01(dist / edgeR);
    const thickness = 3 + 26 * Math.pow(Math.max(0, 1 - Math.pow(d, 1.8)), 1.15);
    const bottomY = Math.max(2, Math.round(surface - thickness + (fbm2(x * 0.09, z * 0.09, 3, seed + 31) - 0.5) * 5));
    const len = 3 + Math.floor(rng.next() * 5);
    if (bottomY - len < 3) continue;
    for (let k = 0; k < len; k += 1) {
      const y = bottomY - 1 - k;
      const r = Math.max(0.4, 1.6 * (1 - k / len));
      for (let oz = -2; oz <= 2; oz += 1) {
        for (let ox = -2; ox <= 2; ox += 1) {
          if (ox * ox + oz * oz <= r * r && grid.get(x + ox, y, z + oz) === VOXEL.AIR) {
            grid.set(x + ox, y, z + oz, VOXEL.BASALT);
          }
        }
      }
    }
  }

  // -- Pass B: veranda rock shelf (gives the outer stilts solid terrain) -----
  const shelf = VERANDA_SHELF;
  for (let z = Math.floor(shelf.cz - shelf.rz) - 1; z <= Math.ceil(shelf.cz + shelf.rz) + 1; z += 1) {
    for (let x = Math.floor(shelf.cx - shelf.rx) - 1; x <= Math.ceil(shelf.cx + shelf.rx) + 1; x += 1) {
      const wobble = (fbm2(x * 0.2, z * 0.2, 2, seed + 311) - 0.5) * 0.3;
      const inside = ((x - shelf.cx) / shelf.rx) ** 2 + ((z - shelf.cz) / shelf.rz) ** 2 <= 1 + wobble;
      if (!inside) continue;
      const thickness = 5 + 7 * clamp01((shelf.cx + shelf.rx + 0.5 - x) / (2 * shelf.rx));
      const bottomY = Math.max(4, shelf.topY - Math.round(thickness + (fbm2(x * 0.15, z * 0.15, 2, seed + 313) - 0.5) * 3));
      for (let y = bottomY; y <= shelf.topY; y += 1) {
        if (grid.get(x, y, z) !== VOXEL.AIR) continue;
        const depth = shelf.topY - y;
        grid.set(x, y, z, depth === 0 ? VOXEL.MOSSY_GRANITE : depth <= 4 ? VOXEL.SLATE_TILE : VOXEL.BASALT);
      }
    }
  }

  // -- Pass C: koi pond basins ------------------------------------------------
  for (let z = 0; z < grid.size.z; z += 1) {
    for (let x = 0; x < grid.size.x; x += 1) {
      const field = pondField(x, z);
      if (!field.inside) continue;
      const topY = scanSurfaceY(grid, x, z);
      if (topY < 0) continue;
      for (let y = field.floorY + 1; y <= topY + 1; y += 1) {
        const id = grid.get(x, y, z);
        if (id !== VOXEL.AIR && grid.getTag(x, y, z) !== 'water') grid.set(x, y, z, VOXEL.AIR);
      }
      if (grid.get(x, field.floorY, z) === VOXEL.AIR || grid.getTag(x, field.floorY, z) !== 'water') {
        grid.set(x, field.floorY, z, VOXEL.MOSSY_GRANITE);
      }
      for (let y = field.floorY + 1; y <= field.waterY; y += 1) {
        grid.set(x, y, z, VOXEL.WATER);
      }
    }
  }

  // -- Pass D: islet -----------------------------------------------------------
  for (let z = Math.floor(ISLET.cz - ISLET.r) - 1; z <= Math.ceil(ISLET.cz + ISLET.r) + 1; z += 1) {
    for (let x = Math.floor(ISLET.cx - ISLET.r) - 1; x <= Math.ceil(ISLET.cx + ISLET.r) + 1; x += 1) {
      if ((x - ISLET.cx) ** 2 + (z - ISLET.cz) ** 2 > ISLET.r * ISLET.r) continue;
      for (let y = ISLET.topY - 6; y <= ISLET.topY; y += 1) {
        grid.set(x, y, z, VOXEL.MOSSY_GRANITE);
      }
      if (hash01(x, ISLET.topY, z, seed + 401) < 0.35) grid.set(x, ISLET.topY, z, VOXEL.MOSS);
    }
  }

  // -- Pass E: waterfall gorge --------------------------------------------------
  for (let z = 0; z < grid.size.z; z += 1) {
    for (let x = 0; x < grid.size.x; x += 1) {
      const sample = gorgeAt(x, z);
      if (!sample || sample.dist > lerp(GORGE.startHalfWidth, GORGE.endHalfWidth, sample.t)) continue;
      const topY = scanSurfaceY(grid, x, z);
      if (topY < 0) continue;
      const floorY = Math.round(lerp(GORGE.startFloorY, GORGE.endFloorY, sample.t));
      const waterTop = Math.round(lerp(GORGE.startWaterY, GORGE.endWaterY, sample.t));
      for (let y = floorY + 1; y <= topY + 1; y += 1) {
        const id = grid.get(x, y, z);
        if (id !== VOXEL.AIR && grid.getTag(x, y, z) !== 'water') grid.set(x, y, z, VOXEL.AIR);
      }
      if (grid.get(x, floorY, z) === VOXEL.AIR) grid.set(x, floorY, z, VOXEL.MOSSY_GRANITE);
      for (let y = floorY + 1; y <= waterTop; y += 1) {
        grid.set(x, y, z, VOXEL.WATER);
      }
    }
  }

  // -- Pass F: cascade ledges (recorded as waterfallLedges anchors) --------------
  const ledgeParams = [0.45, 0.8];
  for (const t of ledgeParams) {
    const points: readonly Point2[] = [...GORGE.waypoints, { x: exit.x, z: exit.z }];
    const lengths: number[] = [];
    for (let i = 0; i < points.length - 1; i += 1) {
      lengths.push(Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z));
    }
    const total = lengths.reduce((a, b) => a + b, 0);
    let target = t * total;
    let px = points[0].x;
    let pz = points[0].z;
    let ux = 1;
    let uz = 0;
    for (let i = 0; i < lengths.length; i += 1) {
      if (target <= lengths[i] || i === lengths.length - 1) {
        const f = lengths[i] > 0 ? target / lengths[i] : 0;
        px = lerp(points[i].x, points[i + 1].x, f);
        pz = lerp(points[i].z, points[i + 1].z, f);
        const segLen = lengths[i] || 1;
        ux = (points[i + 1].x - points[i].x) / segLen;
        uz = (points[i + 1].z - points[i].z) / segLen;
        break;
      }
      target -= lengths[i];
    }
    const hw = lerp(GORGE.startHalfWidth, GORGE.endHalfWidth, t);
    const floorY = Math.round(lerp(GORGE.startFloorY, GORGE.endFloorY, t));
    const nx = -uz;
    const nz = ux;
    let tipX = px;
    let tipZ = pz;
    for (const s of [-0.85, -0.6, -0.35, -0.1, 0.15]) {
      const cx = Math.round(px + nx * s * hw * 0.9);
      const cz = Math.round(pz + nz * s * hw * 0.9);
      grid.set(cx, floorY + 2, cz, VOXEL.MOSSY_GRANITE);
      if (s === -0.6) {
        tipX = cx;
        tipZ = cz;
      }
    }
    anchors.waterfallLedges.push({ x: tipX, y: floorY + 2, z: tipZ });
  }
  anchors.waterfallLedges.push({ x: Math.round(exit.x), y: GORGE.endWaterY - 1, z: Math.round(exit.z) + 1 });

  // -- Pass G: the waterfall itself ------------------------------------------------
  const lipX = Math.round(exit.x);
  const lipZ = Math.round(exit.z) + 1;
  for (let y = GORGE.endWaterY; y >= GORGE.fallBottomY; y -= 1) {
    const sway = Math.sin(y * 0.55 + 1.3) * 1.3 + (hash01(0, y, 3, seed + 501) - 0.5) * 1.4;
    const xc = Math.round(lipX + sway);
    for (const dx of [-1, 0, 1]) {
      if (hash01(dx + 7, y, 11, seed + 503) < 0.26) continue;
      const x = xc + dx;
      if (grid.get(x, y, lipZ) === VOXEL.AIR || grid.get(x, y, lipZ) === VOXEL.WATER) {
        grid.set(x, y, lipZ, VOXEL.WATER);
        if (hash01(x, y, lipZ, seed + 509) < 0.35) grid.set(x, y, lipZ + 1, VOXEL.WATER);
      }
    }
  }
  // foam at the lip and sparse streaks in the fall
  for (let x = lipX - 2; x <= lipX + 2; x += 1) {
    for (let z = lipZ - 1; z <= lipZ + 1; z += 1) {
      for (const y of [GORGE.endWaterY - 1, GORGE.endWaterY]) {
        if (grid.get(x, y, z) === VOXEL.WATER) grid.set(x, y, z, VOXEL.FOAM);
      }
    }
  }
  for (let y = GORGE.fallBottomY + 1; y < GORGE.endWaterY; y += 1) {
    for (let x = lipX - 3; x <= lipX + 3; x += 1) {
      for (const z of [lipZ, lipZ + 1]) {
        if (grid.get(x, y, z) === VOXEL.WATER && hash01(x, y, z, seed + 509) < 0.08) {
          grid.set(x, y, z, VOXEL.FOAM);
        }
      }
    }
  }

  // -- Pass H: stepping stones across the pond ------------------------------------
  for (const stone of STEPPING_STONES.stones) {
    grid.cylinderY(stone.x, stone.z, 32, 33, 1.25, VOXEL.FLAGSTONE);
  }

  // -- Pass I: koi ------------------------------------------------------------------
  const koiColors = [VOXEL.KOI_ORANGE, VOXEL.KOI_WHITE, VOXEL.KOI_GOLD];
  const koiDirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let placed = 0;
  for (let attempt = 0; attempt < 60 && placed < 6; attempt += 1) {
    const x = 33 + rng.next() * 26;
    const z = 48 + rng.next() * 24;
    if (Math.hypot((x - POND_LOBES[0].cx) / POND_LOBES[0].rx, (z - POND_LOBES[0].cz) / POND_LOBES[0].rz) > 0.72) continue;
    if (Math.hypot(x - ISLET.cx, z - ISLET.cz) < 4.5) continue;
    if (z > 54 && z < 59 && x > 43 && x < 62) continue;
    const [dx, dz] = koiDirs[rng.int(0, koiDirs.length - 1)];
    const color = koiColors[placed % koiColors.length];
    const rx = Math.round(x);
    const rz = Math.round(z);
    for (const [ox, oz, oy] of [
      [0, 0, 30],
      [dx, dz, 30],
      [dx * 2, dz * 2, 30],
      [0, 0, 31],
    ] as const) {
      const cx = rx + ox;
      const cz = rz + oz;
      if (grid.get(cx, oy, cz) === VOXEL.WATER) grid.set(cx, oy, cz, color);
    }
    placed += 1;
  }

  // -- Pass J: reeds, boulders ----------------------------------------------------------
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const lobe = POND_LOBES[rng.int(0, POND_LOBES.length - 1)];
    const theta = rng.next() * TAU;
    const px = lobe.cx + Math.cos(theta) * (lobe.rx + 1.5) + (rng.next() - 0.5) * 2;
    const pz = lobe.cz + Math.sin(theta) * (lobe.rz + 1.5) + (rng.next() - 0.5) * 2;
    const x = Math.round(px);
    const z = Math.round(pz);
    const topY = scanSurfaceY(grid, x, z);
    if (topY < 33 || topY > 35) continue;
    const mat = grid.get(x, topY, z);
    if (mat !== VOXEL.MOSS && mat !== VOXEL.EARTH && mat !== VOXEL.MOSSY_GRANITE) continue;
    const h = 2 + rng.int(0, 2);
    for (let k = 1; k <= h; k += 1) {
      if (grid.get(x, topY + k, z) === VOXEL.AIR) grid.set(x, topY + k, z, VOXEL.REED);
    }
  }
  for (let attempt = 0; attempt < 26; attempt += 1) {
    const x = Math.round(ISLAND.cx + (rng.next() * 2 - 1) * 40);
    const z = Math.round(ISLAND.cz + (rng.next() * 2 - 1) * 40);
    const dist = Math.hypot(x - ISLAND.cx, z - ISLAND.cz);
    const edgeR = islandEdgeRadius(Math.atan2(z - ISLAND.cz, x - ISLAND.cx), seed);
    if (dist > edgeR * 0.82) continue;
    const topY = scanSurfaceY(grid, x, z);
    if (topY < 0) continue;
    const mat = grid.get(x, topY, z);
    if (mat !== VOXEL.MOSS && mat !== VOXEL.EARTH) continue;
    const r = 1 + rng.next() * 1.6;
    grid.ellipsoid(x, topY + 0.4, z, r, r * 0.65, r, VOXEL.MOSSY_GRANITE, 0.15);
  }

  // -- Pass K: circulation -------------------------------------------------------------
  // Winding flagstone stair from the main level up to the pagoda terrace.
  {
    const pts = STAIRS.waypoints;
    let total = 0;
    const segLens: number[] = [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
      segLens.push(len);
      total += len;
    }
    let carry = 0;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = segLens[i];
      const ux = (b.x - a.x) / len;
      const uz = (b.z - a.z) / len;
      const nx = -uz;
      const nz = ux;
      let s = carry;
      while (s <= len) {
        const traveled = segLens.slice(0, i).reduce((p, q) => p + q, 0) + s;
        const t = traveled / total;
        const eased = smooth01(t);
        const targetY = Math.round(lerp(STAIRS.fromY, STAIRS.toY, eased));
        const px = a.x + ux * s;
        const pz = a.z + uz * s;
        for (const off of [-0.6, 0, 0.6]) {
          levelColumnTo(grid, Math.round(px + nx * off), Math.round(pz + nz * off), targetY);
        }
        s += 0.45;
      }
      carry = s - 0.45 - len;
    }
    // entrance step up onto the pagoda podium
    grid.set(77, 45, 66, VOXEL.FLAGSTONE);
  }

  // Approach path, shore walk, torii forecourt.
  stampPath(grid, APPROACH_PATH.points, 0.5, 2);
  stampPath(grid, SHORE_WALK.points, 0.5, 1);
  for (let z = 81; z <= 87; z += 1) {
    for (let x = 55; x <= 61; x += 1) {
      if ((x - 58) ** 2 + (z - 84) ** 2 > 2.6 * 2.6) continue;
      const topY = scanSurfaceY(grid, x, z);
      if (topY < 0) continue;
      const mat = grid.get(x, topY, z);
      if (mat === VOXEL.MOSS || mat === VOXEL.EARTH || mat === VOXEL.MOSSY_GRANITE) {
        grid.set(x, topY, z, VOXEL.FLAGSTONE);
      }
    }
  }
}