// The Necromancer, the miniboss at the top of the Dungeon Tower, and on the fifth floor of the Dread
// Tower (tower.js raises him there; a spawn egg calls him up anywhere). 150 health, and a black staff with a blue orb floating at its tip.
// By turns he
//   shoots blue orbs off the staff, one at a time, or three in a fan once half his health is gone;
//   summons armored undead, two to four at a time, out of blue circles on the floor;
//   and, when someone's had him cornered for a second (or nobody's been in his sight for a few),
//   is gone in a burst of souls and back again somewhere better.
// The game walks him about, keeping his distance; what he does from there is decided here. Nothing
// of the dungeon's hurts another of its own. When he dies he's drawn up into the air, his orb
// bursts, he falls in on himself with the dead he raised, and he leaves what he carried.
//
// Also here, for the floors of both towers as well as for him, the Dread Lich (dread_lich.js) and
// the staffs they leave: how the armored undead rise, in blue or in green, and how they fall.
import { BlockVolume, ItemStack, system, world } from "@minecraft/server";
import * as Bullets from "./bullets.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const TYPE = "zt:necromancer";
export const CORPSE = "zt:necromancer_corpse";
export const ZOMBIE = "zt:armored_zombie";
export const SKELETON = "zt:armored_skeleton";
/** The Dread Tower's own: a tier of armor for each of its floors, and a knight half as big again. */
export const DREAD_ZOMBIE = "zt:dread_zombie";
export const DREAD_SKELETON = "zt:dread_skeleton";
export const DREAD_KNIGHT = "zt:dread_knight";
/** The rune in the middle of each floor: the Dungeon Tower's, the Dread Tower's. */
export const RUNE = "zt:dungeon_rune";
export const DREAD_RUNE = "zt:dread_rune";
/** What he leaves behind (staff.js): his staff. */
export const STAFF = "zt:necromancer_staff";
export const HP = 150;
/** What fights for a tower's floor carries the first tag, what he summoned the second. */
export const TOWER_TAG = "zt_tower";
export const RAISED_TAG = "zt_raised";

/** zt:anim, as his animation controller knows it. */
export const ANIM = { NONE: 0, CAST: 1, SUMMON: 2, VANISH: 3, APPEAR: 4, LAUGH: 5 };
/**
 * His chambers, by the kind of rune in them: which floor it is (counting from 0), how far out from
 * the rune it goes, and how well armored the dead he summons there are (and are, once he's low).
 * @type {Record<string, { floor: number, room: number, tiers: [number, number], tiersLow: [number, number] }>}
 */
const DENS = {
  [RUNE]: { floor: 4, room: 10.4, tiers: [2, 3], tiersLow: [2, 4] },
  [DREAD_RUNE]: { floor: 4, room: 8.6, tiers: [3, 4], tiersLow: [3, 5] },
};

export const CFG = {
  sight: 28,
  // an orb leaves the staff eight ticks into the thrust, flies fourteen blocks a second, and does this much
  castTicks: 17, shootAt: 8, orbSpeed: 0.7, orbDamage: 6, restMin: 28, restMax: 40,
  // with half his health gone he's quicker, and shoots three, this many degrees apart
  low: 0.5, lowRestMin: 18, lowRestMax: 26, fan: 14,
  // the circles open, then the dead climb out of them; no more than `cap` of them at a time
  summonTicks: 40, circlesAt: 8, riseAt: 32, summonFirst: 100, summonEvery: 280, summonEveryLow: 200, undead: [2, 3], undeadLow: [3, 4], cap: 6,
  // with someone this near for this long, he's off; so too with nobody in his sight for a while
  near: 3.6, nearTicks: 20, unseenTicks: 80, blinkEvery: 160, vanishTicks: 7, appearTicks: 8, blinkMin: 6, blinkMax: 10,
  laughTicks: 34,
  xp: 150,
};

// ---------------------------------------------------------------- the armored undead
/** What every tier wears on its head and its chest (gen_tower_data.py). */
const ARMOR = ["leather", "chainmail", "iron", "diamond", "netherite"];
/** And in the Dread Tower (gen_dread_data.py). */
const DREAD_ARMOR = ["chainmail", "chainmail", "iron", "iron", "iron", "diamond", "diamond", "diamond", "netherite"];

