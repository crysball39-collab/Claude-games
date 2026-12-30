// What a Player can do, one tick at a time: each skill is a generator that the brain steps
// once a tick (`yield` waits a tick) and that returns true when it worked.
//   goTo        find a way (bot_path.js) and follow it: walk, run, jump, leap gaps, swim, climb,
//               open doors (and shut them), mine through, bridge and pillar
//   chase       after something that moves, or an item on the ground
//   mineBlock   pick the right tool, look at the block, swing until it breaks (as long as a
//               player takes), drop what it drops, wear the tool
//   placeBlock  put a block down from its inventory, facing the right way
//   craft       at a crafting table (or in its hands for small recipes)
//   smelt       in a real furnace (or smoker, blast furnace): fuel and items in, something useful
//               to do close by while it works, then what's done out of it
//   deposit, withdraw, lootChest   chests and barrels
//   eat, sleep, toss, collect, ashore, wait, think
import { BlockTypes, BlockVolume, ItemStack, system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as D from "./bot_data.js";
import * as Inv from "./bot_inv.js";
import * as P from "./bot_path.js";
import * as W from "./bot_world.js";
import { perm } from "./doors_build.js";
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Block} Block */

// ---------------------------------------------------------------- small helpers
/** Wait a number of ticks. @param {number} ticks */
export function* wait(ticks) {
  for (let i = 0; i < ticks; i++) yield;
}
/** Wait until a test passes (true) or time runs out (false). @param {() => boolean} test @param {number} ticks */
export function* until(test, ticks) {
  for (let i = 0; i < ticks; i++) {
    if (test()) return true;
    yield;
  }
  return test();
}
/** Stop to think a moment: a hand to its chin, looking about. @param {any} bot @param {number} [ticks] */
export function* think(bot, ticks = 40) {
  B.stop(bot);
  B.setUse(bot, 6);
  const e = B.eye(bot);
  for (let i = 0; i < ticks; i++) {
    if (i % 20 === 0) {
      const yaw = bot.yaw + (Math.random() - 0.5) * 90;
      const f = B.forward(yaw);
      B.lookAt(bot, { x: e.x + f.x * 6, y: e.y + 1 + Math.random() * 2, z: e.z + f.z * 6 }, 20, 2);
    }
    yield;
  }
  B.setUse(bot, 0);
}
/** The block at p in its dimension. @param {any} bot @param {Vector3} p */
export function blockAt(bot, p) {
  return B.blockAt(bot.entity.dimension, p);
}
/** @param {any} bot @param {Vector3} p */
export function idAt(bot, p) {
  return B.idAt(bot.entity.dimension, p);
}
const vec = (a) => (Array.isArray(a) ? { x: a[0], y: a[1], z: a[2] } : a);
const mid = (p) => ({ x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5, z: Math.floor(p.z) + 0.5 });

/** Block ids this version of the game knows (a filter with an unknown one fails). */
const realTypes = new Map();
/** @param {string[]} types */
function known(types) {
  return types.filter((t) => {
    let ok = realTypes.get(t);
    if (ok === undefined) {
      try {
        ok = !!BlockTypes.get(t);
      } catch {
        ok = false;
      }
      realTypes.set(t, ok);
    }
    return ok;
  });
}

/**
 * Blocks of some kinds near a point, nearest first (only where the world is loaded).
 * @param {Dimension} dim @param {Vector3} at @param {string[]} types @param {number} r @param {number} [rv] vertical range
 */
export function findBlocks(dim, at, types, r, rv = r) {
  types = known(types);
  if (!types.length) return [];
  const c = B.blockPos(at);
  const lo = Math.max(dim.heightRange.min, c.y - rv);
  const hi = Math.min(dim.heightRange.max - 1, c.y + rv);
  /** @type {Vector3[]} */
  const out = [];
  try {
    const list = dim.getBlocks(new BlockVolume({ x: c.x - r, y: lo, z: c.z - r }, { x: c.x + r, y: hi, z: c.z + r }), { includeTypes: types }, true);
    for (const p of list.getBlockLocationIterator()) out.push({ x: p.x, y: p.y, z: p.z });
  } catch {
    return [];
  }
  out.sort((a, b) => B.dist(a, c) - B.dist(b, c));
  return out;
}

// ---------------------------------------------------------------- what may be broken
/** Blocks players placed (a Player won't break them: it only mines the world as it was made). */
export const playerPlaced = new Set();
/** @param {Dimension} dim @param {Vector3} p */
export const placedKey = (dim, p) => dim.id + "|" + B.key(p);

/** The blocks people (and other Players) near it stand on: it doesn't dig the ground out from under anyone. @param {any} bot */
export function underfoot(bot) {
  const out = new Set();
  const dim = bot.entity.dimension;
  const l = bot.entity.location;
  let near = [];
  try {
    near = [...dim.getPlayers({ location: l, maxDistance: 16 }), ...dim.getEntities({ type: "zt:player", location: l, maxDistance: 16 })];
  } catch {
    near = [];
  }
  for (const e of near) {
    if (e.id === bot.entity.id) continue;
    const q = e.location;
    for (const [dx, dz] of [[-0.29, -0.29], [0.29, -0.29], [-0.29, 0.29], [0.29, 0.29]]) {
      for (const dy of [0.05, 1.05]) out.add(Math.floor(q.x + dx) + "," + Math.floor(q.y - dy) + "," + Math.floor(q.z + dz));
    }
  }
  return out;
}

/** What it has found out about logs lately, by column. @type {Map<string, {at: number, lo: number, hi: number, tree: boolean}>} */
const trunks = new Map();
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const AROUND = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]];
/**
 * Is this log part of a tree: does the trunk go up into leaves? (Not the corner post of a village
 * house, the wall of someone's log cabin or a ship's mast.) Looked up once for each trunk.
 * @param {any} dim @param {number} x @param {number} y @param {number} z
 */
export function ofTree(dim, x, y, z) {
  const now = system.currentTick;
  const key = dim.id + "|" + x + "," + z;
  const was = trunks.get(key);
  if (was && now >= was.at && now - was.at < 1200 && y >= was.lo && y <= was.hi) return was.tree;
  const isLog = (p) => /_log$|_wood$/.test(B.idAt(dim, p));
  const p = { x, y, z };
  let tree = false;
  for (let i = 0; i < 34; i++) {
    const beside = SIDES.map(([dx, dz]) => B.idAt(dim, { x: p.x + dx, y: p.y, z: p.z + dz }));
    // (planks beside it: a wall, whatever tree hangs over it)
    if (beside.some((id) => /planks|_stairs$|_door$|glass|fence/.test(id))) break;
    const up = { ...p, y: p.y + 1 };
    tree = [...beside, B.idAt(dim, up)].some((id) => /leaves/.test(id));
    if (tree) break;
    if (!isLog(up)) {
      // (a trunk that leans, or a branch: a log one up and to the side)
      const lean = AROUND.map(([dx, dz]) => ({ x: p.x + dx, y: p.y + 1, z: p.z + dz })).find(isLog);
      if (!lean) break;
      Object.assign(p, lean);
    } else p.y++;
  }
  if (trunks.size > 300) trunks.clear();
  trunks.set(key, { at: now, lo: y, hi: Math.max(y, p.x === x && p.z === z ? p.y : y), tree });
  return tree;
}

/** May this Player break the block at p? (natural blocks, and ones it placed itself) @param {any} bot */
export function protector(bot) {
  const dim = bot.entity.dimension;
  const feet = underfoot(bot);
  return (x, y, z, id) => {
    if (!bot.world.build) return true;
    const p = x + "," + y + "," + z;
    if (feet.size && feet.has(p)) return true;
    const k = dim.id + "|" + p;
    if (bot.placed.has(k)) return false;
    if (playerPlaced.has(k)) return true;
    if (/_leaves$/.test(id)) return false;
    if (!D.blockInfo(id).natural) return true;
    return /_log$|_wood$/.test(id) && !ofTree(dim, x, y, z);
  };
}

/**
 * Inside a structure (a stronghold, a fortress, an end city) a player digs through whatever is
 * in the way, except what real players built, chests and spawners.
 * @param {any} bot
 */
export function structureProtector(bot) {
  const dim = bot.entity.dimension;
  const feet = underfoot(bot);
  return (x, y, z, id) => {
    if (!bot.world.build) return true;
    if (feet.size && feet.has(x + "," + y + "," + z)) return true;
    if (playerPlaced.has(dim.id + "|" + x + "," + y + "," + z)) return true;
    return /chest|barrel|shulker_box|mob_spawner|end_portal_frame|bed$/.test(id);
  };
}

/**
 * How long it would take this Player to break a block, with its best tool (for the search).
 * @param {any} bot @param {number} [most] it won't, if it takes longer than this
 */
export function mineTimer(bot, most = Infinity) {
  const tools = Inv.stacks(bot).map((s) => s.item).filter((it) => D.toolInfo(it.typeId).type !== "hand");
  const cache = new Map();
  return (id) => {
    let t = cache.get(id);
    if (t !== undefined) return t;
    t = D.breakTicks(id, undefined, { inWater: false });
    for (const it of tools) t = Math.min(t, D.breakTicks(id, it.typeId, { efficiency: Inv.enchantLevel(it, "efficiency") }));
    if (t > most) t = Infinity;
    cache.set(id, t);
    return t;
  };
}

/** Blocks a Player uses to bridge and pillar, cheapest first. */
// (the cheapest first: cobblestone last, it's what tools and furnaces are made of)
export const SCAFFOLD = ["minecraft:dirt", "minecraft:netherrack", "minecraft:andesite", "minecraft:diorite", "minecraft:granite", "minecraft:tuff",
  "minecraft:cobbled_deepslate", "minecraft:end_stone", "minecraft:blackstone", "minecraft:stone", "minecraft:cobblestone"];
/** How many of a block it can build with: not what it's carrying to someone. @param {any} bot @param {string} id */
const free = (bot, id) => Inv.count(bot, id) - (bot.promised?.get(id) ?? 0);
/** @param {any} bot */
export function scaffoldCount(bot) {
  let n = 0;
  for (const id of SCAFFOLD) n += Math.max(0, free(bot, id));
  return n;
}

// ---------------------------------------------------------------- getting about
/** How far ahead it plans: further off than this it goes a stretch at a time. */
const LEG = 44;

/** The block it stands in (on a slab, a path or farmland its feet are a little into the block below). @param {any} bot */
export function footing(bot) {
  const l = bot.entity.location;
  const f = B.blockPos(l);
  if (l.y - f.y > 0.05 && D.isFloor(idAt(bot, f))) f.y++;
  // (in the middle of a jump: where it comes down)
  if (!bot.onGround && !bot.inWater) {
    for (let k = 0; k < 3; k++) {
      const under = D.blockInfo(idAt(bot, { ...f, y: f.y - 1 })).kind;
      if (under !== "air" && under !== "pass") break;
      f.y--;
    }
  }
  return f;
}

/** Does it run there? Players run nearly everywhere, unless they're hungry with nothing to eat. @param {any} bot @param {number} left */
export function runs(bot, left) {
  if (bot.hunger <= 6 || left < 3) return false;
  return bot.hunger > 12 || left > 20 || !!Inv.bestFood(bot, 8);
}

/**
 * Plan a way (a few milliseconds a tick, so the game doesn't stall).
 * @param {any} bot @param {any} goal @param {any} [o] from: where it'll be when it sets out (else where it is)
 * @returns {Generator<undefined, P.Route>}
 */
