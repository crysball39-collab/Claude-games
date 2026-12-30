// The Lava Serpent: twenty-two blocks of magma plated with blackstone, at home in the Nether's oceans
// of lava. 50 health. It swims about with its back out of the lava, till it sees a player (or
// whoever hurt it: piglins are its enemies, and go for it of their own accord), hisses, and then,
// from the lava,
//   breathes fire: it rears up, and for two seconds what's before it burns;
//   whips its tail: it turns its back, and the tail comes up out of the lava and down on them, as
//   far as fifteen blocks behind it.
// Out of lava it turns to stone: a statue that only a pickaxe can hurt, and that a blow can shove along;
// till there's lava round it again, when it wakes.
// The Soul Lava Serpent, which lives in soul lava, does all of that too: it's bigger, has 100 health, hits
// twice as hard, and Fire Resistance alone won't keep its blue fire out. (Lava of either kind will do for both.)
import { ItemStack, system, world } from "@minecraft/server";
import { found } from "./enchants.js";
import * as Soul from "./soul_lava.js";
import { stunned } from "./stun.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const TYPE = "zt:lava_serpent";
export const CORPSE = "zt:lava_serpent_corpse";
export const SOUL = "zt:soul_lava_serpent";
export const SOUL_CORPSE = "zt:soul_lava_serpent_corpse";
export const PATCH = "zt:blackstone_patch";
export const GOOP = "zt:magma_goop";
export const HEAD = "zt:lava_serpent_head";
/** zt:anim and zt:look, as gen_serpent.py has them. */
export const ANIM = { NONE: 0, BREATH: 1, WHIP: 2, HISS: 3 };
export const LOOK = { ALIVE: 0, STONE: 1 };

export const CFG = {
  sight: 30, forget: 240, grudge: 400,
  // blocks and degrees a tick: at its ease, and after somebody
  speed: [0.1, 0.27], turn: [2, 4.5],
  // how far under the lava's surface its belly runs: at its ease, after somebody, and diving
  depth: [1.9, 1.25, 4.6],
  breath: { near: 3.5, reach: 16, ticks: 76, from: 20, to: 62, each: 10, range: 12, rest: [50, 80] },
  whip: { near: 7.5, reach: 15.8, turnFor: 45, ticks: 42, at: 23, wide: 1.5, rest: [40, 70] },
  hissTicks: 30,
  // out of lava this long it's stone; and back in it this long, it's itself again
  dryAfter: 8, meltAfter: 14,
  // near each player in the Nether, every five seconds, how likely one is to come up; how far off, and how many at once: about them, and further out
  spawn: { chance: 0.12, near: 24, far: 46, most: 2, within: 72, all: 4, out: 160 },
};
/**
 * What sets the two apart. size: how much bigger it is than a Lava Serpent (gen_serpent.py: KINDS); fire: what each half second in
 * its breath does, how much of that to someone with Fire Resistance, how long it burns on (seconds), and what it's made of; whip: what
 * its tail does; loot: how many of each, how often a head, experience, and what book it leaves now and then
 * @typedef {{ name: string, corpse: string, size: number, fire: { damage: number, through: number, burn: number, look: string, pitch: number }, whip: number,
 *   loot: { patches: number[], goop: number[], head: number, xp: number, book: string, often: number } }} Kind
 */
/** @type {Record<string, Kind>} */
export const KINDS = {
  [TYPE]: { name: "Lava Serpent", corpse: CORPSE, size: 1, fire: { damage: 3, through: 0, burn: 5, look: "zt:serpent_fire", pitch: 1 }, whip: 8,
    loot: { patches: [1, 3], goop: [1, 3], head: 0.1, xp: 15, book: "lava_walker", often: 0.1 } },
  [SOUL]: { name: "Soul Lava Serpent", corpse: SOUL_CORPSE, size: 2.5 / 2.2, fire: { damage: 6, through: 3, burn: 10, look: "zt:serpent_soulfire", pitch: 0.8 }, whip: 16,
    loot: { patches: [2, 5], goop: [2, 5], head: 0.2, xp: 30, book: "soul_aspect", often: 0.2 } },
};
/** Is it one of the two? @param {string} typeId */
export const isSerpent = (typeId) => typeId === TYPE || typeId === SOUL;
/** Where its mouth is as it breathes, and where its tail comes down (blocks ahead of it, and up; gen_serpent.py --look prints them). */
const MOUTH = { ahead: 4.4, up: 5.46, perDegree: 0.037 };
const TAIL = { base: { ahead: -6.6, up: 1.36 }, tip: { ahead: -15.4, up: 1.49, perDegree: 0.146 } };
/** How long each of its segments is (blocks). */
const SEGMENT = 1.24;
/** The surface of the Nether's oceans: their topmost block. */
const SEA = 31;

