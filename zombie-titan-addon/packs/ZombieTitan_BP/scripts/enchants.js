// The enchants of the Nether Reinforced Enchantment Table, and the Slingshot's own: what each of them is, what it goes on, and
// how a thing carries it. The game lets no pack add to its own enchantments, so these are written on
// the item itself, twice: under its name, where anyone can read them (its lore), and in a note that
// only scripts see (a dynamic property). If an anvil or anything else loses the one, the other tells.
//
// So that it shimmers like anything enchanted, what has none of the game's own enchantments gets
// Unbreaking I along with ours (it's reinforced, after all); and when a grindstone takes the game's
// enchantments off a thing, ours go with them.
//
// What they do: enchant_powers.js (the Slingshot's: slingshot.js). The table, the books and the anvil: enchant_table.js.
import { EnchantmentTypes, ItemStack } from "@minecraft/server";

/** What sort of thing something is, to an enchant. @typedef {"blade" | "bow" | "sling" | "head" | "chest" | "legs" | "feet"} Sort */
/** What a thing carries: each enchant's id, and its level. @typedef {Record<string, number>} Levels */
/**
 * name: as it's written; max: its highest level; on: what it goes on; color: its name's, and ink: on a menu's pale buttons;
 * on a thing it takes the place of `instead` (the game's own enchantments), and brings `real` with it (one of the game's
 * own, that it builds on); brief, what: what it does, in a few words, and at a level
 * @typedef {{ name: string, max: number, on: Sort[], color: string, ink: string, instead?: string[], real?: string, brief: string,
 *   what: (level: number) => string }} Enchant
 */

/** @type {Sort[]} */
const ARMOR = ["head", "chest", "legs", "feet"];
/** The game's own four kinds of protection: a piece of armor takes one kind only. */
const WARDS = ["protection", "fire_protection", "blast_protection", "projectile_protection"];

/** What each does at each level, from the first on; and the Elite Protections, for every level on each piece. */
export const POWER = {
  // soul fire: how long it burns (ticks), and what it does each second (Fire Aspect: 1)
  soul_aspect: [{ ticks: 80, damage: 2 }, { ticks: 160, damage: 2 }],
  // how often a blow sets it off; how many more enemies it leaps to, how much of the blow each of them takes; how long it stuns (ticks)
  electrical: [{ chance: 0.3, more: 4, share: 0.6, stun: 60 }, { chance: 0.45, more: 7, share: 0.8, stun: 100 }],
  // on top of the game's own enchantment of that level: how much less of what's left gets through, of anything; of its own kind of harm
  ward: 0.03,
  special: 0.05,
  // how far about the feet lava sets (as water does for Frost Walker)
  lava_walker: [{ reach: 3 }, { reach: 4 }],
  // how much faster
  agile: [{ faster: 0.2 }, { faster: 0.4 }, { faster: 0.6 }],
  // how much harder a slingshot's shot hits (in half hearts)
  force: [{ more: 1 }, { more: 2 }, { more: 3 }],
};

const percent = (/** @type {number} */ n) => `${Math.round(n * 100)}%`;
/** @param {string} name @param {string} real @param {string} harm @returns {Enchant} */
const elite = (name, real, harm) => ({
  name, max: 4, on: ARMOR, color: "§6", ink: "§5", real, brief: `${title(real)}, and more`,
  what: (l) => `${title(real)} ${roman(l)}, and ${percent((real === "protection" ? POWER.ward : POWER.special) * l)} off whatever ${harm} still gets through`,
});

