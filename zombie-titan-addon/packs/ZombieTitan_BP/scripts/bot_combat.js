// How a Player fights, as a good Bedrock player does. It takes on everything about it at once: it
// picks whom to hit next (a creeper close by first), stays just out of a zombie's reach and just
// within its own, hits as fast as a blow can land (Bedrock has no attack cooldown, but a mob can
// only be hurt twice a second) and follows up as the mob is knocked back, or steps back when
// several press it, jumps for critical hits, runs zigzag at a skeleton so its arrows go by,
// raises its shield against shots, blasts and heavy blows, hits a creeper and is gone before it
// goes off, shoots its bow at what it can't reach (and leads a moving target; without one, a
// slingshot), eats a Ghost Pepper before a fight that's worth it, pillars up out of
// the reach of a crowd and hits it from up there, keeps back from the lava when there's a Lava
// Serpent in it, and runs when a fight goes badly.
import { system } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as D from "./bot_data.js";
import * as Inv from "./bot_inv.js";
import * as P from "./bot_path.js";
import * as Bullets from "./bullets.js";
import * as Sense from "./bot_senses.js";
import * as S from "./bot_skills.js";
import * as Enchants from "./enchants.js";
import { fireproof } from "./fires.js";
import * as Pepper from "./pepper.js";
import * as Sling from "./slingshot.js";
import { stuck } from "./stuck.js";
import { tooGreat } from "./stun.js";
import * as U from "./util.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

/** A player's reach for hitting, in blocks. */
export const REACH = 3;
/** Mobs that fight from a distance (a shield is worth raising). */
export const RANGED = new Set(["minecraft:skeleton", "minecraft:stray", "minecraft:bogged", "minecraft:pillager", "minecraft:blaze",
  "minecraft:ghast", "minecraft:witch", "minecraft:breeze", "minecraft:shulker", "minecraft:parched", "minecraft:evocation_illager",
  "zt:skeleton_minion", "zt:shroom_skeleton", "zt:radioactive_skeleton", "zt:armored_skeleton", "zt:dread_skeleton",
  "zt:necromancer", "zt:necromancer_minion", "zt:lava_serpent", "zt:soul_lava_serpent", "zt:grell"]);
/** Mobs a sword can't reach: bow work. */
export const FLYING = new Set(["minecraft:ghast", "minecraft:phantom", "minecraft:ender_dragon", "minecraft:ender_crystal", "zt:grigori"]);
const UNDEAD = /zombie|husk|drowned|skeleton|stray|wither|phantom|zoglin|bogged|zombified/;
const ARTHROPOD = /spider|silverfish|endermite|bee$/;
/** half width, height */
const SIZE = {
  "minecraft:spider": [0.7, 0.9], "minecraft:cave_spider": [0.35, 0.5], "minecraft:enderman": [0.3, 2.9], "minecraft:ghast": [2, 4],
  "minecraft:ender_dragon": [4, 4], "minecraft:slime": [1, 2], "minecraft:magma_cube": [1, 2], "minecraft:chicken": [0.2, 0.7],
  "minecraft:pig": [0.45, 0.9], "minecraft:cow": [0.45, 1.3], "minecraft:sheep": [0.45, 1.3], "minecraft:ender_crystal": [1, 2],
  "minecraft:hoglin": [0.7, 1.4], "minecraft:silverfish": [0.2, 0.3], "minecraft:endermite": [0.2, 0.3], "minecraft:wolf": [0.3, 0.8],
  "minecraft:rabbit": [0.2, 0.5], "minecraft:creeper": [0.3, 1.7], "zt:radioactive_creeper": [0.3, 1.7], "minecraft:iron_golem": [0.7, 2.9], "minecraft:ravager": [1, 2.2],
  "minecraft:phantom": [0.45, 0.5], "minecraft:vex": [0.2, 0.8], "minecraft:guardian": [0.42, 0.85], "minecraft:zoglin": [0.7, 1.4], "minecraft:blaze": [0.25, 1.8],
  "zt:dread_knight": [0.42, 2.5], "zt:necromancer": [0.35, 2.3], "zt:dread_lich": [0.45, 3.2], "zt:crabulon": [4.5, 6], "zt:shroomy_crab": [0.4, 0.55],
  "zt:spider_minion": [0.7, 0.9], "zt:silverfish_minion": [0.3, 0.4], "zt:iron_golem_minion": [0.7, 2.9],
  "zt:lava_serpent": [2.2, 3.1], "zt:soul_lava_serpent": [2.5, 3.5], "zt:mini_shard": [0.45, 1.5], "zt:soul_mini_shard": [0.5, 1.7],
  "zt:trite": [0.65, 0.8], "zt:astaroth": [1.2, 3.4], "zt:grell": [0.6, 2], "zt:grigori": [0.45, 0.8],
};
/** How high up to aim at it, where that isn't its middle (a Lava Serpent's is under the lava). */
const MARK = { "zt:lava_serpent": 2.5, "zt:soul_lava_serpent": 2.8 };
/** How hard a mob hits (3 if it isn't here). */
const BLOW = {
  "minecraft:spider": 2, "minecraft:silverfish": 1, "minecraft:enderman": 7, "minecraft:vindicator": 8, "minecraft:piglin_brute": 7, "minecraft:hoglin": 6,
  "minecraft:zoglin": 6, "minecraft:wither_skeleton": 6, "minecraft:iron_golem": 14, "minecraft:phantom": 6, "minecraft:blaze": 5, "minecraft:magma_cube": 4,
  "minecraft:zombie_pigman": 5, "minecraft:zombified_piglin": 5, "minecraft:piglin": 5,
  "zt:dread_knight": 11, "zt:zombie_minion": 5, "zt:dread_zombie": 4, "zt:radiation_zombie": 4, "zt:shroom_zombie": 4, "zt:iron_golem_minion": 12, "zt:necromancer": 6,
  "zt:lava_serpent": 8, "zt:soul_lava_serpent": 16, "zt:mini_shard": 4, "zt:soul_mini_shard": 9,
  "zt:trite": 7, "zt:grell": 8, "zt:grigori": 6,
};
/** Experience a player gets for a kill. */
export function killXp(typeId) {
  if (/ender_dragon/.test(typeId)) return 500;
  if (Sense.SERPENTS.has(typeId)) return typeId === "zt:lava_serpent" ? 15 : 30;
  if (/blaze|elder_guardian|guardian|evoker/.test(typeId)) return 10;
  if (/cow|pig|sheep|chicken|rabbit|mooshroom|horse|llama|goat|frog|turtle/.test(typeId)) return 1 + Math.floor(Math.random() * 3);
  if (/villager|iron_golem|snow_golem|bat|squid|fish|cod|salmon/.test(typeId)) return 0;
  return 5;
}

/** @param {Entity} t */
export function alive(t) {
  try {
    if (!t?.isValid) return false;
    const h = t.getComponent("minecraft:health");
    return !h || h.currentValue > 0;
  } catch {
    return false;
  }
}
/** A mob's health (20 if it can't be told). @param {Entity} t */
export function hpOf(t) {
  try {
    return t.getComponent("minecraft:health")?.currentValue ?? 20;
  } catch {
    return 20;
  }
}
/** The point of a mob's body nearest to a spot. @param {Entity} t @param {Vector3} from */
export function nearestPoint(t, from) {
  const [w, h] = SIZE[t.typeId] ?? [0.3, 1.8];
  const l = t.location;
  return {
    x: Math.max(l.x - w, Math.min(l.x + w, from.x)),
    y: Math.max(l.y, Math.min(l.y + h, from.y)),
    z: Math.max(l.z - w, Math.min(l.z + w, from.z)),
  };
}
/** Can it hit t from where it stands? @param {any} bot @param {Entity} t */
export function inReach(bot, t) {
  const e = B.eye(bot);
  return B.dist(e, nearestPoint(t, e)) <= REACH;
}
/** @param {Entity} t */
function centre(t) {
  const [, h] = SIZE[t.typeId] ?? [0.3, 1.8];
  return { x: t.location.x, y: t.location.y + (MARK[t.typeId] ?? h * 0.6), z: t.location.z };
}

/** Its strength and weakness effects. @param {any} bot */
function effectBonus(bot) {
  let b = 0;
  try {
    const s = bot.entity.getEffect("strength");
    if (s) b += 3 * (s.amplifier + 1);
    const w = bot.entity.getEffect("weakness");
    if (w) b -= 4;
  } catch {
    /* ignore */
  }
  return b;
}

/**
 * One blow, if one can land now: the damage of what it holds (sharpness, smite, bane, crits,
 * strength), knockback, fire aspect, and the weapon wears. True if it hurt.
 * @param {any} bot @param {Entity} t @param {number} now
 */