/** The light they rise in and fall to. @typedef {{ circle: string, rise: string, burst: string }} Hue */
/** @type {Hue} */
export const BLUE = { circle: "zt:summon_circle", rise: "zt:soul_rise", burst: "zt:soul_burst" };
/** @type {Hue} */
export const GREEN = { circle: "zt:dread_circle", rise: "zt:dread_rise", burst: "zt:dread_burst" };
/** What light something of this kind belongs to. @param {string} type */
export const hueOf = (type) => (type.startsWith("zt:dread_") ? GREEN : BLUE);

/** A circle on the floor, and souls streaming up out of it. @param {Dimension} dim @param {Vector3} at @param {number} [size] @param {Hue} [hue] */
export function circle(dim, at, size = 1.1, hue = BLUE) {
  U.particle(dim, hue.circle, U.onFloor(dim, at), { size });
  U.particle(dim, hue.rise, { x: at.x, y: at.y + 0.1, z: at.z });
  U.sound(dim, "zt.dungeon.rise", at, 1, U.rand(0.9, 1.1) * (hue === GREEN ? 0.8 : 1));
}

/**
 * One of the armored undead climbs out of the floor.
 * @param {Dimension} dim @param {Vector3} at @param {string} type ZOMBIE, SKELETON or one of the Dread Tower's
 * @param {number} tier 1 to 5 (the Dread Tower's: 1 to 9)
 * @param {{ tags?: string[], summoned?: boolean, facing?: Vector3 }} [opts] summoned: it's worth nothing to kill
 * @returns {Entity | undefined}
 */
export function rise(dim, at, type, tier, opts = {}) {
  let e;
  try {
    e = dim.spawnEntity(type, at, { spawnEvent: "zt:tier_" + tier });
  } catch {
    return undefined;
  }
  try {
    e.triggerEvent("zt:bind");
    if (opts.summoned) e.triggerEvent("zt:summon");
    for (const t of opts.tags ?? []) e.addTag(t);
    if (opts.facing) e.setRotation({ x: 0, y: U.yawTo(at, opts.facing) });
  } catch {
    /* ignore */
  }
  U.particle(dim, hueOf(type).burst, { x: at.x, y: at.y + 0.9, z: at.z });
  const it = e;
  system.runTimeout(() => dress(it, type, tier), 2);
  return e;
}

/** Makes sure it's dressed: whatever of its tier's gear the game didn't put on it. @param {Entity} e @param {string} type @param {number} tier */
function dress(e, type, tier) {
  // (a knight's plate is part of it)
  if (!U.isValid(e) || type === DREAD_KNIGHT) return;
  const armor = (type === ZOMBIE || type === SKELETON ? ARMOR : DREAD_ARMOR)[tier - 1];
  const wants = [["slot.armor.head", armor + "_helmet"], ["slot.armor.chest", armor + "_chestplate"]];
  if (type === SKELETON || type === DREAD_SKELETON) wants.push(["slot.weapon.mainhand", "bow"]);
  equip(e, wants);
}

/** Puts on a mob whatever of these the game didn't. @param {Entity} e @param {string[][]} wants pairs: a slot, an item */
export function equip(e, wants) {
  for (const [slot, item] of wants) {
    try {
      if (e.runCommand(`testfor @s[hasitem={item=${item},location=${slot}}]`).successCount > 0) continue;
    } catch {
      /* it isn't wearing it */
    }
    try {
      e.runCommand(`replaceitem entity @s ${slot} 0 ${item}`);
    } catch {
      /* ignore */
    }
  }
}

/** One of the dead is let go: it falls to souls. @param {Entity} e */
export function crumble(e) {
  if (!U.isValid(e)) return;
  try {
    const l = e.location;
    U.particle(e.dimension, hueOf(e.typeId).burst, { x: l.x, y: l.y + 1, z: l.z });
    U.sound(e.dimension, "zt.dungeon.rise", l, 0.7, 1.4);
    e.remove();
  } catch {
    /* ignore */
  }
}

