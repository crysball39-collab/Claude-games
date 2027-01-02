// Asmodeus, the Demonic Mastermind (asmodeus_altar.js calls him, and builds the arena he's fought in): 250,000 health. A
// bowl of black iron on four blades, in it a brain whose furrows glow, and under it his gun. He never walks: he turns on the
// spot, and leaps. titan.js runs him, as it does the titans; what he does is here, and when each thing happens comes from his
// animations (asmodeus_shape.js). His three phases are the ones he has in RLCraft:
//
//   from the start               Devil Gatling       bursts that wither you, and take away what helps you, till it's too hot
//                                Devilstar Stream    ring after ring of stars, all round him: slip between them
//                                Demon Leap          to where he can get at you
//                                Blade Stab          a blade through whoever's in the ring
//                                Crushing Drop       on whoever's under him
//                                Call of the Trites  they come up out of the ground
//   HELLSHIELD, from 60 %        nothing hurts him while his Astaroths live. When the last of them's dead it bursts, and he's
//                                stunned: he takes four times as much. And from here on
//                                Chaos Orb           it comes after you, and light breaks out of it on all sides
//   REBUILD, from 20 %           his Astaroths heal him, and Grells rain acid
//
// Grigori go after whoever flies. Nothing he shoots goes through a giant pillar. In each phase he's faster than in the one before.
import { system } from "@minecraft/server";
import * as Altar from "./asmodeus_altar.js";
import * as Brood from "./asmodeus_brood.js";
import { ARM, ARRIVE, CALL, CROWN, DEATH, FEET, GATLING, GUN, HEART, HIP, LEAP, MOUTH, MUZZLE, ORB, ROAR, SHELL, SHIFT, SLAM, STAB, STREAM, STUN, TURN } from "./asmodeus_shape.js";
import { afflict, along, announce, call, choose, clamp, floor, glide, hit, inHisArena, near, put, reachFor, reaches, remove, tickRings, ward, within } from "./arena_boss.js";
import { around, throwStars } from "./devilstars.js";
import * as C from "./titan_common.js";
import * as U from "./util.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const ID = Altar.ASMODEUS;
const CHAOS = "zt:chaos_orb";
const RAY = "zt:chaos_ray";

/** What he's doing (zt:anim). */
export const ANIM = { GATLING: 1, STREAM: 2, LEAP: 3, STAB: 4, CALL: 5, SLAM: 6, ORB: 7, STUN: C.STUN, ROAR: C.WAKE, ARRIVE: C.BIRTH, SHIFT: 15 };
/** How he goes (zt:go). */
const GO = { STAND: 0, RIGHT: 2, LEFT: 3 };

export const CFG = {
  maxHp: 250000,
  baseAttack: 110,
  xpReward: 120000,
  targetRange: 100,
  // his second phase begins at this share of his health, his third at that
  secondAt: 0.6, enragedAt: 0.2,
  // how fast he is in each, and how hard he hits
  pace: [1, 1.12, 1.3], harder: [1, 1.15, 1.35],
  // how long he rests between two attacks (ticks)
  rest: [[26, 44], [18, 32], [10, 22]],
  // how fast his gun turns (degrees a tick), how far to each side, and where it shoots at somebody who runs: behind them in his first phase, ahead of them in the others
  swivel: 5, side: 60, lead: [-0.5, 0.5, 1],
  // where he leaps to: nine places, so far apart
  leap: 16,
  // ---- his brood. The Astaroths that shield him: so many for each of them there, so many at the most, and so long after the last of them died he calls others
  guards: { each: 2, most: 6, again: 600 },
  // those that heal him: so many at once, one more so often, so many for each of them there, at the most; how much each heals him a second
  menders: { each: 1, every: 800, many: 4, most: 6, heal: 125 },
  trites: { some: 3, most: 6, alive: 8 },
  grells: { each: 2, every: 300, alive: 6 },
  grigori: { each: 2, alive: 4, high: 17 },
  // (he has none of the titans' minions, and he isn't born as they are)
  minionCap: 0, minionCapEnraged: 0, eggBirthTicks: 1, naturalBirthTicks: 1, serumBirthTicks: 1,
};
/** What each thing does to whoever's hit by it, of what he deals out (baseDamage); r: how far about. */
export const HITS = {
  // (r: by phase; the faster he is, the narrower: a run gets you out of it)
  stab: { much: 0.55, r: [3.6, 3.1, 2.6] },
  slam: { much: 0.7, r: 10 },
  ring: { much: 0.36, from: 12, to: 58, speed: 1.25 },
  // (edge: for those who nearly got away from where he lands)
  leap: { much: 0.7, r: 8, edge: 0.4, to: 12 },
  gun: { much: 0.2, r: 1.5, wither: 60 },
  // (many: how many stars a ring has, by phase)
  star: { much: 0.3, r: 0.55, many: [24, 28, 32], speed: [0.85, 0.92, 1], low: 1.2, bend: 18, far: 62, wither: 40 },
  orb: { much: 0.6, r: 5, speed: [0.17, 0.18, 0.21], ticks: 220, wither: 40 },
  // (the light out of it: how often, how many, by phase; how long it's only to be seen, and how long it burns)
  ray: { much: 0.3, r: 0.8, far: 22, every: 44, many: [2, 3, 4], thin: 18, hot: 6 },
  step: { much: 0.25, r: 2.6 },
};
/** While he does these, his gun just hangs there. */
const FIXED = new Set([ANIM.STUN, ANIM.ARRIVE, ANIM.SHIFT, ANIM.ROAR, ANIM.SLAM]);
/** And these take as long in each phase. */
const STEADY = new Set([ANIM.LEAP, ANIM.STUN, ANIM.ARRIVE, ANIM.SHIFT]);

/** @param {any} s */
const baseDamage = (s) => CFG.baseAttack * CFG.harder[s.phase];
/** How fast he is. @param {any} s @returns {number} */
const pace = (s) => CFG.pace[s.phase];

// =============================================================================
// what he shares among what he does
// =============================================================================
/** A place on him: so far ahead, up, and to his right. @param {Entity} e @param {any} s @param {number} ahead @param {number} up @param {number} right */
const onHim = (e, s, ahead, up, right = 0) => U.offsetFrom(e.location, s.yaw, ahead, right, up);
/** The middle of where he fights: his arena's, or where he came. @param {Entity} e @param {any} s @returns {Vector3} */
const middle = (e, s) => (s.arena ? Altar.middle(s.arena) : s.home);
/** @param {Entity} e @returns {Player[]} */
const people = (e) => e.dimension.getPlayers({ location: e.location, maxDistance: CFG.targetRange }).filter((p) => U.isVulnerablePlayer(p));
/** Whom what flies may hurt: looked up once a tick, however much of it there is. @param {Entity} e @param {any} s @returns {Entity[]} */
function about(e, s) {
  if (!U.isValid(e)) return [];
  const now = system.currentTick;
  if (s.aboutAt !== now) {
    s.aboutAt = now;
    s.about = C.victims(e, s, e.location, 76);
  }
  return s.about;
}
/** A place for one of his brood, where there's floor: in his arena, this side of the pillars. @param {Entity} e @param {any} s @param {Vector3} p */
function room(e, s, p) {
  const m = middle(e, s);
  return floor(e, { x: m.x + clamp(p.x - m.x, -38, 38), y: p.y, z: m.z + clamp(p.z - m.z, -38, 38) });
}
/** What helps somebody, and the Devil Gatling may take away. */
const GOOD = new Set(["speed", "strength", "resistance", "regeneration", "absorption", "fire_resistance", "jump_boost", "haste", "invisibility", "health_boost", "night_vision", "slow_falling"]);
/** @param {Entity} v */
function strip(v) {
  try {
    const good = v.getEffects().map((f) => f.typeId.replace("minecraft:", "")).filter((id) => GOOD.has(id));
    if (good.length) v.removeEffect(good[U.randInt(0, good.length - 1)]);
  } catch {
    /* ignore */
  }
}
/** What each attack's called, and what's to be done about it. @type {Record<number, [string, string]>} */
const NAMES = {
  [ANIM.GATLING]: ["Devil Gatling", "don't run straight on, or get behind a giant pillar"],
  [ANIM.STREAM]: ["Devilstar Stream", "slip between the stars"],
  [ANIM.LEAP]: ["Demon Leap", "get away from where he lands"],
  [ANIM.STAB]: ["Blade Stab", "get out of the ring"],
  [ANIM.CALL]: ["Call of the Trites", "they come up out of the ground"],
  [ANIM.SLAM]: ["Crushing Drop", "out from under him, and jump over the ring"],
  [ANIM.ORB]: ["Chaos Orb", "make it run into a giant pillar"],
};
/** He starts on something. (exported for tests) @param {Entity} e @param {any} s @param {number} act */
export function begin(e, s, act) {
  C.startAnim(e, s, act);
  C.prop(e, s, "zt:go", GO.STAND);
  s.mark = undefined;
  s.leapTo = undefined;
  s.claws = [];
  const name = NAMES[act];
  if (name) announce(e, s, act, name);
}
/** His phase, and whether he has his shield: that's how he looks. @param {Entity} e @param {any} s */
const show = (e, s) => C.prop(e, s, "zt:look", s.phase + (s.shield ? 3 : 0));

