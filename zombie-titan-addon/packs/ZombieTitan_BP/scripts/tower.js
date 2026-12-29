// The Dungeon Tower, once it stands (tools/gen_tower.py builds it, the world generator places it,
// and /locate structure zt:dungeon_tower finds one). Five floors, one over the other, and in the
// middle of each a rune that says which floor it is and how its fight stands:
//   waiting   it wakes when someone comes in, if the floor below is won (in Peaceful it sleeps on);
//   fighting  armored undead climb out of blue circles, wave after wave, and each floor's are
//             better armored than the last: leather, chain, iron, diamond. On the fifth the
//             Necromancer himself rises, with two guards in netherite (necromancer.js);
//   won       the gate before the stair up falls to dust, a chest stands on the rune, and the
//             rune is burnt out for good.
// More players meet more of the dead. With nobody on its floor for ten seconds a fight is called
// off, and starts over when someone's back.
//
// All of it goes by the runes: a tower needs no record of its own, and one that was placed by
// hand works like one the world grew.
import { BlockPermutation, BlockVolume, EnchantmentTypes, GameMode, ItemStack, system, world } from "@minecraft/server";
import * as Necro from "./necromancer.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const RUNE = Necro.RUNE;
export const GATE = "zt:dungeon_gate";
/** From one floor's rune up to the next. */
export const STEP = 8;
export const PHASE = { WAITING: 0, FIGHTING: 1, WON: 2 };

/**
 * The floors, from the ground up: who comes in each wave ([zombies, skeletons]), how well armored
 * (tier 1 leather, 2 chain, 3 iron, 4 diamond, 5 netherite), and the experience for winning it.
 */
export const FLOORS = [
  { name: "The Guardroom", tier: 1, waves: [[3, 0], [2, 1]], xp: 20 },
  { name: "The Crypt", tier: 2, waves: [[3, 1], [2, 2]], xp: 40 },
  { name: "The Armory", tier: 3, waves: [[3, 1], [2, 2], [3, 2]], xp: 70 },
  { name: "The Library", tier: 4, waves: [[3, 2], [3, 2], [4, 2]], xp: 110 },
  { name: "The Necromancer's Chamber", tier: 5, waves: [[1, 1]], xp: 250, boss: true },
];

export const CFG = {
  // how near its rune wakes a floor; how far out the dead rise; past `hold` they're fetched back; who's within `reach` is on it
  wake: 6.5, spread: 6.3, hold: 11, reach: 12.5,
  bossWake: 9.2, bossSpread: 9.5, bossHold: 11.8, bossReach: 13,
  // from waking to the first wave, from the circles to the dead, from one wave to the next
  intro: 40, climb: 22, pause: 30, bossClimb: 34,
  // two players meet half as many again, and so on, up to this many times as many
  morePerPlayer: 0.5, most: 2.5,
  // nobody on the floor for this long: called off
  leaveAfter: 200,
  // the gate falls a row at a time, then the chest (on the top floor, once there's nothing left of him)
  gateAt: 12, gateRow: 8, chestAt: 40, bossChestAt: 66, chestWait: 160,
};

/**
 * What a floor's chest holds: `sure`, and `rolls` more out of `some`. Each is
 * [item, least, most, weight, enchantments].
 * @type {Array<{ rolls: [number, number], sure: any[][], some: any[][] }>}
 */
