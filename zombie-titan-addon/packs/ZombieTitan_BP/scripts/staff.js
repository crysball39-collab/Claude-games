// The Necromancer's Staff, which he leaves when he falls (necromancer.js). As a club it's nothing
// much; what it's for is two of his own tricks:
//   Crouch -> switch between them
//   Use    -> cast the chosen one
//   Triple Blue Orbs:     three blue orbs off the tip of the staff, fanned out, 10 damage each
//   Summon Undead Allies: four of the dead climb out of blue circles round the player, two with
//                         swords and two with bows, and fight for them for a minute
// Neither harms players, pets, villagers or golems. The allies are tame, as a wolf is (how they
// behave is in their data: gen_staff.py); how they rise and fall, and how their arrows fly, is here.
import { EquipmentSlot, system, world } from "@minecraft/server";
import * as Bullets from "./bullets.js";
import { spared } from "./everest.js";
import * as Necro from "./necromancer.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const ITEM = Necro.STAFF;
export const ZOMBIE = "zt:ally_zombie";
export const SKELETON = "zt:ally_skeleton";
/** What an ally's bow looses, before it's swapped for an arrow flown from here. */
export const SHOT = "zt:soul_shot";
const COOLDOWN_CATEGORY = "zt_necromancer_staff";
const MODE_KEY = "zt:staff_mode";

export const MODES = ["Triple Blue Orbs", "Summon Undead Allies"];
const ORBS = 0;
const SUMMON = 1;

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

/** @param {Entity} e */
const isAlly = (e) => e.typeId === ZOMBIE || e.typeId === SKELETON;
/** What the staff and its allies may hurt. @param {Entity} e */
const foe = (e) => !isAlly(e) && !spared(e);

// ---------------------------------------------------------------- the staff in the hand
/** @typedef {{ mode: number, wasSneaking: boolean, wasHolding: boolean, ready: number[], resting: boolean, lastUse: number }} State ready: when each ability has rested; resting: the summoning still does */
/** @type {Map<string, State>} */
const players = new Map();

/** @param {Player} p @returns {State} */
function stateOf(p) {
  let s = players.get(p.id);
  if (!s) {
    let mode = ORBS;
    try {
      mode = p.getDynamicProperty(MODE_KEY) === SUMMON ? SUMMON : ORBS;
    } catch {
      mode = ORBS;
    }
    s = { mode, wasSneaking: false, wasHolding: false, ready: [0, 0], resting: false, lastUse: -99 };
    players.set(p.id, s);
  }
  return s;
}
/** For tests. @param {Player} p */
export const state = (p) => stateOf(p);

/** @param {Player} p */
function holds(p) {
  try {
    return p.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId === ITEM;
  } catch {
    return false;
  }
}

/** @param {Player} p @param {string} text */
const say = (p, text) => U.actionbar(p, `§9§lNecromancer's Staff §r§8» ${text}`);
/** @param {number} ticks */
const seconds = (ticks) => Math.ceil(ticks / 20) + "s";

/** The chosen ability, and how long it still needs if that's worth saying. @param {State} s @param {number} now */
function chosen(s, now) {
  const left = s.ready[s.mode] - now;
  return `§b${MODES[s.mode]}` + (left > CFG.orbRest ? ` §7(ready in ${seconds(left)})` : "");
}

/** Where the orb is, as whoever holds the staff sees it. @param {Player} p */
function tip(p) {
  const head = p.getHeadLocation();
  const f = U.norm(p.getViewDirection());
  const r = U.rightOf(p.getRotation().y);
  const up = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  return { x: head.x + f.x + r.x * 0.5 + up.x * 0.25, y: head.y + f.y + r.y * 0.5 + up.y * 0.25, z: head.z + f.z + r.z * 0.5 + up.z * 0.25 };
}

