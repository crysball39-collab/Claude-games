// Gilded Netherite, from the block its gold comes out of to what it does to a titan.
//
//   The Block Extractor   a tap with a block that has traces of gold (or a choice from its menu) sets it to work:
//                         one block after another it leaves the plain one, and a Gilded Nugget. Nothing's taken
//                         out of anyone's bag before its gold is out, so nothing's lost if they walk off
//   The template          lies in the treasure chests of bastions, now and then (and on Piglin ships: nether_gen.js).
//                         A pack can't add to the game's own chests, so it's put in as the game fills one
//   The smithing table    netherite, a Gilded Ingot and the template. The game's screen there takes nothing but a
//                         netherite ingot on top, so whoever has what it takes gets this pack's menu instead;
//                         crouching, or on the next tap after that, it's the table's own
//   What it does          whatever a blow with it hurts burns, and titans take 25 times as much (their own files say so).
//                         The armor's toughness is with Glowite's (glowite.js)
import { BlockPermutation, ItemStack, system, world } from "@minecraft/server";
import * as Enchants from "./enchants.js";
import * as Fires from "./fires.js";
import * as Pockets from "./pockets.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Block} Block */
/** @typedef {import("@minecraft/server").Container} Container */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {Pockets.Thing} Thing */

const { busy, count, free, hand, menu, named, near, now, picture, put, same, spend, things } = Pockets;

export const EXTRACTOR = "zt:block_extractor";
export const LOAD = "zt:extractor_load";
export const NUGGET = "zt:gilded_nugget";
export const INGOT = "zt:gilded_ingot";
export const TEMPLATE = "zt:gilded_upgrade_smithing_template";
const PREFIX = "zt:gilded_netherite_";
const WORKING = "zt:working";

export const CFG = {
  // how long the extractor takes over its first blocks, and over the rest once it's warm (ticks); how far off they may go
  pace: [[4, 20], [12, 14], [Infinity, 10]], reach: 10,
  // how often a bastion's treasure chest has the template
  bastion: 0.2,
  // how long what's struck burns (seconds)
  burn: 5,
  // how many times as much a titan takes from it (tools/gen_gilded_data.py writes it in their files; validate.py compares)
  titans: 25,
  // how long, after somebody's shut the menu at a smithing table, a tap opens the table's own (ticks)
  pass: 200,
};

/** What has traces of gold in it, what's left without them, and which picture of it turns in the extractor. @type {Record<string, { left: string, look: number, icon: string }>} */
export const TRACES = {
  "minecraft:gilded_blackstone": { left: "minecraft:blackstone", look: 0, icon: "textures/blocks/gilded_blackstone" },
  "minecraft:nether_gold_ore": { left: "minecraft:netherrack", look: 1, icon: "textures/blocks/nether_gold_ore" },
  "minecraft:gold_ore": { left: "minecraft:stone", look: 2, icon: "textures/blocks/gold_ore" },
  "minecraft:deepslate_gold_ore": { left: "minecraft:deepslate", look: 3, icon: "textures/blocks/deepslate/deepslate_gold_ore" },
};
const plain = (/** @type {string} */ id) => Enchants.title(id.replace(/^\w+:/, ""));
const listed = Object.keys(TRACES).map(plain);
const ALL = `${listed.slice(0, -1).join(", ")} and ${listed[listed.length - 1]}`;

// =============================================================================
// the Block Extractor
// =============================================================================
/** One at work: where, for whom, on what; what turns in it; when it's done with this one; how many it has done @typedef {{ dim: Dimension, at: Vector3, by: string, type: string, load?: Entity, since: number, next: number, done: number }} Work */
/** @type {Map<string, Work>} */
const works = new Map();
/** For tests. */
export const atWork = () => works;

/** @param {Dimension} dim @param {Vector3} l */
const keyOf = (dim, l) => `${dim.id}|${Math.floor(l.x)},${Math.floor(l.y)},${Math.floor(l.z)}`;
/** Where the block turns. @param {Vector3} l */
const inside = (l) => ({ x: l.x + 0.5, y: l.y + 0.375, z: l.z + 0.5 });
/** Its middle. @param {Vector3} l */
const middle = (l) => ({ x: l.x + 0.5, y: l.y + 0.56, z: l.z + 0.5 });

