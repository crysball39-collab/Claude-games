// Soul Magmatizm: Magmatizm (magmatizm.js) with soul fire in him. He sleeps under the Nether's soul lava
// till a Soul Lava Totem's thrown in (lava_totem.js). Twice the other's health, 1500; a fifth bigger; he
// hits harder, and whatever he hits burns with soul fire. He does all the other does, and four things
// more:
//   Soul Geysers       he drives his point at the ground, and soul lava breaks out of it: three times over
//                      there's a circle under everyone he's after, a little ahead of where they're going,
//                      and more of them about; a second later there's a column of it on every one
//   Wheel of Shards    the ring of his shards tips over till it lies flat, spins, and flies out: a wheel
//                      about him that grows and shrinks again, as high as your chest. Run in under him, or
//                      get something solid between you and him
//   Soul Rain          he throws his crown up into the dark, and it comes down in splinters, each where
//                      there's a circle to be seen. They stick, shake, and burst. Hit one that's stuck and
//                      it goes to pieces, and he feels it
//   Soul Gaze          his eye shuts, souls stream into it, and as it opens, whoever's looking his way is
//                      burnt and blinded by what they see, and he's the stronger for it. Look away
// When things happen in these, and where his shards are as they fly off, is in soul_magmatizm_shape.js.
import { ItemStack } from "@minecraft/server";
import * as Bullets from "./bullets.js";
import { found } from "./enchants.js";
import * as Fires from "./fires.js";
import * as Magma from "./magmatizm.js";
import { COLUMN, GAZE, GEYSERS, RAIN, WHEEL } from "./soul_magmatizm_shape.js";
import { SHARD_TIP } from "./magmatizm_shape.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("./magmatizm.js").State} State */

export const TYPE = "zt:soul_magmatizm";
export const MINI = "zt:soul_mini_shard";
export const SHARD = "zt:soul_magma_shard";
export const RAY = "zt:soul_light_beam";
export const GEYSER = "zt:soul_geyser";
/** What he leaves behind (soul_of_soul_fire.js). */
export const PRIZE = "zt:soul_of_soul_fire";
export const HP = 1500;
/** zt:anim goes on from the other's (gen_soul_magmatizm_anims.py: ACTS). */
export const ANIM = { GEYSERS: 7, WHEEL: 8, RAIN: 9, GAZE: 10 };

export const CFG = {
  ...Magma.CFG,
  near: 6, far: 14, rest: [[26, 40], [8, 16]],
  every: { ...Magma.CFG.every, geysers: 200, wheel: 320, rain: 300, gaze: 420 },
  weight: { ...Magma.CFG.weight, geysers: 3.5, wheel: 3, rain: 3, gaze: 2.5 },
  laser: { ...Magma.CFG.laser, damage: 8, speed: 1.4, fire: 2 },
  shard: { ...Magma.CFG.shard, damage: 16, back: 7, reel: 25, fire: 3 },
  ray: { ...Magma.CFG.ray, damage: 7, fire: 5 },
  minis: { ...Magma.CFG.minis, many: 4, cap: 8 },
  xp: 1500,
  // what his soul fire does each second; and for how long what his small ones hit burns (seconds)
  fire: 2, small: 3,
  // reach: how far off he does it to anyone; about: how many circles more than there are people, and how far from them; most: of them at a time;
  // wide, high: a column (blocks); up: how it throws whoever's on it; fire: for how long they burn (seconds)
  geyser: { damage: 15, reach: 44, about: [2, 4], spread: [3, 6.5], most: 9, wide: 1.7, high: 6, up: 0.95, fire: 4 },
  // ticks: how long it goes round; far: how far out it goes; speed: how fast each flies (blocks a tick), hale and at the end; again: the least time between
  // two of them hitting the same body; over: how high over their feet; sink: how fast it comes down to there
  wheel: { damage: 13, ticks: 110, far: 15, speed: [0.72, 0.95], again: 20, over: 1, sink: 0.25 },
  // damage: of one that comes down on somebody; burst, blast: of one that bursts, and how far that's felt; many: how many, hale and at the end; every: ticks
  // between two; falls: ticks to see it coming; high: from how high; spread: how far about people; wide: what it hits; stuck: how long, the last so many of it shaking
  rain: { damage: 12, burst: 8, blast: 2.6, many: [16, 24], every: [4, 3], falls: 18, high: 16, spread: 9, wide: 1.4, stuck: 30, shaking: 10, fire: 3 },
  // angle: how far to one side of him you've to be looking not to see it (degrees); blind: for how long you see nothing after (ticks); heals: what he has of each, and at most
  gaze: { damage: 18, reach: 48, angle: 60, fire: 5, blind: 60, heals: 25, most: 75 },
};

