// Glowing spore bullets, moved and landed by script: each tick a bullet steps along its line,
// bursts on the first solid block, or hits the first thing in its way that it may hurt (the
// hostile ones: players and anything not of the Glowshroom Biome; the friendly ones: hostile
// mobs; a Radiation Zombie's spit, a Radioactive Skeleton's arrows, the Necromancer's orbs and the
// Dread Lich's: players and anything not a monster; and what a player's staff or its undead allies
// loose: what the staff's script says), for damage credited to whoever fired it. Some of them a
// raised shield stops; and the biggest hurt what's near where they burst (dread.js).
// (Doing it here rather than with the game's projectiles makes sure every hit lands and is
// counted the same way everywhere.)
import { EquipmentSlot, system } from "@minecraft/server";
import { unbladed } from "./gilded.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const HOSTILE = "zt:spore_bullet";
export const FRIENDLY = "zt:shroomy_bullet";
/** A Radiation Zombie's spit (radiation.js): it hits players and what isn't a monster. */
export const SPIT = "zt:radiation_spit";
/** A Radioactive Skeleton's arrow (radiation.js) and the Necromancer's orb (necromancer.js): the same. */
export const ARROW = "zt:radioactive_arrow";
export const ORB = "zt:blue_orb";
/** The Dread Lich's orb, and that of the staff he leaves (dread.js). */
export const DREAD = "zt:dread_orb";
/** An undead ally's arrow (staff.js). */
export const SOUL = "zt:soul_arrow";
/** What Magmatizm's eye shoots, and the Soul of Fire he leaves (magmatizm.js, soul_of_fire.js). */
export const LASER = "zt:laser_bullet";
/** And what Soul Magmatizm's does, and the Soul of Soul Fire (soul_magmatizm.js, soul_of_soul_fire.js). */
export const SOUL_LASER = "zt:soul_laser_bullet";
/** The monsters' own: they spare each other. */
const MONSTROUS = new Set([SPIT, ARROW, ORB, DREAD, LASER, SOUL_LASER]);
/** How long a bullet flies before it fades (ticks). */
const LIFE = 80;
/** Things a bullet flies through. */
const PASS = /^minecraft:(air|water|flowing_water|lava|flowing_lava|short_grass|tall_grass|fern|large_fern|.*_flower|dandelion|poppy|.*_tulip|.*_sapling|.*_mushroom|vine|glow_lichen|.*torch|.*_carpet|snow_layer|light_block.*|seagrass|kelp|.*_button|.*pressure_plate|rail|.*_rail|redstone_wire|cave_vines.*|hanging_roots|.*_sign|.*_banner|(.*_)?candle|web)$|^zt:(soul_lava|spore_grass_plant|spore_mushroom|spore_crop|glowshroom_button|glowshroom_pressure_plate|dread_carpet)$/;
const SKIP = /^minecraft:(item|xp_orb|arrow|snowball|egg|ender_pearl|fireball|small_fireball|area_effect_cloud|armor_stand|painting|leash_knot|falling_block|tnt|minecart|boat|chest_boat|lightning_bolt)$|^zt:(spore_bullet|shroomy_bullet|spore_arrow|falling_shroom|crab_totem_display|supernova|everest_portal|radiation_spit|radioactive_shot|radioactive_arrow|blue_orb|dread_orb|soul_shot|soul_arrow|(soul_)?laser_bullet|(soul_)?light_beam|(soul_)?magma_shard|soul_splinter|soul_geyser|osma_rocket|osma_laser|blight_glob|blight_pool|blight_rocket|blight_beam|nuke_rocket|mushroom_cloud|bolt)$/;
/** Hostile by family, but not to be shot unless they start it. */
const NEUTRAL = new Set(["minecraft:enderman", "minecraft:zombie_pigman", "minecraft:piglin"]);

/** What the monsters' archers go for of their own accord. */
const PREY = new Set(["minecraft:player", "zt:player", "minecraft:iron_golem", "minecraft:snow_golem", "minecraft:villager", "minecraft:villager_v2",
  "minecraft:wandering_trader", "zt:ally_zombie", "zt:ally_skeleton", "zt:dread_ally_zombie", "zt:dread_ally_skeleton", "zt:dread_ally_knight"]);

/** The bullets in flight: entity id -> what it is and where it's going. */
const live = new Map();

