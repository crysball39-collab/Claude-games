// A Smart Villager's mind. Each has ways of its own (brave or not, kind, curious, hard-working, cheerful, talkative),
// needs that grow (to eat, to rest, to talk, to have some fun), feelings that come from what happens to it and fade,
// and memories of what it's seen, heard and been told. It sees what's before its eyes and hears what's loud enough,
// and out of all that it decides what to do next: there's no path laid down for it anywhere. What it wants is in the
// other files (villager_life.js, villager_jobs.js...): each thing it might do says how much it'd like to right now, and
// it does what it wants most. It doesn't know that this is a game.
import { system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import { clearSight } from "./bot_senses.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import { settings } from "./villager_settings.js";
import * as Vil from "./villager_village.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("@minecraft/server").Dimension} Dimension */

export const rand = (n) => Math.floor(Math.random() * n);
/** @template T @param {readonly T[]} a @returns {T} */
export const pick = (a) => a[rand(a.length)];
const unit = (x) => Math.max(0, Math.min(1, x));
const round2 = (x) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- what it's like
const TRAITS = ["brave", "kind", "curious", "diligent", "cheerful", "chatty"];
/** How long each feeling takes to fade by half, in ticks. */
const FADE = { joy: 2400, sad: 6000, fear: 420, anger: 1600, pride: 4000, thanks: 6000 };
/** How fast each need grows from nothing to all there is, in ticks. */
const GROW = { food: 15000, rest: 20000, talk: 3600, fun: 7000 };
const KEY = "zt:mind";

/** A mind for somebody who's never had one. @param {any} v @param {{child?: boolean, parents?: any[]}} [o] */
export function born(v, o = {}) {
  const t = {};
  for (const k of TRAITS) {
    // (children take after their parents)
    const from = o.parents?.length ? pick(o.parents).mind.t[k] : 0.5;
    t[k] = round2(unit(0.1 + Math.random() * 0.8 + (from - 0.5) * 0.7));
  }
  if (v.job === V.JOB.guard) t.brave = Math.max(0.75, t.brave);
  if (v.job === V.JOB.nitwit) t.diligent = Math.min(0.5, t.diligent);
  const used = new Set([...Vil.people.values()].map((w) => w.mind?.n));
  let n = pick(V.NAMES);
  for (let k = 0; k < 30 && used.has(n); k++) n = pick(V.NAMES);
  return {
    n, t, q: rand(V.QUIRKS.length), p: round2(0.86 + Math.random() * 0.32), r: rand(1400) - 700, born: world.getDay() - (o.child ? 0 : 20 + rand(40)),
    f: { joy: [0.2, ""] }, w: { food: 0.2 + Math.random() * 0.4, rest: 0.2, talk: Math.random(), fun: Math.random() * 0.6 }, mem: [], rel: {}, k: {},
  };
}
/** What it was, if it's been one of these before. @param {Entity} e */
export function kept(e) {
  try {
    const raw = e.getDynamicProperty(KEY);
    if (!raw) return undefined;
    const m = JSON.parse(String(raw));
    if (!m?.n || !m.t) return undefined;
    for (const k of TRAITS) m.t[k] ??= 0.5;
    return { ...m, f: m.f ?? {}, w: { food: 0.3, rest: 0.2, talk: 0.4, fun: 0.3, ...m.w }, mem: m.mem ?? [], rel: m.rel ?? {}, k: m.k ?? {} };
  } catch {
    return undefined;
  }
}
/** @param {any} v */
export function save(v) {
  v.mindful = false;
  const m = v.mind;
  const tidy = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, typeof x === "number" ? round2(x) : x]));
  const rel = Object.fromEntries(Object.entries(m.rel).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 24).map(([k, x]) => [k, Math.round(x * 10) / 10]));
  const f = Object.fromEntries(Object.entries(m.f).filter(([, x]) => x[0] > 0.05).map(([k, x]) => [k, [round2(x[0]), x[1]]]));
  let out = JSON.stringify({ ...m, w: tidy(m.w), rel, f });
  while (out.length > 6000 && m.mem.length) {
    m.mem.splice(0, Math.ceil(m.mem.length / 3));
    out = JSON.stringify({ ...m, w: tidy(m.w), rel, f });
  }
  try {
    v.entity.setDynamicProperty(KEY, out);
  } catch {
    /* next time */
  }
}
/** Something to keep: saved within the minute. @param {any} v */
export const changed = (v) => void (v.mindful = true);