/** All of them, in the order they're listed. @type {Record<string, Enchant>} */
export const ENCHANTS = {
  soul_aspect: {
    name: "Soul Aspect", max: 2, on: ["blade"], color: "§b", ink: "§3", instead: ["fire_aspect"], brief: "Sets enemies on soul fire",
    what: (l) => `Sets what it hits on soul fire for ${POWER.soul_aspect[l - 1].ticks / 20} seconds: twice as hot as Fire Aspect, and even what fire can't hurt burns`,
  },
  electrical: {
    name: "Electrical", max: 2, on: ["blade", "bow"], color: "§e", ink: "§1", brief: "Leaps on to more, and stuns",
    what: (l) => {
      const p = POWER.electrical[l - 1];
      return `${percent(p.chance)} of hits leap on to ${p.more} more enemies, and stun them all for ${p.stun / 20} seconds`;
    },
  },
  elite_protection: elite("Elite Protection", "protection", "damage"),
  elite_fire_protection: elite("Elite Fire Protection", "fire_protection", "fire damage"),
  elite_blast_protection: elite("Elite Blast Protection", "blast_protection", "blast damage"),
  elite_projectile_protection: elite("Elite Projectile Protection", "projectile_protection", "arrow damage"),
  lava_walker: {
    name: "Lava Walker", max: 2, on: ["feet"], color: "§c", ink: "§4", brief: "Turns lava to obsidian",
    what: (l) => `Lava turns to obsidian ${POWER.lava_walker[l - 1].reach} blocks around your feet as you walk on it (crouch, and it doesn't)`,
  },
  agile: {
    name: "Agile", max: 3, on: ["feet"], color: "§a", ink: "§2", brief: "Makes you faster",
    what: (l) => `You walk, sprint, sneak and swim ${percent(POWER.agile[l - 1].faster)} faster`,
  },
  force: {
    name: "Force", max: 3, on: ["sling"], color: "§c", ink: "§4", brief: "Shots hit harder",
    what: (l) => `Each shot does ${["half a heart", "1 heart", "1.5 hearts"][POWER.force[l - 1].more - 1]} more damage`,
  },
  ricochet: {
    name: "Ricochet", max: 4, on: ["sling"], color: "§3", ink: "§1", brief: "Shots bounce off blocks",
    what: (l) => `A shot bounces off solid blocks ${["once", "twice", "3 times", "4 times"][l - 1]}`,
  },
  shatter: {
    name: "Shatter", max: 1, on: ["sling"], color: "§d", ink: "§5", brief: "Shots break into 5 splinters",
    what: () => "Where a shot ends it breaks into 5 splinters, which fly on and do half as much damage as the ammo",
  },
};
/** Their ids; the Slingshot's own; and the rest, which turn up in the Nether. */
export const IDS = Object.keys(ENCHANTS);
export const SLING = IDS.filter((id) => ENCHANTS[id].on.includes("sling"));
const NETHER = IDS.filter((id) => !SLING.includes(id));

// ---------------------------------------------------------------- what they're called
const ROMAN = ["", "I", "II", "III", "IV", "V"];
/** @param {number} n */
export function roman(n) {
  return ROMAN[n] ?? String(n);
}
/** "fire_protection" -> "Fire Protection". @param {string} id */
export function title(id) {
  return id.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}
/** "Soul Aspect II"; what has one level only goes without: "Shatter". @param {string} id @param {number} level */
export const label = (id, level) => (ENCHANTS[id].max > 1 ? `${ENCHANTS[id].name} ${roman(level)}` : ENCHANTS[id].name);
/** The same, in its color. @param {string} id @param {number} level */
export const colored = (id, level) => ENCHANTS[id].color + label(id, level);
/** All of them on a thing, in a row. @param {Levels} levels @param {string} [between] */
export const listed = (levels, between = "§7, ") => IDS.filter((id) => levels[id]).map((id) => colored(id, levels[id])).join(between);

/** How it's told what a sort of thing is. @type {Record<Sort, string>} */
export const SORTS = { blade: "a sword, an axe, a mace, a trident or a spear", bow: "a bow or a crossbow", sling: "a slingshot", head: "a helmet", chest: "a chestplate", legs: "leggings", feet: "boots" };
/** What an enchant goes on, in words. @param {string} id */
export function goesOn(id) {
  const on = ENCHANTS[id].on;
  return on === ARMOR ? "any piece of armor" : on.map((s) => SORTS[s]).join(", or ");
}

// ---------------------------------------------------------------- the books
const BOOK = "zt:enchanted_book_";
/** @param {string} id @param {number} level */
export const bookId = (id, level) => `${BOOK}${id}_${level}`;
/** What's in a book of these. @param {string | undefined} type @returns {{ id: string, level: number } | undefined} */
export function bookOf(type) {
  if (!type?.startsWith(BOOK)) return undefined;
  const id = type.slice(BOOK.length, -2);
  const level = Number(type.slice(-1));
  return ENCHANTS[id] && level >= 1 && level <= ENCHANTS[id].max ? { id, level } : undefined;
}