export const LOOT = [
  { rolls: [5, 7], sure: [["iron_ingot", 3, 6]], some: [
    ["bread", 2, 5, 10], ["cooked_beef", 2, 4, 9], ["arrow", 8, 16, 10], ["coal", 4, 9, 7], ["iron_ingot", 1, 3, 8], ["gold_ingot", 1, 3, 5],
    ["experience_bottle", 1, 3, 5], ["shield", 1, 1, 4], ["iron_sword", 1, 1, 3], ["iron_helmet", 1, 1, 3], ["iron_boots", 1, 1, 3]] },
  { rolls: [5, 7], sure: [["golden_apple", 1, 1], ["iron_ingot", 3, 6]], some: [
    ["cooked_beef", 3, 6, 8], ["golden_carrot", 3, 6, 7], ["arrow", 12, 24, 9], ["gold_ingot", 3, 6, 7], ["experience_bottle", 2, 5, 8],
    ["bone", 4, 8, 5], ["ender_pearl", 1, 2, 5], ["diamond", 1, 1, 3], ["bow", 1, 1, 4, { power: 1 }], ["iron_leggings", 1, 1, 4, { protection: 1 }],
    ["iron_chestplate", 1, 1, 3, { protection: 1 }]] },
  { rolls: [5, 7], sure: [["iron_sword", 1, 1, 0, { sharpness: 2, unbreaking: 1 }], ["iron_ingot", 5, 9]], some: [
    ["cooked_beef", 4, 8, 7], ["golden_apple", 1, 1, 6], ["arrow", 16, 32, 7], ["gold_ingot", 4, 8, 6], ["experience_bottle", 3, 6, 9], ["diamond", 1, 2, 7],
    ["iron_block", 1, 2, 4], ["bow", 1, 1, 5, { power: 2, unbreaking: 1 }], ["iron_chestplate", 1, 1, 5, { protection: 2 }],
    ["iron_helmet", 1, 1, 4, { protection: 2, unbreaking: 1 }], ["iron_pickaxe", 1, 1, 4, { efficiency: 3 }]] },
  { rolls: [5, 8], sure: [["diamond", 2, 4], ["golden_apple", 1, 2]], some: [
    ["golden_carrot", 5, 10, 7], ["experience_bottle", 5, 10, 10], ["ender_pearl", 2, 4, 7], ["lapis_lazuli", 6, 14, 7], ["emerald", 3, 8, 6], ["book", 3, 6, 5],
    ["diamond", 1, 2, 6], ["iron_block", 1, 3, 4], ["diamond_sword", 1, 1, 4, { sharpness: 2 }], ["diamond_helmet", 1, 1, 4, { protection: 2 }],
    ["diamond_boots", 1, 1, 4, { protection: 2, feather_falling: 2 }], ["bow", 1, 1, 4, { power: 3, unbreaking: 2 }]] },
  { rolls: [6, 8], sure: [["diamond", 4, 7], ["netherite_scrap", 1, 2], ["diamond_chestplate", 1, 1, 0, { protection: 3, unbreaking: 2 }]], some: [
    ["golden_apple", 2, 4, 8], ["enchanted_golden_apple", 1, 1, 3], ["experience_bottle", 8, 16, 10], ["ender_pearl", 3, 6, 6], ["emerald", 5, 12, 6],
    ["diamond", 2, 4, 7], ["netherite_scrap", 1, 1, 4], ["gold_block", 1, 3, 5], ["diamond_sword", 1, 1, 5, { sharpness: 4, unbreaking: 2 }],
    ["diamond_leggings", 1, 1, 5, { protection: 3 }], ["bow", 1, 1, 5, { power: 4, punch: 1 }], ["diamond_pickaxe", 1, 1, 5, { efficiency: 4, unbreaking: 2 }]] },
];

/**
 * A floor's fight. state: "wake" (the rune's lit), "wave", "boss", "won" (the gate, then the chest); t: ticks into it.
 * @typedef {{ key: string, dim: Dimension, at: Vector3, floor: number, state: string, t: number, wave: number, next: number,
 *   mobs: Map<string, Entity>, rising: Array<{ at: Vector3, type: string, t: number }>, empty: number, crowd: number,
 *   bossId: string, boss: Entity | undefined, bossDead: boolean, lost: number }} Fight
 */
/** The fights going on, by their rune ("dim|x,y,z"). @type {Map<string, Fight>} */
export const fights = new Map();

// ---------------------------------------------------------------- runes
/** @param {Dimension} dim @param {Vector3} at */
const keyOf = (dim, at) => `${dim.id}|${at.x},${at.y},${at.z}`;
/** The middle of a rune's top, where someone would stand on it. @param {Vector3} at */
const over = (at) => ({ x: at.x + 0.5, y: at.y + 1, z: at.z + 0.5 });

