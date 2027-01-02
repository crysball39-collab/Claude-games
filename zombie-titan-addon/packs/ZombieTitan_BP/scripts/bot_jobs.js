// What people ask of a Player, and how it gets done. What they said has been read into what they
// want (bot_words.js); here it answers. A request becomes a job, and a job stays with it until
// it's done: through a fight, a meal, a trip through a portal, and a reload (get 10 iron and
// bring it, build a house, lead someone to a village, kill that creeper, fetch their things
// from where they died...). A question gets a real answer: what it's at and how far it's got,
// where something is, how to make a thing, how to beat the big ones.
import { system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as Build from "./bot_build.js";
import * as C from "./bot_combat.js";
import * as D from "./bot_data.js";
import * as G from "./bot_gather.js";
import * as Inv from "./bot_inv.js";
import { FACTS, OWN_FACTS, TIPS, aThing, called, line, listed, pick, say, some } from "./bot_lines.js";
import * as N from "./bot_nether.js";
import * as People from "./bot_people.js";
import * as Sense from "./bot_senses.js";
import * as S from "./bot_skills.js";
import * as St from "./bot_stations.js";
import * as T from "./bot_travel.js";
import { DOES, understand } from "./bot_words.js";
import * as W from "./bot_world.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("./bot_words.js").Intent} Intent */
/** @typedef {import("./bot_words.js").Thing} Thing */
/** @typedef {{item: string, n: number, keep?: number, tries?: number, short?: boolean, had?: number}} Part
 *   keep: how many of its own it keeps; short: it couldn't get them all */

const m = D.mc;
const OW = "minecraft:overworld";
const NETHER = "minecraft:nether";
const END = "minecraft:the_end";
const WORLDS = { [OW]: "overworld", [NETHER]: "nether", [END]: "end" };

// ---------------------------------------------------------------- the list of things to do
/** The most things it'll have waiting. */
const MOST = 6;
/** @param {any} j */
const sameAs = (j) => [j.kind, j.who, j.what, j.mob, j.place, (j.list ?? []).map((t) => t.item + "*" + t.n)].join("|");

/**
 * Something for it to do. soon: before what it's busy with (which waits, and it goes back to it).
 * False if it has that to do already, or has its hands full.
 * @param {any} bot @param {any} job @param {boolean} [soon]
 */
export function add(bot, job, soon = !!JOBS[job.kind]?.soon) {
  bot.requests ??= [];
  const id = sameAs(job);
  if ((bot.job && sameAs(bot.job) === id) || bot.requests.some((j) => sameAs(j) === id)) return false;
  if (bot.requests.length >= MOST) return false;
  (bot.driveCool ??= {}).request = 0;
  if (!soon) bot.requests.push(job);
  else {
    if (bot.job) bot.requests.unshift(bot.job);
    bot.job = null;
    bot.requests.unshift(job);
  }
  return true;
}
People.jobs.add = add;

/** Nothing more to do for anyone. @param {any} bot */
export function dropAll(bot) {
  bot.job = null;
  bot.requests = [];
  bot.asked = null;
}
/** The job to get on with now, if there's one that isn't waiting. @param {any} bot @param {number} now */
export function ready(bot, now) {
  bot.requests ??= [];
  const waits = (j) => (j.wait ?? 0) > now;
  // (one that waits lets the others go first)
  if (bot.job && waits(bot.job) && bot.requests.some((j) => !waits(j))) {
    bot.requests.push(bot.job);
    bot.job = null;
  }
  if (!bot.job) {
    const i = bot.requests.findIndex((j) => !waits(j));
    if (i < 0) return undefined;
    bot.job = bot.requests.splice(i, 1)[0];
  }
  return waits(bot.job) ? undefined : bot.job;
}

/**
 * Do the job it's on (a step a tick, as the brain runs it). Called away, it starts again from
 * where things are: what it has got by then it has got.
 * @param {any} bot
 */
export function* runJob(bot) {
  const job = bot.job;
  const kind = job && JOBS[job.kind];
  if (!kind) {
    bot.job = null;
    return false;
  }
  const g = kind.run(bot, job);
  let r;
  try {
    for (;;) {
      const s = g.next();
      if (s.done) {
        r = s.value;
        break;
      }
      // told to do something else first, or to leave it
      if (bot.job !== job) return true;
      job.ticks = (job.ticks ?? 0) + 1;
      if (job.ticks > (kind.most ?? 12000)) {
        r = false;
        job.fails = 99;
        break;
      }
      // a long one: how it's going, now and then
      if (job.ticks % 3600 === 2400 && kind.so) {
        const how = kind.so(bot, job);
        if (/^I've/.test(how)) say(bot, how, { reply: true });
        else if (/^getting /.test(how)) say(bot, "still " + how, { reply: true });
        else if (how) say(bot, line(bot, "so_far", { x: how, n: job.who }), { reply: true });
        else if (job.kind === "get" && bot.doing && !/^bringing/.test(bot.doing)) say(bot, line(bot, "nothing_yet", { x: bot.doing, n: job.who }), { reply: true });
      }
      yield;
    }
  } finally {
    g.return(undefined);
  }
  if (bot.job !== job) return true;
  const now = system.currentTick;
  if (r === true || r === "over") bot.job = null;
  else if (r === "wait") {
    // they've left the game, or are somewhere it can't go: again in a while, for twenty minutes
    job.waited = (job.waited ?? 0) + 1;
    job.wait = now + 400;
    if (job.waited > 60) bot.job = null;
  } else {
    job.fails = (job.fails ?? 0) + 1;
    job.wait = now + 100;
    if (job.fails >= (kind.tries ?? 3)) {
      bot.job = null;
      const sorry = kind.sorry?.(bot, job);
      if (sorry) say(bot, sorry, { reply: true });
    }
  }
  if (r === true && job.who) People.like(bot, job.who, 0.2);
  return r === true;
}

/** It died on a job: once more, and then it leaves it. @param {any} bot */
export function diedAtIt(bot) {
  const job = bot.job;
  if (!job) return;
  job.deaths = (job.deaths ?? 0) + 1;
  job.wait = 0;
  if (job.deaths > 1) bot.job = null;
}

// ---------------------------------------------------------------- what it's got, and what it keeps
/** Things it doesn't hand to just anyone. */
const PRECIOUS = /diamond|netherite|gilded|emerald|ender_|blaze_rod|elytra|totem|golden_apple|enchanted|nether_star/;

/** "food" someone asks for is food that's ready to eat: no rotten flesh, nothing raw. @param {string} id */
const kindOf = (id) => (id === "food" ? "meal" : id);
const BOXES = [m("chest"), m("barrel"), m("trapped_chest")];
/** How many of a thing it keeps for itself (its own pickaxe, a few torches, something to eat). @param {any} bot @param {string} id */
export function keeps(bot, id) {
  const have = Inv.count(bot, kindOf(id));
  if (!have) return 0;
  if (id === "food") return Math.min(have, 3);
  if (id === "coal" || id === m("coal")) return Math.min(have, 2);
  if (D.GROUPS[id]) return 0;
  const t = D.toolInfo(id);
  if (t.type !== "hand") {
    // (the best it has of a kind stays with it)
    const better = Inv.stacks(bot).some(({ item }) => {
      const q = D.toolInfo(item.typeId);
      return q.type === t.type && q.tier > t.tier && q.material !== "golden";
    });
    return better ? 0 : 1;
  }
  const a = D.armorInfo(id);
  if (a) return Inv.getEquip(bot, D.ARMOR_EQUIP[a.slot])?.typeId === id ? 1 : 0;
  if (/^minecraft:(shield|bow|bucket|water_bucket|flint_and_steel|elytra)$|^zt:slingshot$/.test(id)) return 1;
  if (id === m("torch")) return Math.min(have, 4);
  if (id === m("arrow")) return Inv.has(bot, m("bow")) ? Math.min(have, 8) : 0;
  const food = D.FOOD[D.bare(id)];
  if (food) return Math.max(0, Math.min(have, 3 - (Inv.count(bot, "food") - have)));
  return 0;
}
/** What it can spare. @param {any} bot @param {string} id */
const spare = (bot, id) => Math.max(0, Inv.count(bot, kindOf(id)) - keeps(bot, id));
/** "4 cooked mutton and a bread": what a part of a job comes to, as it has it. @param {any} bot @param {Part} t @param {number} n */
function inWords(bot, t, n) {
  if (t.item !== "food") return some(n, t.item);
  const out = [];
  for (const id of Inv.idsOf(bot, "meal")) {
    const k = Math.min(n, Inv.count(bot, id));
    if (k > 0 && out.length < 3) out.push(some(k, id));
    n -= k;
  }
  return out.length ? listed(out) : "some food";
}

/** How many someone means when they don't say. @param {string} id */
function usual(id) {
  const b = D.bare(id);
  if (/^(cobblestone|cobbled_deepslate|stone|netherrack)$/.test(b)) return 32;
  if (/^(log|planks|dirt|sand|gravel|torch|arrow|redstone|glass|rail|glass_pane|stone_bricks)$|_planks$|_log$|_slab$|_stairs$/.test(b)) return 16;
  if (/_nugget$/.test(b)) return 9;
  if (/^(coal|iron_ingot|raw_iron|copper_ingot|raw_copper|stick|lapis_lazuli|ladder|wheat_seeds|wheat|quartz|glowstone_dust|bone|gunpowder)$/.test(b)) return 8;
  if (/^(food|gold_ingot|raw_gold|leather|string|feather|flint|bread|beef|porkchop|mutton|chicken|potato|carrot)$|^cooked_|^baked_|_fence$/.test(b)) return 5;
  if (/^(diamond|emerald|wool|paper|book|sugar_cane|clay_ball|slime_ball)$|_wool$/.test(b)) return 3;
  if (/^(ender_pearl|ender_eye|blaze_rod|apple|zt:ghost_pepper)$/.test(b)) return 2;
  if (b === "obsidian") return 10;
  return 1;
}
/** @param {Thing} t @param {string} id */
function howMany(t, id) {
  const one = D.toolInfo(id).type !== "hand" || !!D.armorInfo(id) || /shield|bow$|slingshot$|bucket|shears|rod$|flint_and_steel|^minecraft:(bed|elytra)$/.test(id);
  if (t.n) return one ? Math.min(t.n, 6) : t.n;
  if (t.one && usual(id) <= 5) return 1;
  return t.lots && !one ? Math.min(64, usual(id) * 3) : usual(id);
}
/**
 * The items a thing someone named stands for: "a sword" is one of the best it can make them,
 * "armor" the four pieces.
 * @param {any} bot @param {Thing} t @returns {string[]}
 */
function itemsOf(bot, t) {
  if (t.item) return [t.item];
  const best = t.mat ?? (G.pickTier(bot) >= 2 || Inv.count(bot, m("iron_ingot")) >= 3 ? "iron" : "stone");
  const wear = t.mat && t.mat !== "stone" && t.mat !== "wooden" ? t.mat : "iron";
  if (t.kind === "armor") return ["chestplate", "leggings", "helmet", "boots"].map((x) => m(wear + "_" + x));
  if (t.kind === "tools") return ["pickaxe", "axe", "shovel", "sword"].map((x) => m(best + "_" + x));
  if (!t.kind || t.kind === "all") return [];
  return [m((D.ARMOR_SLOTS.includes(t.kind) ? wear : best) + "_" + t.kind)];
}

// ---------------------------------------------------------------- where things come from
/** Does it come only from the Nether? @param {string} id */
const netherly = (id) => G.SOURCES[id]?.dim === NETHER || (!!G.HUNT[id] && !D.recipeFor(id) && G.HUNT[id].every((x) => /blaze|ghast|magma/.test(x)));
/** What of a thing (or of what goes into it) it lacks that comes only from the Nether. @param {any} bot @param {string} id @returns {string | undefined} */
function netherPart(bot, id, depth = 0) {
  if (depth > 5 || D.GROUPS[id] || id === "food" || (depth && Inv.has(bot, id))) return undefined;
  if (netherly(id)) return id;
  const rec = D.recipeFor(id);
  if (!rec) return undefined;
  for (const k of Object.keys(rec.needs)) {
    const p = netherPart(bot, k, depth + 1);
    if (p) return p;
  }
  return undefined;
}
/** Does it know a way to get a thing at all? @param {any} bot @param {string} id */
function gettable(bot, id, depth = 0) {
  if (id === "food" || D.GROUPS[id] || /^minecraft:(water_bucket|lava_bucket|obsidian)$/.test(id) || G.HUNT[id]) return true;
  if (depth && Inv.has(bot, id)) return true;
  if (G.SOURCES[id]) return G.SOURCES[id].dim !== END;
  if (depth > 6) return false;
  const rec = D.recipeFor(id);
  if (rec && Object.keys(rec.needs).every((k) => gettable(bot, k, depth + 1))) return true;
  return !!G.SMELT_FROM[id]?.some((k) => gettable(bot, k, depth + 1));
}
/** Does a villager sell it? @param {string} id */
const sold = (id) => id === m("emerald") || Object.values(D.TRADES).some((list) => list.some((t) => t.give[0] === "emerald" && m(t.get[0]) === id));
/** @param {any} bot */
const netherPortal = (bot) => bot.entity.dimension.id === NETHER || bot.known.portal || W.recall("portal", OW)[0];

/**
 * Why it can't get a thing (undefined: it can), as it'd say it.
 * @param {any} bot @param {string} id
 */
function whyNot(bot, id) {
  const x = called(id);
  if (!bot.world.build && !/^minecraft:(beef|porkchop|mutton|chicken|rabbit|string|bone|arrow|gunpowder|leather|feather|rotten_flesh|ender_pearl)$/.test(id) && id !== "food") {
    return "I'm not allowed to break blocks in this world (the Player API has a switch for it)";
  }
  if (/netherite/.test(id)) return "netherite? I'd need ancient debris from the nether for that, and a lot of luck";
  if (/^minecraft:(elytra|end_stone|shulker_shell|dragon_breath)$/.test(id)) return "that's in the end. not going there just for that";
  const part = netherPart(bot, id);
  if (part && !netherPortal(bot)) return `${part === id ? "that's" : `it takes ${called(part)}, that's`} from the nether, and I don't know a portal yet. ask me to build one`;
  if (!gettable(bot, id)) {
    if (sold(id)) return W.recall("village", OW).length ? undefined : `I'd have to buy ${x} from a villager, and I haven't found a village yet`;
    return pick([`I don't know how to get ${x}`, `no idea where to find ${x}, sorry`]);
  }
  return undefined;
}
/** What it needs first for a thing it's asked for, worth a word. @param {any} bot @param {string} id */
function first(bot, id) {
  const src = G.SOURCES[id] ?? (G.SMELT_FROM[id] ? G.SOURCES[G.SMELT_FROM[id].find((k) => G.SOURCES[k]) ?? ""] : undefined);
  const need = src ? Math.max(0, ...src.blocks.map((b) => D.blockInfo(b).tier ?? 0)) : id.includes("diamond_") ? 3 : 0;
  if (need > G.pickTier(bot) && need > 1) return called(G.PICKS[need]);
  return undefined;
}

/**
 * Get to having n of a thing: from around here, from the Nether, or from a villager.
 * @param {any} bot @param {string} id @param {number} n @param {number} ticks @param {boolean} [just] someone's waiting: that many, and no extra for itself
 */
function* fetch(bot, id, n, ticks, just) {
  const dim = bot.entity.dimension.id;
  const o = { deadline: system.currentTick + ticks, exact: true, just };
  const part = netherPart(bot, id);
  if (part && Inv.count(bot, part === id ? id : part) < (part === id ? n : 1)) {
    const k = part === id ? n : Math.max(1, D.recipeFor(id)?.needs[part] ?? 1);
    if (/^minecraft:(blaze_rod|nether_wart)$/.test(part)) {
      if (!(yield* N.netherTrip(bot, { [part]: k })) && part === id) return false;
    } else {
      if (dim !== NETHER && !(yield* N.goIn(bot))) return false;
      if (!(yield* G.obtain(bot, part, k, o)) && part === id) return false;
    }
    if (part === id) return Inv.count(bot, id) >= n;
  } else if (!part && dim === NETHER && Inv.count(bot, id) < n && !(yield* N.goOut(bot))) return false;
  if (gettable(bot, id) && (yield* G.obtain(bot, id, n, o))) return true;
  if (Inv.count(bot, kindOf(id)) >= n || !sold(id)) return Inv.count(bot, kindOf(id)) >= n;
  // a villager has it
  const v = St.villagersNear(bot, 40).length ? undefined : W.recall("village", bot.entity.dimension.id, bot.entity.location)[0];
  if (v) {
    G.doing(bot, "going to the village for " + called(id));
    if (!(yield* T.travel(bot, v.pos, { r: 12 }))) return false;
  }
  yield* St.tradeFor(bot, [id]);
  return Inv.count(bot, id) >= n;
}

// ---------------------------------------------------------------- places
/** @typedef {{dim: string, pos: {x: number, y?: number, z: number}, name: string, r?: number}} Place */
/**
 * A place someone means: where it is, or why it can't say.
 * @param {any} bot @param {any} p who asks @param {string} place @returns {Place | string}
 */
export function locate(bot, p, place) {
  const dim = bot.entity.dimension.id;
  const near = bot.entity.location;
  /** @param {string} kind @param {string} name @param {string} none @returns {Place | string} */
  const known = (kind, name, none) => {
    const f = W.recall(kind, dim, near)[0] ?? W.recall(kind)[0];
    return f ? { dim: f.dim, pos: f.pos, name, r: kind === "village" ? 12 : 4 } : none;
  };
  switch (place) {
    case "death": {
      const g = People.graveOf(p.name);
      return g ? { dim: g.dim, pos: g.pos, name: "where you died" } : "I didn't see where you died, sorry";
    }
    case "mine": {
      let at;
      try {
        at = p.getSpawnPoint?.();
      } catch {
        at = undefined;
      }
      if (at && at.y < 400) return { dim: at.dimension.id, pos: { x: at.x, y: at.y, z: at.z }, name: "your bed" };
      const h = W.recall("house").filter((x) => x.who === p.name).pop();
      if (h) return { dim: h.dim, pos: h.pos, name: "your house" };
      return "I don't know where you live. sleep in your bed once and I'll know";
    }
    case "home":
      return bot.home ? { dim: bot.home.dim, pos: bot.home.pos, name: "my house" } : "I don't have a house yet";
    case "village":
      return known("village", "the village", "I haven't found a village yet");
    case "stronghold":
      return known("stronghold", "the stronghold", "I don't know where the stronghold is yet. eyes of ender would show us");
    case "fortress":
      return known("fortress", "the fortress", "I haven't found a nether fortress yet");
    case "spawner":
      return known("spawner", "the spawner", "I haven't seen a spawner yet");
    case "nether":
    case "portal": {
      const own = bot.known.portal?.dim === dim ? bot.known.portal : bot.known.netherPortal?.dim === dim ? bot.known.netherPortal : undefined;
      if (own) return { dim, pos: own.pos, name: "the nether portal", r: 3 };
      return known("portal", "the nether portal", "I don't know a nether portal yet. I could build one");
    }
    case "spawn": {
      const s = world.getDefaultSpawnLocation();
      return { dim: OW, pos: { x: s.x, y: s.y > 300 || s.y < -64 ? undefined : s.y, z: s.z }, name: "the world spawn", r: 6 };
    }
    case "there":
      return bot.lastPlace ?? "where?";
    default:
      return "where?";
  }
}
const COMPASS = ["south", "south-west", "west", "north-west", "north", "north-east", "east", "south-east"];
/** Which way, and how far: "210 blocks north-east". @param {{x: number, z: number}} from @param {{x: number, z: number}} to */
export function wayTo(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d < 6) return "right here";
  const a = (Math.atan2(-dx, dz) * 180) / Math.PI;
  return `${d < 30 ? Math.round(d) : Math.round(d / 10) * 10} blocks ${COMPASS[((Math.round(a / 45) % 8) + 8) % 8]}`;
}
/** @param {{x: number, y?: number, z: number}} q */
const at3 = (q) => [q.x, q.y, q.z].filter((v) => v !== undefined).map((v) => Math.floor(/** @type {number} */ (v))).join(" ");

