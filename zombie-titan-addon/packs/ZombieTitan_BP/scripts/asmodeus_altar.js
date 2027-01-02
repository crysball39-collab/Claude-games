// Asmodeus's altar, the key that wakes it, his announcement, his theme, and the arena that spreads out from it.
// The altar: a pillar of five, obsidian but for the third block from the ground, which is an Asmodeus Keyhole; and a block away from each of
// its four sides a post: three obsidian with a diamond block on top. (Posts at its four corners will do as well.) Put an Asmodeus Key into the
// keyhole (Osmatron drops both), in the Overworld: he's announced, with his face on everybody's screen and a yell; then his theme begins, and
// his arena runs out from the altar, square, with a burning star in its middle, sixteen pillars, and walls with green fire along the top. When it
// stands he comes out of the star, and the altar's used up; once he's beaten it stands there again (asmodeus.js is the fight).
//
// As with Osmatron's (osmatron_trials.js), the arena's a list of boxes, laid a few at a time; each is written down in the world, with how far it's
// got, and begun again if the world was left meanwhile.
import { EquipmentSlot, GameMode, system, world } from "@minecraft/server";
import { AIR, Areas, WAIT, fill, people as peopleAbout, plots, rects, shape, steps, sure, tooNear } from "./arena.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Block} Block */
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("./arena.js").Rect} Rect */
/**
 * An arena: its middle (y: where the altar stands, and everybody's feet are); what it's at: "herald" (he's being announced), "floor" (it's being
 * built), "call" (it stands, and he's on his way), "fight", or "still"; his entity; whether the altar's posts stand at its corners; and which of
 * the altar's blocks were used up as he came (they stand there again when he's beaten).
 * @typedef {{ x: number, y: number, z: number, at: string, him?: string, corners?: boolean, used?: number[] }} Arena
 */

export const KEYHOLE = "zt:asmodeus_keyhole";
export const KEY = "zt:asmodeus_key";
export const TILE = "zt:demonstone_tile";
export const BRICK = "zt:demonstone_brick";
export const CRYSTAL = "zt:demon_crystal";
export const FIRE = "zt:hellfire";
export const ASMODEUS = "zt:asmodeus";
export const THEME = "zt.music.asmodeus";
const OBSIDIAN = "minecraft:obsidian";
const DIAMOND = "minecraft:diamond_block";
const OVERWORLD = "minecraft:overworld";
const ARENAS = "zt:asmodeus_arenas";

/** The altar's pillar and one of its posts, from the ground up; and where the posts stand (a block between them and the pillar). */
export const COLUMN = [OBSIDIAN, OBSIDIAN, KEYHOLE, OBSIDIAN, OBSIDIAN];
export const POST = [OBSIDIAN, OBSIDIAN, OBSIDIAN, DIAMOND];
export const SIDES = [[0, -2], [2, 0], [0, 2], [-2, 0]];
export const CORNERS = [[2, -2], [2, 2], [-2, 2], [-2, -2]];
const WAYS = { sides: ["north", "east", "south", "west"], corners: ["north-east", "south-east", "south-west", "north-west"] };
const NTH = ["1st", "2nd", "3rd", "4th", "5th"];
const CALLED = { [OBSIDIAN]: "obsidian", [DIAMOND]: "a diamond block", [KEYHOLE]: "the Asmodeus Keyhole" };

export const CFG = {
  // the key's in: when his face and the yell come, and when his theme starts and the arena with it
  turning: 26, theme: 112,
  // how fast the floor runs out (blocks a tick), and how long the arena stands before he comes
  front: 0.6, waiting: 70,
  // a layer of the walls every so many ticks, at the quickest
  layer: 4,
  // how much of it is laid in a tick, at most: so many steps, and so many milliseconds
  steps: 80, ms: 14,
  // what's asked twice about: somewhere new, everything goes. The second turn has to come within this long
  sure: 300,
  // how near another arena may be, along one side or the other
  apart: 142,
  // how far off its people may be for it to go on, how far off they're told; and how far off his theme's still heard, and starts
  near: 170, told: 200, fades: 135, hears: 96,
};

/**
 * How big it is: out to which row its floor goes, and its walls; how high these are; its pillars: where (counted from its middle, along each
 * side), how thick (so many blocks about their own middle) and how high; and its gates, as Osmatron's.
 */
export const SIZE = { floor: 58, wall: 62, high: 40, rim: 64, rows: [-45, -22, 0, 22, 45], thick: 2, tall: 44, gate: 3, door: 9, skirt: 28, steps: 8, star: 26 };

// =============================================================================
// Its shape
// =============================================================================
/** How far out a column is, by rows. @param {number} x @param {number} z */
const row = (x, z) => Math.max(Math.abs(x), Math.abs(z));
/** Where its pillars stand: along the edge of a grid of five by five. */
export const PILLARS = SIZE.rows.flatMap((x) => SIZE.rows.map((z) => ({ x, z }))).filter((p) => row(p.x, p.z) === 45);