export function hit(bot, t, now) {
  if (now - (bot.lastHit ?? -99) < (bot.hitGap ?? 10)) return false;
  if (!inReach(bot, t) || B.shunned(bot, t.location)) return false;
  bot.lastHit = now;
  // (what's been hurt can't be hurt again for half a second)
  bot.hitGap = 10 + Math.floor(Math.random() * 2);
  if (bot.use === 3) B.setUse(bot, 0);
  B.lookAt(bot, centre(t), 8, 5);
  B.swing(bot);
  const held = Inv.held(bot);
  const info = D.toolInfo(held?.typeId);
  let dmg = info.damage + Inv.enchantLevel(held, "sharpness") * 1.25 + effectBonus(bot);
  if (UNDEAD.test(t.typeId)) dmg += Inv.enchantLevel(held, "smite") * 2.5;
  if (ARTHROPOD.test(t.typeId)) dmg += Inv.enchantLevel(held, "bane_of_arthropods") * 2.5;
  let vy = 0;
  try {
    vy = bot.entity.getVelocity().y;
  } catch {
    vy = 0;
  }
  const crit = !bot.onGround && !bot.inWater && vy < -0.05;
  if (crit) dmg *= 1.5;
  dmg = Math.max(0.5, dmg);
  if (sparring(bot, t.id)) dmg = Math.min(dmg, 4);
  // (it never kills a person: it leaves them two hearts, to get away on)
  const person = t.typeId === "minecraft:player";
  if (person) {
    const left = hpOf(t) - 4;
    if (left < 1) return false;
    dmg = Math.min(dmg, 10, left);
  }
  let ok = false;
  try {
    ok = t.applyDamage(dmg, { cause: /** @type {any} */ ("entityAttack"), damagingEntity: bot.entity });
  } catch {
    ok = false;
  }
  const dim = bot.entity.dimension;
  try {
    dim.playSound(ok ? "game.player.attack.strong" : "game.player.attack.nodamage", t.location, { volume: 0.7, pitch: 0.9 + Math.random() * 0.2 });
  } catch {
    /* ignore */
  }
  if (!ok) {
    // someone else has just hit it: again in a moment
    bot.hitGap = 3;
    return false;
  }
  const l = bot.entity.location;
  const dx = t.location.x - l.x;
  const dz = t.location.z - l.z;
  const d = Math.hypot(dx, dz) || 1;
  const kb = 0.4 + Inv.enchantLevel(held, "knockback") * 0.5 + (bot.move?.speed === "sprint" ? 0.3 : 0);
  try {
    if (t.typeId !== "minecraft:ender_dragon" && t.typeId !== "minecraft:ender_crystal") t.applyKnockback({ x: (dx / d) * kb, z: (dz / d) * kb }, 0.32);
  } catch {
    /* some things can't be pushed */
  }
  const fire = Inv.enchantLevel(held, "fire_aspect");
  if (fire && !person && !sparring(bot, t.id)) {
    try {
      t.setOnFire(4 * fire, true);
    } catch {
      /* ignore */
    }
  }
  if (crit) {
    try {
      dim.spawnParticle("minecraft:critical_hit_emitter", centre(t));
    } catch {
      /* ignore */
    }
  }
  bot.exhaust += 0.1;
  if (held && info.type !== "hand") {
    const w = Inv.wearHeld(bot, info.type === "sword" ? 1 : 2);
    if (w === "broke") S.onToolBroke(bot, held.typeId);
  }
  return true;
}

// ---------------------------------------------------------------- the bow
/**
 * Where to point to hit `to` with an arrow at `speed` blocks a tick: the pitch (degrees, up is
 * negative as for heads) that drops the arrow onto it, allowing for gravity and drag.
 * @param {Vector3} from @param {Vector3} to @param {number} speed @param {number} [falls] how much faster it falls each tick
 */
export function aim(from, to, speed = 3, falls = 0.05) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dh = Math.hypot(dx, dz);
  const dy = to.y - from.y;
  const heightAt = (pitch) => {
    let vx = Math.cos(pitch) * speed;
    let vy = Math.sin(pitch) * speed;
    let x = 0;
    let y = 0;
    for (let t = 0; t < 200; t++) {
      x += vx;
      y += vy;
      if (x >= dh) return { y, t };
      vx *= 0.99;
      vy = vy * 0.99 - falls;
      if (vx < 0.05) break;
    }
    return { y: -1e9, t: 200 };
  };
  let lo = -Math.PI / 3;
  let hi = Math.PI / 3;
  for (let k = 0; k < 24; k++) {
    const m = (lo + hi) / 2;
    if (heightAt(m).y < dy) lo = m;
    else hi = m;
  }
  const pitch = (lo + hi) / 2;
  const r = heightAt(pitch);
  return { pitch, ticks: r.t, ok: r.y > -1e8 && Math.abs(r.y - dy) < 1.5 };
}

/** Things shot or thrown that a shield stops. */
const MISSILES = new Set(["minecraft:small_fireball", "minecraft:fireball", "minecraft:arrow", "minecraft:shulker_bullet", "minecraft:wither_skull",
  "minecraft:wither_skull_dangerous"]);
/**
 * Something shot or thrown coming straight at it and about to arrive (a blaze's fireball, an
 * arrow, a necromancer's orb): what a player sees coming and raises a shield against.
 * @param {any} bot @returns {Entity | undefined}
 */
export function incoming(bot) {
  const e = bot.entity;
  const eye = B.eye(bot);
  const mid = { x: eye.x, y: eye.y - 0.6, z: eye.z };
  let list;
  try {
    list = e.dimension.getEntities({ location: mid, maxDistance: 24 });
  } catch {
    return undefined;
  }
  for (const p of list) {
    if (!MISSILES.has(p.typeId)) continue;
    let v;
    try {
      if (p.getComponent("minecraft:projectile")?.owner?.id === e.id) continue;
      v = p.getVelocity();
    } catch {
      continue;
    }
    const sp2 = v.x * v.x + v.y * v.y + v.z * v.z;
    // (an arrow stuck in something isn't coming)
    if (sp2 < 0.01) continue;
    const r = { x: mid.x - p.location.x, y: mid.y - p.location.y, z: mid.z - p.location.z };
    // ticks until it passes nearest, and how near
    const t = (r.x * v.x + r.y * v.y + r.z * v.z) / sp2;
    if (t <= 0 || t > 30) continue;
    if (Math.hypot(r.x - v.x * t, r.y - v.y * t, r.z - v.z * t) < 1.6) return p;
  }
  return Bullets.coming(e.dimension, mid, e.id);
}

/** Who shot at it: whoever's shot it sees coming, or the nearest thing about that shoots and has a clear line to it. @param {any} bot */
export function whoShot(bot) {
  const p = incoming(bot);
  try {
    const owner = p && (Bullets.ownerOf(p) ?? p.getComponent("minecraft:projectile")?.owner);
    if (owner?.isValid) return owner;
  } catch {
    /* it's gone */
  }
  try {
    const eye = B.eye(bot);
    const near = bot.entity.dimension.getEntities({ location: eye, maxDistance: 30 }).filter((e) => RANGED.has(e.typeId) && alive(e));
    near.sort((a, b) => B.dist(a.location, eye) - B.dist(b.location, eye));
    return near.slice(0, 6).find((e) => Sense.clearSight(bot.entity.dimension, eye, e.getHeadLocation()));
  } catch {
    return undefined;
  }
}

/** Is anything that shoots or throws (a blaze, a skeleton) about and after it? @param {any} bot @param {number} r */
export function shootersNear(bot, r) {
  try {
    return bot.entity.dimension.getEntities({ location: bot.entity.location, maxDistance: r }).some((e) => RANGED.has(e.typeId) && alive(e));
  } catch {
    return false;
  }
}

/** A Lava Serpent it knows of that's about to breathe fire, or bring its tail down, and could reach it. @param {any} bot @returns {Entity | undefined} */
export function scorcher(bot) {
  const now = system.currentTick;
  for (const s of bot.seen.values()) {
    if (!Sense.SERPENTS.has(s.typeId) || now - s.at > 100 || !alive(s.entity)) continue;
    if (striking(s.entity) && B.flat(bot.entity.location, s.entity.location) < scorch(s.typeId)) return s.entity;
  }
  return undefined;
}
/** Out of a Lava Serpent's reach (or out from under its tail), till it's done. @param {any} bot @param {Entity} t */
export function* outOfReach(bot, t) {
  const side = Math.random() < 0.5 ? 1 : -1;
  const far = scorch(t.typeId);
  for (let i = 0; i < 80; i++) {
    const act = alive(t) ? striking(t) : 0;
    const d = act ? B.flat(bot.entity.location, t.location) : 0;
    if (!act || d >= far) break;
    if (i % 3 === 0 && !backAway(bot, t.location, leanFrom(act, d, side))) B.stop(bot);
    yield;
  }
  B.stop(bot);
  return true;
}

/** Whom it wouldn't shoot for anything: people (but for those it's fighting), villagers, golems and pets. @param {any} bot @param {Entity} v */
function spares(bot, v) {
  if (bot.angry.has(v.id) || sparring(bot, v.id)) return false;
  const kind = Sense.kindOf(v);
  if (kind === "person") return true;
  if (kind === "hostile" || kind === "dread" || kind === "thing") return false;
  if (/villager|trader|golem|allay/.test(v.typeId)) return true;
  try {
    return !!v.getComponent("minecraft:is_tamed") || !!v.getComponent("minecraft:tameable")?.tamedToPlayerId;
  } catch {
    return false;
  }
}
/** Does one of them stand between it and there? @param {any} bot @param {Entity} t whom it means to shoot @param {Vector3} eye @param {Vector3} to */
function inTheWay(bot, t, eye, to) {
  const len = B.dist(eye, to);
  if (len < 1) return false;
  const d = { x: (to.x - eye.x) / len, y: (to.y - eye.y) / len, z: (to.z - eye.z) / len };
  let near = [];
  try {
    near = bot.entity.dimension.getEntities({ location: { x: (eye.x + to.x) / 2, y: (eye.y + to.y) / 2, z: (eye.z + to.z) / 2 }, maxDistance: len / 2 + 1,
      excludeTypes: ["minecraft:item", "minecraft:xp_orb", "minecraft:arrow"] });
  } catch {
    return false;
  }
  return near.some((v) => {
    if (v.id === bot.entity.id || v.id === t.id) return false;
    const c = centre(v);
    const k = (c.x - eye.x) * d.x + (c.y - eye.y) * d.y + (c.z - eye.z) * d.z;
    // (half a block to spare on either side: they move, and no shot goes quite where it should)
    return k > 0 && k < len && Math.hypot(c.x - eye.x - d.x * k, c.z - eye.z - d.z * k) < 0.85 && Math.abs(c.y - eye.y - d.y * k) < 1.7 && spares(bot, v);
  });
}