export function* plan(bot, goal, o = {}) {
  const build = bot.world.build && !o.noBuild;
  if (!o.from) bot.now = `planning a way to ${goal.x ?? "?"},${goal.y ?? "?"},${goal.z ?? "?"}`;
  for (;;) {
    const from = o.from ?? footing(bot);
    const r = yield* P.search(bot.entity.dimension, from, goal, {
      mine: build ? mineTimer(bot, o.digMost) : undefined,
      price: o.digMost ? 0.008 : 0,
      blocks: build && !o.noPlace ? scaffoldCount(bot) : 0,
      protect: o.digAny ? structureProtector(bot) : protector(bot),
      maxNodes: o.maxNodes ?? 4000,
      weight: o.weight,
      maxDrop: B.health(bot) > 14 ? 3 : 2,
      avoidWater: o.avoidWater,
      portal: o.portal,
      blocked: blockedNow(bot),
      shun: o.noShun ? undefined : hooks.shun?.(bot),
      // on its way down it may dig straight down (onto a floor it can see), where a staircase won't do
      digDown: build && goal.y !== undefined && goal.y < from.y - 1,
    });
    if (!r.lost) return r;
    yield;
  }
}

// ---------------------------------------------------------------- the way back out
/**
 * What other parts of its mind do for it as it gets about: a new pickaxe, down a mine
 * (bot_gather.js); what to keep well away from (bot_combat.js).
 */
export const hooks = {
  pickaxe: /** @type {undefined | ((bot: any) => Generator<undefined, boolean>)} */ (undefined),
  shun: /** @type {undefined | ((bot: any) => {x: number, y: number, z: number, r: number}[] | undefined)} */ (undefined),
};
/** @param {any} bot */
const pickaxes = (bot) => Inv.stacks(bot).filter(({ item }) => D.toolInfo(item.typeId).type === "pickaxe").length;

/**
 * Under ground it remembers the way it came, from where it came in, so it can walk back out
 * instead of digging a new way (called a couple of times a second).
 * @param {any} bot
 */
export function crumb(bot) {
  const dim = bot.entity.dimension.id;
  const l = bot.entity.location;
  if (dim !== "minecraft:overworld" || bot.covered === undefined) return;
  if (!bot.onGround && !bot.inWater) return;
  const here = { x: l.x, y: l.y, z: l.z };
  const c = bot.crumbs;
  const last = c?.pts[c.pts.length - 1];
  if (!bot.covered) {
    bot.crumbs = { dim, open: true, pts: [here] };
    return;
  }
  // (put down somewhere else: it doesn't know the way out from there)
  if (!c || c.dim !== dim || !last || B.dist(last, l) > 14) {
    bot.crumbs = { dim, open: false, pts: [here] };
    return;
  }
  // back where it has been: what came after that was only a way round
  for (let i = 0; i < c.pts.length - 1; i++) {
    if (Math.abs(c.pts[i].y - l.y) < 1.2 && B.flat(c.pts[i], l) < 2) {
      c.pts.length = i + 1;
      return;
    }
  }
  if (B.dist(last, l) >= 3 && c.pts.length < 240) c.pts.push(here);
}
/**
 * Back out of a mine or a cave the way it came in. False if it doesn't know the way, or digging
 * would be a good deal shorter (to: where it's going, if it isn't just out).
 * @param {any} bot @param {{to?: {x: number, y?: number, z: number}, interrupt?: () => any}} [o]
 */
export function* backOut(bot, o = {}) {
  const c = bot.crumbs;
  if (!c?.open || c.dim !== bot.entity.dimension.id || c.pts.length < 4) return false;
  const pts = c.pts.slice();
  const l = bot.entity.location;
  let far = B.dist(l, pts[pts.length - 1]);
  for (let i = 1; i < pts.length; i++) far += B.dist(pts[i], pts[i - 1]);
  const straight = o.to ? Math.hypot(o.to.x - l.x, (o.to.y ?? pts[0].y) - l.y, o.to.z - l.z) : B.dist(l, pts[0]);
  if (far > 60 + straight * 5) return false;
  let i = pts.length - 1;
  return yield* chase(bot, () => {
    const at = bot.entity.location;
    while (i > 0 && B.flat(pts[i], at) < 3.5 && Math.abs(pts[i].y - at.y) < 3) i--;
    return pts[i];
  }, { near: 1.5, ticks: 3000, interrupt: o.interrupt });
}

/** Is its body inside a block (squeezed in, a block landed on it)? @param {any} bot */
export function wedged(bot) {
  const l = bot.entity.location;
  const dim = bot.entity.dimension;
  return [0.6, 1.5].some((dy) => D.isFloor(B.idAt(dim, { x: l.x, y: l.y + dy, z: l.z })));
}

/** Is it at (or close enough to) a goal? @param {any} bot @param {any} goal */
export function atGoal(bot, goal) {
  const l = bot.entity.location;
  const f = footing(bot);
  if (goal.test) return goal.test(f.x, f.y, f.z);
  const dx = goal.x === undefined ? 0 : l.x - (goal.x + 0.5);
  const dy = goal.y === undefined ? 0 : f.y - goal.y;
  const dz = goal.z === undefined ? 0 : l.z - (goal.z + 0.5);
  return Math.sqrt(dx * dx + dy * dy + dz * dz) <= (goal.r ?? 0.5) + 0.6;
}

/** The next stretch of the way to a goal: the goal itself, or a point part of the way if it's far off. @param {Vector3} from @param {any} goal */
function stretch(from, goal) {
  if (goal.test || goal.x === undefined || goal.z === undefined) return { goal, last: true };
  const dx = goal.x - from.x;
  const dz = goal.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d > LEG + 8 + (goal.r ?? 0)) return { goal: { x: Math.floor(from.x + (dx * LEG) / d), z: Math.floor(from.z + (dz * LEG) / d), r: 5 }, last: false };
  if (goal.y !== undefined && Math.abs(goal.y - from.y) > LEG) return { goal: { ...goal, y: from.y + Math.sign(goal.y - from.y) * 36, r: Math.max(6, goal.r ?? 0) }, last: false };
  return { goal, last: true };
}

/**
 * Go somewhere: plan, follow, plan again when the way is blocked or the plan only got part way.
 * The stretch after the one it's on is planned while it walks, so it doesn't stop on a long way.
 * goal: {x, y, z, r} in block coordinates (leave out y for any height), or {test}.
 * @param {any} bot @param {any} goal
 * @param {{tries?: number, speed?: string, maxNodes?: number, weight?: number, noBuild?: boolean, noPlace?: boolean, portal?: boolean,
 *   digAny?: boolean, interrupt?: () => any, avoidWater?: boolean}} [o]
 */
export function* goTo(bot, goal, o = {}) {
  const tries = o.tries ?? 5;
  let fails = 0;
  let nowhere = 0;
  /** @type {P.Route | undefined} */
  let route;
  for (let leg = 0; leg < 10 + tries * 4 && fails < tries; leg++) {
    if (bot.abort || o.interrupt?.()) break;
    // (down a mine with nothing to dig with, and the makings on it: a new pickaxe first)
    if (bot.covered && bot.world.build && !o.noBuild && hooks.pickaxe && !pickaxes(bot)) yield* hooks.pickaxe(bot);
    if (atGoal(bot, goal)) {
      B.stop(bot);
      return true;
    }
    if (!route) {
      const to = stretch(footing(bot), goal);
      B.stop(bot);
      // the second time it finds nowhere nearer to go, it looks harder (further, less straight)
      route = yield* plan(bot, to.goal, nowhere ? { ...o, maxNodes: (o.maxNodes ?? 4000) * 2, weight: 1.1 } : o);
      route.last = to.last;
    }
    if (!route.path.length) {
      fails++;
      route = undefined;
      // wedged in a block: a jump frees it. Else there's no way nearer from here, and jumping on
      // the spot gets it nowhere: once it has looked harder, that's that
      if (wedged(bot)) {
        B.jump(bot);
        yield* wait(10);
      } else if (++nowhere > 1) break;
      continue;
    }
    const end = route.path[route.path.length - 1];
    /** @type {P.Route | undefined} */
    let next;
    /** @type {Generator<undefined, P.Route> | undefined} */
    let ahead;
    const more = route.complete && route.last ? undefined : (left) => {
      if (!next && left < 20) {
        ahead ??= plan(bot, stretch(end, goal).goal, { ...o, from: { x: end.x, y: end.y, z: end.z } });
        const r = ahead.next();
        if (r.done) {
          next = r.value;
          next.last = stretch(end, goal).last;
        }
      }
      return !!next?.path.length;
    };
    let ok = false;
    try {
      ok = yield* follow(bot, route, { ...o, more });
      const rest = /** @type {Generator<undefined, P.Route> | undefined} */ (ahead);
      if (ok && rest && !next) {
        const r = yield* rest;
        r.last = stretch(end, goal).last;
        next = r;
      }
    } finally {
      /** @type {any} */ (ahead)?.return(undefined);
    }
    if (!ok) fails++;
    else if (!route.complete && route.path.length < 2) fails++;
    route = ok && next?.path.length ? next : undefined;
  }
  B.stop(bot);
  return atGoal(bot, goal);
}

/**
 * What's in the way of a step: a block to break first, undefined if it's open, or false if it
 * may not break it (then it needs another way).
 * @param {any} bot @param {P.Step} s @param {any} o @returns {Vector3 | undefined | false}
 */
function inTheWay(bot, s, o) {
  const list = s.mine ? s.mine.map(vec) : [];
  list.push({ x: s.x, y: s.y + 1, z: s.z }, { x: s.x, y: s.y, z: s.z });
  for (const p of list) {
    const id = idAt(bot, p);
    const info = D.blockInfo(id);
    if (info.kind === "air" || info.kind === "pass" || info.kind === "liquid" || info.kind === "climb" || info.kind === "portal") continue;
    if (info.kind === "door") continue;
    if (info.h < 0 || info.kind === "lava" || !bot.world.build) return false;
    // (a block it didn't expect: sand that fell in, say)
    if (!s.mine && (o.noBuild || (o.digAny ? structureProtector(bot) : protector(bot))(p.x, p.y, p.z, id))) return false;
    return p;
  }
  return undefined;
}

/**
 * Walk a planned way. It doesn't stop at each turn: it heads on as it gets there, breaks what's in
 * its way further along as it comes, jumps as it runs, and shuts the doors it opened. False if it
 * can't get on (the caller plans again).
 * @param {any} bot @param {P.Route | P.Step[]} route
 * @param {{speed?: string | (() => string | number), noBuild?: boolean, digAny?: boolean, interrupt?: () => any, more?: (left: number) => boolean}} [o]
 *   more: called every tick with how far is left; true once there's more of the way after this
 */
