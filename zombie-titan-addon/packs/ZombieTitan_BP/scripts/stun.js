// Stunned: for a few seconds somebody can't walk, strike or shoot (Electrical does it: enchant_powers.js).
// Slowness and Weakness at their highest do most of it. The rest is done here: what flies hangs where
// it was hit, a creeper's fuse goes out, and what a stunned one shoots all the same is gone as it's
// loosed. The pack's own mobs that strike by script ask here before they do (stunned).
import { system } from "@minecraft/server";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */

/** Too great for it: bosses, titans, and what hunts in the Hotel. */
const TOO_GREAT = ["boss", "titan", "wither", "dragon", "zt_figure", "zt_seek", "inanimate"];
/** How long a player has, after it, before they can be stunned again (ticks). */
export const BREATHER = 100;
const HIGHEST = 255;
const FUSE = "minecraft:stop_exploding";

/** @type {Map<string, { e: Entity, until: number, fuse: boolean }>} */
const held = new Map();
/** When a player who's been stunned can be again. @type {Map<string, number>} */
const again = new Map();

/** @param {Entity | undefined} e */
export function stunned(e) {
  if (!e || !held.size) return false;
  return (held.get(e.id)?.until ?? 0) > system.currentTick;
}

/** @param {Entity} e */
export function tooGreat(e) {
  try {
    return TOO_GREAT.some((f) => e.matches({ families: [f] }));
  } catch {
    return true;
  }
}

/** Stuns somebody. @param {Entity} e @param {number} ticks @returns {boolean} false: it's past stunning */
export function stun(e, ticks) {
  const now = system.currentTick;
  if (!U.isValid(e) || tooGreat(e)) return false;
  const player = e.typeId === "minecraft:player";
  if (player) {
    if (now < (again.get(e.id) ?? 0)) return false;
    again.set(e.id, now + ticks + BREATHER);
    U.actionbar(/** @type {Player} */ (e), "§eStunned!");
  }
  held.set(e.id, { e, until: Math.max(now + ticks, held.get(e.id)?.until ?? 0), fuse: /creeper/.test(e.typeId) });
  for (const id of ["slowness", "weakness"]) {
    try {
      e.addEffect(id, ticks, { amplifier: HIGHEST, showParticles: false });
    } catch {
      /* no effect holds it */
    }
  }
  still(e);
  sparks(e);
  return true;
}

/** It stays where it is, unless it's falling. @param {Entity} e */
export function still(e) {
  try {
    const falling = !e.isOnGround && !e.isInWater && e.getVelocity().y < 0 && !FLIES.has(e.typeId);
    if (!falling) e.clearVelocity();
  } catch {
    /* gone, or it can't be held */
  }
}
const FLIES = new Set(["minecraft:blaze", "minecraft:ghast", "minecraft:happy_ghast", "minecraft:phantom", "minecraft:vex", "minecraft:bee", "minecraft:bat",
  "minecraft:parrot", "minecraft:allay"]);

/** @param {Entity} e */
function sparks(e) {
  const s = U.bodySize(e);
  const l = e.location;
  const half = Math.min(s.h, 4) / 2;
  U.particle(e.dimension, "zt:stun_sparks", { x: l.x, y: l.y + half, z: l.z }, { size: half * 0.9, wide: s.r * 0.9 + 0.15 });
}

/** @param {number} tick */
export function stunTick(tick) {
  if (!held.size) return;
  for (const [id, h] of [...held]) {
    if (!U.isValid(h.e) || tick >= h.until) {
      held.delete(id);
      continue;
    }
    if (h.e.typeId !== "minecraft:player") still(h.e);
    if (tick % 5) continue;
    sparks(h.e);
    if (!h.fuse) continue;
    try {
      h.e.triggerEvent(FUSE);
    } catch {
      h.fuse = false;
    }
  }
}

/** Something's been loosed: if a stunned mob did it, it's gone. @param {Entity} shot @returns {boolean} */
export function onShot(shot) {
  if (!held.size) return false;
  try {
    const owner = shot.getComponent("minecraft:projectile")?.owner;
    if (!owner || owner.typeId === "minecraft:player" || !stunned(owner)) return false;
    shot.remove();
    return true;
  } catch {
    return false;
  }
}

/** @param {string} id */
export function release(id) {
  held.delete(id);
  again.delete(id);
}
