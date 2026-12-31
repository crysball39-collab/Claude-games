// The Lava Totem, and what it wakes. Use it and it's thrown (dropped, it's as good); where it touches
// a lava ocean of the Nether, it sinks: the ground, the walls and the ceiling shake, the lava
// boils, and Magmatizm comes up out of it (magmatizm.js). In lava that's no ocean, or in another
// dimension, it comes back to whoever threw it. The Soul Lava Totem wakes Soul Magmatizm
// (soul_magmatizm.js) in the same way: out of a lava ocean, or a lake or an ocean of soul lava.
import { EquipmentSlot, GameMode, ItemStack, system, world } from "@minecraft/server";
import * as Magma from "./magmatizm.js";
import * as Soul from "./soul_lava.js";
import * as SoulMagmatizm from "./soul_magmatizm.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const TOTEM = "zt:lava_totem";
export const SOUL_TOTEM = "zt:soul_lava_totem";
const NETHER = "minecraft:nether";

export const CFG = {
  // how hard it's thrown, and how much of that is upward
  speed: 0.75, lift: 0.18,
  // what an ocean is: the lava's looked for at every so many blocks, this far out each way, and it has to be there at so many of those 81 places;
  // he comes up so far off at most. And what a lake of soul lava is (nether_gen.js makes them 7 blocks across at least each way from the middle, and its pools
  // less than 5)
  ocean: { step: 6, places: 36, within: 20 }, lake: { step: 3, places: 10, within: 12 },
  // where he comes up it should be this deep, with this much air over it
  deep: 4, air: 9,
  // how long the Nether shakes first (ticks), and how far off that's felt
  shaking: 110, felt: 80,
  // no second one within this of the first (blocks)
  apart: 160,
};

/**
 * What each of them is: whom it wakes, what it's called, where it belongs, what it says when that's not where it is, and what's told to all about as it sinks
 * @typedef {{ item: string, kind: import("./magmatizm.js").Kind, title: string, where: string, small: string, stirs: string }} Totem
 */
/** @type {Map<string, Totem>} */
export const TOTEMS = new Map([
  { item: TOTEM, kind: Magma.PLAIN, title: "§6§lLava Totem", where: "a lava ocean of the Nether", small: "§7This lava is too small: throw it into a lava ocean", stirs: "§6§oThe Nether trembles..." },
  { item: SOUL_TOTEM, kind: SoulMagmatizm.KIND, title: "§3§lSoul Lava Totem", where: "a lake of soul lava, or a lava ocean, of the Nether",
    small: "§7This is too small: throw it into a lake of soul lava, or a lava ocean", stirs: "§3§oThe souls of the Nether wail..." },
].map((t) => [t.item, t]));
/** Is it one of them? @param {string | undefined} id */
export const isTotem = (id) => id !== undefined && TOTEMS.has(id);

/** Totems lying about or flying: entity id -> who threw it. @typedef {{ e: Entity, kind: Totem, by: string | undefined, quiet: number }} Loose */
/** @type {Map<string, Loose>} */
const loose = new Map();
/** Oceans about to give him up: from where he'll rise, and for how long it's shaken. @type {{ dim: Dimension, totem: Totem, at: Vector3, sunk: Vector3, by: string | undefined, t: number, tries: number }[]} */
const waking = [];
/** For tests. */
export const states = () => ({ loose, waking });

/** @param {string | undefined} id @returns {Player | undefined} */
function player(id) {
  const p = id ? world.getEntity(id) : undefined;
  return U.isValid(p) && p.typeId === "minecraft:player" ? /** @type {Player} */ (p) : undefined;
}
/** @param {Totem} totem @param {Player | undefined} p @param {string} text */
const say = (totem, p, text) => p && U.actionbar(p, `${totem.title} §r§8» ${text}`);