/** What a rune says; null: that's no rune; undefined: not loaded. @param {Dimension} dim @param {Vector3} at */
export function read(dim, at) {
  try {
    const b = dim.getBlock(at);
    if (!b) return undefined;
    if (b.typeId !== RUNE) return null;
    const state = (/** @type {string} */ s) => Number(b.permutation.getState(/** @type {any} */ (s)) ?? 0);
    return { floor: Math.max(0, Math.min(FLOORS.length - 1, state("zt:floor"))), phase: state("zt:phase") };
  } catch {
    return undefined;
  }
}
/** @param {Dimension} dim @param {Vector3} at @param {number} floor @param {number} phase */
function setPhase(dim, at, floor, phase) {
  try {
    dim.setBlockPermutation(at, BlockPermutation.resolve(RUNE, /** @type {any} */ ({ "zt:floor": floor, "zt:phase": phase })));
  } catch {
    /* ignore */
  }
}
/** The runes under someone's feet or near them on the same floor. @param {Dimension} dim @param {Vector3} l @returns {Vector3[]} */
function runesNear(dim, l) {
  const x = Math.floor(l.x);
  const y = Math.floor(l.y);
  const z = Math.floor(l.z);
  try {
    const found = dim.getBlocks(new BlockVolume({ x: x - 10, y: y - 6, z: z - 10 }, { x: x + 10, y, z: z + 10 }), { includeTypes: [RUNE] }, true);
    return [...found.getBlockLocationIterator()].map((p) => ({ x: p.x, y: p.y, z: p.z }));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- people
/** @param {Player} p */
function awake(p) {
  try {
    return p.isValid && p.getGameMode() !== GameMode.Spectator && (p.getComponent("minecraft:health")?.currentValue ?? 1) > 0;
  } catch {
    return false;
  }
}
/** Everyone on a fight's floor. @param {Fight} f @returns {Player[]} */
function people(f) {
  const boss = !!FLOORS[f.floor].boss;
  const m = over(f.at);
  try {
    return f.dim.getPlayers({ location: m, maxDistance: 30 }).filter((p) => awake(p) && U.dist2D(p.location, m) <= (boss ? CFG.bossReach : CFG.reach) &&
      p.location.y >= f.at.y - 1.5 && p.location.y < f.at.y + (boss ? 26 : STEP));
  } catch {
    return [];
  }
}
/** @param {Player} p @param {string} title @param {string} subtitle */
function banner(p, title, subtitle) {
  try {
    p.onScreenDisplay.setTitle(title, { subtitle, fadeInDuration: 6, stayDuration: 44, fadeOutDuration: 14 });
  } catch {
    /* ignore */
  }
}
/** When each player was last told something in passing. @type {Map<string, number>} */
const told = new Map();
/** @param {Player} p @param {string} text @param {number} tick */
function hint(p, text, tick) {
  if (tick - (told.get(p.id) ?? -99) < 40) return;
  told.set(p.id, tick);
  U.actionbar(p, text);
}
/** @param {string} id */
export function forgetPlayer(id) {
  told.delete(id);
}
function peaceful() {
  try {
    return world.getDifficulty() === "Peaceful";
  } catch {
    return false;
  }
}

/** Someone's near a rune: does its floor wake? @param {Player} p @param {Dimension} dim @param {Vector3} at @param {number} tick */
function meet(p, dim, at, tick) {
  if (fights.has(keyOf(dim, at))) return;
  const rune = read(dim, at);
  if (!rune) return;
  const floor = FLOORS[rune.floor];
  if (rune.phase === PHASE.WON) {
    // (the world was left before its gate was quite gone)
    dropGate(dim, at);
    return;
  }
  if (rune.phase === PHASE.FIGHTING) {
    // the world was left in the middle of it: it starts over
    clearAway(dim, at, rune.floor);
    setPhase(dim, at, rune.floor, PHASE.WAITING);
    return;
  }
  if (U.dist2D(p.location, over(at)) > (floor.boss ? CFG.bossWake : CFG.wake) || !awake(p)) return;
  if (peaceful()) return hint(p, "§7The dead sleep on: the tower wants a harder difficulty than Peaceful", tick);
  const under = rune.floor > 0 ? read(dim, { x: at.x, y: at.y - STEP, z: at.z }) : null;
  if (under && under.phase !== PHASE.WON) return hint(p, "§7The rune is cold: §fclear the floor below first", tick);
  wake(dim, at, rune.floor);
}

// ---------------------------------------------------------------- the fight
/** @param {Dimension} dim @param {Vector3} at @param {number} floor */
function wake(dim, at, floor) {
  /** @type {Fight} */
  const f = { key: keyOf(dim, at), dim, at: { ...at }, floor, state: "wake", t: 0, wave: 0, next: 0, mobs: new Map(), rising: [], empty: 0, crowd: 1,
    bossId: "", boss: undefined, bossDead: false, lost: 0 };
  fights.set(f.key, f);
  clearAway(dim, at, floor);
  setPhase(dim, at, floor, PHASE.FIGHTING);
  U.sound(dim, "zt.dungeon.wake", over(at), 2);
  U.particle(dim, "zt:soul_rise", over(at));
  for (const p of people(f)) banner(p, "§9Floor " + (floor + 1), "§7" + FLOORS[floor].name);
}

/** Removes what's left of a fight's dead on a floor. @param {Dimension} dim @param {Vector3} at @param {number} floor */
function clearAway(dim, at, floor) {
  try {
    for (const e of dim.getEntities({ tags: [Necro.TOWER_TAG], location: over(at), maxDistance: 26 })) {
      const y = e.location.y - at.y;
      if (y >= -2 && y < (FLOORS[floor].boss ? 24 : STEP)) Necro.crumble(e);
    }
  } catch {
    /* ignore */
  }
}

/** Nobody's left to fight, or nothing to fight for. @param {Fight} f @param {boolean} [rune] is its rune still there? */
function callOff(f, rune = true) {
  fights.delete(f.key);
  clearAway(f.dim, f.at, f.floor);
  for (const e of f.mobs.values()) Necro.crumble(e);
  if (f.boss) Necro.crumble(f.boss);
  if (!rune) return;
  setPhase(f.dim, f.at, f.floor, PHASE.WAITING);
  U.sound(f.dim, "zt.dungeon.sleep", over(f.at), 2);
  U.tell(f.dim, over(f.at), 48, `§7The dead sink back into the floor. §8(Floor ${f.floor + 1} starts over.)`);
}

/** Where a wave comes up: about the rune, apart from each other and not under anyone. @param {Fight} f @param {number} n */
function spots(f, n) {
  const m = over(f.at);
  const far = FLOORS[f.floor].boss ? CFG.bossSpread : CFG.spread;
  const who = people(f).map((p) => p.location);
  /** @type {Vector3[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    const apart = (/** @type {number} */ d) => (/** @type {Vector3} */ at) => out.every((o) => U.dist2D(o, at) >= d);
    const at = U.freeSpot(f.dim, m, 2.5, far, { tries: 60, ok: (at) => apart(1.3)(at) && who.every((w) => U.dist2D(w, at) >= 2) }) ??
      U.freeSpot(f.dim, m, 0, far, { tries: 80, ok: apart(0.9) });
    if (at) out.push(at);
  }
  return out;
}

