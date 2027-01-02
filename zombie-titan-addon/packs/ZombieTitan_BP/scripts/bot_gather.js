// How a Player gets what it needs, as a player would: `obtain` works out the way to any item
// (its chests at home, a recipe, and first whatever the recipe needs, a furnace, mining, hunting,
// shearing, filling a bucket) and does it, step by step. It fells whole trees and mines whole
// veins before it picks the lot up, stops for good ore it sees on its way, and finds something
// useful to do near a furnace while that works. Ores are mined where it can see them (on a cave
// wall or in its tunnel); when it sees none it goes back down the mine it has, or digs a staircase
// to the height the ore is commonest at and strip-mines there, looking about the caves it breaks
// into.
import { ItemStack, system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as C from "./bot_combat.js";
import * as D from "./bot_data.js";
import { some } from "./bot_lines.js";
import * as Inv from "./bot_inv.js";
import * as S from "./bot_skills.js";
import * as Sense from "./bot_senses.js";
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("@minecraft/server").Entity} Entity */

const m = D.mc;
const list = (...names) => names.map(m);

/**
 * Where items come from in the world. blocks: what to mine; y: the height to strip-mine at when
 * none are in sight (undefined: look about on the surface); dim: only there.
 * depth: dig down this far for it when none is in sight.
 * @type {Record<string, {blocks: string[], y?: number, dim?: string, r?: number, depth?: number}>}
 */
export const SOURCES = {
  log: { blocks: D.GROUPS.log.filter((x) => !/crimson|warped/.test(x)), r: 24 },
  // stone is a few blocks under the grass: a staircase down finds it
  [m("cobblestone")]: { blocks: list("stone", "cobblestone", "mossy_cobblestone"), depth: 5 },
  [m("cobbled_deepslate")]: { blocks: list("deepslate"), y: -8 },
  // coal is all through the rock from the surface down: a tunnel a few blocks under the ground finds it
  [m("coal")]: { blocks: list("coal_ore", "deepslate_coal_ore"), depth: 8 },
  [m("raw_iron")]: { blocks: list("iron_ore", "deepslate_iron_ore"), y: 16 },
  [m("raw_copper")]: { blocks: list("copper_ore", "deepslate_copper_ore"), y: 40 },
  [m("raw_gold")]: { blocks: list("gold_ore", "deepslate_gold_ore"), y: -16 },
  [m("diamond")]: { blocks: list("diamond_ore", "deepslate_diamond_ore"), y: -54 },
  [m("redstone")]: { blocks: list("redstone_ore", "lit_redstone_ore", "deepslate_redstone_ore", "lit_deepslate_redstone_ore"), y: -54 },
  [m("lapis_lazuli")]: { blocks: list("lapis_ore", "deepslate_lapis_ore"), y: 0 },
  [m("flint")]: { blocks: list("gravel") },
  [m("gravel")]: { blocks: list("gravel") },
  [m("sand")]: { blocks: list("sand") },
  [m("dirt")]: { blocks: list("dirt", "grass_block", "coarse_dirt") },
  [m("obsidian")]: { blocks: list("obsidian"), y: -54 },
  [m("sugar_cane")]: { blocks: list("reeds"), r: 32 },
  [m("clay_ball")]: { blocks: list("clay") },
  [m("netherrack")]: { blocks: list("netherrack"), dim: "minecraft:nether" },
  [m("quartz")]: { blocks: list("quartz_ore"), dim: "minecraft:nether" },
  [m("gold_nugget")]: { blocks: list("nether_gold_ore"), dim: "minecraft:nether" },
  [m("glowstone_dust")]: { blocks: list("glowstone"), dim: "minecraft:nether" },
  [m("nether_wart")]: { blocks: list("nether_wart"), dim: "minecraft:nether" },
  [m("ancient_debris")]: { blocks: list("ancient_debris"), y: 15, dim: "minecraft:nether" },
  [m("string")]: { blocks: list("web") },
  [m("end_stone")]: { blocks: list("end_stone"), dim: "minecraft:the_end" },
  "zt:ghost_pepper": { blocks: list("zt:ghost_pepper_plant"), dim: "minecraft:nether" },
  [m("wheat_seeds")]: { blocks: list("short_grass", "tall_grass") },
};
/** Mobs that drop an item. */
export const HUNT = {
  [m("beef")]: list("cow", "mooshroom"), [m("leather")]: list("cow", "mooshroom"), [m("porkchop")]: list("pig"),
  [m("mutton")]: list("sheep"), [m("white_wool")]: list("sheep"), [m("chicken")]: list("chicken"), [m("feather")]: list("chicken"),
  [m("rabbit")]: list("rabbit"), [m("string")]: list("spider", "cave_spider"), [m("bone")]: list("skeleton", "stray"),
  [m("arrow")]: list("skeleton", "stray"), [m("gunpowder")]: list("creeper"), [m("ender_pearl")]: list("enderman"),
  [m("blaze_rod")]: list("blaze"), [m("slime_ball")]: list("slime"), [m("magma_cream")]: list("magma_cube"),
  [m("ghast_tear")]: list("ghast"), [m("rotten_flesh")]: list("zombie", "husk", "drowned"),
};
/** What smelting makes, the other way round: output -> inputs. */
export const SMELT_FROM = {};
for (const [inp, out] of Object.entries(D.SMELT)) (SMELT_FROM[m(out)] ??= []).push(m(inp));
// raw before ores, never logs for charcoal while it has coal
for (const k of Object.keys(SMELT_FROM)) SMELT_FROM[k].sort((a, b) => Number(/_ore$/.test(a)) - Number(/_ore$/.test(b)));
/** Things a Player never crafts (its recipes are worse than finding them). */
const NO_CRAFT = new Set(list("iron_ingot", "gold_ingot"));
export const PICKS = { 1: m("wooden_pickaxe"), 2: m("stone_pickaxe"), 3: m("iron_pickaxe"), 4: m("diamond_pickaxe") };

/** Has it a tool or weapon at least as good as this one (a diamond pickaxe for a stone one)? @param {any} bot @param {string} id */
export function hasAsGood(bot, id) {
  const want = D.toolInfo(id);
  if (want.type === "hand" || !want.material) return false;
  return Inv.stacks(bot).some(({ item }) => {
    const t = D.toolInfo(item.typeId);
    return t.type === want.type && t.tier >= want.tier && t.material !== "golden";
  });
}

/** The best pickaxe tier it has. @param {any} bot */
export function pickTier(bot) {
  let t = 0;
  for (const { item } of Inv.stacks(bot)) {
    const i = D.toolInfo(item.typeId);
    if (i.type === "pickaxe") t = Math.max(t, i.material === "golden" ? 1 : i.tier);
  }
  return t;
}
/** @param {string[]} blocks */
function tierFor(blocks) {
  return Math.max(0, ...blocks.map((b) => D.blockInfo(b).tier ?? 0));
}
/** @param {any} o */
function timeUp(o) {
  return o?.deadline !== undefined && system.currentTick > o.deadline;
}
/** What it is busy getting (for its status and chat). @param {any} bot @param {string} what */
export function doing(bot, what) {
  bot.doing = what;
}
/** "minecraft:iron_ingot" -> "iron ingot" @param {string} id */
export const nice = (id) => D.bare(String(id)).replace(/^zt:/, "").replace(/_/g, " ");

// ---------------------------------------------------------------- obtain
/**
 * Get to having n of something (an item id or a group: "planks", "log", "food", "coal", "wool",
 * "stone_tool"), doing whatever it takes. True when it has them. exact: that very thing, not a
 * better tool of the kind (for someone who asked for it). just: that many and no more (someone's
 * waiting for it).
 * @param {any} bot @param {string} want @param {number} [n] @param {{depth?: number, deadline?: number, exact?: boolean, just?: boolean}} [o]
 * @returns {Generator<undefined, boolean>}
 */