// ---------------------------------------------------------------- what it feels
/**
 * It feels something, and knows why ("the roof's done").
 * @param {any} v @param {"joy" | "sad" | "fear" | "anger" | "pride" | "thanks"} what @param {number} by @param {string} [why]
 */
export function feel(v, what, by, why = "") {
  const t = v.mind.t;
  const k = { joy: 0.6 + t.cheerful * 0.8, sad: 1.35 - t.cheerful * 0.6, fear: 1.5 - t.brave * 1.1, anger: 1.3 - t.kind * 0.7, pride: 1, thanks: 0.6 + t.kind * 0.8 }[what];
  const f = (v.mind.f[what] ??= [0, ""]);
  const n = by * k;
  if (n > 0 && why && (n >= f[0] * 0.5 || !f[1])) f[1] = why;
  f[0] = unit(f[0] + n);
  if (by > 0 && what === "joy" && v.mind.f.sad) v.mind.f.sad[0] *= 0.85;
  // (nobody's glad and frightened at once)
  if (by > 0 && (what === "fear" || what === "sad") && v.mind.f.joy) v.mind.f.joy[0] *= 1 - by * 0.6;
  v.mindful = true;
}
/** How strongly it feels something, 0 to 1. @param {any} v @param {string} what */
export const felt = (v, what) => v.mind.f[what]?.[0] ?? 0;
/** What it feels most, and why. @param {any} v @returns {{what: string, n: number, why: string}} */
export function strongest(v) {
  let best = { what: "calm", n: 0.22, why: "" };
  for (const [what, [n, why]] of Object.entries(v.mind.f)) if (n > best.n) best = { what, n, why };
  return best;
}
/** How that shows on its face. @param {any} v */
export function faceOf(v) {
  const s = strongest(v);
  if (s.what === "calm" || s.n < 0.3) return "calm";
  return { joy: "happy", pride: "happy", thanks: "happy", sad: "sad", fear: "afraid", anger: "angry" }[s.what] ?? "calm";
}

/** @param {any} v @param {string} need */
export const needs = (v, need) => v.mind.w[need] ?? 0;
/** @param {any} v @param {string} need @param {number} [by] */
export function eased(v, need, by = 1) {
  v.mind.w[need] = unit((v.mind.w[need] ?? 0) - by);
}

/** As time goes by: feelings fade, needs grow. @param {any} v @param {number} dt ticks since the last time */
function drift(v, dt) {
  for (const k of Object.keys(v.mind.f)) v.mind.f[k][0] *= Math.pow(0.5, dt / (FADE[k] ?? 2000));
  const w = v.mind.w;
  const asleep = v.pose === 2;
  w.food = unit(w.food + (dt / GROW.food) * (asleep ? 0.35 : 1));
  w.rest = unit(w.rest + (dt / GROW.rest) * (asleep ? -5 : 1));
  w.talk = unit(w.talk + (asleep ? 0 : (dt / GROW.talk) * (0.35 + v.mind.t.chatty)));
  w.fun = unit(w.fun + (asleep ? 0 : (dt / GROW.fun) * (v.child ? 2.5 : 1.2 - v.mind.t.diligent * 0.6)));
  if (w.food > 0.95) feel(v, "sad", 0.02, "I've had nothing to eat");
}

// ---------------------------------------------------------------- what it thinks of others
/** What somebody's known by: their name (with an @ before it if they aren't a villager). @param {Entity | any} who */
export function keyOf(who) {
  if (!who) return "";
  if (who.mind) return who.mind.n;
  try {
    return who.typeId === "minecraft:player" ? "@" + /** @type {any} */ (who).name : who.typeId === "zt:player" ? "@" + (who.nameTag || "that traveller") : Vil.people.get(who.id)?.mind.n ?? "";
  } catch {
    return "";
  }
}
/** @param {string} [key] */
export const nameOf = (key) => (key ?? "somebody").replace(/^@/, "");
/** How much it likes somebody, -10 to 10. @param {any} v @param {any} who */
export const likes = (v, who) => v.mind.rel[typeof who === "string" ? who : keyOf(who)] ?? 0;
/** @param {any} v @param {any} who @param {number} by */
export function warm(v, who, by) {
  const k = typeof who === "string" ? who : keyOf(who);
  if (!k) return;
  v.mind.rel[k] = Math.max(-10, Math.min(10, (v.mind.rel[k] ?? 0) + by * (by > 0 ? 0.6 + v.mind.t.kind * 0.8 : 1.3 - v.mind.t.kind * 0.5)));
  v.mindful = true;
}

