// What a Player sees and hears.
// Sight: things within ~60 degrees of where its head points it sees clearly (if no block is in
// the way); out to ~110 degrees, its peripheral vision, it only notices what moves; behind it,
// nothing. How far it sees depends on the light: all the way by day, much less at night, and
// only a few blocks in a dark cave (the Nether and the End glow a little).
// Hearing: footsteps (not sneaking players'), the groans and rattles of mobs near it, fights,
// blocks breaking, explosions, doors and chests, from out of sight too; it turns to look. Hit or
// shot at, it looks where that came from. And it remembers: a skeleton it saw behind that tree a
// moment ago is still on its mind, and it keeps an eye on it.
import { BlockVolume, system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as U from "./util.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const mc = (list) => list.split(" ").map((x) => (x.includes(":") ? x : "minecraft:" + x));
/** Mobs that go for a player on sight. (Any other mob of the game's monster family counts as one too: see kindOf.) */
export const HOSTILE = new Set(mc("zombie husk drowned skeleton stray bogged spider cave_spider creeper witch slime magma_cube blaze " +
  "ghast wither_skeleton piglin_brute hoglin zoglin phantom vindicator pillager evocation_illager evoker vex endermite silverfish guardian shulker " +
  "zombie_villager zombie_villager_v2 breeze creaking parched ender_dragon zt:zombie_minion zt:skeleton_minion zt:creeper_minion " +
  "zt:spider_minion zt:silverfish_minion zt:necromancer_minion zt:shroom_zombie zt:shroom_skeleton zt:radiation_zombie zt:radioactive_skeleton " +
  "zt:radioactive_creeper zt:armored_zombie zt:armored_skeleton zt:dread_zombie zt:dread_skeleton zt:dread_knight zt:necromancer " +
  "zt:lava_serpent zt:soul_lava_serpent zt:mini_shard zt:soul_mini_shard zt:trite zt:grell zt:grigori"));
/** What blows up when it's close. */
export const CREEPERS = new Set(mc("creeper zt:radioactive_creeper zt:creeper_minion"));
/** Neutral until provoked (an enderman you look at, a piglin when you wear no gold, a golem). */
export const NEUTRAL = new Set(mc("enderman zombie_pigman zombified_piglin piglin wolf iron_golem bee polar_bear llama panda goat dolphin " +
  "zt:shroomy_crab zt:iron_golem_minion zt:ultima_iron_golem"));
/** Too much for anyone alone, and how far off to stay: run. */
export const FEAR = new Map(/** @type {Array<[string, number]>} */ ([
  ...mc("warden wither ravager elder_guardian zt:figure zt:seek zt:rush zt:ambush").map((id) => [id, 24]),
  ...mc("zt:crabulon zt:dread_lich").map((id) => [id, 30]),
  ...mc("zt:magmatizm").map((id) => [id, 36]),
  // (an Astaroth's stars fly 42 blocks)
  ...mc("zt:soul_magmatizm zt:astaroth").map((id) => [id, 42]),
  ...mc("zt:zombie_titan zt:skeleton_titan zt:creeper_titan zt:spider_titan zt:omegafish zt:necromancer_titan zt:osmatron zt:asmodeus").map((id) => [id, 56]),
]));
export const DREAD = new Set(FEAR.keys());
export const FOOD_ANIMALS = new Set(mc("cow pig sheep chicken mooshroom rabbit"));
/** Things about that are nobody: not worth a look. */
const THINGS = mc("item xp_orb arrow snowball egg ender_pearl thrown_trident fireball small_fireball dragon_fireball wither_skull " +
  "wither_skull_dangerous lightning_bolt area_effect_cloud fishing_hook painting armor_stand leash_knot falling_block tnt minecart " +
  "hopper_minecart tnt_minecart chest_minecart command_block_minecart boat chest_boat splash_potion lingering_potion xp_bottle " +
  "eye_of_ender_signal ender_crystal shulker_bullet llama_spit evocation_fang wind_charge_projectile breeze_wind_charge_projectile " +
  "fireworks_rocket ominous_item_spawner");
const NOBODY = new Set([...THINGS, ...mc("zt:soul_obelisk zt:titan_orb zt:iron_fist zt:iron_lump zt:grave_hand zt:soul_beam")]);
/** typeId -> what it is to a Player: "thing", "hostile", "dread", "neutral", "person" or "other" */
const KINDS = new Map();
/** The Lava Serpent, and its like in soul lava. */
export const SERPENTS = new Set(["zt:lava_serpent", "zt:soul_lava_serpent"]);
/** Is this a Lava Serpent that's out of the lava: a statue? @param {Entity} e */
function statue(e) {
  try {
    return e.matches({ families: ["stone"] });
  } catch {
    return false;
  }
}
/** Or one that's rearing up out of the lava, hissing or breathing fire? @param {Entity} e */
const rearing = (e) => U.doing(e) > 0;
/**
 * What a mob is to a Player. Mobs it has no name for (another pack's, a newer version's) go by
 * their family: a monster is hostile; props and shots are things.
 * @param {Entity} e @param {string} [id]
 */
export function kindOf(e, id = e.typeId) {
  if (SERPENTS.has(id) && statue(e)) return "other";
  let k = KINDS.get(id);
  if (k) return k;
  const has = (family) => {
    try {
      return e.matches({ families: [family] });
    } catch {
      return false;
    }
  };
  if (NOBODY.has(id)) k = "thing";
  else if (id === "minecraft:player" || id === "zt:player") k = "person";
  else if (DREAD.has(id)) k = "dread";
  else if (HOSTILE.has(id)) k = "hostile";
  else if (NEUTRAL.has(id)) k = "neutral";
  else if (has("inanimate") || has("projectile")) k = "thing";
  else if (has("monster")) k = "hostile";
  else k = "other";
  KINDS.set(id, k);
  return k;
}
/** Does it go for a player on sight? @param {Entity} e */
export function hostile(e) {
  const k = kindOf(e);
  return k === "hostile" || k === "dread";
}
const LIGHTS = ["minecraft:torch", "minecraft:lantern", "minecraft:glowstone", "minecraft:lava", "minecraft:fire", "minecraft:sea_lantern",
  "minecraft:shroomlight", "minecraft:lit_pumpkin", "minecraft:campfire", "minecraft:soul_torch", "minecraft:soul_lantern",
  "minecraft:redstone_lamp", "minecraft:lit_redstone_lamp", "minecraft:end_rod", "minecraft:jack_o_lantern"];

/** @param {Entity} e */
function headOf(e) {
  try {
    return e.getHeadLocation();
  } catch {
    return e.location;
  }
}
/** @param {Entity} e */
export function isMoving(e) {
  try {
    const v = e.getVelocity();
    return Math.hypot(v.x, v.z) > 0.03 || Math.abs(v.y) > 0.2;
  } catch {
    return false;
  }
}
/** Is the way between two points clear of blocks? @param {any} dim @param {Vector3} a @param {Vector3} b */
export function clearSight(dim, a, b) {
  const d = B.dist(a, b);
  if (d < 1) return true;
  try {
    const hit = dim.getBlockFromRay(a, { x: (b.x - a.x) / d, y: (b.y - a.y) / d, z: (b.z - a.z) / d },
      { maxDistance: d - 0.6, includeLiquidBlocks: false, includePassableBlocks: false });
    return !hit;
  } catch {
    return true;
  }
}

/** How far it can see right now. @param {any} bot @param {number} now */
export function sightRange(bot, now) {
  if (bot.sight && now - bot.sight.at < 40) return bot.sight.range;
  const e = bot.entity;
  const dim = e.dimension;
  const eyeP = B.eye(bot);
  let range = 48;
  let lit = false;
  try {
    const lights = dim.getBlocks(new BlockVolume({ x: Math.floor(eyeP.x) - 7, y: Math.floor(eyeP.y) - 4, z: Math.floor(eyeP.z) - 7 },
      { x: Math.floor(eyeP.x) + 7, y: Math.floor(eyeP.y) + 4, z: Math.floor(eyeP.z) + 7 }), { includeTypes: LIGHTS }, true);
    lit = lights.getBlockLocationIterator().next().done === false;
  } catch {
    lit = false;
  }
  const heldLight = /torch|lantern/.test(bot.heldId ?? "");
  if (dim.id === "minecraft:overworld") {
    const covered = B.roofed(dim, eyeP);
    // (the last place it stood in the open: its way out of a mine or a cave)
    if (!covered && bot.onGround) bot.lastOpen = { dim: dim.id, pos: B.feet(bot) };
    bot.covered = covered;
    const time = world.getTimeOfDay();
    const night = time > 13000 && time < 23000;
    if (covered) range = lit || heldLight ? 24 : 10;
    else if (night) range = lit || heldLight ? 32 : 20;
  } else if (dim.id === "minecraft:nether") range = 32;
  else range = 40;
  if (bot.entity.getEffect?.("night_vision")) range = 48;
  bot.sight = { at: now, range };
  return range;
}

/**
 * Look around: what it can see from here, and what it hears: footsteps, a zombie's groan behind
 * it. What it saw a moment ago and doesn't see now it looks for where it was.
 * @param {any} bot @param {number} now
 */
export function senseTick(bot, now) {
  const e = bot.entity;
  const dim = e.dimension;
  const eyeP = B.eye(bot);
  const dir = B.viewDir(bot);
  const range = sightRange(bot, now);
  let found;
  try {
    found = dim.getEntities({ location: eyeP, maxDistance: 48, excludeTypes: ["minecraft:item", "minecraft:xp_orb", "minecraft:arrow"] });
  } catch {
    return;
  }
  /** @type {Array<{t: Entity, id: string, kind: string, d: number}>} */
  const near = [];
  for (const t of found) {
    if (!t.isValid || t.id === e.id) continue;
    const id = t.typeId;
    const kind = kindOf(t, id);
    if (kind === "thing") continue;
    near.push({ t, id, kind, d: B.dist(t.location, eyeP) });
  }
  near.sort((a, b) => a.d - b.d);
  let checked = 0;
  for (const { t, id, kind, d: far } of near) {
    if (checked >= 16) break;
    const head = headOf(t);
    const d = B.dist(eyeP, head);
    const cos = d ? (dir.x * (head.x - eyeP.x) + dir.y * (head.y - eyeP.y) + dir.z * (head.z - eyeP.z)) / d : 1;
    const foe = kind === "hostile" || kind === "dread" || (kind === "neutral" && bot.angry.has(t.id));
    let seen = false;
    if (d <= 2.2) seen = true;                                   // close enough to feel
    else if (CREEPERS.has(id) && B.dist(t.location, e.location) <= 4.5) {
      // close enough to light its fuse: it hears the hiss, wherever it's looking
      seen = true;
      hear(bot, t.location, "hiss", t, now);
    } else if (SERPENTS.has(id) && far <= 32 && kind === "hostile" && rearing(t)) {
      // (nor is there any missing one of those)
      seen = (checked++, clearSight(dim, eyeP, { ...head, y: head.y + 2 }));
      if (seen) hear(bot, head, "hiss", t, now);
    } else if (cos >= 0.5 && d <= range) seen = (checked++, clearSight(dim, eyeP, head));
    else if (cos >= -0.35 && d <= Math.min(24, range) && isMoving(t)) {
      seen = (checked++, clearSight(dim, eyeP, head));
      // something moved at the edge of its eye: it turns to look
      if (seen && !bot.busyLook) B.lookAt(bot, head, 20, 1);
    }
    if (seen) {
      remember(bot, t, d, now, kind);
      continue;
    }
    // out of its sight. A foe near it makes itself heard (a zombie's groan, bones, a blaze's
    // breath): once every few seconds, more often the nearer it is; and one it saw a moment ago
    // it keeps an eye on. (And a titan's steps, or a boss's roar, carry a long way)
    if (foe && far <= (kind === "dread" ? 40 : 16)) {
      const known = bot.seen.get(t.id);
      const mind = known && now - known.at < 400;
      if (Math.random() < (mind ? 0.35 : far < 7 || kind === "dread" ? 0.2 : 0.07)) {
        checked++;
        if (clearSight(dim, eyeP, head)) {
          hear(bot, head, "mob", t, now);
          remember(bot, t, d, now, kind);
          continue;
        }
      }
    }
    if (far <= 12 && !bot.seen.has(t.id) && isMoving(t) && !sneaking(t)) hear(bot, t.location, "footsteps", t, now);
  }
  for (const [id, s] of bot.seen) {
    if (now - s.at > 600 || !s.entity.isValid) bot.seen.delete(id);
  }
}

/** @param {Entity} t */
function sneaking(t) {
  try {
    return !!t.isSneaking;
  } catch {
    return false;
  }
}

/** @param {any} bot @param {Entity} t @param {number} d @param {number} now @param {string} [kind] */
function remember(bot, t, d, now, kind = kindOf(t)) {
  const old = bot.seen.get(t.id);
  bot.seen.set(t.id, { entity: t, typeId: t.typeId, kind, pos: { ...t.location }, dist: d, at: now, first: old ? old.first : now });
  if (!old) bot.events.push({ kind: "saw", entity: t, typeId: t.typeId, at: now });
}
/**
 * It has been hit, or shot at (its shield took it): it looks where that came from and knows who
 * did it.
 * @param {any} bot @param {Entity} by @param {number} now
 */
export function feel(bot, by, now) {
  try {
    if (!by?.isValid || by.dimension.id !== bot.entity.dimension.id) return;
    const head = headOf(by);
    remember(bot, by, B.dist(head, B.eye(bot)), now);
    B.lookAt(bot, head, 20, 3);
  } catch {
    /* gone */
  }
}

/**
 * It hears something at a spot: footsteps, a fight, a block breaking, an explosion, a door.
 * It turns to look (if nothing more pressing holds its eyes) and remembers it.
 * @param {any} bot @param {Vector3} pos @param {string} kind @param {Entity | undefined} source @param {number} now
 */
export function hear(bot, pos, kind, source, now) {
  bot.heard.push({ pos: { ...pos }, kind, source, at: now });
  if (bot.heard.length > 20) bot.heard.shift();
  const loud = kind === "explosion" || kind === "hurt" || kind === "hiss" || kind === "mob";
  if (bot.busyLook && !loud) return;
  if (Math.random() < (loud ? 1 : 0.35)) B.lookAt(bot, { x: pos.x, y: pos.y + (kind === "mob" ? 0 : 1.4), z: pos.z }, loud ? 30 : 20, loud ? 2 : 1);
}

/** How far each kind of sound carries. */
export const HEARING = { footsteps: 12, hurt: 16, break: 16, place: 12, explosion: 64, door: 12, chest: 12, chat: 32, hiss: 16 };

/** A sound somewhere: every Player in earshot hears it. @param {Iterable<any>} bots @param {any} dim @param {Vector3} pos @param {string} kind @param {Entity} [source] */
export function soundAt(bots, dim, pos, kind, source) {
  const now = system.currentTick;
  const r = HEARING[kind] ?? 12;
  for (const bot of bots) {
    try {
      if (bot.entity.dimension.id !== dim.id || bot.entity.id === source?.id) continue;
      if (B.dist(bot.entity.location, pos) <= r) hear(bot, pos, kind, source, now);
    } catch {
      /* gone */
    }
  }
}

/** Seen recently and still about, nearest first. @param {any} bot @param {(s: any) => boolean} test @param {number} [within] */
export function seenWhere(bot, test, within = 100) {
  const now = system.currentTick;
  const out = [];
  for (const s of bot.seen.values()) {
    if (now - s.at > within || !s.entity.isValid) continue;
    if (test(s)) out.push(s);
  }
  const here = bot.entity.location;
  out.sort((a, b) => B.dist(a.entity.location, here) - B.dist(b.entity.location, here));
  return out;
}

/** Is it a danger to this Player right now? @param {any} bot @param {any} s something it has seen */
export function isThreat(bot, s) {
  const id = s.typeId;
  const kind = s.kind ?? kindOf(s.entity, id);
  if (kind === "dread") return true;
  if (kind === "hostile") return id !== "minecraft:ender_dragon" || bot.entity.dimension.id === "minecraft:the_end";
  if (id === "minecraft:piglin") return !bot.wearsGold;
  if (kind === "neutral" || kind === "person") return bot.angry.has(s.entity.id);
  return false;
}
/** How far it stays from something it can't fight (0: it can). @param {any} bot @param {any} s something it has seen */
export function fearOf(bot, s) {
  // (a golem titan is a friend until it's hit)
  if (s.typeId === "zt:ultima_iron_golem") return bot.angry.has(s.entity.id) ? 56 : 0;
  return FEAR.get(s.typeId) ?? 0;
}
