// What the villagers' hands do to the world: breaking a block, laying one, striking a beast, picking up what falls. They
// never touch what a player has put there.
import { ItemStack, system } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as D from "./bot_data.js";
import { perm } from "./doors_build.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import * as Vil from "./villager_village.js";
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("@minecraft/server").Entity} Entity */

/** What a block sounds like: "dig.stone", "use.wood"... @param {string} id */
export function material(id) {
  return /wool|carpet|bed$/.test(id) ? "cloth" : /planks|log|wood|door|chest|crafting|stem|bookshelf|barrel|ladder|fence|sign|table|oak|spruce|acacia|jungle|composter|loom|lectern|recruiting/.test(id) ? "wood"
    : /grass|dirt|podzol|mycelium|leaves|farmland|moss|fern|flower|sapling|hay|wheat|carrots|potatoes|beetroot|bush/.test(id) ? "grass" : /gravel|clay|mud$/.test(id) ? "gravel" : /^minecraft:(red_)?sand$/.test(id) ? "sand" : /snow/.test(id) ? "snow" : "stone";
}
export const mid = (/** @type {Vector3} */ p) => ({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 });
/** @param {Dimension} dim @param {"dig" | "use" | "hit" | "step"} how @param {string} id @param {Vector3} p @param {number} [volume] */
export const noise = (dim, how, id, p, volume = 0.8) => U.sound(dim, (/glass/.test(id) && how === "dig" ? "random.glass" : how + "." + material(id)), mid(p), volume, 0.85 + Math.random() * 0.2);

/** May it be broken by one of them: there, no player's, and nothing that holds things? @param {Dimension} dim @param {Vector3} p */
export function mayBreak(dim, p) {
  const id = B.idAt(dim, p);
  const i = D.blockInfo(id);
  return i.h >= 0 && i.kind !== "lava" && id !== "minecraft:bedrock" && !/chest|barrel|shulker|hopper|spawner|portal|command/.test(id) && !Vil.theirs(dim, p);
}
/** Gone, with its sound. @param {Dimension} dim @param {Vector3} p @param {number} [volume] @returns {string} what it was ("" if it's still there) */
export function gone(dim, p, volume = 0.8) {
  const id = B.idAt(dim, p);
  if (id === "minecraft:air" || !mayBreak(dim, p)) return "";
  try {
    dim.setBlockType(p, "minecraft:air");
  } catch {
    return "";
  }
  noise(dim, "dig", id, p, volume);
  return id;
}
/** Strike at a block until it gives. Yields meanwhile. @param {any} v @param {Vector3} p @param {number} [ticks] @returns {Generator<number, string>} what it was ("" if it's still there) */
export function* smash(v, p, ticks = 24) {
  const dim = v.entity.dimension;
  const id = B.idAt(dim, p);
  if (id === "minecraft:air" || !mayBreak(dim, p)) return "";
  const m = mid(p);
  for (let t = 0; t < ticks; t += 7) {
    Body.lookAt(v, m, 14, 2);
    Body.swing(v);
    noise(dim, "hit", id, p, 0.3);
    yield Math.min(7, ticks - t);
  }
  return gone(dim, p);
}
/** Lay one. True if it's there. @param {any} v @param {Vector3} p @param {{id: string, states?: Record<string, any>}} what */
export function lay(v, p, what) {
  const dim = v.entity.dimension;
  const b = B.blockAt(dim, p);
  const as = perm(what);
  if (!b || !as) return false;
  Body.lookAt(v, mid(p), 14, 2);
  Body.swing(v);
  try {
    b.setPermutation(as);
  } catch {
    return false;
  }
  noise(dim, "use", what.id, p);
  return true;
}

/** What somebody's got left of its health, 0 to 1. @param {Entity} e */
export function whole(e) {
  try {
    const h = e.getComponent("minecraft:health");
    return h ? h.currentValue / h.effectiveMax : 1;
  } catch {
    return 1;
  }
}
/** Make it better. @param {Entity} e @param {number} by */
export function heal(e, by) {
  try {
    const h = e.getComponent("minecraft:health");
    if (h && h.currentValue > 0) h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + by));
  } catch {
    /* as it is */
  }
}