// ---------------------------------------------------------------- what it remembers
/**
 * A memory: k what kind, t when (Vil.clock), w who or what it was about, x, z where, v how much it matters (0 to 1),
 * h who told it (left out if it was there itself), s something more.
 * @typedef {{k: string, t: number, w?: string, x?: number, z?: number, v: number, h?: string, s?: string, i: number}} Memory
 */
/** @param {any} v @param {string} k @param {{w?: string, at?: {x: number, z: number}, v?: number, h?: string, s?: string, t?: number}} [o] @returns {Memory} */
export function remember(v, k, o = {}) {
  const t = o.t ?? Vil.clock();
  const mem = v.mind.mem;
  // the same thing again, or still: it's one memory
  const same = mem.find((m) => m.k === k && m.w === o.w && Math.abs(t - m.t) < (o.h ? 12000 : 2400));
  if (same) {
    same.t = Math.max(same.t, t);
    same.v = Math.max(same.v, o.v ?? 0.3);
    if (!o.h) delete same.h;
    return same;
  }
  const m = { k, t, v: round2(o.v ?? 0.3), i: (v.mind.mi = ((v.mind.mi ?? 0) + 1) % 100000) };
  if (o.w) m.w = o.w;
  if (o.at) Object.assign(m, { x: Math.round(o.at.x), z: Math.round(o.at.z) });
  if (o.h) m.h = o.h;
  if (o.s) m.s = o.s;
  mem.push(m);
  if (mem.length > 26) {
    // what matters least, and is longest ago, is forgotten
    let worst = 0;
    let least = Infinity;
    mem.forEach((q, n) => {
      const w = q.v / (1 + (t - q.t) / 24000);
      if (w < least) {
        least = w;
        worst = n;
      }
    });
    mem.splice(worst, 1);
  }
  v.mindful = true;
  return /** @type {Memory} */ (m);
}
/** The latest memory of a kind, if it isn't longer ago than that. @param {any} v @param {string | RegExp} k @param {number} [within] ticks @param {string} [w] @returns {Memory | undefined} */
export function recall(v, k, within = Infinity, w) {
  const t = Vil.clock();
  let best;
  for (const m of v.mind.mem) {
    if ((typeof k === "string" ? m.k !== k : !k.test(m.k)) || (w !== undefined && m.w !== w) || t - m.t > within) continue;
    if (!best || m.t > best.t) best = m;
  }
  return best;
}
/** Something worth telling somebody, that it hasn't told them yet. @param {any} v @param {string} who (keyOf) @param {number} [least] @returns {Memory | undefined} */
export function news(v, who, least = 0.25) {
  const t = Vil.clock();
  let best;
  let most = 0;
  for (const m of v.mind.mem) {
    if (m.w === who || m.h === who || v.told?.has(who + ":" + m.i)) continue;
    const w = m.v / (1 + (t - m.t) / 18000);
    if (w > most && w > least) {
      best = m;
      most = w;
    }
  }
  return best;
}
/** It's told them that now. @param {any} v @param {string} who @param {Memory} m */
export function told(v, who, m) {
  v.told ??= new Set();
  if (v.told.size > 200) v.told.clear();
  v.told.add(who + ":" + m.i);
}

