// The Slingshot: a stick, a string and a piece of leather, put together in the inventory's own 2 x 2 grid.
//   Hold use, let go -> it's drawn in 0.6 seconds, and shoots as it's let go of. Let go of sooner, or only tapped, it goes on
//                       being drawn, and shoots by itself the moment it is: there's no wrong way to do it on a touch screen
//   Crouch           -> what it shoots, of what they've got with them (what's in the other hand goes first)
// Copper Nuggets and Amethyst Shards fly far, Iron Nuggets not so far, and Gold Nuggets not far at all. Resin hardly hurts, but
// whoever it hits is stuck in it (stuck.js).
//
// Where a shot goes, whom it meets and what it does to them is all worked out here, a step a tick, as with the glowing bullets
// (bullets.js). The game's own projectile flies along with it, for everyone to see. (In 1.20.0 it was left to that one, and to the
// game's telling of what it had hit: and in a real world no shot did any harm.)
//
// Its own enchants (enchants.js): Force (it hits harder), Ricochet (a shot glances off so many blocks on its way), and Shatter
// (where it ends it breaks into five splinters, which do half as much as what was shot).
import { Direction, EquipmentSlot, GameMode, system, world } from "@minecraft/server";
import { foe } from "./allies.js";
import { reaches } from "./arena_boss.js";
import * as Bodies from "./bodies.js";
import * as Bullets from "./bullets.js";
import * as Enchants from "./enchants.js";
import * as Stuck from "./stuck.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("@minecraft/server").EntityDamageSource} EntityDamageSource */
/** @typedef {Enchants.Levels} Levels */

export const ITEM = "zt:slingshot";
const SHOT = "zt:sling_";
const PLAYER = "minecraft:player";

/**
 * What it shoots. damage: in half hearts; speed: blocks a tick; falls: how much faster each tick (the same in gen_slingshot_data.py); far: how that's put in a word;
 * flat: how far off it still hits what's aimed at, more or less (the AI Players go by it); stick: how long it holds whoever it hits (ticks)
 * @typedef {{ id: string, item: string, name: string, many: string, damage: number, speed: number, far: string, flat: number, stick?: number, falls: number,
 *   color: { red: number, green: number, blue: number } }} Ammo
 */
/** @type {Ammo[]} */
export const AMMO = [
  { id: "copper", item: "minecraft:copper_nugget", name: "Copper Nugget", many: "Copper Nuggets", damage: 3, speed: 2.6, far: "long range", flat: 34, falls: 0.04,
    color: { red: 0.88, green: 0.47, blue: 0.32 } },
  { id: "iron", item: "minecraft:iron_nugget", name: "Iron Nugget", many: "Iron Nuggets", damage: 4, speed: 1.9, far: "mid range", flat: 22, falls: 0.05,
    color: { red: 0.82, green: 0.82, blue: 0.84 } },
  { id: "gold", item: "minecraft:gold_nugget", name: "Gold Nugget", many: "Gold Nuggets", damage: 5, speed: 1.3, far: "low range", flat: 12, falls: 0.06,
    color: { red: 1, green: 0.8, blue: 0.22 } },
  { id: "amethyst", item: "minecraft:amethyst_shard", name: "Amethyst Shard", many: "Amethyst Shards", damage: 6, speed: 2.6, far: "long range", flat: 34, falls: 0.04,
    color: { red: 0.72, green: 0.48, blue: 0.98 } },
  { id: "resin", item: "minecraft:resin_clump", name: "Resin Clump", many: "Resin Clumps", damage: 1, speed: 1.9, far: "mid range", flat: 22, falls: 0.05, stick: Stuck.CFG.ticks,
    color: { red: 1, green: 0.52, blue: 0.1 } },
];
const BY_ITEM = new Map(AMMO.map((a) => [a.item, a]));

