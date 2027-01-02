// What the Soul of Blight and the Soul of Misery both do in a player's hand (soul_of_blight.js, soul_of_misery.js): a gun,
// rockets that find their own way, a ray that goes through everything there, and minds that are crushed. How hard and how
// far each does it, and what's seen and heard of it, they say for themselves; and they can have more of their own.
// None of it harms players, pets, villagers or golems, nor what a staff has raised, nor a single block.
import { world } from "@minecraft/server";
import { between, blow, due, foes, off, reaches, seen, spot } from "./aim.js";
import { foe } from "./allies.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/**
 * How hard, how far, how long (ticks, blocks):
 *   gun      how long it fires, what it does to whatever it hits (twice a second), how far it goes, how far off its line still counts, and for how long it withers them
 *   rocket   how many, one every so many ticks; how fast they fly at first and in the end (blocks a tick), and for how long at the most; whatever's so near where
 *            the player looks (degrees) and no further than that they go for; what each does, and how far about it
 *   ray      how long it shines, what it does (twice a second), how far it goes, how wide it is, how thick it looks; for how long that withers them, and how badly
 *   crush    how far off it can be, how far about; when they're lifted, and when they're thrown down; and what that does
 * @typedef {{
 *   gunTicks: number, gunDamage: number, gunFar: number, gunWide: number, gunWither: number,
 *   rockets: number, rocketEvery: number, rocketSpeed: number[], rocketLife: number, rocketSees: number, rocketFar: number, rocketDamage: number, rocketBlast: number,
 *   rayTicks: number, rayDamage: number, rayFar: number, rayWide: number, rayThick: number, rayWither: number, rayWithers: number,
 *   crushFar: number, crushWide: number, crushLift: number, crushSlam: number, crushDamage: number,
 * }} Cfg
 */
/**
 * What's seen and heard of it: the bodies of its rockets and its ray; what drips from them (size), and how that splashes (radius); what runs out over the ground
 * from a crushed mind (radius); and its own gun and its own ray (sounds), the rest is the same for both
 * @typedef {{ rocket: string, beam: string, drip: string, splash: string, nova: string, gun: string, ray: string }} Looks
 */
/**
 * What a player is in the middle of, t ticks in; struck: when it last hurt whom; ray: the beam's body; marks: what the
 * rockets are for; felt: what those have done to whom (blow); at, held: where minds are being crushed, and whose
 * @typedef {{ p: Player, act: string, t: number, struck: Map<string, number>, ray?: Entity, marks?: Entity[], felt: import("./aim.js").Felt, at?: Vector3, held?: Entity[] }} Busy
 */
/** One tick of something: whether there's more to come. @typedef {(b: Busy, tick: number) => boolean} Act */
/**
 * A rocket on its way: mark: what it's for (spot: or where to, if there's nothing), felt: what its salvo has done to whom
 * @typedef {{ e: Entity, p: Player, dim: Dimension, at: Vector3, dir: Vector3, t: number, mark?: Entity, spot: Vector3, felt: Busy["felt"] }} Rocket
 */

// ---------------------------------------------------------------- their bodies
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
/** @param {Entity} v @param {number} ticks @param {number} amplifier */
function wither(v, ticks, amplifier) {
  if (!ticks) return;
  try {
    v.addEffect("wither", ticks, { amplifier });
  } catch {
    /* it doesn't feel it */
  }
}

/** What they keep from whoever has one on them. */
const CURED = ["poison", "fatal_poison", "wither"];

export class Arts {
  /** @param {{ wand: import("./wand.js").Wand, cfg: Cfg, looks: Looks, more?: Record<string, Act> }} make */
  constructor(make) {
    this.make = make;
    /** @type {Map<string, Busy>} */
    this.busy = new Map();
    /** @type {Set<Rocket>} */
    this.flying = new Set();
    /** @type {Record<string, Act>} */
    this.acts = { guns: this.guns.bind(this), rockets: this.rockets.bind(this), ray: this.ray.bind(this), crush: this.crush.bind(this), ...make.more };
  }

  /** @param {Player} p @param {string} act */
  begin(p, act) {
    this.busy.set(p.id, { p, act, t: 0, struck: new Map(), felt: new Map() });
    return true;
  }
  /** (One thing at a time.) @param {Player} p */
  onUse(p) {
    return !this.busy.has(p.id) && this.make.wand.use(p);
  }