export function* follow(bot, route, o = {}) {
  const steps = Array.isArray(route) ? route : route.way;
  const e = bot.entity;
  const dim = e.dimension;
  const at = (s) => ({ x: s.x + 0.5, y: s.y, z: s.z + 0.5 });
  // how far it is from each step to the end of the way
  const rest = new Array(steps.length).fill(0);
  for (let i = steps.length - 2; i >= 0; i--) rest[i] = rest[i + 1] + B.dist(at(steps[i]), at(steps[i + 1]));
  /** where the step it's on set out from */
  let from = at(footing(bot));
  /** its hands: breaking a block of the way (for step `work`) */
  let hands;
  let work = -1;
  let digs = 0;
  const picks = steps.some((s) => s.mine) ? pickaxes(bot) : 0;
  /** a door it opened, to shut behind it */
  let shut;
  let best = Infinity;
  let still = 0;
  // some of them hop along as they run
  const hops = bot.persona.brave + (bot.style === "competitive" ? 0.4 : bot.style === "cheerful" ? 0.2 : 0) > 0.75 + Math.random() * 0.6;
  let i = 0;
  const on = () => {
    from = at(steps[i]);
    i++;
    best = Infinity;
    still = 0;
  };
  try {
    while (i < steps.length) {
      const s = steps[i];
      if (bot.abort || o.interrupt?.()) return false;
      bot.stepNow = s;
      const l = e.location;
      const to = at(s);
      const h = B.flat(l, to);
      const dy = l.y - s.y;
      const next = steps[i + 1];
      const goesOn = o.more?.(rest[i] + h) ?? false;
      // a jump (or a push) took it further along than the step it was making for: on from there
      if (h > 0.8 && !hands && (bot.onGround || bot.inWater)) {
        const j = furtherOn(steps, i, l);
        if (j > i) {
          while (i < j) on();
          continue;
        }
      }

      // ---------------------------------------------------------------- its hands
      if (!hands) {
        for (let j = i; j < steps.length && j < i + 3; j++) {
          const t = steps[j];
          if (j > i && (t.place || !t.mine)) {
            if (t.place) break;
            continue;
          }
          const p = inTheWay(bot, t, o);
          if (p === false) {
            if (j === i) return false;
            break;
          }
          if (!p) continue;
          if (B.dist(B.eye(bot), mid(p)) <= 4.4 && (j === i || canSee(bot, p))) {
            hands = mineBlock(bot, p, { pathing: true, walking: true });
            work = j;
          }
          break;
        }
      }
      const blocked = !!hands && work === i;
      if (hands) {
        const r = hands.next();
        if (r.done) {
          hands = undefined;
          if (!r.value && ++digs > 3) return false;
          // (its pickaxe broke: another way, or another pickaxe, before it goes on with bare hands)
          if (picks && pickaxes(bot) < picks) return false;
        }
      }

      // ---------------------------------------------------------------- doors, blocks to put down
      if (s.door && B.dist(l, mid(vec(s.door))) < 2.6 && pushDoor(bot, vec(s.door))) shut = vec(s.door);
      if (shut && B.dist(l, mid(shut)) > 1.7 && B.dist(from, mid(shut)) < 1.7) {
        closeDoor(bot, shut);
        shut = undefined;
      }
      if (s.place) {
        if (blocked || hands) {
          yield;
          continue;
        }
        if (B.flat(l, from) > 0.6) {
          B.moveTo(bot, from, { speed: "walk", tol: 0.2 });
          if (++still > 60) return false;
          yield;
          continue;
        }
        const ok = s.how === "bridge" ? yield* bridgeStep(bot, s) : yield* pillarStep(bot, s);
        if (!ok) return false;
        on();
        continue;
      }

      // ---------------------------------------------------------------- its legs
      if (blocked) {
        // (standing where it can reach it)
        B.moveTo(bot, from, { speed: "walk", tol: 0.2 });
        yield;
        continue;
      }
      // which way it's going, and which way after that
      const len = B.flat(from, to);
      const ux = len > 0.1 ? (to.x - from.x) / len : 0;
      const uz = len > 0.1 ? (to.z - from.z) / len : 0;
      const past = (l.x - to.x) * ux + (l.z - to.z) * uz;
      const aside = Math.abs((l.x - to.x) * uz - (l.z - to.z) * ux);
      let turn = goesOn ? 0.8 : -1;
      if (next && !next.place) {
        const n = at(next);
        const k = B.flat(to, n);
        turn = k > 0.1 && len > 0.1 ? ((n.x - to.x) * ux + (n.z - to.z) * uz) / k : 0;
      }
      const goes = turn > 0.5;
      // (round a corner it doesn't stop in the middle: it cuts it)
      const bends = turn > -0.2;
      const firm = bot.onGround || bot.inWater;
      let there;
      if (s.how === "up") {
        there = Math.abs(dy) < 0.8 && firm && (h < (goes ? 0.8 : bends ? 0.48 : 0.35) || (goes && past > 0 && aside < 0.5));
      } else if (s.how === "down") {
        // (over it, a block above it still: it goes on to what's next as it lands)
        there = goes ? dy < 0.7 && past > -0.3 && aside < 0.5 : (dy < 0.7 && h < 0.35 && firm) || (dy < 1.05 && h < 0.48 && bends);
      } else if (s.how === "swim") {
        there = h < 0.5 && Math.abs(dy) < 1.1;
      } else if (s.how === "climb") {
        there = h < 0.4 && Math.abs(dy) < 0.6;
      } else if (s.how === "leap") {
        there = firm && Math.abs(dy) < 0.8 && past > -0.8 && aside < 0.8;
      } else {
        there = Math.abs(dy) < 1.1 && (h < (bends && firm ? 0.48 : 0.3) || (goes && past > -0.12 && aside < 0.4)) && (goes || firm);
        // (a step up straight ahead: it jumps for it as it comes)
        if (next?.how === "up" && turn > 0.9 && !next.mine && h < 0.75 && aside < 0.3 && firm) there = true;
      }
      if (there) {
        on();
        continue;
      }
      // fallen off the way, or it's a leap that fell short
      if (firm && dy < -1.5 && s.how !== "climb" && s.how !== "swim" && !bot.inWater) return false;

      const left = rest[i] + h + (goesOn ? 20 : 0);
      const speed = pace(o.speed) ?? (s.how === "down" && from.y - s.y > 1 ? "walk" : runs(bot, left) ? "sprint" : "walk");
      let aim = to;
      if (still > 5 && len > 0.6 && (s.how === "walk" || s.how === "dig")) {
        // snagged on a corner: back onto the line it should be on
        const along = Math.min(len, Math.max(0, len + past) + 0.25);
        aim = { x: from.x + ux * along, y: s.y, z: from.z + uz * along };
      }
      if (still > 14 && still < 20) aim = { x: l.x + uz * (bot.phase % 2 ? 1 : -1), y: l.y, z: l.z - ux * (bot.phase % 2 ? 1 : -1) };
      B.moveTo(bot, aim, { speed: s.how === "leap" ? (len > 2.5 || speed === "sprint" ? "sprint" : "walk") : speed, tol: 0.1, go: goes && s.how !== "leap", leap: s.how === "leap" });
      if (s.how === "leap") {
        // off the edge at a run
        if (firm && past + len > 0.15 && past < -0.9 && aside < 0.3) B.jump(bot);
      } else if (s.how === "up") {
        if (firm && dy < -0.3 && h < 1.5 && !bot.jumpRec) {
          B.jump(bot);
          bot.stepJump = true;
        }
      } else if (s.how === "swim") {
        if (dy < -0.4) B.jump(bot);
      }
      // jumping along as it runs (some do, and all of them after someone who does), where the way goes straight on
      if (firm && speed === "sprint" && !hands && !bot.jumpRec && bot.jumpReq !== system.currentTick && (bot.hopping || (hops && bot.hunger > 13)) && straightOn(steps, i, l) > 4.4) {
        hopAlong(bot, (to.x - l.x) / (h || 1), (to.z - l.z) / (h || 1));
      }

      // ---------------------------------------------------------------- is it getting anywhere?
      const d = B.dist(l, to);
      if (d < best - 0.05) {
        best = d;
        still = 0;
      } else if (++still === 10 || still === 24) B.jump(bot);
      else if (still > 34) {
        // a one-block step it can't get up however it jumps: up it goes, as the jump should have
        // taken it (the game's physics can fall short of a player's)
        if (s.how === "up" && h < 1.6 && dy < -0.5 && dy > -1.5 && bot.onGround && roomAt(bot, s)) {
          try {
            e.teleport(to);
            bot.hops = (bot.hops ?? 0) + 1;
            on();
            continue;
          } catch {
            return false;
          }
        }
        // right beside a block it took for open and can't get into: it isn't open (a plant
        // with a body to it, say). The next way it plans goes through it or round it.
        if (h < 1.4 && (s.how === "walk" || s.how === "down")) {
          bot.blocked ??= new Map();
          for (const y of [s.y, s.y + 1]) {
            if (D.blockInfo(idAt(bot, { x: s.x, y, z: s.z })).kind === "pass") bot.blocked.set(`${s.x},${y},${s.z}`, system.currentTick + 2400);
          }
        }
        return false;
      }
      yield;
    }
    if (shut) {
      yield* wait(4);
      closeDoor(bot, shut);
    }
    if (!o.more?.(0)) B.stop(bot);
    return true;
  } finally {
    hands?.return(/** @type {any} */ (undefined));
  }
}

/**
 * The furthest of the next few steps of a way that it's already at (standing on it), with nothing
 * to break, place or open on the way there; else i.
 * @param {P.Step[]} steps @param {number} i @param {Vector3} l
 */
function furtherOn(steps, i, l) {
  let best = i;
  for (let j = i; j < steps.length && j < i + 8; j++) {
    const s = steps[j];
    if (s.place || s.mine || s.door) break;
    if (j > i && Math.abs(l.x - s.x - 0.5) < 0.6 && Math.abs(l.z - s.z - 0.5) < 0.6 && Math.abs(l.y - s.y) < 0.6) best = j;
  }
  return best;
}

/** How far a way goes more or less straight on from where it is, with nothing to do on it but run. @param {P.Step[]} steps @param {number} i @param {Vector3} l */
function straightOn(steps, i, l) {
  let far = 0;
  let px = l.x;
  let pz = l.z;
  let ux = 0;
  let uz = 0;
  for (let j = i; j < steps.length && far < 5; j++) {
    const s = steps[j];
    if (s.mine || s.place || s.door || (s.how !== "walk" && s.how !== "up" && s.how !== "down")) break;
    const dx = s.x + 0.5 - px;
    const dz = s.z + 0.5 - pz;
    const k = Math.hypot(dx, dz);
    if (k > 0.4) {
      if (!ux && !uz) {
        ux = dx / k;
        uz = dz / k;
      } else if ((dx * ux + dz * uz) / k < 0.85) break;
    }
    far += k;
    px = s.x + 0.5;
    pz = s.z + 0.5;
  }
  return far;
}

/**
 * Jump as it runs, if it gets on faster for it: over level ground or down a slope, or onto the top
 * of a step a block high (never into its side), with room over its head. True if it jumped.
 * @param {any} bot @param {number} ux @param {number} uz the way it runs (a unit vector)
 */
export function hopAlong(bot, ux, uz) {
  if (!bot.onGround || bot.jumpRec || bot.inWater) return false;
  const l = bot.entity.location;
  const id = (k, dy) => idAt(bot, { x: l.x + ux * k, y: l.y + dy, z: l.z + uz * k });
  if (![0, 1.2, 2.4].every((k) => D.isPassable(id(k, 2.3)))) return false;
  // the first step up in its way (its shoulders count)
  for (let k = 0.6; k < 4.8; k += 0.5) {
    const side = [0.3, -0.3].find((w) => D.isFloor(idAt(bot, { x: l.x + ux * k - uz * w, y: l.y + 0.1, z: l.z + uz * k + ux * w })));
    if (side === undefined) continue;
    // a jump from 1.5 to 3 blocks off lands on it; from further off it would go into its side
    if (k < 1.5 || k > 3.1) return false;
    for (const dy of [1.1, 2.1, 3.1]) if (!D.isPassable(idAt(bot, { x: l.x + ux * k - uz * side, y: l.y + dy, z: l.z + uz * k + ux * side }))) return false;
    break;
  }
  B.jump(bot);
  return true;
}

