// Necromancer Titan, the mightiest of them: 49 blocks of black robe over the ground, a ring of signs
// turning behind his horns, and a staff in his fist with a blue orb over it as big as a house.
//
// 150,000 HP. He keeps his distance if he can, and fights with everything he ever raised: orbs that
// bend their way after you, a beam that walks over the ground, hands up out of the earth, the armored
// dead, and (once he's furious) another titan, called back from its grave.
//
// Two things undo him:
//   his obelisks. At three quarters, half and a quarter of his health he raises four of them, and while
//     one stands nothing hurts him, and they heal him. When the last one falls, so does he;
//   his orb. It burns white while he gathers himself for the beam, and when he lets it off his staff to
//     swell into a nova. Hit it then, with anything, and it bursts in his face.
// Down (14 seconds), he takes five times the damage.
import { system, world } from "@minecraft/server";
import * as Necro from "./necromancer.js";
import * as C from "./titan_common.js";
import * as U from "./util.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const MINION = "zt:necromancer_minion";
/** One of his orbs: in flight, or his own, burning white. */
export const ORB = "zt:titan_orb";
export const OBELISK = "zt:soul_obelisk";
const BEAM = "zt:soul_beam";
const HAND = "zt:grave_hand";
/** The armored dead he has raised. */
const OURS = "zt_titan_dead";

const CFG = {
  maxHp: 150000,
  baseAttack: 180,
  walkSpeed: 0.3,
  turnRate: 3,
  meleeRange: 36,
  approachRange: 27,
  targetRange: 96,
  enragedAt: 0.25,
  minionCap: 8,
  minionCapEnraged: 12,
  eggBirthTicks: 240,
  naturalBirthTicks: 960,
  serumBirthTicks: 200,
  xpReward: 75000,
  /** at what share of his health he raises his obelisks; what each gives him a second; and when they fall to dust on their own */
  wards: [0.75, 0.5, 0.25],
  obeliskHeal: 25,
  obeliskLife: 2400,
  /** what it takes out of him when his orb bursts in his face, or his last obelisk goes */
  backfire: 3000,
  /** how many of the armored dead he keeps about him, and how many he raises at a time (and furious) */
  deadCap: 10,
  dead: [4, 6],
  /** how fast his beam walks over the ground after you (and furious): faster than you walk, slower than you run */
  beamWalk: [0.24, 0.31],
  beamTicks: [36, 136],
  /** how far his nova goes */
  nova: 56,
};

const ANIM = {
  NONE: 0, SWEEP: 1, VOLLEY: 2, BEAM: 3, SUMMON: 4, HANDS: 5, SLAM: 6, NOVA: 7, STUN: C.STUN, DRAIN: 9, WARD: 10, AWAKEN: C.WAKE, BLINK: 12, BIRTH: C.BIRTH,
};
// (gen_necrotitan_anims.py)
const DURATION = { 1: 62, 2: 72, 3: 160, 4: 104, 5: 100, 6: 84, 7: 160, 8: 280, 9: 124, 10: 120, 11: 120, 12: 44 };
// keep turning toward the target until this tick of each attack
const TRACK_UNTIL = { 1: 14, 2: 26, 3: 34, 4: 60, 5: 62, 6: 28, 7: 90, 8: 0, 9: 110, 10: 20, 11: 40, 12: 0 };

/** Where his orb is as each blow falls, and his open hand as he drinks: so far ahead, to his right, and up. @type {Record<string, [number, number, number]>} */
const AT = {
  volley: [47.6, 13, 49.2], beam: [47.6, 15, 36.5], tip: [14.2, 0, 71.7], nova: [30, 0, 22], slam: [20.8, 0, 0], palm: [20, 9, 41], heart: [5, 0, 31],
  raise: [7.5, 24.6, 78],
};
/** From an orb's feet to its middle. */
const MID = 2.5;

/** @param {Entity} e @param {any} s @param {[number, number, number]} at */
function spot(e, s, at) {
  return U.offsetFrom(e.location, s.yaw, ...at);
}

/** @param {any} s */
function baseDamage(s) {
  return s.props["zt:enraged"] ? CFG.baseAttack * 1.25 : CFG.baseAttack;
}

/** @param {any} s */
const furious = (s) => !!s.props["zt:enraged"];

// =============================================================================
// what he does next
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity} target @param {number} d @param {number} dy @param {number} off @param {number} hp */
function chooseAttack(e, s, target, d, dy, off, hp) {
  const tick = system.currentTick;
  const reach = d - U.bodySize(target).r;
  const ready = (/** @type {string} */ what) => tick >= (s.ready[what] ?? 0);
  const go = (/** @type {number} */ id) => {
    C.startAnim(e, s, id);
    return true;
  };
  if (!s.obelisks.length && CFG.wards.filter((w) => hp <= CFG.maxHp * w).length > s.wards) return go(ANIM.WARD);
  if (off > 45) return false;
  // (down to his last quarter, he calls back one of the other titans)
  if (furious(s) && !s.called && ready("summon")) return go(ANIM.SUMMON);
  // somebody up in the air, or on a tower: orbs, and the beam
  if (dy > 34) {
    if (!U.chance(1 / 14)) return false;
    return go(ready("beam") && U.chance(0.4) ? ANIM.BEAM : ANIM.VOLLEY);
  }
  if (reach > 66 && ready("blink") && U.chance(1 / 12)) return go(ANIM.BLINK);
  if (reach <= CFG.meleeRange) {
    // right under his robe the staff doesn't reach: he drives it into the ground, or he's gone
    if (reach < 11) return go(ready("blink") && U.chance(0.35) ? ANIM.BLINK : ANIM.SLAM);
    const r = Math.random();
    if (r < 0.3) return go(ANIM.SWEEP);
    if (r < 0.5) return go(ANIM.SLAM);
    if (r < 0.66) return go(ANIM.HANDS);
    if (r < 0.78 && ready("drain")) return go(ANIM.DRAIN);
    if (r < 0.9 && ready("nova")) return go(ANIM.NOVA);
    if (r < 0.95 && ready("summon")) return go(ANIM.SUMMON);
    return go(ANIM.SWEEP);
  }
  if (!U.chance(1 / 24)) return false;
  const r = Math.random();
  if (r < 0.32) return go(ANIM.VOLLEY);
  if (r < 0.56 && ready("beam")) return go(ANIM.BEAM);
  if (r < 0.72) return go(ANIM.HANDS);
  if (r < 0.84 && ready("summon")) return go(ANIM.SUMMON);
  if (r < 0.95 && reach < 50 && ready("nova")) return go(ANIM.NOVA);
  return go(ANIM.VOLLEY);
}

/** @param {any} s @param {string} what @param {number} ticks */
function rest(s, what, ticks) {
  s.ready[what] = system.currentTick + (furious(s) ? ticks * 0.7 : ticks);
}