// ---------------------------------------------------------------- thrown
/** @type {Map<string, number>} */
const usedAt = new Map();
/** @param {Player} p */
export function onUse(p) {
  // (one press can bring both the use and the start-of-use events)
  if (system.currentTick - (usedAt.get(p.id) ?? -99) < 12) return;
  usedAt.set(p.id, system.currentTick);
  const eq = p.getComponent("minecraft:equippable");
  const kind = TOTEMS.get(eq?.getEquipment(EquipmentSlot.Mainhand)?.typeId ?? "");
  if (!eq || !kind) return;
  if (p.dimension.id !== NETHER) {
    say(kind, p, `§7It only wakes in ${kind.where}`);
    return;
  }
  const dir = U.norm(p.getViewDirection());
  let e;
  try {
    e = p.dimension.spawnItem(new ItemStack(kind.item, 1), U.beforeEyes(p, 0.6, 0.1, -0.1));
    e.clearVelocity();
    e.applyImpulse({ x: dir.x * CFG.speed, y: dir.y * CFG.speed + CFG.lift, z: dir.z * CFG.speed });
  } catch {
    return;
  }
  if (p.getGameMode() !== GameMode.Creative) eq.setEquipment(EquipmentSlot.Mainhand, undefined);
  loose.set(e.id, { e, kind, by: p.id, quiet: 0 });
  U.sound(p.dimension, "mob.witch.throw", p.location, 1, 0.6);
}
/** Something's been dropped: is it one? @param {Entity} e */
export function onItem(e) {
  if (loose.has(e.id)) return;
  try {
    const kind = TOTEMS.get(e.getComponent("minecraft:item")?.itemStack.typeId ?? "");
    if (!kind) return;
    loose.set(e.id, { e, kind, by: e.dimension.getPlayers({ location: e.location, maxDistance: 8, closest: 1 })[0]?.id, quiet: 0 });
  } catch {
    /* gone already */
  }
}

/** It isn't having it: back it comes. @param {Loose} o @param {string} why @param {number} tick */
function refuse(o, why, tick) {
  const { e } = o;
  const l = e.location;
  o.quiet = tick + 40;
  let p = player(o.by);
  if (p && p.dimension.id !== e.dimension.id) p = undefined;
  U.sound(e.dimension, "zt.magma.refuse", l);
  U.particle(e.dimension, o.kind.kind.fx.surge, { x: l.x, y: l.y + 0.3, z: l.z }, { size: 0.7 });
  try {
    p ??= e.dimension.getPlayers({ location: l, maxDistance: 64, closest: 1 })[0];
    e.clearVelocity();
    if (p) e.teleport(p.getHeadLocation());
  } catch {
    /* it floats there: lava doesn't burn it */
  }
  say(o.kind, p, why);
}

// ---------------------------------------------------------------- is it an ocean?
/**
 * How much lava there is round a place, and the best spot for him to come up: deep, open to the air above, the widest open about it, and not
 * far off.
 * @param {Dimension} dim @param {Vector3} at in the lava @param {typeof CFG.ocean} [how] what's looked for @param {typeof Soul.lavaAt} [is_] and what counts
 * @returns {{ many: number, spot: Vector3 | undefined }} spot: on its surface
 */
