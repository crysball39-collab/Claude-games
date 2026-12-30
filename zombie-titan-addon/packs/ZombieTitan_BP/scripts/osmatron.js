// Osmatron, the boss of the Osmatron Trials (osmatron_trials.js calls him, and builds the arena he's fought in): 100,000
// health. Six black claws and a black hull, and on that a giant red brain with two miniguns, two pods of rockets and a
// laser cannon. titan.js runs him, as it does the titans; what he does is here, and when each thing happens comes from
// his animations (osmatron_shape.js). He has ten attacks:
//
//   from the start               Claw Impale       a claw through whoever's in the ring
//                                Claw Sweep        a claw mows over the ground: jump it
//                                Quake Stomp       rings run out over the ground: jump them
//                                Minigun Barrage   what he shoots comes after you, a little slower than you run
//                                Rocket Salvo      each comes down in its ring
//   from two thirds of it        Death Laser       as his guns, and it leaves the ground on fire
//                                Ram Charge        into a giant pillar of his arena, and he's stunned: he takes four times as much
//                                Blight Rain       what it leaves on the ground poisons you
//   from a third                 Mind Crush        whoever's in the circle is lifted, and thrown down
//                                Annihilation      all he has, all round him. It overheats him: he takes two and a half times as much
//
// Nothing he shoots goes through a giant pillar. In each phase he's faster than in the one before, and his animations with him.
import { system } from "@minecraft/server";
import { ARRIVE, BRAIN, CRUSH, DEATH, FEET, GUN, GUNS, HIP, IMPALE, LASER, LENS, LENS_OUT, MUZZLE, POD, QUAKE, RAIN, RAM, ROAR, ROCKETS, SHIFT, STORM, STUN, SWEEP, TUBE, TURN, WALK } from "./osmatron_shape.js";
import * as Trials from "./osmatron_trials.js";
import * as C from "./titan_common.js";
import * as U from "./util.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const ID = Trials.OSMATRON;
const ROCKET = "zt:osma_rocket";
const BEAM = "zt:osma_laser";
const GLOB = "zt:blight_glob";
const POOL = "zt:blight_pool";

/** What he's doing (zt:anim). */
export const ANIM = { IMPALE: 1, SWEEP: 2, QUAKE: 3, GUNS: 4, ROCKETS: 5, LASER: 6, RAM: 7, STUN: C.STUN, RAIN: 9, CRUSH: 10, ROAR: C.WAKE, STORM: 12, ARRIVE: C.BIRTH, SHIFT: 15 };
/** How he goes (zt:go). */
const GO = { STAND: 0, WALK: 1, RIGHT: 2, LEFT: 3 };

export const CFG = {
  maxHp: 100000,
  baseAttack: 100,
  xpReward: 60000,
  targetRange: 100,
  // nearer than this he needn't come; and so far from the middle of his arena he walks at the most
  approachRange: 24, home: 14,
  // his second phase begins at this share of his health, his third at that
  secondAt: 2 / 3, enragedAt: 1 / 3,
  // how fast he is in each, and how hard he hits
  pace: [1, 1.15, 1.35], harder: [1, 1.15, 1.35],
  // how long he rests between two attacks (ticks)
  rest: [[26, 44], [18, 32], [10, 22]],
  // how fast his upper half turns (degrees a tick), and how far to each side
  swivel: 4.5, side: 80,
  // how far short of you his guns, and his cannon, begin, and how fast what they shoot at comes after you, by phase
  // (blocks a tick: somebody who runs does 0.28)
  short: [8, 6.5, 5.5], chase: [0.235, 0.25, 0.268],
  // between two Annihilations
  storm: 900,
  // (he has none; and he isn't born as the titans are)
  minionCap: 0, minionCapEnraged: 0, eggBirthTicks: 1, naturalBirthTicks: 1, serumBirthTicks: 1,
};
/** What each thing does to whoever's hit by it, of what he deals out (baseDamage); r: how far about. */
export const HITS = {
  // (r: by phase; the faster he is, the narrower: a run gets you out of it)
  impale: { much: 0.55, r: [4.2, 3.6, 3] },
  sweep: { much: 0.45, from: 15 },
  stomp: { much: 0.5, r: 17 },
  ring: { much: 0.36, from: 14, to: 60, speed: 1.25 },
  guns: { much: 0.14, r: 1.5 },
  // (wide: how far about you they come down, by phase)
  rocket: { much: 0.36, r: 4, flight: 42, wide: [13, 17, 21] },
  laser: { much: 0.3, r: 1.5 },
  fire: { much: 0.08, r: 1.8, ticks: 90 },
  ram: { much: 0.6, wide: [7.5, 7.5, 6] },
  glob: { much: 0.2, r: 3.6, flight: 40 },
  pool: { much: 0.06, r: 3.4, ticks: 170 },
  crush: { much: 0.5, r: 6.5 },
  // (its laser; its guns do so much of that. Between them they come by every place from the one distance to the other)
  storm: { much: 0.75, guns: 0.8, r: 6.1, from: 16, to: 54 },
  step: { much: 0.25, r: 2.6 },
};

/** How much lower (or higher) his body is than it stands, while he shoots. @type {Record<number, number>} */
const SUNK = { [ANIM.GUNS]: -1.8, [ANIM.ROCKETS]: -2, [ANIM.LASER]: -2.2, [ANIM.STORM]: 5 };
/** While he does these, his animation says where his upper half looks. */
const FIXED = new Set([ANIM.RAM, ANIM.STUN, ANIM.STORM, ANIM.ARRIVE, ANIM.SHIFT]);
/** And these take as long in each phase (the last two he only does in his third). */
const STEADY = new Set([ANIM.STUN, ANIM.ARRIVE, ANIM.SHIFT, ANIM.CRUSH, ANIM.STORM]);
/** The rockets he fires of the twelve there's room for, by phase: every one, or not. */
const SALVO = [[0, 1, 4, 5, 8, 9], [0, 1, 2, 4, 5, 6, 8, 9, 10], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];

const clamp = (/** @type {number} */ x, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, x));
const near = (/** @type {number} */ to, /** @type {number} */ from, /** @type {number} */ most) => from + clamp(to - from, -most, most);
/** @param {any} s */
const baseDamage = (s) => CFG.baseAttack * CFG.harder[s.phase];
/** How fast he is. @param {any} s @returns {number} */
const pace = (s) => CFG.pace[s.phase];

// =============================================================================
// what he shares among what he does
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity} v @param {number} much @param {Vector3} [from] thrown away from there @param {number} [h] @param {number} [up] */
function hit(e, s, v, much, from, h = 1, up = 0.5) {
  U.hurt(v, baseDamage(s) * much, e);
  if (!from) return;
  const away = U.sub(v.location, from);
  U.knock(v, away.x, away.z, h, up);
}
/** Everybody within so far of a place, on the ground there or not far over it. @param {Entity} e @param {any} s @param {Vector3} at @param {number} r @param {number} [high] */
function within(e, s, at, r, high = 5) {
  return C.victims(e, s, at, r + 14).filter((v) => {
    const size = U.bodySize(v);
    const y = v.location.y - at.y;
    return U.dist2D(v.location, at) <= r + size.r && y <= high && y >= -2 - size.h;
  });
}
/** The ground at a place, near his own height. @param {Entity} e @param {Vector3} p */
function floor(e, p) {
  const y = e.location.y;
  return { x: p.x, y: U.groundY(e.dimension, p.x, p.z, Math.max(y, p.y) + 7, 40) ?? y, z: p.z };
}
/** A place on his upper half: so far ahead, up, and to its right. @param {Entity} e @param {any} s @param {number} ahead @param {number} up @param {number} right */
const onTop = (e, s, ahead, up, right = 0) => U.offsetFrom(e.location, s.yaw + s.turn, ahead, right, up + (SUNK[s.anim] ?? 0));
/** How far something he shoots from a place gets before a block stops it. @param {Dimension} dim @param {Vector3} from @param {Vector3} dir @param {number} far */
function reaches(dim, from, dir, far) {
  try {
    const b = dim.getBlockFromRay(from, dir, { maxDistance: far, includeLiquidBlocks: false, includePassableBlocks: false });
    if (b) return Math.min(far, U.len(U.sub({ x: b.block.x + b.faceLocation.x, y: b.block.y + b.faceLocation.y, z: b.block.z + b.faceLocation.z }, from)));
  } catch {
    /* it isn't loaded: as far as it goes */
  }
  return far;
}
/** @param {Entity} e @param {string} id @param {boolean | number} value */
function put(e, id, value) {
  try {
    e.setProperty(id, value);
  } catch {
    /* gone */
  }
}
/** @param {Entity} e @param {Vector3} to */
function glide(e, to) {
  try {
    const v = U.sub(to, e.location);
    e.clearVelocity();
    e.applyImpulse(v);
  } catch {
    /* gone */
  }
}
/** @param {Entity | undefined} e */
function remove(e) {
  try {
    if (U.isValid(e)) e.remove();
  } catch {
    /* ignore */
  }
}
/** @param {Entity} e @param {boolean} on nothing hurts him */
function ward(e, on) {
  try {
    e.triggerEvent(on ? "zt:ward" : "zt:unward");
  } catch {
    /* ignore */
  }
}

