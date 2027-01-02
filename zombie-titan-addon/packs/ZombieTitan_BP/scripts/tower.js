// The two towers, once they stand (tools/gen_tower.py and tools/gen_dread.py build them, the world
// generator places them, and /locate structure zt:dungeon_tower or zt:dread_tower finds one). Floors
// one over the other, and in the middle of each a rune that says which it is and how its fight stands:
//   waiting   it wakes when someone comes in, if the floor below is won (in Peaceful it sleeps on);
//   fighting  armored undead climb out of circles of light, wave after wave, and each floor's are
//             better armored than the last;
//   won       the gate before the stair up falls to dust, a chest stands on the rune, and the
//             rune is burnt out for good.
// The Dungeon Tower has five floors: leather, chain, iron, diamond, and on the fifth the Necromancer
// himself, with two guards in netherite (necromancer.js). The Dread Tower, rotted and out in the
// snow, has ten, and wider: from chain to netherite, Dread Knights from the fourth on, the
// Necromancer on the fifth, and on the tenth the Dread Lich (dread_lich.js).
// More players meet more of the dead. With nobody on its floor for ten seconds a fight is called
// off, and starts over when someone's back.
//
// All of it goes by the runes: a tower needs no record of its own, and one that was placed by
// hand works like one the world grew.
import { BlockPermutation, BlockVolume, EnchantmentTypes, GameMode, ItemStack, system, world } from "@minecraft/server";
import * as Lich from "./dread_lich.js";
import * as Enchants from "./enchants.js";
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
 * What a floor is: who comes in each wave ([zombies, skeletons, knights]), how well armored they are,
 * and the experience for winning it. boss: who else rises there (then its waves come with him).
 * @typedef {{ name: string, tier: number, waves: number[][], xp: number, boss?: "necromancer" | "lich" }} Floor
 */
/** The Dungeon Tower's, from the ground up (tier 1 leather, 2 chain, 3 iron, 4 diamond, 5 netherite). @type {Floor[]} */
export const FLOORS = [
  { name: "The Guardroom", tier: 1, waves: [[3, 0], [2, 1]], xp: 20 },
  { name: "The Crypt", tier: 2, waves: [[3, 1], [2, 2]], xp: 40 },
  { name: "The Armory", tier: 3, waves: [[3, 1], [2, 2], [3, 2]], xp: 70 },
  { name: "The Library", tier: 4, waves: [[3, 2], [3, 2], [4, 2]], xp: 110 },
  { name: "The Necromancer's Chamber", tier: 5, waves: [[1, 1]], xp: 250, boss: "necromancer" },
];

/** The Dread Tower's (tiers: gen_dread_data.py). @type {Floor[]} */
export const DREAD_FLOORS = [
  { name: "The Rotten Gate", tier: 1, waves: [[3, 1], [3, 2]], xp: 40 },
  { name: "The Webbed Hall", tier: 2, waves: [[3, 2], [4, 2]], xp: 60 },
  { name: "The Ossuary", tier: 3, waves: [[2, 4], [3, 4]], xp: 85 },
  { name: "The Rusted Armory", tier: 4, waves: [[4, 2], [4, 2, 1]], xp: 110 },
  { name: "The Necromancer's Sanctum", tier: 5, waves: [[2, 2]], xp: 260, boss: "necromancer" },
  { name: "The Withered Garden", tier: 6, waves: [[4, 3], [4, 3, 1]], xp: 170 },
  { name: "The Plague Ward", tier: 7, waves: [[5, 3], [4, 3, 1]], xp: 210 },
  { name: "The Forbidden Library", tier: 8, waves: [[4, 4, 1], [4, 5, 1]], xp: 260 },
  { name: "The Hall of the Dread Knights", tier: 9, waves: [[4, 3, 1], [3, 3, 2], [2, 2, 3]], xp: 340 },
  { name: "The Throne of the Dread Lich", tier: 9, waves: [], xp: 800, boss: "lich" },
];