/**
 * Fires a bullet.
 * @param {Dimension} dim @param {string} type HOSTILE, FRIENDLY, SPIT, ARROW, ORB, DREAD, SOUL, LASER or SOUL_LASER @param {Vector3} at @param {Vector3} dir (unit)
 * @param {number} speed blocks a tick @param {Entity | undefined} owner credited with what it hits
 * @param {number} damage
 * @param {{ onHit?: (hit: Entity) => void, pop?: string, bang?: string, blockable?: boolean, points?: boolean, hits?: (e: Entity) => boolean,
 *   big?: boolean, onBurst?: (at: Vector3, hit: Entity | undefined) => void, salvo?: Map<string, number>, through?: RegExp }} [extra]
 *   what more a hit does, the burst it makes and its sound, whether a raised shield stops it,
 *   whether it points the way it flies, whom it may hit (if not whomever its kind does), whether
 *   it's a big one (only a Dread Orb can be), what happens where it bursts on something, and, for those
 *   loosed right after each other, what they've done to whom between them. (For half a second after
 *   a blow the game only counts what the next one's harder by: so each is as hard as all before it
 *   and itself, and every one of them is felt.) And what blocks it goes through that others don't (a guard's bolt, a gate's bars).
 */
export function fire(dim, type, at, dir, speed, owner, damage, extra = {}) {
  let e;
  try {
    e = dim.spawnEntity(type, at);
  } catch {
    return undefined;
  }
  if (extra.points) {
    try {
      e.setProperty("zt:yaw", Math.round(Math.atan2(-dir.x, dir.z) / U.DEG));
      e.setProperty("zt:pitch", Math.round(-Math.asin(Math.max(-1, Math.min(1, dir.y))) / U.DEG));
    } catch {
      /* ignore */
    }
  }
  if (extra.big) {
    try {
      e.setProperty("zt:big", true);
    } catch {
      /* ignore */
    }
  }
  live.set(e.id, {
    e, dim, type, damage, owner, ownerId: owner?.id, ownerType: owner?.typeId, onHit: extra.onHit, pop: extra.pop, bang: extra.bang, blockable: extra.blockable,
    hits: extra.hits, wide: extra.big ? 0.45 : 0.2, onBurst: extra.onBurst, salvo: extra.salvo, through: extra.through,
    pos: { x: at.x, y: at.y, z: at.z }, vel: { x: dir.x * speed, y: dir.y * speed, z: dir.z * speed }, until: system.currentTick + LIFE,
  });
  return e;
}

/** The bullets in flight: type, who fired it, its velocity (for tests). */
export function flying() {
  return [...live.values()].map((b) => ({ type: b.type, owner: b.owner, vel: { ...b.vel }, damage: b.damage, entity: b.e }));
}

/**
 * One that a shield stops and that's about to reach a place: what an AI Player raises its shield to
 * (the game doesn't know how they fly: they're moved by hand).
 * @param {Dimension} dim @param {Vector3} at @param {string} id whose place that is @returns {Entity | undefined}
 */
export function coming(dim, at, id) {
  for (const b of live.values()) {
    if (!b.blockable || b.type === FRIENDLY || b.ownerId === id || b.dim.id !== dim.id || !U.isValid(b.e)) continue;
    const v = b.vel;
    const r = U.sub(at, b.pos);
    // ticks until it passes nearest, and how near
    const t = (r.x * v.x + r.y * v.y + r.z * v.z) / (v.x * v.x + v.y * v.y + v.z * v.z);
    if (t > 0 && t <= 24 && U.len(U.sub(r, U.scale(v, t))) < 1.6) return b.e;
  }
  return undefined;
}
/** Who fired this bullet, if it is one. @param {Entity} e @returns {Entity | undefined} */
export const ownerOf = (e) => live.get(e.id)?.owner;

/** May this bullet hurt that? @param {any} b @param {Entity} t */
function target(b, t) {
  if (!U.isValid(t) || t.id === b.ownerId || SKIP.test(t.typeId)) return false;
  const is = (/** @type {string} */ f) => {
    try {
      return t.matches({ families: [f] });
    } catch {
      return false;
    }
  };
  if (t.typeId === "minecraft:player") return (b.hits ? b.hits(t) : b.type !== FRIENDLY) && U.isVulnerablePlayer(/** @type {any} */ (t));
  if (b.type === FRIENDLY) return is("monster") && !NEUTRAL.has(t.typeId);
  // (a hostile bullet spares the Glowshroom Biome's own)
  let alive = false;
  try {
    alive = !!t.getComponent("minecraft:health");
  } catch {
    alive = false;
  }
  if (!alive || is("inanimate")) return false;
  if (b.hits) return b.hits(t);
  return !is(MONSTROUS.has(b.type) ? "monster" : "shroom");
}

