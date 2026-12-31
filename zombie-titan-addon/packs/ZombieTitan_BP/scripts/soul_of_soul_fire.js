// The Soul of Soul Fire, which Soul Magmatizm leaves when he goes to pieces (soul_magmatizm.js): the Soul of Fire, and
// more. Whoever has it on their hotbar or in their other hand is at home in fire, lava and soul lava
// (soul_of_fire.js), and soul fire doesn't take hold of them either. In the hand it does what the other does, twice
// as hard, and four of the things only he did (crouch to switch, use to cast: wand.js):
//   Soul Bullets      three bursts of three blue bolts, right where the player looks
//   Soul Beam         a beam that goes with the player's eyes for four seconds
//   Soul Geysers      soul lava breaks out under up to six of those near where they look (or in a row before them)
//   Wheel of Shards   five shards fly round the player for ten seconds, whatever they do meanwhile
//   Soul Rain         splinters come down on the place they look at, stick, and burst
//   Soul Gaze         whoever's before them is burnt and dazed, and they're the better for it
// All of it burns with soul fire. None of it harms players, pets, villagers or golems, nor what a staff has raised,
// nor a single block.
import { world } from "@minecraft/server";
import * as Aim from "./aim.js";
import { foe } from "./allies.js";
import * as Bullets from "./bullets.js";
import * as Fires from "./fires.js";
import * as Magma from "./magmatizm.js";
import * as Boss from "./soul_magmatizm.js";
import * as U from "./util.js";
import { Wand } from "./wand.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const ITEM = Boss.PRIZE;
/** One of its shards: his, but for the size of them (gen_soul_magmatizm_data.py: SMALL). */
export const SPLINTER = "zt:soul_splinter";
const SIZE = 0.6;

export const CFG = {
  // what its soul fire does each second
  fire: 3,
  // three bursts, half a second apart, of three bolts; damage: of each of the nine; burns: for how long that burns (seconds, here as below)
  bursts: 3, burstEvery: 10, shots: 3, shotEvery: 3, boltDamage: 12, boltSpeed: 1.8, boltBurns: 3, boltRest: 50,
  // how long the beam lasts (ticks), how far it goes, how hard it hits (twice a second)
  beamTicks: 80, beamFar: 48, beamDamage: 16, beamBurns: 5, beamThick: 6, beamRest: 320,
  // under how many of those no further off than that, and so many degrees from where the player looks; wait: ticks before they're up; row: if there's nobody,
  // how many before the player, and how far apart
  geysers: 6, geyserFar: 36, geyserSees: 35, geyserWait: 12, row: [4, 3], geyserRest: 160,
  geyser: { damage: 30, wide: 1.7, high: 6, up: 0.95, fire: 4 },
  // for how long the wheel goes round (ticks), how near and how far out (it breathes, once every so many ticks), how fast (blocks a tick), and what it hits (twice a second)
  wheelTicks: 200, wheelReach: [1.5, 4.4], breath: 44, wheelSpeed: 0.62, wheelDamage: 12, wheelBurns: 3, wheelRest: 480,
  // how many splinters, one every so many ticks, how far about the place, and how far off that can be; high: from how high they come
  splinters: 18, rainEvery: 3, rainWide: 5.5, rainFar: 44, rainHigh: 14, rainRest: 320,
  rain: { damage: 20, burst: 10, blast: 2.6, falls: 13, wide: 1.4, stuck: 16, shaking: 8, fire: 3 },
  // when it opens (ticks); how far it sees, and how far to one side (degrees); for how long they're dazed; heals: for each of them, and at the most (health)
  gazeOpens: 14, gazeEnds: 22, gazeFar: 28, gazeAngle: 42, gazeDamage: 26, gazeBurns: 6, dazed: 100, heals: 2, most: 10, gazeRest: 400,
};

