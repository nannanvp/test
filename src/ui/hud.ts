import type { AtmospherePreset } from '../scene/skyAndLighting';

export type CameraViewId = 'hero' | 'toriiBridge' | 'waterfall' | 'eaves' | 'aerial';

export interface HudCallbacks {
  onPreset(preset: AtmospherePreset): void;
  onTimeOfDay(hours: number): void;
  onCameraView(view: CameraViewId): void;
  onAutoOrbit(enabled: boolean): void;
  onBloom(enabled: boolean): void;
  onAODebug(enabled: boolean): void;
}

export interface Telemetry {
  voxelCount: number;
  triangleCount: number;
  cullRatio: number;
  fps: number;
}

const PRESETS: Array<{ id: AtmospherePreset; label: string }> = [
  { id: 'goldenHour', label: 'Golden Hour' },
  { id: 'sakuraDawn', label: 'Sakura Dawn' },
  { id: 'lanternNight', label: 'Lantern Night' },
  { id: 'mistyZen', label: 'Misty Zen' },
];

const CAMERA_VIEWS: Array<{ id: CameraViewId; label: string }> = [
  { id: 'hero', label: 'Hero 3/4' },
  { id: 'toriiBridge', label: 'Torii & Bridge' },
  { id: 'waterfall', label: 'Waterfall Gorge' },
  { id: 'eaves', label: 'Pagoda Eaves' },
  { id: 'aerial', label: 'Aerial Diorama' },
];

