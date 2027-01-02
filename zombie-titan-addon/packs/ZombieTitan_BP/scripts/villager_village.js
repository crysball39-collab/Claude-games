// A village as its people know it: where its beds and tables are, its paths, fields and gates, what it has in store,
// what's been built, who lives there, and what's happened (the chronicle). It's found round a bell, or round beds that
// somebody sleeps in; it's looked over again every few minutes, a piece a tick; and it's kept with the world.
import { BlockTypes, BlockVolume, system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as D from "./bot_data.js";
import { hostile } from "./bot_senses.js";
import { playerPlaced, placedKey } from "./bot_skills.js";
import * as V from "./villager_data.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {[number, number, number]} Spot */
/**
 * @typedef {{id: string, name: string, dim: string, x: number, y: number, z: number, r: number, biome: number, day: number,
 *   beds: Spot[], sites: [number, number, number, number][], bells: Spot[], doors: Spot[], gates: Spot[],
 *   store: Record<string, number>, log: [number, string][], houses: any[], wall?: any, mine?: any, work?: any, golems?: number, lastNew?: number, lastChild?: number, [k: string]: any}} Village
 */

// ---------------------------------------------------------------- who there is
/** Everybody with a mind of their own, by entity id. @type {Map<string, any>} */
export const people = new Map();
/** Is it there, and whole? @param {any} v */
export const here = (v) => {
  try {
    return !!v && !v.gone && v.entity.isValid;
  } catch {
    return false;
  }
};

/** What time it is, in ticks since the world began: a day's 24000. */
export const clock = () => world.getDay() * 24000 + world.getTimeOfDay();
/** How light it is for people who go by the sun: "night" from dusk till dawn. */
export const night = (time = world.getTimeOfDay()) => time > 12700 && time < 23400;
/** Is it raining (the game tells when that changes)? */
export const weather = { rain: false, storm: false };
/** @param {string} kind "Clear", "Rain" or "Thunder" */
export function onWeather(kind) {
  weather.rain = kind !== "Clear";
  weather.storm = kind === "Thunder";
}

// ---------------------------------------------------------------- what's about, for everybody near it at once
const CELL = 24;
/** @type {Map<string, {at: number, list: any[]}>} */
const cells = new Map();
/** What kind of thing each entity is, by id (it doesn't change, and asking takes time). @type {Map<string, string>} */
const kinds = new Map();
const IGNORED = ["minecraft:item", "minecraft:xp_orb", "minecraft:arrow", "minecraft:snowball", "minecraft:egg", "minecraft:thrown_trident", "minecraft:armor_stand", "minecraft:fishing_hook"];
/**
 * Whoever's within forty blocks or so of a place, as they were at most half a second ago: [{e, id, type, x, y, z}].
 * @param {Dimension} dim @param {Vector3} at
 */
export function about(dim, at) {
  const now = system.currentTick;
  const cx = Math.floor(at.x / CELL);
  const cz = Math.floor(at.z / CELL);
  const key = dim.id + cx + "," + cz;
  const old = cells.get(key);
  if (old && now - old.at < 11) return old.list;
  /** @type {any[]} */
  const list = [];
  try {
    for (const e of dim.getEntities({ location: { x: (cx + 0.5) * CELL, y: at.y, z: (cz + 0.5) * CELL }, maxDistance: 41, excludeTypes: IGNORED })) {
      const id = e.id;
      let type = kinds.get(id);
      if (!type) kinds.set(id, (type = e.typeId));
      const l = e.location;
      list.push({ e, id, type, x: l.x, y: l.y, z: l.z });
    }
  } catch {
    /* nothing to be seen, then */
  }
  cells.set(key, { at: now, list });
  return list;
}
/** (now and then: what's long gone is forgotten) @param {number} now */
function sweep(now) {
  for (const [k, c] of cells) if (now - c.at > 200) cells.delete(k);
  if (kinds.size > 3000) kinds.clear();
}
/** @type {Map<string, boolean>} */
const foes = new Map();
/** Is it something they're afraid of? @param {any} s one of about()'s */
export function monster(s) {
  let f = foes.get(s.type);
  if (f === undefined) {
    f = s.type !== V.TYPE && s.type !== V.GOLEM && s.type !== "minecraft:player" && s.type !== "zt:player" && (hostile(s.e) || /pillager|vindicator|evoc|ravager|vex|illusioner/.test(s.type));
    foes.set(s.type, f);
  }
  return f;
}

// ---------------------------------------------------------------- the villages
/** @type {Village[]} */
export const villages = [];
const KEY = "zt:village_";
const KEPT = ["id", "name", "dim", "x", "y", "z", "r", "biome", "day", "beds", "sites", "bells", "doors", "gates", "store", "log", "houses", "wall", "mine", "work", "lastNew", "lastChild", "homes", "desks", "lamps", "trunks"];
/** What a village starts with in its store: enough to begin with. */
const STORE = { wood: 60, stone: 60, iron: 14, food: 30, arrows: 24, wool: 6, glass: 8, leather: 2, meat: 4, fish: 2, coal: 8, emerald: 2, gold: 0, tools: 2 };

/** The villages that are known of, as the world was left. */
export function load() {
  villages.length = 0;
  for (let n = 0; n < 24; n++) {
    try {
      const raw = world.getDynamicProperty(KEY + n);
      if (!raw) continue;
      const vil = JSON.parse(String(raw));
      villages.push(fresh(vil));
    } catch {
      /* forgotten, then */
    }
  }
}
/** What's only known while the world's open. @param {any} vil @returns {Village} */
function fresh(vil) {
  vil.store = { ...STORE, ...vil.store };
  vil.log ??= [];
  vil.houses ??= [];
  for (const k of ["beds", "sites", "bells", "doors", "gates"]) vil[k] ??= [];
  return Object.assign(vil, { paths: [], fields: [], weeds: [], gaps: [], scanned: -1, folk: [], folkAt: -99, claims: new Map(), dirty: false });
}
/** @param {Village} vil */
export function save(vil) {
  vil.dirty = false;
  const out = Object.fromEntries(KEPT.filter((k) => vil[k] !== undefined).map((k) => [k, vil[k]]));
  out.log = vil.log.slice(-40);
  let raw = JSON.stringify(out);
  while (raw.length > 31000 && out.log.length) {
    out.log = out.log.slice(Math.ceil(out.log.length / 2));
    raw = JSON.stringify(out);
  }
  try {
    world.setDynamicProperty(KEY + vil.id, raw.length > 32000 ? undefined : raw);
  } catch {
    /* next time */
  }
}
/** Something's changed that's worth keeping. @param {Village} vil */
export const changed = (vil) => void (vil.dirty = true);
/** Write it in the chronicle. @param {Village} vil @param {string} text */
export function chronicle(vil, text) {
  vil.log.push([world.getDay(), text]);
  if (vil.log.length > 60) vil.log.shift();
  changed(vil);
}

/** @param {{x: number, z: number}} a @param {{x: number, z: number}} b */
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const at = (/** @type {number[]} */ s) => ({ x: s[0], y: s[1], z: s[2] });
/** The village a place belongs to (the nearest whose bounds it's in, or nearly). @param {string} dimId @param {Vector3} p @param {number} [margin] */
export function villageAt(dimId, p, margin = 20) {
  let best;
  let d = Infinity;
  for (const vil of villages) {
    if (vil.dim !== dimId) continue;
    const f = flat(vil, p);
    if (f < vil.r + margin && f < d && Math.abs(p.y - vil.y) < 48) {
      best = vil;
      d = f;
    }
  }
  return best;
}
/** Its people, those who are there. @param {Village} vil */
export function folkOf(vil) {
  const now = system.currentTick;
  if (now - vil.folkAt > 15) {
    vil.folk = [...people.values()].filter((v) => v.vil === vil && here(v));
    vil.folkAt = now;
  }
  return vil.folk;
}
/** How many of its people do some job. @param {Village} vil @param {number} job */
export const countOf = (vil, job) => folkOf(vil).reduce((n, v) => n + (v.job === job ? 1 : 0), 0);

// ---------------------------------------------------------------- whose is what
/** Nobody else takes it meanwhile: a table, a bed, a tree, an animal. True if it's theirs now. @param {Village | undefined} vil @param {string} what @param {any} v @param {number} [ticks] */
export function claim(vil, what, v, ticks = 600) {
  if (!vil) return true;
  const c = vil.claims.get(what);
  if (c && c.v !== v && c.until > system.currentTick && here(c.v)) return false;
  vil.claims.set(what, { v, until: system.currentTick + ticks });
  return true;
}
/** @param {Village | undefined} vil @param {string} what @param {any} v */
export function taken(vil, what, v) {
  const c = vil?.claims.get(what);
  return !!c && c.v !== v && c.until > system.currentTick && here(c.v);
}
/** @param {Village | undefined} vil @param {string} what */
export const release = (vil, what) => void vil?.claims.delete(what);

/** Take something out of the store. True if there was enough. @param {Village | undefined} vil @param {string} what @param {number} [n] */
export function take(vil, what, n = 1) {
  if (!vil) return true;
  if ((vil.store[what] ?? 0) < n) return false;
  vil.store[what] -= n;
  changed(vil);
  return true;
}
/** @param {Village | undefined} vil @param {string} what @param {number} [n] */
export function put(vil, what, n = 1) {
  if (!vil) return;
  vil.store[what] = Math.min(999, Math.round(((vil.store[what] ?? 0) + n) * 10) / 10);
  changed(vil);
}

// ---------------------------------------------------------------- finding one, and looking it over
/** The names of blocks this version has (asking for another stops the search). @type {Map<string, boolean>} */
const known = new Map();
const real = (ids) => ids.filter((id) => {
  if (!known.has(id)) known.set(id, !!BlockTypes.get(id));
  return known.get(id);
});
/**
 * Blocks of some kinds in a box, where the world's loaded. At most 32 blocks a side.
 * @param {Dimension} dim @param {Vector3} a @param {Vector3} b @param {string[]} types @returns {Vector3[]}
 */
export function find(dim, a, b, types) {
  const ids = real(types);
  if (!ids.length) return [];
  const lo = Math.max(dim.heightRange.min, Math.min(a.y, b.y));
  const hi = Math.min(dim.heightRange.max - 1, Math.max(a.y, b.y));
  if (hi < lo) return [];
  const out = [];
  try {
    for (const p of dim.getBlocks(new BlockVolume({ x: a.x, y: lo, z: a.z }, { x: b.x, y: hi, z: b.z }), { includeTypes: ids }, true).getBlockLocationIterator()) out.push({ x: p.x, y: p.y, z: p.z });
  } catch {
    /* not there */
  }
  return out;
}
const LOOKS = ["minecraft:bed", "minecraft:bell", ...V.SITES, "minecraft:wooden_door", "minecraft:fence_gate", ..."spruce birch jungle acacia dark_oak mangrove cherry pale_oak bamboo".split(" ").flatMap((w) => [`minecraft:${w}_door`, `minecraft:${w}_fence_gate`])];

/** Look for a village round somebody who has none: a bell, or beds and a neighbour. @param {any} v @returns {Generator<undefined, Village | undefined>} */
export function* seek(v) {
  const dim = v.entity.dimension;
  const l = B.blockPos(v.entity.location);
  const near = villageAt(dim.id, l);
  if (near) return near;
  if (dim.id !== "minecraft:overworld") return undefined;
  /** @type {Vector3[]} */
  let bells = [];
  /** @type {Vector3[]} */
  let beds = [];
  for (let x = -48; x < 48; x += 32) for (let z = -48; z < 48; z += 32) {
    const a = { x: l.x + x, y: l.y - 16, z: l.z + z };
    const b = { x: a.x + 31, y: l.y + 24, z: a.z + 31 };
    bells = bells.concat(find(dim, a, b, ["minecraft:bell"]));
    yield;
    beds = beds.concat(find(dim, a, b, ["minecraft:bed"]));
    yield;
  }
  const again = villageAt(dim.id, l);
  if (again) return again;
  const others = [...people.values()].filter((w) => w !== v && here(w) && w.entity.dimension.id === dim.id && flat(w.entity.location, l) < 48).length;
  const close = (/** @type {Vector3} */ a, /** @type {Vector3} */ b) => B.dist(a, l) - B.dist(b, l);
  const bell = bells.sort(close)[0];
  if (!bell && (beds.length < 2 || !others)) return undefined;
  const mid = bell ?? beds.sort(close)[0];
  return found(dim, mid, v.biome ?? 0);
}
/** A village there from now on. @param {Dimension} dim @param {Vector3} p @param {number} biome @returns {Village | undefined} */
export function found(dim, p, biome) {
  let n = 0;
  while (villages.some((w) => w.id === String(n))) n++;
  if (n >= 24) {
    // (more than it can keep: the one nobody's been in for longest is forgotten)
    const old = villages.filter((w) => !folkOf(w).length).sort((a, b) => a.day - b.day)[0];
    if (!old) return undefined;
    villages.splice(villages.indexOf(old), 1);
    n = Number(old.id);
  }
  const names = new Set(villages.map((w) => w.name));
  let name = "";
  for (let k = 0; k < 20 && (!name || names.has(name)); k++) name = V.villageName(biome, (m) => Math.floor(Math.random() * m));
  const vil = fresh({ id: String(n), name, dim: dim.id, x: p.x, y: p.y, z: p.z, r: 40, biome, day: world.getDay() });
  villages.push(vil);
  changed(vil);
  return vil;
}

/** Look a village over, a piece a tick: what's there, and what isn't any more. @param {Village} vil @returns {Generator<undefined, void>} */
function* survey(vil) {
  const dim = world.getDimension(vil.dim);
  const path = V.PALETTES[vil.biome]?.path ?? "minecraft:grass_path";
  const r = Math.min(80, vil.r + 8);
  const out = { beds: [], sites: [], bells: [], doors: [], gates: [], paths: [], fields: [], weeds: [] };
  const x0 = Math.floor((vil.x - r) / 16) * 16;
  const z0 = Math.floor((vil.z - r) / 16) * 16;
  /** @type {Set<string>} */
  const blind = new Set();
  const chunk = (/** @type {number[]} */ s) => (s[0] >> 4) + "," + (s[2] >> 4);
  for (let x = x0; x <= vil.x + r; x += 16) {
    for (let z = z0; z <= vil.z + r; z += 16) {
      if (!B.blockAt(dim, { x: x + 8, y: vil.y, z: z + 8 })) {
        blind.add((x >> 4) + "," + (z >> 4));
        continue;
      }
      const a = { x, y: vil.y - 16, z };
      const b = { x: x + 15, y: vil.y + 26, z: z + 15 };
      for (const p of find(dim, a, b, LOOKS)) {
        const bl = B.blockAt(dim, p);
        if (!bl) continue;
        const id = bl.typeId;
        const s = /** @type {Spot} */ ([p.x, p.y, p.z]);
        if (id === "minecraft:bed") {
          if (!bl.permutation.getState("head_piece_bit")) out.beds.push(s);
        } else if (id === "minecraft:bell") out.bells.push(s);
        else if (/_door$/.test(id)) {
          if (!bl.permutation.getState("upper_block_bit")) out.doors.push(s);
        } else if (/fence_gate$/.test(id)) out.gates.push(s);
        else {
          const job = V.SITE_OF.get(id);
          if (job !== undefined) out.sites.push([...s, job]);
        }
      }
      yield;
      for (const p of find(dim, a, b, [path])) if (path === "minecraft:grass_path" || D.isPassable(B.idAt(dim, { ...p, y: p.y + 1 }))) out.paths.push([p.x, p.y, p.z]);
      yield;
      for (const p of find(dim, a, b, ["minecraft:farmland"])) out.fields.push([p.x, p.y, p.z]);
      yield;
      for (const p of find(dim, a, b, [...V.WEEDS])) out.weeds.push([p.x, p.y, p.z]);
      yield;
    }
  }
  for (const k of ["beds", "sites", "bells", "doors", "gates", "paths", "fields", "weeds"]) {
    const seen = out[k];
    // (what it couldn't see into is as it was)
    vil[k] = blind.size ? seen.concat(vil[k].filter((s) => blind.has(chunk(s)))) : seen;
  }
  // how far it reaches: its beds and tables, and a bit over
  let far = 24;
  for (const s of [...vil.beds, ...vil.sites, ...vil.bells]) if (flat(at(s), vil) < 72) far = Math.max(far, flat(at(s), vil));
  vil.r = Math.round(Math.min(72, far + 14));
  // gaps in the paths: ground with the path on two sides of it that are across from each other
  const lanes = new Set(vil.paths.map((p) => p.join()));
  vil.gaps = [];
  let n = 0;
  for (const [x, y, z] of vil.paths) {
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const g = [x + dx, y, z + dz];
      if (lanes.has(g.join()) || !lanes.has([x + 2 * dx, y, z + 2 * dz].join())) continue;
      if (/^minecraft:(grass_block|dirt|coarse_dirt|sand)$/.test(B.idAt(dim, at(g))) && D.isPassable(B.idAt(dim, { x: g[0], y: y + 1, z: g[2] }))) vil.gaps.push(/** @type {Spot} */ (g));
      if (++n % 60 === 0) yield;
    }
  }
  vil.scanned = system.currentTick;
  changed(vil);
}