const A = "animation.zt.soul_of_soul_fire.";
const wand = new Wand({
  item: ITEM, title: "Soul of Soul Fire", key: "zt:soul_of_soul_fire_mode", dark: "§3", light: "§b", cooldown: "zt_soul_of_soul_fire",
  sounds: { change: "zt.soul_of_soul_fire.switch", ready: "zt.soul_of_soul_fire.ready" }, spark: "zt:soul_magma_embers", tip: [0.9, 0.4, -0.3],
  abilities: [
    { name: "Soul Bullets", lore: `three times three bolts, ${CFG.boltDamage} damage each`, rest: () => CFG.boltRest, anim: "animation.zt.soul_of_fire.shoot", tells: true, cast: (p) => begin(p, "bolts") },
    { name: "Soul Beam", lore: `four seconds, ${CFG.beamDamage * 2} damage in each`, rest: () => CFG.beamRest, anim: "animation.zt.soul_of_fire.beam", tells: true, cast: (p) => begin(p, "beam") },
    { name: "Soul Geysers", lore: `under up to ${CFG.geysers} of them, ${CFG.geyser.damage} damage each`, rest: () => CFG.geyserRest, anim: A + "geysers", tells: true, cast: castGeysers },
    { name: "Wheel of Shards", lore: `it goes round you for ${CFG.wheelTicks / 20} seconds`, rest: () => CFG.wheelRest, anim: A + "wheel", tells: true, cast: castWheel },
    { name: "Soul Rain", lore: `${CFG.splinters} splinters, ${CFG.rain.damage} damage each`, rest: () => CFG.rainRest, anim: A + "rain", tells: true, cast: castRain },
    { name: "Soul Gaze", lore: "it burns who's before you, and heals you", rest: () => CFG.gazeRest, anim: A + "gaze", tells: true, cast: (p) => begin(p, "gaze") },
  ],
});
export const MODES = wand.make.abilities.map((a) => a.name);
/** For tests. @param {Player} p */
export const state = (p) => wand.state(p);

/** Soul fire has hold of them. @param {Entity} v @param {number} seconds @param {Player} p */
const burn = (v, seconds, p) => Fires.ignite(v, p, Fires.SOUL, { ticks: seconds * 20, damage: CFG.fire });
/** What a player does as he did: whom it hurts, and how (soul_magmatizm.js). @param {Player} p @param {Aim.Felt} felt @returns {Boss.Whose} */
const theirs = (p, felt) => ({ by: p, ok: (v) => v.id !== p.id && foe(v), hurt: (v, much) => Aim.blow(p, felt, v, much), burn: (v, seconds) => burn(v, seconds, p), tone: 1.15, loud: 0.6 });

/**
 * What each player is in the middle of, t ticks in; salvo: what the bolts of this burst have done to whom (bullets.js); ray: the beam's body
 * @typedef {{ p: Player, act: string, t: number, salvo: Map<string, number>, ray?: Entity }} Busy
 */
/** @type {Map<string, Busy>} */
const busy = new Map();
/** @param {Player} p @param {string} act */
function begin(p, act) {
  busy.set(p.id, { p, act, t: 0, salvo: new Map() });
  return true;
}
/** (One of those at a time. The others go on by themselves.) @param {Player} p */
export function onUse(p) {
  return !busy.has(p.id) && wand.use(p);
}

// ---------------------------------------------------------------- Soul Bullets, Soul Beam
/** @param {Busy} b @returns {boolean} whether there's more to come */
function bolts(b) {
  const { p } = b;
  const dim = p.dimension;
  const n = b.t - 2;
  const k = n % CFG.burstEvery;
  if (n >= 0 && k % CFG.shotEvery === 0 && k / CFG.shotEvery < CFG.shots) {
    if (k === 0) b.salvo = new Map();
    const { from, dir } = U.aimFrom(p, wand.tip(p), foe, 56);
    Bullets.fire(dim, Bullets.SOUL_LASER, from, dir, CFG.boltSpeed, p, CFG.boltDamage, {
      pop: "zt:soul_laser_pop", bang: "zt.magma.laser_hit", points: true, hits: foe, salvo: b.salvo, onHit: (v) => burn(v, CFG.boltBurns, p) });
    U.sound(dim, "zt.magma.laser", from, 0.7, 0.85 + 0.05 * k);
  }
  return n < (CFG.bursts - 1) * CFG.burstEvery + (CFG.shots - 1) * CFG.shotEvery;
}
/** @param {Busy} b @param {number} tick */
function beam(b, tick) {
  const { p } = b;
  const dim = p.dimension;
  const { from, dir } = U.aimFrom(p, wand.tip(p), foe, CFG.beamFar);
  if (b.t === 1) {
    try {
      b.ray = dim.spawnEntity(Boss.RAY, from);
    } catch {
      b.ray = undefined;
    }
    U.sound(dim, "zt.magma.beam", from, 0.8, 1.1);
  }
  if (b.t % 24 === 8) U.sound(dim, "zt.magma.beaming", from, 0.7, 1);
  const thick = CFG.beamThick * Math.min(1, b.t / 3, (CFG.beamTicks - b.t + 1) / 3);
  Magma.shine(b.ray, dim, from, dir, CFG.beamFar, thick, tick, (v) => {
    if (v.id === p.id || !foe(v)) return;
    U.hurt(v, CFG.beamDamage, p);
    burn(v, CFG.beamBurns, p);
  }, "zt:soul_light_burn");
  return b.t < CFG.beamTicks;
}

