// The lie of the land round a village: how high the ground is, where there's a path, a field, water, a tree, or something
// somebody's built. The builders have it looked over (a few columns at a time, whenever the game has a moment), and find in
// it where a house could stand, where the wall should run, and which trees could be felled.
import { system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as D from "./bot_data.js";
import * as V from "./villager_data.js";
import * as Vil from "./villager_village.js";
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

/** What a column of the land is. */
export const K = { none: 0, land: 1, tree: 2, path: 3, farm: 4, water: 5, built: 6, lava: 7 };
/**
 * @typedef {{x0: number, z0: number, n: number, k: Uint8Array, h: Int16Array, trunk: Int16Array, far: Uint16Array, at: number, done: boolean, blind: number, busy: boolean}} Land
 * k: what each column is; h: the height of its ground (the block one stands on); trunk: where a tree stands in it (-999: none), or how high the water in it reaches;
 * far: how many steps it is to a path; blind: how many columns couldn't be seen
 */
/** @type {Map<string, Land>} */
const lands = new Map();
const NONE = -999;
const AIR = "minecraft:air";

/** What's at one place: [what it is, how high its ground is, where its tree starts or its water ends]. @param {Dimension} dim @param {number} x @param {number} z @param {string} path @returns {[number, number, number]} */
function column(dim, x, z, path) {
  let top;
  try {
    top = dim.getTopmostBlock({ x, z });
  } catch {
    return [K.none, 0, NONE];
  }
  if (!top) return [K.none, 0, NONE];
  let y = top.y;
  let id = top.typeId;
  let leaves = false;
  let trunk = NONE;
  let crop = false;
  for (let n = 0; n < 48; n++) {
    if (/leaves/.test(id)) leaves = true;
    else if (/_log$|mushroom_block|mushroom_stem|mangrove_roots/.test(id)) {
      // (a log with no leaves over it is somebody's post)
      if (!leaves && !/mushroom/.test(id)) return [K.built, y, NONE];
      trunk = y;
    } else if (id in V.CROPS) crop = true;
    else if (id !== AIR && !V.litter(id) && id !== "minecraft:vine" && !/^minecraft:(bee_nest|cocoa|snow_layer|waterlily)$/.test(id)) break;
    y--;
    id = B.idAt(dim, { x, y, z });
    if (!id) return [K.none, 0, NONE];
  }
  if (trunk !== y + 1) trunk = NONE;
  if (/water/.test(id)) {
    const surface = y;
    while (/water|seagrass|kelp/.test(id) && y > top.y - 40) id = B.idAt(dim, { x, y: --y, z });
    return [K.water, y, surface];
  }
  if (D.blockInfo(id).kind === "lava") return [K.lava, y, NONE];
  if (crop || id === "minecraft:farmland") return [K.farm, y, NONE];
  // (ground with nothing under it is a roof, or a bank that won't bear a house)
  const firm = () => !D.isPassable(B.idAt(dim, { x, y: y - 1, z })) && !D.isPassable(B.idAt(dim, { x, y: y - 2, z }));
  if (id === path) return [firm() && V.ground(B.idAt(dim, { x, y: y - 1, z })) ? K.path : K.built, y, NONE];
  if (!V.ground(id) || Vil.theirs(dim, { x, y, z }) || !firm()) return [K.built, y, NONE];
  return [leaves || trunk !== NONE ? K.tree : K.land, y, trunk];
}

/** The land round a village, if it's been looked over; it is, from now on, if not. @param {any} vil @returns {Land | undefined} */
export function land(vil) {
  const now = system.currentTick;
  const r = Math.min(80, Math.ceil(vil.r) + 20);
  const old = lands.get(vil.id);
  if (old?.busy) return old.done ? old : undefined;
  if (old && old.done && now - old.at < (old.blind > old.n * 4 ? 1200 : 20000) && old.n >= r * 2 - 11) return old;
  const n = r * 2 + 1;
  /** @type {Land} */
  const l = { x0: Math.floor(vil.x) - r, z0: Math.floor(vil.z) - r, n, k: new Uint8Array(n * n), h: new Int16Array(n * n), trunk: new Int16Array(n * n).fill(NONE), far: new Uint16Array(n * n).fill(9999), at: now, done: false, blind: 0, busy: true };
  // (what was seen before and can't be now is as it was)
  if (old) for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = index(old, l.x0 + x, l.z0 + z);
    if (i < 0) continue;
    l.k[z * n + x] = old.k[i];
    l.h[z * n + x] = old.h[i];
    l.trunk[z * n + x] = old.trunk[i];
  }
  if (!old) lands.set(vil.id, l);
  else old.busy = true;
  system.runJob(look(vil, l));
  return old?.done ? old : undefined;
}
/** @param {any} vil @param {Land} l @returns {Generator<void, void>} */
function* look(vil, l) {
  const path = V.PALETTES[vil.biome]?.path ?? "minecraft:grass_path";
  const n = l.n;
  try {
    const dim = world.getDimension(vil.dim);
    for (let i = 0; i < n * n; i++) {
      const [k, h, t] = column(dim, l.x0 + (i % n), l.z0 + Math.floor(i / n), path);
      if (k !== K.none) {
        l.k[i] = k;
        l.h[i] = h;
        l.trunk[i] = t;
      }
      if (i % 4 === 3) yield;
    }
    for (const _ of spread(l)) yield;
    l.blind = l.k.reduce((s, k) => s + (k === K.none ? 1 : 0), 0);
  } catch {
    /* as far as it got */
  }
  l.at = system.currentTick;
  l.done = true;
  l.busy = false;
  lands.set(vil.id, l);
}
/** How far it is to the nearest path, from everywhere one could walk. @param {Land} l @returns {Generator<void, void>} */
function* spread(l) {
  const { n, k, h, far } = l;
  far.fill(9999);
  let edge = [];
  for (let i = 0; i < n * n; i++) if (k[i] === K.path) {
    far[i] = 0;
    edge.push(i);
  }
  for (let d = 1; d < 60 && edge.length; d++) {
    const next = [];
    for (const i of edge) {
      const x = i % n;
      for (const j of [x > 0 ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n]) {
        if (j < 0 || j >= n * n || far[j] !== 9999 || (k[j] !== K.land && k[j] !== K.tree) || Math.abs(h[i] - h[j]) > 1) continue;
        far[j] = d;
        next.push(j);
      }
    }
    edge = next;
    yield;
  }
}
/** Look at a piece of it again: something's been built there. @param {any} vil @param {{x0: number, z0: number, x1: number, z1: number}} b */
export function again(vil, b) {
  const l = lands.get(vil.id);
  if (!l?.done) return;
  const path = V.PALETTES[vil.biome]?.path ?? "minecraft:grass_path";
  const dim = world.getDimension(vil.dim);
  for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) {
    const i = index(l, x, z);
    if (i < 0) continue;
    const [k, h, t] = column(dim, x, z, path);
    if (k === K.none) continue;
    l.k[i] = k;
    l.h[i] = h;
    l.trunk[i] = t;
  }
}
/** Forget what's known of it: it's looked over afresh. @param {any} vil */
export const forget = (vil) => void lands.delete(vil.id);