/** @param {Player} p @param {number} tick */
function tickPlayer(p, tick) {
  const holding = holds(p);
  if (!holding && !players.has(p.id)) return;
  const s = stateOf(p);
  const sneaking = p.isSneaking;
  // crouching switches ability (only on the moment they start crouching)
  if (holding && sneaking && !s.wasSneaking) {
    s.mode = 1 - s.mode;
    try {
      p.setDynamicProperty(MODE_KEY, s.mode);
    } catch {
      /* ignore */
    }
    U.sound(p.dimension, "zt.staff.switch", p.location, 1, s.mode === ORBS ? 1.0 : 0.75);
    say(p, chosen(s, tick));
  }
  s.wasSneaking = sneaking;
  if (holding && !s.wasHolding) onEquip(p, s, tick);
  s.wasHolding = holding;
  if (s.resting && tick >= s.ready[SUMMON]) {
    s.resting = false;
    if (holding) {
      U.sound(p.dimension, "zt.staff.ready", p.location);
      say(p, `§b${MODES[SUMMON]} §aready!`);
    }
  }
  if (holding && tick % 20 === 0) U.particle(p.dimension, "zt:staff_spark", tip(p));
}

/** @param {Player} p @param {State} s @param {number} tick */
function onEquip(p, s, tick) {
  say(p, chosen(s, tick) + " §7(crouch to switch, use to cast)");
  // describe the abilities on the staff itself, once
  try {
    const slot = p.getComponent("minecraft:equippable")?.getEquipmentSlot(EquipmentSlot.Mainhand);
    const it = slot?.getItem();
    if (slot && it && it.typeId === ITEM && it.getLore().length === 0) {
      it.setLore([
        "§9Crouch§7: switch ability",
        "§9Use§7: cast it",
        `§b${MODES[ORBS]} §7- ${CFG.orbDamage} damage each`,
        `§b${MODES[SUMMON]} §7- ${CFG.raise.length} fight for you for a minute`,
      ]);
      slot.setItem(it);
    }
  } catch {
    /* ignore */
  }
}

/** Use / right click / long press with the staff. @param {Player} p @returns {boolean} whether it cast anything */
export function onUse(p) {
  if (!holds(p)) return false;
  const s = stateOf(p);
  const now = system.currentTick;
  // (one press can bring both the use and the start-of-use events, a tick or so apart)
  if (now - s.lastUse < 4) return false;
  s.lastUse = now;
  const k = s.mode;
  if (now < s.ready[k]) {
    if (k === SUMMON) say(p, `§b${MODES[k]} §7recharging... §f${seconds(s.ready[k] - now)}`);
    return false;
  }
  if (k === ORBS) castOrbs(p);
  else if (!castSummon(p, now)) return false;
  s.ready[k] = now + (k === ORBS ? CFG.orbRest : CFG.summonRest);
  if (k === SUMMON) s.resting = true;
  try {
    p.startItemCooldown(COOLDOWN_CATEGORY, CFG.orbRest);
  } catch {
    /* ignore */
  }
  try {
    p.playAnimation("animation.zt.staff." + (k === ORBS ? "cast" : "summon"), { blendOutTime: 0.1 });
  } catch {
    /* ignore */
  }
  return true;
}

export function forgetPlayer(id) {
  players.delete(id);
  dismiss(id);
}
/** Their player has fallen, and so do they. @param {string} id */
export function onPlayerDeath(id) {
  dismiss(id);
}

// ---------------------------------------------------------------- Triple Blue Orbs
/** @param {Player} p */
function castOrbs(p) {
  const dim = p.dimension;
  const head = p.getHeadLocation();
  const look = U.norm(p.getViewDirection());
  // the staff's held to one side: the middle orb goes for what's under the crosshair
  let reach = 32;
  try {
    const wall = p.getBlockFromViewDirection({ maxDistance: reach, includePassableBlocks: false, includeLiquidBlocks: false });
    if (wall) reach = Math.min(reach, U.len(U.sub({ x: wall.block.x + 0.5, y: wall.block.y + 0.5, z: wall.block.z + 0.5 }, head)));
    for (const h of p.getEntitiesFromViewDirection({ maxDistance: reach })) if (foe(h.entity)) reach = Math.min(reach, h.distance + 0.4);
  } catch {
    /* straight ahead, then */
  }
  // (with a wall or a monster right before them, the orbs start from their eyes)
  let from = tip(p);
  if (reach < 1.7 || !U.clearLine(dim, head, from)) from = U.add(head, U.scale(look, 0.3));
  const dir = U.norm(U.sub(U.add(head, U.scale(look, Math.max(3, reach))), from));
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
}