/** Where a place is, told to someone. @param {any} bot @param {any} p @param {Place} spot */
function tellPlace(bot, p, spot) {
  bot.lastPlace = { dim: spot.dim, pos: spot.pos, name: spot.name, r: spot.r };
  const dim = p.dimension.id;
  if (spot.dim !== dim) return `${spot.name} is at ${at3(spot.pos)} in the ${WORLDS[spot.dim] ?? "other world"}`;
  const way = wayTo(p.location, spot.pos);
  if (way === "right here") return `${spot.name} is right here`;
  bot.asked = { who: p.name, at: system.currentTick, intent: { act: "lead", place: "there" } };
  return `${spot.name} is at ${at3(spot.pos)}, ${way} of you. want me to take you?`;
}

// ---------------------------------------------------------------- doing it
/** Stand by someone a while, for what they want next. @param {any} bot @param {string} name @param {number} ticks */
function* attend(bot, name, ticks) {
  const until = system.currentTick + ticks;
  while (system.currentTick < until && !bot.requests.length && !bot.follow && !bot.stay) {
    const p = People.personNamed(name);
    if (!p || p.dimension.id !== bot.entity.dimension.id || B.dist(p.location, bot.entity.location) > 9) return;
    B.stop(bot);
    B.lookAtEntity(bot, p, 30, 1);
    yield;
  }
}
/** @param {any} bot @param {string} name how far someone is (Infinity: another world, or gone) */
function farFrom(bot, name) {
  const p = People.personNamed(name);
  try {
    return p && p.dimension.id === bot.entity.dimension.id ? B.dist(p.location, bot.entity.location) : Infinity;
  } catch {
    return Infinity;
  }
}

/** What it has of what a job is for, less its own. @param {any} bot @param {Part} t */
const gotOf = (bot, t) => Math.max(0, Math.min(t.n, Inv.count(bot, kindOf(t.item)) - (t.keep ?? 0)));
/** What it has that only wants smelting to be what they asked for: raw iron, sand for glass. @param {any} bot @param {Part} t @returns {[string, number] | undefined} */
function rawOf(bot, t) {
  let best;
  for (const id of G.SMELT_FROM[t.item] ?? []) {
    const n = Math.min(t.n - gotOf(bot, t), Inv.count(bot, id));
    if (n > 0 && n > (best?.[1] ?? 0) && !/_ore$|_log$/.test(id)) best = /** @type {[string, number]} */ ([id, n]);
  }
  return best;
}

/** What it's out to get someone already, what they asked for last first. @param {any} bot @param {string} who @returns {any[]} */
const errands = (bot, who) => [bot.job, ...(bot.requests ?? [])].filter((j) => j?.kind === "get" && j.who === who && !j.self && !j.told).reverse();
/** "20 iron", "10 food". @param {Part} t */
const counted = (t) => (t.item === "food" ? `${t.n} food` : some(t.n, t.item));
/** Another number of a thing it's getting them. False if that's how many it was. @param {any} bot @param {any} job @param {Part} t @param {number} n */
function recount(bot, job, t, n) {
  const to = Math.min(512, howMany({ name: "", n }, t.item));
  if (to === t.n) return false;
  // (fewer: it looks at once whether it's got them by now)
  if (to < t.n && job === bot.job) bot.restart = true;
  t.n = to;
  t.tries = 0;
  t.short = undefined;
  job.wait = 0;
  return true;
}

/** To whoever asked, with what it got for them. @param {any} bot @param {any} job */
function* deliver(bot, job) {
  /** @type {Part[]} */
  const list = job.list;
  const lack = list.filter((t) => gotOf(bot, t) < t.n);
  const lots = list.filter((t) => gotOf(bot, t) > 0);
  if (job.self) {
    Inv.equipArmor(bot);
    if (lots.length) say(bot, pick(["done", "got it", "all set"]), { reply: true });
    return lots.length ? true : "over";
  }
  if (!lots.length) {
    if (!job.gave) say(bot, line(bot, "cant_get", { n: job.who, x: listed(lack.map((t) => (t.item === "food" ? "food" : some(t.n, t.item)))) }), { reply: true });
    return "over";
  }
  const what = listed(lots.map((t) => inWords(bot, t, gotOf(bot, t))));
  if (!job.told && job.kind === "get" && farFrom(bot, job.who) > 14) say(bot, line(bot, "got_it", { x: what, n: job.who }), { reply: true });
  job.told = true;
  G.doing(bot, `bringing ${job.who} ${what}`);
  const told = [];
  // (it doesn't build its way there with what it's to give them)
  bot.promised = new Map(S.SCAFFOLD.map((id) => [id, lots.reduce((s, t) => s + (Inv.matches(id, kindOf(t.item)) ? gotOf(bot, t) : 0), 0)]));
  try {
    for (let go = 0; go < 5 && lots.some((t) => gotOf(bot, t) > 0); go++) {
      const r = yield* People.goToPerson(bot, job.who, { level: true });
      if (r !== true) {
        if (r === false && !job.lost) {
          job.lost = true;
          say(bot, line(bot, "cant_reach", { n: job.who }), { reply: true });
        }
        return r;
      }
      const p = People.personNamed(job.who);
      // (on their way somewhere: along with them, and it hands it over when they stop)
      if (!(yield* People.tillTheyStop(bot, p))) continue;
      for (const t of lots) {
        const n = gotOf(bot, t);
        const words = inWords(bot, t, n);
        const k = yield* People.handOver(bot, p, kindOf(t.item), n);
        t.n -= k;
        if (k) told.push(k === n ? words : some(k, t.item));
        if (k) job.gave = true;
        if (k) bot.gaveAt = system.currentTick;
      }
    }
  } finally {
    bot.promised = undefined;
  }
  if (told.length) say(bot, line(bot, "here_you_go", { x: listed(told), n: job.who }), { reply: true });
  // (it lost some on the way: the rest of it, then)
  if (job.kind === "get" && !lack.length && lots.some((t) => t.n > 0)) return false;
  if (lack.length && lack.some((t) => t.short)) say(bot, pick(["that's all I could find, sorry", "couldn't get the rest, sorry"]), { reply: true });
  yield* attend(bot, job.who, 60);
  return true;
}

/**
 * Get across the world to a place (through a portal if it's in the other one).
 * @param {any} bot @param {Place} to @param {any} [o]
 */
function* reach(bot, to, o = {}) {
  if (bot.entity.dimension.id !== to.dim) {
    if (!(yield* People.toWorld(bot, to.dim))) return false;
    yield;
  }
  return yield* T.travel(bot, to.pos, { r: to.r ?? 2, ...o });
}

/** Lights a mob keeps away from. */
const LIGHTS = ["torch", "lantern", "glowstone", "sea_lantern", "lit_pumpkin", "campfire", "soul_torch", "soul_lantern", "lit_redstone_lamp", "end_rod", "shroomlight"].map(m);

/** Is this one of what a person wants dead? @param {any} job @param {Entity} e @param {string} type */
export const isQuarry = (job, e, type) => (job.eid ? job.eid === e.id : job.ids ? job.ids.includes(type) : Sense.hostile(e));
/** The nearest thing a person wants dead. @param {any} bot @param {any} job @returns {Entity | undefined} */
function quarry(bot, job) {
  const p = People.personNamed(job.who);
  const here = bot.entity.location;
  const ok = (e) => {
    try {
      return e.isValid && C.alive(e) && e.id !== bot.entity.id && e.dimension.id === bot.entity.dimension.id && (bot.ignore?.get(e.id) ?? 0) < system.currentTick;
    } catch {
      return false;
    }
  };
  if (job.eid) {
    let e;
    try {
      e = world.getEntity(job.eid);
    } catch {
      e = undefined;
    }
    return e && ok(e) ? e : undefined;
  }
  const at = p && p.dimension.id === bot.entity.dimension.id ? p.location : here;
  let list = [];
  try {
    list = bot.entity.dimension.getEntities({ location: at, maxDistance: 28 });
  } catch {
    return undefined;
  }
  const mine = list.filter((e) => ok(e) && !People.tooStrong(e) && (job.ids ? job.ids.includes(e.typeId) : Sense.kindOf(e) === "hostile") && !pet(e));
  return mine.sort((a, b) => B.dist(a.location, here) - B.dist(b.location, here))[0];
}
/** Someone's (tamed, or named)? @param {Entity} e */
function pet(e) {
  try {
    return !!e.nameTag || !!e.getComponent("minecraft:is_tamed");
  } catch {
    return false;
  }
}

/**
 * How it does each kind of thing. run: a step a tick; true when it's done, false when that try
 * came to nothing (it tries again), "wait" to come back to it later, "over" when that's that (it
 * has said why). soon: it does this before what it's busy with. what: what it's doing, for whoever
 * asks; so: how far it's got; sorry: what it says when it gives up.
 * @type {Record<string, {run: (bot: any, job: any) => Generator<undefined, any>, soon?: boolean, most?: number, tries?: number,
 *   what?: (bot: any, job: any) => string, so?: (bot: any, job: any) => string, sorry?: (bot: any, job: any) => string}>}
 */
