// Nuclear bunkers. Bunker Metal, Bunker Tiling and shut Blast Doors, plain or Reinforced, are a
// bunker's shell; radiation gets through everything else (stone, glass, a wooden door, an open
// Blast Door). So a place is sheltered only if nothing but shell closes it in. That's worked out
// by spreading out from someone's head through every block that isn't shell: when there's nowhere
// left to go, the room is sealed; when it gets outside, the room leaks, and the way it got out
// tells where the hole is.
//
// A sealed room soaks up most of the radiation (three levels: High becomes None, DANGER Medium);
// one sealed by Reinforced blocks alone, all of it. No nuke turns the shell to ash, and what's
// inside a sealed room is spared (nukes.js asks here for the rooms in each chunk it burns).
//
// It takes some working out, so it's done in the background, a little at a time, and what was
// found is kept until something near it changes.
import { BlockVolume, system, world } from "@minecraft/server";

/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/**
 * What was found round a place.
 * @typedef {object} Room
 * @property {string} dim
 * @property {"sealed" | "leaking" | "outside"} is
 * @property {boolean} strong sealed by Reinforced blocks alone
 * @property {Vector3 | undefined} hole where it leaks
 * @property {number} at the tick it was worked out
 * @property {boolean} stale something round it has changed since
 * @property {Vector3} from the block it was worked out from
 * @property {number} cells how many blocks of room it has
 * @property {{ x: number, y: number, z: number, w: number, h: number, d: number }} box what holds them all
 * @property {Uint8Array | undefined} mask which blocks of the box are in it: x + w * (z + d * y)
 */

export const METAL = "zt:bunker_metal";
export const TILING = "zt:bunker_tiling";
export const DOOR = "zt:blast_door";
export const STRONG_METAL = "zt:reinforced_bunker_metal";
export const STRONG_TILING = "zt:reinforced_bunker_tiling";
export const STRONG_DOOR = "zt:reinforced_blast_door";
const PLAIN = [METAL, TILING];
const STRONG = [STRONG_METAL, STRONG_TILING];
export const DOORS = [DOOR, STRONG_DOOR];
/** Everything a bunker's shell is made of. */
export const SHELL = [...PLAIN, ...STRONG, ...DOORS];
const IS_SHELL = new Set(SHELL);

export const CFG = {
  /** Levels of radiation a sealed room soaks up: one of plain blocks, one of Reinforced. */
  soak: 3,
  soakStrong: 5,
  /** The most room a bunker may have, in blocks. */
  cells: 20000,
  /** Ticks what's known of a sealed room stands (longer the bigger it is); of one that leaks. */
  fresh: 100,
  leaky: 40,
};

/** How far it looks from where it starts: blocks each way, and up and down. */
const R = 60;
const V = 28;
const W = 2 * R + 1;
const H = 2 * V + 1;
const LAYER = W * W;
const N = LAYER * H;
const START = R + W * (R + W * V);
/** East, west, south, north, up, down. */
const STEP = [1, -1, W, -W, LAYER, -LAYER];
const LINES = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]];

// what's known of a block: nothing yet; the edge of what it looks at; shell; been there
const UNREAD = 1;
const EDGE = 2;
const SHUT = 4;
const SHUT_STRONG = 8;
const SEEN = 16;
/** @type {Uint8Array | undefined} */
let blank;
function template() {
  if (blank) return blank;
  blank = new Uint8Array(N).fill(EDGE);
  for (let y = 1; y < H - 1; y++) for (let z = 1; z < W - 1; z++) blank.fill(UNREAD, 1 + W * (z + W * y), W - 1 + W * (z + W * y));
  return blank;
}

/**
 * How many ways from a block, straight up, down and to each side, come to a piece of shell. From
 * inside a sealed room all six do; from outside, few (it stops counting once three don't).
 * @param {Dimension} dim @param {number} x @param {number} y @param {number} z
 */
function walled(dim, x, y, z) {
  const r = dim.heightRange;
  let hits = 0;
  let missed = 0;
  for (const [dx, dy, dz] of LINES) {
    const to = dy ? Math.max(r.min, Math.min(r.max - 1, y + dy * V)) : y;
    let hit = false;
    if (y >= r.min && y < r.max) {
      hit = dim.containsBlock(new BlockVolume({ x, y, z }, { x: x + dx * R, y: to, z: z + dz * R }), { includeTypes: SHELL }, true);
    }
    if (hit) hits++;
    else if (++missed >= 3) break;
  }
  return hits;
}

