import { createRandom, VoxelGrid, type Random, type VoxelBounds } from '../voxels/grid';
import { PALETTE, VOXEL, paletteEntry } from '../voxels/palette';
import {
  buildTerrain,
  BRIDGE_SPAN,
  GORGE,
  islandExitPoint,
  PAGODA_SPOT,
  PLATEAU,
  POND_LOBES,
  SHORE_WALK,
  TORII_SPOT,
  WORLD_SEED,
  scanSurfaceY,
} from './terrain';
import { buildPagoda, PAGODA_BOUNDS, type PagodaRoofTier } from './pagoda';
import { buildLandmarks, type CanopyEmitter } from './landmarks';

/**
 * World orchestration: deterministic composition of terrain, pagoda and
 * landmarks into a single VoxelGrid, plus the semantic anchor set the scene
 * and the diorama verifier consume.
 */

export interface AnchorPoint {
  x: number;
  y: number;
  z: number;
}

export interface LanternPosition extends AnchorPoint {
  kind: 'toro' | 'pagodaCorner' | 'veranda';
}

export interface CameraTarget extends AnchorPoint {
  label: string;
}

export interface WorldAnchors {
  readonly seed: number;

  // -- semantic layout -------------------------------------------------------
  readonly pondCenter: AnchorPoint;
  readonly pondSurfaceY: number;
  readonly waterfallExit: AnchorPoint;
  readonly waterfallBottomY: number;
  readonly pagodaCenter: AnchorPoint;
  readonly pagodaBaseY: number;
  readonly terraceSurfaceY: number;
  readonly toriiCenter: AnchorPoint;
  readonly bridgeSpan: { readonly from: AnchorPoint; readonly to: AnchorPoint };

  // -- required anchor sets ---------------------------------------------------
  readonly waterfallLedges: AnchorPoint[];
  readonly pondPath: AnchorPoint[];
  readonly lanternPositions: LanternPosition[];
  readonly sakuraCanopyEmitters: CanopyEmitter[];
  readonly cameraTargets: CameraTarget[];
  readonly pagodaRoofTiers: PagodaRoofTier[];
  readonly stiltBases: AnchorPoint[];
  readonly toriiBasePositions: AnchorPoint[];

  // -- validity bounds ----------------------------------------------------------
  pondWaterBounds: VoxelBounds;
  gorgeBounds: VoxelBounds;
  waterfallBounds: VoxelBounds;
  bridgeBounds: VoxelBounds;
  pagodaBounds: VoxelBounds;
}

export interface WorldSelfChecks {
  solidMinimumMet: boolean;
  roofTiersMonotonic: boolean;
  roofCornersAboveMidEdges: boolean;
  stiltBasesGrounded: boolean;
  toriiBasesGrounded: boolean;
  waterWithinExpectedBounds: boolean;
  emissiveWithinPagodaOrLanterns: boolean;
  sakuraWithinCanopyEmitters: boolean;
  bridgeSpansWater: boolean;
}

export interface WorldBuildStats {
  seed: number;
  solidVoxelCount: number;
  materialCounts: Record<string, number>;
  categoryCounts: { emissive: number; water: number; foliage: number };
  checks: WorldSelfChecks;
}

export interface WorldBuildResult {
  grid: VoxelGrid;
  anchors: WorldAnchors;
  stats: WorldBuildStats;
}

const EMPTY_BOUNDS: VoxelBounds = { minX: 0, minY: 0, minZ: 0, maxX: -1, maxY: -1, maxZ: -1 };

function expandBounds(b: VoxelBounds, m: number): VoxelBounds {
  return {
    minX: b.minX - m,
    minY: b.minY - m,
    minZ: b.minZ - m,
    maxX: b.maxX + m,
    maxY: b.maxY + m,
    maxZ: b.maxZ + m,
  };
}

function boundsContain(b: VoxelBounds, x: number, y: number, z: number): boolean {
  return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY && z >= b.minZ && z <= b.maxZ;
}

function computeStaticBounds(exit: { x: number; z: number }): {
  pondWaterBounds: VoxelBounds;
  gorgeBounds: VoxelBounds;
  waterfallBounds: VoxelBounds;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const lobe of POND_LOBES) {
    minX = Math.min(minX, lobe.cx - lobe.rx);
    maxX = Math.max(maxX, lobe.cx + lobe.rx);
    minZ = Math.min(minZ, lobe.cz - lobe.rz);
    maxZ = Math.max(maxZ, lobe.cz + lobe.rz);
    minY = Math.min(minY, lobe.floorY);
    maxY = Math.max(maxY, lobe.waterY);
  }
  const pondWaterBounds: VoxelBounds = { minX, minY: minY - 1, minZ, maxX, maxY: maxY + 1, maxZ };

  const gx = [46.5, 47.5, 48.5, exit.x];
  const gz = [71, 80, 90, exit.z];
  const gorgeBounds: VoxelBounds = {
    minX: Math.floor(Math.min(...gx)) - 5,
    minY: GORGE.endFloorY - 1,
    minZ: Math.floor(Math.min(...gz)) - 2,
    maxX: Math.ceil(Math.max(...gx)) + 5,
    maxY: GORGE.startWaterY + 1,
    maxZ: Math.ceil(Math.max(...gz)) + 2,
  };

  const waterfallBounds: VoxelBounds = {
    minX: Math.round(exit.x) - 4,
    minY: GORGE.fallBottomY - 1,
    minZ: Math.round(exit.z) - 1,
    maxX: Math.round(exit.x) + 4,
    maxY: GORGE.endWaterY + 1,
    maxZ: Math.round(exit.z) + 3,
  };

  return { pondWaterBounds, gorgeBounds, waterfallBounds };
}

