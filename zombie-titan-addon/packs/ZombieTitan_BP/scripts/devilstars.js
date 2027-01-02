// Devilstars: the stars of hot iron that Asmodeus, his Astaroths and whoever carries the Soul of Misery throw. Each is one
// particle that flies its whole way by itself (gen_asmodeus_data.py: devilstar); whom it cuts on that way is worked out here,
// a handful of them at a time. A wall stops a star; somebody it goes through doesn't.
import { reaches } from "./arena_boss.js";
import * as U from "./util.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

/**
 * A handful of them, thrown from one place at the same moment.
 * @typedef {{
 *   dim: Dimension, from: Vector3, stars: Array<{ dir: Vector3, end: number, wall: boolean }>, gone: number, speed: number, high: number, bend: number,
 *   r: number, size: number, hit: Set<string>, who: () => Entity[], strike: (v: Entity, at: Vector3) => void,
 * }} Handful
 */
/** @type {Set<Handful>} */
const flying = new Set();

/** Where one of them is, so far on its way. @param {Handful} f @param {Vector3} dir @param {number} gone */
function spot(f, dir, gone) {
  const left = Math.max(0, 1 - gone / f.bend);
  return { x: f.from.x + dir.x * gone, y: f.from.y + dir.y * gone - f.high * (1 - left * left), z: f.from.z + dir.z * gone };
}

/** So many ways, all round. @param {number} n @param {number} [turned] by how much of the way from one to the next @returns {Vector3[]} */
export function around(n, turned = 0) {
  return Array.from({ length: n }, (_, k) => {
    const a = ((k + turned) / n) * Math.PI * 2;
    return { x: -Math.sin(a), y: 0, z: Math.cos(a) };
  });
}
/** So many ways beside each other, so many degrees apart. @param {Vector3} dir @param {number} n @param {number} apart @returns {Vector3[]} */
export function fan(dir, n, apart) {
  return Array.from({ length: n }, (_, k) => {
    const a = (k - (n - 1) / 2) * apart * U.DEG;
    return { x: dir.x * Math.cos(a) - dir.z * Math.sin(a), y: dir.y, z: dir.x * Math.sin(a) + dir.z * Math.cos(a) };
  });
}

/**
 * They fly.
 * @param {Dimension} dim @param {Vector3} from @param {Vector3[]} dirs (each one long)
 * @param {{ speed: number, far: number, size: number, r: number, high?: number, bend?: number, who: () => Entity[], strike: (v: Entity, at: Vector3) => void }} how
 *   speed: blocks a tick; size: how big they're drawn; r: how near one has to come; high, bend: they come down so far over the first so many blocks;
 *   who: whom they may hurt; strike: what one does to somebody
 */
export function throwStars(dim, from, dirs, how) {
  const { speed, far, size, r, high = 0, bend = 1, who, strike } = how;
  /** @type {Handful} */
  const f = { dim, from, stars: [], gone: 0, speed, high, bend, r, size, hit: new Set(), who, strike };
  for (const dir of dirs) {
    // (a wall is looked for where they're heading, at the height they get to)
    const end = reaches(dim, { x: from.x, y: from.y - high, z: from.z }, dir, far);
    f.stars.push({ dir, end, wall: end < far });
    U.particle(dim, "zt:devilstar", from, { dir, speed: speed * 20, life: Math.max(0.05, end / speed / 20), high, bend, size });
  }
  flying.add(f);
}

/** Whoever's in the way of one of them. @param {Handful} f @param {number} from @param {number} to */
function cut(f, from, to) {
  // (a whole ring of them is nearly everywhere at once equally far out: who isn't there needn't be looked at)
  const ring = f.stars.length > 7;
  for (const v of f.who()) {
    if (f.hit.has(v.id) || !U.isValid(v)) continue;
    const { r, h } = U.bodySize(v);
    const l = v.location;
    const near = f.r + r;
    if (ring) {
      const d = U.dist2D(l, f.from);
      if (d < from - near || d > to + near) continue;
    }
    for (const star of f.stars) {
      if (star.end < from) continue;
      const a = spot(f, star.dir, from);
      const b = spot(f, star.dir, Math.min(to, star.end));
      // (as high up on them as it comes by)
      const mid = { x: l.x, y: Math.max(l.y, Math.min(l.y + h, (a.y + b.y) / 2)), z: l.z };
      if (U.distToSegment(mid, a, b) > near) continue;
      f.hit.add(v.id);
      f.strike(v, mid);
      U.particle(f.dim, "zt:star_burst", mid, { size: f.size });
      U.sound(f.dim, "zt.asmodeus.star_hit", mid, 1, U.rand(0.9, 1.15));
      break;
    }
  }
}

/** Every tick, for all of them. */
export function starsTick() {
  for (const f of flying) {
    const from = f.gone;
    f.gone += f.speed;
    let left = false;
    for (const star of f.stars) {
      if (star.end > f.gone) left = true;
      else if (star.end >= from && star.wall) U.particle(f.dim, "zt:star_burst", spot(f, star.dir, star.end), { size: f.size * 0.7 });
    }
    try {
      cut(f, from, f.gone);
    } catch (err) {
      U.trouble("a Devilstar", err);
      left = false;
    }
    if (!left) flying.delete(f);
  }
}
