// What a player's magic meets: what's in the way of a beam, near where they look, or about a place; and how several
// blows right after each other are all felt. For what the bosses leave behind: the Soul of Blight, the Soul of Soul Fire.
// None of it harms players, pets, villagers or golems, nor what a staff has raised (allies.js).
import { system } from "@minecraft/server";
import { foe } from "./allies.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** What a salvo has done to whom: since when, and how much. @typedef {Map<string, { at: number, sum: number }>} Felt */

/** For so long after a blow (ticks) the game only counts what the next one's harder by. */
export const FELT = 10;

/** How far something gets before a block stops it. @param {Dimension} dim @param {Vector3} from @param {Vector3} dir @param {number} far @param {boolean} [liquid] whether water and lava do */
export function reaches(dim, from, dir, far, liquid = false) {
  try {
    const b = dim.getBlockFromRay(from, dir, { maxDistance: far, includeLiquidBlocks: liquid, includePassableBlocks: false });
    if (b) return Math.min(far, U.len(U.sub({ x: b.block.x + b.faceLocation.x, y: b.block.y + b.faceLocation.y, z: b.block.z + b.faceLocation.z }, from)));
  } catch {
    /* as far as it goes */
  }
  return far;
}
/** How far somebody's body is from a line (some of them are thirty blocks high). @param {Entity} v @param {Vector3} a @param {Vector3} b */
export function off(v, a, b) {
  const { r, h } = U.bodySize(v);
  const l = v.location;
  const n = Math.max(1, Math.ceil(h / 1.5));
  let least = Infinity;
  for (let k = 0; k < n; k++) least = Math.min(least, U.distToSegment({ x: l.x, y: l.y + ((k + 0.5) * h) / n, z: l.z }, a, b));
  return least - r;
}
/** Whatever they may hurt about a place. @param {Player} p @param {Vector3} at @param {number} r @returns {Entity[]} */
export const foes = (p, at, r) => U.livingAround(p.dimension, at, r).filter((/** @type {Entity} */ v) => v.id !== p.id && foe(v));
/** Whatever they may hurt that's in the way from a to b, the nearest first. @param {Player} p @param {Vector3} a @param {Vector3} b @param {number} wide */
export function between(p, a, b, wide) {
  const d = U.sub(b, a);
  return foes(p, U.scale(U.add(a, b), 0.5), U.len(d) / 2 + 16)
    .filter((v) => off(v, a, b) <= wide)
    .sort((x, y) => U.dist2D(x.location, a) - U.bodySize(x).r - U.dist2D(y.location, a) + U.bodySize(y).r);
}
/** How far from the way somebody looks another one is (degrees; nothing, if any part of them is right there). @param {Vector3} eyes @param {Vector3} dir @param {Entity} v @param {number} far */
export function aside(eyes, dir, v, far) {
  // (somebody very big, and near, is under the crosshair whichever part of him one looks at)
  if (off(v, eyes, U.add(eyes, U.scale(dir, far))) <= 0) return 0;
  const to = U.norm(U.sub(U.centerOf(v), eyes));
  return Math.acos(Math.max(-1, Math.min(1, to.x * dir.x + to.y * dir.y + to.z * dir.z))) / U.DEG;
}
/**
 * What's near where a player looks, whatever's nearest to the middle of it first (what's behind something, last).
 * @param {Player} p @param {Vector3} dir @param {number} far blocks @param {number} angle degrees to one side @param {number} most @returns {Entity[]}
 */
export function seen(p, dir, far, angle, most) {
  const eyes = p.getHeadLocation();
  return foes(p, eyes, far)
    .map((v) => ({ v, off: aside(eyes, dir, v, far) + (U.clearLine(p.dimension, eyes, U.centerOf(v)) || off(v, eyes, U.add(eyes, U.scale(dir, far))) <= 0 ? 0 : 20) }))
    .filter((x) => x.off <= angle)
    .sort((x, y) => x.off - y.off)
    .slice(0, most)
    .map((x) => x.v);
}
/** Is it time to hurt this one again? @param {Map<string, number>} struck when each last was @param {Entity} v @param {number} now @param {number} [again] ticks */
export function due(struck, v, now, again = FELT) {
  if (now - (struck.get(v.id) ?? -99) < again) return false;
  struck.set(v.id, now);
  return true;
}
/** One of several blows right after each other: each is as hard as those before it and itself, and so every one's felt. @param {Player} p @param {Felt} felt @param {Entity} v @param {number} much */
export function blow(p, felt, v, much) {
  const now = system.currentTick;
  const last = felt.get(v.id);
  const on = last && now - last.at < FELT ? last : { at: now, sum: 0 };
  on.sum += much;
  felt.set(v.id, on);
  U.hurt(v, on.sum, p);
}
/** Where a player points: at somebody who's in the way, or at a block. @param {Player} p @param {number} far @param {boolean} [liquid] @returns {Vector3} */
export function spot(p, far, liquid = false) {
  const eyes = p.getHeadLocation();
  const dir = U.norm(p.getViewDirection());
  const tip = U.add(eyes, U.scale(dir, reaches(p.dimension, eyes, dir, far, liquid)));
  return between(p, eyes, tip, 0.4)[0]?.location ?? tip;
}
