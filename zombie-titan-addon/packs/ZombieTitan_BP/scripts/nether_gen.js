// What this pack puts in the Nether: springs and lakes of soul lava, whole seas of it, and the
// Obsidian Piglin ships on the lava oceans.
//
// The world's generator leaves a mark (zt:nether_heart) deep under the floor of the Nether, and how
// high the mark lies says what it's for: SPRING (every few chunks: a pool, sometimes a lake; or, under
// an ocean, once in a while a ship), SEA (every chunk of the biome zt:soul_lava_ocean, whose lava is soul
// lava), SHIP (what /locate structure zt:piglin_ship finds). When someone comes near enough for the
// chunk to be loaded, the mark is found, and what it stands for is built, a little at a time and well
// before they get there.
import { BlockPermutation, BlockVolume, system, world } from "@minecraft/server";
import { SHIP, SINK } from "./piglin_ship.js";
import * as Soul from "./soul_lava.js";
import { treasure } from "./tower.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Block} Block */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const MARK = "zt:nether_heart";
export const SPRING_Y = 6;
export const SEA_Y = 7;
export const SHIP_Y = 8;
/** The highest lava of the Nether's oceans. */
export const TOP = 31;
const LAVA = ["minecraft:lava", "minecraft:flowing_lava"];
const ANY_LAVA = [...LAVA, Soul.BLOCK];

export const CFG = {
  // chunks round a player that are looked through, and how many at a time
  reach: 4, atOnce: 6,
  // springs that are lakes; and one in how many marks under an ocean brings a ship
  lake: 0.22, shipIn: 9,
  // nothing is dug this close to anyone (blocks)
  apart: 12,
  // how far round its mark a ship looks for open lava; how much of her place has to be lava
  shipReach: 40, afloat: 0.95,
  // her crew comes aboard with someone this near; whoever has got lost since (they wander off, as mobs do with
  // nobody by) is made up for once everyone's this far. And how many they are
  crewNear: 60, crewGone: 48, piglins: [10, 15], brutes: [1, 2],
};

/** @param {number} seed */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** @param {number} x @param {number} z */
const seedOf = (x, z) => (Math.imul(x | 0, 73856093) ^ Math.imul(z | 0, 19349663)) >>> 0;

const nether = () => world.getDimension("minecraft:nether");
/** @param {Vector3} a @param {Vector3} b */
const box = (a, b) => new BlockVolume(a, b);

/** @param {Dimension} dim @param {number} x @param {number} y @param {number} z @param {string | BlockPermutation} what */
function set(dim, x, y, z, what) {
  try {
    if (typeof what === "string") dim.setBlockType({ x, y, z }, what);
    else dim.setBlockPermutation({ x, y, z }, what);
  } catch {
    /* it isn't loaded any more */
  }
}
/** Is anyone within r of a place, along the ground? @param {Dimension} dim @param {number} x @param {number} z @param {number} r */
function anyoneNear(dim, x, z, r) {
  return world.getAllPlayers().some((p) => {
    try {
      return p.dimension.id === dim.id && Math.hypot(p.location.x - x, p.location.z - z) < r;
    } catch {
      return false;
    }
  });
}

// =============================================================================
// finding the marks
// =============================================================================
/** Chunks looked through ("cx,cz"). @type {Set<string>} */
const looked = new Set();
/** Chunks that weren't there to be looked at, and from when they may be tried again. @type {Map<string, number>} */
const absent = new Map();
/** What's to be built, first things first. */
/** @type {{ make: () => Generator<undefined, void>, at: Vector3, key: string, tries: number }[]} */
const jobs = [];
/** Jobs waiting for a better moment. */
let waiting = 0;
let busy = false;
/** For tests: is anything still to be built? */
export const working = () => busy || jobs.length > 0 || waiting > 0;

