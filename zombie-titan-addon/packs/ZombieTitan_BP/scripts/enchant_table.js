// The Nether Reinforced Enchantment Table. A tap on it opens its menu: what to enchant (what's in the
// hand, if it can be; else a list of what they have with them), with what, and how high. It takes levels
// and lapis lazuli. A plain book takes any of the enchants too, and what's in a book goes on a thing at
// the game's own anvils. The game's screen there knows nothing of these books, so whoever taps an anvil
// with one in hand, or with one in their bag and something it goes on, gets this pack's menu instead;
// crouching, or on the next tap after that, it's the anvil's own.
//
// The open book that hangs over a table is a mob (zt:nether_book): the table sees to it that it's there.
import { BlockPermutation, GameMode, ItemStack, system, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import * as Enchants from "./enchants.js";
import * as Soul from "./soul_lava.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Block} Block */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {Enchants.Levels} Levels */
/** Something somebody has with them: in a slot of their bag (slot), or on them (worn). @typedef {{ item: ItemStack, slot?: number, worn?: string }} Thing */

export const TABLE = "zt:nether_enchanting_table";
export const BOOK = "zt:nether_book";
const NAME = "Nether Reinforced Enchantment Table";
const LAPIS = "minecraft:lapis_lazuli";
const PLAIN = "minecraft:book";

/** What each level costs, in levels. A higher one costs the difference to somebody who has a lower one. @type {Record<string, number[]>} */
export const PRICE = {
  soul_aspect: [8, 16], electrical: [10, 20], elite_protection: [6, 12, 18, 25], elite_fire_protection: [5, 10, 15, 20],
  elite_blast_protection: [5, 10, 15, 20], elite_projectile_protection: [5, 10, 15, 20], lava_walker: [10, 18], agile: [6, 12, 20],
};
export const CFG = {
  // lapis lazuli for each level; the least levels anything costs; what a book costs at an anvil, of all that
  lapis: 3, least: 3, anvil: 1 / 3,
  // how often an anvil wears; how far off somebody may be by the time they've chosen; how near they open the book
  wear: 0.12, reach: 8, opens: 4,
  // how long, after somebody's shut this menu at an anvil, a tap opens the anvil's own (ticks)
  pass: 200,
  // what now and then leaves a book, killed by a player: how often, and how high a level at most
  drops: /** @type {Record<string, [number, number]>} */ ({
    "minecraft:blaze": [0.03, 2], "minecraft:wither_skeleton": [0.05, 2], "minecraft:ghast": [0.08, 3], "minecraft:magma_cube": [0.01, 1],
    "minecraft:piglin_brute": [0.1, 3], "minecraft:hoglin": [0.02, 1], "minecraft:zoglin": [0.04, 2],
  }),
};

/** @param {string} id @param {number} level @param {number} [had] what it had of it before */
export const price = (id, level, had = 0) => Math.max(CFG.least, PRICE[id][level - 1] - (had ? PRICE[id][had - 1] : 0));
/** At an anvil. @param {string} id @param {number} level */
export const mergePrice = (id, level) => Math.max(1, Math.ceil(PRICE[id][level - 1] * CFG.anvil));

// ---------------------------------------------------------------- what somebody has
/** @param {Player} p */
const bag = (p) => p.getComponent("minecraft:inventory")?.container;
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
const now = (p, t) => (t.worn ? p.getComponent("minecraft:equippable")?.getEquipment(/** @type {any} */ (t.worn)) : bag(p)?.getItem(t.slot ?? 0));
/** @param {Player} p @param {Thing} t @param {ItemStack | undefined} item */
function put(p, t, item) {
  if (t.worn) p.getComponent("minecraft:equippable")?.setEquipment(/** @type {any} */ (t.worn), item);
  else bag(p)?.setItem(t.slot ?? 0, item);
}
/** Is it the thing it was, when they chose? @param {ItemStack | undefined} a @param {ItemStack} b */
const same = (a, b) => !!a && a.typeId === b.typeId && a.nameTag === b.nameTag && JSON.stringify(Enchants.read(a)) === JSON.stringify(Enchants.read(b))
  && JSON.stringify(Enchants.own(a)) === JSON.stringify(Enchants.own(b));

/** @param {Player} p */
const free = (p) => p.getGameMode() === GameMode.Creative;
/** @param {Player} p @param {string} id */
function count(p, id) {
  const c = bag(p);
  let n = 0;
  for (let i = 0; i < (c?.size ?? 0); i++) {
    const it = c?.getItem(i);
    if (it?.typeId === id) n += it.amount;
  }
  return n;
}
/** @param {Player} p @param {string} id @param {number} n */
function spend(p, id, n) {
  const c = bag(p);
  for (let i = 0; i < (c?.size ?? 0) && n > 0; i++) {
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
}
/** Into their bag, or at their feet. @param {Player} p @param {ItemStack} item */
function hand(p, item) {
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
/** Its picture, for a button. @param {ItemStack} item @returns {string | undefined} */
export function picture(item) {
  const id = item.typeId;
  const book = Enchants.bookOf(id);
  if (book) return `textures/items/zt_book_${book.id}`;
  const own = /^zt:((?:glowite|obsidian|hazmat)_\w+|everest|dark_fists)$/.exec(id);
  if (own) return `textures/items/zt_${own[1]}`;
  const m = /^minecraft:(?:(wooden|stone|copper|iron|golden|diamond|netherite|leather|chainmail|turtle)_)?(sword|axe|spear|helmet|chestplate|leggings|boots|bow|crossbow|trident|mace|book)$/.exec(id);
  if (!m) return undefined;
  const of = m[1] ? (/** @type {Record<string, string>} */ (METAL)[m[1]] ?? m[1]) : "";
  if (m[2] === "spear") return `textures/items/spear/${of}_spear`;
  if (m[2] === "book") return "textures/items/book_normal";
  return `textures/items/${of ? `${of}_` : ""}${m[2]}${/bow$/.test(m[2]) ? "_standby" : ""}`;
}

// ---------------------------------------------------------------- the menu
/** Who has one open, and since when: a tap held down is many. @type {Map<string, number>} */
const opened = new Map();
/** @param {Player} p */
function busy(p) {
  const at = opened.get(p.id) ?? -99;
  opened.set(p.id, system.currentTick);
  return system.currentTick - at < 10;
}

/** @typedef {{ text: string, icon?: string, then?: () => void }} Choice */
/** @param {Player} p @param {string} title @param {string} body @param {Choice[]} choices @param {() => void} [shut] what then, if they close it */
function menu(p, title, body, choices, shut) {
  const form = new ActionFormData().title(title).body(body);
  for (const c of choices) form.button(c.text, c.icon);
  form.show(p).then((r) => {
    opened.set(p.id, system.currentTick);
    if (!p.isValid) return;
    const c = r.canceled || r.selection === undefined ? undefined : choices[r.selection];
    if (c?.then) c.then();
    else shut?.();
  }).catch((err) => U.trouble("the enchanting menu", err));
}

/** Can a thing be enchanted here? @param {ItemStack} item */
const willDo = (item) => item.typeId === PLAIN || !!Enchants.sortOf(item);
/** @param {string} id @param {ItemStack} item */
const takes = (id, item) => item.typeId === PLAIN || Enchants.fits(id, item);
/** What they have to pay with. @param {Player} p */
const purse = (p) => (free(p) ? "§7(in Creative it costs nothing)" : `§7You have §a${p.level} level${p.level === 1 ? "" : "s"}§7 and §9${count(p, LAPIS)} lapis lazuli`);

/** Is it still there, and are they? @param {Player} p @param {Dimension} dim @param {Vector3} at @param {RegExp} what */
function near(p, dim, at, what) {
  try {
    return p.dimension.id === dim.id && U.len(U.sub(p.location, at)) <= CFG.reach && what.test(dim.getBlock(at)?.typeId ?? "");
  } catch {
    return false;
  }
}

/** Somebody tapped a table. @param {Player} p @param {Block} block */
export function open(p, block) {
  if (busy(p)) return;
  const at = { ...block.location };
  const dim = block.dimension;
  U.sound(dim, "item.book.page_turn", at, 0.8, U.rand(0.8, 1));
  const held = things(p, willDo)[0];
  if (held?.slot === p.selectedSlotIndex) choose(p, dim, at, held);
  else pick(p, dim, at);
}

/** What to enchant. @param {Player} p @param {Dimension} dim @param {Vector3} at */
function pick(p, dim, at) {
  const all = things(p, willDo).slice(0, 24);
  menu(p, NAME, all.length ? `What do you want to enchant?\n${purse(p)}` : "Bring something to enchant: a sword, an axe, a mace, a trident, a spear, a bow, a crossbow, a piece of armor, or a plain book.\n\n"
    + "It takes experience levels and lapis lazuli.", [
    ...all.map((t) => ({ text: named(t.item) + tally(t.item), icon: picture(t.item), then: () => choose(p, dim, at, t) })),
    { text: "What can it do?", icon: "textures/items/zt_book_soul_aspect", then: () => explain(p, () => pick(p, dim, at)) },
  ]);
}
/** What it has on it already, on a button. @param {ItemStack} item */
function tally(item) {
  const has = Enchants.read(item);
  const ids = Enchants.IDS.filter((id) => has[id]);
  return ids.length ? "\n" + ids.map((id) => Enchants.ENCHANTS[id].ink + Enchants.label(id, has[id])).join("§8, ") : "";
}

/** All of them, told. @param {Player} p @param {() => void} back */
function explain(p, back) {
  const parts = Enchants.IDS.map((id) => {
    const e = Enchants.ENCHANTS[id];
    return `${e.color}${e.name} I${e.max > 1 ? ` to ${Enchants.roman(e.max)}` : ""}§r (${Enchants.goesOn(id)})\n§7${Enchants.roman(e.max)}: ${e.what(e.max)}.`;
  });
  menu(p, NAME, `${parts.join("\n\n")}\n\n§rTheir books go on a thing at an anvil: hold the book and tap it.`, [{ text: "Back", then: back }]);
}

/** With what. @param {Player} p @param {Dimension} dim @param {Vector3} at @param {Thing} t */
function choose(p, dim, at, t) {
  const has = Enchants.read(t.item);
  const name = named(t.item);
  const held = Enchants.listed(has);
  menu(p, NAME, `§r${name}${held ? `: ${held}` : ""}\n${purse(p)}`, [
    ...Enchants.IDS.filter((id) => takes(id, t.item)).map((id) => {
      const e = Enchants.ENCHANTS[id];
      return { text: `${e.ink}${e.name}\n§8${(has[id] ?? 0) >= e.max ? "It has the highest already" : e.brief}`, icon: `textures/items/zt_book_${id}`, then: () => level(p, dim, at, t, id) };
    }),
    { text: "Something else...", then: () => pick(p, dim, at) },
  ]);
}

/** How high. @param {Player} p @param {Dimension} dim @param {Vector3} at @param {Thing} t @param {string} id */
function level(p, dim, at, t, id) {
  const e = Enchants.ENCHANTS[id];
  const has = Enchants.read(t.item);
  const old = has[id] ?? 0;
  /** @type {Choice[]} */
  const choices = [];
  const lines = [];
  for (let l = old + 1; l <= e.max; l++) {
    const [xp, lapis] = [price(id, l, old), CFG.lapis * (l - old)];
    const cost = free(p) ? "" : p.level < xp ? `\n§4Needs ${xp} levels` : count(p, LAPIS) < lapis ? `\n§4Needs ${lapis} lapis lazuli` : `\n§8${xp} levels, ${lapis} lapis lazuli`;
    lines.push(`${e.color}${Enchants.roman(l)}§7: ${e.what(l)}.`);
    choices.push({ text: `${e.ink}${Enchants.label(id, l)}${cost}`, icon: `textures/items/zt_book_${id}`, then: () => enchant(p, dim, at, t, id, l) });
  }
  if (!choices.length) lines.push(`§7It has ${Enchants.colored(id, old)}§7 already: there's no higher one.`);
  const goes = t.item.typeId === PLAIN ? [] : gone(id, t.item);
  if (goes.length && choices.length) lines.push(`§cIt takes the place of ${goes.join(" and ")}.`);
  choices.push({ text: "Back", then: () => choose(p, dim, at, t) });
  menu(p, e.name, `${lines.join("\n")}\n\n${purse(p)}`, choices);
}
/** What an enchant takes the place of, on a thing. @param {string} id @param {ItemStack} item */
function gone(id, item) {
  const has = Enchants.read(item);
  const after = Enchants.including(has, id, 1);
  const own = Enchants.own(item);
  // (what an Elite one brought with it goes with it, unsaid)
  const theirs = Enchants.IDS.filter((o) => has[o] && !after[o]);
  const brought = theirs.map((o) => Enchants.ENCHANTS[o].real);
  return [...theirs.map((o) => Enchants.label(o, has[o])), ...Enchants.displaces(id, item).filter((w) => !brought.includes(w)).map((w) => `${Enchants.title(w)} ${Enchants.roman(own[w])}`)];
}

/** It's done, if all's as it was when they chose. @param {Player} p @param {Dimension} dim @param {Vector3} at @param {Thing} t @param {string} id @param {number} l */
function enchant(p, dim, at, t, id, l) {
  const item = now(p, t);
  if (!near(p, dim, at, /nether_enchanting_table$/)) return U.actionbar(p, "§cYou're too far from the table");
  if (!item || !same(item, t.item)) return U.actionbar(p, "§cYou don't have that there any more");
  const has = Enchants.read(item);
  const old = has[id] ?? 0;
  const [xp, lapis] = [price(id, l, old), CFG.lapis * (l - old)];
  if (!free(p)) {
    const short = p.level < xp ? `${xp} levels` : count(p, LAPIS) < lapis ? `${lapis} lapis lazuli` : "";
    if (short) {
      U.sound(dim, "note.bass", at, 0.6, 0.7);
      return U.actionbar(p, `§c${Enchants.label(id, l)} takes ${short}`);
    }
    p.addLevels(-xp);
  }
  const name = named(item);
  if (item.typeId === PLAIN) {
    if (item.amount > 1) {
      item.amount--;
      put(p, t, item);
      hand(p, new ItemStack(Enchants.bookId(id, l), 1));
    } else put(p, t, new ItemStack(Enchants.bookId(id, l), 1));
  } else put(p, t, Enchants.write(item, Enchants.including(has, id, l)));
  if (!free(p)) spend(p, LAPIS, lapis);
  U.sound(dim, "block.enchanting_table.use", at, 1, U.rand(0.8, 1));
  U.particle(dim, "zt:nether_runes_burst", { x: at.x + 0.5, y: at.y + 1.1, z: at.z + 0.5 });
  U.actionbar(p, `§f${name} §8» ${Enchants.colored(id, l)}`);
}

// ---------------------------------------------------------------- the anvil
const ANVIL = /^minecraft:(chipped_|damaged_|deprecated_)?anvil$/;
const WEARS = ["minecraft:anvil", "minecraft:chipped_anvil", "minecraft:damaged_anvil"];
/** Till when a tap on an anvil opens the anvil's own screen. @type {Map<string, number>} */
const passing = new Map();

/** A book and what it goes on. level: what that comes to @typedef {{ book: Thing, on: Thing, id: string, level: number }} Merge */
/** Everything somebody could merge. @param {Player} p @param {number} [slot] with the book in this slot only @returns {Merge[]} */
export function merges(p, slot) {
  const books = things(p, (item) => !!Enchants.bookOf(item.typeId));
  if (!books.length) return [];
  const gear = things(p, (item) => !!Enchants.sortOf(item));
  /** @type {Merge[]} */
  const out = [];
  /** @type {Set<string>} */
  const twice = new Set();
  for (const book of books) {
    const b = Enchants.bookOf(book.item.typeId);
    if (!b || (slot !== undefined && book.slot !== slot) || (slot === undefined && twice.has(book.item.typeId))) continue;
    twice.add(book.item.typeId);
    for (const on of gear) {
      const to = Enchants.fits(b.id, on.item) ? Enchants.joined(Enchants.read(on.item)[b.id] ?? 0, b.id, b.level) : 0;
      if (to) out.push({ book, on, id: b.id, level: to });
    }
    // two books alike make a better one
    const twin = books.find((o) => o !== book && o.item.typeId === book.item.typeId);
    if (twin && b.level < Enchants.ENCHANTS[b.id].max) out.push({ book, on: twin, id: b.id, level: b.level + 1 });
  }
  return out;
}

/** Somebody's about to use a block: if it's an anvil, and they have such a book, this is what they get. @param {import("@minecraft/server").PlayerInteractWithBlockBeforeEvent} ev */
export function atAnvil(ev) {
  const { block, player: p } = ev;
  if (!ANVIL.test(block.typeId) || p.isSneaking) return;
  const tick = system.currentTick;
  if (tick < (passing.get(p.id) ?? 0)) return;
  const book = Enchants.bookOf(ev.itemStack?.typeId);
  if (!book && !merges(p).length) return;
  ev.cancel = true;
  if (busy(p)) return;
  const at = { ...block.location };
  const dim = block.dimension;
  const slot = book ? p.selectedSlotIndex : undefined;
  system.run(() => {
    try {
      anvil(p, dim, at, slot);
    } catch (err) {
      U.trouble("an anvil", err);
    }
  });
}
/** @param {Player} p @param {Dimension} dim @param {Vector3} at @param {number} [slot] */
function anvil(p, dim, at, slot) {
  const all = merges(p, slot);
  const its = { text: "The anvil's own screen", icon: "textures/ui/anvil_icon", then: () => leave(p) };
  if (!all.length) {
    const b = Enchants.bookOf(bag(p)?.getItem(slot ?? 0)?.typeId);
    if (!b) return;
    menu(p, "Anvil", `${Enchants.colored(b.id, b.level)}§r goes on ${Enchants.goesOn(b.id)}.\n\nYou have nothing with you that it would make any better.`, [its, { text: "Close" }]);
    return;
  }
  const held = slot === undefined ? undefined : all[0];
  menu(p, "Anvil", `${held ? `What should your ${named(held.book.item)} go on?` : "You have enchanted books from the Nether. Which should go on what?"}\n${free(p) ? "§7(in Creative it costs nothing)" : `§7You have §a${p.level} level${p.level === 1 ? "" : "s"}`}`, [
    ...all.slice(0, 24).map((m) => {
      const xp = mergePrice(m.id, m.level);
      const book = Enchants.bookOf(m.book.item.typeId);
      const with_ = held || !book ? "" : ` + ${Enchants.label(book.id, book.level)}`;
      return {
        text: `${named(m.on.item)}${with_}\n${Enchants.ENCHANTS[m.id].ink}${Enchants.label(m.id, m.level)}${free(p) ? "" : p.level < xp ? `§4 (needs ${xp} levels)` : `§8 (${xp} level${xp === 1 ? "" : "s"})`}`,
        icon: picture(m.on.item), then: () => merge(p, dim, at, m),
      };
    }),
    its,
  ], () => leave(p));
}
/** @param {Player} p */
function leave(p) {
  passing.set(p.id, system.currentTick + CFG.pass);
  U.actionbar(p, "§7Tap the anvil again for its own screen");
}

/** @param {Player} p @param {Dimension} dim @param {Vector3} at @param {Merge} m */
function merge(p, dim, at, m) {
  const book = now(p, m.book);
  const on = now(p, m.on);
  if (!near(p, dim, at, ANVIL)) return U.actionbar(p, "§cYou're too far from the anvil");
  if (!book || !on || !same(book, m.book.item) || !same(on, m.on.item)) return U.actionbar(p, "§cYou don't have that there any more");
  const xp = mergePrice(m.id, m.level);
  if (!free(p)) {
    if (p.level < xp) {
      U.sound(dim, "note.bass", at, 0.6, 0.7);
      return U.actionbar(p, `§cThat takes ${xp} levels`);
    }
    p.addLevels(-xp);
  }
  const name = named(on);
  put(p, m.book, undefined);
  put(p, m.on, Enchants.bookOf(on.typeId) ? new ItemStack(Enchants.bookId(m.id, m.level), 1) : Enchants.write(on, Enchants.including(Enchants.read(on), m.id, m.level)));
  U.particle(dim, "zt:nether_runes_burst", { x: at.x + 0.5, y: at.y + 1.1, z: at.z + 0.5 });
  U.actionbar(p, `§f${name} §8» ${Enchants.colored(m.id, m.level)}`);
  if (free(p) || !U.chance(CFG.wear)) return U.sound(dim, "random.anvil_use", at, 0.8);
  try {
    const block = dim.getBlock(at);
    const next = block && WEARS[WEARS.indexOf(block.typeId) + 1];
    if (next) block.setPermutation(BlockPermutation.resolve(next, block.permutation.getAllStates()));
    else block?.setType("minecraft:air");
    U.sound(dim, next ? "random.anvil_use" : "random.anvil_break", at, 0.8);
  } catch {
    /* it holds, then */
  }
}

// ---------------------------------------------------------------- a book in the hand
/** Breaks a text into lines for the space under a thing's name. @param {string} text @param {number} [wide] */
function lines(text, wide = 40) {
  /** @type {string[]} */
  const out = [];
  for (const word of text.split(" ")) {
    const last = out.length - 1;
    if (last >= 0 && out[last].length + word.length < wide) out[last] += " " + word;
    else out.push(word);
  }
  return out;
}
/** What's written under a book's name. @param {string} id @param {number} level */
export const blurb = (id, level) => [
  ...lines(Enchants.ENCHANTS[id].what(level)).map((l) => "§r§7" + l),
  ...lines(`For ${Enchants.goesOn(id)}`).map((l) => "§r§8" + l),
  "§r§8Hold it, and tap an anvil",
];

/** What each player had in hand at the last look. @type {Map<string, string>} */
const hands = new Map();
/** Somebody's taken one of the books in hand: it's told what to do with it. @param {Player} p */
function lookAtHand(p) {
  const slot = p.getComponent("minecraft:equippable")?.getEquipmentSlot(/** @type {any} */ ("Mainhand"));
  let id;
  try {
    id = slot?.typeId;
  } catch {
    /* it's empty */
  }
  if (id === hands.get(p.id)) return;
  hands.set(p.id, id ?? "");
  const book = Enchants.bookOf(id);
  if (!book || !slot) return;
  U.actionbar(p, `${Enchants.colored(book.id, book.level)} §8» §7tap an anvil with it in hand`);
  const item = slot.getItem();
  if (!item || item.getLore().length) return;
  item.setLore(blurb(book.id, book.level));
  slot.setItem(item);
}
/** Somebody used one, with no anvil about. @param {Player} p @param {string} type */
export function onBookUsed(p, type) {
  const b = Enchants.bookOf(type);
  if (!b || busy(p)) return;
  p.sendMessage(`${Enchants.colored(b.id, b.level)}§7: ${Enchants.ENCHANTS[b.id].what(b.level)}. It goes on ${Enchants.goesOn(b.id)}: hold the book, and tap an anvil`);
}

// ---------------------------------------------------------------- what leaves one
/** Something died: maybe it leaves a book. @param {Entity} dead @param {import("@minecraft/server").EntityDamageSource} source */
export function onKilled(dead, source) {
  const odds = CFG.drops[dead.typeId];
  if (!odds) return;
  const by = source.damagingEntity;
  if (!by || !U.isValid(by) || (by.typeId !== "minecraft:player" && by.typeId !== "zt:player") || !U.chance(odds[0])) return;
  try {
    if (!world.gameRules.doMobLoot) return;
  } catch {
    /* ignore */
  }
  const dim = dead.dimension;
  let at = { ...dead.location };
  // (over lava it goes to whoever killed it: nobody would see it again)
  const ground = U.groundY(dim, at.x, at.z, at.y, 24);
  if (ground === undefined || Soul.lavaAt(dim, at.x, ground, at.z)) at = { ...by.location };
  try {
    dim.spawnItem(Enchants.found(odds[1]), { x: at.x, y: at.y + 0.5, z: at.z });
  } catch {
    /* not loaded */
  }
}

// ---------------------------------------------------------------- the table and its book
/** Where a table's book hangs. @param {Vector3} l */
const above = (l) => ({ x: l.x + 0.5, y: l.y + 0.9, z: l.z + 0.5 });

/** The books that somebody's near enough to read. @type {Map<string, Entity>} */
const read = new Map();

/** @param {Dimension} dim @param {Vector3} l */
const booksAt = (dim, l) => dim.getEntities({ type: BOOK, location: above(l), maxDistance: 0.8 });
/** One book over it, no more and no less, open if somebody's near; and runes, then. @param {Block} block */
function keep(block) {
  const dim = block.dimension;
  const l = block.location;
  let [one, ...more] = booksAt(dim, l);
  for (const e of more) e.remove();
  one ??= dim.spawnEntity(BOOK, above(l));
  const near = dim.getPlayers({ location: above(l), maxDistance: CFG.opens }).length > 0;
  if (near) read.set(one.id, one);
  else read.delete(one.id);
  try {
    if (one.getProperty("zt:shut") !== !near) one.setProperty("zt:shut", !near);
  } catch {
    /* it stays open, then */
  }
  if (dim.getPlayers({ location: above(l), maxDistance: 7 }).length) U.particle(dim, "zt:nether_runes", above(l));
}
/** It turns to whoever's nearest. @param {Entity} e */
function face(e) {
  const [p] = e.dimension.getPlayers({ location: e.location, maxDistance: CFG.opens + 1, closest: 1 });
  if (!p) return;
  const y = e.getRotation().y;
  const off = U.wrapDeg(U.yawTo(e.location, p.location) - y);
  if (Math.abs(off) > 1.5) e.setRotation({ x: 0, y: U.wrapDeg(y + off * 0.35) });
}
/** A book that's lost its table goes. @param {Entity} e */
function check(e) {
  if (e.dimension.getBlock(e.location)?.typeId !== TABLE) e.remove();
}

system.beforeEvents.startup.subscribe((ev) => {
  /** @template T @param {(e: T) => void} fn @returns {(e: T) => void} */
  const safe = (fn) => (e) => {
    try {
      fn(e);
    } catch (err) {
      U.trouble("the enchanting table", err);
    }
  };
  ev.blockComponentRegistry.registerCustomComponent("zt:nether_table", {
    onPlayerInteract: safe((e) => void (e.player && open(e.player, e.block))),
    onPlace: safe((e) => keep(e.block)),
    onTick: safe((e) => keep(e.block)),
    onPlayerBreak: safe((e) => booksAt(e.block.dimension, e.block.location).forEach((b) => b.remove())),
  });
});

/** @param {number} tick */
export function tableTick(tick) {
  if (tick % 10 === 3) for (const p of world.getAllPlayers()) if (U.isValid(p)) lookAtHand(p);
  if (tick % 2 === 0) {
    for (const [id, e] of read) {
      if (U.isValid(e)) face(e);
      else read.delete(id);
    }
  }
  if (tick % 40 !== 21) return;
  for (const id of ["overworld", "nether", "the_end"]) {
    for (const e of world.getDimension(id).getEntities({ type: BOOK })) {
      try {
        check(e);
      } catch {
        /* its place isn't loaded */
      }
    }
  }
}

/** @param {string} id */
export function forget(id) {
  opened.delete(id);
  passing.delete(id);
  hands.delete(id);
}