/** @param {Land} l @param {number} x @param {number} z */
export function index(l, x, z) {
  const i = x - l.x0;
  const j = z - l.z0;
  return i < 0 || j < 0 || i >= l.n || j >= l.n ? -1 : j * l.n + i;
}
/** @param {Land} l @param {number} x @param {number} z */
export const kindAt = (l, x, z) => l.k[index(l, x, z)] ?? K.none;
/** @param {Land} l @param {number} x @param {number} z */
export const heightAt = (l, x, z) => l.h[index(l, x, z)];

// ---------------------------------------------------------------- turning things
/** Which way a place in a plan lies once the plan's turned r quarters to the right. @param {number} r @param {number} x @param {number} z */
export const turn = (r, x, z) => (r === 0 ? [x, z] : r === 1 ? [-z, x] : r === 2 ? [-x, -z] : [z, -x]);
/** The box a plan of w by d takes up in the world, its front left corner at a place. @param {{x: number, z: number, r: number}} at @param {number} w @param {number} d @param {number} [m] so many more all round */
export function boxOf(at, w, d, m = 0) {
  const a = turn(at.r, -m, -m);
  const b = turn(at.r, w - 1 + m, d - 1 + m);
  return { x0: at.x + Math.min(a[0], b[0]), x1: at.x + Math.max(a[0], b[0]), z0: at.z + Math.min(a[1], b[1]), z1: at.z + Math.max(a[1], b[1]) };
}

