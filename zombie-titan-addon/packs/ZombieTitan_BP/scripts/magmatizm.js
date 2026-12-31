// Magmatizm, who sleeps under the lava oceans of the Nether till a Lava Totem's thrown in one
// (lava_totem.js; a spawn egg calls him up anywhere). 750 health: a giant piece of a broken pot, made of
// magma, with one orange eye in the middle of it, a snake's, and five smaller shards about him. He
// floats, over lava as over land and through whatever's in his way, some way off whoever he's
// after, and by turns
//   Laser Bullets      three bursts of three purple bolts out of his eye (a raised shield stops them)
//   Shard Impale       his five shards turn their points on you and fly, one after another; they stick
//                      where they hit, till he pulls them out and home. Hit one while it's stuck,
//                      and he feels it
//   Reflecting Beam    the shards draw in before him and point at each other, and a light goes from one to
//                      the next, faster and faster, till it's a star of white lines; they meet in a
//                      point, and out of that comes a beam that follows you (no faster than you walk)
//   Summon Minions     three Mini Shards come up out of the ground about you
// Half his health gone, he roars, and from then on he leaves you less and less time between.
// When things happen in each of these, and where his shards are then, is in magmatizm_shape.js, made
// from his animations: so the light's heard where it's seen, and a shard flies off from where it hung.
// There's another kind of him, with soul fire in him: he does all this harder, and four things more
// (soul_magmatizm.js). What sets the one apart from the other is his Kind.
import { ItemStack, system, world } from "@minecraft/server";
import * as Bullets from "./bullets.js";
import { found } from "./enchants.js";
import { BEAM, BULLETS, DEATH, DOT, EYE, IMPALE, PUPIL, RISE, ROAR, SHARD_TIP, SHARDS, SUMMON, TIPS } from "./magmatizm_shape.js";
import * as Necro from "./necromancer.js";
import * as Soul from "./soul_lava.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const TYPE = "zt:magmatizm";
export const CORPSE = "zt:magmatizm_corpse";
export const SHARD = "zt:magma_shard";
export const RAY = "zt:light_beam";
export const MINI = "zt:mini_shard";
/** What he leaves behind (soul_of_fire.js). */
export const PRIZE = "zt:soul_of_fire";
/** And what opens the Osmatron Trials (osmatron_trials.js). */
const KEY = "zt:osmatron_trial_key";
export const HP = 750;
/** zt:anim, as his animation controller knows it (gen_magmatizm_anims.py: ACTS). */
export const ANIM = { NONE: 0, BULLETS: 1, IMPALE: 2, BEAM: 3, SUMMON: 4, RISE: 5, ROAR: 6 };
/** Which of its two shapes each of his five shards has (gen_magmatizm_art.py: KIND). */
const SHAPE = [0, 1, 0, 1, 0];

export const CFG = {
  // how far he sees, and how far from where he came up he'll go after anyone
  sight: 56, leash: 80,
  // how he floats: how far off whoever he's after, how far his point is over their feet, how fast (blocks a tick; and with
  // a long way to go), how long he stays in one place, how often he'd rather be over the ground, where a sword can get at him, and how fast
  // he turns (degrees a tick)
  near: 5, far: 12, over: [0.6, 3], speed: 0.2, hurry: 0.45, stay: [60, 120], ashore: 0.6, turn: 6,
  // ticks between one thing he does and the next: hale, and with next to no health left; how long he leaves each before he does it again
  rest: [[30, 46], [10, 20]], every: { bullets: 0, impale: 140, beam: 400, summon: 360 }, weight: { bullets: 3, impale: 3, beam: 3, summon: 2.5 },
  // damage: of each of the nine; lead: how far ahead of someone running he aims, hale and at the end; fan: how far apart the three of a
  // burst fly (degrees); fire: for how long whoever's hit burns (seconds)
  laser: { damage: 5, speed: 1.3, lead: [0.4, 0.8], fan: 1.6, fire: 0 },
  // stuck: for how long, the last so many of it shaking; reel: what he takes from a blow to one
  shard: { damage: 10, back: 4, speed: 1.7, homeSpeed: 1.4, reach: 56, stuck: 28, shaking: 9, reel: 15, wide: 0.8, fire: 0 },
  // walk: how fast it comes after you (blocks a tick), hale and at the end; short: how far short of you it starts (or, if you're right before
  // him, how far to one side); thick: in tenths
  ray: { damage: 4, every: 5, fire: 4, wide: 0.7, reach: 72, walk: [0.2, 0.26], short: [9, 6], thick: 9 },
  // how many come at a time, how many he keeps up at most, how far from you
  minis: { many: 3, cap: 6, near: 3, far: 8, opens: 10 },
  xp: 750,
};

/**
 * Something only one kind of him does: its animation; in how many ticks from his coming he may do it first; whether he does it without seeing
 * whom he's after; whether now's the time for it; and one tick of it (s.t ticks in)
 * @typedef {{ anim: number, first: number, blind?: boolean, can?: (s: State, foe: Entity) => boolean, tick: (s: State, tick: number) => void }} Act
 */
/**
 * One kind of him: his body, what's left of it, his shards, his beam, his small ones and his bolts; what he's called, what that's written under, and in
 * which colours; how much bigger than the first of them he is, how much health he has, how strong he is; how much deeper his voice is; what's seen of
 * him; what else he does; how what he touches burns; what he leaves; and of what only he does: what's about of it, what of it goes on whatever he's
 * doing, and whether something that's been struck was part of it
 * @typedef {{ type: string, corpse: string, shard: string, ray: string, mini: string, bolt: string, name: string, lore: string, dark: string, light: string,
 *   size: number, hp: number, cfg: typeof CFG, tone: number, fx: { burst: string, chips: string, embers: string, circle: string, ping: string, gather: string,
 *   burn: string, pop: string, surge: string }, acts: Record<string, Act>, burn: (e: Entity, seconds: number, by: Entity) => void, leaves: () => ItemStack[],
 *   mine?: (s: State) => Entity[], tick?: (s: State, tick: number) => void, struck?: (s: State, e: Entity, who: Entity) => boolean }} Kind
 */
/** @type {Kind} */
export const PLAIN = {
  type: TYPE, corpse: CORPSE, shard: SHARD, ray: RAY, mini: MINI, bolt: Bullets.LASER, name: "Magmatizm", lore: "Who sleeps under the lava", dark: "§6", light: "§e",
  size: 1, hp: HP, cfg: CFG, tone: 1,
  fx: { burst: "zt:magma_burst", chips: "zt:clay_chips", embers: "zt:embers", circle: "zt:magma_circle", ping: "zt:light_ping", gather: "zt:light_gather",
    burn: "zt:light_burn", pop: "zt:laser_pop", surge: "zt:lava_surge" },
  acts: {},
  burn: (e, seconds) => {
    try {
      e.setOnFire(seconds, true);
    } catch {
      /* it doesn't burn */
    }
  },
  leaves: () => [new ItemStack(PRIZE, 1), new ItemStack(KEY, 1), new ItemStack("minecraft:netherite_ingot", U.randInt(1, 2)), new ItemStack("zt:magma_goop", U.randInt(4, 8)),
    new ItemStack("zt:blackstone_patch", U.randInt(2, 5)), found(4)],
};
/** Every kind of him, by what he is. @type {Map<string, Kind>} */
export const KINDS = new Map([[TYPE, PLAIN]]);
/** Is it a shard of one of them? @param {string} type */
export const isShard = (type) => [...KINDS.values()].some((k) => k.shard === type);

