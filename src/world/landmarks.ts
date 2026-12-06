import { hash01, type Random, type VoxelBounds, type VoxelGrid } from '../voxels/grid';
import { VOXEL } from '../voxels/palette';
import {
  BAMBOO_GROVE,
  BRIDGE_SPAN,
  PINE_SPOTS,
  pondField,
  SAKURA_SPOTS,
  scanSurfaceY,
  TORII_SPOT,
  TORO_SPOTS,
} from './terrain';
import type { WorldAnchors } from './buildWorld';

/**
 * Landmarks around the island: an arched vermilion moon bridge crossing the
 * pond neck, a myoji torii with curved kasagi and black cap, stone toro
 * lanterns, a wind-swept bamboo grove, gnarled bezier sakura trees and two
 * wind-swept pines.
 */

export interface CanopyEmitter {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface LandmarksContext {
  readonly seed: number;
  readonly rng: Random;
  readonly anchors: WorldAnchors;
}

export interface LandmarkResults {
  bridgeBounds: VoxelBounds;
}

interface TrackBox {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

function trackPoint(box: TrackBox, x: number, y: number, z: number): void {
  box.minX = Math.min(box.minX, x);
  box.maxX = Math.max(box.maxX, x);
  box.minY = Math.min(box.minY, y);
  box.maxY = Math.max(box.maxY, y);
  box.minZ = Math.min(box.minZ, z);
  box.maxZ = Math.max(box.maxZ, z);
}

function toBounds(box: TrackBox): VoxelBounds {
  return {
    minX: box.minX,
    minY: box.minY,
    minZ: box.minZ,
    maxX: box.maxX,
    maxY: box.maxY,
    maxZ: box.maxZ,
  };
}

// ---------------------------------------------------------------------------
// Moon bridge
// ---------------------------------------------------------------------------

function buildMoonBridge(grid: VoxelGrid, anchors: WorldAnchors): VoxelBounds {
  const { ax, az, bx, bz, endY, crownRise } = BRIDGE_SPAN;
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  const nx = -uz;
  const nz = ux;
  const box: TrackBox = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };

  const steps = 30;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const px = ax + dx * t;
    const pz = az + dz * t;
    const deckY = Math.round(endY + crownRise * Math.sin(Math.PI * t));
    for (const s of [-1, 0, 1]) {
      const cx = Math.round(px + nx * s);
      const cz = Math.round(pz + nz * s);
      grid.set(cx, deckY, cz, VOXEL.VERMILION);
      trackPoint(box, cx, deckY, cz);
      if (deckY - 1 >= 33) {
        grid.set(cx, deckY - 1, cz, VOXEL.VERMILION);
        trackPoint(box, cx, deckY - 1, cz);
      }
    }
    // balustrade: posts every other sample, continuous handrail on top
    if (i % 2 === 0) {
      for (const s of [-1, 1]) {
        const cx = Math.round(px + nx * s * 1.35);
        const cz = Math.round(pz + nz * s * 1.35);
        grid.set(cx, deckY + 1, cz, VOXEL.VERMILION);
        grid.set(cx, deckY + 2, cz, VOXEL.VERMILION);
        trackPoint(box, cx, deckY + 2, cz);
      }
    }
    for (const s of [-1.35, 1.35]) {
      const cx = Math.round(px + nx * s);
      const cz = Math.round(pz + nz * s);
      grid.set(cx, deckY + 3, cz, VOXEL.VERMILION);
      trackPoint(box, cx, deckY + 3, cz);
    }
  }

  // stone abutment aprons where the deck meets the shores
  for (const [ex, ez] of [
    [ax, az],
    [bx, bz],
  ] as const) {
    grid.cylinderY(ex, ez, endY - 1, endY, 1.7, VOXEL.MOSSY_GRANITE);
    trackPoint(box, Math.round(ex), endY - 1, Math.round(ez));
    trackPoint(box, Math.round(ex), endY, Math.round(ez));
  }

  void anchors;
  return toBounds(box);
}

// ---------------------------------------------------------------------------
// Myoji torii
// ---------------------------------------------------------------------------