const LANTERN_KIND_PRIORITY: Record<LanternPosition['kind'], number> = {
  veranda: 0,
  toro: 1,
  pagodaCorner: 2,
};

export function buildWorld(): WorldBuildResult {
  const seed = WORLD_SEED;
  const rng: Random = createRandom(seed);
  const grid = new VoxelGrid();
  const exit = islandExitPoint(seed);
  const staticBounds = computeStaticBounds(exit);

  const anchors: WorldAnchors = {
    seed,
    pondCenter: { x: POND_LOBES[0].cx, y: POND_LOBES[0].waterY, z: POND_LOBES[0].cz },
    pondSurfaceY: POND_LOBES[0].waterY,
    waterfallExit: { x: Math.round(exit.x), y: GORGE.endWaterY, z: Math.round(exit.z) },
    waterfallBottomY: GORGE.fallBottomY,
    pagodaCenter: { x: PAGODA_SPOT.cx, y: PAGODA_SPOT.surfaceY, z: PAGODA_SPOT.cz },
    pagodaBaseY: PAGODA_SPOT.surfaceY,
    terraceSurfaceY: PLATEAU.topSurfaceY,
    toriiCenter: { x: TORII_SPOT.x, y: 35, z: TORII_SPOT.z },
    bridgeSpan: {
      from: { x: Math.round(BRIDGE_SPAN.ax), y: BRIDGE_SPAN.endY, z: Math.round(BRIDGE_SPAN.az) },
      to: { x: Math.round(BRIDGE_SPAN.bx), y: BRIDGE_SPAN.endY, z: Math.round(BRIDGE_SPAN.bz) },
    },
    waterfallLedges: [],
    pondPath: [],
    lanternPositions: [],
    sakuraCanopyEmitters: [],
    cameraTargets: [
      { x: 56, y: 44, z: 56, label: 'island-overview' },
      { x: PAGODA_SPOT.cx, y: 58, z: PAGODA_SPOT.cz, label: 'pagoda' },
      { x: PAGODA_SPOT.cx, y: 85, z: PAGODA_SPOT.cz, label: 'sorin-spire' },
      { x: 100, y: 47, z: PAGODA_SPOT.cz, label: 'veranda' },
      { x: 46, y: 33, z: 60, label: 'koi-pond' },
      { x: 41, y: 37, z: 56, label: 'islet-toro' },
      { x: 33, y: 38, z: 48.5, label: 'moon-bridge' },
      { x: TORII_SPOT.x, y: 42, z: TORII_SPOT.z, label: 'torii' },
      { x: Math.round(exit.x), y: 20, z: Math.round(exit.z) + 2, label: 'waterfall' },
      { x: 25, y: 40, z: 32, label: 'bamboo-grove' },
    ],
    pagodaRoofTiers: [],
    stiltBases: [],
    toriiBasePositions: [],
    pondWaterBounds: staticBounds.pondWaterBounds,
    gorgeBounds: staticBounds.gorgeBounds,
    waterfallBounds: staticBounds.waterfallBounds,
    bridgeBounds: EMPTY_BOUNDS,
    pagodaBounds: { ...PAGODA_BOUNDS },
  };

  buildTerrain(grid, { seed, rng, anchors });
  buildPagoda(grid, { seed, rng, anchors });
  const landmarkResults = buildLandmarks(grid, { seed, rng, anchors });
  anchors.bridgeBounds = landmarkResults.bridgeBounds;

  // pondPath: semantic waypoints around the pond shore with real surface heights
  anchors.pondPath.push(
    ...SHORE_WALK.points.map((p) => ({ x: Math.round(p.x), y: Math.max(0, scanSurfaceY(grid, Math.round(p.x), Math.round(p.z))), z: Math.round(p.z) })),
  );

  // lighting order: veranda and path lanterns first so early point lights land there
  anchors.lanternPositions.sort((a, b) => LANTERN_KIND_PRIORITY[a.kind] - LANTERN_KIND_PRIORITY[b.kind]);

  const stats = collectStats(grid, anchors);
  return { grid, anchors, stats };
}

