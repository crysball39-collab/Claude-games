// The Osmatron Trials: a pillar of four blocks, the key that wakes it, and the arena that spreads from it.
// From the ground up: Osmatronated Block Base, Osmate Brick, Osmatron Trials Keyhole, Obsidian Brick. Put an
// Osmatron Trial Key (either Magmatizm drops one) into the keyhole, in the Overworld, and a floor runs out from the
// pillar over everything round it; walls higher than a titan rise at its edge, and eight giant pillars about its
// middle; and Osmatron comes down into it (osmatron.js, which breaks those pillars, and has them rise again).
//
// The arena's a list of boxes, worked out once (plan) and laid a few at a time, tick by tick. Each arena is written
// down in the world, with how far it's got: one that was being built as the world was left is begun again (what's
// there already is only laid once more). While it's built, and while he's fought, a ticking area keeps it loaded.
import { BlockVolume, EquipmentSlot, GameMode, system, world } from "@minecraft/server";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Block} Block */
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/**
 * An arena: its middle (y: where the pillar stands, and everybody's feet are); what it's at: "floor" (being built), "call" (it stands, and he's
 * on his way), "fight", or "still"; his entity; which of its giant pillars he's broken; and whether the small one in its middle is gone.
 * @typedef {{ x: number, y: number, z: number, at: string, him?: string, down: number[], bare?: boolean }} Arena
 */
/** Some columns, from x0, z0 to x1, z1. @typedef {[number, number, number, number]} Rect */

export const BASE = "zt:osmatronated_block_base";
export const OSMATE = "zt:osmate_brick";
export const KEYHOLE = "zt:osmatron_trials_keyhole";
export const OBSIDIAN = "zt:obsidian_brick";
export const KEY = "zt:osmatron_trial_key";
export const OSMATRON = "zt:osmatron";
/** The pillar, from the ground up. */
export const PILLAR = [BASE, OSMATE, KEYHOLE, OBSIDIAN];
const NAMES = ["Osmatronated Block Base", "Osmate Brick", "Osmatron Trials Keyhole", "Obsidian Brick"];
const AIR = "minecraft:air";
const OVERWORLD = "minecraft:overworld";
const ARENAS = "zt:osmatron_arenas";

export const CFG = {
  // how long the key turns before the floor starts, how fast that runs out (blocks a tick), and how long the arena stands before he comes
  turning: 34, front: 0.45, waiting: 50,
  // a layer of the walls every so many ticks, at the quickest
  layer: 4,
  // how much of it is laid in a tick, at most: so many steps, and so many milliseconds
  steps: 80, ms: 14,
  // what's asked twice about: somewhere new, everything goes. The second turn has to come within this long
  sure: 300,
  // how near another arena may be, and how near this one's middle a pillar has to be to be its own
  apart: 150, own: 46,
  // how far off its people may be for it to go on, and how far off they're told
  near: 170, told: 200,
};

/** How big it is: out to where its floor goes, and its walls; how high these are; and its giant pillars. */
export const SIZE = { floor: 57.5, wall: 62.5, high: 48, rim: 64, pillars: 8, at: 42, thick: 4.3, tall: 45, gate: 3, door: 9, skirt: 28, steps: 8 };

// =============================================================================
// Its shape
// =============================================================================
const DEG = 180 / Math.PI;
/** How far a column is, sideways, from the nearest of some spokes. @param {number} x @param {number} z @param {number} every degrees @param {number} first */
function offSpoke(x, z, every, first) {
  const a = ((Math.atan2(x, z) * DEG - first) % every) + every * 1.5;
  return Math.abs(Math.hypot(x, z) * Math.sin(((a % every) - every / 2) / DEG));
}
/** Where its giant pillars stand, from its middle. */
export const PILLARS = Array.from({ length: SIZE.pillars }, (_, k) => {
  const a = ((k + 0.5) * 360) / SIZE.pillars / DEG;
  return { x: Math.round(Math.sin(a) * SIZE.at), z: Math.round(Math.cos(a) * SIZE.at) };
});

/** What the floor's made of at a column. @param {number} x @param {number} z */
export function paving(x, z) {
  const r = Math.hypot(x, z);
  if (r < 1.5) return BASE;
  if (r > 52.5) return OBSIDIAN;
  // his six legs, in the middle; rings of light about them; a line of it to each pillar; and a lamp between them
  if (r < 13.5) return r > 3 && offSpoke(x, z, 60, 30) < 0.6 ? BASE : OBSIDIAN;
  if (r < 14.5 || Math.abs(r - 28) < 0.5 || r > 51.5) return BASE;
  if (r < 37 && offSpoke(x, z, 45, 22.5) < 0.55) return BASE;
  const lane = offSpoke(x, z, 45, 0);
  if (Math.abs(r - 40) < 1.3 && lane < 1.3) return BASE;
  if (lane < 2.6) return OBSIDIAN;
  return PILLARS.some((p) => Math.hypot(x - p.x, z - p.z) < 7) ? OBSIDIAN : OSMATE;
}