/** Spreads out from a block. (Its notes are kept between runs, so one works on one room at a time.) */
class Seeker {
  constructor() {
    /** @type {Uint8Array | undefined} */
    this.notes = undefined;
    /** which way it came to each block */
    this.came = new Uint8Array(0);
    /** @type {number[]} */
    this.queue = [];
    this.ox = 0;
    this.oy = 0;
    this.oz = 0;
    /** what it found last @type {Room | undefined} */
    this.last = undefined;
  }

  /** Did it pass through a block, the last time it looked (this tick)? @param {string} dimId @param {Vector3} c */
  saw(dimId, c) {
    const x = c.x - this.ox;
    const y = c.y - this.oy;
    const z = c.z - this.oz;
    if (!this.notes || this.last?.dim !== dimId || this.last.at !== system.currentTick) return false;
    return x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z < W && (this.notes[x + W * (z + W * y)] & SEEN) !== 0;
  }

  /** Reads the 16 x 16 x 16 blocks round block `n`: which are shell. @param {Dimension} dim @param {number} n */
  read(dim, n) {
    const notes = /** @type {Uint8Array} */ (this.notes);
    const lo = { x: ((this.ox + (n % W)) >> 4) << 4, y: ((this.oy + Math.floor(n / LAYER)) >> 4) << 4, z: ((this.oz + (Math.floor(n / W) % W)) >> 4) << 4 };
    const r = dim.heightRange;
    // (all it looks at but the edge)
    const x0 = Math.max(lo.x, this.ox + 1);
    const x1 = Math.min(lo.x + 15, this.ox + W - 2);
    const y0 = Math.max(lo.y, this.oy + 1);
    const y1 = Math.min(lo.y + 15, this.oy + H - 2);
    const z0 = Math.max(lo.z, this.oz + 1);
    const z1 = Math.min(lo.z + 15, this.oz + W - 2);
    for (let y = y0; y <= y1; y++) {
      // (above and below the world there's a way out)
      const what = y < r.min || y >= r.max ? EDGE : 0;
      for (let z = z0; z <= z1; z++) {
        const row = W * (z - this.oz + W * (y - this.oy)) - this.ox;
        notes.fill(what, row + x0, row + x1 + 1);
      }
    }
    if (y1 < r.min || y0 >= r.max) return;
    const vol = new BlockVolume({ x: x0, y: Math.max(y0, r.min), z: z0 }, { x: x1, y: Math.min(y1, r.max - 1), z: z1 });
    if (!dim.containsBlock(vol, { includeTypes: SHELL }, true)) return;
    const index = (/** @type {Vector3} */ l) => l.x - this.ox + W * (l.z - this.oz + W * (l.y - this.oy));
    for (const l of dim.getBlocks(vol, { includeTypes: PLAIN }, true).getBlockLocationIterator()) notes[index(l)] = SHUT;
    for (const l of dim.getBlocks(vol, { includeTypes: STRONG }, true).getBlockLocationIterator()) notes[index(l)] = SHUT_STRONG;
    for (const l of dim.getBlocks(vol, { includeTypes: DOORS }, true).getBlockLocationIterator()) {
      const b = dim.getBlock(l);
      if (b && shut(b)) notes[index(l)] = b.typeId === STRONG_DOOR ? SHUT_STRONG : SHUT;
    }
  }

