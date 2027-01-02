// The Smart Villagers, all together. They're the game's own villagers (there's no other mob): when they're Smart, each
// gets a mind (villager_mind.js) and a body that goes where it wants to (villager_body.js); when they're Vanilla, they're
// left to the game, as they were. Here they're found, woken when somebody's near, and told what's happened about them.
import { system, world } from "@minecraft/server";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import * as Life from "./villager_life.js";
import * as L from "./villager_lines.js";
import * as M from "./villager_mind.js";
import { settings } from "./villager_settings.js";
import * as S from "./villager_speech.js";
import * as Vil from "./villager_village.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const { people, here } = Vil;
/** How many are awake at once: the nearest to players; the rest wait where they are till somebody's nearer. */
export const AWAKE = { most: 26, far: 80 };
/** What others add: once every couple of seconds for each who's awake (v, now), and for each village with somebody awake (vil, now). */
export const often = { person: /** @type {Array<(v: any, now: number) => void>} */ ([]), village: /** @type {Array<(vil: any, now: number) => void>} */ ([]) };
/** What's done when one of them's let go of (it goes back to the game's ways). @type {Array<(v: any) => void>} */
export const onRelease = [];

/** @param {Entity} e @param {string} name */
function number(e, name) {
  try {
    return Number(/** @type {any} */ (e.getComponent(name))?.value ?? 0);
  } catch {
    return 0;
  }
}
/** What it is by the game's own count: its job, its land, whether it's a child. @param {any} v */
function look(v) {
  const e = v.entity;
  v.job = number(e, "minecraft:variant");
  v.biome = number(e, "minecraft:mark_variant");
  let child = false;
  try {
    child = !!e.getComponent("minecraft:is_baby");
  } catch {
    child = false;
  }
  v.child = child;
  v.gait = child ? 1.05 : 1;
}

/** Take one of the game's villagers on: from now on it thinks for itself. @param {Entity} e @returns {any} */
export function adopt(e) {
  const known = people.get(e.id);
  if (known) return known;
  const v = Body.bodyOf(e);
  v.id = e.id;
  look(v);
  const was = M.kept(e);
  v.mind = was ?? M.born(v, { child: v.child });
  let tag = "";
  try {
    tag = e.nameTag ?? "";
  } catch {
    tag = "";
  }
  // a name somebody gave it is its name
  const plain = tag.replace(/§./g, "").split("\n").pop()?.trim() ?? "";
  const first = tag.replace(/§./g, "").split("\n")[0].trim();
  if (tag && plain !== v.mind.n && first !== v.mind.n && !/\n/.test(tag)) {
    v.mind.n = first.slice(0, 24);
    v.mind.own = true;
  }
  v.tag = undefined;
  people.set(v.id, v);
  Body.setMood(v, "calm");
  // what it's riding, or shut in with (a trader's stall), is where it stays
  try {
    v.rides = !!e.getComponent("minecraft:riding");
  } catch {
    v.rides = false;
  }
  if (v.rides) v.hemmed = 9;
  let on = false;
  try {
    on = e.getProperty("zt:smart") === 1;
  } catch {
    on = false;
  }
  v.smart = on;
  smarten(v);
  if (v.mind.vil !== undefined) {
    const vil = Vil.villages.find((w) => w.id === v.mind.vil && w.dim === e.dimension.id);
    if (vil && Math.hypot(vil.x - e.location.x, vil.z - e.location.z) < vil.r + 80) Vil.join(v, vil);
  }
  if (!v.vil) Vil.ask(v);
  if (!was) M.save(v);
  return v;
}
/** Hold the game's own goals back (also after one of its events has brought them back). @param {any} v */
function smarten(v) {
  const e = v.entity;
  try {
    // a trade of ours that it had before it was left to the game for a while
    const j = v.mind.j;
    if (j >= V.JOB.builder && v.job < V.JOB.builder && (v.job === 0 || v.job === V.JOB.nitwit)) {
      e.triggerEvent(V.JOBS[j].event);
      v.job = j;
    } else if (v.job >= V.JOB.builder && v.mind.j !== v.job) v.mind.j = v.job;
    e.triggerEvent("zt:smart_on");
    // (those with nothing to sell have a Talk button instead)
    e.triggerEvent(v.child || v.job === 0 || v.job === V.JOB.nitwit ? "zt:talks" : "zt:talks_no_more");
    v.smart = true;
  } catch (err) {
    U.trouble("waking a villager's mind", err);
  }
}
/** Leave it to the game again, as it was. @param {any} v @param {boolean} [gone] */
export function release(v, gone = false) {
  for (const fn of onRelease) fn(v);
  if (!gone && here(v)) {
    try {
      M.drop(v);
      if (v.pose === 2) Body.getUp(v);
      Body.setPose(v, "stand");
      Body.setAct(v, "none");
      Body.setMood(v, "calm");
      Body.hold(v);
      M.save(v);
      v.entity.nameTag = v.mind.own ? v.mind.n : "";
      v.entity.triggerEvent("zt:talks_no_more");
      v.entity.triggerEvent("zt:smart_off");
    } catch (err) {
      U.trouble("leaving a villager to itself", err);
    }
  }
  v.gone = true;
  people.delete(v.id);
}
/** All of them Smart, or all of them the game's own way. @param {boolean} on */
export function all(on) {
  if (on) return look_about();
  for (const v of [...people.values()]) release(v);
  // (those that aren't awake, too)
  for (const d of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) {
    try {
      for (const e of world.getDimension(d).getEntities({ type: V.TYPE })) if (e.getProperty("zt:smart") === 1) release(adopt(e));
    } catch {
      /* nobody there */
    }
  }
}