/** How often a level turns up in what's found: the higher, the rarer. */
const TURNS_UP = [0, 6, 3, 2, 1];
/** A book found somewhere, with any of them. @param {number} best the highest level it may be @param {string[]} [ids] which of them (the Slingshot's aren't found in the Nether) @returns {ItemStack} */
export function found(best, ids = NETHER) {
  const id = ids[Math.floor(Math.random() * ids.length)];
  const top = Math.min(best, ENCHANTS[id].max);
  let r = Math.random() * TURNS_UP.slice(1, top + 1).reduce((a, b) => a + b, 0);
  let level = 1;
  while (level < top && (r -= TURNS_UP[level]) >= 0) level++;
  return new ItemStack(bookId(id, level), 1);
}

// ---------------------------------------------------------------- what goes on what
/** @type {[RegExp, Sort][]} */
const BY_NAME = [[/_boots$/, "feet"], [/_leggings$/, "legs"], [/_chestplate$/, "chest"], [/_helmet$/, "head"], [/[:_](cross)?bow$/, "bow"], [/[:_]slingshot$/, "sling"],
  [/_sword$|_axe$|_spear$|[:_](mace|trident)$/, "blade"]];
/** The game's names for where an enchantment goes. @type {Record<string, Sort>} */
const BY_SLOT = { ArmorFeet: "feet", ArmorLegs: "legs", ArmorTorso: "chest", ArmorHead: "head", Bow: "bow", Crossbow: "bow", Sword: "blade", Axe: "blade", Spear: "blade", MeleeSpear: "blade" };

/** @param {ItemStack} item */
function enchantable(item) {
  try {
    return item.getComponent("minecraft:enchantable");
  } catch {
    return undefined;
  }
}
/** What sort of thing it is; undefined: nothing to enchant. @param {ItemStack | undefined} item @returns {Sort | undefined} */
export function sortOf(item) {
  const c = item && enchantable(item);
  if (!c) return undefined;
  const named = BY_NAME.find(([like]) => like.test(item.typeId));
  if (named) return named[1];
  try {
    for (const slot of c.slots) if (BY_SLOT[slot]) return BY_SLOT[slot];
  } catch {
    /* it doesn't say */
  }
  return undefined;
}
/** Does an enchant go on a thing? @param {string} id @param {ItemStack | undefined} item */
export function fits(id, item) {
  const sort = sortOf(item);
  return !!sort && ENCHANTS[id].on.includes(sort);
}

// ---------------------------------------------------------------- reading them off a thing
const NOTE = "zt:enchants";
const LINES = new Map(IDS.map((id) => [ENCHANTS[id].name, id]));
/** One of our lines? @param {string} line @returns {{ id: string, level: number } | undefined} */
function parse(line) {
  const m = /^(.+?)(?: (I|II|III|IV|V))?$/.exec(line.replace(/§./g, "").trim());
  const id = m && LINES.get(m[1]);
  // (only what has one level goes without)
  if (!id || (!m[2] && ENCHANTS[id].max > 1)) return undefined;
  return { id, level: m[2] ? Math.min(ROMAN.indexOf(m[2]), ENCHANTS[id].max) : 1 };
}

/** @param {ItemStack} item @returns {string[]} */
function lore(item) {
  try {
    return item.getLore();
  } catch {
    return [];
  }
}
/** The game's own enchantments on a thing: their names, and their levels. @param {ItemStack} item @returns {Levels} */
export function own(item) {
  /** @type {Levels} */
  const out = {};
  try {
    for (const e of enchantable(item)?.getEnchantments() ?? []) out[e.type.id.replace("minecraft:", "")] = e.level;
  } catch {
    /* none */
  }
  return out;
}
/** The note on it. real: it had enchantments of the game's own too when it was written. @param {ItemStack} item @returns {{ levels: Levels, real: boolean } | undefined} */
function noted(item) {
  try {
    const raw = item.getDynamicProperty(NOTE);
    if (typeof raw !== "string") return undefined;
    const { real, ...said } = JSON.parse(raw);
    /** @type {Levels} */
    const levels = {};
    for (const id of IDS) if (said[id] >= 1) levels[id] = Math.min(Math.floor(said[id]), ENCHANTS[id].max);
    return { levels, real: !!real };
  } catch {
    return undefined;
  }
}