export const CFG = {
  // drawn in 0.6 seconds (ticks)
  draw: 12,
  // each bounce takes something off its speed
  bounce: 0.8,
  // and so does the air, each tick, and water (the same in gen_slingshot_data.py); and it doesn't fly for longer than this (ticks)
  drag: { air: 0.99, water: 0.7 },
  life: 200,
  // the splinters: how many, how fast (blocks a tick) and how far, how much of the damage, how wide they fly apart (degrees), how near one has to come
  shards: { n: 5, speed: 0.95, far: 7, share: 0.5, apart: [22, 58], drop: 3, r: 0.3 },
  // fewer left than this, and it says so
  few: 5,
};

/** p: who draws it; since: when they began; held: they haven't let go of it yet @typedef {{ p: Player, since: number, held: boolean, slot: number, ready: boolean }} Draw */
/** @type {Map<string, Draw>} */
const draws = new Map();
/** What each player has chosen, and how they stood a tick ago. @type {Map<string, { pick: number, sneaking: boolean, holding: boolean }>} */
const hands = new Map();
/** by: who shot it; left: how many bounces it has still; way: how it was loosed; at: when that was @typedef {{ by: Entity, ammo: Ammo, levels: Levels, left: number, speed: number, way: Vector3, at: number }} Shot */
/**
 * One in the air. pos: where it is; vel: how it's going (blocks a tick); e: the projectile that's seen; led: that doesn't fly by itself;
 * lost: how long it's been gone (ticks); mount: what whoever shot it is riding
 * @typedef {Shot & { dim: Dimension, pos: Vector3, vel: Vector3, e?: Entity, led: boolean, lost: number, mount?: string }} Flight
 */
/** What's in the air, by the projectile's id. @type {Map<string, Flight>} */
const flying = new Map();
/** Whom a shot has hurt just now: whose it was, and when. @type {Map<string, { by: string, at: number }>} */
const struck = new Map();
/** One that's gone to pieces. @typedef {{ shot: Shot, dim: Dimension, from: Vector3, shards: { dir: Vector3, end: number, done: boolean }[], t: number, hit: Set<string>, near: Entity[] }} Burst */
/** @type {Set<Burst>} */
const bursts = new Set();
/** For tests. */
export const state = { draws, flying, bursts, hands };

/** @param {string | undefined} type */
export const isShot = (type) => !!type?.startsWith(SHOT);

// =============================================================================
// What it shoots
// =============================================================================
/** @param {Player} p */
function creative(p) {
  try {
    return p.getGameMode() === GameMode.Creative;
  } catch {
    return false;
  }
}
/** @param {Entity} e @param {EquipmentSlot} slot */
function inHand(e, slot = EquipmentSlot.Mainhand) {
  try {
    return e.getComponent("minecraft:equippable")?.getEquipment(slot);
  } catch {
    return undefined;
  }
}
/** @param {Player} p */
const holds = (p) => inHand(p)?.typeId === ITEM;

/** What of it a player has with them: how much of each, and what's in their other hand. @param {Player} p */
function carried(p) {
  /** @type {Map<Ammo, number>} */
  const many = new Map();
  /** What comes first in their inventory. @type {Ammo | undefined} */
  let first;
  const bag = p.getComponent("minecraft:inventory")?.container;
  for (let i = 0; i < (bag?.size ?? 0); i++) {
    const it = bag?.getItem(i);
    const a = it && BY_ITEM.get(it.typeId);
    if (!a) continue;
    first ??= a;
    many.set(a, (many.get(a) ?? 0) + it.amount);
  }
  const other = inHand(p, EquipmentSlot.Offhand);
  const off = other && BY_ITEM.get(other.typeId);
  if (off) many.set(off, (many.get(off) ?? 0) + (other?.amount ?? 0));
  return { many, first, off };
}
/** What they'd shoot now. @param {Player} p @returns {Ammo | undefined} */
export function loaded(p) {
  const { many, first, off } = carried(p);
  const chosen = AMMO[hand(p).pick];
  return off ?? (many.has(chosen) || creative(p) ? chosen : first);
}
/** One of it is used up. @param {Player} p @param {Ammo} a @returns {number} how many are left */
function spend(p, a) {
  if (creative(p)) return Infinity;
  const eq = p.getComponent("minecraft:equippable");
  const off = eq?.getEquipment(EquipmentSlot.Offhand);
  if (eq && off?.typeId === a.item) {
    const last = off.amount <= 1;
    if (!last) off.amount--;
    eq.setEquipment(EquipmentSlot.Offhand, last ? undefined : off);
  } else {
    const bag = p.getComponent("minecraft:inventory")?.container;
    for (let i = 0; i < (bag?.size ?? 0); i++) {
      const it = bag?.getItem(i);
      if (it?.typeId !== a.item) continue;
      if (it.amount > 1) {
        it.amount--;
        bag?.setItem(i, it);
      } else bag?.setItem(i, undefined);
      break;
    }
  }
  return carried(p).many.get(a) ?? 0;
}

