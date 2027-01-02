// Asmodeus's brood. They come with him (asmodeus.js calls them, and says what they're there for), or out of their spawn eggs.
//
//   Trite       runs, climbs and leaps at you, and its bite withers
//   Astaroth    comes slowly, and throws three Devilstars at a time; Trites come out of it when it dies
//   Grell       floats round you a little over the ground, and spits acid
//   Grigori     goes after whoever flies: it bites, and swoops away again
//
// The first two walk as the game's mobs do (gen_asmodeus_data.py); the other two go where they're steered here.
import { system, world } from "@minecraft/server";
import { afflict, clamp, near } from "./arena_boss.js";
import { fan, throwStars } from "./devilstars.js";
import * as C from "./titan_common.js";
import * as U from "./util.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const TRITE = "zt:trite";
export const ASTAROTH = "zt:astaroth";
export const GRELL = "zt:grell";
export const GRIGORI = "zt:grigori";
/** Who came with him: they don't go away by themselves, and they go when he does. */
export const HIS = "zt_asmodeus_his";

export const CFG = {
  // (every: ticks between two throws; wind: how long one sees it coming)
  astaroth: { sight: 48, near: 5, far: 42, every: [46, 66], wind: 14, stars: 3, apart: 11, speed: 1.05, much: 10, wither: 50, trites: [2, 4] },
  grell: { sight: 44, near: 6, far: 11, high: 2.6, speed: 0.17, every: [56, 84], flight: 26, much: 8, r: 2.2, poison: 80 },
  grigori: { sight: 64, speed: 0.44, much: 6, reach: 1.5, away: 28 },
};

/**
 * What's known of one of them. foe: whom it's after; v: how it's moving; to: where to; wait: till it throws or spits again; away: how long it still swoops away
 * @typedef {{ e: Entity, type: string, foe?: Entity, v: Vector3, to: Vector3, home: Vector3, wait: number, away: number, way: number, n: number }} One
 */
/** @type {Map<string, One>} */
const known = new Map();
/** The Grells' acid on its way. @type {Array<{ dim: Dimension, a: Vector3, b: Vector3, t: number, by: Entity }>} */
const acid = [];

/** @param {Entity} e */
const alive = (e) => U.isValid(e) && (e.getComponent("minecraft:health")?.currentValue ?? 0) > 0;
/** @param {number[]} span */
const some = (span) => U.randInt(span[0], span[1]);

/** @param {Entity} e */
function watch(e) {
  const was = known.get(e.id);
  if (was) return was;
  const l = { ...e.location };
  /** @type {One} */
  const m = { e, type: e.typeId, v: { x: 0, y: 0, z: 0 }, to: l, home: l, wait: U.randInt(24, 50), away: 0, way: U.chance(0.5) ? 1 : -1, n: U.randInt(0, 9) };
  known.set(e.id, m);
  return m;
}

// =============================================================================
// whom they're after, and whom they hurt
// =============================================================================
/** @param {Entity} v */
const isPerson = (v) => v.typeId === "minecraft:player" || v.typeId === "zt:player";
/** Not their own side, nor what else prowls about; but somebody's undead allies. @param {Entity} v */
function foe(v) {
  try {
    return isPerson(v) || !v.matches({ families: ["monster"] }) || v.matches({ families: ["undead_ally"] });
  } catch {
    return false;
  }
}
/** @param {Dimension} dim @param {Vector3} at @param {number} far */
const foes = (dim, at, far) => U.livingAround(dim, at, far, { excludeFamilies: ["zt_ally", "inanimate"] }).filter(foe);
/** The nearest person; failing that a villager or a golem. @param {Entity} e @param {number} far @returns {Entity | undefined} */
function quarry(e, far) {
  const l = e.location;
  const off = (/** @type {Entity} */ v) => U.len(U.sub(v.location, l)) + (isPerson(v) ? 0 : 24);
  return foes(e.dimension, l, far).filter((v) => isPerson(v) || C.TARGET_MOBS.has(v.typeId)).sort((a, b) => off(a) - off(b))[0];
}

