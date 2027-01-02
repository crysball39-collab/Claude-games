// The miners. They look for a place to dig, put a roof over it, and go down: steps first, then galleries held up with posts
// and beams, a light every so often and rails along the middle. Which way the next one goes they make up their minds about
// down there, by what they've a nose for: iron and green stones first of all, and whatever else is within reach on the way.
// Water, lava and caves are walled off as they come to them, and what somebody's built they leave alone.
import { ItemStack, system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as D from "./bot_data.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as Build from "./villager_builder.js";
import * as V from "./villager_data.js";
import { emptyCart } from "./villager_growth.js";
import "./villager_guard.js";
import * as H from "./villager_hands.js";
import { did } from "./villager_jobs.js";
import * as Land from "./villager_land.js";
import * as Life from "./villager_life.js";
import * as M from "./villager_mind.js";
import * as P from "./villager_plans.js";
import { settings } from "./villager_settings.js";
import * as S from "./villager_speech.js";
import * as Vil from "./villager_village.js";
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/**
 * One way dug: steps down (s), a gallery (g), or a narrow drift to something they're after (d). x, y, z: where one stands at its
 * beginning; r: the way it goes (as plans are turned); n: how far it's dug; max: how far it's to go; up, at: which one it leaves
 * from, and how far along that; end: why it's gone as far as it has; shut: its face is walled up
 * @typedef {{k: "s" | "g" | "d", x: number, y: number, z: number, r: number, n: number, max: number, up?: number, at?: number, end?: string, shut?: number, wait?: number, fails?: number, open?: number}} Run
 */
const { want } = M;
const MINER = V.JOB.miner;
const PICK = "minecraft:iron_pickaxe";
const COBBLE = "minecraft:cobblestone";
/** How far it is from the middle to the walls, and how high. */
const HALF = { s: 1, g: 1, d: 0 };
const TALL = { s: 3, g: 3, d: 2 };
/** stairs climb the other way from the one the steps go down (weirdo_direction, by r) */
const CLIMB = [3, 0, 2, 1];
/** So many ores, and it's up with them. */
const FULL = 18;
/** How far off the mine's mouth they go. */
const RANGE = 46;
/** The ores by how much they're wanted, the best first. @type {Array<[number, string[]]>} */
const GROUPS = [...new Set(V.ORES.values())].sort((a, b) => b - a).map((w) => [w, [...V.ORES].filter(([, x]) => x === w).map(([id]) => id)]);
const AIM = GROUPS.filter(([w]) => w >= 4);

// ---------------------------------------------------------------- where things are in it
/** A place in a way: s to its left (two's in the wall), i along it, up from where one stands. @param {Run} q @param {number} s @param {number} i @param {number} up */
function cell(q, s, i, up) {
  const [x, z] = Land.turn(q.r, s, i);
  return { x: q.x + x, y: q.y + up - (q.k === "s" ? Math.max(0, i) : 0), z: q.z + z };
}
/** And the other way round. @param {Run} q @param {Vector3} p */
function within(q, p) {
  const [s, i] = Land.turn((4 - q.r) & 3, Math.floor(p.x) - q.x, Math.floor(p.z) - q.z);
  return { s, i, up: p.y - q.y + (q.k === "s" ? Math.max(0, i) : 0) };
}
/** Which way somebody's in, and how far along. Just inside the mouth still counts as outside. @param {any} m @param {Vector3} p @returns {{k: number, i: number} | undefined} */
export function place(m, p) {
  for (let k = m.runs.length - 1; k >= 0; k--) {
    const q = m.runs[k];
    const w = within(q, p);
    if (Math.abs(w.s) <= HALF[q.k] && w.i >= (k ? 0 : 4) && w.i <= q.n && w.up > -1.2 && w.up < TALL[q.k]) return { k, i: w.i };
  }
  return undefined;
}
/** From the mouth to one of its ways: [which, how far along it's left]. @param {any} m @param {{k: number, i: number}} a */
function trail(m, a) {
  /** @type {Array<[number, number]>} */
  const out = [[a.k, a.i]];
  for (let q = m.runs[a.k]; q.up !== undefined && out.length < 30; q = m.runs[q.up]) out.unshift([q.up, q.at]);
  return out;
}
/** Just before the pithead. @param {any} m */
const mouth = (m) => P.spot(m, 3, 1, -1);
/** The places one goes by from one part of it to another (undefined: outside). @param {any} m @param {{k: number, i: number} | undefined} a @param {{k: number, i: number} | undefined} b @returns {Vector3[]} */
function through(m, a, b) {
  const from = a ? trail(m, a) : [[0, -1]];
  const to = b ? trail(m, b) : [[0, -1]];
  let same = 0;
  while (same + 1 < from.length && same + 1 < to.length && from[same + 1][0] === to[same + 1][0]) same++;
  /** @type {Vector3[]} */
  const out = [];
  const go = (/** @type {number} */ k, /** @type {number} */ i, /** @type {number} */ j) => {
    // (a long way down the steps, in stretches)
    const q = m.runs[k];
    const far = Math.abs(j - i);
    for (let n = 16; n < far - 6; n += 16) out.push(cell(q, 0, i + Math.sign(j - i) * n, 0));
    if (j >= 0) out.push(cell(q, 0, j, 0));
  };
  for (let n = from.length - 1; n > same; n--) go(from[n][0], from[n][1], 0);
  let at = from[same][1];
  for (let n = same; n < to.length; n++) {
    go(to[n][0], at, to[n][1]);
    at = 0;
  }
  if (b) out.pop();
  return out;
}
// whoever goes down there, or comes up, goes by the steps
const gates = Body.ways.by;
Body.ways.by = (v, goal, from = v.entity.location) => {
  const m = v.vil?.mine;
  const a = m?.runs.length ? place(m, from) : undefined;
  const b = m?.runs.length && goal.y !== undefined ? place(m, goal) : undefined;
  if (!a && !b) return gates?.(v, goal, from);
  if (a && b) return through(m, a, b);
  const at = mouth(m);
  return a ? [...through(m, a, undefined), at, ...(gates?.(v, goal, at) ?? [])] : [...(gates?.(v, at, from) ?? []), at, ...through(m, undefined, b)];
};

// ---------------------------------------------------------------- what's in the way
/** What's down there by nature, and may be dug. @param {string} id */
const rock = (id) => /^minecraft:(stone|deepslate|granite|diorite|andesite|tuff|calcite|dirt|coarse_dirt|dirt_with_roots|grass_block|podzol|mycelium|gravel|sand|red_sand|clay|mud|packed_mud|moss_block|snow|sandstone|red_sandstone|hardened_clay|.*terracotta|dripstone_block|smooth_basalt|infested_.*|raw_iron_block|raw_copper_block|sulfur|cinnabar)$/.test(id) || V.ORES.has(id);
const wet = (/** @type {string} */ id) => {
  const k = D.blockInfo(id).kind;
  return k === "liquid" ? "wet" : k === "lava" ? "hot" : "";
};
const open = (/** @type {string} */ id) => D.isPassable(id) && !wet(id);
/** The places to be dug in one slice: the middle first. @param {Run} q @returns {number[][]} */
function slots(q) {
  const ups = q.k === "s" ? [2, 1, 0, -1] : q.k === "g" ? [1, 0, 2] : [1, 0];
  return (HALF[q.k] ? [0, 1, -1] : [0]).flatMap((s) => ups.map((up) => [s, up]));
}
/** Its walls, ceiling and floor. @param {Run} q @returns {number[][]} */
function shell(q) {
  const w = HALF[q.k];
  const t = TALL[q.k];
  const out = [];
  for (let s = -w; s <= w; s++) out.push([s, t], [s, q.k === "s" ? -2 : -1]);
  for (let up = q.k === "s" ? -1 : 0; up < t; up++) out.push([-w - 1, up], [w + 1, up]);
  return out;
}
/** Every so often there's a ledge with a light on it beside the steps. @param {Run} q @param {number} s @param {number} i @param {number} up */
const ledge = (q, s, i, up) => q.k === "s" && up === -1 && s === HALF.s && i % 6 === 4;
/** What's ahead: "" it can go on, or why it can't. @param {Dimension} dim @param {any} m @param {Run} q */
function ahead(dim, m, q) {
  const i = q.n;
  let n = 0;
  let hollow = 0;
  let last = "";
  for (const [s, up] of slots(q)) {
    const p = cell(q, s, i, up);
    const id = B.idAt(dim, p);
    if (!id) return "blind";
    const w = wet(id);
    if (w) {
      last = w;
      n++;
    } else if (open(id)) hollow++;
    // (stones of their own: where they've walled it up, or the wall of the one this leaves from)
    else if (!(rock(id) || (id === COBBLE && (q.shut || ledge(q, s, i, up) || (q.up !== undefined && i < 2))) || (up < 0 && /_stairs$/.test(id))) || Vil.theirs(dim, p)) return "wallThere";
  }
  for (const p of [...slots(q).map(([s, up]) => cell(q, s, i + 1, up)), ...shell(q).map(([s, up]) => cell(q, s, i, up))]) {
    const w = wet(B.idAt(dim, p));
    if (!w) continue;
    last = w === "hot" ? w : last || w;
    n++;
  }
  if (n > 6) return last;
  const sky = !q.up && q.k === "s" && i < 5;
  q.open = hollow === slots(q).length && !sky ? (q.open ?? 0) + 1 : 0;
  return q.open > 6 ? "cave" : "";
}
/** What would run in, or fall in, is stopped up before the rock before it's gone. Was there anything? @param {Dimension} dim @param {Run} q */
function dam(dim, q) {
  const i = q.n;
  let was = "";
  const stop = (/** @type {Vector3} */ p) => {
    try {
      dim.setBlockType(p, p.y < 0 ? "minecraft:deepslate" : "minecraft:stone");
    } catch {
      /* it stays wet, then */
    }
  };
  for (const p of [...slots(q).flatMap(([s, up]) => [cell(q, s, i, up), cell(q, s, i + 1, up)]), ...shell(q).map(([s, up]) => cell(q, s, i, up))]) {
    const w = wet(B.idAt(dim, p));
    if (!w) continue;
    was = w === "hot" ? w : was || w;
    stop(p);
  }
  for (let s = -HALF[q.k]; s <= HALF[q.k]; s++) {
    const p = cell(q, s, i, TALL[q.k]);
    if (/sand$|gravel$/.test(B.idAt(dim, p)) && !(q.up === undefined && i < 5)) stop(p);
  }
  return was;
}

// ---------------------------------------------------------------- digging
/** How many things it's carrying. @param {any} v */
const load = (v) => Object.values(v.mind.bag ?? {}).reduce((/** @type {number} */ n, /** @type {any} */ k) => n + k, 0);
/** Strike at one until it gives. True if it's gone. @param {any} v @param {any} m @param {Vector3} p @returns {Generator<number, boolean>} */
function* dig(v, m, p) {
  const id = B.idAt(v.entity.dimension, p);
  const w = V.ORES.get(id);
  const ticks = settings().fast ? 4 : w ? 20 : /dirt|gravel|sand$|clay|mud|grass|snow/.test(id) ? 7 : p.y < 0 ? 16 : 12;
  const got = yield* H.smash(v, p, ticks);
  if (!got) return false;
  m.dug++;
  if (w) struck(v, got, w, p);
  else if (!(m.dug % 4)) Vil.put(v.vil, "stone", 0.5);
  Vil.changed(v.vil);
  return true;
}
/** An ore: into its bag with it, and everybody hears if it's one of the good ones. @param {any} v @param {string} id @param {number} w @param {Vector3} p */
function struck(v, id, w, p) {
  const o = V.oreOf(id);
  const bag = (v.mind.bag ??= {});
  bag[o.item] = (bag[o.item] ?? 0) + o.n;
  did(v, "ores");
  U.sound(v.entity.dimension, "random.pop", H.mid(p), 0.4, 1.2);
  if (w < 4) return;
  const now = system.currentTick;
  const fresh = now - (v.struckAt ?? -9999) > 500 || v.struckWhat !== o.name;
  v.struckAt = now;
  v.struckWhat = o.name;
  if (!fresh) return;
  const what = { emerald: "a green stone", diamond: "a blue diamond" }[o.name] ?? o.name;
  M.feel(v, "joy", w >= 8 ? 0.45 : 0.3, `I've struck ${what}`);
  S.remark(v, o.name === "emerald" ? "foundGreen" : "found", { what: o.name === "emerald" ? "green stones" : o.name === "diamond" ? "diamonds" : o.name }, { chance: w === 4 ? 0.6 : 1.4, prio: 4 });
  M.remember(v, "found", { w: o.name === "emerald" ? "green stones" : o.name === "diamond" ? "diamonds" : o.name, s: v.mind.n, at: p, v: w >= 8 ? 0.6 : 0.45 });
  const first = (v.vil.mine.first ??= {});
  if (!first[o.name]) {
    first[o.name] = 1;
    Vil.chronicle(v.vil, `${v.mind.n} struck ${o.name === "emerald" ? "the first green stone" : "the first " + (o.name === "iron" ? "iron" : o.name === "gold" ? "gold" : "diamonds")} in the mine.`);
  }
}
/** Lay one, and a moment for it. @param {any} v @param {Vector3} p @param {string} id @param {Record<string, any>} [states] @param {string} [cost] */
function* put(v, p, id, states, cost) {
  if (cost) Vil.take(v.vil, cost, cost === "coal" ? 0.1 : 0.2);
  Body.hold(v, id);
  const ok = H.lay(v, p, { id, states });
  yield settings().fast ? 2 : 7;
  return ok;
}
/** Somebody in the same way with it. @param {any} v @param {any} m @param {Run} q */
const mates = (v, m, q) => Vil.folkOf(v.vil).filter((w) => w !== v && w.job === MINER && w.awake && Vil.here(w) && w.run === q && M.doing(w, "mine"));
/** Up to the face of it. @param {any} v @param {any} m @param {Run} q @returns {Generator<number | undefined, boolean>} */
function* upTo(v, m, q) {
  const dim = v.entity.dimension;
  const i = q.n;
  const others = mates(v, m, q);
  const side = others.length ? (v.mind.born <= others[0].mind.born ? 1 : -1) : 0;
  const l = v.entity.location;
  const spots = [];
  const back = q.up === undefined ? undefined : m.runs[q.up];
  for (const k of [i - 1, i - 2]) for (const s of side && HALF[q.k] ? [side, 0, -side] : [0, 1, -1]) {
    if (Math.abs(s) > HALF[q.k]) continue;
    // (at its very beginning it stands in the one this leaves from, or before the mouth)
    const p = k >= 0 ? cell(q, s, k, 0) : back && back.k !== "s" ? cell(back, 0, (q.at ?? 0) + s, 0) : back ? cell(back, s, Math.max(0, (q.at ?? 0) + k + 1), 0) : cell(q, s, k, 0);
    if (Body.roomAt(dim, p) && !others.some((w) => B.flat(w.entity.location, { x: p.x + 0.5, z: p.z + 0.5 }) < 0.7)) spots.push(p);
  }
  if (!spots.length) return false;
  const at = spots[0];
  if (B.flat(l, { x: at.x + 0.5, z: at.z + 0.5 }) < 0.7 && Math.abs(l.y - at.y) < 0.9) return true;
  return yield* Body.goTo(v, { ...at, r: 0.3 }, { tries: 2, speed: Body.SPEED.walk });
}
/** One slice farther. How many blocks that was (0: it couldn't). @param {any} v @param {any} m @param {Run} q @returns {Generator<number | undefined, number>} */
function* slice(v, m, q) {
  const vil = v.vil;
  const dim = v.entity.dimension;
  const i = q.n;
  const shoring = `shore${m.runs.indexOf(q)},${i}`;
  if (ahead(dim, m, q) === "blind") {
    q.wait = system.currentTick + 400;
    return 0;
  }
  if (!(yield* upTo(v, m, q))) {
    q.fails = (q.fails ?? 0) + 1;
    q.wait = system.currentTick + 100 * q.fails;
    return 0;
  }
  q.fails = 0;
  if (Vil.taken(vil, shoring, v)) yield 14;
  if (q.n !== i || q.end || Vil.taken(vil, shoring, v)) return 1;
  const why = ahead(dim, m, q);
  if (why) {
    yield* endOf(v, m, q, why);
    return 1;
  }
  const was = dam(dim, q);
  if (was) S.remark(v, was, {}, { chance: 1, prio: 3 });
  Body.hold(v, PICK);
  Body.setAct(v, "mine");
  let n = 0;
  let bad = 0;
  for (let t = 0; t < 90 && q.n === i && !Vil.taken(vil, shoring, v); t++) {
    const left = slots(q).map(([s, up]) => cell(q, s, i, up)).filter((p) => !open(B.idAt(dim, p)) && !/_stairs$/.test(B.idAt(dim, p)));
    if (!left.length) break;
    const p = left.find((c) => Vil.claim(vil, "dig" + B.key(c), v, 120));
    if (!p) {
      yield 8;
      continue;
    }
    if (yield* dig(v, m, p)) n++;
    else if (++bad > 3) {
      yield* endOf(v, m, q, "wallThere");
      return n;
    }
  }
  Body.setAct(v, "none");
  // (whoever's first shores it up)
  if (q.n !== i || !Vil.claim(vil, shoring, v, 300)) {
    yield 14;
    return Math.max(1, n);
  }
  n += yield* shore(v, q, i);
  if (q.n === i) {
    q.n++;
    delete q.shut;
    if (q.n >= q.max) over(q, "done");
    Vil.changed(vil);
  }
  Body.hold(v, PICK);
  return Math.max(1, n);
}
/** What holds a slice up, and what one walks on and sees by. @param {any} v @param {Run} q @param {number} i @returns {Generator<number, number>} */
function* shore(v, q, i) {
  const dim = v.entity.dimension;
  const p = Build.palette(v.vil);
  const w = HALF[q.k];
  let n = 0;
  const sky = q.up === undefined;
  // the floor
  for (let s = -w; s <= w; s++) {
    const c = cell(q, s, i, -1);
    const id = B.idAt(dim, c);
    if (q.k === "s") {
      // (every so often a light on a ledge, where the step would be)
      if (ledge(q, s, i, -1)) {
        if (id !== COBBLE) yield* put(v, c, COBBLE);
        yield* put(v, { ...c, y: c.y + 1 }, "minecraft:torch", { torch_facing_direction: "top" }, "coal");
        n += 2;
      } else if (!/_stairs$/.test(id)) {
        yield* put(v, c, "minecraft:stone_stairs", { weirdo_direction: CLIMB[q.r], upside_down_bit: false });
        n++;
      }
    } else if (!D.isFloor(id)) {
      yield* put(v, c, p.floor, undefined, "wood");
      n++;
    }
  }
  // a cave, or the open air: walls of their own
  for (const [s, up] of shell(q)) {
    if (up < 0 && q.k !== "s") continue;
    const c = cell(q, s, i, up);
    if (sky && c.y >= q.y) continue;
    if (!open(B.idAt(dim, c))) continue;
    yield* put(v, c, COBBLE);
    n++;
  }
  if (n > 5 && q.k !== "s") S.remark(v, "cave", {}, { chance: 0.5, prio: 2 });
  const light = (/** @type {Vector3} */ c) => put(v, c, "minecraft:torch", { torch_facing_direction: "top" }, "coal");
  if (q.k === "g") {
    if (i % 5 === 2) {
      // posts and a beam
      for (const s of [1, -1]) for (const up of [0, 1]) yield* put(v, cell(q, s, i, up), p.fence, { "minecraft:connection_north": false, "minecraft:connection_east": false, "minecraft:connection_south": false, "minecraft:connection_west": false }, "wood");
      for (const s of [1, 0, -1]) yield* put(v, cell(q, s, i, 2), p.floor, undefined, "wood");
    }
    if (i % 10 === 3) yield* light(cell(q, 1, i, 0));
    yield* put(v, cell(q, 0, i, 0), "minecraft:rail", { rail_direction: q.r & 1 });
    n++;
  } else if (q.k === "d" && i % 8 === 1) yield* light(cell(q, 0, i, 0));
  return n;
}
/** @param {Run} q @param {string} why */
function over(q, why) {
  q.end = why;
  delete q.open;
  delete q.fails;
  delete q.wait;
}
/** That's as far as this one goes. @param {any} v @param {any} m @param {Run} q @param {string} why */
function* endOf(v, m, q, why) {
  over(q, why);
  Vil.changed(v.vil);
  S.remark(v, why, {}, { chance: 1.2, prio: 3 });
  yield* wallUp(v, q);
}
/** Its face walled up, if there's a hole in it: nothing's to come in by there. @param {any} v @param {Run} q */
function* wallUp(v, q) {
  const dim = v.entity.dimension;
  if (q.up === undefined && q.n < 5) return;
  const holes = slots(q).map(([s, up]) => cell(q, s, q.n, up)).filter((p) => open(B.idAt(dim, p)));
  for (const p of holes.reverse()) {
    q.shut = 1;
    yield* put(v, p, COBBLE);
  }
}

// ---------------------------------------------------------------- what's in the rock about it
/** Ores in a box, and how much each is worth. @param {Dimension} dim @param {Vector3} a @param {Vector3} b @param {Array<[number, string[]]>} groups @returns {Generator<number, Array<{x: number, y: number, z: number, w: number}>>} */
function* ores(dim, a, b, groups) {
  const out = [];
  const lo = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), z: Math.min(a.z, b.z) };
  const hi = { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), z: Math.max(a.z, b.z) };
  for (let x = lo.x; x <= hi.x; x += 32) for (let z = lo.z; z <= hi.z; z += 32) for (let y = lo.y; y <= hi.y; y += 32) for (const [w, ids] of groups) {
    for (const p of Vil.find(dim, { x, y, z }, { x: Math.min(hi.x, x + 31), y: Math.min(hi.y, y + 31), z: Math.min(hi.z, z + 31) }, ids)) out.push({ ...p, w });
    yield 1;
  }
  return out;
}
/** May this one be taken out from where it is: rock, nobody's, with nothing behind it that flows, and nothing standing on it? @param {Dimension} dim @param {Vector3} p */
function mayDig(dim, p) {
  const id = B.idAt(dim, p);
  if (!rock(id) || Vil.theirs(dim, p)) return false;
  for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) if (wet(B.idAt(dim, { x: p.x + x, y: p.y + y, z: p.z + z }))) return false;
  return !/torch|rail|fence|sand$|gravel$/.test(B.idAt(dim, { ...p, y: p.y + 1 }));
}
/** The blocks between its eye and one it's after, that one last. @param {Vector3} e @param {Vector3} o */
function line(e, o) {
  const m = H.mid(o);
  const d = B.dist(e, m);
  /** @type {Vector3[]} */
  const out = [];
  for (let t = 0.3; t <= d; t += 0.12) {
    const p = B.blockPos({ x: e.x + ((m.x - e.x) * t) / d, y: e.y + ((m.y - e.y) * t) / d, z: e.z + ((m.z - e.z) * t) / d });
    const l = out[out.length - 1];
    if (!l || l.x !== p.x || l.y !== p.y || l.z !== p.z) out.push(p);
  }
  if (!out.some((p) => B.key(p) === B.key(o))) out.push(o);
  return out;
}
/** Get at one of them from the nearest place it can stand in. @param {any} v @param {any} m @param {Run} q @param {Vector3} o @returns {Generator<number | undefined, boolean>} */
function* pickOut(v, m, q, o) {
  const dim = v.entity.dimension;
  const spots = [];
  for (let i = Math.max(0, q.n - 6); i < q.n; i++) for (let s = -HALF[q.k]; s <= HALF[q.k]; s++) {
    const p = cell(q, s, i, 0);
    if (!Body.roomAt(dim, p)) continue;
    const d = B.dist({ x: p.x + 0.5, y: p.y + Body.EYE, z: p.z + 0.5 }, H.mid(o));
    if (d < 6) spots.push({ p, d });
  }
  spots.sort((a, b) => a.d - b.d);
  for (const { p } of spots.slice(0, 4)) {
    const way = line({ x: p.x + 0.5, y: p.y + Body.EYE, z: p.z + 0.5 }, o).filter((c) => !open(B.idAt(dim, c)));
    if (way.length > 6 || !way.every((c) => mayDig(dim, c))) continue;
    if (!(yield* Body.goTo(v, { ...p, r: 0.3 }, { tries: 1 }))) continue;
    Body.hold(v, PICK);
    Body.setAct(v, "mine");
    /** holes it's made in what one walks on @type {Vector3[]} */
    const holes = [];
    let ok = true;
    for (const c of way) {
      if (!(ok = yield* dig(v, m, c))) break;
      if (m.runs.some((/** @type {Run} */ k) => {
        const a = within(k, c);
        return Math.abs(a.s) <= HALF[k.k] && a.i >= 0 && a.i <= k.n && a.up === (k.k === "s" ? -2 : -1);
      })) holes.push(c);
    }
    Body.setAct(v, "none");
    for (const c of holes) yield* put(v, c, COBBLE);
    return ok;
  }
  return false;
}
/** What's within reach of where it's just dug, and a drift to what's good and a little farther off. @param {any} v @param {any} m @param {Run} q */
function* lookAbout(v, m, q) {
  const vil = v.vil;
  const dim = v.entity.dimension;
  const no = (vil.pitNo ??= new Set());
  const i = q.n - 1;
  if (i < 0) return;
  const far = q.k === "g" ? 12 : HALF[q.k] + 6;
  for (let t = 0; t < 16; t++) {
    const a = cell(q, -far, i - 2, -3);
    const b = cell(q, far, i + 2, 6);
    let best;
    let least = Infinity;
    /** @type {any} */
    let off;
    for (const [w, ids] of GROUPS) for (const p of Vil.find(dim, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), z: Math.min(a.z, b.z) }, { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), z: Math.max(a.z, b.z) }, ids)) {
      if (no.has(B.key(p)) || Vil.theirs(dim, p) || Vil.taken(vil, "ore" + B.key(p), v)) continue;
      const c = within(q, p);
      const s = Math.max(-HALF[q.k], Math.min(HALF[q.k], c.s));
      const d = B.dist(H.mid(cell(q, s, Math.max(0, Math.min(i, c.i)), 1)), H.mid(p));
      // (iron and the like from farther off; the rest if it's near the way)
      if (d > (w >= 4 ? 5.2 : 3.4)) {
        if (w >= 8 && q.k === "g" && Math.abs(c.s) > 4 && c.up >= -2 && c.up <= 5 && (!off || Math.abs(c.s) < Math.abs(off.s))) off = c;
        continue;
      }
      if (d - w * 0.25 < least) {
        least = d - w * 0.25;
        best = p;
      }
    }
    if (best) {
      Vil.claim(vil, "ore" + B.key(best), v, 400);
      if (!(yield* pickOut(v, m, q, best))) no.add(B.key(best));
      continue;
    }
    if (off) drift(m, q, off);
    return;
  }
}
/** A narrow way to something in the wall of a gallery. @param {any} m @param {Run} q @param {{s: number, i: number, up: number}} o */
function drift(m, q, o) {
  const side = Math.sign(o.s);
  let at = Math.max(1, Math.min(q.n - 1, o.i));
  if (at % 5 === 2) at += at + 1 < q.n ? 1 : -1;
  const up = m.runs.indexOf(q);
  if (m.runs.length > 60 || at < 0 || m.runs.some((/** @type {Run} */ k) => k.up === up && (k.r - q.r + 4) % 4 === (side > 0 ? 3 : 1) && Math.abs((k.at ?? 0) - at) < 4)) return;
  /** @type {Run} */
  const d = { k: "d", ...cell(q, side * 2, at, 0), r: (q.r + (side > 0 ? 3 : 1)) & 3, n: 0, max: Math.max(1, Math.abs(o.s) - 4), up, at };
  if (clear(m, d, d.max)) m.runs.push(d);
}

