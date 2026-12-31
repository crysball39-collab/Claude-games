// Fires that aren't the game's own: the green one of dread magic (dread.js), and soul fire, off a
// weapon with Soul Aspect (enchant_powers.js). They hold on to a body and burn it once a second,
// armor or no; water puts them out, and whoever fire can't hurt is burnt half as much.
import { system } from "@minecraft/server";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {{ ticks: number, damage: number }} Burn how long it burns, and how much it hurts each second */
/** @typedef {{ flames: string, catches: string, says: string, cooks?: boolean }} Look the particle of its flames, the sound it catches with, what a player's told; cooks: what it kills drops its meat cooked */

/** @type {Look} */
export const GREEN = { flames: "zt:dread_burn", catches: "zt.dread.fire", says: "§aDread fire has hold of you! §7(water puts it out)" };
/** @type {Look} */
export const SOUL = { flames: "zt:soul_burn", catches: "zt.soul_fire.catch", says: "§bSoul fire has hold of you! §7(water puts it out)", cooks: true };

/** @typedef {{ e: Entity, look: Look, by: Entity | undefined, until: number, damage: number, next: number }} Fire */
/** What each has hold of: entity id -> its fire: who lit it, till when, how hard, and when it next hurts. @type {Map<string, Fire>} */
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

/** Whom the game's own fire doesn't hurt. @param {Entity} e */
export function fireproof(e) {
  try {
    return !!e.getEffect("fire_resistance") || e.hasComponent("minecraft:fire_immune");
  } catch {
    return false;
  }
}

/** How much of these fires what somebody wears keeps off them, 0 to 1 (enchant_powers.js knows). @type {(e: Entity) => number} */
let guard = () => 0;
/** @param {typeof guard} fn */
export function setGuard(fn) {
  guard = fn;
}

/** Whom one of these fires doesn't take hold of at all (soul_of_soul_fire.js knows). @type {(e: Entity, look: Look) => boolean} */
let safe = () => false;
/** @param {typeof safe} fn */
export function setSafe(fn) {
  safe = fn;
}

/** Sets somebody on fire (or keeps them burning). @param {Entity} e @param {Entity | undefined} by @param {Look} look @param {Burn} o */
export function ignite(e, by, look, o) {
  if (!U.isValid(e) || wet(e) || safe(e, look)) return;
  const now = system.currentTick;
  const b = burning.get(e.id);
  if (b) {
    b.until = Math.max(b.until, now + o.ticks);
    b.damage = Math.max(b.damage, o.damage);
    b.by = by;
    b.look = look;
    return;
  }
  burning.set(e.id, { e, look, by, until: now + o.ticks, damage: o.damage, next: now + 14 });
  U.sound(e.dimension, look.catches, e.location);
  if (e.typeId === "minecraft:player") U.actionbar(/** @type {Player} */ (e), look.says);
}

/** @param {string} id */
export function putOut(id) {
  burning.delete(id);
}

/** @param {number} tick */
export function firesTick(tick) {
  if (!burning.size) return;
  for (const [id, b] of [...burning]) {
    if (!U.isValid(b.e) || tick >= b.until || safe(b.e, b.look)) {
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
      U.particle(b.e.dimension, b.look.flames, { x: l.x, y: l.y + half, z: l.z }, { size: half * 0.9, wide: s.r * 0.9 });
    }
    if (tick < b.next) continue;
    b.next = tick + 20;
    const damage = (fireproof(b.e) ? b.damage / 2 : b.damage) * (1 - guard(b.e));
    if (b.look.cooks) sear(b.e, damage);
    U.hurt(b.e, damage, b.by, "magic");
  }
}

/** This will be the end of it: the game has to see it burn, for its meat to be cooked. @param {Entity} e @param {number} damage */
function sear(e, damage) {
  try {
    if ((e.getComponent("minecraft:health")?.currentValue ?? 99) <= damage) e.setOnFire(1, false);
  } catch {
    /* it doesn't burn */
  }
}