/** The chunks round a player, nearest first. */
const RING = (() => {
  const out = [];
  for (let x = -CFG.reach; x <= CFG.reach; x++) for (let z = -CFG.reach; z <= CFG.reach; z++) out.push([x, z]);
  return out.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
})();

/** Looks through a chunk; false: it can't be looked at yet. @param {Dimension} dim @param {number} cx @param {number} cz */
function lookIn(dim, cx, cz) {
  const x = cx * 16;
  const z = cz * 16;
  try {
    if (!dim.getBlock({ x: x + 8, y: SPRING_Y, z: z + 8 })) return false;
    const deep = box({ x, y: SPRING_Y, z }, { x: x + 15, y: SHIP_Y, z: z + 15 });
    if (!dim.containsBlock(deep, { includeTypes: [MARK] })) return true;
    for (const at of dim.getBlocks(deep, { includeTypes: [MARK] }).getBlockLocationIterator()) {
      const l = { x: at.x, y: at.y, z: at.z };
      const job = { at: l, key: `${cx},${cz}`, tries: 0 };
      if (l.y === SEA_Y) jobs.unshift({ ...job, make: () => sea(dim, l, cx, cz) });
      else if (l.y === SHIP_Y) jobs.push({ ...job, make: () => ship(dim, l, true) });
      else jobs.push({ ...job, make: () => spring(dim, l) });
    }
    return true;
  } catch {
    return false;
  }
}

/** @param {number} tick */
function scan(tick) {
  if (absent.size > 600) absent.clear();
  for (const p of world.getAllPlayers()) {
    let left = CFG.atOnce;
    try {
      const dim = p.dimension;
      if (dim.id !== "minecraft:nether") continue;
      const cx = Math.floor(p.location.x / 16);
      const cz = Math.floor(p.location.z / 16);
      for (const [dx, dz] of RING) {
        const key = `${cx + dx},${cz + dz}`;
        if (looked.has(key) || (absent.get(key) ?? 0) > tick) continue;
        if (left-- <= 0) break;
        if (lookIn(dim, cx + dx, cz + dz)) looked.add(key);
        else absent.set(key, tick + 60);
      }
    } catch {
      /* between worlds */
    }
  }
}

function nextJob() {
  if (busy || !jobs.length) return;
  const job = /** @type {any} */ (jobs.shift());
  busy = true;
  system.runJob((function* () {
    try {
      yield* job.make();
    } catch {
      // not the moment for it; or everyone went away, and the place with them: then it's looked for again
      if (!there(job.at)) looked.delete(job.key);
      else {
        waiting++;
        system.runTimeout(() => {
          waiting--;
          jobs.push(job);
        }, Math.min(200, 15 + job.tries++ * 5));
      }
    } finally {
      busy = false;
    }
  })());
}
/** Not now: somebody's too near, or not near enough. */
const LATER = () => new Error("later");
/** Is a place loaded? @param {Vector3} at */
function there(at) {
  try {
    return !!nether().getBlock(at);
  } catch {
    return false;
  }
}

// =============================================================================
// a sea of soul lava
// =============================================================================
/** One chunk of it: its lava is soul lava already, or is made so here; its surface lies a little lower. @param {Dimension} dim @param {Vector3} at @param {number} cx @param {number} cz @returns {Generator<undefined, void>} */
function* sea(dim, at, cx, cz) {
  const [x, z] = [cx * 16, cz * 16];
  set(dim, at.x, at.y, at.z, "minecraft:netherrack");
  const opts = { blockFilter: { includeTypes: LAVA }, ignoreChunkBoundErrors: true };
  try {
    dim.fillBlocks(box({ x, y: 1, z }, { x: x + 15, y: 16, z: z + 15 }), Soul.lava(Soul.DEEP), opts);
    yield;
    dim.fillBlocks(box({ x, y: 17, z }, { x: x + 15, y: TOP - 1, z: z + 15 }), Soul.lava(Soul.DEEP), opts);
    yield;
    const surface = box({ x, y: TOP, z }, { x: x + 15, y: TOP, z: z + 15 });
    dim.fillBlocks(surface, Soul.lava(Soul.TOP), opts);
    yield;
    dim.fillBlocks(surface, Soul.lava(Soul.TOP), { blockFilter: { includePermutations: [Soul.lava(Soul.DEEP)] }, ignoreChunkBoundErrors: true });
  } catch {
    /* it stays as it is */
  }
}