// =============================================================================
// his gun
// =============================================================================
/** What his gun turns about: an arm that hangs under him. @param {Entity} e @param {any} s */
function armAt(e, s) {
  const [, up, back] = s.anim === ANIM.GATLING ? GATLING.body : [0, 0, 0];
  return onHim(e, s, ARM[0] - back, ARM[1] + up);
}
/** And what it goes up and down about, at the end of that. @param {Entity} e @param {any} s */
const gunAt = (e, s) => U.add(armAt(e, s), U.scale(U.forward(s.yaw + s.turn), GUN));
/** It turns after whoever he's after; or to where his next burst goes. @param {Entity} e @param {any} s @param {Entity | undefined} target */
function look(e, s, target) {
  const k = pace(s);
  const firing = s.anim === ANIM.GATLING;
  const at = FIXED.has(s.anim) ? undefined : firing && s.mark ? s.mark : target && U.centerOf(target);
  let turn = 0;
  let aim = 3;
  if (at) {
    turn = clamp(U.wrapDeg(U.yawTo(armAt(e, s), at) - s.yaw), -CFG.side, CFG.side);
    const from = gunAt(e, s);
    // (he leans back a little as he fires)
    aim = clamp(Math.atan2(from.y - at.y, Math.max(3, U.dist2D(from, at))) / U.DEG, -60, 60) + (firing ? 2.5 : 0);
  }
  s.turn = near(turn, s.turn, CFG.swivel * k);
  s.aim = near(aim, s.aim, 5);
  // (in half degrees: his client smooths the rest out)
  C.prop(e, s, "zt:turn", Math.round(s.turn * 2) / 2);
  C.prop(e, s, "zt:aim", Math.round(s.aim * 2) / 2);
}
/** Which way whoever he's after is running, going by where they've been. @param {any} s @param {Entity | undefined} target */
function follow(s, target) {
  if (!target) return;
  const l = target.location;
  const was = s.run;
  s.run = { id: target.id, at: { ...l }, v: { x: 0, z: 0 } };
  if (was?.id !== target.id || U.dist2D(l, was.at) > 2) return;
  s.run.v = { x: (was.v.x + l.x - was.at.x) / 2, z: (was.v.z + l.z - was.at.z) / 2 };
}
/** Where his next burst goes: at somebody, or ahead of them; and not further round than his gun gets. @param {Entity} e @param {any} s @param {Entity | undefined} target */
function aimed(e, s, target) {
  const loc = e.location;
  if (!U.isValid(target)) return floor(e, onHim(e, s, 30, 0));
  const l = target.location;
  const go = s.run?.id === target.id ? s.run.v : { x: 0, z: 0 };
  // (what there is between the ring and the middle of the burst)
  const k = CFG.lead[s.phase] * 11;
  const p = { x: l.x + go.x * k, y: l.y + 0.2, z: l.z + go.z * k };
  const off = U.wrapDeg(U.yawTo(loc, p) - s.yaw);
  return Math.abs(off) <= CFG.side ? p : { ...U.offsetFrom(loc, s.yaw + clamp(off, -CFG.side, CFG.side), U.dist2D(loc, p)), y: p.y };
}
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function gatling(e, s, target) {
  const dim = e.dimension;
  const every = GATLING.burst + GATLING.gap;
  if (C.crossed(s, 2)) U.sound(dim, "zt.asmodeus.spin", onHim(e, s, 12, ARM[1]), 4, 0.8);
  if (s.t < GATLING.fire - GATLING.gap) s.mark = aimed(e, s, target);
  for (let k = 0; k < GATLING.bursts; k++) {
    const at = GATLING.fire + k * every;
    // where this one goes is shown before it comes
    if (C.crossed(s, at - GATLING.gap)) {
      s.mark = aimed(e, s, target);
      U.particle(dim, "zt:target_ring", U.onFloor(dim, s.mark, 0.1), { radius: HITS.gun.r + 0.4 });
    }
    for (let n = 0; n < GATLING.burst / 2; n++) if (C.crossed(s, at + n * 2)) shoot(e, s, n);
  }
  const stop = GATLING.fire + GATLING.bursts * every - GATLING.gap;
  if (C.crossed(s, stop + 1)) U.sound(dim, "zt.osmatron.steam", onHim(e, s, 16, ARM[1]), 3, 0.9);
  if (s.t > stop && s.t < stop + GATLING.cool - 6 && system.currentTick % 4 === 0) U.particle(dim, "zt:osma_steam", U.add(gunAt(e, s), U.scale(pointing(s), MUZZLE - 1)), { size: 1 });
}
/** Which way his gun points. @param {any} s */
function pointing(s) {
  const f = U.forward(s.yaw + s.turn);
  const down = (s.aim - (s.anim === ANIM.GATLING ? 2.5 : 0)) * U.DEG;
  return { x: f.x * Math.cos(down), y: -Math.sin(down), z: f.z * Math.cos(down) };
}
/** One bullet of a burst. @param {Entity} e @param {any} s @param {number} n */
function shoot(e, s, n) {
  const dim = e.dimension;
  const from = gunAt(e, s);
  const dir = pointing(s);
  const far = Math.max(1, reaches(dim, from, dir, 130));
  const tip = U.add(from, U.scale(dir, far));
  const mouth = U.add(from, U.scale(dir, MUZZLE));
  const wild = U.norm({ x: dir.x + U.rand(-0.012, 0.012), y: dir.y + U.rand(-0.012, 0.012), z: dir.z + U.rand(-0.012, 0.012) });
  if (far > MUZZLE) U.particle(dim, "zt:osma_tracer", mouth, { dir: wild, len: far - MUZZLE, size: 2.4 });
  U.particle(dim, "zt:osma_shells", U.add(from, U.scale(dir, 2)), { dir: U.rightOf(s.yaw + s.turn) });
  U.sound(dim, "zt.asmodeus.gun", mouth, 3, U.rand(0.9, 1.05));
  U.particle(dim, "zt:osma_hit", { x: tip.x + U.rand(-0.8, 0.8), y: tip.y + 0.1, z: tip.z + U.rand(-0.8, 0.8) }, { size: 1.4 });
  if (n % 2 === 0) U.particle(dim, "zt:osma_dust", tip, { size: 1.5 });
  if (n === 1) U.sound(dim, "zt.asmodeus.impact", tip, 1.5, U.rand(0.8, 1.1));
  for (const v of along(e, s, from, tip, HITS.gun.r, 12)) {
    // (once a burst)
    if (s.shot.get(v.id) > system.currentTick) continue;
    s.shot.set(v.id, system.currentTick + GATLING.burst);
    hit(e, s, v, HITS.gun.much);
    afflict(v, "wither", HITS.gun.wither, 1);
    if (U.chance(0.5)) strip(v);
  }
}

