import * as THREE from 'three';
import { createRandom, hash01 } from '../voxels/grid';
import { VOXEL } from '../voxels/palette';
import type { WorldAnchors } from '../world/buildWorld';

interface WaterBead {
  phase: number;
  speed: number;
  offsetX: number;
  offsetZ: number;
  size: number;
}

interface MistPuff {
  phase: number;
  speed: number;
  offsetX: number;
  offsetZ: number;
  drift: number;
}

interface KoiFish {
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
  baseY: number;
  palette: number[];
}

interface Petal {
  originX: number;
  originY: number;
  originZ: number;
  phase: number;
  speed: number;
  driftX: number;
  driftZ: number;
  spin: number;
  size: number;
  color: THREE.Color;
}

interface SkyLantern {
  x: number;
  y: number;
  z: number;
  speed: number;
  phase: number;
  sway: number;
}

const KOI_PALETTES: readonly number[][] = [
  [VOXEL.KOI_ORANGE, VOXEL.KOI_WHITE, VOXEL.KOI_ORANGE, VOXEL.KOI_WHITE, VOXEL.KOI_GOLD, VOXEL.KOI_ORANGE, VOXEL.KOI_WHITE],
  [VOXEL.KOI_WHITE, VOXEL.KOI_ORANGE, VOXEL.KOI_WHITE, VOXEL.KOI_GOLD, VOXEL.KOI_WHITE, VOXEL.KOI_ORANGE, VOXEL.KOI_WHITE],
  [VOXEL.KOI_GOLD, VOXEL.KOI_WHITE, VOXEL.KOI_ORANGE, VOXEL.KOI_WHITE, VOXEL.KOI_GOLD, VOXEL.KOI_WHITE, VOXEL.KOI_ORANGE],
];

const SAKURA_COLORS = [VOXEL.SAKURA_BLUSH, VOXEL.SAKURA_IVORY, VOXEL.SAKURA_ROSE, VOXEL.SAKURA_DEEP];

function makeDummy(): THREE.Object3D {
  return new THREE.Object3D();
}

export class VoxelEffects {
  private readonly scene: THREE.Scene;
  private readonly anchors: WorldAnchors;
  private readonly group = new THREE.Group();
  private readonly random = createRandom(0x51a57e4e);
  private readonly dummy = makeDummy();

  private readonly waterBeads: WaterBead[] = [];
  private readonly waterBeadMesh: THREE.InstancedMesh;
  private readonly mistPuffs: MistPuff[] = [];
  private readonly mistMesh: THREE.InstancedMesh;
  private readonly koi: KoiFish[] = [];
  private readonly koiMesh: THREE.InstancedMesh;
  private readonly petals: Petal[] = [];
  private readonly petalMesh: THREE.InstancedMesh;
  private readonly fireflyGeometry: THREE.BufferGeometry;
  private readonly fireflyMaterial: THREE.PointsMaterial;
  private readonly fireflies: THREE.Points;
  private readonly fireflyBasePositions: Float32Array;
  private readonly skyLanterns: SkyLantern[] = [];
  private readonly skyLanternMesh: THREE.InstancedMesh;