/** The columns that are in a shape, as few boxes. @param {(x: number, z: number) => boolean} has @param {number} x0 @param {number} z0 @param {number} x1 @param {number} z1 */
function rects(has, x0, z0, x1, z1) {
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
/** @param {(x: number, z: number) => boolean} has @param {number} r */
const shape = (has, r) => rects(has, -r, -r, r, r);
/** @param {number} r */
const disc = (r) => shape((x, z) => Math.hypot(x, z) < r, Math.ceil(r));

/**
 * All of it: the floor's tiles, the nearest first; the walls, from the ground up, a layer at a time: [from how high, to how high, what of, over
 * which columns]; what a giant pillar's made of; and the floor in as few boxes as will do.
 * @type {{ tiles: [number, number, number][], walls: [number, number, string, Rect[]][], pillar: [number, number, string, Rect[]][], inside: Rect[] } | undefined}
 */
let made;
export function plan() {
  if (made) return made;
  /** @type {[number, number, number][]} */
  const tiles = [];
  for (let x = -64; x < 64; x += 4) {
    for (let z = -64; z < 64; z += 4) {
      const near = Math.hypot(Math.max(0, x, -x - 3), Math.max(0, z, -z - 3));
      if (near < SIZE.wall) tiles.push([x, z, near]);
    }
  }
  tiles.sort((a, b) => a[2] - b[2]);
  // ---- the walls: courses of dark red brick between bands of obsidian and light, four gates through them, and ribs down the inside
  const ring = (/** @type {number} */ x, /** @type {number} */ z) => Math.hypot(x, z) >= SIZE.floor && Math.hypot(x, z) < SIZE.wall;
  const R = 63;
  const whole = shape(ring, R);
  const gated = shape((x, z) => ring(x, z) && Math.min(Math.abs(x), Math.abs(z)) > SIZE.gate, R);
  const posts = shape((x, z) => ring(x, z) && Math.min(Math.abs(x), Math.abs(z)) === SIZE.gate + 1, R);
  const lintels = shape((x, z) => ring(x, z) && Math.min(Math.abs(x), Math.abs(z)) <= SIZE.gate + 1, R);
  const ribs = shape((x, z) => Math.hypot(x, z) >= 54.5 && Math.hypot(x, z) < SIZE.floor && offSpoke(x, z, 22.5, 11.25) < 1.7, R);
  const teeth = shape((x, z) => ring(x, z) && Math.hypot(x, z) >= 60 && Math.floor((Math.atan2(x, z) * DEG + 180) / 3.75) % 2 === 0, R);
  /** @type {[number, number, string, Rect[]][]} */
  const walls = [
    [0, 1, OBSIDIAN, gated], [0, 1, OBSIDIAN, ribs], [2, 2, BASE, gated], [2, 5, OBSIDIAN, ribs], [3, 5, OSMATE, gated], [6, 8, OSMATE, gated], [6, 14, OBSIDIAN, ribs],
    [0, 9, BASE, posts], [9, 11, OSMATE, whole], [9, 9, BASE, lintels], [12, 14, OSMATE, whole], [15, 15, OBSIDIAN, whole], [15, 24, OBSIDIAN, ribs], [16, 16, BASE, whole],
    [17, 17, OBSIDIAN, whole], [18, 21, OSMATE, whole], [22, 25, OSMATE, whole], [25, 34, OBSIDIAN, ribs], [26, 29, OSMATE, whole], [30, 30, OBSIDIAN, whole], [31, 31, BASE, whole],
    [32, 32, OBSIDIAN, whole], [33, 36, OSMATE, whole], [35, 44, OBSIDIAN, ribs], [37, 40, OSMATE, whole], [41, 44, OSMATE, whole], [45, 47, OBSIDIAN, whole], [48, 50, OBSIDIAN, teeth],
  ];
  // ---- and claws along the top of them, bending in over the arena, their points alight
  for (let h = 48; h < SIZE.rim; h++) {
    const t = (h - 48) / (SIZE.rim - 49);
    const thick = t < 0.35 ? 1 : 0;
    /** @type {Rect[]} */
    const at = [];
    for (let k = 0; k < 16; k++) {
      const a = (11.25 + 22.5 * k) / DEG;
      const r = 59 - 11 * t * t;
      const x = Math.round(Math.sin(a) * r);
      const z = Math.round(Math.cos(a) * r);
      at.push([x - thick, z - thick, x + (t < 0.8 ? 1 : 0), z + (t < 0.8 ? 1 : 0)]);
    }
    walls.push([h, h, t > 0.85 ? BASE : OBSIDIAN, at]);
  }
  // ---- one of the giant pillars, about its own middle
  const wide = disc(5.6);
  const shaft = disc(SIZE.thick);
  const rib = shape((x, z) => Math.max(Math.abs(x), Math.abs(z)) === 5 && Math.min(Math.abs(x), Math.abs(z)) < 2, 5);
  /** @type {[number, number, string, Rect[]][]} */
  const pillar = [[0, 1, OBSIDIAN, wide], [2, 2, BASE, wide]];
  for (let h = 3; h < 38; h += 5) {
    const lit = h === 13 || h === 28;
    if (lit) pillar.push([h, h, OBSIDIAN, shaft], [h + 1, h + 1, BASE, shaft], [h + 2, h + 2, OBSIDIAN, shaft], [h + 3, h + 4, OSMATE, shaft]);
    else pillar.push([h, h + 4, OSMATE, shaft]);
    pillar.push([h, h + 4, OBSIDIAN, rib]);
  }
  pillar.push([38, 39, OBSIDIAN, wide], [40, 40, BASE, shaft], [41, 42, OBSIDIAN, disc(2.9)], [43, SIZE.tall - 1, BASE, disc(1.2)]);
  made = { tiles, walls, pillar, inside: disc(SIZE.floor) };
  return made;
}

// =============================================================================
// The arenas there are
// =============================================================================
/** @type {Arena[] | undefined} */
let known;
/** @returns {Arena[]} */
export function arenas() {
  if (known) return known;
  /** @type {Arena[]} */
  let list = [];
  try {
    list = JSON.parse(String(world.getDynamicProperty(ARENAS) ?? "[]"));
  } catch {
    /* none, then */
  }
  known = list;
  return list;
}
function save() {
  try {
    world.setDynamicProperty(ARENAS, JSON.stringify(arenas()));
  } catch (err) {
    U.trouble("the arenas", err);
  }
}
/** Forget what's been read (for tests: as after a reload). */
export function reread() {
  known = undefined;
  works.clear();
  held.clear();
  seen.clear();
  waiting.clear();
  missed.clear();
  falls.length = 0;
}
/** The middle of its floor. @param {Arena} a */
export const middle = (a) => ({ x: a.x + 0.5, y: a.y, z: a.z + 0.5 });
/** How far somebody is from an arena's middle. @param {Arena} a @param {Vector3} l */
export const fromMiddle = (a, l) => U.dist2D(l, middle(a));
/** The arena somebody's in. @param {Dimension} dim @param {Vector3} l @param {number} [far] */
export function arenaAt(dim, l, far = SIZE.wall) {
  if (dim.id !== OVERWORLD) return undefined;
  return arenas().find((a) => fromMiddle(a, l) < far && l.y > a.y - 6 && l.y < a.y + SIZE.rim + 40);
}
/** The giant pillars of an arena that stand: which, and where the middle of each is. @param {Arena} a */
export function standing(a) {
  return PILLARS.map((p, i) => ({ i, x: a.x + p.x + 0.5, z: a.z + p.z + 0.5 })).filter((p) => !a.down.includes(p.i));
}

// =============================================================================
// Laying it
// =============================================================================
const KEEP = { blockFilter: { excludeTypes: PILLAR } };
const ONLY = { blockFilter: { includeTypes: PILLAR } };
/** @param {Dimension} dim @param {{ x: number, z: number }} o @param {Rect} r @param {number} y0 @param {number} y1 @param {string} id @param {any} [opts] */
function fill(dim, o, r, y0, y1, id, opts) {
  if (y1 < y0) return;
  dim.fillBlocks(new BlockVolume({ x: o.x + r[0], y: y0, z: o.z + r[1] }, { x: o.x + r[2], y: y1, z: o.z + r[3] }), id, opts);
}

/** One of the floor's tiles: what's over it goes, it's laid, and under the walls it reaches down to the ground. @param {Dimension} dim @param {Arena} a @param {number[]} tile */
function lay(dim, a, [tx, tz]) {
  const last = dim.heightRange.max - 1;
  let top = -Infinity;
  let low = Infinity;
  let edge = false;
  for (let k = 0; k < 16; k++) {
    const dx = k >> 2;
    const dz = k & 3;
    const r = Math.hypot(tx + dx, tz + dz);
    if (r >= SIZE.wall) continue;
    const x = a.x + tx + dx;
    const z = a.z + tz + dz;
    top = Math.max(top, dim.getTopmostBlock({ x, z })?.location.y ?? -Infinity);
    // (every other column will do for how deep the ground is)
    if (r < 56 || (dx + dz) % 2) continue;
    edge = true;
    const under = dim.getBlockBelow({ x, y: a.y - 1, z }, { maxDistance: SIZE.skirt, includePassableBlocks: false, includeLiquidBlocks: false });
    low = Math.min(low, under ? under.location.y + 1 : a.y - 1 - SIZE.skirt);
  }
  const within = (/** @type {(r: number, x: number, z: number) => boolean} */ is) => rects((x, z) => {
    const r = Math.hypot(x, z);
    return r < SIZE.wall && is(r, x, z);
  }, tx, tz, tx + 3, tz + 3);
  if (top >= a.y) for (const r of within(() => true)) fill(dim, a, r, a.y, Math.min(last, top + 1), AIR, KEEP);
  for (const id of [OSMATE, OBSIDIAN, BASE]) for (const r of within((_, x, z) => paving(x, z) === id)) fill(dim, a, r, a.y - 1, a.y - 1, id);
  if (edge) for (const r of within((r) => r >= 56.5)) fill(dim, a, r, Math.max(dim.heightRange.min, low), a.y - 2, OBSIDIAN);
}

/** Would water (or lava) that stands higher than the floor run in by the way out of a gate? @param {Dimension} dim @param {Arena} a @param {number} dx @param {number} dz */
function wet(dim, a, dx, dz) {
  for (let k = 63; k < 64 + SIZE.steps; k++) {
    for (const w of [-SIZE.gate - 1, 0, SIZE.gate + 1]) {
      const at = { x: a.x + dx * k + dz * w, y: a.y + 24, z: a.z + dz * k + dx * w };
      const top = dim.getBlockBelow(at, { maxDistance: 26, includePassableBlocks: false, includeLiquidBlocks: true });
      if (top?.isLiquid && top.location.y >= a.y) return true;
    }
  }
  return false;
}
/** Steps from a gate down (or up) to the ground outside; or it's closed. @param {Dimension} dim @param {Arena} a @param {number} dx @param {number} dz */
function steps(dim, a, dx, dz) {
  if (wet(dim, a, dx, dz)) {
    const g = SIZE.gate;
    /** @type {Rect} */
    const way = [Math.min(dx * 57, dx * 62) || -g, Math.min(dz * 57, dz * 62) || -g, Math.max(dx * 57, dx * 62) || g, Math.max(dz * 57, dz * 62) || g];
    fill(dim, a, way, a.y, a.y + SIZE.door - 1, OBSIDIAN);
    return;
  }
  let y = a.y - 1;
  for (let k = 63; k < 63 + SIZE.steps; k++) {
    const x = a.x + dx * k;
    const z = a.z + dz * k;
    const ground = dim.getBlockBelow({ x, y: y + 14, z }, { maxDistance: 40, includePassableBlocks: false, includeLiquidBlocks: true })?.location.y ?? y - 20;
    const to = Math.max(y - 1, Math.min(y + 1, ground));
    const w = SIZE.gate;
    /** @type {Rect} */
    const row = dx ? [dx * k, -w, dx * k, w] : [-w, dz * k, w, dz * k];
    fill(dim, a, row, Math.max(ground, to - 12) + 1, to - 1, OBSIDIAN);
    fill(dim, a, row, to, to, OSMATE);
    fill(dim, a, row, to + 1, to + SIZE.door, AIR);
    if (to === ground && to === y) return;
    y = to;
  }
}

const WAIT = "wait";
/** Everything there is to do, step by step (a step that comes on something that isn't loaded is tried again). @param {Dimension} dim @param {Arena} a @param {Work} w @returns {Generator<string | undefined, void, void>} */
function* building(dim, a, w) {
  const { tiles, walls, pillar, inside } = plan();
  while (w.t < CFG.turning) yield WAIT;
  for (const tile of tiles) {
    w.reach = tile[2];
    while (tile[2] > (w.t - CFG.turning) * CFG.front) yield WAIT;
    while (!(yield* sure(() => lay(dim, a, tile)))) yield WAIT;
    yield;
  }
  w.reach = SIZE.wall;
  // what's run in or fallen in since
  for (const r of inside) {
    while (!(yield* sure(() => fill(dim, a, r, a.y, a.y + 7, AIR, KEEP)))) yield WAIT;
    yield;
  }
  let next = w.t;
  let from = -1;
  for (const [y0, y1, id, over] of [...walls, ...pillar.flatMap((l) => PILLARS.map((p) => /** @type {[number, number, string, Rect[]]} */ (
    [l[0], l[1], l[2], l[3].map((r) => [r[0] + p.x, r[1] + p.z, r[2] + p.x, r[3] + p.z])])))].sort((p, q) => p[0] - q[0])) {
    if (y0 !== from) {
      from = y0;
      w.high = y0;
      while (w.t < next) yield WAIT;
      next = w.t + CFG.layer * (y1 - y0 > 1 ? 1.5 : 1);
    }
    for (const r of over) {
      while (!(yield* sure(() => fill(dim, a, r, a.y + y0, a.y + y1, id)))) yield WAIT;
      yield;
    }
  }
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    while (!(yield* sure(() => steps(dim, a, dx, dz)))) yield WAIT;
    yield;
  }
}
/** Does a step; false: it isn't loaded there. @param {() => void} fn @returns {Generator<string | undefined, boolean, void>} */
// eslint-disable-next-line require-yield
function* sure(fn) {
  try {
    fn();
    return true;
  } catch (err) {
    if (!/unloaded|LocationInUnloaded|UnloadedChunks/i.test(String(err))) U.trouble("the arena", err);
    else return false;
    return true;
  }
}