/** What lies about a place that it picks up: gone from the ground. How many things that was. @param {any} v @param {Vector3} at @param {RegExp} what @param {number} [far] */
export function gather(v, at, what, far = 3) {
  let n = 0;
  try {
    for (const e of v.entity.dimension.getEntities({ type: "minecraft:item", location: at, maxDistance: far })) {
      const it = e.getComponent("minecraft:item")?.itemStack;
      if (!it || !what.test(it.typeId)) continue;
      n += it.amount;
      e.remove();
    }
  } catch {
    /* it lies there, then */
  }
  if (n) U.sound(v.entity.dimension, "random.pop", at, 0.3, 1.4);
  return n;
}
/** Toss something to somebody. @param {any} v @param {Entity} to @param {string} id @param {number} [n] */
export function toss(v, to, id, n = 1) {
  const l = v.entity.location;
  try {
    const o = to.location;
    const it = v.entity.dimension.spawnItem(new ItemStack(id, n), { x: l.x, y: l.y + 1.3, z: l.z });
    const d = Math.max(0.5, Math.hypot(o.x - l.x, o.z - l.z));
    it.clearVelocity();
    it.applyImpulse({ x: ((o.x - l.x) / d) * 0.16, y: 0.16, z: ((o.z - l.z) / d) * 0.16 });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- beasts, and where they're kept
/** @param {Dimension} dim @param {Vector3} p */
const open = (dim, p) => D.isPassable(B.idAt(dim, p)) && D.isPassable(B.idAt(dim, { x: p.x, y: p.y + 1, z: p.z }));
/** The ground a fence goes round, from some place inside it: undefined if it isn't shut in (or goes on for too long). @param {Dimension} dim @param {Vector3} at @param {number} [most] @returns {Map<string, Vector3> | undefined} */
export function fenced(dim, at, most = 130) {
  let s = B.blockPos(at);
  if (!open(dim, s)) s = { ...s, y: s.y + 1 };
  if (!open(dim, s)) return undefined;
  const cells = new Map([[s.x + "," + s.z, s]]);
  const todo = [s];
  while (todo.length) {
    const c = /** @type {Vector3} */ (todo.pop());
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = c.x + dx + "," + (c.z + dz);
      if (cells.has(k)) continue;
      // up a step if that's all there is in the way, or down
      let y = c.y;
      if (!open(dim, { x: c.x + dx, y, z: c.z + dz })) {
        if (!D.isFloor(B.idAt(dim, { x: c.x + dx, y, z: c.z + dz })) || /fence_gate|door/.test(B.idAt(dim, { x: c.x + dx, y, z: c.z + dz })) || !open(dim, { x: c.x + dx, y: y + 1, z: c.z + dz })) continue;
        y++;
      } else while (y > c.y - 3 && open(dim, { x: c.x + dx, y: y - 1, z: c.z + dz })) y--;
      const q = { x: c.x + dx, y, z: c.z + dz };
      cells.set(k, q);
      if (cells.size > most) return undefined;
      todo.push(q);
    }
  }
  return cells;
}
/** The pens of a village: fenced ground with a gate in it, and no roof. Looked for after it's been looked over. @param {any} vil @returns {Array<{gate: Vector3, cells: Map<string, Vector3>, out: Vector3, into: Vector3}>} */
export function pens(vil) {
  if (vil.pens && vil.pennedAt === vil.scanned) return vil.pens;
  if (vil.scanned < 0) return vil.pens ?? [];
  const dim = v_dim(vil);
  if (!dim) return [];
  vil.pennedAt = vil.scanned;
  vil.pens = [];
  for (const s of vil.gates.slice(0, 10)) {
    const g = Vil.at(s);
    if (Vil.theirs(dim, g) || vil.pens.some((/** @type {any} */ p) => p.cells.has(g.x + "," + g.z))) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = { x: g.x + dx, y: g.y, z: g.z + dz };
      if (!open(dim, q)) continue;
      const cells = fenced(dim, q);
      const o = { x: g.x - dx, y: g.y, z: g.z - dz };
      if (!cells || cells.size < 5 || cells.has(o.x + "," + o.z) || B.roofed(dim, q)) continue;
      vil.pens.push({ gate: g, cells, out: o, into: q });
      break;
    }
  }
  return vil.pens;
}
/** @param {any} vil */
function v_dim(vil) {
  return Vil.folkOf(vil)[0]?.entity.dimension;
}
/** Is it in one of the village's pens? @param {any} vil @param {{x: number, z: number}} p */
export const penOf = (vil, p) => pens(vil).find((/** @type {any} */ q) => q.cells.has(Math.floor(p.x) + "," + Math.floor(p.z)));

/** Somebody's beast: named, on a lead, tame, ridden, or a young one. @param {Entity} e */
export function kept(e) {
  try {
    if (e.nameTag || e.getComponent("minecraft:is_baby") || e.getComponent("minecraft:is_tamed")) return true;
    return !!(/** @type {any} */ (e.getComponent("minecraft:leashable"))?.isLeashed);
  } catch {
    return true;
  }
}
/** Which are shut in somewhere, by a fence that isn't the village's own. @type {Map<string, {at: number, is: boolean}>} */
const shut = new Map();
/** Beasts about that are nobody's: [{e, id, type, x, y, z}]. @param {any} v @param {number} far @param {(type: string) => any} want */
export function beasts(v, far, want) {
  const l = v.entity.location;
  const dim = v.entity.dimension;
  const now = system.currentTick;
  if (shut.size > 200) shut.clear();
  return Vil.about(dim, l).filter((s) => {
    if (!want(s.type) || Math.hypot(s.x - l.x, s.z - l.z) > far || Math.abs(s.y - l.y) > 12) return false;
    if (kept(s.e) || (v.vil && penOf(v.vil, s))) return false;
    let k = shut.get(s.id);
    if (!k || now - k.at > 2400) shut.set(s.id, (k = { at: now, is: !!fenced(dim, s, 90) }));
    return !k.is;
  });
}
/** Those in a pen, the grown ones. @param {any} v @param {any} pen @param {(type: string) => any} want */
export const penned = (v, pen, want) => Vil.about(v.entity.dimension, pen.gate).filter((s) => want(s.type) && pen.cells.has(Math.floor(s.x) + "," + Math.floor(s.z)) && !kept(s.e));

