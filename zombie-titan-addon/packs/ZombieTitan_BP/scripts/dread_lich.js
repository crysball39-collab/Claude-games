// The Dread Lich, who holds the Dread Tower's tenth floor (tower.js raises him there; a spawn egg calls
// him up anywhere). 500 health, a robe of green and gold with no legs under it, and a great black
// staff with a green orb between its claws. He floats about, and by turns he
//   shoots three times running, three orbs each time;
//   summons the Dread Tower's undead, out of green circles on the floor;
//   slams the ground: up into the air, and the staff driven into the floor, and four surges of green
//   light run out from it, one of them at whoever he's after;
//   and spins his staff: down on the floor, round and round, slowly after them, his orb drawing a
//   ring of green flames that sets on fire whoever it catches (dread.js).
// He does what he hasn't done for longest, if it's any use from where he is. Half his health gone,
// he burns: a fifth bigger, half as fast again, and all he does is bigger and harder with him: orbs
// that burst wide, more of the dead and a knight among them, wider surges and four more between
// them, a wider ring. With nobody in his sight for a while, or thrown out of his chamber, he's gone,
// and back somewhere better. Nothing of the tower's hurts another of its own.
// When he dies the fire in his ribs gets out, and he leaves his staff (dreaded_staff.js).
import { ItemStack, system, world } from "@minecraft/server";
import * as Dread from "./dread.js";
import * as Necro from "./necromancer.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const TYPE = "zt:dread_lich";
export const CORPSE = "zt:dread_lich_corpse";
/** What he leaves behind: his staff. */
export const STAFF = "zt:dreaded_staff";
export const HP = 500;

/** zt:anim, as his animation controller knows it (gen_dread_anims.py: STATES). */
export const ANIM = { NONE: 0, SHOOT: 1, SUMMON: 2, SLAM: 3, SPIN: 4, VANISH: 5, APPEAR: 6, LAUGH: 7, ROAR: 8 };
/** His chamber: which floor of the Dread Tower it is (its rune counts from 0). */
const DENS = { [Necro.DREAD_RUNE]: { floor: 9 } };
/** How far out from its rune he keeps. */
const CHAMBER = 13.4;

/**
 * What each phase is like. The ticks are those of his animations, which run half as fast again in the second.
 * rest: between one thing and the next; every: how long he leaves each before he does it again
 */
export const PHASES = [
  {
    rest: [24, 36], every: { shoot: 0, summon: 340, slam: 130, spin: 260 },
    shots: [9, 21, 33], shootTicks: 45, orbs: { damage: 8, speed: 0.75, fan: 14, splash: 0 },
    summonTicks: 44, circlesAt: 10, riseAt: 34, undead: [3, 4], knights: 0, tier: 6, cap: 7,
    slamTicks: 36, slamAt: 18, surges: { damage: 12, speed: 0.6, length: 15, width: 1.1, size: 1 }, again: 0, shock: 3,
    spinTicks: 120, spinSpeed: 0.115, ring: 3.8, spinDamage: 5, burn: { ticks: 100, damage: 1.5 },
  },
  {
    rest: [10, 18], every: { shoot: 0, summon: 260, slam: 90, spin: 190 },
    shots: [6, 14, 22], shootTicks: 30, orbs: { damage: 11, speed: 1.05, fan: 16, splash: 1.8 },
    summonTicks: 30, circlesAt: 7, riseAt: 23, undead: [4, 5], knights: 1, tier: 8, cap: 9,
    slamTicks: 24, slamAt: 12, surges: { damage: 16, speed: 0.9, length: 19, width: 1.6, size: 1.5 }, again: 7, shock: 4,
    spinTicks: 140, spinSpeed: 0.165, ring: 4.55, spinDamage: 7, burn: { ticks: 120, damage: 2 },
  },
];
export const CFG = {
  sight: 34,
  // whom each is any use against: how far off (blocks), and how likely he is to choose it
  slamReach: 13, spinReach: 9, weight: { shoot: 3, summon: 3, slam: 3, spin: 3 },
  vanishTicks: 7, appearTicks: 8, laughTicks: 40, roarTicks: 64, burstAt: 22, firstSummon: 160,
  // with nobody in his sight this long (or somebody this near him this long, and nothing to be done about it), he's off
  unseenTicks: 80, near: 3.4, nearTicks: 60, blinkEvery: 200, blinkMin: 7, blinkMax: 12,
  xp: 500,
};

