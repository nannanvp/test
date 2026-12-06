import * as THREE from 'three';
import { CHUNK_SIZE, hash01, type VoxelGrid } from './grid';
import { isOpaqueTag, paletteEntry, VOXEL } from './palette';

export type RenderBucket = 'opaque' | 'emissive' | 'water';

export interface MeshBucketData {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  ao: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

export interface ChunkMeshResult {
  bucket: RenderBucket;
  geometry: THREE.BufferGeometry;
  voxelCount: number;
  emittedFaceCount: number;
}

export interface WorldMeshStats {
  solidVoxelCount: number;
  theoreticalFaceCount: number;
  emittedFaceCount: number;
  cullRatio: number;
  triangleCount: number;
  vertexCount: number;
  chunkCount: number;
  aoMinimum: number;
  aoMaximum: number;
  aoDistinctValues: number;
}

const AO_LEVELS = [0.5, 0.66, 0.82, 1] as const;

interface FaceDefinition {
  normal: readonly [number, number, number];
  tangentU: readonly [number, number, number];
  tangentV: readonly [number, number, number];
  corners: ReadonlyArray<readonly [number, number]>;
}

const FACES: readonly FaceDefinition[] = [
  { normal: [1, 0, 0], tangentU: [0, 1, 0], tangentV: [0, 0, 1], corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]] },
  { normal: [-1, 0, 0], tangentU: [0, 1, 0], tangentV: [0, 0, -1], corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]] },
  { normal: [0, 1, 0], tangentU: [1, 0, 0], tangentV: [0, 0, -1], corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]] },
  { normal: [0, -1, 0], tangentU: [1, 0, 0], tangentV: [0, 0, 1], corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]] },
  { normal: [0, 0, 1], tangentU: [1, 0, 0], tangentV: [0, 1, 0], corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]] },
  { normal: [0, 0, -1], tangentU: [1, 0, 0], tangentV: [0, -1, 0], corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]] },
];

function bucketFor(id: number): RenderBucket | null {
  const tag = paletteEntry(id).tag;
  if (tag === 'water') return 'water';
  if (tag === 'emissive') return 'emissive';
  return 'opaque';
}

function faceShouldEmit(selfId: number, neighborId: number): boolean {
  if (selfId === VOXEL.AIR) return false;
  const self = paletteEntry(selfId);
  const neighbor = paletteEntry(neighborId);
  if (self.tag === 'water') {
    // Water only needs a visible boundary with air. Water-water and water-solid
    // contacts are culled, which keeps the pond surface coherent and lets the
    // riverbed and koi remain visible through the translucent material.
    return neighborId === VOXEL.AIR;
  }
  if (self.tag === 'emissive') {
    return neighborId === VOXEL.AIR || !isOpaqueTag(neighbor.tag);
  }
  return neighborId === VOXEL.AIR || neighbor.tag === 'water';
}

function occludesAO(id: number): boolean {
  if (id === VOXEL.AIR) return false;
  return paletteEntry(id).tag !== 'water';
}

function vertexAO(
  grid: VoxelGrid,
  x: number,
  y: number,
  z: number,
  face: FaceDefinition,
  su: number,
  sv: number,
): number {
  const nx = x + face.normal[0];
  const ny = y + face.normal[1];
  const nz = z + face.normal[2];
  const side1 = occludesAO(grid.get(
    nx + face.tangentU[0] * su,
    ny + face.tangentU[1] * su,
    nz + face.tangentU[2] * su,
  )) ? 1 : 0;
  const side2 = occludesAO(grid.get(
    nx + face.tangentV[0] * sv,
    ny + face.tangentV[1] * sv,
    nz + face.tangentV[2] * sv,
  )) ? 1 : 0;
  if (side1 && side2) return 0;
  const corner = occludesAO(grid.get(
    nx + face.tangentU[0] * su + face.tangentV[0] * sv,
    ny + face.tangentU[1] * su + face.tangentV[1] * sv,
    nz + face.tangentU[2] * su + face.tangentV[2] * sv,
  )) ? 1 : 0;
  return 3 - (side1 + side2 + corner);
}