export const CFG = {
  // how near its rune wakes a floor; how far out the dead rise; past `hold` they're fetched back; who's within `reach` is on it
  wake: 6.5, spread: 6.3, hold: 11, reach: 12.5,
  bossWake: 9.2, bossSpread: 9.5, bossHold: 11.8, bossReach: 13,
  // from waking to the first wave, from the circles to the dead, from one wave to the next
  intro: 40, climb: 22, pause: 30, bossClimb: 34,
  // two players meet half as many again, and so on, up to this many times as many, or `crowd` of them at once
  morePerPlayer: 0.5, most: 2.5, crowd: 18,
  // nobody on the floor for this long: called off
  leaveAfter: 200,
  // the gate falls a row at a time, then the chest (on the top floor, once there's nothing left of him)
  gateAt: 12, gateRow: 8, chestAt: 40, bossChestAt: 66, lichChestAt: 90, chestWait: 160,
};

/**
 * What a floor's chest holds: `sure`, and `rolls` more out of `some`. Each is
 * [item, least, most, weight, enchantments]. A nether_book is one of the enchanted books of the Nether
 * Reinforced Enchantment Table (enchants.js), any of them, at the best of level `best`; a sling_book one of the Slingshot's.
 * @type {Array<{ rolls: [number, number], sure: any[][], some: any[][] }>}
 */