/** What each attack's called, and what's to be done about it. @type {Record<number, [string, string]>} */
const NAMES = {
  [ANIM.IMPALE]: ["Claw Impale", "get out of the ring"],
  [ANIM.SWEEP]: ["Claw Sweep", "jump over his claw"],
  [ANIM.QUAKE]: ["Quake Stomp", "jump over the rings"],
  [ANIM.GUNS]: ["Minigun Barrage", "run, or get behind a giant pillar"],
  [ANIM.ROCKETS]: ["Rocket Salvo", "get out of the rings"],
  [ANIM.LASER]: ["Death Laser", "run, or get behind a giant pillar"],
  [ANIM.RAM]: ["Ram Charge", "make him run into a giant pillar"],
  [ANIM.RAIN]: ["Blight Rain", "keep out of the green"],
  [ANIM.CRUSH]: ["Mind Crush", "get out of the circle"],
  [ANIM.STORM]: ["ANNIHILATION", "get behind a giant pillar, now"],
};
/** @param {Entity} e @param {string} text */
function call(e, text) {
  for (const p of e.dimension.getPlayers({ location: e.location, maxDistance: 110 })) U.actionbar(p, text);
}
/** He starts on something. (exported for tests) @param {Entity} e @param {any} s @param {number} act */
export function begin(e, s, act) {
  C.startAnim(e, s, act);
  C.prop(e, s, "zt:go", GO.STAND);
  s.mark = undefined;
  s.minds = undefined;
  s.claws = [];
  const name = NAMES[act];
  if (!name) return;
  s.last = act;
  s.used[act] = system.currentTick;
  // (its name the first times; the worst of them always)
  s.told[act] = (s.told[act] ?? 0) + 1;
  if (s.told[act] <= 2 || act === ANIM.STORM) call(e, `§c§l${name[0]} §r§8» §7${name[1]}`);
}

// =============================================================================
// where he looks: his upper half and his guns go after whoever he's after, whatever the rest of him does
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function look(e, s, target) {
  const loc = e.location;
  const k = pace(s);
  if (s.anim === ANIM.STORM) {
    // (its own business: storm)
    s.turn = near(0, s.turn, CFG.swivel * k);
    s.toe = near(0, s.toe, 4);
    C.prop(e, s, "zt:turn", Math.round(s.turn * 2) / 2);
    C.prop(e, s, "zt:toe", Math.round(s.toe * 2) / 2);
    return;
  }
  const at = FIXED.has(s.anim) ? undefined : s.anim === ANIM.GUNS || s.anim === ANIM.LASER ? s.mark : target && U.centerOf(target);
  let turn = 0;
  let aim = 4;
  let toe = 0;
  let beam = 0;
  if (at) {
    turn = clamp(U.wrapDeg(U.yawTo(loc, at) - s.yaw), -CFG.side, CFG.side);
    const far = Math.max(5, U.dist2D(loc, at));
    const low = at.y - loc.y - (SUNK[s.anim] ?? 0);
    aim = Math.atan2(GUN[1] - low, Math.hypot(far - GUN[0], GUN[2])) / U.DEG;
    toe = Math.min(60, Math.atan2(GUN[2], far - GUN[0]) / U.DEG);
    beam = Math.atan2(LENS[1] - low, far - LENS[0]) / U.DEG;
  }
  s.turn = near(turn, s.turn, CFG.swivel * k);
  s.aim = near(aim, s.aim, 4);
  s.toe = near(toe, s.toe, 4);
  s.beam = near(beam, s.beam, 5);
  // (in half degrees: his client smooths the rest out)
  for (const [id, v] of /** @type {[string, number][]} */ ([["zt:turn", s.turn], ["zt:aim", s.aim], ["zt:toe", s.toe], ["zt:beam", s.beam]])) C.prop(e, s, id, Math.round(v * 2) / 2);
}

/** What he shoots at goes after somebody, so fast (blocks a tick). @param {Entity} e @param {any} s @param {Entity | undefined} target @param {number} speed */
function chase(e, s, target, speed) {
  if (!U.isValid(target)) return;
  const l = target.location;
  const d = Math.max(0.001, U.dist2D(l, s.mark));
  const k = Math.min(1, speed / d);
  s.mark.x += (l.x - s.mark.x) * k;
  s.mark.z += (l.z - s.mark.z) * k;
  s.mark.y = near(l.y + (l.y > e.location.y + 3 ? 1 : 0.1), s.mark.y, 0.5);
}
/** It starts short of them, on his side. @param {Entity} e @param {Entity | undefined} target @param {number} short */
function shortOf(e, target, short) {
  const loc = e.location;
  if (!U.isValid(target)) return floor(e, U.offsetFrom(loc, U.rand(-180, 180), 32));
  const l = target.location;
  const d = U.dist2D(l, loc);
  const k = Math.max(0, d - short) / Math.max(0.001, d);
  return { x: loc.x + (l.x - loc.x) * k, y: l.y, z: loc.z + (l.z - loc.z) * k };
}

// =============================================================================
// his claws and his weight
// =============================================================================
/** Where one of his front claws would come down for somebody: as near to them as it reaches. @param {Entity} e @param {any} s @param {number} side 1: the right one @param {Vector3} l */
function reachFor(e, s, side, l) {
  const [, , z] = IMPALE.body;
  const hip = U.offsetFrom(e.location, s.yaw, HIP[0] - z, side * HIP[1]);
  const far = clamp(U.dist2D(hip, l), IMPALE.near, IMPALE.far);
  const round = side * clamp(side * U.wrapDeg(U.yawTo(hip, l) - s.yaw), IMPALE.inner, IMPALE.outer);
  const low = side > 0 ? "r" : "l";
  C.prop(e, s, "zt:far_" + low, Math.round(far * 10) / 10);
  C.prop(e, s, "zt:swing_" + low, Math.round(round * 2) / 2);
  return U.offsetFrom(hip, s.yaw + round, far);
}
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function impale(e, s, target) {
  const dim = e.dimension;
  const r = HITS.impale.r[s.phase];
  for (let k = 0; k <= s.phase; k++) {
    const at = IMPALE.hits[k];
    const side = k % 2 ? -1 : 1;
    if (target && s.t >= at - 28 && s.prevT < at - IMPALE.lock) s.claws[k] = floor(e, reachFor(e, s, side, target.location));
    const claw = s.claws[k];
    if (!claw) continue;
    if (C.crossed(s, at - IMPALE.lock)) {
      U.particle(dim, "zt:target_ring", U.onFloor(dim, claw, 0.1), { radius: r });
      U.sound(dim, "zt.osmatron.step", claw, 1.5, 1.6);
    }
    if (C.crossed(s, at)) {
      for (const v of within(e, s, claw, r)) hit(e, s, v, HITS.impale.much, claw, 1.4, 0.6);
      U.particle(dim, "zt:osma_drag", { x: claw.x, y: claw.y + 0.5, z: claw.z }, { dir: { x: 0, y: 1, z: 0 } });
      U.particle(dim, "zt:shockwave_dust", claw, { radius: 5 });
      U.sound(dim, "zt.osmatron.claw", claw, 3, U.rand(0.9, 1.1));
      U.quake(dim, claw, 46, 1.6, 0.4);
    }
  }
}

/** How far round his leg is, so many ticks into its sweep. @param {number} t */
function swept(t) {
  const u = clamp(t, 0, SWEEP.long);
  const i = Math.min(SWEEP.long - 1, Math.floor(u));
  return SWEEP.path[i] + (SWEEP.path[i + 1] - SWEEP.path[i]) * (u - i);
}
/** @param {Entity} e @param {any} s */
function sweep(e, s) {
  const dim = e.dimension;
  const loc = e.location;
  for (let k = 0; k <= s.phase; k++) {
    const t0 = SWEEP.starts[k];
    const side = k % 2 ? -1 : 1;
    if (C.crossed(s, t0 - 10)) {
      s.hitThisSwing.clear();
      U.sound(dim, "zt.osmatron.step", loc, 3, 0.7);
    }
    if (s.t <= t0 || s.prevT >= t0 + SWEEP.long) continue;
    if (s.prevT <= t0) U.sound(dim, "zt.osmatron.sweep", loc, 4, 0.9);
    const hip = U.offsetFrom(loc, s.yaw, HIP[0], side * HIP[1]);
    const from = swept(s.prevT - t0);
    const to = swept(s.t - t0);
    for (const v of C.victims(e, s, hip, SWEEP.reach + 10)) {
      if (s.hitThisSwing.has(v.id)) continue;
      const size = U.bodySize(v);
      const d = U.dist2D(v.location, hip);
      if (d < HITS.sweep.from || d > SWEEP.reach + 1.5 + size.r) continue;
      const round = side * U.wrapDeg(U.yawTo(hip, v.location) - s.yaw);
      const wide = Math.atan2(1.7 + size.r, d) / U.DEG;
      if (round > from + wide || round < to - wide) continue;
      // (who's in the air is over it)
      const feet = v.location.y - loc.y;
      if (feet > (size.h > 6 ? 8 : 0.6) || feet < -3 - size.h) continue;
      s.hitThisSwing.add(v.id);
      hit(e, s, v, HITS.sweep.much);
      const along = U.rightOf(s.yaw + side * round);
      U.knock(v, along.x * -side, along.z * -side, 3.2, 0.7);
    }
    const tip = U.offsetFrom(hip, s.yaw + side * to, SWEEP.reach - 1);
    const along = U.rightOf(s.yaw + side * to);
    U.particle(dim, "zt:osma_drag", { x: tip.x, y: loc.y + 0.4, z: tip.z }, { dir: { x: along.x * -side, y: 0, z: along.z * -side } });
    U.particle(dim, "zt:osma_dust", { x: tip.x, y: loc.y + 0.4, z: tip.z }, { size: 3 });
    const half = U.offsetFrom(hip, s.yaw + side * to, 22);
    U.particle(dim, "zt:osma_drag", { x: half.x, y: loc.y + 0.4, z: half.z }, { dir: { x: along.x * -side, y: 0, z: along.z * -side } });
  }
}

