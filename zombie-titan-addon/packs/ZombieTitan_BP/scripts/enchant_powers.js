// What the enchants do (what they are, and how a thing carries them: enchants.js):
//   Soul Aspect     whatever a blow hurts burns on with soul fire (fires.js)
//   Electrical      now and then a blow leaps on, from one enemy to the next, and stuns them all (stun.js); so do arrows
//   Elite ...       each piece brings the game's own protection of that level, and takes something off what still gets
//                   through. The game says that somebody was hurt only once they are, so Elite Protection holds up as
//                   much of it as it can as Resistance, beforehand; the rest is healed again at once
//   Lava Walker     lava sets about the wearer's feet: obsidian; soul lava: crying obsidian. It stays. Nobody crouching sets any
//   Agile           Speed, as long as the boots are on; and they swim faster too
// They work for players, and for the Players that wear or hold such things (who don't turn them on each other, or on people).
import { BlockVolume, system, world } from "@minecraft/server";
import { foe } from "./allies.js";
import * as Bot from "./bot.js";
import * as Enchants from "./enchants.js";
import * as Fires from "./fires.js";
import * as Soul from "./soul_lava.js";
import * as Stun from "./stun.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("@minecraft/server").EntityDamageSource} EntityDamageSource */
/** @typedef {Enchants.Levels} Levels */

const { POWER } = Enchants;
const PLAYER = "minecraft:player";

// =============================================================================
// Weapons
// =============================================================================
/** Blows with what's in the hand. */
const BLOWS = new Set(["entityAttack", "maceSmash"]);
const ARROW = /arrow|trident/;
/** How far a leap goes, how long it takes, and how long till a weapon's next chance (ticks). */
export const LEAP = { reach: 6, each: 2, rest: 8 };
/** Left alone, unless one of them was struck: they'd all come for whoever did it. */
const SLOW_TO_ANGER = new Set(["minecraft:enderman", "minecraft:zombie_pigman", "minecraft:piglin", "minecraft:wolf", "minecraft:bee", "minecraft:polar_bear"]);

/** The bow or trident each player last let go of, with an enchant for what flies. @type {Map<string, { levels: Levels, at: number }>} */
const loosed = new Map();
/** When each one's weapon may leap again. @type {Map<string, number>} */
const rested = new Map();
/** @typedef {{ by: Entity, dim: Dimension, from: Vector3, kind: string, left: number, damage: number, stun: number, seen: Set<string>, at: number }} Leap */
/** @type {Leap[]} */
let leaps = [];
/** For tests. */
export const leaping = () => leaps;

/** @param {Entity} e @param {string} slot */
function worn(e, slot) {
  try {
    return e.getComponent("minecraft:equippable")?.getEquipment(/** @type {any} */ (slot));
  } catch {
    return undefined;
  }
}

/** A player let go of something they'd drawn: what it is flies now, and their hand may hold another thing by the time it lands. @param {import("@minecraft/server").ItemReleaseUseAfterEvent} ev */
export function onLetGo({ itemStack, source }) {
  const levels = Enchants.read(itemStack);
  if (Object.keys(levels).length) loosed.set(source.id, { levels, at: system.currentTick });
  else loosed.delete(source.id);
}

/** What the thing carries that somebody hurt somebody with. @param {Entity} by @param {EntityDamageSource} source @returns {Levels | undefined} */
function weapon(by, source) {
  if (BLOWS.has(source.cause)) return Enchants.read(worn(by, "Mainhand"));
  if (source.cause !== "projectile") return undefined;
  let shot = "";
  try {
    shot = source.damagingProjectile?.typeId ?? "";
  } catch {
    /* it's gone */
  }
  if (shot && !ARROW.test(shot)) return undefined;
  const held = worn(by, "Mainhand");
  const shoots = !!held && (Enchants.sortOf(held) === "bow" || /trident$/.test(held.typeId));
  const l = loosed.get(by.id);
  // (nothing flew: a staff's doing, most likely)
  if (l && (shot || shoots) && system.currentTick - l.at < 200) return l.levels;
  return shoots ? Enchants.read(held) : undefined;
}

