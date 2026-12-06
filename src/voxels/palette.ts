export type MaterialTag = 'opaque' | 'emissive' | 'water' | 'foliage';

export interface PaletteEntry {
  readonly name: string;
  readonly hex: number;
  readonly tag: MaterialTag;
  readonly roughness: number;
  readonly metalness: number;
  readonly emissiveHex?: number;
  readonly emissiveIntensity?: number;
  readonly variation?: number;
}

export const VOXEL = {
  AIR: 0,
  VERMILION: 1,
  AGED_CEDAR: 2,
  DARK_CEDAR: 3,
  SLATE_TILE: 4,
  SLATE_RIDGE: 5,
  GOLD: 6,
  MOSSY_GRANITE: 7,
  MOSS: 8,
  EARTH: 9,
  BASALT: 10,
  WATER: 11,
  FOAM: 12,
  SHOJI_AMBER: 13,
  LANTERN_CRIMSON: 14,
  SAKURA_BLUSH: 15,
  SAKURA_IVORY: 16,
  SAKURA_ROSE: 17,
  SAKURA_DEEP: 18,
  PINE: 19,
  BAMBOO: 20,
  KOI_ORANGE: 21,
  KOI_WHITE: 22,
  KOI_GOLD: 23,
  FLAGSTONE: 24,
  TORII_BLACK: 25,
  PAPER_LANTERN: 26,
  REED: 27,
} as const;

export type VoxelId = (typeof VOXEL)[keyof typeof VOXEL];

export const PALETTE: readonly PaletteEntry[] = [
  { name: 'air', hex: 0x000000, tag: 'opaque', roughness: 1, metalness: 0 },
  { name: 'vermilion lacquer', hex: 0xb83227, tag: 'opaque', roughness: 0.42, metalness: 0.04, variation: 0.035 },
  { name: 'aged cedar', hex: 0x765039, tag: 'opaque', roughness: 0.78, metalness: 0, variation: 0.045 },
  { name: 'dark cedar', hex: 0x33251f, tag: 'opaque', roughness: 0.72, metalness: 0, variation: 0.04 },
  { name: 'slate-indigo tile', hex: 0x273044, tag: 'opaque', roughness: 0.38, metalness: 0.12, variation: 0.05 },
  { name: 'silver-slate ridge', hex: 0x738096, tag: 'opaque', roughness: 0.34, metalness: 0.2, variation: 0.035 },
  { name: 'pale gold', hex: 0xd9a441, tag: 'opaque', roughness: 0.3, metalness: 0.72, variation: 0.025 },
  { name: 'mossy granite', hex: 0x596154, tag: 'opaque', roughness: 0.94, metalness: 0, variation: 0.05 },
  { name: 'moss', hex: 0x4f7045, tag: 'foliage', roughness: 1, metalness: 0, variation: 0.05 },
  { name: 'warm earth', hex: 0x6d4934, tag: 'opaque', roughness: 1, metalness: 0, variation: 0.045 },
  { name: 'basalt strata', hex: 0x30343d, tag: 'opaque', roughness: 0.92, metalness: 0.02, variation: 0.05 },
  { name: 'jade water', hex: 0x2e9d91, tag: 'water', roughness: 0.16, metalness: 0.08 },
  { name: 'water foam', hex: 0xd9f5ef, tag: 'water', roughness: 0.55, metalness: 0 },
  { name: 'shoji amber', hex: 0xffc46e, tag: 'emissive', roughness: 0.82, metalness: 0, emissiveHex: 0xff9c3e, emissiveIntensity: 1.6 },
  { name: 'lantern crimson', hex: 0xd94332, tag: 'emissive', roughness: 0.7, metalness: 0, emissiveHex: 0xff3d1f, emissiveIntensity: 1.35 },
  { name: 'sakura blush', hex: 0xf2a9bd, tag: 'foliage', roughness: 0.9, metalness: 0, variation: 0.05 },
  { name: 'sakura ivory', hex: 0xffe8e9, tag: 'foliage', roughness: 0.88, metalness: 0, variation: 0.045 },
  { name: 'sakura rose', hex: 0xd8759a, tag: 'foliage', roughness: 0.9, metalness: 0, variation: 0.05 },
  { name: 'sakura deep rose', hex: 0xa94d72, tag: 'foliage', roughness: 0.92, metalness: 0, variation: 0.04 },
  { name: 'pine needles', hex: 0x294d3d, tag: 'foliage', roughness: 1, metalness: 0, variation: 0.05 },
  { name: 'bamboo', hex: 0x6f9445, tag: 'foliage', roughness: 0.84, metalness: 0, variation: 0.05 },
  { name: 'koi orange', hex: 0xf06d2d, tag: 'opaque', roughness: 0.52, metalness: 0 },
  { name: 'koi white', hex: 0xf7eee2, tag: 'opaque', roughness: 0.58, metalness: 0 },
  { name: 'koi gold', hex: 0xe9b64b, tag: 'opaque', roughness: 0.46, metalness: 0.08 },
  { name: 'flagstone', hex: 0x77766e, tag: 'opaque', roughness: 0.95, metalness: 0, variation: 0.045 },
  { name: 'torii black cap', hex: 0x17191d, tag: 'opaque', roughness: 0.64, metalness: 0.08, variation: 0.025 },
  { name: 'paper lantern', hex: 0xffd79a, tag: 'emissive', roughness: 0.86, metalness: 0, emissiveHex: 0xffa33d, emissiveIntensity: 1.8 },
  { name: 'pond reed', hex: 0x71804a, tag: 'foliage', roughness: 1, metalness: 0, variation: 0.04 },
];

export function paletteEntry(id: number): PaletteEntry {
  return PALETTE[id] ?? PALETTE[0];
}

export function isOpaqueTag(tag: MaterialTag): boolean {
  return tag === 'opaque' || tag === 'emissive' || tag === 'foliage';
}

export function isSolidVoxel(id: number): boolean {
  return id !== VOXEL.AIR;
}