/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function runAttack(e, s, target) {
  const dim = e.dimension;
  const loc = e.location;
  const base = baseDamage(s);
  switch (s.anim) {
    case ANIM.SWEEP:
      sweep(e, s, base);
      break;
    case ANIM.VOLLEY: {
      if (C.crossed(s, 6)) U.sound(dim, "zt.necrotitan.charge", loc, 4, 1.4);
      if (C.crossed(s, 28)) volley(e, s, target, base);
      break;
    }
    case ANIM.BEAM:
      beam(e, s, target, base);
      break;
    case ANIM.SUMMON:
      summon(e, s, target);
      break;
    case ANIM.HANDS: {
      if (C.crossed(s, 1)) U.sound(dim, "zt.necrotitan.laugh", loc, 4, 1);
      for (const k of furious(s) ? [2, 18, 34, 50, 66] : [2, 18, 34]) if (C.crossed(s, k)) grope(e, s, target);
      break;
    }
    case ANIM.SLAM: {
      if (C.crossed(s, 10)) U.sound(dim, "zt.necrotitan.charge", loc, 4, 1.2);
      if (C.crossed(s, 36)) slam(e, s, base);
      break;
    }
    case ANIM.NOVA:
      nova(e, s, base);
      break;
    case ANIM.STUN: {
      if (s.t > 8 && s.t < 236 && s.t % 10 === 0) U.particle(dim, "zt:orb_sparks", U.offsetFrom(loc, s.yaw, 9, U.rand(-6, 6), U.rand(18, 32)));
      if (s.t % 60 === 40) U.sound(dim, "zt.necrotitan.hurt", loc, 3, 0.8);
      if (C.crossed(s, 250)) {
        C.prop(e, s, "zt:stunned", false);
        U.sound(dim, "zt.necrotitan.roar", loc, 5, 1);
        U.particle(dim, "zt:soul_pillar", loc, { radius: 10 });
        U.tell(dim, loc, 128, "§7The light comes back into the Necromancer Titan's eyes.");
      }
      break;
    }
    case ANIM.DRAIN:
      drain(e, s, base);
      break;
    case ANIM.WARD:
      ward(e, s);
      break;
    case ANIM.AWAKEN: {
      if (C.crossed(s, 56)) {
        U.sound(dim, "zt.necrotitan.laugh", loc, 6, 0.9);
        U.particle(dim, "zt:soul_pillar", loc, { radius: 12 });
        U.quake(dim, loc, 72, 1.2, 1.5);
      }
      break;
    }
    case ANIM.BLINK:
      blink(e, s, target);
      break;
    default:
      break;
  }
}

// =============================================================================
// his staff
// =============================================================================
/** Which way the orb points as he sweeps it round: ticks -> degrees to his right. */
const SWING = [[20, 80], [22, 79], [26, 16], [30, -50], [36, -72], [38, -74]];
/** @param {number} t */
function swingAt(t) {
  for (let k = 1; k < SWING.length; k++) {
    const [t0, a0] = SWING[k - 1];
    const [t1, a1] = SWING[k];
    if (t <= t1) return a0 + ((a1 - a0) * Math.max(0, t - t0)) / (t1 - t0);
  }
  return SWING[SWING.length - 1][1];
}

/** The staff, swept right round before him, from his right to his left, and fire over the ground under it. @param {Entity} e @param {any} s @param {number} base */
function sweep(e, s, base) {
  const dim = e.dimension;
  const loc = e.location;
  if (C.crossed(s, 16)) U.sound(dim, "zt.necrotitan.sweep", loc, 5, 1);
  if (s.t < 21 || s.prevT >= 36) return;
  const from = swingAt(s.prevT);
  const to = swingAt(s.t);
  const at = U.offsetFrom(loc, s.yaw + to, 45, 0, 22);
  const along = U.scale(U.rightOf(s.yaw + to), -1);
  U.particle(dim, "zt:soul_lash", at, { dir: along });
  U.particle(dim, "zt:soul_flames", ground(dim, U.offsetFrom(loc, s.yaw + to, 34)), { radius: 4 });
  for (const v of C.victims(e, s, loc, 54)) {
    if (s.hitThisSwing.has(v.id)) continue;
    const d = U.dist2D(v.location, loc) - U.bodySize(v).r;
    const a = U.wrapDeg(U.yawTo(loc, v.location) - s.yaw);
    if (d > 50 || d < 8 || a > from + 9 || a < to - 9 || v.location.y - loc.y > 36) continue;
    s.hitThisSwing.add(v.id);
    U.hurt(v, base * 1.1, e);
    const out = U.norm(U.sub(v.location, loc));
    U.knock(v, along.x + out.x * 0.5, along.z + out.z * 0.5, 2.8, 0.6);
    U.particle(dim, "zt:soul_burst", U.centerOf(v));
  }
  if (Math.floor(s.t / 5) > Math.floor(s.prevT / 5)) burn(s, dim, U.offsetFrom(loc, s.yaw + to, U.rand(18, 40)), 3.5, 60);
}

/** The ground under a point. @param {Dimension} dim @param {Vector3} p @returns {Vector3} */
function ground(dim, p) {
  return { x: p.x, y: U.groundY(dim, p.x, p.z, p.y + 8, 40) ?? p.y, z: p.z };
}

/** The staff into the ground: a crater, and his fire running out from it in eight furrows. @param {Entity} e @param {any} s @param {number} base */
function slam(e, s, base) {
  const dim = e.dimension;
  const at = ground(dim, spot(e, s, AT.slam));
  C.groundPound(e, s, at, 15, base * 2, 3.5);
  U.particle(dim, "zt:soul_blast", { x: at.x, y: at.y + 3, z: at.z }, { radius: 12 });
  U.sound(dim, "zt.necrotitan.burst", at, 5, 0.7);
  const hits = new Set(s.hitThisSwing);
  const n = furious(s) ? 12 : 8;
  for (let k = 0; k < n; k++) {
    const f = U.forward(s.yaw + (360 / n) * k + 180 / n);
    s.furrows.push({ dim, at: { x: at.x + f.x * 6, y: at.y, z: at.z + f.z * 6 }, dir: f, t: 0, hits });
  }
}

/** Each furrow runs on over the ground. @param {Entity} e @param {any} s */
function tickFurrows(e, s) {
  for (const f of [...s.furrows]) {
    f.t++;
    if (f.t > 30) {
      s.furrows.splice(s.furrows.indexOf(f), 1);
      continue;
    }
    f.at = { x: f.at.x + f.dir.x * 1.5, y: f.at.y, z: f.at.z + f.dir.z * 1.5 };
    if (f.t % 3 === 0) {
      f.at = ground(f.dim, f.at);
      U.particle(f.dim, "zt:soul_flames", f.at, { radius: 1.6 });
    }
    if (f.t % 2) continue;
    for (const v of C.victims(e, s, f.at, 16)) {
      if (f.hits.has(v.id) || U.dist2D(v.location, f.at) > 2.4 + U.bodySize(v).r || Math.abs(v.location.y - f.at.y) > 4) continue;
      f.hits.add(v.id);
      U.hurt(v, baseDamage(s) * 0.7, e);
      U.knock(v, f.dir.x, f.dir.z, 0.8, 1.1);
    }
  }
}

// ------------------------------------------------------------------ fire on the ground
/** Leaves a patch of his fire on the ground. @param {any} s @param {Dimension} dim @param {Vector3} at @param {number} r @param {number} ticks */
function burn(s, dim, at, r, ticks) {
  s.fires.push({ dim, at: ground(dim, at), r, until: system.currentTick + ticks });
  if (s.fires.length > 16) s.fires.shift();
}

/** @param {Entity} e @param {any} s @param {number} tick */
function tickFires(e, s, tick) {
  if (tick % 10 !== 0 || !s.fires.length) return;
  s.fires = s.fires.filter((/** @type {any} */ f) => f.until > tick);
  const burnt = new Set();
  for (const f of s.fires) {
    U.particle(f.dim, "zt:soul_flames", f.at, { radius: f.r });
    for (const v of C.victims(e, s, f.at, f.r + 2)) {
      const y = v.location.y - f.at.y;
      if (burnt.has(v.id) || U.dist2D(v.location, f.at) > f.r + U.bodySize(v).r || y > 2.5 || y < -2) continue;
      burnt.add(v.id);
      U.hurt(v, 12, e);
      try {
        v.setOnFire(3, true);
      } catch {
        /* ignore */
      }
    }
  }
}

