import * as THREE from 'three';

export type AtmospherePreset = 'goldenHour' | 'sakuraDawn' | 'lanternNight' | 'mistyZen';

export interface AtmosphereRecipe {
  label: string;
  timeOfDay: number;
  zenith: number;
  horizon: number;
  fog: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemisphereSky: number;
  hemisphereGround: number;
  hemisphereIntensity: number;
  bloomStrength: number;
  emissiveScale: number;
  nightStrength: number;
}

export const ATMOSPHERE_RECIPES: Record<AtmospherePreset, AtmosphereRecipe> = {
  goldenHour: {
    label: 'Golden Hour',
    timeOfDay: 17.6,
    zenith: 0x34406f,
    horizon: 0xf2a06b,
    fog: 0xc98268,
    fogDensity: 0.0024,
    sunColor: 0xffc178,
    sunIntensity: 3.2,
    hemisphereSky: 0x9bb0dc,
    hemisphereGround: 0x4b342b,
    hemisphereIntensity: 0.72,
    bloomStrength: 0.42,
    emissiveScale: 1.05,
    nightStrength: 0.08,
  },
  sakuraDawn: {
    label: 'Sakura Dawn',
    timeOfDay: 6.4,
    zenith: 0x8ea7cc,
    horizon: 0xf4c5ce,
    fog: 0xd8c4d4,
    fogDensity: 0.002,
    sunColor: 0xffd6cf,
    sunIntensity: 2.35,
    hemisphereSky: 0xc5d8ee,
    hemisphereGround: 0x66545f,
    hemisphereIntensity: 0.95,
    bloomStrength: 0.28,
    emissiveScale: 0.62,
    nightStrength: 0,
  },
  lanternNight: {
    label: 'Lantern Night',
    timeOfDay: 22.1,
    zenith: 0x071226,
    horizon: 0x172642,
    fog: 0x101b31,
    fogDensity: 0.0034,
    sunColor: 0x9db8e8,
    sunIntensity: 0.72,
    hemisphereSky: 0x33466e,
    hemisphereGround: 0x111522,
    hemisphereIntensity: 0.42,
    bloomStrength: 0.78,
    emissiveScale: 1.9,
    nightStrength: 1,
  },
  mistyZen: {
    label: 'Misty Zen',
    timeOfDay: 10.2,
    zenith: 0x8fa3b5,
    horizon: 0xc3d0d7,
    fog: 0xaebdc7,
    fogDensity: 0.0068,
    sunColor: 0xd9e6ee,
    sunIntensity: 1.45,
    hemisphereSky: 0xb8c8d4,
    hemisphereGround: 0x59636a,
    hemisphereIntensity: 1.05,
    bloomStrength: 0.2,
    emissiveScale: 0.48,
    nightStrength: 0,
  },
};

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDirection;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldDirection = normalize(worldPosition.xyz - cameraPosition);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDirection;
  uniform float uNightStrength;
  uniform float uTime;
  varying vec3 vWorldDirection;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 direction = normalize(vWorldDirection);
    float horizonBlend = pow(clamp(direction.y * 0.5 + 0.5, 0.0, 1.0), 0.72);
    vec3 color = mix(uHorizonColor, uZenithColor, horizonBlend);

    float sunDot = max(dot(direction, normalize(uSunDirection)), 0.0);
    float sunDisc = smoothstep(0.9972, 0.9994, sunDot);
    float sunHalo = pow(sunDot, 220.0) * 0.28 + pow(sunDot, 28.0) * 0.08;
    color += uSunColor * (sunDisc * 2.2 + sunHalo) * (1.0 - uNightStrength * 0.55);

    vec3 moonDirection = -normalize(uSunDirection);
    float moonDot = max(dot(direction, moonDirection), 0.0);
    float moonDisc = smoothstep(0.9978, 0.9996, moonDot);
    float moonHalo = pow(moonDot, 180.0) * 0.16;
    color += vec3(0.72, 0.82, 1.0) * (moonDisc * 1.5 + moonHalo) * uNightStrength;

    vec3 starCell = floor(direction * 420.0);
    float star = hash(starCell);
    float starVisibility = smoothstep(0.9965, 0.9992, star);
    float twinkle = 0.72 + 0.28 * sin(uTime * 1.7 + star * 43.0);
    color += vec3(0.78, 0.86, 1.0) * starVisibility * twinkle * uNightStrength * smoothstep(-0.08, 0.24, direction.y);

    gl_FragColor = vec4(color, 1.0);
  }