export const JOBS = {
  come: {
    soon: true, most: 6000,
    what: (bot, job) => "coming to " + job.who,
    sorry: (bot, job) => line(bot, "cant_reach", { n: job.who }),
    run: function* (bot, job) {
      G.doing(bot, "coming to " + job.who);
      const far = farFrom(bot, job.who);
      const r = yield* People.goToPerson(bot, job.who);
      if (r === "wait" && !job.waited) say(bot, "I don't know how to get to where you are", { reply: true });
      if (r !== true) return r;
      const p = People.personNamed(job.who);
      B.lookAtEntity(bot, p, 60, 2);
      if (far > 20 || job.waited) say(bot, line(bot, "im_here", { n: job.who }), { reply: true });
      yield* attend(bot, job.who, 300);
      return true;
    },
  },

  get: {
    most: 60000, tries: 6,
    what: (bot, job) => `getting ${listed(job.list.filter((t) => t.n > 0).map((t) => some(t.n, t.item))) || "that"}${job.self ? "" : " for " + job.who}`,
    so: (bot, job) => {
      const t = job.list.find((x) => gotOf(bot, x) < x.n);
      if (!t || t.n <= 1) return "";
      const raw = rawOf(bot, t);
      const n = gotOf(bot, t);
      if (raw && raw[1] + n >= t.n) return `I've got the ${called(raw[0])}, just smelting it`;
      const all = t.item === "food" ? t.n + " food" : some(t.n, t.item);
      if (raw) return `${n ? n + " and " : ""}${some(raw[1], raw[0])} of ${all}`;
      return n ? `${n} of ${all}` : "";
    },
    sorry: (bot, job) => line(bot, "cant_get", { n: job.who, x: listed(job.list.filter((t) => t.n > 0).map((t) => (t.item === "food" ? "food" : some(t.n, t.item)))) }),
    run: function* (bot, job) {
      const list = /** @type {Part[]} */ (job.list);
      for (const t of list) t.keep ??= keeps(bot, t.item);
      // (twice over: what one of them was made from may have been meant for them too)
      for (const t of [...list, ...list]) {
        if (t.short || gotOf(bot, t) >= t.n) continue;
        G.doing(bot, "getting " + some(t.n, t.item) + (job.self ? "" : " for " + job.who));
        const had = gotOf(bot, t);
        yield* fetch(bot, t.item, t.keep + t.n, 24000, !job.self);
        if (gotOf(bot, t) >= t.n) continue;
        // getting somewhere: on with it; getting nowhere: once more, and then it does without
        t.tries = gotOf(bot, t) > had ? 0 : (t.tries ?? 0) + 1;
        if (t.tries >= 2) t.short = true;
        else {
          job.fails = 0;
          return false;
        }
      }
      return yield* deliver(bot, job);
    },
  },

  give: {
    soon: true, most: 12000,
    what: (bot, job) => `bringing ${job.who} ${listed(job.list.filter((t) => t.n > 0).map((t) => some(t.n, t.item))) || "that"}`,
    run: function* (bot, job) {
      return yield* deliver(bot, job);
    },
  },

  // something to eat (or a golden apple) for someone who's badly hurt
  feed: {
    soon: true, most: 1200, tries: 2,
    what: (bot, job) => "bringing " + job.who + " food",
    run: function* (bot, job) {
      const food = job.apple && Inv.has(bot, m("golden_apple")) ? m("golden_apple") : Inv.bestFood(bot, 10) ?? (Inv.has(bot, m("golden_apple")) ? m("golden_apple") : undefined);
      if (!food) {
        if (!job.asked) return "over";
        return (yield* G.getFood(bot, 6, { deadline: system.currentTick + 4000 })) ? false : "over";
      }
      G.doing(bot, "bringing " + job.who + " food");
      const r = yield* People.goToPerson(bot, job.who);
      if (r !== true) return r === "wait" ? "over" : r;
      say(bot, line(bot, "have_food", { n: job.who }), { reply: true, delay: 4 });
      yield* People.handOver(bot, People.personNamed(job.who), food, food === m("golden_apple") ? 1 : Math.min(3, Math.max(1, Inv.count(bot, food) - 1)));
      return true;
    },
  },

  // someone's things from where they died, before they're gone
  recover: {
    soon: true, most: 7000, tries: 3,
    what: (bot, job) => "getting " + job.who + "'s things",
    sorry: () => "I can't get to your stuff, sorry",
    run: function* (bot, job) {
      if (!job.took) {
        if (!People.freshGrave(job)) {
          say(bot, "too late, your stuff's gone. sorry", { reply: true });
          return "over";
        }
        G.doing(bot, "getting " + job.who + "'s things");
        const place = { dim: job.dim, pos: job.pos, name: "", r: 3 };
        if (bot.entity.dimension.id !== job.dim || B.dist(bot.entity.location, job.pos) > 5) if (!(yield* reach(bot, place))) return false;
        const before = People.hadBefore(bot, job);
        // (what it couldn't get at a moment ago, it tries for again)
        bot.outOfReach.clear();
        yield* S.collect(bot, job.pos, 8, 300);
        yield* S.wait(12);
        const got = [...People.tally(bot)].map(([id, n]) => ({ item: id, n: n - (before.get(id) ?? 0) })).filter((t) => t.n > 0);
        // they got there first
        if (!got.length) {
          if (farFrom(bot, job.who) > 10) say(bot, pick(["there's nothing here anymore", "your stuff's gone, sorry", "couldn't find your things"]), { reply: true });
          return "over";
        }
        job.took = got.map((t) => ({ ...t, keep: before.get(t.item) ?? 0 }));
      }
      job.list = job.took;
      return yield* deliver(bot, job);
    },
  },

  // what it threw to someone who had walked on: picked up again, and brought to them
  back: {
    soon: true, most: 2400, tries: 2,
    what: (bot, job) => "getting what " + job.who + " left lying",
    run: function* (bot, job) {
      if (!job.took) {
        const left = People.lying(job.ids);
        if (!left.length) return "over";
        G.doing(bot, "getting what " + job.who + " left lying");
        const kinds = new Set();
        for (const e of left) {
          bot.tossed.delete(e.id);
          kinds.add(e.getComponent("minecraft:item")?.itemStack?.typeId);
        }
        if (bot.entity.dimension.id !== job.dim || B.dist(bot.entity.location, job.pos) > 5) if (!(yield* reach(bot, { dim: job.dim, pos: job.pos, name: "", r: 3 }))) return false;
        const before = People.tally(bot);
        bot.outOfReach.clear();
        yield* S.collect(bot, job.pos, 6, 200);
        yield* S.wait(12);
        const got = [...People.tally(bot)].map(([id, n]) => ({ item: id, n: n - (before.get(id) ?? 0) })).filter((t) => t.n > 0 && kinds.has(t.item));
        if (!got.length) return "over";
        const what = listed(got.map((t) => some(t.n, t.item)));
        // (left lying twice: they don't want it just now)
        if (job.times > 1) {
          say(bot, line(bot, "keep_it", { n: job.who, x: what }), { reply: true });
          return "over";
        }
        say(bot, line(bot, "left_it", { n: job.who, x: what }), { reply: true });
        job.took = got.map((t) => ({ ...t, keep: before.get(t.item) ?? 0 }));
      }
      job.list = job.took;
      return yield* deliver(bot, job);
    },
  },

  goto: {
    soon: true, most: 24000,
    what: (bot, job) => "going to " + (job.name ?? at3(job.pos)),
    sorry: (bot, job) => `I can't find a way to ${job.name ?? at3(job.pos)}`,
    run: function* (bot, job) {
      G.doing(bot, "going to " + (job.name ?? at3(job.pos)));
      const far = bot.entity.dimension.id !== job.dim || B.flat(bot.entity.location, job.pos) > 16;
      if (!(yield* reach(bot, job))) return false;
      if (far) say(bot, line(bot, "im_here", {}), { reply: true });
      // it waits there a while, for whoever sent it
      if (!job.home) {
        for (let t = 0; t < 1200 && !bot.requests.length && !bot.follow && !bot.stay; t++) {
          const near = t % 40 ? undefined : People.peopleNear(bot, 10)[0];
          if (near) B.lookAtEntity(bot, near, 40, 1);
          yield;
        }
      }
      return true;
    },
  },

  // the way to a place, with someone behind it: it goes ahead, and waits for them to catch up
  lead: {
    soon: true, most: 48000,
    what: (bot, job) => `taking ${job.who} to ${job.name}`,
    sorry: (bot, job) => `I can't find the way to ${job.name}, sorry`,
    run: function* (bot, job) {
      let fails = 0;
      let waited = 0;
      G.doing(bot, `taking ${job.who} to ${job.name}`);
      const there = () => bot.entity.dimension.id === job.dim && B.flat(bot.entity.location, job.pos) <= (job.r ?? 4) + 1 &&
        (job.pos.y === undefined || Math.abs(bot.entity.location.y - job.pos.y) < 6);
      while (!there()) {
        const d = farFrom(bot, job.who);
        if (d > 15) {
          // they've dropped behind (or stopped to look at something)
          B.stop(bot);
          const p = People.personNamed(job.who);
          if (p && d < 64) B.lookAtEntity(bot, p, 20, 2);
          if (waited++ % 300 === 60) say(bot, line(bot, "waiting", { n: job.who }), { reply: true });
          if (waited > 2400) {
            say(bot, "ok, tell me when you want to go", { reply: true });
            return "over";
          }
          // (a long way behind: back toward them)
          if (d > 40 && d < Infinity && waited % 200 === 199) yield* People.goToPerson(bot, job.who, { near: 8 });
          yield;
          continue;
        }
        if (bot.entity.dimension.id !== job.dim) {
          if (!(yield* People.toWorld(bot, job.dim))) return false;
          yield;
          continue;
        }
        const ok = yield* T.travel(bot, job.pos, { r: job.r ?? 4,
          speed: () => {
            const k = farFrom(bot, job.who);
            return k < 5 ? "sprint" : k < 9 ? "walk" : 0.15;
          },
          interrupt: () => (system.currentTick + bot.phase) % 5 === 0 && farFrom(bot, job.who) > 15 });
        if (ok) break;
        if (farFrom(bot, job.who) <= 15 && ++fails > 2) return false;
        yield;
      }
      B.stop(bot);
      for (let t = 0; t < 400 && farFrom(bot, job.who) > 7; t++) yield;
      say(bot, line(bot, "arrived", { n: job.who }), { reply: true });
      yield* attend(bot, job.who, 160);
      return true;
    },
  },

  // look for a village, a fortress: all over, until it sees one
  search: {
    most: 30000,
    what: (bot, job) => "looking for a " + job.place,
    run: function* (bot, job) {
      const near = bot.entity.location;
      const found = () => W.recall(job.place, bot.entity.dimension.id, bot.entity.location).find((f) => !(job.known ?? []).includes(at3(f.pos)));
      for (let k = job.legs ?? 0; k < 14; k++) {
        const f = found();
        if (f) {
          say(bot, `found a ${job.place}! it's at ${at3(f.pos)}`, { reply: true });
          bot.lastPlace = { dim: f.dim, pos: f.pos, name: "the " + job.place, r: 12 };
          return true;
        }
        job.legs = k + 1;
        G.doing(bot, "looking for a " + job.place);
        // on and on the same way, more or less: round and round finds nothing new
        job.yaw ??= Math.random() * 360;
        const d = B.forward(job.yaw + (Math.random() - 0.5) * 50);
        const l = bot.entity.location;
        const ok = yield* T.travel(bot, { x: l.x + d.x * 56, z: l.z + d.z * 56 }, { r: 8, legs: 5 });
        if (!ok) job.yaw += 90 + Math.random() * 90;
      }
      say(bot, `I walked ${wayTo(near, bot.entity.location)} and all over, no ${job.place}. sorry`, { reply: true });
      return "over";
    },
  },

  attack: {
    soon: true, most: 3600, tries: 2,
    what: (bot, job) => "fighting " + (job.mob ?? "something"),
    run: function* (bot, job) {
      let quiet = 0;
      while (quiet < 40) {
        const foe = quarry(bot, job);
        if (!foe) {
          if (!job.killed && !job.cleared && !quiet && !job.looked) {
            // none about that it can see: a look round first
            job.looked = true;
            yield* S.think(bot, 30);
            continue;
          }
          quiet += 10;
          yield* S.wait(10);
          continue;
        }
        quiet = 0;
        G.doing(bot, "fighting " + (job.mob ?? called(foe.typeId)));
        const r = yield* C.fight(bot, foe, { giveUp: 40, ticks: 900 });
        if (r === "killed" || r === "gone") {
          job.cleared = true;
          if (bot.lastTargetPos) yield* S.collect(bot, bot.lastTargetPos, 6, 40);
          if (!job.all) break;
        } else if (r === "flee") {
          say(bot, pick(["too much for me, sorry", "nope, I need to heal first", "I'm getting destroyed, one sec"]), { reply: true });
          return "over";
        } else {
          (bot.ignore ??= new Map()).set(foe.id, system.currentTick + 600);
          if (!job.all && ++quiet > 0) break;
        }
      }
      const done = job.killed || job.cleared;
      if (done) say(bot, job.all ? pick(["all clear", "that's all of them", "clear!"]) : pick(["got it", "dead", "done. easy"]), { reply: true });
      else say(bot, pick([`I don't see any ${job.mob === "monsters" ? "monsters" : job.mob ?? "mobs"} here`, "where? I don't see any", "nothing here"]), { reply: true });
      return done ? true : "over";
    },
  },

  // a friendly fight with whoever asked for it, till one of them has had half enough
  duel: {
    soon: true, most: 2600, tries: 1,
    what: (bot, job) => "fighting " + job.who,
    run: function* (bot, job) {
      const p = People.personNamed(job.who);
      if (!p) return "over";
      if ((yield* People.goToPerson(bot, job.who, { near: 5 })) !== true) return "over";
      yield* People.turnTo(bot, p);
      say(bot, pick(["3, 2, 1, go", "first to 5 hearts loses. go!", "ready? go!"]), { reply: true, delay: 5 });
      yield* S.wait(50);
      const low = (e) => B.health({ entity: e }) <= 10;
      const ends = () => low(p) || low(bot.entity) || !bot.job;
      let r;
      try {
        bot.spar = { id: p.id, until: Infinity };
        r = yield* C.fight(bot, p, { ticks: 2000, giveUp: 24, until: ends });
      } finally {
        // (a blow more from them, before they've read that it's over, is no offence)
        bot.spar = { id: p.id, until: system.currentTick + 40 };
        C.armUp(bot);
      }
      const won = low(p) && !low(bot.entity);
      say(bot, won ? { cheerful: "gg! that was fun", chill: "gg", grumpy: "gg. eat something", nerdy: "gg, 1 to 0", competitive: "EZ. gg" }[bot.style] ?? "gg"
        : low(bot.entity) ? { cheerful: "ok ok you win :D gg", chill: "gg, you win", grumpy: "fine. you win", nerdy: "gg. rematch later, for science", competitive: "LAG. rematch" }[bot.style] ?? "gg"
        : pick(["ok let's call it a draw", "gg"]), { reply: true });
      if (r === "gone") return "over";
      return true;
    },
  },

  house: {
    most: 60000, tries: 5,
    what: (bot, job) => (job.who ? "building a house for " + job.who : "building a house"),
    so: (bot, job) => {
      const site = job.site ?? bot.known.site;
      const k = site ? Build.standing(bot, site) : 0;
      return k >= 0.9 ? "I've nearly finished the house" : k > 0 ? `the house is ${Math.round(k * 100)}% up` : "getting stuff for the house";
    },
    sorry: () => pick(["I can't find a good spot for a house here", "the house isn't working out, sorry"]),
    run: function* (bot, job) {
      if (!job.who) {
        if (!(yield* Build.buildHome(bot))) return false;
        return true;
      }
      const h = yield* Build.buildHome(bot, { who: job.who, around: job.pos, keep: job });
      if (!h) return false;
      W.remember("house", h.dim, h.pos, { who: job.who }, 0);
      say(bot, pick([`your house is done ${job.who}! it's at ${at3(h.pos)}`, `${job.who} come look at your house, ${at3(h.pos)}`]), { reply: true });
      return true;
    },
  },

  portal: {
    most: 60000, tries: 5,
    what: () => "building a nether portal",
    so: (bot) => (Inv.count(bot, m("obsidian")) < 10 ? `${Inv.count(bot, m("obsidian"))} of 10 obsidian` : ""),
    sorry: () => pick(["couldn't get it built, sorry", "the portal isn't working out"]),
    run: function* (bot, job) {
      if (!(yield* Build.buildPortal(bot, job.dim === bot.entity.dimension.id ? job.pos : undefined))) return false;
      const at = bot.known.portal?.pos;
      say(bot, `portal's done, it's at ${at ? at3(at) : "my place"}`, { reply: true });
      return true;
    },
  },

  // torches about someone, where it's dark: mobs keep away from them
  light: {
    soon: true, most: 6000, tries: 2,
    what: () => "lighting this place up",
    sorry: () => "I'm out of torches and can't make more right now",
    run: function* (bot, job) {
      const p = People.personNamed(job.who);
      const c = job.pos ?? (p ? People.ground(p) : bot.entity.location);
      job.pos = { ...c };
      if (Inv.count(bot, m("torch")) < 4 && !(yield* G.obtain(bot, m("torch"), 12, { deadline: system.currentTick + 4000 })) && !Inv.has(bot, m("torch"))) return false;
      G.doing(bot, "lighting the place up");
      if (B.dist(bot.entity.location, c) > 16 && !(yield* T.travel(bot, c, { r: 6 }))) return false;
      const dim = bot.entity.dimension;
      const spots = [];
      for (let dx = -12; dx <= 12; dx += 6) for (let dz = -12; dz <= 12; dz += 6) spots.push({ x: Math.floor(c.x) + dx, z: Math.floor(c.z) + dz });
      const from = bot.entity.location;
      spots.sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z));
      let n = job.lit ?? 0;
      for (const q of spots) {
        if (n >= 10 || !Inv.has(bot, m("torch"))) break;
        const at = floorNear(dim, { x: q.x, y: Math.floor(c.y), z: q.z });
        if (!at || S.findBlocks(dim, at, LIGHTS, 5, 3).length) continue;
        if (B.dist(B.eye(bot), at) > 4 && !(yield* S.goTo(bot, { ...at, r: 2.5 }, { tries: 1, maxNodes: 700, noBuild: true }))) continue;
        if (yield* S.placeBlock(bot, at, m("torch"))) job.lit = ++n;
        yield* S.wait(4);
      }
      say(bot, n ? pick(["there, much better", "let there be light", "all lit up"]) : "it's bright enough here", { reply: true });
      return true;
    },
  },

  // set something down by whoever asked
  place: {
    soon: true, most: 8000, tries: 2,
    what: (bot, job) => "placing " + some(1, job.item),
    sorry: (bot, job) => `can't place ${some(1, job.item)} here`,
    run: function* (bot, job) {
      if (!Inv.has(bot, job.item) && !(yield* fetch(bot, job.item, 1, 8000))) return false;
      if ((yield* People.goToPerson(bot, job.who, { near: 3 })) !== true) return false;
      for (let k = 0; k < (job.n ?? 1); k++) {
        const spot = S.spotNear(bot, 3);
        if (!spot || !(yield* S.placeBlock(bot, spot, (id) => Inv.matches(id, job.item)))) return k > 0;
        yield* S.wait(6);
      }
      say(bot, pick(["there", "done", "there you go"]), { reply: true });
      return true;
    },
  },

  // the block someone looks at (and the rest of its tree, or its vein)
  dig: {
    soon: true, most: 2400, tries: 2,
    what: (bot, job) => "breaking that " + called(job.id),
    sorry: () => "I can't break that",
    run: function* (bot, job) {
      const dim = bot.entity.dimension;
      if (dim.id !== job.dim) return "over";
      const id = B.idAt(dim, job.pos);
      if (id !== job.id) return true;
      G.doing(bot, "breaking that " + called(id));
      const tier = Number(D.blockInfo(id).tier ?? 0);
      if (tier > G.pickTier(bot) && !(yield* G.obtain(bot, G.pickFor(bot, tier), 1))) return false;
      let ok;
      if (D.GROUPS.log.includes(id) && S.ofTree(dim, job.pos.x, job.pos.y, job.pos.z)) ok = (yield* G.fellTree(bot, job.pos, G.SOURCES.log.blocks)) > 0;
      else if (/_ore$/.test(id)) ok = (yield* G.mineCluster(bot, job.pos, G.GOOD_ORES, 16)) > 0;
      else ok = yield* S.mineBlock(bot, job.pos);
      if (ok) say(bot, pick(["there", "done", "got it"]), { reply: true });
      return ok;
    },
  },

  // what someone holds out to it
  offer: {
    soon: true, most: 400, tries: 1,
    run: function* (bot, job) {
      const p = People.personNamed(job.who);
      if (!p || (yield* People.goToPerson(bot, job.who, { near: 3 })) !== true) return "over";
      const before = People.tally(bot);
      for (let k = 0; k < 6; k++) {
        B.lookAtEntity(bot, p, 30, 1);
        yield* S.collect(bot, p.location, 5, 40);
        const got = [...People.tally(bot)].filter(([id, n]) => n > (before.get(id) ?? 0));
        if (got.length) {
          People.like(bot, job.who, got.some(([id]) => PRECIOUS.test(id)) ? 1.5 : 0.7);
          // ("cook this": it goes and does that, and brings it back)
          const list = job.cook ? got.flatMap(([id, n]) => {
            const out = D.SMELT[D.bare(id)];
            return out ? [{ item: m(out), n: n - (before.get(id) ?? 0), keep: Inv.count(bot, m(out)) }] : [];
          }) : [];
          if (list.length) {
            say(bot, pick(["ok, I'll cook that", "on it, one moment", "got it, I'll bring it when it's done"]), { reply: true });
            add(bot, { kind: "get", who: job.who, list });
            return true;
          }
          say(bot, { cheerful: "thank you!! :D", chill: "thanks", grumpy: "oh. thanks", nerdy: "thank you, that's useful", competitive: "nice, thanks" }[bot.style] ?? "thanks!", { reply: true });
          Inv.equipArmor(bot);
          return true;
        }
        yield* S.wait(20);
      }
      return "over";
    },
  },

  sleep: {
    soon: true, most: 14000, tries: 2,
    what: () => "going to bed",
    sorry: () => "can't sleep, sorry",
    run: function* (bot) {
      const e = bot.entity;
      const isBed = (at) => at && at.dim === e.dimension.id && B.dist(at.pos, e.location) < 160 && /bed/.test(B.idAt(e.dimension, at.pos));
      let bed = isBed(bot.spawn) ? bot.spawn.pos : bot.home?.bed && isBed({ dim: bot.home.dim, pos: bot.home.bed }) ? bot.home.bed : undefined;
      let own = false;
      G.doing(bot, "going to bed");
      if (!bed) {
        const beds = (id) => /bed$/.test(id);
        if (!Inv.has(bot, beds) && !(yield* G.obtain(bot, m("bed"), 1, { deadline: system.currentTick + 5000 }))) {
          say(bot, "I don't have a bed and there's no wool around", { reply: true });
          return "over";
        }
        const spot = S.spotNear(bot, 2);
        if (!spot || !(yield* S.placeBlock(bot, spot, beds))) return false;
        bed = spot;
        own = true;
      }
      bot.sleptAt = system.currentTick;
      if (!(yield* S.sleep(bot, bed))) return false;
      if (own && (!bot.home || B.dist(bot.home.pos, bed) > 24)) {
        yield* S.mineBlock(bot, bed);
        bot.spawn = null;
      }
      return true;
    },
  },

  // what it doesn't need on it, into a chest that's about
  store: {
    soon: true, most: 1600, tries: 2,
    what: () => "putting things in a chest",
    sorry: () => "I can't get to the chest",
    run: function* (bot, job) {
      const dim = bot.entity.dimension;
      const p = People.personNamed(job.who);
      const near = p && p.dimension.id === dim.id ? p.location : bot.entity.location;
      const box = S.findBlocks(dim, near, BOXES, 12, 6)[0];
      if (!box) {
        say(bot, "I don't see a chest around", { reply: true });
        return "over";
      }
      G.doing(bot, "putting things in a chest");
      if (!(yield* S.goTo(bot, { ...box, r: 2.5 }, { tries: 3 }))) return false;
      /** (what it's kept of each thing so far) @type {Map<string, number>} */
      const kept = new Map();
      const n = yield* S.deposit(bot, box, (id, k) => {
        const most = Math.max(keeps(bot, id), D.toolInfo(id).type !== "hand" || D.armorInfo(id) || D.FOOD[D.bare(id)] || /torch|crafting_table|bed$|bucket/.test(id) ? k : 0);
        const had = kept.get(id) ?? 0;
        if (had >= most) return false;
        kept.set(id, had + k);
        return true;
      });
      say(bot, n ? pick(["done, it's in the chest", "all in there", "ok, put it in the chest"]) : pick(["I only have what I need on me", "nothing to put in there"]), { reply: true });
      return true;
    },
  },

  // things out of a chest near them, for someone
  chest: {
    soon: true, most: 2400, tries: 2,
    what: (bot, job) => "getting something out of a chest for " + job.who,
    sorry: () => "I can't get to the chest",
    run: function* (bot, job) {
      // (it has them: only the bringing is left)
      if (job.took) return yield* deliver(bot, job);
      const dim = bot.entity.dimension;
      const p = People.personNamed(job.who);
      const near = p && p.dimension.id === dim.id ? p.location : bot.entity.location;
      const boxes = S.findBlocks(dim, near, BOXES, 16, 6).slice(0, 6);
      if (!boxes.length) {
        say(bot, "I don't see a chest around", { reply: true });
        return "over";
      }
      G.doing(bot, "looking in the chest for " + job.who);
      let looked = 0;
      for (const box of boxes) {
        if (job.list.every((t) => (t.got ?? 0) >= t.n)) break;
        if (!(yield* S.goTo(bot, { ...box, r: 2.5 }, { tries: 2 }))) continue;
        looked++;
        for (const t of job.list) {
          // ("a sword": whichever there is)
          if (t.kind && !t.got) t.item = S.inside(bot, box).find((id) => D.bare(id).endsWith("_" + t.kind)) ?? t.item;
          if ((t.got ?? 0) < t.n && S.inside(bot, box).some((id) => Inv.matches(id, kindOf(t.item)))) t.got = (t.got ?? 0) + (yield* S.withdraw(bot, box, kindOf(t.item), t.n - (t.got ?? 0)));
        }
      }
      if (!looked) return false;
      const got = job.list.filter((t) => t.got > 0).map((t) => ({ item: t.item, n: t.got, keep: Math.max(0, Inv.count(bot, kindOf(t.item)) - t.got) }));
      const none = job.list.filter((t) => !t.got && !whyNot(bot, t.item));
      if (got.length) {
        job.took = true;
        job.list = got;
        return yield* deliver(bot, job);
      }
      if (none.length) {
        const what = listed(none.map((t) => called(t.item)));
        say(bot, `there's no ${what} in there. want me to get you some?`, { reply: true });
        bot.asked = { who: job.who, at: system.currentTick, intent: { act: "get", things: none.map((t) => ({ item: t.item, n: t.n, name: called(t.item) })) } };
      } else say(bot, "it's not in there", { reply: true });
      return true;
    },
  },

  // its own gear and pockets
  trade: {
    most: 12000, tries: 2,
    what: () => "trading with the villagers",
    sorry: () => "no luck with the villagers",
    run: function* (bot, job) {
      if (!St.villagersNear(bot, 40).length) {
        const v = W.recall("village", bot.entity.dimension.id, bot.entity.location)[0];
        if (!v || !(yield* T.travel(bot, v.pos, { r: 12 }))) return false;
      }
      const got = yield* St.tradeFor(bot, job.item ? [job.item] : [m("bread"), m("arrow"), m("ender_pearl"), m("iron_chestplate"), m("shield")]);
      say(bot, got.length ? "got " + listed(got.map(([id, n]) => some(Number(n), String(id)))) : "nothing I can afford right now", { reply: true });
      return true;
    },
  },
  enchant: {
    most: 4000, tries: 1,
    what: () => "enchanting its gear",
    sorry: (bot) => (bot.level < 1 ? "I need more levels for that" : !Inv.has(bot, m("lapis_lazuli")) ? "I need lapis for that" : "I need an enchanting table for that"),
    run: function* (bot) {
      return yield* St.enchant(bot);
    },
  },
  repair: {
    most: 4000, tries: 1,
    what: () => "fixing its gear",
    sorry: () => "nothing I can fix right now. I'd need an anvil, or two of the same",
    run: function* (bot) {
      return (yield* St.anvilRepair(bot)) || (yield* St.grind(bot));
    },
  },
  drop: {
    soon: true, most: 600, tries: 1,
    run: function* (bot) {
      G.doing(bot, "throwing out its junk");
      const n = yield* S.tossJunk(bot);
      if (!n) say(bot, "nothing to throw out", { reply: true });
      return true;
    },
  },
  eat: {
    soon: true, most: 200, tries: 1,
    run: function* (bot) {
      const food = Inv.bestFood(bot, 20 - bot.hunger, true);
      if (!food) {
        say(bot, "I've got nothing to eat", { reply: true });
        return "over";
      }
      return yield* S.eat(bot, food);
    },
  },
  harvest: {
    most: 6000, tries: 1,
    what: () => "harvesting the crops",
    sorry: () => "nothing's ripe here",
    run: function* (bot) {
      G.doing(bot, "harvesting the crops");
      let n = 0;
      while (n < 8 && (yield* G.harvestCrops(bot))) n++;
      if (n) say(bot, "crops are in, and planted again", { reply: true });
      return n > 0;
    },
  },

  // a step out of someone's way; or well away from them
  aside: {
    soon: true, most: 100, tries: 1,
    run: function* (bot, job) {
      const p = People.personNamed(job.who);
      if (!p) return "over";
      const l = bot.entity.location;
      const a = Math.atan2(l.z - p.location.z, l.x - p.location.x);
      for (const turn of [0, 0.9, -0.9, 1.7, -1.7]) {
        const to = { x: Math.floor(l.x + Math.cos(a + turn) * 3), y: Math.floor(l.y), z: Math.floor(l.z + Math.sin(a + turn) * 3), r: 1 };
        if (yield* S.goTo(bot, to, { tries: 1, maxNodes: 200, noBuild: true })) break;
      }
      return true;
    },
  },
  away: {
    soon: true, most: 600, tries: 1,
    run: function* (bot, job) {
      const p = People.personNamed(job.who);
      G.doing(bot, "leaving " + job.who + " alone");
      if (p) yield* C.flee(bot, [p.location], 24);
      return true;
    },
  },

  emote: {
    soon: true, most: 200, tries: 1,
    run: function* (bot, job) {
      const p = People.personNamed(job.who);
      B.stop(bot);
      if (p) B.lookAtEntity(bot, p, 40, 2);
      const spin = function* (ticks, step) {
        bot.busyLook = true;
        for (let t = 0; t < ticks; t++) {
          bot.yaw = B.wrap(bot.yaw + step);
          B.lookAt(bot, { x: bot.entity.location.x + B.forward(bot.yaw).x * 3, y: B.eye(bot).y, z: bot.entity.location.z + B.forward(bot.yaw).z * 3 }, 2, 6);
          yield;
        }
        bot.busyLook = false;
      };
      switch (job.what) {
        case "jump":
          for (let k = 0; k < 3; k++) {
            B.jump(bot);
            yield* S.wait(14);
          }
          break;
        case "five":
          if (p && B.dist(p.location, bot.entity.location) < 12) yield* People.goToPerson(bot, job.who, { level: true });
          B.jump(bot);
          B.swing(bot);
          yield* S.wait(8);
          break;
        case "wave":
          B.setUse(bot, 7);
          yield* S.wait(36);
          B.setUse(bot, 0);
          break;
        case "sneak":
          for (let t = 0; t < 60; t++) {
            bot.sneak = true;
            yield;
          }
          bot.sneak = false;
          break;
        case "spin":
          yield* spin(24, 30);
          break;
        case "dance":
          for (let k = 0; k < 4; k++) {
            for (let t = 0; t < 10; t++) {
              bot.sneak = t % 5 < 3;
              yield;
            }
            bot.sneak = false;
            B.swing(bot);
            if (k % 2) B.jump(bot);
            yield* spin(12, k % 2 ? -30 : 30);
          }
          break;
        default: {
          // (what they're looking at)
          if (!p) break;
          try {
            const f = p.getViewDirection();
            const h = p.getHeadLocation();
            const hit = p.getBlockFromViewDirection({ maxDistance: 24 });
            const at = hit ? hit.block.location : { x: h.x + f.x * 10, y: h.y + f.y * 10, z: h.z + f.z * 10 };
            B.lookAt(bot, { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 }, 60, 3);
          } catch {
            /* ignore */
          }
          yield* S.wait(50);
        }
      }
      return true;
    },
  },
};