/**
 * One of his shards, away from him: which, its body, what it's doing ("fly", "stuck", "home"; or what soul_magmatizm.js has it do) and for how long, where its middle
 * is, which way it points, whom it's hit
 * @typedef {{ i: number, e: Entity, stage: string, t: number, pos: Vector3, dir: Vector3, hit: Set<string>, shaking: boolean }} Shard
 */
/**
 * Every Magmatizm about: his entity id -> what he's doing.
 * @typedef {{ e: Entity, id: string, kind: Kind, home: Vector3, act: string, t: number, rest: number, roared: boolean, foe: Entity | undefined, sees: boolean,
 *   grudge: Entity | undefined, grudgeTill: number, yaw: number, pitch: number, vel: Vector3, spot: Vector3 | undefined, moveAt: number,
 *   done: Record<string, number>, ready: Record<string, number>, salvo: Map<string, number>, shards: Shard[], ray: Entity | undefined, aim: Vector3,
 *   spots: Vector3[], from: number, to: number, props: Record<string, any>, own: any }} State
 * kind: which of them he is; home: where he came up; act: "", or what he's doing, t ticks in; grudge: who hit him last; vel: how he's drifting; spot: where to; salvo: what the
 * bolts of this burst have done to whom (bullets.js); aim: where his beam's pointing; spots: where his small ones are coming up; from, to: how high he rises; props: what everyone's been told of him, as it was last;
 * own: what he needs to know for what only his kind does
 */
/** @type {Map<string, State>} */
const live = new Map();
/** (for the tests) */
export const states = () => live;
/** Which kind of him there is near a place, if there is one. @param {Dimension} dim @param {Vector3} at @param {number} r @returns {Kind | undefined} */
export const near = (dim, at, r) => [...live.values()].find((s) => U.isValid(s.e) && s.e.dimension.id === dim.id && U.dist2D(s.e.location, at) <= r)?.kind;

const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));
/** @param {number[]} range */
const between = ([a, b]) => U.randInt(a, b);
/** @param {Entity} e */
function health(e) {
  try {
    return e.getComponent("minecraft:health")?.currentValue ?? 0;
  } catch {
    return 0;
  }
}
/** How far gone he is: 0 hale, 1 at the end. @param {State} s */
export const fury = (s) => clamp(1 - health(s.e) / s.kind.hp, 0, 1);
/** Something between two numbers, by how far gone he is. @param {State} s @param {number[]} range */
export const by = (s, [a, b]) => a + (b - a) * fury(s);
/** A sound of his. @param {State} s @param {string} id @param {Vector3} at @param {number} [volume] @param {number} [pitch] */
export const say = (s, id, at, volume = 1, pitch = 1) => U.sound(s.e.dimension, id, at, volume, pitch * s.kind.tone);

/** @param {State} s @param {string} id @param {any} v */
function prop(s, id, v) {
  if (s.props[id] === v || !U.isValid(s.e)) return;
  s.props[id] = v;
  try {
    s.e.setProperty(id, v);
  } catch (err) {
    U.trouble(`Magmatizm ${id}`, err);
  }
}
/** Which of his animations he's in; or which of his shards are away (a bit each). @param {State} s @param {"zt:anim" | "zt:shards"} id @param {number} n */
function show(s, id, n) {
  if (s.props[id] === n) return;
  s.props[id] = n;
  U.signal(s.e, id, id === "zt:anim" ? "zt:act" : "zt:away", n);
}
/** Whether nothing hurts him. @param {State} s @param {boolean} on */
function ward(s, on) {
  if (s.props.ward === on || !U.isValid(s.e)) return;
  s.props.ward = on;
  try {
    s.e.triggerEvent(on ? "zt:ward" : "zt:unward");
  } catch (err) {
    U.trouble("Magmatizm's ward", err);
  }
}
/** Takes something that has no weight to a place in a tick, smoothly. @param {Entity} e @param {Vector3} to */
export function glide(e, to) {
  try {
    const v = U.sub(to, e.location);
    e.clearVelocity();
    e.applyImpulse(v);
  } catch {
    /* gone */
  }
}
/** @param {Entity | undefined} e */
export function remove(e) {
  try {
    if (U.isValid(e)) e.remove();
  } catch {
    /* ignore */
  }
}

/** Starts running one (one that's just come, or that the world was loaded with). @param {Entity} e @returns {State} */
export function watch(e) {
  let s = live.get(e.id);
  if (s) return s;
  const now = system.currentTick;
  const l = { ...e.location };
  const kind = KINDS.get(e.typeId) ?? PLAIN;
  s = { e, id: e.id, kind, home: l, act: "", t: 0, rest: 30, roared: health(e) <= kind.hp / 2, foe: undefined, sees: false, grudge: undefined, grudgeTill: 0,
    yaw: e.getRotation().y, pitch: 0, vel: { x: 0, y: 0, z: 0 }, spot: undefined, moveAt: 0, done: {}, ready: { impale: now + 80, beam: now + 260, summon: now + 200 },
    salvo: new Map(), shards: [], ray: undefined, aim: l, spots: [], from: l.y, to: l.y, props: {}, own: {} };
  for (const [name, a] of Object.entries(kind.acts)) s.ready[name] = now + a.first;
  live.set(e.id, s);
  // (one loaded in the middle of something starts afresh)
  show(s, "zt:anim", ANIM.NONE);
  show(s, "zt:shards", 0);
  prop(s, "zt:aim", 0);
  ward(s, false);
  return s;
}

/** Up he comes. @param {State} s @param {number} from @param {number} to how high his point is, before and after */
function arrive(s, from, to) {
  s.from = from;
  s.to = to;
  s.home = { x: s.home.x, y: to, z: s.home.z };
  ward(s, true);
  start(s, "rise", ANIM.RISE);
}
/** Raises him out of an ocean. @param {Dimension} dim @param {Vector3} at the middle of its surface there @param {Kind} [kind] */
export function raise(dim, at, kind = PLAIN) {
  const from = at.y - 8 * kind.size;
  let e;
  try {
    e = dim.spawnEntity(kind.type, { x: at.x, y: from, z: at.z });
  } catch {
    return undefined;
  }
  const s = watch(e);
  // (looking at whoever called him)
  try {
    const p = dim.getPlayers({ location: at, closest: 1, maxDistance: 80 })[0];
    if (p) s.yaw = U.yawTo(at, p.location);
  } catch {
    /* wherever */
  }
  arrive(s, from, at.y + 1.6);
  return e;
}
/** One has come some other way (a spawn egg, /summon), or was loaded with the world. @param {Entity} e @param {string} cause */
export function onSpawn(e, cause) {
  if (live.has(e.id)) return;
  const s = watch(e);
  if (cause === "Loaded") return;
  arrive(s, e.location.y - 1.5, e.location.y + 1.2);
  U.spares(e, s.kind.name, 32);
}