// =============================================================================
// his orbs
// =============================================================================
/** @param {Vector3} mid @param {Dimension} dim @param {number} size in tenths @param {boolean} hot @param {number} yaw */
function makeOrb(dim, mid, size, hot, yaw) {
  try {
    const o = dim.spawnEntity(ORB, { x: mid.x, y: mid.y - MID, z: mid.z });
    o.setProperty("zt:size", size);
    if (hot) {
      o.setProperty("zt:hot", true);
      o.triggerEvent("zt:kindle");
    }
    o.setRotation({ x: 0, y: yaw });
    return o;
  } catch (err) {
    C.warn("orb: " + err);
    return undefined;
  }
}

/** Three of them (or five), fanned out; they bend their way back to their prey. @param {Entity} e @param {any} s @param {Entity | undefined} target @param {number} base */
function volley(e, s, target, base) {
  const dim = e.dimension;
  const from = spot(e, s, AT.volley);
  const aim = U.isValid(target) ? U.centerOf(target) : U.offsetFrom(e.location, s.yaw, 70, 0, 2);
  const straight = U.norm(U.sub(aim, from));
  const n = furious(s) ? 5 : 3;
  for (let k = 0; k < n; k++) {
    const a = (k - (n - 1) / 2) * 24 * U.DEG;
    const dir = U.norm({
      x: straight.x * Math.cos(a) - straight.z * Math.sin(a), y: straight.y + 0.12 * Math.abs(k - (n - 1) / 2), z: straight.x * Math.sin(a) + straight.z * Math.cos(a),
    });
    const orb = makeOrb(dim, from, 9, false, s.yaw);
    if (orb) s.orbs.push({ e: orb, dim, at: { ...from }, dir, speed: furious(s) ? 1.7 : 1.4, target, t: 0, damage: base * 0.9 });
  }
  U.sound(dim, "zt.necrotitan.shoot", from, 5, 1);
  U.particle(dim, "zt:soul_blast", from, { radius: 7 });
}

/** @param {Entity} e @param {any} s */
function tickOrbs(e, s) {
  for (const o of [...s.orbs]) {
    o.t++;
    if (!U.isValid(o.e) || o.t > 120) {
      remove(o.e);
      s.orbs.splice(s.orbs.indexOf(o), 1);
      continue;
    }
    if (o.t < 50 && U.isValid(o.target) && o.target.dimension.id === o.dim.id) {
      const to = U.sub(U.centerOf(o.target), o.at);
      if (U.len(to) > 9) o.dir = U.norm(U.add(o.dir, U.scale(U.norm(to), 0.09)));
    }
    let stop;
    try {
      stop = o.dim.getBlockFromRay(o.at, o.dir, { maxDistance: o.speed + 1, includeLiquidBlocks: false, includePassableBlocks: false });
    } catch {
      stop = { gone: true };
    }
    o.at = U.add(o.at, U.scale(o.dir, o.speed));
    glide(o.e, { x: o.at.x, y: o.at.y - MID, z: o.at.z });
    const near = o.t > 3 && C.victims(e, s, o.at, 48).some((v) => {
      const b = U.bodySize(v);
      return U.dist2D(v.location, o.at) < 2.4 + b.r && o.at.y > v.location.y - 2.4 && o.at.y < v.location.y + b.h + 2.4;
    });
    if (stop || near) burst(e, s, o, 1);
  }
}

/** @param {Entity} e @param {any} s @param {any} o one of his orbs @param {number} force 0: it's only gone, and hurts nobody */
function burst(e, s, o, force) {
  s.orbs.splice(s.orbs.indexOf(o), 1);
  remove(o.e);
  U.particle(o.dim, "zt:soul_blast", o.at, { radius: 8 });
  U.sound(o.dim, "zt.necrotitan.burst", o.at, 3, U.rand(0.9, 1.1));
  if (!force) return;
  for (const v of C.victims(e, s, o.at, 24)) {
    const d = Math.max(0, U.len(U.sub(U.centerOf(v), o.at)) - U.bodySize(v).r);
    if (d > 8 && !(U.bodySize(v).h > 12 && U.dist2D(v.location, o.at) < 12)) continue;
    U.hurt(v, o.damage * (1 - Math.min(0.6, (d / 8) * 0.6)), e);
    const away = U.sub(v.location, o.at);
    U.knock(v, away.x, away.z, 1.6, 0.6);
  }
  U.quake(o.dim, o.at, 24, 1.4, 0.4);
  burn(s, o.dim, o.at, 4, 80);
}

// ------------------------------------------------------------------ the one on his staff, burning white
/** @param {Entity} e @param {any} s @param {string} kind "beam": over his staff; "nova": off it, on its own @param {Vector3} at @param {number} size */
function kindle(e, s, kind, at, size) {
  snuff(s);
  const orb = makeOrb(e.dimension, at, size, true, s.yaw);
  if (orb) s.core = { e: orb, kind, at, size, props: {} };
  U.sound(e.dimension, "zt.necrotitan.charge", at, 5, kind === "nova" ? 0.8 : 1);
  if (s.toldOrb) return;
  s.toldOrb = true;
  U.tell(e.dimension, e.location, 128, "§b§lHis orb burns white! §r§eHit it now, with an arrow or anything you have, and it bursts in his face.");
}

/** @param {any} s */
function snuff(s) {
  if (s.core) remove(s.core.e);
  s.core = undefined;
}

/** @param {any} s @param {Vector3} at @param {number} size */
function moveCore(s, at, size) {
  const c = s.core;
  if (!c || !U.isValid(c.e)) return;
  c.at = at;
  glide(c.e, { x: at.x, y: at.y - MID, z: at.z });
  const n = Math.max(1, Math.min(60, Math.round(size)));
  if (n === c.size) return;
  c.size = n;
  try {
    c.e.setProperty("zt:size", n);
  } catch {
    /* ignore */
  }
}

/** Whoever counts as one of us: a player, a Player, or what fights for one. @param {Entity | undefined} by */
function oneOfUs(by) {
  if (!by) return false;
  try {
    return by.typeId === "minecraft:player" || by.matches({ families: ["zt_player"] }) || by.matches({ families: ["undead_ally"] });
  } catch {
    return false;
  }
}

/** Somebody hit one of his orbs. @param {Entity} orb @param {Entity | undefined} by */
export function onOrbStruck(orb, by) {
  if (!oneOfUs(by)) return;
  for (const s of C.titans.values()) {
    if (s.T !== NECROMANCER_TITAN || !U.isValid(s.entity)) continue;
    const o = s.orbs.find((/** @type {any} */ x) => x.e.id === orb.id);
    if (o) {
      burst(s.entity, s, o, 0);
      return;
    }
    if (s.core?.e.id !== orb.id) continue;
    if (s.props["zt:ward"]) {
      blocked(by, s);
      return;
    }
    const at = s.core.at;
    U.particle(s.entity.dimension, "zt:soul_blast", at, { radius: 18 });
    U.particle(s.entity.dimension, "zt:soul_nova", at);
    down(s.entity, s, "§b§lHis orb bursts in his face!");
    return;
  }
}