const KEY = "zt:sling_ammo";
/** @param {Player} p */
function hand(p) {
  let h = hands.get(p.id);
  if (!h) {
    let pick = 0;
    try {
      pick = Number(p.getDynamicProperty(KEY) ?? 0);
    } catch {
      /* the first, then */
    }
    h = { pick: AMMO[pick] ? pick : 0, sneaking: false, holding: false };
    hands.set(p.id, h);
  }
  return h;
}

/** @param {Player} p @param {string} text */
const say = (p, text) => U.actionbar(p, `§6§lSlingshot §r§8» ${text}`);
/** What's in it, and how much of that there is. @param {Player} p @param {Ammo} a */
const told = (p, a) => `§e${a.name}${creative(p) ? "" : ` §7x${carried(p).many.get(a) ?? 0}`}`;
const NOTHING = "§7Nothing to shoot. It takes Copper, Iron or Gold Nuggets, Amethyst Shards or Resin Clumps";

/** The next of what they've got with them. @param {Player} p */
function change(p) {
  const h = hand(p);
  const { many, first, off } = carried(p);
  const has = (/** @type {number} */ k) => creative(p) || many.has(AMMO[k]);
  if (!creative(p) && !many.size) return say(p, NOTHING);
  // (after what it'd shoot now: what they chose once may have run out)
  const from = has(h.pick) || !first ? h.pick : AMMO.indexOf(first);
  for (let k = 1; k <= AMMO.length; k++) {
    const next = (from + k) % AMMO.length;
    if (!has(next)) continue;
    h.pick = next;
    break;
  }
  try {
    p.setDynamicProperty(KEY, h.pick);
  } catch {
    /* it's remembered till they leave */
  }
  const a = AMMO[h.pick];
  U.sound(p.dimension, "zt.slingshot.switch", p.location, 1, 0.9 + h.pick * 0.08);
  say(p, off && off !== a ? `${told(p, a)} §7(the ${off.many} in your other hand go first)` : `${told(p, a)} §7${hearts(a.damage)}, ${a.far}`);
}
/** @param {number} n in half hearts */
export const hearts = (n) => (n === 1 ? "half a heart" : n === 2 ? "1 heart" : `${n / 2} hearts`);

// =============================================================================
// Drawing it
// =============================================================================
/** Use, with the slingshot in hand. @param {Player} p @param {boolean} begun they've begun to use it, and there'll be an end to that (or else it was a tap, as far as anyone knows) */
export function onUse(p, begun) {
  const now = system.currentTick;
  const was = draws.get(p.id);
  // (one press can tell of itself twice)
  if (was) {
    if (begun) was.held = true;
    return;
  }
  if (!holds(p)) return;
  if (!loaded(p)) {
    say(p, NOTHING);
    return;
  }
  draws.set(p.id, { p, since: now, held: begun, slot: p.selectedSlotIndex, ready: false });
  U.sound(p.dimension, "zt.slingshot.draw", p.location, 1, U.rand(0.95, 1.08));
  gesture(p, "animation.zt.slingshot.draw");
  if (!begun) pulls(p, CFG.draw);
}