function buildTorii(grid: VoxelGrid, anchors: WorldAnchors): void {
  const { x, z, pillarDX } = TORII_SPOT;
  const px1 = x - pillarDX;
  const px2 = x + pillarDX;
  const ground1 = scanSurfaceY(grid, px1, z);
  const ground2 = scanSurfaceY(grid, px2, z);
  if (ground1 < 0 || ground2 < 0) return;
  const pillarBase = Math.max(ground1, ground2) + 1;
  const pillarTop = pillarBase + 7;

  grid.cylinderY(px1, z, pillarBase, pillarTop, 1.15, VOXEL.VERMILION);
  grid.cylinderY(px2, z, pillarBase, pillarTop, 1.15, VOXEL.VERMILION);
  anchors.toriiBasePositions.push(
    { x: px1, y: pillarBase, z },
    { x: px2, y: pillarBase, z },
  );

  // nuki (lower tie beam) projecting past the pillars
  grid.fillBox(px1 - 2, pillarTop - 4, z - 1, px2 + 2, pillarTop - 3, z + 1, VOXEL.VERMILION);
  //gakuzuka (central strut)
  grid.fillBox(x, pillarTop - 2, z, x, pillarTop, z, VOXEL.VERMILION);

  // curved kasagi: shimaki (vermilion) under a black cap, ends sweeping up
  for (let dxi = -6; dxi <= 6; dxi += 1) {
    const d = Math.abs(dxi);
    const lift = d <= 3.5 ? 0 : d <= 5 ? 1 : 2;
    const kx = x + dxi;
    const shimakiY = pillarTop + 1 + lift;
    grid.fillBox(kx, shimakiY, z - 1, kx, shimakiY, z + 1, VOXEL.VERMILION);
    const kasagiY = shimakiY + 1;
    grid.fillBox(kx, kasagiY, z - 1, kx, kasagiY, z + 1, VOXEL.TORII_BLACK);
    if (d <= 4.5) {
      grid.fillBox(kx, kasagiY + 1, z - 1, kx, kasagiY + 1, z + 1, VOXEL.TORII_BLACK);
    }
  }
}

// ---------------------------------------------------------------------------
// Stone toro lanterns
// ---------------------------------------------------------------------------

function buildToro(grid: VoxelGrid, ctx: LandmarksContext, index: number): void {
  const spot = TORO_SPOTS[index];
  const topY = scanSurfaceY(grid, spot.x, spot.z);
  if (topY < 0) return;
  const { x, z } = spot;
  const baseY = topY + 1;

  grid.cylinderY(x, z, baseY, baseY, 1.5, VOXEL.MOSSY_GRANITE); // kiso
  grid.cylinderY(x, z, baseY + 1, baseY + 2, 0.75, VOXEL.MOSSY_GRANITE); // sao
  grid.cylinderY(x, z, baseY + 3, baseY + 3, 1.7, VOXEL.MOSSY_GRANITE); // chudai
  grid.cylinderY(x, z, baseY + 4, baseY + 5, 1.15, VOXEL.PAPER_LANTERN); // hibukuro (emissive)
  grid.cylinderY(x, z, baseY + 6, baseY + 6, 2.3, VOXEL.MOSSY_GRANITE); // kasasa
  for (const [dx, dz] of [
    [2, 2],
    [2, -2],
    [-2, 2],
    [-2, -2],
  ] as const) {
    grid.set(x + dx, baseY + 6, z + dz, VOXEL.MOSSY_GRANITE); // upswept eave corners
  }
  for (let dz = -2; dz <= 2; dz += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      if (
        grid.get(x + dx, baseY + 6, z + dz) === VOXEL.MOSSY_GRANITE &&
        hash01(x + dx, baseY + 6, z + dz, ctx.seed + 913 + index) < 0.3
      ) {
        grid.set(x + dx, baseY + 6, z + dz, VOXEL.MOSS);
      }
    }
  }
  grid.ellipsoid(x, baseY + 7.4, z, 0.85, 0.85, 0.85, VOXEL.MOSSY_GRANITE, 0.06); // hoju

  ctx.anchors.lanternPositions.push({ x, y: baseY + 4, z, kind: 'toro' });
}

// ---------------------------------------------------------------------------
// Bamboo grove
// ---------------------------------------------------------------------------

