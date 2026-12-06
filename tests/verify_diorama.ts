import * as THREE from 'three';
import { buildWorld } from '../src/world/buildWorld';
import { buildChunkMeshes, collectWorldMeshStats } from '../src/voxels/mesher';
import { paletteEntry, VOXEL } from '../src/voxels/palette';

interface VerificationFailure {
  message: string;
}

const failures: VerificationFailure[] = [];

function assert(condition: boolean, message: string): void {
  if (!condition) failures.push({ message });
}



function countPaletteTag(grid: ReturnType<typeof buildWorld>['grid'], tag: 'emissive' | 'water' | 'foliage' | 'opaque'): number {
  let count = 0;
  for (let index = 0; index < grid.data.length; index += 1) {
    if (grid.data[index] !== VOXEL.AIR && paletteEntry(grid.data[index]).tag === tag) count += 1;
  }
  return count;
}

function countIdInRange(
  grid: ReturnType<typeof buildWorld>['grid'],
  id: number,
  bounds: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number },
): number {
  let count = 0;
  const x0 = Math.max(0, bounds.minX);
  const x1 = Math.min(grid.size.x - 1, bounds.maxX);
  const y0 = Math.max(0, bounds.minY);
  const y1 = Math.min(grid.size.y - 1, bounds.maxY);
  const z0 = Math.max(0, bounds.minZ);
  const z1 = Math.min(grid.size.z - 1, bounds.maxZ);
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (grid.get(x, y, z) === id) count += 1;
      }
    }
  }
  return count;
}

function boundsContain(
  bounds: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number },
  x: number,
  y: number,
  z: number,
): boolean {
  return x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY && z >= bounds.minZ && z <= bounds.maxZ;
}

console.log('Kumo-no-Taki headless geometry verifier');
console.log('Building deterministic voxel world…');
const started = Date.now();
const world = buildWorld();
const { grid, anchors } = world;
console.log(`World built in ${Date.now() - started} ms: ${grid.solidCount.toLocaleString()} solid voxels`);

const voxelHash = (source: Uint8Array): number => {
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source[index];
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};
const repeatedWorld = buildWorld();
assert(
  voxelHash(repeatedWorld.grid.data) === voxelHash(grid.data),
  'world reconstruction is not byte-identical',
);
assert(
  repeatedWorld.grid.solidCount === grid.solidCount,
  'world reconstruction solid count is not deterministic',
);
console.log('Determinism: repeated world reconstruction is byte-identical');

console.log('Building face-culled chunk geometry with 4-corner voxel AO…');
const meshStarted = Date.now();
const chunks = buildChunkMeshes(grid);
const stats = collectWorldMeshStats(chunks, grid.solidCount);
console.log(`Meshed ${chunks.length} bucket-chunks in ${Date.now() - meshStarted} ms`);

// 1. Richness, hidden-face culling, and buffer integrity.
assert(grid.solidCount >= 25_000, `solid voxel count ${grid.solidCount} is below 25,000`);
assert(stats.cullRatio >= 0.65, `hidden-face cull ratio ${(stats.cullRatio * 100).toFixed(2)}% is below 65%`);
assert(stats.emittedFaceCount > 0, 'mesher emitted zero faces');
assert(stats.triangleCount === stats.emittedFaceCount * 2, 'every emitted quad did not become exactly two triangles');

let finiteBufferCount = 0;
let indexedTriangleCount = 0;
for (const chunk of chunks) {
  const position = chunk.geometry.getAttribute('position') as THREE.BufferAttribute;
  const normal = chunk.geometry.getAttribute('normal') as THREE.BufferAttribute;
  const color = chunk.geometry.getAttribute('color') as THREE.BufferAttribute;
  const ao = chunk.geometry.getAttribute('ao') as THREE.BufferAttribute;
  const index = chunk.geometry.getIndex();

  for (const attribute of [position, normal, color, ao]) {
    for (let vertex = 0; vertex < attribute.count; vertex += 1) {
      for (let component = 0; component < attribute.itemSize; component += 1) {
        const value = attribute.getComponent(vertex, component);
        assert(Number.isFinite(value), `non-finite value in ${chunk.geometry.name} attribute ${attribute.name}`);
        finiteBufferCount += 1;
      }
    }
  }

  assert(position.count === normal.count && position.count === color.count && position.count === ao.count, 'chunk attribute counts diverged');
  assert(color.count % 4 === 0, 'chunk vertex count is not a multiple of emitted quads');
  if (index) {
    indexedTriangleCount += index.count / 3;
    for (let triangleIndex = 0; triangleIndex < index.count; triangleIndex += 3) {
      const a = index.getX(triangleIndex);
      const b = index.getX(triangleIndex + 1);
      const c = index.getX(triangleIndex + 2);
      assert(Number.isInteger(a) && Number.isInteger(b) && Number.isInteger(c), 'non-integer triangle index');
      assert(a >= 0 && b >= 0 && c >= 0 && a < position.count && b < position.count && c < position.count, 'triangle index out of bounds');
      assert(a !== b && b !== c && a !== c, 'degenerate triangle indices');
    }
  }
}
assert(indexedTriangleCount === stats.triangleCount, 'indexed triangle total does not match mesh stats');
console.log(`Buffer integrity: ${finiteBufferCount.toLocaleString()} finite scalar components checked`);