// ---------------------------------------------------------------- Summon Undead Allies
/** Circles with the dead still to climb out of them. @type {{ p: Player, dim: Dimension, spots: Vector3[], at: number }[]} */
let rising = [];
/**
 * Every ally up: entity id -> whose it is, and when its time's up. bound: it's tame (until it is, it's tried again).
 * @type {Map<string, { e: Entity, owner: string, until: number, bound: boolean }>}
 */
const allies = new Map();
/** For tests. */
export const allyStates = () => allies;

/** The circles open round the player. @param {Player} p @param {number} now @returns {boolean} false: there's nowhere for them to rise */
function castSummon(p, now) {
  const dim = p.dimension;
  const l = p.location;
  const eyes = p.getHeadLocation();
  const mid = { x: l.x, y: U.groundY(dim, l.x, l.z, l.y + 0.5, 16) ?? l.y, z: l.z };
  /** @type {Vector3[]} */
  const spots = [];
  const apart = (/** @type {Vector3} */ at) => spots.every((o) => U.dist2D(o, at) >= 1.6);
  const seen = (/** @type {Vector3} */ at) => U.clearLine(dim, eyes, { x: at.x, y: at.y + 1, z: at.z });
  for (let i = 0; i < CFG.raise.length; i++) {
    const at = U.freeSpot(dim, mid, CFG.near, CFG.far, { ok: (o) => apart(o) && seen(o), span: 3 }) ?? U.freeSpot(dim, mid, 0, CFG.far, { ok: apart, span: 3 });
    if (at) spots.push(at);
  }
  // (hemmed in, on a stair, on a carpet: where they stand themselves will do)
  if (!spots.length && p.isOnGround) spots.push({ x: l.x, y: l.y, z: l.z });
  if (!spots.length) {
    say(p, "§7There's no room here for them to rise");
    return false;
  }
  for (const at of spots) Necro.circle(dim, at);
  rising.push({ p, dim, spots, at: now + CFG.riseAfter });
  U.sound(dim, "zt.staff.summon", l);
  say(p, "§bRise, and fight for me!");
  return true;
}

/** Makes one theirs: it follows them, and fights their enemies. @param {Entity} e @param {Player} p @returns {boolean} whether it's tame now */
function bind(e, p) {
  let tame = false;
  try {
    const t = e.getComponent("minecraft:tameable");
    if (t && !t.isTamed) t.tame(p);
    tame = !!t?.isTamed;
  } catch {
    tame = false;
  }
  try {
    e.triggerEvent("zt:bind");
  } catch {
    /* ignore */
  }
  return tame;
}

/** One of them climbs out of its circle. @param {Dimension} dim @param {Vector3} at @param {string} type @param {Player} p @param {number} tick */
function raise(dim, at, type, p, tick) {
  let e;
  try {
    e = dim.spawnEntity(type, at);
    e.nameTag = `§b${p.name}'s ${type === ZOMBIE ? "Zombie" : "Skeleton"}`;
    e.setRotation({ x: 0, y: p.getRotation().y });
  } catch {
    if (!e) return;
  }
  allies.set(e.id, { e, owner: p.id, until: tick + CFG.life, bound: bind(e, p) });
  U.particle(dim, "zt:soul_burst", { x: at.x, y: at.y + 0.9, z: at.z });
  const it = e;
  system.runTimeout(() => {
    if (U.isValid(it)) Necro.equip(it, [["slot.weapon.mainhand", type === ZOMBIE ? "iron_sword" : "bow"]]);
  }, 2);
}

/** Lets a player's allies go: all but the newest few. @param {string} id @param {number} [keep] */
function dismiss(id, keep = 0) {
  const theirs = [...allies].filter(([, a]) => a.owner === id);
  for (const [k, a] of theirs.slice(0, Math.max(0, theirs.length - keep))) {
    allies.delete(k);
    Necro.crumble(a.e);
  }
  if (!keep) rising = rising.filter((r) => r.p.id !== id);
}