/** Opens the circles of the next wave. @param {Fight} f @returns {boolean} whether there was room for it */
function sendWave(f) {
  const floor = FLOORS[f.floor];
  const more = Math.min(CFG.most, 1 + CFG.morePerPlayer * (Math.max(1, people(f).length) - 1));
  const [zombies, skeletons] = floor.waves[f.wave].map((n) => Math.round(n * more));
  const places = spots(f, zombies + skeletons);
  // (a room walled up so that nothing can rise in it isn't won: the dead wait)
  if (!places.length) return false;
  places.forEach((at, i) => {
    Necro.circle(f.dim, at);
    f.rising.push({ at, type: i < zombies ? Necro.ZOMBIE : Necro.SKELETON, t: CFG.climb });
  });
  f.wave++;
  return true;
}

/** Those of a fight's dead still standing. @param {Fight} f */
function standing(f) {
  for (const [id, e] of [...f.mobs]) {
    let up = false;
    try {
      up = U.isValid(e) && (e.getComponent("minecraft:health")?.currentValue ?? 0) > 0;
    } catch {
      up = false;
    }
    if (!up) f.mobs.delete(id);
  }
  return f.mobs.size;
}

/** Fetches back whichever has strayed off its floor. @param {Fight} f */
function fetchBack(f) {
  const boss = !!FLOORS[f.floor].boss;
  const m = over(f.at);
  for (const e of f.mobs.values()) {
    try {
      const l = e.location;
      const y = l.y - f.at.y;
      if (U.dist2D(l, m) <= (boss ? CFG.bossHold : CFG.hold) && y > 0.2 && y < (boss ? 14 : STEP)) continue;
      const [at] = spots(f, 1);
      if (!at) continue;
      U.particle(f.dim, "zt:soul_burst", { x: l.x, y: l.y + 1, z: l.z });
      e.teleport(at);
      U.particle(f.dim, "zt:soul_burst", { x: at.x, y: at.y + 1, z: at.z });
    } catch {
      /* ignore */
    }
  }
}