// ---------------------------------------------------------------- finding them
/** Every villager that's about, where there are players. */
function look_about() {
  if (!settings().smart) {
    // (left to the game: whoever was asleep in some far place when that was chosen, too)
    for (const q of S.players()) for (const e of q.p.dimension.getEntities({ type: V.TYPE, location: q.l, maxDistance: 96 })) if (e.getProperty("zt:smart") === 1) release(adopt(e));
    return;
  }
  const dims = new Map(S.players().map((q) => [q.dim, q.p.dimension]));
  for (const dim of dims.values()) {
    try {
      for (const e of dim.getEntities({ type: V.TYPE })) if (!people.has(e.id)) adopt(e);
    } catch {
      /* it's just been left */
    }
  }
  const now = system.currentTick;
  for (const v of [...people.values()]) {
    if (here(v)) continue;
    // gone from sight: too far away by now, or taken by the walking dead
    if (v.hitBy && now - v.hitBy.t < 120 && /zombie|husk|drowned/.test(v.hitBy.type)) Life.onDeath(v, v.hitBy.type, v.lastLoc ?? { x: 0, y: 0, z: 0 });
    release(v, true);
  }
}
/** Who's awake: the nearest to the players. */
function wake() {
  const near = S.players();
  const list = [];
  for (const v of people.values()) {
    if (!here(v)) continue;
    const l = v.entity.location;
    const dim = v.entity.dimension.id;
    let d = Infinity;
    for (const q of near) if (q.dim === dim) d = Math.min(d, Math.hypot(q.l.x - l.x, q.l.z - l.z));
    v.far = d;
    list.push(v);
  }
  list.sort((a, b) => a.far - b.far);
  list.forEach((v, i) => {
    const on = i < AWAKE.most && v.far < AWAKE.far;
    if (v.awake && !on) Body.stop(v);
    v.awake = on;
  });
}