/** @param {Dimension} dim @param {Vector3} at @param {boolean} on */
function light(dim, at, on) {
  try {
    const b = dim.getBlock(at);
    if (b?.typeId === EXTRACTOR) b.setPermutation(BlockPermutation.resolve(EXTRACTOR, { [WORKING]: on ? 1 : 0 }));
  } catch {
    /* not loaded */
  }
}
/** Whatever turns in it. @param {Dimension} dim @param {Vector3} at */
function clear(dim, at) {
  try {
    for (const e of dim.getEntities({ type: LOAD, location: inside(at), maxDistance: 0.7 })) e.remove();
  } catch {
    /* not loaded */
  }
}

/** Sets it to work on one kind of block, till they have none left. @param {Player} p @param {Dimension} dim @param {Vector3} at @param {string} type */
export function start(p, dim, at, type) {
  const key = keyOf(dim, at);
  if (works.has(key) || !TRACES[type]) return;
  if (!count(p, type)) return U.actionbar(p, `§cYou have no ${plain(type)} with you`);
  const tick = system.currentTick;
  clear(dim, at);
  light(dim, at, true);
  /** @type {Work} */
  const w = { dim, at: { ...at }, by: p.id, type, since: tick, next: tick + CFG.pace[0][1], done: 0 };
  works.set(key, w);
  try {
    w.load = dim.spawnEntity(LOAD, inside(at));
    U.signal(w.load, "zt:look", "zt:look", TRACES[type].look);
  } catch {
    /* it works without */
  }
  U.sound(dim, "zt.extractor.start", middle(at));
  tell(p, w, count(p, type));
}
/** @param {Player} p @param {Work} w @param {number} left */
const tell = (p, w, left) => U.actionbar(p, `§6${plain(w.type)} §7×${left}${w.done ? ` §8· §e${w.done} Gilded Nugget${w.done === 1 ? "" : "s"}` : ""} §8· §7tap it again to stop`);

/** @param {string} key @param {Work} w */
function stop(key, w) {
  works.delete(key);
  try {
    if (w.load && U.isValid(w.load)) w.load.remove();
  } catch {
    /* gone */
  }
  clear(w.dim, w.at);
  light(w.dim, w.at, false);
  U.sound(w.dim, "zt.extractor.stop", middle(w.at));
}

/** It's done with one block: the plain one and a nugget to whoever set it to work, and on to the next. @param {string} key @param {Work} w @param {number} tick */
function finish(key, w, tick) {
  const p = /** @type {Player | undefined} */ (world.getEntity(w.by));
  let block;
  try {
    block = w.dim.getBlock(w.at);
  } catch {
    /* not loaded */
  }
  if (!p || !U.isValid(p) || p.dimension.id !== w.dim.id || U.len(U.sub(p.location, w.at)) > CFG.reach || block?.typeId !== EXTRACTOR) {
    stop(key, w);
    if (p && U.isValid(p)) U.actionbar(p, "§7The extractor stopped: you're too far from it");
    return;
  }
  if (spend(p, w.type, 1)) {
    stop(key, w);
    return done(p, w);
  }
  hand(p, new ItemStack(TRACES[w.type].left, 1));
  hand(p, new ItemStack(NUGGET, 1));
  w.done++;
  U.particle(w.dim, "zt:gild_burst", middle(w.at));
  U.sound(w.dim, "zt.extractor.done", middle(w.at), 1, U.rand(0.9, 1.15));
  const left = count(p, w.type);
  if (!left) {
    stop(key, w);
    return done(p, w);
  }
  tell(p, w, left);
  w.next = tick + (CFG.pace.find(([n]) => w.done < n) ?? CFG.pace[CFG.pace.length - 1])[1];
}
/** @param {Player} p @param {Work} w */
function done(p, w) {
  const n = count(p, NUGGET);
  U.actionbar(p, `§6Done: §e${w.done} Gilded Nugget${w.done === 1 ? "" : "s"}${n >= 9 ? ` §8· §7you have ${n}: nine make a §6Gilded Ingot` : ""}`);
}