// =============================================================================
// the Devilstar Stream
// =============================================================================
/** @param {Entity} e @param {any} s */
function stream(e, s) {
  const dim = e.dimension;
  const { open, first, every, most } = STREAM;
  const from = onHim(e, s, 0, HEART);
  if (C.crossed(s, 2)) U.sound(dim, "zt.asmodeus.shift", from, 4, 1.3);
  if (s.t > open - 16 && s.t < first + every * most && system.currentTick % 5 === 0) U.particle(dim, "zt:hell_gather", from, { size: 13 });
  for (let k = 0; k < most; k++) {
    if (!C.crossed(s, first + k * every)) continue;
    const H = HITS.star;
    // (every other ring of them comes through between those of the one before; and they wander round)
    throwStars(dim, from, around(H.many[s.phase], (k % 2) / 2 + k * 0.08), {
      speed: H.speed[s.phase], far: H.far, size: 1.5, r: H.r, high: HEART - H.low, bend: H.bend, who: () => about(e, s),
      strike: (v) => {
        hit(e, s, v, H.much);
        afflict(v, "wither", H.wither, 0);
      },
    });
    U.sound(dim, "zt.asmodeus.stars", from, 4, U.rand(0.9, 1.1));
    U.particle(dim, "zt:hell_nova", { x: from.x, y: from.y - 4, z: from.z }, { radius: 20 });
    U.quake(dim, e.location, 60, 0.5, 0.2);
  }
}

// =============================================================================
// his leap
// =============================================================================
/** The nine places he leaps to, without those he's at or near. @param {Entity} e @param {any} s @returns {Vector3[]} */
function places(e, s) {
  const m = middle(e, s);
  const g = CFG.leap;
  const all = [-g, 0, g].flatMap((x) => [-g, 0, g].map((z) => ({ x: m.x + x, y: m.y, z: m.z + z })));
  return all.filter((p) => U.dist2D(p, e.location) > 10);
}
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function leap(e, s, target) {
  const dim = e.dimension;
  const { crouch, off, land } = LEAP;
  if (!s.leapTo) {
    // as near to them as he gets; or back to the middle
    const to = target ? target.location : middle(e, s);
    const at = places(e, s).sort((a, b) => U.dist2D(a, to) - U.dist2D(b, to))[0] ?? middle(e, s);
    s.leapTo = { from: { ...e.location }, to: floor(e, at) };
    U.sound(dim, "zt.asmodeus.step", e.location, 3, 0.6);
  }
  const { from, to } = s.leapTo;
  if (C.crossed(s, 1) || C.crossed(s, 22) || C.crossed(s, 43)) U.particle(dim, "zt:target_ring", U.onFloor(dim, to, 0.12), { radius: HITS.leap.to });
  if (s.t < crouch) C.turnToward(e, s, U.yawTo(from, to), 1.6);
  if (C.crossed(s, off)) {
    U.particle(dim, "zt:shockwave_dust", from, { radius: 16 });
    U.sound(dim, "zt.asmodeus.leap", from, 5, 0.9);
    U.quake(dim, from, 70, 1.4, 0.4);
  }
  if (s.t >= off && s.prevT < land) {
    const u = clamp((s.t - off) / (land - off), 0, 1);
    glide(e, { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u, z: from.z + (to.z - from.z) * u });
  }
  if (C.crossed(s, land)) {
    s.groundY = to.y;
    const { much, r, edge, to: wide } = HITS.leap;
    for (const v of within(e, s, to, wide, 4)) hit(e, s, v, U.dist2D(v.location, to) < r + U.bodySize(v).r ? much : edge, to, 2.4, 0.8);
    down(e, s, to, 1.4);
    s.rings.push({ at: { ...to }, r: HITS.ring.from, dim, hit: new Set() });
  }
  // (in his last phase another one follows)
  if (s.phase === 2 && C.crossed(s, land + 14)) s.rings.push({ at: { ...to }, r: HITS.ring.from, dim, hit: new Set() });
}
/** All of him comes down. @param {Entity} e @param {any} s @param {Vector3} at @param {number} loud */
function down(e, s, at, loud) {
  const dim = e.dimension;
  U.particle(dim, "zt:shockwave_dust", at, { radius: 18 });
  U.particle(dim, "zt:hell_nova", at, { radius: 26 });
  U.particle(dim, "zt:hell_rubble", { x: at.x, y: at.y + 1, z: at.z }, { wide: 9 });
  U.sound(dim, "zt.asmodeus.slam", at, 4 * loud, U.rand(0.85, 1));
  U.sound(dim, "zt.asmodeus.land", at, 3 * loud, 1);
  U.quake(dim, at, 100, 2.2 * loud, 0.6);
}

// =============================================================================
// his blades, and the weight of him
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function stab(e, s, target) {
  const dim = e.dimension;
  const r = HITS.stab.r[s.phase];
  for (let k = 0; k <= s.phase; k++) {
    const at = STAB.hits[k];
    const side = k % 2 ? -1 : 1;
    if (target && s.t >= at - 26 && s.prevT < at - STAB.lock) s.claws[k] = floor(e, reachFor(e, s, side, target.location, HIP, STAB));
    const blade = s.claws[k];
    if (!blade) continue;
    if (C.crossed(s, at - STAB.lock)) {
      U.particle(dim, "zt:target_ring", U.onFloor(dim, blade, 0.1), { radius: r });
      U.sound(dim, "zt.asmodeus.step", blade, 1.5, 1.5);
    }
    if (C.crossed(s, at)) {
      for (const v of within(e, s, blade, r)) hit(e, s, v, HITS.stab.much, blade, 1.4, 0.6);
      U.particle(dim, "zt:osma_drag", { x: blade.x, y: blade.y + 0.5, z: blade.z }, { dir: { x: 0, y: 1, z: 0 } });
      U.particle(dim, "zt:shockwave_dust", blade, { radius: 5 });
      U.particle(dim, "zt:star_burst", { x: blade.x, y: blade.y + 0.6, z: blade.z }, { size: 2.4 });
      U.sound(dim, "zt.asmodeus.blade", blade, 3, U.rand(0.9, 1.1));
      U.quake(dim, blade, 46, 1.6, 0.4);
    }
  }
}
/** @param {Entity} e @param {any} s */
function slam(e, s) {
  const dim = e.dimension;
  const loc = { ...e.location };
  const { much, r } = HITS.slam;
  if (C.crossed(s, 1)) {
    U.particle(dim, "zt:target_ring", U.onFloor(dim, loc, 0.12), { radius: r });
    U.sound(dim, "zt.asmodeus.stun", loc, 3, 1.3);
  }
  if (!C.crossed(s, SLAM.hit)) return;
  for (const v of within(e, s, loc, r, 6)) hit(e, s, v, much, loc, 2.4, 0.7);
  s.rings.push({ at: loc, r: HITS.ring.from, dim, hit: new Set() });
  down(e, s, loc, 1);
}
/** A blade and the one across from it come down as he turns. @param {Entity} e @param {any} s */
function step(e, s) {
  const dim = e.dimension;
  s.foot = -s.foot;
  for (const k of s.foot > 0 ? [0, 3] : [1, 2]) {
    const f = onHim(e, s, FEET[k][0], 0, FEET[k][1]);
    U.particle(dim, "zt:footstep", f);
    for (const v of within(e, s, f, HITS.step.r, 2)) if (U.bodySize(v).h < 12) hit(e, s, v, HITS.step.much, f, 0.8, 0.3);
    U.sound(dim, "zt.asmodeus.step", f, 2.2, U.rand(0.85, 1.1));
  }
  U.quake(dim, e.location, 70, 0.8, 0.3);
}

