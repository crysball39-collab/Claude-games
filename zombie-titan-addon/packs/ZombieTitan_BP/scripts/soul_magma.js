// Soul Magma: what magma is to lava, this is to soul lava. It lies on the shores of its pools and lakes, about its
// oceans and in the ground of the Soul Sand Valley (nether_gen.js, feature_rules/), and burns the feet of whoever
// stands on it, twice as hard as magma does. As with magma, it leaves alone whoever crouches, whom fire can't
// hurt, and whose boots walk on frost: or on lava.
import { system, world } from "@minecraft/server";
import * as Enchants from "./enchants.js";
import * as Fires from "./fires.js";
import * as Soul from "./soul_lava.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */

export const BLOCK = "zt:soul_magma";
export const CFG = {
  // what it does every half second (magma: 1); how many creatures at most are looked after
  burn: 2, every: 10, most: 80,
};
const PLAYER = "minecraft:player";

/** Whatever has stepped on some (but players: those are looked at anyway), till it's off it again. @type {Map<string, Entity>} */
const on = new Map();
/** For tests. */
export const treading = () => on;
/** The players it has burnt since they last were off it: they've been told. @type {Set<string>} */
const told = new Set();

/** Is it what somebody stands on? @param {Entity} e */
function under(e) {
  const l = e.location;
  try {
    return e.dimension.getBlock({ x: l.x, y: l.y - 0.2, z: l.z })?.typeId === BLOCK;
  } catch {
    return false;
  }
}

/** @param {Entity} e */
function spared(e) {
  if (e.isSneaking || Fires.fireproof(e)) return true;
  if (e.typeId === PLAYER && Soul.unburnt(/** @type {Player} */ (e))) return true;
  const boots = e.getComponent("minecraft:equippable")?.getEquipment(/** @type {any} */ ("Feet"));
  return !!boots && (!!Enchants.read(boots).lava_walker || !!Enchants.own(boots).frost_walker);
}

/** @param {Entity} e */
function scorch(e) {
  if (spared(e)) return;
  U.hurt(e, CFG.burn, undefined, "magma");
  U.particle(e.dimension, "zt:soul_ember", e.location);
}

/** @param {number} tick */
export function soulMagmaTick(tick) {
  if (tick % CFG.every !== 4) return;
  for (const p of world.getAllPlayers()) {
    if (!U.isValid(p) || !under(p)) {
      told.delete(p.id);
      continue;
    }
    const mode = p.getGameMode();
    if (mode === "Creative" || mode === "Spectator" || spared(p)) continue;
    scorch(p);
    if (told.has(p.id)) continue;
    told.add(p.id);
    U.actionbar(p, "§bSoul Magma! §7Crouch, and it won't burn your feet");
  }
  for (const [id, e] of on) {
    if (U.isValid(e) && under(e)) scorch(e);
    else on.delete(id);
  }
}

/** @param {string} id */
export function forget(id) {
  told.delete(id);
}

system.beforeEvents.startup.subscribe((ev) => {
  ev.blockComponentRegistry.registerCustomComponent("zt:soul_magma", {
    onStepOn({ entity }) {
      if (!entity || entity.typeId === PLAYER || on.size >= CFG.most) return;
      try {
        if (entity.getComponent("minecraft:health") && !entity.matches({ families: ["inanimate"] }) && !entity.matches({ families: ["lava_born"] })) on.set(entity.id, entity);
      } catch {
        /* it's gone */
      }
    },
  });
});