/** @param {Entity} e @param {any} s */
function quake(e, s) {
  const dim = e.dimension;
  const loc = { ...e.location };
  for (let k = 0; k <= s.phase; k++) {
    if (C.crossed(s, QUAKE.hits[k] - 12) && k === 0) U.particle(dim, "zt:target_ring", U.onFloor(dim, loc, 0.1), { radius: HITS.stomp.r });
    if (!C.crossed(s, QUAKE.hits[k])) continue;
    for (const v of within(e, s, loc, HITS.stomp.r, 3)) hit(e, s, v, HITS.stomp.much, loc, 2.2, 0.8);
    s.rings.push({ at: loc, r: HITS.ring.from, dim, hit: new Set() });
    U.particle(dim, "zt:shockwave_dust", loc, { radius: 18 });
    U.particle(dim, "zt:osma_nova", loc, { radius: 24 });
    U.sound(dim, "zt.osmatron.slam", loc, 5, U.rand(0.85, 1));
    U.sound(dim, "zt.osmatron.land", loc, 3, 1.2);
    U.quake(dim, loc, 90, 2.6, 0.6);
  }
}
/** Is somebody on the ground (and so in the way of what runs over it)? @param {Entity} v */
function grounded(v) {
  try {
    return v.isOnGround;
  } catch {
    return true;
  }
}
/** The rings that run out from under him: jump them. @param {Entity} e @param {any} s */
function tickRings(e, s) {
  const { speed, to, much } = HITS.ring;
  for (const ring of [...s.rings]) {
    const from = ring.r;
    ring.r += speed;
    if (ring.r > to) s.rings.splice(s.rings.indexOf(ring), 1);
    if (Math.floor(ring.r / 4) > Math.floor(from / 4)) U.particle(ring.dim, "zt:osma_front", { x: ring.at.x, y: ring.at.y + 0.2, z: ring.at.z }, { radius: ring.r });
    if (Math.floor(ring.r / 9) > Math.floor(from / 9)) U.particle(ring.dim, "zt:shockwave", ring.at, { radius: ring.r });
    for (const v of C.victims(e, s, ring.at, ring.r + 3)) {
      const d = U.dist2D(v.location, ring.at);
      if (ring.hit.has(v.id) || d < from - 0.6 || d > ring.r + 0.4 || Math.abs(v.location.y - ring.at.y) > 4 || !grounded(v)) continue;
      ring.hit.add(v.id);
      hit(e, s, v, much, ring.at, 0.7, 0.8);
    }
  }
}

// =============================================================================
// his guns, his rockets and his cannon
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function guns(e, s, target) {
  const dim = e.dimension;
  if (C.crossed(s, 2)) U.sound(dim, "zt.osmatron.spin", onTop(e, s, 14, GUN[1]), 4, 0.8);
  if (s.t < GUNS.fire || !s.mark) {
    s.mark = shortOf(e, target, CFG.short[s.phase]);
    return;
  }
  if (s.t >= GUNS.stop) return;
  chase(e, s, target, CFG.chase[s.phase]);
  shoot(e, s, HITS.guns.much);
}
/** One tick of both his guns at his mark. @param {Entity} e @param {any} s @param {number} much */
function shoot(e, s, much) {
  const dim = e.dimension;
  const n = system.currentTick;
  // (one of them a tick)
  const side = n % 2 ? 1 : -1;
  const from = onTop(e, s, GUN[0], GUN[1], side * GUN[2]);
  const dir = U.norm(U.sub(s.mark, from));
  const far = Math.max(1, reaches(dim, from, dir, 130));
  const tip = U.add(from, U.scale(dir, far));
  if (n % 4 < 2) {
    const mouth = U.add(from, U.scale(dir, MUZZLE));
    const wild = { x: dir.x + U.rand(-0.015, 0.015), y: dir.y + U.rand(-0.015, 0.015), z: dir.z + U.rand(-0.015, 0.015) };
    if (far > MUZZLE) U.particle(dim, "zt:osma_tracer", mouth, { dir: U.norm(wild), len: far - MUZZLE, size: 2 });
    U.particle(dim, "zt:osma_shells", U.add(from, U.scale(dir, 3)), { dir: U.scale(U.rightOf(s.yaw + s.turn), side) });
    U.sound(dim, "zt.osmatron.gun", mouth, 3, U.rand(0.92, 1.08));
  } else {
    const about = { x: tip.x + U.rand(-1, 1), y: tip.y + 0.1, z: tip.z + U.rand(-1, 1) };
    U.particle(dim, "zt:osma_hit", about, { size: 1.3 });
    if (n % 8 < 4) U.particle(dim, "zt:osma_dust", about, { size: 1.6 });
    if (n % 8 === 2) U.sound(dim, "zt.osmatron.impact", tip, 1.4, U.rand(0.8, 1.1));
  }
  if (n % 5 < 2) burnAlong(e, s, from, tip, HITS.guns.r, 12, much, false);
}
/** Whoever's in the last part of what comes from him to a place. @param {Entity} e @param {any} s @param {Vector3} from @param {Vector3} tip @param {number} wide @param {number} last @param {number} much @param {boolean} fire */
function burnAlong(e, s, from, tip, wide, last, much, fire) {
  const d = U.sub(from, tip);
  const long = Math.min(last, U.len(d));
  const back = U.add(tip, U.scale(U.norm(d), long));
  for (const v of C.victims(e, s, U.scale(U.add(tip, back), 0.5), long / 2 + 4)) {
    const size = U.bodySize(v);
    const l = v.location;
    if (U.distToSegment({ x: l.x, y: l.y + Math.min(size.h, 5) / 2, z: l.z }, back, tip) > wide + Math.max(size.r, Math.min(size.h, 5) / 3)) continue;
    hit(e, s, v, much);
    if (fire) burn(v, 4);
  }
}
/** @param {Entity} v @param {number} seconds */
function burn(v, seconds) {
  try {
    v.setOnFire(seconds, true);
  } catch {
    /* it doesn't burn */
  }
}

/** Something of his on its way through the air, on a bow: from a to b by way of over c. @param {any} s @param {Dimension} dim @param {"rocket" | "glob"} kind @param {Vector3} a @param {Vector3} c @param {Vector3} b @param {number} long */
function launch(s, dim, kind, a, c, b, long) {
  try {
    const f = { kind, e: dim.spawnEntity(kind === "rocket" ? ROCKET : GLOB, a), dim, a, c, b, t: 0, long };
    head(f, 0);
    s.flights.push(f);
    U.particle(dim, "zt:target_ring", U.onFloor(dim, b, 0.1), { radius: HITS[kind].r });
  } catch (err) {
    U.trouble(`his ${kind}`, err);
  }
}
/** Where it is after such a share of its way. @param {any} f @param {number} u */
function bow(f, u) {
  const v = 1 - u;
  const at = (/** @type {"x" | "y" | "z"} */ k) => v * v * f.a[k] + 2 * v * u * f.c[k] + u * u * f.b[k];
  return { x: at("x"), y: at("y"), z: at("z") };
}
/** It points where it goes. @param {any} f @param {number} u */
function head(f, u) {
  if (f.kind !== "rocket") return;
  const d = U.sub(bow(f, Math.min(1, u + 0.03)), bow(f, Math.max(0, u - 0.03)));
  put(f.e, "zt:yaw", U.yawTo({ x: 0, y: 0, z: 0 }, d));
  put(f.e, "zt:pitch", clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)) / U.DEG, -90, 90));
}
/** @param {Entity} e @param {any} s */
function tickFlights(e, s) {
  for (const f of [...s.flights]) {
    f.t++;
    // (a little faster and faster)
    const u = Math.min(1, (f.t / f.long) ** 1.15);
    const at = bow(f, u);
    let end = u >= 1;
    // what's in its way on its way down stops it: a roof does
    if (!end && u > 0.55 && f.dim.getBlock(at)?.isSolid) end = true;
    if (!end && U.isValid(f.e)) {
      glide(f.e, at);
      head(f, u);
      if (f.t % 2 === 0) U.particle(f.dim, f.kind === "rocket" ? "zt:osma_trail" : "zt:blight_drip", at, { size: f.kind === "rocket" ? 1.6 : 2 });
      if (f.t === Math.round(f.long * 0.5)) U.particle(f.dim, "zt:target_ring", U.onFloor(f.dim, f.b, 0.1), { radius: HITS[/** @type {"rocket" | "glob"} */ (f.kind)].r });
      continue;
    }
    s.flights.splice(s.flights.indexOf(f), 1);
    remove(f.e);
    if (f.kind === "rocket") blast(e, s, f.dim, at);
    else splash(e, s, f.dim, at);
  }
}
/** @param {Entity} e @param {any} s @param {Dimension} dim @param {Vector3} at */
function blast(e, s, dim, at) {
  const { r, much } = HITS.rocket;
  for (const v of within(e, s, at, r)) hit(e, s, v, U.dist2D(v.location, at) < r / 2 ? much : much * 0.65, at, 1.2, 0.6);
  U.particle(dim, "zt:osma_blast", { x: at.x, y: at.y + 0.8, z: at.z }, { radius: r });
  U.particle(dim, "zt:osma_sparks", { x: at.x, y: at.y + 0.5, z: at.z }, { size: 2 });
  U.sound(dim, "zt.osmatron.blast", at, 3, U.rand(0.8, 1.1));
  U.quake(dim, at, 28, 0.9, 0.3);
}
/** Where the next one's to come down: on somebody, ahead of them, or about them. @param {Entity} e @param {Entity | undefined} target @param {number} n @param {number} long how long it's on its way @param {number} wide */
function mark(e, target, n, long, wide) {
  if (!U.isValid(target)) return floor(e, U.offsetFrom(e.location, U.rand(-180, 180), U.rand(18, 44)));
  const l = target.location;
  if (n % 3 === 0) return floor(e, l);
  let go = { x: 0, y: 0, z: 0 };
  try {
    go = target.getVelocity();
  } catch {
    /* ignore */
  }
  const k = n % 3 === 1 ? long * 0.6 : 0;
  const a = U.rand(0, Math.PI * 2);
  const r = n % 3 === 1 ? U.rand(0, 3) : U.rand(5, wide);
  return floor(e, { x: l.x + go.x * k + Math.cos(a) * r, y: l.y, z: l.z + go.z * k + Math.sin(a) * r });
}
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function rockets(e, s, target) {
  for (const k of SALVO[s.phase]) if (C.crossed(s, ROCKETS.first + k * ROCKETS.every)) rocket(e, s, k % 2 ? -1 : 1, mark(e, target, k, HITS.rocket.flight, HITS.rocket.wide[s.phase]));
}
/** One of them leaves a pod. @param {Entity} e @param {any} s @param {number} side @param {Vector3} to */
function rocket(e, s, side, to) {
  const dim = e.dimension;
  const yaw = s.yaw + s.turn + (s.anim === ANIM.STORM ? facing(s) : 0);
  const mouth = U.offsetFrom(e.location, yaw, POD[0], side * POD[2], POD[1] + (SUNK[s.anim] ?? 0));
  const f = U.forward(yaw);
  const tilt = -ROCKETS.tilt * U.DEG;
  const out = { x: f.x * Math.cos(tilt), y: Math.sin(tilt), z: f.z * Math.cos(tilt) };
  const from = U.add(mouth, U.scale(out, TUBE));
  const d = U.dist2D(from, to);
  launch(s, dim, "rocket", from, U.add(from, U.scale(out, d * 0.5 + 16)), to, HITS.rocket.flight);
  U.particle(dim, "zt:osma_blast", from, { radius: 1.6 });
  U.sound(dim, "zt.osmatron.rocket", from, 3.5, U.rand(0.9, 1.15));
}