/** Somebody was hurt: with what? @param {Entity} hurt @param {number} damage @param {EntityDamageSource} source */
export function onHurt(hurt, damage, source) {
  const by = source.damagingEntity;
  if (!by || by.id === hurt.id) return;
  const player = by.typeId === PLAYER;
  if (!player && by.typeId !== Bot.TYPE) return;
  // (the Players only turn such things on monsters)
  if (!player && (hurt.typeId === PLAYER || hurt.typeId === Bot.TYPE)) return;
  const has = weapon(by, source);
  if (!has) return;
  if (has.soul_aspect && alive(hurt)) Fires.ignite(hurt, by, Fires.SOUL, POWER.soul_aspect[has.soul_aspect - 1]);
  if (has.electrical) electrify(hurt, by, damage, has.electrical);
}

/** @param {Entity} e */
function alive(e) {
  try {
    return e.isValid && (e.getComponent("minecraft:health")?.currentValue ?? 0) > 0 && !e.matches({ families: ["inanimate"] });
  } catch {
    return false;
  }
}

/** A blow with an Electrical thing: does it leap? @param {Entity} first @param {Entity} by @param {number} damage @param {number} level */
function electrify(first, by, damage, level) {
  const now = system.currentTick;
  const p = POWER.electrical[level - 1];
  if (now < (rested.get(by.id) ?? 0) || !U.chance(p.chance)) return;
  rested.set(by.id, now + LEAP.rest);
  const dim = by.dimension;
  let from;
  try {
    from = U.centerOf(first);
    spark(dim, from);
  } catch {
    return;
  }
  U.sound(dim, "zt.electric.strike", from, 1, U.rand(0.9, 1.15));
  if (alive(first)) Stun.stun(first, p.stun);
  leaps.push({ by, dim, from, kind: first.typeId, left: p.more, damage: Math.max(1, damage * p.share), stun: p.stun, seen: new Set([first.id, by.id]), at: now + LEAP.each });
}

/** @param {Dimension} dim @param {Vector3} at */
function spark(dim, at) {
  U.particle(dim, "zt:electric_flash", at);
  U.particle(dim, "zt:electric_burst", at);
}

/** May it leap to this one? @param {Leap} z @param {Entity} e */
function takes(z, e) {
  if (z.seen.has(e.id) || !foe(e)) return false;
  if (e.typeId === z.kind) return true;
  if (SLOW_TO_ANGER.has(e.typeId)) return false;
  try {
    return e.matches({ families: ["monster"], excludeFamilies: ["titan"] });
  } catch {
    return false;
  }
}

/** Lightning from one place to another: a jagged line, new each time. @param {Dimension} dim @param {Vector3} a @param {Vector3} b */
function bolt(dim, a, b) {
  const n = Math.max(1, Math.round(U.len(U.sub(b, a)) / 1.1));
  let from = a;
  for (let i = 1; i <= n; i++) {
    const to = U.add(a, U.scale(U.sub(b, a), i / n));
    if (i < n) for (const k of /** @type {const} */ (["x", "y", "z"])) to[k] += U.rand(-0.32, 0.32);
    const d = U.sub(to, from);
    const long = U.len(d);
    U.particle(dim, "zt:electric_arc", U.scale(U.add(from, to), 0.5), { dir: U.norm(d), len: long });
    from = to;
  }
}

/** @param {number} tick */
function leapTick(tick) {
  if (!leaps.length) return;
  leaps = leaps.filter((z) => {
    if (tick < z.at) return true;
    if (!U.isValid(z.by)) return false;
    const next = U.livingAround(z.dim, z.from, LEAP.reach + 1).filter((e) => takes(z, e)).map((e) => {
      const c = U.centerOf(e);
      return { e, c, d: U.len(U.sub(c, z.from)) };
    }).sort((a, b) => a.d - b.d).find((o) => o.d <= LEAP.reach + U.bodySize(o.e).r && U.clearLine(z.dim, z.from, o.c));
    if (!next) return false;
    z.seen.add(next.e.id);
    bolt(z.dim, z.from, next.c);
    spark(z.dim, next.c);
    U.sound(z.dim, "zt.electric.leap", next.c, 0.8, U.rand(0.95, 1.3));
    // (not as lightning: the titans' minions shrug that off, since they call it down themselves)
    U.hurt(next.e, z.damage, z.by, "magic");
    if (alive(next.e)) Stun.stun(next.e, z.stun);
    z.from = next.c;
    z.at = tick + LEAP.each;
    return --z.left > 0;
  });
}