/**
 * An arena being built, or brought back: how long that's gone on, how far out the floor's got, how high the walls are, and whoever was out in
 * the open where it's coming (the floor takes those along who are lower down than it).
 * @typedef {{ a: Arena, t: number, reach: number, high: number, go: Generator<string | undefined, void, void> | undefined, open: Set<string> }} Work
 */
/** @type {Map<Arena, Work>} */
const works = new Map();
/** Ticking areas that are there now. @type {Set<string>} */
const held = new Set();
/** For tests. */
export const states = () => ({ works, held, falls, asked });

/** @param {Dimension} dim @param {Arena} a */
function begin(dim, a) {
  /** @type {Work} */
  const w = { a, t: 0, reach: 0, high: -1, go: undefined, open: new Set() };
  w.go = building(dim, a, w);
  works.set(a, w);
  seen.add(a);
  hold(dim, a);
  for (const p of people(dim, a, SIZE.wall + 10)) {
    p.addEffect("slow_falling", 300, { amplifier: 0, showParticles: false });
    try {
      if ((dim.getTopmostBlock({ x: p.location.x, z: p.location.z })?.location.y ?? 999) < p.location.y + 0.5) w.open.add(p.id);
    } catch {
      /* not loaded */
    }
  }
}
/** The players about it, the AI ones as well. @param {Dimension} dim @param {Arena} a @param {number} far @returns {Entity[]} */
function people(dim, a, far) {
  return [...dim.getPlayers(), ...dim.getEntities({ type: "zt:player" })].filter((p) => U.isValid(p) && fromMiddle(a, p.location) < far);
}

