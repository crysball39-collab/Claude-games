/* =============================================================================
   Small helpers shared by every module.
   ========================================================================== */

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const chance = (p) => Math.random() < p;
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInQuad = (t) => t * t;
export const easeOutBack = (t) => {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};

/** Shortest signed difference between two angles, in -PI..PI. */
export function angleDiff(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Turns `from` toward `to` by at most `step` radians. */
export function turnToward(from, to, step) {
  const d = angleDiff(from, to);
  if (Math.abs(d) <= step) return to;
  return from + Math.sign(d) * step;
}

/** Deterministic random numbers, so textures look the same every load. */
export function seeded(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const params = new URLSearchParams(location.search);
export const URL_FLAGS = {
  touch: params.get('touch') === '1',
  desktop: params.get('touch') === '0',
};

/**
 * Options for every 2D canvas: the game's canvases are small pixel labels and
 * icons, or texture sources uploaded to WebGL, so they are kept in ordinary
 * memory instead of on the GPU. Fewer GPU surfaces, cheaper redraws.
 */
export const CANVAS_2D = { willReadFrequently: true };

export const IS_TOUCH = URL_FLAGS.touch || (!URL_FLAGS.desktop &&
  ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0));

/*
 * Saved data (accounts, coins, levels, settings) lives in localStorage. Some
 * browsers block it - a phone opening a downloaded file from its Files app
 * usually does, and so do some private windows. Then everything is kept in
 * memory instead: the game still works, coins and XP still add up, but only
 * until the game is closed. store.persistent says which of the two it is.
 */
const memory = new Map();
let canPersist = null;

function persistent() {
  if (canPersist === null) {
    try {
      const k = 'private.__check';
      localStorage.setItem(k, '1');
      canPersist = localStorage.getItem(k) === '1';
      localStorage.removeItem(k);
    } catch (e) {
      canPersist = false;
    }
  }
  return canPersist;
}

export const store = {
  get(key, fallback) {
    const k = 'private.' + key;
    // what was saved during this visit is always the latest
    let raw = memory.has(k) ? memory.get(k) : null;
    if (raw == null && persistent()) {
      try { raw = localStorage.getItem(k); } catch (e) { raw = null; }
    }
    if (raw == null) return fallback;
    try { return JSON.parse(raw); } catch (e) { return fallback; }
  },
  set(key, value) {
    const k = 'private.' + key, raw = JSON.stringify(value);
    memory.set(k, raw);
    if (persistent()) {
      try { localStorage.setItem(k, raw); } catch (e) { /* full: kept in memory for this visit */ }
    }
  },
  /** False when this browser won't keep anything once the game is closed. */
  get persistent() { return persistent(); },
};

/** document.createElement with a class name and optional parent. */
export function el(tag, className, parent) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (parent) parent.appendChild(node);
  return node;
}