// =============================================================================
// What's worn
// =============================================================================
const SLOTS = ["Head", "Chest", "Legs", "Feet"];
/** What each kind of protection is for. @type {Record<string, "fire" | "blast" | "shot">} */
const HARM = { fire: "fire", fireTick: "fire", lava: "fire", magma: "fire", campfire: "fire", soulCampfire: "fire", entityExplosion: "blast", blockExplosion: "blast", projectile: "shot" };
/** Nothing helps against these. */
const NO_HELP = new Set(["void", "starve", "override", "selfDestruct", "none"]);
/** Of what each kind says it takes off, no more than this counts. */
const MOST = 0.8;
/** How often it's looked at what everybody wears; and how long an effect of ours lasts, and when it's renewed (before it begins to blink). */
const EACH = 10;
const LASTS = 400;
const RENEW = 230;

/**
 * boots: what's on them; ward, fire, blast, shot: the levels of each Elite Protection, all pieces together; held: how many
 * steps of Resistance are ours; hp, was: their health at the last look and the one before, if any of that matters; fast: how
 * much faster Agile makes them; set, until: where lava was last set about them, and when it's looked at again; fizz: when it
 * may next be heard
 * @typedef {{ boots: Levels, ward: number, fire: number, blast: number, shot: number, held: number, hp?: number, was?: number, fast: number, set: string, until: number, fizz: number, looks: number }} Wears
 */
/** @type {Map<string, Wears>} */
const wearing = new Map();
/** Effects that are ours: whose, and which -> how strong. @type {Map<string, number>} */
const ours = new Map();

/** What somebody wears, as of the last look. @param {Entity} e @returns {Wears} */
function wears(e) {
  let w = wearing.get(e.id);
  if (!w) {
    wearing.set(e.id, w = { boots: {}, ward: 0, fire: 0, blast: 0, shot: 0, held: 0, fast: 0, set: "", until: 0, fizz: 0, looks: 0 });
    look(e, w);
  }
  return w;
}

/** Sees what somebody's wearing, and to what follows from that. @param {Entity} e @param {Wears} w */
function look(e, w) {
  let eq;
  try {
    eq = e.getComponent("minecraft:equippable");
  } catch {
    return;
  }
  if (!eq) return;
  w.ward = w.fire = w.blast = w.shot = 0;
  w.boots = {};
  // (something's lost its lines, or its note: once in a while that's set right)
  const mend = w.looks++ % 12 === 0;
  for (const slot of mend ? [...SLOTS, "Mainhand"] : SLOTS) {
    const item = worn(e, slot);
    if (!item) continue;
    if (mend) {
      const fixed = Enchants.mended(item);
      if (fixed) {
        try {
          eq.setEquipment(/** @type {any} */ (slot), fixed);
        } catch {
          /* as it was */
        }
      }
    }
    if (slot === "Mainhand") continue;
    const has = Enchants.read(item);
    w.ward += has.elite_protection ?? 0;
    w.fire += has.elite_fire_protection ?? 0;
    w.blast += has.elite_blast_protection ?? 0;
    w.shot += has.elite_projectile_protection ?? 0;
    if (slot === "Feet") w.boots = has;
  }
  w.held = keep(e, "resistance", Math.floor((POWER.ward * w.ward + 1e-6) / 0.2));
  const fast = w.boots.agile ?? 0;
  keep(e, "speed", fast);
  swim(e, w, fast ? POWER.agile[fast - 1].faster : 0);
}

/**
 * Keeps an effect up on somebody as long as they wear what gives it, and takes it off with it: but never one that's not ours.
 * @param {Entity} e @param {string} effect @param {number} level 0: none @returns {number} the level that's ours now
 */