/** They've let go of it, or can't go on. @param {Player} p */
export function onLetGo(p) {
  const d = draws.get(p.id);
  if (!d?.held) return;
  d.held = false;
  const left = CFG.draw - (system.currentTick - d.since);
  if (left > 0) pulls(p, left);
  else shoot(d);
}

/** It's drawn by itself from here on: the pouch goes by this (attachables/slingshot.json). @param {Player} p @param {number} ticks */
function pulls(p, ticks) {
  try {
    p.startItemCooldown("zt_sling_pull", ticks);
  } catch {
    /* it's drawn all the same */
  }
}
/** @param {Player} p @param {string} anim */
function gesture(p, anim) {
  try {
    p.playAnimation(anim, { blendOutTime: 0.1 });
  } catch {
    /* they stand still, then */
  }
}

/** @param {Draw} d */
function shoot(d) {
  const { p } = d;
  draws.delete(p.id);
  const it = inHand(p);
  if (it?.typeId !== ITEM) return;
  const a = loaded(p);
  gesture(p, "animation.zt.slingshot.loose");
  if (!a) {
    say(p, NOTHING);
    return;
  }
  const look = U.norm(p.getViewDirection());
  const head = p.getHeadLocation();
  // (right before a wall, or somebody, it starts from their eyes)
  const clear = U.clearLine(p.dimension, head, U.add(head, U.scale(look, 1)));
  const from = U.add(head, U.scale(look, clear ? 0.6 : 0.1));
  loose(p, a, { x: from.x, y: from.y - 0.1, z: from.z }, look, Enchants.read(it));
  const left = spend(p, a);
  if (wear(p)) say(p, "§cIt broke!");
  else if (!left) say(p, `§cThat was your last ${a.name}`);
  else if (left < CFG.few) say(p, `§e${left} ${left === 1 ? a.name : a.many} left`);
}

/** A shot wears it out a little. @param {Player} p @returns {boolean} it broke */
function wear(p) {
  if (creative(p)) return false;
  try {
    const slot = p.getComponent("minecraft:equippable")?.getEquipmentSlot(EquipmentSlot.Mainhand);
    const it = slot?.getItem();
    const c = it?.getComponent("minecraft:durability");
    if (!slot || !it || !c) return false;
    const spared = Enchants.own(it).unbreaking ?? 0;
    if (spared && !U.chance(1 / (spared + 1))) return false;
    if (c.damage + 1 >= c.maxDurability) {
      slot.setItem(undefined);
      U.sound(p.dimension, "random.break", p.location);
      return true;
    }
    c.damage++;
    slot.setItem(it);
  } catch {
    /* it stays as it is */
  }
  return false;
}

/** @param {number} tick */
function drawing(tick) {
  for (const d of [...draws.values()]) {
    const { p } = d;
    if (!U.isValid(p) || !holds(p) || p.selectedSlotIndex !== d.slot) {
      draws.delete(p.id);
      if (U.isValid(p)) gesture(p, "animation.zt.player.reset");
      continue;
    }
    if (tick - d.since < CFG.draw) continue;
    if (!d.held) shoot(d);
    else if (!d.ready) {
      d.ready = true;
      U.sound(p.dimension, "zt.slingshot.ready", p.location);
    }
  }
}

/** Crouching changes what it shoots; and it tells who takes it up what there is to know. @param {Player} p */
function handle(p) {
  const holding = holds(p);
  if (!holding && !hands.has(p.id)) return;
  const h = hand(p);
  const sneaking = p.isSneaking;
  if (holding && !h.holding) takenUp(p);
  else if (holding && sneaking && !h.sneaking && !draws.has(p.id)) change(p);
  h.holding = holding;
  h.sneaking = sneaking;
}
/** @param {Player} p */
function takenUp(p) {
  const a = loaded(p);
  say(p, a ? `${told(p, a)} §7(hold to draw, let go to shoot, crouch to switch)` : NOTHING);
  try {
    const slot = p.getComponent("minecraft:equippable")?.getEquipmentSlot(EquipmentSlot.Mainhand);
    const it = slot?.getItem();
    if (!slot || it?.typeId !== ITEM || Enchants.others(it).length) return;
    Enchants.relore(it, U.lore(["§6Hold use§7: draw it, let go to shoot", "§6Crouch§7: switch ammo", ...AMMO.map((x) => `§e${x.name}§7: ${hearts(x.damage)}, ${x.far}${x.stick ? ", sticky" : ""}`)]));
    slot.setItem(it);
  } catch {
    /* it's not written on */
  }
}