// 2. Genuine baked voxel AO: not merely present, but visibly varied.
assert(stats.aoDistinctValues >= 3, `AO has only ${stats.aoDistinctValues} distinct brightness levels`);
assert(stats.aoMinimum < 1, 'AO has no shadowed crease vertices');
assert(stats.aoMaximum === 1, 'AO has no fully exposed bright vertices');
let aoShadowedVertices = 0;
let aoBrightVertices = 0;
for (const chunk of chunks) {
  const ao = chunk.geometry.getAttribute('ao') as THREE.BufferAttribute;
  for (let index = 0; index < ao.count; index += 1) {
    const value = ao.getX(index);
    if (value < 1) aoShadowedVertices += 1;
    if (value === 1) aoBrightVertices += 1;
  }
}
assert(aoShadowedVertices > 100, `only ${aoShadowedVertices} AO-shadowed vertices found`);
assert(aoBrightVertices > 100, `only ${aoBrightVertices} fully bright AO vertices found`);
console.log(`Voxel AO: ${stats.aoDistinctValues} levels, ${aoShadowedVertices.toLocaleString()} shadowed / ${aoBrightVertices.toLocaleString()} bright vertices`);

// 3. Architectural and semantic integrity.
assert(anchors.pagodaRoofTiers.length === 4, `expected 4 pagoda roof tiers, found ${anchors.pagodaRoofTiers.length}`);
for (let tier = 0; tier + 1 < anchors.pagodaRoofTiers.length; tier += 1) {
  const lower = anchors.pagodaRoofTiers[tier].footprint;
  const upper = anchors.pagodaRoofTiers[tier + 1].footprint;
  assert(
    upper.minX > lower.minX && upper.maxX < lower.maxX && upper.minZ > lower.minZ && upper.maxZ < lower.maxZ,
    `roof tier ${tier + 2} footprint does not taper monotonically from tier ${tier + 1}`,
  );
}
for (const tier of anchors.pagodaRoofTiers) {
  assert(tier.cornerY > tier.midEdgeY, `roof tier ${tier.index + 1} corners are not strictly higher than mid-edges`);
  const roofYBounds = {
    minX: tier.footprint.minX,
    maxX: tier.footprint.maxX,
    minZ: tier.footprint.minZ,
    maxZ: tier.footprint.maxZ,
    minY: tier.eaveY,
    maxY: tier.eaveY + tier.rise + tier.cornerLift,
  };
  assert(
    countIdInRange(grid, VOXEL.SLATE_TILE, roofYBounds) + countIdInRange(grid, VOXEL.SLATE_RIDGE, roofYBounds) > 0,
    `roof tier ${tier.index + 1} has no slate voxels in its recorded footprint`,
  );
}

const emissiveCount = countPaletteTag(grid, 'emissive');
const waterCount = countPaletteTag(grid, 'water');
const sakuraIds = [VOXEL.SAKURA_BLUSH, VOXEL.SAKURA_IVORY, VOXEL.SAKURA_ROSE, VOXEL.SAKURA_DEEP];
let sakuraCount = 0;
for (const id of sakuraIds) {
  for (let index = 0; index < grid.data.length; index += 1) {
    if (grid.data[index] === id) sakuraCount += 1;
  }
}
const bridgeVermilionCount = countIdInRange(grid, VOXEL.VERMILION, anchors.bridgeBounds);
assert(emissiveCount > 0, 'no emissive shoji/lantern voxels found');
assert(waterCount > 0, 'no water voxels found');
assert(sakuraCount > 0, 'no sakura foliage voxels found');
assert(bridgeVermilionCount > 0, 'no vermilion bridge voxels found in bridge bounds');