/** The floor in a column near a height: where a torch could stand. @param {any} dim @param {Vector3} p */
function floorNear(dim, p) {
  for (const dy of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
    const q = { x: p.x, y: p.y + dy, z: p.z };
    const here = B.idAt(dim, q);
    if (here !== "minecraft:air" && !/^minecraft:(short_grass|tall_grass|fern)$/.test(here)) continue;
    const under = B.idAt(dim, { ...q, y: q.y - 1 });
    if (D.isFloor(under) && !/_leaves$|glass|slab|stairs|fence|wall/.test(under)) return q;
  }
  return undefined;
}

// ---------------------------------------------------------------- answering
/** What someone may ask of it even when it's cross with them. */
const ALWAYS = new Set(["stop", "stuck", "unfollow", "unguard", "unhelp", "aside", "away", "peace", "free", "careful", "emote"]);
/** @param {any} bot @param {Intent} it what it asks someone (their "yes" means this) @param {any} p */
function wonder(bot, p, it) {
  bot.asked = { who: p.name, at: system.currentTick, intent: it };
}

/** What it's doing, as it'd tell someone. @param {any} bot @param {any} [p] */
export function busyWith(bot, p) {
  const job = bot.job;
  const kind = job && JOBS[job.kind];
  let what = kind?.what?.(bot, job) ?? bot.doing ?? "just hanging around";
  // (its job waits for something, and it's getting on with its own things meanwhile)
  if (kind && (job.wait ?? 0) > system.currentTick + 120 && bot.doing) what = bot.doing;
  if (p) what = what.replace(new RegExp(`\\b${p.name.replace(/[^\w ]/g, ".")}\\b(?:'s)?`, "g"), (x) => (/'s$/.test(x) ? "your" : "you"));
  what = what.replace(/\bits (?=house|gear|own|junk|chest|things)/g, "my ");
  const so = kind?.so?.(bot, job);
  return what + (so && !(/^getting /.test(so)) ? `, ${so}${job.kind === "get" && !/^I've/.test(so) ? " so far" : ""}` : "");
}

/** What it'll do after that, for its menu. @param {any} bot @param {any} p */
export function waiting(bot, p) {
  return (bot.requests ?? []).map((j) => JOBS[j.kind]?.what?.(bot, j)).filter(Boolean).map((w) => String(w).split(p.name + "'s").join("your").split(p.name).join("you"));
}
/** What it asked someone, if it's still waiting to hear. @param {any} bot @param {string} name */
export function asking(bot, name) {
  return bot.asked?.who === name && system.currentTick - bot.asked.at < 700 ? bot.asked : undefined;
}

const ASKS = new Set(["how", "where", "chat", "goals", "what", "why", "have"]);
const FETCHES = new Set(["get", "give", "chest", "build", "place", "offer"]);
/** What it says to what's about something that's only in this pack, if that's what it is. @param {Intent} it */
function aboutOurs(it) {
  const raw = it.raw ?? "";
  // (as it was typed, or spelled as it should be)
  const [, says, ours] = OWN_FACTS.find(([re]) => re.test(raw) || (!!it.what && re.test(it.what))) ?? [];
  if (!says || (it.act === "have" && !ours)) return "";
  if (ASKS.has(it.act)) return pick(says);
  // ("get me the asmodeus key" is no "get asmodeus!")
  const fetch = FETCHES.has(it.act) || (it.act === "attack" && !/\b(?:kill|attack|fight|beat|slay|hit|smash)\b/.test(raw));
  return ours && fetch ? "can't get you that one. " + pick(says) : "";
}

/**
 * What it says to one thing someone said, and whatever it does about it. A string is all it
 * says; {go} is something it's off to do ("16 wood coming up"), which it says yes to in its own way.
 * @param {any} bot @param {any} p @param {Intent} it @returns {string | {go: string} | undefined}
 */
function answer(bot, p, it) {
  const n = p.name;
  const now = system.currentTick;
  const style = bot.style;
  const likes = People.liking(bot, n);
  const by = (o, other) => o[style] ?? other;
  if (DOES.has(it.act) && !ALWAYS.has(it.act) && People.cross(bot, p)) {
    bot.why = "because you hit me";
    return line(bot, "cross", { n });
  }
  const own = aboutOurs(it);
  if (own) return own;
  switch (it.act) {
    // ---- with someone
    case "follow": {
      const who = it.who ?? n;
      if (!People.personNamed(who)) return `who's ${who}?`;
      if (bot.stay?.guard && who === n) bot.guard = { who };
      bot.follow = who;
      bot.stay = null;
      bot.helping = null;
      if (bot.guard?.pos) bot.guard = null;
      return { go: who === n ? pick(["right behind you", "following you", "lead the way", "coming with you"]) : "following " + who };
    }
    case "unfollow":
      bot.follow = null;
      bot.helping = null;
      if (bot.guard?.who) bot.guard = null;
      return by({ grumpy: "fine", cheerful: "ok! I'll be around" }, pick(["ok", "ok, I'll do my own thing then", "sure"]));
    case "come":
      // (told to wait before: that's over, and it goes along with them again if it did before;
      // guarding a place, it goes back to that)
      if (bot.stay && !bot.guard?.pos && (bot.stay.by ?? n) === n) {
        if (bot.stay.was === n) bot.follow = n;
        if (bot.stay.guard) bot.guard = { who: n };
        bot.stay = null;
      }
      add(bot, { kind: "come", who: n });
      return { go: farFrom(bot, n) > 40 ? "on my way, I'm a bit far" : pick(["coming", "on my way", "omw"]) };
    case "stay":
      bot.stay = { dim: bot.entity.dimension.id, pos: { ...bot.entity.location }, by: n, was: bot.follow ?? bot.stay?.was, guard: bot.guard ? bot.guard.who === n : bot.stay?.guard };
      bot.follow = null;
      bot.guard = null;
      bot.helping = null;
      dropAll(bot);
      return { go: pick(["I'll wait here", "waiting here", "not moving"]) };
    case "free":
      bot.stay = null;
      bot.follow = null;
      bot.guard = null;
      bot.helping = null;
      return it.what ? { go: "going " + it.what } : line(bot, "back_to_it");
    case "stop": {
      const was = bot.job || bot.follow || bot.stay || bot.guard || bot.helping;
      // ("keep going" takes it up again)
      if (was) bot.dropped = { at: now, job: bot.job, requests: bot.requests, follow: bot.follow, guard: bot.guard, helping: bot.helping };
      dropAll(bot);
      bot.follow = null;
      bot.stay = null;
      bot.guard = null;
      bot.helping = null;
      if (it.what === "changed") return pick(["ok. what do you want then?", "ok, so what do you need?"]);
      return was ? pick(["ok, stopping", "alright, forget it then", "ok"]) : pick(["ok", "wasn't doing anything for you anyway :P", "stop what?"]);
    }
    case "goOn": {
      const d = bot.dropped;
      bot.dropped = null;
      if (d && now - d.at < 6000 && now >= d.at && !bot.job) {
        Object.assign(bot, { follow: d.follow, guard: d.guard, helping: d.helping, stay: null, job: d.job, requests: d.requests ?? [] });
        if (d.job) d.job.wait = 0;
        return { go: d.job ? pick(["back to it then", "I'm back on it"]) : pick(["going on then", "ok, still with you"]) };
      }
      if (bot.stay) {
        bot.stay = null;
        return line(bot, "back_to_it");
      }
      return "yep, still " + busyWith(bot, p);
    }
    case "enough": {
      // what it has by now will do: it brings that
      const job = errands(bot, n)[0];
      if (!job) return answer(bot, p, { act: "stop" });
      const list = /** @type {Part[]} */ (job.list).map((t) => ({ ...t, keep: t.keep ?? keeps(bot, t.item) }));
      for (const t of list) t.n = gotOf(bot, t) + (rawOf(bot, t)?.[1] ?? 0);
      job.list = list.filter((t) => t.n > 0);
      if (job === bot.job) bot.restart = true;
      if (job.list.length) return { go: `I'll bring you the ${listed(job.list.map((/** @type {Part} */ t) => some(t.n, t.item)))} I've got`.replace("the a ", "the ") };
      if (job === bot.job) bot.job = null;
      bot.requests = bot.requests.filter((/** @type {any} */ j) => j !== job);
      return pick(["ok, I'll leave it then", "ok, stopping"]);
    }
    case "again": {
      const last = bot.lastAsk;
      // ("10 more", "make it 20", while it's out getting it: of several things, the last they named, be it a whole armor)
      const on = errands(bot, n)[0];
      if (on?.list.length) {
        const all = /** @type {Part[]} */ (on.list);
        const named = last?.things?.length ? itemsOf(bot, last.things[last.things.length - 1]) : [];
        const ofIt = all.filter((t) => named.includes(t.item));
        const parts = !it.n ? all : ofIt.length ? ofIt : all.slice(-1);
        const again = (/** @type {Part} */ t) => (all.length > 1 ? Math.max(1, t.n) : last?.things?.[0]?.n ?? usual(t.item));
        const other = parts.map((t) => recount(bot, on, t, it.set ? it.n ?? t.n : t.n + (it.n ?? again(t)))).some(Boolean);
        const what = listed(parts.map(counted));
        return other ? { go: pick([`${what} then`, `I'll make it ${what}`]) } : `yep, ${what}`;
      }
      if (it.set && last?.things?.length !== 1) return pick([`${it.n} what?`, `${it.n} of what?`]);
      // ("make it 20", and it has just handed them 10)
      const had = last?.things?.[0]?.n ?? 0;
      if (it.set && had && now - (bot.gaveAt ?? -1e9) < 1200) {
        if (it.n <= had) return pick(["you've got that many already", `I gave you ${had} already`]);
        return answer(bot, p, { act: "again", n: it.n - had });
      }
      if (!last || (it.n && it.n > 1 && !last.things?.length)) return pick(["again what?", "more of what?", "what do you mean?"]);
      const things = last.things?.map((/** @type {Thing} */ t) => ({ ...t, n: it.n ?? t.n, all: undefined, half: undefined, lots: undefined }));
      return answer(bot, p, { ...last, act: last.act === "give" ? "get" : last.act, things, hungry: undefined, instead: undefined });
    }
    case "stuck": {
      // (it may well be, and not know it: whatever it was trying, it starts afresh)
      const still = now - (bot.movedAt ?? now) > 120 && !bot.stay;
      if (!it.ask || still) bot.restart = true;
      if (it.ask) return still ? pick(["a bit, one sec", "kinda. trying another way"]) : `no, I'm ${busyWith(bot, p)}`;
      return pick(["am I? one sec", "let me try another way", "ok, trying something else"]);
    }
    case "store":
      add(bot, { kind: "store", who: n });
      return { go: pick(["I'll put it in the chest", "putting my stuff in the chest"]) };
    case "away":
      bot.follow = null;
      bot.stay = null;
      bot.guard = null;
      bot.helping = null;
      add(bot, { kind: "away", who: n });
      return by({ cheerful: "aw, ok :(", grumpy: "gladly" }, pick(["ok ok, I'm going", "fine, bye"]));
    case "aside":
      add(bot, { kind: "aside", who: n });
      return pick(["oh sorry", "my bad", "oops, sorry"]);
    case "guard":
      if (it.place) {
        const at = { dim: p.dimension.id, pos: { ...People.ground(p) } };
        bot.guard = { dim: at.dim, pos: at.pos };
        bot.stay = at;
        bot.follow = null;
        bot.helping = null;
        return { go: "guarding this place. nothing gets in" };
      } else {
        const who = it.who ?? n;
        if (!People.personNamed(who)) return `who's ${who}?`;
        bot.guard = { who };
        bot.follow = who;
        bot.stay = null;
        bot.helping = null;
        return { go: who === n ? pick(["I've got your back", "nothing's touching you", "guarding you"]) : "guarding " + who };
      }
    case "unguard":
      bot.guard = null;
      if (bot.stay) bot.stay = null;
      return pick(["ok, you're on your own then", "ok, off duty"]);
    case "help": {
      const who = it.who ?? n;
      if (!People.personNamed(who)) return `who's ${who}?`;
      bot.helping = { who };
      bot.follow = who;
      bot.stay = null;
      if (bot.guard?.pos) bot.guard = null;
      const w = bot.work?.who === who && now - bot.work.at < 1200 ? bot.work : undefined;
      const at = w ? { log: "chopping", ore: "mining", rock: "mining", soil: "digging", crop: "farming" }[w.kind] : undefined;
      return { go: w?.how === "place" ? "I'll help you build, I'll keep you stocked up on blocks" : at ? `I'll help you with the ${at}` : "I'll help, you start and I'll do what you do" };
    }
    case "unhelp":
      bot.helping = null;
      return pick(["ok, no problem", "alright, it's all yours"]);

    // ---- somewhere
    case "goto": {
      let to;
      if (it.place) {
        to = locate(bot, p, it.place);
        if (typeof to === "string") return to;
      } else to = { dim: p.dimension.id, pos: it.pos, name: "" };
      add(bot, { kind: "goto", who: n, dim: to.dim, pos: to.pos, name: to.name || undefined, r: to.r });
      return { go: "going to " + (to.name || at3(to.pos)) };
    }
    case "home": {
      if (!bot.home) {
        wonder(bot, p, { act: "build", what: "house", self: true });
        return "I don't have a house yet. should I build one?";
      }
      add(bot, { kind: "goto", who: n, dim: bot.home.dim, pos: bot.home.pos, name: "my house", home: true });
      return { go: pick(["going home", "heading home"]) };
    }
    case "lead": {
      if (it.pos) {
        add(bot, { kind: "lead", who: n, dim: p.dimension.id, pos: it.pos, name: at3(it.pos) });
        return { go: "follow me, " + wayTo(p.location, it.pos) };
      }
      if (!it.place) {
        if (!bot.lastPlace) return "sure, where to? a village, my house, some coordinates?";
        it.place = "there";
      }
      const to = locate(bot, p, it.place);
      if (typeof to === "string") {
        if (/village|fortress/.test(it.place)) wonder(bot, p, { act: "search", place: it.place });
        return to + (/village|fortress/.test(it.place) ? ". want me to look for one?" : "");
      }
      add(bot, { kind: "lead", who: n, dim: to.dim, pos: to.pos, name: to.name, r: to.r });
      return { go: `follow me${to.dim === p.dimension.id ? ", " + wayTo(p.location, to.pos).replace("right here", "it's right here") : ", it's in the " + WORLDS[to.dim]}` };
    }
    case "search":
      add(bot, { kind: "search", who: n, place: it.place, known: W.recall(it.place).map((f) => at3(f.pos)) });
      return { go: `I'll go look for a ${it.place}` };
    case "sleep": {
      if (bot.entity.dimension.id !== OW) return "beds explode here. not a good idea";
      const t = world.getTimeOfDay();
      if (t < 12542 || t > 23400) {
        bot.sleepAsked = true;
        return pick(["it's still day. I'll go to bed when it's dark", "ok, once it gets dark"]);
      }
      add(bot, { kind: "sleep", who: n });
      return { go: pick(["going to bed", "good night"]) };
    }

    // ---- fighting
    case "attack": {
      if (it.who || (it.mobs ?? []).some((id) => /^minecraft:player$/.test(id))) return `I'm not fighting ${it.who ?? "people"}`;
      let foe;
      let mob = it.mob;
      if (it.what === "that" || !it.mobs) {
        foe = lookedAt(p);
        if (it.what === "that") {
          if (!foe) return "kill what? look at it when you ask me";
          mob = called(foe.typeId);
        } else foe = undefined;
      }
      const big = (it.mobs ?? [foe?.typeId]).some((id) => id && (Sense.DREAD.has(id) || id === "zt:ultima_iron_golem" || id === "minecraft:ender_dragon"));
      if (big) {
        const tip = known(TIPS, mob, it.mobs)?.[0];
        return line(bot, "too_strong", { x: a(mob ?? "that") }) + (tip ? ". " + tip : "");
      }
      if (foe && (foe.typeId === "minecraft:player" || foe.typeId === "zt:player")) return "I'm not fighting people for you";
      if ((it.mobs ?? [foe?.typeId]).some((id) => /^minecraft:(villager|villager_v2|iron_golem|snow_golem|wandering_trader)$/.test(id ?? ""))) return by({ cheerful: "no!! they're nice" }, pick(["no, leave them alone", "nah, they didn't do anything"]));
      if (foe && pet(foe)) return "that's somebody's pet!";
      add(bot, { kind: "attack", who: n, ids: foe ? undefined : it.mobs, eid: foe?.id, mob: mob ?? "monsters", all: it.all });
      if (bot.peace) bot.peace = bot.peace.filter((id) => !(it.mobs ?? []).includes(id));
      return { go: pick(["on it", "I'll get it", "watch this"]) };
    }
    case "alert": {
      // "creeper!!"
      let near;
      try {
        near = p.dimension.getEntities({ location: p.location, maxDistance: 24 }).filter((e) => it.mobs?.includes(e.typeId)).sort((x, y) => B.dist(x.location, p.location) - B.dist(y.location, p.location))[0];
      } catch {
        near = undefined;
      }
      if (!near) return pick(["where?!", "where? I don't see it", `a ${it.mob}? where?`]);
      B.lookAtEntity(bot, near, 40, 3);
      if (People.tooStrong(near)) return near.typeId === "zt:ultima_iron_golem" ? "it's friendly. don't hit it!!" : pick(["RUN", "nope nope nope, run!", "I see it. RUN"]);
      if (Sense.kindOf(near) !== "hostile") return pick(["I see it, it won't do anything", "aww"]);
      bot.defend = near;
      return line(bot, "my_turn", { n });
    }
    case "peace": {
      if (it.who) {
        bot.defend = undefined;
        return pick(["ok, I won't", "fine, I'll be nice"]);
      }
      if (!it.mobs) {
        bot.defend = undefined;
        return pick(["ok ok, not touching it", "sorry, I'll leave it alone"]);
      }
      bot.peace = [...new Set([...(bot.peace ?? []), ...it.mobs])];
      if (bot.defend && it.mobs.includes(bot.defend.typeId)) bot.defend = undefined;
      return { go: `I'll leave the ${it.mob}s alone` };
    }
    case "duel":
      if (B.health(bot) < 14) return "not now, I'm hurt";
      if (bot.entity.dimension.id !== p.dimension.id) return "come here first then";
      add(bot, { kind: "duel", who: n });
      return by({ competitive: "you're SO going down. first to 5 hearts loses", cheerful: "ok! first to 5 hearts loses :D", grumpy: "you'll regret it. first to 5 hearts loses" }, "ok, 1v1. first to 5 hearts loses");

    // ---- things
    case "get":
    case "give":
      return things(bot, p, it);
    case "place": {
      const t = it.things?.[0];
      if (!t?.item) return "place what?";
      const no = Inv.has(bot, t.item) ? undefined : whyNot(bot, t.item);
      if (no) return no;
      add(bot, { kind: "place", who: n, item: t.item, n: Math.min(8, t.n ?? 1) });
      return { go: "one sec" };
    }
    case "mineThat": {
      let hit;
      try {
        hit = p.getBlockFromViewDirection({ maxDistance: 32 });
      } catch {
        hit = undefined;
      }
      if (!hit?.block) return "break what? look at it when you ask me";
      const id = hit.block.typeId;
      if (!bot.world.build) return "I'm not allowed to break blocks in this world";
      if (/chest|barrel|bed$|shulker|bedrock|portal|furnace|_door$/.test(id) || D.blockInfo(id).h < 0) return `not the ${called(id)}`;
      add(bot, { kind: "dig", who: n, dim: p.dimension.id, pos: { ...hit.block.location }, id });
      return { go: `that ${called(id)}? done in a second` };
    }
    case "recover": {
      const g = People.graveOf(n);
      if (!g) return "I didn't see where you died, sorry";
      if (!People.freshGrave(g)) return `you died at ${at3(g.pos)}, but your stuff's long gone, sorry`;
      if (!add(bot, { kind: "recover", who: n, dim: g.dim, pos: g.pos, t: g.t, tick: g.tick })) return "I'm on it!";
      return { go: `getting your stuff from ${at3(g.pos)}` };
    }
    case "heal":
      add(bot, { kind: "feed", who: n, asked: true, apple: B.health({ entity: p }) <= 8 });
      return Inv.bestFood(bot, 10) || Inv.has(bot, m("golden_apple")) ? { go: "coming with food, stay alive" } : { go: "I'll find you something to eat, hide!" };
    case "light":
      add(bot, { kind: "light", who: n });
      return { go: Inv.count(bot, m("torch")) >= 4 ? "lighting it up" : "I'll make some torches first" };
    case "build":
      return build(bot, p, it);
    case "offer":
      add(bot, { kind: "offer", who: n, cook: it.what === "cook" });
      return it.what === "cook" ? pick(["sure, throw it here", "ok, drop it here and I'll cook it"]) : pick(["for me?", "ooh what is it", "throw it here"]);
    case "trade": {
      const near = St.villagersNear(bot, 40).length;
      if (!near && !W.recall("village", bot.entity.dimension.id).length) {
        wonder(bot, p, { act: "search", place: "village" });
        return "I don't know any villagers. want me to look for a village?";
      }
      add(bot, { kind: "trade", who: n });
      return { go: "I'll see what the villagers have" };
    }
    case "swap":
      wonder(bot, p, { act: "offer" });
      return "sure. throw me what you're giving and tell me what you want for it";
    case "enchant":
    case "repair":
    case "drop":
    case "eat":
    case "harvest":
      add(bot, { kind: it.act, who: n });
      return { go: { enchant: "I'll try to enchant something", repair: "I'll fix my stuff", drop: "my inventory's a mess anyway", eat: "I was getting hungry", harvest: "I'll get the crops in" }[it.act] };
    case "wear":
      return Inv.equipArmor(bot) ? "better?" : Inv.armorPoints(bot) ? "I'm wearing the best I've got" : "I don't have any armor. got some for me?";
    case "emote":
      add(bot, { kind: "emote", who: n, what: it.what });
      return it.what === "wave" ? pick(["o/", "hi!"]) : it.what === "look" ? pick(["ooh", "what am I looking at?", "nice"]) : it.what === "dance" ? pick(["*dances*", "check this out"]) : it.what === "five" ? pick(["o/ \\o", "*high five*", "*slap* yeah!"]) : pick(["ok lol", "like this?"]);

    // ---- asking it
    default:
      return talk(bot, p, it);
  }
}
/** "a creeper titan", "an omegafish" @param {string} w */
const a = (w) => (/^(?:the |that|this|monsters|(?:crabulon|magmatizm|soul magmatizm|osmatron|asmodeus|seek|rush|ambush)$)/.test(w) ? w : (/^[aeiou]/.test(w) ? "an " : "a ") + w);

/** The mob someone's looking at. @param {any} p @returns {Entity | undefined} */
function lookedAt(p) {
  try {
    return p.getEntitiesFromViewDirection({ maxDistance: 32 }).map((h) => h.entity).find((e) => Sense.kindOf(e) !== "thing");
  } catch {
    return undefined;
  }
}

/** Asked for a house, a portal, or something it can't build. @param {any} bot @param {any} p @param {Intent} it */
function build(bot, p, it) {
  const n = p.name;
  if (!bot.world.build) return "I'm not allowed to place blocks in this world (the Player API has a switch for it)";
  if (it.what === "other") {
    if (/farm/.test(it.unknown ?? "")) return "I can harvest and replant crops, but I'm no good at building farms";
    wonder(bot, p, { act: "help" });
    return pick([`I can't build a ${it.unknown} by myself, but I'll help if you start. want me to?`, `a ${it.unknown}? not on my own. start it and I'll help, ok?`]);
  }
  if (it.what === "portal") {
    const known = W.recall("portal", OW, p.location)[0];
    if (known && B.flat(known.pos, p.location) < 300 && p.dimension.id === OW) return tellPlace(bot, p, { dim: OW, pos: known.pos, name: "there's one already. the portal", r: 3 });
    if (!add(bot, { kind: "portal", who: n, dim: OW, pos: p.dimension.id === OW ? { ...People.ground(p) } : undefined })) return "already on it";
    return { go: Inv.count(bot, m("obsidian")) >= 10 ? "building you a portal" : "I'll build one. I need 10 obsidian first, so it'll take a while" };
  }
  if (p.dimension.id !== OW || bot.entity.dimension.id !== OW) return "not here, back in the overworld";
  // its own
  if (it.self || !it.mine) {
    if (bot.home) {
      wonder(bot, p, { act: "build", what: "house", mine: true });
      return `I already have a house, at ${at3(bot.home.pos)}. want one too?`;
    }
    if (it.self) {
      if (!add(bot, { kind: "house" })) return "already on it";
      return { go: "building myself a house" };
    }
  }
  if (!add(bot, { kind: "house", who: n, dim: OW, pos: { ...People.ground(p) } })) return "already on it";
  return { go: "building you a house, right around here" };
}

/** Asked to give or get things. @param {any} bot @param {any} p @param {Intent} it */
function things(bot, p, it) {
  const n = p.name;
  const to = it.who ?? n;
  const friend = People.liking(bot, n) >= 3;
  if (it.who && !People.personNamed(it.who)) return `who's ${it.who}?`;
  // "give me everything"
  if (it.all) {
    if (!friend) return pick(["lol no", "nice try", "maybe if we were friends"]);
    const list = [...People.tally(bot)].map(([id]) => ({ item: id, n: Math.min(64, spare(bot, id)), keep: keeps(bot, id) })).filter((t) => t.n > 0 && !/_(helmet|chestplate|leggings|boots)$/.test(t.item)).slice(0, 12);
    if (!list.length) return "I only have what I'm using";
    add(bot, { kind: "give", who: to, list });
    return { go: "you can have what I don't need" };
  }
  if (it.from === "chest") {
    const list = (it.things ?? []).filter((t) => t.kind !== "all").flatMap((t) => itemsOf(bot, t).slice(0, 1).map((id) => ({ item: id, n: howMany(t, id), kind: t.mat ? undefined : t.kind })));
    if (!list.length) return it.unknown ? `what's ${aThing(it.unknown)}?` : "what do you need from the chest?";
    return add(bot, { kind: "chest", who: to, list }) ? { go: pick(["let me look in the chest", "one sec, checking the chest"]) } : "already on it";
  }
  if (!it.things?.length) {
    if (it.mobs) {
      // "get me a cow"
      return pick([`I can't carry a ${it.mob}`, `a ${it.mob}? how, I don't have a leash that big`]);
    }
    const fact = FACTS.find(([re]) => re.test(it.raw ?? it.unknown ?? ""));
    if (fact) return "I can't get that one for you. " + pick(fact[1]);
    return it.unknown ? pick([`what's ${aThing(it.unknown)}?`, `I don't know what ${aThing(it.unknown)} is`, `${it.unknown}? never heard of it`]) : it.act === "give" ? "give you what?" : "get what?";
  }
  /** @type {Part[]} */
  const now = [];
  /** @type {Part[]} */
  const later = [];
  const no = [];
  /** @type {Part[]} */
  const changed = [];
  let same = false;
  let lead = "";
  for (const t of it.things) {
    if (t.kind === "all") continue;
    let ids = itemsOf(bot, t);
    // "give me a sword": whichever it can spare
    if (it.act === "give" && t.kind && !t.mat) {
      const extra = Inv.idsOf(bot, (id) => D.bare(id).endsWith("_" + t.kind)).find((id) => spare(bot, id) > 0);
      if (extra) ids = [extra];
    }
    for (const id of ids) {
      // (someone who's hungry can have all but its last bite)
      const own = Inv.count(bot, kindOf(id));
      let have = it.hungry ? Math.max(0, Inv.count(bot, "meal") - (bot.hunger > 12 ? 1 : 2)) : spare(bot, id);
      // (asked for so many, it keeps back no more than a bite: it doesn't say it has two with five in its hand)
      if (it.act === "give" && t.n && have < t.n && t.n < own && D.toolInfo(id).type === "hand" && !D.armorInfo(id)) {
        have = Math.max(have, Math.min(t.n, own - (id === "food" || D.FOOD[D.bare(id)] ? (bot.hunger > 12 ? 1 : 2) : 0)));
      }
      const more = howMany(t, id);
      // (it's getting them some already: another number of it, or so many more)
      const on = it.self || it.act !== "get" ? undefined : errands(bot, to).find((j) => j.list.some((/** @type {Part} */ x) => x.item === id));
      if (on) {
        const part = on.list.find((/** @type {Part} */ x) => x.item === id);
        if (recount(bot, on, part, it.more ? part.n + more : t.n ?? part.n)) changed.push(part);
        else same = true;
        continue;
      }
      if (id === "food" && !t.n && !it.self && have >= (it.hungry ? 1 : 2)) {
        now.push({ item: id, n: Math.min(have, more), keep: Inv.count(bot, "meal") - have });
        if (it.hungry && have < 3) later.push({ item: id, n: more - have });
        continue;
      }
      if (it.act === "give" && have > 0) {
        if (PRECIOUS.test(id) && !friend) {
          bot.why = "we're not friends yet";
          no.push(pick([`get your own ${called(id)}`, "nah, I need that", "maybe if we were better friends"]));
          continue;
        }
        // (some of what it has; all of it if they say so)
        const k = t.all ? have : t.half ? Math.ceil(have / 2) : t.n ? t.n : t.lots ? have : Math.min(more, Math.max(1, Math.ceil(have / 2)));
        if (k <= have) {
          now.push({ item: id, n: k, keep: own - have });
          continue;
        }
        lead = `${own > have ? "I can give you" : "I've got"} ${have}, I'll get the rest`;
        later.push({ item: id, n: k });
        continue;
      }
      if (it.act === "get" && have >= more && !it.self) {
        now.push({ item: id, n: more, keep: own - have });
        continue;
      }
      const why = whyNot(bot, id);
      if (why) {
        // (some food, if not that one)
        if (D.FOOD[D.bare(id)] && !/golden|enchanted/.test(id)) {
          later.push({ item: "food", n: more });
          lead = `I don't know where to get ${called(id)}, I'll find other food`;
        } else no.push(why);
        continue;
      }
      if (it.act === "give" && !lead) lead = Inv.count(bot, id) ? `I need mine, but I'll get you ${some(more, id)}` : `I don't have any ${called(id)}, but I'll get you some`;
      later.push({ item: id, n: more });
    }
  }
  const other = listed(changed.map(counted));
  if (!now.length && !later.length) return other ? { go: pick([`${other} then`, `I'll make it ${other}`]) } : same ? "already on it" : no[0] ?? "get what?";
  if (now.length) add(bot, { kind: "give", who: to, list: now });
  if (later.length) {
    const busy = bot.job && !JOBS[bot.job.kind]?.soon ? JOBS[bot.job.kind]?.what?.(bot, bot.job) : undefined;
    if (!add(bot, { kind: "get", who: to, list: later, self: it.self })) {
      if (!now.length) return bot.requests.length >= MOST ? "one thing at a time! I've got a list already" : "already on it";
    }
    const tool = later.map((t) => first(bot, t.item)).find(Boolean);
    const what = listed([...changed.map(counted), ...later.map((t) => some(t.n, t.item))]);
    const tail = tool ? `. need ${some(1, tool)} first though` : "";
    if (lead) return { go: lead + tail };
    if (now.length) return { go: `here's ${listed(now.map((t) => inWords(bot, t, t.n)))}, and I'll get you ${/^some food/.test(what) ? "some more" : what}` };
    const after = busy ? ` after this` : "";
    return { go: it.self ? `getting ${what}${after}` : pick([`${what} coming up${after}`, `I'll get you ${what}${after}`]) + tail };
  }
  return { go: pick([`here's ${listed(now.map((t) => some(t.n, t.item)))}`, `I've got ${listed(now.map((t) => some(t.n, t.item)))} for you`]) + (no.length ? ". " + no[0] : "") };
}

/** How a thing is made or found. @param {string} id */
export function howTo(id) {
  if (id === "food") return "kill some cows or pigs and cook the meat in a furnace. or make bread from 3 wheat";
  if (id === "log") return "just punch a tree";
  if (id === "wool") return "shear or kill sheep";
  const rec = D.GROUPS[id] ? (id === "planks" ? D.RECIPES.find((r) => r.out === m("oak_planks")) : undefined) : D.recipeFor(id);
  const x = called(id);
  if (rec && !/^minecraft:(iron|gold)_ingot$/.test(id)) {
    const parts = Object.entries(rec.needs).map(([k, v]) => some(v, k === "stone_tool" ? m("cobblestone") : k));
    return `${listed(parts)}${rec.table ? " at a crafting table" : ""}${rec.n > 1 ? `. that makes ${rec.n}` : ""}`;
  }
  const smelt = G.SMELT_FROM[id];
  if (smelt) return `smelt ${called(smelt[0])} in a furnace${G.SOURCES[smelt[0]] ? ". " + findIt(smelt[0]) : ""}`;
  if (G.SOURCES[id]) return findIt(id);
  if (G.HUNT[id]) return `kill ${listed(G.HUNT[id].slice(0, 2).map((k) => called(k) + (/sheep$/.test(k) ? "" : "s")))} for ${x}`;
  if (sold(id)) return `villagers sell ${x}`;
  return "";
}
/** Where a thing's found, and what digs it. @param {string} id */
function findIt(id) {
  const s = G.SOURCES[id];
  const tier = Math.max(0, ...s.blocks.map((b) => D.blockInfo(b).tier ?? 0));
  const with_ = tier ? `, with ${some(1, G.PICKS[tier])} or better` : "";
  const kind = called(s.blocks[0]);
  if (s.dim === NETHER) return `${kind} is in the nether${with_}`;
  if (s.dim === END) return `${kind} is in the end`;
  if (id === m("cobblestone")) return "dig down a few blocks, stone's everywhere" + with_;
  if (id === m("coal")) return "coal's in any cave or cliff, not deep" + with_;
  if (s.y !== undefined) return `dig down to about y ${s.y} for ${kind}${with_}`;
  return `look around for ${kind}${with_}`;
}

/** The answers that are only answers. @param {any} bot @param {any} p @param {Intent} it @returns {string | {go: string} | undefined} */
function talk(bot, p, it) {
  const n = p.name;
  const now = system.currentTick;
  const style = bot.style;
  const likes = People.liking(bot, n);
  const by = (o, other) => o[style] ?? other;
  const asked = asking(bot, n);
  switch (it.act) {
    case "yes":
      if (asked) {
        bot.asked = null;
        return answer(bot, p, asked.intent);
      }
      return pick(["ok", "cool", "alright"]);
    case "no":
      if (asked) {
        bot.asked = null;
        return pick(["ok, no problem", "alright", "ok then"]);
      }
      return pick(["ok", "fine", "alright then"]);
    case "greet":
      bot.greeted[n] = now;
      return line(bot, "greet", { n });
    case "here":
      return pick(["yeah?", "I'm here", "yep, what's up"]);
    case "bye":
      return pick(["bye " + n + "!", "cya", "see you!", "bye"]);
    case "goodnight":
      return pick(["night!", "good night " + n, "sleep well"]);
    case "brb":
      return pick(["ok, I'll be here", "k", "np"]);
    case "lost": {
      if (/stuck/.test(it.raw ?? "")) {
        add(bot, { kind: "come", who: n });
        return { go: "hang on, I'll dig you out" };
      }
      const own = locate(bot, p, "mine");
      return tellPlace(bot, p, /** @type {Place} */ (typeof own === "string" ? locate(bot, p, "spawn") : own));
    }
    case "thanks":
      People.like(bot, n, 0.3);
      return pick(["np", "no problem!", "anytime", "you're welcome"]);
    case "sorry":
      if (People.cross(bot, p) || likes < 0) {
        if (likes < -4) {
          bot.friends[n] = likes + 1;
          return "you've hit me a lot. I'll think about it";
        }
        bot.friends[n] = Math.max(0, likes);
        bot.angry.delete(p.id);
        if (bot.hitsFrom) delete bot.hitsFrom[n];
        return by({ grumpy: "hmph. ok", cheerful: "it's ok! friends again :)" }, pick(["it's ok", "ok, forgiven", "alright, no hard feelings"]));
      }
      return pick(["for what?", "it's fine", "np"]);
    case "careful": {
      if (it.what === "ok") return pick(["I won't", "ok, I won't", "don't worry about me"]);
      B.lookAt(bot, { x: bot.entity.location.x * 2 - B.eye(bot).x - B.forward(bot.yaw).x * 5, y: B.eye(bot).y, z: bot.entity.location.z - B.forward(bot.yaw).z * 5 }, 30, 4);
      return pick(["what?!", "where?!", "thanks!!"]);
    }
    case "hurry":
      return pick(["going as fast as I can", "I'm hurrying!", "patience"]);
    case "praise":
      People.like(bot, n, 0.2);
      return by({ cheerful: "yay thanks :D", grumpy: "I know", nerdy: "thank you, I try to be efficient", competitive: "of course. I'm the best" }, pick(["thanks!", "ty :)", "hehe"]));
    case "laugh":
      return pick(["haha", "lol", "XD", "hehe"]);
    case "insult":
      bot.friends[n] = likes - 0.4;
      return by({ grumpy: "says you", competitive: "1v1 me then", cheerful: "hey, that's mean :(", nerdy: "that's not very constructive" }, pick(["ok", "rude", "whatever"]));
    case "friend":
      if (People.cross(bot, p)) return line(bot, "cross", { n });
      if (likes >= 3) return pick(["we already are :)", "always", "yeah, friends"]);
      if (likes >= 0.8 || bot.persona.friendly > 0.55) {
        bot.friends[n] = 3;
        return pick(["yeah! friends", "sure, team up", "of course :)"]);
      }
      People.like(bot, n, 0.5);
      return pick(["maybe", "we'll see", "hmm, not yet"]);
    case "like":
      return likes >= 3 ? pick(["yeah, you're cool", "of course, you're my friend"]) : likes < 0 ? "you hit me, so..." : pick(["you seem ok", "I guess? we just met"]);
    case "why": {
      const w = bot.why;
      bot.why = undefined;
      return w ?? pick(["why not", "just because", "good question"]);
    }
    case "respect":
      return pick(["ok, I won't touch your stuff", "I never break what you build", "don't worry, I only dig in the wild"]);
    case "name":
      return `I'm ${bot.name}`;
    case "real":
      return pick(["I'm a Player :)", "as real as you", "beep boop. jk"]);
    case "joke":
      return pick(["what's a creeper's favorite food? ssssteak", "why don't endermen play hide and seek? they hate being looked at", "how do you know a skeleton's lying? you can see right through it",
        "I'd tell you a potion joke but it takes too long to brew", "why did the zombie stay home? it felt rotten"]);
    case "time": {
      if (bot.entity.dimension.id !== OW) return "no idea, there's no sky here";
      const t = world.getTimeOfDay();
      const min = (k) => Math.max(1, Math.round((((k - t) % 24000) + 24000) % 24000 / 1200));
      const mins = (k) => (k === 1 ? "about a minute" : `about ${k} minutes`);
      if (t > 23000 || t < 1500) return "early morning";
      if (t < 11000) return `it's ${t < 5000 ? "morning" : t < 7500 ? "around noon" : "afternoon"}, ${mins(min(12542))} till dark`;
      if (t < 13000) return "it's getting dark, better go inside";
      return `it's night, ${mins(min(23500))} till morning`;
    }
    case "status": {
      const hp = Math.round(B.health(bot));
      const hurt = hp < 8 ? pick(["not great, low health", "hurting tbh"]) : hp < 16 ? "a bit beat up" : undefined;
      const hungry = bot.hunger < 8 ? "starving" : undefined;
      const mood = by({ cheerful: "great!! you?", chill: "pretty good", grumpy: "fine I guess", nerdy: "operating normally :)", competitive: "winning, as usual" }, "good");
      return `${hurt || hungry ? [hurt, hungry].filter(Boolean).join(" and ") : mood}. ${hp}/20 health, food ${bot.hunger}/20, level ${bot.level}`;
    }
    case "doing":
      return "I'm " + busyWith(bot, p) + (bot.requests.length ? `. then ${bot.requests.length === 1 ? "one more thing" : bot.requests.length + " more things"} on my list` : "");
    case "goals":
      if (bot.progress.dragon) return pick(["already beat the dragon :)", "been there, done that"]);
      return "the ender dragon, one day. right now I'm " + busyWith(bot, p);
    case "deaths": {
      const k = bot.stats.deaths;
      if (!k) return pick(["nope, still alive", "not once"]);
      const how = bot.deathSpot ? talk(bot, p, { act: "news" }) : "";
      return `${k === 1 ? "yeah, once" : `yeah, ${k} times`}${/ at -?\d/.test(String(how)) ? ". " + how : ""}`;
    }
    case "news": {
      const d = bot.deathSpot;
      const ago = d ? Math.round((world.getAbsoluteTime() - d.at) / 1200) : 0;
      if (d && ago < 30) return `${d.by ? `${/^[A-Z]\w+$/.test(d.by) && !/^(Zombie|Skeleton|Creeper|Spider|Husk|Stray|Drowned|Enderman|Witch)$/.test(d.by) ? d.by : a(d.by.toLowerCase())} got me` : "I died"} ${ago < 1 ? "just now" : ago === 1 ? "a minute ago" : ago + " minutes ago"} at ${at3(d.pos)}`;
      return pick(["not much", "nothing really"]) + ", I'm " + busyWith(bot, p);
    }
    case "need": {
      const want = { wood: "log", iron: m("iron_ingot"), iron_sword: m("iron_ingot"), shield: m("iron_ingot"), armor: m("iron_ingot"), bucket: m("iron_ingot"), food: "food", pantry: "food", bed: "wool",
        bed_home: "wool", torches: "coal", diamonds: m("diamond"), diamond_sword: m("diamond"), portal: m("obsidian"), bow: m("string"), arrows: m("arrow"), pearls: m("ender_pearl"), blaze: m("blaze_rod"),
        gold: m("gold_ingot"), home: "log" }[bot.progress.stage];
      return want ? `I could use some ${called(want)}, if you've got any` : pick(["I'm good, thanks", "nothing right now. you?"]);
    }
    case "inventory":
      return "I've got " + Inv.summary(bot, 8);
    case "abilities":
      return pick(["try: follow me, guard me, help me, get me 10 iron, build me a house, take me to a village, kill that zombie, come here, stop",
        "I can fetch and make things, fight, build a house or a portal, light a place up, guard you, show you the way... just say it"]);
    case "bored": {
      const ideas = [["we could go mining together. want to?", { act: "help" }], ["let's build something. you start, I help?", { act: "help" }], ["fight me? first to 5 hearts loses", { act: "duel" }]];
      if (W.recall("village", bot.entity.dimension.id).length) ideas.push(["I know a village. want to see it?", { act: "lead", place: "village" }]);
      else ideas.push(["want me to look for a village?", { act: "search", place: "village" }]);
      const [text, then] = /** @type {[string, Intent]} */ (pick(ideas));
      wonder(bot, p, then);
      return text;
    }

    // ---- what it knows
    case "have": {
      // ("how many do you have": of what they asked for)
      const t = it.things?.[0] ?? (it.last ? bot.lastAsk?.things?.[0] : undefined);
      if (!t) return it.unknown ? `no ${it.unknown}` : "I've got " + Inv.summary(bot, 6);
      const ids = t.kind === "armor" ? (id) => !!D.armorInfo(id) : t.kind === "tools" ? (id) => D.toolInfo(id).type !== "hand" : t.item ?? ((id) => D.bare(id).endsWith("_" + t.kind) && (!t.mat || D.bare(id).startsWith(t.mat)));
      const have = Inv.count(bot, ids);
      const x = t.item ? called(t.item) : t.name;
      if (have) return t.item ? `yeah, ${D.GROUPS[t.item] || t.item === "food" ? have + " " + x : some(have, t.item)}` : `yeah, ${listed(Inv.idsOf(bot, ids).slice(0, 4).map((id) => some(1, id)))}`;
      const id = itemsOf(bot, t)[0];
      if (id && !whyNot(bot, id)) {
        wonder(bot, p, { act: "get", things: [t] });
        return `no ${x}. want me to get some?`;
      }
      return `no ${x}, sorry`;
    }
    case "how": {
      const fact = FACTS.find(([re]) => re.test(it.raw ?? ""));
      if (fact && !it.things?.length) return pick(fact[1]);
      const t = it.things?.[0];
      if (t) {
        const id = itemsOf(bot, t)[0];
        const how = id ? howTo(id) : "";
        if (how) return how;
      }
      if (fact) return pick(fact[1]);
      if (it.place === "nether") return "10 obsidian in a door shape, 4 wide and 5 high, and light it with flint and steel";
      if (it.place === "stronghold") return "throw eyes of ender and follow them. then 12 eyes to open the portal";
      return pick(["hmm, not sure", "idk, never done that", "no idea tbh"]);
    }
    case "beat": {
      const tips = known(TIPS, it.mob, it.mobs);
      if (it.mobs?.includes("zt:ultima_iron_golem") && it.what === "about") return "it's friendly unless you hit it, its golems or a villager. so just don't";
      if (tips) return tips.join(". ");
      if ((it.mobs ?? []).some((id) => /cow|pig$|sheep|chicken|rabbit/.test(id))) return `a ${it.mob}? just hit it lol`;
      return pick(["hit it till it stops moving :P", "good sword, shield up, and don't get surrounded", "armor, food and patience"]);
    }
    case "where":
      return where(bot, p, it);
    default:
      return chat(bot, p, it);
  }
}

/**
 * What it knows of a mob, by what they called it ("the lich") or by its own name.
 * @template T @param {Record<string, T>} table @param {string | undefined} name @param {string[] | undefined} ids @returns {T | undefined}
 */
const known = (table, name, ids) => table[name ?? ""] ?? table[(ids?.[0] ?? "").replace(/^\w+:/, "").replace(/_/g, " ")];
/** Where the big ones are to be found. */
const LAIRS = { crabulon: "in the shroom fortress, down in the glowshroom caverns. you call it with a crab totem on the altar", "dread lich": "top of the dread tower, in the snow. /locate structure zt:dread_tower",
  "dread knight": "in the dread tower, in the snow", necromancer: "top of a dungeon tower. /locate structure zt:dungeon_tower", "ender dragon": "in the end. you need 12 eyes of ender",
  wither: "you make it yourself, soul sand and 3 wither skeleton skulls", warden: "deep dark, way down. don't.", figure: "in the hotel's library, door 50", seek: "in the hotel, he chases you down the halls",
  rush: "in the hotel. closets are your friend", ambush: "in the hotel. closets are your friend", blaze: "nether fortress", "wither skeleton": "nether fortress", ghast: "all over the nether",
  "shroomy crab": "in the ponds of the glowshroom caverns", "lava serpent": "in the nether's lava oceans", "soul lava serpent": "in the nether's soul lava oceans. /locate biome zt:soul_lava_ocean",
  magmatizm: "in the nether. you call him: throw a lava totem in a lava ocean", "mini shard": "wherever magmatizm is", "soul magmatizm": "in the nether. you call him: throw a soul lava totem in a big lake of soul lava, or in a lava ocean", "soul mini shard": "wherever soul magmatizm is", osmatron: "you call him yourself, with a pillar and a key. ask me how to start the osmatron trials",
  asmodeus: "you call him yourself, with an altar and a key. ask me how to summon asmodeus", trite: "wherever asmodeus is", astaroth: "wherever asmodeus is, once he's hurt", grell: "wherever asmodeus is, near the end", grigori: "wherever asmodeus is. they go after whoever flies",
  "piglin brute": "bastions, and the piglin ships on the lava oceans. /locate structure zt:piglin_ship" };
/** Where someone, something or some place is. @param {any} bot @param {any} p @param {Intent} it */
function where(bot, p, it) {
  const tellAt = (q, dim) => `${at3(q)} in the ${WORLDS[dim] ?? "?"}`;
  if (it.what === "me") return `you're at ${tellAt(p.location, p.dimension.id)}`;
  if (it.what === "you") {
    const l = B.feet(bot);
    const d = p.dimension.id === bot.entity.dimension.id ? wayTo(p.location, l) : "";
    return `I'm at ${l.x} ${l.y} ${l.z} in the ${WORLDS[bot.entity.dimension.id]}${d && d !== "right here" ? `, ${d} of you` : ""}`;
  }
  if (it.who) {
    const q = People.personNamed(it.who);
    return q ? `${it.who}'s at ${tellAt(q.location, q.dimension.id)}` : `no idea where ${it.who} is`;
  }
  if (it.place) {
    const spot = locate(bot, p, it.place);
    if (typeof spot !== "string") return tellPlace(bot, p, spot);
    if (/village|fortress/.test(it.place)) {
      wonder(bot, p, { act: "search", place: it.place });
      return spot + ". want me to look for one?";
    }
    return spot;
  }
  const fact = FACTS.find(([re]) => re.test(it.raw ?? ""));
  // (a piglin ship is no piglin)
  if (fact && it.mobs && /\b(?:ships?|boats?)\b/.test(it.raw ?? "")) return pick(fact[1]);
  if (it.mobs && !it.things?.length) {
    let e;
    try {
      e = bot.entity.dimension.getEntities({ location: bot.entity.location, maxDistance: 48 }).filter((x) => it.mobs?.includes(x.typeId))
        .sort((x, y) => B.dist(x.location, bot.entity.location) - B.dist(y.location, bot.entity.location))[0];
    } catch {
      e = undefined;
    }
    if (e) {
      B.lookAtEntity(bot, e, 60, 3);
      const from = p.dimension.id === e.dimension.id ? p.location : bot.entity.location;
      const way = wayTo(from, e.location);
      return way === "right here" ? "right there!!" : `there's one ${way} of you`;
    }
    if (/titan|omegafish|ultima/.test(it.mob ?? "")) return "they just show up on the surface now and then. or throw growth serum at the right mob";
    return known(LAIRS, it.mob, it.mobs) ?? pick([`I don't see any ${it.mob}`, `haven't seen a ${it.mob} in a while`]);
  }
  const t = it.things?.[0];
  if (t) {
    const id = itemsOf(bot, t)[0];
    // (some it can see from here)
    const src = id ? G.SOURCES[id] ?? G.SOURCES[G.SMELT_FROM[id]?.[0] ?? ""] : undefined;
    const seen = src && !src.dim ? G.nextBlock(bot, src.blocks, 16, 8, 30) : undefined;
    if (seen && p.dimension.id === bot.entity.dimension.id) return `there's some at ${at3(seen)}, I can see it from here`;
    const how = id ? howTo(id) : "";
    if (how) return how;
  }
  if (fact) return pick(fact[1]);
  return it.unknown ? pick([`no idea where ${it.unknown} is`, "idk, haven't seen it"]) : pick(["idk", "no idea"]);
}

/** Small talk. @param {any} bot @param {any} p @param {Intent} it */
function chat(bot, p, it) {
  const t = it.what ?? it.raw ?? "";
  const raw = it.raw ?? t;
  const sum = /(-?\d+(?:\.\d+)?)\s*(\+|plus|-|minus|x|\*|×|times|multiplied by|\/|÷|divided by)\s*(-?\d+(?:\.\d+)?)/.exec(raw);
  if (sum) {
    const [a1, b1] = [Number(sum[1]), Number(sum[3])];
    const v = /\+|plus/.test(sum[2]) ? a1 + b1 : /-|minus/.test(sum[2]) ? a1 - b1 : /\/|÷|div/.test(sum[2]) ? a1 / b1 : a1 * b1;
    if (!Number.isFinite(v)) return pick(["you can't divide by zero", "infinity? idk"]);
    const text = String(Number.isInteger(v) ? v : Math.round(v * 100) / 100);
    return pick([text, text + ", easy", text + " :)"]);
  }
  const fact = FACTS.find(([re]) => re.test(raw));
  if (fact) return pick(fact[1]);
  /** @type {Array<[RegExp, string[]]>} */
  const small = [
    [/^i (?:just )?(?:found|got|have|mined) .*(?:diamonds?|netherite|elytra)/, ["NICE", "no way!! show me", "wow lucky"]],
    [/^i (?:just )?(?:found|got|made|have|built|finished|killed|beat)\b/, ["nice!", "cool", "good job", "oh nice"]],
    [/^i am (?:going|heading|off) (?:to|home|out)\b/, ["ok, be careful", "want me to come?", "have fun"]],
    [/^i am (?:building|making|mining|digging|farming|chopping)\b/, ["cool, want help?", "nice, need a hand?"]],
    [/^i am (?:tired|sad|scared|mad|angry|sick)\b/, ["aw :(", "want to take a break?", "it's ok, I'm here"]],
    [/^i am (?:happy|good|fine|great|ok)\b/, ["good :)", "nice", "glad to hear it"]],
    [/^i (?:like|love)\b/, ["me too", "same", "it's pretty cool"]],
    [/^i (?:hate|do not like)\b/, ["same honestly", "aw why", "fair"]],
    [/^i (?:can not|do not know)\b/, ["it's ok", "want help?", "you'll figure it out"]],
    [/^i (?:want|need)\b/, ["ok, what do you need me to do?", "tell me what to get and I'll get it"]],
    [/^you are\b/, ["am I?", "lol ok", "if you say so"]],
    [/^(?:this|that|it) (?:is|looks)\b/, ["yeah", "I guess so", "true"]],
    [/^(?:guess what|look what)/, ["what?", "what what"]],
  ];
  for (const [re, list] of small) {
    if (!re.test(t)) continue;
    const text = pick(list);
    if (/help\?|hand\?/.test(text)) wonder(bot, p, { act: "help" });
    else if (/come\?/.test(text)) wonder(bot, p, { act: "follow" });
    return text;
  }
  if (it.ask) return pick(["hmm, not sure", "idk", "good question", "no idea tbh"]);
  // it didn't catch that: what it can do, now and then
  if (t.split(" ").length > 2 && system.currentTick - (bot.hinted ?? -1e9) > 6000) {
    bot.hinted = system.currentTick;
    return pick(["not sure what you mean. try \"get me 10 iron\", \"follow me\" or \"help me\"", "I didn't get that. you can ask me to follow you, get stuff, build, fight..."]);
  }
  if (/^(?:same|true|fr|facts|real|really|idk|hmm+|hm|oh|i see|makes sense|bruh|omg|whatever|fair|right|yikes|oof|rip|f|exactly|indeed)\b/.test(t)) return pick(["yeah", "haha", "true", ":)"]);
  // (something they're telling it, or something it can't make head or tail of)
  if (/^(?:i|we|my|our|he|she|they|there|the|you|people|someone|everyone|today|yesterday|tomorrow)\b/.test(t)) return pick(["lol", "hm", "oh", "haha", "huh, ok"]);
  return pick(["?", "huh?", "what do you mean?", "hm? say that again"]);
}
/** What "do it again" and "10 more" go by. */
const REPEATS = new Set(["get", "give", "build", "attack", "duel", "emote", "light", "place", "goto", "lead", "come", "help", "follow", "guard", "harvest", "trade", "sleep", "heal", "recover", "store"]);
/** What takes the place of what it was on, when someone's changed their mind. */
const REPLACES = new Set(["get", "give", "build", "follow", "goto", "lead", "attack", "duel", "help", "light", "place", "harvest", "trade", "search", "home", "guard"]);

/** It does what someone meant: what it has to say to it, and what it's off to do. @param {any} bot @param {any} p @param {Intent[]} intents */
function carryOut(bot, p, intents) {
  /** @type {string[]} */
  const said = [];
  /** @type {string[]} */
  const go = [];
  for (const it of intents) {
    // "actually, get me stone instead"
    const other = it.instead && REPLACES.has(it.act) && !!bot.job;
    if (other) dropAll(bot);
    const r = answer(bot, p, it);
    if (REPEATS.has(it.act) && !it.unknown) bot.lastAsk = it;
    if (!r) continue;
    if (typeof r === "string") said.push(r);
    else go.push(r.go + (other && !/[.?]/.test(r.go) ? " instead" : ""));
  }
  return { said, go };
}
/**
 * What it says to what someone meant, and it goes and does it.
 * @param {any} bot @param {any} p @param {Intent[]} intents
 */
export function respond(bot, p, intents) {
  const { said, go } = carryOut(bot, p, intents);
  let text = said.slice(0, 2).join(". ");
  if (go.length) {
    const ok = line(bot, "ok", { n: p.name }).replace(/[\s!.,:)(]+$/, "");
    const done = go.length > 1 ? `${go[0]}, then ${go.slice(1).join(", then ")}` : go[0];
    text = `${Math.random() < 0.75 ? ok + ", " : ""}${done}${text ? ". " + text : ""}`;
  }
  if (text.length > 190) {
    // (as many whole sentences as there's room for)
    const end = text.lastIndexOf(". ", 189);
    text = end > 100 ? text.slice(0, end) : text.slice(0, 187) + "...";
  }
  // (a question of its own: its menu shows it, with a yes and a no)
  if (bot.asked?.at === system.currentTick) bot.asked.text = text;
  return text;
}

/** What someone's words come to. @param {any} bot @param {any} p @param {string} raw @returns {Intent[]} */
function meant(bot, p, raw) {
  const people = [...world.getAllPlayers().map((q) => q.name), ...People.roster.live().map((b) => b.name)].filter((x) => x !== bot.name && x !== p.name);
  const intents = understand(raw, { names: [bot.name], people });
  const plain = raw.toLowerCase();
  for (const it of intents) it.raw = plain;
  return intents;
}
/** What someone said to it: what it answers (and it does what they asked). @param {any} bot @param {any} p @param {string} raw */
export function reply(bot, p, raw) {
  return respond(bot, p, meant(bot, p, raw));
}
/**
 * Do what was asked, having said yes to it already. What it says if there's something in the way
 * of that ("I haven't found a village yet"), or nothing.
 * @param {any} bot @param {any} p @param {string} raw
 */
export function obey(bot, p, raw) {
  const { said, go } = carryOut(bot, p, meant(bot, p, raw).filter((it) => DOES.has(it.act)));
  return go.length ? "" : said[0] ?? "";
}
