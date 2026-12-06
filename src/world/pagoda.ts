import type { Random, VoxelGrid } from '../voxels/grid';
import { VOXEL } from '../voxels/palette';
import { PAGODA_SPOT, PLATEAU, scanSurfaceY, VERANDA } from './terrain';
import type { WorldAnchors } from './buildWorld';

/**
 * Hero structure: a four-tier cliffside pagoda on the top terrace, with a
 * Kiyomizu-style stilted veranda cantilevering over the east cliff, vermilion
 * balustrades, shoji emissive walls, tokyo bracket courses under every eave,
 * corner lanterns under the upswept roof corners, and a sorin spire.
 *
 * Roof math: every roof column (dx, dz) relative to the pagoda centre gets
 *   u  = max(|dx|, |dz|) / halfWidth        (0 centre .. 1 eave edge)
 *   cf = (|dx| * |dz|) / halfWidth^2        (0 mid-edge .. 1 corner)
 *   y  = eaveY + round(rise * (1 - u)^1.7) + round(lift * cf^1.3)
 * so the perimeter rises smoothly from mid-edges (y = eaveY) to strictly
 * higher upturned corners (y = eaveY + lift), while the interior climbs to a
 * ridge at eaveY + rise.
 */

export interface PagodaRoofTierSpec {
  readonly storyY0: number;
  readonly wallHalfWidth: number;
  readonly eaveY: number;
  readonly halfWidth: number;
  readonly rise: number;
  readonly cornerLift: number;
}

export interface PagodaFootprint {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PagodaRoofTier {
  readonly index: number;
  readonly eaveY: number;
  readonly halfWidth: number;
  readonly rise: number;
  readonly cornerLift: number;
  readonly footprint: PagodaFootprint;
  /** Highest roof voxel Y found in the four outer corner columns. */
  readonly cornerY: number;
  /** Highest roof voxel Y found in the four mid-edge perimeter columns. */
  readonly midEdgeY: number;
}

export const PAGODA_TIERS: readonly PagodaRoofTierSpec[] = Object.freeze([
  { storyY0: 46, wallHalfWidth: 7, eaveY: 51, halfWidth: 10, rise: 4, cornerLift: 3 },
  { storyY0: 56, wallHalfWidth: 5, eaveY: 61, halfWidth: 8, rise: 3, cornerLift: 2 },
  { storyY0: 65, wallHalfWidth: 4, eaveY: 70, halfWidth: 6, rise: 3, cornerLift: 2 },
  { storyY0: 74, wallHalfWidth: 3, eaveY: 79, halfWidth: 5, rise: 3, cornerLift: 2 },
]);

export const PAGODA_BOUNDS = Object.freeze({
  minX: 76,
  minY: 44,
  maxX: 107,
  maxY: 91,
  minZ: 56,
  maxZ: 76,
});

export interface PagodaContext {
  readonly seed: number;
  readonly rng: Random;
  readonly anchors: WorldAnchors;
}

function levelPodiumBase(grid: VoxelGrid, cx: number, cz: number, half: number, surfaceY: number): void {
  for (let z = cz - half; z <= cz + half; z += 1) {
    for (let x = cx - half; x <= cx + half; x += 1) {
      const topY = scanSurfaceY(grid, x, z, 62);
      if (topY < 0) {
        for (let fy = surfaceY - 6; fy <= surfaceY; fy += 1) grid.set(x, fy, z, VOXEL.MOSSY_GRANITE);
        continue;
      }
      if (topY > surfaceY) {
        for (let cy = surfaceY + 1; cy <= topY; cy += 1) {
          if (grid.get(x, cy, z) !== VOXEL.AIR && grid.getTag(x, cy, z) !== 'water') grid.set(x, cy, z, VOXEL.AIR);
        }
      }
      for (let fy = topY + 1; fy < surfaceY; fy += 1) {
        if (grid.get(x, fy, z) === VOXEL.AIR) grid.set(x, fy, z, VOXEL.EARTH);
      }
      grid.set(x, surfaceY, z, VOXEL.MOSSY_GRANITE);
    }
  }
}

function buildStory(grid: VoxelGrid, cx: number, cz: number, spec: PagodaRoofTierSpec): void {
  const { storyY0: y0, wallHalfWidth: hw } = spec;
  // Interior mass so the pagoda reads solid from every angle.
  grid.fillBox(cx - hw, y0, cz - hw, cx + hw, y0 + 3, cz + hw, VOXEL.DARK_CEDAR);

  const setPerimeter = (y: number, materialFor: (s: number) => number): void => {
    for (let s = -hw; s <= hw; s += 1) {
      grid.set(cx + s, y, cz - hw, materialFor(s));
      grid.set(cx + s, y, cz + hw, materialFor(s));
      grid.set(cx - hw, y, cz + s, materialFor(s));
      grid.set(cx + hw, y, cz + s, materialFor(s));
    }
  };

  // Floor band, shoji storeys with mullions, vermilion fascia.
  setPerimeter(y0, () => VOXEL.AGED_CEDAR);
  const shojiMaterial = (s: number): number => {
    if (Math.abs(s) === hw) return VOXEL.DARK_CEDAR; // corner posts
    return s % 2 === 0 ? VOXEL.DARK_CEDAR : VOXEL.SHOJI_AMBER;
  };
  setPerimeter(y0 + 1, shojiMaterial);
  setPerimeter(y0 + 2, shojiMaterial);
  setPerimeter(y0 + 3, () => VOXEL.VERMILION);

  // Entrance door on the west face (the stairs arrive from the west).
  grid.set(cx - hw, y0 + 1, cz, VOXEL.AGED_CEDAR);
  grid.set(cx - hw, y0 + 2, cz, VOXEL.AGED_CEDAR);
  grid.set(cx - hw, y0 + 1, cz - 1, VOXEL.GOLD);

  // Tokyo bracket course: stepped corbel rings just under the eave line.
  const bracketLayer = y0 + 4;
  const bandInner = hw + 1;
  const bandOuter = Math.min(hw + 2, spec.halfWidth - 1);
  grid.fillBox(cx - hw, bracketLayer, cz - hw, cx + hw, bracketLayer, cz + hw, VOXEL.DARK_CEDAR);
  for (let dx = -bandOuter; dx <= bandOuter; dx += 1) {
    for (let dz = -bandOuter; dz <= bandOuter; dz += 1) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      if (ring < bandInner || ring > bandOuter) continue;
      const isCorner = Math.abs(dx) === ring && Math.abs(dz) === ring;
      const id = isCorner ? VOXEL.GOLD : (dx + dz) % 2 === 0 ? VOXEL.VERMILION : VOXEL.DARK_CEDAR;
      grid.set(cx + dx, bracketLayer, cz + dz, id);
    }
  }
}