function formatTime(hours: number): string {
  const safe = ((hours % 24) + 24) % 24;
  const h = Math.floor(safe);
  const m = Math.floor((safe - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className !== undefined) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function createHud(root: HTMLElement, callbacks: HudCallbacks): {
  updateTelemetry(telemetry: Telemetry): void;
  dispose(): void;
} {
  const shell = createElement('aside', 'hud');
  shell.setAttribute('aria-label', 'Kumo-no-Taki scene controls');

  const header = createElement('header', 'hud-header');
  const title = createElement('div', 'hud-title');
  const badge = createElement('span', 'hud-badge', '雲');
  const titleText = createElement('div', 'hud-title-text');
  titleText.append(
    createElement('strong', undefined, 'Kumo-no-Taki'),
    createElement('small', undefined, 'Cloud-Fall Sanctuary'),
  );
  title.append(badge, titleText);
  const collapseButton = createElement('button', 'hud-collapse', '–');
  collapseButton.type = 'button';
  collapseButton.setAttribute('aria-label', 'Collapse controls (H)');
  collapseButton.title = 'Collapse (H)';
  header.append(title, collapseButton);

  const body = createElement('div', 'hud-body');

  const addSection = (labelText: string): HTMLElement => {
    const section = createElement('section', 'hud-section');
    section.append(createElement('h2', 'hud-section-label', labelText));
    body.append(section);
    return section;
  };

  const atmosphereSection = addSection('Atmosphere');
  const presetGrid = createElement('div', 'hud-button-grid');
  const presetButtons = new Map<AtmospherePreset, HTMLButtonElement>();
  for (const preset of PRESETS) {
    const button = createElement('button', 'hud-button', preset.label);
    button.type = 'button';
    button.dataset.preset = preset.id;
    button.addEventListener('click', () => {
      presetButtons.forEach((other, id) => other.setAttribute('aria-pressed', String(id === preset.id)));
      callbacks.onPreset(preset.id);
    });
    presetButtons.set(preset.id, button);
    presetGrid.append(button);
  }
  presetButtons.get('goldenHour')?.setAttribute('aria-pressed', 'true');
  atmosphereSection.append(presetGrid);

  const timeRow = createElement('div', 'hud-time-row');
  const timeLabel = createElement('label', 'hud-time-label', 'Time of Day');
  const timeValue = createElement('output', 'hud-time-value', '17:36');
  const timeInput = document.createElement('input');
  timeInput.className = 'hud-range';
  timeInput.type = 'range';
  timeInput.min = '0';
  timeInput.max = '24';
  timeInput.step = '0.05';
  timeInput.value = '17.6';
  timeInput.setAttribute('aria-label', 'Continuous time of day');
  timeInput.addEventListener('input', () => {
    const hours = Number(timeInput.value);
    timeValue.value = formatTime(hours);
    callbacks.onTimeOfDay(hours);
  });
  timeRow.append(timeLabel, timeValue);
  atmosphereSection.append(timeRow, timeInput);

  const cameraSection = addSection('Camera View');
  const cameraGrid = createElement('div', 'hud-button-grid hud-button-grid-wide');
  const cameraButtons = new Map<CameraViewId, HTMLButtonElement>();
  for (const view of CAMERA_VIEWS) {
    const button = createElement('button', 'hud-button', view.label);
    button.type = 'button';
    button.addEventListener('click', () => {
      cameraButtons.forEach((other, id) => other.setAttribute('aria-pressed', String(id === view.id)));
      callbacks.onCameraView(view.id);
    });
    cameraButtons.set(view.id, button);
    cameraGrid.append(button);
  }
  cameraButtons.get('hero')?.setAttribute('aria-pressed', 'true');
  cameraSection.append(cameraGrid);

  const togglesSection = addSection('Render');
  const toggleRow = createElement('div', 'hud-toggle-row');
  const makeToggle = (labelText: string, initial = false): HTMLButtonElement => {
    const button = createElement('button', 'hud-toggle');
    button.type = 'button';
    const lamp = createElement('span', `hud-toggle-lamp${initial ? ' is-on' : ''}`);
    button.append(lamp, document.createTextNode(labelText));
    button.setAttribute('aria-pressed', String(initial));
    toggleRow.append(button);
    return button;
  };
  const orbitToggle = makeToggle('Auto-Orbit');
  const bloomToggle = makeToggle('Bloom', true);
  const aoToggle = makeToggle('AO Debug View');
  orbitToggle.addEventListener('click', () => {
    const enabled = orbitToggle.getAttribute('aria-pressed') !== 'true';
    orbitToggle.setAttribute('aria-pressed', String(enabled));
    orbitToggle.querySelector('.hud-toggle-lamp')?.classList.toggle('is-on', enabled);
    callbacks.onAutoOrbit(enabled);
  });
  bloomToggle.addEventListener('click', () => {
    const enabled = bloomToggle.getAttribute('aria-pressed') !== 'true';
    bloomToggle.setAttribute('aria-pressed', String(enabled));
    bloomToggle.querySelector('.hud-toggle-lamp')?.classList.toggle('is-on', enabled);
    callbacks.onBloom(enabled);
  });
  aoToggle.addEventListener('click', () => {
    const enabled = aoToggle.getAttribute('aria-pressed') !== 'true';
    aoToggle.setAttribute('aria-pressed', String(enabled));
    aoToggle.querySelector('.hud-toggle-lamp')?.classList.toggle('is-on', enabled);
    callbacks.onAODebug(enabled);
  });
  togglesSection.append(toggleRow);

  const telemetry = createElement('div', 'hud-telemetry');
  const voxelStat = createElement('span', 'hud-stat', 'Voxels —');
  const triangleStat = createElement('span', 'hud-stat', 'Tris —');
  const cullStat = createElement('span', 'hud-stat', 'Cull —');
  const fpsStat = createElement('span', 'hud-stat hud-stat-fps', 'FPS —');
  telemetry.append(voxelStat, triangleStat, cullStat, fpsStat);
  body.append(telemetry);

  const hint = createElement('p', 'hud-hint', 'Drag to orbit · Scroll to zoom · H to hide');
  body.append(hint);
  shell.append(header, body);
  root.append(shell);

  let collapsed = false;
  const setCollapsed = (next: boolean): void => {
    collapsed = next;
    shell.classList.toggle('is-collapsed', collapsed);
    collapseButton.textContent = collapsed ? '+' : '–';
    collapseButton.setAttribute('aria-label', collapsed ? 'Expand controls (H)' : 'Collapse controls (H)');
  };
  collapseButton.addEventListener('click', () => setCollapsed(!collapsed));
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key.toLowerCase() !== 'h' || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    event.preventDefault();
    setCollapsed(!collapsed);
  };
  window.addEventListener('keydown', onKeyDown);

  return {
    updateTelemetry(next) {
      voxelStat.textContent = `Voxels ${Math.round(next.voxelCount).toLocaleString()}`;
      triangleStat.textContent = `Tris ${Math.round(next.triangleCount).toLocaleString()}`;
      cullStat.textContent = `Cull ${(next.cullRatio * 100).toFixed(1)}%`;
      fpsStat.textContent = `FPS ${Math.round(next.fps)}`;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      shell.remove();
    },
  };
}