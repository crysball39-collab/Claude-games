// The Soul of Blight, which Osmatron leaves as his brain bursts (osmatron.js). Whoever has it on their hotbar or in their
// other hand can't be poisoned, nor wither away. And in the hand it does four of the things he did (crouch to switch,
// use to cast: wand.js):
//   Minigun         two and a half seconds of it, at whatever's first in its way
//   Rocket Salvo    six rockets, which find their own way to what's near where the player looks
//   Blight Ray      three seconds of a beam that goes through everything there, and withers it
//   Mind Crush      whatever's about the place the player looks at is lifted up, and thrown down
// None of it harms players, pets, villagers or golems, nor what a staff has raised, nor a single block.
import { system, world } from "@minecraft/server";
import { foe } from "./allies.js";
import * as U from "./util.js";
import { Wand } from "./wand.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const ITEM = "zt:soul_of_blight";
const ROCKET = "zt:blight_rocket";
const BEAM = "zt:blight_beam";

export const CFG = {
  // how long it fires (ticks), what it does to whatever it hits (twice a second), how far it goes, and how far off its line still counts
  gunTicks: 50, gunDamage: 60, gunFar: 56, gunWide: 0.6, gunRest: 80,
  // how many, one every so many ticks; how fast they fly at first and in the end (blocks a tick), and for how long at the most;
  // whatever's so near where the player looks (degrees) and no further than that they go for; what each does, and how far about it
  rockets: 6, rocketEvery: 4, rocketSpeed: [0.6, 1.6], rocketLife: 80, rocketSees: 30, rocketFar: 56, rocketDamage: 60, rocketBlast: 4, rocketRest: 200,
  // how long it shines, what it does (twice a second), how far it goes, how wide it is; and how long that withers them
  rayTicks: 64, rayDamage: 50, rayFar: 48, rayWide: 0.9, rayWither: 80, rayRest: 280,
  // how far off it can be, how far about; when they're lifted, and when they're thrown down (ticks); and what that does
  crushFar: 44, crushWide: 8, crushLift: 5, crushSlam: 22, crushDamage: 120, crushRest: 320,
};
/** For so long after a blow (ticks) the game only counts what the next one's harder by. */
const FELT = 10;

const wand = new Wand({
  item: ITEM, title: "Soul of Blight", key: "zt:soul_of_blight_mode", dark: "§2", light: "§a", cooldown: "zt_soul_of_blight",
  sounds: { change: "zt.soul_of_blight.switch", ready: "zt.soul_of_blight.ready" }, spark: "zt:blight_mote", tip: [0.9, 0.4, -0.3],
  abilities: [
    { name: "Minigun", lore: `${(CFG.gunDamage * 20) / FELT} damage a second`, rest: () => CFG.gunRest, anim: "animation.zt.soul_of_blight.guns", tells: true, cast: (p) => begin(p, "guns") },
    { name: "Rocket Salvo", lore: `${CFG.rockets} that find their way, ${CFG.rocketDamage} each`, rest: () => CFG.rocketRest, anim: "animation.zt.soul_of_blight.rockets", tells: true, cast: (p) => begin(p, "rockets") },
    { name: "Blight Ray", lore: "it goes through everything there", rest: () => CFG.rayRest, anim: "animation.zt.soul_of_blight.ray", tells: true, cast: (p) => begin(p, "ray") },
    { name: "Mind Crush", lore: `up they go, and down: ${CFG.crushDamage} damage`, rest: () => CFG.crushRest, anim: "animation.zt.soul_of_blight.crush", tells: true, cast: (p) => begin(p, "crush") },
  ],
});
export const MODES = wand.make.abilities.map((a) => a.name);
/** For tests. @param {Player} p */
export const state = (p) => wand.state(p);

/**
 * What each player is in the middle of, t ticks in; struck: when it last hurt whom; ray: the beam's body; marks: what the
 * rockets are for; felt: what those have done to whom (blow); at, held: where minds are being crushed, and whose
 * @typedef {{ p: Player, act: string, t: number, struck: Map<string, number>, ray?: Entity, marks?: Entity[], felt: Map<string, { at: number, sum: number }>, at?: Vector3, held?: Entity[] }} Busy
 */