/** Somebody tapped one. @param {Player} p @param {Dimension} dim @param {Vector3} at @param {string | undefined} held what's in their hand */
export function use(p, dim, at, held) {
  if (busy(p)) return;
  const key = keyOf(dim, at);
  const w = works.get(key);
  if (w) {
    if (w.by !== p.id) return U.actionbar(p, "§7It's at work for somebody else");
    // (a tap that's held down, or a second one straight after the first, doesn't stop it)
    if (system.currentTick - w.since < 20) return;
    stop(key, w);
    return done(p, w);
  }
  if (held && TRACES[held]) return start(p, dim, at, held);
  const has = Object.keys(TRACES).filter((id) => count(p, id));
  menu(p, "Block Extractor", has.length
    ? "What should it draw the gold out of?\n\n§7Each block leaves the plain one, and a §6Gilded Nugget§7. Nine of those make a §6Gilded Ingot§7."
    : `It draws the gold out of blocks with traces of it: §6${ALL}§r.\n\nBring some, and tap the extractor with one in your hand. Each leaves the plain block and a §6Gilded Nugget§r, and nine of those make a §6Gilded Ingot§r.\n\n§7(Ore has to come out whole: with Silk Touch.)`, [
    ...has.map((id) => ({ text: `${plain(id)} ×${count(p, id)}\n§8leaves ${plain(TRACES[id].left)}`, icon: TRACES[id].icon, then: () => near(p, dim, at, /block_extractor$/, CFG.reach) && start(p, dim, at, id) })),
    { text: "Close" },
  ]);
}

/** Somebody's about to use a block: on an extractor, a block in their hand goes into it, and not down beside it. @param {import("@minecraft/server").PlayerInteractWithBlockBeforeEvent} ev */
export function atExtractor(ev) {
  const { block, player: p } = ev;
  if (block.typeId !== EXTRACTOR || p.isSneaking) return;
  ev.cancel = true;
  const at = { ...block.location };
  const dim = block.dimension;
  const held = ev.itemStack?.typeId;
  system.run(() => {
    try {
      if (U.isValid(p)) use(p, dim, at, held);
    } catch (err) {
      U.trouble("a Block Extractor", err);
    }
  });
}

/** @param {number} tick */
function worksTick(tick) {
  for (const [key, w] of [...works]) {
    if ((tick - w.since) % 3 === 0) U.particle(w.dim, "zt:gild_motes", middle(w.at));
    if ((tick - w.since) % 7 === 2) U.sound(w.dim, "zt.extractor.work", middle(w.at), 0.7, U.rand(0.8, 1.3));
    if (tick >= w.next) finish(key, w, tick);
  }
}

system.beforeEvents.startup.subscribe((ev) => {
  /** @template T @param {(e: T) => void} fn @returns {(e: T) => void} */
  const safe = (fn) => (e) => {
    try {
      fn(e);
    } catch (err) {
      U.trouble("a Block Extractor", err);
    }
  };
  ev.blockComponentRegistry.registerCustomComponent("zt:block_extractor", {
    // (atExtractor gets there first; this is for a tap it wasn't told of)
    onPlayerInteract: safe((e) => {
      if (e.player) use(e.player, e.block.dimension, { ...e.block.location }, Pockets.bag(e.player)?.getItem(e.player.selectedSlotIndex)?.typeId);
    }),
    // one that was left running when the world was shut comes to rest
    onTick: safe(({ block }) => {
      if (works.has(keyOf(block.dimension, block.location)) || !block.permutation.getState(/** @type {any} */ (WORKING))) return;
      clear(block.dimension, block.location);
      light(block.dimension, block.location, false);
    }),
    onPlayerBreak: safe(({ block }) => {
      const key = keyOf(block.dimension, block.location);
      const w = works.get(key);
      if (w) stop(key, w);
      else clear(block.dimension, block.location);
    }),
  });
});

