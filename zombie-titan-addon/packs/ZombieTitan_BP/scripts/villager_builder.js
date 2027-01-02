// The builders. They look the land over, settle what's needed next (the barracks, a house for whoever has no bed, the wall
// and its gates, an iron guardian, lamps, or mending what's been broken), and then build it, one block at a time, out of
// what's in the village's store; when there's no wood left they go and fell a tree. What a player's built they leave alone.
import { system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as D from "./bot_data.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import { tableOf } from "./villager_growth.js";
import * as H from "./villager_hands.js";
import * as Land from "./villager_land.js";
import * as Life from "./villager_life.js";
import * as L from "./villager_lines.js";
import * as M from "./villager_mind.js";
import * as P from "./villager_plans.js";
import { settings } from "./villager_settings.js";
import * as S from "./villager_speech.js";
import * as Vil from "./villager_village.js";
import { often } from "./villagers.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("./villager_plans.js").Step} Step */
/** @typedef {{steps: Step[], at: Vector3, done?: boolean, by?: any, until?: number, wait?: number, fails?: number}} Unit what's done from one place */
/** @typedef {{units: Unit[], from: number, total: number, laid: number, rounds: number, steps: Step[], box: {x0: number, x1: number, z0: number, z1: number}}} Site */

const { rand, pick, want } = M;
const { SPEED } = Body;
const J = V.JOB;
const AIR = "minecraft:air";
const flat = B.flat;
/** More houses of theirs than this, and there are enough. */
const HOUSES = 9;
/** The time a block takes. */
const pace = () => (settings().fast ? 3 : 10 + rand(5));
export const palette = (/** @type {any} */ vil) => V.PALETTES[vil.biome] ?? V.PALETTES[0];

// ---------------------------------------------------------------- how things stand with a block
/** "done", "do", "leave" (something else is there now), or "blind" (can't be seen from here). @param {Dimension} dim @param {Step} s */
export function stands(dim, s) {
  const b = B.blockAt(dim, s);
  if (!b) return "blind";
  const id = b.typeId;
  if (!s.id) return id === AIR || /water/.test(id) ? "done" : natural(id) && !Vil.theirs(dim, s) ? "do" : "leave";
  if (id === s.id) return "done";
  if (id === AIR || /water/.test(id) || V.litter(id)) {
    if (s.soft && !D.isFloor(B.idAt(dim, { ...s, y: s.y - 1 })) && B.idAt(dim, { ...s, y: s.y - 1 }) !== "minecraft:hay_block" && !/fence/.test(B.idAt(dim, { ...s, y: s.y - 1 }))) return "leave";
    return "do";
  }
  if (s.soft || Vil.theirs(dim, s)) return "leave";
  return natural(id) || id === palette0.path ? "do" : "leave";
}
const palette0 = { path: "minecraft:grass_path" };
/** Ground, trees and what grows: what may be taken away where something's to stand. @param {string} id */
const natural = (id) => V.ground(id) || V.litter(id) || /leaves|_log$|vine|mushroom|snow/.test(id);

/** Blocks laid from one place, a few together. @param {Step[]} steps @param {number} [most] @returns {Unit[]} */
export function pieces(steps, most = 6) {
  /** @type {Unit[]} */
  const out = [];
  /** @type {Unit | undefined} */
  let u;
  for (const s of steps) {
    if (!u || u.steps.length >= most || Math.abs(u.at.x - s.x) > 2 || Math.abs(u.at.z - s.z) > 2 || !!u.steps[0]?.inner !== !!s.inner) out.push((u = { steps: [], at: { x: s.x, y: s.y, z: s.z } }));
    u.steps.push(s);
  }
  return out;
}
/** The place made ready: what grows there cleared away, the ground levelled, stone under what would hang in the air. @param {Dimension} dim @param {{x: number, y: number, z: number, r: number}} at @param {{x0: number, x1: number, z0: number, z1: number, tall: number}} o in the plan's own measures @param {string} base @param {Step[]} [plan] what's to stand there: whatever does already, stays @returns {Generator<number, Step[]>} */
export function* ready(dim, at, o, base, plan = []) {
  const kept = new Set();
  /** @type {Step[]} */
  const clear = [];
  /** @type {Step[]} */
  const fill = [];
  let n = 0;
  for (const s of plan) {
    for (const q of [s, s.and]) if (q?.id && B.idAt(dim, q) === q.id) kept.add(B.key(q));
    if (++n % 80 === 0) yield 1;
  }
  for (let y = o.tall; y >= 1; y--) for (let z = o.z0 - 1; z <= o.z1 + 1; z++) for (let x = o.x0 - 1; x <= o.x1 + 1; x++) {
    const [dx, dz] = Land.turn(at.r, x, z);
    const p = { x: at.x + dx, y: at.y + y, z: at.z + dz };
    const id = B.idAt(dim, p);
    if (id && id !== AIR && natural(id) && !kept.has(B.key(p))) clear.push(p);
    if (++n % 80 === 0) yield 1;
  }
  for (let z = o.z0; z <= o.z1; z++) for (let x = o.x0; x <= o.x1; x++) {
    const [dx, dz] = Land.turn(at.r, x, z);
    for (let y = -4; y < 0; y++) {
      const p = { x: at.x + dx, y: at.y + y, z: at.z + dz };
      const id = B.idAt(dim, p);
      if (id && (id === AIR || /water/.test(id) || V.litter(id))) fill.push({ ...p, id: base });
    }
    if (++n % 20 === 0) yield 1;
  }
  return [...clear, ...fill];
}

// ---------------------------------------------------------------- what's to be built next
/** How many iron guardians there are in a village. @param {any} vil */
function guardians(vil) {
  try {
    const mid = Vil.middle(vil);
    return world.getDimension(vil.dim).getEntities({ type: V.GOLEM, location: mid, maxDistance: vil.r + 24 }).length;
  } catch {
    return 9;
  }
}
/** How many it should have. @param {any} vil */
const guardiansWanted = (vil) => Math.min(3, 1 + Math.floor(Vil.folkOf(vil).length / 12) + (vil.wall?.done ? 1 : 0));
/** A golem's iron. */
const IRON = 8;
/** Places kept free: the houses there are, what's being built, and the mine. @param {any} vil */
export const free = (vil) => vil.houses.concat([vil.work, vil.mine].filter((w) => w && P.KINDS[w.kind]).map((w) => Land.boxOf(w, P.KINDS[w.kind].w, P.KINDS[w.kind].d)))
  .map((/** @type {any} */ h) => ({ x0: h.x0 - 2, x1: h.x1 + 2, z0: h.z0 - 2, z1: h.z1 + 2 }));

/** Something to build, most needed first; kept in vil.work. True if there's something. @param {any} vil @param {Land.Land} l @returns {Generator<number, boolean>} */
function* settle(vil, l) {
  const now = system.currentTick;
  const people = Vil.folkOf(vil).filter((v) => v.job !== J.guard);
  const built = (/** @type {string} */ k) => vil.houses.filter((/** @type {any} */ h) => h.kind === k).length;
  const beds = vil.beds.filter((/** @type {number[]} */ s) => !Life.barracksBed(vil, s)).length;
  const homes = built("cottage") + built("house");
  const not = (vil.not ??= {});
  const open = (/** @type {string} */ k) => (not[k] ?? 0) <= now;
  /** @type {string[]} */
  const list = [];
  if (vil.broken?.length) list.push("mend");
  if (!built("barracks")) list.push("barracks");
  if (beds < people.length && homes < HOUSES) list.push("house");
  if (!vil.wall) list.push("wall");
  if (guardians(vil) < guardiansWanted(vil) && vil.store.iron >= IRON) list.push("golem");
  if ((vil.lamps ?? []).length < 12) list.push("lamps");
  if (beds < people.length + 2 && homes < HOUSES && people.length < 26) list.push("house");
  for (const k of list) {
    if (!open(k)) continue;
    const w = yield* decideOn(vil, l, k);
    if (w) {
      vil.work = { done: 0, total: 0, ...w };
      vil.site = undefined;
      Vil.changed(vil);
      return true;
    }
    not[k] = system.currentTick + (k === "golem" ? 1200 : 6000);
  }
  return false;
}
/** @param {any} vil @param {Land.Land} l @param {string} k @returns {Generator<number, any>} */
function* decideOn(vil, l, k) {
  if (k === "barracks" || k === "house") {
    // (the big one where there's room for it)
    for (const kind of k === "barracks" ? ["barracks"] : Math.random() < 0.5 ? ["house", "cottage"] : ["cottage", "house"]) {
      const q = P.KINDS[kind];
      for (const far of [30, 60]) {
        const at = yield* Land.plot(vil, l, q.w, q.d, q.door, { far, free: free(vil) });
        if (at) return { kind, name: kind === "barracks" ? q.name : pick(kind === "house" ? ["a family house", "a big house", "a house by the path"] : ["a cottage", "a little house", "a new cottage"]), ...at };
      }
    }
    return undefined;
  }
  if (k === "wall") {
    const w = yield* Land.course(vil, l);
    if (!w) return undefined;
    vil.wall = w;
    return { kind: "wall", name: "the village wall" };
  }
  if (k === "golem") {
    const at = pedestal(vil);
    return at && { kind: "golem", name: "an iron guardian", ...at };
  }
  if (k === "lamps") {
    const at = Land.dark(vil, l, Math.min(6, 12 - (vil.lamps ?? []).length));
    return at.length ? { kind: "lamps", name: "lamps for the paths", at: at.map((p) => [p.x, p.y, p.z]) } : undefined;
  }
  if (k === "mend") {
    const what = vil.broken.shift();
    return { kind: "mend", name: what === "wall" ? "the hole in the wall" : `the damage to ${vil.houses[what]?.name ?? "a house"}`, what };
  }
  return undefined;
}
/** A level spot near the village's middle where a guardian could be put together. @param {any} vil @returns {Vector3 | undefined} */
function pedestal(vil) {
  const dim = world.getDimension(vil.dim);
  const mid = Vil.middle(vil);
  for (let k = 0; k < 40; k++) {
    const a = Math.random() * 6.283;
    const r = 5 + Math.random() * 11;
    const x = Math.floor(mid.x + Math.sin(a) * r);
    const z = Math.floor(mid.z + Math.cos(a) * r);
    const y = U.groundY(dim, x, z, mid.y + 6, 14);
    if (y === undefined) continue;
    let ok = V.ground(B.idAt(dim, { x, y: y - 1, z })) || B.idAt(dim, { x, y: y - 1, z }) === palette(vil).path;
    for (let dx = -2; dx <= 2 && ok; dx++) for (let dy = 0; dy < 4 && ok; dy++) for (const dz of [-1, 0, 1]) if (!D.isPassable(B.idAt(dim, { x: x + dx, y: y + dy, z: z + dz }))) ok = false;
    if (ok) return { x, y, z };
  }
  return undefined;
}

// ---------------------------------------------------------------- a site, as the builders share it
/** What there's to do for what's being built: made up again from the plan whenever the world's opened. @param {any} vil @returns {Generator<number, Site | undefined>} */
function* open(vil) {
  const w = vil.work;
  if (!w) return undefined;
  if (vil.site?.of === w) return vil.site;
  const dim = world.getDimension(vil.dim);
  const p = palette(vil);
  /** @type {Unit[]} */
  let units = [];
  let box = { x0: w.x ?? 0, x1: w.x ?? 0, z0: w.z ?? 0, z1: w.z ?? 0 };
  if (P.KINDS[w.kind]) {
    const q = P.KINDS[w.kind];
    box = Land.boxOf(w, q.w, q.d, 1);
    const all = P.stand(w, p);
    const first = yield* ready(dim, w, { x0: 0, x1: q.w - 1, z0: 0, z1: q.d - 1, tall: q.tall }, p.base, all);
    const l = Land.land(vil);
    const step = P.doorstep(w);
    const way = l ? Land.lane(l, step.x, step.z) : [];
    const last = way.concat(way.some((s) => s.x === step.x && s.z === step.z) ? [] : [step]).map((s) => ({ x: s.x, y: s.y, z: s.z, id: p.path }));
    units = [...pieces(first, 8), ...pieces(all), ...pieces(last, 4)];
  } else if (w.kind === "wall") {
    box = { x0: vil.wall.x0 - 3, x1: vil.wall.x1 + 3, z0: vil.wall.z0 - 3, z1: vil.wall.z1 + 3 };
    const all = P.rampart(vil, p);
    /** @type {Step[]} */
    let first = [];
    for (const [g, m] of /** @type {Array<[any, number]>} */ ([[P.gates(vil).main, 3], [P.gates(vil).back, 1]])) first = first.concat(yield* ready(dim, { x: g.at.x, y: g.at.y - 1, z: g.at.z, r: (m === 3 ? vil.wall.main : vil.wall.back)[0] }, { x0: -m, x1: m, z0: -2, z1: 2, tall: 7 }, p.base, all.flat()));
    units = [...pieces(first, 8), ...all.map((steps) => ({ steps, at: { x: steps[0].x, y: steps[0].y, z: steps[0].z } }))];
  } else if (w.kind === "lamps") units = w.at.map((/** @type {number[]} */ s) => ({ steps: P.lamp(Vil.at(s), p), at: Vil.at(s) }));
  else if (w.kind === "mend") {
    const steps = structure(vil, w.what);
    /** @type {Step[]} */
    const gone = [];
    for (let i = 0; i < steps.length; i++) {
      if (stands(dim, steps[i]) === "do" && !steps[i].soft) gone.push(steps[i]);
      if (i % 60 === 59) yield 1;
    }
    units = pieces(gone);
  } else if (w.kind === "golem") units = [{ steps: guardian(w), at: { x: w.x, y: w.y, z: w.z } }];
  const total = units.reduce((n, u) => n + u.steps.length, 0);
  let laid = 0;
  // (begun before the world was closed: they go on where they were)
  if (w.done) {
    let n = 0;
    for (const u of units) {
      if (u.steps.every((s) => stands(dim, s) === "done")) {
        u.done = true;
        laid += u.steps.length;
      }
      if (++n % 20 === 0) yield 1;
    }
  }
  w.total = total;
  w.done = laid;
  vil.site = { of: w, units, from: 0, total, laid, rounds: 0, steps: units.flatMap((u) => u.steps), box };
  return vil.site;
}
/** All the blocks of something that's been built. @param {any} vil @param {number | string} what "wall", or which house @returns {Step[]} */
function structure(vil, what) {
  const p = palette(vil);
  if (what === "wall") return vil.wall ? P.rampart(vil, p).flat() : [];
  const h = vil.houses[what];
  // (what's taken out of a house isn't put back: somebody may want it more)
  return h && P.KINDS[h.kind] ? P.stand(h, p).filter((s) => s.id && !/chest|bookshelf|lantern|pressure_plate/.test(s.id)) : [];
}
/** @param {{x: number, y: number, z: number}} w @returns {Step[]} */
const guardian = (w) => [[0, 0], [0, 1], [-1, 1], [1, 1]].map(([x, y]) => /** @type {Step} */ ({ x: w.x + x, y: w.y + y, z: w.z, id: "minecraft:iron_block" })).concat([{ x: w.x, y: w.y + 2, z: w.z, id: "minecraft:carved_pumpkin", states: { "minecraft:cardinal_direction": "south" } }]);

/** The next piece for somebody: the first that nobody's at, or one near it that's handier. @param {any} v @param {any} site @returns {Unit | undefined} */
export function next(v, site) {
  const now = system.currentTick;
  const l = v.entity.location;
  // (a house goes up row by row; along a wall each goes on where it is)
  const many = site.of.kind === "wall" ? 40 : 5;
  let best;
  let least = Infinity;
  for (let i = site.from, n = 0; i < site.units.length && n < many; i++) {
    const u = site.units[i];
    if (u.done) {
      if (i === site.from) site.from++;
      continue;
    }
    if ((u.by && u.by !== v && u.until > now && Vil.here(u.by)) || (u.wait ?? 0) > now) continue;
    const d = B.dist(u.at, l) + n * (many > 5 ? 0.25 : 2);
    n++;
    if (d < least) {
      least = d;
      best = u;
    }
  }
  if (best) {
    best.by = v;
    best.until = now + 400;
  }
  return best;
}

// ---------------------------------------------------------------- what it's built of
/** What a block takes out of the store: [what, how much]. @param {string} id @returns {[string, number] | undefined} */
function takes(id) {
  if (/glass/.test(id)) return ["glass", 0.25];
  if (/:bed$/.test(id)) return ["wool", 0.5];
  if (/iron_block/.test(id)) return ["iron", IRON / 4];
  if (/torch/.test(id)) return ["coal", 0.1];
  if (/hay|pumpkin|grass_path|lantern|iron_bars/.test(id)) return undefined;
  if (/log$|planks|^minecraft:(oak|spruce|birch|jungle|acacia|dark_oak)_(stairs|slab)|fence|door|chest|bookshelf|pressure|recruiting/.test(id)) return ["wood", 0.2];
  return ["stone", 0.2];
}
/** They're out of something: a tree's felled for wood, and the rest's made ready at the table. @param {any} v @param {string} what @returns {Generator<number | undefined, boolean>} */
function* fetch(v, what) {
  if (what === "wood" && (yield* fell(v))) return true;
  const s = tableOf(v);
  if (s) yield* Body.goBeside(v, Vil.at(s), { tries: 1 });
  Body.hold(v, what === "wood" ? "minecraft:iron_axe" : "minecraft:iron_pickaxe");
  Body.setAct(v, "hammer");
  for (let k = 0; k < (settings().fast ? 4 : 12); k++) {
    Body.swing(v);
    U.sound(v.entity.dimension, what === "wood" ? "use.wood" : "hit.stone", v.entity.location, 0.7, 0.9);
    yield 16;
  }
  Body.setAct(v, "none");
  Vil.put(v.vil, what, { wood: 24, stone: 40, glass: 8, wool: 4, coal: 6 }[what] ?? 4);
  return true;
}
/** Fell a tree and plant another. @param {any} v @returns {Generator<number | undefined, boolean>} */
export function* fell(v) {
  const vil = v.vil;
  const dim = v.entity.dimension;
  const l = Land.land(vil);
  if (!l) return false;
  const at = v.entity.location;
  const t = Vil.nearish(Land.trees(vil, l).filter((p) => !Vil.taken(vil, "tree" + B.key(p), v) && !v.noTrees?.has(B.key(p)) && flat(p, at) < 70), (p) => flat(p, at), 4);
  if (!t) return false;
  Vil.claim(vil, "tree" + B.key(t), v, 1600);
  Body.hold(v, "minecraft:iron_axe");
  const base = B.idAt(dim, t);
  if (!/_log$/.test(base) || Vil.theirs(dim, t) || !(yield* Body.goBeside(v, t, { tries: 2 }))) {
    (v.noTrees ??= new Set()).add(B.key(t));
    return false;
  }
  // the trunk from the bottom up, and the boughs that hang on it
  const todo = [t];
  const seen = new Set([B.key(t)]);
  let n = 0;
  while (todo.length && n < 60) {
    const p = /** @type {Vector3} */ (todo.shift());
    if (!/_log$/.test(B.idAt(dim, p)) || Vil.theirs(dim, p)) continue;
    const got = yield* H.smash(v, p, n < 2 ? (settings().fast ? 7 : 28) : settings().fast ? 1 : 10);
    if (!got) break;
    n++;
    for (let dy = 0; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const q = { x: p.x + dx, y: p.y + dy, z: p.z + dz };
      const k = B.key(q);
      if (seen.has(k) || Math.abs(q.x - t.x) > 4 || Math.abs(q.z - t.z) > 4) continue;
      seen.add(k);
      if (/_log$/.test(B.idAt(dim, q))) todo.push(q);
    }
  }
  const i = Land.index(l, t.x, t.z);
  if (i >= 0) l.trunk[i] = -999;
  Vil.put(vil, "wood", n * 4);
  H.gather(v, t, /_log$|sapling|stick|apple/, 4);
  M.feel(v, "pride", 0.1, "that's a good bit of timber");
  // and another in its place
  if (/grass_block|dirt|podzol/.test(B.idAt(dim, { ...t, y: t.y - 1 })) && B.idAt(dim, t) === AIR) {
    const young = /oak_log$|birch|spruce|jungle|acacia/.test(base) ? base.replace("_log", "_sapling").replace("stripped_", "") : V.SAPLINGS[vil.biome];
    Body.hold(v, young);
    yield 12;
    H.lay(v, t, { id: young });
    yield 10;
  }
  return n > 0;
}

// ---------------------------------------------------------------- laying it
/** Is somebody standing where a block's to go? @param {any} v @param {Step} s @returns {Entity[]} */
function inWay(v, s) {
  const mid = H.mid(s);
  try {
    return v.entity.dimension.getEntities({ location: mid, maxDistance: 2.2, excludeTypes: ["minecraft:item", "minecraft:xp_orb", "minecraft:arrow"] }).filter((/** @type {Entity} */ e) => {
      const l = e.location;
      return Math.abs(l.x - mid.x) < 0.84 && Math.abs(l.z - mid.z) < 0.84 && l.y < s.y + 0.95 && l.y + 1.9 > s.y;
    });
  } catch {
    return [];
  }
}
/** Out of the way, whoever's there. True if the place is clear. @param {any} v @param {Step} s @returns {Generator<number | undefined, boolean>} */
function* clearOf(v, s) {
  for (let t = 0; t < 4; t++) {
    const who = inWay(v, s);
    if (!who.length) return true;
    const mid = H.mid(s);
    for (const e of who) {
      if (e.id === v.id) {
        const q = [1.6, 2.4].flatMap((r) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: Math.floor(mid.x + Math.sin(k * 0.785) * r), y: 0, z: Math.floor(mid.z + Math.cos(k * 0.785) * r) })))
          .map((p) => ({ ...p, y: Math.round(v.entity.location.y) })).find((p) => Body.roomAt(v.entity.dimension, p));
        if (q) for (let k = 0; k < 14 && flat(v.entity.location, { x: q.x + 0.5, z: q.z + 0.5 }) > 0.4; k++) {
          Body.moveTo(v, { x: q.x + 0.5, y: q.y, z: q.z + 0.5 }, { speed: SPEED.walk, tol: 0.2 });
          yield 1;
        }
        Body.stop(v);
      } else if (e.typeId !== "minecraft:player") {
        const l = e.location;
        const d = Math.max(0.1, Math.hypot(l.x - mid.x, l.z - mid.z));
        try {
          e.applyImpulse({ x: ((l.x - mid.x) / d) * 0.25, y: 0.1, z: ((l.z - mid.z) / d) * 0.25 });
        } catch {
          /* it stays */
        }
      }
    }
    yield 8;
  }
  return false;
}
/** In its hand while it lays something. @param {any} v @param {Step} s */
function inHand(v, s) {
  const id = s.id;
  const as = !id ? "minecraft:iron_shovel" : /grass_path/.test(id) ? "minecraft:iron_shovel" : id;
  Body.hold(v, as);
}
const eyeTo = (/** @type {any} */ v, /** @type {Vector3} */ p) => {
  const l = v.entity.location;
  return Math.hypot(p.x + 0.5 - l.x, p.y + 0.5 - l.y - Body.EYE, p.z + 0.5 - l.z);
};
/** One piece of it, block by block. How many it laid. @param {any} v @param {any} site @param {Unit} u @returns {Generator<number | undefined, number>} */
export function* piece(v, site, u) {
  const vil = v.vil;
  const dim = v.entity.dimension;
  const now = system.currentTick;
  const first = u.steps.find((s) => stands(dim, s) === "do");
  if (!first) {
    if (u.steps.some((s) => stands(dim, s) === "blind")) {
      u.wait = now + 600;
      return 0;
    }
    u.done = true;
    return 0;
  }
  const far = first.inner ? 2.4 : 5.2;
  if (eyeTo(v, first) > far || inWay(v, first).some((e) => e.id === v.id)) {
    const goal = first.inner ? { x: first.x, y: site.of.y + 1, z: first.z, r: 1.5 } : { x: first.x, z: first.z, r: 2.6 };
    yield* Body.goTo(v, goal, { tries: 1, near: true, speed: SPEED.walk, nodes: 1800, until: () => !first.inner && eyeTo(v, first) < 4.4 && flat(v.entity.location, H.mid(first)) > 1.4 });
  }
  // (out of its reach from where it can get to: it tries again from elsewhere, and in the end throws it up)
  if (eyeTo(v, first) > (first.inner ? 4.5 : 8)) {
    u.fails = (u.fails ?? 0) + 1;
    if (u.fails < 3 || eyeTo(v, first) > 22) {
      u.wait = now + 160;
      if (u.fails > 8) u.done = true;
      return 0;
    }
  }
  let n = 0;
  for (const s of u.steps) {
    if (stands(dim, s) !== "do") continue;
    inHand(v, s);
    if (!s.id) {
      const id = B.idAt(dim, s);
      Body.swing(v);
      Body.lookAt(v, H.mid(s), 14, 2);
      if (H.gone(dim, s, 0.5) && V.ground(id)) Vil.put(vil, "stone", 0.2);
      n++;
      yield V.litter(id) ? 2 : Math.ceil(pace() / 2);
      continue;
    }
    const cost = takes(s.id);
    if (cost && !Vil.take(vil, cost[0], cost[1])) {
      // (and back to it with what was missing)
      yield* fetch(v, cost[0]);
      return Math.max(1, n);
    }
    if (D.isFloor(s.id) && !(yield* clearOf(v, s))) {
      u.fails = (u.fails ?? 0) + 1;
      u.wait = system.currentTick + 60;
      return n;
    }
    if (!H.lay(v, s, /** @type {any} */ (s))) continue;
    if (s.and) H.lay(v, s.and, s.and);
    n++;
    site.laid++;
    site.of.done = Math.min(site.of.total, site.laid);
    yield pace();
  }
  u.done = true;
  u.by = undefined;
  return n;
}