/** @param {State} s @param {string} act @param {number} anim */
export function start(s, act, anim) {
  s.act = act;
  s.t = 0;
  show(s, "zt:anim", anim);
}
/** Done with whatever it was. @param {State} s @param {number} [rest] ticks till he does something else */
export function finish(s, rest) {
  const C = s.kind.cfg;
  s.act = "";
  s.t = 0;
  s.rest = rest ?? Math.round(by(s, [between(C.rest[0]), between(C.rest[1])]));
  s.moveAt = Math.min(s.moveAt, system.currentTick + 10);
  show(s, "zt:anim", ANIM.NONE);
  ward(s, false);
}

// ---------------------------------------------------------------- where he is, and where things are about him
/** The middle of his eye. @param {State} s @returns {Vector3} */
export function eye(s) {
  const l = s.e.location;
  return { x: l.x, y: l.y + EYE * s.kind.size, z: l.z };
}
/** A place about his eye, as he's turned and tilted: so far ahead, up, and to his right (as it is with the first kind of him). @param {State} s @param {number[]} p @returns {Vector3} */
export function place(s, [ahead, up, side]) {
  const k = s.kind.size;
  const c = Math.cos(s.pitch * U.DEG) * k;
  const n = Math.sin(s.pitch * U.DEG) * k;
  return U.offsetFrom(eye(s), s.yaw, ahead * c + up * n, side * k, up * c - ahead * n);
}
/** Turns him to look at a place, no faster than so many degrees a tick. @param {State} s @param {Vector3} at @param {number} most */
export function look(s, at, most) {
  const from = eye(s);
  s.yaw = U.wrapDeg(s.yaw + clamp(U.wrapDeg(U.yawTo(from, at) - s.yaw), -most, most));
  const pitch = clamp(Math.atan2(from.y - at.y, Math.max(1, U.dist2D(from, at))) / U.DEG, -48, 48);
  s.pitch += clamp(pitch - s.pitch, -most * 0.6, most * 0.6);
}
/** @param {State} s */
function pose(s) {
  try {
    s.e.setRotation({ x: 0, y: s.yaw });
  } catch {
    /* gone */
  }
  prop(s, "zt:aim", Math.round(s.pitch));
}

/** Everyone he goes after, this near to his eye: players, and whatever fights at their side. @param {State} s @param {number} reach @param {number} [others] how near those are to be @returns {Entity[]} */
export function about(s, reach, others = reach) {
  const dim = s.e.dimension;
  const l = eye(s);
  /** @type {Entity[]} */
  let all = [];
  try {
    all = dim.getPlayers({ location: l, maxDistance: reach }).filter((p) => U.isVulnerablePlayer(p));
    for (const type of Necro.FOES) all.push(...dim.getEntities({ type, location: l, maxDistance: others }));
  } catch {
    all = [];
  }
  return all.filter((e) => U.isValid(e) && health(e) > 0);
}
/** What's he after: whoever hit him last, if he can see them; the nearest he can see; or else the nearest. @param {State} s @param {number} tick */
function choose(s, tick) {
  const dim = s.e.dimension;
  const l = eye(s);
  const { sight } = s.kind.cfg;
  const grudge = tick < s.grudgeTill && U.isValid(s.grudge) ? s.grudge : undefined;
  const byNear = about(s, sight, sight * 0.7).map((e) => ({ e, d: U.len(U.sub(e.location, l)) - (grudge?.id === e.id ? 100 : 0) })).sort((a, b) => a.d - b.d);
  const seen = byNear.slice(0, 5).find((c) => U.clearLine(dim, l, U.centerOf(c.e)));
  s.sees = !!seen;
  s.foe = (seen ?? byNear[0])?.e;
}
/** @param {State} s */
export const foeOf = (s) => (s.foe && U.isValid(s.foe) && s.foe.dimension.id === s.e.dimension.id ? s.foe : undefined);

/** How much of the height and breadth of him would be in the open at a place: 0 to 1. @param {Dimension} dim @param {Vector3} at @param {number} k his size */
function room(dim, at, k) {
  let free = 0;
  const spots = [[0, 0.5, 0], [0, 3.2, 0], [0, 6, 0], [2.3, 3.4, 0], [-2.3, 3.4, 0], [0, 3.4, 2.3], [0, 3.4, -2.3], [0, 8.4, 0]];
  for (const [x, y, z] of spots) {
    try {
      const b = dim.getBlock({ x: Math.floor(at.x + x * k), y: Math.floor(at.y + y * k), z: Math.floor(at.z + z * k) });
      if (b && (b.isAir || b.isLiquid || b.typeId === Soul.BLOCK)) free++;
    } catch {
      /* not there */
    }
  }
  return free / spots.length;
}
/** What he'd float over at a place: the height of the lava or the ground under it. @param {Dimension} dim @param {Vector3} at @param {number} down */
export function surface(dim, at, down) {
  try {
    const hit = dim.getBlockFromRay(at, { x: 0, y: -1, z: 0 }, { maxDistance: down, includeLiquidBlocks: true, includePassableBlocks: true });
    return hit ? hit.block.y + 1 : undefined;
  } catch {
    return undefined;
  }
}

/** Somewhere to float to: with room for him, in sight of whoever he's after, not too near nor too far. @param {State} s @returns {Vector3 | undefined} */
function berth(s) {
  const dim = s.e.dimension;
  const l = s.e.location;
  const C = s.kind.cfg;
  const foe = foeOf(s);
  const mid = foe ? foe.location : s.home;
  const [r0, r1] = foe ? [C.near, C.far] : [0, 9];
  const bearing = Math.atan2(l.z - mid.z, l.x - mid.x);
  const mark = foe && U.centerOf(foe);
  const ashore = U.chance(C.ashore);
  let best;
  let most = -Infinity;
  for (let n = 0; n < 9; n++) {
    // (not far round from where he is, if there's anywhere there)
    const a = n < 6 ? bearing + U.rand(-1.3, 1.3) : U.rand(0, Math.PI * 2);
    const r = U.rand(r0, r1);
    const at = { x: mid.x + Math.cos(a) * r, y: mid.y + U.rand(C.over[0], C.over[1]), z: mid.z + Math.sin(a) * r };
    const under = surface(dim, { x: at.x, y: at.y + 3, z: at.z }, 9);
    if (under !== undefined) at.y = Math.max(at.y, under + 0.7);
    const ground = under !== undefined && !Soul.lavaAt(dim, at.x, under - 0.5, at.z);
    if (U.dist2D(at, s.home) > C.leash) continue;
    const top = { x: at.x, y: at.y + EYE * s.kind.size, z: at.z };
    const score = room(dim, at, s.kind.size) * 4 + (!mark || U.clearLine(dim, top, mark) ? 2.5 : 0) + (U.clearLine(dim, eye(s), top) ? 1 : 0) + (ashore && ground ? 1.5 : 0) + Math.random() * 0.6;
    if (score > most) {
      most = score;
      best = at;
    }
  }
  return best;
}