// ---------------------------------------------------------------- where a house could stand
/** How many bad columns there are up and left of each. @param {Land} l @param {(k: number, i: number) => number | boolean} bad */
function sums(l, bad) {
  const m = l.n + 1;
  const s = new Int32Array(m * m);
  for (let z = 0; z < l.n; z++) {
    let row = 0;
    for (let x = 0; x < l.n; x++) {
      row += Number(bad(l.k[z * l.n + x], z * l.n + x));
      s[(z + 1) * m + x + 1] = s[z * m + x + 1] + row;
    }
  }
  return (/** @type {{x0: number, x1: number, z0: number, z1: number}} */ b) => {
    const x0 = b.x0 - l.x0;
    const z0 = b.z0 - l.z0;
    const x1 = b.x1 - l.x0 + 1;
    const z1 = b.z1 - l.z0 + 1;
    if (x0 < 0 || z0 < 0 || x1 > l.n || z1 > l.n) return 9999;
    return s[z1 * m + x1] - s[z0 * m + x1] - s[z1 * m + x0] + s[z0 * m + x0];
  };
}
/**
 * The best place for something w wide and d deep, its front to a path: flat enough, nothing in the way, not too far out.
 * @param {any} vil @param {Land} l @param {number} w @param {number} d @param {number} door how far along its front the door is
 * @param {{far?: number, free?: any[], out?: boolean}} [o] free: boxes that are kept free; out: outside the wall will do @returns {Generator<number, {x: number, y: number, z: number, r: number} | undefined>}
 */
