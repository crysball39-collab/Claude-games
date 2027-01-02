// The Soul of Blight, which Osmatron leaves as his brain bursts (osmatron.js). Whoever has it on their hotbar or in their
// other hand can't be poisoned, nor wither away. And in the hand it does four of the things he did (crouch to switch,
// use to cast: wand.js; how it does them: soul_arts.js):
//   Minigun         two and a half seconds of it, at whatever's first in its way
//   Rocket Salvo    six rockets, which find their own way to what's near where the player looks
//   Blight Ray      three seconds of a beam that goes through everything there, and withers it
//   Mind Crush      whatever's about the place the player looks at is lifted up, and thrown down
// None of it harms players, pets, villagers or golems, nor what a staff has raised, nor a single block.
import { FELT } from "./aim.js";
import { Arts } from "./soul_arts.js";
import { Wand } from "./wand.js";

/** @typedef {import("@minecraft/server").Player} Player */

export const ITEM = "zt:soul_of_blight";

/** (soul_arts.js says what's what; the last of each: how long till it can be done again) */
export const CFG = {
  gunTicks: 50, gunDamage: 60, gunFar: 56, gunWide: 0.6, gunWither: 0, gunRest: 80,
  rockets: 6, rocketEvery: 4, rocketSpeed: [0.6, 1.6], rocketLife: 80, rocketSees: 30, rocketFar: 56, rocketDamage: 60, rocketBlast: 4, rocketRest: 200,
  rayTicks: 64, rayDamage: 50, rayFar: 48, rayWide: 0.9, rayThick: 6, rayWither: 80, rayWithers: 1, rayRest: 280,
  crushFar: 44, crushWide: 8, crushLift: 5, crushSlam: 22, crushDamage: 120, crushRest: 320,
};

const A = "animation.zt.soul_of_blight.";
const wand = new Wand({
  item: ITEM, title: "Soul of Blight", key: "zt:soul_of_blight_mode", dark: "§2", light: "§a", cooldown: "zt_soul_of_blight",
  sounds: { change: "zt.soul_of_blight.switch", ready: "zt.soul_of_blight.ready" }, spark: "zt:blight_mote", tip: [0.9, 0.4, -0.3],
  abilities: [
    { name: "Minigun", lore: `${(CFG.gunDamage * 20) / FELT} damage a second`, rest: () => CFG.gunRest, anim: A + "guns", tells: true, cast: (p) => arts.begin(p, "guns") },
    { name: "Rocket Salvo", lore: `${CFG.rockets} that find their way, ${CFG.rocketDamage} each`, rest: () => CFG.rocketRest, anim: A + "rockets", tells: true, cast: (p) => arts.begin(p, "rockets") },
    { name: "Blight Ray", lore: "it goes through everything there", rest: () => CFG.rayRest, anim: A + "ray", tells: true, cast: (p) => arts.begin(p, "ray") },
    { name: "Mind Crush", lore: `up they go, and down: ${CFG.crushDamage} damage`, rest: () => CFG.crushRest, anim: A + "crush", tells: true, cast: (p) => arts.begin(p, "crush") },
  ],
});
const arts = new Arts({
  wand, cfg: CFG, looks: { rocket: "zt:blight_rocket", beam: "zt:blight_beam", drip: "zt:blight_drip", splash: "zt:blight_splash", nova: "zt:osma_nova", gun: "zt.soul_of_blight.gun", ray: "zt.soul_of_blight.ray" },
});
export const MODES = wand.make.abilities.map((a) => a.name);
/** For tests. @param {Player} p */
export const state = (p) => wand.state(p);

/** @param {Player} p */
export const onUse = (p) => arts.onUse(p);
/** @param {string} id */
export const forgetPlayer = (id) => arts.forget(id);
/** @param {string} id */
export const onPlayerDeath = (id) => arts.stop(id);
/** @param {number} tick */
export const soulOfBlightTick = (tick) => arts.tick(tick);