// =============================================================================
// springs and lakes
// =============================================================================
/** What stands about on the Nether's floor that a spring can do away with. */
const LOOSE = ["minecraft:air", "minecraft:fire", "minecraft:soul_fire", "minecraft:crimson_roots", "minecraft:warped_roots", "minecraft:nether_sprouts",
  "minecraft:crimson_fungus", "minecraft:warped_fungus", "minecraft:brown_mushroom", "minecraft:red_mushroom"];
/** What nobody should find drowned in it: whatever the game (or anyone) built there. */
const BUILT = ["minecraft:nether_brick", "minecraft:nether_brick_fence", "minecraft:nether_brick_stairs", "minecraft:polished_blackstone_bricks",
  "minecraft:gold_block", "minecraft:gilded_blackstone", "minecraft:chest", "minecraft:obsidian", "minecraft:portal", "minecraft:cobblestone",
  "minecraft:crimson_stem", "minecraft:warped_stem", "minecraft:lava", "minecraft:flowing_lava", "minecraft:bone_block"];
const SHORE = [["minecraft:soul_soil", 0.55], ["minecraft:soul_sand", 0.75], ["minecraft:blackstone", 0.92], ["minecraft:magma", 1]];

/** @param {Dimension} dim @param {Vector3} at @returns {Generator<undefined, void>} */
function* spring(dim, at) {
  const rnd = rng(seedOf(at.x, at.z));
  const big = rnd() < CFG.lake;
  const R = big ? 7 + rnd() * 5 : 2.4 + rnd() * 2;
  if (anyoneNear(dim, at.x, at.z, 10 + R + CFG.apart)) throw LATER();
  let wet = 0;
  for (let tries = 0; tries < 9; tries++) {
    const x = at.x + Math.floor(rnd() * 25) - 12;
    const z = at.z + Math.floor(rnd() * 25) - 12;
    const airs = new Set();
    for (const l of dim.getBlocks(box({ x, y: TOP, z }, { x, y: 112, z }), { includeTypes: LOOSE }, true).getBlockLocationIterator()) airs.add(l.y);
    yield;
    if (Soul.lavaAt(dim, x, TOP, z)) wet++;
    const floors = [];
    for (let y = TOP + 3; y < 106; y++) if (airs.has(y) && !airs.has(y - 1) && [1, 2, 3, 4].every((n) => airs.has(y + n))) floors.push(y);
    if (!floors.length) continue;
    const y = floors[Math.floor(rnd() * floors.length)];
    if (yield* dig(dim, { x, y, z }, R, big, rnd)) {
      set(dim, at.x, at.y, at.z, "minecraft:netherrack");
      return;
    }
  }
  if (wet >= 6 && rnd() < 1 / CFG.shipIn) yield* ship(dim, at, false);
  else set(dim, at.x, at.y, at.z, "minecraft:netherrack");
}

/**
 * Digs a level pool into the floor about a place, walls it where there's nothing to hold it, and
 * fills it.
 * @param {Dimension} dim @param {Vector3} at the lowest open block over its middle @param {number} R @param {boolean} big
 * @param {() => number} rnd @returns {Generator<undefined, boolean>} whether there was a place for it
 */