// =============================================================================
// the Chaos Orb
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function orb(e, s, target) {
  const dim = e.dimension;
  const { open, spit } = ORB;
  const mouth = onHim(e, s, MOUTH[0] + 1, MOUTH[1]);
  if (target && s.t < spit - 8) C.turnToward(e, s, U.yawTo(e.location, target.location), 1);
  if (C.crossed(s, open)) U.sound(dim, "zt.asmodeus.gather", mouth, 4, 0.8);
  if (s.t > open && s.t < spit && system.currentTick % 4 === 0) U.particle(dim, "zt:chaos_gather", mouth, { size: 6 });
  if (!C.crossed(s, spit)) return;
  const at = onHim(e, s, MOUTH[0] + 3, MOUTH[1] - 1);
  const f = U.forward(s.yaw);
  try {
    s.orbs.push({ e: dim.spawnEntity(CHAOS, at), dim, at, v: { x: f.x * 1.3, y: -0.7, z: f.z * 1.3 }, t: 0, next: HITS.ray.every, rays: [], ground: undefined });
  } catch (err) {
    U.trouble("the Chaos Orb", err);
  }
  U.particle(dim, "zt:chaos_blast", at, { radius: 2.6 });
  U.sound(dim, "zt.asmodeus.spit", at, 4, 1);
}
/** The light out of an orb, for this tick: thin as a thread first, and then it burns. @param {Entity} e @param {any} s @param {any} o */
function shine(e, s, o) {
  const H = HITS.ray;
  const t = o.t - o.next;
  const hot = t >= H.thin;
  if (t === 0) {
    const n = H.many[s.phase];
    const a = U.rand(0, 360);
    for (let k = 0; k < n; k++) {
      const yaw = U.wrapDeg(a + (k * 360) / n);
      const dir = U.forward(yaw);
      const far = reaches(o.dim, o.at, dir, H.far);
      try {
        const ray = o.dim.spawnEntity(RAY, o.at);
        ray.setRotation({ x: 0, y: yaw });
        put(ray, "zt:reach", far);
        put(ray, "zt:thick", 1);
        o.rays.push({ e: ray, tip: U.add(o.at, U.scale(dir, far)) });
      } catch {
        /* nobody's there to see it */
      }
    }
    U.sound(o.dim, "zt.asmodeus.gather", o.at, 1.6, 1.5);
  }
  if (t === H.thin) {
    U.sound(o.dim, "zt.asmodeus.ray", o.at, 2, U.rand(0.95, 1.1));
    const struck = new Set();
    for (const r of o.rays) {
      put(r.e, "zt:thick", 9);
      U.particle(o.dim, "zt:star_burst", r.tip, { size: 1.6 });
      for (const v of along(e, s, o.at, r.tip, H.r, 60)) {
        if (struck.has(v.id)) continue;
        struck.add(v.id);
        hit(e, s, v, H.much, o.at, 0.8, 0.3);
      }
    }
  }
  if (t < H.thin + H.hot) {
    if (hot && t === H.thin + H.hot - 2) for (const r of o.rays) put(r.e, "zt:thick", 4);
    return;
  }
  for (const r of o.rays) remove(r.e);
  o.rays = [];
  o.next = o.t + H.every;
}
/** They go after somebody, slowly, and through nothing. @param {Entity} e @param {any} s */
function tickOrbs(e, s) {
  const H = HITS.orb;
  for (const o of [...s.orbs]) {
    o.t++;
    const off = (/** @type {Entity} */ v) => U.dist2D(v.location, o.at) + (v.typeId === "minecraft:player" || v.typeId === "zt:player" ? 0 : 40);
    const v = about(e, s).filter((w) => U.isValid(w)).sort((a, b) => off(a) - off(b))[0];
    if (!U.isValid(o.e) || o.t > H.ticks) {
      burst(e, s, o);
      continue;
    }
    // (it stands still while it shines)
    if (o.t >= o.next) {
      shine(e, s, o);
      glide(o.e, o.at);
      continue;
    }
    const to = v ? U.add(v.location, { x: 0, y: 1.3, z: 0 }) : U.add(o.at, { x: 0, y: -1, z: 0 });
    const d = U.sub(to, o.at);
    const want = U.scale(U.norm(d), H.speed[s.phase]);
    // (out of his mouth it's faster than that)
    for (const k of /** @type {const} */ (["x", "y", "z"])) o.v[k] = near(want[k], o.v[k], 0.045);
    const at = U.add(o.at, o.v);
    if (o.t % 3 === 1) o.ground = U.groundY(o.dim, at.x, at.z, at.y + 1.5, 26);
    if (o.ground !== undefined) at.y = Math.max(at.y, o.ground + 1.4);
    const wall = U.stops(o.dim, { x: at.x + Math.sign(o.v.x) * 1.1, y: at.y, z: at.z + Math.sign(o.v.z) * 1.1 });
    o.at = at;
    glide(o.e, at);
    if (o.t % 2 === 0) U.particle(o.dim, "zt:chaos_trail", at, { size: 1.5 });
    if (o.t % 16 === 1) U.sound(o.dim, "zt.asmodeus.orb", at, 1.6, U.rand(0.95, 1.05));
    if (wall || (v && U.len(U.sub(U.centerOf(v), at)) < 2 + U.bodySize(v).r)) burst(e, s, o);
  }
}
/** @param {Entity} e @param {any} s @param {any} o */
function burst(e, s, o) {
  drop(s, o);
  const { much, r, wither } = HITS.orb;
  U.particle(o.dim, "zt:chaos_blast", o.at, { radius: r });
  U.particle(o.dim, "zt:star_burst", o.at, { size: 4 });
  U.sound(o.dim, "zt.asmodeus.orb_burst", o.at, 3, U.rand(0.9, 1.1));
  U.quake(o.dim, o.at, 36, 1.4, 0.4);
  for (const v of within(e, s, { x: o.at.x, y: o.at.y - 1.4, z: o.at.z }, r)) {
    hit(e, s, v, much, o.at, 1.4, 0.6);
    afflict(v, "wither", wither, 1);
  }
}
/** @param {any} s @param {any} o */
function drop(s, o) {
  s.orbs.splice(s.orbs.indexOf(o), 1);
  for (const r of o.rays) remove(r.e);
  remove(o.e);
}