`;

function colorFromHex(hex: number): THREE.Color {
  return new THREE.Color(hex);
}

function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColor(target: THREE.Color, a: number, b: number, t: number): void {
  target.copy(colorFromHex(a)).lerp(colorFromHex(b), THREE.MathUtils.clamp(t, 0, 1));
}

export class SkyAndLighting {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly hemisphere: THREE.HemisphereLight;
  readonly fog: THREE.FogExp2;

  private readonly scene: THREE.Scene;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly lanternLights: THREE.PointLight[] = [];
  private readonly lanternOffsets: number[] = [];
  private preset: AtmospherePreset = 'goldenHour';
  private timeOfDay = ATMOSPHERE_RECIPES.goldenHour.timeOfDay;
  private readonly sunDirection = new THREE.Vector3();
  private readonly target = new THREE.Vector3(56, 38, 56);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group.name = 'sky-and-lighting';
    scene.add(this.group);

    const skyGeometry = new THREE.SphereGeometry(420, 48, 28);
    const recipe = ATMOSPHERE_RECIPES[this.preset];
    this.skyMaterial = new THREE.ShaderMaterial({
      name: 'procedural-kumo-sky',
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenithColor: { value: colorFromHex(recipe.zenith) },
        uHorizonColor: { value: colorFromHex(recipe.horizon) },
        uSunColor: { value: colorFromHex(recipe.sunColor) },
        uSunDirection: { value: this.sunDirection },
        uNightStrength: { value: recipe.nightStrength },
        uTime: { value: 0 },
      },
    });
    const sky = new THREE.Mesh(skyGeometry, this.skyMaterial);
    sky.name = 'gradient-sky-dome';
    sky.frustumCulled = false;
    this.group.add(sky);

    this.sun = new THREE.DirectionalLight(recipe.sunColor, recipe.sunIntensity);
    this.sun.name = 'sun-moon-key';
    this.sun.position.set(110, 105, 70);
    this.sun.target.position.copy(this.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 260;
    this.sun.shadow.camera.left = -78;
    this.sun.shadow.camera.right = 78;
    this.sun.shadow.camera.top = 86;
    this.sun.shadow.camera.bottom = -58;
    this.sun.shadow.bias = -0.00018;
    this.sun.shadow.normalBias = 0.45;
    this.group.add(this.sun, this.sun.target);

    this.hemisphere = new THREE.HemisphereLight(recipe.hemisphereSky, recipe.hemisphereGround, recipe.hemisphereIntensity);
    this.hemisphere.name = 'sky-hemisphere-fill';
    this.group.add(this.hemisphere);

    this.fog = new THREE.FogExp2(recipe.fog, recipe.fogDensity);
    this.scene.fog = this.fog;

    this.setTimeOfDay(this.timeOfDay);
  }

  getPreset(): AtmospherePreset {
    return this.preset;
  }

  getTimeOfDay(): number {
    return this.timeOfDay;
  }

  setPreset(preset: AtmospherePreset): void {
    this.preset = preset;
    this.setTimeOfDay(ATMOSPHERE_RECIPES[preset].timeOfDay);
  }

  setTimeOfDay(hours: number): void {
    this.timeOfDay = THREE.MathUtils.clamp(hours, 0, 24);
    const recipe = ATMOSPHERE_RECIPES[this.preset];
    const normalized = this.timeOfDay / 24;
    const solarAngle = (normalized - 0.25) * Math.PI * 2;
    const elevation = Math.sin(solarAngle);
    const azimuth = Math.cos(solarAngle) * 0.72 + 0.35;
    this.sunDirection.set(azimuth, Math.max(-0.32, elevation), 0.52 + Math.sin(solarAngle * 0.7) * 0.28).normalize();
    this.sun.position.copy(this.target).addScaledVector(this.sunDirection, 132);
    this.sun.target.position.copy(this.target);

    const daylight = THREE.MathUtils.smoothstep(elevation, -0.16, 0.24);
    const night = 1 - daylight;
    const nightStrength = Math.max(recipe.nightStrength, night * 0.92);
    const skyMix = THREE.MathUtils.clamp(0.35 + elevation * 0.65, 0, 1);

    const zenithUniform = this.skyMaterial.uniforms.uZenithColor.value as THREE.Color;
    const horizonUniform = this.skyMaterial.uniforms.uHorizonColor.value as THREE.Color;
    const sunUniform = this.skyMaterial.uniforms.uSunColor.value as THREE.Color;
    lerpColor(zenithUniform, recipe.zenith, 0x101a35, night * 0.72);
    lerpColor(horizonUniform, recipe.horizon, 0x263653, night * 0.68);
    lerpColor(sunUniform, recipe.sunColor, 0xb8ccf2, night * 0.7);
    this.skyMaterial.uniforms.uNightStrength.value = nightStrength;
    this.skyMaterial.uniforms.uSunDirection.value.copy(this.sunDirection);

    this.sun.color.copy(sunUniform);
    this.sun.intensity = lerpNumber(recipe.sunIntensity * 0.18, recipe.sunIntensity, skyMix);
    this.hemisphere.intensity = lerpNumber(recipe.hemisphereIntensity * 0.62, recipe.hemisphereIntensity, skyMix);
    this.fog.color.copy(horizonUniform).lerp(zenithUniform, 0.24);
    this.fog.density = recipe.fogDensity * (1 + night * 0.18);
  }

  setLanternPositions(positions: Array<THREE.Vector3 | { x: number; y: number; z: number }>, limit = 8): void {
    while (this.lanternLights.length > limit) {
      const light = this.lanternLights.pop();
      if (light) {
        this.group.remove(light);
        light.dispose();
      }
      this.lanternOffsets.pop();
    }
    while (this.lanternLights.length < Math.min(limit, positions.length)) {
      const index = this.lanternLights.length;
      const light = new THREE.PointLight(0xffa451, 0, 18, 2);
      light.name = `flickering-lantern-light-${index}`;
      light.castShadow = false;
      this.lanternLights.push(light);
      this.lanternOffsets.push(index * 1.73);
      this.group.add(light);
    }
    this.lanternLights.forEach((light, index) => {
      const position = positions[index];
      if (position) light.position.set(position.x, position.y, position.z);
    });
  }

  update(elapsedSeconds: number): void {
    this.skyMaterial.uniforms.uTime.value = elapsedSeconds;
    const recipe = ATMOSPHERE_RECIPES[this.preset];
    const normalized = this.timeOfDay / 24;
    const elevation = Math.sin((normalized - 0.25) * Math.PI * 2);
    const night = 1 - THREE.MathUtils.smoothstep(elevation, -0.16, 0.24);
    const emissiveScale = recipe.emissiveScale * (1 + night * 0.85);
    const flicker = 0.88 + Math.sin(elapsedSeconds * 7.3) * 0.07 + Math.sin(elapsedSeconds * 13.1 + 1.7) * 0.05;

    this.lanternLights.forEach((light, index) => {
      light.intensity = emissiveScale * flicker * (2.2 + Math.sin(elapsedSeconds * 5.1 + this.lanternOffsets[index]) * 0.35);
      light.distance = 15 + night * 5;
    });
  }

  getEmissiveScale(): number {
    const recipe = ATMOSPHERE_RECIPES[this.preset];
    const elevation = Math.sin((this.timeOfDay / 24 - 0.25) * Math.PI * 2);
    const night = 1 - THREE.MathUtils.smoothstep(elevation, -0.16, 0.24);
    return recipe.emissiveScale * (1 + night * 0.85);
  }

  getBloomStrength(): number {
    return ATMOSPHERE_RECIPES[this.preset].bloomStrength;
  }

  dispose(): void {
    this.scene.fog = null;
    this.scene.remove(this.group);
    this.skyMaterial.dispose();
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        if (object.material instanceof THREE.Material) object.material.dispose();
      }
      if (object instanceof THREE.PointLight) object.dispose();
    });
    this.sun.dispose();
    this.hemisphere.dispose();
  }
}