export function* obtain(bot, want, n = 1, o = {}) {
  const was = bot.doing;
  const ok = yield* seeTo(bot, want, n, o);
  // (back to what that was for)
  if (o.depth) bot.doing = was;
  return ok;
}
/** @param {any} bot @param {string} want @param {number} n @param {any} o @returns {Generator<undefined, boolean>} */
function* seeTo(bot, want, n, o) {
  const depth = o.depth ?? 0;
  const id = D.GROUPS[want] || want === "food" ? want : m(want);
  // ("food" is food that's ready to eat)
  if (Inv.count(bot, id === "food" ? "meal" : id) >= n) return true;
  // a better one of the same tool will do
  if (n === 1 && !o.exact && hasAsGood(bot, id)) return true;
  if (depth > 9 || timeUp(o)) return false;
  const sub = { depth: depth + 1, deadline: o.deadline ?? system.currentTick + 36000, just: o.just, of: id };
  if (depth === 0) doing(bot, "getting " + some(n, id));
  if (yield* fromStash(bot, id, n)) return true;
  if (id === "planks") return yield* makePlanks(bot, n, sub);
  if (id === "food") return yield* getFood(bot, n, sub);
  if (id === "stone_tool") {
    const more = n - Inv.count(bot, "stone_tool");
    const kind = bot.entity.dimension.id === "minecraft:nether" ? m("blackstone") : m("cobblestone");
    if (kind === m("blackstone") && (yield* gatherBlocks(bot, kind, Inv.count(bot, kind) + more, { blocks: list("blackstone") }, sub))) return true;
    return yield* obtain(bot, m("cobblestone"), Inv.count(bot, m("cobblestone")) + more, sub);
  }
  if (id === "coal") {
    const more = n - Inv.count(bot, "coal");
    const charcoal = function* () {
      return yield* obtain(bot, m("charcoal"), Inv.count(bot, m("charcoal")) + n - Inv.count(bot, "coal"), sub);
    };
    // a handful, and no coal in sight: charcoal from logs, sooner had than a mine dug for it
    const seen = pickTier(bot) >= 1 && !!nextBlock(bot, SOURCES[m("coal")].blocks, 14, 6);
    const wood = Inv.count(bot, "log") >= more + 1;
    // (just under the ground by day, that's up and to the trees first)
    if (!seen && more <= 8 && (wood || !underground(bot) || (!isNight() && roofOver(bot) < 14)) && (yield* charcoal())) return true;
    // a minute or two digging for coal
    const dig = { ...sub, deadline: Math.min(sub.deadline, system.currentTick + 2400) };
    if (yield* gatherBlocks(bot, m("coal"), Inv.count(bot, m("coal")) + more, { ...SOURCES[m("coal")], noStrip: depth > 2 }, dig)) return true;
    if (Inv.count(bot, "coal") >= n) return true;
    return yield* charcoal();
  }
  if (id === "wool" || id === m("white_wool")) {
    const more = n - Inv.count(bot, "wool");
    return yield* getWool(bot, Inv.count(bot, "wool") + more, sub);
  }
  if (id === "log") return yield* gatherBlocks(bot, "log", n, SOURCES.log, sub);
  if (id === m("water_bucket") || id === m("lava_bucket")) {
    if (!Inv.has(bot, m("bucket")) && !(yield* obtain(bot, m("bucket"), 1, sub))) return false;
    return yield* fillBucket(bot, id === m("water_bucket") ? "water" : "lava");
  }
  if (id === m("obsidian")) return yield* getObsidian(bot, n, sub);
  const rec = D.recipeFor(id);
  // (nuggets for something else come out of an ingot it has: it doesn't get one for them, and not when they're for the ingot)
  const ingot = id.replace(/_nugget$/, "_ingot");
  const loop = ingot !== id && depth > 0 && (o.of === ingot || !Inv.has(bot, ingot));
  if (rec && !NO_CRAFT.has(id) && !loop) {
    if (yield* craftUp(bot, rec, n, sub)) return true;
  }
  if (SMELT_FROM[id]) {
    if (yield* smeltUp(bot, id, n, sub)) return true;
  }
  if (SOURCES[id] && (!SOURCES[id].dim || SOURCES[id].dim === bot.entity.dimension.id)) {
    if (yield* gatherBlocks(bot, id, n, SOURCES[id], sub)) return true;
  }
  if (HUNT[id]) return yield* hunt(bot, HUNT[id], id, n, sub);
  if (rec && NO_CRAFT.has(id)) return yield* craftUp(bot, rec, n, sub);
  return Inv.count(bot, id) >= n;
}

/** Planks from whatever logs it has (getting logs first). @param {any} bot @param {number} n @param {any} o */
function* makePlanks(bot, n, o) {
  for (let pass = 0; pass < 3; pass++) {
    const have = Inv.count(bot, "planks");
    if (have >= n) return true;
    const logs = Math.ceil((n - have) / 4);
    if (Inv.count(bot, "log") < logs && !(yield* gatherBlocks(bot, "log", logs, SOURCES.log, o))) {
      if (Inv.count(bot, "log") === 0) return false;
    }
    for (const log of Inv.idsOf(bot, "log")) {
      const rec = D.RECIPES.find((r) => r.out === D.planksOf(log));
      if (!rec) continue;
      const times = Math.min(Inv.count(bot, log), Math.ceil((n - Inv.count(bot, "planks")) / 4));
      if (times > 0) yield* S.craft(bot, rec, times);
      if (Inv.count(bot, "planks") >= n) return true;
    }
  }
  return Inv.count(bot, "planks") >= n;
}

/**
 * Craft until it has n: get each ingredient (crafting sub-parts first), a table if the recipe
 * needs one (one it knows nearby, or a new one), then craft.
 * @param {any} bot @param {D.Recipe} rec @param {number} n @param {any} o
 */
function* craftUp(bot, rec, n, o) {
  const times = Math.ceil((n - Inv.count(bot, rec.out)) / rec.n);
  if (times <= 0) return true;
  for (let pass = 0; pass < 4; pass++) {
    const miss = S.missingFor(bot, rec, times);
    if (!miss.length) break;
    for (const [want, k] of miss) {
      if (!(yield* obtain(bot, want, Inv.count(bot, want) + k, o))) return false;
    }
  }
  if (S.missingFor(bot, rec, times).length) return false;
  if (rec.table && !nearStation(bot, "minecraft:crafting_table") && !Inv.has(bot, m("crafting_table"))) {
    // four planks make a new one sooner than it takes to walk back to the last
    const spare = Inv.count(bot, "planks") - (rec.needs.planks ?? 0) * times + (Inv.count(bot, "log") - (rec.needs.log ?? 0) * times) * 4;
    const last = S.knownStations(bot, "minecraft:crafting_table", 32)[0];
    const far = last ? B.dist(last.pos, bot.entity.location) : Infinity;
    if (!(far < (spare >= 4 ? 12 : 33) && (yield* S.station(bot, "minecraft:crafting_table")))) {
      // (keeping enough for the recipe when making the table)
      if (!(yield* obtain(bot, m("crafting_table"), 1, o))) return false;
      if (S.missingFor(bot, rec, times).length) return yield* craftUp(bot, rec, n, o);
    }
  }
  // (a table it puts down stays where it is, for next time)
  const ok = yield* S.craft(bot, rec, times);
  return ok && Inv.count(bot, rec.out) >= n;
}

/** Is there a station within reach (or close by)? @param {any} bot @param {string} id */
export function nearStation(bot, id) {
  return S.findBlocks(bot.entity.dimension, bot.entity.location, [id], 6, 3).length > 0;
}

/**
 * For a big batch: more furnaces to put side by side (eight stones each), if it has stone to spare.
 * @param {any} bot @param {number} n
 */
function* moreFurnaces(bot, n) {
  const have = S.findBlocks(bot.entity.dimension, bot.entity.location, list("furnace", "lit_furnace"), 8, 3).length + Inv.count(bot, m("furnace"));
  const k = Math.min(S.furnacesFor(n) - have, Math.floor((Inv.count(bot, "stone_tool") - 5) / 8));
  if (k <= 0) return;
  // (with no table about: four planks, if it has them on it)
  if (!nearStation(bot, "minecraft:crafting_table") && !Inv.has(bot, m("crafting_table")) &&
      !(Inv.count(bot, "planks") + Inv.count(bot, "log") * 4 >= 4 && (yield* obtain(bot, m("crafting_table"), 1, { depth: 5, deadline: system.currentTick + 200 })))) return;
  yield* S.craft(bot, /** @type {any} */ (D.recipeFor(m("furnace"))), k);
}

/**
 * Smelt until it has n of an output: the inputs, a furnace and fuel first.
 * @param {any} bot @param {string} out @param {number} n @param {any} o
 */
function* smeltUp(bot, out, n, o) {
  const meanwhile = (at, until) => busyNear(bot, at, until);
  // some it left in its furnaces (all of them), when something came between
  const jobs = (bot.smelting ?? []).filter((j) => j.id === out && j.dim === bot.entity.dimension.id && B.dist(j.pos, bot.entity.location) < 64);
  if (jobs.length) {
    yield* S.tend(bot, jobs, { meanwhile });
    // (none it can't get to any more)
    bot.smelting = (bot.smelting ?? []).filter((j) => !jobs.includes(j) || j.ready > system.currentTick);
  }
  const need = n - Inv.count(bot, out);
  if (need <= 0) return true;
  let input = SMELT_FROM[out].find((i) => Inv.count(bot, i) >= need);
  if (!input && out === m("charcoal")) {
    // (and one more for the fire)
    if (!(yield* obtain(bot, "log", Inv.count(bot, "log") + need + (Inv.count(bot, "planks") < 3 ? 1 : 0), o))) return false;
    input = Inv.idsOf(bot, "log")[0];
  }
  if (!input) {
    // the cheapest input it can get
    for (const i of SMELT_FROM[out]) {
      if (/_ore$/.test(i) || i === m("stone")) continue;
      if (yield* obtain(bot, i, Inv.count(bot, i) + need, o)) {
        input = i;
        break;
      }
    }
  }
  if (!input) return false;
  if (!nearStation(bot, "minecraft:furnace") && !nearStation(bot, "minecraft:lit_furnace") && !Inv.has(bot, m("furnace"))) {
    // eight stones make a new one sooner than it takes to walk back to the last
    const last = S.knownStations(bot, "minecraft:furnace", 32)[0];
    const far = last ? B.dist(last.pos, bot.entity.location) : Infinity;
    if (!(far < (Inv.count(bot, "stone_tool") >= 8 ? 12 : 33) && (yield* S.station(bot, "minecraft:furnace")))) {
      if (!(yield* obtain(bot, m("furnace"), 1, o))) return false;
    }
  }
  // all the raw metal it has goes in at once: there's always more to make of it
  let left = /^minecraft:raw_/.test(input) ? Math.max(need, Math.min(32, Inv.count(bot, input))) : need;
  yield* moreFurnaces(bot, left);
  // fuel: coal it has, or planks (a plank smelts one and a half items)
  const coal = Inv.count(bot, "coal");
  if (coal * 8 < left && Inv.count(bot, "planks") * 1.5 < left && Inv.count(bot, "log") * 1.5 < left) {
    if (!(yield* obtain(bot, "planks", Math.ceil(left / 1.5) + 1, o))) return false;
  }
  for (let k = 0; k < 6 && left > 0; k++) {
    // one kind of log at a time: what it has most of, and a few more if some went into its tools
    if (out === m("charcoal") || !Inv.count(bot, input)) {
      input = SMELT_FROM[out].reduce((a, b) => (Inv.count(bot, b) > Inv.count(bot, a) ? b : a));
    }
    const batch = Math.min(left, 64, Inv.count(bot, input));
    if (batch <= 0) {
      if (out !== m("charcoal") || timeUp(o) || !(yield* obtain(bot, "log", left, o))) break;
      continue;
    }
    const had = Inv.count(bot, out);
    if (!(yield* S.smelt(bot, input, batch, { meanwhile }))) break;
    left -= Inv.count(bot, out) - had;
    if (Inv.count(bot, out) >= n) break;
  }
  return Inv.count(bot, out) >= n;
}

