import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildWorld, type WorldAnchors } from '../world/buildWorld';
import { buildChunkMeshes, collectWorldMeshStats, type ChunkMeshResult, type WorldMeshStats } from '../voxels/mesher';
import { paletteEntry, VOXEL } from '../voxels/palette';
import { CAMERA_PRESETS, cloneCameraPreset } from './cameraPresets';
import { SkyAndLighting, type AtmospherePreset } from './skyAndLighting';
import { VoxelEffects } from './effects';
import { createHud, type CameraViewId, type HudCallbacks } from '../ui/hud';

export interface DioramaStats extends WorldMeshStats {
  emissiveVoxelCount: number;
  waterVoxelCount: number;
  sakuraVoxelCount: number;
  bridgeVoxelCount: number;
}

export interface DioramaApp {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly stats: DioramaStats;
  readonly anchors: WorldAnchors;
  setAtmospherePreset(preset: AtmospherePreset): void;
  setTimeOfDay(hours: number): void;
  setCameraView(view: CameraViewId): void;
  setAutoOrbit(enabled: boolean): void;
  setBloom(enabled: boolean): void;
  setAODebug(enabled: boolean): void;
  dispose(): void;
}

interface MeshRecord {
  mesh: THREE.Mesh;
  originalMaterial: THREE.Material;
  originalColor: THREE.BufferAttribute;
  debugColor: THREE.BufferAttribute;
}

function countVoxelsByTag(grid: ReturnType<typeof buildWorld>['grid'], id: number): number {
  let count = 0;
  for (let index = 0; index < grid.data.length; index += 1) {
    if (grid.data[index] === id) count += 1;
  }
  return count;
}

function materialFromVoxel(id: number, transparent = false): THREE.MeshStandardMaterial {
  const entry = paletteEntry(id);
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: entry.roughness,
    metalness: entry.metalness,
    transparent,
    opacity: transparent ? 0.56 : 1,
    depthWrite: !transparent,
    side: THREE.FrontSide,
  });
}