/** The light goes out of him: down he comes, and lies open. @param {Entity} e @param {any} s @param {string} text */
function down(e, s, text) {
  const dim = e.dimension;
  const loc = e.location;
  // (and all he had going goes out with it)
  snuff(s);
  stopBeam(s);
  for (const o of [...s.orbs]) burst(e, s, o, 0);
  for (const h of s.hands) remove(h.e);
  s.hands = [];
  s.furrows = [];
  s.fires = [];
  // (what it takes out of him doesn't ask his damage rules: they've yet to hear that he's down)
  const hp = e.getComponent("minecraft:health")?.currentValue ?? CFG.maxHp;
  C.setHealth(e, hp - CFG.backfire, CFG.maxHp);
  C.startAnim(e, s, ANIM.STUN);
  C.prop(e, s, "zt:stunned", true);
  U.sound(dim, "zt.necrotitan.shatter", loc, 6, 0.8);
  U.sound(dim, "zt.necrotitan.fail", loc, 5, 0.8);
  U.sound(dim, "zt.necrotitan.hurt", loc, 5, 0.7);
  U.quake(dim, loc, 96, 2.5, 1.2);
  U.tell(dim, loc, 128, text + " §r§eThe light goes out of him: §aeverything hurts him five times as much for the next 12 seconds!");
}

// =============================================================================
// the beam
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity | undefined} target @param {number} base */
function beam(e, s, target, base) {
  const dim = e.dimension;
  const loc = e.location;
  const from = spot(e, s, AT.beam);
  if (C.crossed(s, 2)) rest(s, "beam", 560);
  if (C.crossed(s, 18)) kindle(e, s, "beam", from, 13);
  if (s.core) moveCore(s, from, 12 + 2 * Math.sin(s.t * 0.7));
  if (s.t >= 18 && s.t < CFG.beamTicks[0] && s.t % 5 === 0) U.particle(dim, "zt:soul_gather", from, { radius: 14 });
  if (C.crossed(s, 30)) {
    // it comes down short of its prey, and walks on from there
    const tl = U.isValid(target) ? target.location : U.offsetFrom(loc, s.yaw, 50);
    const d = Math.max(0.1, U.dist2D(tl, loc));
    const short = Math.max(12, d - 15);
    s.aim = ground(dim, { x: loc.x + ((tl.x - loc.x) / d) * short, y: tl.y, z: loc.z + ((tl.z - loc.z) / d) * short });
    U.particle(dim, "zt:summon_circle", { x: s.aim.x, y: s.aim.y + 0.1, z: s.aim.z }, { size: 5 });
  }
  const [begin, end] = CFG.beamTicks;
  if (C.crossed(s, begin) && s.core) {
    try {
      s.beam = { e: dim.spawnEntity(BEAM, from), hits: new Map() };
    } catch (err) {
      C.warn("beam: " + err);
    }
    U.quake(dim, loc, 64, 1.2, 0.6);
  }
  if (C.crossed(s, end)) {
    stopBeam(s);
    snuff(s);
  }
  if (!s.beam || !U.isValid(s.beam.e)) return;
  if (s.t % 20 === 16) U.sound(dim, "zt.necrotitan.beam", s.aim, 4, furious(s) ? 1.2 : 1);
  // after its prey: over the ground, or up into the air after someone who's there
  if (U.isValid(target) && target.dimension.id === dim.id) {
    const tl = target.location;
    const up = s.t % 5 === 0 || s.flying === undefined ? (s.flying = tl.y - (U.groundY(dim, tl.x, tl.z, tl.y + 1, 30) ?? tl.y - 30) > 5) : s.flying;
    const goal = up ? U.centerOf(target) : { x: tl.x, y: s.aim.y, z: tl.z };
    const line = U.sub(goal, s.aim);
    const step = Math.min(U.len(line), (furious(s) ? CFG.beamWalk[1] : CFG.beamWalk[0]) * (up ? 2 : 1));
    s.aim = U.add(s.aim, U.scale(U.norm(line), step));
    if (!up && s.t % 3 === 0) s.aim = ground(dim, s.aim);
    C.turnToward(e, s, U.yawTo(loc, s.aim), 2.5);
  }
  // whatever solid is in the way stops it
  const line = U.sub(s.aim, from);
  const dir = U.norm(line);
  let reach = U.len(line);
  try {
    const hit = dim.getBlockFromRay(from, dir, { maxDistance: Math.min(150, reach + 1), includeLiquidBlocks: false, includePassableBlocks: false });
    if (hit) reach = Math.min(reach, U.len(U.sub({ x: hit.block.x + hit.faceLocation.x, y: hit.block.y + hit.faceLocation.y, z: hit.block.z + hit.faceLocation.z }, from)));
  } catch {
    /* as far as it goes */
  }
  reach = Math.max(1, Math.min(150, reach));
  const tip = U.add(from, U.scale(dir, reach));
  const b = s.beam.e;
  glide(b, from);
  try {
    b.setRotation({ x: 0, y: U.yawTo(from, tip) });
    b.setProperty("zt:pitch", Math.max(-90, Math.min(90, -Math.asin(Math.max(-1, Math.min(1, dir.y))) / U.DEG)));
    b.setProperty("zt:reach", Math.max(1, Math.min(160, reach)));
    b.setProperty("zt:thick", Math.max(0, Math.min(40, Math.round(Math.min(1, (s.t - begin + 1) / 5, (end - s.t) / 5) * (furious(s) ? 13 : 10)))));
  } catch {
    /* ignore */
  }
  if (s.t % 4 === 0) U.particle(dim, "zt:soul_flames", tip, { radius: 3 });
  if (s.t % 10 === 0) burn(s, dim, tip, 2.6, 50);
  if (s.t % 5) return;
  const mid = U.add(from, U.scale(dir, reach / 2));
  for (const v of C.victims(e, s, mid, reach / 2 + 10)) {
    const size = U.bodySize(v);
    const c = U.centerOf(v);
    if (U.distToSegment(c, from, tip) > 1.6 + size.r && U.len(U.sub(c, tip)) > 3.6 + size.r && !(size.h > 12 && U.dist2D(v.location, tip) < size.r + 3)) continue;
    U.hurt(v, base * 0.22, e);
    U.knock(v, dir.x, dir.z, 0.35, 0.1);
  }
}

/** @param {any} s */
function stopBeam(s) {
  if (s.beam) remove(s.beam.e);
  s.beam = undefined;
}

// =============================================================================
// the nova
// =============================================================================
/** The orb comes off his staff, hangs before him and swells, drawing in every soul for a mile; and goes off. @param {Entity} e @param {any} s @param {number} base */
function nova(e, s, base) {
  const dim = e.dimension;
  if (C.crossed(s, 2)) {
    rest(s, "nova", 900);
    U.sound(dim, "zt.necrotitan.summon", e.location, 5, 0.8);
    U.tell(dim, e.location, 96, "§9§lThe Necromancer Titan lets go of his orb... §r§7Get behind something solid, or a long way off!");
  }
  if (C.crossed(s, 27)) kindle(e, s, "nova", spot(e, s, AT.tip), 13);
  if (s.t < 27 || s.prevT >= 117) return;
  if (s.core && U.isValid(s.core.e)) {
    const k = Math.min(1, (s.t - 27) / 32);
    const ease = k * k * (3 - 2 * k);
    const a = spot(e, s, AT.tip);
    const b = spot(e, s, AT.nova);
    const swell = Math.max(0, Math.min(1, (s.t - 40) / 70));
    moveCore(s, { x: a.x + (b.x - a.x) * ease, y: a.y + (b.y - a.y) * ease, z: a.z + (b.z - a.z) * ease }, 13 + 25 * swell + 1.5 * swell * Math.sin(s.t * 0.9));
    if (s.t % 7 === 0) U.particle(dim, "zt:soul_gather", s.core.at, { radius: 26 });
    if (s.t % 24 === 12) U.sound(dim, "zt.necrotitan.charge", s.core.at, 5, 0.6 + swell * 0.6);
    if (s.t % 10 === 0) U.quake(dim, s.core.at, 60, 0.3 + swell, 0.6);
  }
  if (!C.crossed(s, 116)) return;
  const at = s.core?.at;
  snuff(s);
  if (!at) return;
  U.particle(dim, "zt:soul_nova", at);
  U.particle(dim, "zt:shockwave", ground(dim, at), { radius: 44 });
  U.particle(dim, "minecraft:huge_explosion_emitter", at);
  U.sound(dim, "zt.necrotitan.nova", at, 8, 1);
  U.sound(dim, "zt.necrotitan.burst", at, 6, 0.6);
  U.quake(dim, at, 120, 4, 1.6);
  for (const v of C.victims(e, s, at, CFG.nova + 14)) {
    const c = U.centerOf(v);
    const size = U.bodySize(v);
    const d = Math.max(0, U.len(U.sub(c, at)) - size.r);
    if (d > CFG.nova) continue;
    // (a wall, a hill, a hole in the ground: nothing gets round a corner. But for something as big as he is)
    if (size.h < 12 && d > 4 && !U.clearLine(dim, at, c)) continue;
    U.hurt(v, base * (0.4 + 3.6 * (1 - d / CFG.nova)), e);
    const away = U.sub(v.location, at);
    U.knock(v, away.x, away.z, 1 + 3 * (1 - d / CFG.nova), 0.8);
  }
}