/** Would an arrow at t get there (or what its slingshot shoots): nothing in its way, and nobody? @param {any} bot @param {Entity} t @param {Shooter} [gun] */
export function lineOfFire(bot, t, gun = BOW) {
  const eye = B.eye(bot);
  const to = centre(t);
  const len = B.dist(eye, to);
  const a = aim(eye, to, gun.speed, gun.falls);
  const drop = gun.falls / (2 * gun.speed * gun.speed);
  if (!a.ok) return false;
  const dim = bot.entity.dimension;
  const h = Math.hypot(to.x - eye.x, to.z - eye.z) || 1;
  let last = "";
  for (let d = 0.8; d < len - 0.6; d += 0.7) {
    // (the way an arrow goes: up a little, then down)
    const f = (d / len) * h;
    const p = { x: Math.floor(eye.x + ((to.x - eye.x) / h) * f), y: Math.floor(eye.y - 0.1 + Math.tan(a.pitch) * f - drop * f * f),
      z: Math.floor(eye.z + ((to.z - eye.z) / h) * f) };
    const k = `${p.x},${p.y},${p.z}`;
    if (k === last) continue;
    last = k;
    if (!D.isPassable(B.idAt(dim, p))) return false;
  }
  return !inTheWay(bot, t, eye, to);
}

/**
 * What it shoots with: how fast that flies (blocks a tick) and how much faster it falls each tick, how long it's drawn (ticks), and how
 * many it has; ammo: a slingshot's.
 * @typedef {{ item: string, speed: number, falls: number, draw: number, rounds: number, ammo?: Sling.Ammo }} Shooter
 */
/** @type {Shooter} */
const BOW = { item: "minecraft:bow", speed: 3, falls: 0.05, draw: 20, rounds: 0 };
/**
 * Its bow, if it has arrows; or else a slingshot, with what hits hardest of the ammo that gets so far. (Resin only holds them: that's for
 * whoever's coming at it on foot, and isn't stuck yet.)
 * @param {any} bot @param {number} [far] @param {Entity} [t] whom it means to shoot @returns {Shooter | undefined}
 */
export function shooter(bot, far = 0, t) {
  const rounds = Inv.count(bot, "minecraft:arrow");
  if (rounds && Inv.has(bot, "minecraft:bow")) return { ...BOW, rounds };
  if (!Inv.has(bot, Sling.ITEM)) return undefined;
  const has = Sling.AMMO.filter((a) => a.flat >= far && Inv.has(bot, a.item));
  const hold = t && /^(?:melee|boom)$/.test(styleOf(t.typeId)) && !stuck(t) && !tooGreat(t) ? has.find((a) => a.stick) : undefined;
  const ammo = hold ?? has.filter((a) => !a.stick).sort((a, b) => b.damage - a.damage)[0];
  return ammo && { item: Sling.ITEM, speed: ammo.speed, falls: ammo.falls, draw: Sling.CFG.draw, rounds: Inv.count(bot, ammo.item), ammo };
}
/** Has it something to shoot with (that gets so far)? @param {any} bot @param {number} [far] */
export function canShoot(bot, far = 0) {
  return !!shooter(bot, far);
}

/**
 * Draw the bow (or its slingshot), aim (leading a moving target) and let go. True if it shot. Wary, it
 * lets the draw go when it sees something coming at it (to get its shield up), or when `stop` says
 * so, and it never shoots when somebody has stepped in the way; with `dodge` (which side it's going) it steps to the side while it draws.
 * @param {any} bot @param {Entity} t @param {{draw?: number, wary?: boolean, dodge?: {side: number}, stop?: () => boolean}} [o]
 */
export function* shoot(bot, t, o = {}) {
  const gun = shooter(bot, B.dist(B.eye(bot), centre(t)), t);
  if (!gun || !Inv.hold(bot, gun.item)) return false;
  B.stop(bot);
  B.setUse(bot, 2);
  const draw = gun.ammo ? gun.draw : o.draw ?? gun.draw;
  for (let i = 0; i < draw; i++) {
    if (!alive(t) || (o.wary && incoming(bot)) || o.stop?.()) {
      B.setUse(bot, 0);
      return false;
    }
    B.lookAt(bot, centre(t), 6, 6);
    if (o.dodge && i % 5 === 0 && bot.onGround) {
      const l = bot.entity.location;
      const d = Math.max(0.5, B.flat(l, t.location));
      const x = (-(t.location.z - l.z) / d) * o.dodge.side;
      const z = ((t.location.x - l.x) / d) * o.dodge.side;
      const w = P.wayAhead(bot.entity.dimension, l, x, z, 1.2);
      if (w.d >= 1.2) B.moveTo(bot, { x: l.x + x * 1.2, y: w.y, z: l.z + z * 1.2 }, { speed: "slow", tol: 0.1, go: true });
      else {
        o.dodge.side = -o.dodge.side;
        B.stop(bot);
      }
    }
    yield;
  }
  // (its face turned away from something behind that one: it holds its shot)
  while (alive(t) && B.shunned(bot, t.location)) yield;
  B.setUse(bot, 0);
  B.stop(bot);
  const e = bot.entity;
  const eye = B.eye(bot);
  if (!alive(t) || inTheWay(bot, t, eye, centre(t))) return false;
  let target = centre(t);
  let v = { x: 0, y: 0, z: 0 };
  try {
    v = t.getVelocity();
  } catch {
    /* ignore */
  }
  let a = aim(eye, target, gun.speed, gun.falls);
  // lead it: where it will be when the arrow gets there
  for (let k = 0; k < 2; k++) {
    target = { x: centre(t).x + v.x * a.ticks, y: centre(t).y + (FLYING.has(t.typeId) ? v.y * a.ticks : 0), z: centre(t).z + v.z * a.ticks };
    a = aim(eye, target, gun.speed, gun.falls);
  }
  const yaw = Math.atan2(-(target.x - eye.x), target.z - eye.z);
  const dir = { x: -Math.sin(yaw) * Math.cos(a.pitch), y: Math.sin(a.pitch), z: Math.cos(yaw) * Math.cos(a.pitch) };
  const dim = e.dimension;
  const from = { x: eye.x + dir.x * 0.8, y: eye.y - 0.1 + dir.y * 0.8, z: eye.z + dir.z * 0.8 };
  if (gun.ammo) {
    Sling.loose(e, gun.ammo, from, U.norm({ x: dir.x + U.rand(-0.008, 0.008), y: dir.y + U.rand(-0.008, 0.008), z: dir.z + U.rand(-0.008, 0.008) }), Enchants.read(Inv.held(bot)));
    B.swing(bot);
    Inv.take(bot, gun.ammo.item, 1);
    if (Inv.wearHeld(bot, 1) === "broke") S.onToolBroke(bot, Sling.ITEM);
    return true;
  }
  try {
    const arrow = dim.spawnEntity("minecraft:arrow", from);
    const p = arrow.getComponent("minecraft:projectile");
    if (p) {
      p.owner = e;
      p.shoot({ x: dir.x * 3, y: dir.y * 3, z: dir.z * 3 }, { uncertainty: 0.6 });
    }
    dim.playSound("random.bow", eye, { volume: 0.8, pitch: 0.9 + Math.random() * 0.3 });
  } catch {
    return false;
  }
  B.swing(bot);
  if (!Inv.enchantLevel(Inv.held(bot), "infinity")) Inv.take(bot, "minecraft:arrow", 1);
  if (Inv.wearHeld(bot, 1) === "broke") S.onToolBroke(bot, "minecraft:bow");
  return true;
}

// ---------------------------------------------------------------- a fight
/** Is it having a friendly match with this one (or has it just had one)? @param {any} bot @param {string} id */
export const sparring = (bot, id) => bot.spar?.id === id && system.currentTick < bot.spar.until;
/** Hold its best weapon and get its shield on. @param {any} bot */
export function armUp(bot) {
  drawSword(bot);
  Inv.equipArmor(bot);
}
/** @param {any} bot */
function drawSword(bot) {
  let w = Inv.bestWeapon(bot);
  if (bot.spar?.until === Infinity) {
    // (nothing that'd hurt a friend much)
    const mild = Inv.idsOf(bot, (id) => D.toolInfo(id).damage > 1 && D.toolInfo(id).damage <= 6).sort((a, b) => D.toolInfo(b).damage - D.toolInfo(a).damage)[0];
    w = mild ?? w;
  }
  if (w) Inv.holdId(bot, w);
}
/** @param {any} bot */
function hasShield(bot) {
  return Inv.getEquip(bot, "Offhand")?.typeId === "minecraft:shield";
}

