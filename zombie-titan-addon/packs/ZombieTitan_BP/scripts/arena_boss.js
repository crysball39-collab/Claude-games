// What the two bosses of the arenas have in common (osmatron.js, asmodeus.js): whom a blow of theirs reaches, how a claw goes for
// somebody, the rings that run out from under them, how they say what they're about to do, and how they choose what that is.
// titan.js runs both, as it does the titans.
import { system } from "@minecraft/server";
import * as C from "./titan_common.js";
import * as U from "./util.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

/** @param {number} x @param {number} lo @param {number} hi */
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
/** From one number towards another, so much at the most. @param {number} to @param {number} from @param {number} most */
export const near = (to, from, most) => from + clamp(to - from, -most, most);

// ---------------------------------------------------------------- small things
/** @param {Entity} e @param {string} id @param {boolean | number} value */
export function put(e, id, value) {
  try {
    e.setProperty(id, value);
  } catch {
    /* gone */
  }
}
/** What floats goes there, in one tick. @param {Entity} e @param {Vector3} to */
export function glide(e, to) {
  try {
    const v = U.sub(to, e.location);
    e.clearVelocity();
    e.applyImpulse(v);
  } catch {
    /* gone */
  }
}
/** @param {Entity | undefined} e */
export function remove(e) {
  try {
    if (U.isValid(e)) e?.remove();
  } catch {
    /* ignore */
  }
}
/** @param {Entity} e @param {boolean} on nothing hurts him */
export function ward(e, on) {
  try {
    e.triggerEvent(on ? "zt:ward" : "zt:unward");
  } catch {
    /* ignore */
  }
}
/** @param {Entity} v @param {number} seconds */
export function burn(v, seconds) {
  try {
    v.setOnFire(seconds, true);
  } catch {
    /* it doesn't burn */
  }
}
/** @param {Entity} v @param {string} id @param {number} ticks @param {number} amplifier */
export function afflict(v, id, ticks, amplifier) {
  try {
    v.addEffect(id, ticks, { amplifier });
  } catch {
    /* it doesn't feel it */
  }
}
/** Is somebody on the ground (and so in the way of what runs over it)? @param {Entity} v */
export function grounded(v) {
  try {
    return v.isOnGround;
  } catch {
    return true;
  }
}
/** How far something that's shot from a place gets before a block stops it. @param {Dimension} dim @param {Vector3} from @param {Vector3} dir @param {number} far */
export function reaches(dim, from, dir, far) {
  try {
    const b = dim.getBlockFromRay(from, dir, { maxDistance: far, includeLiquidBlocks: false, includePassableBlocks: false });
    if (b) return Math.min(far, U.len(U.sub({ x: b.block.x + b.faceLocation.x, y: b.block.y + b.faceLocation.y, z: b.block.z + b.faceLocation.z }, from)));
  } catch {
    /* it isn't loaded: as far as it goes */
  }
  return far;
}
/** The ground at a place, near his own height. @param {Entity} e @param {Vector3} p */
export function floor(e, p) {
  const y = e.location.y;
  return { x: p.x, y: U.groundY(e.dimension, p.x, p.z, Math.max(y, p.y) + 7, 40) ?? y, z: p.z };
}

// ---------------------------------------------------------------- whom they hit
/** much: of what he deals out (baseDamage). @param {Entity} e @param {any} s @param {Entity} v @param {number} much @param {Vector3} [from] thrown away from there @param {number} [h] @param {number} [up] */
export function hit(e, s, v, much, from, h = 1, up = 0.5) {
  U.hurt(v, s.T.baseDamage(s) * much, e);
  if (!from) return;
  const away = U.sub(v.location, from);
  U.knock(v, away.x, away.z, h, up);
}
/** Everybody within so far of a place, on the ground there or not far over it. @param {Entity} e @param {any} s @param {Vector3} at @param {number} r @param {number} [high] */
export function within(e, s, at, r, high = 5) {
  return C.victims(e, s, at, r + 14).filter((v) => {
    const size = U.bodySize(v);
    const y = v.location.y - at.y;
    return U.dist2D(v.location, at) <= r + size.r && y <= high && y >= -2 - size.h;
  });
}
/** Whoever's in the last part of what comes from him to a place. @param {Entity} e @param {any} s @param {Vector3} from @param {Vector3} tip @param {number} wide @param {number} last @returns {Entity[]} */
export function along(e, s, from, tip, wide, last) {
  const d = U.sub(from, tip);
  const long = Math.min(last, U.len(d));
  const back = U.add(tip, U.scale(U.norm(d), long));
  return C.victims(e, s, U.scale(U.add(tip, back), 0.5), long / 2 + 4).filter((v) => {
    const size = U.bodySize(v);
    const l = v.location;
    return U.distToSegment({ x: l.x, y: l.y + Math.min(size.h, 5) / 2, z: l.z }, back, tip) <= wide + Math.max(size.r, Math.min(size.h, 5) / 3);
  });
}
/**
 * The rings that run out from under him (s.rings): whoever stands on the ground as one comes by is hit, so they're to be jumped.
 * @param {Entity} e @param {any} s @param {{ much: number, to: number, speed: number }} how @param {string} front what's seen of it
 */