// =============================================================================
// What flies
// =============================================================================
/** How many of them nobody could see. */
let unseen = 0;
/** One is on its way. @param {Dimension} dim @param {Vector3} from @param {Shot} shot */
function launch(dim, from, shot) {
  const vel = U.scale(shot.way, shot.speed);
  /** @type {Flight} */
  const f = { ...shot, dim, pos: from, vel, led: false, lost: 0, mount: ridden(shot.by) };
  let id = `unseen ${unseen++}`;
  try {
    const e = dim.spawnEntity(SHOT + shot.ammo.id, from);
    id = e.id;
    f.e = e;
    f.led = true;
    const c = e.getComponent("minecraft:projectile");
    if (c) {
      if (U.isValid(shot.by)) c.owner = shot.by;
      c.shoot(vel);
      f.led = false;
    }
  } catch {
    /* it flies all the same: nobody sees it, or else it's led along */
  }
  flying.set(id, f);
}
/** @param {Entity} by */
function ridden(by) {
  try {
    return by.getComponent("minecraft:riding")?.entityRidingOn?.id;
  } catch {
    return undefined;
  }
}

/** Somebody shoots: a player, or one of the AI Players. @param {Entity} by @param {Ammo} ammo @param {Vector3} from @param {Vector3} way (one long) @param {Levels} levels */
export function loose(by, ammo, from, way, levels) {
  launch(by.dimension, from, { by, ammo, levels, left: levels.ricochet ?? 0, speed: ammo.speed, way, at: system.currentTick });
  U.sound(by.dimension, "zt.slingshot.shoot", from, 1, U.rand(0.92, 1.1));
}

/** Some that it stops at though they don't live: a fist that's been thrown, a shard of Magmatizm's, a crystal. */
const LIFELESS = new Set(["zt:iron_fist", "zt:magma_shard", "zt:soul_magma_shard", "minecraft:ender_crystal"]);
/** Would it stop at them, whether it hurts them or not? @param {Flight} f @param {Entity} e */
function inItsWay(f, e) {
  if (!U.isValid(e) || e.id === f.by.id || e.id === f.mount || isShot(e.typeId)) return false;
  if (LIFELESS.has(e.typeId)) return true;
  try {
    if (e.typeId === PLAYER) return /** @type {Player} */ (e).getGameMode() !== GameMode.Spectator;
    return (e.getComponent("minecraft:health")?.currentValue ?? 0) > 0 && !e.matches({ families: ["inanimate"] });
  } catch {
    return false;
  }
}
/** May it hurt them? @param {Entity} by @param {Entity} e */
function mayHit(by, e) {
  if (!U.isValid(e) || e.id === by.id) return false;
  return e.typeId !== PLAYER || (by.typeId === PLAYER ? world.gameRules.pvp : true);
}

/** @type {Partial<Record<Direction, Vector3>>} */
const OUT = {
  [Direction.Up]: { x: 0, y: 1, z: 0 }, [Direction.Down]: { x: 0, y: -1, z: 0 }, [Direction.North]: { x: 0, y: 0, z: -1 },
  [Direction.South]: { x: 0, y: 0, z: 1 }, [Direction.West]: { x: -1, y: 0, z: 0 }, [Direction.East]: { x: 1, y: 0, z: 0 },
};