// =============================================================================
// Astaroth
// =============================================================================
/** @param {One} m */
function astaroth(m) {
  const { e } = m;
  const A = CFG.astaroth;
  if (--m.wait > A.wind) return;
  const dim = e.dimension;
  const from = U.offsetFrom(e.location, e.getRotation().y, 1.7, 0, 2.3);
  if (m.wait === A.wind) {
    // somebody there to throw them at?
    m.foe = quarry(e, A.sight);
    const d = m.foe ? U.len(U.sub(U.centerOf(m.foe), from)) : Infinity;
    if (!m.foe || d < A.near || d > A.far || !U.clearLine(dim, from, U.centerOf(m.foe))) {
      m.wait = A.wind + 12;
      return;
    }
    U.sound(dim, "zt.asmodeus.star", from, 1.5, 0.6);
  }
  if (m.wait > 0) {
    if (m.wait % 4 === 0) U.particle(dim, "zt:chaos_gather", from, { size: 1.4 });
    return;
  }
  m.wait = some(A.every) + A.wind;
  const v = m.foe;
  if (!v || !alive(v)) return;
  const dirs = fan(U.norm(U.sub(U.centerOf(v), from)), A.stars, A.apart);
  throwStars(dim, from, dirs, {
    speed: A.speed, far: A.far + 6, size: 0.9, r: 0.45, who: () => (U.isValid(e) ? foes(dim, e.location, A.far + 10) : []),
    strike: (w) => {
      U.hurt(w, A.much, e);
      afflict(w, "wither", A.wither, 0);
    },
  });
  U.sound(dim, "zt.asmodeus.star", from, 2, U.rand(0.9, 1.1));
}

// =============================================================================
// what floats
// =============================================================================
/** It goes there, no faster than that, and not all at once. @param {One} m @param {Vector3} to @param {number} speed */
function steer(m, to, speed) {
  const d = U.sub(to, m.e.location);
  const far = U.len(d);
  const k = far < 0.05 ? 0 : Math.min(speed, far) / far;
  const most = speed * 0.16;
  m.v = { x: near(d.x * k, m.v.x, most), y: near(d.y * k, m.v.y, most), z: near(d.z * k, m.v.z, most) };
  m.e.clearVelocity();
  m.e.applyImpulse(m.v);
}
/** It looks at somebody, or where it goes. @param {One} m @param {Entity | undefined} at */
function face(m, at) {
  const l = m.e.location;
  const to = at ? at.location : U.add(l, m.v);
  if (U.dist2D(l, to) < 0.02) return;
  const now = m.e.getRotation().y;
  m.e.setRotation({ x: 0, y: U.wrapDeg(near(U.wrapDeg(U.yawTo(l, to) - now), 0, 12) + now) });
}
/** So high over the ground there. @param {Dimension} dim @param {number} x @param {number} z @param {number} from @param {number} high */
const over = (dim, x, z, from, high) => (U.groundY(dim, x, z, from + 7, 26) ?? from) + high;