// ---------------------------------------------------------------- what it sees
/** What kind of thing it is to them. @param {any} s */
function kindOf(s) {
  if (s.type === "minecraft:player" || s.type === "zt:player") return "person";
  if (s.type === V.TYPE) return "ours";
  if (s.type === V.GOLEM) return "golem";
  if (s.type in V.MEAT) return "beast";
  if (Vil.monster(s)) return /titan|osmatron|asmodeus|ultima|crabulon|warden|wither$|lich|dragon/.test(s.type) ? "giant" : "monster";
  return "other";
}
const RANGE = { person: 20, ours: 14, golem: 20, beast: 16, monster: 26, giant: 64, other: 0 };
/** How bad each is to have near: what they've weapons against, and what nobody has. @param {any} s */
export function dread(s) {
  if (s.kind === "giant") return 1;
  return /creeper|ravager|warden|vindicator|witch|evoc/.test(s.type) ? 0.85 : /pillager|skeleton|stray|bogged|husk|drowned|enderman/.test(s.type) ? 0.7 : 0.6;
}

/** Something to call when a villager sees something for the first time: (v, seen). Others add to it. @type {Array<(v: any, s: any) => void>} */
export const onSight = [];

/**
 * Look and listen about (a few times a second). What it's aware of is in v.sees: [{e, id, type, kind, x, y, z, d, seen}], nearest first;
 * v.threat is the worst of it. It only sees what's in front of it and not behind a wall; a monster close by it hears.
 * @param {any} v @param {number} now
 */
export function sense(v, now) {
  const e = v.entity;
  const l = e.location;
  const from = Body.eye(v);
  const asleep = v.pose === 2;
  const dark = Vil.night();
  /** @type {any[]} */
  const sees = [];
  v.eyed ??= new Map();
  let rays = 3;
  for (const s of Vil.about(e.dimension, l)) {
    if (s.id === v.id) continue;
    const kind = kindOf(s);
    const far = RANGE[kind] * (dark && kind !== "giant" ? 0.7 : 1);
    if (!far) continue;
    const d = Math.hypot(s.x - l.x, s.y - l.y, s.z - l.z);
    if (d > far) continue;
    const old = v.eyed.get(s.id);
    let seen = false;
    if (asleep) {
      // (a groan at the window wakes the light sleepers)
      if ((kind === "monster" && d < 5) || kind === "giant") v.stirred = now;
      continue;
    }
    if (d < 3 || Math.abs(B.wrap(B.yawTo(l, s) - v.headYaw)) < 80) {
      if (old && now - old.at < 40) seen = old.seen;
      else if (rays > 0) {
        rays--;
        seen = clearSight(e.dimension, from, { x: s.x, y: s.y + (kind === "beast" ? 0.7 : 1.4), z: s.z });
        v.eyed.set(s.id, { at: now, seen });
      } else seen = !!old?.seen;
    } else if (old?.seen && now - old.at < 60) seen = true;
    const heard = !seen && (kind === "monster" || kind === "giant") && d < 9;
    if (!seen && !heard) continue;
    sees.push({ ...s, kind, d, seen });
  }
  if (v.eyed.size > 80) v.eyed.clear();
  sees.sort((a, b) => a.d - b.d);
  v.sees = sees;
  let threat;
  let worst = 0;
  for (const s of sees) {
    if (s.kind !== "monster" && s.kind !== "giant") continue;
    // (an enderman that's left alone leaves them alone)
    if (s.type === "minecraft:enderman" && s.d > 4) continue;
    const w = dread(s) * (s.kind === "giant" ? 1.5 : 1) / (4 + s.d);
    if (w > worst) {
      worst = w;
      threat = s;
    }
  }
  v.threat = threat;
  // (what it's never seen before, or not for a minute)
  v.met ??= new Map();
  for (const s of sees) {
    if (!s.seen) continue;
    const t = v.met.get(s.id);
    v.met.set(s.id, now);
    if (t !== undefined && now - t < 1200) continue;
    for (const fn of onSight) fn(v, s);
  }
  if (v.met.size > 120) for (const [k, t] of v.met) if (now - t > 1200) v.met.delete(k);
}
/** Does it see some entity right now? @param {any} v @param {string} id */
export const seesNow = (v, id) => v.sees?.some((s) => s.id === id && s.seen);

// ---------------------------------------------------------------- what it hears
/** How far each sound carries. */
const CARRIES = { boom: 64, cry: 22, bell: 72, hurt: 14, break: 12, place: 9, door: 7, shot: 16 };
/** What it does about something it's heard: (v, {kind, at, by, d}). Others add to it. @type {Array<(v: any, h: any) => void>} */
export const onSound = [];
/**
 * A sound, for everybody near enough.
 * @param {Dimension} dim @param {Vector3} p @param {keyof typeof CARRIES} kind @param {any} [by] the entity or villager that made it
 */