// ---------------------------------------------------------------- what happens to them
/** @param {Entity} e */
export function onSpawn(e) {
  if (!settings().smart) return;
  system.runTimeout(() => {
    try {
      if (e.isValid) adopt(e);
    } catch {
      /* not any more */
    }
  }, 3);
}
/** One of the game's events has gone off for it: it has a job, it's grown up, it's trading. @param {Entity} e @param {string} id */
export function onEvent(e, id) {
  const v = people.get(e.id);
  if (!v) return;
  if (id === "zt:held" || id === "zt:free") return trading(v, id === "zt:held");
  if (!id.startsWith("minecraft:") || id === "minecraft:resupply_trades") return;
  // (the game's goals come back with most of them: held back again, a tick later)
  if (v.again) return;
  v.again = true;
  system.run(() => {
    v.again = false;
    if (!here(v) || !v.smart) return;
    const was = v.job;
    const child = v.child;
    look(v);
    smarten(v);
    if (was !== v.job || child !== v.child) changedJob(v, was, child);
  });
}
/** Called when one of them has a new job: (v, the job it had). @type {Array<(v: any, was: number) => void>} */
export const onJob = [];
/** It's something else from now on: it says so, and its neighbours hear of it. @param {any} v @param {number} was @param {boolean} child was it a child? */
export function changedJob(v, was, child) {
  const n = v.mind.n;
  const name = V.jobName(v.job);
  if (child && !v.child) {
    v.mind.p = Math.round((0.86 + Math.random() * 0.32) * 100) / 100;
    if (v.vil) Vil.chronicle(v.vil, `${n} has grown up.`);
  }
  if (v.job >= V.JOB.builder) v.mind.j = v.job;
  else if (v.job && v.job !== V.JOB.nitwit) delete v.mind.j;
  if (v.job === V.JOB.guard) v.mind.t.brave = Math.max(0.75, v.mind.t.brave);
  if (v.job && v.job !== was && v.job !== V.JOB.nitwit) {
    S.say(v, L.line(v, "hired", { what: name }), { prio: 4, sound: "yes" });
    M.feel(v, "pride", 0.5, `I'm ${V.aOr(name)} now`);
    if (v.vil) {
      Vil.chronicle(v.vil, `${n} has taken up work as ${V.aOr(name)}.`);
      for (const w of Vil.folkOf(v.vil)) if (w !== v && w.awake && Math.random() < 0.4) M.remember(w, "job", { w: n, s: name, v: 0.3 });
    }
  }
  for (const fn of onJob) fn(v, was);
  M.changed(v);
  Body.hold(v);
}
/** Somebody's trading with it, or has just stopped. @param {any} v @param {boolean} on */
function trading(v, on) {
  if (!!v.busy === on) return;
  v.busy = on;
  if (on) {
    Body.stop(v);
    Body.stand(v);
    Body.setAct(v, "none");
    v.trades = system.currentTick;
    return;
  }
  const l = v.entity.location;
  const q = S.players().filter((p) => p.dim === v.entity.dimension.id).sort((a, b) => Math.hypot(a.l.x - l.x, a.l.z - l.z) - Math.hypot(b.l.x - l.x, b.l.z - l.z))[0];
  if (!q || Math.hypot(q.l.x - l.x, q.l.z - l.z) > 7 || system.currentTick - (v.trades ?? 0) < 30) return;
  const k = M.keyOf(q.p);
  M.remember(v, "trade", { w: k, v: 0.25 });
  M.warm(v, k, 0.3);
}
/** A player taps it. True if the tap's been seen to (it mustn't do what it does in the game). @param {Player} p @param {Entity} e */
export function onTap(p, e) {
  const v = people.get(e.id);
  if (!v || !v.smart) return false;
  let crouch = false;
  let held = "";
  try {
    crouch = p.isSneaking;
    held = /** @type {any} */ (p.getComponent("minecraft:inventory"))?.container?.getItem(p.selectedSlotIndex)?.typeId ?? "";
  } catch {
    crouch = false;
  }
  // (name tags, leads and eggs do what they do)
  if (/name_tag|lead$|spawn_egg/.test(held)) return false;
  const sells = !v.child && v.job !== 0 && v.job !== V.JOB.nitwit;
  if (sells && !crouch && v.pose !== 2) return false;
  const now = system.currentTick;
  if (now - (v.tapped ?? -99) < 8) return true;
  v.tapped = now;
  system.run(() => {
    try {
      if (here(v)) S.talk(p, v);
    } catch (err) {
      U.trouble("talking to a villager", err);
    }
  });
  return true;
}
/** @param {Entity} e @param {any} source @param {number} damage */
export function onHurt(e, source, damage) {
  const v = people.get(e.id);
  if (v && here(v) && v.smart) Life.onHurt(v, source, damage);
}
/** What else there's to do when one of them has killed something (the guards count them). @type {Array<(v: any, type: string) => void>} */
export const onFelled = [];
/** @param {Entity} e @param {any} source */
export function onDie(e, source) {
  let type = "";
  let by;
  try {
    by = source?.damagingEntity;
    type = by?.typeId ?? "";
  } catch {
    type = "";
  }
  const v = people.get(e.id);
  if (v) {
    Life.onDeath(v, type, v.lastLoc ?? v.entity.location);
    release(v, true);
    return;
  }
  let id = "";
  try {
    id = e.typeId;
    if (!people.size || id === V.TYPE || !Vil.monster({ e, type: id })) return;
    Life.onMonsterKilled(e.location, e.dimension, id, by);
    const who = by && people.get(by.id);
    if (who) for (const fn of onFelled) fn(who, id);
  } catch {
    /* gone too soon to tell */
  }
}
/** Something to be heard. @param {import("@minecraft/server").Dimension} dim @param {Vector3} at @param {any} kind @param {any} [by] */
export function onSound(dim, at, kind, by) {
  if (people.size) M.sound(dim, at, kind, by);
}
/** @param {import("@minecraft/server").Dimension} dim @param {Vector3} at @param {string} id @param {any} by */
export function onBroken(dim, at, id, by) {
  if (!people.size) return;
  M.sound(dim, at, "break", by);
  Life.onTheft(dim, at, id, by);
}

