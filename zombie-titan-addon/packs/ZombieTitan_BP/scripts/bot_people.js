// Players and people. Who's about and how they get on; keeping up with someone (at their pace, in
// their footsteps where there's no straight way, through portals, and out of their way); waiting
// where it was asked to; guarding someone, or a place; working beside someone (it sees what
// they're at, does the same, and hands them what it gets). And looking out for people: it warns
// them of a creeper behind them or a titan on its way, goes for what goes for them, brings them
// food when they're badly hurt, and knows where their things lie when they've died.
import { system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as Build from "./bot_build.js";
import * as C from "./bot_combat.js";
import * as D from "./bot_data.js";
import * as G from "./bot_gather.js";
import * as Inv from "./bot_inv.js";
import { called, line, listed, say, some } from "./bot_lines.js";
import * as P from "./bot_path.js";
import * as Sense from "./bot_senses.js";
import * as S from "./bot_skills.js";
import * as T from "./bot_travel.js";
import * as W from "./bot_world.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const m = D.mc;

// ---------------------------------------------------------------- who's about
/** Every live Player (bot.js says who they are). */
export const roster = { live: () => /** @type {any[]} */ ([]) };

/** Someone by name: a person in the game, or a Player. @param {string} name @returns {any} */
export function personNamed(name) {
  if (!name) return undefined;
  for (const p of world.getAllPlayers()) if (p.name === name) return p;
  return roster.live().find((b) => b.name === name)?.entity;
}
/** How much it likes someone: 3 and up is a friend, under 0 is not. @param {any} bot @param {string} name */
export const liking = (bot, name) => bot.friends[name] ?? 0;
/** @param {any} bot @param {string} name @param {number} by @param {number} [most] */
export function like(bot, name, by, most = 10) {
  const was = liking(bot, name);
  bot.friends[name] = by > 0 ? Math.max(was, Math.min(most, was + by)) : was + by;
}
/** Has someone been hitting it (it does nothing for them till they've said sorry)? @param {any} bot @param {Player} p */
export function cross(bot, p) {
  return bot.angry.has(p.id) || liking(bot, p.name) <= -0.9;
}
/** Is this one of the people it's with (it follows, guards or helps them), or a friend? @param {any} bot @param {string} name */
export function withThem(bot, name) {
  return bot.follow === name || bot.guard?.who === name || bot.helping?.who === name || liking(bot, name) >= 3;
}
/** The people near it (not Players), nearest first. @param {any} bot @param {number} r @returns {Player[]} */
export function peopleNear(bot, r) {
  const e = bot.entity;
  try {
    return e.dimension.getPlayers({ location: e.location, maxDistance: r }).sort((a, b) => B.dist(a.location, e.location) - B.dist(b.location, e.location));
  } catch {
    return [];
  }
}
/** One that's been said (by any of them) isn't said again for a while. */
const told = new Map();
/** @param {string} what @param {number} now @param {number} every */
function once(what, now, every) {
  if ((told.get(what) ?? -1e9) + every > now) return false;
  told.set(what, now);
  if (told.size > 200) told.delete(told.keys().next().value);
  return true;
}

/**
 * The ground someone's on, or over (in the middle of a jump, or flying). With `most`: undefined
 * when it's further down than that.
 * @param {any} p @param {number} [most] @returns {any}
 */
export function ground(p, most) {
  const l = p.location;
  try {
    if (p.isOnGround || p.isInWater || p.isClimbing) return { ...l };
  } catch {
    return { ...l };
  }
  const dim = p.dimension;
  const y0 = Math.floor(l.y + 0.05);
  for (let k = 0; k <= (most ?? 48); k++) {
    const id = B.idAt(dim, { x: l.x, y: y0 - k - 1, z: l.z });
    if (D.isFloor(id) || /water|lava/.test(id)) return { x: l.x, y: y0 - k, z: l.z };
  }
  return most === undefined ? { ...l } : undefined;
}
/** Are they up and about (not dead, and looking at the button to respawn)? @param {any} p */
export function upAndAbout(p) {
  try {
    return (p.getComponent("minecraft:health")?.currentValue ?? 20) > 0;
  } catch {
    return true;
  }
}
/** Are they in the water? @param {any} p */
function inWater(p) {
  try {
    return !!p.isInWater;
  } catch {
    return false;
  }
}
/** Where someone is from moment to moment, for something that goes to them (where they were last, once they're gone). @param {any} p @returns {Vector3} */
export function whereabouts(p) {
  let at = { ...p.location };
  let seen = -1;
  const look = () => {
    const now = system.currentTick;
    if (now === seen) return at;
    seen = now;
    try {
      if (p.isValid) at = ground(p);
    } catch {
      /* gone */
    }
    return at;
  };
  return { get x() { return look().x; }, get y() { return look().y; }, get z() { return look().z; } };
}
/** @param {any} p @param {any} bot */
function here(p, bot) {
  try {
    return p.isValid && p.dimension.id === bot.entity.dimension.id;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- their footsteps
/** Keep the way someone it's with went: with no straight way to them, it goes the way they did. @param {any} bot @param {any} p @param {number} now */
function footsteps(bot, p, now) {
  const dim = p.dimension.id;
  let t = bot.trail;
  if (!t || t.name !== p.name || t.dim !== dim) {
    // (they've gone to another dimension: where they went from is kept until it's after them)
    if (t && t.name === p.name) bot.lastTrail = t;
    t = bot.trail = { name: p.name, dim, pts: [] };
  }
  const last = t.pts[t.pts.length - 1];
  if (last && B.dist(last, p.location) < 1) return;
  // (jumping along, it's the ground they're over that counts; flying, nothing does)
  const l = ground(p, 3);
  if (!l || (last && B.dist(last, l) < 1)) return;
  // (a break in it - they died and came back, or teleported, or it was busy a while: there's no
  // telling the way from there, and the old steps only lead it back)
  if (last && B.dist(last, l) > 8) t.pts = [];
  t.pts.push({ x: l.x, y: l.y, z: l.z, at: now });
  if (t.pts.length > 100) t.pts.shift();
}
/**
 * Where to go next to get to them: straight to them, when they're near and nothing's in between;
 * else along the way they went, as far on as it can run straight to (it's a way that someone has
 * walked, and there's next to nothing to work out).
 * @param {any} bot @param {any} p @param {any} st
 */
function nextStep(bot, p, st) {
  const now = system.currentTick;
  const l = bot.entity.location;
  const to = ground(p);
  footsteps(bot, p, now);
  // (what it settled on holds for a moment, or till it's nearly there)
  if (st.step && now - st.stepAt < 8 && (st.step === "them" || B.flat(l, st.step) > 3.5)) return st.step === "them" ? to : st.step;
  const q = onTheirWay(bot, l, to, st);
  st.step = q ?? "them";
  st.stepAt = now;
  return q ?? to;
}
/** @param {any} bot @param {Vector3} l where it is @param {Vector3} to where they are @param {any} st @returns {Vector3 | undefined} a place on the way they went (undefined: straight to them) */
function onTheirWay(bot, l, to, st) {
  const dim = bot.entity.dimension;
  const p = { name: bot.trail?.name };
  const d = B.dist(l, to);
  const run = (q) => P.clearWay(dim, S.footing(bot), q, { drop: 2 });
  if (d < 5 || (d < 14 && run(to))) return undefined;
  const t = bot.trail;
  const pts = t?.name === p.name && t.dim === dim.id ? t.pts : [];
  if (pts.length < 4) return undefined;
  // how far along their way it is: the latest place of theirs near it
  let i = -1;
  for (let k = pts.length - 1; k >= 0; k--) {
    if (B.flat(pts[k], l) < 2.5 && Math.abs(pts[k].y - l.y) < 2.5) {
      i = k;
      break;
    }
  }
  if (i < 0) {
    let best = 24;
    for (let k = 0; k < pts.length; k++) {
      const d = B.dist(pts[k], l);
      if (d < best) {
        best = d;
        i = k;
      }
    }
    if (i < 0) return undefined;
  }
  // a dozen blocks on from there; or as far as it can run to
  let far = 0;
  let k = i;
  const at = [];
  for (; k < pts.length - 1 && far < 12; k++) {
    far += B.dist(pts[k], pts[k + 1]);
    at.push([k + 1, far]);
  }
  if (!at.length) return undefined;
  for (const reach of [12, 8, 5.5, 4]) {
    const c = at.filter(([, f]) => f <= reach + 1).pop();
    if (c && B.flat(pts[c[0]], l) >= 3.5 && run(pts[c[0]])) return pts[c[0]];
  }
  return B.flat(pts[k], l) < 3.5 ? undefined : pts[k];
}

// ---------------------------------------------------------------- keeping up
/** How near it keeps to someone it's with, and how far off they get before it sets out after them. */
const NEAR = 2.5;
const OFF = 4;

/** How fast they've been going, over the last moments. @param {any} p @param {any} st @param {number} now */
function theirPace(p, st, now) {
  if (st.paceAt === undefined || now - st.paceAt > 40) {
    st.paceAt = now;
    st.pacePos = { ...p.location };
    return (st.pace ??= 0);
  }
  if (now - st.paceAt >= 4) {
    const v = B.flat(p.location, st.pacePos) / (now - st.paceAt);
    st.pace = (st.pace ?? 0) * 0.4 + Math.min(v, 0.7) * 0.6;
    st.paceAt = now;
    st.pacePos = { ...p.location };
  }
  return st.pace ?? 0;
}

/**
 * How fast to go after them: at their pace once it's near, faster the further behind it is,
 * hopping along as it runs if they do.
 * @param {any} bot @param {any} p @param {any} st @returns {string | number}
 */
function pace(bot, p, st) {
  const now = system.currentTick;
  const d = B.flat(p.location, bot.entity.location);
  const v = theirPace(p, st, now);
  let sneaks = false;
  try {
    sneaks = p.isSneaking;
  } catch {
    sneaks = false;
  }
  bot.sneak = sneaks && d < 7;
  bot.hopping = d > 7 && v > 0.2 && bot.hunger > 6;
  if (bot.hunger <= 6) return "walk";
  if (d > 7) return "sprint";
  return Math.max(0.1, Math.min(B.SPEED.sprint, v + (d - NEAR - 0.6) * 0.06));
}

/** Nothing between it and them that what it throws would hit (a corner, a post)? @param {any} bot @param {Vector3} to their feet */
function openBetween(bot, to) {
  const dim = bot.entity.dimension;
  const l = bot.entity.location;
  const d = B.flat(l, to);
  const y = Math.max(l.y, to.y) + 1.2;
  const ux = (to.x - l.x) / (d || 1);
  const uz = (to.z - l.z) / (d || 1);
  for (let t = 0.3; t < d; t += 0.3) for (const side of [-0.2, 0.2]) if (!D.isPassable(B.idAt(dim, { x: l.x + ux * t - uz * side, y, z: l.z + uz * t + ux * side }))) return false;
  return true;
}
/**
 * Go to someone, wherever they are: after them as they move, through a portal if that's where they
 * went. True once it's with them; "wait" if they can't be got to now (they've left the game, or
 * are in a world it knows no way to); false if it can't get to them.
 * @param {any} bot @param {string} name @param {{near?: number, high?: number, level?: boolean, speed?: any, interrupt?: () => any}} [o]
 *   level: beside them on the ground they're on (not from the river below them), if there's a way
 * @returns {Generator<undefined, boolean | "wait">}
 */
export function* goToPerson(bot, name, o = {}) {
  let fails = 0;
  // (they've just died: it waits for them to be back, or it'd be handing things to nobody)
  for (let t = 0; t < 60; t++) {
    const p = personNamed(name);
    if (!p || upAndAbout(p)) break;
    if (t === 59) return "wait";
    B.stop(bot);
    yield* S.wait(10);
    if (o.interrupt?.()) return false;
  }
  // (down a mine, with them up there: out the way it came in)
  const them = personNamed(name);
  if (bot.covered && them && here(them, bot) && ground(them).y - bot.entity.location.y > 8) yield* S.backOut(bot, { to: ground(them), interrupt: o.interrupt });
  for (let k = 0; k < 40; k++) {
    if (o.interrupt?.()) return false;
    const p = personNamed(name);
    if (!p) return "wait";
    if (!here(p, bot)) {
      if (!(yield* toWorld(bot, p.dimension.id))) return "wait";
      yield;
      continue;
    }
    const to = whereabouts(p);
    const l = bot.entity.location;
    const d = B.dist(l, to);
    // (level: beside them, on the ground they're on, if it can get there)
    const level = o.level && !fails && k < 6;
    const high = o.high ?? (level ? 1.3 : 2.5);
    // (round a corner from them: right up to them)
    const near = level && B.flat(l, to) < 4 && !openBetween(bot, to) ? 0.9 : o.near ?? NEAR;
    if (B.flat(l, to) <= near && Math.abs(l.y - to.y) <= high && !(level && !bot.onGround)) {
      B.stop(bot);
      return true;
    }
    const before = d;
    let ok;
    if (d > 40) ok = yield* T.travel(bot, to, { r: 24, legs: 8 });
    else ok = yield* S.chase(bot, () => (here(p, bot) ? to : undefined), { near, high, level, ticks: level ? 200 : 400, speed: o.speed, interrupt: o.interrupt });
    if (ok) {
      if (level && !bot.onGround) yield* S.wait(4);
      continue;
    }
    const q = personNamed(name);
    if (q && here(q, bot) && before - B.dist(bot.entity.location, ground(q)) < 6 && ++fails >= 3) {
      if (d > 20 && turnUp(bot, q)) continue;
      B.stop(bot);
      return false;
    }
    yield* S.wait(5);
  }
  return false;
}

/** To another world by the portal it knows. True once it's there. @param {any} bot @param {string} dimId */
export function* toWorld(bot, dimId) {
  const from = bot.entity.dimension.id;
  if (from === dimId) return true;
  if (from === "minecraft:the_end" || dimId === "minecraft:the_end") return false;
  const near = bot.entity.location;
  const known = from === "minecraft:nether" ? bot.known.netherPortal : bot.known.portal;
  const portal = T.portalHere(bot) ?? S.findBlocks(bot.entity.dimension, near, [m("portal")], 16, 8)[0] ??
    (known?.dim === from ? known.pos : undefined) ?? W.recall("portal", from, near)[0]?.pos;
  if (!portal) return false;
  if (B.dist(near, portal) > 8 && !(yield* T.travel(bot, portal, { r: 4 }))) return false;
  return yield* T.usePortal(bot, portal);
}

/** Room for it to stand at a block: a floor, and nothing in the way. @param {any} dim @param {Vector3} p */
function roomy(dim, p) {
  const floor = B.idAt(dim, { ...p, y: p.y - 1 });
  if (!D.isFloor(floor) || /magma|cactus|campfire/.test(floor)) return false;
  for (const y of [p.y, p.y + 1]) {
    const k = D.blockInfo(B.idAt(dim, { ...p, y })).kind;
    if (k !== "air" && k !== "pass") return false;
  }
  return true;
}
/**
 * Left far behind by someone (on a horse, in the air), or with no way to them: it turns up again a
 * little way behind them, where they aren't looking.
 * @param {any} bot @param {any} p
 */
export function turnUp(bot, p) {
  const dim = p.dimension;
  const q = ground(p);
  if (p.location.y - q.y > 10) return false;
  let v;
  try {
    v = p.getViewDirection();
  } catch {
    return false;
  }
  const back = Math.atan2(-v.z, -v.x);
  for (const r of [14, 11, 17, 8]) {
    for (const a of [0, 0.5, -0.5, 1, -1]) {
      const x = Math.floor(q.x + Math.cos(back + a) * r);
      const z = Math.floor(q.z + Math.sin(back + a) * r);
      for (let dy = 3; dy >= -6; dy--) {
        const at = { x, y: Math.floor(q.y) + dy, z };
        if (!roomy(dim, at)) continue;
        try {
          bot.entity.teleport({ x: x + 0.5, y: at.y, z: z + 0.5 }, { dimension: dim });
        } catch {
          return false;
        }
        B.stop(bot);
        return true;
      }
    }
  }
  return false;
}

/** Whoever it follows, if they're in the game (after five minutes without them it's on its own again). @param {any} bot @param {number} now */
export function following(bot, now) {
  if (!bot.follow) return undefined;
  const p = personNamed(bot.follow);
  if (p) {
    bot.followGone = undefined;
    return p;
  }
  bot.followGone ??= now;
  if (now - bot.followGone > 6000) {
    bot.follow = null;
    bot.guard = null;
    bot.helping = null;
    bot.followGone = undefined;
  }
  return undefined;
}

/** Keep with someone: after them at their pace, and out of their way when they stop. @param {any} bot */
export function* followTask(bot) {
  const name = bot.follow;
  const st = {};
  const on = () => bot.follow === name && !bot.helping;
  try {
    while (on()) {
      const p = personNamed(name);
      if (!p) return true;
      G.doing(bot, (bot.guard?.who === name ? "guarding " : "following ") + name);
      if (bot.pinned && bot.guard?.who === name && here(p, bot) && (yield* cover(bot, p))) continue;
      if (bot.use === 3 && !bot.reflexUntil) B.setUse(bot, 0);
      if (bot.screens?.length && (yield* screenAway(bot, p))) continue;
      yield* keepWith(bot, p, st, on);
    }
  } finally {
    if (bot.use === 3) B.setUse(bot, 0);
    bot.sneak = false;
    bot.hopping = false;
  }
  return true;
}

/** What's near somebody that it can't help them with (a giant, a Warden...), if it has seen that in the last half a minute. @param {any} bot @param {Vector3} at */
const tooMuch = (bot, at) => Sense.seenWhere(bot, (s) => Sense.fearOf(bot, s) > 0 && B.dist(s.entity.location, at) < Sense.fearOf(bot, s) + 4, 600)[0];

/** A moment of keeping with someone. @param {any} bot @param {any} p @param {any} st what it keeps in mind about them meanwhile @param {() => boolean} on is it still to? */
function* keepWith(bot, p, st, on) {
  const now = system.currentTick;
  if (!here(p, bot)) {
    yield* afterThem(bot, p, st);
    return;
  }
  st.goneAt = undefined;
  const l = bot.entity.location;
  const to = ground(p);
  const d = B.flat(l, to);
  const far = B.dist(l, to);
  // they're with something it runs from: it waits for them out of that one's reach, and has another look every half a minute
  const dread = tooMuch(bot, to);
  if (dread) {
    st.farAt = undefined;
    if (once("off|" + bot.name + "|" + dread.entity.id, now, 6000)) say(bot, line(bot, "wait_off", { n: p.name }), { reply: true, delay: 20 });
    B.stop(bot);
    B.lookAtEntity(bot, p, 20, 1);
    yield* S.wait(10);
    return;
  }
  // left far behind, for a while
  if (far > 48) {
    st.farAt ??= now;
    if (now - st.farAt > 100 && turnUp(bot, p)) {
      st.farAt = undefined;
      yield* S.wait(5);
      return;
    }
  } else st.farAt = undefined;
  const v = theirPace(p, st, now);
  if (d > OFF || Math.abs(to.y - l.y) > 3 || (d > NEAR + 0.5 && v > 0.04)) {
    st.step = undefined;
    const where = () => (here(p, bot) ? nextStep(bot, p, st) : undefined);
    const ok = yield* S.chase(bot, where, { near: NEAR, high: 2.5, ticks: 200, maxNodes: 1500, digMost: 60, widen: true, speed: () => pace(bot, p, st),
      interrupt: () => !on() || (st.farAt === undefined ? B.dist(bot.entity.location, p.location) > 48 : system.currentTick - st.farAt > 100) });
    bot.hopping = false;
    if (ok) st.fails = 0;
    else if (here(p, bot) && B.dist(bot.entity.location, ground(p)) > NEAR + 1.5 && on()) {
      // no way to them: it looks at how to for a bit, says so, and in the end turns up some other way
      st.fails = (st.fails ?? 0) + 1;
      // (nor does the way they went get it there, then)
      bot.trail = undefined;
      if (st.fails === 4 && once("reach|" + bot.name, now, 2400)) say(bot, line(bot, "cant_reach", { n: p.name }), { reply: true });
      if (st.fails > 6 && B.dist(bot.entity.location, ground(p)) > 10 && turnUp(bot, p)) st.fails = 0;
      B.stop(bot);
      B.lookAtEntity(bot, p, 20, 1);
      yield* S.wait(Math.min(40, 5 * st.fails));
    }
    if (system.currentTick === now) yield;
    return;
  }
  // beside them, but still in the water, and they aren't: out of it
  if (bot.inWater && now >= (st.outAt ?? 0) && !inWater(p)) {
    st.outAt = now + 100;
    yield* S.ashore(bot, () => !on() || B.flat(bot.entity.location, p.location) > OFF + 2, to);
    if (system.currentTick === now) yield;
    return;
  }
  // beside them, but down in a hole or up on a ledge: level with them, if there's a way (it looks
  // for one once a place, and puts no blocks down for that)
  if (v < 0.04 && bot.onGround && Math.abs(to.y - l.y) > 1.3 && !(st.levelAt && B.dist(st.levelAt, to) < 2 && now < st.levelUntil)) {
    st.levelAt = { ...to };
    st.levelUntil = now + 900;
    yield* S.chase(bot, () => (here(p, bot) ? ground(p) : undefined), { near: NEAR, high: 1.2, ticks: 160, maxNodes: 1200, digMost: 60, noPlace: true, speed: "walk",
      interrupt: () => !on() || B.flat(bot.entity.location, p.location) > OFF + 3 });
    if (system.currentTick === now) yield;
    return;
  }
  // with them
  st.fails = 0;
  bot.hopping = false;
  let sneaks = false;
  try {
    sneaks = p.isSneaking;
  } catch {
    sneaks = false;
  }
  bot.sneak = sneaks;
  if (!giveWay(bot, p, st, v)) {
    if ((st.asideUntil ?? 0) < now) B.stop(bot);
    if (now >= (st.lookAt ?? 0)) {
      st.lookAt = now + 40 + Math.floor(Math.random() * 100);
      const k = Math.random();
      if (k < 0.45) B.lookAtEntity(bot, p, 20 + Math.floor(Math.random() * 30), 1);
      else if (k < 0.75) {
        // at what they're looking at
        try {
          const f = p.getViewDirection();
          const h = p.getHeadLocation();
          B.lookAt(bot, { x: h.x + f.x * 7, y: h.y + f.y * 7, z: h.z + f.z * 7 }, 40, 1);
        } catch {
          /* ignore */
        }
      }
    }
  }
  yield;
}

/**
 * Someone walks into it, or it stands where they're looking close by (between them and what
 * they're at): out of their way, to their side.
 * @param {any} bot @param {any} p @param {any} st @param {number} v how fast they go
 */
function giveWay(bot, p, st, v) {
  const now = system.currentTick;
  const l = bot.entity.location;
  const q = p.location;
  const d = B.flat(l, q);
  if (d > 2.6 || Math.abs(l.y - q.y) > 1.6 || (st.asideUntil ?? 0) > now) return (st.asideUntil ?? 0) > now;
  let f;
  try {
    f = p.getViewDirection();
  } catch {
    return false;
  }
  const h = Math.hypot(f.x, f.z) || 1;
  const fx = f.x / h;
  const fz = f.z / h;
  const ax = l.x - q.x;
  const az = l.z - q.z;
  const front = d > 0.1 ? (ax * fx + az * fz) / d : 1;
  // (looked at from a step off and standing still, they may want to talk to it)
  if (front < 0.75 || (v < 0.04 && d > 1.1 && !busyHands(bot, p, now))) return false;
  const side = ax * -fz + az * fx >= 0 ? 1 : -1;
  for (const s of [side, -side]) {
    const to = { x: q.x - fz * s * 2 - fx * 1.4, y: l.y, z: q.z + fx * s * 2 - fz * 1.4 };
    if (!P.clearWay(bot.entity.dimension, l, to, { drop: 1 })) continue;
    B.moveTo(bot, to, { speed: "walk", tol: 0.4 });
    st.asideUntil = now + 24;
    return true;
  }
  return false;
}
/** Have they broken or placed something in the last few seconds? @param {any} bot @param {any} p @param {number} now */
function busyHands(bot, p, now) {
  return bot.work?.who === p.name && now - bot.work.at < 100;
}

/** They've gone to another world: after them, by the portal they took or the one it knows. @param {any} bot @param {any} p @param {any} st */
function* afterThem(bot, p, st) {
  const now = system.currentTick;
  const dim = bot.entity.dimension;
  st.goneAt ??= now;
  const t = [bot.trail, bot.lastTrail].find((x) => x?.name === p.name && x.dim === dim.id);
  const last = t?.pts[t.pts.length - 1];
  const portal = last ? S.findBlocks(dim, last, [m("portal")], 6, 5)[0] : undefined;
  if (portal) {
    G.doing(bot, "going after " + p.name);
    if (B.dist(bot.entity.location, portal) > 40) yield* T.travel(bot, portal, { r: 6, legs: 12 });
    if (yield* T.usePortal(bot, portal)) return;
  } else if (last && dim.id === "minecraft:overworld" && p.dimension.id === "minecraft:the_end") {
    const f = Build.endFrame(dim, last);
    if (f && Build.endPortalOpen(dim, f.centre) && (yield* T.enterEndPortal(bot, f))) return;
  }
  if (yield* toWorld(bot, p.dimension.id)) return;
  if (now - st.goneAt > 1200) {
    bot.events.push({ kind: "lost_friend", name: p.name, at: now });
    bot.follow = null;
    if (bot.guard?.who) bot.guard = null;
    bot.helping = null;
    return;
  }
  yield* S.wait(20);
}

// ---------------------------------------------------------------- waiting, guarding a place
/** Wait where it was told to, looking about (sitting down after a while); or guard the place, going the rounds. @param {any} bot */
export function* stayTask(bot) {
  const at = bot.stay;
  const from = system.currentTick;
  let round = from + 200;
  try {
    while (bot.stay === at && at) {
      const dim = bot.entity.dimension;
      if (at.dim !== dim.id) {
        bot.stay = null;
        bot.guard = null;
        return false;
      }
      const guard = !!bot.guard?.pos;
      G.doing(bot, guard ? "guarding this place" : "waiting where it was asked to");
      const now = system.currentTick;
      const d = B.dist(at.pos, bot.entity.location);
      if (d > (guard ? 9 : 2.5)) {
        if (bot.pose === 4) B.setPose(bot, 0);
        if (!(yield* S.goTo(bot, { ...B.blockPos(at.pos), r: 0.8 }, { tries: 2, speed: d > 8 ? undefined : "walk" }))) yield* S.wait(40);
        continue;
      }
      if (guard && now >= round) {
        round = now + 160 + Math.floor(Math.random() * 240);
        const a = Math.random() * Math.PI * 2;
        const r = 3 + Math.random() * 4;
        yield* S.goTo(bot, { x: Math.floor(at.pos.x + Math.cos(a) * r), y: Math.floor(at.pos.y), z: Math.floor(at.pos.z + Math.sin(a) * r), r: 1.5 },
          { tries: 1, maxNodes: 400, noBuild: true, speed: "walk" });
      }
      B.stop(bot);
      const near = peopleNear(bot, 8)[0];
      if (near && Math.random() < 0.6) B.lookAtEntity(bot, near, 40, 1);
      // (a while in: it sits down)
      if (!guard && bot.pose === 0 && bot.onGround && !bot.inWater && now - from > 700 && !Sense.seenWhere(bot, (s) => Sense.isThreat(bot, s), 200).length) B.setPose(bot, 4);
      yield* S.wait(20);
    }
  } finally {
    if (bot.pose === 4) B.setPose(bot, 0);
  }
  return true;
}

// ---------------------------------------------------------------- fighting beside someone
/** Something it won't take on by itself, whoever it's after. @param {Entity} e */
export const tooStrong = (e) => Sense.DREAD.has(e.typeId) || e.typeId === "zt:ultima_iron_golem" || e.typeId === "minecraft:ender_dragon";

/** Has someone it's hitting back had enough: they've left off, or they're all but dead? @param {any} bot @param {any} p */
export function enough(bot, p) {
  const h = bot.hitsFrom?.[p.name];
  const now = system.currentTick;
  return !h || !p.isValid || now - h.at > 120 || B.health({ entity: p }) <= (liking(bot, p.name) >= 1 ? 8 : 6);
}
/** Over and done with, as far as it's concerned. @param {any} bot @param {any} p */
export function makePeace(bot, p) {
  if (!bot.angry.delete(p.id)) return;
  if (bot.lastAttacker?.id === p.id) bot.lastAttacker = undefined;
  try {
    if (!p.isValid || B.health({ entity: p }) <= 0) return;
    const h = bot.hitsFrom?.[p.name];
    if (h && system.currentTick - (h.ended ?? -1e9) < 400) return;
    if (h) h.ended = system.currentTick;
    say(bot, line(bot, B.health({ entity: p }) <= 8 ? "had_enough" : "calm_again", { n: p.name }), { reply: true });
  } catch {
    /* ignore */
  }
}
/**
 * Has a fight led it too far from whoever it's with (or the place it guards)? It lets that one go.
 * @param {any} bot @param {Entity} t @param {number} [slack] how much sooner than that
 */
export function tooFarOff(bot, t, slack = 0) {
  const g = bot.guard;
  let at;
  if (g && !g.who) at = g.dim === bot.entity.dimension.id ? g.pos : undefined;
  else {
    const p = personNamed(g?.who ?? bot.helping?.who ?? bot.follow ?? "");
    if (p && here(p, bot)) at = p.location;
  }
  if (!at) return false;
  // (what shoots does it from fifteen blocks: it has to be got at out there)
  const most = (g ? 15 : 22) + (C.RANGED.has(t.typeId) ? 6 : 0) - slack;
  return B.dist(bot.entity.location, at) > most && B.dist(t.location, at) > most - 2;
}

/**
 * Have those it guards walked on, away from this one (which is no danger to them there)? A guard
 * goes with them.
 * @param {any} bot @param {Entity} t
 */
export function goneOn(bot, t) {
  const p = bot.guard?.who ? personNamed(bot.guard.who) : undefined;
  if (!p || !here(p, bot)) return false;
  const l = bot.entity.location;
  // (looking for a way to something that shoots, it doesn't go right out of their sight)
  if (C.RANGED.has(t.typeId)) return B.dist(l, p.location) > 17 && B.dist(t.location, l) > 6;
  return B.dist(t.location, p.location) > 11 && B.dist(l, p.location) > 9 && B.dist(t.location, l) > 4;
}

/**
 * Is something at whoever (or whatever) it guards, while it's busy with this one further off?
 * @param {any} bot @param {Entity} t
 */
export function neededThere(bot, t) {
  const now = system.currentTick;
  const g = bot.guard;
  if (!g) return false;
  const f = foeFor(bot, now, (e) => {
    try {
      return e.isValid && C.alive(e) && (bot.ignore?.get(e.id) ?? 0) < now;
    } catch {
      return false;
    }
  });
  const at = bot.ward?.pos;
  return !!f && !!at && f.id !== t.id && B.dist(f.location, at) < 5 && B.dist(t.location, at) > 6;
}

/** Has whoever it stood up for gone on, and left this one behind (it can't hurt them from there)? @param {any} bot @param {Entity} e */
function leftBehind(bot, e) {
  const p = personNamed(bot.defendWho ?? "");
  if (!p || !here(p, bot)) return false;
  const d = B.dist(e.location, p.location);
  return d > (C.RANGED.has(e.typeId) ? 18 : 13) && B.dist(e.location, bot.entity.location) > 3.5;
}

/**
 * A foe that isn't after it: what goes for a friend (or a friend goes for), and what comes near
 * someone or somewhere it guards.
 * @param {any} bot @param {number} now @param {(e: Entity) => boolean} ok is it still there to be fought?
 * @returns {Entity | undefined}
 */
export function foeFor(bot, now, ok) {
  const l = bot.entity.location;
  const g = bot.guard;
  const due = now - (bot.guardAt ?? -99) >= 10;
  let at;
  if (g && due) {
    // where they (or it) are now
    if (g.who) {
      const p = personNamed(g.who);
      if (p && here(p, bot) && upAndAbout(p)) at = p.location;
    } else if (g.dim === bot.entity.dimension.id) at = g.pos;
    bot.ward = at ? { at: now, pos: { ...at } } : undefined;
  }
  if (bot.defend) {
    // (once they've left it far behind, it's no matter any more)
    if (ok(bot.defend) && !tooStrong(bot.defend) && B.dist(bot.defend.location, l) < 24 && !leftBehind(bot, bot.defend)) return bot.defend;
    bot.defend = undefined;
  }
  if (!g) return undefined;
  if (due) {
    bot.guardAt = now;
    bot.guardFoe = undefined;
    if (at && B.dist(at, l) < 32) {
      const r = g.who ? 11 : 14;
      let best = Infinity;
      let near = [];
      try {
        near = bot.entity.dimension.getEntities({ location: at, maxDistance: 16 });
      } catch {
        near = [];
      }
      for (const e of near) {
        // (what shoots does it from further off)
        if (B.dist(e.location, at) > r && !C.RANGED.has(e.typeId)) continue;
        const kind = Sense.kindOf(e);
        if ((kind !== "hostile" && !(kind === "neutral" && bot.angry.has(e.id))) || tooStrong(e) || bot.peace?.includes(e.typeId) || !ok(e)) continue;
        const d = B.dist(e.location, at) + (C.RANGED.has(e.typeId) ? -3 : 0);
        if (d >= best) continue;
        // (through the wall of a cave nobody's after anybody)
        const h = { x: e.location.x, y: e.location.y + 1.2, z: e.location.z };
        if (!Sense.clearSight(e.dimension, B.eye(bot), h) && !Sense.clearSight(e.dimension, { x: at.x, y: at.y + 1.5, z: at.z }, h)) continue;
        best = d;
        bot.guardFoe = e;
      }
    }
  }
  return bot.guardFoe && ok(bot.guardFoe) ? bot.guardFoe : undefined;
}

/**
 * Something shooting at whoever it guards that it can't get at (across a river, up a cliff): it
 * says so, and keeps it in mind. @param {any} bot @param {Entity} e
 */
export function cantGetAt(bot, e) {
  const name = bot.guard?.who;
  const p = name ? personNamed(name) : undefined;
  if (!p || !here(p, bot) || !C.alive(e)) return;
  bot.pinned = { e, until: system.currentTick + 400 };
  bot.ignore.set(e.id, system.currentTick + 300);
  if (once("archer|" + bot.name, system.currentTick, 900)) say(bot, line(bot, "archer", { n: name, x: e.typeId.replace(/^\w+:/, "").replace(/_/g, " ") }), { reply: true });
}
/** Is it still shooting at them from there? @param {any} bot @param {any} p */
function pinned(bot, p) {
  const e = bot.pinned?.e;
  if (!e) return undefined;
  let there = false;
  try {
    there = system.currentTick < bot.pinned.until && e.isValid && C.alive(e) && B.dist(e.location, p.location) < 18 && upAndAbout(p);
  } catch {
    there = false;
  }
  if (!there) bot.pinned = undefined;
  return there ? e : undefined;
}
/**
 * In front of whoever it guards, its shield up to what's shooting at them: a moment of it.
 * False if there's something else to do. @param {any} bot @param {any} p
 */
function* cover(bot, p) {
  const e = pinned(bot, p);
  if (!e || Inv.getEquip(bot, "Offhand")?.typeId !== m("shield")) return false;
  const l = bot.entity.location;
  const q = ground(p);
  const d = Math.max(0.5, B.flat(q, e.location));
  // (close in front of them, closer when it comes from high up: it'd go over its head)
  const gap = Math.max(0.65, 1.2 - Math.max(0, (e.location.y - q.y) / d) * 0.6);
  const at = { x: q.x + ((e.location.x - q.x) / d) * gap, y: q.y, z: q.z + ((e.location.z - q.z) / d) * gap };
  // (on a ledge there may be nothing to stand on there)
  if (!D.isFloor(B.idAt(bot.entity.dimension, { x: at.x, y: q.y - 0.5, z: at.z })) || !D.isPassable(B.idAt(bot.entity.dimension, { x: at.x, y: q.y + 0.5, z: at.z }))) return false;
  const off = B.flat(l, at);
  if (off > 5 || Math.abs(l.y - q.y) > 1.6) return false;
  if (off > 0.3) B.moveTo(bot, at, { speed: off > 1.5 ? "sprint" : "walk", tol: 0.2 });
  else B.stop(bot);
  if (off < 2 && bot.use !== 3) B.setUse(bot, 3);
  B.lookAt(bot, { x: e.location.x, y: e.location.y + 1.4, z: e.location.z }, 6, 5);
  yield;
  return true;
}

/**
 * What it put up in the way of an archer's arrows: away again, a block at a time, once that one's
 * dead or gone and it's quiet. (What it hasn't the tool for, or has left behind, stays.)
 * False if there's nothing to do about it now. @param {any} bot @param {any} p
 */
function* screenAway(bot, p) {
  const l = bot.entity.location;
  const e = bot.screenFrom;
  if (bot.pinned || system.currentTick - bot.screenAt < 100 || C.foesNear(bot, 16).length) return false;
  try {
    if (e?.isValid && C.alive(e) && B.dist(e.location, p.location) < 28) return false;
  } catch {
    /* gone */
  }
  const c = bot.screens.pop();
  const dim = bot.entity.dimension;
  const id = B.idAt(dim, c);
  if (B.dist(l, c) > 12 || !bot.placed.has(S.placedKey(dim, c)) || D.isPassable(id) || !Inv.canHarvestWith(bot, id)) return false;
  yield* S.mineBlock(bot, c);
  yield;
  return true;
}

// ---------------------------------------------------------------- working beside someone
/** @param {string} id */
function kindOfWork(id) {
  if (/_log$|_stem$|_wood$/.test(id)) return "log";
  if (/_ore$|ancient_debris/.test(id)) return "ore";
  if (/^minecraft:(wheat|carrots|potatoes|beetroot|nether_wart|melon_block|pumpkin)$/.test(id)) return "crop";
  if (/^minecraft:(stone|cobblestone|deepslate|cobbled_deepslate|granite|diorite|andesite|tuff|netherrack|blackstone|basalt|end_stone|calcite|dripstone_block|sandstone)$/.test(id)) return "rock";
  if (/^minecraft:(dirt|grass_block|coarse_dirt|sand|red_sand|gravel|clay|snow|snow_layer|podzol|mud|soul_sand|soul_soil)$/.test(id)) return "soil";
  return "other";
}
/**
 * Someone broke (or placed) a block: the Players about see what they're at.
 * @param {Player} p @param {string} id @param {Vector3} pos @param {"break" | "place"} how
 */
export function sawWork(p, id, pos, how) {
  const now = system.currentTick;
  for (const bot of roster.live()) {
    try {
      if (bot.entity.dimension.id !== p.dimension.id || B.dist(bot.entity.location, pos) > 24) continue;
    } catch {
      continue;
    }
    const kind = kindOfWork(id);
    const w = bot.work;
    const same = w && w.who === p.name && w.how === how && w.kind === kind && now - w.at < 600;
    bot.work = { who: p.name, id, kind, how, pos: { ...pos }, at: now, n: same ? w.n + 1 : 1 };
    // a friend at it for a while: want a hand?
    if (bot.follow === p.name && !bot.helping && !(bot.asked && now - bot.asked.at < 700) && !bot.guard && bot.work.n >= (how === "place" ? 12 : 6) && kind !== "other" && how === "break" &&
      now - (bot.offered ?? -1e9) > 9000 && once("offer|" + p.name, now, 6000)) {
      bot.offered = now;
      const text = line(bot, "want_help", { n: p.name });
      bot.asked = { who: p.name, at: now, intent: { act: "help" }, text };
      say(bot, text, { reply: true });
    }
  }
}

const RUBBLE = /^minecraft:(?:dirt|gravel|sand|red_sand|flint|andesite|diorite|granite|tuff|cobblestone|cobbled_deepslate)$/;
/** Beside someone, doing what they do. @param {any} bot */
export function* helpTask(bot) {
  const h = bot.helping;
  const st = {};
  const name = h.who;
  /** what it had of everything before, to know what it got for them */
  let before = tally(bot);
  const on = () => bot.helping === h;
  try {
    while (on()) {
      const p = personNamed(name);
      if (!p) return true;
      G.doing(bot, "helping " + name);
      const now = system.currentTick;
      const w = bot.work?.who === name && now - bot.work.at < 900 ? bot.work : undefined;
      if (w) h.kind = w.kind;
      // (the dirt and stones out of its own way are nothing to them)
      const got = gains(before, tally(bot)).filter(([id]) => h.kind === "rock" || h.kind === "soil" || !RUBBLE.test(id));
      const n = got.reduce((s, [, k]) => s + k, 0);
      const near = here(p, bot) ? B.dist(bot.entity.location, ground(p)) : Infinity;
      // enough to be worth handing over; or they've stopped, and wait for it
      if (n && here(p, bot) && now >= (h.later ?? 0) && (n >= 16 || !w || now - w.at > 300)) {
        h.later = now + 300;
        if ((yield* goToPerson(bot, name, { level: true, interrupt: () => !on() })) === true && (yield* tillTheyStop(bot, p, 160, on))) {
          let gave = 0;
          for (const [id, k] of got) gave += yield* handOver(bot, p, id, k);
          h.gave = (h.gave ?? 0) + gave;
          if (gave) say(bot, line(bot, "here_you_go", { x: listed(got.map(([id, k]) => some(k, id))), n: name }), { reply: true });
          // (they've gone on: the rest once it's with them again)
          if (gave < n) h.later = now + 20;
          else before = tally(bot);
        }
        if (system.currentTick === now) yield;
        continue;
      }
      if (near > 18) {
        yield* keepWith(bot, p, st, on);
        continue;
      }
      if (w && w.at !== h.idleFor && (yield* work(bot, p, w, h))) continue;
      // nothing to do just now for what they do: near them, till there is
      if (w) h.idleFor = w.at;
      for (let t = 0; t < 40 && on() && here(p, bot); t++) yield* keepWith(bot, p, st, on);
      if (system.currentTick === now) yield;
    }
  } finally {
    bot.sneak = false;
    bot.hopping = false;
  }
  return true;
}

/** @param {any} bot @returns {Map<string, number>} */
export function tally(bot) {
  const out = new Map();
  for (const { item } of Inv.stacks(bot)) out.set(item.typeId, (out.get(item.typeId) ?? 0) + item.amount);
  return out;
}
/** What it has more of than before (not tools, not what it lives off). @param {Map<string, number>} a @param {Map<string, number>} b @returns {Array<[string, number]>} */
export function gains(a, b) {
  const out = [];
  for (const [id, n] of b) {
    const k = n - (a.get(id) ?? 0);
    if (k > 0 && D.toolInfo(id).type === "hand" && !D.armorInfo(id) && !/torch|crafting_table|_sapling$|stick$/.test(id)) out.push(/** @type {[string, number]} */ ([id, k]));
  }
  return out;
}

/**
 * Something to do for what someone's at: another tree, the ore it sees, more of the rock or soil
 * they're clearing, the rest of the field; or more of the blocks they're building with.
 * True if it did something.
 * @param {any} bot @param {any} p @param {any} w what it saw them do @param {any} h
 */
function* work(bot, p, w, h) {
  const dim = bot.entity.dimension;
  const at = p.location;
  const near = (q, r) => B.flat(q, at) < r && Math.abs(q.y - at.y) < 10;
  if (w.how === "place") {
    // building: keep them in blocks
    let left = 0;
    try {
      const c = p.getComponent("minecraft:inventory")?.container;
      for (let i = 0; c && i < c.size; i++) if (c.getItem(i)?.typeId === w.id) left += c.getItem(i).amount;
    } catch {
      return false;
    }
    if (left > 24 || w.n < 3) return false;
    if (G.SOURCES[w.id]?.dim || (!G.SOURCES[w.id] && !D.recipeFor(w.id))) return false;
    if (!(h.fetched ?? new Set()).has(w.id)) {
      (h.fetched ??= new Set()).add(w.id);
      say(bot, "you're running out of " + called(w.id) + ", I'll get you more", { reply: true });
    }
    const own = Inv.count(bot, w.id);
    yield* G.obtain(bot, w.id, own + 32, { deadline: system.currentTick + 3600 });
    return Inv.count(bot, w.id) > own;
  }
  if (w.kind === "log") {
    // not the one they're cutting; or, if it's the only one about, that one with them
    const tree = yield* G.seek(bot, G.SOURCES.log.blocks, 16, undefined, (q) => B.flat(q, w.pos) <= 1.5 || !near(q, 22));
    if (tree) return (yield* G.fellTree(bot, tree, G.SOURCES.log.blocks)) > 0;
    const same = yield* G.seek(bot, G.SOURCES.log.blocks, 6);
    return !!same && (yield* S.mineBlock(bot, same));
  }
  if (w.kind === "crop") return yield* G.harvestCrops(bot);
  if (w.kind === "ore" || w.kind === "rock") {
    const ore = G.pickTier(bot) >= 1 ? G.nextBlock(bot, G.GOOD_ORES, 12, 5) : undefined;
    if (ore && near(ore, 20)) return (yield* G.mineCluster(bot, ore, G.GOOD_ORES, 16)) > 0;
  }
  if (w.kind === "rock" || w.kind === "soil") {
    // the same stuff, by where they're digging
    const block = S.findBlocks(dim, w.pos, [w.id], 5, 3).find((q) => B.flat(q, at) > 1.3 && !S.protector(bot)(q.x, q.y, q.z, w.id) && G.noticed(bot, q) &&
      (B.flat(q, bot.entity.location) > 0.8 || q.y >= bot.entity.location.y));
    if (block) return yield* S.mineBlock(bot, block);
  }
  return false;
}

// ---------------------------------------------------------------- handing things over
/** Turned to someone (its body too: that's the way it throws). @param {any} bot @param {any} p */
export function* turnTo(bot, p) {
  B.stop(bot);
  B.lookAtEntity(bot, p, 40, 4);
  for (let t = 0; t < 12; t++) {
    let yaw = 0;
    try {
      yaw = B.yawTo(bot.entity.location, p.location);
    } catch {
      return;
    }
    if (Math.abs(B.wrap(yaw - bot.yaw)) < 12 && Math.abs(B.wrap(yaw - bot.headYaw)) < 12) return;
    bot.yaw = B.wrap(bot.yaw + Math.max(-25, Math.min(25, B.wrap(yaw - bot.yaw))));
    yield;
  }
}
/** Close enough to throw them something? @param {any} bot @param {any} p */
function beside(bot, p) {
  if (!here(p, bot) || !upAndAbout(p)) return false;
  const l = bot.entity.location;
  const q = ground(p);
  return B.flat(l, q) < 4 && Math.abs(l.y - q.y) < 3;
}
/**
 * With someone who's on their way somewhere, till they stand still (nobody throws things after a
 * person running by): so long at the most. Are they beside it then?
 * @param {any} bot @param {any} p @param {number} [most] @param {() => boolean} [on]
 */
export function* tillTheyStop(bot, p, most = 160, on = () => true) {
  const st = {};
  const until = system.currentTick + most;
  let at = system.currentTick;
  let was;
  let calm = 0;
  while (here(p, bot) && upAndAbout(p) && on()) {
    const now = system.currentTick;
    const q = ground(p);
    if (was) calm = B.flat(q, was) > 0.07 * (now - at) ? 0 : calm + now - at;
    if (calm >= 3 || now >= until) break;
    was = { x: q.x, z: q.z };
    at = now;
    if (!calm && now > until - most + 3) yield* keepWith(bot, p, st, on);
    if (system.currentTick === now) yield;
  }
  return beside(bot, p);
}
/**
 * Give someone beside it up to n of a thing: the very things it has (a worn pickaxe, an enchanted
 * book), thrown to them one stack at a time. Returns how many it gave (not all, if they walk off).
 * @param {any} bot @param {any} p @param {string | ((id: string) => boolean)} want @param {number} n
 */
export function* handOver(bot, p, want, n) {
  let gave = 0;
  yield* turnTo(bot, p);
  while (gave < n && beside(bot, p)) {
    // (not off its back or out of its hand, if it has another)
    const s = Inv.stacks(bot).filter((x) => Inv.matches(x.item.typeId, want)).sort((a, b) => Number(typeof a.slot === "string") - Number(typeof b.slot === "string"))[0];
    if (!s) break;
    const it = Inv.takeSlot(bot, s.slot);
    if (!it) break;
    const k = Math.min(it.amount, n - gave);
    if (k < it.amount) {
      const rest = it.clone();
      rest.amount = it.amount - k;
      it.amount = k;
      Inv.add(bot, rest);
    }
    // (where it'd fall off a ledge or into a river, or stay lying on a block between them, it
    // puts it at their feet)
    const l = bot.entity.location;
    const q = ground(p);
    const far = B.flat(l, q);
    const falls = [0.7, 1, 1.35].some((k) => {
      const at = { x: l.x + (q.x - l.x) * k, z: l.z + (q.z - l.z) * k };
      return ![1, 0, -1, -2].some((dy) => D.isFloor(B.idAt(bot.entity.dimension, { ...at, y: q.y + dy - 0.5 })));
    }) || [0.6, 0.8].some((k) => !D.isPassable(B.idAt(bot.entity.dimension, { x: l.x + (q.x - l.x) * k, y: q.y + 0.5, z: l.z + (q.z - l.z) * k })));
    const ent = Inv.drop(bot, it, true, falls || far < 1 ? { at: q } : { far });
    if (ent) {
      const now = system.currentTick;
      bot.tossed.set(ent.id, now + 6000);
      // (how it goes on with these is seen to below)
      const h = bot.handed?.who === p.name ? bot.handed : (bot.handed = { who: p.name, ids: [], times: 0, at: now });
      h.ids.push(ent.id);
      h.at = now;
      h.times = bot.job?.kind === "back" ? bot.job.times : 0;
    }
    B.swing(bot);
    gave += k;
    yield* S.wait(5);
  }
  return gave;
}

/** The items of these that still lie there. @param {string[]} ids @returns {Entity[]} */
export function lying(ids) {
  const out = [];
  for (const id of ids) {
    try {
      const e = world.getEntity(id);
      if (e?.isValid) out.push(e);
    } catch {
      /* picked up */
    }
  }
  return out;
}
/** What it threw to someone who'd walked on, and that still lies there: it goes and gets it, and takes it to them. @param {any} bot @param {number} now */
function leftLying(bot, now) {
  const h = bot.handed;
  if (!h || now - h.at < 80) return;
  const left = lying(h.ids);
  if (!left.length || now - h.at > 3000) {
    bot.handed = undefined;
    return;
  }
  const p = personNamed(h.who);
  // (they're by it still: it's theirs to pick up. But not if it has lain there for a while)
  const by = now - h.at < 240 ? 8 : 3;
  if (!p || !here(p, bot) || !upAndAbout(p) || left.some((e) => B.dist(e.location, p.location) < by)) return;
  const l = left[0].location;
  bot.handed = undefined;
  jobs.add(bot, { kind: "back", who: h.who, ids: left.map((e) => e.id), dim: p.dimension.id, pos: { x: l.x, y: l.y, z: l.z }, times: h.times + 1 });
}

// ---------------------------------------------------------------- looking out for people
/** What it does for a person of its own accord, put in with the rest it has to do (bot_jobs.js says how). */
export const jobs = { add: /** @type {(bot: any, job: any) => boolean} */ (() => false) };

/** Now and then: how are the people about doing? @param {any} bot @param {number} now */
export function lookOut(bot, now) {
  leftLying(bot, now);
  const near = peopleNear(bot, 30);
  if (!near.length) return;
  const who = bot.follow ?? bot.helping?.who;
  for (const p of near) {
    if (p.name === who) footsteps(bot, p, now);
    if (cross(bot, p)) continue;
    let mode = "";
    try {
      mode = String(p.getGameMode?.() ?? "");
    } catch {
      mode = "";
    }
    if (/creative|spectator/i.test(mode)) {
      notice(bot, p, now);
      continue;
    }
    const at = p.location;
    // something nobody should be near
    const dread = Sense.seenWhere(bot, (s) => Sense.fearOf(bot, s) > 0 && B.dist(s.entity.location, at) < Sense.fearOf(bot, s), 40)[0];
    if (dread && once("dread|" + p.name + "|" + dread.entity.id, now, 2400)) {
      say(bot, line(bot, "run_from", { n: p.name, x: "a " + D.mobName(dread.typeId) }).replace(/\b[Aa] (?=The |Seek|Rush|Ambush|Crabulon|Magmatizm|Soul Magmatizm|Osmatron|Asmodeus)/, "").replace(/\ba (?=[AEIOU])/, "an "), { reply: true, delay: 6 });
    }
    // a creeper they can't see
    const creeper = Sense.seenWhere(bot, (s) => Sense.CREEPERS.has(s.typeId) && B.dist(s.entity.location, at) < 7, 20)[0];
    if (creeper && once("creeper|" + p.name, now, 400) && behind(p, creeper.entity)) {
      say(bot, line(bot, "creeper_behind", { n: p.name }), { reply: true, delay: 3 });
    }
    // badly hurt (or half dead, once it's quiet: before the next one comes)
    const hp = B.health({ entity: p });
    const quiet = hp <= 12 && withThem(bot, p.name) && bot.task?.name !== "fight" && !C.foesNear(bot, 16).length;
    if (hp > 0 && (hp <= 7 || quiet) && liking(bot, p.name) >= 0 && !(now - (bot.hitsFrom?.[p.name]?.at ?? -1e9) < 1200) && B.dist(at, bot.entity.location) < 20 && once("hurt|" + p.name, now, 1600)) {
      const food = Inv.bestFood(bot, 8) ?? (Inv.has(bot, m("golden_apple")) ? m("golden_apple") : undefined);
      if (food && (withThem(bot, p.name) || Inv.count(bot, "food") > 6)) jobs.add(bot, { kind: "feed", who: p.name });
      else say(bot, line(bot, "you_hurt", { n: p.name }), { reply: true });
    }
    notice(bot, p, now);
  }
}
/** Is something out of a person's sight (behind them)? @param {any} p @param {Entity} e */
function behind(p, e) {
  try {
    const f = p.getViewDirection();
    const h = p.getHeadLocation();
    const d = { x: e.location.x - h.x, y: e.location.y + 0.8 - h.y, z: e.location.z - h.z };
    return (d.x * f.x + d.y * f.y + d.z * f.z) / (Math.hypot(d.x, d.y, d.z) || 1) < 0.35;
  } catch {
    return false;
  }
}
/** Someone looks at it, or crouches at it: it looks back, and crouches back. @param {any} bot @param {any} p @param {number} now */
function notice(bot, p, now) {
  const e = bot.entity;
  const d = B.dist(p.location, e.location);
  if (d > 7) return;
  let looks = false;
  let sneaks = false;
  try {
    const f = p.getViewDirection();
    const h = p.getHeadLocation();
    const q = B.eye(bot);
    const k = Math.hypot(q.x - h.x, q.y - h.y, q.z - h.z) || 1;
    looks = ((q.x - h.x) * f.x + (q.y - h.y) * f.y + (q.z - h.z) * f.z) / k > 0.95;
    sneaks = p.isSneaking;
  } catch {
    return;
  }
  bot.stares ??= {};
  const s = (bot.stares[p.name] ??= { n: 0, sneaks: 0, was: false });
  s.n = looks ? s.n + 1 : 0;
  // (up and down again and again: hello, in the only words everyone has)
  if (looks && sneaks !== s.was) s.sneaks++;
  s.was = sneaks;
  if (!looks) s.sneaks = 0;
  if (bot.busyLook || (bot.task && bot.task.prio > 50)) return;
  if (s.n === 3) B.lookAtEntity(bot, p, 50, 2);
  if (s.sneaks >= 3 && now - (bot.noddedAt ?? -1e9) > 300) {
    s.sneaks = 0;
    bot.noddedAt = now;
    bot.nod = now + 32;
    like(bot, p.name, 0.3, 3);
    if (once("copied|" + bot.name, now, 1200)) say(bot, line(bot, "copied", { n: p.name }), { reply: true, delay: 30 });
  }
}
/** Crouching back at someone, up and down (bot_brain.js calls this every tick). @param {any} bot @param {number} now */
export function nodTick(bot, now) {
  if (!bot.nod) return;
  if (now >= bot.nod) {
    bot.nod = 0;
    bot.sneak = false;
    return;
  }
  bot.sneak = Math.floor((bot.nod - now) / 4) % 2 === 1;
}

// ---------------------------------------------------------------- what happens to people
/**
 * A person got hurt, or hurt something: whoever's with them, or their friend, goes for it.
 * @param {Player} p @param {Entity} foe @param {boolean} theyHit did they start it?
 */
export function fightNear(p, foe, theyHit) {
  if (tooStrong(foe) || foe.typeId === "zt:player") return;
  const kind = Sense.kindOf(foe);
  // (what someone else starts on, it only joins in on if it's a monster: not their pets, golems, cows)
  if (kind === "thing" || kind === "person" || (theyHit && kind !== "hostile")) return;
  for (const b of roster.live()) {
    if (!withThem(b, p.name) || b.peace?.includes(foe.typeId)) continue;
    if (theyHit && Sense.CREEPERS.has(foe.typeId)) continue;
    try {
      if (b.entity.dimension.id !== p.dimension.id || B.dist(b.entity.location, p.location) > 24) continue;
    } catch {
      continue;
    }
    b.defend = foe;
    b.defendWho = p.name;
  }
}

/** Where people died, till they've been back: name -> {dim, pos, t, tick} */
const graves = new Map();
/** @param {string} name @returns {{dim: string, pos: Vector3, t: number, tick?: number} | undefined} */
export function graveOf(name) {
  const g = graves.get(name) ?? W.recall("grave").filter((x) => x.who === name).pop();
  return g ? { dim: g.dim, pos: g.pos, t: g.t, ...(g.tick === undefined ? {} : { tick: g.tick }) } : undefined;
}
/**
 * What it had before it got any of their things: those it was standing on when they died went into
 * its pockets at once.
 * @param {any} bot @param {{pos: Vector3, tick?: number}} g @returns {Map<string, number>}
 */
export function hadBefore(bot, g) {
  const out = tally(bot);
  if (g.tick === undefined) return out;
  for (const k of bot.pocketed) if (k.at >= g.tick && B.dist(k.pos, g.pos) < 9) out.set(k.id, Math.max(0, (out.get(k.id) ?? 0) - k.n));
  return out;
}
/** Are their things still there (they lie for five minutes)? @param {{t: number} | undefined} g */
export const freshGrave = (g) => !!g && world.getAbsoluteTime() - g.t < 5600;

/** A person died: their friends say so, and one of them gets their things. @param {Player} p */
export function personDied(p) {
  let g;
  let name;
  try {
    name = p.name;
    g = { dim: p.dimension.id, pos: { ...p.location }, t: world.getAbsoluteTime(), tick: system.currentTick };
  } catch {
    return;
  }
  graves.set(name, g);
  for (const old of W.recall("grave").filter((x) => x.who === name)) W.forget("grave", old);
  W.remember("grave", g.dim, g.pos, { who: name, t: g.t }, 0);
  const now = system.currentTick;
  let keeps = false;
  try {
    keeps = !!world.gameRules.keepInventory;
  } catch {
    keeps = false;
  }
  const near = roster.live().filter((b) => b.entity.dimension.id === g.dim && B.dist(b.entity.location, g.pos) < 64 && !b.angry.has(p.id) && liking(b, name) > -0.9)
    .sort((a, b) => Number(withThem(b, name)) - Number(withThem(a, name)) || B.dist(a.entity.location, g.pos) - B.dist(b.entity.location, g.pos));
  const b = near[0];
  if (!b) return;
  if (once("rip|" + name, now, 200)) say(b, line(b, "friend_died", { n: name }), { reply: true, delay: 20 });
  if (keeps || g.pos.y < -60 || !withThem(b, name)) return;
  // its friend's things: it gets them, and brings them
  jobs.add(b, { kind: "recover", who: name, dim: g.dim, pos: g.pos, t: g.t, tick: g.tick });
  const f = B.blockPos(g.pos);
  say(b, line(b, "your_stuff", { n: name, x: `${f.x} ${f.y} ${f.z}` }), { reply: true, delay: 60 });
}

/** Someone joined the game: those who know them say hello. @param {Player} p */
export function personJoined(p) {
  const now = system.currentTick;
  const know = roster.live().filter((b) => b.friends[p.name] !== undefined && !b.angry.has(p.id)).sort((a, b) => liking(b, p.name) - liking(a, p.name));
  for (const [i, b] of know.slice(0, 2).entries()) {
    b.greeted[p.name] = now;
    if (i && Math.random() < 0.5) break;
    say(b, line(b, "welcome_back", { n: p.name }), { reply: true, delay: 60 + i * 50 + Math.floor(Math.random() * 40) });
  }
}
