// The Soul of Misery, which Asmodeus leaves as his brain bursts (asmodeus.js): the Soul of Blight, and more. Whoever has it
// on their hotbar or in their other hand can't be poisoned, nor wither away. In the hand it does what the other does, half
// as hard again and more, and two of the things only he did (crouch to switch, use to cast: wand.js):
//   Devil Gatling      two and a half seconds of it, at whatever's first in its way, and that withers
//   Rocket Salvo       eight rockets, which find their own way to what's near where the player looks
//   Misery Ray         three seconds of a beam that goes through everything there, and withers it
//   Mind Crush         whatever's about the place the player looks at is lifted up, and thrown down
//   Devilstar Stream   four rings of stars, all round the player
//   Hellshield         for seven seconds nothing hurts them, they get better, and whoever strikes them is thrown back
// None of it harms players, pets, villagers or golems, nor what a staff has raised, nor a single block.
import { system } from "@minecraft/server";
import { FELT, blow, foes } from "./aim.js";
import { foe } from "./allies.js";
import { around, throwStars } from "./devilstars.js";
import { Arts } from "./soul_arts.js";
import * as U from "./util.js";
import { Wand } from "./wand.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */

export const ITEM = "zt:soul_of_misery";

/** (soul_arts.js says what's what; the last of each: how long till it can be done again) */
export const CFG = {
  gunTicks: 50, gunDamage: 90, gunFar: 60, gunWide: 0.6, gunWither: 60, gunRest: 80,
  rockets: 8, rocketEvery: 3, rocketSpeed: [0.6, 1.7], rocketLife: 80, rocketSees: 32, rocketFar: 60, rocketDamage: 90, rocketBlast: 4.5, rocketRest: 180,
  rayTicks: 64, rayDamage: 75, rayFar: 52, rayWide: 1, rayThick: 8, rayWither: 100, rayWithers: 2, rayRest: 260,
  crushFar: 48, crushWide: 10, crushLift: 5, crushSlam: 22, crushDamage: 200, crushRest: 300,
  // how many rings of stars, the first after so many ticks and then one every so many, and how many stars each; how fast they fly (blocks a tick), how far,
  // how near one has to come; what it does, and for how long that withers them
  rings: 4, ringAt: 6, ringEvery: 10, stars: 16, starSpeed: 1.1, starFar: 32, starWide: 0.55, starDamage: 60, starWither: 60, starRest: 240,
  // how long it holds (ticks), and how much better they get every half a second (health)
  shieldTicks: 140, shieldHeals: 2, shieldRest: 600,
};

const A = "animation.zt.soul_of_misery.";
const B = "animation.zt.soul_of_blight.";
const wand = new Wand({
  item: ITEM, title: "Soul of Misery", key: "zt:soul_of_misery_mode", dark: "§5", light: "§d", cooldown: "zt_soul_of_misery",
  sounds: { change: "zt.soul_of_misery.switch", ready: "zt.soul_of_misery.ready" }, spark: "zt:misery_mote", tip: [0.9, 0.4, -0.3],
  abilities: [
    { name: "Devil Gatling", lore: `${(CFG.gunDamage * 20) / FELT} damage a second`, rest: () => CFG.gunRest, anim: B + "guns", tells: true, cast: (p) => arts.begin(p, "guns") },
    { name: "Rocket Salvo", lore: `${CFG.rockets} that find their way, ${CFG.rocketDamage} each`, rest: () => CFG.rocketRest, anim: B + "rockets", tells: true, cast: (p) => arts.begin(p, "rockets") },
    { name: "Misery Ray", lore: "it goes through everything there", rest: () => CFG.rayRest, anim: B + "ray", tells: true, cast: (p) => arts.begin(p, "ray") },
    { name: "Mind Crush", lore: `up they go, and down: ${CFG.crushDamage} damage`, rest: () => CFG.crushRest, anim: B + "crush", tells: true, cast: (p) => arts.begin(p, "crush") },
    { name: "Devilstar Stream", lore: `${CFG.rings} rings of ${CFG.stars} stars, ${CFG.starDamage} damage each`, rest: () => CFG.starRest, anim: A + "stars", tells: true, cast: (p) => arts.begin(p, "stars") },
    { name: "Hellshield", lore: `${CFG.shieldTicks / 20} seconds nothing hurts you`, rest: () => CFG.shieldRest, anim: A + "shield", tells: true, cast: raise },
  ],
});
const arts = new Arts({
  wand, cfg: CFG, more: { stars },
  looks: { rocket: "zt:blight_rocket", beam: "zt:chaos_ray", drip: "zt:chaos_trail", splash: "zt:chaos_blast", nova: "zt:hell_nova", gun: "zt.soul_of_misery.gun", ray: "zt.asmodeus.ray" },
});
export const MODES = wand.make.abilities.map((a) => a.name);
/** For tests. @param {Player} p */
export const state = (p) => wand.state(p);