function* dig(dim, at, R, big, rnd) {
  const deep = big ? 4 : 2;
  const up = big ? 5 : 3;
  const n = Math.ceil(R * 1.25) + 2;
  const [lo, hi] = [at.y - up - deep - 2, at.y + up + 1];
  const area = box({ x: at.x - n, y: lo, z: at.z - n }, { x: at.x + n, y: hi, z: at.z + n });
  if (dim.containsBlock(area, { includeTypes: BUILT }, true)) return false;
  /** What's open there. */
  const open = new Set();
  let ops = 0;
  const key = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => ((x - at.x + n) * 64 + (z - at.z + n)) * 64 + (y - lo);
  for (const l of dim.getBlocks(area, { includeTypes: LOOSE }).getBlockLocationIterator()) {
    open.add(key(l.x, l.y, l.z));
    if (++ops % 150 === 0) yield;
  }
  /** The floor of a column, near the middle's (its highest solid block); undefined: a wall, or a drop. @param {number} x @param {number} z */
  const floorOf = (x, z) => {
    let y = at.y;
    if (open.has(key(x, y, z))) {
      while (y >= at.y - up && open.has(key(x, y - 1, z))) y--;
      return y > at.y - up ? y - 1 : undefined;
    }
    while (y < at.y + up && !open.has(key(x, y, z))) y++;
    return open.has(key(x, y, z)) ? y - 1 : undefined;
  };
  // its outline wanders in and out
  const a = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
  const edge = (/** @type {number} */ t) => R * (1 + 0.13 * Math.sin(2 * t + a[0]) + 0.09 * Math.sin(3 * t + a[1]) + 0.05 * Math.sin(5 * t + a[2]));
  /** @type {{ x: number, z: number, k: number, floor: number }[]} */
  const cells = [];
  let all = 0;
  for (let dx = -n + 1; dx < n; dx++) {
    for (let dz = -n + 1; dz < n; dz++) {
      const k = Math.hypot(dx, dz) / edge(Math.atan2(dz, dx));
      if (k > 1) continue;
      all++;
      const floor = floorOf(at.x + dx, at.z + dz);
      if (floor !== undefined) cells.push({ x: at.x + dx, z: at.z + dz, k, floor });
    }
    yield;
  }
  if (cells.length < all * 0.72) return false;
  const heights = cells.map((c) => c.floor).sort((p, q) => p - q);
  const level = heights[Math.floor(heights.length * 0.3)];
  if (heights[Math.floor(heights.length * 0.92)] - heights[Math.floor(heights.length * 0.06)] > up - 1) return false;
  // how deep each column of it goes
  /** @type {Map<number, number>} */
  const depth = new Map();
  for (const c of cells) if (c.floor <= level + up - 1) depth.set(key(c.x, lo, c.z), 1 + Math.round((1 - c.k * c.k) * (deep - 1)));
  const stone = () => (rnd() < 0.7 ? "minecraft:blackstone" : "minecraft:soul_soil");
  for (const c of cells) {
    const d = depth.get(key(c.x, lo, c.z));
    if (!d) continue;
    for (let y = level + 1; y <= Math.max(c.floor, level) + 1; y++) if (!open.has(key(c.x, y, c.z)) || y === c.floor + 1) set(dim, c.x, y, c.z, "minecraft:air");
    for (let y = level - d + 1; y <= level; y++) {
      // (what it lies in has to hold it)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [x, z] = [c.x + dx, c.z + dz];
        const beside = depth.get(key(x, lo, z));
        if ((!beside || y < level - beside + 1) && open.has(key(x, y, z))) {
          set(dim, x, y, z, stone());
          open.delete(key(x, y, z));
        }
      }
      set(dim, c.x, y, c.z, Soul.lava(y === level ? Soul.TOP : Soul.DEEP));
    }
    if (open.has(key(c.x, level - d, c.z))) set(dim, c.x, level - d, c.z, stone());
    yield;
  }
  // its shore: soul soil, and a little fire that never goes out
  for (let dx = -n + 1; dx < n; dx++) {
    for (let dz = -n + 1; dz < n; dz++) {
      const [x, z] = [at.x + dx, at.z + dz];
      if (depth.has(key(x, lo, z)) || Math.hypot(dx, dz) / edge(Math.atan2(dz, dx)) > 1.2 + rnd() * (big ? 0.25 : 0.7)) continue;
      const floor = floorOf(x, z);
      if (floor === undefined || Math.abs(floor - level) > 2) continue;
      const r = rnd();
      const what = /** @type {string} */ ((SHORE.find((s) => r < Number(s[1])) ?? SHORE[0])[0]);
      set(dim, x, floor, z, what);
      if (what.startsWith("minecraft:soul_") && rnd() < 0.09) set(dim, x, floor + 1, z, "minecraft:soul_fire");
      else if (big && rnd() < 0.03) for (let i = 1, h = 2 + rnd() * 4; i < h; i++) set(dim, x, floor + i, z, "minecraft:basalt");
      yield;
    }
  }
  return true;
}