  // ---------------------------------------------------------------- the gun
  /** @param {Busy} b @param {number} tick @returns {boolean} */
  guns(b, tick) {
    const { p } = b;
    const { cfg, looks } = this.make;
    const dim = p.dimension;
    const n = b.t - 3;
    if (n < 0 || n % 2) return true;
    // from the one side, and from the other
    const { from, dir } = U.aimFrom(p, U.beforeEyes(p, 1.1, n % 4 ? -0.42 : 0.42, -0.34), foe, cfg.gunFar);
    let far = reaches(dim, from, dir, cfg.gunFar);
    const first = between(p, from, U.add(from, U.scale(dir, far)), cfg.gunWide)[0];
    if (first) far = Math.min(far, Math.max(0.5, U.dist2D(first.location, from) - U.bodySize(first).r));
    const tip = U.add(from, U.scale(dir, far));
    if (far > 1.5) U.particle(dim, "zt:osma_tracer", from, { dir, len: far, size: 0.5 });
    U.particle(dim, "zt:osma_hit", tip, { size: 0.35 });
    if (n % 4 === 0) U.sound(dim, looks.gun, from, 0.8, U.rand(0.92, 1.1));
    if (first && due(b.struck, first, tick)) {
      U.hurt(first, cfg.gunDamage, p);
      wither(first, cfg.gunWither, 1);
    }
    return n < cfg.gunTicks;
  }

  // ---------------------------------------------------------------- the rockets
  /** @param {Busy} b @returns {boolean} */
  rockets(b) {
    const { p } = b;
    const { cfg, looks, wand } = this.make;
    const dim = p.dimension;
    const n = b.t - 3;
    if (n < 0 || n % cfg.rocketEvery) return true;
    const k = n / cfg.rocketEvery;
    const { from, dir } = U.aimFrom(p, wand.tip(p), foe, cfg.rocketFar);
    b.marks ??= seen(p, U.norm(p.getViewDirection()), cfg.rocketFar, cfg.rocketSees, cfg.rockets);
    const marks = b.marks.filter((v) => U.isValid(v));
    // up, and to one side or the other: and from there it finds its way
    const side = U.scale(U.rightOf(p.getRotation().y), (k % 2 ? -1 : 1) * (0.35 + 0.15 * (k % 3)));
    const out = U.norm({ x: dir.x + side.x, y: dir.y + 0.45, z: dir.z + side.z });
    try {
      const e = dim.spawnEntity(looks.rocket, from);
      place(e, from, out, false);
      this.flying.add({ e, p, dim, at: from, dir: out, t: 0, mark: marks[k % Math.max(1, marks.length)], spot: U.add(from, U.scale(dir, reaches(dim, from, dir, cfg.rocketFar))), felt: b.felt });
    } catch (err) {
      U.trouble("a rocket of the " + wand.make.title, err);
    }
    U.particle(dim, "zt:osma_sparks", from, { size: 0.4 });
    U.sound(dim, "zt.soul_of_blight.rocket", from, 0.9, U.rand(0.9, 1.15));
    return k < cfg.rockets - 1;
  }
  /** @param {Rocket} f @returns {boolean} whether it's still on its way */
  fly(f) {
    const { cfg, looks } = this.make;
    if (!U.isValid(f.e)) return false;
    f.t++;
    const age = Math.min(1, f.t / 16);
    const speed = cfg.rocketSpeed[0] + (cfg.rocketSpeed[1] - cfg.rocketSpeed[0]) * age;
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
    if (hit || go < speed - 0.01 || f.t >= cfg.rocketLife || (!U.isValid(f.mark) && U.len(U.sub(to, next)) < speed)) {
      this.burst(f, next);
      return false;
    }
    f.at = next;
    place(f.e, next, f.dir, false);
    U.particle(f.dim, f.t % 2 ? "zt:osma_trail" : looks.drip, next, { size: 0.45 });
    return true;
  }
  /** @param {Rocket} f @param {Vector3} at */
  burst(f, at) {
    const { cfg, looks } = this.make;
    remove(f.e);
    for (const v of foes(f.p, at, cfg.rocketBlast + 16)) {
      const d = off(v, at, U.add(at, { x: 0, y: 0.01, z: 0 }));
      if (d <= cfg.rocketBlast) blow(f.p, f.felt, v, d < cfg.rocketBlast / 2 ? cfg.rocketDamage : cfg.rocketDamage * 0.6);
    }
    U.particle(f.dim, "zt:osma_blast", at, { radius: 2.2 });
    U.particle(f.dim, "zt:osma_sparks", at, { size: 1 });
    U.particle(f.dim, looks.splash, at, { radius: 2 });
    U.sound(f.dim, "zt.soul_of_blight.blast", at, 1, U.rand(0.9, 1.15));
  }