/** What's at a place: nothing where the world isn't loaded, or ends. @param {Dimension} dim @param {Vector3} at */
function blockAt(dim, at) {
  try {
    return dim.getBlock(at);
  } catch {
    return undefined;
  }
}
/** The first wall on its way, if there's one. @param {Dimension} dim @param {Vector3} from @param {Vector3} way @param {number} far */
function wallBefore(dim, from, way, far) {
  try {
    return dim.getBlockFromRay(from, way, { maxDistance: far, includeLiquidBlocks: false, includePassableBlocks: false });
  } catch {
    return undefined;
  }
}
/** A tick's worth of its way. @param {Flight} f @returns {boolean} it's still flying */
function fly(f) {
  const { dim, pos, vel, ammo } = f;
  const far = U.len(vel);
  const way = U.norm(vel);
  const here = blockAt(dim, pos);
  // (out of the world's loaded part it's gone; over its top it may come down again)
  if (!here && pos.y < dim.heightRange.max) return false;
  const wall = wallBefore(dim, pos, way, far);
  const at = wall && { x: wall.block.x + wall.faceLocation.x, y: wall.block.y + wall.faceLocation.y, z: wall.block.z + wall.faceLocation.z };
  const met = Bodies.firstMet(dim, pos, way, at ? Math.min(far, U.len(U.sub(at, pos))) : far, (e) => inItsWay(f, e));
  if (met) {
    hits(f, met.e, U.add(pos, U.scale(way, met.far)), way);
    return false;
  }
  if (wall && at) {
    glances(f, at, OUT[wall.face] ?? { x: 0, y: 1, z: 0 }, way);
    return false;
  }
  f.pos = U.add(pos, vel);
  const slowed = U.scale(vel, here?.isLiquid ? CFG.drag.water : CFG.drag.air);
  f.vel = { ...slowed, y: slowed.y - ammo.falls };
  if (!U.isValid(f.e)) {
    // (the one that's seen has gone, or there never was one: then there's a trail of chips)
    if (f.lost++) U.particle(dim, "zt:sling_hit", f.pos, { color: ammo.color, size: 0.1 });
  } else if (f.led) f.e?.teleport(f.pos);
  return true;
}
/** @param {number} tick */
function flight(tick) {
  for (const [id, f] of [...flying]) {
    if (f.at === tick) continue;
    let on = false;
    flying.delete(id);
    try {
      on = tick - f.at < CFG.life && fly(f);
    } catch (err) {
      U.trouble("a slingshot's shot", err);
    }
    if (on) flying.set(id, f);
    else ended(f);
  }
}
/** The one that was seen is taken away. @param {Flight} f */
function ended(f) {
  try {
    if (U.isValid(f.e)) f.e?.remove();
  } catch {
    /* it's gone already */
  }
}

/** Who else is to know whom one of them has hit (main.js). @type {(hit: Entity, by: Entity, at: Vector3, type: string) => void} */
let tell = () => {};
/** @param {typeof tell} fn */
export const onStruck = (fn) => {
  tell = fn;
};
/** It's hit somebody. @param {Shot & { dim: Dimension }} shot @param {Entity} e @param {Vector3} at @param {Vector3} way how it was going (one long) */
function hits(shot, e, at, way) {
  const { ammo, levels, by, dim } = shot;
  if (mayHit(by, e)) strike(shot, e, ammo.damage + (levels.force ? Enchants.POWER.force[levels.force - 1].more : 0), way, ammo.stick);
  lands(dim, at, ammo, 1);
  // (they fly on, past whoever it was)
  if (levels.shatter) shatter(shot, dim, at, way, e);
  tell(e, by, at, SHOT + ammo.id);
}
/** It's hit a wall: it glances off it, if it may, or else that's the end of it. @param {Shot & { dim: Dimension }} shot @param {Vector3} at @param {Vector3} off which way the wall looks @param {Vector3} way */
function glances(shot, at, off, way) {
  const { ammo, levels, dim } = shot;
  const turned = U.norm(U.sub(way, U.scale(off, 2 * (way.x * off.x + way.y * off.y + way.z * off.z))));
  if (shot.left > 0) {
    lands(dim, at, ammo, 0.4);
    U.sound(dim, "zt.slingshot.ricochet", at, 1, U.rand(0.9, 1.15));
    const { by, speed } = shot;
    launch(dim, U.add(at, U.add(U.scale(off, 0.2), U.scale(turned, 0.1))), { by, ammo, levels, left: shot.left - 1, speed: Math.max(0.7, speed * CFG.bounce), way: turned, at: system.currentTick });
    return;
  }
  lands(dim, at, ammo, 1);
  if (levels.shatter) shatter(shot, dim, U.add(at, U.scale(off, 0.15)), U.norm(U.add(turned, U.scale(off, 0.6))));
}