/** @type {Map<string, Busy>} */
const busy = new Map();
/** @param {Player} p @param {string} act */
function begin(p, act) {
  busy.set(p.id, { p, act, t: 0, struck: new Map(), felt: new Map() });
  return true;
}
/** (One thing at a time.) @param {Player} p */
export function onUse(p) {
  return !busy.has(p.id) && wand.use(p);
}

// ---------------------------------------------------------------- what's in the way
/** How far something gets before a block stops it. @param {Dimension} dim @param {Vector3} from @param {Vector3} dir @param {number} far */
function reaches(dim, from, dir, far) {
  try {
    const b = dim.getBlockFromRay(from, dir, { maxDistance: far, includeLiquidBlocks: false, includePassableBlocks: false });
    if (b) return Math.min(far, U.len(U.sub({ x: b.block.x + b.faceLocation.x, y: b.block.y + b.faceLocation.y, z: b.block.z + b.faceLocation.z }, from)));
  } catch {
    /* as far as it goes */
  }
  return far;
}
/** How far somebody's body is from a line (some of them are thirty blocks high). @param {Entity} v @param {Vector3} a @param {Vector3} b */
function off(v, a, b) {
  const { r, h } = U.bodySize(v);
  const l = v.location;
  const n = Math.max(1, Math.ceil(h / 1.5));
  let least = Infinity;
  for (let k = 0; k < n; k++) least = Math.min(least, U.distToSegment({ x: l.x, y: l.y + ((k + 0.5) * h) / n, z: l.z }, a, b));
  return least - r;
}
/** Whatever it may hurt about a place. @param {Player} p @param {Vector3} at @param {number} r @returns {Entity[]} */
const foes = (p, at, r) => U.livingAround(p.dimension, at, r).filter((/** @type {Entity} */ v) => v.id !== p.id && foe(v));
/** Whatever it may hurt that's in the way from a to b, the nearest first. @param {Player} p @param {Vector3} a @param {Vector3} b @param {number} wide */
function between(p, a, b, wide) {
  const d = U.sub(b, a);
  return foes(p, U.scale(U.add(a, b), 0.5), U.len(d) / 2 + 16)
    .filter((v) => off(v, a, b) <= wide)
    .sort((x, y) => U.dist2D(x.location, a) - U.bodySize(x).r - U.dist2D(y.location, a) + U.bodySize(y).r);
}
/** Is it time to hurt this one again? @param {Busy} b @param {Entity} v @param {number} now */
function due(b, v, now) {
  if (now - (b.struck.get(v.id) ?? -99) < FELT) return false;
  b.struck.set(v.id, now);
  return true;
}
/** One of several blows right after each other: each is as hard as those before it and itself, and so every one's felt. @param {Player} p @param {Busy["felt"]} felt @param {Entity} v @param {number} much */
function blow(p, felt, v, much) {
  const now = system.currentTick;
  const last = felt.get(v.id);
  const on = last && now - last.at < FELT ? last : { at: now, sum: 0 };
  on.sum += much;
  felt.set(v.id, on);
  U.hurt(v, on.sum, p);
}
/** @param {Entity | undefined} e */
function remove(e) {
  try {
    if (U.isValid(e)) e?.remove();
  } catch {
    /* ignore */
  }
}
/** @param {Entity} e @param {Vector3} to @param {Vector3} dir where it points @param {boolean} turns whether it's turned itself (or says so in a property) */
function place(e, to, dir, turns) {
  const yaw = U.yawTo({ x: 0, y: 0, z: 0 }, dir);
  try {
    const v = U.sub(to, e.location);
    e.clearVelocity();
    e.applyImpulse(v);
    if (turns) e.setRotation({ x: 0, y: yaw });
    else e.setProperty("zt:yaw", yaw);
    e.setProperty("zt:pitch", -Math.asin(Math.max(-1, Math.min(1, dir.y))) / U.DEG);
  } catch {
    /* gone */
  }
}