/** What a mob does in a fight: "boom" (a creeper), "fly", "shoot" or "melee". @param {string} id */
const styleOf = (id) => (Sense.CREEPERS.has(id) ? "boom" : FLYING.has(id) ? "fly" : RANGED.has(id) ? "shoot" : "melee");
const halfOf = (id) => SIZE[id]?.[0] ?? 0.3;
const blowOf = (id) => BLOW[id] ?? 3;

/** Is this a fight worth a Ghost Pepper: several of them, or one that hits hard or takes a while, and that burns? @param {any} bot @param {Entity} t @param {Foe[]} foes */
const peppery = (bot, t, foes) => Inv.has(bot, Pepper.ITEM) && !Pepper.spicy(bot.entity) && !bot.inWater && !fireproof(t) && !hot(bot, t.location) &&
  (foes.length > 1 || blowOf(t.typeId) >= 6 || hpOf(t) > 30);

/** Is there water there? @param {any} bot @param {Vector3} p */
const wet = (bot, p) => /water/.test(B.idAt(bot.entity.dimension, p));
/** Or lava (what's in it, or walks on it, there's no going after)? @param {any} bot @param {Vector3} p */
const hot = (bot, p) => /lava/.test(B.idAt(bot.entity.dimension, p));
/** How far a Lava Serpent's fire and its tail reach (a Soul Lava Serpent's bigger). @param {string} type */
const scorch = (type) => (type === "zt:soul_lava_serpent" ? 19 : 17);
/**
 * How far to the side of straight away from it to run: its tail comes down in a line, and right
 * before it there's no outrunning its fire, but it doesn't turn that fast.
 * @param {number} act what it's about to do @param {number} d how far off it is @param {number} side
 */
const leanFrom = (act, d, side) => (act === 2 ? 0.9 : act === 1 && d < 9 ? 1.1 : 0) * side;
/** What it's about to do: 1 breathe fire (it has reared up), 2 bring its tail down; or 0. @param {Entity} t */
function striking(t) {
  const act = U.doing(t);
  return act === 1 || act === 2 ? act : 0;
}
/**
 * Away from a spot, at a run, the straightest way there is (or leaning to one side of that, by so
 * many radians). False if there's none. @param {any} bot @param {Vector3} from @param {number} [lean]
 */
function backAway(bot, from, lean = 0) {
  const l = bot.entity.location;
  const a0 = Math.atan2(l.z - from.z, l.x - from.x) + lean;
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
    const a = a0 + turn;
    const w = P.wayAhead(bot.entity.dimension, l, Math.cos(a), Math.sin(a), 6, { drop: 3, wet: bot.inWater });
    if (w.d < 2) continue;
    B.moveTo(bot, { x: l.x + Math.cos(a) * w.d, y: w.y, z: l.z + Math.sin(a) * w.d }, { speed: bot.hunger > 6 ? "sprint" : "walk", go: true });
    return true;
  }
  return false;
}

/** @typedef {{e: Entity, id: string, how: string}} Foe */
/**
 * The foes about it that it knows of: what attacks on sight, and what it has a quarrel with (not
 * what's too much for it: that it runs from). Looked up a few times a second.
 * @param {any} bot @param {number} [r] @returns {Foe[]}
 */
export function foesNear(bot, r = 12) {
  const now = system.currentTick;
  const l = bot.entity.location;
  if (!bot.foes || now - bot.foes.at >= 4 || now < bot.foes.at || bot.foes.r < r) {
    /** @type {Foe[]} */
    const list = [];
    let found = [];
    try {
      found = bot.entity.dimension.getEntities({ location: l, maxDistance: r, excludeTypes: ["minecraft:item", "minecraft:xp_orb", "minecraft:arrow"] });
    } catch {
      /* not loaded */
    }
    for (const e of found) {
      const id = e.typeId;
      const kind = Sense.kindOf(e, id);
      if (kind === "thing" || kind === "other" || kind === "dread" || e.id === bot.entity.id) continue;
      if (kind !== "hostile" && !bot.angry.has(e.id) && !sparring(bot, e.id)) continue;
      if ((!bot.seen.has(e.id) && B.dist(e.location, l) > 4) || !alive(e)) continue;
      list.push({ e, id, how: styleOf(id) });
    }
    bot.foes = { at: now, r, list };
  }
  return bot.foes.list.filter((f) => f.e.isValid);
}
/**
 * Whom to go for: the nearest, a creeper that's close before anything, one a blow will finish
 * sooner; before those, what's at someone it guards (or going for a friend).
 * @param {any} bot @param {Entity | undefined} cur @param {Foe[]} foes
 */
function pickFoe(bot, cur, foes) {
  const now = system.currentTick;
  const l = bot.entity.location;
  const ward = bot.ward && now - bot.ward.at < 40 ? bot.ward.pos : undefined;
  const strike = Inv.heldDamage(bot);
  const pressed = foes.some((f) => f.how === "melee" && B.dist(f.e.location, l) < 4);
  let best;
  let score = Infinity;
  for (const f of foes) {
    if (!alive(f.e)) continue;
    const p = f.e.location;
    const d = B.dist(p, l);
    if ((bot.ignore?.get(f.e.id) ?? 0) > now && d > 3.5) continue;
    // (what it was asked to leave alone, unless that goes for it)
    if (bot.peace?.includes(f.id) && f.e.id !== cur?.id && f.e.id !== bot.lastAttacker?.id) continue;
    let s = d;
    if (f.how === "boom") s += d < 6 ? -5 : 2;
    else if (f.how !== "melee") s += pressed ? 4 : 0;
    if (Math.abs(p.y - l.y) > 3.5) s += 5;
    if (f.e.id === cur?.id) s -= 1.5;
    if (d > 2.5) {
      const off = ward ? B.dist(p, ward) : Infinity;
      if (off < 3.5 || f.e.id === bot.defend?.id) s -= 8;
      else if (off < 8) s -= 3;
      // (one that's in the water, and it isn't, can wait till it comes out; or on the lava)
      if (!bot.inWater && f.how !== "shoot" && f.how !== "fly" && (wet(bot, p) || hot(bot, p))) s += 8;
    }
    if (d < 6 && hpOf(f.e) <= strike) s -= 1.5;
    if (s < score) {
      score = s;
      best = f.e;
    }
  }
  return best;
}
/**
 * How bad it looks: about how much of the health it can spare a fight with all of these will cost
 * (1: all of it). What shoots costs the most, unless it has a shield.
 * @param {any} bot @param {Foe[]} foes
 */
export function outlook(bot, foes) {
  const mine = Math.max(1, D.toolInfo(Inv.bestWeapon(bot)).damage) / 11;
  const soak = 1 - Math.min(20, Inv.armorPoints(bot)) * 0.032;
  const shield = hasShield(bot);
  const l = bot.entity.location;
  let t = 0;
  let harm = 0;
  for (const f of [...foes].sort((a, b) => B.dist(a.e.location, l) - B.dist(b.e.location, l))) {
    if (f.how === "boom") {
      harm += 2 * soak;
      continue;
    }
    t += hpOf(f.e) / mine;
    harm += blowOf(f.id) * soak * (t / 20) * (f.how === "melee" ? 0.14 : shield ? 0.2 : 0.9);
  }
  return harm / Math.max(1, B.health(bot) - 4);
}
/**
 * Is it time to run? It's badly hurt, or it would be by the end of this (unless what's left of
 * them is all but dead, or there's no outrunning them).
 * @param {any} bot @param {Foe[]} foes @param {number} [least] the health it won't go below
 */
export function losing(bot, foes, least) {
  if (!foes.length) return false;
  const hp = B.health(bot);
  const l = bot.entity.location;
  const near = foes.filter((f) => B.dist(f.e.location, l) < (f.how === "melee" || f.how === "boom" ? 10 : 18));
  if (!near.length) return false;
  const one = near.length === 1 && near[0].how === "melee";
  const low = least ?? (one ? 4 : bot.persona.brave > 0.7 ? 5 : 7) - (Inv.armorPoints(bot) >= 12 ? 2 : 0);
  // one more blow (or two, if it can take what comes back) and that's that
  if (near.length === 1 && near[0].how !== "boom" && inReach(bot, near[0].e) && hpOf(near[0].e) <= Inv.heldDamage(bot) * (hp > 4 ? 2 : 1)) return false;
  // swimming it's no faster than they are
  if (bot.inWater && near.every((f) => f.how === "melee") && hp > 3) return false;
  return hp <= low || outlook(bot, near) > 1;
}

/**
 * Where to step next in a fight: away from what's about to hit it (far away from a hissing
 * creeper), toward the one it's after until that's just within its reach, and to the side: round
 * a crowd, across a skeleton's aim. The ground has the last word (no walls, no holes).
 * @param {any} bot @param {Entity} t @param {Foe[]} foes @param {any} st @param {number} now
 */