const pondBounds = anchors.pondWaterBounds;
const gorgeBounds = anchors.gorgeBounds;
const fallBounds = anchors.waterfallBounds;
const pagodaBounds = anchors.pagodaBounds;
let waterInValidBounds = 0;
let emissiveInValidBounds = 0;
let sakuraInCanopy = 0;
for (let y = 0; y < grid.size.y; y += 1) {
  for (let z = 0; z < grid.size.z; z += 1) {
    for (let x = 0; x < grid.size.x; x += 1) {
      const id = grid.get(x, y, z);
      if (id === VOXEL.AIR) continue;
      const tag = paletteEntry(id).tag;
      if (tag === 'water') {
        if (boundsContain(pondBounds, x, y, z) || boundsContain(gorgeBounds, x, y, z) || boundsContain(fallBounds, x, y, z)) waterInValidBounds += 1;
      } else if (tag === 'emissive') {
        const nearPagoda = boundsContain(pagodaBounds, x, y, z);
        const nearLantern = anchors.lanternPositions.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 <= 3.2 ** 2);
        if (nearPagoda || nearLantern) emissiveInValidBounds += 1;
      } else if ((sakuraIds as readonly number[]).includes(id)) {
        if (anchors.sakuraCanopyEmitters.some((e) => (e.x - x) ** 2 + (e.y - y) ** 2 + (e.z - z) ** 2 <= (e.radius + 0.75) ** 2)) sakuraInCanopy += 1;
      }
    }
  }
}
assert(waterInValidBounds === waterCount, `${waterCount - waterInValidBounds} water voxels fall outside pond/gorge/waterfall bounds`);
assert(emissiveInValidBounds === emissiveCount, `${emissiveCount - emissiveInValidBounds} emissive voxels fall outside pagoda/lantern bounds`);
assert(sakuraInCanopy === sakuraCount, `${sakuraCount - sakuraInCanopy} sakura voxels fall outside canopy emitters`);

assert(anchors.stiltBases.length >= 6, `expected at least 6 veranda stilts, found ${anchors.stiltBases.length}`);
for (const base of anchors.stiltBases) {
  assert(grid.get(base.x, base.y - 1, base.z) !== VOXEL.AIR, `stilt at ${base.x},${base.y},${base.z} does not connect to solid terrain`);
}
assert(anchors.toriiBasePositions.length >= 2, `expected 2 torii pillar bases, found ${anchors.toriiBasePositions.length}`);
for (const base of anchors.toriiBasePositions) {
  assert(grid.get(base.x, base.y - 1, base.z) !== VOXEL.AIR, `torii pillar at ${base.x},${base.y},${base.z} does not rest on solid terrain`);
}

assert(world.stats.checks.solidMinimumMet, 'world self-check: solid minimum failed');
assert(world.stats.checks.roofTiersMonotonic, 'world self-check: roof taper failed');
assert(world.stats.checks.roofCornersAboveMidEdges, 'world self-check: upturned eaves failed');
assert(world.stats.checks.stiltBasesGrounded, 'world self-check: stilt grounding failed');
assert(world.stats.checks.toriiBasesGrounded, 'world self-check: torii grounding failed');
assert(world.stats.checks.waterWithinExpectedBounds, 'world self-check: water bounds failed');
assert(world.stats.checks.emissiveWithinPagodaOrLanterns, 'world self-check: emissive bounds failed');
assert(world.stats.checks.sakuraWithinCanopyEmitters, 'world self-check: sakura canopy bounds failed');
assert(world.stats.checks.bridgeSpansWater, 'world self-check: bridge does not span water');

console.log('\nVerification summary');
console.table({
  solidVoxels: grid.solidCount,
  theoreticalFaces: stats.theoreticalFaceCount,
  emittedFaces: stats.emittedFaceCount,
  cullRatioPercent: Number((stats.cullRatio * 100).toFixed(2)),
  triangles: stats.triangleCount,
  vertices: stats.vertexCount,
  emissiveVoxels: emissiveCount,
  waterVoxels: waterCount,
  sakuraVoxels: sakuraCount,
  bridgeVermilionVoxels: bridgeVermilionCount,
  roofTiers: anchors.pagodaRoofTiers.length,
  stiltBases: anchors.stiltBases.length,
  toriiBases: anchors.toriiBasePositions.length,
});

if (failures.length > 0) {
  console.error(`\nFAILED: ${failures.length} assertion(s)`);
  for (const failure of failures) console.error(`  × ${failure.message}`);
  process.exit(1);
}

console.log('\nPASSED: richness, culling, AO, architecture, semantic bounds, and grounding checks.');
for (const chunk of chunks) chunk.geometry.dispose();