// ---------------------------------------------------------------- Devilstar Stream
/** @param {import("./soul_arts.js").Busy} b @returns {boolean} whether there's more to come */
function stars(b) {
  const n = b.t - CFG.ringAt;
  const k = n / CFG.ringEvery;
  if (n < 0 || n % CFG.ringEvery) return true;
  const { p, felt } = b;
  const dim = p.dimension;
  const l = p.location;
  const from = { x: l.x, y: l.y + 1.1, z: l.z };
  // (every other ring flies between the stars of the one before)
  throwStars(dim, from, around(CFG.stars, (k % 2) / 2), {
    speed: CFG.starSpeed, far: CFG.starFar, size: 0.8, r: CFG.starWide, who: () => (U.isValid(p) ? foes(p, from, CFG.starFar + 4) : []),
    strike: (v) => {
      blow(p, felt, v, CFG.starDamage);
      try {
        v.addEffect("wither", CFG.starWither, { amplifier: 1 });
      } catch {
        /* it doesn't feel it */
      }
    },
  });
  U.sound(dim, "zt.soul_of_misery.stars", from, 1, 0.9 + k * 0.07);
  return k < CFG.rings - 1;
}

// ---------------------------------------------------------------- Hellshield
/** What makes sure that nothing hurts them (a fifth of any blow less for each step of the first: all of it). @type {Array<[string, number]>} */
const WARDS = [["resistance", 4], ["fire_resistance", 0]];
/**
 * Whose shield's up, since when and till when; had: what of that they had already, and how much of it was left; struck: when something last glanced off it
 * @typedef {{ p: Player, from: number, till: number, had: Array<{ id: string, amplifier: number, left: number }>, struck: number }} Shield
 */
/** @type {Map<string, Shield>} */
const shields = new Map();
/** @param {Player} p @param {number} now */
function raise(p, now) {
  const had = WARDS.flatMap(([id]) => {
    const f = p.getEffect(id);
    return f ? [{ id, amplifier: f.amplifier, left: f.duration }] : [];
  });
  shields.set(p.id, { p, from: now, till: now + CFG.shieldTicks, had, struck: -99 });
  const l = p.location;
  U.particle(p.dimension, "zt:hell_nova", l, { radius: 5 });
  U.sound(p.dimension, "zt.soul_of_misery.shield", l, 1.2, 1);
  return true;
}
/** (It goes on whatever they do meanwhile, and whatever takes away what helps them.) @param {Shield} s @param {number} now @returns {boolean} whether it still holds */
function holds(s, now) {
  const { p } = s;
  if (!U.isValid(p) || now >= s.till) return false;
  const t = now - s.from;
  if (t % 5 === 0) for (const [id, amplifier] of WARDS) p.addEffect(id, 20, { amplifier, showParticles: false });
  if (t % 10 === 5) {
    const hp = p.getComponent("minecraft:health");
    if (hp && hp.currentValue > 0 && hp.currentValue < hp.effectiveMax) hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + CFG.shieldHeals));
  }
  // (it thins out at the end)
  if (t % (s.till - now < 30 ? 8 : 3) === 0) U.particle(p.dimension, "zt:misery_shell", U.centerOf(p), { radius: 1.25 });
  return true;
}
/** @param {Shield} s @param {number} now */
function lower(s, now) {
  const { p } = s;
  if (!U.isValid(p)) return;
  for (const [id, amplifier] of WARDS) if (p.getEffect(id)?.amplifier === amplifier) p.removeEffect(id);
  // (and they have what they had before)
  for (const f of s.had) if (f.left > now - s.from) p.addEffect(f.id, f.left - (now - s.from), { amplifier: f.amplifier });
  U.sound(p.dimension, "zt.soul_of_misery.over", p.location, 1, 1);
}
/** Somebody's struck: is their shield up? @param {Entity} v @param {Entity | undefined} by */
export function onStruck(v, by) {
  const s = shields.get(v.id);
  if (!s || !U.isValid(v)) return;
  const now = system.currentTick;
  if (now - s.struck < 4) return;
  s.struck = now;
  const c = U.centerOf(v);
  const d = by && U.isValid(by) ? U.sub(U.centerOf(by), c) : { x: 0, y: 1, z: 0 };
  const way = U.norm(d);
  U.particle(v.dimension, "zt:shield_glance", U.add(c, U.scale(way, 1.2)));
  U.sound(v.dimension, "zt.soul_of_misery.glance", c, 1, U.rand(0.9, 1.1));
  // (whoever shoots from far off isn't thrown back)
  if (by && foe(by) && U.len(d) < 6 + U.bodySize(by).r) U.knock(by, way.x, way.z, 1.5, 0.35);
}

/** @param {Player} p */
export const onUse = (p) => arts.onUse(p);
/** @param {string} id */
export function forgetPlayer(id) {
  arts.forget(id);
  shields.delete(id);
}
/** @param {string} id */
export function onPlayerDeath(id) {
  arts.stop(id);
  shields.delete(id);
}
/** @param {number} tick */
export function soulOfMiseryTick(tick) {
  arts.tick(tick);
  for (const [id, s] of shields) {
    try {
      if (holds(s, tick)) continue;
      lower(s, tick);
    } catch (err) {
      U.trouble("the Hellshield", err);
    }
    shields.delete(id);
  }
}
/** (for tests) */
export const states = { shields };