// ---------------------------------------------------------------- its chests at home
/**
 * Take what it needs from its chests at home, if they hold some and home isn't far.
 * @param {any} bot @param {string} id @param {number} n
 */
function* fromStash(bot, id, n) {
  const h = bot.home;
  if (!h || !h.stash || h.dim !== bot.entity.dimension.id) return false;
  const have = Object.entries(h.stash).filter(([k, v]) => v > 0 && Inv.matches(k, id)).reduce((s, [, v]) => s + v, 0);
  if (!have || B.dist(h.pos, bot.entity.location) > 96) return false;
  const want = n - Inv.count(bot, id);
  doing(bot, "fetching " + nice(id) + " from its chest");
  for (const c of h.chests ?? []) {
    const got = yield* S.withdraw(bot, c, id, want);
    noteStash(bot, id, -got, true);
    if (Inv.count(bot, id) >= n) return true;
  }
  // the chests didn't hold what it thought: forget it
  for (const k of Object.keys(h.stash)) if (Inv.matches(k, id)) h.stash[k] = 0;
  return Inv.count(bot, id) >= n;
}
/** @param {any} bot @param {string} id @param {number} delta @param {boolean} [group] */
export function noteStash(bot, id, delta, group = false) {
  const h = bot.home;
  if (!h) return;
  h.stash ??= {};
  if (group) {
    let left = -delta;
    for (const k of Object.keys(h.stash)) {
      if (left <= 0) break;
      if (!Inv.matches(k, id)) continue;
      const take = Math.min(left, h.stash[k]);
      h.stash[k] -= take;
      left -= take;
    }
    return;
  }
  h.stash[id] = Math.max(0, (h.stash[id] ?? 0) + delta);
}

// ---------------------------------------------------------------- mining
const NEIGH = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const mid = (p) => ({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 });
/** Could it see this block from where it is (a face turned its way open to air, water or lava, or right by it)? @param {any} bot @param {Vector3} p */
export function noticed(bot, p) {
  const dim = bot.entity.dimension;
  const eye = B.eye(bot);
  if (B.dist(eye, mid(p)) < 2.5) return true;
  for (const [dx, dy, dz] of NEIGH) {
    if ((eye.x - p.x - 0.5) * dx + (eye.y - p.y - 0.5) * dy + (eye.z - p.z - 0.5) * dz <= 0.5) continue;
    const k = D.blockInfo(B.idAt(dim, { x: p.x + dx, y: p.y + dy, z: p.z + dz })).kind;
    if (k === "air" || k === "pass" || k === "liquid" || k === "lava" || k === "climb") return true;
  }
  return false;
}
/** Can it see the tree a log is part of: the log itself, or the leaves about it? @param {any} bot @param {Vector3} p */
function treeSeen(bot, p) {
  const eye = B.eye(bot);
  const c = mid(p);
  const d = B.dist(eye, c);
  try {
    const hit = bot.entity.dimension.getBlockFromRay(eye, { x: (c.x - eye.x) / d, y: (c.y - eye.y) / d, z: (c.z - eye.z) / d },
      { maxDistance: d, includeLiquidBlocks: false, includePassableBlocks: false })?.block;
    if (!hit) return true;
    return D.GROUPS.log.includes(hit.typeId) || (/leaves/.test(hit.typeId) && B.dist(mid(hit.location), c) < 5);
  } catch {
    return false;
  }
}
/** Does lava touch this block (mining it would let it out)? @param {any} dim @param {Vector3} p */
function lavaBy(dim, p) {
  return NEIGH.some(([dx, dy, dz]) => /lava/.test(B.idAt(dim, { x: p.x + dx, y: p.y + dy, z: p.z + dz })));
}
/** Valuable ores a player always stops to mine when it sees them. */
export const GOOD_ORES = list("diamond_ore", "deepslate_diamond_ore", "iron_ore", "deepslate_iron_ore", "gold_ore", "deepslate_gold_ore",
  "coal_ore", "deepslate_coal_ore", "lapis_ore", "deepslate_lapis_ore", "redstone_ore", "deepslate_redstone_ore", "emerald_ore",
  "deepslate_emerald_ore", "ancient_debris", "nether_gold_ore", "quartz_ore");
const ORE = /_ore$|ancient_debris/;

/** What it checks of a block before it goes for it. @param {any} bot */
function chooser(bot) {
  const dim = bot.entity.dimension;
  const protect = S.protector(bot);
  const now = system.currentTick;
  const f = B.feet(bot);
  bot.badBlocks ??= new Map();
  return (p) => {
    if ((bot.badBlocks.get(B.key(p)) ?? 0) > now) return false;
    // never the block it stands on (a player doesn't dig straight down under itself)
    if (p.x === f.x && p.z === f.z && p.y < f.y) return false;
    const id = B.idAt(dim, p);
    const tree = D.GROUPS.log.includes(id);
    if (!noticed(bot, p) && !(tree && treeSeen(bot, p))) return false;
    if (protect(p.x, p.y, p.z, id)) return false;
    // a bot can't harvest it: don't bother
    if (D.blockInfo(id).tier && !Inv.canHarvestWith(bot, id)) return false;
    return !lavaBy(dim, p) && (S.canSee(bot, p) || (tree && treeSeen(bot, p)));
  };
}

/**
 * The nearest block of these kinds it can see and may mine (not someone's build, not one it
 * failed at a moment ago), looking at no more than `most` of them.
 * @param {any} bot @param {string[]} ids @param {number} r @param {number} [rv] @param {number} [most]
 */
export function nextBlock(bot, ids, r, rv = Math.min(8, r), most = 60) {
  const fits = chooser(bot);
  let n = 0;
  for (const p of S.findBlocks(bot.entity.dimension, bot.entity.location, ids, r, rv)) {
    if (fits(p)) return p;
    if (++n >= most) break;
  }
  return undefined;
}
/**
 * The same, looking close by first and then further, a few dozen blocks a tick (there's a lot of
 * stone in the world to look over).
 * @param {any} bot @param {string[]} ids @param {number} r @param {number} [rv] @param {(p: Vector3) => boolean} [not] ones it leaves
 * @returns {Generator<undefined, Vector3 | undefined>}
 */
export function* seek(bot, ids, r, rv = Math.min(8, r), not = undefined) {
  const tried = new Set();
  let n = 0;
  for (const rr of r > 8 ? [5, r] : [r]) {
    let here = 0;
    for (const p of S.findBlocks(bot.entity.dimension, bot.entity.location, ids, rr, Math.min(rv, rr))) {
      const k = B.key(p);
      if (tried.has(k)) continue;
      tried.add(k);
      if (not?.(p)) continue;
      if (chooser(bot)(p)) return p;
      if (++here >= 240) break;
      if (++n % 30 === 0) yield;
    }
  }
  return undefined;
}
/** Mark a block it couldn't get to, for a while. @param {any} bot @param {Vector3} p */
function bad(bot, p) {
  bot.badBlocks ??= new Map();
  bot.badBlocks.set(B.key(p), system.currentTick + 2400);
  if (bot.badBlocks.size > 200) bot.badBlocks.delete(bot.badBlocks.keys().next().value);
}

const G_TIER = (bot) => pickTier(bot);
/** Things a player gathers by the stack. */
const BULK = new Set(["log", m("cobblestone"), m("cobbled_deepslate"), m("dirt"), m("sand"), m("netherrack"), m("blackstone")]);

/** Make sure it has a pickaxe good enough for these blocks. @param {any} bot @param {string[]} blocks @param {any} o */
function* toolFor(bot, blocks, o) {
  const tier = tierFor(blocks);
  if (!tier || pickTier(bot) >= tier) return true;
  return yield* obtain(bot, pickFor(bot, tier), 1, { ...o, depth: Math.min(o?.depth ?? 0, 4) });
}
/** The pickaxe to make for a tier (or better): stone rather than wood, once it has stone. @param {any} bot @param {number} tier */
export function pickFor(bot, tier) {
  return PICKS[tier <= 1 && Inv.count(bot, "stone_tool") >= 3 ? 2 : Math.max(1, tier)];
}
/** Blocks its pickaxes can still break. @param {any} bot */
function digsLeft(bot) {
  let n = 0;
  for (const { item } of Inv.stacks(bot)) {
    const t = D.toolInfo(item.typeId);
    if (t.type === "pickaxe") n += Inv.durabilityLeft(item) * (D.USES[t.material ?? ""] ?? 59);
  }
  return n;
}
/**
 * Before it goes deep: a pickaxe that'll last (or a spare one), some wood to make another, a
 * table and torches down there, and something to eat, if there's an animal about.
 * @param {any} bot @param {any} o
 */