// ---------------------------------------------------------------- Soul Geysers
/** Those about: whose, and where. @type {{ p: Player, dim: Dimension, m: Boss.Mark, whose: Boss.Whose }[]} */
let marks = [];
/** @param {Player} p */
function castGeysers(p) {
  const dim = p.dimension;
  const G = CFG.geyser;
  const whose = theirs(p, new Map());
  const hit = new Set();
  let n = 0;
  const put = (/** @type {Vector3} */ to, /** @type {number} */ late) => {
    const at = Boss.under(dim, to);
    if (!at || marks.some((o) => o.whose === whose && U.dist2D(o.m.at, at) < G.wide)) return;
    const m = Boss.circle(dim, at, G.wide, hit);
    m.t = -late;
    marks.push({ p, dim, m, whose });
    n++;
  };
  for (const v of Aim.seen(p, U.norm(p.getViewDirection()), CFG.geyserFar, CFG.geyserSees, CFG.geysers)) put(v.location, 0);
  // (nobody there: a row of them, the nearest first)
  if (!n) for (let k = 0; k < CFG.row[0]; k++) put(U.offsetFrom(p.location, p.getRotation().y, 4 + k * CFG.row[1]), k * 4);
  if (!n) {
    wand.say(p, "§7There's no ground there");
    return false;
  }
  U.sound(dim, "zt.soulmagma.seethe", marks[marks.length - 1].m.at, 1, 1.15);
  return true;
}

// ---------------------------------------------------------------- Wheel of Shards
/** The wheels: a: how far round each is, struck: when it last hit whom. @type {Map<string, { p: Player, dim: Dimension, t: number, a: number, shards: (Entity | undefined)[], struck: Map<string, number> }>} */
const wheels = new Map();
/** @param {Player} p */
const hub = (p) => U.add(p.location, { x: 0, y: 1.1, z: 0 });
/** @param {Player} p */
function castWheel(p) {
  stopWheel(p.id);
  const mid = hub(p);
  const a = ((p.getRotation().y + 90) * Math.PI) / 180;
  /** @type {(Entity | undefined)[]} */
  const shards = [];
  for (let i = 0; i < 5; i++) {
    const at = a + (i * Math.PI * 2) / 5;
    shards.push(Magma.newShard(p.dimension, SPLINTER, SIZE, i, U.add(mid, { x: Math.cos(at) * 0.8, y: 0, z: Math.sin(at) * 0.8 }), { x: -Math.sin(at), y: 0, z: Math.cos(at) }));
  }
  wheels.set(p.id, { p, dim: p.dimension, t: 0, a, shards, struck: new Map() });
  U.sound(p.dimension, "zt.magma.throw", mid, 0.8, 1.2);
  return true;
}
/** @param {string} id */
function stopWheel(id) {
  const w = wheels.get(id);
  if (!w) return;
  wheels.delete(id);
  for (const e of w.shards) {
    if (e && U.isValid(e)) U.particle(w.dim, "zt:soul_clay_chips", e.location, { size: 0.5 });
    Magma.remove(e);
  }
}
/** @param {NonNullable<ReturnType<typeof wheels.get>>} w @param {number} tick @returns {boolean} whether it goes on */
function turn(w, tick) {
  const { p, dim } = w;
  if (!U.isValid(p) || p.dimension.id !== dim.id || w.t >= CFG.wheelTicks) return false;
  w.t++;
  const mid = hub(p);
  // out, and in, and out again; and in to the player at the end
  const [near, far] = CFG.wheelReach;
  const r = Math.min((near + far) / 2 - ((far - near) / 2) * Math.cos((w.t / CFG.breath) * Math.PI * 2), 0.8 + w.t * 0.3, 0.8 + (CFG.wheelTicks - w.t) * 0.3);
  w.a += CFG.wheelSpeed / Math.max(1.5, r);
  // (they're to be where the player will be as they get there)
  let v = { x: 0, y: 0, z: 0 };
  try {
    v = p.getVelocity();
  } catch {
    /* as if standing */
  }
  w.shards.forEach((e, i) => {
    if (!e || !U.isValid(e)) return;
    const at = w.a + (i * Math.PI * 2) / 5;
    const to = { x: mid.x + v.x + Math.cos(at) * r, y: mid.y, z: mid.z + v.z + Math.sin(at) * r };
    try {
      Magma.aimAlong(e, { x: -Math.sin(at), y: 0, z: Math.cos(at) });
    } catch {
      /* gone */
    }
    Magma.moveShard(e, SIZE, to);
    if ((w.t + i * 2) % 10 === 0) U.particle(dim, "zt:soul_magma_embers", to);
  });
  if (w.t % 9 === 3) U.sound(dim, "zt.soulmagma.whirl", mid, 0.45, 1.25);
  for (const o of Aim.foes(p, mid, r + 6)) {
    const l = o.location;
    const size = U.bodySize(o);
    const d = U.dist2D(l, mid);
    if (d - size.r > r + 0.7 || d + size.r < r - 0.7 || l.y > mid.y + 0.9 || l.y + size.h < mid.y - 0.9 || !Aim.due(w.struck, o, tick)) continue;
    U.hurt(o, CFG.wheelDamage, p);
    U.knock(o, l.x - mid.x || 0.1, l.z - mid.z, 0.4, 0.15);
    burn(o, CFG.wheelBurns, p);
  }
  return true;
}

