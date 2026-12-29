// The Dreaded Staff, which the Dread Lich leaves when he falls (dread_lich.js): everything he did
// with it, in a player's hands (crouch to switch, use to cast: wand.js; the magic itself: dread.js):
//   Triple Orb Shots: three times running, three great green orbs off its tip, that burst wide
//   Summon Undead:    a Dread Knight and four more of the dead climb out of green circles, and fight
//                     for the player (allies.js)
//   Ground Slam:      its foot driven into the ground, and four surges of green light run out from
//                     there, one of them the way the player faces
//   Staff Spin:       round and round, for five seconds: a ring of green flames goes with the player,
//                     and sets on fire whatever it catches
// None of it harms players, pets, villagers or golems, nor what a staff has raised.
import { world } from "@minecraft/server";
import { Band, foe } from "./allies.js";
import * as Bullets from "./bullets.js";
import * as Dread from "./dread.js";
import { STAFF } from "./dread_lich.js";
import * as Necro from "./necromancer.js";
import * as U from "./util.js";
import { Wand } from "./wand.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const ITEM = STAFF;
export const ZOMBIE = "zt:dread_ally_zombie";
export const SKELETON = "zt:dread_ally_skeleton";
export const KNIGHT = "zt:dread_ally_knight";

export const CFG = {
  // three volleys, half a second apart (any less, and whatever the first hit wouldn't feel the next),
  // of three orbs this many degrees apart; splash: how far what bursts reaches (blocks)
  volleys: 3, volleyEvery: 10, fan: 12, orbSpeed: 1.2, orbDamage: 12, splash: 1.8, volleyRest: 50,
  // who rises, how far from the player, how long after the circles open; how long they last, how
  // many the staff keeps up at most, and how soon it can do it again
  raise: [KNIGHT, ZOMBIE, SKELETON, ZOMBIE, SKELETON], near: 2, far: 6, riseAfter: 20, life: 1500, cap: 10, leash: 28,
  arrowSpeed: 1.6, arrowDamage: 9, summonRest: 900,
  // the ticks till the staff comes down (gen_dread_staff.py: slam); how far out the blow itself is felt; the surges
  slamAt: 8, shock: 3, slamDamage: 24, surgeSpeed: 0.85, surgeLength: 18, surgeWidth: 1.4, surgeSize: 1.3, slamRest: 140,
  // how long it whirls, how wide, how hard it hits whatever's in the ring, and the fire it lights
  spinTicks: 100, ring: 3.8, spinDamage: 9, burn: { ticks: 120, damage: 2 }, spinRest: 300,
};

const band = new Band(CFG, {
  kinds: { [KNIGHT]: { name: "Knight", circle: 1.6 }, [ZOMBIE]: { name: "Zombie", holds: "diamond_sword" }, [SKELETON]: { name: "Skeleton", holds: "bow" } },
  color: "§a", hue: Necro.GREEN, spark: "zt:dread_sparks", arrow: Bullets.ARROW,
});
/** For tests. */
export const allyStates = () => band.allies;

const anim = (/** @type {string} */ name) => "animation.zt.dreaded." + name;
const wand = new Wand({
  item: ITEM, title: "The Dreaded Staff", key: "zt:dreaded_mode", dark: "§2", light: "§a", cooldown: "zt_dreaded_staff",
  sounds: { change: "zt.dreaded.switch", ready: "zt.dreaded.ready" }, spark: "zt:dread_sparks", tip: [1.1, 0.6, 0.15],
  abilities: [
    { name: "Triple Orb Shots", lore: `three times three orbs, ${CFG.orbDamage} damage each`, rest: () => CFG.volleyRest, anim: anim("volley"),
      cast: (p) => begin(p, "volley") },
    { name: "Summon Undead", lore: "a Dread Knight and four more fight for you", rest: () => CFG.summonRest, anim: anim("summon"), tells: true, cast: castSummon },
    { name: "Ground Slam", lore: `four surges, ${CFG.slamDamage} damage each`, rest: () => CFG.slamRest, anim: anim("slam"), tells: true, cast: castSlam },
    { name: "Staff Spin", lore: "a ring of green flames goes with you", rest: () => CFG.spinRest, anim: anim("spin"), tells: true, cast: (p) => begin(p, "spin") },
  ],
});
export const MODES = wand.make.abilities.map((a) => a.name);
/** For tests. @param {Player} p */
export const state = (p) => wand.state(p);