export function sound(dim, p, kind, by) {
  const far = CARRIES[kind];
  const now = system.currentTick;
  for (const v of Vil.people.values()) {
    if (v === by || (by && v.id === by.id) || !v.awake || !Vil.here(v) || v.entity.dimension.id !== dim.id) continue;
    const d = B.dist(v.entity.location, p);
    if (d > (v.pose === 2 ? far * 0.45 : far)) continue;
    const h = { kind, at: { x: p.x, y: p.y, z: p.z }, by, d, t: now };
    v.heard = h;
    if (v.pose === 2 && (kind === "boom" || kind === "bell" || kind === "cry" || d < 4)) v.stirred = now;
    for (const fn of onSound) fn(v, h);
  }
}

// ---------------------------------------------------------------- what it wants to do next
/**
 * Something it might do. who: who'd ever do it; score: how much it'd like to now (0: not at all; 20 is a passing fancy, 50 a day's work, 90 its life);
 * run: how it does it (a generator; `yield n` waits n ticks); words: what it says it's doing; still: it can be done without going anywhere;
 * own: only at its own village; rest: how long it won't think of it again after, in ticks
 * @typedef {{id: string, who?: (v: any) => any, score: (v: any, c: any) => number, run: (v: any, c: any) => Generator<number | undefined, any>,
 *   words: string | ((v: any) => string), still?: boolean, rest?: number}} Want
 */
/** @type {Want[]} */
export const wants = [];
/** @param {Want} w */
export const want = (w) => void wants.push(w);

/** What it's all about right now, for what it decides. @param {any} v @param {number} now */
export function circumstances(v, now) {
  const time = world.getTimeOfDay();
  const dim = v.entity.dimension;
  return {
    now, time, day: world.getDay(), vil: v.vil, night: Vil.night(time), rain: Vil.weather.rain && dim.id === "minecraft:overworld" && v.biome !== 1 && v.biome !== 3,
    // (each goes by its own clock: some are up before the others)
    own: time - v.mind.r, work: (time - v.mind.r > 700 && time - v.mind.r < 5600) || (time > 6900 && time < 10200), build: settings().build,
    at: v.entity.location, alarm: Vil.alarmed(v.vil),
  };
}

/** Is it doing something by that name? @param {any} v @param {string | RegExp} name */
export const doing = (v, name) => !!v.task && (typeof name === "string" ? v.task.name === name : name.test(v.task.name));
/** Have it do something from now on, and leave what it was doing. @param {any} v @param {string} name @param {Generator<number | undefined, any>} gen @param {number} prio @param {string | ((v: any) => string)} words */
export function start(v, name, gen, prio, words) {
  drop(v);
  v.task = { name, gen, prio, words, since: system.currentTick };
  v.wait = 0;
}
/** Leave off what it's doing (it tidies up after itself). @param {any} v */
export function drop(v) {
  const t = v.task;
  if (!t) return;
  v.task = undefined;
  try {
    t.gen.return(undefined);
  } catch (err) {
    // (it was in the middle of that itself: it ends by itself, then)
    if (!/already (running|executing)/.test(String(err))) U.trouble("a villager leaving off " + t.name, err);
  }
  settle(v);
}
/** Arms down, standing still. @param {any} v */
export function settle(v) {
  Body.stop(v);
  Body.setAct(v, "none");
  if (v.pose === 1 || v.pose === 3) Body.stand(v);
}
/** What it says it's doing. @param {any} v */
export function busyWith(v) {
  const t = v.task;
  if (!t) return pick(["nothing much", "having a think", "looking about me"]);
  return typeof t.words === "function" ? t.words(v) : t.words;
}