/**
 * @typedef {{ e: Entity, id: string, kind: Kind, anim: number, act: string, t: number, look: number, dry: number, wet: number, yaw: number, way: number | undefined, shut: boolean, speed: number, bend: number,
 *   aim: number, top: number, foe: Entity | undefined, sees: boolean, lost: number, met: number, grudge: { e: Entity, until: number } | undefined, plan: string,
 *   planned: number, rest: number, to: Vector3 | undefined, toUntil: number, dive: number, hurts: number[], hit: Set<string> }} State
 * anim: the animation it was last told; act: "", or what it's doing, t ticks in; look: its skin; dry, wet: ticks out of lava, or back in it; way: where it's heading round what's in its way; shut: whether that's right before it; bend, aim: as it
 * was last told; top: the topmost block of the lava it's in; lost: ticks since it last saw its foe; met: when it last hissed; plan: how it means to go for them;
 * to: where it's idling to; dive: till when it keeps under; hurts: when it was hurt last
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
  if (!U.isValid(e)) return;
  try {
    if (e.getProperty(id) !== v) e.setProperty(id, v);
  } catch (err) {
    U.trouble(`${e.typeId} ${id}`, err);
  }
}
/** @param {Entity} e @param {string} id */
function told(e, id) {
  try {
    return Number(e.getProperty(id) ?? 0);
  } catch {
    return 0;
  }
}
/** @param {Entity} e @param {string} ev */
function trigger(e, ev) {
  if (!U.isValid(e)) return;
  try {
    e.triggerEvent(ev);
  } catch (err) {
    U.trouble(`${e.typeId} ${ev}`, err);
  }
}
/** Which animation it's in. @param {State} s @param {number} n */
function animate(s, n) {
  if (s.anim === n) return;
  s.anim = n;
  U.signal(s.e, "zt:anim", "zt:act", n);
}
/** Its skin: its own, or stone. (Its events zt:petrify and zt:melt give it the variant that says the same.) @param {State} s @param {number} n */
function skin(s, n) {
  s.look = n;
  prop(s.e, "zt:look", n);
  trigger(s.e, n === LOOK.STONE ? "zt:petrify" : "zt:melt");
}
/** @param {number} v @param {number} a @param {number} b */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Starts running one (one that's just come, or that the world was loaded with). @param {Entity} e @returns {State} */
export function watch(e) {
  let s = live.get(e.id);
  if (s) return s;
  let look = LOOK.ALIVE;
  let yaw = 0;
  try {
    if (e.matches({ families: ["stone"] }) || e.getProperty("zt:look") === LOOK.STONE) look = LOOK.STONE;
    yaw = e.getRotation().y;
  } catch {
    /* ignore */
  }
  s = { e, id: e.id, kind: KINDS[e.typeId] ?? KINDS[TYPE], anim: -1, act: "", t: 0, look, dry: 0, wet: 0, yaw, way: undefined, shut: false, speed: 0, bend: 0, aim: 0, top: 0, foe: undefined, sees: false, lost: 0, met: -9999,
    grudge: undefined, plan: U.chance(0.5) ? "breath" : "whip", planned: system.currentTick, rest: 20, to: undefined, toUntil: 0, dive: 0, hurts: [], hit: new Set() };
  live.set(e.id, s);
  if (look === LOOK.STONE) s.anim = ANIM.NONE;
  animate(s, ANIM.NONE);
  if (look !== LOOK.STONE) trigger(e, "zt:sink");
  return s;
}
/** @param {Entity} e @param {string} [cause] */
export function onSpawn(e, cause) {
  const s = watch(e);
  if (cause !== "Loaded") U.spares(e, s.kind.name, 16);
}

/** Is it in lava, of either kind? @param {Dimension} dim @param {Vector3} l */
const inLava = (dim, l) => Soul.lavaAt(dim, l.x, l.y + 0.3, l.z) || Soul.lavaAt(dim, l.x, l.y + 1.2, l.z);
/** Where lava may touch it: its middle, and so far out to each side. */
const SIDES = [[0, 0], ...[0.8, 1.5].flatMap((r) => [[r, 0], [-r, 0], [0, r], [0, -r]])];
/** On which side of it there's lava, if there's any about it at all. @param {Dimension} dim @param {Vector3} l @returns {number[] | undefined} */
const lapped = (dim, l) => SIDES.find(([dx, dz]) =>
  Soul.lavaAt(dim, l.x + dx, l.y + 0.2, l.z + dz) || Soul.lavaAt(dim, l.x + dx, l.y + 1.1, l.z + dz));
/** The topmost block of the lava it's in. @param {Dimension} dim @param {Vector3} l */
function surface(dim, l) {
  let y = Math.floor(l.y + 1.2);
  if (!Soul.lavaAt(dim, l.x, y, l.z)) y--;
  for (let i = 0; i < 10 && Soul.lavaAt(dim, l.x, y + 1, l.z); i++) y++;
  return y;
}

// ---------------------------------------------------------------- how it moves
/** What it wants of the lava on its way: ahead and to its side, in blocks; first with room for all of it, and then for as much as there is. */
const FEEL = [[[5, 0], [9, 0], [3, 4], [3, -4]], [[5, 0], [9, 0]], [[3, 0]]];
/** A heading with lava ahead of its head, as near as may be to the one it wants. @param {State} s @param {Vector3} l @param {number} want @returns {number | undefined} */
function heading(s, l, want) {
  const dim = s.e.dimension;
  for (const feel of FEEL) {
    for (const off of [0, 25, -25, 55, -55, 90, -90, 130, -130, 180]) {
      const f = U.forward(want + off);
      if (feel.every(([a, b]) => Soul.lavaAt(dim, l.x + f.x * a - f.z * b, s.top, l.z + f.z * a + f.x * b))) return want + off;
    }
  }
  return undefined;
}

/** Turns toward a heading, by so many degrees at most, and bends as it does. @param {State} s @param {number} want @param {number} most */
function turn(s, want, most) {
  const by = clamp(U.wrapDeg(want - s.yaw), -most, most);
  s.yaw = U.wrapDeg(s.yaw + by);
  try {
    s.e.setRotation({ x: 0, y: s.yaw });
  } catch {
    /* ignore */
  }
  // (its body follows where its head has been)
  const bend = clamp((by / Math.max(0.14, s.speed)) * SEGMENT, -16, 16);
  s.bend += (bend - s.bend) * 0.12;
  const now = Math.round(s.bend * 2) / 2;
  if (Math.abs(now - told(s.e, "zt:bend")) >= 1) prop(s.e, "zt:bend", now);
}

/** One tick's way through the lava. @param {State} s @param {Vector3} l @param {number} speed blocks a tick @param {number} depth @param {number} tick */
function swim(s, l, speed, depth, tick) {
  s.speed += clamp(speed - s.speed, -0.05, 0.02);
  const f = U.forward(s.yaw);
  const y = s.top + 0.9 - depth * s.kind.size;
  const vy = clamp((y - l.y) * 0.2, -0.22, 0.22);
  try {
    s.e.clearVelocity();
    s.e.applyImpulse({ x: f.x * s.speed, y: vy, z: f.z * s.speed });
  } catch {
    /* ignore */
  }
  // it leaves a wake where its neck breaks the surface
  if (s.speed > 0.12 && depth < 3 && tick % 12 === 0) U.particle(s.e.dimension, "zt:lava_surge", { x: l.x + f.x * 3, y: s.top + 0.95, z: l.z + f.z * 3 }, { size: 0.5 });
}

/** After a place, round what's in the way. @param {State} s @param {Vector3} l @param {Vector3} goal @param {number} pace 0 at its ease, 1 after somebody @param {number} tick */
function follow(s, l, goal, pace, tick) {
  if (s.way === undefined || tick % 4 === 0) {
    s.way = heading(s, l, U.yawTo(l, goal));
    const f = U.forward(s.yaw);
    s.shut = !Soul.lavaAt(s.e.dimension, l.x + f.x * 2.6, s.top, l.z + f.z * 2.6);
  }
  const depth = tick < s.dive ? CFG.depth[2] : CFG.depth[pace] + (pace ? 0 : Math.sin(tick / 40) * 0.5);
  if (s.way === undefined) {
    // nowhere to go: it turns about where it is
    turn(s, U.yawTo(l, goal), CFG.turn[pace]);
    swim(s, l, 0, depth, tick);
    return;
  }
  turn(s, s.way, CFG.turn[pace]);
  const off = Math.abs(U.wrapDeg(s.way - s.yaw));
  swim(s, l, s.shut ? 0 : CFG.speed[pace] * (off > 60 ? 0.35 : off > 25 ? 0.7 : 1), depth, tick);
}

/** Somewhere about, in the lava. @param {State} s @param {Vector3} l @returns {Vector3 | undefined} */
function wander(s, l) {
  const dim = s.e.dimension;
  for (let i = 0; i < 6; i++) {
    const at = U.offsetFrom(l, s.yaw + U.rand(-110, 110), U.rand(12, 26));
    if (Soul.lavaAt(dim, at.x, s.top, at.z)) return at;
  }
  return undefined;
}

// ---------------------------------------------------------------- whom it's after
/** @param {Entity} e */
const quarry = (e) => (e.typeId === "minecraft:player" ? U.isVulnerablePlayer(/** @type {Player} */ (e)) : true) && health(e) > 0;

/** The nearest it can see, or whoever hurt it last. @param {State} s @param {Vector3} l @param {number} tick */
function choose(s, l, tick) {
  const { e } = s;
  const dim = e.dimension;
  const eye = { x: l.x, y: s.top + 4, z: l.z };
  /** @type {Entity[]} */
  const all = [];
  try {
    all.push(...dim.getPlayers({ location: l, maxDistance: CFG.sight }), ...dim.getEntities({ type: "zt:player", location: l, maxDistance: CFG.sight }));
  } catch {
    /* ignore */
  }
  if (s.grudge && (tick > s.grudge.until || !U.isValid(s.grudge.e) || health(s.grudge.e) <= 0)) s.grudge = undefined;
  if (s.grudge && !all.some((o) => o.id === s.grudge?.e.id)) all.push(s.grudge.e);
  const marks = all.filter((o) => U.isValid(o) && quarry(o)).map((o) => ({ o, d: U.dist2D(o.location, l) - (o.id === s.grudge?.e.id ? 8 : o.id === s.foe?.id ? 3 : 0) }))
    .filter((m) => m.d < CFG.sight).sort((a, b) => a.d - b.d).slice(0, 4);
  const seen = marks.find((m) => U.clearLine(dim, eye, U.centerOf(m.o)));
  s.sees = !!seen;
  if (seen) {
    s.foe = seen.o;
    s.lost = 0;
  } else if (s.foe && (s.lost += 10) > CFG.forget) s.foe = undefined;
}

// ---------------------------------------------------------------- what it does
/** @param {State} s @param {string} act @param {number} anim @param {boolean} [up] whether its neck comes up out of the lava */
function start(s, act, anim, up = false) {
  s.act = act;
  s.t = 0;
  animate(s, anim);
  if (up) {
    trigger(s.e, "zt:rear");
    const l = s.e.location;
    const at = U.offsetFrom(l, s.yaw, 2.5);
    U.particle(s.e.dimension, "zt:lava_surge", { x: at.x, y: s.top + 0.95, z: at.z }, { size: 1.6 });
    U.sound(s.e.dimension, "zt.serpent.splash", at, 1.2, U.rand(0.9, 1.1));
  }
}
/** @param {State} s @param {number[]} rest */
function finish(s, rest) {
  if (s.act === "breath" || s.act === "hiss") trigger(s.e, "zt:sink");
  s.act = "";
  s.t = 0;
  s.rest = U.randInt(rest[0], rest[1]);
  s.planned = system.currentTick;
  s.aim = 0;
  animate(s, ANIM.NONE);
  prop(s.e, "zt:aim", 0);
}

/** Raises or lowers its aim toward an angle. @param {State} s @param {number} want @param {number} most */
function raise(s, want, most) {
  s.aim += clamp(want - s.aim, -most, most);
  const now = Math.round(s.aim);
  if (now !== told(s.e, "zt:aim")) prop(s.e, "zt:aim", now);
}

/** Where its mouth is, as it breathes. @param {State} s @param {Vector3} l */
const mouth = (s, l) => U.offsetFrom(l, s.yaw, MOUTH.ahead * s.kind.size, 0, (MOUTH.up + s.aim * MOUTH.perDegree) * s.kind.size);

/** Whoever its breath burns. @param {State} s @param {Vector3} from @param {Vector3} dir */
function scorch(s, from, dir) {
  const { e } = s;
  const dim = e.dimension;
  const B = CFG.breath;
  const F = s.kind.fire;
  for (const o of U.livingAround(dim, from, B.range + 2)) {
    if (o.id === e.id || o.matches({ families: ["lava_born"] })) continue;
    const c = U.centerOf(o);
    const to = U.sub(c, from);
    const along = to.x * dir.x + to.y * dir.y + to.z * dir.z;
    if (along < 0.2 || along > B.range) continue;
    const aside = U.len(U.sub(to, U.scale(dir, along)));
    if (aside > 1 + along * 0.2 + U.bodySize(o).r || !U.clearLine(dim, from, c)) continue;
    // (soul fire gets through Fire Resistance, or half of it does)
    let resists = false;
    try {
      resists = !!o.getEffect("fire_resistance");
    } catch {
      /* ignore */
    }
    if (!resists) U.hurt(o, F.damage, e, "fire");
    else if (F.through) U.hurt(o, F.through, e, "magic");
    try {
      if (!resists) o.setOnFire(F.burn, true);
    } catch {
      /* it doesn't burn */
    }
  }
}

/** Its tail comes down behind it. @param {State} s @param {Vector3} l */
function lash(s, l) {
  const { e } = s;
  const dim = e.dimension;
  const W = CFG.whip;
  const k = s.kind.size;
  const base = U.offsetFrom(l, s.yaw, TAIL.base.ahead * k, 0, TAIL.base.up * k);
  const tip = U.offsetFrom(l, s.yaw, TAIL.tip.ahead * k, 0, (TAIL.tip.up + s.aim * TAIL.tip.perDegree) * k);
  const mid = U.scale(U.add(base, tip), 0.5);
  for (const o of U.livingAround(dim, mid, 8.5 * k)) {
    if (o.id === e.id || o.matches({ families: ["lava_born"] })) continue;
    const size = U.bodySize(o);
    // the nearest part of it to the tail
    const q = o.location;
    const near = [0.2, 0.5, 0.9].map((h) => U.distToSegment({ x: q.x, y: q.y + Math.min(size.h, 6) * h, z: q.z }, base, tip));
    if (Math.min(...near) > W.wide * k + size.r) continue;
    // (a roof takes the blow)
    const c = U.centerOf(o);
    if (!U.clearLine(dim, { x: c.x, y: c.y + 3.2, z: c.z }, c)) continue;
    U.hurt(o, s.kind.whip, e);
    const out = U.forward(s.yaw + 180);
    const side = Math.sign((q.x - l.x) * out.z - (q.z - l.z) * out.x) || 1;
    U.knock(o, out.x * 0.6 + out.z * side * 0.8, out.z * 0.6 - out.x * side * 0.8, 1.3, 0.55);
  }
  for (let i = 0; i <= 4; i++) {
    const at = U.add(base, U.scale(U.sub(tip, base), i / 4));
    U.particle(dim, "zt:lava_surge", { x: at.x, y: at.y - 0.6, z: at.z }, { size: 0.7 + i * 0.2 });
  }
  U.particle(dim, "zt:stone_dust", tip);
  U.sound(dim, "zt.serpent.slam", tip, 1.2, U.rand(0.9, 1.1));
  U.quake(dim, tip, 14, 0.7, 0.3);
}

/** One tick of what it's in the middle of. @param {State} s @param {Vector3} l @param {number} tick */
function actTick(s, l, tick) {
  const { e } = s;
  const dim = e.dimension;
  const foe = s.foe && U.isValid(s.foe) ? s.foe : undefined;
  s.t++;
  if (s.act === "hiss") {
    if (foe) turn(s, U.yawTo(l, foe.location), 5);
    swim(s, l, 0, CFG.depth[1], tick);
    if (s.t === 8) U.sound(dim, "zt.serpent.hiss", l, 1.4, U.rand(0.9, 1.05));
    if (s.t >= CFG.hissTicks) finish(s, [4, 14]);
  } else if (s.act === "breath") {
    const B = CFG.breath;
    const burning = s.t >= B.from && s.t < B.to;
    if (foe) turn(s, U.yawTo(l, foe.location), burning ? 2.4 : 7);
    swim(s, l, 0, CFG.depth[1], tick);
    const from = mouth(s, l);
    if (foe) {
      const c = U.centerOf(foe);
      raise(s, clamp(Math.atan2(c.y - from.y, Math.max(1, U.dist2D(c, l) - MOUTH.ahead * s.kind.size)) / U.DEG, -55, 55), burning ? 2.5 : 6);
    }
    if (s.t === 5) U.sound(dim, "zt.serpent.inhale", from, 1.3);
    if (s.t === B.from) U.sound(dim, "zt.serpent.fire", from, 1.5, s.kind.fire.pitch);
    if (burning) {
      const f = U.forward(s.yaw);
      const flat = Math.cos(s.aim * U.DEG);
      const dir = { x: f.x * flat, y: Math.sin(s.aim * U.DEG), z: f.z * flat };
      if (s.t % 2 === 0) U.particle(dim, s.kind.fire.look, from, { dir });
      if (s.t % 9 === 0) U.sound(dim, "zt.serpent.burning", from, 1, U.rand(0.8, 1.1));
      if ((s.t - B.from) % B.each === 4) scorch(s, from, dir);
    }
    if (s.t >= B.ticks) finish(s, B.rest);
  } else if (s.act === "turn") {
    // its back to them, before the tail comes up
    if (!foe) return finish(s, [10, 20]);
    const want = U.yawTo(foe.location, l);
    turn(s, want, 7.5);
    swim(s, l, 0.03, CFG.depth[1], tick);
    const d = U.dist2D(l, foe.location);
    if (d < CFG.whip.near - 3 || d > CFG.whip.reach + 4 || s.t > CFG.whip.turnFor) return finish(s, [6, 14]);
    if (Math.abs(U.wrapDeg(want - s.yaw)) < 8) {
      start(s, "whip", ANIM.WHIP);
      U.sound(dim, "zt.serpent.splash", U.offsetFrom(l, s.yaw, -9, 0, 1), 1.2, 1.1);
      U.particle(dim, "zt:lava_surge", { ...U.offsetFrom(l, s.yaw, -9), y: s.top + 0.95 }, { size: 1.8 });
    }
  } else if (s.act === "whip") {
    const W = CFG.whip;
    if (foe && s.t < W.at - 7) {
      turn(s, U.yawTo(foe.location, l), 4);
      raise(s, clamp(((foe.location.y + 0.8 - l.y) / s.kind.size - TAIL.tip.up) / TAIL.tip.perDegree, -4, 38), 4);
    }
    swim(s, l, 0, CFG.depth[1], tick);
    if (s.t === W.at - 5) U.sound(dim, "zt.serpent.whip", U.offsetFrom(l, s.yaw, -8, 0, 4), 1.4, U.rand(0.9, 1.1));
    if (s.t === W.at) lash(s, l);
    if (s.t >= W.ticks) finish(s, W.rest);
  } else finish(s, [10, 20]);
}

/** Is there room over the lava for its neck to come up, or its tail? @param {State} s @param {Vector3} l @param {number} yaw @param {number} ahead @param {number} up */
const room = (s, l, yaw, ahead, up) => U.clearLine(s.e.dimension, { x: l.x, y: s.top + 1.5, z: l.z }, U.offsetFrom(l, yaw, ahead, 0, up));

/** It's seen somebody, and nothing keeps it: where it goes, and what it does about them. @param {State} s @param {Vector3} l @param {Entity} foe @param {number} tick */
function hunt(s, l, foe, tick) {
  const [near, reach] = [CFG.whip.near * s.kind.size, CFG.whip.reach * s.kind.size];
  const at = foe.location;
  const d = U.dist2D(l, at);
  const h = at.y - (s.top + 1);
  if (s.sees && tick - s.met > 900 && d < 24) {
    s.met = tick;
    start(s, "hiss", ANIM.HISS, true);
    return;
  }
  // (one way of going for them hasn't come off for a while: the other)
  if (tick - s.planned > 140) {
    s.plan = s.plan === "breath" ? "whip" : "breath";
    s.planned = tick;
  }
  const ready = s.rest <= 0 && s.sees && tick >= s.dive;
  if (s.plan === "breath") {
    if (ready && d > CFG.breath.near && d < CFG.breath.reach - 1 && Math.abs(U.wrapDeg(U.yawTo(l, at) - s.yaw)) < 50 && room(s, l, U.yawTo(l, at), MOUTH.ahead * s.kind.size + 0.5, MOUTH.up * s.kind.size)) {
      s.plan = U.chance(0.35) ? "breath" : "whip";
      start(s, "breath", ANIM.BREATH, true);
      return;
    }
    // near enough, and not so near that they're under its chin
    follow(s, l, d < CFG.breath.near + 2 ? U.offsetFrom(l, U.yawTo(at, l), 14) : at, 1, tick);
    return;
  }
  if (ready && d > near && d < reach - 0.8 && h < 4.5 && h > -4 && room(s, l, U.yawTo(l, at), 6, 5)) {
    s.plan = U.chance(0.35) ? "whip" : "breath";
    start(s, "turn", ANIM.NONE);
    return;
  }
  // round about them, a tail's length off
  follow(s, l, d < near + 1 ? U.offsetFrom(l, U.yawTo(at, l), 14) : d > reach - 3 ? at : U.offsetFrom(l, U.yawTo(l, at) + 90, 10), 1, tick);
}

// ---------------------------------------------------------------- stone
/** Out of lava, it's stone. @param {State} s @param {Vector3} l */
function petrify(s, l) {
  const { e } = s;
  if (s.act) finish(s, [20, 20]);
  s.wet = 0;
  s.foe = undefined;
  prop(e, "zt:bend", 0);
  trigger(e, "zt:sink");
  skin(s, LOOK.STONE);
  try {
    e.clearVelocity();
    e.extinguishFire(false);
  } catch {
    /* ignore */
  }
  U.sound(e.dimension, "zt.serpent.stone", l, 1.2);
  U.particle(e.dimension, "zt:stone_dust", { x: l.x, y: l.y + 1.2, z: l.z });
}

/** Lava round it again: it wakes. @param {State} s @param {Vector3} l @param {number} tick */
function melt(s, l, tick) {
  const { e } = s;
  s.dry = 0;
  s.bend = 0;
  s.speed = 0;
  s.rest = 30;
  s.met = tick - 9999;
  try {
    s.yaw = e.getRotation().y;
  } catch {
    /* ignore */
  }
  skin(s, LOOK.ALIVE);
  U.sound(e.dimension, "zt.serpent.splash", l, 1.2, 0.9);
  U.sound(e.dimension, "zt.serpent.hiss", l, 1, 1.1);
  U.particle(e.dimension, "zt:lava_surge", { x: l.x, y: l.y + 1.6, z: l.z }, { size: 2 });
}

/** A statue. @param {State} s @param {Vector3} l @param {number} tick */
function stoneTick(s, l, tick) {
  if (tick % 4) return;
  if (!lapped(s.e.dimension, l)) {
    s.wet = 0;
    return;
  }
  s.wet += 4;
  U.particle(s.e.dimension, "zt:lava_surge", { x: l.x, y: l.y + 0.6, z: l.z }, { size: 0.5 });
  if (s.wet >= CFG.meltAfter) melt(s, l, tick);
}

/** Somebody struck one with what's in their hand. @param {Entity} e @param {Entity} by */
export function onStruck(e, by) {
  const s = live.get(e.id) ?? watch(e);
  if (s.look !== LOOK.STONE) return;
  const l = e.location;
  const dir = U.norm({ x: l.x - by.location.x, y: 0, z: l.z - by.location.z });
  try {
    // (a blow moves it along a little)
    e.applyImpulse({ x: dir.x * 0.42, y: 0.12, z: dir.z * 0.42 });
  } catch {
    /* ignore */
  }
  U.sound(e.dimension, "hit.stone", l, 1, 0.7);
  U.particle(e.dimension, "zt:stone_dust", { x: l.x, y: l.y + 1.2, z: l.z });
  if (by.typeId === "minecraft:player") {
    U.actionbar(/** @type {Player} */ (by), "§7Stone, till there's lava round it. §fOnly a pickaxe can hurt it");
  }
}

/** It was hurt: it remembers who by. @param {Entity} e @param {Entity | undefined} by */
export function onHurt(e, by) {
  const s = live.get(e.id) ?? watch(e);
  const now = system.currentTick;
  if (!by || !U.isValid(by) || by.id === e.id || isSerpent(by.typeId)) return;
  if (by.typeId === "minecraft:player" && !U.isVulnerablePlayer(/** @type {Player} */ (by))) return;
  s.grudge = { e: by, until: now + CFG.grudge };
  // hit again and again from out of its reach, it goes under for a while
  s.hurts = [...s.hurts.filter((t) => now - t < 160), now];
  if (s.hurts.length >= 3 && !s.act && s.look !== LOOK.STONE && U.dist2D(by.location, e.location) > CFG.breath.reach) {
    s.dive = now + 90;
    s.hurts = [];
  }
}

// ---------------------------------------------------------------- its death
/** Corpses, sinking: entity id -> when it's gone. @type {Map<string, { e: Entity, t: number, dim: Dimension, loc: Vector3 }>} */
const corpses = new Map();

/** @param {Entity} dead @param {any} source */
export function onDied(dead, source) {
  let loc;
  let dim;
  let yaw = 0;
  let look = live.get(dead.id)?.look;
  const kind = KINDS[dead.typeId] ?? KINDS[TYPE];
  live.delete(dead.id);
  try {
    loc = { ...dead.location };
    dim = dead.dimension;
    yaw = dead.getRotation().y;
    look ??= dead.matches({ families: ["stone"] }) ? LOOK.STONE : LOOK.ALIVE;
  } catch {
    return;
  }
  try {
    dead.remove();
  } catch {
    /* the game's own death plays instead */
  }
  const killer = U.isValid(source?.damagingEntity) ? source.damagingEntity : undefined;
  if (look === LOOK.STONE) {
    // a statue breaks up
    for (const ahead of [3, 0, -3, -6, -9]) U.particle(dim, "zt:stone_dust", U.offsetFrom(loc, yaw, ahead, 0, 1.2));
    U.sound(dim, "dig.stone", loc, 1.5, 0.5);
    U.sound(dim, "zt.serpent.slam", loc, 1, 0.8);
  } else {
    U.sound(dim, "zt.serpent.death", loc, 2, kind.fire.pitch);
    U.particle(dim, "zt:lava_surge", { x: loc.x, y: loc.y + 1.4, z: loc.z }, { size: 2.4 });
    try {
      const corpse = dim.spawnEntity(kind.corpse, loc);
      corpse.setRotation({ x: 0, y: yaw });
      corpses.set(corpse.id, { e: corpse, t: 0, dim, loc });
    } catch {
      /* ignore */
    }
  }
  loot(dim, loc, killer, kind.loot);
}

/** What it leaves: at the side of whoever killed it, for the lava would have it. @param {Dimension} dim @param {Vector3} loc @param {Entity | undefined} killer @param {Kind["loot"]} L */
function loot(dim, loc, killer, L) {
  if (killer?.typeId === "minecraft:player") {
    try {
      /** @type {Player} */ (killer).addExperience(L.xp);
    } catch {
      /* ignore */
    }
  }
  try {
    if (!world.gameRules.doMobLoot) return;
  } catch {
    /* ignore */
  }
  let more = 0;
  try {
    more = killer?.getComponent("minecraft:equippable")?.getEquipment(/** @type {any} */ ("Mainhand"))?.getComponent("minecraft:enchantable")?.getEnchantment("looting")?.level ?? 0;
  } catch {
    more = 0;
  }
  let at = { x: loc.x, y: loc.y + 1.5, z: loc.z };
  if (killer && inLava(dim, loc)) {
    // (a step before them, toward where it died, if there's room)
    const k = killer.location;
    const to = U.offsetFrom(k, U.yawTo(k, loc), 0.8, 0, 1);
    at = !Soul.lavaAt(dim, to.x, to.y - 1.2, to.z) && U.clearLine(dim, { x: k.x, y: k.y + 1, z: k.z }, to) ? to : { x: k.x, y: k.y + 0.6, z: k.z };
  }
  const all = [new ItemStack(PATCH, U.randInt(L.patches[0], L.patches[1] + more)), new ItemStack(GOOP, U.randInt(L.goop[0], L.goop[1] + more))];
  if (U.chance(L.head + more * 0.02)) all.push(new ItemStack(HEAD, 1));
  if (killer && U.chance(L.often + more * 0.02)) all.push(found(2, [L.book]));
  for (const item of all) {
    try {
      dim.spawnItem(item, at);
    } catch {
      /* ignore */
    }
  }
  U.particle(dim, "zt:lava_surge", at, { size: 0.4 });
}

// ---------------------------------------------------------------- where they come from
/** Is there an ocean here, deep and wide enough for one? @param {Dimension} dim @param {number} x @param {number} z */
function deep(dim, x, z) {
  if (!Soul.lavaAt(dim, x, SEA, z) || !Soul.lavaAt(dim, x, SEA - 3, z)) return false;
  for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) if (!Soul.lavaAt(dim, x + dx, SEA, z + dz)) return false;
  try {
    return [1, 3, 5].every((h) => dim.getBlock({ x: Math.floor(x), y: SEA + h, z: Math.floor(z) })?.isAir);
  } catch {
    return false;
  }
}