// ---------------------------------------------------------------- Soul Rain
/** Those coming down: where, how many are still to come, and those that are on their way. @type {{ p: Player, dim: Dimension, at: Vector3, t: number, left: number, drops: Boss.Splinter[], whose: Boss.Whose }[]} */
let rains = [];
/** @param {Player} p */
function castRain(p) {
  const dim = p.dimension;
  const to = Aim.spot(p, CFG.rainFar, true);
  const at = Boss.under(dim, { x: to.x, y: to.y + 0.2, z: to.z });
  if (!at) {
    wand.say(p, "§7There's no ground there");
    return false;
  }
  rains.push({ p, dim, at, t: 0, left: CFG.splinters, drops: [], whose: theirs(p, new Map()) });
  U.sound(dim, "zt.soulmagma.crown", U.beforeEyes(p, 1, 0, 0.6), 0.6, 1.2);
  U.particle(dim, "zt:soul_magma_circle", U.onFloor(dim, at), { size: CFG.rainWide });
  return true;
}
/** @param {typeof rains[0]} o @returns {boolean} whether there's more to come */
function pour(o) {
  const { dim, at } = o;
  o.t++;
  const n = CFG.splinters - o.left;
  if (o.left > 0 && o.t % CFG.rainEvery === 0) {
    o.left--;
    // every other one's for somebody who's there
    const there = n % 2 || !U.isValid(o.p) ? [] : U.livingAround(dim, at, CFG.rainWide + 3).filter(o.whose.ok);
    const v = there[(n / 2) % (there.length || 1)];
    const to = Boss.under(dim, v ? v.location : U.offsetFrom(at, U.rand(0, 360), CFG.rainWide * Math.sqrt(Math.random())));
    if (to) {
      const from = to.y + Math.max(3, Math.min(CFG.rainHigh, Boss.over(dim, to, CFG.rainHigh + 1) - 1));
      const e = Magma.newShard(dim, SPLINTER, SIZE, n, { x: to.x, y: from, z: to.z }, { x: 0, y: -1, z: 0 });
      if (e) o.drops.push({ e, at: to, from, t: 0, shaking: false });
      if (n % 3 === 0) U.sound(dim, "zt.soulmagma.falling", to, 0.6, U.rand(1.15, 1.4));
    }
  }
  o.drops = o.drops.filter((r) => Boss.plunge(dim, r, CFG.rain, SIZE, o.whose));
  return o.left > 0 || o.drops.length > 0;
}