function plantBambooGrove(grid: VoxelGrid, ctx: LandmarksContext): void {
  const { rng } = ctx;
  const grove = BAMBOO_GROVE;
  const placed: Array<{ x: number; z: number }> = [];
  for (let attempt = 0; attempt < 70 && placed.length < grove.targetStalks; attempt += 1) {
    const theta = rng.next() * Math.PI * 2;
    const rr = Math.sqrt(rng.next()) * grove.r;
    const bx = Math.round(grove.cx + Math.cos(theta) * rr);
    const bz = Math.round(grove.cz + Math.sin(theta) * rr);
    const field = pondField(bx, bz);
    if (field.inside || field.edgeD < 1.15) continue;
    const topY = scanSurfaceY(grid, bx, bz);
    if (topY < 32 || topY > 37) continue;
    const mat = grid.get(bx, topY, bz);
    if (mat !== VOXEL.MOSS && mat !== VOXEL.EARTH && mat !== VOXEL.MOSSY_GRANITE) continue;
    if (placed.some((p) => (p.x - bx) ** 2 + (p.z - bz) ** 2 < 2.2)) continue;
    placed.push({ x: bx, z: bz });

    const h = 7 + rng.int(0, 6);
    const lx = (rng.next() - 0.5) * 1.6;
    const lz = (rng.next() - 0.5) * 1.6;
    for (let i = 0; i < h; i += 1) {
      const ox = Math.round(lx * (i / h));
      const oz = Math.round(lz * (i / h));
      const y = topY + 1 + i;
      if (grid.get(bx + ox, y, bz + oz) === VOXEL.AIR) grid.set(bx + ox, y, bz + oz, VOXEL.BAMBOO);
    }
    // wind-swept leaf clusters streaming east
    const tipX = bx + Math.round(lx);
    const tipY = topY + h;
    const tipZ = bz + Math.round(lz);
    grid.ellipsoid(tipX + 1, tipY - 1, tipZ + 1, 1.7, 1.1, 1.7, VOXEL.BAMBOO, 0.25);
    grid.ellipsoid(tipX + 2, tipY, tipZ, 1.4, 1.0, 1.4, VOXEL.BAMBOO, 0.25);
  }
}

// ---------------------------------------------------------------------------
// Sakura trees (gnarled bezier trunks + dappled canopies)
// ---------------------------------------------------------------------------

function plantSakura(grid: VoxelGrid, ctx: LandmarksContext, index: number): void {
  const { seed, anchors } = ctx;
  const spot = SAKURA_SPOTS[index];
  const topY = scanSurfaceY(grid, spot.x, spot.z);
  if (topY < 0) return;
  const bx = spot.x;
  const bz = spot.z;
  const baseY = topY + 1;
  const sway = hash01(bx, 0, bz, seed + 4242 + index);

  // gnarled trunk
  const tip = { x: bx + 1.6 + sway, y: baseY + 5, z: bz + 0.8 };
  grid.bezierTube(
    { x: bx, y: baseY - 1, z: bz },
    { x: bx + 0.2, y: baseY + 1.6, z: bz - 0.8 },
    { x: bx + 1.1, y: baseY + 3.3, z: bz + 1.4 },
    tip,
    1.15,
    VOXEL.AGED_CEDAR,
    14,
  );

  const branchAnchors = [
    { x: tip.x + 2.4 + sway, y: tip.y + 1.5, z: tip.z - 1.7 },
    { x: tip.x - 2.1, y: tip.y + 1.9, z: tip.z + 2.2 },
    { x: tip.x + 0.5, y: tip.y + 2.5, z: tip.z + 0.6 },
  ];
  for (const a of branchAnchors) {
    grid.bezierTube(
      { x: tip.x - 0.4, y: tip.y - 0.6, z: tip.z - 0.3 },
      { x: (tip.x + a.x) / 2 + 0.5, y: tip.y + (a.y - tip.y) * 0.75, z: (tip.z + a.z) / 2 - 0.4 },
      { x: a.x - 0.4, y: a.y - 0.7, z: a.z + 0.3 },
      a,
      0.8,
      VOXEL.AGED_CEDAR,
      10,
    );
  }

  // canopies
  const wobble = hash01(bx, 7, bz, seed + 88);
  const centers = [
    ...branchAnchors.map((a) => ({ x: a.x, y: a.y, z: a.z })),
    { x: tip.x, y: tip.y + 1.1, z: tip.z },
    {
      x: (branchAnchors[0].x + branchAnchors[1].x) / 2,
      y: tip.y + 2.1,
      z: (branchAnchors[0].z + branchAnchors[1].z) / 2,
    },
  ];
  const puffs = centers.map((c, i) => ({
    x: Math.round(c.x),
    y: Math.round(c.y),
    z: Math.round(c.z),
    r: 3.0 + ((i + index) % 3) * 0.55 + wobble * 0.6,
    ry: 1.9 + ((i + 1) % 2) * 0.5,
  }));
  const box: TrackBox = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  for (const p of puffs) {
    grid.ellipsoid(p.x, p.y, p.z, p.r, p.ry, p.r, VOXEL.SAKURA_BLUSH, 0.18);
    trackPoint(box, p.x - Math.ceil(p.r) - 1, p.y - Math.ceil(p.ry) - 1, p.z - Math.ceil(p.r) - 1);
    trackPoint(box, p.x + Math.ceil(p.r) + 1, p.y + Math.ceil(p.ry) + 1, p.z + Math.ceil(p.r) + 1);
  }

  // find the real underside of the canopy so deep-rose shading lands there
  let canopyMinY = Infinity;
  for (let y = box.minY; y <= box.maxY; y += 1) {
    for (let z = box.minZ; z <= box.maxZ; z += 1) {
      for (let x = box.minX; x <= box.maxX; x += 1) {
        if (grid.get(x, y, z) !== VOXEL.SAKURA_BLUSH) continue;
        canopyMinY = Math.min(canopyMinY, y);
        break;
      }
    }
  }

  // dapple the blush with rose / ivory / deep-rose shading
  for (let y = box.minY; y <= box.maxY; y += 1) {
    for (let z = box.minZ; z <= box.maxZ; z += 1) {
      for (let x = box.minX; x <= box.maxX; x += 1) {
        if (grid.get(x, y, z) !== VOXEL.SAKURA_BLUSH) continue;
        const h = hash01(x, y, z, seed + 777);
        if (h < 0.16) grid.set(x, y, z, VOXEL.SAKURA_ROSE);
        else if (h < 0.24) grid.set(x, y, z, VOXEL.SAKURA_IVORY);
        else if (y <= canopyMinY + 1) grid.set(x, y, z, VOXEL.SAKURA_DEEP);
      }
    }
  }

  // emitter sphere guaranteed to cover every sakura voxel of this tree:
  // the tightest sphere around the canopy puffs
  let ex = 0;
  let ey = 0;
  let ez = 0;
  for (const p of puffs) {
    ex += p.x;
    ey += p.y;
    ez += p.z;
  }
  ex /= puffs.length;
  ey /= puffs.length;
  ez /= puffs.length;
  let radius = 0;
  for (const p of puffs) {
    const reach = Math.max(p.r, p.ry) + 1.2;
    radius = Math.max(radius, Math.hypot(p.x - ex, p.y - ey, p.z - ez) + reach);
  }
  anchors.sakuraCanopyEmitters.push({ x: ex, y: ey, z: ez, radius });
}