/** @param {One} m */
function grell(m) {
  const { e } = m;
  const G = CFG.grell;
  const dim = e.dimension;
  const l = e.location;
  const t = m.n++;
  if (t % 15 === 0) m.foe = quarry(e, G.sight);
  const v = m.foe && alive(m.foe) && m.foe.dimension.id === dim.id ? m.foe : undefined;
  if (t % 6 === 0) {
    // round and round them, not too near and not too far; or round where it began
    const c = v ? v.location : m.home;
    if (U.chance(0.04)) m.way = -m.way;
    const a = Math.atan2(l.z - c.z, l.x - c.x) + m.way * 0.35;
    const r = v ? clamp(U.dist2D(l, c), G.near, G.far) : 5;
    const x = c.x + Math.cos(a) * r;
    const z = c.z + Math.sin(a) * r;
    // (and not down before it's past the edge of what it's over)
    const under = U.groundY(dim, l.x, l.z, l.y + 1, 8) ?? -1e9;
    m.to = { x, y: Math.max(under + 1.6, over(dim, x, z, Math.max(c.y, Math.min(l.y, c.y + 8)), G.high + Math.sin(t / 15) * 0.5)), z };
  }
  if (t % 3 === 0) {
    // (a wall in its way: up it first)
    const d = U.dist2D(m.to, l);
    const k = d > 0.1 ? 2.2 / d : 0;
    if (U.stops(dim, { x: l.x + (m.to.x - l.x) * k, y: l.y, z: l.z + (m.to.z - l.z) * k }) || U.stops(dim, l)) m.to = { x: l.x, y: l.y + 3, z: l.z };
  }
  steer(m, m.to, v && U.dist2D(l, v.location) > G.far + 4 ? G.speed * 1.6 : G.speed);
  face(m, v);
  if (t % 14 === 0) U.particle(dim, "zt:grell_acid", { x: l.x, y: l.y + 0.3, z: l.z });
  if (--m.wait > 0 || !v) return;
  m.wait = some(G.every);
  const from = { x: l.x, y: l.y + 0.9, z: l.z };
  if (U.len(U.sub(v.location, l)) > 20 || !U.clearLine(dim, from, U.centerOf(v))) return;
  acid.push({ dim, a: from, b: { ...v.location }, t: 0, by: e });
  U.particle(dim, "zt:target_ring", U.onFloor(dim, v.location, 0.1), { radius: G.r });
  U.sound(dim, "zt.grell.spit", from, 1.5, U.rand(0.9, 1.1));
}
/** What a Grell has spat flies on a bow, and splashes. */
function tickAcid() {
  const G = CFG.grell;
  for (const g of [...acid]) {
    const u = Math.min(1, ++g.t / G.flight);
    const at = { x: g.a.x + (g.b.x - g.a.x) * u, y: g.a.y + (g.b.y - g.a.y) * u + 9 * u * (1 - u), z: g.a.z + (g.b.z - g.a.z) * u };
    U.particle(g.dim, "zt:grell_acid", at);
    if (u < 1 && (u < 0.3 || !U.stops(g.dim, at))) continue;
    acid.splice(acid.indexOf(g), 1);
    U.particle(g.dim, "zt:blight_splash", { x: at.x, y: at.y + 0.2, z: at.z }, { radius: G.r });
    U.sound(g.dim, "zt.grell.splash", at, 1.2, U.rand(0.9, 1.1));
    for (const v of foes(g.dim, at, G.r + 3)) {
      const { r, h } = U.bodySize(v);
      if (U.dist2D(v.location, at) > G.r + r || v.location.y > at.y + 1.6 || v.location.y + h < at.y - 1) continue;
      U.hurt(v, G.much, U.isValid(g.by) ? g.by : undefined);
      afflict(v, "poison", G.poison, 0);
    }
  }
}

/** @param {One} m */
function grigori(m) {
  const { e } = m;
  const K = CFG.grigori;
  const dim = e.dimension;
  const l = e.location;
  const t = m.n++;
  if (t % 10 === 0) m.foe = quarry(e, K.sight);
  const v = m.foe && alive(m.foe) && m.foe.dimension.id === dim.id ? m.foe : undefined;
  if (m.away > 0) m.away--;
  else if (v) m.to = U.centerOf(v);
  else if (t % 20 === 0) {
    const a = t / 30;
    m.to = { x: m.home.x + Math.cos(a) * 6, y: m.home.y + 4 + Math.sin(t / 25), z: m.home.z + Math.sin(a) * 6 };
  }
  steer(m, m.to, K.speed * (v ? 1 : 0.4));
  face(m, m.away ? undefined : v);
  if (!v || m.away || U.len(U.sub(U.centerOf(v), l)) > K.reach + U.bodySize(v).r) return;
  U.hurt(v, K.much, e);
  U.sound(dim, "zt.grigori.bite", l, 1, U.rand(0.9, 1.1));
  // and off it goes, past them and up
  m.away = K.away;
  const d = U.norm(m.v);
  m.to = { x: l.x + d.x * 7 + U.rand(-3, 3), y: l.y + U.rand(3, 6), z: l.z + d.z * 7 + U.rand(-3, 3) };
}