/**
 * Whose doing it is, his or a player's who has his soul (soul_of_soul_fire.js): by: who; ok: whom it may hurt; hurt, burn: how that's done; tone, loud: of its sounds
 * @typedef {{ by: Entity, ok: (v: Entity) => boolean, hurt: (v: Entity, much: number) => void, burn: (v: Entity, seconds: number) => void, tone: number, loud: number }} Whose
 */
/** A circle that a geyser's coming up out of: t ticks since it was seen; hit: whom it (and those that came with it) has hit. @typedef {{ at: Vector3, t: number, e: Entity | undefined, hit: Set<string> }} Mark */
/** Something that comes down with its point first; from: how high it started; t ticks since. @typedef {{ e: Entity, at: Vector3, from: number, t: number, shaking: boolean }} Splinter */
/**
 * What of these is about: the circles, the wheel (y: how high; turn: where each of the five is round it; struck: when it last hit whom), and the splinters of his crown
 * @typedef {{ marks: Mark[], wheel: { y: number, turn: { a: number, r: number }[], struck: Map<string, number> }, rain: Splinter[], left: number, next: number, many: number }} Own
 */
/** @param {State} s @returns {Whose} */
const his = (s) => ({ by: s.e, ok: Magma.prey, hurt: (v, much) => U.hurt(v, much, s.e), burn: (v, seconds) => burn(v, seconds, s.e), tone: s.kind.tone, loud: 1 });
/** @param {State} s @returns {Own} */
function own(s) {
  s.own.marks ??= [];
  s.own.rain ??= [];
  s.own.wheel ??= { y: 0, turn: [], struck: new Map() };
  return s.own;
}
const between = (/** @type {number[]} */ [a, b]) => U.randInt(a, b);
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));

/** Soul fire has hold of them. @param {Entity} e @param {number} seconds @param {Entity} by */
export const burn = (e, seconds, by) => Fires.ignite(e, by, Fires.SOUL, { ticks: seconds * 20, damage: CFG.fire });

