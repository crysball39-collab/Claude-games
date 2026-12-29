// The Necromancer's Staff, which he leaves when he falls (necromancer.js). As a club it's nothing
// much; what it's for is two of his own tricks (crouch to switch, use to cast: wand.js):
//   Triple Blue Orbs:     three blue orbs off the tip of the staff, fanned out, 10 damage each
//   Summon Undead Allies: four of the dead climb out of blue circles round the player, two with
//                         swords and two with bows, and fight for them for a minute (allies.js)
// Neither harms players, pets, villagers or golems.
import { world } from "@minecraft/server";
import { Band, foe } from "./allies.js";
import * as Bullets from "./bullets.js";
import * as Necro from "./necromancer.js";
import * as U from "./util.js";
import { Wand } from "./wand.js";

/** @typedef {import("@minecraft/server").Player} Player */

export { SHOT } from "./allies.js";
export const ITEM = Necro.STAFF;
export const ZOMBIE = "zt:ally_zombie";
export const SKELETON = "zt:ally_skeleton";

export const CFG = {
  // three orbs this many degrees apart, this fast (blocks a tick) and this hard; then a second's rest
  fan: 12, orbSpeed: 1.1, orbDamage: 10, orbRest: 20,
  // who rises, how far from the player, and how long after the circles open
  raise: [ZOMBIE, SKELETON, ZOMBIE, SKELETON], near: 2, far: 5, riseAfter: 20,
  // they last a minute; the staff can do it again after forty seconds, but keeps up no more than `cap`
  life: 1200, summonRest: 800, cap: 8,
  // further than this from their player, they're brought along
  leash: 28,
  arrowSpeed: 1.5, arrowDamage: 6,
};

const band = new Band(CFG, {
  kinds: { [ZOMBIE]: { name: "Zombie", holds: "iron_sword" }, [SKELETON]: { name: "Skeleton", holds: "bow" } },
  color: "§b", hue: Necro.BLUE, spark: "zt:staff_spark", arrow: Bullets.SOUL,
});
/** For tests. */
export const allyStates = () => band.allies;

const wand = new Wand({
  item: ITEM, title: "Necromancer's Staff", key: "zt:staff_mode", dark: "§9", light: "§b", cooldown: "zt_necromancer_staff",
  sounds: { change: "zt.staff.switch", ready: "zt.staff.ready" }, spark: "zt:staff_spark", tip: [1, 0.5, 0.25],
  abilities: [
    { name: "Triple Blue Orbs", lore: `${CFG.orbDamage} damage each`, rest: () => CFG.orbRest, anim: "animation.zt.staff.cast", cast: castOrbs },
    { name: "Summon Undead Allies", lore: `${CFG.raise.length} fight for you for a minute`, rest: () => CFG.summonRest, anim: "animation.zt.staff.summon", tells: true,
      cast: castSummon },
  ],
});
export const MODES = wand.make.abilities.map((a) => a.name);
/** For tests. @param {Player} p */
export const state = (p) => wand.state(p);
/** @param {Player} p */
export const onUse = (p) => wand.use(p);

/** @param {Player} p */
function castOrbs(p) {
  const dim = p.dimension;
  const { from, dir } = U.aimFrom(p, wand.tip(p), foe);
  // fanned out to either side of it, level with the player's shoulders
  const side = U.rightOf(p.getRotation().y);
  for (const a of [-CFG.fan, 0, CFG.fan]) {
    const c = Math.cos(a * U.DEG);
    const n = Math.sin(a * U.DEG);
    Bullets.fire(dim, Bullets.ORB, from, U.norm({ x: dir.x * c + side.x * n, y: dir.y * c, z: dir.z * c + side.z * n }), CFG.orbSpeed, p, CFG.orbDamage,
      { pop: "zt:soul_burst", bang: "zt.blue_orb.burst", hits: foe });
  }
  U.particle(dim, "zt:staff_spark", from);
  U.sound(dim, "zt.staff.shoot", from, 1, U.rand(0.95, 1.05));
  return true;
}

/** @param {Player} p @param {number} now */
function castSummon(p, now) {
  if (!band.call(p, now)) {
    wand.say(p, "§7There's no room here for them to rise");
    return false;
  }
  U.sound(p.dimension, "zt.staff.summon", p.location);
  wand.say(p, "§bRise, and fight for me!");
  return true;
}

/** @param {string} id */
export function forgetPlayer(id) {
  wand.forget(id);
  band.dismiss(id);
}
/** Their player has fallen, and so do they. @param {string} id */
export function onPlayerDeath(id) {
  band.dismiss(id);
}

/** @param {number} tick */
export function staffTick(tick) {
  const people = world.getAllPlayers();
  for (const p of people) {
    try {
      wand.tick(p, tick);
    } catch (err) {
      console.warn("[Necromancer's Staff] " + err);
    }
  }
  band.tick(tick, people);
}