// =============================================================================
// his brood
// =============================================================================
/** Something comes up out of a hole in the ground there, in a moment. @param {Entity} e @param {any} s @param {string} type @param {Vector3} at @param {(b: Entity | undefined) => void} [then] */
function hole(e, s, type, at, then) {
  s.holes.push({ dim: e.dimension, type, at, t: 0, then });
}
/** @param {any} s */
function tickHoles(s) {
  for (const h of [...s.holes]) {
    const big = h.type === Brood.ASTAROTH;
    if (h.t++ % 5 === 0) U.particle(h.dim, "zt:hell_hole", { x: h.at.x, y: h.at.y + 0.1, z: h.at.z }, { radius: big ? 2.4 : 1.1 });
    if (h.t < (big ? 24 : 15)) continue;
    s.holes.splice(s.holes.indexOf(h), 1);
    const b = Brood.bring(h.dim, h.type, h.at);
    h.then?.(b);
    if (!b) continue;
    U.knock(b, U.rand(-1, 1), U.rand(-1, 1), 0.2, big ? 0.3 : 0.55);
    U.particle(h.dim, "zt:hell_rubble", { x: h.at.x, y: h.at.y + 0.6, z: h.at.z }, { wide: big ? 2.4 : 1 });
    U.sound(h.dim, "zt.trite.rise", h.at, big ? 2.5 : 1.2, big ? 0.6 : U.rand(0.9, 1.1));
  }
}
/** Astaroths for him, all round him. @param {Entity} e @param {any} s @param {number} n */
function astaroths(e, s, n) {
  const a = U.rand(0, 360);
  for (let k = 0; k < n; k++) {
    const at = room(e, s, U.offsetFrom(e.location, a + (k * 360) / n, U.rand(30, 35)));
    s.coming++;
    hole(e, s, Brood.ASTAROTH, at, (b) => {
      s.coming--;
      if (b) s.guards.push(b);
    });
  }
}
/** How many of them there are to be fought. @param {Entity} e */
const many = (e) => Math.max(1, people(e).length);

/** The Hellshield goes up, and those who keep it up come. @param {Entity} e @param {any} s */
function shieldUp(e, s) {
  const dim = e.dimension;
  const G = CFG.guards;
  s.shield = true;
  show(e, s);
  ward(e, true);
  astaroths(e, s, Math.min(G.most, G.each * many(e)));
  U.particle(dim, "zt:hell_wave", onHim(e, s, 0, SHELL[0]));
  U.sound(dim, "zt.asmodeus.shield", e.location, 6, 1);
}
/** And it bursts. @param {Entity} e @param {any} s */
function shatter(e, s) {
  const dim = e.dimension;
  const at = onHim(e, s, 0, SHELL[0]);
  s.shield = false;
  s.shieldAt = system.currentTick + CFG.guards.again;
  show(e, s);
  ward(e, false);
  begin(e, s, ANIM.STUN);
  C.prop(e, s, "zt:down", true);
  U.particle(dim, "zt:shield_burst", at, { radius: SHELL[1] * 0.9 });
  U.particle(dim, "zt:hell_nova", e.location, { radius: 50 });
  U.sound(dim, "zt.asmodeus.shatter", e.location, 6, 1);
  U.sound(dim, "zt.asmodeus.stun", e.location, 5, 0.9);
  U.quake(dim, e.location, 110, 3, 1);
  U.tell(dim, e.location, 160, "§e§lThe Hellshield bursts, and he's stunned! §r§7Everything hurts him §f4 times§7 as much");
}
/** His Astaroths: what they do for him, and whether there are any left. @param {Entity} e @param {any} s @param {number} tick */
function tend(e, s, tick) {
  if (tick % 10 !== 0) return;
  const dim = e.dimension;
  const m = middle(e, s);
  s.guards = s.guards.filter((/** @type {Entity} */ g) => U.isValid(g) && (g.getComponent("minecraft:health")?.currentValue ?? 0) > 0);
  // (come back to, they may be there later than he is)
  if (!s.guards.length && s.phase && tick < s.since + 100) s.guards = his(e);
  const to = onHim(e, s, 0, HEART);
  for (const g of s.guards) {
    const l = g.location;
    // (one that's got lost is called back)
    if (U.dist2D(l, m) > 60 || Math.abs(l.y - m.y) > 24) {
      try {
        g.teleport(room(e, s, U.offsetFrom(m, U.rand(-180, 180), 30)));
      } catch {
        /* it'll be there next time */
      }
      continue;
    }
    const from = { x: l.x, y: l.y + 2.6, z: l.z };
    const d = U.sub(to, from);
    U.particle(dim, "zt:hell_feed", from, { dir: U.norm(d), len: U.len(d) });
  }
  if (s.phase === 2 && s.guards.length) {
    // (never more than there was when this began)
    const hp = e.getComponent("minecraft:health");
    const most = CFG.maxHp * CFG.enragedAt;
    if (hp && hp.currentValue > 0 && hp.currentValue < most) hp.setCurrentValue(Math.min(most, hp.currentValue + (s.guards.length * CFG.menders.heal) / 2));
    if (tick % 40 === 0) U.sound(dim, "zt.asmodeus.rebuild", e.location, 3, U.rand(0.9, 1.1));
  }
  if (s.shield && !s.guards.length && !s.coming && !busy(s) && tick > s.since + 100) shatter(e, s);
}
/** The Astaroths that came with him and are still there. @param {Entity} e @returns {Entity[]} */
const his = (e) => e.dimension.getEntities({ type: Brood.ASTAROTH, tags: [Brood.HIS], location: e.location, maxDistance: 130 });
/** In the middle of something nothing should break into. @param {any} s */
const busy = (s) => s.anim === ANIM.ARRIVE || s.anim === ANIM.SHIFT || aloft(s);
/** @param {any} s */
const aloft = (s) => s.anim === ANIM.LEAP && s.t >= LEAP.off && s.t < LEAP.land;

/** Is it time for more Astaroths? @param {Entity} e @param {any} s */
function due(e, s) {
  const now = system.currentTick;
  if (s.phase === 1) return !s.shield && now >= s.shieldAt;
  return s.phase === 2 && now >= s.mendAt && s.guards.length + s.coming < Math.min(CFG.menders.most, CFG.menders.many * many(e));
}
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function drums(e, s, target) {
  const dim = e.dimension;
  CALL.beats.forEach((at, k) => {
    if (!C.crossed(s, at)) return;
    for (const n of [0, 1]) {
      const f = onHim(e, s, FEET[n][0], 0, FEET[n][1]);
      U.particle(dim, "zt:shockwave_dust", f, { radius: 7 });
      U.particle(dim, "zt:hell_pulse", { x: f.x, y: f.y + 1, z: f.z }, { size: 2 });
    }
    U.sound(dim, "zt.asmodeus.drum", e.location, 5, 0.8 + k * 0.15);
    U.quake(dim, e.location, 80, 1.6, 0.4);
  });
  if (!C.crossed(s, CALL.beats[1])) return;
  const T = CFG.trites;
  const all = people(e);
  const n = Math.min(T.most, T.some + Math.max(1, all.length), T.alive - Brood.count(dim, Brood.TRITE, e.location));
  for (let k = 0; k < n; k++) {
    const by = all.length ? all[k % all.length].location : target?.location ?? onHim(e, s, 28, 0);
    hole(e, s, Brood.TRITE, room(e, s, U.offsetFrom(by, U.rand(-180, 180), U.rand(5, 10))));
  }
}
/** What comes out of the sky: the Grells of his last phase, and Grigori for those who think they're safe up there. @param {Entity} e @param {any} s @param {number} tick */
function skies(e, s, tick) {
  const dim = e.dimension;
  const loc = e.location;
  if (s.phase === 2 && tick >= s.grellAt && s.anim !== ANIM.SHIFT) {
    const G = CFG.grells;
    s.grellAt = tick + G.every;
    const all = people(e);
    const n = all.length ? Math.min(G.each * all.length, G.alive - Brood.count(dim, Brood.GRELL, loc)) : 0;
    for (let k = 0; k < n; k++) {
      const at = room(e, s, U.offsetFrom(all[k % all.length].location, U.rand(-180, 180), U.rand(8, 15)));
      const up = { x: at.x, y: at.y + U.rand(14, 20), z: at.z };
      U.particle(dim, "zt:hell_blast", up, { radius: 2 });
      Brood.bring(dim, Brood.GRELL, up);
    }
    if (n > 0) U.sound(dim, "zt.grell.ambient", loc, 4, 0.7);
  }
  if (tick % 60 !== 0 || s.anim === ANIM.ARRIVE) return;
  const G = CFG.grigori;
  const up = people(e).filter((p) => p.isGliding || p.isFlying || p.location.y - loc.y > G.high);
  const n = up.length ? Math.min(G.each * up.length, G.alive - Brood.count(dim, Brood.GRIGORI, loc)) : 0;
  for (let k = 0; k < n; k++) {
    const l = up[k % up.length].location;
    const at = { ...U.offsetFrom(l, U.rand(-180, 180), U.rand(9, 13)), y: l.y + U.rand(1, 6) };
    U.particle(dim, "zt:hell_blast", at, { radius: 1.2 });
    Brood.bring(dim, Brood.GRIGORI, at);
  }
  if (n > 0) for (const p of up) U.actionbar(p, "§c§lGrigori §r§8» §7they come for whoever's up there");
}
/** Somebody hits him, and his shield takes it. @param {Player} p @param {Entity} e @param {any} s @param {Vector3} [at] */
function glance(p, e, s, at) {
  if (!s.shield) return;
  const now = system.currentTick;
  const l = at ?? U.add(p.getHeadLocation(), U.scale(p.getViewDirection(), 2.4));
  U.particle(e.dimension, "zt:shield_glance", l);
  if (now < (s.toldOf.get(p.id) ?? 0)) return;
  s.toldOf.set(p.id, now + 24);
  U.sound(e.dimension, "zt.asmodeus.glance", l, 1.2, U.rand(0.9, 1.1));
  const n = s.guards.length + s.coming;
  U.actionbar(p, `§a§lHellshield §r§8» §7kill his §fAstaroths§7 first: §f${n}§7 ${n === 1 ? "is" : "are"} left`);
}