export const LOOT = [
  { rolls: [5, 7], sure: [["iron_ingot", 3, 6]], some: [
    ["bread", 2, 5, 10], ["cooked_beef", 2, 4, 9], ["arrow", 8, 16, 10], ["coal", 4, 9, 7], ["iron_ingot", 1, 3, 8], ["gold_ingot", 1, 3, 5],
    ["experience_bottle", 1, 3, 5], ["shield", 1, 1, 4], ["iron_sword", 1, 1, 3], ["iron_helmet", 1, 1, 3], ["iron_boots", 1, 1, 3], ["sling_book", 1, 1, 5, { best: 2 }]] },
  { rolls: [5, 7], sure: [["golden_apple", 1, 1], ["iron_ingot", 3, 6]], some: [
    ["cooked_beef", 3, 6, 8], ["golden_carrot", 3, 6, 7], ["arrow", 12, 24, 9], ["gold_ingot", 3, 6, 7], ["experience_bottle", 2, 5, 8],
    ["bone", 4, 8, 5], ["ender_pearl", 1, 2, 5], ["diamond", 1, 1, 3], ["bow", 1, 1, 4, { power: 1 }], ["iron_leggings", 1, 1, 4, { protection: 1 }],
    ["iron_chestplate", 1, 1, 3, { protection: 1 }], ["sling_book", 1, 1, 5, { best: 3 }]] },
  { rolls: [5, 7], sure: [["iron_sword", 1, 1, 0, { sharpness: 2, unbreaking: 1 }], ["iron_ingot", 5, 9]], some: [
    ["cooked_beef", 4, 8, 7], ["golden_apple", 1, 1, 6], ["arrow", 16, 32, 7], ["gold_ingot", 4, 8, 6], ["experience_bottle", 3, 6, 9], ["diamond", 1, 2, 7],
    ["iron_block", 1, 2, 4], ["bow", 1, 1, 5, { power: 2, unbreaking: 1 }], ["iron_chestplate", 1, 1, 5, { protection: 2 }],
    ["iron_helmet", 1, 1, 4, { protection: 2, unbreaking: 1 }], ["iron_pickaxe", 1, 1, 4, { efficiency: 3 }], ["nether_book", 1, 1, 4, { best: 1 }], ["sling_book", 1, 1, 5, { best: 4 }]] },
  { rolls: [5, 8], sure: [["diamond", 2, 4], ["golden_apple", 1, 2]], some: [
    ["golden_carrot", 5, 10, 7], ["experience_bottle", 5, 10, 10], ["ender_pearl", 2, 4, 7], ["lapis_lazuli", 6, 14, 7], ["emerald", 3, 8, 6], ["book", 3, 6, 5],
    ["diamond", 1, 2, 6], ["iron_block", 1, 3, 4], ["diamond_sword", 1, 1, 4, { sharpness: 2 }], ["diamond_helmet", 1, 1, 4, { protection: 2 }],
    ["diamond_boots", 1, 1, 4, { protection: 2, feather_falling: 2 }], ["bow", 1, 1, 4, { power: 3, unbreaking: 2 }], ["nether_book", 1, 1, 6, { best: 2 }]] },
  { rolls: [6, 8], sure: [["diamond", 4, 7], ["netherite_scrap", 1, 2], ["diamond_chestplate", 1, 1, 0, { protection: 3, unbreaking: 2 }]], some: [
    ["golden_apple", 2, 4, 8], ["enchanted_golden_apple", 1, 1, 3], ["experience_bottle", 8, 16, 10], ["ender_pearl", 3, 6, 6], ["emerald", 5, 12, 6],
    ["diamond", 2, 4, 7], ["netherite_scrap", 1, 1, 4], ["gold_block", 1, 3, 5], ["diamond_sword", 1, 1, 5, { sharpness: 4, unbreaking: 2 }],
    ["diamond_leggings", 1, 1, 5, { protection: 3 }], ["bow", 1, 1, 5, { power: 4, punch: 1 }], ["diamond_pickaxe", 1, 1, 5, { efficiency: 4, unbreaking: 2 }], ["nether_book", 1, 1, 9, { best: 3 }]] },
];
/** And in the Dread Tower. @type {typeof LOOT} */
export const DREAD_LOOT = [
  { rolls: [5, 7], sure: [["iron_ingot", 5, 9], ["golden_apple", 1, 1]], some: [
    ["cooked_beef", 4, 8, 9], ["arrow", 16, 32, 9], ["gold_ingot", 3, 6, 7], ["experience_bottle", 2, 5, 8], ["coal_block", 1, 2, 4], ["shield", 1, 1, 4],
    ["iron_sword", 1, 1, 4, { sharpness: 2 }], ["iron_chestplate", 1, 1, 4, { protection: 2 }], ["iron_helmet", 1, 1, 4, { protection: 1 }], ["diamond", 1, 1, 4]] },
  { rolls: [5, 7], sure: [["golden_apple", 1, 2], ["iron_ingot", 5, 10]], some: [
    ["golden_carrot", 4, 8, 8], ["arrow", 16, 40, 8], ["gold_ingot", 4, 8, 7], ["experience_bottle", 3, 6, 9], ["web", 3, 6, 3], ["ender_pearl", 1, 3, 6],
    ["bow", 1, 1, 5, { power: 2 }], ["iron_leggings", 1, 1, 4, { protection: 2 }], ["iron_boots", 1, 1, 4, { protection: 2, feather_falling: 2 }], ["diamond", 1, 2, 5]] },
  { rolls: [5, 8], sure: [["bone_block", 3, 6], ["diamond", 1, 3], ["golden_apple", 1, 2]], some: [
    ["golden_carrot", 5, 10, 7], ["experience_bottle", 4, 8, 9], ["emerald", 3, 8, 6], ["ender_pearl", 2, 4, 6], ["iron_block", 1, 2, 5], ["arrow", 24, 48, 7],
    ["bow", 1, 1, 5, { power: 3, unbreaking: 2 }], ["iron_sword", 1, 1, 4, { sharpness: 3, looting: 1 }], ["diamond_boots", 1, 1, 3, { protection: 1 }], ["nether_book", 1, 1, 3, { best: 1 }]] },
  { rolls: [5, 8], sure: [["iron_block", 2, 4], ["diamond", 2, 4]], some: [
    ["golden_apple", 1, 2, 7], ["experience_bottle", 5, 10, 9], ["gold_block", 1, 2, 5], ["diamond", 1, 2, 7], ["iron_chestplate", 1, 1, 4, { protection: 4, unbreaking: 2 }],
    ["diamond_sword", 1, 1, 5, { sharpness: 2 }], ["diamond_helmet", 1, 1, 4, { protection: 2 }], ["shield", 1, 1, 4, { unbreaking: 3 }],
    ["diamond_axe", 1, 1, 4, { sharpness: 2, efficiency: 2 }], ["anvil", 1, 1, 3], ["nether_book", 1, 1, 5, { best: 2 }]] },
  { rolls: [6, 8], sure: [["diamond", 4, 7], ["netherite_scrap", 1, 2], ["golden_apple", 2, 3]], some: [
    ["experience_bottle", 8, 16, 9], ["lapis_lazuli", 8, 18, 6], ["ender_pearl", 3, 6, 6], ["emerald", 5, 12, 6], ["diamond", 2, 4, 7], ["book", 4, 8, 4],
    ["diamond_chestplate", 1, 1, 5, { protection: 3 }], ["diamond_sword", 1, 1, 5, { sharpness: 3, unbreaking: 2 }], ["bow", 1, 1, 5, { power: 4 }],
    ["enchanted_golden_apple", 1, 1, 2], ["nether_book", 1, 1, 6, { best: 2 }]] },
  { rolls: [6, 8], sure: [["diamond", 4, 8], ["golden_apple", 2, 4]], some: [
    ["experience_bottle", 8, 18, 9], ["golden_carrot", 8, 16, 7], ["emerald", 6, 14, 6], ["netherite_scrap", 1, 2, 5], ["gold_block", 1, 3, 5],
    ["diamond_leggings", 1, 1, 5, { protection: 3 }], ["diamond_boots", 1, 1, 5, { protection: 3, feather_falling: 4 }], ["diamond_pickaxe", 1, 1, 5, { efficiency: 4, unbreaking: 3 }],
    ["trident", 1, 1, 3, { impaling: 3 }], ["nether_book", 1, 1, 6, { best: 3 }]] },
  { rolls: [6, 9], sure: [["diamond", 5, 9], ["netherite_scrap", 1, 2]], some: [
    ["golden_apple", 2, 5, 8], ["experience_bottle", 10, 20, 9], ["ender_pearl", 4, 8, 6], ["emerald_block", 1, 2, 5], ["diamond", 3, 5, 7], ["enchanted_golden_apple", 1, 1, 3],
    ["diamond_helmet", 1, 1, 5, { protection: 4, unbreaking: 2 }], ["diamond_chestplate", 1, 1, 5, { protection: 4, unbreaking: 2 }],
    ["crossbow", 1, 1, 4, { quick_charge: 3, piercing: 2 }], ["nether_book", 1, 1, 6, { best: 3 }]] },
  { rolls: [6, 9], sure: [["diamond", 6, 10], ["netherite_scrap", 2, 3], ["lapis_lazuli", 16, 32], ["nether_book", 1, 1, 0, { best: 3 }]], some: [
    ["experience_bottle", 14, 28, 10], ["bookshelf", 4, 8, 5], ["golden_apple", 3, 6, 7], ["emerald_block", 1, 3, 5], ["enchanted_golden_apple", 1, 1, 4],
    ["diamond_sword", 1, 1, 5, { sharpness: 5, unbreaking: 3 }], ["bow", 1, 1, 5, { power: 5, unbreaking: 3 }], ["diamond_pickaxe", 1, 1, 5, { efficiency: 5, unbreaking: 3 }],
    ["diamond_leggings", 1, 1, 4, { protection: 4, unbreaking: 3 }]] },
  { rolls: [7, 9], sure: [["diamond_block", 1, 2], ["netherite_ingot", 1, 1], ["golden_apple", 3, 5]], some: [
    ["experience_bottle", 16, 32, 9], ["netherite_scrap", 2, 4, 8], ["enchanted_golden_apple", 1, 1, 5], ["emerald_block", 2, 4, 5], ["diamond", 5, 9, 8],
    ["netherite_sword", 1, 1, 4, { sharpness: 3 }], ["netherite_axe", 1, 1, 4, { sharpness: 3, efficiency: 3 }], ["netherite_helmet", 1, 1, 4, { protection: 3 }],
    ["netherite_boots", 1, 1, 4, { protection: 3, feather_falling: 4 }], ["nether_book", 1, 1, 6, { best: 4 }]] },
  { rolls: [8, 10], sure: [["diamond_block", 2, 4], ["netherite_ingot", 2, 3], ["enchanted_golden_apple", 1, 2],
    ["netherite_chestplate", 1, 1, 0, { protection: 4, unbreaking: 3, mending: 1 }], ["nether_book", 1, 1, 0, { best: 4 }]], some: [
    ["experience_bottle", 24, 48, 9], ["netherite_ingot", 1, 1, 6], ["emerald_block", 3, 6, 6], ["gold_block", 3, 7, 5], ["golden_apple", 4, 8, 7], ["nether_star", 1, 1, 2],
    ["totem_of_undying", 1, 1, 4], ["netherite_sword", 1, 1, 5, { sharpness: 5, unbreaking: 3, mending: 1 }], ["netherite_leggings", 1, 1, 5, { protection: 4, unbreaking: 3 }],
    ["netherite_helmet", 1, 1, 5, { protection: 4, unbreaking: 3 }], ["bow", 1, 1, 4, { power: 5, unbreaking: 3, mending: 1 }], ["elytra", 1, 1, 2]] },
];