// =============================================================================
// how they come and go
// =============================================================================
/** One more of them. @param {Dimension} dim @param {string} type @param {Vector3} at @param {boolean} [his] it came with him @returns {Entity | undefined} */
export function bring(dim, type, at, his = true) {
  try {
    const e = his ? dim.spawnEntity(type, at, { spawnEvent: "zt:his" }) : dim.spawnEntity(type, at);
    if (his) e.addTag(HIS);
    watch(e);
    return e;
  } catch {
    // (nobody's there to see it)
    return undefined;
  }
}
/** How many of a kind there are about a place. @param {Dimension} dim @param {string} type @param {Vector3} location */
export function count(dim, type, location) {
  try {
    return dim.getEntities({ type, location, maxDistance: 90 }).length;
  } catch {
    return 0;
  }
}
/** Those that came with him go when he does. @param {Dimension} dim @param {Vector3} location */
export function dismiss(dim, location) {
  for (const e of dim.getEntities({ tags: [HIS], location, maxDistance: 160 })) {
    try {
      const l = e.location;
      U.particle(dim, "zt:hell_blast", { x: l.x, y: l.y + 1, z: l.z }, { radius: 1.6 });
      e.remove();
    } catch {
      /* gone already */
    }
  }
}
/** Trites out of what's left of an Astaroth. @param {Entity} dead */
export function onDied(dead) {
  known.delete(dead.id);
  if (dead.typeId !== ASTAROTH) return;
  const dim = dead.dimension;
  const l = { ...dead.location };
  const his = dead.hasTag(HIS);
  U.particle(dim, "zt:hell_blast", { x: l.x, y: l.y + 1.6, z: l.z }, { radius: 3 });
  for (let n = some(CFG.astaroth.trites); n > 0; n--) {
    const t = bring(dim, TRITE, { x: l.x + U.rand(-0.8, 0.8), y: l.y + 0.8, z: l.z + U.rand(-0.8, 0.8) }, his);
    if (t) U.knock(t, U.rand(-1, 1), U.rand(-1, 1), 0.5, 0.45);
  }
}
/** What floats is thrown back by what hits it. @param {Entity} e @param {Entity | undefined} by */
export function onHurt(e, by) {
  const m = known.get(e.id);
  if (!m || (m.type !== GRELL && m.type !== GRIGORI) || !by || !U.isValid(by)) return;
  const away = U.norm(U.sub(e.location, by.location));
  m.v = U.add(m.v, { x: away.x * 0.4, y: 0.1, z: away.z * 0.4 });
  if (foe(by)) m.foe = by;
}

const RUN = /** @type {Record<string, (m: One) => void>} */ ({ [ASTAROTH]: astaroth, [GRELL]: grell, [GRIGORI]: grigori });
/** @param {number} tick */
export function broodTick(tick) {
  if (tick % 20 === 7) {
    for (const id of ["overworld", "nether", "the_end"]) {
      for (const e of world.getDimension(id).getEntities({ families: ["asmodeus_brood"] })) if (e.typeId !== TRITE && alive(e)) watch(e);
    }
  }
  for (const [id, m] of known) {
    if (!alive(m.e)) {
      known.delete(id);
      continue;
    }
    try {
      RUN[m.type]?.(m);
    } catch (err) {
      // (its chunk's just gone)
      known.delete(id);
      U.trouble(m.type, err);
    }
  }
  tickAcid();
}
/** (for tests) */
export const states = { known, acid, now: () => system.currentTick };