function* provision(bot, o) {
  const sub = { ...o, depth: Math.min(o?.depth ?? 0, 4) };
  const wood = () => Inv.count(bot, "planks") + Inv.count(bot, "log") * 4;
  if (wood() < 8 && !underground(bot) && !isNight()) yield* gatherBlocks(bot, "log", Inv.count(bot, "log") + 3, SOURCES.log, { ...sub, deadline: system.currentTick + 1200 });
  if (digsLeft(bot) < 140 && Inv.count(bot, "stone_tool") >= 3 && wood() >= 1 + (nearStation(bot, "minecraft:crafting_table") || Inv.has(bot, m("crafting_table")) ? 0 : 4)) {
    yield* craftUp(bot, /** @type {any} */ (D.recipeFor(PICKS[2])), Inv.count(bot, PICKS[2]) + 1, sub);
  }
  if (Inv.count(bot, "food") < 3 && !underground(bot) && !isNight() && findPrey(bot, [...Sense.FOOD_ANIMALS], 24)) {
    yield* getFood(bot, 4, { ...sub, deadline: system.currentTick + 1500 });
  }
}
/** Has it a weapon worth the name (a stone sword, or better)? @param {any} bot */
export function armed(bot) {
  const w = Inv.bestWeapon(bot);
  return !!w && D.toolInfo(w).damage >= 5;
}
/** Has it no weapon, and all it takes for a stone sword on it? @param {any} bot */
export function canArm(bot) {
  if (armed(bot) || system.currentTick - (bot.swordTriedAt ?? -1e9) < 600 || Inv.count(bot, "stone_tool") < 2) return false;
  const planks = Inv.count(bot, "planks") + Inv.count(bot, "log") * 4;
  const stick = Inv.has(bot, m("stick"));
  const table = nearStation(bot, "minecraft:crafting_table") || Inv.has(bot, m("crafting_table"));
  return planks >= (stick ? 0 : 2) + (table ? 0 : 4);
}
/** A stone sword, made on the spot from what it has on it. @param {any} bot */
export function* armItself(bot) {
  if (!canArm(bot)) return false;
  bot.swordTriedAt = system.currentTick;
  return yield* craftUp(bot, /** @type {any} */ (D.recipeFor(m("stone_sword"))), 1, { depth: 5, deadline: system.currentTick + 600 });
}
/** Down a mine with no pickaxe left: another one, made on the spot from what it has on it. @param {any} bot */
S.hooks.pickaxe = function* (bot) {
  const now = system.currentTick;
  if (pickTier(bot) > 0 || now - (bot.pickTriedAt ?? -1e9) < 600 || Inv.count(bot, "stone_tool") < 3) return false;
  const planks = Inv.count(bot, "planks") + Inv.count(bot, "log") * 4;
  const table = nearStation(bot, "minecraft:crafting_table") || Inv.has(bot, m("crafting_table"));
  if (planks + Inv.count(bot, m("stick")) / 2 < 1 + (table ? 0 : 4)) return false;
  bot.pickTriedAt = now;
  return yield* craftUp(bot, /** @type {any} */ (D.recipeFor(PICKS[2])), 1, { depth: 5, deadline: now + 600 });
};
/** Iron it still needs for the gear it's after, past what it has: one trip down does for several things. @param {any} bot */
export function ironWanted(bot) {
  let n = 0;
  if (pickTier(bot) < 3) n += 3;
  if (!hasAsGood(bot, m("iron_sword"))) n += 2;
  if (!Inv.has(bot, m("shield"))) n += 1;
  if (!Inv.has(bot, (id) => /bucket$/.test(id))) n += 3;
  const worn = new Set();
  for (const { item } of Inv.stacks(bot)) {
    const a = D.armorInfo(item.typeId);
    if (a && D.sturdy(a.material)) worn.add(a.slot);
  }
  for (const [slot, k] of /** @type {Array<[string, number]>} */ ([["helmet", 5], ["chestplate", 8], ["leggings", 7], ["boots", 4]])) if (!worn.has(slot)) n += k;
  return n - Inv.count(bot, m("iron_ingot")) - Inv.count(bot, m("raw_iron"));
}

/**
 * Mine blocks of a kind until it has n of the item they drop: ones in sight first, then the
 * rest of a tree, strip-mining at the ore's height, or wandering to find more.
 * @param {any} bot @param {string} item @param {number} n
 * @param {{blocks: string[], y?: number, dim?: string, r?: number, noStrip?: boolean, depth?: number}} spec @param {any} o
 */
export function* gatherBlocks(bot, item, n, spec, o) {
  if (!bot.world.build) return false;
  if (spec.dim && spec.dim !== bot.entity.dimension.id) return false;
  if (!(yield* toolFor(bot, spec.blocks, o))) return false;
  let misses = 0;
  let strips = 0;
  const r = spec.r ?? 16;
  // common blocks, and iron: a player takes plenty while it's at it (its first few logs and
  // stones come slowly: just enough for its first tools)
  const had = Inv.count(bot, item);
  const first = pickTier(bot) <= 1;
  // (with a table in its pocket three stones make the better pickaxe on the spot, for the rest)
  const quick = first && item !== "log" && Inv.has(bot, m("crafting_table"));
  const goal = o.just ? n : item === m("raw_iron") ? had + Math.max(n - had, Math.min(16, ironWanted(bot)))
    : BULK.has(item) ? Math.max(n, had + (item === "log" ? (first && !had ? 0 : 6) : quick ? 0 : first ? 8 : 16)) : n;
  while (Inv.count(bot, item) < goal) {
    if (timeUp(o) || bot.abort) return Inv.count(bot, item) >= n;
    if (Inv.freeSlots(bot) === 0) yield* S.tossJunk(bot);
    // its pickaxe broke: a new one first
    if (!(yield* toolFor(bot, spec.blocks, o))) return Inv.count(bot, item) >= n;
    const p = yield* seek(bot, spec.blocks, r);
    if (!p && Inv.count(bot, item) >= n) return true;
    if (p) {
      misses = 0;
      if (item === "log") yield* fellTree(bot, p, spec.blocks);
      // (flint: one gravel in ten has it)
      else yield* mineCluster(bot, p, spec.blocks, item === m("flint") ? 10 : ORE.test(B.idAt(bot.entity.dimension, p)) ? 16 : goal - Inv.count(bot, item));
      continue;
    }
    // ores: dig down to where they are; stone: just under the ground
    if ((spec.y !== undefined || spec.depth) && !spec.noStrip && strips < 3) {
      strips++;
      const at = spec.y ?? B.feet(bot).y - (spec.depth ?? 5);
      if (yield* stripMine(bot, { ...spec, y: at }, item, goal, o)) return true;
      if (Inv.count(bot, item) >= n) return true;
      continue;
    }
    if (++misses > 5) return false;
    if (underground(bot)) yield* toSurface(bot);
    if (!(yield* explore(bot, { far: 48 }))) misses++;
  }
  return true;
}

/**
 * A tree: its trunk from the bottom up, standing where the bottom log was for the high ones, then
 * what fell. Returns how many logs it cut.
 * @param {any} bot @param {Vector3} first @param {string[]} ids
 */
export function* fellTree(bot, first, ids) {
  const dim = bot.entity.dimension;
  const isLog = (p) => ids.includes(B.idAt(dim, p));
  const foot = { ...first };
  while (first.y - foot.y < 12 && isLog({ ...foot, y: foot.y - 1 })) foot.y--;
  // the logs that hang together with it, lowest first (not the house it leans on)
  const logs = [foot];
  const known = new Set([B.key(foot)]);
  for (let i = 0; i < logs.length && logs.length < 24; i++) {
    const p = logs[i];
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const q = { x: p.x + dx, y: p.y + dy, z: p.z + dz };
          if (known.has(B.key(q))) continue;
          known.add(B.key(q));
          if (Math.abs(q.x - foot.x) <= 3 && Math.abs(q.z - foot.z) <= 3 && isLog(q) && S.ofTree(dim, q.x, q.y, q.z)) logs.push(q);
        }
      }
    }
    if (i % 6 === 5) yield;
  }
  logs.sort((a, b) => a.y - b.y || B.dist(a, foot) - B.dist(b, foot));
  let n = 0;
  let under = false;
  for (const q of logs) {
    if (bot.abort) break;
    if (!isLog(q)) continue;
    if (n === 0) {
      if (!(yield* S.mineBlock(bot, q, { noCollect: true }))) {
        for (const l of logs) bad(bot, l);
        return 0;
      }
      n++;
      continue;
    }
    if (B.dist(B.eye(bot), mid(q)) > 4.4 && !under) {
      under = true;
      yield* S.goTo(bot, { ...foot, r: 0.2 }, { tries: 1, maxNodes: 200, noPlace: true });
    }
    if (B.dist(B.eye(bot), mid(q)) > 4.4) continue;
    if (yield* S.mineBlock(bot, q, { pathing: true, noCollect: true })) n++;
  }
  // (what's left of a tall one is out of its reach)
  for (const q of logs) if (isLog(q)) bad(bot, q);
  yield* S.collect(bot, mid(foot), 6, 60 + n * 14);
  return n;
}

/**
 * A block and the rest of its kind about it: a whole vein of ore, or as much of a face of stone
 * as it can reach from where it stands. It picks the lot up at the end. Returns how many it broke.
 * @param {any} bot @param {Vector3} first @param {string[]} ids @param {number} [max]
 */
export function* mineCluster(bot, first, ids, max = 12) {
  const dim = bot.entity.dimension;
  const vein = ORE.test(B.idAt(dim, first));
  const kinds = vein ? ids.filter((id) => ORE.test(id)) : ids;
  let n = 0;
  /** @type {Vector3 | undefined} */
  let p = first;
  while (p && n < Math.max(1, max) && !bot.abort) {
    if (!(yield* S.mineBlock(bot, p, { noCollect: true }))) {
      bad(bot, p);
      break;
    }
    n++;
    const fits = chooser(bot);
    const eye = B.eye(bot);
    const f = B.feet(bot);
    /** @type {Vector3[]} */
    const next = [];
    if (vein) {
      // whatever touches the one it just broke
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const q = { x: p.x + dx, y: p.y + dy, z: p.z + dz };
        if (kinds.includes(B.idAt(dim, q))) next.push(q);
      }
    }
    if (!next.length) {
      for (const q of S.findBlocks(dim, { ...eye, y: f.y + 1 }, kinds, 3, vein ? 3 : 2)) {
        // (a face of stone: not the floor it stands on)
        if (B.dist(eye, mid(q)) <= 4.3 && (vein || q.y >= f.y)) next.push(q);
      }
    }
    next.sort((a, b) => B.dist(mid(a), eye) - B.dist(mid(b), eye));
    p = next.slice(0, 20).find(fits);
  }
  if (n) yield* S.collect(bot, mid(first), 6, 30 + n * 14);
  return n;
}

/**
 * Mine every good ore it can see right now (further off in a cave, where the walls show more).
 * True when it has n of item.
 * @param {any} bot @param {any} spec @param {string} item @param {number} n
 */
function* mineSeen(bot, spec, item, n) {
  const ids = [...new Set([...spec.blocks, ...GOOD_ORES])];
  const common = !spec.blocks.some((b) => ORE.test(b));
  for (let k = 0; k < 12; k++) {
    if (Inv.count(bot, item) >= n) return true;
    const p = nextBlock(bot, common ? ids : ids.filter((id) => ORE.test(id) || id === m("obsidian")), 9, 5);
    if (!p) break;
    yield* mineCluster(bot, p, ids, ORE.test(B.idAt(bot.entity.dimension, p)) ? 16 : n - Inv.count(bot, item));
  }
  return Inv.count(bot, item) >= n;
}