/**
 * Which way a mob's shot is to fly, once it's swapped for a bullet. The game aims an arrow over its
 * mark, for it drops on the way; bullets don't. So it goes right at what it was loosed at: whatever it
 * may hit that's nearest its line, as seen from above (or nearest, if it isn't moving yet).
 * @param {Dimension} dim @param {string} type @param {Vector3} at @param {Vector3} v the shot's velocity @param {Entity | undefined} owner
 * @param {{ likely?: (e: Entity) => boolean, hits?: (e: Entity) => boolean }} [who] what it's most likely aimed at (if not at
 *   what monsters go for), and what it may hit (as for `fire`)
 * @returns {Vector3 | undefined} a direction: the shot's own if there's nothing by its line, and none if it had none
 */
export function aimed(dim, type, at, v, owner, who = {}) {
  const b = { type, ownerId: owner?.id, hits: who.hits };
  const likely = who.likely ?? ((/** @type {Entity} */ e) => PREY.has(e.typeId));
  const moving = Math.hypot(v.x, v.z) > 0.05;
  const zero = { x: 0, y: 0, z: 0 };
  /** @type {{ e: Entity, off: number }[]} */
  const marks = [];
  /** @type {Entity[]} */
  let near = [];
  try {
    near = dim.getEntities({ location: at, maxDistance: 24 });
  } catch {
    near = [];
  }
  for (const e of near) {
    if (!target(b, e)) continue;
    const to = U.sub(U.centerOf(e), at);
    // degrees off its line, or blocks away (something unlikely must be three times as near)
    const off = (moving ? Math.abs(U.wrapDeg(U.yawTo(zero, to) - U.yawTo(zero, v))) : U.len(to)) * (likely(e) ? 1 : 3);
    if (off < (moving ? 15 : 24)) marks.push({ e, off });
  }
  marks.sort((x, y) => x.off - y.off);
  const mark = marks.find((m) => U.clearLine(dim, at, U.centerOf(m.e))) ?? marks[0];
  if (!mark) return U.len(v) > 0.05 ? U.norm(v) : undefined;
  // (a bow's never quite true)
  const d = U.norm(U.sub(U.centerOf(mark.e), at));
  return U.norm({ x: d.x + U.rand(-0.03, 0.03), y: d.y + U.rand(-0.02, 0.02), z: d.z + U.rand(-0.03, 0.03) });
}

/** @param {any} b @param {Vector3} at @param {Entity} [hit] */
function burst(b, at, hit) {
  U.particle(b.dim, b.pop ?? "zt:spore_pop", at);
  if (b.bang) U.sound(b.dim, b.bang, at);
  live.delete(b.e.id);
  try {
    b.onBurst?.(at, hit);
  } catch {
    /* ignore */
  }
  try {
    if (U.isValid(b.e)) b.e.remove();
  } catch {
    /* ignore */
  }
}

/**
 * A player stops it with a raised shield (sneaking, as shields are raised, and facing where it
 * came from); the shield wears for it.
 * @param {Entity} t @param {Vector3} vel which way it's flying
 */
export function shielded(t, vel) {
  if (t.typeId !== "minecraft:player") return false;
  try {
    if (!t.isSneaking) return false;
    const f = U.forward(t.getRotation().y);
    if (f.x * vel.x + f.z * vel.z >= 0) return false;
    const eq = t.getComponent("minecraft:equippable");
    for (const slot of [EquipmentSlot.Offhand, EquipmentSlot.Mainhand]) {
      const it = eq?.getEquipment(slot);
      if (it?.typeId !== "minecraft:shield") continue;
      const wear = it.getComponent("minecraft:durability");
      if (wear && U.isVulnerablePlayer(/** @type {any} */ (t))) {
        if (wear.damage + 2 >= wear.maxDurability) {
          eq?.setEquipment(slot, undefined);
          U.sound(t.dimension, "random.break", t.location);
        } else {
          wear.damage += 2;
          eq?.setEquipment(slot, it);
        }
      }
      U.sound(t.dimension, "item.shield.block", t.location);
      return true;
    }
  } catch {
    /* no shield */
  }
  return false;
}