// =============================================================================
// the dead
// =============================================================================
/** The armored dead of his that still stand, round a place. @param {Dimension} dim @param {Vector3} location @param {number} [range] @returns {Entity[]} */
function deadNear(dim, location, range = 96) {
  try {
    return dim.getEntities({ tags: [OURS], location, maxDistance: range }).filter(U.isValid);
  } catch {
    return [];
  }
}

/** Circles open round him and his prey, and out they climb; and once, when he's furious, a titan. @param {Entity} e @param {any} s @param {Entity | undefined} target */
function summon(e, s, target) {
  const dim = e.dimension;
  const loc = e.location;
  if (C.crossed(s, 4)) {
    rest(s, "summon", 640);
    U.sound(dim, "zt.necrotitan.summon", loc, 6, 1);
  }
  if (C.crossed(s, 24)) {
    s.graves = [];
    if (furious(s) && !s.called) {
      const at = ground(dim, U.offsetFrom(loc, s.yaw + (U.chance(0.5) ? 55 : -55), 34));
      s.graves.push({ at, titan: U.chance(0.5) ? "zt:zombie_titan" : "zt:skeleton_titan" });
      U.particle(dim, "zt:summon_circle", U.onFloor(dim, at, 0.12), { size: 12 });
      U.particle(dim, "zt:soul_pillar", at, { radius: 9 });
    }
    const tl = U.isValid(target) ? target.location : U.offsetFrom(loc, s.yaw, 30);
    const n = Math.min(CFG.dead[furious(s) ? 1 : 0], CFG.deadCap - deadNear(dim, loc).length);
    for (let i = 0; i < n; i++) {
      const at = U.freeSpot(dim, tl, 5, 13, { span: 5, tries: 30, ok: (p) => s.graves.every((/** @type {any} */ g) => U.dist2D(g.at, p) > 2.5) });
      if (!at) continue;
      s.graves.push({ at });
      Necro.circle(dim, at, 2);
      U.particle(dim, "zt:soul_pillar", at, { radius: 1.2 });
    }
  }
  if (s.t > 26 && s.t < 62 && s.t % 9 === 0) {
    const orb = spot(e, s, AT.raise);
    for (const g of s.graves.slice(0, 5)) link(dim, orb, g.at);
  }
  if (!C.crossed(s, 62)) return;
  for (const g of s.graves) {
    if (g.titan) {
      callBack(e, s, g.titan, g.at);
      continue;
    }
    const grim = furious(s);
    const r = Math.random();
    const type = grim && r < 0.22 ? Necro.DREAD_KNIGHT : r < 0.6 ? (grim ? Necro.DREAD_ZOMBIE : Necro.ZOMBIE) : grim ? Necro.DREAD_SKELETON : Necro.SKELETON;
    Necro.rise(dim, g.at, type, grim ? U.randInt(7, 9) : U.randInt(4, 5), { tags: [OURS], summoned: true, facing: target && U.isValid(target) ? target.location : loc });
  }
  s.graves = [];
  U.quake(dim, loc, 72, 1.2, 0.8);
}

/** One of the other titans, dead and buried, gets up again: with a third of its strength, and nothing to leave behind (titan.js). @param {Entity} e @param {any} s @param {string} type @param {Vector3} at */
function callBack(e, s, type, at) {
  const dim = e.dimension;
  s.called = true;
  try {
    e.setDynamicProperty("zt:called", true);
    const t = dim.spawnEntity(type, at);
    t.addTag(C.RAISED);
    t.setRotation({ x: 0, y: s.yaw });
  } catch (err) {
    C.warn("raising a titan: " + err);
    return;
  }
  U.sound(dim, "zt.necrotitan.laugh", e.location, 6, 0.8);
  U.particle(dim, "zt:soul_blast", { x: at.x, y: at.y + 3, z: at.z }, { radius: 14 });
}

/** Souls, from one place to another. @param {Dimension} dim @param {Vector3} a @param {Vector3} b @param {string} [kind] */
function link(dim, a, b, kind = "zt:soul_link") {
  const v = U.sub(b, a);
  const l = U.len(v);
  if (l > 1) U.particle(dim, kind, a, { dir: U.scale(v, 1 / l), len: l });
}

// ------------------------------------------------------------------ hands out of the ground
/** (ticks from the mark on the ground: up it comes; its fingers close; it's gone) */
const GRASP = { up: 8, close: 30, gone: 78, reach: 5.5 };
/** Where his prey stands, or will in a moment, a hand is on its way up. @param {Entity} e @param {any} s @param {Entity | undefined} target */
function grope(e, s, target) {
  const dim = e.dimension;
  if (!U.isValid(target)) return;
  const l = target.location;
  let lead = { x: 0, y: 0, z: 0 };
  try {
    lead = target.getVelocity();
  } catch {
    /* ignore */
  }
  const ahead = s.hands.length % 2 ? 12 : 4;
  const at = ground(dim, { x: l.x + lead.x * ahead, y: l.y, z: l.z + lead.z * ahead });
  s.hands.push({ dim, at, t: 0, yaw: U.yawTo(at, e.location) + U.rand(-40, 40) });
  U.particle(dim, "zt:summon_circle", U.onFloor(dim, at, 0.1), { size: 6.5 });
  U.particle(dim, "zt:rumble", at, { radius: 5 });
  U.sound(dim, "zt.necrotitan.hand", at, 3, 0.8);
}

/** @param {Entity} e @param {any} s */
function tickHands(e, s) {
  for (const h of [...s.hands]) {
    h.t++;
    if (h.t === GRASP.up) {
      try {
        h.e = h.dim.spawnEntity(HAND, h.at);
        h.e.setRotation({ x: 0, y: h.yaw });
      } catch {
        s.hands.splice(s.hands.indexOf(h), 1);
        continue;
      }
      U.particle(h.dim, "zt:bone_dust", { x: h.at.x, y: h.at.y + 1, z: h.at.z });
      U.particle(h.dim, "zt:shockwave_dust", h.at, { radius: 5 });
      U.quake(h.dim, h.at, 24, 1, 0.4);
    }
    if (h.t === GRASP.close) {
      U.sound(h.dim, "zt.necrotitan.grasp", h.at, 3, U.rand(0.9, 1.1));
      U.particle(h.dim, "zt:soul_blast", { x: h.at.x, y: h.at.y + 4, z: h.at.z }, { radius: 5 });
      for (const v of C.victims(e, s, h.at, 18)) {
        const b = U.bodySize(v);
        const y = v.location.y - h.at.y;
        if (U.dist2D(v.location, h.at) > GRASP.reach + b.r || y > 11 || y < -b.h) continue;
        U.hurt(v, baseDamage(s) * 1.15, e);
        if (b.h > 12) continue;
        try {
          v.addEffect("slowness", 36, { amplifier: 5, showParticles: false });
          v.addEffect("wither", 60, { amplifier: 1, showParticles: true });
        } catch {
          /* ignore */
        }
      }
    }
    if (h.t >= GRASP.gone) {
      remove(h.e);
      s.hands.splice(s.hands.indexOf(h), 1);
    }
  }
}