// =============================================================================
// how he comes, and how he changes
// =============================================================================
/** @param {Entity} e @param {any} s */
function arrive(e, s) {
  const p = C.nearestPlayer(e, CFG.targetRange);
  if (p) s.yaw = U.yawTo(e.location, p.location);
  s.arena = Altar.arenaAt(e.dimension, e.location);
  C.setHealth(e, CFG.maxHp, CFG.maxHp);
  begin(e, s, ANIM.ARRIVE);
  ward(e, true);
  C.applyRotation(e, s);
  U.sound(e.dimension, "zt.asmodeus.open", e.location, 6, 0.7);
  call(e, "§4§lHe's coming up out of the ground! §r§7Get away from the middle");
}
/** Everybody that near is thrown away from him; it isn't what kills them. @param {Entity} e @param {any} s @param {number} r @param {number} far */
function away(e, s, r, far) {
  const loc = e.location;
  for (const v of within(e, s, loc, r, 12)) {
    const hp = v.getComponent("minecraft:health")?.currentValue ?? 0;
    if (hp > 10) U.hurt(v, 4, e);
    const d = U.sub(v.location, loc);
    U.knock(v, d.x, d.z, far, 0.7);
  }
}
/** @param {Entity} e @param {any} s */
function arriving(e, s) {
  const dim = e.dimension;
  const loc = e.location;
  const { blades, pulls, roar, hold } = ARRIVE;
  if (C.crossed(s, 1)) {
    away(e, s, 30, 3.2);
    U.particle(dim, "zt:hell_nova", loc, { radius: 44 });
    U.particle(dim, "zt:hell_column", loc, { high: 30, wide: 12 });
    U.quake(dim, loc, 120, 2, 1.4);
  }
  if (s.t < pulls[1] && s.t % 6 === 0) U.particle(dim, "zt:hell_hole", { x: loc.x, y: loc.y + 0.2, z: loc.z }, { radius: 15 });
  // (right front, left front, left back, right back: and each comes down further out than he'll stand)
  blades.forEach((at, k) => {
    if (!C.crossed(s, at + 14)) return;
    const [ahead, right] = FEET[[0, 1, 3, 2][k]];
    const f = onHim(e, s, ahead * hold, 0, right * hold);
    for (const v of within(e, s, f, 5)) hit(e, s, v, 0.1, f, 1.4, 0.5);
    U.particle(dim, "zt:shockwave_dust", f, { radius: 8 });
    U.sound(dim, "zt.asmodeus.blade", f, 4, U.rand(0.8, 1));
    U.quake(dim, loc, 100, 1.8, 0.4);
  });
  if (C.crossed(s, pulls[0]) || C.crossed(s, pulls[1])) {
    away(e, s, 18, 2.4);
    U.particle(dim, "zt:hell_rubble", { x: loc.x, y: loc.y + 2, z: loc.z }, { wide: 14 });
    U.sound(dim, "zt.asmodeus.land", loc, 5, 0.9);
    U.sound(dim, "zt.asmodeus.step", loc, 4, 0.5);
    U.quake(dim, loc, 120, 2.6, 0.8);
  }
  if (C.crossed(s, roar)) {
    U.sound(dim, "zt.asmodeus.roar", loc, 6, 0.9);
    U.quake(dim, loc, 120, 1.6, 1.6);
    U.particle(dim, "zt:hell_wave", onHim(e, s, 0, HEART));
    U.tell(dim, loc, 160, "§4§lASMODEUS§r§c, the Demonic Mastermind, has come. §7Three phases, §c250,000 health§7: nothing he shoots goes through a giant pillar.");
  }
}
/** He's killed somebody, and lets everyone know (as soon as he's done with what he's doing). @param {Entity} dead @param {Entity | undefined} by */
export function onKilled(dead, by) {
  if (by?.typeId !== ID || (dead.typeId !== "minecraft:player" && dead.typeId !== "zt:player")) return;
  const s = C.titans.get(by.id);
  if (s) s.proud = system.currentTick + 160;
}
/** @param {Entity} e @param {any} s */
function roaring(e, s) {
  if (!C.crossed(s, ROAR.at)) return;
  U.sound(e.dimension, "zt.asmodeus.roar", e.location, 5, 1);
  U.quake(e.dimension, e.location, 100, 1.4, 1.2);
  if (!s.calls) return;
  // and they come
  s.calls = false;
  if (s.phase === 1) {
    shieldUp(e, s);
    U.tell(e.dimension, e.location, 160, "§a§lThe Hellshield is up again. §r§7Nothing hurts him while his Astaroths live");
  } else if (s.phase === 2) {
    s.mendAt = system.currentTick + CFG.menders.every;
    astaroths(e, s, 1);
  }
}