export function survey(dim, at, how = CFG.ocean, is_ = Soul.lavaAt) {
  const x0 = Math.floor(at.x);
  const z0 = Math.floor(at.z);
  let y = Math.floor(at.y);
  if (!is_(dim, x0, y, z0)) y--;
  while (y < Math.floor(at.y) + 12 && is_(dim, x0, y + 1, z0)) y++;
  const n = 4;
  /** @type {boolean[][]} */
  const is = [];
  let many = 0;
  for (let i = -n; i <= n; i++) {
    is.push([]);
    for (let k = -n; k <= n; k++) {
      const lava = is_(dim, x0 + i * how.step, y, z0 + k * how.step);
      is[i + n].push(lava);
      if (lava) many++;
    }
  }
  let spot;
  let most = -Infinity;
  for (let i = -n; i <= n; i++) {
    for (let k = -n; k <= n; k++) {
      const x = x0 + i * how.step;
      const z = z0 + k * how.step;
      const off = Math.hypot(i, k) * how.step;
      if (!is[i + n][k + n] || off > how.within) continue;
      let wide = 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) if (is[i + n + a]?.[k + n + b]) wide++;
      let deep = 0;
      while (deep < CFG.deep && is_(dim, x, y - deep - 1, z)) deep++;
      let air = 0;
      try {
        while (air < CFG.air && dim.getBlock({ x, y: y + 1 + air, z })?.isAir) air++;
      } catch {
        /* the top of the world */
      }
      // (neither right on top of whoever threw it, nor right at the edge of what's loaded)
      const score = wide * 1.2 + deep + air * 0.9 - Math.abs(off - 9) * 0.25;
      if (score > most) {
        most = score;
        spot = { x: x + 0.5, y: y + 1, z: z + 0.5 };
      }
    }
  }
  return { many, spot };
}

/** Where he'd come up, if there's enough of it for him. @param {Totem} totem @param {Dimension} dim @param {Vector3} at @returns {Vector3 | undefined} */
function bed(totem, dim, at) {
  if (totem.item === SOUL_TOTEM) {
    const lake = survey(dim, at, CFG.lake, Soul.soulAt);
    if (lake.many >= CFG.lake.places && lake.spot) return lake.spot;
  }
  const { many, spot } = survey(dim, at);
  return many >= CFG.ocean.places ? spot : undefined;
}

/** A totem's in the lava. @param {Loose} o @param {number} tick */
function touched(o, tick) {
  const { e, kind: totem } = o;
  const { name, fx } = totem.kind;
  const dim = e.dimension;
  const l = { ...e.location };
  if (dim.id !== NETHER) return refuse(o, `§7It only wakes in ${totem.where}`, tick);
  try {
    if (world.getDifficulty() === "Peaceful") return refuse(o, `§7${name} sleeps on: it's too peaceful here`, tick);
  } catch {
    /* then it isn't */
  }
  // (one of them at a time, whichever)
  const up = Magma.near(dim, l, CFG.apart) ?? waking.find((w) => w.dim.id === dim.id && U.dist2D(w.at, l) < CFG.apart)?.totem.kind;
  if (up) return refuse(o, `§7${up.name} is awake already`, tick);
  const spot = bed(totem, dim, l);
  if (!spot) return refuse(o, totem.small, tick);
  loose.delete(e.id);
  e.remove();
  waking.push({ dim, totem, at: spot, sunk: l, by: o.by, t: 0, tries: 0 });
  U.particle(dim, fx.burst, l, { size: 3 });
  U.particle(dim, fx.surge, { x: l.x, y: spot.y, z: l.z }, { size: 1.6 });
}

// ---------------------------------------------------------------- the Nether shakes
/** Bits come off the ceiling, a wall or the ground about somebody. @param {Dimension} dim @param {Player} p @param {number} which 0, 1 or 2 @param {number} t */
function rubble(dim, p, which, t) {
  const h = p.getHeadLocation();
  let from = h;
  let dir = h;
  let hit;
  // (over an ocean there may be neither wall nor ground that way)
  for (let n = 0; n < 4 && !hit; n++) {
    from = which === 1 ? { x: h.x, y: h.y + U.rand(0, 5), z: h.z } : { x: h.x + U.rand(-9, 9), y: h.y + 0.4, z: h.z + U.rand(-9, 9) };
    dir = which === 1 ? U.forward(U.rand(0, 360)) : { x: 0, y: which === 0 ? 1 : -1, z: 0 };
    try {
      if (dim.getBlock(from)?.isAir) hit = dim.getBlockFromRay(from, dir, { maxDistance: [70, 40, 20][which], includeLiquidBlocks: false, includePassableBlocks: false });
    } catch {
      hit = undefined;
    }
  }
  if (!hit) return;
  const at = { x: hit.block.x + hit.faceLocation.x - dir.x * 0.2, y: hit.block.y + hit.faceLocation.y - dir.y * 0.2, z: hit.block.z + hit.faceLocation.z - dir.z * 0.2 };
  U.particle(dim, "zt:nether_rubble", at, { dir: U.scale(dir, which === 2 ? -2.6 : -1), wide: which === 2 ? 0.8 : 1.6 });
  if (t % 9 === 0) U.sound(dim, "zt.magma.rubble", at, 1.2, U.rand(0.8, 1.1));
}