function footwork(bot, t, foes, st, now) {
  const l = bot.entity.location;
  const dim = bot.entity.dimension;
  let x = 0;
  let z = 0;
  let run = false;
  for (const f of foes) {
    const p = f.e.location;
    if (Math.abs(p.y - l.y) > 4) continue;
    const d = Math.max(0.01, B.flat(l, p));
    let k = 0;
    if (f.how === "boom") {
      const lit = st.lit.has(f.e.id);
      const keep = lit ? 7 : 3.05;
      if (d < keep) k = lit ? 4 : 0.6 + (keep - d) * 2;
      if (d < keep && (lit || d < 2.7)) run = true;
    } else if (f.how === "melee") {
      // its arm's length, and a bit
      const keep = halfOf(f.id) + 1.75;
      if (d < keep) k = 0.5 + (keep - d) * 1.6;
      else if (f.e.id !== t.id && d < keep + 1.4) k = 0.35;
      if (d < keep - 0.7) run = true;
    }
    x += ((l.x - p.x) / d) * k;
    z += ((l.z - p.z) / d) * k;
  }
  const p = t.location;
  const how = styleOf(t.typeId);
  const half = halfOf(t.typeId);
  const d = Math.max(0.01, B.flat(l, p));
  // just within its reach (nearer to one that's lower or higher)
  const eye = B.eye(bot);
  const high = Math.abs(nearestPoint(t, eye).y - eye.y);
  const want = Math.min(how === "boom" ? 3.15 : how === "melee" ? half + 2.45 : half + 1.7, half + Math.sqrt(Math.max(0.1, 8.2 - high * high)));
  const ux = (p.x - l.x) / d;
  const uz = (p.z - l.z) / d;
  if (d > want && !st.lit.has(t.id)) {
    const k = Math.min(1, 0.35 + (d - want) * 0.5);
    x += ux * k;
    z += uz * k;
  }
  if (now >= st.turnAt) {
    if (st.turnAt && Math.random() < 0.8) st.side = -st.side;
    st.turnAt = now + (how === "shoot" ? 8 + Math.floor(Math.random() * 9) : 25 + Math.floor(Math.random() * 35));
  }
  const across = (how === "shoot" && d > 3.5 ? 0.9 : foes.length > 1 ? 0.5 : 0.2) * st.side;
  x -= uz * across;
  z += ux * across;
  const m = Math.hypot(x, z);
  if (m < 0.15) {
    B.stop(bot);
    return;
  }
  x /= m;
  z /= m;
  const sprint = (run || d > want + 1.6 || (how === "shoot" && d > want + 0.4)) && bot.hunger > 6;
  const near = d - want;
  // (three blocks down does it no harm, if that's where it wants to be)
  const drop = l.y - p.y > 2.1 ? 3 : 2;
  const far = sprint ? 2.2 : !run && near > 0 && near < 1.3 ? Math.max(0.5, near) : 1.3;
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
    const cs = Math.cos(turn * st.side);
    const sn = Math.sin(turn * st.side);
    const vx = x * cs - z * sn;
    const vz = x * sn + z * cs;
    const w = P.wayAhead(dim, l, vx, vz, far, { drop, wet: bot.inWater });
    if (w.d < far - 0.01) continue;
    if (/lava|fire|magma|cactus|sweet_berry|powder_snow/.test(B.idAt(dim, { x: l.x + vx * far, y: w.y - 0.5, z: l.z + vz * far }) +
        B.idAt(dim, { x: l.x + vx * far, y: w.y + 0.5, z: l.z + vz * far }))) continue;
    B.moveTo(bot, { x: l.x + vx * far, y: w.y, z: l.z + vz * far }, { speed: sprint ? "sprint" : "walk", tol: 0.1, go: true });
    // no room that way: next time round it goes the other
    if (Math.abs(turn) >= 1) st.turnAt = Math.min(st.turnAt, now + 4);
    return;
  }
  // no room to either side (a tunnel): straight at it, or straight back
  const back = d < want - 0.2 || (st.lit.has(t.id) && d < 7);
  if (d > want || back) {
    const k = back ? -1 : 1;
    for (const far of [1.6, 0.6]) {
      const w = P.wayAhead(dim, l, ux * k, uz * k, far, { drop, wet: bot.inWater });
      if (w.d < far - 0.01) continue;
      B.moveTo(bot, { x: l.x + ux * k * far, y: w.y, z: l.z + uz * k * far }, { speed: sprint || back ? "sprint" : "walk", tol: 0.1, go: true });
      return;
    }
    // (a step up, right in front of it: not off a bank)
    const firm = (/** @type {number} */ up) => D.blockInfo(B.idAt(dim, { x: l.x + ux, y: l.y + 0.1 + up, z: l.z + uz })).kind === "solid";
    if (!back && bot.onGround && d > want && (firm(0) || firm(-1))) {
      B.moveTo(bot, { x: l.x + ux, y: l.y, z: l.z + uz }, { speed: "walk", tol: 0.1, go: true });
      return;
    }
  }
  // cornered
  st.side = -st.side;
  B.stop(bot);
}

/**
 * Fight: this mob, and whatever else is after it, until there's none left, they get away, or it
 * goes badly.
 * Returns "killed", "gone", "lost" (out of reach), "flee" (it should run) or "timeout".
 * until: a match that's over when this says so (it doesn't run from that); leave: it breaks off
 * when this says so ("lost").
 * @param {any} bot @param {Entity} t @param {{ticks?: number, fleeHp?: number, giveUp?: number, bow?: boolean, until?: () => any, leave?: (t: Entity) => any}} [o]
 */