export function* plot(vil, l, w, d, door, o = {}) {
  const kept = o.free ?? [];
  const keeps = new Uint8Array(l.n * l.n);
  for (const b of kept) for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) {
    const i = index(l, x, z);
    if (i >= 0) keeps[i] = 1;
  }
  const bad = sums(l, (k, i) => (k !== K.land && k !== K.tree && k !== K.path) || keeps[i]);
  yield 1;
  const trodden = sums(l, (k) => k === K.path);
  yield 1;
  const trunks = sums(l, (_, i) => l.k[i] === K.tree && l.trunk[i] !== NONE);
  yield 1;
  const mid = Vil.middle(vil);
  const wall = vil.wall;
  const paths = l.k.includes(K.path);
  let best;
  let least = Infinity;
  let n = 0;
  const far = Math.min(o.far ?? 99, l.n / 2 - 6);
  for (let r = 0; r < 4; r++) {
    for (let z = Math.ceil(mid.z - far); z <= mid.z + far; z += 2) {
      for (let x = Math.ceil(mid.x - far); x <= mid.x + far; x += 2) {
        if (++n % 300 === 0) yield 1;
        const at = { x, z, r };
        const b = boxOf(at, w, d);
        if (wall && !o.out && (b.x0 < wall.x0 + 3 || b.x1 > wall.x1 - 3 || b.z0 < wall.z0 + 3 || b.z1 > wall.z1 - 3)) continue;
        if (bad(boxOf(at, w, d, 1)) || trodden(b)) continue;
        const cx = (b.x0 + b.x1) / 2;
        const cz = (b.z0 + b.z1) / 2;
        const out = Math.hypot(cx - mid.x, cz - mid.z);
        if (out < 7 + Math.max(w, d) / 2 || out > far) continue;
        const [dx, dz] = turn(r, door, -1);
        const gate = index(l, x + dx, z + dz);
        const steps = gate < 0 ? 9999 : l.far[gate];
        if (paths && steps > 22) continue;
        let score = out * 0.35 + (paths ? Math.abs(steps - 3) * 1.1 : 0) + trunks(boxOf(at, w, d, 1)) * 4 + Math.random() * 4;
        if (score >= least) continue;
        // how level it is
        let lo = Infinity;
        let hi = -Infinity;
        let sum = 0;
        for (let q = b.z0; q <= b.z1 && hi - lo < 4; q++) for (let p = b.x0; p <= b.x1; p++) {
          const h = heightAt(l, p, q);
          if (h < lo) lo = h;
          if (h > hi) hi = h;
          sum += h;
        }
        if (hi - lo > 3 || Math.abs(hi - vil.y) > 14) continue;
        score += (hi - lo) * 5;
        if (score >= least) continue;
        least = score;
        const mean = Math.round(sum / (w * d));
        best = { x, y: gate >= 0 && Math.abs(l.h[gate] - mean) < 2 ? l.h[gate] : mean, z, r };
      }
    }
  }
  return best;
}
/** The way from a door to the nearest path: the ground it goes over, from the path on. @param {Land} l @param {number} x @param {number} z @returns {Vector3[]} */
export function lane(l, x, z) {
  const out = [];
  let i = index(l, x, z);
  for (let k = 0; k < 30 && i >= 0 && l.far[i] > 0 && l.far[i] < 9999; k++) {
    out.push({ x: l.x0 + (i % l.n), y: l.h[i], z: l.z0 + Math.floor(i / l.n) });
    const next = [i - 1, i + 1, i - l.n, i + l.n].filter((j) => j >= 0 && j < l.n * l.n && l.far[j] < l.far[i]);
    // (straight on, if it can)
    const was = out.length > 1 ? index(l, out[out.length - 2].x, out[out.length - 2].z) : -1;
    const on = was >= 0 ? i + (i - was) : -1;
    if (!next.length) break;
    i = next.includes(on) ? on : next[0];
  }
  return out.reverse();
}

// ---------------------------------------------------------------- where the wall should run
/** @typedef {{x0: number, x1: number, z0: number, z1: number, main: [number, number], back: [number, number], g: string, o?: string, done?: boolean}} Wall
 * g: how high the ground is along it, o: and just outside it */
/** Round a box, from its north-west corner: [x, z, side (0 north, 1 east, 2 south, 3 west), how far along]. @param {{x0: number, x1: number, z0: number, z1: number}} w @returns {Array<[number, number, number, number]>} */
export function ring(w) {
  /** @type {Array<[number, number, number, number]>} */
  const out = [];
  for (let x = w.x0; x <= w.x1; x++) out.push([x, w.z0, 0, x]);
  for (let z = w.z0 + 1; z <= w.z1; z++) out.push([w.x1, z, 1, z]);
  for (let x = w.x1 - 1; x >= w.x0; x--) out.push([x, w.z1, 2, x]);
  for (let z = w.z1 - 1; z > w.z0; z--) out.push([w.x0, z, 3, z]);
  return out;
}
/** Heights along the wall, a letter each (so that it can be kept): "." where there can't be any. */
export const letter = (/** @type {number} */ n) => (n < 0 || n > 60 ? "." : String.fromCharCode(48 + n));
export const number = (/** @type {string} */ c) => (c === "." ? NONE : c.charCodeAt(0) - 48);
export const LOW = 30;