function voxelColor(id: number, x: number, y: number, z: number, aoBrightness: number): THREE.Color {
  const entry = paletteEntry(id);
  const color = new THREE.Color(entry.hex);
  const variation = entry.variation ?? 0;
  if (variation > 0) {
    const random = hash01(x, y, z, 0x5f356495);
    const signed = random * 2 - 1;
    color.offsetHSL(signed * variation * 0.08, signed * variation * 0.18, signed * variation);
  }
  color.multiplyScalar(aoBrightness);
  return color;
}

class BucketBuilder {
  positions: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  ao: number[] = [];
  indices: number[] = [];
  vertexCount = 0;
  faceCount = 0;

  addFace(
    id: number,
    x: number,
    y: number,
    z: number,
    face: FaceDefinition,
    aoValues: readonly [number, number, number, number],
  ): void {
    const base = this.vertexCount;
    const cx = x + 0.5 + face.normal[0] * 0.5;
    const cy = y + 0.5 + face.normal[1] * 0.5;
    const cz = z + 0.5 + face.normal[2] * 0.5;
    const aoBrightness = aoValues.map((value) => AO_LEVELS[value]);

    for (let corner = 0; corner < 4; corner += 1) {
      const [su, sv] = face.corners[corner];
      this.positions.push(
        cx + face.tangentU[0] * su * 0.5 + face.tangentV[0] * sv * 0.5,
        cy + face.tangentU[1] * su * 0.5 + face.tangentV[1] * sv * 0.5,
        cz + face.tangentU[2] * su * 0.5 + face.tangentV[2] * sv * 0.5,
      );
      this.normals.push(...face.normal);
      const color = voxelColor(id, x, y, z, aoBrightness[corner]);
      this.colors.push(color.r, color.g, color.b);
      this.ao.push(aoBrightness[corner]);
    }

    // The standard diagonal is 0-2. Flip it when that diagonal joins the two
    // darker corners, preventing the classic voxel-AO interpolation seam.
    if (aoValues[0] + aoValues[2] > aoValues[1] + aoValues[3]) {
      this.indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    } else {
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    this.vertexCount += 4;
    this.faceCount += 1;
  }

  toData(): MeshBucketData {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      colors: new Float32Array(this.colors),
      ao: new Float32Array(this.ao),
      indices: new Uint32Array(this.indices),
      vertexCount: this.vertexCount,
      triangleCount: this.indices.length / 3,
    };
  }
}

function buildChunk(
  grid: VoxelGrid,
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
): Map<RenderBucket, BucketBuilder> {
  const builders = new Map<RenderBucket, BucketBuilder>();
  for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
    for (let z = bounds.minZ; z <= bounds.maxZ; z += 1) {
      for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
        const id = grid.get(x, y, z);
        const bucket = bucketFor(id);
        if (!bucket) continue;
        let builder = builders.get(bucket);
        if (!builder) {
          builder = new BucketBuilder();
          builders.set(bucket, builder);
        }

        for (const face of FACES) {
          const nx = x + face.normal[0];
          const ny = y + face.normal[1];
          const nz = z + face.normal[2];
          if (!faceShouldEmit(id, grid.get(nx, ny, nz))) continue;
          const aoValues = face.corners.map(([su, sv]) => vertexAO(grid, x, y, z, face, su, sv)) as [number, number, number, number];
          builder.addFace(id, x, y, z, face, aoValues);
        }
      }
    }
  }
  return builders;
}

export function createBucketGeometry(data: MeshBucketData, bucket: RenderBucket): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
  geometry.setAttribute('ao', new THREE.BufferAttribute(data.ao, 1));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geometry.name = `kumo-${bucket}-geometry`;
  geometry.computeBoundingSphere();
  return geometry;
}