/** @type {{vil: Village, gen: Generator<undefined, void>} | undefined} */
let looking;
/** Somebody's to look for a village @type {any[]} */
const asking = [];
/** @type {{v: any, gen: Generator<undefined, Village | undefined>} | undefined} */
let asked;
/** Find out which village somebody's of (it takes a moment). @param {any} v */
export function ask(v) {
  if (v.asks || v.vil) return;
  v.asks = true;
  asking.push(v);
}
/** Have a village looked over again soon. @param {Village} vil */
export const stale = (vil) => void (vil.scanned = -1);

/** @param {number} now */
export function tick(now) {
  if (now % 200 === 0) sweep(now);
  if (now % 100 === 50) for (const vil of villages) if (vil.dirty) save(vil);
  // who's of which village
  if (!asked && asking.length) {
    const v = asking.shift();
    if (here(v)) asked = { v, gen: seek(v) };
  }
  if (asked) {
    let r;
    try {
      r = here(asked.v) ? asked.gen.next() : { done: true, value: undefined };
    } catch {
      r = { done: true, value: undefined };
    }
    if (r.done) {
      const v = asked.v;
      asked = undefined;
      v.asks = false;
      v.askedAt = now;
      if (r.value) join(v, r.value);
    }
  }
  // looked over: at once when it's new, every four minutes or so after
  if (!looking && now % 5 === 0) {
    const due = villages.filter((vil) => (vil.scanned < 0 || now - vil.scanned > 4800) && folkOf(vil).some((v) => v.awake)).sort((a, b) => a.scanned - b.scanned)[0];
    if (due) looking = { vil: due, gen: survey(due) };
  }
  if (looking) {
    try {
      if (looking.gen.next().done) looking = undefined;
    } catch {
      looking.vil.scanned = now - 4000;
      looking = undefined;
    }
  }
}
/** @param {any} v @param {Village} vil */
export function join(v, vil) {
  v.vil = vil;
  v.mind.vil = vil.id;
  v.mindful = true;
  vil.folkAt = -99;
}