  /**
   * @param {Dimension} dim @param {Vector3} cell @param {boolean} [strongOnly] count only Reinforced blocks as shell
   * @returns {Generator<void, Room, void>}
   */
  *run(dim, cell, strongOnly = false) {
    /** @type {Room} */
    const room = { dim: dim.id, is: "outside", strong: false, hole: undefined, at: system.currentTick, stale: false, from: { ...cell }, cells: 0,
      box: { ...cell, w: 1, h: 1, d: 1 }, mask: undefined };
    if (walled(dim, cell.x, cell.y, cell.z) < 4) return room;
    this.last = undefined;
    if (!this.notes) {
      this.notes = new Uint8Array(N);
      this.came = new Uint8Array(N);
    }
    const notes = this.notes;
    const came = this.came;
    notes.set(template());
    this.ox = cell.x - R;
    this.oy = cell.y - V;
    this.oz = cell.z - R;
    const queue = this.queue;
    queue.length = 0;
    queue.push(START);
    this.read(dim, START);
    notes[START] |= SEEN;
    let plain = false;
    let out = -1;
    let head = 0;
    spread: while (head < queue.length) {
      const c = queue[head++];
      // (now and then, a look round: is this still inside?)
      if (head % 32 === 0) {
        const y = Math.floor(c / LAYER);
        if (walled(dim, this.ox + (c % W), this.oy + y, this.oz + (Math.floor(c / W) % W)) < 4) {
          out = c;
          break;
        }
        yield;
      }
      for (let k = 0; k < 6; k++) {
        const n = c + STEP[k];
        let what = notes[n];
        if (what === UNREAD) {
          this.read(dim, n);
          what = notes[n];
        }
        if (what & SEEN) continue;
        if (what & SHUT_STRONG) continue;
        if (what & SHUT) {
          plain = true;
          if (!strongOnly) continue;
        }
        if (what & EDGE || queue.length >= CFG.cells) {
          out = c;
          break spread;
        }
        notes[n] = what | SEEN;
        came[n] = k;
        queue.push(n);
      }
    }
    room.at = system.currentTick;
    room.cells = queue.length;
    if (out >= 0) {
      room.is = "leaking";
      room.hole = this.hole(out);
      if (!strongOnly) this.last = room;
      return room;
    }
    room.is = "sealed";
    room.strong = !plain;
    this.map(room);
    // (some of its shell isn't Reinforced: is what is enough on its own?)
    if (plain && !strongOnly) room.strong = (yield* this.run(dim, cell, true)).is === "sealed";
    return room;
  }

  /** Where it got out: the tightest place on its way (the one nearest outside, if there are several). @param {number} out */
  hole(out) {
    const notes = /** @type {Uint8Array} */ (this.notes);
    let best = -1;
    let tightest = 0;
    let beside = -1;
    for (let c = out; ; c -= STEP[this.came[c]]) {
      let tight = 0;
      let touching = false;
      for (let k = 0; k < 6; k += 2) {
        const a = (notes[c + STEP[k]] & (SHUT | SHUT_STRONG)) !== 0;
        const b = (notes[c + STEP[k + 1]] & (SHUT | SHUT_STRONG)) !== 0;
        if (a && b) tight++;
        touching ||= a || b;
      }
      if (tight > tightest) {
        tightest = tight;
        best = c;
      }
      if (touching && beside < 0) beside = c;
      if (c === START) break;
    }
    const c = best >= 0 ? best : beside >= 0 ? beside : out;
    return { x: this.ox + (c % W), y: this.oy + Math.floor(c / LAYER), z: this.oz + (Math.floor(c / W) % W) };
  }

  /** Notes which blocks a sealed room is made up of. @param {Room} room */
  map(room) {
    let x0 = W;
    let y0 = H;
    let z0 = W;
    let x1 = 0;
    let y1 = 0;
    let z1 = 0;
    for (const c of this.queue) {
      const x = c % W;
      const z = Math.floor(c / W) % W;
      const y = Math.floor(c / LAYER);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const w = x1 - x0 + 1;
    const d = z1 - z0 + 1;
    const h = y1 - y0 + 1;
    const mask = new Uint8Array(w * d * h);
    for (const c of this.queue) mask[(c % W) - x0 + w * ((Math.floor(c / W) % W) - z0 + d * (Math.floor(c / LAYER) - y0))] = 1;
    room.mask = mask;
    room.box = { x: this.ox + x0, y: this.oy + y0, z: this.oz + z0, w, h, d };
  }
}

/** One works in the background, a little each tick; the other gives an answer at once. */
const background = new Seeker();
const urgent = new Seeker();

// =============================================================================================
// What's known
// =============================================================================================
/** The sealed rooms found, the last used first. @type {Room[]} */
let rooms = [];
/** Places that aren't in one. "dim|x,y,z" -> what was found there. @type {Map<string, Room>} */
const open = new Map();

/** A Blast Door that's shut? @param {import("@minecraft/server").Block} b */
function shut(b) {
  try {
    return b.permutation.getState(/** @type {any} */ ("zt:open")) !== 1;
  } catch {
    return true;
  }
}
const WAY = { north: { x: 0, z: -1 }, south: { x: 0, z: 1 }, east: { x: 1, z: 0 }, west: { x: -1, z: 0 } };

/**
 * The block a head is in. (Beside a shut Blast Door it can be in the door's own block: the door
 * stands at the back of it, so what's in front of the door is the room it's in.)
 * @param {Dimension} dim @param {Vector3} loc @returns {Vector3 | undefined}
 */
function cellOf(dim, loc) {
  const at = { x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) };
  let b;
  try {
    b = dim.getBlock(at);
  } catch {
    return undefined;
  }
  if (!b) return undefined;
  if (!IS_SHELL.has(b.typeId)) return at;
  if (!DOORS.includes(b.typeId)) return undefined;
  if (!shut(b)) return at;
  let way;
  try {
    way = WAY[/** @type {keyof typeof WAY} */ (b.permutation.getState(/** @type {any} */ ("minecraft:cardinal_direction")))];
  } catch {
    way = undefined;
  }
  return way ? { x: at.x + way.x, y: at.y, z: at.z + way.z } : undefined;
}

