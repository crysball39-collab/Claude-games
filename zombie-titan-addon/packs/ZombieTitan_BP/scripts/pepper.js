// Ghost Peppers (gen_pepper.py): they hang on brown plants on the soul sand of Soul Sand Valleys. One gives back one hunger, and
// whoever's eaten it is Spicy for 30 seconds: everybody they strike catches fire, as with Fire Aspect, whatever's in their hand.
// Another one starts the 30 seconds over. Milk puts it out, like every effect.
import { system } from "@minecraft/server";
import * as Fires from "./fires.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */

export const ITEM = "zt:ghost_pepper";
export const PLANT = "zt:ghost_pepper_plant";
const PLAYER = "minecraft:player";
const AI = "zt:player";
/** ticks: how long it lasts; burn: how long whoever they strike burns (seconds); breath: how often a flame's seen on their breath (ticks) */
export const CFG = { ticks: 600, burn: 5, breath: 12 };

/** @typedef {{ e: Entity, until: number }} Hot */
/** @type {Map<string, Hot>} */
const hot = new Map();

/** Is somebody Spicy, and for how much longer (ticks)? @param {Entity | undefined} e */
export const spicy = (e) => (e && hot.size ? Math.max(0, (hot.get(e.id)?.until ?? 0) - system.currentTick) : 0);

/** Before somebody's mouth, and the way they're looking. @param {Entity} e */
function mouth(e) {
  const head = e.getHeadLocation();
  const dir = U.norm(e.getViewDirection());
  return { at: { x: head.x + dir.x * 0.38, y: head.y - 0.16 + dir.y * 0.38, z: head.z + dir.z * 0.38 }, dir };
}

/** Somebody's eaten one: a player, or one of the AI Players. @param {Entity} e */
export function onEat(e) {
  if (!U.isValid(e)) return;
  hot.set(e.id, { e, until: system.currentTick + CFG.ticks });
  const { at } = mouth(e);
  U.particle(e.dimension, "zt:spicy_bite", at);
  U.sound(e.dimension, "zt.pepper.eat", at, 1, U.rand(0.95, 1.1));
  U.sound(e.dimension, "zt.pepper.ablaze", at, 1, U.rand(0.9, 1.1));
  if (e.typeId === PLAYER) U.actionbar(/** @type {Player} */ (e), `§9§lSpicy! §r§fWhoever you hit catches fire §7(${CFG.ticks / 20} seconds)`);
}

/** It's over for them, before its time or not. @param {string} id @param {boolean} [quietly] */
export function cool(id, quietly) {
  const h = hot.get(id);
  if (!hot.delete(id) || quietly || !h || !U.isValid(h.e)) return;
  const { at } = mouth(h.e);
  U.particle(h.e.dimension, "zt:spicy_end", at);
  U.sound(h.e.dimension, "zt.pepper.cool", at);
  if (h.e.typeId === PLAYER) U.actionbar(/** @type {Player} */ (h.e), "§7You've cooled down");
}

/** Somebody was hurt: by a blow from somebody Spicy? @param {Entity} hurt @param {import("@minecraft/server").EntityDamageSource} source */
export function onHurt(hurt, source) {
  const by = source.damagingEntity;
  if (!by || source.cause !== "entityAttack" || by.id === hurt.id || !spicy(by)) return;
  // (the AI Players only turn such things on monsters)
  if (by.typeId === AI && (hurt.typeId === PLAYER || hurt.typeId === AI)) return;
  if (!U.isValid(hurt) || hurt.matches({ families: ["inanimate"] })) return;
  U.particle(hurt.dimension, "zt:spicy_hit", U.centerOf(hurt), { size: Math.min(4, Math.max(0.7, U.bodySize(hurt).h / 2)) });
  if (Fires.fireproof(hurt)) return;
  try {
    if ((hurt.getComponent("minecraft:onfire")?.onFireTicksRemaining ?? 0) >= CFG.burn * 20) return;
    if (hurt.setOnFire(CFG.burn, true)) U.sound(hurt.dimension, "zt.pepper.hit", hurt.location, 1, U.rand(0.9, 1.15));
  } catch {
    /* it doesn't burn */
  }
}

/** @param {number} tick */
export function pepperTick(tick) {
  if (!hot.size) return;
  for (const [id, h] of [...hot]) {
    if (!U.isValid(h.e)) {
      hot.delete(id);
      continue;
    }
    const left = h.until - tick;
    if (left <= 0) {
      cool(id);
      continue;
    }
    if (left % CFG.breath === 0) {
      const { at, dir } = mouth(h.e);
      U.particle(h.e.dimension, "zt:spicy_breath", at, { dir });
    }
    if (left % 20 === 0 && h.e.typeId === PLAYER) U.aside(/** @type {Player} */ (h.e), `§9§lSpicy §r§f${left / 20} s`);
  }
}