// =============================================================================
// the harvest
// =============================================================================
/** His free hand held out, he drinks the life out of whoever he can see before him. @param {Entity} e @param {any} s @param {number} base */
function drain(e, s, base) {
  const dim = e.dimension;
  const loc = e.location;
  if (C.crossed(s, 2)) {
    rest(s, "drain", 460);
    U.sound(dim, "zt.necrotitan.laugh", loc, 5, 0.8);
  }
  if (s.t < 26 || s.t > 110 || s.t % 10 !== 6) return;
  const palm = spot(e, s, AT.palm);
  let taken = 0;
  for (const v of C.victims(e, s, loc, 60)) {
    const size = U.bodySize(v);
    const d = U.dist2D(v.location, loc) - size.r;
    if (d > 46 || Math.abs(U.wrapDeg(U.yawTo(loc, v.location) - s.yaw)) > 62) continue;
    const c = U.centerOf(v);
    if (size.h < 12 && !U.clearLine(dim, palm, c)) continue;
    link(dim, c, palm, "zt:soul_draw");
    U.hurt(v, base * 0.12, e);
    taken++;
    const to = U.sub(loc, v.location);
    if (size.h < 12) U.knock(v, to.x, to.z, 0.22, 0.05);
    if (v.typeId === "minecraft:player" && s.t < 40) U.actionbar(/** @type {Player} */ (v), "§cHe's drinking your life! §7Get out of his sight.");
  }
  if (!taken) return;
  const hp = e.getComponent("minecraft:health")?.currentValue ?? 0;
  C.setHealth(e, Math.min(CFG.maxHp, hp + 260 * Math.min(4, taken)), CFG.maxHp);
  U.sound(dim, "zt.necrotitan.drink", palm, 4, 1);
}

// =============================================================================
// his obelisks
// =============================================================================
/** Four of them, up out of the ground round him: while one stands, nothing hurts him. @param {Entity} e @param {any} s */
function ward(e, s) {
  const dim = e.dimension;
  const loc = e.location;
  if (C.crossed(s, 4)) {
    s.wards = CFG.wards.filter((w) => (e.getComponent("minecraft:health")?.currentValue ?? 0) <= CFG.maxHp * w).length;
    save(e, "zt:wards", s.wards);
    U.sound(dim, "zt.necrotitan.summon", loc, 6, 0.8);
    s.plots = [];
    for (let k = 0; k < 4; k++) s.plots.push(ground(dim, U.offsetFrom(loc, s.yaw + 45 + 90 * k + U.rand(-14, 14), U.rand(27, 36))));
  }
  if (C.crossed(s, 14)) for (const at of s.plots ?? []) {
    U.particle(dim, "zt:summon_circle", U.onFloor(dim, at, 0.1), { size: 5 });
    U.particle(dim, "zt:soul_pillar", at, { radius: 3 });
    U.particle(dim, "zt:rumble", at, { radius: 4 });
  }
  if (!C.crossed(s, 48)) return;
  for (const at of s.plots ?? []) {
    try {
      const o = dim.spawnEntity(OBELISK, at);
      o.setRotation({ x: 0, y: U.rand(-180, 180) });
      save(o, "zt:of", e.id);
      s.obelisks.push({ e: o, id: o.id, at, until: system.currentTick + CFG.obeliskLife });
    } catch (err) {
      C.warn("obelisk: " + err);
      continue;
    }
    // (not where they come up)
    for (const v of C.victims(e, s, at, 8)) {
      if (U.dist2D(v.location, at) > 4.5 || U.bodySize(v).h > 12) continue;
      U.hurt(v, 20, e);
      U.knock(v, v.location.x - at.x || 0.1, v.location.z - at.z, 1.6, 0.8);
    }
    U.particle(dim, "zt:shockwave_dust", at, { radius: 6 });
    U.sound(dim, "zt.necrotitan.obelisk", at, 4, U.rand(0.8, 1));
  }
  s.plots = undefined;
  if (!s.obelisks.length) return;
  C.prop(e, s, "zt:ward", true);
  U.sound(dim, "zt.necrotitan.ward", loc, 6, 1);
  U.quake(dim, loc, 80, 2, 1);
  U.tell(dim, loc, 128, "§b§lFour Soul Obelisks shield the Necromancer Titan! §r§eNothing hurts him while one of them stands, and they heal him: break them all, and he falls.");
}

/** @param {Entity} e @param {string} key @param {any} value */
function save(e, key, value) {
  try {
    e.setDynamicProperty(key, value);
  } catch {
    /* ignore */
  }
}

/** @param {Entity} e @param {any} s @param {number} tick */
function tickWard(e, s, tick) {
  if (!s.obelisks.length) return;
  const dim = e.dimension;
  for (const o of [...s.obelisks]) {
    const old = tick > o.until;
    if (U.isValid(o.e) && !old) {
      o.gone = undefined;
      continue;
    }
    // (one that was broken is heard of in onObeliskDied: a moment for that)
    if (!old && tick < (o.gone ??= tick) + 10) continue;
    if (old) shatter(dim, o);
    s.obelisks.splice(s.obelisks.indexOf(o), 1);
  }
  if (!s.obelisks.length) {
    // (they went on their own, or were left behind: his shield's gone, and that's all)
    C.prop(e, s, "zt:ward", false);
    U.sound(dim, "zt.necrotitan.fail", e.location, 4, 1.2);
    return;
  }
  if (tick % 10 === 0) {
    const heart = spot(e, s, AT.heart);
    const o = s.obelisks[Math.floor(tick / 10) % s.obelisks.length];
    link(dim, { x: o.at.x, y: o.at.y + 16, z: o.at.z }, heart);
  }
  if (tick % 20 === 0) {
    const hp = e.getComponent("minecraft:health")?.currentValue ?? 0;
    if (hp > 0) C.setHealth(e, Math.min(CFG.maxHp, hp + CFG.obeliskHeal * s.obelisks.length), CFG.maxHp);
  }
}

/** @param {Dimension} dim @param {any} o */
function shatter(dim, o) {
  U.particle(dim, "zt:soul_blast", { x: o.at.x, y: o.at.y + 9, z: o.at.z }, { radius: 12 });
  U.particle(dim, "zt:bone_dust", { x: o.at.x, y: o.at.y + 4, z: o.at.z });
  U.particle(dim, "zt:shockwave_dust", o.at, { radius: 7 });
  U.sound(dim, "zt.necrotitan.shatter", o.at, 5, 1);
  U.quake(dim, o.at, 48, 1.8, 0.6);
  remove(o.e);
}

/** @param {Entity} ob */
function ownerOf(ob) {
  for (const s of C.titans.values()) if (s.T === NECROMANCER_TITAN && s.obelisks.some((/** @type {any} */ o) => o.id === ob.id)) return s;
  return undefined;
}