// ---------------------------------------------------------------- him
/**
 * Every Dread Lich about: his entity id -> what he's doing.
 * @typedef {{ e: Entity, id: string, home: Vector3 | undefined, act: string, t: number, rest: number, phase: number,
 *   done: Record<string, number>, ready: Record<string, number>, blinkAt: number, near: number, unseen: number,
 *   foe: Entity | undefined, sees: boolean, spots: Vector3[], to: Vector3 | undefined, yaw: number, from: Vector3, hit: Set<string>,
 *   struck: Map<string, number> }} State
 * home: his tower's top rune, if he's in one; act: "", or what he's doing, t ticks in; done: when he last did each thing; ready: when
 * he may again; spots: where his dead are rising; to: where he'll be back; yaw, from, hit: his slam's; struck: his whirl's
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

/** Starts running one (one that's just come, or that the world was loaded with). @param {Entity} e @param {Vector3} [home] @returns {State} */
export function watch(e, home) {
  let s = live.get(e.id);
  if (s) return s;
  const now = system.currentTick;
  s = { e, id: e.id, home, act: "", t: 0, rest: 30, phase: 0, done: {}, ready: { summon: now + CFG.firstSummon, slam: now + 60, spin: now + 100 },
    blinkAt: now + 80, near: 0, unseen: 0, foe: undefined, sees: false, spots: [], to: undefined, yaw: 0, from: { x: 0, y: 0, z: 0 },
    hit: new Set(), struck: new Map() };
  live.set(e.id, s);
  try {
    s.home ??= Necro.chamberOf(e.dimension, e.location, DENS, 15);
    s.phase = Number(e.getProperty("zt:phase") ?? 0) ? 1 : 0;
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

/** He comes in a burst of green light, laughs, and only then can be hurt. @param {State} s */
function arrive(s) {
  const l = s.e.location;
  U.particle(s.e.dimension, "zt:dread_burst", { x: l.x, y: l.y + 1.8, z: l.z });
  U.particle(s.e.dimension, "zt:dread_wave", U.onFloor(s.e.dimension, l, 0.1), { size: 7 });
  U.sound(s.e.dimension, "zt.lich.vanish", l, 2, 0.8);
  prop(s.e, "zt:ward", true);
  start(s, "appear", ANIM.APPEAR);
  laughs.add(s.id);
}

/** Raises him in his chamber. @param {Dimension} dim @param {Vector3} at @param {Vector3} home its rune @param {string[]} [tags] */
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
/** Done with whatever it was: he's free to move again. @param {State} s @param {number} [rest] ticks till he does something else */
function finish(s, rest = 10) {
  s.act = "";
  s.t = 0;
  s.rest = Math.max(s.rest, rest);
  prop(s.e, "zt:anim", ANIM.NONE);
  prop(s.e, "zt:ward", false);
  trigger(s.e, "zt:rest");
}
/** @param {number[]} range */
const between = ([a, b]) => U.randInt(a, b);

/** Where he sees from, when he's at a place. @param {Vector3} l */
const eyes = (l) => ({ x: l.x, y: l.y + 3, z: l.z });

/** Whom he's after: the nearest he can see, or else the nearest. @param {State} s @param {Vector3} l */
function choose(s, l) {
  const dim = s.e.dimension;
  /** @type {Entity[]} */
  let all = [];
  try {
    all = dim.getPlayers({ location: l, maxDistance: CFG.sight }).filter((p) => U.isVulnerablePlayer(p));
    for (const type of Necro.FOES) all.push(...dim.getEntities({ type, location: l, maxDistance: CFG.sight }));
  } catch {
    all = [];
  }
  const near = all.filter((e) => U.isValid(e) && health(e) > 0).map((e) => ({ e, d: U.len(U.sub(e.location, l)) })).sort((a, b) => a.d - b.d);
  const seen = near.slice(0, 5).find((c) => U.clearLine(dim, eyes(l), U.centerOf(c.e)));
  s.sees = !!seen;
  s.foe = (seen ?? near[0])?.e;
}

/** Is a place inside his chamber? (Anywhere is, if he has none.) @param {State} s @param {Vector3} l */
function atHome(s, l) {
  if (!s.home) return true;
  return Math.hypot(l.x - s.home.x - 0.5, l.z - s.home.z - 0.5) <= CHAMBER + 0.6 && l.y >= s.home.y + 0.4 && l.y <= s.home.y + 10;
}
/** Is there room for the height of him? @param {Dimension} dim @param {Vector3} at */
function headroom(dim, at) {
  try {
    return [2, 3].every((h) => dim.getBlock({ x: Math.floor(at.x), y: Math.floor(at.y) + h, z: Math.floor(at.z) })?.isAir);
  } catch {
    return false;
  }
}

/** Somewhere to be gone to: away from whoever's at him, and best where he can see them. @param {State} s @param {Vector3} l @returns {Vector3 | undefined} */
function refuge(s, l) {
  const dim = s.e.dimension;
  const foe = s.foe && U.isValid(s.foe) ? s.foe.location : undefined;
  const eye = foe && s.foe ? U.centerOf(s.foe) : undefined;
  for (const strict of [true, false]) {
    const ok = (/** @type {Vector3} */ at) => {
      if (U.dist2D(at, l) < 2 || (strict && !headroom(dim, at))) return false;
      if (!foe) return true;
      if (U.dist2D(at, foe) < (strict ? CFG.blinkMin : CFG.near + 0.5)) return false;
      return !strict || !eye || U.clearLine(dim, eyes(at), eye);
    };
    const at = s.home ? U.freeSpot(dim, { x: s.home.x + 0.5, y: s.home.y + 1, z: s.home.z + 0.5 }, 0, CHAMBER, { ok }) :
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

// ---------------------------------------------------------------- what he does
/** Three orbs leave the staff. @param {State} s */
function shoot(s) {
  const { e, foe } = s;
  const P = PHASES[s.phase];
  const size = s.phase ? 1.2 : 1;
  const l = e.location;
  const aim = foe && U.isValid(foe) ? U.centerOf(foe) : U.offsetFrom(l, e.getRotation().y, 12, 0, 1);
  const yaw = U.yawTo(l, aim);
  // from where the thrust has carried the orb (short of whoever's right in front of him, and of a wall)
  const up = 3.6 * size;
  let ahead = Math.max(0.4, Math.min(3.4 * size, U.dist2D(l, aim) - 1));
  while (ahead > 0.4 && !U.clearLine(e.dimension, eyes(l), U.offsetFrom(l, yaw, ahead + 0.4, -0.5, up))) ahead = Math.max(0.4, ahead - 0.6);
  const from = U.offsetFrom(l, yaw, ahead, -0.5, up);
  // (burning, he aims ahead of someone who's running)
  if (s.phase && foe && U.isValid(foe)) {
    try {
      const v = foe.getVelocity();
      const time = Math.min(20, U.len(U.sub(aim, from)) / P.orbs.speed) * 0.6;
      aim.x += v.x * time;
      aim.z += v.z * time;
    } catch {
      /* ignore */
    }
  }
  Dread.orbs(e.dimension, from, U.norm(U.sub(aim, from)), yaw, e, { ...P.orbs, hits: Dread.notMonsters, blockable: true });
  U.sound(e.dimension, "zt.lich.shoot", from, 1.5, U.rand(0.95, 1.05) * (s.phase ? 0.85 : 1));
}

/** The staff's foot goes into the floor, and the surges run out from it, the first at whoever he's after. @param {State} s */
function slam(s) {
  const { e } = s;
  const P = PHASES[s.phase];
  const l = e.location;
  const foe = s.foe && U.isValid(s.foe) ? s.foe.location : undefined;
  s.yaw = foe ? U.yawTo(l, foe) : e.getRotation().y;
  s.from = { x: l.x, y: U.groundY(e.dimension, l.x, l.z, l.y + 1, 4) ?? l.y, z: l.z };
  s.hit = Dread.slam(e.dimension, s.from, s.yaw, e, { shock: P.shock, surges: { ...P.surges, hits: Dread.notMonsters }, pitch: s.phase ? 0.85 : 1 });
}

/** Slowly after whoever he's after, round and round. @param {State} s @param {number} speed blocks a tick */
function chase(s, speed) {
  const { e } = s;
  const l = e.location;
  const foe = s.foe && U.isValid(s.foe) ? s.foe.location : undefined;
  let go = { x: 0, z: 0 };
  if (foe) {
    const d = U.dist2D(l, foe);
    if (d > 1.2) {
      const to = { x: (foe.x - l.x) / d, z: (foe.z - l.z) / d };
      const next = { x: l.x + to.x * 0.9, y: l.y, z: l.z + to.z * 0.9 };
      // (not down a stair, nor out of his chamber)
      const floor = U.groundY(e.dimension, next.x, next.z, l.y + 1.2, 3);
      if (floor !== undefined && floor >= l.y - 1.1 && atHome(s, next)) go = { x: to.x * speed, z: to.z * speed };
    }
  }
  try {
    const v = e.getVelocity();
    e.applyImpulse({ x: go.x - v.x, y: 0, z: go.z - v.z });
  } catch {
    /* ignore */
  }
}

/** Half his health is gone: he bursts into flame, and throws off whoever's near. @param {State} s */
function burst(s) {
  const { e } = s;
  const dim = e.dimension;
  const l = e.location;
  s.phase = 1;
  prop(e, "zt:phase", 1);
  try {
    e.addEffect("speed", 20000000, { amplifier: 0, showParticles: false });
  } catch {
    /* ignore */
  }
  U.sound(dim, "zt.lich.roar", l, 3);
  U.sound(dim, "zt.dread_orb.burst", l, 2, 0.5);
  U.quake(dim, l, 40, 1.6, 1.6);
  for (const size of [6, 11]) U.particle(dim, "zt:dread_wave", U.onFloor(dim, l, 0.1), { size });
  for (const up of [1, 2.4, 3.8]) U.particle(dim, "zt:dread_burst", { x: l.x, y: l.y + up, z: l.z });
  for (const o of U.livingAround(dim, l, 10)) {
    if (o.id !== e.id && Dread.notMonsters(o)) U.knock(o, o.location.x - l.x, o.location.z - l.z, 1.7, 0.55);
  }
  U.tell(dim, l, 48, "§2§lThe Dread Lich§r§a: Enough. §lBURN!");
}

/** One tick of what he's in the middle of. @param {State} s @param {number} tick */
function actTick(s, tick) {
  const { e } = s;
  const P = PHASES[s.phase];
  const dim = e.dimension;
  const l = e.location;
  s.t++;
  const foe = s.foe && U.isValid(s.foe) ? s.foe : undefined;
  if (s.act === "shoot") {
    face(s, foe?.location);
    if (P.shots.includes(s.t)) shoot(s);
    if (s.t >= P.shootTicks) finish(s, between(P.rest));
  } else if (s.act === "summon") {
    if (s.t === P.circlesAt) {
      // (more of them for more players)
      let crowd = 1;
      try {
        crowd = dim.getPlayers({ location: l, maxDistance: CFG.sight }).filter((p) => U.isVulnerablePlayer(p)).length;
      } catch {
        crowd = 1;
      }
      const n = Math.min(P.cap - Necro.raisedNear(dim, l).length, between(P.undead) + Math.min(3, Math.max(0, crowd - 1)));
      s.spots = Necro.graves(dim, l, n, s.home && s.home.y + 1, (at) => atHome(s, at), 7);
      for (const at of s.spots) Necro.circle(dim, at, 1.2, Necro.GREEN);
    }
    if (s.t === P.riseAt) {
      const tags = s.home ? [Necro.RAISED_TAG, Necro.TOWER_TAG] : [Necro.RAISED_TAG];
      s.spots.forEach((at, i) => {
        const type = i < P.knights ? Necro.DREAD_KNIGHT : i % 2 ? Necro.DREAD_SKELETON : Necro.DREAD_ZOMBIE;
        Necro.rise(dim, at, type, P.tier, { tags, summoned: true, facing: foe?.location });
      });
      s.spots = [];
    }
    if (s.t >= P.summonTicks) finish(s, between(P.rest));
  } else if (s.act === "slam") {
    if (s.t < P.slamAt) face(s, foe?.location);
    if (s.t === P.slamAt) slam(s);
    // (and four more between them)
    if (P.again && s.t === P.slamAt + P.again) Dread.surges(dim, s.from, s.yaw + 45, e, { ...P.surges, hits: Dread.notMonsters }, s.hit);
    if (s.t >= P.slamTicks) finish(s, between(P.rest));
  } else if (s.act === "spin") {
    chase(s, s.t < 12 ? 0 : P.spinSpeed);
    // (the ring opens out as his staff does)
    if (s.t > 6) {
      Dread.whirl(dim, l, s.t, e, { ring: P.ring * Math.min(1, s.t / 14), damage: P.spinDamage, hits: Dread.notMonsters, burn: P.burn, struck: s.struck });
    }
    if (s.t >= P.spinTicks || (s.t > 30 && !foe) || !atHome(s, l)) finish(s, between(P.rest) + 14);
  } else if (s.act === "vanish") {
    if (s.t >= CFG.vanishTicks) {
      const at = s.to ?? l;
      U.particle(dim, "zt:dread_burst", { x: l.x, y: l.y + 1.6, z: l.z });
      U.sound(dim, "zt.lich.vanish", l);
      try {
        e.teleport(at, { rotation: { x: 0, y: foe ? U.yawTo(at, foe.location) : e.getRotation().y } });
      } catch {
        /* he stays where he was */
      }
      U.particle(dim, "zt:dread_burst", { x: at.x, y: at.y + 1.6, z: at.z });
      U.sound(dim, "zt.lich.vanish", at, 1, 1.2);
      s.to = undefined;
      start(s, "appear", ANIM.APPEAR);
    }
  } else if (s.act === "appear") {
    face(s, foe?.location);
    if (s.t >= CFG.appearTicks) {
      if (laughs.delete(s.id)) {
        start(s, "laugh", ANIM.LAUGH);
        U.sound(dim, "zt.lich.laugh", l, 3);
      } else finish(s, 8);
    }
  } else if (s.act === "laugh") {
    face(s, foe?.location);
    if (s.t >= CFG.laughTicks) finish(s, 6);
  } else if (s.act === "roar") {
    if (s.t === 1) U.sound(dim, "zt.lich.lift", l, 2, 0.8);
    if (s.t === CFG.burstAt) burst(s);
    if (s.t > CFG.burstAt && s.t % 12 === 0) U.particle(dim, "zt:dread_burst", { x: l.x, y: l.y + 3, z: l.z });
    if (s.t >= CFG.roarTicks) {
      // (and at once he's at it again)
      s.ready.slam = s.ready.spin = tick;
      s.ready.summon = tick + 40;
      finish(s, 4);
    }
  } else finish(s);
}

/** What he might do now, from where he is. @param {State} s @param {Vector3} l @param {Entity} foe @param {number} tick */
function options(s, l, foe, tick) {
  const P = PHASES[s.phase];
  const d = U.dist2D(l, foe.location);
  const level = Math.abs(foe.location.y - l.y) < 3;
  const can = [];
  if (s.sees) can.push("shoot");
  if (level && d <= CFG.slamReach) can.push("slam");
  if (level && d <= CFG.spinReach) can.push("spin");
  // (one or two short of the most he can keep up isn't worth the trouble)
  if (Necro.raisedNear(s.e.dimension, l).length <= P.cap - 3) can.push("summon");
  return can.filter((a) => tick >= (s.ready[a] ?? 0));
}

/** Chooses among them: the longer since he last did it, the likelier. @param {State} s @param {string[]} can @param {number} tick @returns {string} */
function pick(s, can, tick) {
  const weights = can.map((a) => CFG.weight[/** @type {keyof typeof CFG.weight} */ (a)] * Math.min(4, 0.1 + Math.max(0, tick - (s.done[a] ?? -9999)) / 160));
  let r = Math.random() * weights.reduce((a, w) => a + w, 0);
  return can.find((_, i) => (r -= weights[i]) < 0) ?? can[0];
}

const BEGIN = /** @type {Record<string, { anim: number, sound?: string }>} */ ({
  shoot: { anim: ANIM.SHOOT }, summon: { anim: ANIM.SUMMON, sound: "zt.lich.summon" }, slam: { anim: ANIM.SLAM, sound: "zt.lich.lift" },
  spin: { anim: ANIM.SPIN, sound: "zt.lich.lift" },
});

/** @param {State} s @param {number} tick */
function tickOne(s, tick) {
  const { e } = s;
  const hp = health(e);
  if (hp <= 0) return;
  const l = e.location;
  if (tick % (s.act ? 5 : 4) === 0) choose(s, l);
  // half his health gone: whatever he was at, he burns now
  if (!s.phase && s.act !== "roar" && hp <= HP / 2 && !["vanish", "appear", "laugh"].includes(s.act)) {
    prop(e, "zt:ward", true);
    s.spots = [];
    start(s, "roar", ANIM.ROAR);
    return;
  }
  if (s.act) {
    actTick(s, tick);
    return;
  }
  if (s.rest > 0) s.rest--;
  const foe = s.foe && U.isValid(s.foe) ? s.foe : undefined;
  s.near = foe && U.len(U.sub(foe.location, l)) <= CFG.near ? s.near + 1 : 0;
  s.unseen = foe && !s.sees ? s.unseen + 1 : 0;
  // thrown out of his chamber, out of sight of everyone, or cornered: he's off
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
  const can = options(s, l, foe, tick);
  if (!can.length) return;
  const act = pick(s, can, tick);
  s.done[act] = tick;
  s.ready[act] = tick + PHASES[s.phase].every[/** @type {"shoot"} */ (act)];
  if (act === "spin") s.struck = new Map();
  face(s, foe.location);
  start(s, act, BEGIN[act].anim);
  const { sound } = BEGIN[act];
  if (sound) U.sound(e.dimension, sound, l, 2, s.phase ? 1.15 : 1);
}

// ---------------------------------------------------------------- his death
/** Corpses playing out their death: entity id -> what's left to do. @type {Map<string, any>} */
const corpses = new Map();
/** The corpse's timeline: the fire in his ribs grows till it bursts, his dead fall apart, and he's gone. */
export const DEATH = { burst: 58, gone: 72 };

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
  // (knocked into the air as he fell: he dies on the ground all the same)
  loc.y = U.groundY(dim, loc.x, loc.z, loc.y + 0.5, 12) ?? loc.y;
  U.sound(dim, "zt.lich.death", loc, 3);
  U.tell(dim, loc, 64, "§2§lThe Dread Lich has fallen" + (killer ? " to §f" + /** @type {Player} */ (killer).name + "§2§l" : "") + "!");
  try {
    const corpse = dim.spawnEntity(CORPSE, loc);
    corpse.setRotation({ x: 0, y: yaw });
    corpses.set(corpse.id, { e: corpse, dim, loc, t: 0, killer, raised: Necro.raisedNear(dim, loc) });
  } catch {
    // (no corpse: it all happens now)
    Necro.raisedNear(dim, loc).forEach(Necro.crumble);
    loot(dim, loc, killer);
  }
}

/** What he leaves: his staff, netherite, diamonds and emeralds, a Totem of Undying, and experience. @param {Dimension} dim @param {Vector3} at @param {Entity | undefined} killer */
function loot(dim, at, killer) {
  try {
    if (!world.gameRules.doMobLoot) return;
  } catch {
    /* ignore */
  }
  for (const [id, n] of /** @type {Array<[string, number]>} */ ([[STAFF, 1], ["minecraft:netherite_ingot", U.randInt(1, 2)],
    ["minecraft:totem_of_undying", 1], ["minecraft:diamond", U.randInt(5, 9)], ["minecraft:emerald", U.randInt(6, 12)], ["minecraft:bone", U.randInt(3, 7)]])) {
    try {
      const it = dim.spawnItem(new ItemStack(id, n), { x: at.x, y: at.y + 1.5, z: at.z });
      it.applyImpulse({ x: U.rand(-0.14, 0.14), y: 0.28, z: U.rand(-0.14, 0.14) });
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
  const { dim, loc } = c;
  if (c.t >= 6 && c.t % 5 === 0) Necro.crumble(c.raised.shift());
  // it gets out of him a little more, and a little louder, each time
  if (c.t < DEATH.burst && c.t % 9 === 0) {
    U.particle(dim, "zt:dread_burst", { x: loc.x, y: loc.y + 3.6, z: loc.z });
    U.sound(dim, "zt.dread_orb.burst", loc, 1.5, 0.5 + c.t / 80);
    U.quake(dim, loc, 24, 0.2 + c.t / 120, 0.3);
  }
  if (c.t === DEATH.burst) {
    for (const up of [2.4, 3.6, 5]) U.particle(dim, "zt:dread_burst", { x: loc.x, y: loc.y + up, z: loc.z });
    U.particle(dim, "zt:dread_rise", { x: loc.x, y: loc.y + 0.1, z: loc.z });
    for (const size of [5, 12]) U.particle(dim, "zt:dread_wave", U.onFloor(dim, loc, 0.1), { size });
    U.sound(dim, "zt.lich.slam", loc, 3, 0.6);
    U.quake(dim, loc, 40, 1.8, 0.8);
    loot(dim, loc, c.killer);
  }
  if (c.t >= DEATH.gone) {
    c.raised.forEach(Necro.crumble);
    U.particle(dim, "zt:dread_burst", { x: loc.x, y: loc.y + 0.5, z: loc.z });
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
export function lichTick(tick) {
  if (tick % 40 === 27) scan();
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