/** His beam, for this tick: from his lens to where something stops it. @param {Entity} e @param {any} s @param {number} yaw which way his cannon looks @param {number} down how far down @param {number} thick tenths @returns {{ from: Vector3, tip: Vector3 }} */
function shine(e, s, yaw, down, thick) {
  const dim = e.dimension;
  const f = U.forward(yaw);
  const dir = { x: f.x * Math.cos(down * U.DEG), y: -Math.sin(down * U.DEG), z: f.z * Math.cos(down * U.DEG) };
  const mid = U.offsetFrom(e.location, yaw, LENS[0], 0, LENS[1] + (SUNK[s.anim] ?? 0));
  const from = U.add(mid, U.scale(dir, LENS_OUT));
  const reach = reaches(dim, from, dir, 140);
  if (!U.isValid(s.ray)) {
    try {
      s.ray = dim.spawnEntity(BEAM, mid);
    } catch (err) {
      U.trouble("his laser", err);
    }
  }
  if (U.isValid(s.ray)) {
    glide(s.ray, mid);
    try {
      s.ray.setRotation({ x: 0, y: U.wrapDeg(yaw) });
    } catch {
      /* gone */
    }
    put(s.ray, "zt:pitch", clamp(down, -90, 90));
    put(s.ray, "zt:reach", clamp(reach, 0, 160));
    put(s.ray, "zt:thick", clamp(Math.round(thick), 0, 40));
  }
  return { from, tip: U.add(from, U.scale(dir, reach)) };
}
/** @param {any} s */
function quench(s) {
  remove(s.ray);
  s.ray = undefined;
}
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function laser(e, s, target) {
  const dim = e.dimension;
  const { charge, fire, stop } = LASER;
  const tick = system.currentTick;
  if (!s.mark) s.mark = shortOf(e, target, 0);
  const yaw = s.yaw + s.turn;
  if (s.t < fire) {
    // it follows them, thin as a thread; and then draws back a little
    if (s.t < fire - 5) s.mark = shortOf(e, target, 0);
    else if (C.crossed(s, fire - 5)) s.mark = shortOf(e, target, CFG.short[s.phase]);
    if (C.crossed(s, charge)) U.sound(dim, "zt.osmatron.charge", onTop(e, s, 14, LENS[1]), 4, 1);
    if (s.t > charge + 4) {
      const { from } = shine(e, s, yaw, s.beam, 1);
      if (tick % 5 === 0) U.particle(dim, "zt:osma_gather", from, { size: 5 });
    }
    return;
  }
  if (s.t >= stop) {
    quench(s);
    return;
  }
  if (s.prevT < fire) {
    U.sound(dim, "zt.osmatron.laser", onTop(e, s, 14, LENS[1]), 5, 1);
    U.quake(dim, e.location, 90, 1.2, 0.5);
  }
  chase(e, s, target, CFG.chase[s.phase] + 0.01);
  // (it swells as it starts, and thins out as it ends)
  const { from, tip } = shine(e, s, yaw, s.beam, 13 * clamp(Math.min((s.t - fire) / 4, (stop - s.t) / 6), 0.1, 1));
  if (tick % 2 === 0) U.particle(dim, "zt:osma_burn", tip);
  if (tick % 14 === 0) {
    U.sound(dim, "zt.osmatron.beaming", from, 3, U.rand(0.95, 1.05));
    U.sound(dim, "zt.osmatron.sizzle", tip, 2, U.rand(0.8, 1.1));
  }
  if (tick % 5 === 0) burnAlong(e, s, from, tip, HITS.laser.r, 60, HITS.laser.much, true);
  ignite(e, s, tip);
}
/** The ground's on fire where it's been. @param {Entity} e @param {any} s @param {Vector3} tip */
function ignite(e, s, tip) {
  // (only the ground: not the side of a pillar)
  if (Math.abs(floor(e, tip).y - tip.y) > 1.2) return;
  const last = s.fires[s.fires.length - 1];
  if (last && U.len(U.sub(last.at, tip)) < 2.4 && last.until > system.currentTick + 50) return;
  s.fires.push({ dim: e.dimension, at: { ...tip }, until: system.currentTick + HITS.fire.ticks });
  if (s.fires.length > 14) s.fires.shift();
}
/** @param {Entity} e @param {any} s @param {number} tick */
function tickFires(e, s, tick) {
  if (tick % 8 !== 0 || !s.fires.length) return;
  s.fires = s.fires.filter((/** @type {any} */ f) => f.until > tick);
  const burnt = new Set();
  for (const f of s.fires) {
    U.particle(f.dim, "zt:osma_fire", f.at, { radius: HITS.fire.r });
    for (const v of within(e, s, f.at, HITS.fire.r, 1.5)) {
      if (burnt.has(v.id)) continue;
      burnt.add(v.id);
      hit(e, s, v, HITS.fire.much);
      burn(v, 3);
    }
  }
}