/** An obelisk or one of his orbs was hurt. @param {Entity} what @param {Entity | undefined} by */
export function onHurt(what, by) {
  if (what.typeId === ORB) {
    onOrbStruck(what, by);
    return;
  }
  if (what.typeId !== OBELISK) return;
  try {
    const health = what.getComponent("minecraft:health");
    if (!health) return;
    const hp = Math.max(0, Math.ceil(health.currentValue));
    if (hp <= health.effectiveMax / 2 && !what.getProperty("zt:cracked")) {
      what.setProperty("zt:cracked", true);
      U.sound(what.dimension, "zt.necrotitan.obelisk", what.location, 2, 1.4);
    }
    U.particle(what.dimension, "zt:soul_burst", U.add(what.location, { x: U.rand(-1.5, 1.5), y: U.rand(1, 5), z: U.rand(-1.5, 1.5) }));
    if (by?.typeId === "minecraft:player") U.actionbar(/** @type {Player} */ (by), `§bSoul Obelisk §f${hp} §7/ ${health.effectiveMax}`);
  } catch {
    /* ignore */
  }
}

/** An obelisk was broken: his shield goes with the last of them, and he with it. @param {Entity} ob */
export function onObeliskDied(ob) {
  const s = ownerOf(ob);
  let at;
  let dim;
  try {
    at = { x: ob.location.x, y: ob.location.y, z: ob.location.z };
    dim = ob.dimension;
  } catch {
    return;
  }
  shatter(dim, { e: ob, at });
  if (!s || !U.isValid(s.entity)) return;
  s.obelisks = s.obelisks.filter((/** @type {any} */ o) => o.id !== ob.id);
  const left = s.obelisks.length;
  if (left) {
    U.tell(dim, at, 128, `§b§lAn obelisk falls! §r§7${left} still ${left > 1 ? "stand" : "stands"}.`);
    return;
  }
  C.prop(s.entity, s, "zt:ward", false);
  down(s.entity, s, "§b§lThe last obelisk falls, and his shield with it!");
}

/** @param {Entity | undefined} who @param {any} s */
function blocked(who, s) {
  if (who?.typeId !== "minecraft:player") return;
  const n = s.obelisks.length;
  U.actionbar(/** @type {Player} */ (who), `§bHis obelisks shield him! §7Break ${n > 1 ? "all §f" + n + "§7 of them" : "the last one"}.`);
  U.sound(who.dimension, "zt.necrotitan.blocked", who.location, 0.8, 1);
}

// =============================================================================
// here and there
// =============================================================================
/** Gone in a thread of light, and back out of one on the other side of his prey. @param {Entity} e @param {any} s @param {Entity | undefined} target */
function blink(e, s, target) {
  const dim = e.dimension;
  const loc = e.location;
  if (C.crossed(s, 2)) {
    rest(s, "blink", 260);
    U.sound(dim, "zt.necrotitan.vanish", loc, 6, 1);
    U.particle(dim, "zt:soul_pillar", loc, { radius: 8 });
  }
  if (!C.crossed(s, 13)) return;
  const tl = U.isValid(target) ? target.location : loc;
  const from = U.yawTo(tl, loc);
  U.particle(dim, "zt:soul_blast", { x: loc.x, y: loc.y + 20, z: loc.z }, { radius: 14 });
  for (let n = 0; n < 6; n++) {
    const at = U.offsetFrom(tl, from + 180 + U.rand(-70, 70), U.rand(28, 36));
    const y = U.groundY(dim, at.x, at.z, tl.y + 24, 60);
    if (y === undefined) continue;
    try {
      e.teleport({ x: at.x, y, z: at.z });
    } catch {
      continue;
    }
    s.groundY = y;
    s.groundTick = 2;
    s.yaw = U.yawTo(at, tl);
    U.particle(dim, "zt:soul_blast", { x: at.x, y: y + 20, z: at.z }, { radius: 14 });
    U.particle(dim, "zt:soul_pillar", { x: at.x, y, z: at.z }, { radius: 8 });
    U.sound(dim, "zt.necrotitan.vanish", { x: at.x, y, z: at.z }, 6, 1.3);
    return;
  }
}

/** He has no feet to hear: it's the cold under his robe that kills what he passes over. @param {Entity} e @param {any} s @param {number} fury */
function walkEffects(e, s, fury) {
  if (s.stepTick-- > 0) return;
  s.stepTick = fury > 1 ? 10 : 14;
  const dim = e.dimension;
  const at = U.offsetFrom(e.location, s.yaw, 3);
  U.sound(dim, "zt.necrotitan.glide", at, 2, U.rand(0.8, 1.1));
  U.particle(dim, "zt:soul_flames", at, { radius: 7 });
  for (const v of C.victims(e, s, at, 10)) {
    if (v.location.y - e.location.y > 6 || U.bodySize(v).h > 12) continue;
    U.hurt(v, baseDamage(s) * 0.2, e);
    try {
      v.addEffect("wither", 60, { amplifier: 1, showParticles: true });
    } catch {
      /* ignore */
    }
  }
  C.trample(e, s);
}

// =============================================================================
// every tick
// =============================================================================
/** @param {Entity} e @param {any} s */
function everyTick(e, s) {
  const tick = system.currentTick;
  tickOrbs(e, s);
  tickHands(e, s);
  tickFurrows(e, s);
  tickFires(e, s, tick);
  tickWard(e, s, tick);
  // (whatever made him stop, his orb doesn't burn on without him)
  if (s.core && s.anim !== ANIM.BEAM && s.anim !== ANIM.NOVA) snuff(s);
  if (s.beam && s.anim !== ANIM.BEAM) stopBeam(s);
}

/** Takes something without a mind of its own to a place, smoothly, in a tick. @param {Entity} e @param {Vector3} to */
function glide(e, to) {
  try {
    const v = U.sub(to, e.location);
    e.clearVelocity();
    e.applyImpulse(v);
  } catch {
    /* gone */
  }
}

/** @param {Entity | undefined} e */
function remove(e) {
  try {
    if (U.isValid(e)) e.remove();
  } catch {
    /* ignore */
  }
}

/** Now and then: what's nobody's any more is cleared away; an obelisk that was loaded after its titan finds him again. @param {number} tick */
function housekeeping(tick) {
  if (tick % 100 !== 0) return;
  const inUse = new Set();
  /** @type {any[]} */
  const his = [...C.titans.values()].filter((s) => s.T === NECROMANCER_TITAN);
  for (const s of his) {
    for (const o of [...s.orbs, ...s.hands, ...s.obelisks, s.core, s.beam]) if (o?.e) inUse.add(o.e.id);
  }
  for (const id of ["overworld", "nether", "the_end"]) {
    try {
      const dim = world.getDimension(id);
      for (const type of [ORB, HAND, BEAM, OBELISK]) {
        for (const o of dim.getEntities({ type })) {
          if (inUse.has(o.id)) continue;
          const s = type === OBELISK ? his.find((h) => h.entity.id === o.getDynamicProperty("zt:of")) : undefined;
          if (!s) {
            o.remove();
            continue;
          }
          s.obelisks.push({ e: o, id: o.id, at: { x: o.location.x, y: o.location.y, z: o.location.z }, until: system.currentTick + CFG.obeliskLife });
          C.prop(s.entity, s, "zt:ward", true);
        }
      }
    } catch {
      /* ignore */
    }
  }
}

// =============================================================================
// his end (corpse entity, 345 ticks): his orb goes first; he's drawn up into the
// air, and every soul he ever took tears its way out of him; and what comes down
// is cloth and bones
// =============================================================================
const LOOT = /** @type {Array<[string, number, number]>} */ ([
  ["minecraft:bone", 64, 128],
  ["minecraft:lapis_lazuli", 64, 128],
  ["minecraft:experience_bottle", 48, 64],
  ["minecraft:diamond", 32, 64],
  ["minecraft:netherite_ingot", 3, 6],
  ["minecraft:enchanted_golden_apple", 2, 4],
  ["minecraft:totem_of_undying", 1, 2],
  ["minecraft:nether_star", 1, 1],
]);