/** It stands. @param {any} v @param {any} site */
function finish(v, site) {
  const vil = v.vil;
  const w = vil.work;
  const dim = v.entity.dimension;
  // anything left out (somebody was in the way, or something's fallen off)?
  const left = site.steps.filter((/** @type {Step} */ s) => stands(dim, s) === "do");
  if (left.length && w.kind !== "golem" && site.rounds < 3) {
    site.rounds++;
    site.units = pieces(left);
    site.from = 0;
    return false;
  }
  vil.work = undefined;
  vil.site = undefined;
  const day = world.getDay();
  const b = site.box;
  const at = { x: w.x ?? vil.x, y: w.y ?? vil.y, z: w.z ?? vil.z };
  const names = [...new Set([v, ...(Vil.folkOf(vil).filter((x) => x.job === J.builder))])].map((x) => x.mind.n);
  const by = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  let line = "houseDone";
  if (P.KINDS[w.kind]) {
    const q = P.KINDS[w.kind];
    const box = Land.boxOf(w, q.w, q.d);
    vil.houses.push({ kind: w.kind, name: w.name, x: w.x, y: w.y, z: w.z, r: w.r, ...box, done: true, day });
    for (const s of P.bedsOf(w, palette(vil))) if (B.idAt(dim, Vil.at(s)) === "minecraft:bed" && !vil.beds.some((/** @type {number[]} */ o) => o.join() === s.join())) vil.beds.push(s);
    const board = site.steps.find((/** @type {Step} */ s) => s.id === V.BOARD);
    if (board && B.idAt(dim, board) === V.BOARD) vil.sites.push([board.x, board.y, board.z, J.guard]);
    Vil.chronicle(vil, `${by} finished ${w.name}.`);
  } else if (w.kind === "wall") {
    vil.wall.done = true;
    line = "wallDone";
    Vil.chronicle(vil, `${by} finished the wall, all the way round.`);
  } else if (w.kind === "golem") {
    line = "golemDone";
    Vil.chronicle(vil, `${by} put an iron guardian together.`);
  } else if (w.kind === "lamps") {
    const lit = (/** @type {number[]} */ s) => B.idAt(dim, { x: s[0], y: s[1] + 3, z: s[2] }) === "minecraft:lantern";
    vil.lamps = (vil.lamps ?? []).concat(w.at.filter(lit));
    // (there's something about these places: not there again)
    vil.noLamps = (vil.noLamps ?? []).concat(w.at.filter((/** @type {number[]} */ s) => !lit(s)));
    line = "workDone";
  } else line = "workDone";
  if (w.kind !== "golem" && w.kind !== "wall") Land.again(vil, { x0: b.x0 - 1, x1: b.x1 + 1, z0: b.z0 - 1, z1: b.z1 + 1 });
  vil.r = Math.min(72, Math.max(vil.r, Math.ceil(Math.max(b.x1 - vil.x, vil.x - b.x0, b.z1 - vil.z, vil.z - b.z0)) + 3));
  S.say(v, L.line(v, line), { prio: 4, sound: "yes" });
  for (const x of Vil.folkOf(vil)) {
    if (x.job === J.builder) {
      M.feel(x, "pride", 0.8, `we've finished ${w.name}`);
      x.mind.k.built = (x.mind.k.built ?? 0) + 1;
      M.changed(x);
    }
    if (w.kind !== "lamps" && w.kind !== "mend" && x.awake) M.remember(x, "built", { w: w.name, at, v: 0.5 });
  }
  if (w.kind !== "lamps" && w.kind !== "mend") Life.rejoice(vil, `${w.name} is finished`, at);
  Vil.changed(vil);
  return true;
}
want({
  id: "build", who: (v) => v.job === J.builder && v.vil, rest: 30, words: (v) => (v.vil?.work ? `building ${v.vil.work.name}` : "looking where something could be built"),
  score: (v, c) => (settings().build && v.vil.scanned >= 0 && c.time > 200 && c.time < 11800 && !c.alarm && (v.vil.work || (v.vil.idle ?? 0) <= c.now) ? (c.rain ? 34 : 50) + v.mind.t.diligent * 10 : 0),
  run: function* (v) {
    const vil = v.vil;
    const end = system.currentTick + 1300;
    if (!vil.work && !(yield* ponder(v))) return false;
    let n = 0;
    for (let k = 0; k < 400 && system.currentTick < end; k++) {
      const w = vil.work;
      if (!w) return n > 0;
      const site = yield* open(vil);
      if (!site) return false;
      const u = next(v, site);
      if (!u) {
        // all of it's done, or somebody else is at what's left
        if (site.units.every((/** @type {Unit} */ x) => x.done)) {
          if (vil.work === w && finish(v, site)) return true;
          yield 5;
          continue;
        }
        Body.hold(v, "minecraft:iron_axe");
        yield 30;
        if (k > 60 && !n) return false;
        continue;
      }
      const got = yield* piece(v, site, u);
      n += got;
      if (got && w.kind === "golem") yield* wakeGolem(v, w);
      if (got) S.remark(v, pick(["builder", "builder", "work"]), {}, { chance: 0.03 });
      if (!got) yield 4;
    }
    return n > 0;
  },
});
/** What next? It walks about the village, looks, and makes up its mind. True if there's something to build. @param {any} v @returns {Generator<number | undefined, boolean>} */
function* ponder(v) {
  const vil = v.vil;
  // (one of them sees to that; the others wait to hear)
  if (!Vil.claim(vil, "ponder", v, 300)) {
    for (let t = 0; t < 20 && !vil.work && Vil.taken(vil, "ponder", v); t++) yield 20;
    return !!vil.work;
  }
  Body.hold(v, "minecraft:empty_map");
  for (let t = 0; t < 14 && !vil.work; t++) {
    Vil.claim(vil, "ponder", v, 300);
    const l = Land.land(vil);
    if (l) {
      Body.setAct(v, "think");
      const ok = yield* settle(vil, l);
      const name = vil.work?.name;
      yield 30;
      Body.setAct(v, "none");
      if (!ok) {
        // (nothing to build: another look in a while)
        vil.idle = system.currentTick + 2400;
        Vil.release(vil, "ponder");
        return false;
      }
      Body.setAct(v, "point");
      if (name) S.say(v, `Right. Next: ${name}.`, { prio: 2 });
      yield 40;
      Body.setAct(v, "none");
      Vil.release(vil, "ponder");
      return true;
    }
    const at = Life.spotNear(v, v.entity.location, 4, 9);
    if (at) yield* Body.goTo(v, { ...at, r: 1 }, { tries: 1, near: true });
    for (let k = 0; k < 2; k++) {
      const a = Math.random() * 6.283;
      const p = v.entity.location;
      Body.lookAt(v, { x: p.x + Math.sin(a) * 9, y: p.y + 1, z: p.z + Math.cos(a) * 9 }, 40, 1);
      yield 36;
    }
  }
  Vil.release(vil, "ponder");
  return !!vil.work;
}
/** The iron and the pumpkin are in place: it wakes, by the game's own doing or by theirs. @param {any} v @param {any} w */
function* wakeGolem(v, w) {
  const dim = v.entity.dimension;
  const steps = guardian(w);
  const there = (/** @type {Step} */ s) => B.idAt(dim, s) === s.id;
  if (!steps.every(there) && steps.some(there)) return;
  yield 12;
  const left = steps.filter(there);
  if (left.length === steps.length) {
    for (const s of left) dim.setBlockType(s, AIR);
    try {
      dim.spawnEntity(V.GOLEM, { x: w.x + 0.5, y: w.y, z: w.z + 0.5 }, /** @type {any} */ ({ spawnEvent: "minecraft:from_village" }));
    } catch (err) {
      U.trouble("waking an iron golem", err);
    }
  }
  U.sound(dim, "mob.irongolem.repair", { x: w.x + 0.5, y: w.y + 1, z: w.z + 0.5 }, 1, 0.8);
  for (let k = 0; k < 10; k++) U.particle(dim, "minecraft:villager_happy", { x: w.x + Math.random() * 2 - 0.5, y: w.y + Math.random() * 2.6, z: w.z + Math.random() * 2 - 0.5 });
}