/**
 * Something useful to do close to a furnace while it works: ore, a tree, stone, an animal for its
 * supper. Ends when it's time to go back, or there's nothing to do.
 * @param {any} bot @param {Vector3} at @param {number} until
 */
export function* busyNear(bot, at, until) {
  const near = (p) => B.flat(p, at) < 24 && Math.abs(p.y - at.y) < 9;
  const was = bot.doing;
  let dug = false;
  for (let k = 0; k < 30 && until - system.currentTick > 60 && !bot.abort; k++) {
    let p = pickTier(bot) >= 1 ? nextBlock(bot, GOOD_ORES, 12, 5) : undefined;
    if (p && near(p)) {
      yield* mineCluster(bot, p, GOOD_ORES, 16);
      continue;
    }
    if (until - system.currentTick > 200 && Inv.count(bot, "log") < 24 && !isNight()) {
      p = yield* seek(bot, SOURCES.log.blocks, 16);
      if (p && near(p)) {
        yield* fellTree(bot, p, SOURCES.log.blocks);
        continue;
      }
    }
    const prey = Inv.count(bot, "food") < 12 && !isNight() ? findPrey(bot, [...Sense.FOOD_ANIMALS], 20) : undefined;
    if (prey && near(prey.location)) {
      const r = yield* C.fight(bot, prey, { giveUp: 24, ticks: 300 });
      if (r === "killed") yield* S.collect(bot, bot.lastTargetPos ?? prey.location, 6, 60);
      else (bot.ignore ??= new Map()).set(prey.id, system.currentTick + 600);
      continue;
    }
    if (pickTier(bot) >= 1 && Inv.count(bot, "stone_tool") < 64) {
      p = yield* seek(bot, STONES, 10);
      if (p && near(p)) {
        yield* mineCluster(bot, p, STONES, 12);
        continue;
      }
    }
    // nothing about up here: stone from under its feet (there's always something to build)
    if (!dug && pickTier(bot) >= 1 && until - system.currentTick > 260 && Inv.count(bot, "stone_tool") < 64 && !underground(bot) &&
        bot.world.build && bot.entity.dimension.id === "minecraft:overworld" && digsLeft(bot) > 60) {
      dug = true;
      const stone = m("cobblestone");
      yield* stripMine(bot, { ...SOURCES[stone], y: B.feet(bot).y - 5 }, stone, Math.min(74, Inv.count(bot, stone) + 48), { deadline: until - 80, just: true });
      bot.doing = was;
      continue;
    }
    // down a mine: on with a tunnel, for what it might show
    if (underground(bot) && pickTier(bot) >= 1 && until - system.currentTick > 160 && B.dist(bot.entity.location, at) < 18 && digsLeft(bot) > 40) {
      const f = B.feet(bot);
      let dir = CARD[(bot.mineDir ?? 0) % 4];
      if (wetAhead(bot, f, dir, 5)) dir = CARD[((bot.mineDir ?? 0) + 1) % 4];
      if (!wetAhead(bot, f, dir, 5) && (yield* S.goTo(bot, { x: f.x + dir.x * 5, y: f.y, z: f.z + dir.z * 5, r: 0.5 }, { tries: 1, maxNodes: 500 }))) continue;
    }
    bot.doing = was;
    return false;
  }
  bot.doing = was;
  return true;
}
const STONES = list("stone", "cobblestone", "deepslate", "blackstone");
/** Is it night (when the surface is no place to wander about)? */
export function isNight() {
  const t = world.getTimeOfDay();
  return t >= 12800 && t <= 23200;
}

const CARD = [{ x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, { x: 0, z: -1 }];
/** Which spots underground it has already looked about (five blocks a side), for a while. @param {any} bot @param {Vector3} p */
function beenTo(bot, p) {
  const seen = (bot.caves ??= new Map());
  seen.set(`${Math.floor(p.x / 5)},${Math.floor(p.y / 5)},${Math.floor(p.z / 5)}`, system.currentTick + 12000);
  if (seen.size > 300) seen.delete(seen.keys().next().value);
}
/**
 * An open spot in a cave close by that it hasn't looked at yet, best near the height it wants to
 * be at.
 * @param {any} bot @param {number} y
 */
function caveSpot(bot, y) {
  const dim = bot.entity.dimension;
  const l = bot.entity.location;
  const now = system.currentTick;
  const seen = (bot.caves ??= new Map());
  const open = (q) => D.isPassable(B.idAt(dim, q));
  let best;
  let bestScore = Infinity;
  for (let k = 0; k < 40; k++) {
    const a = Math.random() * Math.PI * 2;
    const r = 5 + Math.random() * 13;
    const q = { x: Math.floor(l.x + Math.cos(a) * r), y: Math.floor(l.y + (Math.random() * 2 - 1) * 9), z: Math.floor(l.z + Math.sin(a) * r) };
    if (!open(q)) continue;
    // down to its floor
    for (let d = 0; d < 5 && open({ ...q, y: q.y - 1 }); d++) q.y--;
    if (!D.isFloor(B.idAt(dim, { ...q, y: q.y - 1 })) || !open({ ...q, y: q.y + 1 })) continue;
    if ((seen.get(`${Math.floor(q.x / 5)},${Math.floor(q.y / 5)},${Math.floor(q.z / 5)}`) ?? 0) > now) continue;
    if (/water|lava|fire/.test(B.idAt(dim, q)) || !B.roofed(dim, q)) continue;
    const score = B.dist(q, l) + Math.abs(q.y - y) * 0.7;
    if (score < bestScore) {
      bestScore = score;
      best = q;
    }
  }
  return best;
}
/** Is it fit to go poking about in the dark (healthy, and with something to fight with)? @param {any} bot */
function fitForCaves(bot) {
  const w = Inv.bestWeapon(bot);
  return B.health(bot) >= 13 && !!w && D.toolInfo(w).damage >= 5;
}
/**
 * Look about a cave it has broken into: from one spot it hasn't seen to the next, mining the ore
 * that shows in the walls, with a torch now and then. True when it has n of item.
 * @param {any} bot @param {any} spec @param {string} item @param {number} n @param {any} o @param {number} y
 */
function* caving(bot, spec, item, n, o, y) {
  let fails = 0;
  for (let k = 0; k < 16 && fails < 3; k++) {
    if (timeUp(o) || bot.abort || !fitForCaves(bot) || pickTier(bot) < tierFor(spec.blocks)) return false;
    if (yield* mineSeen(bot, spec, item, n)) return true;
    const to = caveSpot(bot, y);
    if (!to) return false;
    doing(bot, "exploring a cave for " + nice(item));
    beenTo(bot, to);
    const from = { ...bot.entity.location };
    const ids = [...new Set([...spec.blocks, ...GOOD_ORES])].filter((id) => ORE.test(id));
    let t = 0;
    const ok = yield* S.goTo(bot, { ...to, r: 1.5 }, { tries: 1, maxNodes: 1200, interrupt: () => ++t % 14 === 0 && !!nextBlock(bot, ids, 8, 4, 12) });
    beenTo(bot, bot.entity.location);
    if (!ok && B.dist(from, bot.entity.location) < 3) fails++;
    if (k % 2 === 1 && Inv.has(bot, m("torch"))) yield* torchHere(bot);
  }
  return Inv.count(bot, item) >= n;
}

/** Shut itself in: a block in every gap about it, so nothing walks in on it from behind. @param {any} bot */
export function* sealIn(bot) {
  const dim = bot.entity.dimension;
  const f = S.footing(bot);
  if (S.scaffoldCount(bot) < 1) return false;
  B.stop(bot);
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1], [0, 2, 0]]) {
    const p = { x: f.x + dx, y: f.y + dy, z: f.z + dz };
    if (D.isPassable(B.idAt(dim, p))) yield* S.placeBlock(bot, p, S.SCAFFOLD);
  }
  return true;
}

/**
 * Strip-mine: down the mine it has, or a staircase down to the ore's height, then a tunnel two
 * blocks high, turning off into branches, mining every ore that shows in the walls and looking
 * about the caves it breaks into.
 * @param {any} bot @param {any} spec @param {string} item @param {number} n @param {any} o
 */