/** All he called up goes with him. @param {Dimension} dim @param {Vector3} loc */
function letGo(dim, loc) {
  for (const d of deadNear(dim, loc, 160)) Necro.crumble(d);
  try {
    for (const t of dim.getEntities({ tags: [C.RAISED], location: loc, maxDistance: 240 })) {
      const l = t.location;
      U.particle(dim, "zt:soul_blast", { x: l.x, y: l.y + 14, z: l.z }, { radius: 20 });
      U.particle(dim, "zt:shockwave_dust", l, { radius: 10 });
      U.sound(dim, "zt.titan.fall", l, 4, 0.8);
      t.remove();
    }
  } catch {
    /* ignore */
  }
}

/** @param {any} c */
function corpseTick(c) {
  const dim = c.entity.dimension;
  const { loc, yaw, t } = c;
  if (t === 1) {
    letGo(dim, loc);
    U.sound(dim, "zt.necrotitan.death", loc, 8, 0.8);
    U.quake(dim, loc, 100, 1.6, 1.5);
  }
  if (t === 8) {
    const orb = U.offsetFrom(loc, yaw, 0.3, 36, 58.7);
    U.particle(dim, "zt:soul_blast", orb, { radius: 20 });
    U.sound(dim, "zt.necrotitan.shatter", orb, 6, 0.7);
  }
  if (t === 84 || t === 150) U.sound(dim, "zt.necrotitan.roar", loc, 6, t === 84 ? 1.1 : 1.3);
  // the souls, up and away
  if (t >= 86 && t < 214) {
    const heart = U.offsetFrom(loc, yaw, 1, 0, 40);
    if (t % 6 === 0) {
      const a = Math.random() * Math.PI * 2;
      link(dim, heart, { x: heart.x + Math.cos(a) * 30, y: heart.y + U.rand(12, 44), z: heart.z + Math.sin(a) * 30 }, "zt:soul_draw");
      U.particle(dim, "zt:soul_blast", heart, { radius: 5 });
    }
    if (t % 16 === 0) {
      U.particle(dim, "zt:soul_pillar", loc, { radius: 9 });
      U.sound(dim, "zt.dungeon.rise", heart, 4, U.rand(0.5, 0.9));
      U.quake(dim, loc, 72, 1, 0.8);
      for (let i = 0; i < 4; i++) {
        try {
          dim.spawnEntity("minecraft:xp_orb", U.offsetFrom(loc, yaw, U.rand(-12, 12), U.rand(-12, 12), 12));
        } catch {
          /* ignore */
        }
      }
    }
  }
  if (t === 212) {
    U.particle(dim, "zt:soul_nova", U.offsetFrom(loc, yaw, 1, 0, 40));
    U.sound(dim, "zt.necrotitan.nova", loc, 6, 1.3);
  }
  if (t === 246) {
    U.sound(dim, "zt.titan.fall", loc, 5, 0.7);
    U.sound(dim, "zt.necrotitan.hand", loc, 5, 0.6);
    U.particle(dim, "zt:shockwave_dust", loc, { radius: 18 });
    U.particle(dim, "zt:shockwave", loc, { radius: 26 });
    for (let k = 0; k < 5; k++) U.particle(dim, "zt:bone_dust", U.offsetFrom(loc, yaw, U.rand(-8, 8), U.rand(-8, 8), 3));
    U.quake(dim, loc, 110, 3, 1.4);
  }
  if (t > 270 && t < 336 && t % 12 === 0) U.particle(dim, "zt:soul_flames", loc, { radius: 9 });
}

// =============================================================================
// the type definition titan.js runs
// =============================================================================
export const NECROMANCER_TITAN = {
  id: "zt:necromancer_titan",
  name: "Necromancer Titan",
  color: "§9",
  corpse: "zt:necromancer_titan_corpse",
  minion: MINION,
  /** (the titans' own side; and the dead of the towers, whom he raises) */
  spares: ["zt_ally", "inanimate", "dungeon"],
  might: 5,
  bulk: 4.5,
  cfg: CFG,
  duration: DURATION,
  trackUntil: TRACK_UNTIL,
  /** as fast as ever when he's furious: what gives you your chance */
  steady: new Set([ANIM.BEAM, ANIM.NOVA, ANIM.STUN, ANIM.DRAIN, ANIM.WARD, ANIM.AWAKEN, ANIM.BLINK]),
  snd: {
    step: "zt.necrotitan.glide", slam: "zt.titan.slam", roar: "zt.necrotitan.roar", fall: "zt.titan.fall",
    quake: "zt.titan.quake", ambient: "zt.necrotitan.ambient",
  },
  wakeText: "§7Nothing hurts him while his §bobelisks§7 stand; and when his §borb burns white§7, hit it.",
  enragedText: "He's faster, his orbs come five at a time, and he calls a dead titan back to its feet.",
  /** one saved in the middle of something starts again (his obelisks find him: housekeeping) @param {Entity} e @param {any} s */
  init(e, s) {
    Object.assign(s, { orbs: [], hands: [], furrows: [], fires: [], graves: [], obelisks: [], ready: {}, core: undefined, beam: undefined, wards: 0, called: false });
    try {
      s.wards = Number(e.getDynamicProperty("zt:wards") ?? 0);
      s.called = !!e.getDynamicProperty("zt:called");
    } catch {
      /* ignore */
    }
    for (const id of ["zt:ward", "zt:stunned"]) {
      s.props[id] = false;
      try {
        e.setProperty(id, false);
      } catch {
        /* ignore */
      }
    }
  },
  /** @param {Entity} e @param {any} s */
  onBirthStart(e, s) {
    s.wards = 0;
    s.called = false;
    save(e, "zt:wards", 0);
    save(e, "zt:called", false);
  },
  baseDamage,
  chooseAttack,
  runAttack,
  everyTick,
  walkEffects,
  /** @param {Player} player @param {Entity} titan @param {any} s */
  onPlayerHit(player, titan, s) {
    if (s.props["zt:ward"]) blocked(player, s);
  },
  /** @param {Player} player @param {Entity} titan @param {any} s */
  notifyBlocked(player, titan, s) {
    if (s.props["zt:ward"]) blocked(player, s);
  },
  /** @param {Player} shooter @param {Entity} titan @param {any} s */
  onPlayerShot(shooter, titan, s) {
    if (s.props["zt:ward"]) blocked(shooter, s);
  },
  /** @param {Entity} e @param {any} s @param {number} ended */
  onAttackEnd(e, s, ended) {
    if (ended === ANIM.STUN) C.prop(e, s, "zt:stunned", false);
  },
  /** how much more everything hurts him just now (his damage sensor) @param {any} s */
  soft: (s) => (s.props["zt:stunned"] ? 5 : 1),
  /** no healing while the light's out of him @param {any} s */
  canRegen(s) {
    return !s.props["zt:stunned"];
  },
  housekeeping,
  /** what he had in the air goes with him @param {Entity} corpse_ @param {any} s */
  corpseInit(corpse_, s) {
    snuff(s);
    stopBeam(s);
    for (const o of [...s.orbs, ...s.hands]) remove(o.e);
    for (const o of s.obelisks) if (U.isValid(o.e)) shatter(corpse_.dimension, o);
  },
  corpseSeq: { lootTick: 250, endTick: 345, lootAhead: 0, tick: corpseTick },
  loot() {
    return [...C.rollLoot(LOOT), [Necro.STAFF, 1]];
  },
};