/** Drifts on toward where he's going. @param {State} s @param {number} tick @param {number} ease how much of his speed he has for it */
export function drift(s, tick, ease) {
  const l = s.e.location;
  const C = s.kind.cfg;
  const foe = foeOf(s);
  if (ease > 0) {
    const off = foe && U.dist2D(l, foe.location);
    // on to another place now and then; and at once if they've got away from him, or can't be seen from here
    const lost = off !== undefined && (off > C.far + 6 || !s.sees);
    if (!s.spot || tick >= s.moveAt || (lost && tick >= s.moveAt - 40)) {
      s.spot = berth(s) ?? s.spot;
      s.moveAt = tick + between(C.stay);
    }
  }
  const line = s.spot && ease > 0 ? U.sub(s.spot, l) : { x: 0, y: 0, z: 0 };
  const left = U.len(line);
  const speed = Math.min(left > 16 ? C.hurry : C.speed * (1 + fury(s) * 0.4), left * 0.07) * ease;
  const want = left > 0.05 ? U.scale(line, speed / left) : line;
  s.vel = U.add(U.scale(s.vel, 0.88), U.scale(want, 0.12));
  glide(s.e, U.add(l, s.vel));
}

// ---------------------------------------------------------------- Laser Bullets
/** One of a burst: 0, 1 or 2. @param {State} s @param {number} n */
function shoot(s, n) {
  const dim = s.e.dimension;
  const L = s.kind.cfg.laser;
  const from = place(s, [PUPIL + 0.5, 0, 0]);
  const foe = foeOf(s);
  let dir = U.norm(U.sub(place(s, [9, 0, 0]), from));
  if (foe) {
    const at = U.centerOf(foe);
    try {
      const v = foe.getVelocity();
      const time = Math.min(24, U.len(U.sub(at, from)) / L.speed) * by(s, L.lead);
      at.x += v.x * time;
      at.z += v.z * time;
    } catch {
      /* where they are */
    }
    dir = U.norm(U.sub(at, from));
  }
  if (n === 0) s.salvo = new Map();
  // (they leave side by side, a hair apart)
  const a = (n - 1) * L.fan * U.DEG;
  dir = { x: dir.x * Math.cos(a) - dir.z * Math.sin(a), y: dir.y, z: dir.x * Math.sin(a) + dir.z * Math.cos(a) };
  Bullets.fire(dim, s.kind.bolt, from, dir, L.speed, s.e, L.damage, { pop: s.kind.fx.pop, bang: "zt.magma.laser_hit", blockable: true, points: true, hits: prey, salvo: s.salvo,
    onHit: L.fire ? (v) => s.kind.burn(v, L.fire, s.e) : undefined });
  U.particle(dim, s.kind.fx.pop, from);
  say(s, "zt.magma.laser", from, 1.4, U.rand(0.94, 1.06) + n * 0.06);
}
/** What his light and his shards may hurt: whatever isn't the lava's own, nor a monster. @param {Entity} e */
export function prey(e) {
  try {
    return !e.matches({ families: ["lava_born"] }) && !e.matches({ families: ["monster"] }) && !e.matches({ families: ["inanimate"] });
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- Shard Impale
/** @param {State} s */
export function count(s) {
  show(s, "zt:shards", s.shards.reduce((n, f) => n | (1 << f.i), 0));
}
/** One leaves him. @param {State} s @param {number} i */
function launch(s, i) {
  const pos = place(s, SHARDS[i]);
  const C = s.kind.cfg;
  const foe = foeOf(s);
  const at = foe ? U.centerOf(foe) : place(s, [24, -4, 0]);
  if (foe) {
    try {
      const v = foe.getVelocity();
      const time = Math.min(20, U.len(U.sub(at, pos)) / C.shard.speed) * by(s, C.laser.lead);
      at.x += v.x * time;
      at.z += v.z * time;
    } catch {
      /* where they are */
    }
  }
  if (loosen(s, i, pos, U.norm(U.sub(at, pos)), "fly")) say(s, "zt.magma.throw", pos, 2, 0.9 + i * 0.05);
}
/** From a shard's feet to its middle (of the first kind of him). */
const MID = 0.75;
/** A shard, as a thing of its own. @param {Dimension} dim @param {string} type @param {number} size how big it is beside Magmatizm's @param {number} i @param {Vector3} pos @param {Vector3} dir @returns {Entity | undefined} */
export function newShard(dim, type, size, i, pos, dir) {
  let e;
  try {
    e = dim.spawnEntity(type, { x: pos.x, y: pos.y - MID * size, z: pos.z });
    e.setProperty("zt:kind", SHAPE[i % 5]);
    aimAlong(e, dir);
    return e;
  } catch {
    remove(e);
    return undefined;
  }
}
/** One of his. @param {State} s @param {number} i @param {Vector3} pos @param {Vector3} dir */
export const shardAt = (s, i, pos, dir) => newShard(s.e.dimension, s.kind.shard, s.kind.size, i, pos, dir);
/** Takes one to where its middle's to be. @param {Entity} e @param {number} size @param {Vector3} pos */
export const moveShard = (e, size, pos) => glide(e, { x: pos.x, y: pos.y - MID * size, z: pos.z });
/** @param {State} s @param {Entity} e @param {Vector3} pos */
export const shardTo = (s, e, pos) => moveShard(e, s.kind.size, pos);
/** One of the five is off him. @param {State} s @param {number} i @param {Vector3} pos @param {Vector3} dir @param {string} what it's to do */
export function loosen(s, i, pos, dir, what) {
  const e = shardAt(s, i, pos, dir);
  if (!e) return false;
  s.shards.push({ i, e, stage: what, t: 0, pos, dir, hit: new Set(), shaking: false });
  count(s);
  U.particle(s.e.dimension, s.kind.fx.burst, pos, { size: 0.8 });
  return true;
}
/** @param {Entity} e @param {Vector3} dir */
export function aimAlong(e, dir) {
  e.setRotation({ x: 0, y: U.yawTo({ x: 0, y: 0, z: 0 }, dir) });
  e.setProperty("zt:pitch", clamp(-Math.asin(clamp(dir.y, -1, 1)) / U.DEG, -90, 90));
}
/** @param {Shard} f @param {string} to */
export function stage(f, to) {
  f.stage = to;
  f.t = 0;
  f.hit.clear();
  shake(f, false);
}
/** It shakes, before it's off again. @param {{ e: Entity, shaking: boolean }} f @param {boolean} on */
export function shake(f, on) {
  if (f.shaking === on) return;
  f.shaking = on;
  try {
    f.e.setProperty("zt:shake", on);
  } catch {
    /* gone */
  }
}
/** Whoever's in a shard's way. @param {State} s @param {Shard} f @param {Vector3} a @param {Vector3} b @param {number} damage @param {(e: Entity) => boolean} [ok] whom it may hurt */
export function run(s, f, a, b, damage, ok = prey) {
  const dim = s.e.dimension;
  const { fire } = s.kind.cfg.shard;
  const wide = s.kind.cfg.shard.wide * s.kind.size;
  for (const v of U.livingAround(dim, U.scale(U.add(a, b), 0.5), U.len(U.sub(b, a)) / 2 + 3)) {
    if (f.hit.has(v.id)) continue;
    const size = U.bodySize(v);
    const c = v.location;
    if (U.distToSegment({ x: c.x, y: c.y + size.h / 2, z: c.z }, a, b) > wide + Math.max(size.r, Math.min(size.h, 3) / 3) || !ok(v)) continue;
    f.hit.add(v.id);
    U.hurt(v, damage, s.e);
    if (fire) s.kind.burn(v, fire, s.e);
    U.knock(v, f.dir.x * (f.stage === "home" ? -1 : 1), f.dir.z * (f.stage === "home" ? -1 : 1), 0.9, 0.3);
    U.particle(dim, s.kind.fx.burst, U.centerOf(v), { size: 0.9 });
    say(s, "zt.magma.impale", c, 1.2, 1.3);
  }
}

/** Every shard that's away, a tick on. @param {State} s */
function tickShards(s) {
  if (!s.shards.length) return;
  const dim = s.e.dimension;
  const C = s.kind.cfg.shard;
  const { fx } = s.kind;
  const point = SHARD_TIP * s.kind.size;
  for (const f of [...s.shards]) {
    if (!U.isValid(f.e)) {
      s.shards.splice(s.shards.indexOf(f), 1);
      count(s);
      continue;
    }
    f.t++;
    if (f.stage === "fly") {
      const ahead = U.add(f.pos, U.scale(f.dir, point));
      let far = C.speed;
      let hit = false;
      try {
        const wall = dim.getBlockFromRay(f.pos, f.dir, { maxDistance: C.speed + point, includeLiquidBlocks: false, includePassableBlocks: false });
        if (wall) {
          hit = true;
          // (half its point goes in)
          const b = wall.block;
          far = Math.max(0, U.len(U.sub({ x: b.x + wall.faceLocation.x, y: b.y + wall.faceLocation.y, z: b.z + wall.faceLocation.z }, f.pos)) - point * 0.55);
        }
      } catch {
        /* nothing there */
      }
      f.pos = U.add(f.pos, U.scale(f.dir, far));
      run(s, f, f.pos, U.add(ahead, U.scale(f.dir, far)), C.damage);
      if (f.t % 2 === 0) U.particle(dim, fx.embers, f.pos);
      if (hit) {
        stage(f, "stuck");
        const tip = U.add(f.pos, U.scale(f.dir, point * 0.5));
        U.particle(dim, fx.burst, tip, { size: 1.6 });
        U.particle(dim, fx.chips, tip, { size: 1 });
        say(s, "zt.magma.impale", tip, 2);
        U.quake(dim, tip, 14, 0.7, 0.25);
      } else if (f.t * C.speed > C.reach) stage(f, "home");
    } else if (f.stage === "stuck") {
      shake(f, f.t > C.stuck - C.shaking);
      if (f.t % 6 === 0) U.particle(dim, fx.embers, f.pos);
      if (f.t >= C.stuck) pull(s, f);
    } else if (f.stage !== "home") continue;
    else {
      // home, the way it came: its point's still where it was
      const goal = place(s, SHARDS[f.i]);
      const line = U.sub(goal, f.pos);
      const left = U.len(line);
      const step = Math.min(left, C.homeSpeed * Math.min(1, f.t / 6));
      const to = U.add(f.pos, U.scale(U.norm(line), step));
      run(s, f, f.pos, to, C.back);
      f.pos = to;
      if (left - step < 0.1 || f.t > 120) {
        remove(f.e);
        s.shards.splice(s.shards.indexOf(f), 1);
        count(s);
        U.particle(dim, fx.burst, goal, { size: 0.6 });
        say(s, "zt.magma.join", goal, 1.4, 0.95 + f.i * 0.04);
        continue;
      }
    }
    shardTo(s, f.e, f.pos);
  }
}
/** Pulled out of where it stuck. @param {State} s @param {Shard} f */
function pull(s, f) {
  const dim = s.e.dimension;
  stage(f, "home");
  U.particle(dim, s.kind.fx.chips, U.add(f.pos, U.scale(f.dir, SHARD_TIP * s.kind.size * 0.5)), { size: 0.7 });
  say(s, "zt.magma.pull", f.pos, 1.4);
}
/** Somebody's hit one of them. Stuck fast, it's as good as hitting him. @param {Entity} e @param {Entity | undefined} who */
export function onShardStruck(e, who) {
  if (!who || !U.isValid(who)) return;
  for (const s of live.values()) {
    if (!U.isValid(s.e)) continue;
    if (s.kind.struck?.(s, e, who)) return;
    const f = s.shards.find((o) => o.e.id === e.id);
    if (!f || f.stage !== "stuck") continue;
    pull(s, f);
    reel(s, f.pos, who);
    return;
  }
}
/** He feels it, when one of his is hit. @param {State} s @param {Vector3} at @param {Entity} who */
export function reel(s, at, who) {
  U.particle(s.e.dimension, s.kind.fx.burst, at, { size: 1.3 });
  say(s, "zt.magma.crack", at, 1.2, 1.4);
  U.hurt(s.e, s.kind.cfg.shard.reel, who);
}
/** Whatever's away of him is gone. @param {State} s */
function scatter(s) {
  for (const f of s.shards) remove(f.e);
  s.shards = [];
  remove(s.ray);
  s.ray = undefined;
  for (const e of s.kind.mine?.(s) ?? []) remove(e);
}

// ---------------------------------------------------------------- Reflecting Beam
/** @param {State} s @param {number} tick */
function beam(s, tick) {
  const dim = s.e.dimension;
  const R = s.kind.cfg.ray;
  const { fx } = s.kind;
  const foe = foeOf(s);
  const dot = place(s, DOT);
  // the light, from one to the next, a note higher each time
  const k = BEAM.bounces.findIndex((b) => b[0] === s.t);
  if (k >= 0) {
    const at = place(s, TIPS[BEAM.bounces[k][1]]);
    U.particle(dim, fx.ping, at, { size: 1 + k * 0.03 });
    say(s, "zt.magma.ping", at, 1.3, 0.7 + 1.1 * (k / BEAM.bounces.length));
  }
  if (s.t === BEAM.begin - 6) say(s, "zt.magma.charge", place(s, TIPS[0]), 1.4, 0.8);
  if (s.t === BEAM.joined) {
    say(s, "zt.magma.joined", dot, 2);
    say(s, "zt.magma.gather", dot, 2);
    U.quake(dim, dot, 48, 0.5, 0.9);
  }
  if (s.t > BEAM.joined && s.t < BEAM.fire && s.t % 3 === 0) U.particle(dim, fx.gather, dot, { size: 2.6 * s.kind.size });
  if (s.t < BEAM.fire) {
    if (foe) look(s, U.centerOf(foe), s.t < BEAM.joined ? 3.5 : 2);
    return;
  }
  if (s.t === BEAM.fire) {
    // it starts short of its prey, or to one side of them, and comes on from there
    const l = foe ? foe.location : place(s, [30, -6, 0]);
    const d = U.dist2D(l, dot);
    const [short, aside] = R.short;
    s.aim = d > short + 3 ? U.offsetFrom(l, U.yawTo(l, dot), short, 0, 0.4) : U.offsetFrom(l, s.yaw, 1, U.chance(0.5) ? aside : -aside, 0.4);
    try {
      s.ray = dim.spawnEntity(s.kind.ray, dot);
    } catch {
      s.ray = undefined;
    }
    say(s, "zt.magma.beam", dot, 3);
    U.quake(dim, dot, 56, 1.4, 0.6);
  }
  if (s.t >= BEAM.stop) {
    remove(s.ray);
    s.ray = undefined;
    return;
  }
  if (foe) {
    const line = U.sub({ x: foe.location.x, y: foe.location.y + 0.8, z: foe.location.z }, s.aim);
    s.aim = U.add(s.aim, U.scale(U.norm(line), Math.min(U.len(line), by(s, R.walk))));
  }
  look(s, s.aim, 5);
  if ((s.t - BEAM.fire) % 24 === 6) say(s, "zt.magma.beaming", dot, 2);
  shine(s.ray, dim, dot, U.norm(U.sub(s.aim, dot)), R.reach, R.thick * Math.min(1, (s.t - BEAM.fire + 1) / 3, (BEAM.stop - s.t) / 3), tick, (v) => {
    if (!prey(v)) return;
    U.hurt(v, R.damage, s.e);
    s.kind.burn(v, R.fire, s.e);
  }, fx.burn);
}
/**
 * A beam of light, for this tick (his, or the Soul of Fire's): it goes on till something solid stops it, or lava, and every so often burns
 * whoever's in it.
 * @param {Entity | undefined} e its body @param {Dimension} dim @param {Vector3} from @param {Vector3} dir @param {number} far @param {number} thick in tenths
 * @param {number} tick @param {(e: Entity) => void} strike @param {string} [sparks] what's seen where it ends @returns {Vector3} where it ends
 */
export function shine(e, dim, from, dir, far, thick, tick, strike, sparks = "zt:light_burn") {
  let reach = far;
  try {
    const hit = dim.getBlockFromRay(from, dir, { maxDistance: far, includeLiquidBlocks: true, includePassableBlocks: false });
    if (hit) reach = Math.min(far, U.len(U.sub({ x: hit.block.x + hit.faceLocation.x, y: hit.block.y + hit.faceLocation.y, z: hit.block.z + hit.faceLocation.z }, from)));
  } catch {
    /* as far as it goes */
  }
  const tip = U.add(from, U.scale(dir, reach));
  if (U.isValid(e)) {
    glide(e, from);
    try {
      e.setRotation({ x: 0, y: U.yawTo({ x: 0, y: 0, z: 0 }, dir) });
      e.setProperty("zt:pitch", clamp(-Math.asin(clamp(dir.y, -1, 1)) / U.DEG, -90, 90));
      e.setProperty("zt:reach", clamp(reach, 0, 96));
      e.setProperty("zt:thick", Math.round(clamp(thick, 0, 40)));
    } catch {
      /* gone */
    }
  }
  if (tick % 2 === 0) U.particle(dim, sparks, tip);
  if (tick % CFG.ray.every === 0) {
    for (const v of U.livingAround(dim, U.add(from, U.scale(dir, reach / 2)), reach / 2 + 4)) {
      const size = U.bodySize(v);
      const l = v.location;
      if (U.distToSegment({ x: l.x, y: l.y + size.h / 2, z: l.z }, from, tip) <= CFG.ray.wide + Math.max(size.r, Math.min(size.h, 6) / 3)) strike(v);
    }
  }
  return tip;
}

// ---------------------------------------------------------------- Summon Minions
/** His small ones about a place. @param {Dimension} dim @param {Vector3} at @param {Kind} kind @returns {Entity[]} */
function minis(dim, at, kind) {
  try {
    return dim.getEntities({ type: kind.mini, location: at, maxDistance: 64 });
  } catch {
    return [];
  }
}
/** Where they'd come up through lava: they walk on it. (Not on soul lava: to the game that's no liquid.) @param {Dimension} dim @param {Vector3} mid @param {(at: Vector3) => boolean} ok */
function onLava(dim, mid, ok) {
  for (let n = 0; n < 10; n++) {
    const at = U.offsetFrom(mid, U.rand(0, 360), U.rand(CFG.minis.near, CFG.minis.far), 0, 2);
    const y = surface(dim, at, 26);
    if (y === undefined) continue;
    at.y = y;
    try {
      if (/^minecraft:(flowing_)?lava$/.test(dim.getBlock({ x: at.x, y: y - 0.5, z: at.z })?.typeId ?? "") && ok(at)) return at;
    } catch {
      /* not there */
    }
  }
  return undefined;
}
/** The ground opens, in three places about whoever he's after (or about him); or if there's none, the lava does. @param {State} s */
function openGround(s) {
  const dim = s.e.dimension;
  const foe = foeOf(s);
  const l = s.e.location;
  const M = s.kind.cfg.minis;
  s.spots = [];
  const apart = (/** @type {Vector3} */ at) => s.spots.every((o) => U.dist2D(o, at) >= 2);
  const many = Math.min(M.many, M.cap - minis(dim, l, s.kind).length);
  for (const mid of [foe?.location, l]) {
    if (!mid) continue;
    const y = surface(dim, { x: mid.x, y: mid.y + 1, z: mid.z }, 24) ?? mid.y;
    for (let i = s.spots.length; i < many; i++) {
      const at = U.freeSpot(dim, { x: mid.x, y, z: mid.z }, M.near, M.far, { ok: apart, span: 4, tries: 24 });
      if (!at) break;
      s.spots.push(at);
    }
  }
  for (const mid of [foe?.location, l]) {
    for (let i = s.spots.length; mid && i < many; i++) {
      const at = onLava(dim, mid, apart);
      if (!at) break;
      s.spots.push(at);
    }
  }
  for (const at of s.spots) U.particle(dim, s.kind.fx.circle, U.onFloor(dim, at), { size: 1.4 });
  if (s.spots.length) say(s, "zt.magma.crack", s.spots[0], 1, 0.7);
}
/** @param {State} s */
function call(s) {
  const dim = s.e.dimension;
  for (const at of s.spots) {
    try {
      const e = dim.spawnEntity(s.kind.mini, at);
      const foe = foeOf(s);
      if (foe) e.setRotation({ x: 0, y: U.yawTo(at, foe.location) });
    } catch {
      continue;
    }
    U.particle(dim, s.kind.fx.burst, at, { size: 2 });
    U.particle(dim, s.kind.fx.chips, at, { size: 1 });
    if (Soul.lavaAt(dim, at.x, at.y - 0.5, at.z)) U.particle(dim, s.kind.fx.surge, at, { size: 1.2 });
    say(s, "zt.mini_shard.rise", at, 1.3);
  }
  s.spots = [];
}

// ---------------------------------------------------------------- how he comes, and how he roars
/** @param {State} s */
function rise(s) {
  const dim = s.e.dimension;
  const { fx, dark, light, name, lore, size } = s.kind;
  const k = clamp(s.t / RISE.up, 0, 1);
  const top = { x: s.home.x, y: s.to - 1.4, z: s.home.z };
  glide(s.e, { x: s.home.x, y: s.from + (s.to - s.from) * k * k * (3 - 2 * k), z: s.home.z });
  if (s.t === 1) say(s, "zt.magma.rise", top, 4);
  if (s.t < RISE.up && s.t % 5 === 0) {
    U.particle(dim, fx.surge, U.offsetFrom(top, U.rand(0, 360), U.rand(0.5, 3.4) * size), { size: U.rand(1.4, 2.6) });
    U.quake(dim, top, 64, 0.8, 0.3);
  }
  if (s.t === 30 || s.t === 58) say(s, "zt.magma.rise", top, 4, 1.15);
  if (RISE.shards.includes(s.t)) {
    const i = RISE.shards.indexOf(s.t);
    const at = U.offsetFrom(top, s.yaw, 0, SHARDS[i][2] * size);
    U.particle(dim, fx.surge, at, { size: 1.8 });
    say(s, "zt.magma.join", at, 2, 0.8 + i * 0.07);
  }
  const foe = foeOf(s);
  if (foe) look(s, U.centerOf(foe), 4);
  if (s.t === RISE.roar) {
    roar(s, 1.8);
    try {
      for (const p of dim.getPlayers({ location: top, maxDistance: 72 })) {
        p.onScreenDisplay.setTitle(`${dark}§l${name}`, { subtitle: light + lore, fadeInDuration: 6, stayDuration: 44, fadeOutDuration: 14 });
      }
    } catch {
      /* ignore */
    }
  }
  if (s.t >= RISE.end) finish(s, 14);
}
/** @param {State} s @param {number} strength */
function roar(s, strength) {
  const dim = s.e.dimension;
  const at = eye(s);
  say(s, "zt.magma.roar", at, 4);
  U.quake(dim, at, 64, strength, 1.3);
  U.particle(dim, s.kind.fx.burst, at, { size: 5 });
  U.particle(dim, s.kind.fx.chips, at, { size: 3 });
  for (const v of U.livingAround(dim, at, 8)) if (prey(v)) U.knock(v, v.location.x - at.x, v.location.z - at.z, 1.3, 0.45);
}

// ---------------------------------------------------------------- what he does
/** One tick of what he's in the middle of. @param {State} s @param {number} tick */
function actTick(s, tick) {
  s.t++;
  const C = s.kind.cfg;
  const foe = foeOf(s);
  if (s.act === "rise") return rise(s);
  const own = s.kind.acts[s.act];
  if (own) return own.tick(s, tick);
  if (s.act === "bullets") {
    if (foe) look(s, U.centerOf(foe), C.turn);
    for (const burst of BULLETS.shots) {
      if (s.t === burst[0] - 8) say(s, "zt.magma.charge", eye(s), 1.4, 1.2);
      const n = burst.indexOf(s.t);
      if (n >= 0) shoot(s, n);
    }
    drift(s, tick, 0.5);
    if (s.t >= BULLETS.end) finish(s);
    return;
  }
  // (his shards have to find their way home to him: he stays where he is)
  drift(s, tick, 0);
  if (s.act === "impale") {
    if (foe) look(s, U.centerOf(foe), s.t < 14 ? C.turn : 2.5);
    if (s.t === 2) say(s, "zt.magma.crack", eye(s), 1.6, 0.8);
    const i = IMPALE.leave.indexOf(s.t);
    if (i >= 0) launch(s, i);
    if (s.t > IMPALE.leave[4] && (!s.shards.length || s.t > 260)) {
      scatter(s);
      count(s);
      finish(s);
    }
  } else if (s.act === "beam") {
    beam(s, tick);
    if (s.t >= BEAM.end) finish(s);
  } else if (s.act === "summon") {
    if (foe) look(s, U.centerOf(foe), C.turn);
    if (s.t === 2) say(s, "zt.magma.summon", eye(s), 2);
    if (s.t === C.minis.opens) openGround(s);
    if (s.t === SUMMON.call) call(s);
    if (s.t >= SUMMON.end) finish(s);
  } else if (s.act === "roar") {
    if (s.t === ROAR.at) roar(s, 1.6);
    if (s.t >= ROAR.end) finish(s, 8);
  } else finish(s);
}

/** What he might do now. @param {State} s @param {Entity} foe @param {number} tick */
function options(s, foe, tick) {
  const l = s.e.location;
  const M = s.kind.cfg.minis;
  const can = [];
  if (s.sees) can.push("bullets", "impale", "beam");
  if (minis(s.e.dimension, l, s.kind).length <= M.cap - M.many && U.dist2D(foe.location, l) < 40) can.push("summon");
  for (const [name, a] of Object.entries(s.kind.acts)) if ((s.sees || a.blind) && (!a.can || a.can(s, foe))) can.push(name);
  return can.filter((a) => tick >= (s.ready[a] ?? 0));
}
/** Chooses among them: the longer since he last did it, the likelier. @param {State} s @param {string[]} can @param {number} tick @returns {string} */
function pick(s, can, tick) {
  const weight = /** @type {Record<string, number>} */ (s.kind.cfg.weight);
  const weights = can.map((a) => weight[a] * Math.min(4, 0.1 + Math.max(0, tick - (s.done[a] ?? -9999)) / 160));
  let r = Math.random() * weights.reduce((a, w) => a + w, 0);
  return can.find((_, i) => (r -= weights[i]) < 0) ?? can[0];
}
const ACTS = /** @type {Record<string, number>} */ ({ bullets: ANIM.BULLETS, impale: ANIM.IMPALE, beam: ANIM.BEAM, summon: ANIM.SUMMON });

/** @param {State} s @param {number} tick */
function tickOne(s, tick) {
  if (health(s.e) <= 0) return;
  if (tick % 5 === 0) choose(s, tick);
  tickShards(s);
  s.kind.tick?.(s, tick);
  if (tick % 9 === 0) U.particle(s.e.dimension, s.kind.fx.embers, place(s, [U.rand(-0.5, 0.5), U.rand(-3, 2.6), U.rand(-2.6, 2.6)]));
  if (s.act) actTick(s, tick);
  else {
    const foe = foeOf(s);
    if (foe) look(s, U.centerOf(foe), s.kind.cfg.turn);
    else s.pitch *= 0.95;
    drift(s, tick, 1);
    if (!s.roared && health(s.e) <= s.kind.hp / 2) {
      // half of him gone
      s.roared = true;
      s.ready.beam = Math.min(s.ready.beam ?? 0, tick + 30);
      start(s, "roar", ANIM.ROAR);
      U.tell(s.e.dimension, s.e.location, 64, `${s.kind.dark}§l${s.kind.name}§r${s.kind.light}'s cracks burn white!`);
    } else if (s.rest > 0) s.rest--;
    else if (foe) {
      const can = options(s, foe, tick);
      if (can.length) {
        const act = pick(s, can, tick);
        s.done[act] = tick;
        s.ready[act] = tick + /** @type {Record<string, number>} */ (s.kind.cfg.every)[act] * (1 - fury(s) * 0.4);
        start(s, act, s.kind.acts[act]?.anim ?? ACTS[act]);
      }
    }
  }
  pose(s);
}

/** He's been hit: he won't forget by whom, for a while. @param {Entity} e @param {Entity | undefined} who */
export function onHurt(e, who) {
  const s = live.get(e.id);
  if (!s || !who || !U.isValid(who) || !prey(who)) return;
  s.grudge = who;
  s.grudgeTill = system.currentTick + 160;
}

// ---------------------------------------------------------------- his end
/** Corpses going to pieces: entity id -> how far along. @type {Map<string, any>} */
const corpses = new Map();

/** He died: his corpse takes his place. @param {Entity} dead @param {any} source */
export function onDied(dead, source) {
  let loc;
  let dim;
  let yaw = 0;
  let id = "";
  const kind = KINDS.get(dead.typeId) ?? PLAIN;
  try {
    id = dead.id;
    loc = { ...dead.location };
    dim = dead.dimension;
    yaw = dead.getRotation().y;
  } catch {
    live.delete(id);
    return;
  }
  const s = live.get(id);
  if (s) {
    yaw = s.yaw;
    scatter(s);
  }
  live.delete(id);
  try {
    dead.remove();
  } catch {
    /* the vanilla death plays instead */
  }
  let killer = source?.damagingEntity;
  if (!U.isValid(killer) || killer.typeId !== "minecraft:player") killer = undefined;
  const mid = { x: loc.x, y: loc.y + EYE * kind.size, z: loc.z };
  U.sound(dim, "zt.magma.death", mid, 4, kind.tone);
  U.particle(dim, kind.fx.burst, mid, { size: 4 });
  U.tell(dim, loc, 80, `${kind.dark}§l${kind.name} §r${kind.light}goes to pieces` + (killer ? ", by the hand of §f" + /** @type {Player} */ (killer).name : "") + kind.light + "!");
  try {
    const corpse = dim.spawnEntity(kind.corpse, loc);
    corpse.setRotation({ x: 0, y: yaw });
    corpses.set(corpse.id, { e: corpse, kind, dim, loc, mid, yaw, t: 0, killer, minis: minis(dim, loc, kind) });
  } catch {
    // (no corpse: it all happens now)
    minis(dim, loc, kind).forEach((e) => crumble(e, kind));
    loot(dim, mid, killer, kind);
  }
}
/** One of his small ones goes with him. @param {Entity | undefined} e @param {Kind} kind */
function crumble(e, kind) {
  if (!U.isValid(e)) return;
  const l = e.location;
  U.particle(e.dimension, kind.fx.chips, { x: l.x, y: l.y + 0.9, z: l.z }, { size: 1 });
  U.sound(e.dimension, "zt.mini_shard.death", l);
  remove(e);
}

/**
 * What he leaves (the Soul of Fire, an Osmatron Trial Key, some netherite, what he was made of, and an enchanted book), brought to whoever felled him
 * (or whoever's nearest), since he falls over lava; and experience.
 * @param {Dimension} dim @param {Vector3} at @param {Entity | undefined} killer @param {Kind} kind
 */
function loot(dim, at, killer, kind) {
  let who = killer && U.isValid(killer) && killer.dimension.id === dim.id && U.len(U.sub(killer.location, at)) < 96 ? /** @type {Player} */ (killer) : undefined;
  try {
    who ??= dim.getPlayers({ location: at, maxDistance: 96, closest: 1 })[0];
    who?.addExperience(kind.cfg.xp);
  } catch {
    /* ignore */
  }
  try {
    if (!world.gameRules.doMobLoot) return;
  } catch {
    /* ignore */
  }
  const to = who ? who.getHeadLocation() : at;
  // (a trail of embers, from him to them)
  for (let k = 0; k <= 14; k++) U.particle(dim, kind.fx.embers, U.add(at, U.scale(U.sub(to, at), k / 14)));
  for (const item of kind.leaves()) {
    try {
      dim.spawnItem(item, to);
    } catch {
      /* ignore */
    }
  }
}

/** @param {any} c @param {string} id */
function corpseTick(c, id) {
  c.t++;
  const { dim, mid } = c;
  const kind = /** @type {Kind} */ (c.kind);
  const { fx, size, tone } = kind;
  if (c.t >= 8 && c.t % 5 === 0) crumble(c.minis.shift(), kind);
  const i = DEATH.shards.indexOf(c.t);
  if (i >= 0) {
    // (the lava, or the ground, where it comes down)
    const from = U.offsetFrom(mid, c.yaw, SHARDS[i][0] * size, SHARDS[i][2] * size, SHARDS[i][1] * size);
    U.sound(dim, "zt.magma.crack", from, 1.6, (0.9 + i * 0.08) * tone);
    U.particle(dim, fx.burst, from, { size: 1 });
    const y = surface(dim, from, 30);
    if (y !== undefined) system.runTimeout(() => U.particle(dim, fx.surge, { x: from.x, y, z: from.z }, { size: 1.4 }), 11);
  }
  if (c.t < DEATH.burst && c.t % 8 === 0) {
    U.particle(dim, fx.burst, U.offsetFrom(mid, c.yaw, 0.4, U.rand(-2.4, 2.4) * size, U.rand(-2.6, 2.6) * size), { size: 1 + c.t / 40 });
    U.quake(dim, mid, 48, 0.2 + c.t / 90, 0.35);
  }
  if (c.t === DEATH.split) U.sound(dim, "zt.magma.crack", mid, 4, 0.7 * tone);
  if (c.t === DEATH.burst) {
    for (const wide of [3, 6]) U.particle(dim, fx.burst, mid, { size: wide });
    U.particle(dim, fx.chips, mid, { size: 6 });
    U.particle(dim, "minecraft:huge_explosion_emitter", mid);
    U.sound(dim, "zt.magma.burst", mid, 4, tone);
    U.sound(dim, "zt.magma.crack", mid, 4, 0.8 * tone);
    U.quake(dim, mid, 64, 2.2, 0.9);
    loot(dim, mid, c.killer, kind);
  }
  if (c.t >= DEATH.gone) {
    c.minis.forEach((/** @type {Entity} */ e) => crumble(e, kind));
    remove(c.e);
    corpses.delete(id);
  }
}

// ---------------------------------------------------------------- each tick
/** Finds any the world was loaded with, and clears away what's been left by one that isn't about. */
function scan() {
  const seen = new Set();
  const mine = new Set();
  for (const s of live.values()) for (const e of [...s.shards.map((f) => f.e), s.ray, ...(s.kind.mine?.(s) ?? [])]) if (e) mine.add(e.id);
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
      for (const kind of KINDS.values()) {
        for (const e of dim.getEntities({ type: kind.type })) if (health(e) > 0) watch(e);
        for (const e of dim.getEntities({ type: kind.shard })) if (!mine.has(e.id)) remove(e);
      }
    } catch {
      /* ignore */
    }
  }
}

/** @param {number} tick */
export function magmatizmTick(tick) {
  if (tick % 40 === 33) scan();
  for (const [id, s] of [...live]) {
    if (!U.isValid(s.e)) {
      scatter(s);
      live.delete(id);
      continue;
    }
    try {
      tickOne(s, tick);
    } catch (err) {
      if (U.isValid(s.e)) U.trouble(s.kind.name, err);
    }
  }
  for (const [id, c] of [...corpses]) corpseTick(c, id);
}