// ---------------------------------------------------------------- alarms
/**
 * Something's loose in the village: everybody who hears of it does as they do.
 * @param {Village} vil @param {Vector3} p @param {string} what the kind of thing @param {any} [by] who cried it
 */
export function alarm(vil, p, what, by) {
  const now = system.currentTick;
  const old = vil.alarm;
  const on = old && old.until > now;
  // (how many of them there are, as far as whoever's crying can see)
  const n = (by?.sees ?? []).filter((/** @type {any} */ s) => s.kind === "monster" && B.dist(s, p) < 16).length;
  vil.alarm = { at: { x: p.x, y: p.y, z: p.z }, what, since: on ? old.since : now, until: now + 400, by, n: Math.max(1, n, on && flat(old.at, p) < 20 ? old.n ?? 1 : 1) };
}
/** Is there an alarm on? @param {Village | undefined} vil */
export const alarmed = (vil) => (vil?.alarm && vil.alarm.until > system.currentTick ? vil.alarm : undefined);

// ---------------------------------------------------------------- what may be touched
/** Did somebody who isn't one of them put it there? @param {Dimension} dim @param {Vector3} p */
export const theirs = (dim, p) => playerPlaced.has(placedKey(dim, p));
/** Where the village's middle is. @param {Village} vil */
export const middle = (vil) => (vil.bells.length ? at([...vil.bells].sort((a, b) => flat(at(a), vil) - flat(at(b), vil))[0]) : { x: vil.x, y: vil.y, z: vil.z });
/** Pick one of a list, the nearer ones more likely. @template T @param {T[]} list @param {(t: T) => number} far @param {number} [among] @returns {T | undefined} */
export function nearish(list, far, among = 6) {
  if (!list.length) return undefined;
  const near = list.map((t) => /** @type {[number, T]} */ ([far(t), t])).sort((a, b) => a[0] - b[0]);
  return near[Math.floor(Math.random() * Math.min(among, near.length))][1];
}