  // ---------------------------------------------------------------- the ray
  /** @param {Busy} b @param {number} tick @returns {boolean} */
  ray(b, tick) {
    const { p } = b;
    const { cfg, looks, wand } = this.make;
    const dim = p.dimension;
    const { from, dir } = U.aimFrom(p, wand.tip(p), foe, cfg.rayFar);
    if (b.t === 1) {
      try {
        b.ray = dim.spawnEntity(looks.beam, from);
      } catch {
        b.ray = undefined;
      }
      U.sound(dim, looks.ray, from, 0.9, 1);
    }
    if (b.t % 24 === 8) U.sound(dim, "zt.soul_of_blight.beaming", from, 0.8, U.rand(0.95, 1.05));
    const far = reaches(dim, from, dir, cfg.rayFar);
    const tip = U.add(from, U.scale(dir, far));
    if (b.ray && U.isValid(b.ray)) {
      place(b.ray, from, dir, true);
      try {
        b.ray.setProperty("zt:reach", far);
        // (it swells as it starts, and thins out as it ends)
        b.ray.setProperty("zt:thick", Math.max(1, Math.round(cfg.rayThick * Math.min(1, b.t / 4, (cfg.rayTicks - b.t + 1) / 4))));
      } catch {
        /* gone */
      }
    }
    if (tick % 2 === 0) U.particle(dim, looks.drip, tip, { size: 1.1 });
    if (tick % 6 === 0) U.particle(dim, looks.splash, tip, { radius: 1.2 });
    for (const v of between(p, from, tip, cfg.rayWide)) {
      if (!due(b.struck, v, tick)) continue;
      U.hurt(v, cfg.rayDamage, p);
      U.particle(dim, looks.splash, U.centerOf(v), { radius: 1 });
      wither(v, cfg.rayWither, cfg.rayWithers);
    }
    return b.t < cfg.rayTicks;
  }

  // ---------------------------------------------------------------- crushed minds
  /** @param {Busy} b @returns {boolean} */
  crush(b) {
    const { p } = b;
    const { cfg, looks } = this.make;
    const dim = p.dimension;
    const r = cfg.crushWide;
    if (b.t === 1) {
      // where they look: at somebody, or at the ground
      const at = spot(p, cfg.crushFar);
      b.at = { x: at.x, y: U.groundY(dim, at.x, at.z, at.y + 1, 24) ?? at.y, z: at.z };
      U.particle(dim, "zt:mind_circle", U.onFloor(dim, b.at, 0.1), { radius: r, life: cfg.crushSlam / 20 });
      U.sound(dim, "zt.soul_of_blight.lift", b.at, 1.2, 1);
    }
    const at = b.at;
    if (!at) return false;
    if (b.t < cfg.crushSlam) {
      if (b.t % 5 === 1) U.particle(dim, "zt:mind_lift", at, { radius: r });
      if (b.t < cfg.crushLift) return true;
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
      U.hurt(v, cfg.crushDamage, p);
      U.knock(v, 0, 0, 0, -2.4);
    }
    U.particle(dim, looks.nova, at, { radius: r + 1.5 });
    U.particle(dim, "zt:shockwave_dust", at, { radius: r });
    U.sound(dim, "zt.soul_of_blight.crush", at, 1.4, 1);
    U.quake(dim, at, 24, 0.7, 0.3);
    return false;
  }

  // ---------------------------------------------------------------- all of it, and its end
  /** Whatever a player was in the middle of is over. @param {string} id */
  stop(id) {
    const b = this.busy.get(id);
    this.busy.delete(id);
    remove(b?.ray);
    // (nobody's left hanging)
    if (b?.act !== "crush" || b.t >= this.make.cfg.crushSlam) return;
    for (const v of b.held ?? []) {
      try {
        if (U.isValid(v)) v.removeEffect("levitation");
      } catch {
        /* ignore */
      }
    }
  }
  /** @param {string} id */
  forget(id) {
    this.make.wand.forget(id);
    this.stop(id);
  }
  /** @param {Player} p */
  cure(p) {
    if (!U.carries(p, this.make.wand.make.item)) return;
    for (const id of CURED) {
      try {
        if (p.getEffect(id)) p.removeEffect(id);
      } catch {
        /* this version of the game doesn't know it */
      }
    }
  }
  /** @param {number} tick */
  tick(tick) {
    const { wand } = this.make;
    for (const p of world.getAllPlayers()) {
      try {
        if (tick % 5 === 3) this.cure(p);
        wand.tick(p, tick);
        const b = this.busy.get(p.id);
        if (!b) continue;
        b.t++;
        // (put away: it's over)
        const held = wand.holds(p);
        if (held && this.acts[b.act](b, tick)) continue;
        this.stop(p.id);
        if (!held) p.playAnimation("animation.zt.player.reset", { blendOutTime: 0.2 });
      } catch (err) {
        this.stop(p.id);
        U.trouble(wand.make.title, err);
      }
    }
    for (const f of [...this.flying]) {
      let on = false;
      try {
        on = this.fly(f);
      } catch (err) {
        U.trouble("a rocket of the " + wand.make.title, err);
      }
      if (on) continue;
      this.flying.delete(f);
      remove(f.e);
    }
  }
}