// ---------------------------------------------------------------- Minigun
/** @param {Busy} b @param {number} tick @returns {boolean} whether there's more to come */
function guns(b, tick) {
  const { p } = b;
  const dim = p.dimension;
  const n = b.t - 3;
  if (n < 0 || n % 2) return true;
  // from the one side, and from the other
  const { from, dir } = U.aimFrom(p, U.beforeEyes(p, 1.1, n % 4 ? -0.42 : 0.42, -0.34), foe, CFG.gunFar);
  let far = reaches(dim, from, dir, CFG.gunFar);
  const first = between(p, from, U.add(from, U.scale(dir, far)), CFG.gunWide)[0];
  if (first) far = Math.min(far, Math.max(0.5, U.dist2D(first.location, from) - U.bodySize(first).r));
  const tip = U.add(from, U.scale(dir, far));
  if (far > 1.5) U.particle(dim, "zt:osma_tracer", from, { dir, len: far, size: 0.5 });
  U.particle(dim, "zt:osma_hit", tip, { size: 0.35 });
  if (n % 4 === 0) U.sound(dim, "zt.soul_of_blight.gun", from, 0.8, U.rand(0.92, 1.1));
  if (first && due(b, first, tick)) U.hurt(first, CFG.gunDamage, p);
  return n < CFG.gunTicks;
}

// ---------------------------------------------------------------- Rocket Salvo
/**
 * Those on their way: mark: what it's for (spot: or where to, if there's nothing), felt: what its salvo has done to whom
 * @typedef {{ e: Entity, p: Player, dim: Dimension, at: Vector3, dir: Vector3, t: number, mark?: Entity, spot: Vector3, felt: Busy["felt"] }} Rocket
 */
/** @type {Set<Rocket>} */
const flying = new Set();
/** What's near where a player looks, whatever's nearest to the middle of it first. @param {Player} p @param {Vector3} dir @returns {Entity[]} */
function seen(p, dir) {
  const eyes = p.getHeadLocation();
  const how = (/** @type {Entity} */ v) => {
    const to = U.norm(U.sub(U.centerOf(v), eyes));
    return Math.acos(Math.max(-1, Math.min(1, to.x * dir.x + to.y * dir.y + to.z * dir.z))) / U.DEG;
  };
  // (somebody very big, and near, is under the crosshair whichever part of him one looks at)
  const right = (/** @type {Entity} */ v) => off(v, eyes, U.add(eyes, U.scale(dir, CFG.rocketFar))) <= 0;
  return foes(p, eyes, CFG.rocketFar)
    .map((v) => ({ v, off: right(v) ? 0 : how(v) + (U.clearLine(p.dimension, eyes, U.centerOf(v)) ? 0 : 20) }))
    .filter((x) => x.off <= CFG.rocketSees)
    .sort((x, y) => x.off - y.off)
    .slice(0, CFG.rockets)
    .map((x) => x.v);
}
/** @param {Busy} b @returns {boolean} */
function rockets(b) {
  const { p } = b;
  const dim = p.dimension;
  const n = b.t - 3;
  if (n < 0 || n % CFG.rocketEvery) return true;
  const k = n / CFG.rocketEvery;
  const { from, dir } = U.aimFrom(p, wand.tip(p), foe, CFG.rocketFar);
  b.marks ??= seen(p, U.norm(p.getViewDirection()));
  const marks = b.marks.filter((v) => U.isValid(v));
  // up, and to one side or the other: and from there it finds its way
  const side = U.scale(U.rightOf(p.getRotation().y), (k % 2 ? -1 : 1) * (0.35 + 0.15 * (k % 3)));
  const out = U.norm({ x: dir.x + side.x, y: dir.y + 0.45, z: dir.z + side.z });
  try {
    const e = dim.spawnEntity(ROCKET, from);
    place(e, from, out, false);
    flying.add({ e, p, dim, at: from, dir: out, t: 0, mark: marks[k % Math.max(1, marks.length)], spot: U.add(from, U.scale(dir, reaches(dim, from, dir, CFG.rocketFar))), felt: b.felt });
  } catch (err) {
    U.trouble("a rocket of the Soul of Blight", err);
  }
  U.particle(dim, "zt:osma_sparks", from, { size: 0.4 });
  U.sound(dim, "zt.soul_of_blight.rocket", from, 0.9, U.rand(0.9, 1.15));
  return k < CFG.rockets - 1;
}
/** @param {Rocket} f @returns {boolean} whether it's still on its way */
function fly(f) {
  if (!U.isValid(f.e)) return false;
  f.t++;
  const age = Math.min(1, f.t / 16);
  const speed = CFG.rocketSpeed[0] + (CFG.rocketSpeed[1] - CFG.rocketSpeed[0]) * age;
  let to = f.spot;
  if (U.isValid(f.mark)) {
    // (of somebody very big: the part of him that's nearest)
    const { h } = U.bodySize(f.mark);
    const l = f.mark?.location ?? f.spot;
    to = { x: l.x, y: Math.max(l.y + Math.min(1, h / 2), Math.min(l.y + h - Math.min(1, h / 2), f.at.y)), z: l.z };
  }
  // it turns to it, sharper and sharper (so it never goes round and round it)
  const want = U.norm(U.sub(to, f.at));
  const angle = Math.acos(Math.max(-1, Math.min(1, want.x * f.dir.x + want.y * f.dir.y + want.z * f.dir.z))) / U.DEG;
  const share = f.t < 4 ? 0 : Math.min(1, (6 + f.t * 1.6) / Math.max(0.01, angle));
  f.dir = U.norm(U.add(U.scale(f.dir, 1 - share), U.scale(want, share)));
  const go = Math.min(speed, reaches(f.dim, f.at, f.dir, speed + 0.2));
  const next = U.add(f.at, U.scale(f.dir, go));
  const hit = between(f.p, f.at, next, 0.5).length > 0;
  if (hit || go < speed - 0.01 || f.t >= CFG.rocketLife || (!U.isValid(f.mark) && U.len(U.sub(to, next)) < speed)) {
    burst(f, next);
    return false;
  }
  f.at = next;
  place(f.e, next, f.dir, false);
  U.particle(f.dim, f.t % 2 ? "zt:osma_trail" : "zt:blight_drip", next, { size: 0.45 });
  return true;
}
/** @param {Rocket} f @param {Vector3} at */
function burst(f, at) {
  remove(f.e);
  for (const v of foes(f.p, at, CFG.rocketBlast + 16)) {
    const d = off(v, at, U.add(at, { x: 0, y: 0.01, z: 0 }));
    if (d <= CFG.rocketBlast) blow(f.p, f.felt, v, d < CFG.rocketBlast / 2 ? CFG.rocketDamage : CFG.rocketDamage * 0.6);
  }
  U.particle(f.dim, "zt:osma_blast", at, { radius: 2.2 });
  U.particle(f.dim, "zt:osma_sparks", at, { size: 1 });
  U.particle(f.dim, "zt:blight_splash", at, { radius: 2 });
  U.sound(f.dim, "zt.soul_of_blight.blast", at, 1, U.rand(0.9, 1.15));
}