/** What a thing carries of them, and whether that has to be written anew. @param {ItemStack} item @returns {{ levels: Levels, amiss: boolean }} */
function look(item) {
  /** @type {Levels} */
  const told = {};
  for (const line of lore(item)) {
    const e = parse(line);
    if (e) told[e.id] = Math.max(told[e.id] ?? 0, e.level);
  }
  const note = noted(item);
  // (a grindstone's been at it)
  if (note?.real && !Object.keys(own(item)).length) return { levels: {}, amiss: true };
  if (!note) return { levels: told, amiss: Object.keys(told).length > 0 };
  /** @type {Levels} */
  const levels = {};
  let amiss = false;
  for (const id of IDS) {
    const a = told[id] ?? 0;
    const b = note.levels[id] ?? 0;
    if (a !== b) amiss = true;
    if (a || b) levels[id] = Math.max(a, b);
  }
  return { levels, amiss };
}
/** What a thing carries of them. @param {ItemStack | undefined} item @returns {Levels} */
export function read(item) {
  return item ? look(item).levels : {};
}
/** The same thing with its lines and its note set right, if they weren't. @param {ItemStack | undefined} item @returns {ItemStack | undefined} */
export function mended(item) {
  if (!item) return undefined;
  const { levels, amiss } = look(item);
  return amiss ? write(item, levels) : undefined;
}

// ---------------------------------------------------------------- writing them on it
/** @param {ItemStack} item @param {string} id @param {number} level */
function give(item, id, level) {
  try {
    const type = EnchantmentTypes.get(id);
    const c = enchantable(item);
    if (type && c) c.addEnchantment({ type, level: Math.min(level, type.maxLevel) });
  } catch {
    /* it won't take it */
  }
}
/** @param {ItemStack} item @param {string} id */
function strip(item, id) {
  try {
    enchantable(item)?.removeEnchantment(id);
  } catch {
    /* it hadn't got it */
  }
}

/** What of the game's own an enchant takes the place of, on a thing. @param {string} id @param {ItemStack} item @returns {string[]} */
export function displaces(id, item) {
  const { instead = [], real } = ENCHANTS[id];
  const has = own(item);
  return [...instead, ...(real ? WARDS.filter((w) => w !== real) : [])].filter((w) => has[w]);
}

/** Puts them on a thing, instead of whatever it had of them. It's the same thing, changed. @param {ItemStack} item @param {Levels} levels @returns {ItemStack} */
export function write(item, levels) {
  const ids = IDS.filter((id) => levels[id]);
  for (const id of ids) {
    for (const old of displaces(id, item)) strip(item, old);
    const real = ENCHANTS[id].real;
    if (real && (own(item)[real] ?? 0) < levels[id]) give(item, real, levels[id]);
  }
  if (ids.length && !Object.keys(own(item)).length) give(item, "unbreaking", 1);
  relore(item, others(item), levels);
  try {
    /** @type {Record<string, number>} */
    const note = Object.fromEntries(ids.map((id) => [id, levels[id]]));
    if (Object.keys(own(item)).length) note.real = 1;
    item.setDynamicProperty(NOTE, ids.length ? JSON.stringify(note) : undefined);
  } catch {
    /* its lines will do */
  }
  return item;
}

/** What else is written under a thing's name. @param {ItemStack} item */
export const others = (item) => lore(item).filter((l) => !parse(l));
/** Writes something else under a thing's name, below its enchants. @param {ItemStack} item @param {string[]} lines @param {Levels} [levels] */
export function relore(item, lines, levels = read(item)) {
  try {
    item.setLore([...IDS.filter((id) => levels[id]).map((id) => "§r" + colored(id, levels[id])), ...lines]);
  } catch {
    /* it can't be written on */
  }
}

// ---------------------------------------------------------------- one more
/** A thing's enchants, with one at a level. @param {Levels} has @param {string} id @param {number} level @returns {Levels} */
export function including(has, id, level) {
  const levels = { ...has, [id]: level };
  // (one kind of protection on each piece of armor)
  if (ENCHANTS[id].real) for (const o of IDS) if (o !== id && ENCHANTS[o].real) delete levels[o];
  return levels;
}
/**
 * The level an anvil makes of what a thing has, and a book: two of the same level make the next one. 0: it has as good a one already.
 * @param {number} old @param {string} id @param {number} level
 */
export function joined(old, id, level) {
  const now = old === level ? level + 1 : level;
  return now > old && now <= ENCHANTS[id].max ? now : 0;
}