export function* stripMine(bot, spec, item, n, o) {
  const say = "strip-mining for " + nice(item);
  doing(bot, say);
  bot.mineDir ??= Math.floor(Math.random() * 4);
  let fails = 0;
  const dim = bot.entity.dimension;
  const range = dim.heightRange;
  // (for stone: down until there is stone, on a hill as much as on the flat)
  const rock = spec.depth ? rockUnder(bot, spec.blocks) : undefined;
  if (rock) bot.mineDir = rock.dir;
  const y = Math.max(range.min + 6, Math.min(range.max - 8, rock?.y ?? spec.y));
  // something to dig with (a broken pickaxe gets replaced on the spot)
  const tools = function* () {
    // (and something to fight with: what lives down there won't wait for it)
    if (canArm(bot)) yield* armItself(bot);
    if (G_TIER(bot) >= Math.max(1, tierFor(spec.blocks))) return true;
    return yield* toolFor(bot, [...spec.blocks, m("stone")], o);
  };
  const blunt = () => G_TIER(bot) < Math.max(1, tierFor(spec.blocks));
  if (!(yield* tools())) return false;
  if (!spec.depth && B.feet(bot).y - y > 15) yield* provision(bot, o);
  // the mine it dug before, if that's nearer to where it wants to be than here
  let mine = bot.known.mine;
  const deep = B.feet(bot).y;
  if (mine && mine.dim === dim.id && spec.y !== undefined && !spec.depth && B.flat(mine.pos, bot.entity.location) < 110 && deep - y > 12 &&
      Math.abs(mine.pos.y - y) < deep - y - 10) {
    doing(bot, "going back down its mine");
    const ok = (yield* S.goTo(bot, { ...mine.top, r: 3 }, { tries: 3 })) && (yield* S.goTo(bot, { ...mine.pos, r: 3 }, { tries: 3 }));
    if (!ok) bot.known.mine = undefined;
    doing(bot, say);
  }
  mine = bot.known.mine;
  const open = !underground(bot);
  const way = open ? B.feet(bot) : bot.lastOpen?.dim === dim.id ? bot.lastOpen.pos : undefined;
  // (where the tunnel has got to: that's where it'll go on next time)
  const note = () => {
    beenTo(bot, bot.entity.location);
    if (dim.id !== "minecraft:overworld" || B.feet(bot).y > 40) return;
    const pos = B.feet(bot);
    if (bot.known.mine?.dim === dim.id && B.flat(bot.known.mine.pos, pos) < 60) bot.known.mine.pos = pos;
    else if (way && B.flat(way, pos) < 100) bot.known.mine = { dim: dim.id, top: way, pos };
  };
  const caves = function* () {
    if (spec.depth || !fitForCaves(bot) || !underground(bot) || !caveSpot(bot, y)) return false;
    const ok = yield* caving(bot, spec, item, n, o, y);
    doing(bot, say);
    return ok;
  };
  // down (or up) the staircase, to the very height (a tunnel a block too high runs through dirt)
  let shut = !isNight() || !open;
  for (let leg = 0; leg < 24 && B.feet(bot).y !== y; leg++) {
    if (timeUp(o) || bot.abort) return false;
    if (!(yield* tools())) return false;
    let f = B.feet(bot);
    // (at night the first few steps, then a block behind it: nothing follows it down)
    const dy = Math.max(shut ? -10 : -4, Math.min(10, y - f.y));
    // not down into a lake or a river (it would be digging under water, out of air): a way down
    // that stays dry, from dry ground
    if (dy < 0) {
      for (let k = 0; k < 4 && !dryWay(bot, f, CARD[bot.mineDir], dy); k++) bot.mineDir = (bot.mineDir + 1) % 4;
      if (bot.inWater || !dryWay(bot, f, CARD[bot.mineDir], dy)) {
        if (!(yield* toDryGround(bot)) || ++fails > 4) return false;
        continue;
      }
    }
    f = B.feet(bot);
    const dir = CARD[bot.mineDir];
    const goal = { x: f.x + dir.x * (Math.abs(dy) + 1), y: f.y + dy, z: f.z + dir.z * (Math.abs(dy) + 1), r: Math.abs(dy) <= 2 ? 0.5 : 1 };
    const ok = yield* S.goTo(bot, goal, { tries: 2, weight: 5, maxNodes: 2500, interrupt: blunt });
    if (blunt()) continue;
    note();
    if (!shut && ok) {
      shut = true;
      if (B.roofed(dim, bot.entity.location)) yield* sealIn(bot);
    }
    if (yield* mineSeen(bot, spec, item, n)) return true;
    if (yield* caves()) return true;
    if (!ok && B.feet(bot).y === f.y) {
      bot.mineDir = (bot.mineDir + 1) % 4;
      if (++fails > 4) return false;
    }
  }
  // the tunnel
  for (let seg = 0; seg < 16; seg++) {
    if (timeUp(o) || bot.abort) return false;
    if (!(yield* tools())) return false;
    if (Inv.freeSlots(bot) <= 1) yield* S.tossJunk(bot, [...Inv.JUNK, [m("cobblestone"), 64], [m("cobbled_deepslate"), 32], [m("netherrack"), 32]]);
    const f = B.feet(bot);
    const dir = CARD[bot.mineDir];
    const wet = wetAhead(bot, f, dir, 6);
    const ok = !wet && (yield* S.goTo(bot, { x: f.x + dir.x * 6, y: f.y, z: f.z + dir.z * 6, r: 0.5 }, { tries: 2, maxNodes: 900, interrupt: blunt }));
    if (blunt()) continue;
    note();
    if (yield* mineSeen(bot, spec, item, n)) return true;
    if (yield* caves()) return true;
    // out of the side of the hill: that's no mine (down again from here, or somewhere else)
    if (spec.depth && !underground(bot)) return Inv.count(bot, item) >= n;
    if (!ok) bot.mineDir = (bot.mineDir + (Math.random() < 0.5 ? 1 : 3)) % 4;
    else if (seg % 5 === 4) bot.mineDir = (bot.mineDir + (Math.random() < 0.5 ? 1 : 3)) % 4;
    // light the tunnel as it goes
    if (seg % 2 === 1 && Inv.has(bot, m("torch"))) yield* torchHere(bot);
  }
  return Inv.count(bot, item) >= n;
}

/**
 * How deep the stone is under it: the height a staircase down gets into it, the way that's
 * shortest. @param {any} bot @param {string[]} ids @returns {{y: number, dir: number} | undefined}
 */
function rockUnder(bot, ids) {
  const dim = bot.entity.dimension;
  const f = B.feet(bot);
  /** @type {{k: number, y: number, dir: number} | undefined} */
  let best;
  for (let d = 0; d < 4; d++) {
    const i = ((bot.mineDir ?? 0) + d) % 4;
    const dir = CARD[i];
    if (!dryWay(bot, f, dir, -5)) continue;
    for (let k = 1; k <= Math.min(22, (best?.k ?? 23) - 1); k++) {
      if (!ids.includes(B.idAt(dim, { x: f.x + dir.x * k, y: f.y - k, z: f.z + dir.z * k }))) continue;
      best = { k, y: f.y - k - 1, dir: i };
      break;
    }
  }
  return best;
}
/**
 * Does a staircase down from f, along dir, for dy blocks start out of water (none where it
 * would dig, or just over it)?
 * @param {any} bot @param {Vector3} f @param {{x: number, z: number}} dir @param {number} dy
 */
function dryWay(bot, f, dir, dy) {
  const dim = bot.entity.dimension;
  // (the first steps: further down, the way-finding steers round water itself)
  for (let k = 1; k <= Math.min(Math.abs(dy) + 1, 5); k++) {
    for (let h = 0; h <= 2; h++) {
      if (/water/.test(B.idAt(dim, { x: f.x + dir.x * k, y: f.y - k + h, z: f.z + dir.z * k }))) return false;
    }
  }
  return true;
}
/** Is there water or lava in the way of a level tunnel along dir, or right over or under it? @param {any} bot @param {Vector3} f @param {{x: number, z: number}} dir @param {number} far */
function wetAhead(bot, f, dir, far) {
  const dim = bot.entity.dimension;
  for (let k = 1; k <= far; k++) {
    for (let h = -1; h <= 2; h++) if (/water|lava/.test(B.idAt(dim, { x: f.x + dir.x * k, y: f.y + h, z: f.z + dir.z * k }))) return true;
  }
  return false;
}
/** Away from the water about it, to dry ground a dozen blocks off. @param {any} bot */
function* toDryGround(bot) {
  const dim = bot.entity.dimension;
  const f = B.feet(bot);
  const wet = S.findBlocks(dim, f, list("water", "flowing_water"), 8, 4);
  let ax = 0;
  let az = 0;
  for (const p of wet) {
    ax += f.x - p.x;
    az += f.z - p.z;
  }
  const n = Math.hypot(ax, az);
  const dir = n > 0.01 ? { x: ax / n, z: az / n } : CARD[Math.floor(Math.random() * 4)];
  doing(bot, "looking for dry ground to dig down");
  const goal = { x: Math.floor(f.x + dir.x * 12), z: Math.floor(f.z + dir.z * 12), r: 4,
    test: (x, y, z) => Math.hypot(x - (f.x + dir.x * 12), z - (f.z + dir.z * 12)) <= 4 && !/water/.test(B.idAt(dim, { x, y, z })) };
  const ok = yield* S.goTo(bot, goal, { tries: 2, maxNodes: 2000 });
  if (!ok) bot.mineDir = ((bot.mineDir ?? 0) + 1) % 4;
  return ok;
}

/** Put a torch on the floor beside it if it's dark here (no light within 7 blocks). @param {any} bot */
export function* torchHere(bot) {
  const dim = bot.entity.dimension;
  if (dim.id !== "minecraft:overworld") return false;
  if (S.findBlocks(dim, bot.entity.location, list("torch", "lantern", "glowstone", "lava", "shroomlight", "sea_lantern"), 6, 3).length) return false;
  const spot = S.spotNear(bot, 1);
  if (!spot) return false;
  return yield* S.placeBlock(bot, spot, m("torch"));
}

/** Is it down a mine or in a cave (no sky above, and below the ground around)? @param {any} bot */
export function underground(bot) {
  try {
    const dim = bot.entity.dimension;
    return dim.id === "minecraft:overworld" && B.roofed(dim, bot.entity.location);
  } catch {
    return false;
  }
}
/** How far down it is: blocks from its head up to the open sky (99: a long way). @param {any} bot */
function roofOver(bot) {
  const f = B.feet(bot);
  const dim = bot.entity.dimension;
  let top = 0;
  for (let k = 2; k <= 24; k++) {
    const id = B.idAt(dim, { x: f.x, y: f.y + k, z: f.z });
    if (id !== "minecraft:air" && !D.isPassable(id) && !/leaves/.test(id)) top = k;
  }
  return top > 18 ? 99 : top;
}
/** Up to the open air (out of its mine, a staircase up if need be). @param {any} bot */
export function* toSurface(bot) {
  if (bot.entity.dimension.id !== "minecraft:overworld" || !underground(bot)) return true;
  const was = bot.doing;
  doing(bot, "heading up to the surface");
  const ok = yield* upAndOut(bot);
  doing(bot, was);
  return ok;
}
/** @param {any} bot */
function* upAndOut(bot) {
  // back out the way it came in, if it knows it and that isn't far
  if ((yield* S.backOut(bot)) && !underground(bot)) return true;
  const door = bot.lastOpen;
  if (door?.dim === bot.entity.dimension.id && B.dist(door.pos, bot.entity.location) < 90) {
    if ((yield* S.goTo(bot, { ...door.pos, r: 2 }, { tries: 2 })) && !underground(bot)) return true;
  }
  for (let leg = 0; leg < 12 && underground(bot); leg++) {
    const f = B.feet(bot);
    let top;
    try {
      top = bot.entity.dimension.getTopmostBlock({ x: f.x, z: f.z });
    } catch {
      top = undefined;
    }
    const ty = top && top.location.y < f.y + 60 ? top.location.y + 1 : f.y + 10;
    const dir = CARD[bot.mineDir ?? 0];
    const dy = Math.min(10, ty - f.y);
    const ok = yield* S.goTo(bot, { x: f.x + dir.x * (dy + 1), y: f.y + dy, z: f.z + dir.z * (dy + 1), r: 1.5 }, { tries: 2, weight: 4, maxNodes: 2500 });
    if (!ok) bot.mineDir = ((bot.mineDir ?? 0) + 1) % 4;
  }
  return !underground(bot);
}