/** The dead he (or the Dread Lich) has raised that still stand, round a place. @param {Dimension} dim @param {Vector3} at */
export function raisedNear(dim, at) {
  try {
    return dim.getEntities({ tags: [RAISED_TAG], location: at, maxDistance: 40 }).filter((e) => U.isValid(e) && health(e) > 0);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- him
/**
 * Every Necromancer about: his entity id -> what he's doing.
 * @typedef {{ e: Entity, id: string, home: Vector3 | undefined, den: typeof DENS[string], act: string, t: number, rest: number, summonAt: number, blinkAt: number,
 *   near: number, unseen: number, foe: Entity | undefined, sees: boolean, low: boolean, spots: Vector3[], to: Vector3 | undefined }} State
 * home: his tower's rune, if he's in one; den: what his chamber there is like; act: "", or what he's doing, t ticks in; spots: where his dead are rising;
 * to: where he'll be back
 */
/** @type {Map<string, State>} */
const live = new Map();
/** (for the tests) */
export const states = () => live;

/** @param {Entity} e */
function health(e) {
  try {
    return e.getComponent("minecraft:health")?.currentValue ?? 0;
  } catch {
    return 0;
  }
}
/** @param {Entity} e @param {string} id @param {any} v */
function prop(e, id, v) {
  try {
    if (e.getProperty(id) !== v) e.setProperty(id, v);
  } catch {
    /* ignore */
  }
}
/** @param {Entity} e @param {string} ev */
function trigger(e, ev) {
  try {
    e.triggerEvent(ev);
  } catch {
    /* ignore */
  }
}

/**
 * The rune of the floor that's a boss's, if someone stands over one.
 * @param {Dimension} dim @param {Vector3} l @param {Record<string, { floor: number }>} dens the boss's chambers, by their rune @param {number} [reach]
 * @returns {Vector3 | undefined}
 */
export function chamberOf(dim, l, dens, reach = 11) {
  const at = { x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) };
  try {
    const found = dim.getBlocks(new BlockVolume({ x: at.x - reach, y: at.y - 4, z: at.z - reach }, { x: at.x + reach, y: at.y, z: at.z + reach }),
      { includeTypes: Object.keys(dens) }, true);
    for (const p of found.getBlockLocationIterator()) {
      const b = dim.getBlock(p);
      if (b && b.permutation.getState(/** @type {any} */ ("zt:floor")) === dens[b.typeId]?.floor) return { x: p.x, y: p.y, z: p.z };
    }
  } catch {
    /* not loaded */
  }
  return undefined;
}
/** What the chamber round a rune is like. @param {Dimension} dim @param {Vector3 | undefined} home */
function denOf(dim, home) {
  try {
    return DENS[(home && dim.getBlock(home)?.typeId) ?? RUNE] ?? DENS[RUNE];
  } catch {
    return DENS[RUNE];
  }
}

/** Starts running a Necromancer (one that's just come, or that the world was loaded with). @param {Entity} e @param {Vector3} [home] @returns {State} */
export function watch(e, home) {
  let s = live.get(e.id);
  if (s) return s;
  const now = system.currentTick;
  s = { e, id: e.id, home, den: DENS[RUNE], act: "", t: 0, rest: 30, summonAt: now + CFG.summonFirst, blinkAt: now + 60, near: 0, unseen: 0, foe: undefined,
    sees: false, low: false, spots: [], to: undefined };
  live.set(e.id, s);
  try {
    s.home ??= chamberOf(e.dimension, e.location, DENS);
    s.den = denOf(e.dimension, s.home);
  } catch {
    /* ignore */
  }
  // (one loaded in the middle of something starts afresh)
  prop(e, "zt:anim", ANIM.NONE);
  prop(e, "zt:ward", false);
  trigger(e, "zt:rest");
  return s;
}

/** Those who'll laugh once they've appeared. */
const laughs = new Set();

/** He comes in a burst of souls, laughs, and only then can be hurt. @param {State} s */
function arrive(s) {
  const l = s.e.location;
  U.particle(s.e.dimension, "zt:soul_burst", { x: l.x, y: l.y + 1.2, z: l.z });
  U.sound(s.e.dimension, "zt.necromancer.vanish", l, 1, 0.8);
  prop(s.e, "zt:ward", true);
  start(s, "appear", ANIM.APPEAR);
  laughs.add(s.id);
}

/** Raises him in a tower's chamber. @param {Dimension} dim @param {Vector3} at @param {Vector3} home its rune @param {string[]} [tags] */
export function raise(dim, at, home, tags = []) {
  let e;
  try {
    e = dim.spawnEntity(TYPE, at);
    for (const t of tags) e.addTag(t);
  } catch {
    return undefined;
  }
  arrive(watch(e, home));
  return e;
}

/** One has come some other way (a spawn egg, /summon), or was loaded with the world. @param {Entity} e @param {string} cause */
export function onSpawn(e, cause) {
  if (live.has(e.id)) return;
  const s = watch(e);
  if (cause !== "Loaded") arrive(s);
}

/** @param {State} s @param {string} act @param {number} anim */
function start(s, act, anim) {
  s.act = act;
  s.t = 0;
  prop(s.e, "zt:anim", anim);
  trigger(s.e, "zt:cast");
}
/** Done with whatever it was: he's free to walk again. @param {State} s @param {number} [rest] ticks till he does something else */
function finish(s, rest = 10) {
  s.act = "";
  s.t = 0;
  s.rest = Math.max(s.rest, rest);
  prop(s.e, "zt:anim", ANIM.NONE);
  prop(s.e, "zt:ward", false);
  trigger(s.e, "zt:rest");
}

/** Where his orb floats, when he stands at a place. @param {Vector3} l */
const orbOver = (l) => ({ x: l.x, y: l.y + 2.3, z: l.z });

/** Whom a boss of the towers goes for, besides players: the Players, golems, a staff's undead. */
export const FOES = ["zt:player", "minecraft:iron_golem", "minecraft:snow_golem", "zt:ally_zombie", "zt:ally_skeleton", "zt:dread_ally_zombie",
  "zt:dread_ally_skeleton", "zt:dread_ally_knight"];
/** Whom he's after: the nearest he can see, or else the nearest. @param {State} s @param {Vector3} l */
function choose(s, l) {
  const dim = s.e.dimension;
  /** @type {Entity[]} */
  let all = [];
  try {
    all = dim.getPlayers({ location: l, maxDistance: CFG.sight }).filter((p) => U.isVulnerablePlayer(p));
    for (const type of FOES) {
      all.push(...dim.getEntities({ type, location: l, maxDistance: CFG.sight }));
    }
  } catch {
    all = [];
  }
  const near = all.filter((e) => U.isValid(e) && health(e) > 0).map((e) => ({ e, d: U.len(U.sub(e.location, l)) })).sort((a, b) => a.d - b.d);
  const seen = near.slice(0, 5).find((c) => U.clearLine(dim, orbOver(l), U.centerOf(c.e)));
  s.sees = !!seen;
  s.foe = (seen ?? near[0])?.e;
}

/** Is a place inside his chamber? (Anywhere is, if he has none.) @param {State} s @param {Vector3} l */
function atHome(s, l) {
  if (!s.home) return true;
  return Math.hypot(l.x - s.home.x - 0.5, l.z - s.home.z - 0.5) <= s.den.room + 0.6 && l.y >= s.home.y + 0.4 && l.y <= s.home.y + 8;
}

/** Somewhere to be gone to: well away from whoever's at him, and best where he can see them. @param {State} s @param {Vector3} l @returns {Vector3 | undefined} */
function refuge(s, l) {
  const dim = s.e.dimension;
  const foe = s.foe && U.isValid(s.foe) ? s.foe.location : undefined;
  const eye = foe && s.foe ? U.centerOf(s.foe) : undefined;
  for (const strict of [true, false]) {
    const ok = (/** @type {Vector3} */ at) => {
      if (U.dist2D(at, l) < 2) return false;
      if (!foe) return true;
      if (U.dist2D(at, foe) < (strict ? CFG.blinkMin : CFG.near + 0.5)) return false;
      return !strict || !eye || U.clearLine(dim, orbOver(at), eye);
    };
    const at = s.home ? U.freeSpot(dim, { x: s.home.x + 0.5, y: s.home.y + 1, z: s.home.z + 0.5 }, 0, s.den.room, { ok }) :
      U.freeSpot(dim, foe ?? l, CFG.blinkMin, CFG.blinkMax, { ok, span: 4 });
    if (at) return at;
  }
  return undefined;
}

/** Turns him to face a place. @param {State} s @param {Vector3 | undefined} to */
function face(s, to) {
  if (!to) return;
  try {
    s.e.setRotation({ x: 0, y: U.yawTo(s.e.location, to) });
  } catch {
    /* ignore */
  }
}

/** The orb (or three) leaves the staff. @param {State} s */
function shoot(s) {
  const { e, foe } = s;
  if (!foe || !U.isValid(foe)) return;
  const l = e.location;
  const aim = U.centerOf(foe);
  const yaw = U.yawTo(l, aim);
  // from the staff's tip, thrust out before him (short of whoever's right in front of him, and of a wall)
  let ahead = Math.max(0.3, Math.min(2.2, U.dist2D(l, aim) - 0.8));
  while (ahead > 0.3 && !U.clearLine(e.dimension, orbOver(l), U.offsetFrom(l, yaw, ahead + 0.3, -0.3, 2.2))) ahead = Math.max(0.3, ahead - 0.5);
  const from = U.offsetFrom(l, yaw, ahead, -0.3, 2.2);
  // (low, he aims a little ahead of someone running)
  if (s.low) {
    try {
      const v = foe.getVelocity();
      const time = Math.min(20, U.len(U.sub(aim, from)) / CFG.orbSpeed) * 0.6;
      aim.x += v.x * time;
      aim.z += v.z * time;
    } catch {
      /* ignore */
    }
  }
  const dir = U.norm(U.sub(aim, from));
  for (const a of s.low ? [-CFG.fan, 0, CFG.fan] : [0]) {
    const c = Math.cos(a * U.DEG);
    const n = Math.sin(a * U.DEG);
    Bullets.fire(e.dimension, Bullets.ORB, from, { x: dir.x * c - dir.z * n, y: dir.y, z: dir.x * n + dir.z * c }, CFG.orbSpeed, e, CFG.orbDamage,
      { pop: "zt:soul_burst", bang: "zt.blue_orb.burst", blockable: true });
  }
  U.sound(e.dimension, "zt.necromancer.shoot", from, 1, U.rand(0.95, 1.05));
}

/**
 * Where a boss's dead will rise: about him, apart from each other, not under anyone's feet.
 * @param {Dimension} dim @param {Vector3} l @param {number} n @param {number | undefined} floor the height of his chamber's floor, if he's in one
 * @param {(at: Vector3) => boolean} home is a place inside it? @param {number} [far]
 */
export function graves(dim, l, n, floor, home, far = 6) {
  /** @type {Vector3[]} */
  const out = [];
  const mid = { x: l.x, y: floor ?? l.y, z: l.z };
  let people = [];
  try {
    people = dim.getPlayers({ location: l, maxDistance: far + 10 }).map((p) => p.location);
  } catch {
    people = [];
  }
  const ok = (/** @type {Vector3} */ at) => home(at) && out.every((o) => U.dist2D(o, at) >= 1.6) && people.every((p) => U.dist2D(p, at) >= 2);
  for (let i = 0; i < n; i++) {
    const at = U.freeSpot(dim, mid, 2, far, { ok, span: floor === undefined ? 3 : 0 });
    if (at) out.push(at);
  }
  return out;
}

/** One tick of what he's in the middle of. @param {State} s @param {number} tick */
function actTick(s, tick) {
  const { e } = s;
  const dim = e.dimension;
  const l = e.location;
  s.t++;
  const foe = s.foe && U.isValid(s.foe) ? s.foe : undefined;
  if (s.act === "cast") {
    if (s.t <= CFG.shootAt) face(s, foe?.location);
    if (s.t === CFG.shootAt) shoot(s);
    if (s.t >= CFG.castTicks) finish(s, s.low ? U.randInt(CFG.lowRestMin, CFG.lowRestMax) : U.randInt(CFG.restMin, CFG.restMax));
  } else if (s.act === "summon") {
    if (s.t === CFG.circlesAt) {
      const n = Math.min(CFG.cap - raisedNear(dim, l).length, U.randInt(...(/** @type {[number, number]} */ (s.low ? CFG.undeadLow : CFG.undead))));
      s.spots = graves(dim, l, n, s.home && s.home.y + 1, (at) => atHome(s, at));
      for (const at of s.spots) circle(dim, at);
    }
    if (s.t === CFG.riseAt) {
      const tags = s.home ? [RAISED_TAG, TOWER_TAG] : [RAISED_TAG];
      const tiers = s.low ? s.den.tiersLow : s.den.tiers;
      s.spots.forEach((at, i) => rise(dim, at, i % 2 ? SKELETON : ZOMBIE, U.randInt(...tiers), { tags, summoned: true, facing: foe?.location }));
      s.spots = [];
    }
    if (s.t >= CFG.summonTicks) {
      s.summonAt = tick + (s.low ? CFG.summonEveryLow : CFG.summonEvery);
      finish(s, 14);
    }
  } else if (s.act === "vanish") {
    if (s.t >= CFG.vanishTicks) {
      const at = s.to ?? l;
      U.particle(dim, "zt:soul_burst", { x: l.x, y: l.y + 1.2, z: l.z });
      U.sound(dim, "zt.necromancer.vanish", l);
      try {
        e.teleport(at, { rotation: { x: 0, y: foe ? U.yawTo(at, foe.location) : e.getRotation().y } });
      } catch {
        /* he stays where he was */
      }
      U.particle(dim, "zt:soul_burst", { x: at.x, y: at.y + 1.2, z: at.z });
      U.sound(dim, "zt.necromancer.vanish", at, 1, 1.15);
      s.to = undefined;
      start(s, "appear", ANIM.APPEAR);
    }
  } else if (s.act === "appear") {
    face(s, foe?.location);
    if (s.t >= CFG.appearTicks) {
      if (laughs.delete(s.id)) {
        start(s, "laugh", ANIM.LAUGH);
        U.sound(dim, "zt.necromancer.laugh", l, 2);
      } else finish(s, 8);
    }
  } else if (s.act === "laugh") {
    face(s, foe?.location);
    if (s.t >= CFG.laughTicks) finish(s, 6);
  } else finish(s);
}

/** @param {State} s @param {number} tick */
function tickOne(s, tick) {
  const { e } = s;
  const hp = health(e);
  if (hp <= 0) return;
  const l = e.location;
  if (s.act) {
    // (whoever he was after may be gone by now)
    if (tick % 5 === 0) choose(s, l);
    actTick(s, tick);
    return;
  }
  if (tick % 4 === 0) choose(s, l);
  if (s.rest > 0) s.rest--;
  // half his health gone: he laughs at whoever did it, and the next lot of dead isn't far off
  if (!s.low && hp <= HP * CFG.low) {
    s.low = true;
    s.summonAt = Math.min(s.summonAt, tick + 40);
    start(s, "laugh", ANIM.LAUGH);
    U.sound(e.dimension, "zt.necromancer.laugh", l, 2);
    return;
  }
  const foe = s.foe && U.isValid(s.foe) ? s.foe : undefined;
  s.near = foe && U.len(U.sub(foe.location, l)) <= CFG.near ? s.near + 1 : 0;
  s.unseen = foe && !s.sees ? s.unseen + 1 : 0;
  // knocked out of his chamber, cornered, or out of sight of everyone: he's off
  const lost = !atHome(s, l);
  if (lost || (tick >= s.blinkAt && (s.near >= CFG.nearTicks || s.unseen >= CFG.unseenTicks))) {
    const to = refuge(s, l);
    s.near = s.unseen = 0;
    s.blinkAt = tick + (to ? CFG.blinkEvery : 40);
    if (to) {
      s.to = to;
      prop(e, "zt:ward", true);
      start(s, "vanish", ANIM.VANISH);
      return;
    }
  }
  if (!foe || s.rest > 0) return;
  if (tick >= s.summonAt) {
    // (one or two short of the most he can keep up isn't worth the trouble)
    if (raisedNear(e.dimension, l).length <= CFG.cap - 2) {
      face(s, foe.location);
      start(s, "summon", ANIM.SUMMON);
      U.sound(e.dimension, "zt.necromancer.summon", l, 1.5);
      return;
    }
    s.summonAt = tick + 40;
  }
  if (s.sees) {
    face(s, foe.location);
    start(s, "cast", ANIM.CAST);
  }
}

// ---------------------------------------------------------------- his death
/** Corpses playing out their death: entity id -> what's left to do. @type {Map<string, any>} */
const corpses = new Map();
/** The corpse's timeline: the orb bursts, his dead fall apart one by one, and he's gone. */
export const DEATH = { burst: 32, gone: 54 };

/** He died: his corpse takes his place. @param {Entity} dead @param {any} source */
export function onDied(dead, source) {
  let loc;
  let dim;
  let yaw = 0;
  let id = "";
  try {
    id = dead.id;
    loc = { ...dead.location };
    dim = dead.dimension;
    yaw = dead.getRotation().y;
  } catch {
    live.delete(id);
    return;
  }
  live.delete(id);
  laughs.delete(id);
  try {
    dead.remove();
  } catch {
    /* the vanilla death plays instead */
  }
  let killer = source?.damagingEntity;
  if (!U.isValid(killer) || killer.typeId !== "minecraft:player") killer = undefined;
  U.sound(dim, "zt.necromancer.death", loc, 2);
  U.tell(dim, loc, 48, "§9§lThe Necromancer has fallen" + (killer ? " to §f" + /** @type {Player} */ (killer).name + "§9§l" : "") + "!");
  try {
    const corpse = dim.spawnEntity(CORPSE, loc);
    corpse.setRotation({ x: 0, y: yaw });
    corpses.set(corpse.id, { e: corpse, dim, loc, yaw, t: 0, killer, raised: raisedNear(dim, loc) });
  } catch {
    // (no corpse: it all happens now)
    raisedNear(dim, loc).forEach(crumble);
    loot(dim, loc, killer);
  }
}

/** What he leaves: his staff, a Totem of Undying, diamonds and emeralds, and experience. @param {Dimension} dim @param {Vector3} at @param {Entity | undefined} killer */
function loot(dim, at, killer) {
  try {
    if (!world.gameRules.doMobLoot) return;
  } catch {
    /* ignore */
  }
  for (const [id, n] of /** @type {Array<[string, number]>} */ ([[STAFF, 1], ["minecraft:totem_of_undying", 1], ["minecraft:diamond", U.randInt(2, 4)],
    ["minecraft:emerald", U.randInt(3, 6)], ["minecraft:bone", U.randInt(2, 5)]])) {
    try {
      const it = dim.spawnItem(new ItemStack(id, n), { x: at.x, y: at.y + 1, z: at.z });
      it.applyImpulse({ x: U.rand(-0.12, 0.12), y: 0.25, z: U.rand(-0.12, 0.12) });
    } catch {
      /* ignore */
    }
  }
  let who = killer && U.isValid(killer) ? /** @type {Player} */ (killer) : undefined;
  try {
    who ??= dim.getPlayers({ location: at, maxDistance: 48, closest: 1 })[0];
    who?.addExperience(CFG.xp);
  } catch {
    /* ignore */
  }
}

/** @param {any} c @param {string} id */
function corpseTick(c, id) {
  c.t++;
  if (c.t >= 6 && c.t % 6 === 0) crumble(c.raised.shift());
  if (c.t === DEATH.burst) {
    // (his staff has swung over to his left by now, the orb over his shoulder)
    const at = U.offsetFrom(c.loc, c.yaw, 0.9, -1.1, 2.65);
    U.particle(c.dim, "zt:soul_burst", at);
    U.particle(c.dim, "zt:soul_rise", { x: c.loc.x, y: c.loc.y + 0.1, z: c.loc.z });
    U.sound(c.dim, "zt.blue_orb.burst", at, 2, 0.6);
    loot(c.dim, c.loc, c.killer);
  }
  if (c.t >= DEATH.gone) {
    c.raised.forEach(crumble);
    U.particle(c.dim, "zt:soul_burst", { x: c.loc.x, y: c.loc.y + 0.4, z: c.loc.z });
    try {
      if (U.isValid(c.e)) c.e.remove();
    } catch {
      /* ignore */
    }
    corpses.delete(id);
  }
}

// ---------------------------------------------------------------- each tick
/** Finds any the world was loaded with. */
function scan() {
  const seen = new Set();
  for (const p of world.getAllPlayers()) {
    let dim;
    try {
      dim = p.dimension;
    } catch {
      continue;
    }
    if (seen.has(dim.id)) continue;
    seen.add(dim.id);
    try {
      for (const e of dim.getEntities({ type: TYPE })) if (health(e) > 0) watch(e);
    } catch {
      /* ignore */
    }
  }
}

/** @param {number} tick */
export function necromancerTick(tick) {
  if (tick % 40 === 7) scan();
  for (const [id, s] of [...live]) {
    if (!U.isValid(s.e)) {
      live.delete(id);
      laughs.delete(id);
      continue;
    }
    tickOne(s, tick);
  }
  for (const [id, c] of [...corpses]) corpseTick(c, id);
}