/** What its ticking area's called (without a minus: a command's no place for one in a name). @param {{ x: number, z: number }} a */
export const areaName = (a) => `zt_osmatron_${a.x}_${a.z}`.replace(/-/g, "m");
/** The arenas that have been looked after since the world was opened. @type {Set<Arena>} */
const seen = new Set();
/** Keeps it loaded, all of it, whoever's where. @param {Dimension} dim @param {Arena} a */
function hold(dim, a) {
  const name = areaName(a);
  if (held.has(name)) return;
  held.add(name);
  const far = 62 + SIZE.steps;
  try {
    dim.runCommand(`tickingarea add ${a.x - far} 0 ${a.z - far} ${a.x + far} 0 ${a.z + far} ${name}`);
  } catch {
    /* there are ten of them already: whoever's in it keeps most of it loaded */
  }
}
/** @param {Dimension} dim @param {Arena} a */
function release(dim, a) {
  const name = areaName(a);
  held.delete(name);
  try {
    dim.runCommand(`tickingarea remove ${name}`);
  } catch {
    /* it wasn't there */
  }
}

/** A tick of an arena that's being built. @param {Dimension} dim @param {Work} w */
function work(dim, w) {
  const { a } = w;
  const c = middle(a);
  w.t++;
  if (w.go) {
    const t0 = Date.now();
    for (let n = 0; n < CFG.steps && Date.now() - t0 < CFG.ms; n++) {
      const step = w.go.next();
      if (step.done) {
        w.go = undefined;
        w.t = 0;
        a.at = "call";
        a.down = [];
        save();
        break;
      }
      if (step.value === WAIT) break;
    }
    show(dim, w);
    return;
  }
  // it stands: he's on his way
  if (w.t === 6) {
    U.sound(dim, "zt.osmatron.far", c, 4, 0.7);
    U.tell(dim, c, CFG.told, "§4§lSomething is coming down...");
  }
  if (w.t >= 6 && w.t % 8 === 0) {
    U.quake(dim, c, 90, 0.25 + 0.5 * (w.t / CFG.waiting), 0.6);
    U.particle(dim, "zt:target_ring", { x: c.x, y: c.y + 0.1, z: c.z }, { radius: 16 });
  }
  if (w.t < CFG.waiting) return;
  works.delete(a);
  try {
    a.him = dim.spawnEntity(OSMATRON, c).id;
    a.at = "fight";
  } catch (err) {
    U.trouble("Osmatron's arrival", err);
    a.at = "still";
  }
  save();
}