/**
 * The game says that one of them has hit somebody. As a rule that's known here by then, or it will be right away; but there are
 * things that only the game knows to be in the way (a boat, a stand for armor).
 * @param {import("@minecraft/server").ProjectileHitBlockAfterEvent | import("@minecraft/server").ProjectileHitEntityAfterEvent} ev
 * @param {Entity} [hit] whom; none: a block (and where the walls are is known here)
 */
export function onShotHit(ev, hit) {
  let id = "";
  try {
    id = ev.projectile.id;
  } catch {
    /* it's gone: whatever it's hit will be found here */
  }
  const f = flying.get(id);
  if (!f || !hit || !U.isValid(hit) || hit.id === f.by.id || hit.id === f.mount) return;
  // (not what the pack itself puts about that nobody's to run into: lights, clouds, flames)
  if (hit.typeId.startsWith("zt:") && !inItsWay(f, hit)) return;
  flying.delete(id);
  ended(f);
  hits(f, hit, ev.location, U.norm(f.vel));
}

/** Titans that nothing that's shot can hurt any more, once one of these is so (and their files have it that way for arrows). @type {Record<string, string[]>} */
const HARDENED = { "zt:zombie_titan": ["zt:armed", "zt:enraged"], "zt:skeleton_titan": ["zt:enraged"], "zt:creeper_titan": ["zt:enraged"] };
/** @param {Entity} e */
function hardened(e) {
  try {
    return !!HARDENED[e.typeId]?.some((prop) => e.getProperty(prop) === true);
  } catch {
    return false;
  }
}

/** @param {Shot} shot @param {Entity} e @param {number} amount @param {Vector3} way @param {number} [sticks] */
function strike(shot, e, amount, way, sticks) {
  if (hardened(e) || Bullets.shielded(e, way)) return;
  // (as a blow of whoever shot it: that's what's sure to hurt. What it really was: asShot)
  struck.set(e.id, { by: shot.by.id, at: system.currentTick });
  U.hurt(e, amount, shot.by);
  if (Bullets.guarded(e)) return;
  if (sticks) Stuck.stick(e, sticks);
  else U.knock(e, way.x, way.z, 0.25, 0.1);
}
/**
 * What's hurt somebody, for whoever wants to know: if it was one of these shots, that's not a blow (a weapon that sets what it hits
 * on fire has nothing to do with it), but something that was shot (and what helps against arrows helps against it).
 * @param {Entity} e @param {EntityDamageSource} source @returns {EntityDamageSource}
 */
export function asShot(e, source) {
  const s = struck.get(e.id);
  if (!s || system.currentTick - s.at > 1 || source.cause !== "entityAttack" || source.damagingEntity?.id !== s.by) return source;
  return { cause: /** @type {any} */ ("projectile"), damagingEntity: source.damagingEntity };
}

/** Chips of it fly. @param {Dimension} dim @param {Vector3} at @param {Ammo} ammo @param {number} size */
function lands(dim, at, ammo, size) {
  U.particle(dim, "zt:sling_hit", at, { color: ammo.color, size });
  if (size >= 1) U.sound(dim, "zt.slingshot.hit", at, 1, U.rand(0.9, 1.15));
}