// ---------------------------------------------------------------- Blight Ray
/** @param {Busy} b @param {number} tick @returns {boolean} */
function ray(b, tick) {
  const { p } = b;
  const dim = p.dimension;
  const { from, dir } = U.aimFrom(p, wand.tip(p), foe, CFG.rayFar);
  if (b.t === 1) {
    try {
      b.ray = dim.spawnEntity(BEAM, from);
    } catch {
      b.ray = undefined;
    }
    U.sound(dim, "zt.soul_of_blight.ray", from, 0.9, 1);
  }
  if (b.t % 24 === 8) U.sound(dim, "zt.soul_of_blight.beaming", from, 0.8, U.rand(0.95, 1.05));
  const far = reaches(dim, from, dir, CFG.rayFar);
  const tip = U.add(from, U.scale(dir, far));
  if (b.ray && U.isValid(b.ray)) {
    place(b.ray, from, dir, true);
    try {
      b.ray.setProperty("zt:reach", far);
      // (it swells as it starts, and thins out as it ends)
      b.ray.setProperty("zt:thick", Math.max(1, Math.round(6 * Math.min(1, b.t / 4, (CFG.rayTicks - b.t + 1) / 4))));
    } catch {
      /* gone */
    }
  }
  if (tick % 2 === 0) U.particle(dim, "zt:blight_drip", tip, { size: 1.1 });
  if (tick % 6 === 0) U.particle(dim, "zt:blight_splash", tip, { radius: 1.2 });
  for (const v of between(p, from, tip, CFG.rayWide)) {
    if (!due(b, v, tick)) continue;
    U.hurt(v, CFG.rayDamage, p);
    U.particle(dim, "zt:blight_splash", U.centerOf(v), { radius: 1 });
    try {
      v.addEffect("wither", CFG.rayWither, { amplifier: 1 });
    } catch {
      /* it doesn't feel it */
    }
  }
  return b.t < CFG.rayTicks;
}

