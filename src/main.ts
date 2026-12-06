import './style.css';
import { createApp, type DioramaApp } from './scene/app';

declare global {
  interface Window {
    __KUMO_NO_TAKI__?: DioramaApp;
  }
}

function showFatalError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  const overlay = document.createElement('pre');
  overlay.style.cssText = [
    'position:fixed',
    'inset:20px',
    'z-index:999',
    'padding:20px',
    'overflow:auto',
    'color:#fecaca',
    'background:rgba(15,23,42,.94)',
    'border:1px solid rgba(248,113,113,.5)',
    'border-radius:14px',
    'font:13px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace',
  ].join(';');
  overlay.textContent = `Kumo-no-Taki could not start:\n\n${message}`;
  document.body.append(overlay);
}

function boot(): void {
  const root = document.querySelector<HTMLElement>('#app');
  if (!root) throw new Error('Missing #app mount element.');
  try {
    const app = createApp(root);
    window.__KUMO_NO_TAKI__ = app;
  } catch (error) {
    console.error(error);
    showFatalError(error);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}