// =============================================================================
// ships
// =============================================================================
/** @typedef {{ x: number, y: number, z: number, v: "x" | "z", left: number, brutes: number, id: number, met?: boolean }} Afloat */
/** @type {Afloat[] | undefined} */
let fleet;
/** Every ship there is. @returns {Afloat[]} */
export function ships() {
  if (!fleet) {
    try {
      fleet = JSON.parse(String(world.getDynamicProperty("zt:ships") ?? "[]"));
    } catch {
      fleet = [];
    }
  }
  return /** @type {Afloat[]} */ (fleet);
}
function saveShips() {
  try {
    world.setDynamicProperty("zt:ships", JSON.stringify(ships().slice(-160)));
  } catch {
    /* ignore */
  }
}

/** Crew's plunder, and the captain's: [item, least, most, weight, enchantments] (tower.js rolls them). @type {any[]} */
const LOOT = [
  { rolls: [6, 9], sure: [["gold_ingot", 4, 12]],
    some: [["gold_nugget", 8, 24, 10], ["gold_ingot", 3, 9, 9], ["obsidian", 3, 8, 7], ["crying_obsidian", 2, 5, 7], ["magma_cream", 2, 5, 7], ["arrow", 8, 20, 7],
      ["quartz", 6, 14, 6], ["cooked_porkchop", 3, 8, 6], ["golden_carrot", 3, 8, 5], ["string", 3, 8, 4], ["iron_nugget", 6, 18, 4], ["gilded_blackstone", 2, 5, 5],
      ["golden_sword", 1, 1, 3, { sharpness: 2 }], ["crossbow", 1, 1, 3, { quick_charge: 2 }], ["golden_apple", 1, 2, 3], ["ender_pearl", 2, 4, 3], ["netherite_scrap", 1, 1, 2]] },
  { rolls: [7, 9], sure: [["gold_block", 2, 5], ["netherite_scrap", 1, 3], ["ancient_debris", 1, 2]],
    some: [["gold_ingot", 8, 18, 9], ["golden_apple", 2, 4, 7], ["diamond", 2, 5, 7], ["ender_pearl", 3, 6, 5], ["experience_bottle", 6, 14, 6], ["crying_obsidian", 4, 8, 5],
      ["golden_helmet", 1, 1, 4, { fire_protection: 4, unbreaking: 3 }], ["diamond_sword", 1, 1, 3, { fire_aspect: 2, sharpness: 4 }],
      ["crossbow", 1, 1, 4, { quick_charge: 3, piercing: 3 }], ["enchanted_golden_apple", 1, 1, 1], ["netherite_ingot", 1, 1, 3], ["blackstone", 8, 16, 2]] },
];

/**
 * Finds a ship a place on the lava within reach of her mark, and sets her down there.
 * @param {Dimension} dim @param {Vector3} at @param {boolean} sure whether a ship has to come of it
 * @returns {Generator<undefined, void>}
 */