/** His health says which phase he should be in. @param {Entity} e @param {any} s */
function phases(e, s) {
  const hp = e.getComponent("minecraft:health")?.currentValue ?? CFG.maxHp;
  const want = hp <= CFG.maxHp * CFG.enragedAt ? 2 : hp <= CFG.maxHp * CFG.secondAt ? 1 : 0;
  if (want <= s.phase || busy(s)) return;
  s.next = want;
  C.prop(e, s, "zt:down", false);
  begin(e, s, ANIM.SHIFT);
  ward(e, true);
  U.sound(e.dimension, "zt.asmodeus.shift", e.location, 5, 0.9);
}
/** @param {Entity} e @param {any} s */
function shifting(e, s) {
  const dim = e.dimension;
  const loc = e.location;
  const mid = onHim(e, s, 0, HEART + 6);
  if (s.t < SHIFT.burst && s.t % 5 === 0) U.particle(dim, "zt:hell_gather", mid, { size: 18 });
  if (!C.crossed(s, SHIFT.burst)) return;
  const now = system.currentTick;
  s.phase = s.next;
  s.shield = false;
  show(e, s);
  U.particle(dim, "zt:hell_wave", mid);
  U.particle(dim, "zt:hell_nova", loc, { radius: 50 });
  U.particle(dim, "zt:hell_blast", mid, { radius: 13 });
  U.sound(dim, "zt.asmodeus.burst", loc, 6, 0.9);
  U.sound(dim, "zt.asmodeus.roar", loc, 5, 0.9);
  U.quake(dim, loc, 130, 3.4, 1.2);
  for (const v of within(e, s, loc, 42, 12)) {
    const d = U.sub(v.location, loc);
    U.knock(v, d.x, d.z, 2.6, 0.6);
  }
  if (s.phase === 1) {
    shieldUp(e, s);
    U.tell(dim, loc, 160, "§a§lPhase 2: HELLSHIELD. §r§7Nothing hurts him while his §aAstaroths§7 live. Kill them, and he's stunned. Watch for his §cChaos Orb§7.");
    return;
  }
  s.mendAt = now + CFG.menders.every;
  s.grellAt = now + 120;
  astaroths(e, s, Math.min(CFG.menders.most, CFG.menders.each * many(e)));
  U.tell(dim, loc, 160, "§c§lPhase 3: REBUILD. §r§7His §aAstaroths§7 heal him: kill them first. And his §aGrells§7 rain acid.");
}

// =============================================================================
// what he does next
// =============================================================================
/** What he can do. @type {import("./arena_boss.js").Move[]} */
const MOVES = [
  { act: ANIM.STAB, from: 0, ground: true, like: (d, off) => (d < 42 && off < 100 ? 3 : 0) },
  { act: ANIM.SLAM, from: 0, ground: true, like: (d) => (d < 14 ? 7 : 0) },
  { act: ANIM.GATLING, from: 0, like: (d, off) => (d > 15 && off < 56 ? 3.4 : 0) },
  { act: ANIM.STREAM, from: 0, ground: true, like: () => 2.6 },
  { act: ANIM.LEAP, from: 0, ground: true, like: (d) => (d > 34 ? 4.4 : 1.6) },
  { act: ANIM.CALL, from: 0, like: (d, off, e) => (Brood.count(e.dimension, Brood.TRITE, e.location) < 4 ? 2 : 0) },
  { act: ANIM.ORB, from: 1, like: (d, off, e, s) => (d > 10 && off < 70 && !s.orbs.length ? 3.2 : 0) },
];
/** @param {Entity} e @param {any} s @param {Entity} target @param {number} d @param {number} dy @param {number} off @returns {boolean} he's started on something */
function chooseAttack(e, s, target, d, dy, off) {
  if (due(e, s)) {
    s.calls = true;
    begin(e, s, ANIM.ROAR);
    return true;
  }
  const next = choose(e, s, MOVES, d, dy, off);
  if (next === undefined) return false;
  begin(e, s, next);
  return true;
}
/** What he does when he isn't in the middle of something: he turns on the spot, blade by blade, or he stands. @param {Entity} e @param {any} s @param {Entity | undefined} target */
function walk(e, s, target) {
  const loc = e.location;
  const k = pace(s);
  if (s.cooldown > 0) s.cooldown -= k;
  if (s.proud) {
    const still = system.currentTick < s.proud;
    s.proud = 0;
    if (still) {
      begin(e, s, ANIM.ROAR);
      return;
    }
  }
  let go = GO.STAND;
  if (target) {
    const to = target.location;
    const off = U.wrapDeg(U.yawTo(loc, to) - s.yaw);
    if (s.cooldown <= 0 && chooseAttack(e, s, target, U.dist2D(loc, to), to.y - loc.y, Math.abs(off))) return;
    if (Math.abs(off) > (s.go === GO.STAND ? 24 : 8)) {
      go = off > 0 ? GO.RIGHT : GO.LEFT;
      C.turnToward(e, s, s.yaw + off, (TURN.step / (TURN.cycle / 2)) * k);
    }
  } else if (s.cooldown <= 0 && U.dist2D(loc, middle(e, s)) > 8) {
    // (nobody there: back to his place)
    begin(e, s, ANIM.LEAP);
    return;
  }
  if (go !== s.go) s.stepTick = TURN.cycle / 4;
  s.go = go;
  C.prop(e, s, "zt:go", go);
  C.followGround(e, s, 0, s.yaw, false);
  if (go === GO.STAND) return;
  s.stepTick -= k;
  if (s.stepTick > 0) return;
  s.stepTick += TURN.cycle / 2;
  step(e, s);
}

/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function everyTick(e, s, target) {
  const tick = system.currentTick;
  if (tick % 20 === 0) s.arena = Altar.arenaAt(e.dimension, e.location);
  phases(e, s);
  follow(s, target);
  look(e, s, target);
  tend(e, s, tick);
  tickOrbs(e, s);
  tickRings(e, s, HITS.ring, "zt:hell_front");
  tickHoles(s);
  skies(e, s, tick);
}
/** @type {Record<number, (e: Entity, s: any, target: Entity | undefined) => void>} */
const DOES = {
  [ANIM.GATLING]: gatling, [ANIM.STREAM]: stream, [ANIM.LEAP]: leap, [ANIM.STAB]: stab, [ANIM.CALL]: drums, [ANIM.SLAM]: slam, [ANIM.ORB]: orb,
  [ANIM.STUN]: dazed, [ANIM.ROAR]: roaring, [ANIM.ARRIVE]: arriving, [ANIM.SHIFT]: shifting,
};
/** @param {Entity} e @param {any} s */
function dazed(e, s) {
  if (system.currentTick % 6 === 0) U.particle(e.dimension, "zt:osma_daze", onHim(e, s, 0, CROWN - 11), { radius: 12 });
  if (!C.crossed(s, STUN.up)) return;
  C.prop(e, s, "zt:down", false);
  U.sound(e.dimension, "zt.asmodeus.roar", e.location, 3, 1.1);
}
/** How long what he's doing takes (three stabs take longer than one). @param {any} s */
function lasts(s) {
  switch (s.anim) {
    case ANIM.GATLING: return GATLING.fire + GATLING.bursts * (GATLING.burst + GATLING.gap) - GATLING.gap + GATLING.cool;
    case ANIM.STREAM: return STREAM.first + STREAM.every * STREAM.most + STREAM.rest;
    case ANIM.LEAP: return LEAP.end;
    case ANIM.STAB: return STAB.hits[s.phase] + STAB.rest;
    case ANIM.CALL: return CALL.end;
    case ANIM.SLAM: return SLAM.end;
    case ANIM.ORB: return ORB.end;
    case ANIM.STUN: return STUN.end;
    case ANIM.ARRIVE: return ARRIVE.end;
    case ANIM.SHIFT: return SHIFT.end;
    default: return ROAR.end;
  }
}
/** @param {Entity} e @param {any} s @param {number} ended */
function onAttackEnd(e, s, ended) {
  C.prop(e, s, "zt:down", false);
  if (ended === ANIM.ARRIVE || ended === ANIM.SHIFT) ward(e, s.shield);
}