/** What's seen, heard and felt of it as it spreads and rises. @param {Dimension} dim @param {Work} w */
function show(dim, w) {
  const { a, t } = w;
  const c = middle(a);
  if (t < CFG.turning) {
    if (t % 5 === 0) {
      U.particle(dim, "zt:osma_pulse", { x: c.x, y: c.y + 2.5, z: c.z }, { size: 1 + t / 14 });
      U.sound(dim, "zt.osmatron.hum", c, 1.2, 0.6 + t / 50);
    }
    return;
  }
  if (t === CFG.turning) U.sound(dim, "zt.osmatron.open", c, 4, 0.8);
  const all = people(dim, a, SIZE.wall + 40);
  if (w.high < 0) {
    if (t % 2 === 0) U.particle(dim, "zt:osma_front", { x: c.x, y: c.y + 0.3, z: c.z }, { radius: Math.max(1.5, w.reach) });
    if (t % 6 === 0) {
      U.quake(dim, c, w.reach + 30, 0.7, 0.4);
      for (const p of all) {
        // (it's heard where it's nearest to them)
        const off = Math.max(0.01, fromMiddle(a, p.location));
        const k = Math.min(1, w.reach / off);
        U.sound(dim, "zt.osmatron.spread", { x: c.x + (p.location.x - c.x) * k, y: a.y, z: c.z + (p.location.z - c.z) * k }, 2, U.rand(0.7, 1));
      }
    }
    // the floor picks up whoever stood in the open lower down than it
    for (const p of all) {
      const l = p.location;
      if (w.open.has(p.id) && l.y < a.y - 0.4 && l.y > a.y - 40 && fromMiddle(a, l) < w.reach - 1.5) p.teleport({ x: l.x, y: a.y + 0.1, z: l.z });
    }
    return;
  }
  if (t % 5 === 0) {
    U.quake(dim, c, 90, 0.9, 0.5);
    for (const p of PILLARS) if (U.chance(0.5)) U.particle(dim, "zt:osma_rubble", { x: c.x + p.x, y: a.y + Math.min(w.high, SIZE.tall), z: c.z + p.z }, { wide: 4 });
    for (const p of all) U.particle(dim, "zt:osma_rubble", { ...outward(a, p.location, 58), y: a.y + w.high }, { wide: 5 });
  }
  if (t % 12 === 0) for (const p of all) U.sound(dim, "zt.osmatron.rise", outward(a, p.location, 56), 2.5, U.rand(0.7, 0.9));
  // and nobody's walled in
  for (const p of all) clear(a, p, w.high);
}
/** The place on the ring this far out that's nearest to somebody. @param {Arena} a @param {Vector3} l @param {number} r */
function outward(a, l, r) {
  const c = middle(a);
  const off = Math.max(0.01, U.dist2D(c, l));
  return { x: c.x + ((l.x - c.x) / off) * r, y: a.y, z: c.z + ((l.z - c.z) / off) * r };
}
/** Whoever stands where a wall or a pillar comes up is moved out of the way. @param {Arena} a @param {Entity} p @param {number} high */
function clear(a, p, high) {
  const l = p.location;
  if (l.y < a.y - 1.5 || l.y > a.y + high + 6) return;
  const r = fromMiddle(a, l);
  let to;
  if (r > 53.8 && r < SIZE.wall + 1.2) {
    // (whoever stands in a gate may go on standing there)
    const c = middle(a);
    if (r > SIZE.floor && Math.min(Math.abs(l.x - c.x), Math.abs(l.z - c.z)) < SIZE.gate + 0.2 && l.y < a.y + SIZE.door - 2) return;
    to = outward(a, l, r > 60 ? SIZE.wall + 2.5 : 52);
  } else {
    const at = PILLARS.map((q) => ({ x: a.x + q.x + 0.5, z: a.z + q.z + 0.5 })).find((q) => Math.hypot(q.x - l.x, q.z - l.z) < 6.6);
    if (!at) return;
    const c = middle(a);
    const k = 1 - 7.6 / SIZE.at;
    to = { x: c.x + (at.x - c.x) * k, y: a.y, z: c.z + (at.z - c.z) * k };
  }
  p.teleport({ x: to.x, y: Math.max(l.y, a.y + 0.1), z: to.z });
}