// ---------------------------------------------------------------- the two kinds of tower
/**
 * How big a floor is: how near its rune wakes it, how far out the dead rise, how far they may stray
 * before they're fetched back, and who's on it; and how high over the rune that goes.
 * @typedef {{ wake: number, spread: number, hold: number, reach: number, high: number }} Size
 */
/**
 * A kind of tower: what stands in the middle of its floors and before its stairs, its floors and what
 * they're worth, how big they are (room; top: the last one), who rises there (zombies, skeletons,
 * knights) and in what light, and how it speaks: its colors, and how deep its sounds are.
 * @typedef {{ rune: string, gate: string, floors: Floor[], loot: typeof LOOT, room: Size, top: Size, dead: string[], hue: Necro.Hue,
 *   dust: string, won: string, dark: string, light: string, pitch: number, lord: string }} Kind
 */
/** @type {Kind} */
export const DUNGEON = {
  rune: RUNE, gate: GATE, floors: FLOORS, loot: LOOT,
  room: { wake: CFG.wake, spread: CFG.spread, hold: CFG.hold, reach: CFG.reach, high: STEP },
  top: { wake: CFG.bossWake, spread: CFG.bossSpread, hold: CFG.bossHold, reach: CFG.bossReach, high: 14 },
  dead: [Necro.ZOMBIE, Necro.SKELETON], hue: Necro.BLUE, dust: "zt:gate_dust", won: "zt:floor_won", dark: "§9", light: "§b", pitch: 1, lord: "The Necromancer",
};
/** @type {Kind} */
export const DREAD = {
  rune: Necro.DREAD_RUNE, gate: "zt:dread_gate", floors: DREAD_FLOORS, loot: DREAD_LOOT,
  room: { wake: 8.4, spread: 8.2, hold: 13, reach: 14.5, high: STEP },
  top: { wake: 10.5, spread: 12, hold: 15.5, reach: 17, high: 14 },
  dead: [Necro.DREAD_ZOMBIE, Necro.DREAD_SKELETON, Necro.DREAD_KNIGHT], hue: Necro.GREEN, dust: "zt:dread_gate_dust", won: "zt:dread_won",
  dark: "§2", light: "§a", pitch: 0.75, lord: "The Dread Lich",
};
/** @type {Record<string, Kind>} */
const KINDS = { [DUNGEON.rune]: DUNGEON, [DREAD.rune]: DREAD };
/** Is it a tower's last floor? @param {Kind} kind @param {number} floor */
const isTop = (kind, floor) => floor === kind.floors.length - 1;
/** @param {Kind} kind @param {number} floor */
const sizeOf = (kind, floor) => (isTop(kind, floor) ? kind.top : kind.room);