/** It goes to pieces, and they fly apart the way it was going. @param {Shot} shot @param {Dimension} dim @param {Vector3} at @param {Vector3} way @param {Entity} [struck] who's had it already */
function shatter(shot, dim, at, way, struck) {
  const { n, speed, far, apart, drop } = CFG.shards;
  const side = Math.abs(way.y) > 0.95 ? { x: 1, y: 0, z: 0 } : U.norm({ x: -way.z, y: 0, z: way.x });
  const up = { x: side.y * way.z - side.z * way.y, y: side.z * way.x - side.x * way.z, z: side.x * way.y - side.y * way.x };
  const turn = Math.random();
  const shards = Array.from({ length: n }, (_, k) => {
    const a = ((k + turn) / n) * Math.PI * 2;
    const wide = U.rand(apart[0], apart[1]) * U.DEG;
    const out = U.add(U.scale(side, Math.cos(a)), U.scale(up, Math.sin(a)));
    const dir = U.norm(U.add(U.scale(way, Math.cos(wide)), U.scale(out, Math.sin(wide))));
    const end = reaches(dim, at, dir, far);
    U.particle(dim, "zt:sling_shard", at, { dir, speed: speed * 20, life: Math.max(0.05, end / speed / 20), drop, color: shot.ammo.color });
    return { dir, end, done: false };
  });
  U.sound(dim, "zt.slingshot.shatter", at, 1, U.rand(0.92, 1.1));
  const near = U.livingAround(dim, at, far + 3).filter((e) => e.id !== struck?.id && mayHit(shot.by, e) && hurtable(shot.by, e, struck));
  bursts.add({ shot, dim, from: at, shards, t: 0, hit: new Set(), near });
}
/** The splinters go everywhere: somebody's pets, villagers and golems are spared, unless one of them's what they shot at. @param {Entity} by @param {Entity} e @param {Entity} [struck] */
const hurtable = (by, e, struck) => e.typeId === PLAYER || e.typeId === struck?.typeId || (foe(e) && e.typeId !== by.typeId);

/** Where a splinter is, so many ticks on. @param {Burst} b @param {{ dir: Vector3 }} s @param {number} t */
function spot(b, s, t) {
  const gone = CFG.shards.speed * t;
  return { x: b.from.x + s.dir.x * gone, y: b.from.y + s.dir.y * gone - CFG.shards.drop * (t / 20) ** 2, z: b.from.z + s.dir.z * gone };
}
/** @param {Burst} b */
function splinters(b) {
  const { speed, share, r } = CFG.shards;
  const { ammo } = b.shot;
  const from = b.t++;
  for (const s of b.shards) {
    if (s.done) continue;
    const a = spot(b, s, from);
    const to = spot(b, s, Math.min(b.t, s.end / speed));
    for (const e of b.near) {
      if (b.hit.has(e.id) || !U.isValid(e)) continue;
      const body = U.bodySize(e);
      const l = e.location;
      const mid = { x: l.x, y: Math.max(l.y, Math.min(l.y + body.h, (a.y + to.y) / 2)), z: l.z };
      if (U.distToSegment(mid, a, to) > body.r + r) continue;
      b.hit.add(e.id);
      s.done = true;
      strike(b.shot, e, ammo.damage * share, s.dir, ammo.stick && ammo.stick * share);
      lands(b.dim, mid, ammo, 0.5);
      break;
    }
    if (s.done || b.t * speed < s.end) continue;
    s.done = true;
    lands(b.dim, to, ammo, 0.2);
  }
  return b.shards.some((s) => !s.done);
}

// =============================================================================
/** @param {number} tick */
export function slingshotTick(tick) {
  for (const p of world.getAllPlayers()) handle(p);
  if (flying.size) flight(tick);
  if (draws.size) drawing(tick);
  for (const b of bursts) {
    let going = false;
    try {
      going = splinters(b);
    } catch (err) {
      U.trouble("a slingshot's splinters", err);
    }
    if (!going) bursts.delete(b);
  }
  if (tick % 100 === 0) for (const [id, s] of struck) if (tick - s.at > 1) struck.delete(id);
  Stuck.stuckTick(tick);
}

/** @param {string} id */
export function forget(id) {
  draws.delete(id);
  hands.delete(id);
  Stuck.release(id);
}
/** @param {string} id */
export function onPlayerDeath(id) {
  draws.delete(id);
  Stuck.release(id);
}