function* ship(dim, at, sure) {
  const r = CFG.shipReach;
  // (from far off, only the near side of the place is loaded)
  if (![[28, 28], [-28, 28], [28, -28], [-28, -28]].every(([dx, dz]) => there({ x: at.x + dx, y: TOP, z: at.z + dz }))) throw LATER();
  if (ships().some((s) => Math.hypot(s.x - at.x, s.z - at.z) < 70)) {
    set(dim, at.x, at.y, at.z, "minecraft:netherrack");
    return;
  }
  // the surface of the lava round about, added up from its corner: any rectangle of it is four numbers away
  const w = r * 2 + 1;
  const [x0, z0] = [at.x - r, at.z - r];
  const sum = new Uint16Array((w + 1) * (w + 1));
  let ops = 0;
  for (const l of dim.getBlocks(box({ x: x0, y: TOP, z: z0 }, { x: at.x + r, y: TOP, z: at.z + r }), { includeTypes: ANY_LAVA }, true).getBlockLocationIterator()) {
    sum[(l.x - x0 + 1) * (w + 1) + (l.z - z0 + 1)] = 1;
    if (++ops % 250 === 0) yield;
  }
  for (let i = 1; i <= w; i++) for (let j = 1; j <= w; j++) sum[i * (w + 1) + j] += sum[(i - 1) * (w + 1) + j] + sum[i * (w + 1) + j - 1] - sum[(i - 1) * (w + 1) + j - 1];
  const wet = (/** @type {number} */ i, /** @type {number} */ j, /** @type {number} */ a, /** @type {number} */ b) =>
    (sum[(i + a) * (w + 1) + j + b] - sum[i * (w + 1) + j + b] - sum[(i + a) * (w + 1) + j] + sum[i * (w + 1) + j]) / (a * b);
  /** @type {{ v: "x" | "z", x: number, z: number, wet: number, score: number }[]} */
  const places = [];
  for (const v of /** @type {("x" | "z")[]} */ (["x", "z"])) {
    const [sx, , sz] = SHIP[v].size;
    for (let i = 0; i + sx <= w; i += 2) {
      for (let j = 0; j + sz <= w; j += 2) {
        const f = wet(i, j, sx, sz);
        const off = Math.hypot(i + sx / 2 - r, j + sz / 2 - r);
        places.push({ v, x: x0 + i, z: z0 + j, wet: f, score: f - off / 400 });
      }
    }
    yield;
  }
  places.sort((a, b) => b.score - a.score);
  /** Is there anything where she'd stand, over the lava? @param {{ v: "x" | "z", x: number, z: number }} p */
  const clear = (p) => {
    const [sx, sy, sz] = SHIP[p.v].size;
    return !dim.containsBlock(box({ x: p.x, y: TOP + 1, z: p.z }, { x: p.x + sx - 1, y: TOP - SINK + sy - 1, z: p.z + sz - 1 }), { excludeTypes: LOOSE }, true);
  };
  let place;
  for (let i = 0; i < places.length && i < 160; i++) {
    if (places[i].wet < CFG.afloat) break;
    if (clear(places[i]) && loaded(dim, places[i]) && !aboard(dim, places[i], 8)) {
      place = places[i];
      break;
    }
    yield;
  }
  if (!place) {
    if (!sure) {
      set(dim, at.x, at.y, at.z, "minecraft:netherrack");
      return;
    }
    // no ocean here: she lies in a hollow of her own, on a lake of it
    place = places.find((p) => loaded(dim, p) && !aboard(dim, p, 14));
    if (!place) throw LATER();
    yield* hollow(dim, place);
  }
  launch(dim, place);
  set(dim, at.x, at.y, at.z, "minecraft:netherrack");
}

/** @param {Dimension} dim @param {{ v: "x" | "z", x: number, z: number }} p */
function loaded(dim, p) {
  const [sx, , sz] = SHIP[p.v].size;
  try {
    return [[0, 0], [sx, 0], [0, sz], [sx, sz], [sx >> 1, sz >> 1]].every(([dx, dz]) => !!dim.getBlock({ x: p.x + dx, y: TOP, z: p.z + dz }));
  } catch {
    return false;
  }
}