/** One tick of a fight. @param {Fight} f @param {number} tick */
function fightTick(f, tick) {
  f.t++;
  const floor = FLOORS[f.floor];
  if (f.state === "won") return wonTick(f);
  if (f.t % 5 === 0) {
    const rune = read(f.dim, f.at);
    if (rune === null) return callOff(f, false);
    const who = people(f);
    f.empty = who.length ? 0 : f.empty + 5;
    if (f.empty >= CFG.leaveAfter || peaceful()) return callOff(f);
    if (f.t % 10 === 0 && f.state === "wave") {
      const left = standing(f) + f.rising.length;
      for (const p of who) U.actionbar(p, `§9${floor.name} §8| §7wave ${f.wave} of ${floor.waves.length} §8| §f${left} §7left`);
    }
  }
  // the dead climb out of their circles
  for (const r of [...f.rising]) {
    if (--r.t > 0) continue;
    f.rising.splice(f.rising.indexOf(r), 1);
    const e = Necro.rise(f.dim, r.at, r.type, floor.tier, { tags: [Necro.TOWER_TAG], facing: people(f)[0]?.location ?? over(f.at) });
    if (e) f.mobs.set(e.id, e);
  }
  if (f.t % 20 === 0) fetchBack(f);

  if (f.state === "wake") {
    if (f.t < CFG.intro) return;
    f.t = 0;
    if (floor.boss) {
      f.state = "boss";
      Necro.circle(f.dim, over(f.at), 2.7);
      U.sound(f.dim, "zt.necromancer.summon", over(f.at), 2, 0.8);
    } else {
      f.state = "wave";
      f.next = 0;
    }
  } else if (f.state === "wave") {
    if (f.rising.length || standing(f)) {
      f.next = CFG.pause;
      return;
    }
    if (f.next > 0) {
      f.next--;
      return;
    }
    if (f.wave >= floor.waves.length) win(f);
    else if (!sendWave(f)) f.next = 40;
  } else if (f.state === "boss") {
    if (f.t === CFG.bossClimb) {
      f.boss = Necro.raise(f.dim, over(f.at), f.at, [Necro.TOWER_TAG]);
      f.bossId = f.boss?.id ?? "";
    } else if (f.t === CFG.bossClimb + CFG.climb) sendWave(f);
    standing(f);
    if (f.bossDead) win(f);
    // (gone, but nobody killed him)
    else if (f.t > CFG.bossClimb && !U.isValid(f.boss) && ++f.lost > 60) callOff(f);
  }
}

/** The Necromancer died: was he some tower's? @param {string} id */
export function onBossDied(id) {
  for (const f of fights.values()) if (f.bossId && f.bossId === id) f.bossDead = true;
}

// ---------------------------------------------------------------- a floor won
/** @param {Fight} f */
function win(f) {
  const floor = FLOORS[f.floor];
  f.state = "won";
  f.t = 0;
  for (const e of f.mobs.values()) Necro.crumble(e);
  f.mobs.clear();
  setPhase(f.dim, f.at, f.floor, PHASE.WON);
  U.sound(f.dim, "zt.dungeon.cleared", over(f.at), 2);
  for (const p of people(f)) {
    banner(p, floor.boss ? "§bThe tower is yours" : `§bFloor ${f.floor + 1} cleared`, floor.boss ? "§7The Necromancer is no more" : "§7The gate falls");
    try {
      p.addExperience(floor.xp);
    } catch {
      /* ignore */
    }
  }
}

/** The gates still standing round a rune, by how high up they are. @param {Dimension} dim @param {Vector3} at @returns {Vector3[]} */
function gatesOf(dim, at) {
  try {
    const found = dim.getBlocks(new BlockVolume({ x: at.x - 10, y: at.y + 1, z: at.z - 10 }, { x: at.x + 10, y: at.y + 4, z: at.z + 10 }),
      { includeTypes: [GATE] }, true);
    return [...found.getBlockLocationIterator()].map((p) => ({ x: p.x, y: p.y, z: p.z }));
  } catch {
    return [];
  }
}
/** Turns a floor's gate to dust: one row of it, or all. @param {Dimension} dim @param {Vector3} at @param {number} [row] */
function dropGate(dim, at, row) {
  const bars = gatesOf(dim, at).filter((g) => row === undefined || g.y === at.y + 1 + row);
  for (const g of bars) {
    try {
      dim.setBlockType(g, "minecraft:air");
    } catch {
      continue;
    }
    U.particle(dim, "zt:gate_dust", { x: g.x + 0.5, y: g.y + 0.5, z: g.z + 0.5 });
  }
  if (bars.length) U.sound(dim, "zt.dungeon.gate", over(bars[Math.floor(bars.length / 2)]), 2);
}