/** Through a gate and shut it behind. True if it's through. @param {any} v @param {any} pen @param {boolean} inward @param {(() => boolean)} [hold] wait with the gate open as long as this says so */
export function* throughGate(v, pen, inward, hold) {
  const from = inward ? pen.out : pen.into;
  const to = inward ? pen.into : pen.out;
  const cells = pen.cells;
  const isIn = cells.has(Math.floor(v.entity.location.x) + "," + Math.floor(v.entity.location.z));
  if (isIn === inward) return true;
  if (!(yield* Body.goTo(v, { ...from, r: 0.5 }, { tries: 2 }))) return false;
  Body.door(v, pen.gate, true);
  Body.swing(v);
  for (let t = 0; t < 40; t++) {
    Body.moveTo(v, { x: to.x + 0.5 + (to.x - pen.gate.x) * 0.4, y: to.y, z: to.z + 0.5 + (to.z - pen.gate.z) * 0.4 }, { speed: Body.SPEED.walk, tol: 0.2 });
    if (B.flat(v.entity.location, { x: to.x + 0.5 + (to.x - pen.gate.x) * 0.4, z: to.z + 0.5 + (to.z - pen.gate.z) * 0.4 }) < 0.35) break;
    yield 2;
  }
  Body.stop(v);
  for (let t = 0; t < 30 && hold?.(); t++) yield 4;
  for (let t = 0; t < 10 && !Body.door(v, pen.gate, false); t++) {
    if (!B.blockAt(v.entity.dimension, pen.gate)?.permutation.getState("open_bit")) break;
    yield 5;
  }
  return B.flat(v.entity.location, { x: to.x + 0.5, z: to.z + 0.5 }) < 1.6;
}
/** Put a beast on a lead, or take it off one. @param {any} v @param {Entity} e @param {boolean} on */
export function leash(v, e, on) {
  const at = e.location;
  try {
    const c = /** @type {any} */ (e.getComponent("minecraft:leashable"));
    if (on) c?.leashTo(v.entity);
    else if (c?.isLeashed) c.unleash();
    U.sound(v.entity.dimension, on ? "leashknot.place" : "leashknot.break", at, 0.8, 1);
    return true;
  } catch {
    // (it'll come along without)
    return false;
  }
}
/** Keep a beast it leads coming: called every few ticks while it walks. @param {any} v @param {Entity} e */
export function tug(v, e) {
  try {
    const l = v.entity.location;
    const o = e.location;
    const d = Math.hypot(l.x - o.x, l.z - o.z);
    if (d < 2.2 || d > 14 || !e.isOnGround) return;
    const u = e.getVelocity();
    const s = Math.min(0.2, 0.06 + d * 0.02);
    const up = e.location.y < l.y - 0.4 || stuck(e) ? 0.36 : 0;
    e.applyImpulse({ x: ((l.x - o.x) / d) * s - u.x, y: up, z: ((l.z - o.z) / d) * s - u.z });
    e.setRotation({ x: 0, y: B.yawTo(o, l) });
  } catch {
    /* it's got away */
  }
}
/** @type {Map<string, {x: number, z: number, n: number}>} */
const last = new Map();
/** Hasn't it got on since the last few times? @param {Entity} e */
function stuck(e) {
  const l = e.location;
  const s = last.get(e.id);
  if (last.size > 40) last.clear();
  const n = s && Math.hypot(s.x - l.x, s.z - l.z) < 0.05 ? s.n + 1 : 0;
  last.set(e.id, { x: l.x, z: l.z, n });
  return n > 2;
}
/** A blow with what it has in its hand. @param {any} v @param {Entity} e @param {number} damage */
export function strike(v, e, damage) {
  Body.swing(v);
  const l = v.entity.location;
  try {
    const o = e.location;
    const ok = U.hurt(e, damage, v.entity);
    if (ok) U.knock(e, o.x - l.x, o.z - l.z, 0.35, 0.28);
    return ok;
  } catch {
    return false;
  }
}
export const isMeat = (/** @type {string} */ type) => type in V.MEAT;