// =============================================================================
// the smithing table
// =============================================================================
const GEAR = /^minecraft:(netherite_(?:sword|pickaxe|axe|shovel|hoe|spear|helmet|chestplate|leggings|boots))$/;
/** What a piece of netherite becomes. @param {string | undefined} type @returns {string | undefined} */
export function gilded(type) {
  const m = type ? GEAR.exec(type) : undefined;
  return m ? `zt:gilded_${m[1]}` : undefined;
}
/** @param {ItemStack} item */
const willDo = (item) => !!gilded(item.typeId);
/** Till when a tap on a smithing table opens the table's own screen. @type {Map<string, number>} */
const passing = new Map();

/** What it's better at (in brackets: netherite's). @type {Record<string, string[]>} */
export const BETTER = {
  sword: ["+10 attack damage (+8)"], axe: ["+9 attack damage", "digs faster"], pickaxe: ["+8 attack damage", "digs faster"], shovel: ["+7 attack damage", "digs faster"],
  hoe: ["+7 attack damage", "digs faster"], spear: ["+7 attack damage (+5)", "charges hit harder"],
  helmet: ["5 armor (3)", "560 durability (407)"], chestplate: ["10 armor (8)", "820 durability (592)"], leggings: ["7 armor (6)", "760 durability (555)"], boots: ["4 armor (3)", "660 durability (481)"],
};
const WORN = /_(helmet|chestplate|leggings|boots)$/;

/** Somebody's about to use a block: if it's a smithing table, and they have what this takes, this is what they get. @param {import("@minecraft/server").PlayerInteractWithBlockBeforeEvent} ev */
export function atSmithing(ev) {
  const { block, player: p } = ev;
  if (block.typeId !== "minecraft:smithing_table" || p.isSneaking || system.currentTick < (passing.get(p.id) ?? 0)) return;
  const held = ev.itemStack?.typeId;
  if (held !== TEMPLATE && held !== INGOT && !(count(p, TEMPLATE) && count(p, INGOT) && things(p, willDo).length)) return;
  ev.cancel = true;
  if (busy(p)) return;
  const at = { ...block.location };
  const dim = block.dimension;
  system.run(() => {
    try {
      if (U.isValid(p)) smith(p, dim, at);
    } catch (err) {
      U.trouble("a smithing table", err);
    }
  });
}

/** What's wanting, of a template and an ingot. @param {Player} p @returns {string[]} */
function wanting(p) {
  if (free(p)) return [];
  return [count(p, TEMPLATE) ? "" : "a Gilded Upgrade Template", count(p, INGOT) ? "" : "a Gilded Ingot"].filter(Boolean);
}
/** @param {Player} p @param {Dimension} dim @param {Vector3} at */
function smith(p, dim, at) {
  const gear = things(p, willDo);
  const short = wanting(p);
  const its = { text: "The smithing table's own screen", icon: "textures/ui/smithing_icon", then: () => leave(p) };
  const takes = `§7Each takes a §6Gilded Upgrade Template§7 and a §6Gilded Ingot§7${free(p) ? " (in Creative, nothing)" : `. You have ${count(p, TEMPLATE)} and ${count(p, INGOT)}`}.`;
  if (short.length || !gear.length) {
    menu(p, "Gilded Netherite", `A piece of netherite gear, a §6Gilded Upgrade Template§r and a §6Gilded Ingot§r make it Gilded Netherite.\n\n§cYou still need ${[...short, ...(gear.length ? [] : ["a netherite sword, tool or piece of armor"])].join(" and ")}.§r\n\n`
      + "§7Templates lie in the treasure chests of bastions and on Obsidian Piglin ships, now and then. Nine Gilded Nuggets, out of a Block Extractor, make an ingot.", [its, { text: "Close" }]);
    return;
  }
  menu(p, "Gilded Netherite", `What should be gilded?\n${takes}`, [
    ...gear.slice(0, 24).map((t) => ({ text: `${named(t.item)}${t.worn ? " §8(on you)" : ""}\n§8${BETTER[kind(t.item)].join(", ")}`, icon: picture(t.item.typeId), then: () => ask(p, dim, at, t) })),
    its,
  ], () => leave(p));
}
/** "minecraft:netherite_sword" -> "sword". @param {ItemStack} item */
const kind = (item) => item.typeId.replace(/^.*_/, "");