function keep(e, effect, level) {
  const key = `${e.id}|${effect}`;
  const had = ours.get(key) ?? 0;
  if (!had && !level) return 0;
  try {
    const now = e.getEffect(effect);
    const mine = !!now && had > 0 && now.amplifier === had - 1 && now.duration <= LASTS;
    if (!level) {
      if (mine) e.removeEffect(effect);
      ours.delete(key);
      return 0;
    }
    if (now && !mine && (now.amplifier >= level || (now.amplifier === level - 1 && now.duration > RENEW))) {
      // (what they've drunk is as good)
      ours.delete(key);
      return 0;
    }
    if (!mine || had !== level || now.duration < RENEW) {
      if (mine && had > level) e.removeEffect(effect);
      e.addEffect(effect, LASTS, { amplifier: level - 1, showParticles: false });
      ours.set(key, level);
    }
    return level;
  } catch {
    return 0;
  }
}

/** Speed is for the feet: this is for swimming. @param {Entity} e @param {Wears} w @param {number} faster */
function swim(e, w, faster) {
  // (at the first look too: they may have left the world with the boots on, and come back without)
  if (faster === w.fast && w.looks > 1) return;
  w.fast = faster;
  try {
    const c = e.getComponent("minecraft:underwater_movement");
    if (!c) return;
    const near = (/** @type {number} */ v) => Math.abs(c.currentValue - v) < 1e-5;
    const want = c.defaultValue * (1 + faster);
    if (faster) {
      if (!near(want)) c.setCurrentValue(want);
    } else if (POWER.agile.some((a) => near(c.defaultValue * (1 + a.faster)))) c.resetToDefaultValue();
  } catch {
    /* it swims as it does */
  }
}

/** How much of a harm the Elite Protections still take off, after what Resistance has. @param {Wears} w @param {string} cause */
function spared(w, cause) {
  let left = 1;
  if (w.ward && !NO_HELP.has(cause)) left *= (1 - Math.min(MOST, POWER.ward * w.ward)) / (1 - 0.2 * w.held);
  const kind = HARM[cause];
  if (kind) left *= 1 - Math.min(MOST, POWER.special * w[kind]);
  return 1 - Math.min(1, left);
}

/** @param {Wears} w */
const warded = (w) => w.ward + w.fire + w.blast + w.shot > 0;
/** Notes how somebody is, for when they're hurt. @param {Entity} e @param {Wears} w */
function feel(e, w) {
  w.was = w.hp;
  try {
    w.hp = warded(w) ? e.getComponent("minecraft:health")?.currentValue : undefined;
  } catch {
    w.hp = undefined;
  }
}

/** Somebody who may wear such things was hurt. @param {Entity} e @param {number} damage what of it they weren't healed of already @param {EntityDamageSource} source */
export function onWearerHurt(e, damage, source) {
  const w = wears(e);
  if (!warded(w)) return;
  try {
    const hp = e.getComponent("minecraft:health");
    if (!hp || hp.currentValue <= 0) return;
    // (what the game says of a blow may be what it was before their armor took its share: what they've lost is sure. And
    // they may have been looked at between the blow and this)
    const before = w.hp !== undefined && w.hp <= hp.currentValue ? w.was : w.hp;
    const lost = before === undefined ? damage : Math.min(damage, before - hp.currentValue);
    const back = lost * spared(w, source.cause);
    if (back > 0) hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + back));
    w.hp = w.was = hp.currentValue;
    // (and they don't burn as long)
    if (source.cause === "fireTick" && U.chance(Math.min(MOST, POWER.special * w.fire) / 2)) e.extinguishFire(false);
  } catch {
    /* gone */
  }
}
// what isn't the game's fire goes by them too
Fires.setGuard((e) => (e.typeId === PLAYER || e.typeId === Bot.TYPE ? Math.min(MOST, POWER.special * wears(e).fire) : 0));

// ---------------------------------------------------------------- on lava
const LAVA = ["minecraft:lava", "minecraft:flowing_lava", Soul.BLOCK];
const isLava = (/** @type {string | undefined} */ id) => !!id && LAVA.includes(id);
/** How far down it reaches for lava under somebody who's about to land. */
const UNDER = 4;

/** @param {Dimension} dim @param {number} x @param {number} y @param {number} z */
function blockAt(dim, x, y, z) {
  try {
    return dim.getBlock({ x, y, z });
  } catch {
    return undefined;
  }
}

