import * as THREE from 'three';
import type { CameraViewId } from '../ui/hud';

export interface CameraPreset {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export const CAMERA_PRESETS: Record<CameraViewId, CameraPreset> = {
  hero: {
    position: new THREE.Vector3(-4, 98, 162),
    target: new THREE.Vector3(62, 49, 62),
  },
  toriiBridge: {
    position: new THREE.Vector3(-18, 52, 86),
    target: new THREE.Vector3(43, 34, 63),
  },
  waterfall: {
    position: new THREE.Vector3(4, 48, 146),
    target: new THREE.Vector3(49, 22, 99),
  },
  eaves: {
    position: new THREE.Vector3(148, 100, 124),
    target: new THREE.Vector3(86, 72, 66),
  },
  aerial: {
    position: new THREE.Vector3(60, 164, 132),
    target: new THREE.Vector3(56, 32, 58),
  },
};

export function cloneCameraPreset(preset: CameraPreset): CameraPreset {
  return {
    position: preset.position.clone(),
    target: preset.target.clone(),
  };
}