/** @param {string | number | (() => string | number) | undefined} speed */
const pace = (speed) => (typeof speed === "function" ? speed() : speed);

/**
 * Go after someone or something that moves (a person it follows, an animal, a foe) or an item on
 * the ground: straight at it while the ground between lets it, finding a way when not. True once
 * it's within `near`.
 * @param {any} bot @param {() => (Vector3 | undefined)} where where it is now (undefined: gone)
 * @param {{near?: number, high?: number, speed?: string | (() => string | number), ticks?: number, interrupt?: () => any, maxNodes?: number,
 *   noBuild?: boolean, noPlace?: boolean, go?: boolean, digAny?: boolean, digMost?: number, widen?: boolean, level?: boolean}} [o]
 *   digMost: no digging through what takes longer than this many ticks a block; widen: look further
 *   round each time there's no way; high: how much higher or lower still counts; level: on the ground
 *   they're on, not in the water below it; go: don't slow down for it (it runs on into a fight);
 *   speed: how fast, or what says how fast (asked every tick: to keep pace with someone)
 */
export function* chase(bot, where, o = {}) {
  const near = o.near ?? 2;
  const high = o.high ?? 2;
  const dim = bot.entity.dimension;
  let lost = 0;
  let clear = false;
  let looked = -99;
  let stuckUntil = 0;
  let last;
  let still = 0;
  // (widen: each time it gets no further it looks for a way further round, and in the end digs
  // through what it wouldn't at first)
  let wide = 1;
  const wider = () => {
    if (o.widen) wide = Math.min(6, wide * 2.45);
  };
  for (let t = 0; t < (o.ticks ?? 600); t++) {
    if (bot.abort || o.interrupt?.()) return false;
    const p = where();
    if (!p) return false;
    const l = bot.entity.location;
    const d = B.flat(l, p);
    if (d <= near && Math.abs(p.y - l.y) <= high) return true;
    // (in the middle of a jump it keeps on the way it was going)
    if (t - looked >= 4 && (bot.onGround || !clear)) {
      looked = t;
      clear = t >= stuckUntil && d < 18 && !bot.inWater && P.clearWay(dim, bot.onGround ? l : footing(bot), p, { drop: 2 });
    }
    if (clear) {
      B.moveTo(bot, p, { speed: pace(o.speed) ?? (runs(bot, d - near + 1) ? "sprint" : "walk"), tol: Math.min(0.3, near * 0.5), go: o.go });
      if (bot.hopping && d > 5) hopAlong(bot, (p.x - l.x) / d, (p.z - l.z) / d);
      // up against something it didn't see: look for a way round
      if (last && B.flat(l, last) < 0.04 && !bot.jumpRec) {
        if (++still > 8) {
          stuckUntil = t + 40;
          clear = false;
          still = 0;
        }
      } else still = 0;
      last = { ...l };
      lost = 0;
      yield;
      continue;
    }
    const at = B.blockPos(p);
    // near enough: never where it wouldn't be by the measure above (on the ledge over their heads).
    // Level with them: on the ground they're on, not in the river below it
    const r = Math.max(0.71, near - (near < 2 ? 0.25 : 0.4));
    const level = o.level && d < 8 && Math.abs(p.y - l.y) < 8;
    const goal = { ...at, r, test: (x, y, z) => Math.abs(y - p.y) <= high && Math.hypot(x + 0.5 - p.x, y - p.y, z + 0.5 - p.z) <= r && (!level || D.isFloor(idAt(bot, { x, y: y - 1, z }))) };
    const route = yield* plan(bot, goal, { ...o, maxNodes: Math.round((o.maxNodes ?? 1500) * wide), digMost: wide > 3 ? undefined : o.digMost });
    if (route.complete) wide = 1;
    if (!route.path.length) {
      // (there but for half a step, on the edge of the block, or still on its way down)
      const f = footing(bot);
      let there = false;
      for (let k = 0; route.complete && k < 14 && !there; k++) {
        const m = bot.entity.location;
        if (B.flat(m, p) > near) B.moveTo(bot, { x: f.x + 0.5, y: m.y, z: f.z + 0.5 }, { speed: "walk", tol: 0.08 });
        t++;
        yield;
        const q = where();
        there = !q || (B.flat(bot.entity.location, q) <= near && Math.abs(q.y - bot.entity.location.y) <= high);
      }
      if (there) continue;
      wider();
      if (++lost > 2) return false;
      yield* wait(4);
      t += 5;
      continue;
    }
    let ticks = 0;
    const ok = yield* follow(bot, route, { speed: o.speed, noBuild: o.noBuild, interrupt: () => {
      if (o.interrupt?.()) return true;
      ticks++;
      const q = where();
      if (!q) return true;
      const m = bot.entity.location;
      const far = B.flat(m, q);
      if (far <= near && Math.abs(q.y - m.y) <= high) return true;
      // it has moved on (or up, or down): another way. Or there's a clear way straight to it now
      if (B.flat(q, at) > 3 + far * 0.25 || Math.abs(q.y - at.y) > 3 + far * 0.25) return true;
      return ticks % 6 === 5 && t + ticks >= stuckUntil && far < 14 && !bot.inWater && bot.onGround && P.clearWay(dim, m, q, { drop: 2 });
    } });
    t += ticks;
    looked = -99;
    if (!ok && ticks < 3 && ++lost > 4) return false;
    if (ok && !route.complete) {
      wider();
      if (++lost > 3) return false;
    }
  }
  return false;
}

/** Shut a door behind it (unless someone stands in the doorway). @param {any} bot @param {Vector3} p */
export function closeDoor(bot, p) {
  const dim = bot.entity.dimension;
  let b = blockAt(bot, p);
  if (!b || D.blockInfo(b.typeId).kind !== "door") return;
  try {
    if (b.permutation.getState("upper_block_bit")) b = b.below();
    if (!b || !b.permutation.getState("open_bit")) return;
    for (const e of dim.getEntities({ location: mid(p), maxDistance: 1.3 })) {
      if (e.typeId === "minecraft:item") continue;
      if (Math.floor(e.location.x) === Math.floor(p.x) && Math.floor(e.location.z) === Math.floor(p.z)) return;
    }
    B.lookAt(bot, mid(p), 6, 2);
    B.swing(bot);
    b.setPermutation(b.permutation.withState("open_bit", false));
    dim.playSound(/trapdoor/.test(b.typeId) ? "close.wooden_trapdoor" : /fence_gate/.test(b.typeId) ? "close.fence_gate" : "close.wooden_door",
      mid(p), { volume: 0.8, pitch: 1.0 });
  } catch {
    /* ignore */
  }
}

/** The blocks it has found it can't walk through, though it took them for open. @param {any} bot */
function blockedNow(bot) {
  if (!bot.blocked?.size) return undefined;
  const now = system.currentTick;
  for (const [k, t] of bot.blocked) if (t <= now) bot.blocked.delete(k);
  return new Set(bot.blocked.keys());
}
/** Room to stand at a step: nothing in the way of its body, and a floor under it. @param {any} bot @param {Vector3} p */
function roomAt(bot, p) {
  return D.isPassable(idAt(bot, p)) && D.isPassable(idAt(bot, { ...p, y: p.y + 1 })) && D.isFloor(idAt(bot, { ...p, y: p.y - 1 }));
}

/** Bridge: crouch at the edge, look down at its side, place a block, step onto it. @param {any} bot @param {P.Step} s */
function* bridgeStep(bot, s) {
  const place = vec(s.place);
  if (!D.isFloor(idAt(bot, place))) {
    bot.sneak = true;
    // stand at the edge of the block it's on, facing the gap
    const e = bot.entity;
    const here = B.feet(bot);
    const dx = s.x - here.x;
    const dz = s.z - here.z;
    const edge = { x: here.x + 0.5 + dx * 0.32, y: here.y, z: here.z + 0.5 + dz * 0.32 };
    for (let t = 0; t < 40 && B.flat(e.location, edge) > 0.12; t++) {
      B.moveTo(bot, edge, { speed: "sneak", tol: 0.05, noFall: true });
      yield;
    }
    B.stop(bot);
    const ok = yield* placeBlock(bot, place, SCAFFOLD);
    if (!ok) {
      bot.sneak = false;
      return false;
    }
  }
  // and onto it
  const on = { x: s.x + 0.5, y: s.y, z: s.z + 0.5 };
  let ok = false;
  for (let t = 0; t < 40 && !ok; t++) {
    B.moveTo(bot, on, { speed: "sneak", tol: 0.05 });
    ok = B.flat(bot.entity.location, on) < 0.3;
    if (!ok) yield;
  }
  bot.sneak = false;
  return ok;
}

/** Pillar: jump, and place a block where it stood. @param {any} bot @param {P.Step} s */
function* pillarStep(bot, s) {
  const place = vec(s.place);
  const e = bot.entity;
  B.stop(bot);
  // centre on the block first
  const c = { x: place.x + 0.5, y: place.y, z: place.z + 0.5 };
  for (let t = 0; t < 20 && B.flat(e.location, c) > 0.15; t++) {
    B.moveTo(bot, c, { speed: "sneak", tol: 0.05 });
    yield;
  }
  B.stop(bot);
  B.lookAt(bot, { x: c.x, y: place.y - 1, z: c.z }, 30, 3);
  const pick = SCAFFOLD.find((id) => free(bot, id) > 0);
  if (!pick || !Inv.hold(bot, pick)) return false;
  yield* until(() => bot.onGround, 10);
  B.jump(bot);
  // at the top of the jump its feet clear the block: place it under itself
  const ok = yield* until(() => e.location.y >= place.y + 1.0, 12);
  if (!ok) return false;
  if (!(yield* placeBlock(bot, place, SCAFFOLD, { under: true }))) return false;
  return yield* until(() => bot.onGround && e.location.y >= s.y - 0.1, 20);
}