// ---------------------------------------------------------------- where to dig next
/** The box a way takes up, with its walls. @param {Run} q @param {number} n @param {number} [m] */
function boxOf(q, n, m = 1) {
  const w = HALF[q.k] + m;
  const a = cell(q, -w, -m, 0);
  const b = cell(q, w, n - 1 + m, 0);
  const low = q.k === "s" ? q.y - n - m : q.y - m;
  return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z), y0: low, y1: q.y + TALL[q.k] - 1 + m };
}
/** Would it run into none of the others (but the one it leaves from)? @param {any} m @param {Run} q @param {number} n */
function clear(m, q, n) {
  const a = boxOf(q, n);
  return !m.runs.some((/** @type {Run} */ o, /** @type {number} */ k) => {
    if (o === q || k === q.up) return false;
    const b = boxOf(o, Math.max(o.n, o.end ? o.n : o.max));
    return a.x0 <= b.x1 && a.x1 >= b.x0 && a.z0 <= b.z1 && a.z1 >= b.z0 && a.y0 <= b.y1 && a.y1 >= b.y0;
  });
}
/** How far something like this could go, up to so far. @param {any} m @param {Run} q @param {number} most */
function reachOf(m, q, most) {
  let n = 0;
  const at = mouth(m);
  while (n < most) {
    const p = cell(q, 0, n + 1, 0);
    if (Math.hypot(p.x - at.x, p.z - at.z) > RANGE || !clear(m, q, n + 1)) break;
    n++;
  }
  return n;
}
/** What a way would be worth: the ores along it. @param {Run} q @param {number} n @param {Array<{x: number, y: number, z: number, w: number}>} seen */
function worth(q, n, seen) {
  let sum = 0;
  for (const o of seen) {
    const c = within(q, o);
    if (c.i < -1 || c.i > n + 1 || c.up < -2 || c.up > 6) continue;
    const s = Math.abs(c.s);
    sum += s <= 5 ? o.w : s <= 11 && o.w >= 8 ? o.w * 0.5 : 0;
  }
  return sum;
}
/** How many steps down are best from here: where the most lies for the least going up and down. @param {Dimension} dim @param {Run} q @param {number} least @param {number} most @returns {Generator<number, {n: number, w: number}>} */
function* depth(dim, q, least, most) {
  const n1 = Math.min(most, q.y - dim.heightRange.min - 8);
  if (n1 < least) return { n: 0, w: 0 };
  const mid = cell(q, 0, 14, 0);
  const seen = yield* ores(dim, { x: mid.x - 32, y: q.y - n1 - 3, z: mid.z - 32 }, { x: mid.x + 31, y: q.y - least + 6, z: mid.z + 31 }, AIM);
  let best = { n: Math.min(n1, least + 6), w: 0 };
  for (let n = least; n <= n1; n++) {
    const c = cell(q, 0, n, 0);
    let w = 0;
    for (const o of seen) if (o.y >= c.y - 3 && o.y <= c.y + 6) w += o.w;
    w = (w / (n + 18)) * (0.92 + Math.random() * 0.16);
    if (w > best.w) best = { n, w };
  }
  return best;
}
/** Which way next? It looks at the rock, listens, and makes up its mind. True if there's something to dig. @param {any} v @param {any} m @returns {Generator<number | undefined, boolean>} */
function* prospect(v, m) {
  const vil = v.vil;
  const dim = v.entity.dimension;
  if (!Vil.claim(vil, "prospect", v, 240)) {
    yield 40;
    return true;
  }
  Body.setAct(v, "think");
  /** @type {Run | undefined} */
  let q;
  const last = m.runs[m.runs.length - 1];
  const foot = m.runs.findIndex((/** @type {Run} */ s, /** @type {number} */ k) => s.k === "s" && s.end && s.n >= 6 && !m.runs.some((/** @type {Run} */ o) => o.up === k));
  if (!last) {
    q = { k: "s", ...P.spot(m, 3, 1, 2), r: m.r, n: 0, max: 0 };
    q.max = (yield* depth(dim, q, 12, 40)).n;
    if (!q.max) q = undefined;
  } else if (foot >= 0 && m.runs[foot].end === "done") {
    // the first gallery of a level goes straight on
    const s = m.runs[foot];
    q = { k: "g", ...cell(s, 0, s.n, 0), r: s.r, n: 0, max: 0, up: foot, at: s.n - 1 };
    q.max = Math.max(8, reachOf(m, q, 22));
  } else {
    const y = Math.min(...m.runs.filter((/** @type {Run} */ o) => o.k !== "s").map((/** @type {Run} */ o) => o.y), last.k === "s" ? last.y - last.n + 1 : Infinity);
    const at = mouth(m);
    const seen = yield* ores(dim, { x: at.x - RANGE - 8, y: y - 3, z: at.z - RANGE - 8 }, { x: at.x + RANGE + 8, y: y + 7, z: at.z + RANGE + 8 }, AIM);
    let top = 0;
    let level = 0;
    let tried = 0;
    /** @type {Run[]} */
    const down = [];
    for (let k = 0; k < m.runs.length; k++) {
      /** @type {Run} */
      const o = m.runs[k];
      if (o.k === "g" && o.y === y) level++;
      // (off a gallery between its posts; off the steps near their foot)
      if (o.k === "d") continue;
      for (let j = o.k === "s" ? Math.max(9, o.n - 4) : 4; j < o.n - 1; j++) for (const side of [1, -1]) {
        if (o.k === "s" ? j % 6 === 4 : j % 5 !== 4 && j % 5 !== 0) continue;
        const r = (o.r + (side > 0 ? 3 : 1)) & 3;
        if (m.runs.some((/** @type {Run} */ x) => x.up === k && x.r === r && Math.abs((x.at ?? 0) - j) < (x.k === "d" ? 3 : 8))) continue;
        /** @type {Run} */
        const c = { k: "g", ...cell(o, 2 * side, j, 0), r, n: 0, max: 0, up: k, at: j };
        if (c.y <= y + 3) down.push({ ...c, k: "s" });
        const n = reachOf(m, c, 24);
        if (++tried % 8 === 0) yield 1;
        if (n < 7) continue;
        const w = ((worth(c, n, seen) + 1) / (n + 10 + j * 0.3)) * (0.85 + Math.random() * 0.3);
        if (w > top) {
          top = w;
          c.max = n;
          q = c;
        }
      }
    }
    yield 2;
    // (a good deal dug on this level, or nothing more in it: a level farther down)
    if (down.length && (!q || level >= 6 || top < 0.25)) {
      for (const c of down.sort(() => Math.random() - 0.5).slice(0, 3)) {
        const n = yield* depth(dim, c, 8, 22);
        if (n.n && reachOf(m, c, n.n) >= n.n && (!q || n.w > top * 1.2)) {
          q = { ...c, max: n.n };
          top = n.w;
        }
      }
    }
  }
  yield 30;
  Body.setAct(v, "none");
  Vil.release(vil, "prospect");
  if (!q || m.runs.length > 70) return false;
  m.runs.push(q);
  Vil.changed(vil);
  if (m.runs.length > 1) S.remark(v, "newWay", {}, { chance: 0.9 });
  return true;
}
/** The one it goes on with: the narrow ones first, then where it was, then wherever there's room for another pair of hands. @param {any} v @param {any} m @returns {Run | undefined} */
function face(v, m) {
  const now = system.currentTick;
  const l = v.entity.location;
  // (a time to wait for that's far off is from before the world was closed)
  const list = m.runs.filter((/** @type {Run} */ q) => !q.end && !((q.wait ?? 0) > now && (q.wait ?? 0) < now + 1500) && mates(v, m, q).length < (HALF[q.k] ? 2 : 1))
    .sort((/** @type {Run} */ a, /** @type {Run} */ b) => cost(a) - cost(b));
  /** @param {Run} q */
  function cost(q) {
    const p = cell(q, 0, q.n, 0);
    return (q.k === "d" ? -60 : 0) + (q === v.run ? -20 : 0) + mates(v, m, q).length * 30 + B.dist(p, l);
  }
  return list[0];
}