/** Lava sets about somebody's feet. @param {Player} p @param {Wears} w @param {number} level @param {number} tick */
function walkOnLava(p, w, level, tick) {
  if (p.isSneaking || p.isFlying || p.isGliding || p.getGameMode() === "Spectator") return;
  const dim = p.dimension;
  const l = p.location;
  const [x, z] = [Math.floor(l.x), Math.floor(l.z)];
  const feet = Math.floor(l.y + 0.2);
  let y = feet - 1;
  const sunk = isLava(blockAt(dim, x, Math.floor(l.y + 0.05), z)?.typeId);
  if (sunk) {
    // they've come down in it before it set: it does now, and they're on top of it
    y = Math.floor(l.y + 0.05);
    if (!blockAt(dim, x, y + 1, z)?.isAir) return;
  } else if (!p.isOnGround) {
    let b = blockAt(dim, x, y, z);
    for (let k = 1; k < UNDER && b?.isAir; k++) b = blockAt(dim, x, --y, z);
    if (!isLava(b?.typeId)) return;
  }
  const here = `${x},${y},${z}`;
  if (here === w.set && tick < w.until) return;
  w.set = here;
  w.until = tick + 10;
  if (!sunk && p.isOnGround && blockAt(dim, x, y, z)?.typeId === "minecraft:magma") cool(p);
  if (p.getComponent("minecraft:riding")) return;
  const r = POWER.lava_walker[level - 1].reach;
  try {
    const box = new BlockVolume({ x: x - r, y, z: z - r }, { x: x + r, y, z: z + r });
    if (!dim.containsBlock(box, { includeTypes: LAVA }, true)) return;
  } catch {
    return;
  }
  let set = 0;
  for (let i = -r; i <= r; i++) {
    for (let k = -r; k <= r; k++) {
      if (Math.hypot(x + i + 0.5 - l.x, z + k + 0.5 - l.z) > r + 0.3) continue;
      const b = blockAt(dim, x + i, y, z + k);
      if (!b || !isLava(b.typeId) || !blockAt(dim, x + i, y + 1, z + k)?.isAir) continue;
      try {
        b.setType(b.typeId === Soul.BLOCK ? "minecraft:crying_obsidian" : "minecraft:obsidian");
        if (set++ % 5 === 0) U.particle(dim, "zt:lava_sets", { x: x + i + 0.5, y: y + 1.05, z: z + k + 0.5 });
      } catch {
        /* not loaded */
      }
    }
  }
  if (sunk) {
    try {
      p.teleport({ x: l.x, y: y + 1.02, z: l.z });
      p.extinguishFire(true);
    } catch {
      /* ignore */
    }
  }
  if (set && tick >= w.fizz) {
    w.fizz = tick + 7;
    U.sound(dim, "random.fizz", { x: l.x, y: y + 1, z: l.z }, 0.35, U.rand(1.1, 1.5));
  }
}
/** Hot blocks don't burn their feet either. @param {Player} p */
function cool(p) {
  try {
    if ((p.getEffect("fire_resistance")?.duration ?? 0) < 12) p.addEffect("fire_resistance", 30, { amplifier: 0, showParticles: false });
  } catch {
    /* ignore */
  }
}

// =============================================================================
// Each tick
// =============================================================================
/** @param {number} tick */
export function powersTick(tick) {
  leapTick(tick);
  Stun.stunTick(tick);
  const players = world.getAllPlayers();
  players.forEach((p, i) => {
    if (!U.isValid(p)) return;
    const w = wears(p);
    if ((tick + i * 3) % EACH === 0) look(p, w);
    if (w.boots.lava_walker) walkOnLava(p, w, w.boots.lava_walker, tick);
    feel(p, w);
  });
  for (const { entity } of Bot.live()) {
    const w = wears(entity);
    if (tick % EACH === 4) look(entity, w);
    feel(entity, w);
  }
  if (tick % 1200 === 600) tidy(new Set([...players.map((p) => p.id), ...Bot.live().map((b) => b.entity.id)]), tick);
}
/** Forgets whoever's gone. @param {Set<string>} here @param {number} tick */
function tidy(here, tick) {
  for (const id of wearing.keys()) if (!here.has(id)) forget(id);
  for (const [id, at] of rested) if (tick > at) rested.delete(id);
}

/** @param {string} id */
export function forget(id) {
  wearing.delete(id);
  loosed.delete(id);
  rested.delete(id);
  Stun.release(id);
  for (const effect of ["speed", "resistance"]) ours.delete(`${id}|${effect}`);
}