/** Open a closed wooden door (or trapdoor, gate) in reach as it walks up to it. True if it was shut. @param {any} bot @param {Vector3} p */
export function pushDoor(bot, p) {
  const b = blockAt(bot, p);
  if (!b || D.blockInfo(b.typeId).kind !== "door") return false;
  try {
    const lower = b.permutation.getState("upper_block_bit") && /_door$/.test(b.typeId) ? b.below() : b;
    if (!lower || lower.permutation.getState("open_bit")) return false;
    B.lookAt(bot, mid(p), 8, 3);
    B.swing(bot);
    lower.setPermutation(lower.permutation.withState("open_bit", true));
    bot.entity.dimension.playSound(/fence_gate/.test(b.typeId) ? "open.fence_gate" : /trapdoor/.test(b.typeId) ? "open.wooden_trapdoor" : "open.wooden_door",
      mid(p), { volume: 0.8, pitch: 1.0 });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- mining
/** What a block drops when this Player breaks it. @param {any} bot @param {Block} b @param {string} id @param {string | undefined} tool */
function dropsOf(bot, b, id, tool) {
  const info = D.blockInfo(id);
  if (!D.canHarvest(id, tool)) return [];
  const held = Inv.held(bot);
  const silk = Inv.enchantLevel(held, "silk_touch") > 0;
  const fortune = Inv.enchantLevel(held, "fortune");
  /** @type {Array<[string, number]>} */
  let out;
  if (silk && info.drop !== null && /ore|glass|grass_block|ice|leaves|bookshelf|glowstone/.test(id)) out = [[id, 1]];
  else if (typeof info.drop === "function") out = info.drop(Math.random, fortune);
  else if (info.drop === null) out = [];
  else if (typeof info.drop === "string") out = [[D.mc(info.drop), 1]];
  else {
    let it;
    try {
      it = b.getItemStack(1);
    } catch {
      it = undefined;
    }
    out = [[it?.typeId ?? id.replace("minecraft:lit_", "minecraft:"), 1]];
  }
  // a leaf only drops what shears or luck give
  return out.filter(([, n]) => n > 0);
}

/** "hit.stone", "dig.wood"... @param {string} id */
function material(id) {
  return /wool|carpet/.test(id) ? "cloth" : /planks|log|wood|door|chest|crafting|stem|bookshelf|barrel|ladder|fence|sign|table/.test(id) ? "wood"
    : /grass_block|dirt|podzol|mycelium|leaves|farmland|moss|_grass|fern|flower|sapling/.test(id) ? "grass" : /gravel|clay/.test(id) ? "gravel"
    : /sand|soul_s/.test(id) ? "sand" : /snow/.test(id) ? "snow" : "stone";
}

/**
 * Break a block: the right tool in hand, look at it, swing until it gives (as long as a player
 * would take), then it breaks with its sound and drops. Containers spill what they hold.
 * @param {any} bot @param {Vector3} p @param {{pathing?: boolean, noCollect?: boolean, walking?: boolean}} [o]
 *   pathing: it's in its way (it must be in reach); walking: its legs are busy with something else
 */
export function* mineBlock(bot, p, o = {}) {
  const dim = bot.entity.dimension;
  const pos = B.blockPos(p);
  let b = blockAt(bot, pos);
  if (!b) return false;
  const id = b.typeId;
  bot.now = `mining ${id.replace("minecraft:", "")} at ${pos.x},${pos.y},${pos.z}`;
  const info = D.blockInfo(id);
  if (info.kind === "air" || info.kind === "liquid" || info.kind === "lava") return true;
  if (info.h < 0) return false;
  if (!bot.world.build) return false;
  // (someone's standing on it)
  if (underfoot(bot).has(B.key(pos))) return false;
  // in water it digs at a crawl (a fifth the speed, and a fifth again off the ground): out onto
  // dry land within reach of it first, if there's any
  if (bot.inWater && !o.pathing) {
    const dry = (x, y, z) => !/water/.test(B.idAt(dim, { x, y, z })) && D.isFloor(B.idAt(dim, { x, y: y - 1, z })) &&
      B.dist({ x: x + 0.5, y: y + B.EYE, z: z + 0.5 }, mid(pos)) <= 4.3;
    yield* goTo(bot, { test: dry, x: pos.x, z: pos.z, r: 4 }, { tries: 2, maxNodes: 800 });
  }
  // close enough to reach (4.5 blocks, as a player's reach), and in sight: no mining through
  // the ground it stands on to a block it can't see
  if (B.dist(B.eye(bot), mid(pos)) > 4.6 || (!o.pathing && !canSee(bot, pos))) {
    if (o.pathing) return false;
    const ok = yield* goTo(bot, { ...pos, r: 2.2 }, { tries: 3 });
    if (!ok) return false;
  }
  const tool = Inv.bestTool(bot, id);
  if (tool) Inv.holdId(bot, tool);
  else if (D.toolInfo(Inv.held(bot)?.typeId).type !== "hand") Inv.hold(bot, "nothing");
  if (!o.walking) B.stop(bot);
  B.lookAt(bot, mid(pos), 10, 4);
  for (let t = 0; t < 8 && !B.facing(bot, mid(pos), 25); t++) {
    B.lookAt(bot, mid(pos), 10, 4);
    yield;
  }
  const held = Inv.held(bot);
  const efficiency = Inv.enchantLevel(held, "efficiency");
  const mat = material(id);
  let done = 0;
  for (let t = 0; done < 0.999; t++) {
    done += 1 / D.breakTicks(id, held?.typeId, { efficiency, inWater: bot.headInWater, onGround: bot.onGround || bot.inWater });
    if (t > 4000) return false;
    b = blockAt(bot, pos);
    if (!b || b.typeId !== id) return true;     // someone else broke it
    if (t % 5 === 0) B.swing(bot);
    if (t % 4 === 0) {
      try {
        dim.playSound("hit." + mat, mid(pos), { volume: 0.25, pitch: 0.8 });
      } catch {
        /* ignore */
      }
    }
    if (B.dist(B.eye(bot), mid(pos)) > 5.5) return false;
    B.lookAt(bot, mid(pos), 10, 4);
    yield;
  }
  b = blockAt(bot, pos);
  if (!b || b.typeId !== id) return true;
  const drops = dropsOf(bot, b, id, held?.typeId);
  // a chest or furnace spills what it holds
  /** @type {ItemStack[]} */
  const spill = [];
  try {
    const c = b.getComponent("minecraft:inventory")?.container;
    if (c) for (let i = 0; i < c.size; i++) {
      const it = c.getItem(i);
      if (it) spill.push(it);
    }
  } catch {
    /* no inventory */
  }
  try {
    dim.setBlockType(pos, "minecraft:air");
  } catch {
    return false;
  }
  bot.placed.delete(placedKey(dim, pos));
  try {
    dim.playSound(/glass|ice/.test(id) ? "random.glass" : "dig." + mat, mid(pos), { volume: 0.8, pitch: 0.9 });
  } catch {
    /* ignore */
  }
  B.swing(bot);
  for (const [item, k] of drops) {
    try {
      let left = k;
      while (left > 0) {
        const s = new ItemStack(item, 1);
        const take = Math.min(left, s.maxAmount);
        dim.spawnItem(new ItemStack(item, take), mid(pos));
        left -= take;
      }
    } catch {
      /* not an item in this version */
    }
  }
  for (const it of spill) {
    try {
      dim.spawnItem(it, mid(pos));
    } catch {
      /* ignore */
    }
  }
  if (info.xp && D.canHarvest(id, held?.typeId)) B.addXp(bot, info.xp[0] + Math.floor(Math.random() * (info.xp[1] - info.xp[0] + 1)));
  bot.exhaust += 0.005;
  bot.stats.mined++;
  if (held && D.toolInfo(held.typeId).type !== "hand") {
    const w = Inv.wearHeld(bot, D.toolInfo(held.typeId).type === "sword" ? 2 : 1);
    if (w === "broke") onToolBroke(bot, held.typeId);
  }
  // pick up what fell (it may be out of reach if the block was high)
  if (!o.pathing && !o.noCollect && drops.length) yield* collect(bot, mid(pos), 4, 40);
  return true;
}

/** @param {any} bot @param {string} id */
export function onToolBroke(bot, id) {
  try {
    bot.entity.dimension.playSound("random.break", bot.entity.location, { volume: 0.8, pitch: 0.9 });
  } catch {
    /* ignore */
  }
  bot.events.push({ kind: "tool_broke", id, at: system.currentTick });
}

/**
 * Walk over the items lying around a point to pick them up (leaving any it can't get to, fallen
 * somewhere walled off).
 * @param {any} bot @param {Vector3} at @param {number} r @param {number} [ticks]
 */
export function* collect(bot, at, r = 6, ticks = 120) {
  const dim = bot.entity.dimension;
  const until = system.currentTick + ticks;
  const alive = (it) => {
    try {
      return it.isValid ? it.location : undefined;
    } catch {
      return undefined;
    }
  };
  while (system.currentTick < until && !bot.abort) {
    const now = system.currentTick;
    let items = [];
    try {
      items = dim.getEntities({ type: "minecraft:item", location: at, maxDistance: r });
    } catch {
      break;
    }
    const here = bot.entity.location;
    items = items.filter((i) => Math.max(bot.tossed.get(i.id) ?? 0, bot.outOfReach.get(i.id) ?? 0) <= now).sort((a, b) => B.dist(a.location, here) - B.dist(b.location, here));
    const it = items[0];
    if (!it) break;
    const l = it.location;
    // still falling: under it, and wait for it to land
    let falling = false;
    try {
      falling = l.y > here.y + 1.5 && Math.abs(it.getVelocity().y) > 0.05 && !D.isFloor(idAt(bot, { ...l, y: l.y - 0.3 }));
    } catch {
      falling = false;
    }
    if (falling && B.flat(l, here) < 6) {
      B.moveTo(bot, { x: l.x, y: here.y, z: l.z }, { tol: 0.3, noFall: true });
      yield;
      continue;
    }
    // (on foot or digging: never a pillar up for a thing)
    let ok = yield* chase(bot, () => alive(it), { near: 0.8, high: 1.5, ticks: Math.min(100, until - now), maxNodes: 600, noPlace: true });
    // on top of it: it goes into its pockets in a moment, if there's room for it
    for (let t = 0; ok && t < 14 && alive(it); t++) yield;
    if (alive(it)) bot.outOfReach.set(it.id, now + 1200);
    if (system.currentTick === now) yield;
  }
  B.stop(bot);
}

/**
 * Out of the water, onto the nearest dry ground: nobody makes, builds or digs things while
 * swimming. True once it's out.
 * @param {any} bot @param {() => boolean} [interrupt] @param {Vector3} [by] near this, if it can
 */
export function* ashore(bot, interrupt = undefined, by = undefined) {
  if (!bot.inWater) return true;
  const wet = (x, y, z) => /water/.test(idAt(bot, { x, y, z }));
  const dry = (x, y, z) => !wet(x, y, z) && !wet(x, y - 1, z) && D.isFloor(idAt(bot, { x, y: y - 1, z }));
  if (by) {
    const near = (x, y, z) => Math.hypot(x + 0.5 - by.x, z + 0.5 - by.z) < 3.5 && Math.abs(y - by.y) < 2.5 && dry(x, y, z);
    yield* goTo(bot, { test: near, x: Math.floor(by.x), z: Math.floor(by.z), r: 3 }, { tries: 1, maxNodes: 800, noPlace: true, interrupt });
    return !bot.inWater;
  }
  yield* goTo(bot, { test: dry }, { tries: 2, maxNodes: 1600, noPlace: true, interrupt });
  return !bot.inWater;
}

const FACES = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
/**
 * Can it see a block from where its eyes are: a face of it open to the air and turned its way,
 * with nothing solid between? A player only notices, and mines, what it can see.
 * @param {any} bot @param {Vector3} p
 */
export function canSee(bot, p) {
  const eye = B.eye(bot);
  const c = { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 };
  if (B.dist(eye, c) < 1.8) return true;
  const dim = bot.entity.dimension;
  for (const [dx, dy, dz] of FACES) {
    const k = D.blockInfo(idAt(bot, { x: p.x + dx, y: p.y + dy, z: p.z + dz })).kind;
    if (k !== "air" && k !== "pass" && k !== "liquid" && k !== "climb") continue;
    const f = { x: c.x + dx * 0.5, y: c.y + dy * 0.5, z: c.z + dz * 0.5 };
    if ((eye.x - f.x) * dx + (eye.y - f.y) * dy + (eye.z - f.z) * dz <= 0) continue;
    const d = B.dist(eye, f);
    let hit;
    try {
      hit = dim.getBlockFromRay(eye, { x: (f.x - eye.x) / d, y: (f.y - eye.y) / d, z: (f.z - eye.z) / d },
        { maxDistance: d + 0.6, includeLiquidBlocks: false, includePassableBlocks: false });
    } catch {
      continue;
    }
    const b = hit?.block?.location;
    if (b && b.x === p.x && b.y === p.y && b.z === p.z) return true;
  }
  return false;
}

// ---------------------------------------------------------------- placing
const CARDS = ["south", "west", "north", "east"];
/** Compass name for a yaw. @param {number} yaw */
export function cardinalOf(yaw) {
  return CARDS[((Math.round(B.wrap(yaw) / 90) % 4) + 4) % 4];
}
/**
 * The block (with its states) an item puts down, facing back toward the Player.
 * @param {string} item @param {number} yaw @returns {{id: string, states?: Record<string, any>}}
 */
export function placedFor(item, yaw) {
  const facingMe = cardinalOf(yaw + 180);
  const id = D.bare(item);
  if (/^(furnace|blast_furnace|smoker|chest|trapped_chest|anvil|chipped_anvil|damaged_anvil|stonecutter_block|end_portal_frame)$/.test(id)) {
    return { id: item, states: { "minecraft:cardinal_direction": facingMe } };
  }
  if (/_log$|_stem$|_wood$|^purpur_block$/.test(id)) return { id: item, states: { pillar_axis: "y" } };
  if (id === "torch" || id === "soul_torch") return { id: item, states: { torch_facing_direction: "top" } };
  if (id === "grindstone") return { id: item, states: { attachment: "standing", direction: (CARDS.indexOf(facingMe) + 2) % 4 } };
  if (id === "loom") return { id: item, states: { direction: CARDS.indexOf(facingMe) } };
  if (id === "barrel") return { id: item, states: { facing_direction: 1, open_bit: false } };
  if (id === "sugar_cane") return { id: "minecraft:reeds" };
  if (id === "water_bucket") return { id: "minecraft:water" };
  if (id === "lava_bucket") return { id: "minecraft:lava" };
  return { id: item };
}

/** Is any part of a body (its feet at l) where a block at pos would go? @param {Vector3} l @param {Vector3} pos */
const inWay = (l, pos) => l.x + 0.3 > pos.x + 0.01 && l.x - 0.3 < pos.x + 0.99 && l.z + 0.3 > pos.z + 0.01 && l.z - 0.3 < pos.z + 0.99 &&
  l.y + 1.8 > pos.y + 0.01 && l.y < pos.y + 0.99;
/** Out of the way of a block it's about to put down beside it: half a step to the middle of where it stands. @param {any} bot @param {Vector3} pos */
function* makeRoom(bot, pos) {
  const f = B.feet(bot);
  if (f.x === pos.x && f.z === pos.z) return !inWay(bot.entity.location, pos);
  for (let t = 0; t < 16 && inWay(bot.entity.location, pos); t++) {
    B.moveTo(bot, { x: f.x + 0.5, y: bot.entity.location.y, z: f.z + 0.5 }, { speed: "walk", tol: 0.08, noFall: true });
    yield;
  }
  B.stop(bot);
  return !inWay(bot.entity.location, pos);
}

/**
 * Put a block down at p from its inventory (any of `want`): it looks at the spot, swings, and
 * the block appears with the right facing. Doors and beds take two blocks.
 * @param {any} bot @param {Vector3} p @param {string | string[] | ((id: string) => boolean)} want
 * @param {{under?: boolean, states?: Record<string, any>, yaw?: number}} [o]
 */
export function* placeBlock(bot, p, want, o = {}) {
  const dim = bot.entity.dimension;
  const pos = B.blockPos(p);
  if (!bot.world.build) return false;
  // a list: the first of them it has (the list says which it would rather use)
  const pick = Array.isArray(want) ? want.find((id) => free(bot, id) > 0) : want;
  if (!pick || !Inv.hold(bot, /** @type {any} */ (pick))) return false;
  const item = Inv.held(bot);
  if (!item) return false;
  const here = idAt(bot, pos);
  const k = D.blockInfo(here).kind;
  if (!(k === "air" || k === "pass" || k === "liquid" || k === "lava")) return D.isFloor(here);
  if (B.dist(B.eye(bot), mid(pos)) > 5) {
    const ok = yield* goTo(bot, { ...pos, r: 3 }, { tries: 2 });
    if (!ok) return false;
  }
  // not into anyone standing there, itself least of all (unless it's under its own feet, mid-jump)
  if (!o.under) {
    if (!(yield* makeRoom(bot, pos))) return false;
    for (const e of dim.getEntities({ location: mid(pos), maxDistance: 2.5 })) {
      if (e.id !== bot.entity.id && !/^minecraft:(item|xp_orb|arrow)$/.test(e.typeId) && inWay(e.location, pos)) return false;
    }
  }
  B.lookAt(bot, mid(pos), 12, 4);
  if (!o.under) {
    yield* until(() => B.facing(bot, mid(pos), 30), 6);
    // (it may have slid on a bit, turning to it from a run)
    if (!(yield* makeRoom(bot, pos))) return false;
  }
  const spec = placedFor(item.typeId, o.yaw ?? bot.yaw);
  if (o.states) spec.states = { ...(spec.states ?? {}), ...o.states };
  const id = D.bare(item.typeId);
  try {
    if (id === "bed" || id.endsWith("_bed")) {
      // the head goes the way it faces
      const f = B.forward(o.yaw ?? bot.yaw);
      const head = { x: pos.x + Math.round(f.x), y: pos.y, z: pos.z + Math.round(f.z) };
      if (!B.blockAt(dim, head)?.isAir) return false;
      const dir = (CARDS.indexOf(cardinalOf(o.yaw ?? bot.yaw)));
      const foot = perm({ id: "minecraft:bed", states: { direction: dir, head_piece_bit: false } });
      const top = perm({ id: "minecraft:bed", states: { direction: dir, head_piece_bit: true } });
      if (!foot || !top) return false;
      dim.setBlockPermutation(pos, foot);
      dim.setBlockPermutation(head, top);
      bot.placed.add(placedKey(dim, head));
    } else if (/_door$|^wooden_door$/.test(id)) {
      const up = { x: pos.x, y: pos.y + 1, z: pos.z };
      if (!B.blockAt(dim, up)?.isAir) return false;
      const card = cardinalOf((o.yaw ?? bot.yaw));
      const low = perm({ id: item.typeId, states: { "minecraft:cardinal_direction": card, upper_block_bit: false, open_bit: false, door_hinge_bit: false } });
      const high = perm({ id: item.typeId, states: { "minecraft:cardinal_direction": card, upper_block_bit: true, open_bit: false, door_hinge_bit: false } });
      if (!low || !high) return false;
      dim.setBlockPermutation(pos, low);
      dim.setBlockPermutation(up, high);
      bot.placed.add(placedKey(dim, up));
    } else {
      const pm = perm(spec);
      if (!pm) return false;
      dim.setBlockPermutation(pos, pm);
    }
  } catch {
    return false;
  }
  if (id === "water_bucket" || id === "lava_bucket") {
    Inv.take(bot, item.typeId, 1);
    Inv.add(bot, new ItemStack("minecraft:bucket", 1));
    try {
      dim.playSound(id === "water_bucket" ? "bucket.empty_water" : "bucket.empty_lava", mid(pos), { volume: 0.8, pitch: 1 });
    } catch {
      /* ignore */
    }
  } else {
    Inv.take(bot, item.typeId, 1);
    try {
      dim.playSound("use." + material(item.typeId), mid(pos), { volume: 0.8, pitch: 0.9 });
    } catch {
      /* ignore */
    }
  }
  B.swing(bot);
  bot.placed.add(placedKey(dim, pos));
  bot.stats.placed++;
  yield;
  return true;
}

/**
 * Free spots to put something down near it, the best first: an empty block on solid ground,
 * within reach, not where it or anyone else stands.
 * @param {any} bot @param {number} [r] @returns {Vector3[]}
 */
export function spotsNear(bot, r = 3) {
  const dim = bot.entity.dimension;
  const l = bot.entity.location;
  const f = B.feet(bot);
  const fw = B.forward(bot.yaw);
  let others = [];
  try {
    others = dim.getEntities({ location: l, maxDistance: r + 2, excludeTypes: ["minecraft:item", "minecraft:xp_orb", "minecraft:arrow"] }).filter((e) => e.id !== bot.entity.id).map((e) => e.location);
  } catch {
    /* not loaded */
  }
  /** @type {{p: Vector3, score: number}[]} */
  const cands = [];
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        const p = { x: f.x + dx, y: f.y + dy, z: f.z + dz };
        if (dx === 0 && dz === 0) continue;
        const here = B.blockAt(dim, p);
        const below = B.blockAt(dim, { ...p, y: p.y - 1 });
        if (!here || !["air", "pass"].includes(D.blockInfo(here.typeId).kind) || !below || !D.isFloor(below.typeId)) continue;
        if (others.some((o) => inWay(o, p))) continue;
        // not where it would block its own way out
        const above = B.blockAt(dim, { ...p, y: p.y + 1 });
        // in front of it first
        const score = Math.abs(dx) + Math.abs(dz) - (dx * fw.x + dz * fw.z) * 0.6 + (above?.isAir ? 0 : 1.5) + (inWay(l, p) ? 1 : 0);
        cands.push({ p, score });
      }
    }
  }
  return cands.sort((a, b) => a.score - b.score).map((c) => c.p);
}
/** The best of them. @param {any} bot @param {number} [r] @returns {Vector3 | undefined} */
export function spotNear(bot, r = 3) {
  return spotsNear(bot, r)[0];
}
/** Stand still, with both feet on the ground (it may still be landing from a hop). @param {any} bot */
export function* settle(bot) {
  B.stop(bot);
  let was = { ...bot.entity.location };
  for (let t = 0; t < 16; t++) {
    yield;
    const l = bot.entity.location;
    if (bot.onGround && B.dist(l, was) < 0.02) return;
    was = { ...l };
  }
}