export function createApp(root: HTMLElement): DioramaApp {
  const world = buildWorld();
  const { grid, anchors } = world;

  const scene = new THREE.Scene();
  scene.name = 'kumo-no-taki-scene';
  const camera = new THREE.PerspectiveCamera(42, root.clientWidth / Math.max(1, root.clientHeight), 0.5, 700);
  camera.position.copy(CAMERA_PRESETS.hero.position);
  camera.lookAt(CAMERA_PRESETS.hero.target);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(root.clientWidth, root.clientHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.setAttribute('aria-label', 'Kumo-no-Taki interactive 3D voxel diorama');
  renderer.domElement.tabIndex = 0;
  root.append(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(CAMERA_PRESETS.hero.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.78;
  controls.panSpeed = 0.55;
  controls.minDistance = 34;
  controls.maxDistance = 260;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.autoRotateSpeed = 0.42;
  controls.update();

  const sky = new SkyAndLighting(scene);
  const worldGroup = new THREE.Group();
  worldGroup.name = 'voxel-world';
  scene.add(worldGroup);

  const opaqueMaterial = materialFromVoxel(VOXEL.MOSSY_GRANITE);
  opaqueMaterial.name = 'voxel-opaque-bucket';
  const emissiveMaterial = materialFromVoxel(VOXEL.SHOJI_AMBER);
  emissiveMaterial.name = 'voxel-emissive-bucket';
  emissiveMaterial.emissive.setHex(0xff9a3d);
  emissiveMaterial.emissiveIntensity = 1.2;
  const waterMaterial = materialFromVoxel(VOXEL.WATER, true);
  waterMaterial.name = 'voxel-water-bucket';
  waterMaterial.emissive.setHex(0x16877d);
  waterMaterial.emissiveIntensity = 0.38;
  const waterTimeUniform = { value: 0 };
  waterMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uKumoTime = waterTimeUniform;
    shader.vertexShader = `uniform float uKumoTime;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float waveA = sin((transformed.x + transformed.z) * 0.42 + uKumoTime * 1.35);
       float waveB = sin((transformed.x * 0.31 - transformed.z * 0.47) - uKumoTime * 0.9);
       transformed.y += (waveA * 0.045 + waveB * 0.032);`,
    );
  };
  waterMaterial.customProgramCacheKey = () => 'kumo-water-ripple-v1';

  const chunkResults: ChunkMeshResult[] = buildChunkMeshes(grid);
  const meshRecords: MeshRecord[] = [];
  const aoDebugMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });
  aoDebugMaterial.name = 'ao-debug-white';
  for (const chunk of chunkResults) {
    const material = chunk.bucket === 'opaque'
      ? opaqueMaterial
      : chunk.bucket === 'emissive'
        ? emissiveMaterial
        : waterMaterial;
    const mesh = new THREE.Mesh(chunk.geometry, material);
    mesh.name = `voxel-chunk-${chunk.bucket}-${worldGroup.children.length}`;
    mesh.castShadow = chunk.bucket === 'opaque';
    mesh.receiveShadow = chunk.bucket !== 'water';
    mesh.renderOrder = chunk.bucket === 'water' ? 2 : 0;
    worldGroup.add(mesh);

    const colorAttribute = chunk.geometry.getAttribute('color') as THREE.BufferAttribute;
    const aoAttribute = chunk.geometry.getAttribute('ao') as THREE.BufferAttribute;
    const debugColor = new THREE.BufferAttribute(new Float32Array(aoAttribute.count * 3), 3);
    for (let index = 0; index < aoAttribute.count; index += 1) {
      const brightness = aoAttribute.getX(index);
      debugColor.setXYZ(index, brightness, brightness, brightness);
    }
    debugColor.needsUpdate = true;
    meshRecords.push({
      mesh,
      originalMaterial: material,
      originalColor: colorAttribute,
      debugColor,
    });
  }
  const meshStats = collectWorldMeshStats(chunkResults, grid.solidCount);
  const stats: DioramaStats = {
    ...meshStats,
    emissiveVoxelCount: countVoxelsByTag(grid, VOXEL.SHOJI_AMBER) + countVoxelsByTag(grid, VOXEL.PAPER_LANTERN) + countVoxelsByTag(grid, VOXEL.LANTERN_CRIMSON),
    waterVoxelCount: countVoxelsByTag(grid, VOXEL.WATER) + countVoxelsByTag(grid, VOXEL.FOAM),
    sakuraVoxelCount: countVoxelsByTag(grid, VOXEL.SAKURA_BLUSH) + countVoxelsByTag(grid, VOXEL.SAKURA_IVORY) + countVoxelsByTag(grid, VOXEL.SAKURA_ROSE) + countVoxelsByTag(grid, VOXEL.SAKURA_DEEP),
    bridgeVoxelCount: countVoxelsByTag(grid, VOXEL.VERMILION),
  };

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(root.clientWidth, root.clientHeight),
    sky.getBloomStrength(),
    0.62,
    0.82,
  );
  composer.addPass(bloomPass);
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const effects = new VoxelEffects(scene, anchors);
  const lanternPositions = anchors.lanternPositions
    .filter((position) => position.y > 18)
    .sort((a, b) => b.y - a.y)
    .slice(0, 8);
  sky.setLanternPositions(lanternPositions);

  let cameraTransition: {
    fromPosition: THREE.Vector3;
    toPosition: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    elapsed: number;
    duration: number;
  } | null = null;
  controls.addEventListener('start', () => {
    cameraTransition = null;
  });

  const setCameraView = (view: CameraViewId): void => {
    const preset = cloneCameraPreset(CAMERA_PRESETS[view]);
    cameraTransition = {
      fromPosition: camera.position.clone(),
      toPosition: preset.position,
      fromTarget: controls.target.clone(),
      toTarget: preset.target,
      elapsed: 0,
      duration: 1.35,
    };
  };

  const setAODebug = (enabled: boolean): void => {
    for (const record of meshRecords) {
      if (enabled) {
        record.mesh.material = aoDebugMaterial;
        record.mesh.geometry.setAttribute('color', record.debugColor);
      } else {
        record.mesh.material = record.originalMaterial;
        record.mesh.geometry.setAttribute('color', record.originalColor);
      }
      record.mesh.geometry.getAttribute('color').needsUpdate = true;
    }
  };

  const hudCallbacks: HudCallbacks = {
    onPreset: (preset) => {
      sky.setPreset(preset);
      bloomPass.strength = sky.getBloomStrength();
    },
    onTimeOfDay: (hours) => {
      sky.setTimeOfDay(hours);
    },
    onCameraView: setCameraView,
    onAutoOrbit: (enabled) => {
      controls.autoRotate = enabled;
    },
    onBloom: (enabled) => {
      bloomPass.enabled = enabled;
    },
    onAODebug: setAODebug,
  };
  const hud = createHud(root, hudCallbacks);
  hud.updateTelemetry({
    voxelCount: stats.solidVoxelCount,
    triangleCount: stats.triangleCount,
    cullRatio: stats.cullRatio,
    fps: 60,
  });

  const clock = new THREE.Clock();
  let animationFrame = 0;
  let fpsElapsed = 0;
  let fpsFrames = 0;
  let disposed = false;

  const animate = (): void => {
    if (disposed) return;
    animationFrame = requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;
    waterTimeUniform.value = elapsed;

    if (cameraTransition) {
      cameraTransition.elapsed += delta;
      const t = THREE.MathUtils.clamp(cameraTransition.elapsed / cameraTransition.duration, 0, 1);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
      camera.position.lerpVectors(cameraTransition.fromPosition, cameraTransition.toPosition, eased);
      controls.target.lerpVectors(cameraTransition.fromTarget, cameraTransition.toTarget, eased);
      if (t >= 1) cameraTransition = null;
    }

    controls.update();
    sky.update(elapsed);
    emissiveMaterial.emissiveIntensity = 0.72 + sky.getEmissiveScale() * 0.72;
    effects.update(elapsed, delta, sky.getEmissiveScale());
    composer.render(delta);

    fpsElapsed += delta;
    fpsFrames += 1;
    if (fpsElapsed >= 0.5) {
      hud.updateTelemetry({
        voxelCount: stats.solidVoxelCount,
        triangleCount: stats.triangleCount,
        cullRatio: stats.cullRatio,
        fps: fpsFrames / fpsElapsed,
      });
      fpsElapsed = 0;
      fpsFrames = 0;
    }
  };
  animate();

  const resize = (): void => {
    const width = Math.max(1, root.clientWidth);
    const height = Math.max(1, root.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    bloomPass.resolution.set(width, height);
  };
  window.addEventListener('resize', resize);

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animationFrame);
    window.removeEventListener('resize', resize);
    hud.dispose();
    effects.dispose();
    controls.dispose();
    sky.dispose();
    for (const record of meshRecords) {
      record.mesh.geometry.dispose();
    }
    opaqueMaterial.dispose();
    emissiveMaterial.dispose();
    waterMaterial.dispose();
    aoDebugMaterial.dispose();
    composer.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };

  return {
    renderer,
    scene,
    camera,
    controls,
    stats,
    anchors,
    setAtmospherePreset: (preset) => hudCallbacks.onPreset(preset),
    setTimeOfDay: (hours) => hudCallbacks.onTimeOfDay(hours),
    setCameraView,
    setAutoOrbit: (enabled) => hudCallbacks.onAutoOrbit(enabled),
    setBloom: (enabled) => hudCallbacks.onBloom(enabled),
    setAODebug,
    dispose,
  };
}