export function buildChunkMeshes(
  grid: VoxelGrid,
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } = {
    minX: 0,
    maxX: grid.size.x - 1,
    minY: 0,
    maxY: grid.size.y - 1,
    minZ: 0,
    maxZ: grid.size.z - 1,
  },
): ChunkMeshResult[] {
  const results: ChunkMeshResult[] = [];
  const chunkColumns = Math.ceil((bounds.maxX - bounds.minX + 1) / CHUNK_SIZE);
  const chunkRows = Math.ceil((bounds.maxZ - bounds.minZ + 1) / CHUNK_SIZE);
  const chunkLayers = Math.ceil((bounds.maxY - bounds.minY + 1) / CHUNK_SIZE);

  for (let layer = 0; layer < chunkLayers; layer += 1) {
    for (let row = 0; row < chunkRows; row += 1) {
      for (let column = 0; column < chunkColumns; column += 1) {
        const chunkBounds = {
          minX: bounds.minX + column * CHUNK_SIZE,
          maxX: Math.min(bounds.maxX, bounds.minX + (column + 1) * CHUNK_SIZE - 1),
          minY: bounds.minY + layer * CHUNK_SIZE,
          maxY: Math.min(bounds.maxY, bounds.minY + (layer + 1) * CHUNK_SIZE - 1),
          minZ: bounds.minZ + row * CHUNK_SIZE,
          maxZ: Math.min(bounds.maxZ, bounds.minZ + (row + 1) * CHUNK_SIZE - 1),
        };
        let chunkVoxelCount = 0;
        for (let y = chunkBounds.minY; y <= chunkBounds.maxY; y += 1) {
          for (let z = chunkBounds.minZ; z <= chunkBounds.maxZ; z += 1) {
            for (let x = chunkBounds.minX; x <= chunkBounds.maxX; x += 1) {
              if (grid.get(x, y, z) !== VOXEL.AIR) chunkVoxelCount += 1;
            }
          }
        }
        const builders = buildChunk(grid, chunkBounds);
        let emittedFaceCount = 0;
        for (const [bucket, builder] of builders) {
          if (builder.faceCount === 0) continue;
          const data = builder.toData();
          results.push({
            bucket,
            geometry: createBucketGeometry(data, bucket),
            voxelCount: chunkVoxelCount,
            emittedFaceCount: builder.faceCount,
          });
          emittedFaceCount += builder.faceCount;
        }
      }
    }
  }
  return results;
}

export function collectWorldMeshStats(chunks: ChunkMeshResult[], solidVoxelCount: number): WorldMeshStats {
  let emittedFaceCount = 0;
  let triangleCount = 0;
  let vertexCount = 0;
  let aoMinimum = Infinity;
  let aoMaximum = -Infinity;
  const distinctAO = new Set<number>();
  for (const chunk of chunks) {
    emittedFaceCount += chunk.emittedFaceCount;
    const index = chunk.geometry.getIndex();
    triangleCount += index ? index.count / 3 : 0;
    vertexCount += chunk.geometry.getAttribute('position').count;
    const ao = chunk.geometry.getAttribute('ao') as THREE.BufferAttribute;
    for (let index = 0; index < ao.count; index += 1) {
      const value = ao.getX(index);
      aoMinimum = Math.min(aoMinimum, value);
      aoMaximum = Math.max(aoMaximum, value);
      distinctAO.add(value);
    }
  }
  const theoreticalFaceCount = solidVoxelCount * 6;
  return {
    solidVoxelCount,
    theoreticalFaceCount,
    emittedFaceCount,
    cullRatio: theoreticalFaceCount === 0 ? 0 : 1 - emittedFaceCount / theoreticalFaceCount,
    triangleCount,
    vertexCount,
    chunkCount: chunks.length,
    aoMinimum: Number.isFinite(aoMinimum) ? aoMinimum : 0,
    aoMaximum: Number.isFinite(aoMaximum) ? aoMaximum : 0,
    aoDistinctValues: distinctAO.size,
  };
}