// ---------------------------------------------------------------- crafting
/**
 * A crafting table (or another station) within reach: one it can see nearby, or one it places.
 * @param {any} bot @param {string} blockId @param {string} [item] @param {boolean} [another] put down one more, whatever stands about
 * @returns {Generator<undefined, Vector3 | undefined>}
 */
export function* station(bot, blockId, item = blockId, another = false) {
  const dim = bot.entity.dimension;
  const ids = blockId === "minecraft:furnace" ? ["minecraft:furnace", "minecraft:lit_furnace"]
    : blockId === "minecraft:smoker" ? ["minecraft:smoker", "minecraft:lit_smoker"]
    : blockId === "minecraft:blast_furnace" ? ["minecraft:blast_furnace", "minecraft:lit_blast_furnace"]
    : blockId === "minecraft:anvil" ? ["minecraft:anvil", "minecraft:chipped_anvil", "minecraft:damaged_anvil"] : [blockId];
  // (one in its pocket is set down sooner than it walks back to the last)
  const own = Inv.has(bot, item);
  const near = another ? [] : findBlocks(dim, bot.entity.location, ids, own ? 6 : 12, own ? 2 : 5);
  for (const p of near) {
    if (B.dist(bot.entity.location, mid(p)) <= 4) return p;
    const ok = yield* goTo(bot, { ...p, r: 2.5 }, { tries: 2, maxNodes: 1500 });
    if (ok) return p;
  }
  // one it put down a little way off (players leave their tables and furnaces about)
  for (const known of another ? [] : own ? [] : knownStations(bot, blockId, 32)) {
    if (!ids.includes(B.idAt(dim, known.pos))) {
      W.forget("station", known);
      continue;
    }
    if (yield* goTo(bot, { ...known.pos, r: 2.5 }, { tries: 1, maxNodes: 2000 })) return known.pos;
  }
  if (!Inv.has(bot, item)) return undefined;
  if (bot.inWater && !(yield* ashore(bot))) return undefined;
  yield* settle(bot);
  let spot;
  for (const p of spotsNear(bot).slice(0, 4)) {
    if (yield* placeBlock(bot, p, item)) {
      spot = p;
      break;
    }
  }
  if (!spot) {
    // boxed in (a tunnel, a pit): dig a nook in the wall beside it for the table
    const f = B.feet(bot);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = { x: f.x + dx, y: f.y, z: f.z + dz };
      if (!D.isFloor(B.idAt(dim, { ...p, y: p.y - 1 }))) continue;
      if ((yield* mineBlock(bot, p, { pathing: true })) && (yield* placeBlock(bot, p, item))) {
        spot = p;
        break;
      }
    }
  }
  if (!spot) return undefined;
  if (bot.home && B.dist(spot, bot.home.pos) < 16) bot.home.stations[D.bare(blockId)] = spot;
  W.remember("station", dim.id, spot, { id: blockId }, 0);
  return spot;
}