/** Where somebody will be, so many ticks from now, if they go on as they are. @param {Entity} e @param {number} ticks @returns {Vector3} */
function ahead(e, ticks) {
  const l = e.location;
  try {
    const v = e.getVelocity();
    return { x: l.x + v.x * ticks, y: l.y, z: l.z + v.z * ticks };
  } catch {
    return { ...l };
  }
}
/** The ground, or the lava, under a place that isn't in a wall. @param {Dimension} dim @param {Vector3} at @returns {Vector3 | undefined} */
export function under(dim, at) {
  try {
    if (dim.getBlockFromRay({ x: at.x, y: at.y + 1.2, z: at.z }, { x: 0, y: 1, z: 0 }, { maxDistance: 0.3, includeLiquidBlocks: false, includePassableBlocks: false })) return undefined;
  } catch {
    return undefined;
  }
  const y = Magma.surface(dim, { x: at.x, y: at.y + 1.2, z: at.z }, 14);
  return y === undefined ? undefined : { x: at.x, y, z: at.z };
}
/** How much room there is over a place, up to so much. @param {Dimension} dim @param {Vector3} at @param {number} most */
export function over(dim, at, most) {
  try {
    const hit = dim.getBlockFromRay({ x: at.x, y: at.y + 0.6, z: at.z }, { x: 0, y: 1, z: 0 }, { maxDistance: most, includeLiquidBlocks: true, includePassableBlocks: false });
    return hit ? Math.max(0, hit.block.y - at.y) : most;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------- Soul Geysers
/** @param {State} s @param {number} tick */
function geysers(s, tick) {
  const foe = Magma.foeOf(s);
  Magma.drift(s, tick, 0);
  if (foe) Magma.look(s, U.centerOf(foe), s.t < GEYSERS.slam ? s.kind.cfg.turn : 2);
  if (s.t === 2) Magma.say(s, "zt.magma.summon", Magma.eye(s), 2, 0.85);
  if (s.t === GEYSERS.slam) {
    const dim = s.e.dimension;
    const l = s.e.location;
    const at = under(dim, { x: l.x, y: l.y + 1, z: l.z }) ?? l;
    Magma.say(s, "zt.soulmagma.slam", at, 3);
    U.quake(dim, at, 48, 1.5, 0.6);
    U.particle(dim, "zt:soul_magma_burst", at, { size: 3 });
    U.particle(dim, "zt:soul_lava_surge", at, { size: 2.2 });
  }
  if (GEYSERS.marks.includes(s.t)) mark(s);
  if (s.t >= GEYSERS.end) Magma.finish(s);
}
/** One lot of circles: where there'll be soul lava in a second. @param {State} s */
function mark(s) {
  const G = CFG.geyser;
  const dim = s.e.dimension;
  const o = own(s);
  const all = Magma.about(s, G.reach);
  /** @type {Set<string>} */
  const wave = new Set();
  /** @type {Vector3[]} */
  const here = [];
  const put = (/** @type {Vector3} */ to) => {
    const at = here.length < G.most ? under(dim, to) : undefined;
    if (!at || here.some((h) => U.dist2D(h, at) < G.wide * 1.2)) return;
    here.push(at);
    o.marks.push(circle(dim, at, G.wide, wave));
  };
  for (const v of all.slice(0, 5)) put(ahead(v, GEYSERS.wait * Magma.by(s, CFG.laser.lead)));
  const mids = all.length ? all.map((v) => v.location) : [s.e.location];
  for (let n = between(G.about); n > 0; n--) put(U.offsetFrom(mids[n % mids.length], U.rand(0, 360), U.rand(G.spread[0], G.spread[1])));
  if (here.length) Magma.say(s, "zt.soulmagma.seethe", here[0], 1.6);
}
/** One of them's there to be seen. @param {Dimension} dim @param {Vector3} at @param {number} wide @param {Set<string>} hit @returns {Mark} */
export function circle(dim, at, wide, hit) {
  U.particle(dim, "zt:soul_magma_circle", U.onFloor(dim, at), { size: wide });
  return { at, t: 0, e: undefined, hit };
}
/**
 * One of them, a tick on: it seethes, and then there's a column of soul lava on it, for whoever's there. (Those that are very big are hit once for all of it.)
 * @param {Dimension} dim @param {Mark} m @param {{ damage: number, wide: number, high: number, up: number, fire: number }} G @param {number} wait ticks before it's up @param {Whose} whose
 * @returns {boolean} whether there's more to come
 */
export function boil(dim, m, G, wait, whose) {
  m.t++;
  const up = m.t - wait;
  if (up < 0) {
    if (m.t % 4 === 1) U.particle(dim, "zt:soul_seethe", { x: m.at.x, y: m.at.y + 0.1, z: m.at.z }, { wide: G.wide * 0.8 });
    return true;
  }
  if (up === 0) {
    try {
      m.e = dim.spawnEntity(GEYSER, m.at);
    } catch {
      /* it's hot there all the same */
    }
    U.particle(dim, "zt:soul_geyser_drops", m.at);
    U.sound(dim, "zt.soulmagma.geyser", m.at, 1.6 * whose.loud, U.rand(1, 1.2) * whose.tone);
    U.quake(dim, m.at, 12, 0.6 * whose.loud, 0.3);
  }
  if (up <= COLUMN.falls && up % 3 === 0) {
    for (const v of U.livingAround(dim, { x: m.at.x, y: m.at.y + G.high / 2, z: m.at.z }, G.high / 2 + 5)) {
      const l = v.location;
      const size = U.bodySize(v);
      if (m.hit.has(v.id) || U.dist2D(l, m.at) > G.wide + size.r * 0.6 || l.y > m.at.y + G.high || l.y + size.h < m.at.y - 0.6 || !whose.ok(v)) continue;
      m.hit.add(v.id);
      whose.hurt(v, G.damage);
      U.knock(v, l.x - m.at.x || 0.1, l.z - m.at.z, 0.35, G.up);
      whose.burn(v, G.fire);
    }
  }
  if (up < COLUMN.gone) return true;
  Magma.remove(m.e);
  return false;
}
/** The circles, a tick on. @param {State} s */
function tickMarks(s) {
  const o = own(s);
  if (o.marks.length) o.marks = o.marks.filter((m) => boil(s.e.dimension, m, CFG.geyser, GEYSERS.wait, his(s)));
}

// ---------------------------------------------------------------- Wheel of Shards
/** @param {State} s @param {number} tick */
function wheel(s, tick) {
  const W = CFG.wheel;
  const dim = s.e.dimension;
  const { wheel: w } = own(s);
  const foe = Magma.foeOf(s);
  Magma.drift(s, tick, 0);
  const mid = Magma.eye(s);
  // (it's flat because he is: he looks straight ahead)
  const at = foe ? foe.location : U.offsetFrom(mid, s.yaw, 9);
  if (s.t < WHEEL.leave) Magma.look(s, { x: at.x, y: mid.y, z: at.z }, s.kind.cfg.turn);
  if (s.t === 2) Magma.say(s, "zt.magma.crack", mid, 1.8, 0.8);
  if (s.t % 9 === 4 && s.t < WHEEL.leave + W.ticks) Magma.say(s, "zt.soulmagma.whirl", mid, 2, 0.8 + 0.5 * Math.min(1, s.t / 60));
  if (s.t === WHEEL.leave) {
    w.y = mid.y;
    w.struck = new Map();
    w.turn = [];
    Magma.say(s, "zt.magma.throw", mid, 2.4, 0.9);
    for (let i = 0; i < 5; i++) {
      const pos = Magma.place(s, WHEEL.at[i]);
      const a = Math.atan2(pos.z - mid.z, pos.x - mid.x);
      w.turn.push({ a, r: U.dist2D(pos, mid) });
      Magma.loosen(s, i, pos, { x: -Math.sin(a) * WHEEL.way, y: 0, z: Math.cos(a) * WHEEL.way }, "wheel");
    }
  }
  const t = s.t - WHEEL.leave;
  if (t <= 0) return;
  const k = Math.min(1, t / W.ticks);
  // down to where whoever he's after has their chest; and at the end up to him again
  const want = foe && k < 0.8 ? clamp(foe.location.y + W.over, mid.y - 14, mid.y + 8) : mid.y;
  w.y += clamp(want - w.y, -W.sink, W.sink) * (k < 0.8 ? 1 : 2);
  // (not through whatever's between them and him)
  const open = (/** @type {Entity} */ v) => Magma.prey(v) && U.clearLine(dim, mid, U.centerOf(v));
  for (const f of s.shards) {
    if (f.stage !== "wheel" || !U.isValid(f.e)) continue;
    if (t >= W.ticks) {
      Magma.stage(f, "home");
      continue;
    }
    const o = w.turn[f.i];
    const r = o.r + (W.far - o.r) * Math.sin(Math.PI * k);
    o.a += WHEEL.way * Math.min(0.42, Magma.by(s, W.speed) / r);
    const to = { x: mid.x + Math.cos(o.a) * r, y: w.y, z: mid.z + Math.sin(o.a) * r };
    f.dir = U.norm(U.sub(to, f.pos));
    f.hit = new Set([...w.struck].filter((e) => tick - e[1] < W.again).map((e) => e[0]));
    Magma.run(s, f, f.pos, to, W.damage, open);
    for (const id of f.hit) if (!(tick - (w.struck.get(id) ?? -999) < W.again)) w.struck.set(id, tick);
    f.pos = to;
    try {
      Magma.aimAlong(f.e, f.dir);
    } catch {
      /* gone */
    }
    Magma.shardTo(s, f.e, to);
    if ((t + f.i) % 3 === 0) U.particle(dim, "zt:soul_magma_embers", to);
  }
  if (!s.shards.length || t > W.ticks + 140) Magma.finish(s);
}

// ---------------------------------------------------------------- Soul Rain
const DOWN = { x: 0, y: -1, z: 0 };
/** @param {State} s @param {number} tick */
function rain(s, tick) {
  const R = CFG.rain;
  const o = own(s);
  const foe = Magma.foeOf(s);
  Magma.drift(s, tick, 0.4);
  const mid = Magma.eye(s);
  if (foe) Magma.look(s, { x: foe.location.x, y: mid.y, z: foe.location.z }, s.kind.cfg.turn);
  if (s.t === 1) {
    o.many = 0;
    o.left = Math.round(Magma.by(s, R.many));
    o.next = RAIN.first;
  }
  if (s.t === RAIN.up) {
    Magma.say(s, "zt.soulmagma.crown", mid, 3);
    for (let i = 0; i < 6; i++) U.particle(s.e.dimension, "zt:soul_magma_embers", { x: mid.x + U.rand(-2, 2), y: mid.y + 4 + i * 1.6, z: mid.z + U.rand(-1, 1) });
  }
  if (s.t >= o.next && o.left > 0) {
    drop(s, o.many++);
    o.left--;
    o.next = s.t + Math.round(Magma.by(s, R.every));
  }
  if (o.left <= 0 && s.t > o.next + 10) Magma.finish(s);
}
/** One of them's on its way: every third right at somebody, the others about them. @param {State} s @param {number} n */
function drop(s, n) {
  const R = CFG.rain;
  const dim = s.e.dimension;
  const o = own(s);
  const all = Magma.about(s, CFG.sight);
  const v = all[Math.floor(n / 3) % (all.length || 1)];
  const mid = v ? v.location : s.e.location;
  let at;
  for (let k = 0; k < 6 && !at; k++) {
    const to = under(dim, v && n % 3 === 0 && k === 0 ? ahead(v, R.falls * Magma.by(s, CFG.laser.lead)) : U.offsetFrom(mid, U.rand(0, 360), U.rand(1.5, R.spread)));
    if (to && o.rain.every((r) => U.dist2D(r.at, to) > R.wide)) at = to;
  }
  if (!at) return;
  // (out of the dark up there, or from right under the ceiling)
  const from = at.y + clamp(over(dim, at, R.high + 1.5) - 1.5, 3, R.high);
  const e = Magma.shardAt(s, n, { x: at.x, y: from, z: at.z }, DOWN);
  if (!e) return;
  o.rain.push({ e, at, from, t: 0, shaking: false });
  circle(dim, at, R.wide, new Set());
  if (n % 2 === 0) Magma.say(s, "zt.soulmagma.falling", at, 1.2, U.rand(1, 1.25));
}
/**
 * One that's falling, or stuck, a tick on: it comes down on whoever's there, shakes, and bursts.
 * @param {Dimension} dim @param {Splinter} r @param {{ damage: number, burst: number, blast: number, falls: number, wide: number, stuck: number, shaking: number, fire: number }} R
 * @param {number} size how big it is beside Magmatizm's @param {Whose} whose @returns {boolean} whether there's more to come
 */
export function plunge(dim, r, R, size, whose) {
  r.t++;
  if (!U.isValid(r.e)) return false;
  // (half its point goes in)
  const stop = r.at.y + SHARD_TIP * size * 0.5;
  const pos = { x: r.at.x, y: r.t < R.falls ? r.from + (stop - r.from) * (r.t / R.falls) ** 1.7 : stop, z: r.at.z };
  Magma.moveShard(r.e, size, pos);
  if (r.t < R.falls) {
    if (r.t % 3 === 0) U.particle(dim, "zt:soul_magma_embers", pos);
    return true;
  }
  if (r.t === R.falls) {
    U.particle(dim, "zt:soul_clay_chips", r.at, { size: 0.8 });
    U.particle(dim, "zt:soul_magma_burst", r.at, { size: 1.1 });
    U.sound(dim, "zt.soulmagma.land", r.at, 1.4 * whose.loud, U.rand(0.95, 1.15) * whose.tone);
    U.quake(dim, r.at, 9, 0.4 * whose.loud, 0.2);
    strike(dim, r.at, R.wide, R.damage, R.fire, whose);
  }
  const stuck = r.t - R.falls;
  if (stuck > R.stuck - R.shaking) Magma.shake(r, true);
  else if (stuck % 8 === 4) U.particle(dim, "zt:soul_magma_embers", pos);
  if (stuck < R.stuck) return true;
  U.particle(dim, "zt:soul_magma_burst", pos, { size: 1.8 });
  U.sound(dim, "zt.magma.crack", pos, 0.9 * whose.loud, 1.3 * whose.tone);
  strike(dim, r.at, R.blast, R.burst, R.fire, whose);
  shatter(dim, r);
  return false;
}
/** Whoever's by it when it comes down, or bursts. @param {Dimension} dim @param {Vector3} at @param {number} wide @param {number} damage @param {number} fire @param {Whose} whose */
function strike(dim, at, wide, damage, fire, whose) {
  for (const v of U.livingAround(dim, at, wide + 5)) {
    const l = v.location;
    const size = U.bodySize(v);
    if (U.dist2D(l, at) > wide + size.r * 0.6 || l.y > at.y + 3 || l.y + size.h < at.y - 0.6 || !whose.ok(v)) continue;
    whose.hurt(v, damage);
    U.knock(v, l.x - at.x || 0.1, l.z - at.z, 0.7, 0.3);
    whose.burn(v, fire);
  }
}
/** One goes to pieces. @param {Dimension} dim @param {Splinter} r */
function shatter(dim, r) {
  U.particle(dim, "zt:soul_clay_chips", { x: r.at.x, y: r.at.y + 0.8, z: r.at.z }, { size: 1.2 });
  Magma.remove(r.e);
}
/** Those that are falling, and those that are stuck, a tick on. @param {State} s */
function tickRain(s) {
  const o = own(s);
  if (o.rain.length) o.rain = o.rain.filter((r) => plunge(s.e.dimension, r, CFG.rain, s.kind.size, his(s)));
}

// ---------------------------------------------------------------- Soul Gaze
/** When his heart's heard: faster and faster. */
const HEART = [14, 24, 32, 39, 45, 50];
/** @param {State} s @param {number} tick */
function gaze(s, tick) {
  const dim = s.e.dimension;
  const foe = Magma.foeOf(s);
  Magma.drift(s, tick, 0);
  if (foe) Magma.look(s, U.centerOf(foe), s.t < GAZE.open ? s.kind.cfg.turn : 1);
  const mid = Magma.place(s, [1.2, 0, 0]);
  if (s.t === 2) Magma.say(s, "zt.soulmagma.wail", mid, 3);
  if (s.t === GAZE.gather) {
    Magma.say(s, "zt.soulmagma.souls", mid, 3);
    for (const p of Magma.about(s, CFG.gaze.reach)) {
      if (p.typeId !== "minecraft:player") continue;
      try {
        /** @type {Player} */ (p).onScreenDisplay.setTitle("§b§lLook away!", { subtitle: "§7His eye is about to open", fadeInDuration: 3, stayDuration: 28, fadeOutDuration: 8 });
      } catch {
        /* ignore */
      }
    }
  }
  const beat = HEART.indexOf(s.t);
  if (beat >= 0) Magma.say(s, "zt.soulmagma.heart", mid, 3, 0.9 + beat * 0.08);
  if (s.t >= GAZE.gather && s.t < GAZE.open - 6 && s.t % 2 === 0) {
    // (from all round him, a second away)
    for (let i = 0; i < 3; i++) {
      const from = U.offsetFrom(mid, U.rand(0, 360), U.rand(6, 15), 0, U.rand(-5, 6));
      const time = Math.min(1.1, (GAZE.open - s.t) / 20);
      U.particle(dim, "zt:drawn_soul", from, { dir: U.scale(U.sub(mid, from), 1 / time), time });
    }
    if (s.t % 6 === 0) U.particle(dim, "zt:soul_light_gather", mid, { size: 3 });
  }
  if (s.t === GAZE.open) opened(s, mid);
  if (s.t >= GAZE.end) Magma.finish(s);
}
/** Is somebody looking at a place, as good as? @param {Entity} e @param {Vector3} at @param {number} angle degrees to one side of it */
export function facing(e, at, angle) {
  try {
    const h = e.getHeadLocation();
    const to = U.norm(U.sub(at, h));
    const d = U.norm(e.getViewDirection());
    return Math.acos(clamp(to.x * d.x + to.y * d.y + to.z * d.z, -1, 1)) / U.DEG <= angle && U.clearLine(e.dimension, h, at);
  } catch {
    return false;
  }
}
/** His eye's open. @param {State} s @param {Vector3} mid */
function opened(s, mid) {
  const G = CFG.gaze;
  const dim = s.e.dimension;
  Magma.say(s, "zt.soulmagma.gaze", mid, 4);
  U.particle(dim, "zt:soul_glare", mid, { size: 7 });
  U.particle(dim, "zt:soul_magma_burst", mid, { size: 3 });
  U.quake(dim, mid, 48, 1.2, 0.5);
  let drawn = 0;
  for (const v of Magma.about(s, G.reach)) {
    const person = v.typeId === "minecraft:player" ? /** @type {Player} */ (v) : undefined;
    if (!facing(v, mid, G.angle)) {
      if (person) U.actionbar(person, "§7You didn't meet his eye");
      continue;
    }
    const h = v.getHeadLocation();
    U.hurt(v, G.damage, s.e);
    burn(v, G.fire, s.e);
    try {
      v.addEffect("blindness", G.blind, { amplifier: 0, showParticles: false });
      v.addEffect("slowness", G.blind, { amplifier: 1, showParticles: false });
      person?.camera.fade({ fadeColor: { red: 0.75, green: 1, blue: 1 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.2, fadeOutTime: 1.1 } });
    } catch {
      /* it has no eyes to blind */
    }
    // and something of them goes to him
    const line = U.sub(mid, h);
    for (let i = 0; i < 4; i++) U.particle(dim, "zt:drawn_soul", { x: h.x + U.rand(-0.4, 0.4), y: h.y + U.rand(-0.6, 0.3), z: h.z + U.rand(-0.4, 0.4) }, { dir: line, time: 1 });
    drawn += G.heals;
  }
  if (!drawn) return;
  try {
    const hp = s.e.getComponent("minecraft:health");
    if (hp) hp.setCurrentValue(Math.min(HP, hp.currentValue + Math.min(G.most, drawn)));
  } catch {
    /* gone */
  }
}
/** Where one of his eyes is that's about to open on somebody at a place, and in how many ticks (bot_combat.js: the Players look away). @param {Dimension} dim @param {Vector3} at @returns {{ at: Vector3, left: number } | undefined} */
export function opening(dim, at) {
  for (const s of Magma.states().values()) {
    if (s.act !== "gaze" || s.t > GAZE.open || !U.isValid(s.e) || s.e.dimension.id !== dim.id) continue;
    const mid = Magma.eye(s);
    if (U.len(U.sub(mid, at)) <= CFG.gaze.reach) return { at: mid, left: GAZE.open - s.t };
  }
  return undefined;
}

// ---------------------------------------------------------------- what he is
/** @type {import("./magmatizm.js").Kind} */
export const KIND = {
  type: TYPE, corpse: "zt:soul_magmatizm_corpse", shard: SHARD, ray: RAY, mini: MINI, bolt: Bullets.SOUL_LASER, name: "Soul Magmatizm", lore: "Who burns with the souls of the Nether",
  dark: "§3", light: "§b", size: 1.2, hp: HP, cfg: CFG, tone: 0.85,
  fx: { burst: "zt:soul_magma_burst", chips: "zt:soul_clay_chips", embers: "zt:soul_magma_embers", circle: "zt:soul_magma_circle", ping: "zt:soul_light_ping",
    gather: "zt:soul_light_gather", burn: "zt:soul_light_burn", pop: "zt:soul_laser_pop", surge: "zt:soul_lava_surge" },
  acts: {
    geysers: { anim: ANIM.GEYSERS, first: 60, blind: true, can: (s, foe) => U.dist2D(foe.location, s.e.location) < 36 && !!under(s.e.dimension, foe.location), tick: geysers },
    wheel: { anim: ANIM.WHEEL, first: 160, can: (s, foe) => U.dist2D(foe.location, s.e.location) < CFG.wheel.far + 3 && Math.abs(foe.location.y - Magma.eye(s).y) < 13, tick: wheel },
    rain: { anim: ANIM.RAIN, first: 120, blind: true, can: (s, foe) => U.dist2D(foe.location, s.e.location) < 40 && over(s.e.dimension, foe.location, 8) >= 7, tick: rain },
    gaze: { anim: ANIM.GAZE, first: 240, can: (s, foe) => U.len(U.sub(foe.location, s.e.location)) < CFG.gaze.reach - 8, tick: gaze },
  },
  burn,
  leaves: () => [new ItemStack(PRIZE, 1), new ItemStack("zt:osmatron_trial_key", 1), new ItemStack("minecraft:netherite_ingot", U.randInt(2, 4)),
    new ItemStack("zt:magma_goop", U.randInt(6, 12)), new ItemStack("zt:blackstone_patch", U.randInt(3, 6)), new ItemStack("zt:soul_magma", U.randInt(8, 16)), found(4)],
  mine: (s) => /** @type {Entity[]} */ ([...own(s).rain.map((r) => r.e), ...own(s).marks.map((m) => m.e)].filter((e) => e)),
  tick: (s) => {
    tickMarks(s);
    tickRain(s);
  },
  struck: (s, e, who) => {
    const r = own(s).rain.find((o) => o.e.id === e.id);
    if (!r) return false;
    if (r.t > CFG.rain.falls) {
      shatter(s.e.dimension, r);
      own(s).rain = own(s).rain.filter((o) => o !== r);
      Magma.reel(s, { x: r.at.x, y: r.at.y + 0.8, z: r.at.z }, who);
    }
    return true;
  },
};
Magma.KINDS.set(TYPE, KIND);

/** Somebody's been hurt: by one of his small ones? Then they burn. @param {Entity} hurt @param {import("@minecraft/server").EntityDamageSource} source */
export function onAnyHurt(hurt, source) {
  const by = source.damagingEntity;
  if (by?.typeId !== MINI || source.cause !== "entityAttack" || !U.isValid(hurt) || !Magma.prey(hurt)) return;
  burn(hurt, CFG.small, by);
}