/** Is a block in a sealed room? @param {Room} room @param {Vector3} c */
function within(room, c) {
  const b = room.box;
  const x = c.x - b.x;
  const y = c.y - b.y;
  const z = c.z - b.z;
  if (x < 0 || y < 0 || z < 0 || x >= b.w || y >= b.h || z >= b.d) return false;
  return !!room.mask && room.mask[x + b.w * (z + b.d * y)] === 1;
}
/** Is something (a cloud of radiation) in the room itself? @param {Room} room @param {{x: number, y: number, z: number}} loc */
export function holds(room, loc) {
  return within(room, { x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) });
}

/** @param {string} dimId @param {Vector3} cell */
function find(dimId, cell) {
  const i = rooms.findIndex((r) => r.dim === dimId && within(r, cell));
  if (i < 0) return undefined;
  const room = rooms[i];
  if (i > 0) {
    rooms.splice(i, 1);
    rooms.unshift(room);
  }
  return room;
}
/** @param {string} dimId @param {Vector3} c */
const keyOf = (dimId, c) => `${dimId}|${c.x},${c.y},${c.z}`;

/** Keeps what was found (and forgets what was known of the same place). @param {Room} room */
function keep(room) {
  rooms = rooms.filter((r) => r.dim !== room.dim || !(within(r, room.from) || (room.is === "sealed" && within(room, r.from))));
  if (room.is === "sealed") {
    rooms.unshift(room);
    if (rooms.length > 12) rooms.pop();
    open.delete(keyOf(room.dim, room.from));
    return;
  }
  if (open.size > 64) open.clear();
  open.set(keyOf(room.dim, room.from), room);
}

/** @type {{ dim: string, cell: Vector3, key: string }[]} */
const asked = [];
let working = false;
/** Has a place looked at, in the background. @param {string} dimId @param {Vector3} cell */
function ask(dimId, cell) {
  const key = keyOf(dimId, cell);
  if (asked.length >= 24 || asked.some((a) => a.key === key)) return;
  asked.push({ dim: dimId, cell, key });
  if (working) return;
  working = true;
  system.runJob(work());
}
function* work() {
  try {
    while (asked.length) {
      const a = asked[0];
      try {
        keep(yield* background.run(world.getDimension(a.dim), a.cell));
      } catch {
        /* it went out of reach while it was being looked at: it'll be asked again */
      }
      asked.shift();
      yield;
    }
  } finally {
    working = false;
  }
}

/** The sealed room a block is known to be in (looked at again now and then). @param {string} dimId @param {Vector3} cell */
function sealed(dimId, cell) {
  const room = find(dimId, cell);
  if (room && (room.stale || system.currentTick - room.at >= CFG.fresh + room.cells / 20)) ask(dimId, cell);
  return room;
}
/** The sealed room a head is in, if one's known there. @param {Dimension} dim @param {Vector3} head @returns {Room | undefined} */
export function known(dim, head) {
  const cell = rooms.length ? cellOf(dim, head) : undefined;
  return cell && sealed(dim.id, cell);
}
/**
 * What's known of the place round a head: the sealed room it's in, a leak, or open ground. Not
 * known yet, it's found out, and nothing is returned till then.
 * @param {Dimension} dim @param {Vector3} head @returns {Room | undefined}
 */
export function at(dim, head) {
  const cell = cellOf(dim, head);
  if (!cell) return undefined;
  const room = sealed(dim.id, cell);
  if (room) return room;
  const there = open.get(keyOf(dim.id, cell));
  if (!there || system.currentTick - there.at >= CFG.leaky) ask(dim.id, cell);
  return there;
}