/** Before it's done, what comes of it. @param {Player} p @param {Dimension} dim @param {Vector3} at @param {Thing} t */
function ask(p, dim, at, t) {
  const to = /** @type {string} */ (gilded(t.item.typeId));
  const worn = WORN.test(to);
  const lines = worn ? [...BETTER[kind(t.item)], "tougher against big hits, and harder to knock back"]
    : [...BETTER[kind(t.item)], `${CFG.titans} times the damage to titans, Osmatron and Asmodeus`, "sets what it hits on fire", "3,000 durability (2,031)"];
  menu(p, "Gilded Netherite", `§r${named(t.item)} §8» §6${plain(to)}§r\n\n${lines.map((l) => `§7- ${l}`).join("\n")}\n\n§rIt keeps its name, its enchantments and its wear.${worn ? " §cAn armor trim doesn't come along.§r" : ""}\n\n`
    + (free(p) ? "§7(in Creative it costs nothing)" : "§7It takes 1 Gilded Upgrade Template and 1 Gilded Ingot."), [
    { text: "Gild it", icon: picture(to), then: () => gild(p, dim, at, t) },
    { text: "Something else...", then: () => smith(p, dim, at) },
  ]);
}
/** @param {Player} p */
function leave(p) {
  passing.set(p.id, system.currentTick + CFG.pass);
  U.actionbar(p, "§7Tap the smithing table again for its own screen");
}

/** The gilded one of a piece of netherite, with all that was on it. @param {ItemStack} item @returns {ItemStack | undefined} */
export function upgraded(item) {
  const to = gilded(item.typeId);
  if (!to) return undefined;
  const it = new ItemStack(to, 1);
  if (item.nameTag) it.nameTag = item.nameTag;
  it.keepOnDeath = item.keepOnDeath;
  it.lockMode = item.lockMode;
  const has = item.getComponent("minecraft:enchantable")?.getEnchantments() ?? [];
  const takes = it.getComponent("minecraft:enchantable");
  for (const e of has) {
    try {
      takes?.addEnchantment(e);
    } catch {
      try {
        takes?.addEnchantment({ type: e.type, level: Math.min(e.level, e.type.maxLevel) });
      } catch {
        /* it doesn't go on it */
      }
    }
  }
  const levels = Enchants.read(item);
  if (Object.keys(levels).length) Enchants.write(it, levels);
  Enchants.relore(it, Enchants.others(item), levels);
  const [old, wear] = [item, it].map((i) => i.getComponent("minecraft:durability"));
  if (old && wear) wear.damage = Math.min(old.damage, wear.maxDurability - 1);
  return it;
}

/** @param {Player} p @param {Dimension} dim @param {Vector3} at @param {Thing} t */
function gild(p, dim, at, t) {
  if (!near(p, dim, at, /^minecraft:smithing_table$/)) return U.actionbar(p, "§cYou're too far from the smithing table");
  const item = now(p, t);
  if (!same(item, t.item)) return U.actionbar(p, "§cYou don't have that there any more");
  const short = wanting(p);
  if (short.length) {
    U.sound(dim, "note.bass", at, 0.6, 0.7);
    return U.actionbar(p, `§cThat takes ${short.join(" and ")}`);
  }
  const it = upgraded(item);
  if (!it) return;
  put(p, t, it);
  if (!free(p)) {
    spend(p, TEMPLATE, 1);
    spend(p, INGOT, 1);
  }
  U.particle(dim, "zt:gild_burst", { x: at.x + 0.5, y: at.y + 1.15, z: at.z + 0.5 });
  U.sound(dim, "zt.gilded.smith", at);
  U.actionbar(p, `§f${named(item)} §8» §6${plain(it.typeId)}`);
}