/** Is anyone where a ship would lie, or within r of her? @param {Dimension} dim @param {{ v: "x" | "z", x: number, z: number }} p @param {number} r */
function aboard(dim, p, r) {
  const [sx, , sz] = SHIP[p.v].size;
  return world.getAllPlayers().some((q) => q.dimension.id === dim.id && q.location.x > p.x - r && q.location.x < p.x + sx + r &&
    q.location.z > p.z - r && q.location.z < p.z + sz + r);
}

/** Room for a ship where there was none: a cavern with a floor of lava. @param {Dimension} dim @param {{ v: "x" | "z", x: number, z: number }} p @returns {Generator<undefined, void>} */
function* hollow(dim, p) {
  const [sx, sy, sz] = SHIP[p.v].size;
  const [mx, mz] = [p.x + sx / 2, p.z + sz / 2];
  const [a, b] = [sx / 2 + 7, sz / 2 + 7];
  const seed = seedOf(p.x, p.z) % 100;
  const top = sy - SINK + 5;
  for (let y = TOP - 6; y <= TOP + top; y++) {
    // under the lava it narrows like a bowl, over it like a dome
    const h = y <= TOP ? (TOP + 1 - y) / 8.5 : (y - TOP) / (top + 3);
    const k = Math.sqrt(Math.max(0, 1 - h * h * (y <= TOP ? 1 : h)));
    for (let x = Math.ceil(mx - a * k); x <= mx + a * k; x++) {
      const across = b * Math.sqrt(Math.max(0, k * k - ((x - mx) / a) ** 2)) + Math.sin(x * 0.7 + y * 0.45 + seed) * 1.3;
      if (across < 1) continue;
      try {
        dim.fillBlocks(box({ x, y, z: Math.round(mz - across) }, { x, y, z: Math.round(mz + across) }), y <= TOP ? "minecraft:lava" : "minecraft:air",
          { ignoreChunkBoundErrors: true });
      } catch {
        /* that much of it stays rock */
      }
      yield;
    }
  }
}

/** Sets a ship down, and fills her chests. @param {Dimension} dim @param {{ v: "x" | "z", x: number, z: number }} p */
export function launch(dim, p) {
  const plan = SHIP[p.v];
  const at = { x: p.x, y: TOP - SINK, z: p.z };
  try {
    world.structureManager.place(plan.name, dim, at);
  } catch {
    dim.runCommand(`structure load "${plan.name}" ${at.x} ${at.y} ${at.z}`);
  }
  /** @type {Afloat} */
  const s = { ...at, v: p.v, left: U.randInt(CFG.piglins[0], CFG.piglins[1]), brutes: U.randInt(CFG.brutes[0], CFG.brutes[1]), id: system.currentTick };
  while (ships().some((o) => o.id === s.id)) s.id++;
  ships().push(s);
  saveShips();
  system.runTimeout(() => {
    for (const [x, y, z, kind] of plan.chests) {
      try {
        const c = dim.getBlock({ x: at.x + x, y: at.y + y, z: at.z + z })?.getComponent("minecraft:inventory")?.container;
        if (!c) continue;
        const slots = Array.from({ length: c.size }, (_, i) => i);
        for (const it of treasure(kind, /** @type {any} */ ({ loot: LOOT }))) c.setItem(slots.splice(Math.floor(Math.random() * slots.length), 1)[0], it);
      } catch {
        /* no chest there */
      }
    }
    joinRails(dim, at, plan.rails);
  }, 2);
  return s;
}

/**
 * Joins up her rails. (Since 26.50 a fence keeps which sides it joins on itself, and one out of a structure may
 * not have been told; before that it needs no telling, and the game knows no such thing.)
 * @param {Dimension} dim @param {Vector3} at @param {number[][]} rails
 */