/** @param {typeof waking[0]} w @returns {boolean} whether there's more to come */
function shake(w) {
  w.t++;
  const { dim, at, t, totem } = w;
  const { fx, tone } = totem.kind;
  const k = Math.min(1, t / CFG.shaking);
  if (t === 1) {
    U.sound(dim, "zt.magma.wake", w.sunk, 4, tone);
    U.tell(dim, at, CFG.felt, totem.stirs);
  }
  if (totem.item === SOUL_TOTEM && t % 34 === 10) U.sound(dim, "zt.soulmagma.souls", at, 4, 0.9 + k * 0.2);
  if (t % 26 === 4) U.sound(dim, "zt.magma.rumble", at, 4, (0.9 + k * 0.3) * tone);
  if (t % 5 === 0) U.quake(dim, at, CFG.felt, 0.5 + 2.2 * k, 0.4);
  if (t % 3 === 0) {
    let people = [];
    try {
      people = dim.getPlayers({ location: at, maxDistance: CFG.felt });
    } catch {
      people = [];
    }
    // (the ceiling, the walls, the ground, by turns)
    for (const p of people.slice(0, 4)) rubble(dim, p, (t / 3) % 3, t);
  }
  if (t > 30 && t % 6 === 0) U.particle(dim, fx.surge, U.offsetFrom(at, U.rand(0, 360), U.rand(0, 1 + 3 * k)), { size: 0.8 + 2.2 * k });
  if (t > 60 && t % 14 === 0) U.sound(dim, "zt.magma.rise", at, 3, (0.8 + k * 0.3) * tone);
  if (t < CFG.shaking) return true;
  if (Magma.raise(dim, at, totem.kind)) return false;
  // (nobody's near enough for the place to be there: he waits a little, and then the totem's theirs again)
  w.t = CFG.shaking - 20;
  if (++w.tries < 8) return true;
  const p = player(w.by);
  if (p) {
    try {
      p.dimension.spawnItem(new ItemStack(totem.item, 1), p.getHeadLocation());
    } catch {
      /* ignore */
    }
    say(totem, p, "§7You were too far off for him to wake");
  }
  return false;
}

// ---------------------------------------------------------------- each tick
/** Who's holding which (it's told them what it's for). @type {Map<string, string>} */
const holding = new Map();
/** @param {string} id */
export function forgetPlayer(id) {
  holding.delete(id);
  usedAt.delete(id);
}
/** @param {number} tick */
export function totemTick(tick) {
  for (const [id, o] of [...loose]) {
    if (!U.isValid(o.e)) {
      loose.delete(id);
      continue;
    }
    if (tick < o.quiet) continue;
    const l = o.e.location;
    if (Soul.lavaAt(o.e.dimension, l.x, l.y, l.z) || Soul.lavaAt(o.e.dimension, l.x, l.y - 0.3, l.z)) touched(o, tick);
  }
  for (const w of [...waking]) if (!shake(w)) waking.splice(waking.indexOf(w), 1);
  if (tick % 10 !== 3) return;
  for (const p of world.getAllPlayers()) {
    let held;
    try {
      held = TOTEMS.get(p.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId ?? "");
    } catch {
      held = undefined;
    }
    if (held && holding.get(p.id) !== held.item) say(held, p, `§eThrow it into ${held.where} §7(use)`);
    if (held) holding.set(p.id, held.item);
    else holding.delete(p.id);
  }
}