export function* fight(bot, t, o = {}) {
  const limit = o.ticks ?? 900;
  const first = t.id;
  // (an animal it's hunting is no battle: it keeps after that one)
  const battle = Sense.hostile(t) || bot.angry.has(t.id) || sparring(bot, t.id);
  bot.ignore ??= new Map();
  armUp(bot);
  bot.busyLook = true;
  const st = {
    side: Math.random() < 0.5 ? 1 : -1, turnAt: 0,
    // when each creeper lit its fuse, as near as it can tell
    lit: new Map(),
    // arrows that did it no harm, and its health then
    shots: 0, hpThen: hpOf(t),
    // when it last got anywhere with this one, and the nearest it's been
    gain: system.currentTick, best: Infinity,
    clear: false, looked: -99, steer: 0, jumped: 0, towered: false,
    // how many times running it has found no way to this one, and whether it's to break off
    noWay: 0, leave: false,
    // till when it's backing off from the lava (there's a Lava Serpent in it)
    back: -999,
    // how often it's gone to eat a Ghost Pepper
    peppers: 0,
  };
  /** @param {Entity} next */
  const turnTo = (next) => {
    t = next;
    st.shots = 0;
    st.hpThen = hpOf(t);
    st.gain = system.currentTick;
    st.best = Infinity;
    st.looked = -99;
    st.noWay = 0;
    st.leave = false;
  };
  /** This one it can't get at (or needn't): the next, or none. @param {number} rest how long it lets it be */
  const letBe = (rest) => {
    bot.ignore.set(t.id, system.currentTick + rest);
    const next = battle ? pickFoe(bot, undefined, foes) : undefined;
    if (!next || next.id === t.id) return false;
    turnTo(next);
    return true;
  };
  let foes = battle ? foesNear(bot) : [];
  /** A Ghost Pepper first, while there's still time to eat it? */
  const spice = () => battle && !o.until && st.peppers < 2 && foes.every((f) => f.how !== "shoot" && f.how !== "boom" && f.e.isValid && B.dist(f.e.location, bot.entity.location) > 7) && peppery(bot, t, foes);
  const done = () => (bot.lastKill === first || !alive(t) ? "killed" : "gone");
  try {
    for (let i = 0; i < limit; i++) {
      const now = system.currentTick;
      if (battle) {
        if (i % 4 === 0 || !alive(t)) {
          foes = foesNear(bot);
          const next = pickFoe(bot, t, foes);
          if (next && next.id !== t.id) turnTo(next);
        }
      }
      if (!alive(t)) return bot.lastKill === t.id || bot.lastKill === first || t.isValid ? "killed" : "gone";
      const l = bot.entity.location;
      const id = t.typeId;
      const how = styleOf(id);
      const eye = B.eye(bot);
      const spot = nearestPoint(t, eye);
      const reach = B.dist(eye, spot);
      const fd = B.flat(l, t.location);
      bot.lastTargetPos = { ...t.location };
      if (reach > (o.giveUp ?? 24) || t.dimension.id !== bot.entity.dimension.id) return "lost";
      if (o.until?.()) return "timeout";
      if (st.leave || (o.leave && i % 5 === 0 && o.leave(t))) return "lost";
      // going badly: away
      if (o.until) {
        /* (it sees that one through) */
      } else if (battle ? i % 4 === 0 && now >= (bot.cornered ?? -1) && losing(bot, foes, o.fleeHp) : B.health(bot) <= (o.fleeHp ?? 6)) return "flee";
      // getting nowhere: it lets this one be
      const tHp = hpOf(t);
      if (tHp < st.hpThen) {
        st.hpThen = tHp;
        st.shots = 0;
        st.gain = now;
      }
      if (reach < st.best - 1) {
        st.best = reach;
        st.gain = now;
      }
      const underFire = now - Math.max(bot.shotAt ?? -1e9, bot.blockedAt ?? -1e9) < 100;
      // shot at by something it can't catch (across water) and can't shoot back at: out of there
      if (battle && how === "shoot" && underFire && reach > REACH + 0.5 && now - st.gain > (bot.inWater ? 60 : 110) && !canShoot(bot, reach)) {
        // (not when it guards someone: it stays with them)
        if (bot.ward && now - bot.ward.at < 40) return "lost";
        bot.cautious = true;
        bot.ignore.set(t.id, now + 300);
        return "flee";
      }
      if (now - st.gain > (underFire ? 500 : 240) || st.shots >= (underFire ? 40 : 16) || (battle && st.noWay >= 3)) {
        if (letBe(400)) continue;
        return "lost";
      }
      // over the edge and down there: it needn't jump after it (unless that's where someone it guards is)
      if (battle && how !== "shoot" && how !== "fly" && l.y - t.location.y > 4.5 && reach > REACH + 1 && !(bot.ward && now - bot.ward.at < 40 && B.dist(t.location, bot.ward.pos) < 8)) {
        if (letBe(200)) continue;
        return "lost";
      }
      B.lookAt(bot, centre(t), 6, 5);

      // ---- creepers' fuses
      let blast = false;
      for (const f of foes) {
        if (f.how !== "boom" || !f.e.isValid) continue;
        const d = B.dist(f.e.location, l);
        const lit = st.lit.get(f.e.id);
        if (d < 3 && lit === undefined) st.lit.set(f.e.id, now);
        else if (d > 6.4) st.lit.delete(f.e.id);
        else if (lit !== undefined && now - lit > 21 && now - lit < 40 && d < 5.6) blast = true;
      }

      // ---- down a hole with them coming in on top of it: it shuts the hole over its head
      if (battle && i % 4 === 2 && holeAbove(bot, foes)) {
        const f = B.feet(bot);
        const shut = yield* S.placeBlock(bot, { x: f.x, y: f.y + 2, z: f.z }, S.SCAFFOLD);
        drawSword(bot);
        if (shut) {
          for (const f2 of foes) bot.ignore.set(f2.e.id, now + 300);
          walled(bot, foes.map((f2) => f2.e.location));
          return "gone";
        }
      }

      // ---- a crowd it can't well handle on the ground: up out of its reach
      if (battle && !st.towered && i % 8 === 0 && worthTower(bot, foes)) {
        st.towered = true;
        const up = yield* towerUp(bot, 3);
        // (its sword back in its hand, after the blocks)
        drawSword(bot);
        if (up) {
          yield* fromTower(bot);
          foes = foesNear(bot);
          continue;
        }
      } else if (i % 16 === 4) drawSword(bot);

      // ---- a blow
      const since = now - (bot.lastHit ?? -99);
      const due = since >= (bot.hitGap ?? 10);
      let vy = 0;
      try {
        vy = bot.entity.getVelocity().y;
      } catch {
        vy = 0;
      }
      const flying = !bot.onGround && !bot.inWater;
      if (due) {
        // (on its way up from a jump it waits for the fall, for a harder blow, if nothing's on it)
        const rising = flying && vy >= -0.05 && fd > 1.9 && how === "melee";
        // whatever's in reach will do if the one it's after isn't
        const at = reach <= REACH ? t : foes.find((f) => inReach(bot, f.e) && alive(f.e))?.e;
        if (at && !rising) hit(bot, at, now);
      }
      // ---- its shield up between blows when it's pressed, and against a blast it can't outrun
      if (hasShield(bot)) {
        const close = foes.filter((f) => f.how === "melee" && B.dist(f.e.location, l) < halfOf(f.id) + 1.6);
        const heavy = close.some((f) => blowOf(f.id) >= 6);
        const up = blast || ((close.length > 1 || heavy) && since >= 4 && since < (bot.hitGap ?? 10) - 1);
        if (up) {
          if (bot.use !== 3) B.setUse(bot, 3);
        } else if (bot.use === 3 && !bot.reflexUntil) B.setUse(bot, 0);
      }

      if (i % 2 === 0 && spice()) {
        st.peppers++;
        if (yield* S.eat(bot, Pepper.ITEM)) armUp(bot);
        yield;
        continue;
      }

      // ---- the bow: at what's out of a sword's reach, or still a way off
      const crowd = foes.some((f) => f.e.id !== t.id && f.how !== "shoot" && f.how !== "fly" && B.dist(f.e.location, l) < 6);
      const thrower = id === "minecraft:blaze" || id === "minecraft:ghast";
      const high = spot.y - eye.y > 2.7;
      // (a Lava Serpent, in the lava: with no bow, away from there; and with one, out of its reach
      // when it rears up, or its tail does)
      const molten = battle && how === "shoot" && reach > REACH && hot(bot, t.location);
      if (molten && !canShoot(bot, scorch(id))) {
        if (bot.ward && now - bot.ward.at < 40) return "lost";
        bot.cautious = true;
        bot.ignore.set(t.id, now + 300);
        return "flee";
      }
      const far = scorch(id);
      const near = () => striking(t) > 0 && B.flat(bot.entity.location, t.location) < far;
      // (and it doesn't wait for that: back from the edge first, if there's room to, every few seconds)
      if (molten && fd < far - 1 && now > st.back + 80) st.back = now + 45;
      if (molten && (near() || (fd < far && now < st.back))) {
        if (bot.use) B.setUse(bot, 0);
        if (now >= st.steer || !bot.move) {
          st.steer = now + 3;
          if (!backAway(bot, t.location, leanFrom(striking(t), fd, st.side))) {
            st.back = now;
            if (near()) footwork(bot, t, foes, st, now);
          }
        }
        yield;
        continue;
      }
      const gun = reach > REACH && !o.until && !(crowd && !thrower) && !st.lit.size ? shooter(bot, reach, t) : undefined;
      // (a slingshot's drawn sooner)
      if (gun && (how === "fly" || thrower || molten || o.bow || high || (reach > 5 && how === "boom") || (battle && how === "shoot" && reach > (bot.inWater ? 4 : 7)) ||
            (battle && how === "melee" && (gun.ammo ? reach > 5.5 : reach > 8 && gun.rounds >= 8)))) {
        // (its shield up to what they throw, and the bow in the seconds between)
        const shield = hasShield(bot);
        if (shield && how !== "melee" && (incoming(bot) || (thrower && now - Math.max(bot.blockedAt ?? -1e9, bot.shotAt ?? -1e9) < 14))) {
          if (bot.use !== 3) B.setUse(bot, 3);
          B.stop(bot);
          yield;
          continue;
        }
        if (lineOfFire(bot, t, gun)) {
          if (yield* shoot(bot, t, { draw: thrower ? 16 : 20, wary: shield && how !== "melee", dodge: how !== "melee" && how !== "boom" ? st : undefined, stop: molten ? near : undefined })) st.shots++;
          armUp(bot);
          yield;
          continue;
        }
        // (no clear shot from here: nearer)
      }
      // (it's gone under: it'll be up again. Till then, back from the edge)
      if (molten) {
        if (now >= st.steer || !bot.move) {
          st.steer = now + 5;
          if (fd >= far || !backAway(bot, t.location)) B.stop(bot);
        }
        yield;
        continue;
      }

      // ---- its feet
      if (reach > REACH && now - st.looked >= 6) {
        st.looked = now;
        st.clear = fd < 16 && P.clearWay(bot.entity.dimension, l, t.location, { drop: 3 });
      }
      const direct = reach <= REACH + 0.5 || st.clear || (fd < 5 && foes.length > 1);
      // in deep water, and it isn't: on dry land first, where it can move (one that's further off
      // it goes after, and comes out of the water on the way)
      if (bot.inWater && battle && reach > REACH + 1 && reach < 8 && now - (st.ashore ?? -999) > 200) {
        st.ashore = now;
        yield* S.ashore(bot, () => foes.some((f) => f.e.isValid && B.dist(f.e.location, bot.entity.location) < 3));
        st.looked = -99;
        yield;
        continue;
      }
      // it's in the water, or on the lava: let it come out (and if it doesn't, it can stay there)
      if (!bot.inWater && battle && how !== "shoot" && reach > REACH && (wet(bot, t.location) || hot(bot, t.location))) {
        if (now - st.gain > 60) {
          if (letBe(200)) continue;
          return "lost";
        }
        if (bot.move) B.stop(bot);
        yield;
        continue;
      }
      // on guard, and no straight way to it: it's coming to them anyway, so it waits for it there
      // (swimming off to meet it leaves them on their own)
      const ward = battle && bot.ward && now - bot.ward.at < 40 ? bot.ward.pos : undefined;
      if (ward && !st.clear && reach > REACH + 0.5 && how !== "shoot" && how !== "fly" && B.dist(l, ward) < 5 && B.dist(t.location, ward) > 4) {
        if (now - st.gain > 100) {
          if (letBe(80)) continue;
          return "lost";
        }
        if (bot.move) B.stop(bot);
        yield;
        continue;
      }
      if (!direct || (fd > 9 && how !== "shoot")) {
        // there's no going straight at what's shooting at whoever it guards: something in the way of that first
        if (how === "shoot" && ward && bot.guard?.who && reach > REACH + 1 && now - (bot.screenAt ?? -1e9) > 160 && B.dist(l, ward) < 7) {
          bot.screenAt = now;
          if (yield* screen(bot, ward, t)) {
            st.looked = -99;
            yield;
            continue;
          }
        }
        // the way round whatever's between (on foot: no pillaring up to a thing in the air; under it will do.
        // An archer on a cliff won't come down: up to it, and if there's no way on foot, with blocks)
        const archer = high && how === "shoot" && !thrower;
        const air = how === "fly" || thrower || (high && !archer);
        const got = yield* S.chase(bot, () => (alive(t) ? air ? { x: t.location.x, y: bot.entity.location.y, z: t.location.z } : t.location : undefined), {
          // (round and up to an archer on a cliff takes some looking for)
          near: air ? 2.4 : how === "boom" ? 3.4 : 2.7, high: archer ? 1.5 : 3, ticks: archer ? 160 : 80, noPlace: !(archer && st.noWay), maxNodes: how === "shoot" && Math.abs(t.location.y - l.y) > 3 ? 2500 : 900, digMost: 25,
          interrupt: () => {
            const q = system.currentTick;
            if ((q + bot.phase) % 4) return false;
            foes = battle ? foesNear(bot) : [];
            const m = bot.entity.location;
            if (o.leave && alive(t) && o.leave(t)) return (st.leave = true);
            if (spice()) return true;
            if ((battle && q >= (bot.cornered ?? -1) && losing(bot, foes, o.fleeHp)) || foes.some((f) => f.e.id !== t.id && B.dist(f.e.location, m) < (f.how === "boom" ? 5 : 3.5))) return true;
            // near enough to go at it by itself
            return alive(t) && B.flat(m, t.location) < (how === "shoot" ? 12 : 6) && P.clearWay(bot.entity.dimension, m, t.location, { drop: 3 });
          },
        });
        if (!got && !alive(t)) continue;
        st.looked = -99;
        st.noWay = !got && B.dist(bot.entity.location, l) < 1 && !foes.some((f) => f.e.id !== t.id && f.e.isValid && B.dist(f.e.location, l) < 6) ? st.noWay + 1 : 0;
        // (there, by its feet, and still out of reach: it can't be got at from here)
        if (got && B.dist(B.eye(bot), nearestPoint(t, B.eye(bot))) > REACH + 0.6) st.gain -= 60;
        yield;
        continue;
      }
      if (now >= st.steer || !bot.move) {
        st.steer = now + 3;
        footwork(bot, t, foes, st, now);
      }
      // a jump for a critical hit, timed to come down as the next blow is due (one to one only: in
      // the air it can't step away)
      if (bot.onGround && how === "melee" && foes.length <= 1 && since >= 2 && since <= 6 && fd > 1.9 && fd < 4.4 && st.jumped !== bot.lastHit) {
        st.jumped = bot.lastHit;
        if (Math.random() < 0.6) B.jump(bot);
      } else if (bot.onGround && !flying && reach > REACH && t.location.y > l.y + 0.8 && fd < 2.5) B.jump(bot);
      yield;
    }
    return alive(t) ? "timeout" : done();
  } finally {
    bot.busyLook = false;
    bot.slow = false;
    if (bot.use === 3 || bot.use === 2) B.setUse(bot, 0);
    B.stop(bot);
  }
}