// =============================================================================
// his end: his blades give way one after the other, his brain swells and swells, and bursts; and Trites come out of it
// =============================================================================
export const LOOT = /** @type {Array<[string, number, number]>} */ ([
  ["zt:soul_of_misery", 1, 1],
  ["zt:demonstone_brick", 32, 64],
  ["zt:demon_crystal", 16, 32],
  ["zt:gilded_ingot", 3, 6],
  ["minecraft:netherite_ingot", 8, 14],
  ["minecraft:diamond", 40, 80],
  ["minecraft:obsidian", 32, 64],
  ["minecraft:enchanted_golden_apple", 4, 7],
]);
/** @param {any} c */
function corpseTick(c) {
  const dim = c.entity.dimension;
  const { loc, yaw, t } = c;
  const brain = U.offsetFrom(loc, yaw, 0, 0, HEART + 4);
  if (t === 1) {
    U.sound(dim, "zt.asmodeus.death", loc, 6, 0.9);
    U.quake(dim, loc, 110, 1.6, 1.2);
  }
  DEATH.legs.forEach((at, k) => {
    if (t !== at) return;
    const [ahead, right] = FEET[[0, 3, 1, 2][k]];
    const foot = U.offsetFrom(loc, yaw, ahead, right);
    U.sound(dim, "zt.asmodeus.blade", foot, 4, U.rand(0.7, 0.9));
    U.particle(dim, "zt:shockwave_dust", foot, { radius: 8 });
    U.particle(dim, "zt:star_burst", { x: foot.x, y: foot.y + 6, z: foot.z }, { size: 5 });
    U.quake(dim, loc, 80, 1.8, 0.5);
  });
  if (t === DEATH.down) {
    U.sound(dim, "zt.asmodeus.land", loc, 5, 0.7);
    U.particle(dim, "zt:shockwave_dust", loc, { radius: 20 });
    U.particle(dim, "zt:hell_nova", loc, { radius: 28 });
    U.quake(dim, loc, 110, 3, 1);
  }
  // it beats, faster and faster
  if (t >= DEATH.swell && t < DEATH.burst) {
    const left = DEATH.burst - t;
    if (t % Math.max(3, Math.round(left / 7)) === 0) {
      U.sound(dim, "zt.asmodeus.drum", brain, 4, 1.7 - left / 110);
      U.particle(dim, "zt:hell_gather", brain, { size: 15 });
    }
    if (t % 6 === 0) U.particle(dim, "zt:hell_pulse", U.offsetFrom(loc, U.rand(-180, 180), U.rand(4, 13), 0, U.rand(10, 24)), { size: 2 });
    if (t % 10 === 0) U.quake(dim, loc, 90, 0.4 + (1 - left / 90) * 1.4, 0.6);
  }
  if (t === DEATH.burst) {
    U.particle(dim, "zt:hell_wave", brain);
    U.particle(dim, "zt:osma_gore", brain);
    U.particle(dim, "zt:hell_blast", brain, { radius: 16 });
    U.particle(dim, "zt:chaos_blast", brain, { radius: 12 });
    U.particle(dim, "zt:hell_nova", loc, { radius: 60 });
    U.sound(dim, "zt.asmodeus.burst", loc, 6, 0.8);
    U.sound(dim, "zt.asmodeus.orb_burst", loc, 6, 0.6);
    U.sound(dim, "zt.grell.splash", loc, 5, 0.6);
    U.quake(dim, loc, 140, 4, 1.8);
    // (they're nobody's any more)
    for (let k = 0; k < 8; k++) {
      const b = Brood.bring(dim, Brood.TRITE, U.offsetFrom(loc, yaw + k * 45, 13, 0, 9), false);
      if (b) U.knock(b, ...out(yaw + k * 45), 1.1, 0.7);
    }
  }
  if (t > DEATH.burst && t % 9 === 0) {
    U.particle(dim, "zt:osma_steam", U.offsetFrom(loc, U.rand(-180, 180), U.rand(2, 12), 0, U.rand(4, 12)), { size: 1.8 });
    for (let i = 0; i < 4; i++) {
      try {
        dim.spawnEntity("minecraft:xp_orb", U.offsetFrom(loc, U.rand(-180, 180), U.rand(8, 18), 0, 6));
      } catch {
        /* ignore */
      }
    }
  }
}
/** @param {number} yaw @returns {[number, number]} */
const out = (yaw) => [U.forward(yaw).x, U.forward(yaw).z];

/** What titan.js runs. */
export const ASMODEUS = {
  id: ID,
  name: "Asmodeus",
  /** (his name's his own) */
  proper: true,
  color: "§4",
  corpse: "zt:asmodeus_corpse",
  might: 5,
  bulk: 3,
  cfg: CFG,
  duration: {},
  trackUntil: {},
  steady: STEADY,
  /** what's told to the screens by an event of its own as well (titan_common.js: prop) */
  told: { "zt:anim": "zt:act", "zt:look": "zt:look", "zt:go": "zt:go" },
  snd: { step: "zt.asmodeus.step", slam: "zt.asmodeus.slam", roar: "zt.asmodeus.roar", fall: "zt.asmodeus.land", quake: "zt.asmodeus.slam", ambient: "zt.asmodeus.ambient" },
  /** @param {Entity} e @param {any} s */
  init(e, s) {
    const now = system.currentTick;
    Object.assign(s, {
      turn: 0, aim: 0, go: GO.STAND, rings: [], orbs: [], holes: [], guards: [], coming: 0, used: {}, told: {}, last: undefined, foot: 1, shot: new Map(), toldOf: new Map(), calls: false,
      shieldAt: now + CFG.guards.again, mendAt: now + CFG.menders.every, grellAt: now + 120, since: now, home: { ...e.location },
    });
    let look = 0;
    try {
      look = Number(e.getProperty("zt:look") ?? 0);
    } catch {
      /* he starts with the first */
    }
    s.phase = look % 3;
    s.shield = look > 2;
    s.props["zt:look"] = look;
    s.arena = Altar.arenaAt(e.dimension, e.location);
    // (what he was in the middle of as the world was left is over; but his Astaroths are still his)
    s.props["zt:down"] = undefined;
    C.prop(e, s, "zt:down", false);
    for (const type of [CHAOS, RAY]) for (const x of e.dimension.getEntities({ type, location: e.location, maxDistance: 90 })) remove(x);
    ward(e, s.shield);
  },
  arrive,
  aloft,
  onBirthStart() {},
  baseDamage,
  pace,
  lasts,
  /** @param {any} s @param {number} ended */
  rests: (s, ended) => (ended === ANIM.ARRIVE ? 16 : ended === ANIM.STUN ? 10 : U.randInt(CFG.rest[s.phase][0], CFG.rest[s.phase][1])),
  /** @param {Entity} e @param {any} s */
  prefers: (e, s) => inHisArena(e, s, Altar),
  chooseAttack,
  /** @param {Entity} e @param {any} s @param {Entity | undefined} target */
  runAttack(e, s, target) {
    s.go = GO.STAND;
    DOES[s.anim]?.(e, s, target);
  },
  walk,
  everyTick,
  onAttackEnd,
  /** how much more everything hurts him just now (his damage sensor) @param {any} s */
  soft: (s) => (s.props["zt:down"] ? 4 : 1),
  /** he doesn't get better while anybody's fighting him (but for what his Astaroths do) @param {any} s */
  canRegen: (s) => !s.target,
  /** @param {Player} p @param {Entity} e @param {any} s */
  onPlayerHit: (p, e, s) => glance(p, e, s),
  /** @param {Player} p @param {Entity} e @param {any} s */
  notifyBlocked: (p, e, s) => glance(p, e, s),
  /** @param {Player} p @param {Entity} e @param {any} s @param {Vector3} at */
  onPlayerShot: (p, e, s, at) => glance(p, e, s, at),
  /** what he had in the air goes with him, and so do those who came for him; his arena rests @param {Entity} corpse @param {any} s */
  corpseInit(corpse, s) {
    for (const o of [...s.orbs]) drop(s, o);
    Brood.dismiss(corpse.dimension, corpse.location);
    if (s.arena) Altar.over(s.arena);
  },
  corpseSeq: { lootTick: DEATH.burst + 6, endTick: DEATH.end, lootAhead: 14, tick: corpseTick },
  loot() {
    return C.rollLoot(LOOT);
  },
};