// ---------------------------------------------------------------- every tick
let ready = false;
/** @param {number} now */
export function tick(now) {
  if (!ready) {
    ready = true;
    Vil.load();
  }
  if (now % 40 === 7) look_about();
  if (!people.size) return;
  if (now % 20 === 3) wake();
  Vil.tick(now);
  for (const v of people.values()) {
    if (!v.awake || !v.smart || !here(v)) continue;
    try {
      step(v, now + v.phase, now);
    } catch (err) {
      // (it may have gone in the middle of it)
      if (here(v)) U.trouble("a villager", err);
    }
  }
  if (now % 40 === 21) {
    for (const vil of Vil.villages) {
      if (!Vil.folkOf(vil).some((v) => v.awake)) continue;
      for (const fn of often.village) fn(vil, now);
    }
  }
  if (now % 20 === 11) S.aiTick();
}
/** @param {any} v @param {number} n its own count of ticks @param {number} now */
function step(v, n, now) {
  if (n % 20 === 0) {
    M.mull(v, now);
    if (!v.vil && !v.asks && now - (v.askedAt ?? -9999) > 1200) Vil.ask(v);
    if (n % 200 === 0) {
      const was = v.job;
      const child = v.child;
      look(v);
      if (was !== v.job || child !== v.child) changedJob(v, was, child);
      if (v.entity.getProperty("zt:smart") !== 1) smarten(v);
    }
    if (v.mindful && n % 600 === 0) M.save(v);
  }
  if (n % 40 === 30) for (const fn of often.person) fn(v, now);
  if (n % 4 === 1) {
    const busy = v.entity.getProperty("zt:busy") === 1;
    if (busy !== !!v.busy) trading(v, busy);
  }
  if (n % 5 === 2) S.tagTick(v, now);
  if (v.busy) return;
  if (n % 10 === 5) {
    M.sense(v, now);
    Life.danger(v, now);
  }
  M.live(v, now);
  if (!v.rides) Body.tick(v, now);
}