// =============================================================================
// Ram Charge, and what comes of it
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function ram(e, s, target) {
  const dim = e.dimension;
  const loc = e.location;
  const speed = RAM.speed * pace(s);
  if (s.t < RAM.go) {
    // he looks at them still, and then he doesn't any more: the way he'll go is marked
    if (target && s.t < RAM.lock) C.turnToward(e, s, U.yawTo(loc, target.location), 1);
    if (C.crossed(s, RAM.go - 14) || C.crossed(s, RAM.go - 3)) U.sound(dim, "zt.osmatron.claw", loc, 2.5, 0.7);
    if (C.crossed(s, RAM.lock)) {
      for (let d = 18; d <= 54; d += 9) U.particle(dim, "zt:target_ring", U.onFloor(dim, floor(e, U.offsetFrom(loc, s.yaw, d)), 0.1), { radius: HITS.ram.wide[s.phase] });
      U.sound(dim, "zt.osmatron.roar", loc, 4, 1.2);
    }
    return;
  }
  if (s.prevT < RAM.go) s.hitThisSwing.clear();
  const a = s.arena;
  const ahead = U.forward(s.yaw);
  if (a) {
    // into one of the pillars?
    for (const p of Trials.standing(a)) {
      const dx = p.x - loc.x;
      const dz = p.z - loc.z;
      const on = dx * ahead.x + dz * ahead.z;
      if (on < 4 || on > 17.5 || Math.abs(dx * ahead.z - dz * ahead.x) > 13) continue;
      Trials.breakPillar(a, p.i);
      crash(e, s, { x: p.x, y: a.y, z: p.z }, "§e§lHe's stunned! §r§7Everything hurts him §f4 times§7 as much");
      return;
    }
    // or as far as the pillars, and no further
    const m = Trials.middle(a);
    if ((loc.x - m.x) * ahead.x + (loc.z - m.z) * ahead.z > 33) {
      stopped(e, s);
      return;
    }
  } else if (C.findHardBlock(dim, loc, s.yaw, [9, 12], 8, [1, 9])) {
    crash(e, s, U.offsetFrom(loc, s.yaw, 11), "§e§lHe's stunned! §r§7Everything hurts him §f4 times§7 as much");
    return;
  }
  C.followGround(e, s, speed, s.yaw, false);
  for (const v of C.victims(e, s, U.offsetFrom(loc, s.yaw, 6), 26)) {
    if (s.hitThisSwing.has(v.id)) continue;
    const size = U.bodySize(v);
    const d = U.sub(v.location, loc);
    const on = d.x * ahead.x + d.z * ahead.z;
    const off = d.x * -ahead.z + d.z * ahead.x;
    if (Math.abs(off) > HITS.ram.wide[s.phase] + size.r || on < -8 || on > 16 + size.r || d.y > 14 || d.y < -3 - size.h) continue;
    s.hitThisSwing.add(v.id);
    hit(e, s, v, HITS.ram.much);
    // (aside, and on)
    const way = off >= 0 ? 1 : -1;
    U.knock(v, ahead.x - ahead.z * way * 1.4, ahead.z + ahead.x * way * 1.4, 3.4, 0.9);
  }
  if (system.currentTick % 5 === 0) {
    step(e, s, 0.8);
    U.particle(dim, "zt:shockwave_dust", loc, { radius: 9 });
  }
}
/** @param {Entity} e @param {any} s */
function stopped(e, s) {
  U.particle(e.dimension, "zt:shockwave_dust", U.offsetFrom(e.location, s.yaw, 10), { radius: 12 });
  U.sound(e.dimension, "zt.osmatron.claw", e.location, 4, 0.6);
  C.startAnim(e, s, C.NONE);
  s.cooldown = 16;
}
/** @param {Entity} e @param {any} s @param {Vector3} at @param {string} text */
function crash(e, s, at, text) {
  const dim = e.dimension;
  const loc = e.location;
  begin(e, s, ANIM.STUN);
  C.prop(e, s, "zt:down", true);
  U.particle(dim, "zt:osma_rubble", { x: at.x, y: loc.y + 12, z: at.z }, { wide: 8 });
  U.particle(dim, "zt:shockwave_dust", { x: at.x, y: loc.y, z: at.z }, { radius: 14 });
  U.particle(dim, "zt:osma_blast", { x: at.x, y: loc.y + 14, z: at.z }, { radius: 7 });
  U.sound(dim, "zt.osmatron.crash", loc, 5, 0.9);
  U.sound(dim, "zt.osmatron.stun", loc, 4, 0.9);
  U.quake(dim, loc, 110, 3.6, 1);
  U.tell(dim, loc, 110, text);
}
/** @param {Entity} e @param {any} s @param {number} tick */
function dazed(e, s, tick) {
  if (tick % 6 === 0) U.particle(e.dimension, "zt:osma_daze", U.offsetFrom(e.location, s.yaw, 0, 0, BRAIN[1] - 3), { radius: 11 });
  if (C.crossed(s, STUN.up)) {
    C.prop(e, s, "zt:down", false);
    U.sound(e.dimension, "zt.osmatron.roar", e.location, 3, 1.1);
  }
}

// =============================================================================
// Blight Rain
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function rain(e, s, target) {
  const dim = e.dimension;
  for (let k = 0; k < RAIN.most; k++) {
    // (all of them only in his last phase)
    if (!C.crossed(s, RAIN.first + k * RAIN.every) || (s.phase < 2 && k % 4 === 3)) continue;
    const from = U.offsetFrom(e.location, s.yaw + s.turn, BRAIN[0], 0, BRAIN[1]);
    const to = mark(e, target, k, HITS.glob.flight, 17);
    const mid = U.scale(U.add(from, to), 0.5);
    launch(s, dim, "glob", from, { x: mid.x, y: from.y + 30, z: mid.z }, to, HITS.glob.flight + U.randInt(0, 8));
    U.particle(dim, "zt:blight_splash", from, { radius: 4 });
    U.sound(dim, "zt.osmatron.spit", from, 3.5, U.rand(0.85, 1.15));
  }
}
/** @param {Entity} e @param {any} s @param {Dimension} dim @param {Vector3} at */
function splash(e, s, dim, at) {
  for (const v of within(e, s, at, HITS.glob.r)) {
    hit(e, s, v, HITS.glob.much, at, 0.5, 0.3);
    sicken(v, 100);
  }
  U.particle(dim, "zt:blight_splash", { x: at.x, y: at.y + 0.3, z: at.z }, { radius: HITS.glob.r });
  U.sound(dim, "zt.osmatron.splash", at, 2.5, U.rand(0.85, 1.1));
  try {
    const pool = dim.spawnEntity(POOL, { x: at.x, y: at.y + 0.04, z: at.z });
    pool.setRotation({ x: 0, y: U.rand(-180, 180) });
    put(pool, "zt:left", 0.58);
    s.pools.push({ e: pool, dim, at: { ...at }, t: 0 });
    if (s.pools.length > 16) remove(s.pools.shift().e);
  } catch (err) {
    U.trouble("a pool of blight", err);
  }
}
/** @param {Entity} v @param {number} ticks */
function sicken(v, ticks) {
  try {
    v.addEffect("poison", ticks, { amplifier: 1 });
    v.addEffect("slowness", Math.min(ticks, 50), { amplifier: 1 });
  } catch {
    /* it doesn't feel it */
  }
}
/** @param {Entity} e @param {any} s */
function tickPools(e, s) {
  const { r, ticks, much } = HITS.pool;
  const sick = new Set();
  for (const p of [...s.pools]) {
    p.t++;
    if (p.t >= ticks || !U.isValid(p.e)) {
      remove(p.e);
      s.pools.splice(s.pools.indexOf(p), 1);
      continue;
    }
    // (it dries up at the end)
    const left = clamp((ticks - p.t) / 40, 0.05, 1);
    if (left < 1 && p.t % 4 === 0) put(p.e, "zt:left", 0.58 * left);
    if (p.t % 16 === 0) U.particle(p.dim, "zt:blight_bubbles", { x: p.at.x, y: p.at.y + 0.15, z: p.at.z }, { radius: r * left });
    if (p.t % 10 !== 0) continue;
    for (const v of within(e, s, p.at, r * left - 0.3, 0.8)) {
      if (sick.has(v.id)) continue;
      sick.add(v.id);
      hit(e, s, v, much);
      sicken(v, 60);
    }
  }
}

// =============================================================================
// Mind Crush
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function crush(e, s, target) {
  const dim = e.dimension;
  const { r, much } = HITS.crush;
  if (C.crossed(s, CRUSH.mark)) {
    // one for each of them there (four at the most), and two that make it harder to get away
    const them = dim.getPlayers({ location: e.location, maxDistance: CFG.targetRange }).filter((p) => U.isVulnerablePlayer(p)).slice(0, 4);
    const at = (them.length ? them : target ? [target] : []).map((v) => floor(e, v.location));
    const first = at[0] ?? floor(e, U.offsetFrom(e.location, s.yaw, 30));
    const a = U.rand(0, 360);
    for (const d of [a, a + U.rand(110, 250)]) at.push(floor(e, U.offsetFrom(first, d, U.rand(12, 15))));
    s.minds = { at, held: [] };
    for (const c of at) U.particle(dim, "zt:mind_circle", U.onFloor(dim, c, 0.12), { radius: r, life: (CRUSH.lift - CRUSH.mark) / 20 });
    U.sound(dim, "zt.osmatron.mind", onTop(e, s, 0, BRAIN[1]), 5, 0.8);
  }
  const minds = s.minds;
  if (!minds) return;
  if (s.t < CRUSH.slam && system.currentTick % 5 === 0) for (const c of minds.at) U.particle(dim, "zt:mind_lift", c, { radius: r });
  if (C.crossed(s, CRUSH.lift)) {
    for (const c of minds.at) {
      U.sound(dim, "zt.osmatron.lift", c, 2.5, 1);
      for (const v of within(e, s, c, r - 0.4, 6)) if (!minds.held.includes(v)) minds.held.push(v);
    }
  }
  const held = minds.held.filter((/** @type {Entity} */ v) => U.isValid(v));
  if (s.t >= CRUSH.lift && s.t < CRUSH.slam) {
    for (const v of held) {
      try {
        v.addEffect("levitation", 8, { amplifier: 10, showParticles: false });
      } catch {
        /* it's too heavy */
      }
    }
  }
  if (C.crossed(s, CRUSH.slam)) {
    for (const v of held) {
      try {
        v.removeEffect("levitation");
      } catch {
        /* ignore */
      }
      hit(e, s, v, much);
      U.knock(v, 0, 0, 0, -2.6);
    }
    for (const c of minds.at) {
      U.particle(dim, "zt:osma_nova", c, { radius: r + 2 });
      U.particle(dim, "zt:shockwave_dust", c, { radius: r });
      U.sound(dim, "zt.osmatron.crush", c, 3, 0.9);
    }
    U.quake(dim, e.location, 90, 1.8, 0.5);
    s.minds = undefined;
  }
}