// ---------------------------------------------------------------- what's broken
often.village.push((vil, now) => {
  // once a day or so, and after a bang: is everything still as it was built?
  if (!settings().build || vil.looks || !Vil.countOf(vil, J.builder)) return;
  const day = world.getDay();
  if (!vil.bang && vil.looked === day) return;
  if (vil.bang && now < vil.bang) return;
  vil.bang = undefined;
  vil.looked = day;
  vil.looks = true;
  system.runJob(inspect(vil));
});
/** @param {any} vil @returns {Generator<void, void>} */
function* inspect(vil) {
  try {
    const dim = world.getDimension(vil.dim);
    /** @type {Array<number | string>} */
    const all = vil.houses.map((/** @type {any} */ _, /** @type {number} */ n) => n);
    if (vil.wall?.done) all.push("wall");
    for (const what of all) {
      if (vil.broken?.includes(what) || (vil.work?.kind === "mend" && vil.work.what === what)) continue;
      let n = 0;
      let k = 0;
      for (const s of structure(vil, what)) {
        if (!s.soft && stands(dim, s) === "do") n++;
        if (++k % 5 === 0) yield;
      }
      if (n) (vil.broken ??= []).push(what);
      if (n) vil.idle = undefined;
    }
  } catch {
    /* another day */
  }
  vil.looks = false;
}
// (something's gone off near by: they'll look what it's done to their houses)
M.onSound.push((/** @type {any} */ v, /** @type {any} */ h) => {
  if (h.kind === "boom" && v.vil) v.vil.bang ??= system.currentTick + 300;
});