function joinRails(dim, at, rails) {
  for (const [x, y, z, wood, sides] of rails) {
    try {
      const p = BlockPermutation.resolve(wood ? "minecraft:crimson_fence" : "minecraft:nether_brick_fence", {
        "minecraft:connection_north": (sides & 1) > 0,
        "minecraft:connection_east": (sides & 2) > 0,
        "minecraft:connection_south": (sides & 4) > 0,
        "minecraft:connection_west": (sides & 8) > 0,
      });
      dim.getBlock({ x: at.x + x, y: at.y + y, z: at.z + z })?.setPermutation(p);
    } catch {
      return; // an older Minecraft, whose fences see to it themselves
    }
  }
}

const CREW = "zt:ship_crew";

/** @param {Dimension} dim @param {Afloat} s */
function crewNear(dim, s) {
  const [sx, sy, sz] = SHIP[s.v].size;
  return dim.getEntities({ location: { x: s.x + sx / 2, y: s.y + sy / 3, z: s.z + sz / 2 }, maxDistance: 48, tags: [CREW] })
    .filter((e) => e.getDynamicProperty("zt:ship") === s.id);
}

/** @param {Dimension} dim @param {Afloat} s */
function board(dim, s) {
  const plan = SHIP[s.v];
  const here = crewNear(dim, s);
  /** @param {string} type @param {number} want @param {number[][]} spots @param {(i: number) => string | undefined} event */
  const fill = (type, want, spots, event) => {
    const free = spots.map((q) => q).sort(() => Math.random() - 0.5);
    for (let i = here.filter((e) => e.typeId === type).length; i < want; i++) {
      const q = free[i % free.length];
      const at = { x: s.x + q[0] + 0.5, y: s.y + q[1], z: s.z + q[2] + 0.5 };
      const how = event(i);
      const e = dim.spawnEntity(/** @type {any} */ (type), at, how ? /** @type {any} */ ({ spawnEvent: how }) : undefined);
      e.addTag(CREW);
      e.setDynamicProperty("zt:ship", s.id);
    }
  };
  fill("minecraft:piglin", s.left, plan.crew, (i) => (i % 5 < 2 ? "spawn_adult_ranged" : "spawn_adult_melee"));
  fill("minecraft:piglin_brute", s.brutes, plan.brutes, () => undefined);
}

function crewTick() {
  if (!ships().length) return;
  const people = world.getAllPlayers().filter((p) => {
    try {
      return p.dimension.id === "minecraft:nether";
    } catch {
      return false;
    }
  });
  if (!people.length) return;
  const dim = nether();
  for (const s of ships()) {
    const [sx, , sz] = SHIP[s.v].size;
    const d = Math.min(...people.map((p) => Math.hypot(p.location.x - s.x - sx / 2, p.location.z - s.z - sz / 2)));
    if (d > CFG.crewNear || !(s.left + s.brutes)) continue;
    try {
      if (world.getDifficulty() === "Peaceful" || !loaded(dim, s)) continue;
      // (the first time, however near they are: she may have been built with them close by)
      if (s.met && d < CFG.crewGone) continue;
      if (!s.met) {
        s.met = true;
        saveShips();
      }
      board(dim, s);
    } catch {
      /* another time */
    }
  }
}

/** One of a ship's crew is dead: she sails with one less. @param {Entity} e */
export function onCrewDied(e) {
  try {
    if (!e.hasTag(CREW)) return;
    const s = ships().find((o) => o.id === e.getDynamicProperty("zt:ship"));
    if (!s) return;
    if (e.typeId === "minecraft:piglin_brute") s.brutes = Math.max(0, s.brutes - 1);
    else s.left = Math.max(0, s.left - 1);
    saveShips();
  } catch {
    /* ignore */
  }
}

/** @param {number} tick */
export function netherTick(tick) {
  if (tick % 5 === 0) scan(tick);
  nextJob();
  if (tick % 40 === 21) crewTick();
}