/** The sealed room a head is in, found out at once. @param {Dimension} dim @param {Vector3} head @returns {Room | undefined} */
export function sealedNow(dim, head) {
  const cell = cellOf(dim, head);
  if (!cell) return undefined;
  const known = find(dim.id, cell);
  if (known && !known.stale) return known;
  const room = look(dim, cell);
  return room?.is === "sealed" ? room : undefined;
}
/** @param {Dimension} dim @param {Vector3} cell */
function look(dim, cell) {
  // (everything in a leaky room is in the same boat)
  if (urgent.last && urgent.saw(dim.id, cell)) return urgent.last;
  try {
    const g = urgent.run(dim, cell);
    let r = g.next();
    while (!r.done) r = g.next();
    keep(r.value);
    return r.value;
  } catch {
    return undefined;
  }
}

/** Levels of radiation a place keeps out. @param {Room | undefined} room */
export function soak(room) {
  return room?.is === "sealed" ? (room.strong ? CFG.soakStrong : CFG.soak) : 0;
}

/** A block changed: rooms it's in, or at the edge of, are looked at again. @param {string} dimId @param {Vector3} at */
export function changed(dimId, at) {
  open.clear();
  for (const r of rooms) {
    const b = r.box;
    if (r.dim === dimId && at.x >= b.x - 1 && at.y >= b.y - 1 && at.z >= b.z - 1 && at.x <= b.x + b.w && at.y <= b.y + b.h && at.z <= b.z + b.d) r.stale = true;
  }
}

// =============================================================================================
// For the nukes: what to spare in a chunk
// =============================================================================================
/**
 * The insides of the sealed rooms in a chunk, for each of its columns that has some: the spans
 * of height they take up. Undefined if there are none.
 * @param {Dimension} dim @param {number} x0 @param {number} z0 the chunk's corner @param {number} y0 @param {number} y1
 * @returns {Map<number, number[][]> | undefined} x + 16 * z (in the chunk) -> [from, to] spans
 */
export function interiors(dim, x0, z0, y0, y1) {
  const r = dim.heightRange;
  const vol = new BlockVolume({ x: x0, y: Math.max(r.min, y0), z: z0 }, { x: x0 + 15, y: Math.min(r.max - 1, y1), z: z0 + 15 });
  if (!dim.containsBlock(vol, { includeTypes: SHELL }, true)) return undefined;
  // under every ceiling there's a room, if there is one: look there
  /** @type {Set<Room>} */
  const found = new Set();
  /** @type {string[]} */
  const not = [];
  const shell = [...dim.getBlocks(vol, { includeTypes: SHELL }, true).getBlockLocationIterator()];
  const taken = new Set(shell.map((l) => keyOf("", l)));
  for (const l of shell) {
    const under = { x: l.x, y: l.y - 1, z: l.z };
    if (under.y < r.min || taken.has(keyOf("", under))) continue;
    const known = find(dim.id, under);
    if (known && !known.stale) {
      found.add(known);
      continue;
    }
    // (one look outside is enough for the blocks near it)
    if (not.includes(`${l.x >> 2},${l.y},${l.z >> 2}`)) continue;
    const room = look(dim, under);
    if (room?.is === "sealed") found.add(room);
    else not.push(`${l.x >> 2},${l.y},${l.z >> 2}`);
  }
  if (!found.size) return undefined;
  /** @type {Map<number, number[][]>} */
  const spans = new Map();
  for (const room of found) {
    const b = room.box;
    const mask = /** @type {Uint8Array} */ (room.mask);
    for (let x = Math.max(b.x, x0); x < Math.min(b.x + b.w, x0 + 16); x++) {
      for (let z = Math.max(b.z, z0); z < Math.min(b.z + b.d, z0 + 16); z++) {
        const key = x - x0 + 16 * (z - z0);
        const list = spans.get(key) ?? [];
        let from = -1;
        for (let y = 0; y <= b.h; y++) {
          const inside = y < b.h && mask[x - b.x + b.w * (z - b.z + b.d * y)] === 1;
          if (inside && from < 0) from = y;
          else if (!inside && from >= 0) {
            list.push([b.y + from, b.y + y - 1]);
            from = -1;
          }
        }
        if (list.length) spans.set(key, list.sort((p, q) => p[0] - q[0]));
      }
    }
  }
  return spans;
}

/** Forgets everything (for tests). */
export function reset() {
  rooms = [];
  open.clear();
  asked.length = 0;
}