/** Has this AI Player its shield up? (It takes blows by itself: see its damage sensor.) @param {Entity} t */
export function guarded(t) {
  try {
    return t.typeId === "zt:player" && t.getProperty("zt:blocking") === true;
  } catch {
    return false;
  }
}

/** @param {any} b @param {Entity} t */
function strike(b, t) {
  if (b.blockable && shielded(t, b.vel)) return;
  const owner = b.owner && U.isValid(b.owner) ? b.owner : undefined;
  const damage = b.damage + (b.salvo?.get(t.id) ?? 0);
  b.salvo?.set(t.id, damage);
  try {
    if (owner) t.applyDamage(unbladed(t, damage, owner), { cause: /** @type {any} */ ("entityAttack"), damagingEntity: owner });
    else t.applyDamage(damage, { cause: /** @type {any} */ ("magic") });
  } catch {
    /* ignore */
  }
  if (b.blockable && guarded(t)) return;
  const v = b.vel;
  const flat = Math.hypot(v.x, v.z) || 1;
  if (t.typeId === "minecraft:player" || t.typeId === "zt:player") U.knock(t, v.x / flat, v.z / flat, 0.3, 0.15);
  try {
    b.onHit?.(t);
  } catch {
    /* ignore */
  }
}

/** Does the block at a point stop a bullet? (A half block does only in the half it fills.) @param {Dimension} dim @param {Vector3} p @param {RegExp} [through] what else this one goes through */
function solidAt(dim, p, through) {
  let b;
  try {
    b = dim.getBlock(p);
  } catch {
    b = undefined;
  }
  if (!b) return true;
  if (PASS.test(b.typeId) || through?.test(b.typeId)) return false;
  if (!b.typeId.endsWith("_slab")) return true;
  let top = false;
  try {
    top = b.permutation.getState(/** @type {any} */ ("minecraft:vertical_half")) === "top";
  } catch {
    return true;
  }
  return top === (p.y - Math.floor(p.y) >= 0.5);
}

/** Moves every bullet a step; what it hits, it hurts. @param {number} tick */
export function bulletTick(tick) {
  if (!live.size) return;
  for (const b of [...live.values()]) {
    if (!U.isValid(b.e) || tick >= b.until) {
      live.delete(b.e.id);
      try {
        if (U.isValid(b.e)) b.e.remove();
      } catch {
        /* ignore */
      }
      continue;
    }
    const from = b.pos;
    const to = { x: from.x + b.vel.x, y: from.y + b.vel.y, z: from.z + b.vel.z };
    const speed = U.len(b.vel);
    // the first solid block on the way
    let stop;
    const steps = Math.max(1, Math.ceil(speed / 0.4));
    for (let k = 1; k <= steps && !stop; k++) {
      const p = { x: from.x + (b.vel.x * k) / steps, y: from.y + (b.vel.y * k) / steps, z: from.z + (b.vel.z * k) / steps };
      if (solidAt(b.dim, p, b.through)) stop = p;
    }
    const end = stop ?? to;
    // the first thing in the way
    let near = [];
    try {
      near = b.dim.getEntities({ location: { x: (from.x + end.x) / 2, y: (from.y + end.y) / 2, z: (from.z + end.z) / 2 }, maxDistance: speed / 2 + 2.5 });
    } catch {
      near = [];
    }
    let hit;
    let hitK = Infinity;
    const samples = Math.max(2, Math.ceil(U.len(U.sub(end, from)) / 0.25));
    for (const t of near) {
      if (!target(b, t)) continue;
      const s = U.bodySize(t);
      const l = t.location;
      // the first point along the way that's inside its body (a little padded)
      for (let k = 0; k <= samples && k < hitK; k++) {
        const q = { x: from.x + ((end.x - from.x) * k) / samples, y: from.y + ((end.y - from.y) * k) / samples, z: from.z + ((end.z - from.z) * k) / samples };
        if (Math.abs(q.x - l.x) <= s.r + b.wide && Math.abs(q.z - l.z) <= s.r + b.wide && q.y >= l.y - b.wide && q.y <= l.y + s.h + b.wide) {
          hit = t;
          hitK = k;
          break;
        }
      }
    }
    if (hit) {
      strike(b, hit);
      burst(b, U.centerOf(hit), hit);
      continue;
    }
    if (stop) {
      burst(b, from);
      continue;
    }
    b.pos = to;
    try {
      b.e.teleport(to);
    } catch {
      live.delete(b.e.id);
    }
  }
}