// =============================================================================
// Its giant pillars, in the fight
// =============================================================================
/** Pillars going down, or coming up again. @type {{ a: Arena, i: number, up: boolean, t: number, k: number }[]} */
const falls = [];
/** He's run into one: it comes down, all but its foot. @param {Arena} a @param {number} i */
export function breakPillar(a, i) {
  if (a.down.includes(i)) return;
  a.down.push(i);
  save();
  for (let n = falls.length - 1; n >= 0; n--) if (falls[n].a === a && falls[n].i === i) falls.splice(n, 1);
  falls.push({ a, i, up: false, t: 0, k: 0 });
}
/** Those that are down rise again. @param {Arena} a */
export function raisePillars(a) {
  const down = a.down;
  a.down = [];
  save();
  for (const i of down) falls.push({ a, i, up: true, t: 0, k: 0 });
  return down.length;
}
/** @param {Dimension} dim @param {typeof falls[number]} f @returns {boolean} there's more to do */
function pillarTick(dim, f) {
  const { a } = f;
  const p = PILLARS[f.i];
  const o = { x: a.x + p.x, z: a.z + p.z };
  const c = { x: o.x + 0.5, y: a.y, z: o.z + 0.5 };
  if (f.up) {
    const { pillar } = plan();
    if (f.t++ % 2) return true;
    const y0 = pillar[f.k][0];
    for (const e of people(dim, a, SIZE.wall)) clear(a, e, y0);
    while (f.k < pillar.length && pillar[f.k][0] === y0) {
      const [lo, hi, id, over] = pillar[f.k++];
      for (const r of over) fill(dim, o, r, a.y + lo, a.y + hi, id);
    }
    U.particle(dim, "zt:osma_rubble", { ...c, y: a.y + y0 }, { wide: 5 });
    if (f.t % 6 === 1) U.sound(dim, "zt.osmatron.rise", c, 2.5, 0.9);
    return f.k < pillar.length;
  }
  // from where he struck it upwards, and a cloud of dust with it
  if (f.t++ % 2) return true;
  const y0 = 3 + f.k * 7;
  fill(dim, o, [-6, -6, 6, 6], a.y + y0, Math.min(a.y + SIZE.tall, a.y + y0 + 6), AIR, ONLY);
  U.particle(dim, "zt:osma_rubble", { ...c, y: a.y + y0 + 3 }, { wide: 5 });
  U.particle(dim, "zt:shockwave_dust", { ...c, y: a.y + 0.2 }, { radius: 6 + f.k });
  if (f.k % 2 === 0) U.sound(dim, "zt.osmatron.crumble", { ...c, y: a.y + 4 }, 4, U.rand(0.6, 0.8));
  f.k++;
  return 3 + f.k * 7 < SIZE.tall;
}

// =============================================================================
// The pillar of four, and its key
// =============================================================================
/** @param {Player} p @param {string} text */
const say = (p, text) => U.actionbar(p, "§4§lOsmatron Trials §r§8» " + text);
/** The pillar's order, for whoever's got it wrong. */
const ORDER = "§7From the ground up: " + NAMES.map((n) => `§f${n}`).join("§7, ") + "§7.";

/** Where the foot of a pillar is that a block's in, if it's a whole one. @param {Dimension} dim @param {Vector3} l @param {string} id @returns {Vector3 | undefined} */
export function pillarAt(dim, l, id) {
  const y = l.y - PILLAR.indexOf(id);
  try {
    if (PILLAR.every((b, k) => dim.getBlock({ x: l.x, y: y + k, z: l.z })?.typeId === b)) return { x: l.x, y, z: l.z };
  } catch {
    /* the edge of the world, or of what's loaded */
  }
  return undefined;
}
/** @param {Dimension} dim @param {Vector3} l the pillar's foot */
const about = (dim, l) => U.particle(dim, "zt:osma_pulse", { x: l.x + 0.5, y: l.y + 2.5, z: l.z + 0.5 }, { size: 1 });