// ---------------------------------------------------------------- Mind Crush
/** @param {Busy} b @param {number} tick @returns {boolean} */
function crush(b, tick) {
  const { p } = b;
  const dim = p.dimension;
  const r = CFG.crushWide;
  if (b.t === 1) {
    // where they look: at somebody, or at the ground
    const eyes = p.getHeadLocation();
    const dir = U.norm(p.getViewDirection());
    const far = reaches(dim, eyes, dir, CFG.crushFar);
    const tip = U.add(eyes, U.scale(dir, far));
    const at = between(p, eyes, tip, 0.4)[0]?.location ?? tip;
    b.at = { x: at.x, y: U.groundY(dim, at.x, at.z, at.y + 1, 24) ?? at.y, z: at.z };
    U.particle(dim, "zt:mind_circle", U.onFloor(dim, b.at, 0.1), { radius: r, life: CFG.crushSlam / 20 });
    U.sound(dim, "zt.soul_of_blight.lift", b.at, 1.2, 1);
  }
  const at = b.at;
  if (!at) return false;
  if (b.t < CFG.crushSlam) {
    if (b.t % 5 === 1) U.particle(dim, "zt:mind_lift", at, { radius: r });
    if (b.t < CFG.crushLift) return true;
    // (whoever comes into it is lifted up as well)
    b.held ??= [];
    for (const v of foes(p, at, r + 16)) {
      const up = v.location.y - at.y;
      if (!b.held.includes(v) && U.dist2D(v.location, at) <= r + U.bodySize(v).r && up < 9 && up > -3 - U.bodySize(v).h) b.held.push(v);
    }
    for (const v of b.held) {
      try {
        if (U.isValid(v)) v.addEffect("levitation", 6, { amplifier: 8, showParticles: false });
      } catch {
        /* it's too heavy */
      }
    }
    return true;
  }
  for (const v of b.held ?? []) {
    if (!U.isValid(v)) continue;
    try {
      v.removeEffect("levitation");
      v.addEffect("slowness", 60, { amplifier: 3, showParticles: false });
    } catch {
      /* ignore */
    }
    U.hurt(v, CFG.crushDamage, p);
    U.knock(v, 0, 0, 0, -2.4);
  }
  U.particle(dim, "zt:osma_nova", at, { radius: r + 1.5 });
  U.particle(dim, "zt:shockwave_dust", at, { radius: r });
  U.sound(dim, "zt.soul_of_blight.crush", at, 1.4, 1);
  U.quake(dim, at, 24, 0.7, 0.3);
  return false;
}

/** One tick of what a player is in the middle of. @type {Record<string, (b: Busy, tick: number) => boolean>} */
const ACTS = { guns, rockets, ray, crush };
/** @param {string} id */
function stop(id) {
  const b = busy.get(id);
  busy.delete(id);
  remove(b?.ray);
  // (nobody's left hanging)
  if (b?.act === "crush" && b.t < CFG.crushSlam) {
    for (const v of b.held ?? []) {
      try {
        if (U.isValid(v)) v.removeEffect("levitation");
      } catch {
        /* ignore */
      }
    }
  }
}

/** What it keeps from whoever has it on them. */
const CURED = ["poison", "fatal_poison", "wither"];
/** @param {Player} p */
function cure(p) {
  if (!U.carries(p, ITEM)) return;
  for (const id of CURED) {
    try {
      if (p.getEffect(id)) p.removeEffect(id);
    } catch {
      /* this version of the game doesn't know it */
    }
  }
}

/** @param {string} id */
export function forgetPlayer(id) {
  wand.forget(id);
  stop(id);
}
/** @param {string} id */
export const onPlayerDeath = (id) => stop(id);

/** @param {number} tick */
export function soulOfBlightTick(tick) {
  for (const p of world.getAllPlayers()) {
    try {
      if (tick % 5 === 3) cure(p);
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
      U.trouble("Soul of Blight", err);
    }
  }
  for (const f of [...flying]) {
    let on = false;
    try {
      on = fly(f);
    } catch (err) {
      U.trouble("a rocket of the Soul of Blight", err);
    }
    if (on) continue;
    flying.delete(f);
    remove(f.e);
  }
}