export function tickRings(e, s, how, front) {
  const { speed, to, much } = how;
  for (const ring of [...s.rings]) {
    const from = ring.r;
    ring.r += speed;
    if (ring.r > to) s.rings.splice(s.rings.indexOf(ring), 1);
    if (Math.floor(ring.r / 4) > Math.floor(from / 4)) U.particle(ring.dim, front, { x: ring.at.x, y: ring.at.y + 0.2, z: ring.at.z }, { radius: ring.r });
    if (Math.floor(ring.r / 9) > Math.floor(from / 9)) U.particle(ring.dim, "zt:shockwave", ring.at, { radius: ring.r });
    for (const v of C.victims(e, s, ring.at, ring.r + 3)) {
      const d = U.dist2D(v.location, ring.at);
      if (ring.hit.has(v.id) || d < from - 0.6 || d > ring.r + 0.4 || Math.abs(v.location.y - ring.at.y) > 4 || !grounded(v)) continue;
      ring.hit.add(v.id);
      hit(e, s, v, much, ring.at, 0.7, 0.8);
    }
  }
}

// ---------------------------------------------------------------- a claw (or a blade) that goes for somebody
/**
 * Where one of his front claws would come down for somebody, as near to them as it reaches; his client's told that, and his leg goes there
 * (tools/legs.py: Strike).
 * @param {Entity} e @param {any} s @param {number} side 1: the right one @param {Vector3} l
 * @param {number[]} hip ahead, to his right @param {{ body: number[], near: number, far: number, inner: number, outer: number }} how
 */
export function reachFor(e, s, side, l, hip, how) {
  const from = U.offsetFrom(e.location, s.yaw, hip[0] - how.body[2], side * hip[1]);
  const far = clamp(U.dist2D(from, l), how.near, how.far);
  const round = side * clamp(side * U.wrapDeg(U.yawTo(from, l) - s.yaw), how.inner, how.outer);
  const low = side > 0 ? "r" : "l";
  C.prop(e, s, "zt:far_" + low, Math.round(far * 10) / 10);
  C.prop(e, s, "zt:swing_" + low, Math.round(round * 2) / 2);
  return U.offsetFrom(from, s.yaw + round, far);
}

// ---------------------------------------------------------------- what he says, and what he chooses
/** Over the hotbar of everyone about him. @param {Entity} e @param {string} text */
export function call(e, text) {
  for (const p of e.dimension.getPlayers({ location: e.location, maxDistance: 110 })) U.actionbar(p, text);
}
/** An attack's name, and what's to be done about it: the first two times (or always). @param {Entity} e @param {any} s @param {number} act @param {[string, string]} name @param {boolean} [always] */
export function announce(e, s, act, name, always = false) {
  s.last = act;
  s.used[act] = system.currentTick;
  s.told[act] = (s.told[act] ?? 0) + 1;
  if (s.told[act] <= 2 || always) call(e, `§c§l${name[0]} §r§8» §7${name[1]}`);
}
/**
 * What he can do: from which phase on, and how much he'd like to now.
 * @typedef {{ act: number, from: number, like: (d: number, off: number, e: Entity, s: any) => number, ground?: boolean }} Move d: how far off they are; off: how far from straight ahead; ground: nothing for somebody high up
 */
/** What he does next: never the same twice running, and rather what he hasn't done for a while. @param {Entity} e @param {any} s @param {Move[]} moves @param {number} d @param {number} dy @param {number} off @returns {number | undefined} */
export function choose(e, s, moves, d, dy, off) {
  const now = system.currentTick;
  const can = moves.filter((m) => m.from <= s.phase && m.act !== s.last).map((m) => ({
    act: m.act, like: m.like(d, off, e, s) * clamp((now - (s.used[m.act] ?? -999)) / 300, 0.15, 1.4) * (dy > 12 && m.ground ? 0 : 1) }));
  let k = Math.random() * can.reduce((sum, m) => sum + m.like, 0);
  if (k <= 0) return undefined;
  return (can.find((m) => (k -= m.like) <= 0) ?? can[can.length - 1]).act;
}
/**
 * Whom he goes for before anybody else: whoever's in his arena with him, and of those whoever he's after already, as long as nobody's much nearer.
 * @param {Entity} e @param {any} s @param {{ middle: (a: any) => Vector3, arenaAt: (dim: Dimension, l: Vector3) => any }} arena
 */
export function inHisArena(e, s, arena) {
  const a = s.arena;
  if (!a) return undefined;
  const far = (/** @type {Entity} */ v) => U.dist2D(v.location, e.location) - (v.id === s.target?.id ? 12 : 0);
  return e.dimension.getPlayers({ location: arena.middle(a), maxDistance: 100 })
    .filter((p) => U.isVulnerablePlayer(p) && arena.arenaAt(e.dimension, p.location) === a).sort((x, y) => far(x) - far(y))[0];
}
