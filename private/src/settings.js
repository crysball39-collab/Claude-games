/* =============================================================================
   Player settings, remembered on this device when the browser allows it.
   ========================================================================== */
import { store, clamp } from './util.js';

export const QUALITY = {
  low: { renderScale: 0.5, maxZombies: 16, particles: 0.5 },
  medium: { renderScale: 0.75, maxZombies: 22, particles: 0.8 },
  high: { renderScale: 1, maxZombies: 26, particles: 1 },
};

const DEFAULTS = {
  sensitivity: 1,     // 0.3 .. 2.5
  volume: 0.8,        // 0 .. 1
  quality: 'medium',  // low | medium | high
  fov: 72,            // vertical degrees
  showFps: false,
  invertY: false,
};

const saved = store.get('settings', {});
export const settings = { ...DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
if (!QUALITY[settings.quality]) settings.quality = DEFAULTS.quality;
settings.sensitivity = clamp(Number(settings.sensitivity) || 1, 0.3, 2.5);
settings.volume = clamp(Number(settings.volume), 0, 1);
if (Number.isNaN(settings.volume)) settings.volume = DEFAULTS.volume;
settings.fov = clamp(Number(settings.fov) || DEFAULTS.fov, 60, 95);

const listeners = new Set();

export function onSettingsChange(fn) { listeners.add(fn); }

export function updateSetting(key, value) {
  settings[key] = value;
  store.set('settings', settings);
  for (const fn of listeners) fn(key, value);
}

export const quality = () => QUALITY[settings.quality];