/** Somebody's placed one of the four: is that a whole pillar? @param {Block} block @param {Player} p */
export function onPlaced(block, p) {
  const id = block.typeId;
  if (!PILLAR.includes(id)) return;
  const dim = block.dimension;
  const foot = pillarAt(dim, block.location, id);
  if (!foot) return;
  about(dim, foot);
  U.sound(dim, "zt.osmatron.hum", foot, 1.5, 0.8);
  say(p, dim.id === OVERWORLD ? "§7The pillar hums. Put an §4Osmatron Trial Key§7 into its keyhole" : "§7It only wakes in the Overworld");
}

/** Who's been asked whether they're sure, about which pillar, and when. @type {Map<string, { of: string, t: number }>} */
const asked = new Map();
/** @type {Map<string, number>} */
const tapped = new Map();

/** Why it can't be here (or undefined), and the arena that stands here already. @param {Dimension} dim @param {Vector3} foot @returns {{ no?: string, own?: Arena }} */
export function mayBegin(dim, foot) {
  if (dim.id !== OVERWORLD) return { no: "§7It only wakes in the Overworld" };
  if (world.getDifficulty() === "Peaceful") return { no: "§7Osmatron doesn't come: it's too peaceful here" };
  const own = arenas().find((a) => fromMiddle(a, foot) < CFG.own && Math.abs(a.y - foot.y) < 2);
  if (own) return own.at === "still" ? { own } : { no: "§7The Trials are under way already" };
  if (arenas().some((a) => fromMiddle(a, foot) < CFG.apart)) return { no: "§7There's an arena of his too near this place" };
  if (foot.y - 1 - SIZE.skirt < dim.heightRange.min || foot.y + SIZE.rim >= dim.heightRange.max) return { no: "§7His arena doesn't fit in here: try nearer sea level" };
  const top = dim.getTopmostBlock({ x: foot.x, z: foot.z })?.location.y ?? foot.y;
  if (top > foot.y + PILLAR.length) return { no: "§7The pillar has to stand under the open sky" };
  return {};
}

/** A keyhole's been tapped. @param {Player} p @param {Block} block */
export function onKeyhole(p, block) {
  // (one press may come more than once)
  const now = system.currentTick;
  if (now - (tapped.get(p.id) ?? -99) < 8) return;
  tapped.set(p.id, now);
  const dim = block.dimension;
  const foot = pillarAt(dim, block.location, KEYHOLE);
  const eq = p.getComponent("minecraft:equippable");
  const held_ = eq?.getEquipment(EquipmentSlot.Mainhand);
  if (!foot) {
    say(p, "§7This pillar isn't right");
    p.sendMessage("§4§lOsmatron Trials§r§7: this keyhole has to be part of a pillar. " + ORDER);
    return;
  }
  if (held_?.typeId !== KEY) {
    say(p, "§7It takes an §4Osmatron Trial Key§7. Magmatizm has one, and Soul Magmatizm");
    U.sound(dim, "zt.osmatron.locked", block.location, 1, 0.8);
    return;
  }
  const { no, own } = mayBegin(dim, foot);
  if (no) {
    say(p, no);
    U.sound(dim, "zt.osmatron.locked", block.location, 1, 0.8);
    return;
  }
  const of = `${foot.x} ${foot.y} ${foot.z}`;
  const before = asked.get(p.id);
  if (!own && (before?.of !== of || now - before.t > CFG.sure)) {
    asked.set(p.id, { of, t: now });
    U.sound(dim, "zt.osmatron.locked", block.location, 1, 1.3);
    say(p, "§c§lAre you sure? §r§7Turn the key again");
    p.sendMessage(`§4§lOsmatron Trials§r§7: his arena is §c125 blocks wide§7. Everything within §c${Math.floor(SIZE.wall)} blocks§7 of this pillar will be flattened: houses, chests, hills and all. §fTurn the key again if you're sure.`);
    return;
  }
  asked.delete(p.id);
  if (p.getGameMode() !== GameMode.Creative && eq && held_) {
    if (held_.amount > 1) {
      held_.amount--;
      eq.setEquipment(EquipmentSlot.Mainhand, held_);
    } else eq.setEquipment(EquipmentSlot.Mainhand, undefined);
  }
  turn(dim, foot, own);
}
/** The key's in, and it turns. @param {Dimension} dim @param {Vector3} foot @param {Arena} [own] */
export function turn(dim, foot, own) {
  const lock = { x: foot.x, y: foot.y + 2, z: foot.z };
  try {
    const b = dim.getBlock(lock);
    b?.setPermutation(b.permutation.withState(/** @type {any} */ ("zt:key"), 1));
  } catch {
    /* it's only how it looks */
  }
  U.sound(dim, "zt.osmatron.key", lock, 2, 0.8);
  /** @type {Arena} */
  const a = own ?? { x: foot.x, y: foot.y, z: foot.z, at: "floor", down: [] };
  a.at = "floor";
  a.him = undefined;
  if (!own) arenas().push(a);
  // (one that isn't in the middle of its arena is used up: there's one in the middle, or will be)
  else if (foot.x !== a.x || foot.z !== a.z) for (let k = 0; k < PILLAR.length; k++) dim.setBlockType({ x: foot.x, y: foot.y + k, z: foot.z }, AIR);
  save();
  U.tell(dim, middle(a), CFG.told, "§4§lThe Osmatron Trials begin! §r§7The ground is moving...");
  begin(dim, a);
  return a;
}