// ---------------------------------------------------------------- the pithead
/** Where's the best place for it? One of them looks for it. True if it's found. @param {any} v @returns {Generator<number | undefined, boolean>} */
function* choose(v) {
  const vil = v.vil;
  if (!Vil.claim(vil, "pit", v, 400)) {
    for (let t = 0; t < 20 && !vil.mine && Vil.taken(vil, "pit", v); t++) yield 20;
    return !!vil.mine;
  }
  const q = P.KINDS.minehead;
  for (let t = 0; t < 14 && !vil.mine; t++) {
    Vil.claim(vil, "pit", v, 400);
    const l = Land.land(vil);
    if (!l) {
      // (meanwhile it walks about and stamps on the ground)
      const at = Life.spotNear(v, v.entity.location, 5, 12);
      if (at) yield* Body.goTo(v, { ...at, r: 1 }, { tries: 1, near: true });
      Body.lookAt(v, { ...v.entity.location, y: v.entity.location.y - 1 }, 40, 2);
      yield 50;
      continue;
    }
    let at;
    for (const o of [{ far: 34 }, { far: 62 }, { far: 62, out: true }]) if (!at) at = yield* Land.plot(vil, l, q.w, q.d + 4, q.door, { ...o, free: Build.free(vil) });
    // (steps down from it: is there ground enough under the village?)
    if (at && at.y - v.entity.dimension.heightRange.min > 24) {
      vil.mine = { kind: "minehead", name: q.name, x: at.x, y: at.y, z: at.z, r: at.r, runs: [], dug: 0, day: world.getDay() };
      Vil.changed(vil);
      yield* Body.goTo(v, { ...mouth(vil.mine), r: 2 }, { tries: 2, near: true });
      yield* Body.face(v, P.spot(vil.mine, 3, 0, 3));
      Body.setAct(v, "point");
      S.say(v, M.pick(["Here. I can feel it in my boots.", "This is the place. Listen to it.", "There's good stone under this. And under the stone... we'll see."]), { prio: 3 });
      yield 50;
      Body.setAct(v, "none");
      break;
    }
    vil.noMine = system.currentTick + 12000;
    break;
  }
  Vil.release(vil, "pit");
  return !!vil.mine;
}
/** What there is to do for the roof over it. @param {any} vil @param {any} m @returns {Generator<number, any>} */
function* site(vil, m) {
  if (vil.pit?.of === m) return vil.pit;
  const q = P.KINDS.minehead;
  const p = Build.palette(vil);
  const dim = world.getDimension(vil.dim);
  // (once there's a hole, the ground's left as it is)
  const all = P.stand(m, p);
  const first = m.runs[0]?.n ? [] : yield* Build.ready(dim, m, { x0: 0, x1: q.w - 1, z0: 0, z1: q.d - 1, tall: q.tall }, p.base, all);
  const posts = all.findIndex((s) => /_stairs$/.test(s.id ?? ""));
  const units = [...Build.pieces(first, 8), ...Build.pieces(all.slice(0, posts))];
  const early = units.length;
  units.push(...Build.pieces(all.slice(posts)));
  vil.pit = { of: m, units, early, from: 0, total: all.length, laid: 0, rounds: 0, steps: all, box: Land.boxOf(m, q.w, q.d) };
  return vil.pit;
}
/** Is the roof its work now, or the digging? The posts come first; the rest once the steps are begun. @param {any} v @param {any} m @param {any} w */
function roofing(v, m, w) {
  if (m.head) return false;
  for (let i = w.from; i < w.early; i++) if (!w.units[i].done) return true;
  const other = Vil.folkOf(v.vil).some((x) => x !== v && x.job === MINER && x.awake && Vil.here(x) && x.roofing && M.doing(x, "mine"));
  return !other && ((m.runs[0]?.n ?? 0) >= 7 || !!m.runs[0]?.end);
}
/** It stands. @param {any} v @param {any} m @param {any} w */
function raised(v, m, w) {
  const vil = v.vil;
  const dim = v.entity.dimension;
  const left = w.steps.filter((/** @type {any} */ s) => Build.stands(dim, s) === "do");
  if (left.length && w.rounds < 3) {
    w.rounds++;
    w.units = Build.pieces(left);
    w.from = 0;
    w.early = 0;
    return;
  }
  m.head = true;
  const chest = P.spot(m, 0, 1, 3);
  if (/chest$/.test(B.idAt(dim, chest))) m.chest = [chest.x, chest.y, chest.z];
  vil.pit = undefined;
  vil.houses.push({ kind: "minehead", name: m.name, x: m.x, y: m.y, z: m.z, r: m.r, ...w.box, done: true, day: world.getDay() });
  Land.again(vil, { x0: w.box.x0 - 1, x1: w.box.x1 + 1, z0: w.box.z0 - 1, z1: w.box.z1 + 1 });
  Vil.chronicle(vil, `${[...new Set([v, ...Vil.folkOf(vil).filter((x) => x.job === MINER)])].map((x) => x.mind.n).join(" and ")} began a mine.`);
  for (const x of Vil.folkOf(vil)) if (x.awake) M.remember(x, "built", { w: "the mine", at: m, v: 0.45 });
  M.feel(v, "pride", 0.5, "the mine has a roof over it");
  Vil.changed(vil);
}