// =============================================================================
// the template, in a bastion's treasure chests
// =============================================================================
// The game fills such a chest only as it's first opened (or broken), so it's seen empty just before the tap and full
// just after. Every treasure chest has a netherite upgrade in it, and what no other chest of a bastion has beside one.
const CHEST = "minecraft:chest";
const UPGRADE = "minecraft:netherite_upgrade_smithing_template";
const RICH = /^minecraft:(netherite_ingot|enchanted_golden_apple|diamond|diamond_(sword|spear|helmet|chestplate|leggings|boots))$/;
const SEEN = "zt:nether_chests";
/** Chests in the Nether that are no longer to be looked at: players' own, and those that have been seen full. @type {Set<string> | undefined} */
let seen;
function known() {
  if (!seen) {
    seen = new Set();
    try {
      const raw = world.getDynamicProperty(SEEN);
      if (typeof raw === "string" && raw) seen = new Set(raw.split(";"));
    } catch {
      /* none */
    }
  }
  return seen;
}
/** @param {Vector3} l */
const spot = (l) => `${Math.floor(l.x)},${Math.floor(l.y)},${Math.floor(l.z)}`;
/** @param {Vector3} l */
function note(l) {
  const all = known();
  if (all.has(spot(l))) return;
  all.add(spot(l));
  if (all.size > 1200) seen = new Set([...all].slice(-1000));
  try {
    world.setDynamicProperty(SEEN, [...known()].join(";"));
  } catch {
    /* ignore */
  }
}
/** Somebody set down a chest of their own. @param {Block} block */
export function onPlaced(block) {
  if (block.typeId === CHEST && block.dimension.id === "minecraft:nether") note(block.location);
}

/** @param {string[]} ids */
const rich = (ids) => ids.includes(UPGRADE) && ids.some((id) => RICH.test(id));
/** What's in a chest. @param {Container | undefined} c @returns {string[]} */
function contents(c) {
  /** @type {string[]} */
  const out = [];
  for (let i = 0; i < (c?.size ?? 0); i++) {
    const id = c?.getItem(i)?.typeId;
    if (id) out.push(id);
  }
  return out;
}
/** @param {Dimension} dim @param {Vector3} at */
function chestAt(dim, at) {
  try {
    const b = dim.getBlock(at);
    return b?.typeId === CHEST ? b.getComponent("minecraft:inventory")?.container : undefined;
  } catch {
    return undefined;
  }
}
/** One of a bastion's treasures: is the template with it? @param {Dimension} dim @param {Vector3} at @param {Container} c */
function hide(dim, at, c) {
  note(at);
  if (!U.chance(CFG.bastion)) return;
  const empty = Array.from({ length: c.size }, (_, i) => i).filter((i) => !c.getItem(i));
  const it = new ItemStack(TEMPLATE, 1);
  if (empty.length) c.setItem(empty[Math.floor(Math.random() * empty.length)], it);
  else dim.spawnItem(it, { x: at.x + 0.5, y: at.y + 1, z: at.z + 0.5 });
}

/** Somebody's about to open a chest in the Nether. @param {import("@minecraft/server").PlayerInteractWithBlockBeforeEvent} ev */
export function atChest(ev) {
  const { block } = ev;
  if (block.typeId !== CHEST || block.dimension.id !== "minecraft:nether" || known().has(spot(block.location))) return;
  const at = { ...block.location };
  const dim = block.dimension;
  const look = (/** @type {number} */ again) => {
    const c = chestAt(dim, at);
    if (!c || known().has(spot(at))) return;
    const ids = contents(c);
    if (rich(ids)) hide(dim, at, c);
    // (nobody fills a chest by hand within these few ticks)
    else if (!ids.length && again) system.runTimeout(() => look(again - 1), 1);
  };
  system.run(() => look(3));
}
/** Or about to break one: what was in it lies there then. @param {import("@minecraft/server").PlayerBreakBlockBeforeEvent} ev */
export function atBreaking(ev) {
  const { block } = ev;
  if (block.typeId !== CHEST || block.dimension.id !== "minecraft:nether" || known().has(spot(block.location))) return;
  if (contents(block.getComponent("minecraft:inventory")?.container).length) return;
  const at = { ...block.location };
  const dim = block.dimension;
  system.runTimeout(() => {
    try {
      if (chestAt(dim, at) || known().has(spot(at))) return;
      const over = { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 };
      const ids = dim.getEntities({ type: "minecraft:item", location: over, maxDistance: 3 }).map((e) => e.getComponent("minecraft:item")?.itemStack.typeId ?? "");
      if (!rich(ids)) return;
      note(at);
      if (U.chance(CFG.bastion)) dim.spawnItem(new ItemStack(TEMPLATE, 1), over);
    } catch {
      /* not loaded */
    }
  }, 2);
}