/** He's come down on it: the pillar's gone. @param {Arena} a */
export function landed(a) {
  const dim = world.getDimension("overworld");
  a.bare = true;
  save();
  try {
    for (let k = 0; k < PILLAR.length; k++) dim.setBlockType({ x: a.x, y: a.y + k, z: a.z }, AIR);
  } catch {
    /* not loaded */
  }
}
/** He's dead (or gone): the arena stays, and in a while so does a pillar in its middle again. @param {Arena} a */
export function over(a) {
  a.at = "still";
  a.him = undefined;
  save();
  // (what's left of him is gone by then)
  waiting.set(a, system.currentTick + 420);
}
/** Arenas whose pillar stands up again, and when. @type {Map<Arena, number>} */
const waiting = new Map();
/** @param {Dimension} dim @param {Arena} a */
function restore(dim, a) {
  for (let k = 0; k < PILLAR.length; k++) dim.setBlockType({ x: a.x, y: a.y + k, z: a.z }, PILLAR[k]);
  a.bare = undefined;
  save();
  about(dim, a);
  U.sound(dim, "zt.osmatron.hum", a, 3, 0.7);
  U.tell(dim, middle(a), 80, "§7The pillar stands again: another §4Osmatron Trial Key§7 would call another Osmatron.");
}

// =============================================================================
/** How long he's not been found though he should be there. @type {Map<Arena, number>} */
const missed = new Map();
/** Every second: goes on with what was left off, looks whether he's still there, and lets go of what nobody's near. @param {Dimension} dim @param {Arena} a */
function keep(dim, a) {
  const c = middle(a);
  // (one that was kept loaded as the world was left still is, needed or not)
  if (!seen.has(a)) {
    seen.add(a);
    release(dim, a);
  }
  const near = people(dim, a, CFG.near).length > 0;
  if (!near) {
    if (!works.has(a) && held.has(areaName(a))) release(dim, a);
    return;
  }
  if (a.at === "still") {
    // (the world was left before its pillar stood again)
    if (a.bare && !waiting.has(a)) waiting.set(a, system.currentTick + 60);
    if (held.has(areaName(a)) && !waiting.has(a) && !falls.some((f) => f.a === a)) release(dim, a);
    return;
  }
  hold(dim, a);
  if (works.has(a)) return;
  if (a.at === "floor") {
    begin(dim, a);
    return;
  }
  if (a.at === "call") {
    works.set(a, { a, t: 0, reach: SIZE.wall, high: SIZE.high, go: undefined, open: new Set() });
    return;
  }
  const him = a.him ? world.getEntity(a.him) : undefined;
  if (U.isValid(him)) {
    missed.delete(a);
    return;
  }
  // (his part of the arena may not be loaded yet)
  let there;
  try {
    there = dim.getBlock(c) ? dim.getEntities({ type: OSMATRON, location: c, maxDistance: 120 })[0] : undefined;
  } catch {
    return;
  }
  if (there) {
    a.him = there.id;
    save();
    return;
  }
  const n = (missed.get(a) ?? 0) + 1;
  missed.set(a, n);
  if (n < 12) return;
  missed.delete(a);
  over(a);
}

/** Whoever has the key in hand is told what it's for. @type {Set<string>} */
const holding = new Set();
/** @param {number} tick */
export function osmatronTrialsTick(tick) {
  if (tick % 10 === 4) {
    for (const p of world.getAllPlayers()) {
      const has = p.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId === KEY;
      if (has && !holding.has(p.id)) say(p, "§7Put it into the keyhole of a pillar of his, in the Overworld");
      if (has) holding.add(p.id);
      else holding.delete(p.id);
    }
  }
  const list = arenas();
  if (!list.length) return;
  const dim = world.getDimension("overworld");
  for (const w of [...works.values()]) {
    try {
      work(dim, w);
    } catch (err) {
      U.trouble("the arena", err);
    }
  }
  for (let n = falls.length - 1; n >= 0; n--) {
    let more = false;
    try {
      more = pillarTick(dim, falls[n]);
    } catch {
      /* it isn't loaded: it stays as it is */
    }
    if (!more) falls.splice(n, 1);
  }
  for (const [a, at] of waiting) {
    if (tick < at) continue;
    waiting.delete(a);
    try {
      if (a.at === "still") restore(dim, a);
    } catch {
      waiting.set(a, tick + 100);
    }
  }
  if (tick % 20 === 9) for (const a of [...list]) keep(dim, a);
}
/** @param {string} id */
export function forget(id) {
  asked.delete(id);
  tapped.delete(id);
  holding.delete(id);
}

system.beforeEvents.startup.subscribe((ev) => {
  /** @template T @param {(e: T) => void} fn @returns {(e: T) => void} */
  const safe = (fn) => (e) => {
    try {
      fn(e);
    } catch (err) {
      U.trouble("the Osmatron Trials", err);
    }
  };
  ev.blockComponentRegistry.registerCustomComponent("zt:osmatron_keyhole", {
    onPlayerInteract: safe((e) => void (e.player && onKeyhole(e.player, e.block))),
    // (a whole pillar can be told from one that isn't)
    onTick: safe((e) => {
      const foot = pillarAt(e.block.dimension, e.block.location, KEYHOLE);
      if (foot && e.block.dimension.getPlayers({ location: foot, maxDistance: 24 }).length) about(e.block.dimension, foot);
    }),
  });
});