// =============================================================================
// Annihilation
// =============================================================================
/** How far round his upper half has turned by now (his animation turns it). @param {any} s @param {number} [t] */
const facing = (s, t = s.t) => 360 * STORM.turns * clamp((t - STORM.fire) / (STORM.stop - STORM.fire), 0, 1);
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function storm(e, s, target) {
  const dim = e.dimension;
  const loc = e.location;
  const { deploy, fire, stop, hot, cool } = STORM;
  const tick = system.currentTick;
  if (C.crossed(s, 1) || C.crossed(s, 20) || C.crossed(s, 39)) U.sound(dim, "zt.osmatron.alarm", loc, 6, 1);
  // (there's always something left to get behind)
  if (C.crossed(s, 1) && s.arena && Trials.standing(s.arena).length < 4) Trials.raisePillars(s.arena);
  if (C.crossed(s, deploy)) {
    U.sound(dim, "zt.osmatron.spin", loc, 4, 0.8);
    U.sound(dim, "zt.osmatron.charge", loc, 5, 0.8);
  }
  // where his laser strikes goes outward as he turns, where his guns do comes inward
  const share = clamp((s.t - fire) / (stop - fire), 0, 1);
  const far = HITS.storm.from + (HITS.storm.to - HITS.storm.from) * share;
  const close = HITS.storm.to - (HITS.storm.to - HITS.storm.from) * share;
  const up = LENS[1] + SUNK[ANIM.STORM];
  if (s.t < stop) {
    s.beam = near(Math.atan2(up, far - LENS[0]) / U.DEG, s.beam, 6);
    s.aim = near(Math.atan2(GUN[1] + SUNK[ANIM.STORM], close) / U.DEG, s.aim, 6);
    C.prop(e, s, "zt:beam", Math.round(s.beam * 2) / 2);
    C.prop(e, s, "zt:aim", Math.round(s.aim * 2) / 2);
  }
  const yaw = s.yaw + facing(s);
  if (s.t >= deploy + 6 && s.t < fire) {
    const { from } = shine(e, s, yaw, s.beam, 1);
    if (tick % 5 === 0) U.particle(dim, "zt:osma_gather", from, { size: 7 });
  } else if (s.t >= fire && s.t < stop) {
    if (s.prevT < fire) {
      U.sound(dim, "zt.osmatron.laser", loc, 6, 0.9);
      U.quake(dim, loc, 110, 2, 1);
      s.stormed = new Map();
    }
    const { from, tip } = shine(e, s, yaw, s.beam, 14);
    U.particle(dim, "zt:osma_burn", tip);
    for (const side of [1, -1]) {
      const g = U.offsetFrom(loc, yaw, GUN[0], side * GUN[2], GUN[1] + SUNK[ANIM.STORM]);
      const dir = U.norm(U.sub(U.offsetFrom(loc, yaw, close, side * GUN[2], 0), g));
      const long = reaches(dim, g, dir, 110);
      if (tick % 2 === (side > 0 ? 0 : 1) && long > MUZZLE) {
        U.particle(dim, "zt:osma_tracer", U.add(g, U.scale(dir, MUZZLE)), { dir, len: long - MUZZLE, size: 2 });
        U.particle(dim, "zt:osma_hit", U.add(g, U.scale(dir, long)), { size: 1.6 });
      }
    }
    if (tick % 3 === 0) U.sound(dim, "zt.osmatron.gun", from, 3, U.rand(0.92, 1.08));
    if (tick % 14 === 0) U.sound(dim, "zt.osmatron.beaming", from, 4, 1);
    if (tick % 4 === 0) ignite(e, s, tip);
    const turned = facing(s) - facing(s, s.prevT);
    for (const v of C.victims(e, s, loc, 60)) {
      if ((s.stormed.get(v.id) ?? 0) > tick) continue;
      const size = U.bodySize(v);
      const d = U.dist2D(v.location, loc);
      const back = U.wrapDeg(yaw - U.yawTo(loc, v.location));
      const wide = Math.atan2(1.8 + size.r, Math.max(1, d)) / U.DEG;
      if (back < -wide || back > turned + wide) continue;
      const r = HITS.storm.r + size.r;
      const lit = Math.abs(d - far) < r;
      if ((!lit && Math.abs(d - close) > r) || v.location.y - loc.y > 12 || !U.clearLine(dim, from, U.centerOf(v))) continue;
      s.stormed.set(v.id, tick + 12);
      hit(e, s, v, HITS.storm.much * (lit ? 1 : HITS.storm.guns), loc, 0.8, 0.4);
      if (lit) burn(v, 4);
    }
    // and one rocket after the other
    if (Math.floor(s.t / 7) > Math.floor(s.prevT / 7)) {
      const n = Math.floor(s.t / 7);
      rocket(e, s, n % 2 ? -1 : 1, n % 2 && target ? mark(e, target, 2, 0, 12) : floor(e, U.offsetFrom(loc, U.rand(-180, 180), U.rand(18, 50))));
    }
  }
  if (C.crossed(s, stop)) quench(s);
  if (C.crossed(s, hot)) {
    C.prop(e, s, "zt:hot", true);
    U.sound(dim, "zt.osmatron.steam", loc, 5, 1);
    U.sound(dim, "zt.osmatron.stun", loc, 4, 0.8);
    U.quake(dim, loc, 80, 2, 0.6);
    call(e, "§e§lHe's overheated! §r§7Everything hurts him more: §fnow§7!");
  }
  if (s.t > hot && s.t < cool) {
    if (tick % 4 === 0) U.particle(dim, "zt:osma_steam", U.offsetFrom(loc, U.rand(-180, 180), 9, 0, U.rand(18, 30)), { size: 2.2 });
    if (tick % 26 === 0) U.sound(dim, "zt.osmatron.steam", loc, 3, U.rand(1, 1.3));
  }
  if (C.crossed(s, cool)) C.prop(e, s, "zt:hot", false);
}