/** @param {Entity} e */
function living(e) {
  try {
    return (e.getComponent("minecraft:health")?.currentValue ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Each ally: gone with its time or with its player, brought along when it's left behind. @param {number} tick @param {Player[]} people */
function alliesTick(tick, people) {
  for (const [id, a] of [...allies]) {
    if (!U.isValid(a.e)) {
      allies.delete(id);
      continue;
    }
    const p = people.find((o) => o.id === a.owner);
    if (tick >= a.until || !p || !living(p) || p.dimension.id !== a.e.dimension.id) {
      allies.delete(id);
      Necro.crumble(a.e);
      continue;
    }
    if (!a.bound) a.bound = bind(a.e, p);
    const l = a.e.location;
    if (U.len(U.sub(p.location, l)) > CFG.leash) {
      const at = U.freeSpot(a.e.dimension, p.location, 1.5, 4, { span: 3 });
      if (at) {
        U.particle(a.e.dimension, "zt:soul_burst", { x: l.x, y: l.y + 1, z: l.z });
        try {
          a.e.teleport(at);
          U.particle(a.e.dimension, "zt:soul_burst", { x: at.x, y: at.y + 1, z: at.z });
        } catch {
          /* it stays where it is */
        }
      }
    }
    // (its last few seconds show)
    if (a.until - tick <= 80) U.particle(a.e.dimension, "zt:staff_spark", U.centerOf(a.e));
  }
}

/** Finds any the world was loaded with, or that came by a command: they're their tamer's, or whoever's nearest. @param {number} tick @param {Player[]} people */
function scan(tick, people) {
  const done = new Set();
  for (const p of people) {
    const dim = p.dimension;
    if (done.has(dim.id)) continue;
    done.add(dim.id);
    for (const type of [ZOMBIE, SKELETON]) {
      for (const e of dim.getEntities({ type })) {
        if (allies.has(e.id) || !living(e)) continue;
        let owner;
        try {
          owner = e.getComponent("minecraft:tameable")?.tamedToPlayerId;
        } catch {
          owner = undefined;
        }
        owner ??= dim.getPlayers({ location: e.location, maxDistance: 16, closest: 1 })[0]?.id;
        allies.set(e.id, { e, owner: owner ?? "", until: tick + CFG.life, bound: false });
      }
    }
  }
}

// ---------------------------------------------------------------- their arrows
/** A Skeleton Ally loosed its bow: the shot becomes a blue arrow flown from here, at what it was loosed at. @param {Entity} shot */
export function onShot(shot) {
  let owner;
  let at;
  let v;
  let dim;
  try {
    owner = shot.getComponent("minecraft:projectile")?.owner;
    at = shot.location;
    v = shot.getVelocity();
    dim = shot.dimension;
  } catch {
    return;
  }
  try {
    shot.remove();
  } catch {
    /* ignore */
  }
  const by = owner && U.isValid(owner) ? owner : undefined;
  const dir = Bullets.aimed(dim, Bullets.SOUL, at, v, by, { hits: foe, likely: (e) => e.matches({ families: ["monster"] }) });
  if (dir) Bullets.fire(dim, Bullets.SOUL, at, dir, CFG.arrowSpeed, by, CFG.arrowDamage, { pop: "zt:staff_spark", points: true, hits: foe });
}
/** A shot that landed before it was swapped (so close that it hit at once) hurts all the same. @param {Dimension} dim @param {Vector3} at @param {Entity} [hit] @param {Entity} [source] */
export function onShotHit(dim, at, hit, source) {
  U.particle(dim, "zt:staff_spark", at);
  if (hit && U.isValid(hit) && foe(hit)) U.hurt(hit, CFG.arrowDamage, source);
}

// ---------------------------------------------------------------- each tick
/** @param {number} tick */
export function staffTick(tick) {
  const people = world.getAllPlayers();
  for (const p of people) {
    try {
      tickPlayer(p, tick);
    } catch (err) {
      console.warn("[Necromancer's Staff] " + err);
    }
  }
  if (rising.length) {
    const now = rising.filter((r) => tick >= r.at);
    rising = rising.filter((r) => tick < r.at);
    for (const { p, dim, spots } of now) {
      if (!U.isValid(p) || p.dimension.id !== dim.id) continue;
      CFG.raise.forEach((type, i) => raise(dim, spots[i % spots.length], type, p, tick));
      dismiss(p.id, CFG.cap);
    }
  }
  if (tick % 40 === 21) scan(tick, people);
  if (allies.size && tick % 10 === 0) alliesTick(tick, people);
}