/** What each player is in the middle of, t ticks in; struck: whom the ring last hit, and when. @type {Map<string, { p: Player, act: string, t: number, struck: Map<string, number> }>} */
const busy = new Map();

/** @param {Player} p @param {string} act */
function begin(p, act) {
  busy.set(p.id, { p, act, t: 0, struck: new Map() });
  if (act !== "volley") U.sound(p.dimension, "zt.lich.lift", p.location, 0.8, 1.2);
  return true;
}
/** (One thing at a time.) @param {Player} p */
export function onUse(p) {
  return !busy.has(p.id) && wand.use(p);
}

/** The ground under a player, if it's near. @param {Player} p */
function footing(p) {
  const l = p.location;
  return U.groundY(p.dimension, l.x, l.z, l.y + 0.6, 4);
}
/** @param {Player} p */
function castSlam(p) {
  if (footing(p) === undefined) {
    wand.say(p, "§7There's no ground under you to strike");
    return false;
  }
  return begin(p, "slam");
}
/** @param {Player} p @param {number} now */
function castSummon(p, now) {
  if (!band.call(p, now)) {
    wand.say(p, "§7There's no room here for them to rise");
    return false;
  }
  U.sound(p.dimension, "zt.lich.summon", p.location, 0.8, 1.3);
  wand.say(p, "§aRise, and serve me!");
  return true;
}

/** @param {Player} p */
function volley(p) {
  const { from, dir } = U.aimFrom(p, wand.tip(p), foe);
  Dread.orbs(p.dimension, from, dir, p.getRotation().y, p, { damage: CFG.orbDamage, speed: CFG.orbSpeed, fan: CFG.fan, splash: CFG.splash, hits: foe });
  U.particle(p.dimension, "zt:dread_sparks", from);
  U.sound(p.dimension, "zt.lich.shoot", from, 0.8, U.rand(1.1, 1.2));
}

/** One tick of what a player is in the middle of. @param {{ p: Player, act: string, t: number, struck: Map<string, number> }} b @returns {boolean} whether there's more to come */
function act(b) {
  const { p } = b;
  b.t++;
  if (b.act === "volley") {
    // (as each thrust reaches out)
    if ((b.t - 2) % CFG.volleyEvery === 0) volley(p);
    return b.t < 2 + (CFG.volleys - 1) * CFG.volleyEvery;
  }
  const l = p.location;
  if (b.act === "slam") {
    if (b.t < CFG.slamAt) return true;
    const at = { x: l.x, y: footing(p) ?? l.y, z: l.z };
    Dread.slam(p.dimension, at, p.getRotation().y, p, { shock: CFG.shock, surges: {
      damage: CFG.slamDamage, speed: CFG.surgeSpeed, length: CFG.surgeLength, width: CFG.surgeWidth, size: CFG.surgeSize, hits: foe } });
    return false;
  }
  // (the ring opens out as the staff does)
  if (b.t > 4) Dread.whirl(p.dimension, l, b.t, p, { ring: CFG.ring * Math.min(1, b.t / 10), damage: CFG.spinDamage, hits: foe, burn: CFG.burn, struck: b.struck });
  return b.t < CFG.spinTicks;
}

/** @param {string} id */
export function forgetPlayer(id) {
  wand.forget(id);
  busy.delete(id);
  band.dismiss(id);
}
/** @param {string} id */
export function onPlayerDeath(id) {
  busy.delete(id);
  band.dismiss(id);
}

/** @param {number} tick */
export function dreadedTick(tick) {
  const people = world.getAllPlayers();
  for (const p of people) {
    try {
      wand.tick(p, tick);
      const b = busy.get(p.id);
      if (!b) continue;
      // (the staff put away: it's over)
      const held = wand.holds(p);
      if (held && act(b)) continue;
      busy.delete(p.id);
      if (!held) p.playAnimation("animation.zt.player.reset", { blendOutTime: 0.2 });
    } catch (err) {
      console.warn("[Dreaded Staff] " + err);
    }
  }
  band.tick(tick, people);
}