function connectStoryToRoof(grid: VoxelGrid, cx: number, cz: number, hw: number, storyY0: number): void {
  for (let dz = -hw; dz <= hw; dz += 1) {
    for (let dx = -hw; dx <= hw; dx += 1) {
      for (let y = storyY0 - 1; y >= storyY0 - 4; y -= 1) {
        if (grid.get(cx + dx, y, cz + dz) === VOXEL.AIR) grid.set(cx + dx, y, cz + dz, VOXEL.DARK_CEDAR);
      }
    }
  }
}

function buildRoof(grid: VoxelGrid, cx: number, cz: number, spec: PagodaRoofTierSpec): void {
  const { eaveY, halfWidth: hw, rise, cornerLift: lift } = spec;
  for (let dz = -hw; dz <= hw; dz += 1) {
    for (let dx = -hw; dx <= hw; dx += 1) {
      const ax = Math.abs(dx);
      const az = Math.abs(dz);
      const u = Math.max(ax, az) / hw;
      const cf = (ax * az) / (hw * hw);
      const surfaceY = eaveY + Math.round(rise * Math.pow(1 - u, 1.7)) + Math.round(lift * Math.pow(cf, 1.3));
      const bottom = Math.max(eaveY, surfaceY - 1);
      for (let y = bottom; y <= surfaceY; y += 1) {
        let id: number;
        if (y === surfaceY) {
          id = u >= 0.93 || u <= 0.3 ? VOXEL.SLATE_RIDGE : VOXEL.SLATE_TILE;
        } else {
          id = VOXEL.DARK_CEDAR;
        }
        grid.set(cx + dx, y, cz + dz, id);
      }
    }
  }
}