// ---------------------------------------------------------------- exploring
/** Is there water on top at a spot (a lake, a river)? @param {any} bot @param {number} x @param {number} z */
function wetAt(bot, x, z) {
  try {
    return /water/.test(bot.entity.dimension.getTopmostBlock({ x: Math.floor(x), z: Math.floor(z) })?.typeId ?? "");
  } catch {
    return false;
  }
}
/** How far it takes in the land around it as it goes: the squares (16 by 16) it's seen are no news. */
const SIGHT = 26;
/** @param {any} bot @param {number} x @param {number} z @param {number} [r] */
function markSeen(bot, x, z, r = SIGHT) {
  const dim = bot.entity.dimension.id;
  if (bot.ground?.dim !== dim) bot.ground = { dim, seen: new Set() };
  const seen = bot.ground.seen;
  for (let cx = Math.floor((x - r) / 16); cx <= Math.floor((x + r) / 16); cx++) {
    for (let cz = Math.floor((z - r) / 16); cz <= Math.floor((z + r) / 16); cz++) {
      if (Math.hypot(cx * 16 + 8 - x, cz * 16 + 8 - z) <= r) seen.add(cx * 65536 + cz);
    }
  }
  // (the oldest go first: animals wander, trees grow back)
  if (seen.size > 700) for (const k of seen) {
    seen.delete(k);
    if (seen.size <= 600) break;
  }
}
/** The land it's walking past goes down as seen. @param {any} bot */
export function lookAbout(bot) {
  if (!underground(bot)) markSeen(bot, bot.entity.location.x, bot.entity.location.z);
}
/** How much of the land on a walk that way it hasn't seen. @param {any} bot @param {Vector3} l @param {{x: number, z: number}} f @param {number} far */
function news(bot, l, f, far) {
  const seen = bot.ground?.dim === bot.entity.dimension.id ? bot.ground.seen : undefined;
  const fresh = new Set();
  for (let d = 16; d <= far + 16; d += 16) {
    for (const side of [-16, 0, 16]) {
      const k = Math.floor((l.x + f.x * d - f.z * side) / 16) * 65536 + Math.floor((l.z + f.z * d + f.x * side) / 16);
      if (!seen?.has(k)) fresh.add(k);
    }
  }
  return fresh.size;
}
/**
 * Go and look somewhere new: a walk of `far` blocks the way there's the most land it hasn't seen
 * (rather on than back, rather near home than far from it, rather dry), onto whatever height it is.
 * @param {any} bot @param {{far?: number, from?: Vector3, maxNodes?: number, until?: () => any}} [o] until: it has found what it was looking for
 */
export function* explore(bot, o = {}) {
  const far = o.far ?? 40;
  const l = bot.entity.location;
  lookAbout(bot);
  // (near home, or where it started, if there's a choice)
  const anchor = bot.home && bot.home.dim === bot.entity.dimension.id ? bot.home.pos
    : bot.known.start && bot.known.start.dim === bot.entity.dimension.id ? bot.known.start.pos : undefined;
  let best;
  let bestScore = -Infinity;
  const from = bot.exploreYaw ?? Math.random() * 360;
  for (let k = 0; k < 12; k++) {
    const yaw = from + k * 30 + (Math.random() - 0.5) * 16;
    const f = B.forward(yaw);
    const x = l.x + f.x * far;
    const z = l.z + f.z * far;
    const turn = Math.min(k, 12 - k) * 30;
    const score = news(bot, l, f, far) - turn / 60 - (anchor ? Math.hypot(x - anchor.x, z - anchor.z) / 24 : 0) -
      (wetAt(bot, x, z) ? 4 : 0) - (wetAt(bot, l.x + f.x * far * 0.5, l.z + f.z * far * 0.5) ? 2 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = { yaw, x, z };
    }
  }
  if (!best) return false;
  bot.exploreYaw = best.yaw;
  doing(bot, bot.doing && !/^exploring/.test(bot.doing) ? bot.doing : "exploring");
  // (ore on a cliff, a dropped thing: it stops for what it sees on its way)
  let t = 0;
  let found;
  let saw = false;
  for (let stops = 0; stops < 4; stops++) {
    found = undefined;
    yield* S.goTo(bot, { x: Math.floor(best.x), z: Math.floor(best.z), r: 4 }, { tries: 2, maxNodes: o.maxNodes ?? 2500,
      interrupt: () => {
        if (o.until?.()) return (saw = true);
        if (t % 16 === 8) lookAbout(bot);
        if (++t % 16 === 0 && pickTier(bot) >= 1) found = nextBlock(bot, GOOD_ORES, 9, 5, 12);
        return !!found;
      } });
    if (!found) break;
    yield* mineCluster(bot, found, GOOD_ORES, 16);
  }
  const moved = B.flat(bot.entity.location, l);
  // no way through there: that's that as well
  if (moved < far * 0.4 && !saw) {
    markSeen(bot, best.x, best.z);
    markSeen(bot, (l.x + best.x) / 2, (l.z + best.z) / 2, 14);
  }
  return moved > far * 0.4;
}

// ---------------------------------------------------------------- hunting and shearing
/** A mob of these kinds it can see (and that isn't a baby, or someone's pet). @param {any} bot @param {string[]} types @param {number} [r] */
export function findPrey(bot, types, r = 32) {
  const e = bot.entity;
  let near = [];
  try {
    near = e.dimension.getEntities({ location: e.location, maxDistance: r }).filter((x) => types.includes(x.typeId) && !bot.peace?.includes(x.typeId));
  } catch {
    return undefined;
  }
  near.sort((a, b) => B.dist(a.location, e.location) - B.dist(b.location, e.location));
  const now = system.currentTick;
  for (const t of near) {
    // one it gave up on is worth another go once it's right there
    if ((bot.ignore?.get(t.id) ?? 0) > now && B.dist(t.location, e.location) > 4) continue;
    try {
      if (t.getComponent("minecraft:is_baby") || t.getComponent("minecraft:is_tamed") || t.nameTag) continue;
    } catch {
      continue;
    }
    // one right beside it it can hear and smell; else it looks for its body (not its feet, which
    // the ground in between can hide)
    if (B.dist(t.location, e.location) < 3 || bot.seen.has(t.id) || Sense.clearSight(e.dimension, B.eye(bot), { ...t.location, y: t.location.y + 0.6 })) return t;
  }
  return undefined;
}

/**
 * Kill mobs of a kind until it has n of what they drop.
 * @param {any} bot @param {string[]} types @param {string} item @param {number} n @param {any} o
 */
export function* hunt(bot, types, item, n, o) {
  const kind = nice(types[0]);
  const plural = /sheep|fish|cod|salmon/.test(kind) ? kind : /man$/.test(kind) ? kind.replace(/man$/, "men") : kind + "s";
  doing(bot, "hunting " + plural + " for " + nice(item));
  let fails = 0;
  while (Inv.count(bot, item) < n) {
    if (timeUp(o) || bot.abort) return false;
    const prey = findPrey(bot, types);
    if (!prey) {
      if (bot.entity.dimension.id === "minecraft:overworld" && underground(bot) && !types.some((t) => /spider|skeleton|zombie|creeper/.test(t))) {
        yield* toSurface(bot);
      }
      if (!(yield* explore(bot, { far: 48, until: () => (system.currentTick + bot.phase) % 20 === 0 && !!findPrey(bot, types) }))) fails++;
      if (++fails > 8) return false;
      continue;
    }
    let at = { ...prey.location };
    const r = yield* C.fight(bot, prey, { giveUp: 40, ticks: 600 });
    if (bot.lastTargetPos) at = bot.lastTargetPos;
    if (r === "killed" || r === "gone") yield* S.collect(bot, at, 6, 60);
    else if (r === "flee") return false;
    else {
      // that one got away (or can't be reached): another, for now
      (bot.ignore ??= new Map()).set(prey.id, system.currentTick + 1200);
      fails++;
    }
    if (fails > 8) return false;
  }
  return true;
}

/** "white", "orange"... for a sheep's colour number. @param {Entity} sheep */
function sheepColour(sheep) {
  try {
    return D.COLORS[sheep.getComponent("minecraft:color")?.value ?? 0] ?? "white";
  } catch {
    return "white";
  }
}
/**
 * Wool: shear sheep if it has shears (they grow it back), else kill them.
 * @param {any} bot @param {number} n @param {any} o
 */