/** Make up its mind what to do. @param {any} v @param {number} now */
export function decide(v, now) {
  const c = circumstances(v, now);
  let best;
  let most = 4;
  v.lately ??= new Map();
  const stuck = (v.hemmed ?? 0) >= 2;
  for (const w of wants) {
    if (w.who && !w.who(v)) continue;
    if (stuck && !w.still) continue;
    let s = 0;
    const done = v.lately.get(w.id);
    if (done !== undefined && now < done) continue;
    try {
      s = w.score(v, c);
    } catch (err) {
      U.trouble("a villager thinking of " + w.id, err);
    }
    if (!(s > 0)) continue;
    // (nobody's the same from one hour to the next)
    s *= 0.85 + Math.random() * 0.3;
    if (s > most) {
      most = s;
      best = w;
    }
  }
  // (shut in somewhere, it has another look at whether it still is)
  if (stuck && Math.random() < 0.06) v.hemmed = 1;
  if (!best) {
    v.next = now + 30 + rand(40);
    return undefined;
  }
  const w = best;
  start(v, w.id, w.run(v, c), most, w.words);
  v.task.rest = w.rest;
  return w.id;
}

/** Go on with what it's doing, or find something to do. @param {any} v @param {number} now */
export function live(v, now) {
  const t = v.task;
  if (!t) {
    if (now >= (v.next ?? 0)) decide(v, now);
    return;
  }
  if (now < (v.wait ?? 0)) return;
  let r;
  try {
    r = t.gen.next();
  } catch (err) {
    U.trouble("a villager at " + t.name, err);
    r = { done: true, value: undefined };
  }
  if (v.task !== t) return;
  if (r.done) {
    v.task = undefined;
    v.lately ??= new Map();
    // (what came to nothing isn't tried again at once)
    v.lately.set(t.name, now + (r.value === false ? 300 + rand(300) : t.rest ?? 0));
    settle(v);
    v.next = now + 8 + rand(24);
  } else v.wait = now + Math.max(1, Number(r.value) || 1);
}

/** Once a second or so. @param {any} v @param {number} now */
export function mull(v, now) {
  const dt = now - (v.mulled ?? now - 20);
  v.mulled = now;
  drift(v, dt);
  Body.setMood(v, v.pose === 2 ? "calm" : faceOf(v));
}

// ---------------------------------------------------------------- how it puts where and when
const WINDS = ["south", "south-west", "west", "north-west", "north", "north-east", "east", "south-east"];
/** "by the bell", "to the north, past the wall" @param {any} v @param {{x?: number, z?: number}} p */
export function whereabouts(v, p) {
  if (p.x === undefined || p.z === undefined) return "";
  const q = { x: p.x, y: 0, z: p.z };
  const l = v.entity.location;
  const vil = v.vil;
  if (Math.hypot(q.x - l.x, q.z - l.z) < 7) return "right here";
  if (!vil) return "over to the " + WINDS[Math.round((((B.yawTo(l, q) % 360) + 360) % 360) / 45) % 8];
  const mid = Vil.middle(vil);
  const d = Math.hypot(q.x - mid.x, q.z - mid.z);
  if (d < 9) return vil.bells.length ? "by the bell" : "in the middle of the village";
  const near = vil.houses.find((h) => h.done && Math.hypot(q.x - h.x, q.z - h.z) < 9);
  if (near) return near.kind === "barracks" ? "by the barracks" : "by the new house";
  if (vil.mine && Math.hypot(q.x - vil.mine.x, q.z - vil.mine.z) < 12) return "by the mine";
  const wind = WINDS[Math.round((((B.yawTo(mid, q) % 360) + 360) % 360) / 45) % 8];
  if (d > vil.r + 4) return d > vil.r + 60 ? `a long way out to the ${wind}` : `out past the ${wind} side`;
  return `on the ${wind} side`;
}
/** "just now", "last night", "three days ago" @param {number} t */
export function whenWas(t) {
  const now = Vil.clock();
  const d = now - t;
  const days = Math.floor(now / 24000) - Math.floor(t / 24000);
  const h = ((t % 24000) + 24000) % 24000;
  if (d < 600) return "just now";
  if (d < 2400) return "a little while ago";
  const part = h < 5000 ? "morning" : h < 11500 ? "afternoon" : h < 13500 ? "evening" : "night";
  if (days === 0) return part === "night" ? "tonight" : "this " + part;
  if (days === 1) return part === "night" ? "last night" : "yesterday " + part;
  return days < 7 ? `${["", "", "two", "three", "four", "five", "six"][days]} days ago` : days < 14 ? "last week" : "a good while ago";
}