/** One comes up out of the deep, some way off from a player: of the kind that lives in what's there. @param {Player} p @returns {Entity | undefined} */
export function emerge(p) {
  const dim = p.dimension;
  const l = p.location;
  const S = CFG.spawn;
  const others = [TYPE, SOUL].flatMap((type) => dim.getEntities({ type, location: l, maxDistance: S.out }));
  if (others.length >= S.all || others.filter((e) => U.len(U.sub(e.location, l)) < S.within).length >= S.most) return undefined;
  for (let i = 0; i < 6; i++) {
    const at = U.offsetFrom(l, U.rand(-180, 180), U.rand(S.near, S.far));
    if (!deep(dim, at.x, at.z)) continue;
    if (dim.getPlayers({ location: at, maxDistance: S.near - 2 }).length) continue;
    try {
      const e = dim.spawnEntity(Soul.soulAt(dim, at.x, SEA, at.z) ? SOUL : TYPE, { x: at.x, y: SEA - 3.5, z: at.z });
      e.setRotation({ x: 0, y: U.rand(-180, 180) });
      return e;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** Every five seconds. */
function spawnTick() {
  try {
    if (world.getDifficulty() === "Peaceful" || !world.gameRules.doMobSpawning) return;
  } catch {
    return;
  }
  for (const p of world.getAllPlayers()) {
    try {
      if (p.dimension.id !== "minecraft:nether" || p.getGameMode() === "Spectator" || Math.abs(p.location.y - SEA) > 40 || !U.chance(CFG.spawn.chance)) continue;
      emerge(p);
    } catch {
      /* another time */
    }
  }
}

/** Finds any the world was loaded with. */
function scan() {
  const seen = new Set();
  for (const p of world.getAllPlayers()) {
    try {
      const dim = p.dimension;
      if (seen.has(dim.id)) continue;
      seen.add(dim.id);
      for (const type of [TYPE, SOUL]) for (const e of dim.getEntities({ type })) if (health(e) > 0) watch(e);
    } catch {
      /* ignore */
    }
  }
}

/** @param {State} s @param {number} tick */
function tickOne(s, tick) {
  const { e } = s;
  if (health(e) <= 0) return;
  const l = e.location;
  const dim = e.dimension;
  if (s.look === LOOK.STONE) {
    stoneTick(s, l, tick);
    return;
  }
  if (!inLava(dim, l)) {
    // (it falls, and slides toward any that touches it: it may end up in some)
    const side = lapped(dim, l);
    if (!side && ++s.dry >= CFG.dryAfter) petrify(s, l);
    else {
      try {
        if (side) e.clearVelocity();
        e.applyImpulse({ x: (side?.[0] ?? 0) * 0.07, y: side ? -0.12 : -0.08, z: (side?.[1] ?? 0) * 0.07 });
      } catch {
        /* ignore */
      }
    }
    return;
  }
  s.dry = 0;
  const turnOf = tick + (Number(s.id.slice(-2)) || 0);
  if (turnOf % 10 === 0) {
    s.top = surface(dim, l);
    choose(s, l, tick);
  } else if (!s.top) s.top = surface(dim, l);
  if (stunned(e)) {
    if (s.act) finish(s, [10, 20]);
    swim(s, l, 0, CFG.depth[1], tick);
    return;
  }
  if (s.act) {
    actTick(s, l, tick);
    return;
  }
  if (s.rest > 0) s.rest--;
  const foe = s.foe && U.isValid(s.foe) && s.foe.dimension.id === dim.id ? s.foe : undefined;
  if (foe) {
    hunt(s, l, foe, tick);
    return;
  }
  // at its ease
  if (!s.to || tick > s.toUntil || U.dist2D(s.to, l) < 4) {
    s.to = wander(s, l);
    s.toUntil = tick + U.randInt(140, 320);
    if (U.chance(0.25)) s.dive = tick + U.randInt(80, 200);
  }
  follow(s, l, s.to ?? U.offsetFrom(l, s.yaw + 60, 8), 0, tick);
}

/** @param {number} tick */
export function serpentTick(tick) {
  if (tick % 40 === 33) scan();
  if (tick % 100 === 61) spawnTick();
  for (const [id, s] of [...live]) {
    if (!U.isValid(s.e)) {
      live.delete(id);
      continue;
    }
    // (each by itself: what goes wrong with one doesn't stop the others)
    try {
      tickOne(s, tick);
    } catch (err) {
      if (U.isValid(s.e)) U.trouble(s.kind.name, err);
    }
  }
  for (const [id, c] of [...corpses]) {
    c.t++;
    if (c.t === 30 || c.t === 44) U.particle(c.dim, "zt:lava_surge", { x: c.loc.x, y: c.loc.y + 1.4, z: c.loc.z }, { size: 1.6 });
    if (c.t < 60) continue;
    corpses.delete(id);
    try {
      if (U.isValid(c.e)) c.e.remove();
    } catch {
      /* ignore */
    }
  }
}