// =============================================================================
// what it does
// =============================================================================
/** Anything of the set that's held. @param {string | undefined} type */
export const isWeapon = (type) => !!type?.startsWith(PREFIX) && !WORN.test(type);
/** @param {Entity} e @returns {ItemStack | undefined} */
export function inHand(e) {
  try {
    const it = e.getComponent("minecraft:equippable")?.getEquipment(/** @type {any} */ ("Mainhand"));
    return isWeapon(it?.typeId) ? it : undefined;
  } catch {
    return undefined;
  }
}

/** Somebody was struck: with one of these? Then they burn. @param {Entity} hurt @param {import("@minecraft/server").EntityDamageSource} source */
export function onHurt(hurt, source) {
  const by = source.damagingEntity;
  if (!by || by.id === hurt.id || source.cause !== "entityAttack") return;
  const person = by.typeId === "minecraft:player";
  if (!person && by.typeId !== "zt:player") return;
  // (the Players only turn such things on monsters)
  if (!person && (hurt.typeId === "minecraft:player" || hurt.typeId === "zt:player")) return;
  const it = inHand(by);
  if (!it || !U.isValid(hurt) || hurt.matches({ families: ["inanimate"] })) return;
  U.particle(hurt.dimension, "zt:gilded_strike", U.centerOf(hurt));
  // (soul fire's hotter: it needs no other)
  if (Enchants.read(it).soul_aspect || Fires.fireproof(hurt)) return;
  try {
    if ((hurt.getComponent("minecraft:onfire")?.onFireTicksRemaining ?? 0) >= CFG.burn * 20) return;
    if (hurt.setOnFire(CFG.burn, true)) U.sound(hurt.dimension, "zt.gilded.strike", hurt.location, 0.7, U.rand(0.9, 1.2));
  } catch {
    /* it doesn't burn */
  }
}
/**
 * What a script's own blow in somebody's name comes to. A titan takes 25 times what strikes it as long as the weapon's in their
 * hand: that's for the weapon's blows, not for the rockets of a staff they've since put away.
 * @param {Entity} target @param {number} amount @param {Entity} attacker
 */
export function unbladed(target, amount, attacker) {
  try {
    return attacker.typeId === "minecraft:player" && inHand(attacker) && target.matches({ families: ["titan"] }) ? amount / CFG.titans : amount;
  } catch {
    return amount;
  }
}

// =============================================================================
// in the hand
// =============================================================================
/** What to do with each thing, for whoever takes it in hand. @type {Record<string, string>} */
const TIPS = {
  [TEMPLATE]: "§6Gilded Upgrade Template §8» §7tap a smithing table with it",
  [INGOT]: "§6Gilded Ingot §8» §7a template, netherite gear and a smithing table",
  [NUGGET]: "§6Gilded Nugget §8» §7nine make a Gilded Ingot",
  [EXTRACTOR]: "§6Block Extractor §8» §7set it down, and tap it with Gilded Blackstone or gold ore",
};
/** @type {Map<string, string>} */
const hands = new Map();
/** @param {Player} p */
function lookAtHand(p) {
  const id = Pockets.bag(p)?.getItem(p.selectedSlotIndex)?.typeId ?? "";
  if (id === (hands.get(p.id) ?? "")) return;
  hands.set(p.id, id);
  if (TIPS[id]) U.actionbar(p, TIPS[id]);
}

/** @param {number} tick */
export function gildedTick(tick) {
  worksTick(tick);
  if (tick % 10 !== 6) return;
  for (const p of world.getAllPlayers()) {
    // (what an extractor at work says is not to be talked over)
    if (U.isValid(p) && ![...works.values()].some((w) => w.by === p.id)) lookAtHand(p);
  }
}

/** @param {string} id */
export function forget(id) {
  passing.delete(id);
  hands.delete(id);
}
