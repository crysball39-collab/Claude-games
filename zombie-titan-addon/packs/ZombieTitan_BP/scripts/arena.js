// What the arenas that spread out over the land have in common (osmatron_trials.js, asmodeus_altar.js): shapes made of as few boxes as will
// do, laid a few at a time; the way out of their gates; the people about them; and the ticking areas that keep them loaded.
import { BlockVolume } from "@minecraft/server";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** Some columns, from x0, z0 to x1, z1. @typedef {[number, number, number, number]} Rect */

export const AIR = "minecraft:air";

/** The columns that are in a shape, as few boxes. @param {(x: number, z: number) => boolean} has @param {number} x0 @param {number} z0 @param {number} x1 @param {number} z1 */
export function rects(has, x0, z0, x1, z1) {
  /** @type {Rect[]} */
  const done = [];
  /** @type {Map<string, Rect>} */
  let open = new Map();
  for (let z = z0; z <= z1 + 1; z++) {
    /** @type {Map<string, Rect>} */
    const next = new Map();
    for (let x = x0; z <= z1 && x <= x1; x++) {
      if (!has(x, z)) continue;
      const a = x;
      while (x < x1 && has(x + 1, z)) x++;
      const as = a + " " + x;
      const r = open.get(as);
      if (r) r[3] = z;
      open.delete(as);
      next.set(as, r ?? [a, z, x, z]);
    }
    done.push(...open.values());
    open = next;
  }
  return done;
}
/** The same for all of it that's within a square about its middle. @param {(x: number, z: number) => boolean} has @param {number} r */
export const shape = (has, r) => rects(has, -r, -r, r, r);

/** Fills a box over some columns (o: where these are counted from). @param {Dimension} dim @param {{ x: number, z: number }} o @param {Rect} r @param {number} y0 @param {number} y1 @param {string} id @param {any} [opts] */
export function fill(dim, o, r, y0, y1, id, opts) {
  if (y1 < y0) return;
  dim.fillBlocks(new BlockVolume({ x: o.x + r[0], y: y0, z: o.z + r[1] }, { x: o.x + r[2], y: y1, z: o.z + r[3] }), id, opts);
}

/** What a step says that can't go on in this tick. */
export const WAIT = "wait";
/** Does a step; false: it isn't loaded there. @param {() => void} fn @returns {Generator<string | undefined, boolean, void>} */
// eslint-disable-next-line require-yield
export function* sure(fn) {
  try {
    fn();
    return true;
  } catch (err) {
    if (!/unloaded|LocationInUnloaded|UnloadedChunks/i.test(String(err))) U.trouble("the arena", err);
    else return false;
    return true;
  }
}

/** What lists all the arenas there are, of every kind: each of the scripts adds its own. @type {(() => Vector3[])[]} */
export const plots = [];
/** Is there an arena whose middle's nearer than this, along both sides? @param {Vector3} l @param {number} far */
export const tooNear = (l, far) => plots.some((list) => list().some((a) => Math.max(Math.abs(a.x - l.x), Math.abs(a.z - l.z)) < far));

/** The players about a place, the AI ones as well. @param {Dimension} dim @param {Vector3} c @param {number} far @returns {Entity[]} */
export function people(dim, c, far) {
  return [...dim.getPlayers(), ...dim.getEntities({ type: "zt:player" })].filter((p) => U.isValid(p) && U.dist2D(p.location, c) < far);
}

/**
 * The gates in the middle of an arena's four sides: how wide they are (so many blocks to each side of their middle) and how high, which rows of
 * blocks they go through, how many steps there may be outside, and what these are made of (and what closes a gate that water would run in by).
 * @typedef {{ gate: number, door: number, wall: [number, number], steps: number, tread: string, stone: string }} Gates
 */
/** Would water (or lava) that stands higher than the floor run in by the way out of a gate? @param {Dimension} dim @param {Vector3} a @param {number} dx @param {number} dz @param {Gates} g */
function wet(dim, a, dx, dz, g) {
  for (let k = g.wall[1] + 1; k < g.wall[1] + 2 + g.steps; k++) {
    for (const w of [-g.gate - 1, 0, g.gate + 1]) {
      const at = { x: a.x + dx * k + dz * w, y: a.y + 24, z: a.z + dz * k + dx * w };
      const top = dim.getBlockBelow(at, { maxDistance: 26, includePassableBlocks: false, includeLiquidBlocks: true });
      if (top?.isLiquid && top.location.y >= a.y) return true;
    }
  }
  return false;
}
/** Steps from a gate down (or up) to the ground outside; or it's closed. @param {Dimension} dim @param {Vector3} a the arena's middle @param {number} dx @param {number} dz which side @param {Gates} g */
export function steps(dim, a, dx, dz, g) {
  const w = g.gate;
  const [in_, out] = g.wall;
  if (wet(dim, a, dx, dz, g)) {
    /** @type {Rect} */
    const way = [Math.min(dx * in_, dx * out) || -w, Math.min(dz * in_, dz * out) || -w, Math.max(dx * in_, dx * out) || w, Math.max(dz * in_, dz * out) || w];
    fill(dim, a, way, a.y, a.y + g.door - 1, g.stone);
    return;
  }
  let y = a.y - 1;
  for (let k = out + 1; k < out + 1 + g.steps; k++) {
    const x = a.x + dx * k;
    const z = a.z + dz * k;
    const ground = dim.getBlockBelow({ x, y: y + 14, z }, { maxDistance: 40, includePassableBlocks: false, includeLiquidBlocks: true })?.location.y ?? y - 20;
    const to = Math.max(y - 1, Math.min(y + 1, ground));
    /** @type {Rect} */
    const row = dx ? [dx * k, -w, dx * k, w] : [-w, dz * k, w, dz * k];
    fill(dim, a, row, Math.max(ground, to - 12) + 1, to - 1, g.stone);
    fill(dim, a, row, to, to, g.tread);
    fill(dim, a, row, to + 1, to + g.door, AIR);
    if (to === ground && to === y) return;
    y = to;
  }
}

/** The ticking areas that keep some arenas loaded, all of each, whoever's where. */
export class Areas {
  /** @param {string} prefix what they're called @param {number} far how far each reaches from its middle */
  constructor(prefix, far) {
    this.prefix = prefix;
    this.far = far;
    /** Those that are there now. @type {Set<string>} */
    this.held = new Set();
  }
  /** What an arena's is called (without a minus: a command's no place for one in a name). @param {{ x: number, z: number }} a */
  name(a) {
    return `${this.prefix}_${a.x}_${a.z}`.replace(/-/g, "m");
  }
  /** @param {{ x: number, z: number }} a */
  has(a) {
    return this.held.has(this.name(a));
  }
  /** @param {Dimension} dim @param {{ x: number, z: number }} a */
  hold(dim, a) {
    const name = this.name(a);
    if (this.held.has(name)) return;
    this.held.add(name);
    try {
      dim.runCommand(`tickingarea add ${a.x - this.far} 0 ${a.z - this.far} ${a.x + this.far} 0 ${a.z + this.far} ${name}`);
    } catch {
      /* there are ten of them already: whoever's in it keeps most of it loaded */
    }
  }
  /** @param {Dimension} dim @param {{ x: number, z: number }} a */
  release(dim, a) {
    const name = this.name(a);
    this.held.delete(name);
    try {
      dim.runCommand(`tickingarea remove ${name}`);
    } catch {
      /* it wasn't there */
    }
  }
}