/** @param {Fight} f */
function wonTick(f) {
  const boss = !!FLOORS[f.floor].boss;
  if (!boss) {
    if (f.t === CFG.gateAt) U.sound(f.dim, "zt.dungeon.gate_open", over(f.at), 2);
    for (let row = 0; row < 4; row++) if (f.t === CFG.gateAt + row * CFG.gateRow) dropGate(f.dim, f.at, row);
  }
  const due = boss ? CFG.bossChestAt : CFG.chestAt;
  if (f.t < due) return;
  // (not on top of whoever's standing there, unless they won't budge)
  const m = over(f.at);
  let busy = false;
  try {
    busy = f.dim.getPlayers({ location: m, maxDistance: 3 }).some((p) => awake(p) && U.dist2D(p.location, m) < 0.95 && Math.abs(p.location.y - m.y) < 1.5);
  } catch {
    busy = false;
  }
  if (busy && f.t < due + CFG.chestWait) return;
  fights.delete(f.key);
  leaveChest(f.dim, f.at, f.floor);
}

/** @param {any[]} row @returns {ItemStack | undefined} */
function stackOf([name, lo, hi, , enchants]) {
  try {
    const it = new ItemStack("minecraft:" + name, U.randInt(lo, hi));
    if (enchants) {
      const comp = it.getComponent("minecraft:enchantable");
      for (const [id, level] of Object.entries(enchants)) {
        const type = EnchantmentTypes.get(id);
        try {
          if (type) comp?.addEnchantment({ type, level: Number(level) });
        } catch {
          /* it goes without */
        }
      }
    }
    return it;
  } catch {
    return undefined;
  }
}
/** What's in a floor's chest this time. @param {number} floor @returns {ItemStack[]} */
export function treasure(floor) {
  const { rolls, sure, some } = LOOT[floor];
  const picks = [...sure];
  const total = some.reduce((n, r) => n + r[3], 0);
  for (let i = U.randInt(...rolls); i > 0; i--) {
    let r = Math.random() * total;
    picks.push(some.find((row) => (r -= row[3]) < 0) ?? some[0]);
  }
  return /** @type {ItemStack[]} */ (picks.map(stackOf).filter(Boolean));
}

/** A chest on the rune (or beside it, if something's been put there), or else its treasure on the floor. @param {Dimension} dim @param {Vector3} at @param {number} floor */
function leaveChest(dim, at, floor) {
  const items = treasure(floor);
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const p = { x: at.x + dx, y: at.y + 1, z: at.z + dz };
    try {
      if (!dim.getBlock(p)?.isAir) continue;
      dim.setBlockType(p, "minecraft:chest");
      const c = dim.getBlock(p)?.getComponent("minecraft:inventory")?.container;
      if (!c) continue;
      const slots = Array.from({ length: c.size }, (_, i) => i);
      for (const it of items) c.setItem(slots.splice(Math.floor(Math.random() * slots.length), 1)[0], it);
    } catch {
      continue;
    }
    U.particle(dim, "zt:floor_won", { x: p.x + 0.5, y: p.y + 0.1, z: p.z + 0.5 });
    U.sound(dim, "random.levelup", over(p), 1, 0.7);
    return;
  }
  for (const it of items) {
    try {
      dim.spawnItem(it, over(at));
    } catch {
      /* ignore */
    }
  }
}

// ---------------------------------------------------------------- each tick
/** @param {number} tick */
export function towerTick(tick) {
  if (tick % 10 === 0) {
    world.getAllPlayers().forEach((p, i) => {
      if ((tick / 10 + i) % 2) return;
      try {
        if (!awake(p)) return;
        const dim = p.dimension;
        for (const at of runesNear(dim, p.location)) meet(p, dim, at, tick);
      } catch {
        /* they're between dimensions */
      }
    });
  }
  for (const f of [...fights.values()]) fightTick(f, tick);
}