// ---------------------------------------------------------------- their day
want({
  id: "mine", who: (v) => v.job === MINER && v.vil && !v.child, rest: 30, words: (v) => (v.vil?.mine?.runs.length ? "digging in the mine" : "looking for a place to dig"),
  score: (v, c) => (settings().build && v.vil.scanned >= 0 && !c.alarm && c.time > 200 && c.time < 10500 && (v.vil.noMine ?? 0) <= c.now && load(v) < FULL ? 51 + v.mind.t.diligent * 10 : 0),
  run: function* (v) {
    const vil = v.vil;
    const end = system.currentTick + 1500;
    if (!vil.mine && !(yield* choose(v))) return false;
    Body.hold(v, PICK);
    let n = 0;
    let idle = 0;
    for (let k = 0; k < 400 && system.currentTick < end && idle < 8; k++) {
      const m = vil.mine;
      if (!m || load(v) >= FULL) break;
      if (!m.head) {
        const w = yield* site(vil, m);
        v.roofing = roofing(v, m, w);
        if (v.roofing) {
          const u = Build.next(v, w);
          if (!u) {
            if (w.units.every((/** @type {any} */ x) => x.done)) raised(v, m, w);
            else idle++;
            yield 10;
            continue;
          }
          const got = yield* Build.piece(v, w, u);
          n += got;
          if (!got) yield 4;
          continue;
        }
      }
      const q = face(v, m);
      if (!q) {
        // (the other one's at the only one there is, or there's none left)
        const busy = m.runs.some((/** @type {Run} */ x) => !x.end);
        if (busy && !m.runs.some((/** @type {Run} */ x) => x.k === "g" && x.n > 6)) {
          idle++;
          yield 40;
        } else if (!(yield* prospect(v, m))) {
          if (!busy) wornOut(v, m);
          break;
        }
        continue;
      }
      v.run = q;
      if (k === 0 && !place(m, v.entity.location)) S.remark(v, "down", {}, { chance: 0.4 });
      const got = yield* slice(v, m, q);
      n += got;
      if (!got) {
        idle++;
        yield 10;
        continue;
      }
      idle = 0;
      yield* lookAbout(v, m, q);
      S.remark(v, "miner", {}, { chance: 0.05 });
    }
    v.roofing = false;
    Body.setAct(v, "none");
    return n > 0;
  },
});
/** There's nothing more to be had here: they'll look for another place. @param {any} v @param {any} m */
function wornOut(v, m) {
  const vil = v.vil;
  const h = vil.houses.find((/** @type {any} */ x) => x.kind === "minehead" && x.x === m.x && x.z === m.z);
  if (h) h.name = "the old mine";
  // (they never got far: nobody's to build over the hole, all the same)
  else vil.houses.push({ kind: "pit", name: "an old pit", x: m.x, y: m.y, z: m.z, r: m.r, ...Land.boxOf(m, P.KINDS.minehead.w, P.KINDS.minehead.d), done: true, day: world.getDay() });
  vil.mine = undefined;
  vil.pit = undefined;
  vil.noMine = system.currentTick + 4000;
  Vil.chronicle(vil, "The mine's worked out. They'll look for another place to dig.");
}
/** What of it goes into the village's store, by what it is there; the rest goes into the chest. */
const STORED = { "minecraft:raw_iron": "iron", "minecraft:coal": "coal", "minecraft:emerald": "emerald", "minecraft:raw_gold": "gold" };
want({
  id: "bring it up", who: (v) => v.job === MINER && v.vil && load(v) > 0, rest: 0, words: "bringing up what's been dug",
  score: (v, c) => (c.night || c.alarm ? 0 : load(v) >= FULL ? 64 : c.time > 10300 ? 58 : 0),
  run: function* (v) {
    const vil = v.vil;
    const m = vil.mine;
    const dim = v.entity.dimension;
    // (nothing's to come in where they've dug, overnight)
    if (m && v.run && !v.run.end && system.currentTick % 24000 && Vil.clock() % 24000 > 10300 && place(m, v.entity.location) && !mates(v, m, v.run).length && (yield* upTo(v, m, v.run))) yield* wallUp(v, v.run);
    const to = m?.chest ? Vil.at(m.chest) : m ? mouth(m) : Vil.middle(vil);
    Body.hold(v, "minecraft:raw_iron");
    if (!(yield* Body.goBeside(v, to, { tries: 3 }))) return false;
    yield* Body.face(v, H.mid(to));
    const box = m?.chest ? /** @type {any} */ (B.blockAt(dim, to)?.getComponent("minecraft:inventory"))?.container : undefined;
    if (box) U.sound(dim, "random.chestopen", H.mid(to), 0.6, 1);
    Body.setAct(v, "table");
    yield 30;
    for (const [id, n] of Object.entries(v.mind.bag ?? {})) {
      const store = STORED[id];
      // (a third of it stays in the chest, for whoever needs some)
      let put = box ? (store ? Math.floor(Number(n) / 3) : Number(n)) : 0;
      if (put) {
        try {
          put -= box.addItem(new ItemStack(id, Math.min(64, put)))?.amount ?? 0;
        } catch {
          put = 0;
        }
      }
      if (store) Vil.put(vil, store, Number(n) - put);
    }
    v.mind.bag = undefined;
    M.changed(v);
    Body.setAct(v, "none");
    if (box) U.sound(dim, "random.chestclosed", H.mid(to), 0.6, 1);
    S.remark(v, "hauled", {}, { chance: 0.8 });
    M.feel(v, "pride", 0.2, "I've had a good day's digging");
    yield 20;
    return true;
  },
});
/** How many rails are joined to one. @param {Dimension} dim @param {Vector3} at */
function rails(dim, at) {
  let n = 0;
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = -1; y <= 1; y++) if (/rail$/.test(B.idAt(dim, { x: at.x + x, y: at.y + y, z: at.z + z }))) n++;
  return n;
}
/** A cart they could have for the mine: nobody's in it, and it isn't on somebody's line. @param {any} v */
function spareCart(v) {
  const c = emptyCart(v.entity.dimension, v.entity.location, 60);
  return c && rails(c.dimension, B.blockPos(c.location)) <= 4 ? c : undefined;
}
want({
  id: "fetch the cart", who: (v) => v.job === MINER && v.vil?.mine?.head && !v.vil.mine.cart, rest: 1200, words: "bringing the cart to the mine",
  score: (v, c) => (!c.night && !c.alarm && spareCart(v) ? 62 : 0),
  run: function* (v) {
    const m = v.vil.mine;
    const dim = v.entity.dimension;
    const cart = spareCart(v);
    const to = P.spot(m, 6, 1, 3);
    if (!cart || !Vil.claim(v.vil, "cart", v, 1600)) return false;
    Body.hold(v, undefined);
    if (B.flat(cart.location, { x: to.x + 0.5, z: to.z + 0.5 }) > 2) {
      if (!(yield* Body.goTo(v, { ...B.blockPos(cart.location), r: 1.5 }, { tries: 2 }))) return false;
      S.remark(v, "cart", {}, { chance: 1.2 });
      Body.setAct(v, "carry");
      const beside = P.spot(m, 7, 1, 3);
      const way = Body.goTo(v, { ...beside, r: 1.2 }, { tries: 3, speed: Body.SPEED.stroll * 1.2 });
      for (let t = 0; ; t++) {
        const r = way.next();
        if (r.done) break;
        if (!cart.isValid) return false;
        const l = v.entity.location;
        const a = v.yaw * U.DEG;
        const at = { x: l.x - Math.sin(a) * 1.3, y: l.y, z: l.z + Math.cos(a) * 1.3 };
        const y = U.groundY(dim, Math.floor(at.x), Math.floor(at.z), Math.floor(l.y + 1.2), 3);
        try {
          cart.teleport({ ...at, y: y ?? l.y }, { rotation: { x: 0, y: B.wrap(v.yaw + 90) } });
        } catch {
          return false;
        }
        if (t % 24 === 0) U.sound(dim, "minecart.base", at, 0.25, 0.8);
        yield /** @type {number} */ (r.value);
      }
      Body.setAct(v, "none");
      if (!cart.isValid || B.flat(v.entity.location, H.mid(to)) > 5) return false;
    }
    cart.teleport({ x: to.x + 0.5, y: to.y + 0.1, z: to.z + 0.5 }, { rotation: { x: 0, y: m.r & 1 ? 0 : 90 } });
    U.sound(dim, "minecart.base", H.mid(to), 0.4, 1);
    Body.swing(v);
    m.cart = true;
    Vil.changed(v.vil);
    yield 20;
    return true;
  },
});
