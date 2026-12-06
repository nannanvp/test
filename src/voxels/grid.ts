import { paletteEntry, type MaterialTag } from './palette';

export const WORLD_SIZE = Object.freeze({ x: 112, y: 96, z: 112 });
export const CHUNK_SIZE = 16;

export interface Vec3i {
  x: number;
  y: number;
  z: number;
}

export interface VoxelBounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface Random {
  next(): number;
  range(min: number, max: number): number;
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
}

export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  const next = () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, max) => Math.floor(min + (max - min + 1) * next()),
    pick: (items) => items[Math.floor(next() * items.length)],
  };
}

export function hash3(x: number, y: number, z: number, seed = 0x9e3779b9): number {
  let h = seed ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x85ebca6b) ^ Math.imul(z | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

export function hash01(x: number, y: number, z: number, seed = 0x9e3779b9): number {
  return hash3(x, y, z, seed) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

export function valueNoise2(x: number, z: number, seed = 0x9e3779b9): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash01(ix, 0, iz, seed);
  const b = hash01(ix + 1, 0, iz, seed);
  const c = hash01(ix, 0, iz + 1, seed);
  const d = hash01(ix + 1, 0, iz + 1, seed);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}

export function fbm2(x: number, z: number, octaves = 4, seed = 0x9e3779b9): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let normalizer = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += valueNoise2(x * frequency, z * frequency, seed + octave * 101) * amplitude;
    normalizer += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum / normalizer;
}

export class VoxelGrid {
  readonly data: Uint8Array;
  readonly size: Readonly<typeof WORLD_SIZE>;
  solidCount = 0;

  constructor(size: Readonly<typeof WORLD_SIZE> = WORLD_SIZE) {
    this.size = size;
    this.data = new Uint8Array(size.x * size.y * size.z);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.size.x && y < this.size.y && z < this.size.z;
  }

  index(x: number, y: number, z: number): number {
    return x + this.size.x * (z + this.size.z * y);
  }

  get(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return 0;
    return this.data[this.index(x, y, z)];
  }

  getTag(x: number, y: number, z: number): MaterialTag {
    return paletteEntry(this.get(x, y, z)).tag;
  }

  set(x: number, y: number, z: number, id: number): boolean {
    if (!this.inBounds(x, y, z)) return false;
    const index = this.index(x, y, z);
    const previous = this.data[index];
    if (previous === 0 && id !== 0) this.solidCount += 1;
    else if (previous !== 0 && id === 0) this.solidCount -= 1;
    this.data[index] = id;
    return true;
  }

  swap(x: number, y: number, z: number, id: number): void {
    if (!this.inBounds(x, y, z)) return;
    this.data[this.index(x, y, z)] = id;
  }

  fillBox(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    id: number,
  ): void {
    const x0 = Math.max(0, Math.min(minX, maxX));
    const x1 = Math.min(this.size.x - 1, Math.max(minX, maxX));
    const y0 = Math.max(0, Math.min(minY, maxY));
    const y1 = Math.min(this.size.y - 1, Math.max(minY, maxY));
    const z0 = Math.max(0, Math.min(minZ, maxZ));
    const z1 = Math.min(this.size.z - 1, Math.max(minZ, maxZ));
    for (let y = y0; y <= y1; y += 1) {
      for (let z = z0; z <= z1; z += 1) {
        const row = this.index(x0, y, z);
        for (let x = x0; x <= x1; x += 1) {
          const index = row + x - x0;
          const previous = this.data[index];
          if (previous === 0 && id !== 0) this.solidCount += 1;
          else if (previous !== 0 && id === 0) this.solidCount -= 1;
          this.data[index] = id;
        }
      }
    }
  }

  boxOutline(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    id: number,
  ): void {
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        this.set(x, y, minZ, id);
        this.set(x, y, maxZ, id);
      }
    }
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        this.set(minX, y, z, id);
        this.set(maxX, y, z, id);
      }
    }
  }

  cylinderY(cx: number, cz: number, minY: number, maxY: number, radius: number, id: number): void {
    const r2 = radius * radius;
    for (let y = minY; y <= maxY; y += 1) {
      for (let z = Math.floor(cz - radius); z <= Math.ceil(cz + radius); z += 1) {
        for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x += 1) {
          const dx = x - cx;
          const dz = z - cz;
          if (dx * dx + dz * dz <= r2) this.set(x, y, z, id);
        }
      }
    }
  }

  ellipsoid(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, id: number, raggedness = 0): void {
    const random = createRandom(hash3(Math.round(cx * 17), Math.round(cy * 29), Math.round(cz * 41)));
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
      for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z += 1) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          const dz = (z - cz) / rz;
          const d2 = dx * dx + dy * dy + dz * dz;
          const wobble = raggedness === 0 ? 0 : (random.next() - 0.5) * raggedness;
          if (d2 + wobble <= 1) this.set(x, y, z, id);
        }
      }
    }
  }

  bezierTube(
    p0: Vec3i,
    p1: Vec3i,
    p2: Vec3i,
    p3: Vec3i,
    radius: number,
    id: number,
    steps = 18,
  ): void {
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const it = 1 - t;
      const x = it ** 3 * p0.x + 3 * it ** 2 * t * p1.x + 3 * it * t ** 2 * p2.x + t ** 3 * p3.x;
      const y = it ** 3 * p0.y + 3 * it ** 2 * t * p1.y + 3 * it * t ** 2 * p2.y + t ** 3 * p3.y;
      const z = it ** 3 * p0.z + 3 * it ** 2 * t * p1.z + 3 * it * t ** 2 * p2.z + t ** 3 * p3.z;
      const r = Math.max(0.7, radius * (1 - t * 0.55));
      this.ellipsoid(Math.round(x), Math.round(y), Math.round(z), r, r, r, id, 0.08);
    }
  }

  mirrorX(centerX: number, x: number, y: number, z: number, id: number): void {
    this.set(x, y, z, id);
    this.set(Math.round(2 * centerX - x), y, z, id);
  }

  boundsOfTag(tag: MaterialTag): VoxelBounds | null {
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let y = 0; y < this.size.y; y += 1) {
      for (let z = 0; z < this.size.z; z += 1) {
        for (let x = 0; x < this.size.x; x += 1) {
          if (this.getTag(x, y, z) !== tag) continue;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          minZ = Math.min(minZ, z);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
          maxZ = Math.max(maxZ, z);
        }
      }
    }
    return Number.isFinite(minX) ? { minX, minY, minZ, maxX, maxY, maxZ } : null;
  }
}

export function chunkBounds(min: Vec3i, max: Vec3i): Array<{ minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }> {
  const chunks: Array<{ minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }> = [];
  for (let y = min.y; y <= max.y; y += CHUNK_SIZE) {
    for (let z = min.z; z <= max.z; z += CHUNK_SIZE) {
      for (let x = min.x; x <= max.x; x += CHUNK_SIZE) {
        chunks.push({
          minX: x,
          maxX: Math.min(max.x, x + CHUNK_SIZE - 1),
          minY: y,
          maxY: Math.min(max.y, y + CHUNK_SIZE - 1),
          minZ: z,
          maxZ: Math.min(max.z, z + CHUNK_SIZE - 1),
        });
      }
    }
  }
  return chunks;
}