function measureTier(
  grid: VoxelGrid,
  cx: number,
  cz: number,
  spec: PagodaRoofTierSpec,
  index: number,
): PagodaRoofTier {
  const { eaveY, halfWidth: hw, rise, cornerLift: lift } = spec;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let cornerY = -1;
  let midEdgeY = -1;
  const corners = [
    [-hw, -hw],
    [-hw, hw],
    [hw, -hw],
    [hw, hw],
  ];
  const mids = [
    [-hw, 0],
    [hw, 0],
    [0, -hw],
    [0, hw],
  ];
  for (let y = eaveY; y <= eaveY + rise + lift + 1; y += 1) {
    for (let z = cz - hw - 1; z <= cz + hw + 1; z += 1) {
      for (let x = cx - hw - 1; x <= cx + hw + 1; x += 1) {
        const id = grid.get(x, y, z);
        if (id !== VOXEL.SLATE_TILE && id !== VOXEL.SLATE_RIDGE) continue;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
        for (const [cdx, cdz] of corners) {
          if (x === cx + cdx && z === cz + cdz) cornerY = Math.max(cornerY, y);
        }
        for (const [mdx, mdz] of mids) {
          if (x === cx + mdx && z === cz + mdz) midEdgeY = Math.max(midEdgeY, y);
        }
      }
    }
  }
  return {
    index,
    eaveY,
    halfWidth: hw,
    rise,
    cornerLift: lift,
    footprint: { minX, maxX, minZ, maxZ },
    cornerY,
    midEdgeY,
  };
}

function buildSorin(grid: VoxelGrid, cx: number, cz: number, topTier: PagodaRoofTierSpec): void {
  const ridgeY = topTier.eaveY + topTier.rise;
  grid.cylinderY(cx, cz, ridgeY + 1, ridgeY + 1, 2.4, VOXEL.DARK_CEDAR);
  grid.cylinderY(cx, cz, ridgeY + 2, ridgeY + 3, 1.1, VOXEL.GOLD);
  grid.cylinderY(cx, cz, ridgeY + 4, ridgeY + 5, 0.9, VOXEL.GOLD);
  grid.cylinderY(cx, cz, ridgeY + 6, ridgeY + 6, 0.6, VOXEL.GOLD);
  grid.ellipsoid(cx, ridgeY + 7.4, cz, 1.05, 1.05, 1.05, VOXEL.GOLD, 0.05);
}

function buildVeranda(grid: VoxelGrid, ctx: PagodaContext): void {
  const { anchors } = ctx;
  const deckY = VERANDA.deckY;
  // Kiyomizu-style stage cantilevering over the east cliff.
  grid.fillBox(VERANDA.minX, deckY, VERANDA.minZ, VERANDA.maxX, deckY, VERANDA.maxZ, VOXEL.AGED_CEDAR);

  // Stilts drop from the deck to whatever solid terrain lies below (terrace
  // slope or the veranda rock shelf), so every base is grounded.
  for (const x of VERANDA.stiltRowsX) {
    for (const z of VERANDA.stiltColsZ) {
      const groundY = scanSurfaceY(grid, x, z, deckY - 1);
      // groundY >= deckY - 1 means the deck already rests on terrain here
      if (groundY < 0 || groundY + 1 >= deckY) continue;
      for (let y = groundY + 1; y < deckY; y += 1) {
        grid.set(x, y, z, VOXEL.DARK_CEDAR);
      }
      anchors.stiltBases.push({ x, y: groundY + 1, z });
    }
  }

  // Vermilion balustrades along the deck edges.
  const postY = [deckY + 1, deckY + 2];
  for (let x = VERANDA.minX; x <= VERANDA.maxX; x += 1) {
    grid.set(x, deckY + 3, VERANDA.minZ, VOXEL.VERMILION);
    grid.set(x, deckY + 3, VERANDA.maxZ, VOXEL.VERMILION);
  }
  for (let x = VERANDA.minX; x <= VERANDA.maxX; x += 2) {
    for (const y of postY) {
      grid.set(x, y, VERANDA.minZ, VOXEL.VERMILION);
      grid.set(x, y, VERANDA.maxZ, VOXEL.VERMILION);
    }
  }
  for (let z = VERANDA.minZ; z <= VERANDA.maxZ; z += 1) {
    grid.set(VERANDA.maxX, deckY + 3, z, VOXEL.VERMILION);
  }
  for (let z = VERANDA.minZ; z <= VERANDA.maxZ; z += 2) {
    for (const y of postY) grid.set(VERANDA.maxX, y, z, VOXEL.VERMILION);
  }

  // Paper lanterns capping the deck's outer corners.
  for (const z of [VERANDA.minZ, VERANDA.maxZ]) {
    grid.set(VERANDA.maxX, deckY + 3, z, VOXEL.PAPER_LANTERN);
    anchors.lanternPositions.push({ x: VERANDA.maxX, y: deckY + 3, z, kind: 'veranda' });
  }
}