/** Where the wall's to run: round everything that's theirs, with room to spare, where there's least in its way. @param {any} vil @param {Land} l @returns {Generator<number, Wall | undefined>} */
export function* course(vil, l) {
  const mid = Vil.middle(vil);
  const near = (/** @type {{x: number, z: number}} */ p) => Math.hypot(p.x - mid.x, p.z - mid.z) < 62;
  let box = { x0: mid.x - 14, x1: mid.x + 14, z0: mid.z - 14, z1: mid.z + 14 };
  const add = (/** @type {number} */ x, /** @type {number} */ z, m = 3) => void (near({ x, z }) && (box = { x0: Math.min(box.x0, x - m), x1: Math.max(box.x1, x + m), z0: Math.min(box.z0, z - m), z1: Math.max(box.z1, z + m) }));
  for (const s of [...vil.beds, ...vil.sites, ...vil.bells, ...vil.doors, ...vil.gates]) add(s[0], s[2], 5);
  for (const h of vil.houses) {
    // (a mine a good way off stays outside)
    if ((h.kind === "minehead" || h.kind === "pit") && Math.hypot((h.x0 + h.x1) / 2 - mid.x, (h.z0 + h.z1) / 2 - mid.z) > 38) continue;
    add(h.x0, h.z0);
    add(h.x1, h.z1);
  }
  for (const s of vil.fields) add(s[0], s[2], 1);
  const most = l.n / 2 - 5;
  const clip = (/** @type {number} */ v, /** @type {number} */ c) => Math.max(c - most, Math.min(c + most, v));
  box = { x0: Math.floor(clip(box.x0, vil.x)), x1: Math.floor(clip(box.x1, vil.x)), z0: Math.floor(clip(box.z0, vil.z)), z1: Math.floor(clip(box.z1, vil.z)) };
  yield 1;
  // each side moved out till there's little in its way
  /** @param {number} side @param {number} at */
  const cost = (side, at) => {
    const along = side % 2 ? [box.z0 - 8, box.z1 + 8] : [box.x0 - 8, box.x1 + 8];
    let c = 0;
    let was;
    for (let k = along[0]; k <= along[1]; k++) {
      const i = side % 2 ? index(l, at, k) : index(l, k, at);
      const kind = i < 0 ? K.none : l.k[i];
      c += kind === K.built ? 14 : kind === K.farm ? 20 : kind === K.water ? 2.5 : kind === K.lava ? 30 : kind === K.none ? 9 : kind === K.tree ? 0.4 : 0;
      if (kind !== K.none && was !== undefined) c += Math.min(5, Math.max(0, Math.abs(l.h[i] - was) - 1) * 1.5);
      if (kind !== K.none) was = l.h[i];
    }
    return c;
  };
  const side = (/** @type {number} */ s, /** @type {number} */ from, /** @type {number} */ way) => {
    let best = from + 5 * way;
    let least = Infinity;
    for (let d = 3; d <= 15; d++) {
      const at = from + d * way;
      const c = cost(s, at) + Math.abs(d - 7) * 0.8;
      if (c < least) {
        least = c;
        best = at;
      }
    }
    return best;
  };
  const w = { z0: side(0, box.z0, -1), x1: side(1, box.x1, 1), z1: side(2, box.z1, 1), x0: side(3, box.x0, -1) };
  yield 1;
  const cells = ring(w);
  const blind = cells.filter(([x, z]) => kindAt(l, x, z) === K.none).length;
  if (blind > cells.length * 0.03) return undefined;
  // the main gate: where a path goes out, or the land's level
  const gates = [];
  for (const [x, z, s, k] of cells) {
    const [lo, hi] = s % 2 ? [w.z0, w.z1] : [w.x0, w.x1];
    if (k < lo + 7 || k > hi - 7) continue;
    let c = 0;
    const h = heightAt(l, x, z);
    const inward = [[0, 1], [-1, 0], [0, -1], [1, 0]][s];
    for (let a = -4; a <= 4; a++) for (let b = -3; b <= 3; b++) {
      const p = { x: x + inward[0] * b + (s % 2 ? 0 : a), z: z + inward[1] * b + (s % 2 ? a : 0) };
      const kind = kindAt(l, p.x, p.z);
      c += (kind === K.built ? 9 : kind === K.water || kind === K.lava || kind === K.none ? 8 : kind === K.farm ? 6 : kind === K.tree ? 0.5 : kind === K.path && Math.abs(a) < 2 ? -2.5 : 0) + Math.abs(heightAt(l, p.x, p.z) - h) * 1.6;
    }
    const i = index(l, x + inward[0] * 4, z + inward[1] * 4);
    c += i < 0 ? 40 : Math.min(40, l.far[i] * 1.2);
    gates.push({ c, s, k });
  }
  if (!gates.length) return undefined;
  gates.sort((a, b) => a.c - b.c);
  const main = gates[0];
  // (the other one's in another side: across from it, if that's as good)
  const back = gates.filter((g) => g.s !== main.s).sort((a, b) => a.c + ((a.s + main.s) % 2 ? 12 : 0) - b.c - ((b.s + main.s) % 2 ? 12 : 0))[0] ?? main;
  const g = cells.map(([x, z], i) => {
    const kind = kindAt(l, x, z);
    let h = heightAt(l, x, z);
    if (kind === K.built) {
      // (a house in the way closes the gap by itself; over a low wall or a step of somebody's it goes on)
      let low = Infinity;
      for (let d = -4; d <= 4; d++) {
        const [a, b] = cells[(i + d + cells.length) % cells.length];
        const q = kindAt(l, a, b);
        if (q !== K.built && q !== K.none && q !== K.lava) low = Math.min(low, heightAt(l, a, b));
      }
      if (!(h - low <= 2)) return ".";
      h = Math.max(h, low);
    }
    return kind === K.lava || kind === K.none ? "." : letter(h - vil.y + LOW);
  }).join("");
  // (where the land outside is higher, it's to be higher too: nothing's to step over it from a slope)
  const o = cells.map(([x, z]) => {
    let h = -99;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      if ((a && b) || (x + a >= w.x0 && x + a <= w.x1 && z + b >= w.z0 && z + b <= w.z1)) continue;
      const kind = kindAt(l, x + a, z + b);
      if (kind !== K.none && kind !== K.built) h = Math.max(h, kind === K.water ? l.trunk[index(l, x + a, z + b)] : heightAt(l, x + a, z + b));
    }
    return h === -99 ? "." : letter(h - vil.y + LOW);
  }).join("");
  return { ...w, main: [main.s, main.k], back: [back.s, back.k], g, o };
}