// ---------------------------------------------------------------------------
// Wind-swept pines
// ---------------------------------------------------------------------------

function plantPine(grid: VoxelGrid, ctx: LandmarksContext, index: number): void {
  const spot = PINE_SPOTS[index];
  const topY = scanSurfaceY(grid, spot.x, spot.z);
  if (topY < 0) return;
  const bx = spot.x;
  const bz = spot.z;
  const baseY = topY + 1;
  const h = 8;
  const lean = 4;
  let tipX = bx;
  let tipY = baseY;
  for (let i = 0; i < h; i += 1) {
    const ox = Math.round(lean * Math.pow(i / h, 1.3));
    const y = baseY + i;
    if (grid.get(bx + ox, y, bz) === VOXEL.AIR) grid.set(bx + ox, y, bz, VOXEL.AGED_CEDAR);
    tipX = bx + ox;
    tipY = y;
  }

  // crown pad at the leaning tip
  grid.ellipsoid(tipX + 1, tipY + 0.6, bz, 2.2, 1.2, 2.0, VOXEL.PINE, 0.2);

  // wind-swept pads, all streamed downwind (+x), each tied to the trunk by a branch
  for (let i = 0; i < 5; i += 1) {
    const px = bx + 2.5 + i * 1.4;
    const py = baseY + 3.2 + i * 1.05;
    const pz = bz + (i % 2 === 0 ? 0.9 : -0.7);
    grid.bezierTube(
      { x: tipX - 1.5, y: tipY - 2.5, z: bz },
      { x: (tipX + px) / 2, y: (tipY + py) / 2 + 0.6, z: (bz + pz) / 2 },
      { x: px - 0.8, y: py - 0.4, z: pz },
      { x: Math.round(px), y: Math.round(py), z: Math.round(pz) },
      0.55,
      VOXEL.DARK_CEDAR,
      9,
    );
    grid.ellipsoid(
      Math.round(px),
      Math.round(py),
      Math.round(pz),
      3.2 - i * 0.4,
      1.15,
      2.4 - i * 0.28,
      VOXEL.PINE,
      0.22,
    );
  }
  void ctx;
}

// ---------------------------------------------------------------------------
// Main build
// ---------------------------------------------------------------------------

export function buildLandmarks(grid: VoxelGrid, ctx: LandmarksContext): LandmarkResults {
  const bridgeBounds = buildMoonBridge(grid, ctx.anchors);
  buildTorii(grid, ctx.anchors);
  for (let i = 0; i < TORO_SPOTS.length; i += 1) buildToro(grid, ctx, i);
  plantBambooGrove(grid, ctx);
  for (let i = 0; i < SAKURA_SPOTS.length; i += 1) plantSakura(grid, ctx, i);
  for (let i = 0; i < PINE_SPOTS.length; i += 1) plantPine(grid, ctx, i);
  return { bridgeBounds };
}