function buildBalcony(grid: VoxelGrid, cx: number, cz: number): void {
  // Small vermilion-railed balcony on the second storey's south face.
  const y0 = PAGODA_TIERS[1].storyY0;
  const wallZ = cz + PAGODA_TIERS[1].wallHalfWidth;
  grid.fillBox(cx - 4, y0, wallZ + 1, cx + 4, y0, wallZ + 2, VOXEL.AGED_CEDAR);
  for (let x = cx - 4; x <= cx + 4; x += 1) {
    grid.set(x, y0 + 3, wallZ + 2, VOXEL.VERMILION);
  }
  for (let x = cx - 4; x <= cx + 4; x += 2) {
    grid.set(x, y0 + 1, wallZ + 2, VOXEL.VERMILION);
    grid.set(x, y0 + 2, wallZ + 2, VOXEL.VERMILION);
  }
  for (const x of [cx - 4, cx + 4]) {
    for (let z = wallZ + 1; z <= wallZ + 2; z += 1) {
      grid.set(x, y0 + 1, z, VOXEL.VERMILION);
      grid.set(x, y0 + 2, z, VOXEL.VERMILION);
      grid.set(x, y0 + 3, z, VOXEL.VERMILION);
    }
  }
}

export function buildPagoda(grid: VoxelGrid, ctx: PagodaContext): PagodaRoofTier[] {
  const { anchors } = ctx;
  const cx = PAGODA_SPOT.cx;
  const cz = PAGODA_SPOT.cz;

  // Levelled stone podium base on the top terrace.
  levelPodiumBase(grid, cx, cz, 9, PLATEAU.topSurfaceY);
  grid.fillBox(cx - 8, PLATEAU.topSurfaceY + 1, cz - 8, cx + 8, PLATEAU.topSurfaceY + 1, cz + 8, VOXEL.MOSSY_GRANITE);
  grid.set(cx - 9, PLATEAU.topSurfaceY + 1, cz, VOXEL.FLAGSTONE); // entrance step

  const tiers: PagodaRoofTier[] = [];
  for (let i = 0; i < PAGODA_TIERS.length; i += 1) {
    const spec = PAGODA_TIERS[i];
    buildStory(grid, cx, cz, spec);
    if (i === 1) buildBalcony(grid, cx, cz);
    buildRoof(grid, cx, cz, spec);
    tiers.push(measureTier(grid, cx, cz, spec, i));
    if (i + 1 < PAGODA_TIERS.length) {
      connectStoryToRoof(grid, cx, cz, PAGODA_TIERS[i + 1].wallHalfWidth, PAGODA_TIERS[i + 1].storyY0);
    }
    // Corner lanterns hang under each upswept roof corner.
    for (const [dx, dz] of [
      [-spec.halfWidth, -spec.halfWidth],
      [-spec.halfWidth, spec.halfWidth],
      [spec.halfWidth, -spec.halfWidth],
      [spec.halfWidth, spec.halfWidth],
    ] as const) {
      const y = spec.eaveY + spec.cornerLift - 2;
      grid.set(cx + dx, y, cz + dz, VOXEL.LANTERN_CRIMSON);
      anchors.lanternPositions.push({ x: cx + dx, y, z: cz + dz, kind: 'pagodaCorner' });
    }
  }

  buildSorin(grid, cx, cz, PAGODA_TIERS[PAGODA_TIERS.length - 1]);
  buildVeranda(grid, ctx);

  anchors.pagodaRoofTiers.push(...tiers);
  return tiers;
}