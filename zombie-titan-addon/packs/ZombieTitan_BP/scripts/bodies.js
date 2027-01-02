// How big everybody is, and whom something that flies meets on its way: for what a script flies and lands by itself (slingshot.js).
import { system } from "@minecraft/server";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** r: how far out from its middle a body goes; h: how tall it is @typedef {{ r: number, h: number }} Body */

/** The game's own, grown up, as its entity files have them (whoever isn't here is about as big as a zombie, or is in util.js: bodySize). @type {Record<string, [r: number, h: number]>} */
const SIZES = {
  allay: [0.18, 0.6], armadillo: [0.35, 0.65], axolotl: [0.38, 0.42], bat: [0.25, 0.9], bee: [0.28, 0.5], blaze: [0.25, 1.8], breeze: [0.3, 1.8],
  camel: [0.85, 2.4], camel_husk: [0.85, 2.4], cat: [0.3, 0.7], cave_spider: [0.35, 0.5], chicken: [0.3, 0.8], cod: [0.3, 0.3], copper_golem: [0.3, 1],
  cow: [0.45, 1.3], creaking: [0.45, 2.7], dolphin: [0.45, 0.6], donkey: [0.7, 1.6], elder_guardian: [1, 2], ender_crystal: [1, 2], enderman: [0.3, 2.9],
  endermite: [0.2, 0.3], fox: [0.36, 0.8], frog: [0.25, 0.55], glow_squid: [0.45, 0.9], goat: [0.45, 1.3], guardian: [0.43, 0.85], hoglin: [0.7, 1.5],
  horse: [0.7, 1.6], iron_golem: [0.7, 2.9], llama: [0.45, 1.9], mooshroom: [0.45, 1.3], mule: [0.7, 1.6], nautilus: [0.44, 0.95], ocelot: [0.3, 0.7],
  panda: [0.65, 1.25], parrot: [0.25, 1], phantom: [0.45, 0.5], pig: [0.45, 0.9], polar_bear: [0.7, 1.4], pufferfish: [0.4, 0.8], rabbit: [0.35, 0.9],
  ravager: [0.98, 2.2], salmon: [0.25, 0.5], sheep: [0.45, 1.3], shulker: [0.5, 1], silverfish: [0.2, 0.3], skeleton_horse: [0.7, 1.6], sniffer: [0.95, 1.75],
  snow_golem: [0.35, 1.8], spider: [0.7, 0.9], squid: [0.45, 0.9], strider: [0.45, 1.7], tadpole: [0.4, 0.6], trader_llama: [0.45, 1.9],
  tropicalfish: [0.2, 0.4], turtle: [0.6, 0.4], vex: [0.2, 0.8], warden: [0.45, 2.9], wolf: [0.3, 0.8], zoglin: [0.7, 1.5], zombie_horse: [0.7, 1.6],
  zombie_nautilus: [0.44, 0.95],
};
/** @type {Map<string, Body>} */
const KNOWN = new Map(Object.entries(SIZES).map(([id, [r, h]]) => ["minecraft:" + id, { r, h }]));
/** And those that come in sizes: their variant says how many times this one is. @type {Map<string, Body>} */
const IN_SIZES = new Map(["minecraft:slime", "minecraft:magma_cube"].map((id) => [id, { r: 0.26, h: 0.52 }]));

/** How big somebody is. @param {Entity} e @returns {Body} */
export function bodyOf(e) {
  const one = IN_SIZES.get(e.typeId);
  const body = one ?? KNOWN.get(e.typeId) ?? U.bodySize(e);
  try {
    const k = one ? Math.max(1, e.getComponent("minecraft:variant")?.value ?? 1) : e.typeId.startsWith("minecraft:") && e.getComponent("minecraft:is_baby") ? 0.5 : 1;
    return k === 1 ? body : { r: body.r * k, h: body.h * k };
  } catch {
    return body;
  }
}

/**
 * How far along its way something enters a body, if it does.
 * @param {Vector3} from @param {Vector3} way (one long) @param {number} far how far it goes @param {Vector3} feet @param {Body} body @param {number} spare that much more of the body, all round
 * @returns {number | undefined}
 */
export function enters(from, way, far, feet, body, spare) {
  const wide = body.r + spare;
  let first = 0;
  let last = far;
  for (const [o, d, low, high] of [
    [from.x, way.x, feet.x - wide, feet.x + wide], [from.y, way.y, feet.y - spare, feet.y + body.h + spare], [from.z, way.z, feet.z - wide, feet.z + wide],
  ]) {
    if (Math.abs(d) < 1e-6) {
      if (o < low || o > high) return undefined;
      continue;
    }
    const a = (low - o) / d;
    const b = (high - o) / d;
    first = Math.max(first, Math.min(a, b));
    last = Math.min(last, Math.max(a, b));
    if (first > last) return undefined;
  }
  return first;
}

/** Those who are so big that they can be hit a long way from where they stand. */
const HUGE = ["zt:zombie_titan", "zt:skeleton_titan", "zt:creeper_titan", "zt:spider_titan", "zt:omegafish", "zt:ultima_iron_golem", "zt:necromancer_titan",
  "zt:titan_orb", "zt:soul_obelisk", "zt:iron_fist", "zt:osmatron", "zt:asmodeus", "zt:crabulon", "zt:magmatizm", "zt:soul_magmatizm",
  "minecraft:ender_dragon", "minecraft:ghast", "minecraft:happy_ghast"];
/** Which of them there are in each dimension, looked up twice a second as long as anybody asks. @type {Map<string, { at: number, who: Entity[] }>} */
const huge = new Map();
/** @param {Dimension} dim */
function giants(dim) {
  const now = system.currentTick;
  const known = huge.get(dim.id);
  if (known && now >= known.at && now - known.at < 10) return known.who;
  const who = HUGE.flatMap((type) => {
    try {
      return dim.getEntities({ type });
    } catch {
      return [];
    }
  });
  huge.set(dim.id, { at: now, who });
  return who;
}

/**
 * Whom something that flies meets first, and how far on. It's asked of the game, which knows their real bodies, and reckoned
 * with what's known of how big they are as well: either will do.
 * @param {Dimension} dim @param {Vector3} from @param {Vector3} way (one long) @param {number} far how far it goes @param {(e: Entity) => boolean} may is this one in its way?
 * @param {number} [spare] how near a miss is a hit as well
 * @returns {{ e: Entity, far: number } | undefined}
 */
export function firstMet(dim, from, way, far, may, spare = 0.3) {
  /** @type {{ e: Entity, far: number } | undefined} */
  let met;
  const nearer = (/** @type {Entity} */ e, /** @type {number | undefined} */ d) => {
    if (d !== undefined && d <= far && (!met || d < met.far) && U.isValid(e) && may(e)) met = { e, far: Math.max(0, d) };
  };
  try {
    for (const hit of dim.getEntitiesFromRay(from, way, { maxDistance: far, ignoreBlockCollision: true })) nearer(hit.entity, hit.distance);
  } catch {
    /* it's reckoned, then */
  }
  /** @type {Entity[]} */
  let near = [];
  try {
    near = dim.getEntities({ location: U.add(from, U.scale(way, far / 2)), maxDistance: far / 2 + 3.6 });
  } catch {
    /* nobody's there */
  }
  for (const e of [...near, ...giants(dim)]) if (U.isValid(e)) nearer(e, enters(from, way, far, e.location, bodyOf(e), spare));
  return met;
}