// =============================================================================
// how he comes, and how he changes
// =============================================================================
/** @param {Entity} e @param {any} s */
function arrive(e, s) {
  const p = C.nearestPlayer(e, CFG.targetRange);
  if (p) s.yaw = U.yawTo(e.location, p.location);
  s.arena = Trials.arenaAt(e.dimension, e.location);
  C.setHealth(e, CFG.maxHp, CFG.maxHp);
  begin(e, s, ANIM.ARRIVE);
  ward(e, true);
  C.applyRotation(e, s);
  U.sound(e.dimension, "zt.osmatron.fall", e.location, 6, 0.7);
  call(e, "§4§lLook up! §r§7Get away from the middle");
}
/** @param {Entity} e @param {any} s */
function arriving(e, s) {
  const dim = e.dimension;
  const loc = e.location;
  const { seen, land, roar, from } = ARRIVE;
  if (C.crossed(s, 1) || C.crossed(s, 20)) U.particle(dim, "zt:target_ring", U.onFloor(dim, loc, 0.12), { radius: 24 });
  if (s.t >= seen && s.t < land && s.t % 2 === 0) {
    const high = from * (1 - ((s.t - seen) / (land - seen)) ** 2.6);
    U.particle(dim, "zt:osma_fall", { x: loc.x, y: loc.y + high + 14, z: loc.z });
  }
  if (C.crossed(s, land)) {
    if (s.arena) Trials.landed(s.arena);
    // (it throws them, but it isn't what kills them)
    for (const v of within(e, s, loc, 24)) {
      const hp = v.getComponent("minecraft:health")?.currentValue ?? 0;
      if (hp > 10) U.hurt(v, 6, e);
      const away = U.sub(v.location, loc);
      U.knock(v, away.x, away.z, 3.4, 0.8);
    }
    for (const r of [14, 30, 46]) U.particle(dim, "zt:shockwave_dust", loc, { radius: r });
    U.particle(dim, "zt:osma_nova", loc, { radius: 54 });
    U.particle(dim, "zt:osma_rubble", { x: loc.x, y: loc.y + 2, z: loc.z }, { wide: 14 });
    U.sound(dim, "zt.osmatron.land", loc, 6, 0.8);
    U.quake(dim, loc, 140, 4, 1.4);
  }
  if (C.crossed(s, roar)) {
    U.sound(dim, "zt.osmatron.roar", loc, 6, 0.9);
    U.quake(dim, loc, 120, 1.6, 1.6);
    U.particle(dim, "zt:osma_wave", { x: loc.x, y: loc.y + 20, z: loc.z });
    U.tell(dim, loc, 160, "§4§lOSMATRON §r§chas come. §7Three phases, ten attacks, §c100,000 health§7: nothing he shoots goes through a giant pillar.");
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
  U.sound(e.dimension, "zt.osmatron.roar", e.location, 5, 1);
  U.quake(e.dimension, e.location, 100, 1.4, 1.2);
}

/** His health says which phase he should be in. @param {Entity} e @param {any} s */
function phases(e, s) {
  const hp = e.getComponent("minecraft:health")?.currentValue ?? CFG.maxHp;
  const want = hp <= CFG.maxHp * CFG.enragedAt ? 2 : hp <= CFG.maxHp * CFG.secondAt ? 1 : 0;
  if (want <= s.phase || s.anim === ANIM.ARRIVE || s.anim === ANIM.SHIFT) return;
  s.next = want;
  calm(e, s);
  begin(e, s, ANIM.SHIFT);
  ward(e, true);
  U.sound(e.dimension, "zt.osmatron.shift", e.location, 5, 0.9);
}
/** Whatever he was in the middle of is over. @param {Entity} e @param {any} s */
function calm(e, s) {
  quench(s);
  C.prop(e, s, "zt:down", false);
  C.prop(e, s, "zt:hot", false);
}
/** @param {Entity} e @param {any} s */
function shifting(e, s) {
  const dim = e.dimension;
  const loc = e.location;
  const mid = { x: loc.x, y: loc.y + 18, z: loc.z };
  if (s.t < SHIFT.burst && s.t % 5 === 0) U.particle(dim, "zt:osma_gather", mid, { size: 16 });
  if (!C.crossed(s, SHIFT.burst)) return;
  s.phase = s.next;
  C.prop(e, s, "zt:phase", s.phase);
  U.particle(dim, "zt:osma_wave", mid);
  U.particle(dim, "zt:osma_nova", loc, { radius: 48 });
  U.particle(dim, s.phase === 2 ? "zt:blight_splash" : "zt:osma_blast", mid, { radius: 14 });
  U.sound(dim, "zt.osmatron.burst", loc, 6, 0.9);
  U.sound(dim, "zt.osmatron.roar", loc, 5, 0.9);
  U.quake(dim, loc, 130, 3.4, 1.2);
  for (const v of within(e, s, loc, 44, 12)) {
    const away = U.sub(v.location, loc);
    U.knock(v, away.x, away.z, 2.6, 0.6);
  }
  // his arena stands up again with him, for the rest of it
  const up = s.arena ? Trials.raisePillars(s.arena) : 0;
  U.tell(dim, loc, 160, (s.phase === 2 ? "§4§lPhase 3: the blight breaks out of him. §r§7Watch for §cMind Crush§7 and §cAnnihilation§7." : "§6§lPhase 2: he's on fire. §r§7Watch for §cDeath Laser§7, §cRam Charge§7 and §cBlight Rain§7.")
    + (up ? " §7The pillars rise again." : ""));
}

// =============================================================================
// what he does next
// =============================================================================
/** What he can do, from which phase on, and how much he likes to (d: how far off they are, off: how far from straight ahead). @type {{ act: number, from: number, like: (d: number, off: number, e: Entity, s: any) => number }[]} */
const MOVES = [
  { act: ANIM.IMPALE, from: 0, like: (d, off) => (d < 42 && off < 95 ? 3 : 0) },
  { act: ANIM.SWEEP, from: 0, like: (d, off) => (d > 15 && d < 44 && off < 100 ? 2.6 : 0) },
  { act: ANIM.QUAKE, from: 0, like: (d) => (d < 16 ? 6 : d < 58 ? 1.8 : 0) },
  { act: ANIM.GUNS, from: 0, like: (d, off) => (d > 17 && off < 105 ? 3 : 0) },
  { act: ANIM.ROCKETS, from: 0, like: (d) => (d > 12 ? 3 : 0.6) },
  { act: ANIM.LASER, from: 1, like: (d, off) => (d > 17 && off < 105 ? 3.4 : 0) },
  { act: ANIM.RAM, from: 1, like: (d, off, e, s) => (d > 18 && off < 100 && fromHome(e, s) < 20 ? 3.4 : 0) },
  { act: ANIM.RAIN, from: 1, like: () => 2.6 },
  { act: ANIM.CRUSH, from: 2, like: () => 3.4 },
];
/** How far he is from the middle of his arena (0: he has none). @param {Entity} e @param {any} s */
const fromHome = (e, s) => (s.arena ? Trials.fromMiddle(s.arena, e.location) : 0);

/** @param {Entity} e @param {any} s @param {Entity} target @param {number} d @param {number} dy @param {number} off @returns {boolean} he's started on something */
function chooseAttack(e, s, target, d, dy, off) {
  const now = system.currentTick;
  if (s.phase === 2 && now >= s.stormAt && d < 75) {
    s.stormAt = now + CFG.storm;
    begin(e, s, ANIM.STORM);
    return true;
  }
  // (never the same twice running, and rather what he hasn't done for a while)
  const can = MOVES.filter((m) => m.from <= s.phase && m.act !== s.last).map((m) => ({
    act: m.act, like: m.like(d, off, e, s) * clamp((now - (s.used[m.act] ?? -999)) / 300, 0.15, 1.4) * (dy > 12 && m.act < ANIM.GUNS ? 0 : 1) }));
  let k = Math.random() * can.reduce((sum, m) => sum + m.like, 0);
  if (k <= 0) return false;
  const next = can.find((m) => (k -= m.like) <= 0) ?? can[can.length - 1];
  if (next.act === ANIM.RAM && off > 9) {
    // (he turns to them first, on his feet: walk)
    s.wants = now + 70;
    return false;
  }
  begin(e, s, next.act);
  return true;
}

/** Three of his claws come down: whoever's under one feels it. @param {Entity} e @param {any} s @param {number} loud */
function step(e, s, loud) {
  const dim = e.dimension;
  s.foot = -s.foot;
  const feet = FEET.filter((_, i) => (s.foot > 0 ? [0, 3, 4] : [1, 2, 5]).includes(i)).map(([ahead, right]) => U.offsetFrom(e.location, s.yaw, ahead, right));
  for (const f of feet) {
    U.particle(dim, "zt:footstep", f);
    for (const v of within(e, s, f, HITS.step.r, 2)) if (U.bodySize(v).h < 12) hit(e, s, v, HITS.step.much, f, 0.8, 0.3);
  }
  U.sound(dim, "zt.osmatron.step", feet[0], 2.6 * loud, U.rand(0.9, 1.1));
  U.sound(dim, "zt.osmatron.step", feet[1], 2 * loud, U.rand(0.8, 1));
  U.quake(dim, e.location, 70, 0.8 * loud, 0.3);
}

/** What he does when he isn't in the middle of something: he walks, or turns, on his six legs, or he stands. @param {Entity} e @param {any} s @param {Entity | undefined} target */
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
  const m = s.arena && Trials.middle(s.arena);
  const out = m ? U.dist2D(loc, m) : 0;
  // after somebody; or back to his place
  let to = target?.location;
  let come = false;
  if (!to || system.currentTick > s.wants) s.wants = 0;
  if (to) {
    const d = U.dist2D(loc, to);
    const off = Math.abs(U.wrapDeg(U.yawTo(loc, to) - s.yaw));
    if (s.wants && off < 9) {
      s.wants = 0;
      begin(e, s, ANIM.RAM);
      return;
    }
    if (!s.wants && s.cooldown <= 0 && chooseAttack(e, s, /** @type {Entity} */ (target), d, to.y - loc.y, off)) return;
    come = d > CFG.approachRange && !s.wants;
    const f = U.forward(U.yawTo(loc, to));
    if (m && out > CFG.home && (loc.x - m.x) * f.x + (loc.z - m.z) * f.z > 0) come = false;
    // (he goes back before he goes for them again)
    if (m && out > CFG.home + 6 && !s.wants) {
      to = m;
      come = true;
    }
  } else if (m && out > 3) {
    to = m;
    come = true;
  }
  let go = GO.STAND;
  let speed = 0;
  if (to) {
    const off = U.wrapDeg(U.yawTo(loc, to) - s.yaw);
    const way = Math.abs(off);
    const turning = s.go === GO.RIGHT || s.go === GO.LEFT;
    if (way > (s.wants ? 8 : turning ? 10 : come ? 34 : 55)) {
      go = off > 0 ? GO.RIGHT : GO.LEFT;
      C.turnToward(e, s, s.yaw + off, (TURN.step / (TURN.cycle / 2)) * k);
    } else if (come) {
      go = GO.WALK;
      speed = (WALK.stride / (WALK.cycle / 2)) * k;
      C.turnToward(e, s, s.yaw + off, 0.7 * k);
    }
  }
  if (go !== s.go) s.stepTick = go === GO.WALK ? WALK.cycle / 4 : TURN.cycle / 4;
  s.go = go;
  C.prop(e, s, "zt:go", go);
  C.prop(e, s, "zt:moving", go === GO.WALK);
  C.followGround(e, s, speed, s.yaw, false);
  if (go === GO.STAND) return;
  s.stepTick -= k;
  if (s.stepTick > 0) return;
  s.stepTick += go === GO.WALK ? WALK.cycle / 2 : TURN.cycle / 2;
  step(e, s, 1);
  if (go === GO.WALK && !s.arena) C.trample(e, s);
}

