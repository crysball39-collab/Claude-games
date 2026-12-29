// Dread magic, whoever works it: the Dread Lich (dread_lich.js), or a player with the staff he
// leaves (dreaded_staff.js). Each says whom it may hurt, and how hard.
//   orbs    three green orbs off a staff, fanned out; the big ones hurt what's near where they burst
//   surges  green light tearing along the ground in a line, splinters of it bursting up as it goes;
//           it climbs a step, and stops at a wall
//   whirl   the ring of green flames a whirling staff draws: whoever's caught in it burns
//   green fire
//           burns slowly, armor or no; water puts it out, and Fire Resistance halves it
import { system } from "@minecraft/server";
import * as Bullets from "./bullets.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {(e: Entity) => boolean} Hits whom something may hurt */

/** What a monster's magic hurts: players that can be hurt, and whatever isn't a monster. @type {Hits} */
export function notMonsters(e) {
  if (e.typeId === "minecraft:player") return U.isVulnerablePlayer(/** @type {Player} */ (e));
  try {
    return !e.matches({ families: ["monster"] }) && !e.matches({ families: ["inanimate"] });
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- orbs
/**
 * Three orbs, the middle one straight on, the others to either side of it.
 * @param {Dimension} dim @param {Vector3} from @param {Vector3} dir (unit) @param {number} yaw which way whoever fires them faces
 * @param {Entity | undefined} by
 * @param {{ damage: number, speed: number, fan: number, hits: Hits, splash?: number, blockable?: boolean }} o
 *   fan: degrees between them; splash: if they're big ones, how far their burst reaches (blocks)
 */
export function orbs(dim, from, dir, yaw, by, o) {
  const side = U.rightOf(yaw);
  for (const a of [-o.fan, 0, o.fan]) {
    const c = Math.cos(a * U.DEG);
    const n = Math.sin(a * U.DEG);
    Bullets.fire(dim, Bullets.DREAD, from, U.norm({ x: dir.x * c + side.x * n, y: dir.y * c, z: dir.z * c + side.z * n }), o.speed, by, o.damage, {
      pop: "zt:dread_burst", bang: "zt.dread_orb.burst", blockable: o.blockable, hits: o.hits, big: !!o.splash,
      onBurst: o.splash ? (at, hit) => splash(dim, at, o.splash ?? 0, o.damage * 0.6, by, o.hits, hit) : undefined,
    });
  }
}

/** A big orb's burst. @param {Dimension} dim @param {Vector3} at @param {number} radius @param {number} damage @param {Entity | undefined} by @param {Hits} hits @param {Entity} [but] who it struck already */
function splash(dim, at, radius, damage, by, hits, but) {
  U.particle(dim, "zt:dread_wave", U.onFloor(dim, at, 0.02), { size: radius * 1.3 });
  for (const e of U.livingAround(dim, at, radius + 2)) {
    if (e.id === but?.id || e.id === by?.id || !hits(e)) continue;
    const s = U.bodySize(e);
    const l = e.location;
    // (from the middle of the burst to the nearest of them)
    const flat = Math.max(0, U.dist2D(l, at) - s.r);
    const high = at.y < l.y ? l.y - at.y : Math.max(0, at.y - l.y - s.h);
    if (Math.hypot(flat, high) <= radius) U.hurt(e, damage, by);
  }
}

// ---------------------------------------------------------------- surges
/**
 * @typedef {{ damage: number, speed: number, length: number, width: number, size: number, hits: Hits, burn?: Burn }} SurgeOptions
 *   speed: blocks a tick; width: how far to either side it reaches; size: how big its splinters are
 */
/**
 * Those running. from: where it set off; d: how far it's come; y: the floor there; shown: where it last burst up (and n: how often);
 * hit: whom it has struck.
 * @type {Array<SurgeOptions & { dim: Dimension, from: Vector3, dir: Vector3, by: Entity | undefined, d: number, y: number, shown: number, n: number, hit: Set<string> }>}
 */
let running = [];
/** For tests. */
export const surging = () => running;

/**
 * Sets one off along the ground.
 * @param {Dimension} dim @param {Vector3} from @param {number} yaw @param {Entity | undefined} by @param {SurgeOptions} o
 * @param {Set<string>} [hit] shared by the surges of one blow, so that it strikes nobody twice
 */
export function surge(dim, from, yaw, by, o, hit = new Set()) {
  running.push({ ...o, dim, from: { ...from }, dir: U.forward(yaw), by, d: 0.4, y: from.y, shown: -1, n: 0, hit });
}

/** Four of them, a quarter turn apart. @param {Dimension} dim @param {Vector3} from @param {number} yaw @param {Entity | undefined} by @param {SurgeOptions} o @param {Set<string>} [hit] */
export function surges(dim, from, yaw, by, o, hit = new Set()) {
  for (let k = 0; k < 4; k++) surge(dim, from, yaw + k * 90, by, o, hit);
}

/**
 * A staff's foot driven into the ground: whoever's right there feels the blow itself, and four surges run out from it.
 * @param {Dimension} dim @param {Vector3} at the ground there @param {number} yaw which way the first of them runs @param {Entity | undefined} by
 * @param {{ shock: number, surges: SurgeOptions, pitch?: number }} o shock: how far out the blow itself is felt
 * @returns {Set<string>} whom it strikes (none of its surges strikes them again)
 */
export function slam(dim, at, yaw, by, o) {
  /** @type {Set<string>} */
  const hit = new Set();
  U.particle(dim, "zt:dread_wave", U.onFloor(dim, at, 0.1), { size: o.shock * 1.6 });
  U.particle(dim, "zt:dread_scar", U.onFloor(dim, at), { size: o.shock });
  U.sound(dim, "zt.lich.slam", at, 2, o.pitch ?? 1);
  U.quake(dim, at, 24, 0.5 + o.surges.size * 0.3, 0.5);
  for (const e of U.livingAround(dim, { x: at.x, y: at.y + 1, z: at.z }, o.shock + 2)) {
    const l = e.location;
    if (e.id === by?.id || !o.surges.hits(e) || U.dist2D(l, at) > o.shock + U.bodySize(e).r || Math.abs(l.y - at.y) > 2) continue;
    hit.add(e.id);
    U.hurt(e, o.surges.damage, by);
    U.knock(e, l.x - at.x, l.z - at.z, 0.9, 0.5);
    if (o.surges.burn) ignite(e, by, o.surges.burn);
  }
  surges(dim, at, yaw, by, o.surges, hit);
  return hit;
}

/** The floor a surge runs on to, or undefined if there's a wall or a drop. @param {Dimension} dim @param {number} x @param {number} z @param {number} y */
function floorOn(dim, x, z, y) {
  const g = U.groundY(dim, x, z, y + 1.9, 5);
  return g === undefined || g > y + 1.5 ? undefined : g;
}

/** @param {typeof running[number]} s @returns {boolean} whether it runs on */
function surgeTick(s) {
  const at = (/** @type {number} */ d) => ({ x: s.from.x + s.dir.x * d, y: s.y, z: s.from.z + s.dir.z * d });
  const start = s.d;
  const end = Math.min(s.length, s.d + s.speed);
  // (half a block at a time, however fast it runs: it jumps no wall)
  let on = true;
  while (s.d < end) {
    const d = Math.min(end, s.d + 0.5);
    const p = at(d);
    const y = floorOn(s.dim, p.x, p.z, s.y);
    if (y === undefined) {
      on = false;
      break;
    }
    s.y = y;
    s.d = d;
    if (d - s.shown < 1.1 * s.size) continue;
    s.shown = d;
    U.particle(s.dim, "zt:dread_spike", at(d), { size: s.size });
    U.particle(s.dim, "zt:dread_scar", U.onFloor(s.dim, { ...p, y }, 0.05), { size: s.size * 1.2 });
    if (s.n++ % 3 === 0) U.sound(s.dim, "zt.lich.surge", at(d), 1, U.rand(0.9, 1.1));
  }
  const a = { ...at(start), y: 0 };
  const b = { ...at(s.d), y: 0 };
  for (const e of U.livingAround(s.dim, at((start + s.d) / 2), s.width + s.speed + 3)) {
    if (s.hit.has(e.id) || e.id === s.by?.id || !s.hits(e)) continue;
    const l = e.location;
    const size = U.bodySize(e);
    // (someone who's jumped over it is over it)
    if (l.y > s.y + 1.1 || l.y + size.h < s.y - 1) continue;
    if (U.distToSegment({ x: l.x, y: 0, z: l.z }, a, b) > s.width + size.r) continue;
    s.hit.add(e.id);
    U.hurt(e, s.damage, s.by);
    U.knock(e, s.dir.x, s.dir.z, 0.35, 0.55);
    if (s.burn) ignite(e, s.by, s.burn);
  }
  return on && s.d < s.length;
}

// ---------------------------------------------------------------- the whirl
/**
 * One tick of a whirling staff: the ring of flames its orb draws, and what it does to whoever's within it.
 * @param {Dimension} dim @param {Vector3} at the feet of whoever's whirling it @param {number} t ticks since it began
 * @param {Entity | undefined} by
 * @param {{ ring: number, damage: number, hits: Hits, burn: Burn, struck: Map<string, number> }} o ring: how far out; struck: when each was last hit
 */
export function whirl(dim, at, t, by, o) {
  if (t % 3 === 0) {
    const y = U.groundY(dim, at.x, at.z, at.y + 1, 4) ?? at.y;
    U.particle(dim, "zt:dread_ring", { x: at.x, y, z: at.z }, { size: o.ring });
  }
  if (t % 8 === 0) U.sound(dim, "zt.lich.whirl", at, 1, U.rand(0.92, 1.08));
  if (t % 24 === 0) U.sound(dim, "zt.dread.fire", at, 0.8, U.rand(0.8, 1));
  const now = system.currentTick;
  for (const e of U.livingAround(dim, { x: at.x, y: at.y + 1, z: at.z }, o.ring + 3)) {
    if (e.id === by?.id || now < (o.struck.get(e.id) ?? 0) || !o.hits(e)) continue;
    const l = e.location;
    const s = U.bodySize(e);
    if (U.dist2D(l, at) > o.ring + 0.6 + s.r || l.y > at.y + 2.6 || l.y + s.h < at.y - 0.4) continue;
    o.struck.set(e.id, now + 12);
    U.hurt(e, o.damage, by);
    U.knock(e, l.x - at.x, l.z - at.z, 0.35, 0.18);
    ignite(e, by, o.burn);
  }
}

// ---------------------------------------------------------------- green fire
/** @typedef {{ ticks: number, damage: number }} Burn how long it burns, and how much it hurts each second */
/** Whom it has hold of: entity id -> who lit it, till when, how hard, and when it next hurts. @type {Map<string, { e: Entity, by: Entity | undefined, until: number, damage: number, next: number }>} */
const burning = new Map();
/** For tests. */
export const fires = () => burning;

/** @param {Entity} e */
function wet(e) {
  try {
    return e.isInWater;
  } catch {
    return false;
  }
}

/** Sets somebody on green fire (or keeps it burning). @param {Entity} e @param {Entity | undefined} by @param {Burn} o */
export function ignite(e, by, o) {
  if (!U.isValid(e) || wet(e)) return;
  const now = system.currentTick;
  const b = burning.get(e.id);
  if (b) {
    b.until = Math.max(b.until, now + o.ticks);
    b.damage = Math.max(b.damage, o.damage);
    b.by = by;
    return;
  }
  burning.set(e.id, { e, by, until: now + o.ticks, damage: o.damage, next: now + 14 });
  U.sound(e.dimension, "zt.dread.fire", e.location);
  if (e.typeId === "minecraft:player") U.actionbar(/** @type {Player} */ (e), "§aDread fire has hold of you! §7(water puts it out)");
}

/** @param {string} id */
export function putOut(id) {
  burning.delete(id);
}

/** @param {number} tick */
function fireTick(tick) {
  for (const [id, b] of [...burning]) {
    if (!U.isValid(b.e) || tick >= b.until) {
      burning.delete(id);
      continue;
    }
    if (wet(b.e)) {
      burning.delete(id);
      U.sound(b.e.dimension, "random.fizz", b.e.location, 0.7);
      continue;
    }
    const s = U.bodySize(b.e);
    if (tick % 3 === 0) {
      const l = b.e.location;
      const half = Math.min(s.h, 6) / 2;
      U.particle(b.e.dimension, "zt:dread_burn", { x: l.x, y: l.y + half, z: l.z }, { size: half * 0.9, wide: s.r * 0.9 });
    }
    if (tick < b.next) continue;
    b.next = tick + 20;
    let damage = b.damage;
    try {
      if (b.e.getEffect("fire_resistance")) damage /= 2;
    } catch {
      /* ignore */
    }
    U.hurt(b.e, damage, b.by, "magic");
  }
}

// ---------------------------------------------------------------- each tick
/** @param {number} tick */
export function dreadTick(tick) {
  if (running.length) running = running.filter(surgeTick);
  if (burning.size) fireTick(tick);
}