/** The five points of a star, and its lines from each to the one after next: how far a place is from the nearest of them, for a star that's 1 across. */
const POINTS = [0, 1, 2, 3, 4].map((k) => [Math.sin((k * 144 * Math.PI) / 180), -Math.cos((k * 144 * Math.PI) / 180)]);
/** @param {number} x @param {number} z */
function offStar(x, z) {
  let least = Infinity;
  for (let k = 0; k < 5; k++) {
    const [ax, az] = POINTS[k];
    const [bx, bz] = POINTS[(k + 1) % 5];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    least = Math.min(least, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
  }
  return least;
}

/** What the floor's made of at a column. @param {number} x @param {number} z */
export function paving(x, z) {
  const r = Math.hypot(x, z);
  const S = SIZE.star;
  if (r < S + 0.8) return r > S - 0.8 || offStar(x / S, z / S) * S < 0.8 ? CRYSTAL : BRICK;
  if (row(x, z) > 55) return BRICK;
  if (PILLARS.some((p) => row(x - p.x, z - p.z) < 4)) return BRICK;
  // a way from the star to each gate, and lights all over
  const side = Math.min(Math.abs(x), Math.abs(z));
  if (side < 4) return side === 0 && row(x, z) % 4 === 0 ? CRYSTAL : side === 3 ? BRICK : TILE;
  return x % 11 === 0 && z % 11 === 0 ? CRYSTAL : TILE;
}

/** How high the altar stands over a column: that much of it is left alone while the arena's laid. @param {number} x @param {number} z @param {boolean} [corners] */
function altarOver(x, z, corners) {
  if (!x && !z) return COLUMN.length;
  return (corners ? CORNERS : SIDES).some(([a, b]) => a === x && b === z) ? POST.length : 0;
}

/**
 * All of it: the floor's tiles, the nearest first; the walls and the pillars, from the ground up, a layer at a time: [from how high, to how high,
 * what of, over which columns].
 * @type {{ tiles: [number, number, number][], walls: [number, number, string, Rect[]][] } | undefined}
 */
let made;
export function plan() {
  if (made) return made;
  /** @type {[number, number, number][]} */
  const tiles = [];
  for (let x = -64; x < 64; x += 4) for (let z = -64; z < 64; z += 4) tiles.push([x, z, Math.hypot(Math.max(0, x, -x - 3), Math.max(0, z, -z - 3))]);
  tiles.sort((a, b) => a[2] - b[2]);
  // ---- the walls: courses of brick between bands of crystal, a gate in the middle of each, and ribs down the inside
  const { floor, wall, gate, door, high } = SIZE;
  const along = (/** @type {number} */ x, /** @type {number} */ z) => Math.min(Math.abs(x), Math.abs(z));
  const ring = (/** @type {number} */ x, /** @type {number} */ z) => row(x, z) > floor && row(x, z) <= wall;
  const R = wall + 1;
  const whole = shape(ring, R);
  const gated = shape((x, z) => ring(x, z) && along(x, z) > gate, R);
  const posts = shape((x, z) => ring(x, z) && along(x, z) === gate + 1, R);
  const lintels = shape((x, z) => ring(x, z) && along(x, z) <= gate + 1, R);
  const ribs = shape((x, z) => row(x, z) > floor - 2 && row(x, z) <= floor && Math.abs((along(x, z) % 11) - 5) < 2 && along(x, z) < 55, R);
  const lit = shape((x, z) => row(x, z) === floor - 1 && along(x, z) % 11 === 5 && along(x, z) < 55, R);
  const teeth = shape((x, z) => (row(x, z) === floor + 1 || row(x, z) === wall) && Math.floor((along(x, z) + 1) / 3) % 2 === 0, R);
  const flames = shape((x, z) => row(x, z) > floor + 1 && row(x, z) < wall, R);
  /** @type {[number, number, string, Rect[]][]} */
  const walls = [[0, 2, BRICK, gated], [3, 3, CRYSTAL, gated], [4, door - 1, BRICK, gated], [0, door, CRYSTAL, posts], [door, door + 2, BRICK, whole], [door, door, CRYSTAL, lintels]];
  for (let h = door + 3; h < high; h += 4) {
    walls.push([h, h + 3, BRICK, whole]);
    if (h % 12 === 0) walls.push([h + 1, h + 1, CRYSTAL, whole]);
  }
  for (let h = 0; h < high - 2; h += 6) walls.push([h, h + 5, BRICK, ribs], [h + 3, h + 4, CRYSTAL, lit]);
  walls.push([high, high + 1, BRICK, teeth], [high, high, FIRE, flames]);
  // ---- his star over each of the gates
  const star = rects((u, h) => Math.hypot(u, h) < 9.6 && (Math.hypot(u, h) > 8.5 || offStar(u / 9, h / 9) * 9 < 0.62), -10, -10, 10, 10);
  for (const [u0, h0, u1, h1] of star) {
    const at = floor + 1;
    walls.push([24 - h1, 24 - h0, CRYSTAL, [[u0, -at, u1, -at], [u0, at, u1, at], [-at, u0, -at, u1], [at, u0, at, u1]]]);
  }
  // ---- the pillars
  const T = SIZE.thick;
  const about = (/** @type {number} */ t) => PILLARS.map((p) => /** @type {Rect} */ ([p.x - t, p.z - t, p.x + t, p.z + t]));
  walls.push([0, 1, BRICK, about(T + 1)]);
  for (let h = 2; h < SIZE.tall; h += 7) {
    const top = Math.min(SIZE.tall - 1, h + 6);
    walls.push([h, top, BRICK, about(T)]);
    if (h > 2) walls.push([h, h, CRYSTAL, about(T)]);
  }
  walls.push([SIZE.tall - 1, SIZE.tall - 1, BRICK, about(T + 1)], [SIZE.tall, SIZE.tall, FIRE, about(T)]);
  walls.sort((p, q) => p[0] - q[0]);
  made = { tiles, walls };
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
plots.push(arenas);
function save() {
  try {
    world.setDynamicProperty(ARENAS, JSON.stringify(arenas()));
  } catch (err) {
    U.trouble("Asmodeus's arenas", err);
  }
}
/** Forget what's been read (for tests: as after a reload). */
export function reread() {
  known = undefined;
  works.clear();
  areas.held.clear();
  seen.clear();
  waiting.clear();
  missed.clear();
  hearing.clear();
}
/** The middle of its floor. @param {Arena} a */
export const middle = (a) => ({ x: a.x + 0.5, y: a.y, z: a.z + 0.5 });
/** How far somebody is from an arena's middle, by rows: up to 59 it's its floor. @param {Arena} a @param {Vector3} l */
export const fromMiddle = (a, l) => row(l.x - a.x - 0.5, l.z - a.z - 0.5);
/** The arena somebody's in. @param {Dimension} dim @param {Vector3} l @param {number} [far] */
export function arenaAt(dim, l, far = SIZE.wall + 0.5) {
  if (dim.id !== OVERWORLD) return undefined;
  return arenas().find((a) => fromMiddle(a, l) < far && l.y > a.y - 6 && l.y < a.y + SIZE.rim + 40);
}

// =============================================================================
// Laying it
// =============================================================================
/** The way out by its gates. @type {import("./arena.js").Gates} */
const GATES = { gate: SIZE.gate, door: SIZE.door, wall: [SIZE.floor + 1, SIZE.wall], steps: SIZE.steps, tread: TILE, stone: BRICK };

/** One of the floor's tiles: what's over it goes (but for the altar), it's laid, and under the walls it reaches down to the ground. @param {Dimension} dim @param {Arena} a @param {number[]} tile */
function lay(dim, a, [tx, tz]) {
  const last = dim.heightRange.max - 1;
  let top = -Infinity;
  let low = Infinity;
  let edge = false;
  for (let k = 0; k < 16; k++) {
    const dx = tx + (k >> 2);
    const dz = tz + (k & 3);
    const out = row(dx, dz);
    if (out > SIZE.wall) continue;
    const x = a.x + dx;
    const z = a.z + dz;
    top = Math.max(top, dim.getTopmostBlock({ x, z })?.location.y ?? -Infinity);
    // (every other column will do for how deep the ground is)
    if (out < SIZE.floor - 1 || (dx + dz) % 2) continue;
    edge = true;
    const under = dim.getBlockBelow({ x, y: a.y - 1, z }, { maxDistance: SIZE.skirt, includePassableBlocks: false, includeLiquidBlocks: false });
    low = Math.min(low, under ? under.location.y + 1 : a.y - 1 - SIZE.skirt);
  }
  const within = (/** @type {(x: number, z: number) => boolean} */ is) => rects((x, z) => row(x, z) <= SIZE.wall && is(x, z), tx, tz, tx + 3, tz + 3);
  if (top >= a.y) {
    for (const r of within((x, z) => !altarOver(x, z, a.corners))) fill(dim, a, r, a.y, Math.min(last, top + 1), AIR);
    for (const r of within((x, z) => altarOver(x, z, a.corners) > 0)) {
      for (let x = r[0]; x <= r[2]; x++) for (let z = r[1]; z <= r[3]; z++) fill(dim, a, [x, z, x, z], a.y + altarOver(x, z, a.corners), Math.min(last, top + 1), AIR);
    }
  }
  for (const id of [TILE, BRICK, CRYSTAL]) for (const r of within((x, z) => paving(x, z) === id)) fill(dim, a, r, a.y - 1, a.y - 1, id);
  if (edge) for (const r of within((x, z) => row(x, z) > SIZE.floor - 2)) fill(dim, a, r, Math.max(dim.heightRange.min, low), a.y - 2, BRICK);
}

/** Everything there is to do, step by step (a step that comes on something that isn't loaded is tried again). @param {Dimension} dim @param {Arena} a @param {Work} w @returns {Generator<string | undefined, void, void>} */
function* building(dim, a, w) {
  const { tiles, walls } = plan();
  for (const tile of tiles) {
    w.reach = tile[2];
    while (tile[2] > w.t * CFG.front) yield WAIT;
    while (!(yield* sure(() => lay(dim, a, tile)))) yield WAIT;
    yield;
  }
  w.reach = SIZE.wall * Math.SQRT2;
  // what's run in or fallen in since
  const F = SIZE.floor;
  for (let z = -F; z <= F; z += 8) {
    for (const r of rects((x, y) => !altarOver(x, y, a.corners), -F, z, F, Math.min(F, z + 7))) {
      while (!(yield* sure(() => fill(dim, a, r, a.y, a.y + 7, AIR)))) yield WAIT;
      yield;
    }
  }
  let next = w.t;
  let from = -1;
  for (const [y0, y1, id, over] of walls) {
    if (y0 !== from) {
      // (a layer that's three high takes as long as three)
      from = y0;
      w.high = y0;
      while (w.t < next) yield WAIT;
      next = w.t + CFG.layer;
    }
    for (const r of over) {
      while (!(yield* sure(() => fill(dim, a, r, a.y + y0, a.y + y1, id)))) yield WAIT;
      yield;
    }
  }
  for (const [dx, dz] of SIDES) {
    while (!(yield* sure(() => steps(dim, a, Math.sign(dx), Math.sign(dz), GATES)))) yield WAIT;
    yield;
  }
}

/**
 * An arena that something's happening to: how long that's gone on, how far out the floor's got, how high the walls are, and whoever was out in the
 * open where it's coming (the floor takes those along who are lower down than it).
 * @typedef {{ a: Arena, t: number, reach: number, high: number, go: Generator<string | undefined, void, void> | undefined, open: Set<string> }} Work
 */
/** @type {Map<Arena, Work>} */
const works = new Map();
const areas = new Areas("zt_asmodeus", SIZE.wall + SIZE.steps);
/** The arenas that have been looked after since the world was opened. @type {Set<Arena>} */
const seen = new Set();
/** Whoever hears his theme now, and since when. @type {Map<string, number>} */
const hearing = new Map();
/** For tests. */
export const states = () => ({ works, areas, asked, hearing, waiting });

/** @param {Dimension} dim @param {Arena} a @param {number} far */
const people = (dim, a, far) => peopleAbout(dim, middle(a), far);

/** @param {Dimension} dim @param {Arena} a */
function begin(dim, a) {
  /** @type {Work} */
  const w = { a, t: 0, reach: 0, high: -1, go: undefined, open: new Set() };
  works.set(a, w);
  seen.add(a);
  areas.hold(dim, a);
  if (a.at === "floor") spread(dim, w);
}
/** The arena starts out from the altar. @param {Dimension} dim @param {Work} w */
function spread(dim, w) {
  const { a } = w;
  w.t = 0;
  w.go = building(dim, a, w);
  if (a.at !== "floor") {
    a.at = "floor";
    save();
  }
  U.sound(dim, "zt.asmodeus.open", middle(a), 4, 0.8);
  U.tell(dim, middle(a), CFG.told, "§6§lAsmodeus §r§7» His arena is spreading. §fGet ready!");
  for (const p of people(dim, a, SIZE.wall * 1.5)) {
    p.addEffect("slow_falling", 300, { amplifier: 0, showParticles: false });
    try {
      if ((dim.getTopmostBlock({ x: p.location.x, z: p.location.z })?.location.y ?? 999) < p.location.y + 0.5) w.open.add(p.id);
    } catch {
      /* not loaded */
    }
  }
}

/** A tick of an arena that something's happening to. @param {Dimension} dim @param {Work} w */
function work(dim, w) {
  const { a } = w;
  const c = middle(a);
  w.t++;
  if (a.at === "herald") {
    herald(dim, a, w.t);
    if (w.t >= CFG.theme) spread(dim, w);
    return;
  }
  burn(dim, a, w);
  if (w.go) {
    const t0 = Date.now();
    for (let n = 0; n < CFG.steps && Date.now() - t0 < CFG.ms; n++) {
      const step = w.go.next();
      if (step.done) {
        w.go = undefined;
        w.t = 0;
        a.at = "call";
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
    U.sound(dim, "zt.asmodeus.far", c, 4, 0.7);
    U.tell(dim, c, CFG.told, "§6§lSomething is climbing out of the fire...");
  }
  if (w.t >= 6 && w.t % 8 === 0) {
    U.quake(dim, c, 90, 0.25 + 0.6 * (w.t / CFG.waiting), 0.6);
    U.particle(dim, "zt:hell_front", { x: c.x, y: c.y + 0.3, z: c.z }, { radius: SIZE.star });
  }
  if (w.t < CFG.waiting) return;
  works.delete(a);
  useUp(dim, a);
  try {
    a.him = dim.spawnEntity(ASMODEUS, c).id;
    a.at = "fight";
  } catch (err) {
    U.trouble("Asmodeus's arrival", err);
    over(a);
  }
  save();
}

/** The key's in: light runs from the posts to the keyhole; then his face, and his name. @param {Dimension} dim @param {Arena} a @param {number} t */
function herald(dim, a, t) {
  const c = middle(a);
  const hole = { x: c.x, y: c.y + 2.5, z: c.z };
  if (t < CFG.turning) {
    if (t % 3 === 1) {
      for (const [dx, dz] of a.corners ? CORNERS : SIDES) {
        const from = { x: c.x + dx, y: c.y + 3.5, z: c.z + dz };
        U.particle(dim, "zt:hell_line", from, { dir: U.norm(U.sub(hole, from)), len: U.len(U.sub(hole, from)) });
      }
    }
    if (t % 6 === 1) {
      U.particle(dim, "zt:hell_pulse", hole, { size: 1 + t / 12 });
      U.sound(dim, "zt.asmodeus.hum", c, 1.2, 0.6 + t / 40);
    }
    return;
  }
  if (t === CFG.turning) for (const p of dim.getPlayers()) if (U.dist2D(p.location, c) < CFG.told) announce(p);
  // (his name and what he is each hit like a blow)
  if (t === CFG.turning + 2 || t === CFG.turning + 28) {
    U.quake(dim, c, CFG.told, 1.4, 0.5);
    U.particle(dim, "zt:hell_pulse", hole, { size: 6 });
    U.particle(dim, "zt:hell_front", { x: c.x, y: c.y + 0.3, z: c.z }, { radius: 5 });
  }
}
/** His face on somebody's screen (ui/hud_screen.json draws it wherever this title's shown), and the yell. @param {Player} p */
export function announce(p) {
  p.onScreenDisplay.setTitle("§6§lASMODEUS", { fadeInDuration: 0, stayDuration: CFG.theme - CFG.turning - 14, fadeOutDuration: 14, subtitle: "§e§lThe Demonic Mastermind!" });
  p.playSound("zt.asmodeus.shout", { volume: 1 });
}

/** The green fire in the middle, as long as it's being built and until he's there. @param {Dimension} dim @param {Arena} a @param {Work} w */
function burn(dim, a, w) {
  const c = middle(a);
  const up = a.at === "call" ? 1 : Math.min(0.7, w.t / 200);
  if (w.t % 4 === 0) U.particle(dim, "zt:hell_column", c, { high: 8 + 40 * up, wide: 1.6 + 5 * up });
  if (w.t % 30 === 1) U.sound(dim, "zt.asmodeus.fire", c, 1 + 2 * up, 0.7);
}

/** What's seen, heard and felt of it as it spreads and rises. @param {Dimension} dim @param {Work} w */
function show(dim, w) {
  const { a, t } = w;
  const c = middle(a);
  const all = people(dim, a, SIZE.wall * 1.5 + 20);
  if (w.high < 0) {
    if (t % 2 === 0) U.particle(dim, "zt:hell_front", { x: c.x, y: c.y + 0.3, z: c.z }, { radius: Math.max(1.5, w.reach) });
    if (t % 6 === 0) {
      U.quake(dim, c, w.reach + 30, 0.7, 0.4);
      for (const p of all) {
        // (it's heard where it's nearest to them)
        const k = Math.min(1, w.reach / Math.max(0.01, U.dist2D(p.location, c)));
        U.sound(dim, "zt.asmodeus.spread", { x: c.x + (p.location.x - c.x) * k, y: a.y, z: c.z + (p.location.z - c.z) * k }, 2, U.rand(0.7, 1));
      }
    }
    // the floor picks up whoever stood in the open lower down than it
    for (const p of all) {
      const l = p.location;
      if (w.open.has(p.id) && fromMiddle(a, l) < SIZE.wall && l.y < a.y - 0.4 && l.y > a.y - 40 && U.dist2D(l, c) < w.reach - 1.5) p.teleport({ x: l.x, y: a.y + 0.1, z: l.z });
    }
    return;
  }
  if (t % 5 === 0) {
    U.quake(dim, c, 90, 0.9, 0.5);
    for (const p of PILLARS) if (U.chance(0.3)) U.particle(dim, "zt:hell_rubble", { x: c.x + p.x, y: a.y + Math.min(w.high, SIZE.tall), z: c.z + p.z }, { wide: 3 });
    for (const p of all) U.particle(dim, "zt:hell_rubble", { ...outward(a, p.location, SIZE.floor), y: a.y + w.high }, { wide: 5 });
  }
  if (t % 12 === 0) for (const p of all) U.sound(dim, "zt.asmodeus.rise", outward(a, p.location, SIZE.floor), 2.5, U.rand(0.7, 0.9));
  // and nobody's walled in
  for (const p of all) clear(a, p, w.high);
}
/** The place on this row that's nearest to somebody. @param {Arena} a @param {Vector3} l @param {number} r */
function outward(a, l, r) {
  const c = middle(a);
  const [x, z] = [l.x - c.x, l.z - c.z];
  const [mx, mz] = [Math.max(-r, Math.min(r, x)), Math.max(-r, Math.min(r, z))];
  return Math.abs(x) >= Math.abs(z) ? { x: c.x + (x < 0 ? -r : r), y: a.y, z: c.z + mz } : { x: c.x + mx, y: a.y, z: c.z + (z < 0 ? -r : r) };
}
/** Whoever stands where a wall or a pillar comes up is moved out of the way. @param {Arena} a @param {Entity} p @param {number} high */
function clear(a, p, high) {
  const l = p.location;
  if (l.y < a.y - 1.5 || l.y > a.y + high + 6) return;
  const c = middle(a);
  const r = fromMiddle(a, l);
  let to;
  if (r > SIZE.floor - 2 && r < SIZE.wall + 1.2) {
    // (whoever stands in a gate may go on standing there)
    if (Math.min(Math.abs(l.x - c.x), Math.abs(l.z - c.z)) < SIZE.gate + 0.2 && l.y < a.y + SIZE.door - 2) return;
    to = outward(a, l, r > 61 ? SIZE.wall + 2.5 : SIZE.floor - 4);
  } else {
    const at = PILLARS.find((q) => row(l.x - c.x - q.x, l.z - c.z - q.z) < SIZE.thick + 2);
    if (!at) return;
    // (towards the middle, past its edge)
    const k = (SIZE.thick + 2.6) / row(at.x, at.z);
    to = { x: c.x + at.x * (1 - k), z: c.z + at.z * (1 - k) };
  }
  p.teleport({ x: to.x, y: Math.max(l.y, a.y + 0.1), z: to.z });
}

// =============================================================================
// The altar, and its key
// =============================================================================
/** @param {Player} p @param {string} text */
const say = (p, text) => U.actionbar(p, "§6§lAsmodeus §r§8» " + text);
/** How it's built, for whoever's got it wrong. */
const HOW = "§7Stack 5 obsidian, with the §6Asmodeus Keyhole§7 as the §f3rd§7 block. Then leave §fone block free§7 on each of its 4 sides, and build a post there: §f3 obsidian with a diamond block on top§7.";

/** Where each block of the altar is, counted from its foot, and what's said of it. @param {boolean} corners */
function blocks(corners) {
  /** @type {{ x: number, y: number, z: number, id: string, of: string }[]} */
  const out = COLUMN.map((id, y) => ({ x: 0, y, z: 0, id, of: "pillar" }));
  (corners ? CORNERS : SIDES).forEach(([x, z], k) => POST.forEach((id, y) => out.push({ x, y, z, id, of: (corners ? WAYS.corners : WAYS.sides)[k] })));
  return out;
}
/**
 * The altar about a keyhole: where its foot is, whether its posts stand at its corners, and which blocks are missing.
 * @param {Dimension} dim @param {Vector3} hole
 */
export function look(dim, hole) {
  const foot = { x: hole.x, y: hole.y - 2, z: hole.z };
  const all = [false, true].map((corners) => ({
    foot, corners, missing: blocks(corners).filter((b) => {
      try {
        return dim.getBlock({ x: foot.x + b.x, y: foot.y + b.y, z: foot.z + b.z })?.typeId !== b.id;
      } catch {
        return true;                                        // (the edge of the world, or of what's loaded)
      }
    }),
  }));
  return all[1].missing.length < all[0].missing.length ? all[1] : all[0];
}
/** What's missing, in words: a line for the pillar, and one for each post. @param {ReturnType<typeof look>["missing"]} missing */
export function lacks(missing) {
  const by = new Map();
  for (const m of missing) by.set(m.of, [...(by.get(m.of) ?? []), m]);
  return [...by].map(([of, list]) => {
    if (of !== "pillar" && list.length === POST.length) return `the whole post to the ${of} (3 obsidian, then a diamond block)`;
    const what = list.map((/** @type {{ y: number, id: string }} */ m) => `${NTH[m.y]} block (${CALLED[m.id]})`).join(", ");
    return of === "pillar" ? `the pillar's ${what}` : `the ${of} post's ${what}`;
  });
}
/** Green flames where blocks are missing, for whoever's building. @param {Player} p @param {ReturnType<typeof look>} l */
function hint(p, l) {
  for (const m of l.missing) {
    try {
      p.spawnParticle("zt:hell_hint", { x: l.foot.x + m.x + 0.5, y: l.foot.y + m.y + 0.5, z: l.foot.z + m.z + 0.5 });
    } catch {
      /* it isn't loaded there */
    }
  }
}
/** @param {Dimension} dim @param {Vector3} foot @param {boolean} [corners] */
function about(dim, foot, corners) {
  U.particle(dim, "zt:hell_pulse", { x: foot.x + 0.5, y: foot.y + 2.5, z: foot.z + 0.5 }, { size: 1 });
  for (const [dx, dz] of corners ? CORNERS : SIDES) U.particle(dim, "zt:hell_pulse", { x: foot.x + dx + 0.5, y: foot.y + 4, z: foot.z + dz + 0.5 }, { size: 0.4 });
}

/** Where a keyhole would be for a block to be part of its altar, counted from that block. */
const HOLES = [...blocks(false), ...blocks(true).slice(COLUMN.length)].map((b) => ({ x: -b.x, y: 2 - b.y, z: -b.z, id: b.id }));
/** Somebody's placed a block: is that part of an altar, and is it a whole one now? @param {Block} block @param {Player} p */
export function onPlaced(block, p) {
  const id = block.typeId;
  if (id !== OBSIDIAN && id !== DIAMOND && id !== KEYHOLE) return;
  const dim = block.dimension;
  const l = block.location;
  let hole;
  for (const h of HOLES) {
    if (h.id !== id) continue;
    const at = { x: l.x + h.x, y: l.y + h.y, z: l.z + h.z };
    try {
      if (dim.getBlock(at)?.typeId === KEYHOLE) hole = at;
    } catch {
      /* not loaded */
    }
    if (hole) break;
  }
  if (!hole) return;
  const it = look(dim, hole);
  if (it.missing.length) {
    hint(p, it);
    say(p, `§f${it.missing.length}§7 more block${it.missing.length === 1 ? "" : "s"}: green flames show where`);
    return;
  }
  about(dim, it.foot, it.corners);
  U.sound(dim, "zt.asmodeus.hum", it.foot, 1.5, 0.8);
  say(p, dim.id === OVERWORLD ? "§7His altar burns. Put an §6Asmodeus Key§7 into its keyhole" : "§7It only wakes in the Overworld");
}

/** Who's been asked whether they're sure, about which altar, and when. @type {Map<string, { of: string, t: number }>} */
const asked = new Map();
/** @type {Map<string, number>} */
const tapped = new Map();

/** Which way it is from one place to another, in words. @param {number} dx @param {number} dz */
function towards(dx, dz) {
  const words = [];
  if (dz) words.push(`${Math.abs(dz)} block${Math.abs(dz) === 1 ? "" : "s"} ${dz < 0 ? "north" : "south"}`);
  if (dx) words.push(`${Math.abs(dx)} block${Math.abs(dx) === 1 ? "" : "s"} ${dx < 0 ? "west" : "east"}`);
  return words.join(" and ");
}
/** Why it can't be here (or undefined), and the arena that stands here already. @param {Dimension} dim @param {Vector3} foot @returns {{ no?: string, own?: Arena }} */
export function mayBegin(dim, foot) {
  if (dim.id !== OVERWORLD) return { no: "§7It only wakes in the Overworld" };
  if (world.getDifficulty() === "Peaceful") return { no: "§7Asmodeus doesn't come: it's too peaceful here" };
  const own = arenas().find((a) => fromMiddle(a, { x: foot.x + 0.5, y: 0, z: foot.z + 0.5 }) <= SIZE.wall && Math.abs(a.y - foot.y) < SIZE.rim);
  if (own) {
    if (own.at !== "still") return { no: "§7He's been called already" };
    if (own.x === foot.x && own.y === foot.y && own.z === foot.z) return { own };
    const to = towards(own.x - foot.x, own.z - foot.z);
    return { no: `§7In his arena, the altar has to stand in the middle of the star${to ? `: §f${to}` : ""}` };
  }
  if (tooNear(foot, CFG.apart)) return { no: `§7There's another arena too near: go §f${CFG.apart}§7 blocks away from its middle` };
  if (foot.y - 1 - SIZE.skirt < dim.heightRange.min || foot.y + SIZE.rim >= dim.heightRange.max) return { no: "§7His arena doesn't fit in here: try nearer sea level" };
  const top = dim.getTopmostBlock({ x: foot.x, z: foot.z })?.location.y ?? foot.y;
  if (top > foot.y + COLUMN.length) return { no: "§7The altar has to stand under the open sky" };
  return {};
}

/** A keyhole's been tapped. @param {Player} p @param {Block} block */
export function onKeyhole(p, block) {
  // (one press may come more than once)
  const now = system.currentTick;
  if (now - (tapped.get(p.id) ?? -99) < 8) return;
  tapped.set(p.id, now);
  const dim = block.dimension;
  const it = look(dim, block.location);
  const eq = p.getComponent("minecraft:equippable");
  const held = eq?.getEquipment(EquipmentSlot.Mainhand);
  const locked = (/** @type {string} */ why) => {
    say(p, why);
    U.sound(dim, "zt.asmodeus.locked", block.location, 1, 0.8);
  };
  if (it.missing.length) {
    locked("§7This altar isn't finished: green flames show what's missing");
    hint(p, it);
    p.sendMessage("§6§lAsmodeus's Altar§r§7: " + HOW + "\n§eStill missing:" + lacks(it.missing).map((l) => "\n§7- §f" + l).join(""));
    return;
  }
  if (held?.typeId !== KEY) {
    locked("§7It takes an §6Asmodeus Key§7. Osmatron has one");
    return;
  }
  const { foot, corners } = it;
  const { no, own } = mayBegin(dim, foot);
  if (no) {
    locked(no);
    return;
  }
  const of = `${foot.x} ${foot.y} ${foot.z}`;
  const before = asked.get(p.id);
  if (!own && (before?.of !== of || now - before.t > CFG.sure)) {
    asked.set(p.id, { of, t: now });
    U.sound(dim, "zt.asmodeus.locked", block.location, 1, 1.3);
    say(p, "§c§lAre you sure? §r§7Turn the key again");
    p.sendMessage(`§6§lAsmodeus's Altar§r§7: his arena is §c${SIZE.wall * 2 + 1} blocks wide§7. Everything within §c${SIZE.wall} blocks§7 of this altar will be flattened: houses, chests, hills and all. §fTurn the key again if you're sure.`);
    return;
  }
  asked.delete(p.id);
  if (p.getGameMode() !== GameMode.Creative && eq && held) {
    if (held.amount > 1) {
      held.amount--;
      eq.setEquipment(EquipmentSlot.Mainhand, held);
    } else eq.setEquipment(EquipmentSlot.Mainhand, undefined);
  }
  turn(dim, foot, corners, own);
}
/** The key's in, and it turns. @param {Dimension} dim @param {Vector3} foot @param {boolean} [corners] @param {Arena} [own] */
export function turn(dim, foot, corners, own) {
  const lock = { x: foot.x, y: foot.y + 2, z: foot.z };
  try {
    const b = dim.getBlock(lock);
    b?.setPermutation(b.permutation.withState(/** @type {any} */ ("zt:key"), 1));
  } catch {
    /* it's only how it looks */
  }
  U.sound(dim, "zt.asmodeus.key", lock, 2, 0.8);
  /** @type {Arena} */
  const a = own ?? { x: foot.x, y: foot.y, z: foot.z, at: "herald" };
  a.at = "herald";
  a.him = undefined;
  a.corners = corners || undefined;
  a.used = undefined;
  waiting.delete(a);
  if (!own) arenas().push(a);
  save();
  begin(dim, a);
  return a;
}

/** He comes: the altar's used up, and which of its blocks were there is written down. @param {Dimension} dim @param {Arena} a */
function useUp(dim, a) {
  const used = [];
  for (const [k, b] of blocks(!!a.corners).entries()) {
    try {
      const at = dim.getBlock({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
      if (at?.typeId !== b.id) continue;
      at.setType(AIR);
      used.push(k);
    } catch {
      /* not loaded */
    }
  }
  a.used = used;
}
/** He's dead (or gone): his theme's over, the arena stays, and in a while so does the altar in its middle again. @param {Arena} a */
export function over(a) {
  a.at = "still";
  a.him = undefined;
  save();
  // (what's left of him is gone by then)
  waiting.set(a, system.currentTick + 420);
}
/** Arenas whose altar stands up again, and when. @type {Map<Arena, number>} */
const waiting = new Map();
/** @param {Dimension} dim @param {Arena} a */
function restore(dim, a) {
  const all = blocks(!!a.corners);
  for (const k of a.used ?? []) {
    const b = all[k];
    const at = dim.getBlock({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
    if (!at) throw new Error("unloaded");
    at.setType(b.id);
  }
  a.used = undefined;
  save();
  about(dim, a, a.corners);
  U.sound(dim, "zt.asmodeus.hum", a, 3, 0.7);
  U.tell(dim, middle(a), 80, "§7His altar stands again: another §6Asmodeus Key§7 would call another Asmodeus.");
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
    areas.release(dim, a);
  }
  if (!people(dim, a, CFG.near).length) {
    if (!works.has(a) && areas.has(a)) areas.release(dim, a);
    return;
  }
  if (a.at === "still") {
    // (the world was left before the altar stood again)
    if (a.used && !waiting.has(a)) waiting.set(a, system.currentTick + 60);
    if (areas.has(a) && !waiting.has(a)) areas.release(dim, a);
    return;
  }
  areas.hold(dim, a);
  if (works.has(a)) return;
  if (a.at === "herald" || a.at === "floor") {
    // (whoever comes back to it has heard who's coming)
    a.at = "floor";
    begin(dim, a);
    return;
  }
  if (a.at === "call") {
    works.set(a, { a, t: 0, reach: SIZE.wall, high: SIZE.high, go: undefined, open: new Set() });
    return;
  }
  if (U.isValid(a.him ? world.getEntity(a.him) : undefined)) {
    missed.delete(a);
    return;
  }
  // (his part of the arena may not be loaded yet)
  let there;
  try {
    there = dim.getBlock(c) ? dim.getEntities({ type: ASMODEUS, location: c, maxDistance: 120 })[0] : undefined;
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

/** His theme, for everybody in or near an arena of his, from when it spreads to when he's beaten. @param {number} tick */
function theme(tick) {
  const on = arenas().filter((a) => a.at !== "still" && a.at !== "herald");
  for (const p of world.getAllPlayers()) {
    const heard = hearing.has(p.id);
    if (!heard && !on.length) continue;
    const far = p.dimension.id === OVERWORLD ? Math.min(...on.map((a) => fromMiddle(a, p.location)), Infinity) : Infinity;
    if (!heard && far < CFG.hears) {
      p.playMusic(THEME, { loop: true, fade: 0.5, volume: 1 });
      hearing.set(p.id, tick);
    } else if (heard && far > CFG.fades) {
      p.stopMusic();
      hearing.delete(p.id);
    }
  }
}
/** Somebody's come back to life, or into the world: their game has forgotten what was playing. @param {Player} p */
export function onSpawn(p) {
  hearing.delete(p.id);
}

/** Whoever has the key in hand is told what it's for. @type {Set<string>} */
const holding = new Set();
/** @param {number} tick */
export function asmodeusAltarTick(tick) {
  if (tick % 10 === 6) {
    for (const p of world.getAllPlayers()) {
      const has = p.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId === KEY;
      if (has && !holding.has(p.id)) say(p, "§7Put it into the keyhole of his altar, in the Overworld");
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
      U.trouble("Asmodeus's arena", err);
    }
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
  if (tick % 5 === 2) theme(tick);
  if (tick % 20 === 11) for (const a of [...list]) keep(dim, a);
}
/** @param {string} id */
export function forget(id) {
  asked.delete(id);
  tapped.delete(id);
  holding.delete(id);
  hearing.delete(id);
}

system.beforeEvents.startup.subscribe((ev) => {
  /** @template T @param {(e: T) => void} fn @returns {(e: T) => void} */
  const safe = (fn) => (e) => {
    try {
      fn(e);
    } catch (err) {
      U.trouble("Asmodeus's altar", err);
    }
  };
  ev.blockComponentRegistry.registerCustomComponent("zt:asmodeus_keyhole", {
    onPlayerInteract: safe((e) => void (e.player && onKeyhole(e.player, e.block))),
    // (an altar that's ready can be told from one that isn't)
    onTick: safe((e) => {
      const dim = e.block.dimension;
      if (!dim.getPlayers({ location: e.block.location, maxDistance: 24 }).length) return;
      const it = look(dim, e.block.location);
      if (!it.missing.length) about(dim, it.foot, it.corners);
    }),
  });
});