/**
 * Tables, furnaces and the like it remembers putting down within `r` blocks, nearest first.
 * @param {any} bot @param {string} blockId @param {number} r
 */
export function knownStations(bot, blockId, r) {
  const here = bot.entity.location;
  return W.recall("station", bot.entity.dimension.id, here).filter((s) => s.id === blockId && B.dist(s.pos, here) <= r);
}

/** Make sure it has the items a recipe needs, by id (groups resolved to what it has). @param {any} bot @param {D.Recipe} rec @param {number} times */
export function missingFor(bot, rec, times) {
  /** @type {Array<[string, number]>} */
  const miss = [];
  for (const [want, k] of Object.entries(rec.needs)) {
    const have = Inv.count(bot, want);
    if (have < k * times) miss.push([want, k * times - have]);
  }
  return miss;
}

/**
 * Craft something `times` times: at a crafting table for big recipes (finding or placing one),
 * in its hands for small ones. Takes the ingredients, gives the result.
 * @param {any} bot @param {D.Recipe} rec @param {number} [times]
 */
export function* craft(bot, rec, times = 1) {
  if (missingFor(bot, rec, times).length) return false;
  let at;
  if (rec.table) {
    at = yield* station(bot, "minecraft:crafting_table");
    if (!at) return false;
    B.lookAt(bot, mid(at), 40, 3);
  }
  B.stop(bot);
  B.setUse(bot, 4);
  yield* wait(8 + Math.min(12, times));
  if (missingFor(bot, rec, times).length) {
    B.setUse(bot, 0);
    return false;
  }
  for (const [want, k] of Object.entries(rec.needs)) Inv.take(bot, want, k * times);
  let total = rec.n * times;
  while (total > 0) {
    const s = new ItemStack(rec.out, 1);
    const n = Math.min(total, s.maxAmount);
    Inv.add(bot, new ItemStack(rec.out, n));
    total -= n;
  }
  try {
    bot.entity.dimension.playSound("random.pop", bot.entity.location, { volume: 0.4, pitch: 1.2 });
  } catch {
    /* ignore */
  }
  B.swing(bot);
  B.setUse(bot, 0);
  bot.stats.crafted++;
  bot.events.push({ kind: "crafted", id: rec.out, n: rec.n * times, at: system.currentTick });
  return true;
}

// ---------------------------------------------------------------- smelting
/** @param {any} bot @param {Vector3} at */
function furnaceContainer(bot, at) {
  try {
    return blockAt(bot, at)?.getComponent("minecraft:inventory")?.container;
  } catch {
    return undefined;
  }
}

/** Is a furnace free for it to use (nothing of someone else's in it)? @param {any} bot @param {Vector3} at @param {string} input */
function furnaceFree(bot, at, input) {
  const c = furnaceContainer(bot, at);
  if (!c) return false;
  if ((bot.smelting ?? []).some((j) => j.pos.x === at.x && j.pos.y === at.y && j.pos.z === at.z)) return true;
  const inside = c.getItem(0);
  return (!inside || inside.typeId === input) && !c.getItem(2);
}
/** Put items and fuel in a furnace. Returns the job to come back for, or undefined. @param {any} bot @param {Vector3} at @param {string} input @param {number} n */
function* loadFurnace(bot, at, input, n) {
  if (B.dist(bot.entity.location, mid(at)) > 4 && !(yield* goTo(bot, { ...at, r: 2.5 }, { tries: 2 }))) return undefined;
  const c = furnaceContainer(bot, at);
  if (!c) return undefined;
  B.stop(bot);
  B.lookAt(bot, mid(at), 30, 3);
  yield* wait(4);
  B.swing(bot);
  // its own, from before
  const out = c.getItem(2);
  if (out) {
    c.setItem(2, undefined);
    Inv.add(bot, out);
  }
  const per = /^minecraft:(lit_)?furnace$/.test(idAt(bot, at)) ? 200 : 100;
  const cur = c.getItem(0);
  if (cur && cur.typeId !== input) return undefined;
  const put = Math.min(n, cur ? cur.maxAmount - cur.amount : new ItemStack(input).maxAmount, Inv.count(bot, input));
  if (put <= 0) return undefined;
  Inv.take(bot, input, put);
  c.setItem(0, new ItemStack(input, put + (cur?.amount ?? 0)));
  if (!fuelUp(bot, c, put, input)) {
    // no fuel: take the items back
    c.setItem(0, cur);
    Inv.add(bot, new ItemStack(input, put));
    return undefined;
  }
  try {
    bot.entity.dimension.playSound("random.chestclosed", mid(at), { volume: 0.3, pitch: 1.4 });
  } catch {
    /* ignore */
  }
  return { dim: bot.entity.dimension.id, pos: at, input, id: D.mc(D.SMELT[D.bare(input)]), n: put, per, ready: system.currentTick + put * per + 20 };
}

/**
 * Smelt items in a real furnace (a smoker for food, a blast furnace for ores, if it has one), or in
 * several side by side for a big batch: it walks up, puts the items and fuel in, gets on with
 * something close by while they cook, and takes the results out. Called away meanwhile, it
 * remembers its furnaces and comes back for them.
 * @param {any} bot @param {string} input @param {number} n
 * @param {{meanwhile?: (at: Vector3, until: number) => Generator<undefined, any>}} [o]
 */
export function* smelt(bot, input, n, o = {}) {
  const kind = D.smelterFor(input);
  const dim = bot.entity.dimension;
  const out = D.mc(D.SMELT[D.bare(input)]);
  const most = furnacesFor(n);
  /** @type {Vector3[]} */
  const at = [];
  for (const id of kind === "furnace" ? ["furnace"] : [kind, "furnace"]) {
    if (at.length) break;
    // those standing about it, then the ones it carries
    for (const p of findBlocks(dim, bot.entity.location, [`minecraft:${id}`, `minecraft:lit_${id}`], 8, 3)) {
      if (at.length < most && furnaceFree(bot, p, input) && (!at.length || B.dist(p, at[0]) < 6)) at.push(p);
    }
    while (at.length < most && Inv.has(bot, "minecraft:" + id)) {
      const p = yield* station(bot, "minecraft:" + id, "minecraft:" + id, true);
      if (!p) break;
      at.push(p);
    }
    if (!at.length) {
      const p = yield* station(bot, "minecraft:" + id);
      if (p && furnaceFree(bot, p, input)) at.push(p);
    }
  }
  if (!at.length) return false;
  bot.smelting ??= [];
  const had = Inv.count(bot, out);
  /** @type {any[]} */
  const jobs = [];
  let left = Math.min(n, Inv.count(bot, input));
  for (let i = 0; i < at.length && left > 0; i++) {
    const job = yield* loadFurnace(bot, at[i], input, Math.ceil(left / (at.length - i)));
    if (!job) continue;
    left -= job.n;
    jobs.push(job);
    bot.smelting.push(job);
  }
  if (!jobs.length) return false;
  yield* tend(bot, jobs, o);
  return Inv.count(bot, out) > had;
}
/** How many furnaces side by side for so many things (two each, four at most). @param {number} n */
export function furnacesFor(n) {
  return Math.max(1, Math.min(4, Math.ceil(n / 2)));
}
/** When will a furnace it loaded be done, going by what's left in it? @param {any} bot @param {any} job */
function doneAt(bot, job) {
  const raw = furnaceContainer(bot, job.pos)?.getItem(0);
  return raw && raw.typeId === job.input ? system.currentTick + raw.amount * (job.per ?? 200) + 20 : system.currentTick;
}

/**
 * See the furnaces it has loaded through: something useful close by while they cook, then it takes
 * the results out, and the furnaces along.
 * @param {any} bot @param {any[]} jobs @param {{meanwhile?: (at: Vector3, until: number) => Generator<undefined, any>}} [o]
 */
export function* tend(bot, jobs, o = {}) {
  for (const j of jobs) j.ready = doneAt(bot, j);
  const home = mid(jobs[0].pos);
  const ready = Math.max(...jobs.map((j) => j.ready));
  const was = bot.doing;
  let work = o.meanwhile?.(home, ready);
  let again = 0;
  try {
    while (system.currentTick < ready + 200) {
      const now = system.currentTick;
      if (now % 10 === 0) {
        let cooking = false;
        for (const j of jobs) {
          const c = furnaceContainer(bot, j.pos);
          const raw = c?.getItem(0);
          if (!raw || raw.typeId !== j.input) continue;
          cooking = true;
          if (now % 100 === 0 && !c.getItem(1) && B.dist(bot.entity.location, mid(j.pos)) < 5) fuelUp(bot, c, raw.amount, j.input);
        }
        if (!cooking) break;
      }
      if (work) {
        if (!work.next().done) {
          yield;
          continue;
        }
        work = undefined;
        again = now + 100;
      } else if (o.meanwhile && now >= again && ready - now > 120) {
        work = o.meanwhile(home, ready);
        continue;
      }
      // nothing to do about it: it waits by the furnace, glancing at it now and then
      bot.now = "waiting for the furnace";
      if (B.dist(bot.entity.location, home) > 4 && !(yield* goTo(bot, { ...jobs[0].pos, r: 2.5 }, { tries: 2 }))) return false;
      if (now % 60 === 0) B.lookAt(bot, home, 20, 2);
      yield;
    }
  } finally {
    work?.return(undefined);
    bot.doing = was;
  }
  for (const j of jobs) yield* takeSmelted(bot, j);
  yield* packUp(bot, jobs.map((j) => j.pos));
}

/**
 * Away from home it takes the furnaces it put down along: knocked down in a moment, where another
 * would be eight stones to dig.
 * @param {any} bot @param {Vector3[]} spots
 */