/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function everyTick(e, s, target) {
  const tick = system.currentTick;
  if (tick % 20 === 0) s.arena = Trials.arenaAt(e.dimension, e.location);
  phases(e, s);
  look(e, s, target);
  if (s.ray && s.anim !== ANIM.LASER && s.anim !== ANIM.STORM) quench(s);
  tickFlights(e, s);
  tickRings(e, s);
  tickPools(e, s);
  tickFires(e, s, tick);
}
/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function runAttack(e, s, target) {
  s.go = GO.STAND;
  if (s.anim === ANIM.IMPALE) impale(e, s, target);
  else if (s.anim === ANIM.SWEEP) sweep(e, s);
  else if (s.anim === ANIM.QUAKE) quake(e, s);
  else if (s.anim === ANIM.GUNS) guns(e, s, target);
  else if (s.anim === ANIM.ROCKETS) rockets(e, s, target);
  else if (s.anim === ANIM.LASER) laser(e, s, target);
  else if (s.anim === ANIM.RAM) ram(e, s, target);
  else if (s.anim === ANIM.STUN) dazed(e, s, system.currentTick);
  else if (s.anim === ANIM.RAIN) rain(e, s, target);
  else if (s.anim === ANIM.CRUSH) crush(e, s, target);
  else if (s.anim === ANIM.ROAR) roaring(e, s);
  else if (s.anim === ANIM.STORM) storm(e, s, target);
  else if (s.anim === ANIM.ARRIVE) arriving(e, s);
  else if (s.anim === ANIM.SHIFT) shifting(e, s);
}
/** How long what he's doing takes (three of a thing take longer than one). @param {any} s */
function lasts(s) {
  switch (s.anim) {
    case ANIM.IMPALE: return IMPALE.hits[s.phase] + IMPALE.rest;
    case ANIM.SWEEP: return SWEEP.starts[s.phase] + SWEEP.long + SWEEP.rest;
    case ANIM.QUAKE: return QUAKE.hits[s.phase] + QUAKE.rest;
    case ANIM.GUNS: return GUNS.end;
    case ANIM.ROCKETS: return ROCKETS.first + ROCKETS.every * ROCKETS.most + ROCKETS.rest;
    case ANIM.LASER: return LASER.end;
    case ANIM.RAM: return RAM.end;
    case ANIM.STUN: return STUN.end;
    case ANIM.RAIN: return RAIN.first + RAIN.every * RAIN.most + RAIN.rest;
    case ANIM.CRUSH: return CRUSH.end;
    case ANIM.STORM: return STORM.end;
    case ANIM.ARRIVE: return ARRIVE.end;
    case ANIM.SHIFT: return SHIFT.end;
    default: return ROAR.end;
  }
}
/** @param {Entity} e @param {any} s @param {number} ended */
function onAttackEnd(e, s, ended) {
  calm(e, s);
  if (ended === ANIM.ARRIVE || ended === ANIM.SHIFT) ward(e, false);
  // (the worst of it isn't the first thing he does in his last phase)
  if (ended === ANIM.SHIFT) s.stormAt = system.currentTick + 200;
}

/** Whom he goes for before anybody else: whoever's in his arena with him. @param {Entity} e @param {any} s @returns {Entity | undefined} */
function prefers(e, s) {
  const a = s.arena;
  if (!a) return undefined;
  const in_ = e.dimension.getPlayers({ location: Trials.middle(a), maxDistance: 100 }).filter((p) => U.isVulnerablePlayer(p) && Trials.arenaAt(e.dimension, p.location) === a);
  // (whoever he's after already, as long as nobody's much nearer)
  const far = (/** @type {Entity} */ v) => U.dist2D(v.location, e.location) - (v.id === s.target?.id ? 12 : 0);
  return in_.sort((x, y) => far(x) - far(y))[0];
}

// =============================================================================
// his end: his legs give way one after the other, his brain swells and swells, and bursts
// =============================================================================
const LOOT = /** @type {Array<[string, number, number]>} */ ([
  ["zt:soul_of_blight", 1, 1],
  ["zt:osmate_brick", 32, 64],
  ["minecraft:netherite_ingot", 4, 8],
  ["minecraft:diamond", 24, 48],
  ["minecraft:redstone_block", 24, 48],
  ["minecraft:iron_block", 24, 48],
  ["minecraft:enchanted_golden_apple", 2, 4],
]);
/** @param {any} c */
function corpseTick(c) {
  const dim = c.entity.dimension;
  const { loc, yaw, t } = c;
  const brain = U.offsetFrom(loc, yaw, 0, 0, 20);
  if (t === 1) {
    U.sound(dim, "zt.osmatron.death", loc, 6, 0.9);
    U.quake(dim, loc, 110, 1.6, 1.2);
  }
  DEATH.legs.forEach((at, k) => {
    if (t !== at) return;
    const foot = U.offsetFrom(loc, yaw, FEET[[0, 5, 1, 4][k]][0], FEET[[0, 5, 1, 4][k]][1]);
    U.sound(dim, "zt.osmatron.crash", foot, 4, U.rand(0.8, 1));
    U.particle(dim, "zt:shockwave_dust", foot, { radius: 8 });
    U.particle(dim, "zt:osma_sparks", { x: foot.x, y: foot.y + 6, z: foot.z }, { size: 4 });
    U.quake(dim, loc, 80, 1.8, 0.5);
  });
  if (t === DEATH.down) {
    U.sound(dim, "zt.osmatron.land", loc, 5, 0.7);
    U.particle(dim, "zt:shockwave_dust", loc, { radius: 20 });
    U.particle(dim, "zt:osma_nova", loc, { radius: 26 });
    U.quake(dim, loc, 110, 3, 1);
  }
  // it beats, faster and faster
  if (t >= DEATH.swell && t < DEATH.burst) {
    const left = DEATH.burst - t;
    if (t % Math.max(3, Math.round(left / 7)) === 0) {
      U.sound(dim, "zt.osmatron.mind", brain, 4, 1.7 - left / 90);
      U.particle(dim, "zt:osma_gather", brain, { size: 12 });
    }
    if (t % 6 === 0) U.particle(dim, "zt:osma_sparks", U.offsetFrom(loc, U.rand(-180, 180), U.rand(4, 12), 0, U.rand(8, 22)), { size: 3 });
    if (t % 10 === 0) U.quake(dim, loc, 90, 0.4 + (1 - left / 90) * 1.4, 0.6);
  }
  if (t === DEATH.burst) {
    U.particle(dim, "zt:osma_wave", brain);
    U.particle(dim, "zt:osma_gore", brain);
    U.particle(dim, "zt:blight_splash", brain, { radius: 16 });
    U.particle(dim, "zt:osma_nova", loc, { radius: 58 });
    U.particle(dim, "zt:osma_blast", brain, { radius: 14 });
    U.sound(dim, "zt.osmatron.burst", loc, 6, 0.8);
    U.sound(dim, "zt.osmatron.splash", loc, 5, 0.7);
    U.sound(dim, "zt.osmatron.blast", loc, 5, 0.6);
    U.quake(dim, loc, 140, 4, 1.8);
  }
  if (t > DEATH.burst && t % 9 === 0) {
    U.particle(dim, "zt:osma_steam", U.offsetFrom(loc, U.rand(-180, 180), U.rand(2, 11), 0, U.rand(4, 12)), { size: 1.8 });
    for (let i = 0; i < 3; i++) {
      try {
        dim.spawnEntity("minecraft:xp_orb", U.offsetFrom(loc, U.rand(-180, 180), U.rand(8, 18), 0, 6));
      } catch {
        /* ignore */
      }
    }
  }
}

/** What titan.js runs. */
export const OSMATRON = {
  id: ID,
  name: "Osmatron",
  /** (his name's his own: he isn't "an Osmatron") */
  proper: true,
  color: "§4",
  corpse: "zt:osmatron_corpse",
  might: 4,
  bulk: 3,
  cfg: CFG,
  duration: {},
  trackUntil: {},
  steady: STEADY,
  /** what's told to the screens by an event of its own as well (titan_common.js: prop) */
  told: { "zt:anim": "zt:act", "zt:phase": "zt:phase", "zt:go": "zt:go" },
  snd: { step: "zt.osmatron.step", slam: "zt.osmatron.slam", roar: "zt.osmatron.roar", fall: "zt.osmatron.land", quake: "zt.osmatron.slam", ambient: "zt.osmatron.ambient" },
  /** @param {Entity} e @param {any} s */
  init(e, s) {
    Object.assign(s, { turn: 0, aim: 0, toe: 0, beam: 0, go: GO.STAND, rings: [], flights: [], pools: [], fires: [], used: {}, told: {}, last: undefined, stormAt: 0, wants: 0, foot: 1 });
    s.phase = 0;
    try {
      s.phase = Number(e.getProperty("zt:phase") ?? 0);
    } catch {
      /* he starts with the first */
    }
    s.props["zt:phase"] = s.phase;
    s.arena = Trials.arenaAt(e.dimension, e.location);
    // (what he was in the middle of as the world was left is over)
    s.props["zt:down"] = s.props["zt:hot"] = undefined;
    for (const x of e.dimension.getEntities({ type: BEAM, location: e.location, maxDistance: 64 })) remove(x);
    calm(e, s);
    ward(e, false);
  },
  arrive,
  /** (what's under him as he falls is the pillar that called him) @param {any} s */
  aloft: (s) => s.anim === ANIM.ARRIVE && s.t < ARRIVE.land,
  onBirthStart() {},
  baseDamage,
  pace,
  lasts,
  /** @param {any} s @param {number} ended */
  rests: (s, ended) => (ended === ANIM.ARRIVE ? 16 : ended === ANIM.STUN ? 10 : U.randInt(CFG.rest[s.phase][0], CFG.rest[s.phase][1])),
  prefers,
  chooseAttack,
  runAttack,
  walk,
  everyTick,
  onAttackEnd,
  /** how much more everything hurts him just now (his damage sensor) @param {any} s */
  soft: (s) => (s.props["zt:down"] ? 4 : s.props["zt:hot"] ? 2.5 : 1),
  /** he doesn't get better while anybody's fighting him @param {any} s */
  canRegen: (s) => !s.target,
  /** what he had in the air goes with him, and his arena rests @param {Entity} _corpse @param {any} s */
  corpseInit(_corpse, s) {
    quench(s);
    for (const f of [...s.flights, ...s.pools]) remove(f.e);
    if (s.arena) Trials.over(s.arena);
  },
  corpseSeq: { lootTick: DEATH.burst + 6, endTick: DEATH.end, lootAhead: 14, tick: corpseTick },
  loot() {
    return C.rollLoot(LOOT);
  },
};