/**
 * Is it at the bottom of a hole (walls all round it, open above) with foes up there coming down
 * at it, and none in there with it?
 * @param {any} bot @param {Foe[]} foes
 */
function holeAbove(bot, foes) {
  if (!foes.length || !bot.onGround || !bot.world.build || S.scaffoldCount(bot) < 1) return false;
  const l = bot.entity.location;
  const f = B.feet(bot);
  if (foes.some((q) => q.e.location.y - l.y < 1.7 && B.flat(q.e.location, l) < 6)) return false;
  if (!foes.some((q) => B.flat(q.e.location, l) < 5)) return false;
  const dim = bot.entity.dimension;
  const wall = (x, y, z) => !D.isPassable(B.idAt(dim, { x: f.x + x, y: f.y + y, z: f.z + z }));
  if (!D.isPassable(B.idAt(dim, { x: f.x, y: f.y + 2, z: f.z }))) return false;
  let shut = 0;
  let side = false;
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (wall(x, 1, z) || (wall(x, 0, z) && wall(x, 2, z))) shut++;
    if (wall(x, 2, z)) side = true;
  }
  return shut === 4 && side;
}
/** Would it do better up a pillar? Three or more after it that can only hit what's in front of them. @param {any} bot @param {Foe[]} foes */
function worthTower(bot, foes) {
  if (foes.length < 3 || !bot.world.build || !bot.onGround || bot.inWater || S.scaffoldCount(bot) < 3) return false;
  const l = bot.entity.location;
  // (a spider climbs, a creeper would blow it down, arrows find it up there)
  if (foes.some((f) => f.how !== "melee" || /spider/.test(f.id) || halfOf(f.id) > 0.5)) return false;
  if (Math.min(...foes.map((f) => B.dist(f.e.location, l))) < 3) return false;
  return outlook(bot, foes) > (Inv.armorPoints(bot) >= 12 ? 1 : 0.55);
}
/** Up on its pillar: it hits what comes to the foot of it, until there's nothing left there. @param {any} bot */
export function* fromTower(bot) {
  let quiet = 0;
  armUp(bot);
  const top = bot.entity.location.y;
  for (let i = 0; i < 1200; i++) {
    const now = system.currentTick;
    if (bot.entity.location.y < top - 1.5) return;     // knocked off it
    const foes = foesNear(bot).filter((f) => alive(f.e));
    const l = bot.entity.location;
    if (foes.some((f) => f.how === "shoot" || /spider/.test(f.id))) return;
    const t = foes.filter((f) => inReach(bot, f.e)).sort((a, b) => hpOf(a.e) - hpOf(b.e))[0]?.e ??
      foes.sort((a, b) => B.dist(a.e.location, l) - B.dist(b.e.location, l))[0]?.e;
    if (!t || B.dist(t.location, l) > 11) {
      if (++quiet > 50) return;
    } else {
      quiet = 0;
      bot.lastTargetPos = { ...t.location };
      B.lookAt(bot, centre(t), 6, 5);
      if (now - (bot.lastHit ?? -99) >= (bot.hitGap ?? 10)) hit(bot, t, now);
      // none of them comes near: down to them
      if (!inReach(bot, t) && now - (bot.lastHit ?? -99) > 160) return;
    }
    yield;
  }
}

const SIX = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
const NONE = new Set();
/** @param {number} x @param {number} y @param {number} z */
const cellKey = (x, y, z) => `${x},${y},${z}`;
/**
 * The space round a spot that something could walk (or climb, or drop) through to it: the cells of
 * it, or undefined once there are more than `most` (it's in the open, as far as that goes).
 * @param {any} dim @param {Vector3} f @param {Set<string>} but cells that count as shut @param {number} most
 */
function room(dim, f, but, most) {
  const seen = new Set();
  const todo = [f];
  while (todo.length) {
    const p = /** @type {Vector3} */ (todo.pop());
    const k = cellKey(p.x, p.y, p.z);
    if (seen.has(k) || but.has(k) || !D.isPassable(B.idAt(dim, p))) continue;
    seen.add(k);
    if (seen.size > most) return undefined;
    for (const [x, y, z] of SIX) todo.push({ x: p.x + x, y: p.y + y, z: p.z + z });
  }
  return seen;
}
/**
 * Is it shut in: walled off in a mine, or in a house with its door shut? The cells it's shut in
 * with, or undefined if things can get at it. Looked at twice a second.
 * @param {any} bot @returns {Set<string> | undefined}
 */
export function shutIn(bot) {
  const now = system.currentTick;
  const s = bot.shut;
  if (s && now - s.at < 10 && now >= s.at) return s.in;
  const dim = bot.entity.dimension;
  const l = bot.entity.location;
  const cells = B.roofed(dim, l) ? room(dim, S.footing(bot), NONE, 110) : undefined;
  bot.shut = { at: now, in: cells };
  return cells;
}
/** Can this get at it (it isn't shut out by walls)? @param {any} bot @param {Entity} e */
export function getsAt(bot, e) {
  const cells = shutIn(bot);
  if (!cells) return true;
  const p = e.location;
  const x = Math.floor(p.x);
  const y = Math.floor(p.y + 0.3);
  const z = Math.floor(p.z);
  return cells.has(cellKey(x, y, z)) || cells.has(cellKey(x, y + 1, z));
}
/** It has shut something out. @param {any} bot @param {Vector3[]} from where that was */
function walled(bot, from) {
  const now = system.currentTick;
  bot.shut = undefined;
  bot.walled = { at: now, until: now + 1200, from: from.map((p) => ({ ...p })) };
}
/**
 * Fit to go back out to what it shut out: well enough, with something to fight it with, and not
 * too many of them (there's no stepping back from them in the hole it's in).
 * @param {any} bot @param {Foe[]} foes
 */
export function fitToFight(bot, foes) {
  const w = Inv.bestWeapon(bot);
  return B.health(bot) >= 14 && !!w && D.toolInfo(w).damage >= 4 && outlook(bot, foes) < 0.35;
}
/**
 * What it shut out is still out there: it goes on some other way, well round it (it digs), till
 * it's fit to fight; a creeper it always leaves alone.
 * @param {any} bot
 */
S.hooks.shun = (bot) => {
  const w = bot.walled;
  if (!w) return undefined;
  const now = system.currentTick;
  if (now > w.until || now < w.at) {
    bot.walled = undefined;
    return undefined;
  }
  const foes = foesNear(bot, 16);
  const fit = fitToFight(bot, foes);
  /** @type {{x: number, y: number, z: number, r: number}[]} */
  const list = [];
  for (const f of foes) if (f.how === "boom" || !fit) list.push({ ...f.e.location, r: f.how === "boom" ? 5 : 3.6 });
  if (!list.length && !fit && now - w.at < 400) for (const p of w.from) list.push({ ...p, r: 3.6 });
  return list.length ? list : undefined;
};
/**
 * A wall between it and what's after it: blocks in the few gaps they could come through, the one
 * nearest them first, as players do down a mine. False if there are too many gaps (it's in the
 * open), something's already in one of them, or it hasn't the blocks.
 * @param {any} bot @param {Vector3[]} from where they are
 */