  constructor(scene: THREE.Scene, anchors: WorldAnchors) {
    this.scene = scene;
    this.anchors = anchors;
    this.group.name = 'living-effects';
    scene.add(this.group);

    const beadGeometry = new THREE.BoxGeometry(0.24, 0.42, 0.24);
    const beadMaterial = new THREE.MeshStandardMaterial({
      color: 0xb9f4ec,
      emissive: 0x2a8f87,
      emissiveIntensity: 0.32,
      roughness: 0.24,
      metalness: 0.04,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const beadCount = 260;
    this.waterBeadMesh = new THREE.InstancedMesh(beadGeometry, beadMaterial, beadCount);
    this.waterBeadMesh.name = 'waterfall-droplets';
    this.waterBeadMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.waterBeadMesh.frustumCulled = false;
    this.waterBeadMesh.renderOrder = 3;
    for (let index = 0; index < beadCount; index += 1) {
      this.waterBeads.push({
        phase: this.random.next(),
        speed: this.random.range(0.24, 0.48),
        offsetX: this.random.range(-2.2, 2.2),
        offsetZ: this.random.range(-1.7, 1.7),
        size: this.random.range(0.5, 1.05),
      });
    }
    this.group.add(this.waterBeadMesh);

    const mistGeometry = new THREE.BoxGeometry(0.42, 0.42, 0.42);
    const mistMaterial = new THREE.MeshBasicMaterial({
      color: 0xe8fffb,
      transparent: true,
      opacity: 0.085,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mistCount = 78;
    this.mistMesh = new THREE.InstancedMesh(mistGeometry, mistMaterial, mistCount);
    this.mistMesh.name = 'plunge-pool-mist';
    this.mistMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mistMesh.frustumCulled = false;
    this.mistMesh.renderOrder = 4;
    for (let index = 0; index < mistCount; index += 1) {
      this.mistPuffs.push({
        phase: this.random.next(),
        speed: this.random.range(0.08, 0.19),
        offsetX: this.random.range(-4.2, 4.2),
        offsetZ: this.random.range(-3.4, 3.4),
        drift: this.random.range(-0.55, 0.85),
      });
    }
    this.group.add(this.mistMesh);

    const koiGeometry = new THREE.BoxGeometry(0.72, 0.44, 0.52);
    const koiMaterial = new THREE.MeshStandardMaterial({
      vertexColors: false,
      roughness: 0.42,
      metalness: 0.02,
      emissive: 0x6a3214,
      emissiveIntensity: 0.38,
    });
    const koiCount = 7;
    const segmentsPerFish = 7;
    this.koiMesh = new THREE.InstancedMesh(koiGeometry, koiMaterial, koiCount * segmentsPerFish);
    this.koiMesh.name = 'koi-school';
    this.koiMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.koiMesh.castShadow = false;
    this.koiMesh.receiveShadow = false;
    this.koiMesh.frustumCulled = false;
    this.koiMesh.renderOrder = 1;
    const pond = this.anchors.pondCenter;
    for (let index = 0; index < koiCount; index += 1) {
      const lobe = index % 2 === 0 ? 0 : 1;
      const centerX = lobe === 0 ? pond.x : 28;
      const centerZ = lobe === 0 ? pond.z : 42;
      this.koi.push({
        centerX,
        centerZ,
        radiusX: lobe === 0 ? this.random.range(6.5, 10.5) : this.random.range(4.5, 6.5),
        radiusZ: lobe === 0 ? this.random.range(5.5, 8) : this.random.range(3.5, 5),
        speed: this.random.range(0.16, 0.3) * (index % 3 === 0 ? -1 : 1),
        phase: this.random.range(0, Math.PI * 2),
        baseY: this.anchors.pondSurfaceY - this.random.range(0.85, 1.65),
        palette: KOI_PALETTES[index % KOI_PALETTES.length],
      });
    }
    let koiInstance = 0;
    for (const fish of this.koi) {
      for (let segment = 0; segment < segmentsPerFish; segment += 1) {
        this.koiMesh.setColorAt(koiInstance, new THREE.Color(fish.palette[segment]));
        koiInstance += 1;
      }
    }
    if (this.koiMesh.instanceColor) this.koiMesh.instanceColor.needsUpdate = true;
    this.group.add(this.koiMesh);

    const petalGeometry = new THREE.BoxGeometry(0.2, 0.045, 0.14);
    const petalMaterial = new THREE.MeshStandardMaterial({
      vertexColors: false,
      roughness: 0.82,
      metalness: 0,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const petalCount = 190;
    this.petalMesh = new THREE.InstancedMesh(petalGeometry, petalMaterial, petalCount);
    this.petalMesh.name = 'sakura-petals';
    this.petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.petalMesh.frustumCulled = false;
    this.petalMesh.renderOrder = 5;
    for (let index = 0; index < petalCount; index += 1) {
      const emitter = this.anchors.sakuraCanopyEmitters[index % Math.max(1, this.anchors.sakuraCanopyEmitters.length)];
      const radius = emitter?.radius ?? 3;
      const colorId = SAKURA_COLORS[index % SAKURA_COLORS.length];
      this.petals.push({
        originX: (emitter?.x ?? 42) + this.random.range(-radius, radius),
        originY: (emitter?.y ?? 42) + this.random.range(-1.5, 1.5),
        originZ: (emitter?.z ?? 58) + this.random.range(-radius, radius),
        phase: this.random.next(),
        speed: this.random.range(0.035, 0.085),
        driftX: this.random.range(2.5, 8.5),
        driftZ: this.random.range(-2.5, 4.5),
        spin: this.random.range(1.2, 3.8),
        size: this.random.range(0.72, 1.45),
        color: new THREE.Color(colorId),
      });
      this.petalMesh.setColorAt(index, this.petals[index].color);
    }
    if (this.petalMesh.instanceColor) this.petalMesh.instanceColor.needsUpdate = true;
    this.group.add(this.petalMesh);

    const fireflyCount = 120;
    this.fireflyBasePositions = new Float32Array(fireflyCount * 3);
    this.fireflyGeometry = new THREE.BufferGeometry();
    const fireflyPositions = new Float32Array(fireflyCount * 3);
    for (let index = 0; index < fireflyCount; index += 1) {
      const theta = this.random.next() * Math.PI * 2;
      const radius = this.random.range(8, 43);
      const x = 56 + Math.cos(theta) * radius;
      const z = 56 + Math.sin(theta) * radius;
      const y = 34 + this.random.range(0, 18);
      this.fireflyBasePositions[index * 3] = x;
      this.fireflyBasePositions[index * 3 + 1] = y;
      this.fireflyBasePositions[index * 3 + 2] = z;
      fireflyPositions[index * 3] = x;
      fireflyPositions[index * 3 + 1] = y;
      fireflyPositions[index * 3 + 2] = z;
    }
    this.fireflyGeometry.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
    this.fireflyMaterial = new THREE.PointsMaterial({
      color: 0xffd36e,
      size: 0.42,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflies = new THREE.Points(this.fireflyGeometry, this.fireflyMaterial);
    this.fireflies.name = 'fireflies';
    this.fireflies.frustumCulled = false;
    this.fireflies.renderOrder = 5;
    this.group.add(this.fireflies);

    const lanternGeometry = new THREE.BoxGeometry(0.72, 1.05, 0.72);
    const lanternMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd39a,
      emissive: 0xff9d3d,
      emissiveIntensity: 1.8,
      roughness: 0.72,
      metalness: 0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const lanternCount = 22;
    this.skyLanternMesh = new THREE.InstancedMesh(lanternGeometry, lanternMaterial, lanternCount);
    this.skyLanternMesh.name = 'sky-lanterns';
    this.skyLanternMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skyLanternMesh.frustumCulled = false;
    this.skyLanternMesh.renderOrder = 4;
    for (let index = 0; index < lanternCount; index += 1) {
      const theta = this.random.next() * Math.PI * 2;
      const radius = this.random.range(12, 42);
      this.skyLanterns.push({
        x: 56 + Math.cos(theta) * radius,
        y: this.random.range(8, 64),
        z: 56 + Math.sin(theta) * radius,
        speed: this.random.range(0.65, 1.45),
        phase: this.random.next(),
        sway: this.random.range(0.45, 1.4),
      });
    }
    this.group.add(this.skyLanternMesh);
  }

  update(elapsed: number, delta: number, emissiveScale: number): void {
    this.updateWaterfall(elapsed);
    this.updateMist(elapsed);
    this.updateKoi(elapsed);
    this.updatePetals(elapsed, delta);
    this.updateFireflies(elapsed, emissiveScale);
    this.updateSkyLanterns(elapsed, emissiveScale);
  }

  private updateWaterfall(elapsed: number): void {
    const exit = this.anchors.waterfallExit;
    const topY = exit.y + 1.5;
    const bottomY = this.anchors.waterfallBottomY;
    const span = Math.max(1, topY - bottomY);
    this.waterBeads.forEach((bead, index) => {
      const progress = (bead.phase + elapsed * bead.speed) % 1;
      const y = topY - progress * span;
      const spread = 0.55 + progress * 0.85;
      this.dummy.position.set(
        exit.x + bead.offsetX * spread,
        y,
        exit.z + bead.offsetZ * spread + Math.sin(elapsed * 2 + bead.phase * 12) * 0.18,
      );
      this.dummy.rotation.set(0, elapsed * 0.8 + bead.phase * 6, 0);
      this.dummy.scale.setScalar(bead.size);
      this.dummy.updateMatrix();
      this.waterBeadMesh.setMatrixAt(index, this.dummy.matrix);
    });
    this.waterBeadMesh.instanceMatrix.needsUpdate = true;
  }

  private updateMist(elapsed: number): void {
    const exit = this.anchors.waterfallExit;
    const baseY = this.anchors.waterfallBottomY + 0.4;
    this.mistPuffs.forEach((puff, index) => {
      const progress = (puff.phase + elapsed * puff.speed) % 1;
      const rise = progress * 6.5;
      const scale = 0.34 + progress * 0.92;
      this.dummy.position.set(
        exit.x + puff.offsetX + puff.drift * rise,
        baseY + rise,
        exit.z + puff.offsetZ + Math.sin(elapsed * 0.7 + index) * 0.35,
      );
      this.dummy.rotation.set(progress * 0.8, index * 0.7 + elapsed * 0.2, progress * 0.4);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.mistMesh.setMatrixAt(index, this.dummy.matrix);
    });
    this.mistMesh.instanceMatrix.needsUpdate = true;
  }

  private updateKoi(elapsed: number): void {
    const segmentsPerFish = 7;
    let instance = 0;
    for (const fish of this.koi) {
      const angle = fish.phase + elapsed * fish.speed;
      const x = fish.centerX + Math.cos(angle) * fish.radiusX;
      const z = fish.centerZ + Math.sin(angle) * fish.radiusZ;
      const y = fish.baseY + Math.sin(elapsed * 1.4 + fish.phase) * 0.18;
      const tangentX = -Math.sin(angle) * fish.radiusX * fish.speed;
      const tangentZ = Math.cos(angle) * fish.radiusZ * fish.speed;
      const heading = Math.atan2(tangentZ, tangentX);
      const pitch = Math.sin(elapsed * 1.1 + fish.phase) * 0.08;
      const direction = new THREE.Vector3(Math.cos(heading), pitch, Math.sin(heading)).normalize();
      const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), direction);
      const side = new THREE.Vector3(-direction.z, 0, direction.x);

      for (let segment = 0; segment < segmentsPerFish; segment += 1) {
        const forward = (segment - 3) * 0.56;
        const wiggle = Math.sin(elapsed * 5.2 + fish.phase - segment * 0.72) * 0.055 * Math.max(0, segment - 2);
        this.dummy.position
          .set(x, y, z)
          .addScaledVector(direction, forward)
          .addScaledVector(side, wiggle);
        this.dummy.quaternion.copy(quaternion);
        const taper = segment === 0 || segment === segmentsPerFish - 1 ? 0.72 : 1;
        this.dummy.scale.set(taper, segment === 3 ? 1.12 : 0.86, segment === 3 ? 1.05 : 0.78);
        this.dummy.updateMatrix();
        this.koiMesh.setMatrixAt(instance, this.dummy.matrix);
        instance += 1;
      }
    }
    this.koiMesh.instanceMatrix.needsUpdate = true;
  }

  private updatePetals(elapsed: number, delta: number): void {
    this.petals.forEach((petal, index) => {
      const cycle = (petal.phase + elapsed * petal.speed) % 1;
      const fall = cycle * (petal.originY - 13);
      const gust = Math.sin(elapsed * 0.42 + petal.phase * 11) * 2.2;
      const x = petal.originX + petal.driftX * cycle + gust;
      const y = petal.originY - fall;
      const z = petal.originZ + petal.driftZ * cycle + Math.cos(elapsed * 0.5 + index) * 0.65;
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(
        elapsed * petal.spin + petal.phase * 8,
        elapsed * petal.spin * 0.63,
        Math.sin(elapsed * 1.7 + index) * 0.8,
      );
      this.dummy.scale.setScalar(petal.size);
      this.dummy.updateMatrix();
      this.petalMesh.setMatrixAt(index, this.dummy.matrix);
    });
    this.petalMesh.instanceMatrix.needsUpdate = true;
    // Keep the deterministic delta argument meaningful for future wind forces.
    void delta;
  }

  private updateFireflies(elapsed: number, emissiveScale: number): void {
    const night = THREE.MathUtils.clamp((emissiveScale - 0.75) / 1.35, 0, 1);
    this.fireflyMaterial.opacity = night * 0.86;
    this.fireflies.visible = night > 0.02;
    if (!this.fireflies.visible) return;
    const position = this.fireflyGeometry.getAttribute('position') as THREE.BufferAttribute;
    for (let index = 0; index < position.count; index += 1) {
      const baseX = this.fireflyBasePositions[index * 3];
      const baseY = this.fireflyBasePositions[index * 3 + 1];
      const baseZ = this.fireflyBasePositions[index * 3 + 2];
      const phase = index * 0.73;
      position.setXYZ(
        index,
        baseX + Math.sin(elapsed * 0.42 + phase) * 1.6,
        baseY + Math.sin(elapsed * 0.71 + phase * 1.7) * 0.85,
        baseZ + Math.cos(elapsed * 0.38 + phase * 0.8) * 1.45,
      );
    }
    position.needsUpdate = true;
  }

  private updateSkyLanterns(elapsed: number, emissiveScale: number): void {
    const night = THREE.MathUtils.clamp((emissiveScale - 1.05) / 1.15, 0, 1);
    const material = this.skyLanternMesh.material as THREE.MeshStandardMaterial;
    material.opacity = night * 0.92;
    material.emissiveIntensity = 0.8 + night * 1.8;
    this.skyLanternMesh.visible = night > 0.02;
    if (!this.skyLanternMesh.visible) return;
    this.skyLanterns.forEach((lantern, index) => {
      const cycle = (lantern.phase + elapsed * lantern.speed * 0.018) % 1;
      const y = 7 + cycle * 82;
      const sway = Math.sin(elapsed * 0.48 + index * 1.3) * lantern.sway;
      this.dummy.position.set(lantern.x + sway, y, lantern.z + Math.cos(elapsed * 0.37 + index) * lantern.sway);
      this.dummy.rotation.set(Math.sin(elapsed * 0.6 + index) * 0.08, elapsed * 0.18 + index, 0);
      const pulse = 0.9 + Math.sin(elapsed * 2.1 + hash01(index, 7, 3)) * 0.08;
      this.dummy.scale.setScalar(pulse);
      this.dummy.updateMatrix();
      this.skyLanternMesh.setMatrixAt(index, this.dummy.matrix);
    });
    this.skyLanternMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.group.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) {
        object.geometry.dispose();
        if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
        else object.material.dispose();
        object.dispose();
      }
      if (object instanceof THREE.Points) {
        object.geometry.dispose();
        if (object.material instanceof THREE.Material) object.material.dispose();
      }
    });
  }
}