/**
 * A floor's fight. state: "wake" (the rune's lit), "wave", "boss", "won" (the gate, then the chest); t: ticks into it.
 * @typedef {{ key: string, dim: Dimension, at: Vector3, kind: Kind, floor: number, state: string, t: number, wave: number, next: number,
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
    const kind = KINDS[b.typeId];
    if (!kind) return null;
    const state = (/** @type {string} */ s) => Number(b.permutation.getState(/** @type {any} */ (s)) ?? 0);
    return { kind, floor: Math.max(0, Math.min(kind.floors.length - 1, state("zt:floor"))), phase: state("zt:phase") };
  } catch {
    return undefined;
  }
}
/** @param {Dimension} dim @param {Vector3} at @param {Kind} kind @param {number} floor @param {number} phase */
function setPhase(dim, at, kind, floor, phase) {
  try {
    dim.setBlockPermutation(at, BlockPermutation.resolve(kind.rune, /** @type {any} */ ({ "zt:floor": floor, "zt:phase": phase })));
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
    const found = dim.getBlocks(new BlockVolume({ x: x - 12, y: y - 6, z: z - 12 }, { x: x + 12, y, z: z + 12 }), { includeTypes: Object.keys(KINDS) }, true);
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
  const m = over(f.at);
  const top = isTop(f.kind, f.floor);
  const { reach } = sizeOf(f.kind, f.floor);
  try {
    return f.dim.getPlayers({ location: m, maxDistance: 32 }).filter((p) => awake(p) && U.dist2D(p.location, m) <= reach &&
      p.location.y >= f.at.y - 1.5 && p.location.y < f.at.y + (top ? 26 : STEP));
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
  const { kind, floor } = rune;
  if (rune.phase === PHASE.WON) {
    // (the world was left before its gate was quite gone)
    dropGate(dim, at, kind);
    return;
  }
  if (rune.phase === PHASE.FIGHTING) {
    // the world was left in the middle of it: it starts over
    clearAway(dim, at, kind, floor);
    setPhase(dim, at, kind, floor, PHASE.WAITING);
    return;
  }
  if (U.dist2D(p.location, over(at)) > sizeOf(kind, floor).wake || !awake(p)) return;
  if (peaceful()) return hint(p, "§7The dead sleep on: the tower wants a harder difficulty than Peaceful", tick);
  const under = floor > 0 ? read(dim, { x: at.x, y: at.y - STEP, z: at.z }) : null;
  if (under && under.phase !== PHASE.WON) return hint(p, "§7The rune is cold: §fclear the floor below first", tick);
  wake(dim, at, kind, floor);
}

// ---------------------------------------------------------------- the fight
/** @param {Dimension} dim @param {Vector3} at @param {Kind} kind @param {number} floor */
function wake(dim, at, kind, floor) {
  /** @type {Fight} */
  const f = { key: keyOf(dim, at), dim, at: { ...at }, kind, floor, state: "wake", t: 0, wave: 0, next: 0, mobs: new Map(), rising: [], empty: 0, crowd: 1,
    bossId: "", boss: undefined, bossDead: false, lost: 0 };
  fights.set(f.key, f);
  clearAway(dim, at, kind, floor);
  setPhase(dim, at, kind, floor, PHASE.FIGHTING);
  U.sound(dim, "zt.dungeon.wake", over(at), 2, kind.pitch);
  U.particle(dim, kind.hue.rise, over(at));
  for (const p of people(f)) banner(p, kind.dark + "Floor " + (floor + 1), "§7" + kind.floors[floor].name);
}

/** Removes what's left of a fight's dead on a floor. @param {Dimension} dim @param {Vector3} at @param {Kind} kind @param {number} floor */
function clearAway(dim, at, kind, floor) {
  try {
    for (const e of dim.getEntities({ tags: [Necro.TOWER_TAG], location: over(at), maxDistance: 26 })) {
      const y = e.location.y - at.y;
      if (y >= -2 && y < (isTop(kind, floor) ? 24 : STEP)) Necro.crumble(e);
    }
  } catch {
    /* ignore */
  }
}

/** Nobody's left to fight, or nothing to fight for. @param {Fight} f @param {boolean} [rune] is its rune still there? */
function callOff(f, rune = true) {
  fights.delete(f.key);
  clearAway(f.dim, f.at, f.kind, f.floor);
  for (const e of f.mobs.values()) Necro.crumble(e);
  if (f.boss) Necro.crumble(f.boss);
  if (!rune) return;
  setPhase(f.dim, f.at, f.kind, f.floor, PHASE.WAITING);
  U.sound(f.dim, "zt.dungeon.sleep", over(f.at), 2, f.kind.pitch);
  U.tell(f.dim, over(f.at), 48, `§7The dead sink back into the floor. §8(Floor ${f.floor + 1} starts over.)`);
}

/** Where a wave comes up: about the rune, apart from each other and not under anyone. @param {Fight} f @param {number} n */
function spots(f, n) {
  const m = over(f.at);
  const far = sizeOf(f.kind, f.floor).spread;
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
  const wave = f.kind.floors[f.floor].waves[f.wave];
  const all = wave.reduce((a, n) => a + n, 0);
  const more = Math.max(1, Math.min(CFG.most, 1 + CFG.morePerPlayer * (Math.max(1, people(f).length) - 1), CFG.crowd / all));
  // one after another of each kind, so that if there's no room for them all there's still some of each
  /** @type {string[]} */
  const dead = [];
  const left = wave.map((n) => Math.round(n * more));
  while (left.some((n) => n > 0)) left.forEach((n, i) => n > 0 && left[i]-- && dead.push(f.kind.dead[i]));
  const places = spots(f, dead.length);
  // (a room walled up so that nothing can rise in it isn't won: the dead wait)
  if (!places.length) return false;
  places.forEach((at, i) => {
    Necro.circle(f.dim, at, dead[i] === Necro.DREAD_KNIGHT ? 1.6 : 1.1, f.kind.hue);
    f.rising.push({ at, type: dead[i], t: CFG.climb });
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
  const { hold, high } = sizeOf(f.kind, f.floor);
  const m = over(f.at);
  for (const e of f.mobs.values()) {
    try {
      const l = e.location;
      const y = l.y - f.at.y;
      if (U.dist2D(l, m) <= hold && y > 0.2 && y < high) continue;
      const [at] = spots(f, 1);
      if (!at) continue;
      U.particle(f.dim, f.kind.hue.burst, { x: l.x, y: l.y + 1, z: l.z });
      e.teleport(at);
      U.particle(f.dim, f.kind.hue.burst, { x: at.x, y: at.y + 1, z: at.z });
    } catch {
      /* ignore */
    }
  }
}

/** One tick of a fight. @param {Fight} f @param {number} tick */
function fightTick(f, tick) {
  f.t++;
  const floor = f.kind.floors[f.floor];
  if (f.state === "won") return wonTick(f);
  if (f.t % 5 === 0) {
    const rune = read(f.dim, f.at);
    if (rune === null) return callOff(f, false);
    const who = people(f);
    f.empty = who.length ? 0 : f.empty + 5;
    if (f.empty >= CFG.leaveAfter || peaceful()) return callOff(f);
    if (f.t % 10 === 0 && f.state === "wave") {
      const left = standing(f) + f.rising.length;
      for (const p of who) U.actionbar(p, `${f.kind.dark}${floor.name} §8| §7wave ${f.wave} of ${floor.waves.length} §8| §f${left} §7left`);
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
      Necro.circle(f.dim, over(f.at), floor.boss === "lich" ? 4.5 : 2.7, floor.boss === "lich" ? Necro.GREEN : Necro.BLUE);
      U.sound(f.dim, floor.boss === "lich" ? "zt.lich.summon" : "zt.necromancer.summon", over(f.at), 2, 0.8);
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
      f.boss = (floor.boss === "lich" ? Lich : Necro).raise(f.dim, over(f.at), f.at, [Necro.TOWER_TAG]);
      f.bossId = f.boss?.id ?? "";
    } else if (f.t === CFG.bossClimb + CFG.climb && floor.waves.length) sendWave(f);
    standing(f);
    if (f.bossDead) win(f);
    // (gone, but nobody killed him)
    else if (f.t > CFG.bossClimb && !U.isValid(f.boss) && ++f.lost > 60) callOff(f);
  }
}

/** The Necromancer or the Lich died: was he some tower's? @param {string} id */
export function onBossDied(id) {
  for (const f of fights.values()) if (f.bossId && f.bossId === id) f.bossDead = true;
}

// ---------------------------------------------------------------- a floor won
/** @param {Fight} f */
function win(f) {
  const { kind } = f;
  const floor = kind.floors[f.floor];
  const top = isTop(kind, f.floor);
  f.state = "won";
  f.t = 0;
  for (const e of f.mobs.values()) Necro.crumble(e);
  f.mobs.clear();
  setPhase(f.dim, f.at, kind, f.floor, PHASE.WON);
  U.sound(f.dim, "zt.dungeon.cleared", over(f.at), 2, kind.pitch);
  for (const p of people(f)) {
    banner(p, kind.light + (top ? "The tower is yours" : `Floor ${f.floor + 1} cleared`),
      top ? `§7${kind.lord} is no more` : floor.boss ? "§7The Necromancer is no more: the gate falls" : "§7The gate falls");
    try {
      p.addExperience(floor.xp);
    } catch {
      /* ignore */
    }
  }
}

/** The gates still standing round a rune. @param {Dimension} dim @param {Vector3} at @param {Kind} kind @returns {Vector3[]} */
function gatesOf(dim, at, kind) {
  try {
    const found = dim.getBlocks(new BlockVolume({ x: at.x - 12, y: at.y + 1, z: at.z - 12 }, { x: at.x + 12, y: at.y + 4, z: at.z + 12 }),
      { includeTypes: [kind.gate] }, true);
    return [...found.getBlockLocationIterator()].map((p) => ({ x: p.x, y: p.y, z: p.z }));
  } catch {
    return [];
  }
}
/** Turns a floor's gate to dust: one row of it, or all. @param {Dimension} dim @param {Vector3} at @param {Kind} kind @param {number} [row] */
function dropGate(dim, at, kind, row) {
  const bars = gatesOf(dim, at, kind).filter((g) => row === undefined || g.y === at.y + 1 + row);
  for (const g of bars) {
    try {
      dim.setBlockType(g, "minecraft:air");
    } catch {
      continue;
    }
    U.particle(dim, kind.dust, { x: g.x + 0.5, y: g.y + 0.5, z: g.z + 0.5 });
  }
  if (bars.length) U.sound(dim, "zt.dungeon.gate", over(bars[Math.floor(bars.length / 2)]), 2, kind.pitch);
}

/** @param {Fight} f */
function wonTick(f) {
  const { boss } = f.kind.floors[f.floor];
  if (!isTop(f.kind, f.floor)) {
    if (f.t === CFG.gateAt) U.sound(f.dim, "zt.dungeon.gate_open", over(f.at), 2, f.kind.pitch);
    for (let row = 0; row < 4; row++) if (f.t === CFG.gateAt + row * CFG.gateRow) dropGate(f.dim, f.at, f.kind, row);
  }
  const due = boss === "lich" ? CFG.lichChestAt : boss ? CFG.bossChestAt : CFG.chestAt;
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
  leaveChest(f.dim, f.at, f.kind, f.floor);
}

/** @param {any[]} row @returns {ItemStack | undefined} */
function stackOf([name, lo, hi, , enchants]) {
  try {
    // (a book of the Nether Reinforced Enchantment Table's: any, up to a level)
    if (name === "nether_book") return Enchants.found(enchants.best);
    if (name === "sling_book") return Enchants.found(enchants.best, Enchants.SLING);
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
/** What's in a floor's chest this time. @param {number} floor @param {Kind} [kind] @returns {ItemStack[]} */
export function treasure(floor, kind = DUNGEON) {
  const { rolls, sure, some } = kind.loot[floor];
  const picks = [...sure];
  const total = some.reduce((n, r) => n + r[3], 0);
  for (let i = U.randInt(...rolls); i > 0; i--) {
    let r = Math.random() * total;
    picks.push(some.find((row) => (r -= row[3]) < 0) ?? some[0]);
  }
  return /** @type {ItemStack[]} */ (picks.map(stackOf).filter(Boolean));
}

/** A chest on the rune (or beside it, if something's been put there), or else its treasure on the floor. @param {Dimension} dim @param {Vector3} at @param {Kind} kind @param {number} floor */
function leaveChest(dim, at, kind, floor) {
  const items = treasure(floor, kind);
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const p = { x: at.x + dx, y: at.y + 1, z: at.z + dz };
    try {
      const b = dim.getBlock(p);
      // (the Dread Tower's last floor is open to the sky, and it snows there)
      if (!b?.isAir && b?.typeId !== "minecraft:snow_layer") continue;
      dim.setBlockType(p, "minecraft:chest");
      const c = dim.getBlock(p)?.getComponent("minecraft:inventory")?.container;
      if (!c) continue;
      const slots = Array.from({ length: c.size }, (_, i) => i);
      for (const it of items) c.setItem(slots.splice(Math.floor(Math.random() * slots.length), 1)[0], it);
    } catch {
      continue;
    }
    U.particle(dim, kind.won, { x: p.x + 0.5, y: p.y + 0.1, z: p.z + 0.5 });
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