export function* wallOff(bot, from) {
  if (!bot.world.build || bot.inWater || !bot.onGround) return false;
  const dim = bot.entity.dimension;
  const f = S.footing(bot);
  const near = (p) => Math.min(...from.map((q) => B.dist(q, { x: p.x + 0.5, y: p.y, z: p.z + 0.5 })));
  const head = { ...f, y: f.y + 1 };
  const own = new Set([cellKey(f.x, f.y, f.z), cellKey(head.x, head.y, head.z)]);
  /** @type {Vector3[]} */
  const gaps = [];
  const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => [{ x: f.x + x, y: f.y, z: f.z + z }, { x: f.x + x, y: f.y + 1, z: f.z + z }]);
  ways.push([{ ...f, y: f.y + 2 }]);
  for (const cells of ways) {
    const open = cells.filter((c) => D.isPassable(B.idAt(dim, c)));
    // (a dead end with nothing in it can stay as it is)
    const back = open.length ? room(dim, open[0], own, 24) : NONE;
    if (back && !from.some((q) => back.has(cellKey(Math.floor(q.x), Math.floor(q.y + 0.3), Math.floor(q.z))))) continue;
    gaps.push(...open);
  }
  if (!gaps.length) return true;
  if (gaps.length > 5 || S.scaffoldCount(bot) < gaps.length || gaps.some((g) => near(g) < 1)) return false;
  gaps.sort((a, b) => near(a) - near(b) || a.y - b.y);
  B.moveTo(bot, { x: f.x + 0.5, y: f.y, z: f.z + 0.5 }, { speed: "walk", tol: 0.15 });
  for (const g of gaps) {
    // (against something: the block under it, one beside it)
    if (!(yield* S.placeBlock(bot, g, S.SCAFFOLD))) return false;
  }
  B.stop(bot);
  walled(bot, from);
  return true;
}

const SIDES = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]];
/**
 * Something in the way of an archer's arrows, right by whoever they're meant for: a block (or two
 * or three, if there's nothing to put the first against). It remembers them, to take them away
 * again. False if there's no room for it, or it hasn't the blocks.
 * @param {any} bot @param {Vector3} q their feet @param {Entity} e who's shooting at them
 */
export function* screen(bot, q, e) {
  if (!bot.world.build || (bot.screens?.length ?? 0) > 8) return false;
  const dim = bot.entity.dimension;
  const from = { x: e.location.x, y: e.location.y + 1.5, z: e.location.z };
  const feet = { x: Math.floor(q.x), y: Math.floor(q.y + 0.1), z: Math.floor(q.z) };
  const theirs = (/** @type {Vector3} */ c) => c.x === feet.x && c.z === feet.z && (c.y === feet.y || c.y === feet.y + 1);
  const open = (/** @type {Vector3} */ c) => D.isPassable(B.idAt(dim, c));
  /** @type {Vector3[]} */
  const put = [];
  const has = (/** @type {Vector3} */ c) => put.some((w) => w.x === c.x && w.y === c.y && w.z === c.z);
  const firm = (/** @type {Vector3} */ c) => has(c) || D.blockInfo(B.idAt(dim, c)).kind === "solid";
  // the fewest blocks that hold one there, the one that's against something first
  const heldBy = (/** @type {Vector3} */ c) => {
    let ring = [[c]];
    const seen = new Set([cellKey(c.x, c.y, c.z)]);
    for (let n = 0; n < 3 && ring.length; n++) {
      /** @type {Vector3[][]} */
      const next = [];
      for (const way of ring) {
        for (const [x, y, z] of SIDES) {
          const w = { x: way[0].x + x, y: way[0].y + y, z: way[0].z + z };
          if (firm(w)) return way;
          const k = cellKey(w.x, w.y, w.z);
          if (seen.has(k) || theirs(w) || !open(w)) continue;
          seen.add(k);
          next.push([w, ...way]);
        }
      }
      ring = next;
    }
    return undefined;
  };
  // the way in to their head, and to their middle
  for (const up of [1.5, 0.8]) {
    const to = { x: q.x, y: q.y + up, z: q.z };
    const len = B.dist(from, to);
    let done = false;
    for (let d = 0.4; d < Math.min(3, len - 1.5) && !done; d += 0.15) {
      const c = B.blockPos({ x: to.x + ((from.x - to.x) * d) / len, y: to.y + ((from.y - to.y) * d) / len, z: to.z + ((from.z - to.z) * d) / len });
      if (theirs(c)) continue;
      if (firm(c)) done = true;
      else {
        const way = open(c) ? heldBy(c) : undefined;
        if (way) put.push(...way);
        done = !!way;
      }
    }
    if (!done) return false;
  }
  if (!put.length || put.length > 5 || S.scaffoldCount(bot) < put.length) return false;
  for (const c of put) {
    if (!(yield* S.placeBlock(bot, c, S.SCAFFOLD))) return false;
    (bot.screens ??= []).push(c);
    bot.screenFrom = e;
  }
  return true;
}

/**
 * Run from danger: sprint the way that takes it furthest from what's after it, over open ground,
 * looking again as they come after it; round whatever is in the way if it's boxed in.
 * @param {any} bot @param {Vector3[]} from @param {number} [far]
 */
export function* flee(bot, from, far = 20) {
  const start = system.currentTick;
  const dim = bot.entity.dimension;
  let head;
  let hidden = 0;
  for (let t = 0; t < 300; t++) {
    if (t % 8 === 0) {
      const l = bot.entity.location;
      const foes = foesNear(bot, 20);
      const bad = [...foes.map((f) => f.e.location), ...(system.currentTick - start < 60 || !foes.length ? from : [])];
      if (!bad.length || Math.min(...bad.map((p) => B.flat(p, l))) >= far) return true;
      // out of the sight of all that shoot, and nothing on its heels: far enough
      const archers = foes.filter((f) => f.how === "shoot" || f.how === "fly");
      const seen = (p) => archers.filter((f) => Sense.clearSight(dim, { x: f.e.location.x, y: f.e.location.y + 1.5, z: f.e.location.z }, { x: p.x, y: p.y + 1.4, z: p.z })).length;
      if (archers.length && t > 30 && archers.length === foes.length && !seen(l) && Math.min(...bad.map((p) => B.flat(p, l))) > 9) {
        if (++hidden > 4) return true;
        B.stop(bot);
        yield;
        continue;
      }
      let ax = 0;
      let az = 0;
      for (const p of bad) {
        const d = Math.max(0.5, B.flat(l, p));
        ax += (l.x - p.x) / (d * d);
        az += (l.z - p.z) / (d * d);
      }
      const a0 = Math.hypot(ax, az) < 1e-6 ? Math.random() * 6.28 : Math.atan2(az, ax);
      let best;
      let score = -Infinity;
      for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5]) {
        const a = a0 + turn;
        const w = P.wayAhead(dim, l, Math.cos(a), Math.sin(a), 12, { drop: 3, wet: bot.inWater });
        if (w.d < 2.5) continue;
        const to = { x: l.x + Math.cos(a) * w.d, y: w.y, z: l.z + Math.sin(a) * w.d };
        const s = Math.min(...bad.map((p) => B.flat(p, to))) + w.d * 0.4 - (head === undefined ? 0 : Math.abs(Math.atan2(Math.sin(a - head), Math.cos(a - head))) * 1.5) -
          (/water/.test(B.idAt(dim, { ...to, y: to.y - 0.5 })) ? 8 : 0) - seen(to) * 5;
        if (s > score) {
          score = s;
          best = { a, to, d: w.d };
        }
        // (good enough: no need to look further round)
        if (w.d >= 10 && Math.abs(turn) < 1 && !archers.length && !bot.inWater) break;
      }
      if (!best) {
        // boxed in: a wall between it and them, if there's room and time for one
        head = undefined;
        if (yield* wallOff(bot, bad)) return true;
        // or the long way round (nothing to dig through: they'd be on it before it was out)
        const d = Math.hypot(ax, az) || 1;
        const goal = { x: Math.floor(l.x + (ax / d) * far), z: Math.floor(l.z + (az / d) * far), r: 5 };
        if (!(yield* S.goTo(bot, goal, { tries: 1, maxNodes: 900, speed: "sprint", noBuild: true }))) {
          // or there's nothing for it but to turn on them
          bot.cornered = system.currentTick + 200;
          return false;
        }
        continue;
      }
      head = best.a;
      B.moveTo(bot, best.to, { speed: bot.hunger > 6 ? "sprint" : "walk", go: true });
    }
    yield;
  }
  return false;
}

/**
 * Cornered or outnumbered, with blocks to hand: pillar straight up out of reach (three blocks), as
 * players do.
 * @param {any} bot @param {number} [height]
 */
export function* towerUp(bot, height = 3) {
  const f = B.feet(bot);
  const r = yield* S.plan(bot, { x: f.x, y: f.y + height, z: f.z, r: 0.5 }, { maxNodes: 200 });
  if (!r.complete || r.path.some((s) => s.how !== "pillar")) return false;
  return yield* S.follow(bot, r);
}
