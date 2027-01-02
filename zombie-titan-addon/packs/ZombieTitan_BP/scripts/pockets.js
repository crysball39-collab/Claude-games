// What somebody has with them, and the menus that deal with it: the Nether Reinforced Enchantment Table's
// and the anvil's (enchant_table.js), the Block Extractor's and the smithing table's (gilded.js).
import { GameMode, system } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import * as Enchants from "./enchants.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").ItemStack} ItemStack */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** Something somebody has with them: in a slot of their bag (slot), or on them (worn). @typedef {{ item: ItemStack, slot?: number, worn?: string }} Thing */

// ---------------------------------------------------------------- what somebody has
/** @param {Player} p */
export const bag = (p) => p.getComponent("minecraft:inventory")?.container;
const WORN = ["Head", "Chest", "Legs", "Feet", "Offhand"];

/** What somebody has with them that will do: what's in their hand first, then what they wear, then the rest. @param {Player} p @param {(item: ItemStack) => boolean} ok @returns {Thing[]} */
export function things(p, ok) {
  /** @type {Thing[]} */
  const out = [];
  const c = bag(p);
  const hand = p.selectedSlotIndex;
  const at = (/** @type {number} */ slot) => {
    const item = c?.getItem(slot);
    if (item && ok(item)) out.push({ item, slot });
  };
  at(hand);
  const eq = p.getComponent("minecraft:equippable");
  for (const worn of WORN) {
    const item = eq?.getEquipment(/** @type {any} */ (worn));
    if (item && ok(item)) out.push({ item, worn });
  }
  for (let i = 0; i < (c?.size ?? 0); i++) if (i !== hand) at(i);
  return out;
}
/** What's in its place now. @param {Player} p @param {Thing} t @returns {ItemStack | undefined} */
export const now = (p, t) => (t.worn ? p.getComponent("minecraft:equippable")?.getEquipment(/** @type {any} */ (t.worn)) : bag(p)?.getItem(t.slot ?? 0));
/** @param {Player} p @param {Thing} t @param {ItemStack | undefined} item */
export function put(p, t, item) {
  if (t.worn) p.getComponent("minecraft:equippable")?.setEquipment(/** @type {any} */ (t.worn), item);
  else bag(p)?.setItem(t.slot ?? 0, item);
}
/** Is it the thing it was, when they chose? @param {ItemStack | undefined} a @param {ItemStack} b @returns {a is ItemStack} */
export const same = (a, b) => !!a && a.typeId === b.typeId && a.nameTag === b.nameTag && JSON.stringify(Enchants.read(a)) === JSON.stringify(Enchants.read(b))
  && JSON.stringify(Enchants.own(a)) === JSON.stringify(Enchants.own(b));

/** @param {Player} p */
export const free = (p) => p.getGameMode() === GameMode.Creative;
/** @param {Player} p @param {string} id */
export function count(p, id) {
  const c = bag(p);
  let n = 0;
  for (let i = 0; i < (c?.size ?? 0); i++) {
    const it = c?.getItem(i);
    if (it?.typeId === id) n += it.amount;
  }
  return n;
}
/** Takes some of a thing out of their bag, from the hand first. @param {Player} p @param {string} id @param {number} n @returns {number} how many were wanting */
export function spend(p, id, n) {
  const c = bag(p);
  const hand = p.selectedSlotIndex;
  const slots = Array.from({ length: c?.size ?? 0 }, (_, i) => i).sort((a, b) => Number(b === hand) - Number(a === hand));
  for (const i of slots) {
    if (n <= 0) break;
    const it = c?.getItem(i);
    if (it?.typeId !== id) continue;
    const some = Math.min(n, it.amount);
    n -= some;
    if (some === it.amount) c?.setItem(i, undefined);
    else {
      it.amount -= some;
      c?.setItem(i, it);
    }
  }
  return n;
}
/** Into their bag, or at their feet. @param {Player} p @param {ItemStack} item */
export function hand(p, item) {
  const left = bag(p)?.addItem(item);
  if (left) p.dimension.spawnItem(left, p.location);
}

/** What a thing's called: the game's own name for it doesn't reach a menu's buttons. @param {ItemStack} item */
export function named(item) {
  const book = Enchants.bookOf(item.typeId);
  if (book) return `${Enchants.label(book.id, book.level)} book`;
  return item.nameTag || Enchants.title(item.typeId.replace(/^\w+:/, ""));
}
const METAL = { wooden: "wood", golden: "gold" };
/** Its picture, for a button. @param {string} id @returns {string | undefined} */
export function picture(id) {
  const book = Enchants.bookOf(id);
  if (book) return `textures/items/zt_book_${book.id}`;
  const own = /^zt:((?:glowite|obsidian|hazmat|gilded)_\w+|everest|dark_fists|slingshot)$/.exec(id);
  if (own) return `textures/items/zt_${own[1]}`;
  const m = /^minecraft:(?:(wooden|stone|copper|iron|golden|diamond|netherite|leather|chainmail|turtle)_)?(sword|pickaxe|axe|shovel|hoe|spear|helmet|chestplate|leggings|boots|bow|crossbow|trident|mace|book)$/.exec(id);
  if (!m) return undefined;
  const of = m[1] ? (/** @type {Record<string, string>} */ (METAL)[m[1]] ?? m[1]) : "";
  if (m[2] === "spear") return `textures/items/spear/${of}_spear`;
  if (m[2] === "book") return "textures/items/book_normal";
  return `textures/items/${of ? `${of}_` : ""}${m[2]}${/bow$/.test(m[2]) ? "_standby" : ""}`;
}

// ---------------------------------------------------------------- the menus
/** Who has one open, and since when: a tap held down is many. @type {Map<string, number>} */
const opened = new Map();
/** Did they tap (or shut a menu) just now? @param {Player} p */
export function busy(p) {
  const at = opened.get(p.id) ?? -99;
  opened.set(p.id, system.currentTick);
  return system.currentTick - at < 10;
}

/** @typedef {{ text: string, icon?: string, then?: () => void }} Choice */
/** @param {Player} p @param {string} title @param {string} body @param {Choice[]} choices @param {() => void} [shut] what then, if they close it */
export function menu(p, title, body, choices, shut) {
  const form = new ActionFormData().title(title).body(body);
  for (const c of choices) form.button(c.text, c.icon);
  form.show(p).then((r) => {
    opened.set(p.id, system.currentTick);
    if (!p.isValid) return;
    const c = r.canceled || r.selection === undefined ? undefined : choices[r.selection];
    if (c?.then) c.then();
    else shut?.();
  }).catch((err) => U.trouble(`the menu "${title}"`, err));
}

/** Is it still there, and are they? @param {Player} p @param {Dimension} dim @param {Vector3} at @param {RegExp} what @param {number} [reach] */
export function near(p, dim, at, what, reach = 8) {
  try {
    return p.dimension.id === dim.id && U.len(U.sub(p.location, at)) <= reach && what.test(dim.getBlock(at)?.typeId ?? "");
  } catch {
    return false;
  }
}

/** @param {string} id */
export function forget(id) {
  opened.delete(id);
}