export function* packUp(bot, spots) {
  const dim = bot.entity.dimension;
  if (!bot.world.build || !Inv.has(bot, (id) => D.toolInfo(id).type === "pickaxe")) return false;
  if (bot.home && bot.home.dim === dim.id && B.dist(spots[0], bot.home.pos) < 32) return false;
  let took = 0;
  for (const at of spots) {
    if (!/^minecraft:(lit_)?furnace$/.test(idAt(bot, at)) || B.dist(bot.entity.location, mid(at)) > 9) continue;
    // (only its own, and with nothing cooking in it)
    const own = W.recall("station", dim.id, at).find((s) => s.id === "minecraft:furnace" && B.dist(s.pos, at) < 0.5);
    const c = furnaceContainer(bot, at);
    if (!own || !c || c.getItem(0) || c.getItem(2) || (bot.smelting ?? []).some((j) => B.dist(j.pos, at) < 0.5)) continue;
    const fuel = c.getItem(1);
    if (fuel) {
      c.setItem(1, undefined);
      Inv.add(bot, fuel);
    }
    if (!(yield* mineBlock(bot, at, {}))) continue;
    W.forget("station", own);
    took++;
  }
  return took > 0;
}

/**
 * Take what a furnace it loaded has made (it walks back to it). Returns how many it got, or -1 if
 * there's no way to it. What's still cooking in it stays, and stays on its mind.
 * @param {any} bot @param {any} job
 */
export function* takeSmelted(bot, job) {
  const at = job.pos;
  bot.now = "going back to its furnace";
  if (B.dist(bot.entity.location, mid(at)) > 4 && !(yield* goTo(bot, { ...at, r: 2.5 }, { tries: 3 }))) return -1;
  bot.smelting = (bot.smelting ?? []).filter((j) => j !== job);
  const c = furnaceContainer(bot, at);
  if (!c) return 0;
  B.lookAt(bot, mid(at), 20, 3);
  yield* wait(4);
  B.swing(bot);
  let n = 0;
  const res = c.getItem(2);
  if (res) {
    c.setItem(2, undefined);
    n = res.amount;
    Inv.add(bot, res);
    B.addXp(bot, Math.max(1, Math.round(n * (/ingot/.test(res.typeId) ? 0.7 : 0.35))));
  }
  // (and what hasn't cooked, if it isn't going to wait for it)
  const raw = c.getItem(0);
  if (raw && !c.getItem(1) && !/lit_/.test(idAt(bot, at))) {
    c.setItem(0, undefined);
    Inv.add(bot, raw);
  } else if (raw) {
    job.n = raw.amount;
    job.ready = doneAt(bot, job);
    bot.smelting.push(job);
  }
  return n;
}

/**
 * Fuel a furnace for so many things, with the cheapest fuel it has (for charcoal, that's wood).
 * (A smoker or blast furnace burns twice as fast, and its fuel with it.)
 * @param {any} bot @param {any} c @param {number} n @param {string} input
 */
function fuelUp(bot, c, n, input) {
  const have = c.getItem(1);
  const ticks = n * 200 - (have ? D.fuelTicks(have.typeId) * have.amount : 0);
  if (ticks <= 0) return true;
  const coal = ["minecraft:coal", "minecraft:charcoal"];
  const wood = ["planks", "log", "minecraft:stick"];
  const order = [...(/_log$/.test(input) ? [...wood, ...coal] : [...coal, ...wood]), "minecraft:coal_block", "minecraft:blaze_rod", "minecraft:lava_bucket"];
  const ids = order.flatMap((f) => Inv.idsOf(bot, f)).filter((id) => D.fuelTicks(id) > 0 && (!have || have.typeId === id));
  // (one there's enough of, if it can: the fire goes out while it's away otherwise)
  const id = ids.find((i) => D.fuelTicks(i) * Inv.count(bot, i) >= ticks) ?? ids[0];
  if (!id) return !!have;
  const k = Math.min(Math.ceil(ticks / D.fuelTicks(id)), Inv.count(bot, id), new ItemStack(id).maxAmount - (have?.amount ?? 0));
  if (k <= 0) return !!have;
  Inv.take(bot, id, k);
  c.setItem(1, new ItemStack(id, k + (have?.amount ?? 0)));
  return true;
}

// ---------------------------------------------------------------- chests
/** @param {any} bot @param {Vector3} at */
function chestContainer(bot, at) {
  try {
    return blockAt(bot, at)?.getComponent("minecraft:inventory")?.container;
  } catch {
    return undefined;
  }
}
/** Walk up to a chest and open it (its lid sound). @param {any} bot @param {Vector3} at */
function* openChest(bot, at) {
  if (B.dist(bot.entity.location, mid(at)) > 4) {
    const ok = yield* goTo(bot, { ...B.blockPos(at), r: 2.5 }, { tries: 3 });
    if (!ok) return undefined;
  }
  B.stop(bot);
  B.lookAt(bot, mid(at), 60, 3);
  yield* wait(6);
  B.swing(bot);
  const c = chestContainer(bot, at);
  if (!c) return undefined;
  try {
    bot.entity.dimension.playSound(/barrel/.test(idAt(bot, at)) ? "block.barrel.open" : "random.chestopen", mid(at), { volume: 0.5, pitch: 1 });
  } catch {
    /* ignore */
  }
  yield* wait(4);
  return c;
}
/** @param {any} bot @param {Vector3} at */
function closeChest(bot, at) {
  try {
    bot.entity.dimension.playSound(/barrel/.test(idAt(bot, at)) ? "block.barrel.close" : "random.chestclosed", mid(at), { volume: 0.5, pitch: 1 });
  } catch {
    /* ignore */
  }
}
/**
 * Put things in a chest: everything `keep` says it doesn't need on it. Returns how many stacks.
 * @param {any} bot @param {Vector3} at @param {(id: string, amount: number) => boolean} keep
 */
export function* deposit(bot, at, keep) {
  const c = yield* openChest(bot, at);
  if (!c) return 0;
  let n = 0;
  const inv = Inv.container(bot);
  if (inv) {
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (!it || keep(it.typeId, it.amount)) continue;
      const left = c.addItem(it);
      inv.setItem(i, left);
      if (!left || left.amount < it.amount) n++;
      if (n % 3 === 0) yield;
    }
  }
  yield* wait(4);
  closeChest(bot, at);
  return n;
}
/** The kinds of things in a chest. @param {any} bot @param {Vector3} at @returns {string[]} */
export function inside(bot, at) {
  const c = furnaceContainer(bot, at);
  const ids = new Set();
  for (let i = 0; i < (c?.size ?? 0); i++) {
    const it = c.getItem(i);
    if (it) ids.add(it.typeId);
  }
  return [...ids];
}
/**
 * Take things out of a chest: up to `n` of what it wants. Returns how many it took.
 * @param {any} bot @param {Vector3} at @param {string | ((id: string) => boolean)} want @param {number} n
 */
export function* withdraw(bot, at, want, n) {
  const c = yield* openChest(bot, at);
  if (!c) return 0;
  let got = 0;
  for (let i = 0; i < c.size && got < n; i++) {
    const it = c.getItem(i);
    if (!it || !Inv.matches(it.typeId, want)) continue;
    const k = Math.min(it.amount, n - got);
    const take = it.clone ? it.clone() : new ItemStack(it.typeId, k);
    take.amount = k;
    if (!Inv.add(bot, take)) break;
    if (k >= it.amount) c.setItem(i, undefined);
    else {
      it.amount -= k;
      c.setItem(i, it);
    }
    got += k;
  }
  yield* wait(4);
  closeChest(bot, at);
  return got;
}
/** Take everything useful out of a chest it found. @param {any} bot @param {Vector3} at */
export function* lootChest(bot, at) {
  const c = yield* openChest(bot, at);
  if (!c) return 0;
  let got = 0;
  for (let i = 0; i < c.size; i++) {
    const it = c.getItem(i);
    if (!it) continue;
    if (Inv.freeSlots(bot) === 0) break;
    c.setItem(i, undefined);
    Inv.add(bot, it);
    got += it.amount;
    bot.events.push({ kind: "looted", id: it.typeId, n: it.amount, at: system.currentTick });
    yield;
  }
  yield* wait(4);
  closeChest(bot, at);
  return got;
}

// ---------------------------------------------------------------- eating, drinking, sleeping
/**
 * Eat something (1.6 seconds, munching, as a player eats).
 * @param {any} bot @param {string} id
 */
export function* eat(bot, id) {
  if (!Inv.hold(bot, id)) return false;
  B.stop(bot);
  B.setUse(bot, 1);
  const dim = bot.entity.dimension;
  for (let t = 0; t < 32; t++) {
    if (t % 4 === 0) {
      try {
        dim.playSound("random.eat", bot.entity.location, { volume: 0.5, pitch: 0.8 + Math.random() * 0.4 });
      } catch {
        /* ignore */
      }
    }
    yield;
  }
  B.setUse(bot, 0);
  if (Inv.take(bot, id, 1) < 1) return false;
  B.nourish(bot, id);
  if (/stew|soup/.test(id)) Inv.add(bot, new ItemStack("minecraft:bowl", 1));
  try {
    dim.playSound("random.burp", bot.entity.location, { volume: 0.5, pitch: 1 });
  } catch {
    /* ignore */
  }
  bot.stats.ate++;
  return true;
}

/**
 * Sleep in a bed until morning (it can't skip the night as players can, but it rests, and the
 * bed is where it comes back if it dies).
 * @param {any} bot @param {Vector3} bedPos
 */
export function* sleep(bot, bedPos, ticks = 12000) {
  const ok = yield* goTo(bot, { ...B.blockPos(bedPos), r: 2 }, { tries: 3 });
  if (!ok) return false;
  const e = bot.entity;
  B.stop(bot);
  bot.spawn = { dim: e.dimension.id, pos: { x: bedPos.x, y: bedPos.y, z: bedPos.z } };
  try {
    e.teleport({ x: Math.floor(bedPos.x) + 0.5, y: Math.floor(bedPos.y) + 0.56, z: Math.floor(bedPos.z) + 0.5 }, { keepVelocity: false });
  } catch {
    return false;
  }
  B.setPose(bot, 3);
  bot.events.push({ kind: "sleep", at: system.currentTick });
  for (let t = 0; t < ticks; t++) {
    const time = world.getTimeOfDay();
    if (time < 12500 || time > 23400) break;
    if (bot.hurtAt && system.currentTick - bot.hurtAt < 5) break;
    if (!idAt(bot, bedPos).includes("bed")) break;
    yield;
  }
  B.setPose(bot, 0);
  try {
    e.teleport({ x: Math.floor(bedPos.x) + 0.5, y: Math.floor(bedPos.y) + 1, z: Math.floor(bedPos.z) + 0.5 });
  } catch {
    /* ignore */
  }
  return true;
}

/**
 * Toss away what it doesn't want (a little at a time, as players drop items with Q).
 * @param {any} bot @param {Array<[string, number]>} [keep] items and how many of each to keep
 */
export function* tossJunk(bot, keep = Inv.JUNK) {
  let n = 0;
  for (const [id, k] of keep) {
    const have = Inv.count(bot, id);
    if (have <= k) continue;
    B.stop(bot);
    const yaw = bot.yaw + (Math.random() - 0.5) * 60;
    B.lookAt(bot, { ...B.eye(bot), x: B.eye(bot).x + B.forward(yaw).x * 3, y: B.eye(bot).y - 0.5, z: B.eye(bot).z + B.forward(yaw).z * 3 }, 20, 2);
    yield* wait(4);
    n += Inv.toss(bot, id, have - k);
    B.swing(bot);
    yield* wait(6);
  }
  return n;
}
