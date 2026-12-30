// The Soul of Fire, which Magmatizm leaves when he goes to pieces (magmatizm.js). Whoever has it on
// their hotbar or in their other hand is at home in fire: neither flames, nor lava, nor soul lava
// do anything to them. And in the hand it does two of the things he did (crouch to switch, use to cast: wand.js):
//   Laser Bullets    three bursts of three purple bolts, right where the player looks
//   Beam of Light    a beam that goes with the player's eyes for four seconds, and sets on fire what it touches
// Neither harms players, pets, villagers or golems, nor what a staff has raised.
import { EquipmentSlot, world } from "@minecraft/server";
import { foe } from "./allies.js";
import * as Bullets from "./bullets.js";
import * as Magma from "./magmatizm.js";
import { setAtHome } from "./soul_lava.js";
import * as U from "./util.js";
import { Wand } from "./wand.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */

export const ITEM = Magma.PRIZE;

export const CFG = {
  // three bursts, half a second apart, of three bolts; damage: of each of the nine
  bursts: 3, burstEvery: 10, shots: 3, shotEvery: 3, laserDamage: 6, laserSpeed: 1.6, laserRest: 60,
  // how long the beam lasts (ticks), how far it goes, how hard it hits (twice a second) and how long that burns (seconds)
  beamTicks: 80, beamFar: 40, beamDamage: 9, beamFire: 5, beamRest: 400, beamThick: 5,
};

const wand = new Wand({
  item: ITEM, title: "Soul of Fire", key: "zt:soul_of_fire_mode", dark: "§6", light: "§e", cooldown: "zt_soul_of_fire",
  sounds: { change: "zt.soul_of_fire.switch", ready: "zt.soul_of_fire.ready" }, spark: "zt:embers", tip: [0.9, 0.4, -0.3],
  abilities: [
    { name: "Laser Bullets", lore: `three times three bolts, ${CFG.laserDamage} damage each`, rest: () => CFG.laserRest, anim: "animation.zt.soul_of_fire.shoot", cast: (p) => begin(p, "laser") },
    { name: "Beam of Light", lore: "four seconds of it, where you look", rest: () => CFG.beamRest, anim: "animation.zt.soul_of_fire.beam", tells: true, cast: (p) => begin(p, "beam") },
  ],
});
export const MODES = wand.make.abilities.map((a) => a.name);
/** For tests. @param {Player} p */
export const state = (p) => wand.state(p);

/**
 * What each player is in the middle of, t ticks in; salvo: what the bolts of this burst have done to whom (bullets.js); ray: the beam's body
 * @typedef {{ p: Player, act: string, t: number, salvo: Map<string, number>, ray?: Entity }} Busy
 */
/** @type {Map<string, Busy>} */
const busy = new Map();
/** @param {Player} p @param {string} act */
function begin(p, act) {
  busy.set(p.id, { p, act, t: 0, salvo: new Map() });
  return true;
}
/** (One thing at a time.) @param {Player} p */
export function onUse(p) {
  return !busy.has(p.id) && wand.use(p);
}

/** One tick of what a player is in the middle of. @param {Busy} b @param {number} tick @returns {boolean} whether there's more to come */
function act(b, tick) {
  const { p } = b;
  const dim = p.dimension;
  b.t++;
  if (b.act === "laser") {
    const n = b.t - 2;
    const k = n % CFG.burstEvery;
    if (n >= 0 && k % CFG.shotEvery === 0 && k / CFG.shotEvery < CFG.shots) {
      if (k === 0) b.salvo = new Map();
      const { from, dir } = U.aimFrom(p, wand.tip(p), foe, 48);
      Bullets.fire(dim, Bullets.LASER, from, dir, CFG.laserSpeed, p, CFG.laserDamage, { pop: "zt:laser_pop", bang: "zt.magma.laser_hit", points: true, hits: foe, salvo: b.salvo });
      U.sound(dim, "zt.magma.laser", from, 0.7, 1 + 0.05 * k);
    }
    return n < (CFG.bursts - 1) * CFG.burstEvery + (CFG.shots - 1) * CFG.shotEvery;
  }
  const { from, dir } = U.aimFrom(p, wand.tip(p), foe, CFG.beamFar);
  if (b.t === 1) {
    try {
      b.ray = dim.spawnEntity(Magma.RAY, from);
    } catch {
      b.ray = undefined;
    }
    U.sound(dim, "zt.magma.beam", from, 0.8, 1.3);
  }
  if (b.t % 24 === 8) U.sound(dim, "zt.magma.beaming", from, 0.7, 1.2);
  const thick = CFG.beamThick * Math.min(1, b.t / 3, (CFG.beamTicks - b.t + 1) / 3);
  Magma.shine(b.ray, dim, from, dir, CFG.beamFar, thick, tick, (e) => {
    if (e.id === p.id || !foe(e)) return;
    U.hurt(e, CFG.beamDamage, p);
    try {
      e.setOnFire(CFG.beamFire, true);
    } catch {
      /* it doesn't burn */
    }
  });
  return b.t < CFG.beamTicks;
}
/** @param {string} id */
function stop(id) {
  const b = busy.get(id);
  busy.delete(id);
  try {
    if (U.isValid(b?.ray)) b?.ray?.remove();
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- at home in fire
/** Those who have it on them. @type {Set<string>} */
const carriers = new Set();
setAtHome((p) => carriers.has(p.id));
/** @param {Player} p */
function carries(p) {
  try {
    if (p.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Offhand)?.typeId === ITEM) return true;
    const bag = p.getComponent("minecraft:inventory")?.container;
    for (let i = 0; i < 9; i++) if (bag?.getItem(i)?.typeId === ITEM) return true;
  } catch {
    /* not there */
  }
  return false;
}
/** @param {Player} p */
function warm(p) {
  if (!carries(p)) {
    carriers.delete(p.id);
    return;
  }
  carriers.add(p.id);
  try {
    p.addEffect("fire_resistance", 60, { amplifier: 0, showParticles: false });
    if (p.getComponent("minecraft:onfire")) p.extinguishFire(false);
  } catch {
    /* ignore */
  }
}

/** @param {string} id */
export function forgetPlayer(id) {
  wand.forget(id);
  carriers.delete(id);
  stop(id);
}
/** @param {string} id */
export const onPlayerDeath = (id) => stop(id);

/** @param {number} tick */
export function soulOfFireTick(tick) {
  for (const p of world.getAllPlayers()) {
    try {
      if (tick % 10 === 1) warm(p);
      wand.tick(p, tick);
      const b = busy.get(p.id);
      if (!b) continue;
      // (put away: it's over)
      const held = wand.holds(p);
      if (held && act(b, tick)) continue;
      stop(p.id);
      if (!held) p.playAnimation("animation.zt.player.reset", { blendOutTime: 0.2 });
    } catch (err) {
      console.warn("[Soul of Fire] " + err);
    }
  }
}