// ---------------------------------------------------------------- trees, and places for lamps
/** Trees that could be felled: outside the houses' way, not in the middle of the village. @param {any} vil @param {Land} l @returns {Vector3[]} */
export function trees(vil, l) {
  const out = [];
  for (let i = 0; i < l.trunk.length; i++) if (l.k[i] === K.tree && l.trunk[i] !== NONE) out.push({ x: l.x0 + (i % l.n), y: l.trunk[i], z: l.z0 + Math.floor(i / l.n) });
  return out;
}
/** Dark spots by the paths, well apart. @param {any} vil @param {Land} l @param {number} most @returns {Vector3[]} */
export function dark(vil, l, most) {
  /** @type {Vector3[]} */
  const out = [];
  const lit = (vil.lamps ?? []).concat(vil.noLamps ?? []).map((/** @type {number[]} */ s) => Vil.at(s));
  const spots = [];
  for (let i = 0; i < l.k.length; i++) {
    const x = l.x0 + (i % l.n);
    const z = l.z0 + Math.floor(i / l.n);
    if (l.k[i] !== K.land || l.far[i] !== 1 || Math.hypot(x - vil.x, z - vil.z) > vil.r) continue;
    spots.push({ x, y: l.h[i], z });
  }
  const mid = Vil.middle(vil);
  spots.sort((a, b) => Math.hypot(a.x - mid.x, a.z - mid.z) - Math.hypot(b.x - mid.x, b.z - mid.z));
  for (const s of spots) {
    if (out.length >= most) break;
    if (Math.hypot(s.x - mid.x, s.z - mid.z) < 5) continue;
    if ([...lit, ...out].some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 11) || vil.doors.some((/** @type {number[]} */ q) => Math.hypot(q[0] - s.x, q[2] - s.z) < 2.5)) continue;
    out.push(s);
  }
  return out;
}