function collectStats(grid: VoxelGrid, anchors: WorldAnchors): WorldBuildStats {
  const materialCounts: Record<string, number> = {};
  const categoryCounts = { emissive: 0, water: 0, foliage: 0 };

  const pondB = expandBounds(anchors.pondWaterBounds, 1);
  const gorgeB = expandBounds(anchors.gorgeBounds, 1);
  const fallB = expandBounds(anchors.waterfallBounds, 1);
  const pagodaB = expandBounds(anchors.pagodaBounds, 1);

  let waterOk = true;
  let emissiveOk = true;
  let sakuraOk = true;

  for (let y = 0; y < grid.size.y; y += 1) {
    for (let z = 0; z < grid.size.z; z += 1) {
      for (let x = 0; x < grid.size.x; x += 1) {
        const id = grid.get(x, y, z);
        if (id === VOXEL.AIR) continue;
        const entry = paletteEntry(id);
        materialCounts[entry.name] = (materialCounts[entry.name] ?? 0) + 1;
        if (entry.tag === 'emissive') categoryCounts.emissive += 1;
        if (entry.tag === 'water') categoryCounts.water += 1;
        if (entry.tag === 'foliage') categoryCounts.foliage += 1;

        if (entry.tag === 'water') {
          if (!(boundsContain(pondB, x, y, z) || boundsContain(gorgeB, x, y, z) || boundsContain(fallB, x, y, z))) {
            waterOk = false;
          }
        } else if (entry.tag === 'emissive') {
          const nearPagoda = boundsContain(pagodaB, x, y, z);
          const nearLantern = anchors.lanternPositions.some(
            (p) => (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 <= 2.6 * 2.6,
          );
          if (!nearPagoda && !nearLantern) emissiveOk = false;
        }
        if (
          id === VOXEL.SAKURA_BLUSH ||
          id === VOXEL.SAKURA_IVORY ||
          id === VOXEL.SAKURA_ROSE ||
          id === VOXEL.SAKURA_DEEP
        ) {
          const covered = anchors.sakuraCanopyEmitters.some(
            (e) => (e.x - x) ** 2 + (e.y - y) ** 2 + (e.z - z) ** 2 <= (e.radius + 0.5) ** 2,
          );
          if (!covered) sakuraOk = false;
        }
      }
    }
  }

  const tiers = anchors.pagodaRoofTiers;
  let roofTiersMonotonic = tiers.length === 4;
  for (let i = 0; i + 1 < tiers.length; i += 1) {
    const a = tiers[i].footprint;
    const b = tiers[i + 1].footprint;
    if (!(b.minX > a.minX && b.maxX < a.maxX && b.minZ > a.minZ && b.maxZ < a.maxZ)) roofTiersMonotonic = false;
  }
  const roofCornersAboveMidEdges = tiers.length > 0 && tiers.every((t) => t.cornerY > t.midEdgeY);

  const stiltBasesGrounded =
    anchors.stiltBases.length > 0 &&
    anchors.stiltBases.every((p) => grid.get(p.x, p.y - 1, p.z) !== VOXEL.AIR);
  const toriiBasesGrounded =
    anchors.toriiBasePositions.length >= 2 &&
    anchors.toriiBasePositions.every((p) => grid.get(p.x, p.y - 1, p.z) !== VOXEL.AIR);

  // bridge: vermilion structure present and water flowing beneath its midpoint
  let bridgeVermilion = 0;
  const bb = anchors.bridgeBounds;
  for (let y = bb.minY; y <= bb.maxY; y += 1) {
    for (let z = bb.minZ; z <= bb.maxZ; z += 1) {
      for (let x = bb.minX; x <= bb.maxX; x += 1) {
        if (grid.get(x, y, z) === VOXEL.VERMILION) bridgeVermilion += 1;
      }
    }
  }
  const midX = Math.round((BRIDGE_SPAN.ax + BRIDGE_SPAN.bx) / 2);
  const midZ = Math.round((BRIDGE_SPAN.az + BRIDGE_SPAN.bz) / 2);
  let waterUnderBridge = false;
  for (let y = 28; y <= 34; y += 1) {
    if (grid.get(midX, y, midZ) === VOXEL.WATER) waterUnderBridge = true;
  }

  return {
    seed: anchors.seed,
    solidVoxelCount: grid.solidCount,
    materialCounts,
    categoryCounts,
    checks: {
      solidMinimumMet: grid.solidCount >= 25000,
      roofTiersMonotonic,
      roofCornersAboveMidEdges,
      stiltBasesGrounded,
      toriiBasesGrounded,
      waterWithinExpectedBounds: waterOk,
      emissiveWithinPagodaOrLanterns: emissiveOk,
      sakuraWithinCanopyEmitters: sakuraOk,
      bridgeSpansWater: bridgeVermilion > 0 && waterUnderBridge,
    },
  };
}

// re-exported for convenience of scene wiring
export { PALETTE };
export type { PagodaRoofTier, CanopyEmitter };