// ---------------------------------------------------------------- Soul Gaze
/** @param {Busy} b @param {number} tick */
function gaze(b, tick) {
  const { p } = b;
  const dim = p.dimension;
  const tip = wand.tip(p);
  if (b.t === 1) U.sound(dim, "zt.soulmagma.souls", tip, 0.6, 1.3);
  if (b.t < CFG.gazeOpens) {
    // (souls stream into it)
    const time = Math.max(0.1, (CFG.gazeOpens - b.t) / 20);
    for (let i = 0; i < 2; i++) {
      const from = U.add(tip, { x: U.rand(-3, 3), y: U.rand(-1, 2.5), z: U.rand(-3, 3) });
      U.particle(dim, "zt:drawn_soul", from, { dir: U.scale(U.sub(tip, from), 1 / time), time });
    }
    return true;
  }
  if (b.t > CFG.gazeOpens) return b.t < CFG.gazeEnds;
  const eyes = p.getHeadLocation();
  const dir = U.norm(p.getViewDirection());
  U.sound(dim, "zt.soulmagma.gaze", tip, 0.8, 1.2);
  U.particle(dim, "zt:soul_glare", U.add(tip, U.scale(dir, 0.8)), { size: 2.4 });
  U.quake(dim, p.location, 10, 0.5, 0.25);
  let drawn = 0;
  for (const v of Aim.foes(p, eyes, CFG.gazeFar)) {
    if (Aim.aside(eyes, dir, v, CFG.gazeFar) > CFG.gazeAngle || !U.clearLine(dim, eyes, U.centerOf(v))) continue;
    U.hurt(v, CFG.gazeDamage, p);
    burn(v, CFG.gazeBurns, p);
    for (const [id, amplifier] of /** @type {[string, number][]} */ ([["slowness", 3], ["weakness", 1], ["blindness", 0]])) {
      try {
        v.addEffect(id, CFG.dazed, { amplifier, showParticles: false });
      } catch {
        /* it doesn't feel it */
      }
    }
    // and something of them goes to the player
    const from = U.centerOf(v);
    for (let i = 0; i < 3; i++) U.particle(dim, "zt:drawn_soul", U.add(from, { x: U.rand(-0.4, 0.4), y: U.rand(-0.4, 0.4), z: U.rand(-0.4, 0.4) }), { dir: U.scale(U.sub(tip, from), 1.4), time: 0.7 });
    drawn += CFG.heals;
  }
  if (drawn) {
    try {
      const hp = p.getComponent("minecraft:health");
      if (hp) hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + Math.min(CFG.most, drawn)));
    } catch {
      /* ignore */
    }
  }
  return true;
}

/** One tick of what a player is in the middle of. @type {Record<string, (b: Busy, tick: number) => boolean>} */
const ACTS = { bolts, beam, gaze };
/** @param {string} id */
function stop(id) {
  const b = busy.get(id);
  busy.delete(id);
  Magma.remove(b?.ray);
}

// ---------------------------------------------------------------- at home in soul fire
/** Those who have it on them. @type {Set<string>} */
const carriers = new Set();
Fires.setSafe((e, look) => look === Fires.SOUL && carriers.has(e.id));

/** @param {string} id */
export function forgetPlayer(id) {
  wand.forget(id);
  carriers.delete(id);
  stop(id);
  stopWheel(id);
}
/** @param {string} id */
export function onPlayerDeath(id) {
  stop(id);
  stopWheel(id);
}

/** @param {number} tick */
export function soulOfSoulFireTick(tick) {
  for (const p of world.getAllPlayers()) {
    try {
      if (tick % 10 === 6) carriers[U.carries(p, ITEM) ? "add" : "delete"](p.id);
      wand.tick(p, tick);
      const b = busy.get(p.id);
      if (!b) continue;
      b.t++;
      // (put away: it's over)
      const held = wand.holds(p);
      if (held && ACTS[b.act](b, tick)) continue;
      stop(p.id);
      if (!held) p.playAnimation("animation.zt.player.reset", { blendOutTime: 0.2 });
    } catch (err) {
      stop(p.id);
      U.trouble("Soul of Soul Fire", err);
    }
  }
  for (const [id, w] of [...wheels]) {
    let on = false;
    try {
      on = turn(w, tick);
    } catch (err) {
      U.trouble("a wheel of the Soul of Soul Fire", err);
    }
    if (!on) stopWheel(id);
  }
  if (marks.length) marks = marks.filter((o) => going("a geyser", () => Boss.boil(o.dim, o.m, CFG.geyser, CFG.geyserWait, o.whose), () => Magma.remove(o.m.e)));
  if (rains.length) rains = rains.filter((o) => going("the rain", () => pour(o), () => o.drops.forEach((r) => Magma.remove(r.e))));
}
/** @param {string} what @param {() => boolean} on @param {() => void} clear what's left of it, if it goes wrong @returns {boolean} whether there's more of it */
function going(what, on, clear) {
  try {
    return on();
  } catch (err) {
    U.trouble(`${what} of the Soul of Soul Fire`, err);
    clear();
    return false;
  }
}