function* getWool(bot, n, o) {
  if (!Inv.has(bot, m("shears"))) return yield* hunt(bot, list("sheep"), "wool", n, o);
  doing(bot, "shearing sheep");
  let fails = 0;
  while (Inv.count(bot, "wool") < n && fails < 8) {
    if (timeUp(o)) return false;
    const sheep = findPrey(bot, list("sheep"));
    let sheared = false;
    try {
      sheared = !!sheep?.getComponent("minecraft:is_sheared");
    } catch {
      sheared = true;
    }
    if (!sheep || sheared) {
      if (!(yield* explore(bot, { far: 40 }))) fails++;
      fails++;
      continue;
    }
    const ok = yield* S.goTo(bot, { ...B.blockPos(sheep.location), r: 2 }, { tries: 2, maxNodes: 1200 });
    if (!ok || !sheep.isValid) {
      fails++;
      continue;
    }
    Inv.holdId(bot, m("shears"));
    B.lookAt(bot, sheep.location, 10, 4);
    yield* S.wait(5);
    B.swing(bot);
    try {
      sheep.triggerEvent("minecraft:on_sheared");
      const k = 1 + Math.floor(Math.random() * 3);
      sheep.dimension.spawnItem(new ItemStack(m(sheepColour(sheep) + "_wool"), k), { ...sheep.location, y: sheep.location.y + 0.8 });
      sheep.dimension.playSound("mob.sheep.shear", sheep.location, { volume: 0.8, pitch: 1 });
    } catch {
      fails++;
      continue;
    }
    if (Inv.wearHeld(bot, 1) === "broke") S.onToolBroke(bot, m("shears"));
    yield* S.collect(bot, sheep.location, 5, 40);
  }
  return Inv.count(bot, "wool") >= n;
}

// ---------------------------------------------------------------- food
/**
 * Food: cook the raw meat it has, hunt animals for more, bake bread from wheat, pick
 * apples off the ground. n: how many pieces of food it wants.
 * @param {any} bot @param {number} n @param {any} o
 */
export function* getFood(bot, n, o) {
  o = { ...o, deadline: o?.deadline ?? system.currentTick + 9600 };
  const count = () => Inv.count(bot, "meal");
  const isRaw = (id) => /^minecraft:(beef|porkchop|mutton|chicken|rabbit|cod|salmon|potato)$/.test(id);
  const MEAT = { "minecraft:cow": m("beef"), "minecraft:mooshroom": m("beef"), "minecraft:pig": m("porkchop"), "minecraft:sheep": m("mutton"),
    "minecraft:chicken": m("chicken"), "minecraft:rabbit": m("rabbit") };
  for (let round = 0; round < 12 + n && count() < n; round++) {
    if (timeUp(o)) break;
    const raw = Inv.count(bot, isRaw);
    if (Inv.count(bot, m("wheat")) >= 3) {
      yield* obtain(bot, m("bread"), Inv.count(bot, m("bread")) + Math.floor(Inv.count(bot, m("wheat")) / 3), o);
      continue;
    }
    if (yield* harvestCrops(bot)) continue;
    // enough meat for a meal or two first (or whatever there is about), then it cooks the lot
    const want = n - count() - raw;
    const prey = want > 0 ? findPrey(bot, [...Sense.FOOD_ANIMALS], raw ? 24 : 40) : undefined;
    if (prey) {
      const meat = MEAT[prey.typeId] ?? m("beef");
      yield* hunt(bot, [prey.typeId], meat, Inv.count(bot, meat) + 1, o);
      continue;
    }
    if (raw) {
      const id = Inv.idsOf(bot, isRaw)[0];
      const out = m(D.SMELT[D.bare(id)]);
      if (!(yield* obtain(bot, out, Inv.count(bot, out) + Inv.count(bot, id), o))) break;
      continue;
    }
    if (underground(bot)) yield* toSurface(bot);
    yield* explore(bot, { far: 48, until: () => (system.currentTick + bot.phase) % 20 === 0 && !!findPrey(bot, [...Sense.FOOD_ANIMALS]) });
  }
  return count() >= n;
}

/**
 * Ripe wheat, carrots or potatoes on a farm nearby: harvest them and plant again, as a good
 * neighbour does.
 * @param {any} bot
 */
export function* harvestCrops(bot) {
  const dim = bot.entity.dimension;
  const crops = S.findBlocks(dim, bot.entity.location, list("wheat", "carrots", "potatoes", "beetroot"), 16, 4);
  let done = 0;
  for (const p of crops) {
    const b = B.blockAt(dim, p);
    let age = 0;
    try {
      age = Number(b?.permutation.getState("growth") ?? 0);
    } catch {
      age = 0;
    }
    if (age < 7) continue;
    const id = b.typeId;
    const ok = yield* S.goTo(bot, { ...p, r: 2.5 }, { tries: 1, maxNodes: 800, noBuild: true });
    if (!ok) continue;
    B.lookAt(bot, { x: p.x + 0.5, y: p.y + 0.3, z: p.z + 0.5 }, 10, 4);
    yield* S.wait(4);
    B.swing(bot);
    /** @type {Array<[string, number]>} */
    const drops = id === m("wheat") ? [[m("wheat"), 1], [m("wheat_seeds"), 1 + Math.floor(Math.random() * 3)]]
      : id === m("carrots") ? [[m("carrot"), 2 + Math.floor(Math.random() * 3)]]
      : id === m("potatoes") ? [[m("potato"), 2 + Math.floor(Math.random() * 3)]] : [[m("beetroot"), 1], [m("beetroot_seeds"), 1 + Math.floor(Math.random() * 2)]];
    try {
      // and plant it again
      b.setPermutation(b.permutation.withState("growth", 0));
      dim.playSound("dig.grass", p, { volume: 0.6, pitch: 1 });
      for (const [it, k] of drops) Inv.add(bot, new ItemStack(it, k));
    } catch {
      continue;
    }
    if (++done >= 6) break;
  }
  return done > 0;
}

// ---------------------------------------------------------------- buckets and obsidian
/** Is a liquid block a source? @param {any} b */
function isSource(b) {
  try {
    return Number(b.permutation.getState("liquid_depth") ?? 0) === 0;
  } catch {
    return true;
  }
}
/**
 * Fill its empty bucket at a water (or lava) source nearby.
 * @param {any} bot @param {"water" | "lava"} kind
 */
export function* fillBucket(bot, kind) {
  const dim = bot.entity.dimension;
  const ids = kind === "water" ? list("water") : list("lava");
  const spots = S.findBlocks(dim, bot.entity.location, ids, 24, 8).filter((p) => isSource(B.blockAt(dim, p)));
  for (const p of spots.slice(0, 6)) {
    const ok = yield* S.goTo(bot, { ...p, r: 3 }, { tries: 2, maxNodes: 1500 });
    if (!ok || B.dist(B.eye(bot), { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 }) > 4.5) continue;
    if (!Inv.hold(bot, m("bucket"))) return false;
    B.lookAt(bot, { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 }, 10, 4);
    yield* S.wait(5);
    B.swing(bot);
    try {
      // lava is used up; it leaves water (most water is a lake or river that fills back in)
      if (kind === "lava") dim.setBlockType(p, "minecraft:air");
      dim.playSound(kind === "water" ? "bucket.fill_water" : "bucket.fill_lava", p, { volume: 0.8, pitch: 1 });
    } catch {
      continue;
    }
    Inv.take(bot, m("bucket"), 1);
    Inv.add(bot, new ItemStack(m(kind + "_bucket"), 1));
    return true;
  }
  return false;
}

/**
 * Obsidian: mine what it can find (a ruined portal, a lava pool already turned), or pour its
 * water over still lava and mine the obsidian it makes. Needs a diamond pickaxe.
 * @param {any} bot @param {number} n @param {any} o
 */
function* getObsidian(bot, n, o) {
  if (!(yield* toolFor(bot, list("obsidian"), o))) return false;
  const dim = bot.entity.dimension;
  for (let round = 0; round < 12 && Inv.count(bot, m("obsidian")) < n; round++) {
    if (timeUp(o)) return false;
    doing(bot, "getting obsidian");
    // obsidian it can see, with something solid under it (nothing to fall into lava)
    const seen = nextBlock(bot, list("obsidian"), 24);
    if (seen && D.isFloor(B.idAt(dim, { ...seen, y: seen.y - 1 }))) {
      if (!(yield* S.mineBlock(bot, seen))) bad(bot, seen);
      continue;
    }
    // still lava: water over it
    const lava = S.findBlocks(dim, bot.entity.location, list("lava"), 24, 10).filter((p) => isSource(B.blockAt(dim, p)) &&
      ["air", "pass"].includes(D.blockInfo(B.idAt(dim, { ...p, y: p.y + 1 })).kind));
    if (lava.length && (Inv.has(bot, m("water_bucket")) || (yield* obtain(bot, m("water_bucket"), 1, o)))) {
      const p = lava[0];
      const ok = yield* S.goTo(bot, { x: p.x, z: p.z, r: 3, test: (x, y, z) => Math.hypot(x - p.x, z - p.z) <= 3.5 && y >= p.y && y <= p.y + 2 &&
        D.isFloor(B.idAt(dim, { x, y: y - 1, z })) && B.idAt(dim, { x, y: y - 1, z }) !== m("lava") }, { tries: 2, maxNodes: 2000 });
      if (!ok) {
        bad(bot, p);
        continue;
      }
      Inv.hold(bot, m("water_bucket"));
      B.lookAt(bot, { x: p.x + 0.5, y: p.y + 1, z: p.z + 0.5 }, 20, 4);
      yield* S.wait(6);
      B.swing(bot);
      // the water runs over the pool's top: every still lava block it reaches hardens
      let made = 0;
      for (const q of S.findBlocks(dim, p, list("lava"), 4, 1)) {
        if (q.y !== p.y || !isSource(B.blockAt(dim, q))) continue;
        try {
          dim.setBlockType(q, "minecraft:obsidian");
          made++;
        } catch {
          /* ignore */
        }
      }
      try {
        dim.playSound("random.fizz", p, { volume: 0.8, pitch: 1.2 });
        dim.playSound("bucket.empty_water", p, { volume: 0.6, pitch: 1 });
      } catch {
        /* ignore */
      }
      yield* S.wait(20);
      // and it scoops the water back up
      try {
        dim.playSound("bucket.fill_water", p, { volume: 0.6, pitch: 1 });
      } catch {
        /* ignore */
      }
      if (!made) bad(bot, p);
      continue;
    }
    // go looking: deep down, where lava pools are
    if (B.feet(bot).y > -40 && dim.id === "minecraft:overworld") {
      yield* stripMine(bot, { blocks: list("obsidian"), y: -54 }, m("obsidian"), n, o);
    } else yield* explore(bot, { far: 40 });
  }
  return Inv.count(bot, m("obsidian")) >= n;
}
