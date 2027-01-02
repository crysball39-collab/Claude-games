// The Nether Reinforced Enchantment Table: what each enchant is and what it goes on, how a thing carries it
// and keeps it; the table, its menu and its price, and the book that hangs over it; merging books at an
// anvil; what each enchant does to whom; and where the books are found.
//   node tools/sim/run.mjs enchants          ZT_TRACE=1
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { EnchantmentTypes, GameMode, ItemStack, Player, blockId as idAt, log, runTicks, setBlock as put, sim, system, world } from "@minecraft/server";
import { ui } from "@minecraft/server-ui";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
// flat stone, with a lake of lava to the east of it, one of soul lava further on, and a low roof over a part of it
const LAKE = 40;
const SOUL = 90;
const ROOF = 70;
sim.oneHand = true;
sim.terrain = (dimId, x, y, z) => {
  if (y >= 64) return y === 64 && x >= ROOF && x < ROOF + 6 && z > 20 ? "minecraft:stone" : "minecraft:air";
  if (y > 58 && x >= LAKE && x < SOUL + 40) return x < SOUL ? "minecraft:lava" : "zt:soul_lava";
  return "minecraft:stone";
};
await import("./scripts/main.js");
const E = await import("./scripts/enchants.js");
const T = await import("./scripts/enchant_table.js");
const P = await import("./scripts/enchant_powers.js");
const Stun = await import("./scripts/stun.js");
const Fires = await import("./scripts/fires.js");
const Bot = await import("./scripts/bot.js");
const Tower = await import("./scripts/tower.js");
const Everest = await import("./scripts/everest.js");
const Body = await import("./scripts/bot_body.js");
const Skills = await import("./scripts/bot_skills.js");
const Jobs = await import("./scripts/bot_jobs.js");
const U = await import("./scripts/util.js");
const over = world.getDimension("overworld");
const blockId = (x, y, z) => idAt(over, x, y, z);
const setBlock = (x, y, z, id) => put(over, x, y, z, id);
const root = process.env.ZT_ROOT ?? "../..";
const pack = (rel) => JSON.parse(readFileSync(join(root, "packs", rel), "utf8"));
let failures = 0;
function check(cond, msg) {
  if (cond) console.log("  ok   " + msg);
  else {
    failures++;
    console.log("  FAIL " + msg);
  }
}
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
runTicks(1);
const settle = async (n = 2) => {
  for (let i = 0; i < 6; i++) await null;
  runTicks(n);
  for (let i = 0; i < 6; i++) await null;
};
const plain = (t) => t.replace(/§./g, "");
const joins = (x, z) => {
  const who = new Player(over, { x, y: 64, z });
  over.entities.push(who);
  return who;
};
const p = joins(0.5, 0.5);
const bag = p.getComponent("minecraft:inventory").container;
const eq = p.getComponent("minecraft:equippable");
const hp = p.getComponent("minecraft:health");
const hold = (item) => bag.setItem(p.selectedSlotIndex, item);
const held = () => bag.getItem(p.selectedSlotIndex);
const clear = () => {
  for (let i = 0; i < bag.size; i++) bag.setItem(i, undefined);
  for (const s of ["Head", "Chest", "Legs", "Feet", "Offhand"]) eq.setEquipment(s, undefined);
};
const thing = (id, levels = {}) => E.write(new ItemStack(id, 1), levels);
/** Makes what's left to chance come out so (what looks for a spot goes on as ever: only the first look at it). */
const luck = Math.random;
const lucky = (v) => {
  Math.random = v === undefined ? luck : () => v;
};

console.log("== what they are");
{
  const lang = readFileSync(join(root, "packs/ZombieTitan_RP/texts/en_US.lang"), "utf8");
  const icons = pack("ZombieTitan_RP/textures/item_texture.json").texture_data;
  const wrong = [];
  let books = 0;
  for (const id of E.IDS) {
    for (let l = 1; l <= E.ENCHANTS[id].max; l++) {
      const type = E.bookId(id, l);
      const c = pack(`ZombieTitan_BP/items/${type.slice(3)}.json`)["minecraft:item"].components;
      books++;
      if (!lang.includes(`\nitem.${type}.name=Enchanted Book (${E.label(id, l)})\n`)) wrong.push(type + ": name");
      if (!icons[c["minecraft:icon"]] || !existsSync(join(root, "packs/ZombieTitan_RP", icons[c["minecraft:icon"]].textures + ".png"))) wrong.push(type + ": icon");
      if (!c["minecraft:glint"] || new ItemStack(type, 1).maxAmount !== 1) wrong.push(type + ": glint, or stack");
      const b = E.bookOf(type);
      if (b?.id !== id || b.level !== l) wrong.push(type + ": read back as " + JSON.stringify(b));
      if (T.blurb(id, l).some((line) => plain(line).length > 42)) wrong.push(type + ": its text is too wide");
      if (T.PRICE[id].length !== E.ENCHANTS[id].max || T.price(id, l) !== T.PRICE[id][l - 1]) wrong.push(type + ": price");
    }
  }
  check(books === 33 && !wrong.length, `thirty-three books, each with its name, its icon, its shimmer and its price (${books}${wrong.length ? "; " + wrong.slice(0, 4).join(", ") : ""})`);
  check(["zt:enchanted_book_soul_aspect_3", "zt:enchanted_book_agile_0", "zt:enchanted_book_x_1", "minecraft:enchanted_book", "zt:book_star", undefined].every((t) => !E.bookOf(t)), "and nothing else is taken for one");
  const goes = (id) => E.IDS.filter((e) => E.fits(e, new ItemStack(id, 1))).map((e) => E.ENCHANTS[e].name).join(", ");
  const blades = "Soul Aspect, Electrical";
  check(["minecraft:netherite_sword", "minecraft:iron_axe", "minecraft:mace", "minecraft:trident", "minecraft:diamond_spear", "zt:obsidian_sword", "zt:glowite_axe", "zt:everest", "zt:dark_fists"].every((id) => goes(id) === blades),
    "Soul Aspect and Electrical go on swords, axes, maces, tridents, spears, Everest and the Dark Fists");
  check(goes("minecraft:bow") === "Electrical" && goes("minecraft:crossbow") === "Electrical", "on bows and crossbows, Electrical");
  const wards = "Elite Protection, Elite Fire Protection, Elite Blast Protection, Elite Projectile Protection";
  check(["minecraft:iron_helmet", "minecraft:turtle_helmet", "zt:hazmat_chestplate", "minecraft:leather_leggings"].every((id) => goes(id) === wards) &&
    ["minecraft:diamond_boots", "zt:glowite_boots"].every((id) => goes(id) === wards + ", Lava Walker, Agile"), "on armor the four Elite Protections, and on boots Lava Walker and Agile too");
  check(["minecraft:diamond_pickaxe", "zt:obsidian_hoe", "minecraft:shears", "minecraft:elytra", "minecraft:shield", "minecraft:book", "minecraft:stick", "minecraft:stone_shovel"].every((id) => goes(id) === ""),
    "on tools, shields and elytra, none");
}

console.log("== how a thing carries them");
{
  const sword = thing("minecraft:diamond_sword", { soul_aspect: 2, electrical: 1 });
  check(JSON.stringify(E.read(sword)) === '{"soul_aspect":2,"electrical":1}' && sword.getLore().map(plain).join("|") === "Soul Aspect II|Electrical I", "it's written under its name, and read again: " + sword.getLore().map(plain).join(", "));
  check(JSON.stringify(E.own(sword)) === '{"unbreaking":1}', "with no enchantment of the game's on it, it gets Unbreaking I, and shimmers");
  const flaming = new ItemStack("minecraft:iron_sword", 1);
  for (const [id, level] of [["fire_aspect", 2], ["sharpness", 3]]) flaming.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get(id), level });
  check(E.displaces("soul_aspect", flaming).join() === "fire_aspect", "Soul Aspect takes the place of Fire Aspect");
  E.write(flaming, { soul_aspect: 1 });
  check(JSON.stringify(E.own(flaming)) === '{"sharpness":3}', "and leaves the others: " + JSON.stringify(E.own(flaming)));
  const chest = new ItemStack("minecraft:diamond_chestplate", 1);
  chest.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get("fire_protection"), level: 4 });
  E.write(chest, { elite_blast_protection: 3 });
  check(JSON.stringify(E.own(chest)) === '{"blast_protection":3}', "an Elite Protection brings the game's own of its kind, instead of any other: " + JSON.stringify(E.own(chest)));
  const strong = new ItemStack("minecraft:diamond_chestplate", 1);
  strong.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get("protection"), level: 4 });
  check(E.own(E.write(strong, { elite_protection: 1 })).protection === 4, "and never a lower one than it had");
  check(JSON.stringify(E.including({ elite_protection: 2, agile: 1 }, "elite_fire_protection", 1)) === '{"agile":1,"elite_fire_protection":1}', "one kind of Elite Protection on a piece, whatever else is on it");
  check(E.joined(1, "agile", 1) === 2 && E.joined(3, "agile", 3) === 0 && E.joined(2, "agile", 1) === 0 && E.joined(0, "agile", 2) === 2 && E.joined(1, "agile", 3) === 3, "two of a level make the next, and none makes a thing worse");

  const lost = thing("minecraft:diamond_sword", { electrical: 2 });
  lost.setLore([]);
  check(E.read(lost).electrical === 2 && plain(E.mended(lost).getLore()[0]) === "Electrical II", "if its lines are lost, its note tells");
  const bare = thing("minecraft:diamond_sword", { electrical: 2 });
  bare.setDynamicProperty("zt:enchants", undefined);
  check(E.read(bare).electrical === 2 && !!E.mended(bare) && !E.mended(bare), "if its note is lost, its lines do, and it's written anew");
  const ground = thing("minecraft:diamond_sword", { electrical: 2 });
  ground.getComponent("minecraft:enchantable").removeAllEnchantments();
  check(!Object.keys(E.read(ground)).length && E.mended(ground).getLore().length === 0, "a grindstone takes ours off with the game's");
  const named = new ItemStack("minecraft:diamond_sword", 1);
  named.setLore(["a line of somebody else's"]);
  E.write(named, { soul_aspect: 1 });
  check(named.getLore().map(plain).join("|") === "Soul Aspect I|a line of somebody else's", "what else is written on a thing stays, below");
  hold(thing("zt:everest", { soul_aspect: 2 }));
  p.isSneaking = true;
  for (const n of [1, 2]) {
    Everest.onUse(p);
    runTicks(6);
    const lines = held().getLore().map(plain);
    check(lines.length === 4 && lines[0] === "Soul Aspect II" && /^Ability: /.test(lines[1]) && E.read(held()).soul_aspect === 2, `Everest has our lines and its own${n > 1 ? ", still when the ability's switched again" : ""} (${lines.slice(0, 2).join(" | ")})`);
  }
  p.isSneaking = false;
  clear();
}

// ---------------------------------------------------------------- the table
const TABLE = { x: 3, y: 64, z: 0 };
setBlock(TABLE.x, TABLE.y, TABLE.z, T.TABLE);
const comp = sim.blockComponents.get("zt:nether_table");
const books = () => over.getEntities({ type: T.BOOK });
let answer = () => ({ canceled: true });
ui.answer = (form, who) => answer(form, who);
const shown = () => ui.shown.at(-1)?.form;
const buttons = (form) => form.items.filter((i) => i.type === "button").map((b) => plain(b.text));
/** Taps a block as the game has it: the pack may say no beforehand; then the block's own answer. @returns whether the game's own screen would open */
function tap(at, who = p) {
  const block = over.getBlock(at);
  const ev = { player: who, block, itemStack: who.getComponent("minecraft:equippable").getEquipment("Mainhand"), isFirstEvent: true, blockFace: "Up", cancel: false };
  world.beforeEvents.playerInteractWithBlock.fire(ev);
  if (!ev.cancel && block.typeId === T.TABLE) comp.onPlayerInteract({ player: who, block, dimension: over });
  return !ev.cancel;
}
/** Goes through the menus: at each, the button that begins with the next of these words. */
async function through(at, ...words) {
  const seen = [];
  const left = [...words];
  answer = (form) => {
    seen.push(form);
    if (!left.length) return { canceled: true };
    const i = buttons(form).findIndex((b) => b.startsWith(left[0]));
    if (i < 0) {
      console.log(`    (no button "${left[0]}" among ${JSON.stringify(buttons(form))})`);
      left.length = 0;
      return { canceled: true };
    }
    left.shift();
    return { canceled: false, selection: i };
  };
  runTicks(12);
  const own = tap(at);
  await settle();
  for (let i = 0; i < words.length; i++) await settle(1);
  answer = () => ({ canceled: true });
  return { seen, own };
}
const said = () => plain(log.messages.filter((m) => m.startsWith("[actionbar]")).at(-1) ?? "");
const lapis = () => Array.from({ length: bag.size }, (_, i) => bag.getItem(i)).reduce((n, it) => n + (it?.typeId === "minecraft:lapis_lazuli" ? it.amount : 0), 0);

console.log("== the table and its book");
{
  check(!!comp?.onPlayerInteract && !!comp.onTick && !!comp.onPlayerBreak, "its component is registered at startup");
  comp.onPlace({ block: over.getBlock(TABLE), dimension: over });
  comp.onTick({ block: over.getBlock(TABLE), dimension: over });
  comp.onTick({ block: over.getBlock(TABLE), dimension: over });
  check(books().length === 1 && U.len(U.sub(books()[0].location, { x: 3.5, y: 64.9, z: 0.5 })) < 0.01, "one book hangs over it");
  const b = books()[0];
  runTicks(30);
  const to = U.yawTo(b.location, p.location);
  check(b.props["zt:shut"] === false && Math.abs(U.wrapDeg(b.getRotation().y - to)) < 4, "it's open, and turned to whoever's near");
  p.location = { x: -20, y: 64, z: 0.5 };
  comp.onTick({ block: over.getBlock(TABLE), dimension: over });
  check(b.props["zt:shut"] === true, "it shuts once they've gone");
  p.location = { x: 0.5, y: 64, z: 0.5 };
  comp.onTick({ block: over.getBlock(TABLE), dimension: over });
  check(b.props["zt:shut"] === false, "and opens again");
  over.spawnEntity(T.BOOK, { x: 3.5, y: 64.9, z: 0.5 });
  comp.onTick({ block: over.getBlock(TABLE), dimension: over });
  check(books().length === 1, "a second one goes");
  b.remove();
  comp.onTick({ block: over.getBlock(TABLE), dimension: over });
  check(books().length === 1, "and if it's lost, there's a new one");
  comp.onPlayerBreak({ block: over.getBlock(TABLE), player: p, dimension: over });
  check(books().length === 0, "it goes when the table's mined");
  comp.onTick({ block: over.getBlock(TABLE), dimension: over });
  setBlock(TABLE.x, TABLE.y, TABLE.z, "minecraft:air");
  runTicks(45);
  check(books().length === 0, "and when the table goes in any other way");
  setBlock(TABLE.x, TABLE.y, TABLE.z, T.TABLE);
  comp.onTick({ block: over.getBlock(TABLE), dimension: over });
}

console.log("== enchanting at it");
{
  hold(new ItemStack("minecraft:diamond_sword", 1));
  bag.setItem(5, new ItemStack("minecraft:lapis_lazuli", 40));
  p.level = 30;
  let { seen } = await through(TABLE, "Soul Aspect", "Soul Aspect I\n");
  check(seen[0]?.titleText === "Nether Reinforced Enchantment Table" && buttons(seen[0]).length === 3 && buttons(seen[0])[1].startsWith("Electrical"), "a tap with a sword in hand: what goes on it (" + buttons(seen[0]).map((b) => b.split("\n")[0]).join(", ") + ")");
  check(buttons(seen[1])[0] === "Soul Aspect I\n8 levels, 3 lapis lazuli" && buttons(seen[1])[1] === "Soul Aspect II\n16 levels, 6 lapis lazuli", "then how high, and at what price");
  check(E.read(held()).soul_aspect === 1 && p.level === 22 && lapis() === 37, `it's enchanted, and paid for (level ${p.level}, ${lapis()} lapis)`);
  check(/Diamond Sword » Soul Aspect I$/.test(said()), "and told: " + said());
  ({ seen } = await through(TABLE, "Soul Aspect", "Soul Aspect II"));
  check(buttons(seen[1]).length === 2 && E.read(held()).soul_aspect === 2 && p.level === 14 && lapis() === 34, "a higher one costs what it's more");
  ({ seen } = await through(TABLE, "Soul Aspect", "Back", "Electrical", "Electrical II"));
  check(buttons(seen[1]).join() === "Back" && /has Soul Aspect II already/.test(plain(seen[1].bodyText)), "of the highest there's no more");
  check(!E.read(held()).electrical && p.level === 14 && said().endsWith("Electrical II takes 20 levels"), "too few levels: nothing's done, and they're told why (" + said() + ")");
  check(/Needs 20 levels/.test(buttons(seen[3])[1]), "the button said so too");
  p.level = 60;
  bag.setItem(5, new ItemStack("minecraft:lapis_lazuli", 2));
  await through(TABLE, "Electrical", "Electrical I\n");
  check(!E.read(held()).electrical && p.level === 60 && said().endsWith("Electrical I takes 3 lapis lazuli"), "nor without lapis lazuli");
  p.setGameMode(GameMode.Creative);
  bag.setItem(5, undefined);
  p.level = 0;
  await through(TABLE, "Electrical", "Electrical II");
  check(E.read(held()).electrical === 2, "in Creative it costs nothing");
  p.setGameMode(GameMode.Survival);

  // out of the bag, and off their back
  clear();
  bag.setItem(5, new ItemStack("minecraft:lapis_lazuli", 64));
  bag.setItem(9, new ItemStack("minecraft:bow", 1));
  bag.setItem(10, new ItemStack("minecraft:cobblestone", 9));
  eq.setEquipment("Feet", new ItemStack("zt:glowite_boots", 1));
  p.level = 200;
  ({ seen } = await through(TABLE, "Glowite Boots", "Agile", "Agile III"));
  check(buttons(seen[0]).join() === "Glowite Boots,Bow,What can it do?", "with nothing to enchant in hand, a list of what there is: " + buttons(seen[0]).join(", "));
  check(E.read(eq.getEquipment("Feet")).agile === 3, "what's worn can be enchanted where it is");
  ({ seen } = await through(TABLE, "What can it do?", "Back", "Bow", "Electrical", "Electrical II"));
  check(seen[1].bodyText.length > 400 && E.read(bag.getItem(9)).electrical === 2, "and what's in the bag; it tells what they all do");
  ({ seen } = await through(TABLE, "Glowite Boots", "Elite Fire", "Elite Fire Protection II\n"));
  ({ seen } = await through(TABLE, "Glowite Boots", "Elite Protection", "Elite Protection I\n"));
  check(/takes the place of Elite Fire Protection II\./.test(plain(seen[2].bodyText)), "it says what goes: " + plain(seen[2].bodyText).split("\n").find((l) => /place/.test(l)));
  const boots = E.read(eq.getEquipment("Feet"));
  check(boots.elite_protection === 1 && !boots.elite_fire_protection && boots.agile === 3 && JSON.stringify(E.own(eq.getEquipment("Feet"))).includes('"protection":1'), "and so it is: " + E.listed(boots).replace(/§./g, ""));

  // a plain book
  clear();
  hold(new ItemStack("minecraft:book", 3));
  bag.setItem(5, new ItemStack("minecraft:lapis_lazuli", 64));
  ({ seen } = await through(TABLE, "Lava Walker", "Lava Walker II"));
  const got = Array.from({ length: bag.size }, (_, i) => bag.getItem(i)).find((i) => i?.typeId === "zt:enchanted_book_lava_walker_2");
  check(buttons(seen[0]).length === E.IDS.length + 1 && !!got && held().amount === 2, "a plain book takes any of them, one book at a time");

  // things change while a menu's open
  clear();
  hold(new ItemStack("minecraft:iron_sword", 1));
  bag.setItem(5, new ItemStack("minecraft:lapis_lazuli", 64));
  p.level = 50;
  const sly = async (what) => {
    let n = 0;
    answer = (form) => {
      if (n++ === 1) what();
      return { canceled: false, selection: 0 };
    };
    runTicks(12);
    tap(TABLE);
    await settle();
    await settle();
    await settle();
    answer = () => ({ canceled: true });
  };
  await sly(() => hold(new ItemStack("minecraft:stick", 1)));
  check(held().typeId === "minecraft:stick" && !held().getLore().length && p.level === 50, "whoever's put the sword away by then gets nothing, and pays nothing: " + said());
  hold(new ItemStack("minecraft:iron_sword", 1));
  await sly(() => (p.location = { x: 30, y: 64, z: 0.5 }));
  check(!held().getLore().length && p.level === 50, "nor whoever's walked off: " + said());
  p.location = { x: 0.5, y: 64, z: 0.5 };
  const n = ui.shown.length;
  runTicks(12);
  for (let i = 0; i < 4; i++) tap(TABLE), runTicks(3);
  await settle();
  check(ui.shown.length === n + 1, "a tap held down opens one menu, not four");
}

console.log("== at an anvil");
const ANVIL = { x: -2, y: 64, z: 0 };
{
  setBlock(ANVIL.x, ANVIL.y, ANVIL.z, "minecraft:anvil");
  clear();
  p.level = 40;
  runTicks(250);
  check(tap(ANVIL), "whoever has none of the books gets the game's own screen");
  hold(new ItemStack("zt:enchanted_book_soul_aspect_1", 1));
  bag.setItem(3, new ItemStack("minecraft:netherite_sword", 1));
  bag.setItem(4, new ItemStack("minecraft:bow", 1));
  lucky(0.99);
  let { seen, own } = await through(ANVIL, "Netherite Sword");
  check(!own && buttons(seen[0]).join("|") === "Netherite Sword\nSoul Aspect I (3 levels)|The anvil's own screen", "a book in hand: what it goes on (" + buttons(seen[0]).join(", ").replace(/\n/g, ": ") + ")");
  check(E.read(bag.getItem(3)).soul_aspect === 1 && !held() && p.level === 37, "they're merged: the book's gone into the sword, for 3 levels");
  check(blockId(ANVIL.x, ANVIL.y, ANVIL.z) === "minecraft:anvil", "the anvil held");
  hold(new ItemStack("zt:enchanted_book_soul_aspect_1", 1));
  lucky(0.01);
  await through(ANVIL, "Netherite Sword");
  check(E.read(bag.getItem(3)).soul_aspect === 2, "another of the same level makes Soul Aspect II");
  check(blockId(ANVIL.x, ANVIL.y, ANVIL.z) === "minecraft:chipped_anvil", "and now and then the anvil takes harm");
  lucky(0.99);
  hold(new ItemStack("zt:enchanted_book_soul_aspect_1", 1));
  ({ seen } = await through(ANVIL));
  check(/make any better/.test(plain(seen[0].bodyText)) && held().typeId.endsWith("aspect_1"), "a lower one would do nothing, and it says so");
  bag.setItem(12, new ItemStack("zt:enchanted_book_soul_aspect_1", 1));
  await through(ANVIL, "Soul Aspect I book");
  const two = [held(), bag.getItem(12)].filter(Boolean);
  check(two.length === 1 && two[0].typeId === "zt:enchanted_book_soul_aspect_2", "two books alike make a better one");

  // not in hand
  clear();
  bag.setItem(12, new ItemStack("zt:enchanted_book_agile_2", 1));
  eq.setEquipment("Feet", new ItemStack("minecraft:iron_boots", 1));
  runTicks(250);
  ({ seen, own } = await through(ANVIL, "The anvil's own screen"));
  check(!own && buttons(seen[0])[0].startsWith("Iron Boots + Agile II\nAgile II"), "with a book in the bag and boots it goes on, it offers that: " + buttons(seen[0])[0].replace("\n", ": "));
  check(tap(ANVIL), "and whoever wants the anvil's own screen gets it with the next tap");
  runTicks(250);
  await through(ANVIL, "Iron Boots");
  check(E.read(eq.getEquipment("Feet")).agile === 2 && !bag.getItem(12), "or merges them");
  check(tap(ANVIL), "(after that there's nothing left to merge)");
  bag.setItem(12, new ItemStack("zt:enchanted_book_agile_2", 1));
  p.isSneaking = true;
  check(tap(ANVIL), "crouching, it's always the anvil's own");
  p.isSneaking = false;
  runTicks(250);
  p.level = 1;
  await through(ANVIL, "Iron Boots");
  check(E.read(eq.getEquipment("Feet")).agile === 2 && !!bag.getItem(12) && /takes 7 levels/.test(said()), "too few levels: " + said());
  setBlock(ANVIL.x, ANVIL.y, ANVIL.z, "minecraft:damaged_anvil");
  p.level = 30;
  lucky(0.01);
  await through(ANVIL, "Iron Boots");
  check(E.read(eq.getEquipment("Feet")).agile === 3 && blockId(ANVIL.x, ANVIL.y, ANVIL.z) === "minecraft:air", "one that's all but broken may break");
  lucky();

  // what's told of a book
  clear();
  const heard = log.messages.length;
  hold(new ItemStack("zt:enchanted_book_electrical_2", 1));
  runTicks(12);
  check(held().getLore().length >= 3 && /45% of hits/.test(plain(held().getLore()[0])) && log.messages.slice(heard).some((m) => /tap an anvil with it in hand/.test(m)), "in hand, a book says what it does, and what to do with it: " + held().getLore().map(plain).join(" / "));
  world.afterEvents.itemStartUse.fire({ itemStack: held(), source: p, useDuration: 6 });
  check(/^Electrical II: 45% of hits/.test(plain(log.messages.at(-1))), "used, it tells it in chat");
  clear();
}

// ---------------------------------------------------------------- what they do
const ARENA = { x: 0.5, y: 64, z: 200.5 };
const spawn = (type, dx, dz) => over.spawnEntity(type, { x: ARENA.x + dx, y: 64, z: ARENA.z + dz });
const health = (e) => e.getComponent("minecraft:health").currentValue;
const away = () => {
  for (const e of [...over.entities]) if (e.typeId !== "minecraft:player" && e.typeId !== T.BOOK && e.valid) e.remove();
};
const strike = (who, whom, damage = 5) => whom.applyDamage(damage, { cause: "entityAttack", damagingEntity: who });
p.location = { ...ARENA };

console.log("== Soul Aspect");
{
  hold(thing("minecraft:iron_sword", { soul_aspect: 1 }));
  const z = spawn("minecraft:zombie", 1, 1);
  z.getComponent("minecraft:health").max = z.getComponent("minecraft:health").value = 100;
  const seen = log.particleAt.length;
  strike(p, z, 5);
  runTicks(100);
  check(health(z) === 100 - 5 - 8, `a blow sets it on soul fire: 2 damage each second for four (${100 - health(z)} in all, 5 of it the blow's)`);
  check(log.particleAt.slice(seen).filter((q) => q.id === "zt:soul_burn").length > 15, "it's seen burning");
  hold(thing("minecraft:iron_sword", { soul_aspect: 2 }));
  strike(p, z, 5);
  runTicks(200);
  check(health(z) === 87 - 5 - 16, `at II, for eight (${87 - health(z)})`);
  const blaze = spawn("minecraft:blaze", 1, -2);
  const had = health(blaze);
  strike(p, blaze, 5);
  runTicks(200);
  check(had - health(blaze) === 5 + 8, `what fire can't hurt takes half (${had - health(blaze)})`);
  hold(new ItemStack("minecraft:iron_sword", 1));
  const at = health(z);
  strike(p, z, 5);
  runTicks(60);
  check(at - health(z) === 5, "without it, nothing burns");
  away();
}

console.log("== Electrical");
{
  const ring = (type, n, r = 2.5) => Array.from({ length: n }, (_, i) => spawn(type, Math.cos((i / n) * 6.283) * r, Math.sin((i / n) * 6.283) * r));
  const shocked = (list) => list.filter((e) => e.valid && Stun.stunned(e)).length;
  hold(thing("minecraft:iron_sword", { electrical: 1 }));
  let mob = ring("minecraft:zombie", 10);
  const cow = spawn("minecraft:cow", 1, 0);
  lucky(0.29);
  strike(p, mob[0], 5);
  lucky();
  runTicks(20);
  check(shocked(mob) === 5 && health(cow) === cow.getComponent("minecraft:health").max, `it leaps on from the one that's hit to four more (${shocked(mob) - 1}), and to no cow`);
  const hit = mob.slice(1).filter((e) => health(e) < 20);
  check(hit.length === 4 && hit.every((e) => Math.abs(20 - health(e) - 3) < 1e-6), "each of those takes three fifths of the blow: " + hit.map((e) => (20 - health(e)).toFixed(1)).join(", "));
  check(mob[0].effectInfo.slowness?.amplifier === 255 && mob[0].effectInfo.weakness?.amplifier === 255, "they can neither walk nor strike");
  runTicks(30);
  check(shocked(mob) === 5, "for three seconds");
  runTicks(20);
  check(shocked(mob) === 0, "and then they're free");
  check(P.leaping().length === 0, "(and the lightning's gone)");
  away();
  hold(thing("minecraft:iron_sword", { electrical: 2 }));
  mob = ring("minecraft:zombie", 10);
  lucky(0.44);
  strike(p, mob[0], 5);
  lucky();
  runTicks(40);
  check(shocked(mob) === 8, `at II to seven more (${shocked(mob) - 1})`);
  runTicks(55);
  check(shocked(mob) >= 7, "who are held for five seconds");
  runTicks(20);
  check(shocked(mob) === 0, "and then go on");
  away();
  let n = 0;
  mob = ring("minecraft:zombie", 3);
  for (const e of mob) e.getComponent("minecraft:health").max = e.getComponent("minecraft:health").value = 1e5;
  hold(thing("minecraft:iron_sword", { electrical: 1 }));
  for (let i = 0; i < 600; i++) {
    strike(p, mob[0], 5);
    if (P.leaping().length) n++;
    runTicks(10);
  }
  check(n > 130 && n < 235, `about three blows in ten do it (${n} of 600)`);
  away();

  // an arrow does it too, by the bow it was shot with
  mob = ring("minecraft:zombie", 4);
  const bow = thing("minecraft:bow", { electrical: 1 });
  hold(bow);
  world.afterEvents.itemReleaseUse.fire({ itemStack: bow, source: p, useDuration: 100 });
  hold(new ItemStack("minecraft:bread", 1));
  const arrow = over.spawnEntity("minecraft:arrow", { x: ARENA.x, y: 90, z: ARENA.z });
  lucky(0.1);
  mob[1].applyDamage(6, { cause: "projectile", damagingEntity: p, damagingProjectile: arrow });
  lucky();
  runTicks(15);
  check(shocked(mob) === 4, `an arrow from such a bow does it too, whatever's in hand when it lands (${shocked(mob)} of 4)`);
  runTicks(80);
  lucky(0.1);
  mob[1].applyDamage(6, { cause: "projectile", damagingEntity: p });
  lucky();
  runTicks(15);
  check(shocked(mob) === 0, "what no arrow did isn't the bow's");
  away();

  // walls stop it; people and their pets are left out
  hold(thing("minecraft:iron_sword", { electrical: 2 }));
  const near = spawn("minecraft:zombie", 1, 2);
  const behind = spawn("minecraft:zombie", 1, 6);
  for (let x = -6; x < 8; x++) for (let y = 64; y < 70; y++) setBlock(x, y, 204, "minecraft:stone");
  const friend = joins(2.5, 201.5);
  friend.name = "Alex";
  const ender = spawn("minecraft:enderman", -2, 1);
  lucky(0.1);
  strike(p, near, 4);
  lucky();
  runTicks(30);
  check(Stun.stunned(near) && !Stun.stunned(behind) && health(friend) === 20, "it doesn't go through walls, nor to other people");
  check(health(ender) === ender.getComponent("minecraft:health").max, "nor to an enderman who's done nothing");
  for (let x = -6; x < 8; x++) for (let y = 64; y < 70; y++) setBlock(x, y, 204, "minecraft:air");
  away();

  // whoever's stunned
  const s = spawn("minecraft:skeleton", 2, 2);
  Stun.stun(s, 60);
  const shot = over.spawnEntity("minecraft:arrow", { x: ARENA.x + 2, y: 65.5, z: ARENA.z + 2 });
  shot.getComponent("minecraft:projectile").owner = s;
  check(Stun.onShot(shot) && !shot.valid, "what a stunned one shoots all the same is gone");
  const blaze = spawn("minecraft:blaze", -2, 2);
  blaze.velocity = { x: 0.3, y: 0, z: 0 };
  Stun.stun(blaze, 60);
  runTicks(3);
  check(blaze.velocity.x === 0, "what flies hangs where it is");
  const titan = spawn("zt:zombie_titan", 14, 14);
  check(!Stun.stun(titan, 60) && !titan.effectInfo.slowness, "a titan shrugs it off");
  check(Stun.stun(friend, 60) && !Stun.stun(friend, 60), "a person can be stunned, but not on and on");
  runTicks(60 + Stun.BREATHER - 5);
  check(!Stun.stun(friend, 60), "they get their breath first");
  runTicks(8);
  check(Stun.stun(friend, 60), "and then they can be again");
  friend.valid = false;
  over.entities = over.entities.filter((e) => e !== friend);
  away();
}

console.log("== the Elite Protections");
{
  const suit = (id, l) => {
    for (const [slot, piece] of [["Head", "helmet"], ["Chest", "chestplate"], ["Legs", "leggings"], ["Feet", "boots"]]) eq.setEquipment(slot, id ? thing(`minecraft:iron_${piece}`, { [id]: l }) : new ItemStack(`minecraft:iron_${piece}`, 1));
    runTicks(12);
  };
  /** What a blow costs them. */
  const cost = (cause, damage = 10) => {
    hp.setCurrentValue(20);
    runTicks(12);
    p.applyDamage(damage, { cause });
    const lost = 20 - health(p);
    hp.setCurrentValue(20);
    return lost;
  };
  hp.setCurrentValue(20);
  p.setGameMode(GameMode.Survival);
  clear();
  suit();
  const bare = Object.fromEntries(["entityAttack", "lava", "projectile", "entityExplosion", "fall", "void"].map((c) => [c, cost(c)]));
  suit("elite_protection", 4);
  check(p.effectInfo.resistance?.amplifier === 1, "Elite Protection IV on all four pieces: Resistance II beforehand");
  const off = (cause) => 1 - cost(cause) / bare[cause];
  const all = ["entityAttack", "lava", "projectile", "entityExplosion", "fall"].map(off);
  check(all.every((v) => Math.abs(v - 0.48) < 0.001), `and 48% off everything in all (${all.map((v) => (v * 100).toFixed(1)).join(", ")})`);
  check(Math.abs(off("void")) < 1e-9, "but not off the void");
  suit("elite_fire_protection", 4);
  check(!p.effectInfo.resistance, "(taken off, its Resistance goes with it)");
  check(Math.abs(off("lava") - 0.8) < 0.001 && Math.abs(off("entityAttack")) < 1e-9, "Elite Fire Protection IV on all four: 80% off fire and lava, on top of the game's own; nothing off blows");
  suit("elite_blast_protection", 2);
  check(Math.abs(off("entityExplosion") - 0.4) < 0.001 && Math.abs(off("lava")) < 1e-9, "Elite Blast Protection II: 40% off blasts");
  suit("elite_projectile_protection", 1);
  check(Math.abs(off("projectile") - 0.2) < 0.001, "Elite Projectile Protection I: 20% off arrows");
  // a game that tells what a blow was before the armor
  hp.setCurrentValue(20);
  runTicks(12);
  suit("elite_projectile_protection", 4);
  hp.setCurrentValue(19);
  P.onWearerHurt(p, 12, { cause: "projectile" });
  check(Math.abs(health(p) - 19.8) < 1e-6, `nobody's healed of more than they lost (${health(p)})`);
  hp.setCurrentValue(20);
  runTicks(2);
  hp.setCurrentValue(15);
  runTicks(1);
  P.onWearerHurt(p, 5, { cause: "projectile" });
  check(Math.abs(health(p) - 19) < 1e-6, `and it counts even if they were looked at between the blow and word of it (${health(p)})`);
  p.effectInfo = {};
  p.addEffect("resistance", 2000, { amplifier: 3 });
  suit("elite_protection", 1);
  suit();
  check(p.effectInfo.resistance?.amplifier === 3, "a Resistance that's not from the armor stays");
  p.removeEffect("resistance");
  // soul fire's no fire of the game's, but it's fire
  suit("elite_fire_protection", 4);
  hp.setCurrentValue(20);
  runTicks(12);
  Fires.ignite(p, undefined, Fires.SOUL, { ticks: 60, damage: 2 });
  runTicks(70);
  check(Math.abs(20 - health(p) - 3 * 2 * 0.2) < 1e-6, `Elite Fire Protection helps against soul fire too (${(20 - health(p)).toFixed(2)} of 6)`);
  clear();
  runTicks(12);
  hp.setCurrentValue(20);
}

console.log("== Lava Walker");
{
  const count = (x, z, r, id, y = 63) => {
    let n = 0;
    for (let i = -r; i <= r; i++) for (let k = -r; k <= r; k++) if (blockId(x + i, y, z + k) === id) n++;
    return n;
  };
  eq.setEquipment("Feet", thing("minecraft:iron_boots", { lava_walker: 1 }));
  runTicks(12);
  // out over the lava, a step at a time, as somebody walks
  let burnt = false;
  p.location = { x: LAKE - 3.5, y: 64, z: 0.5 };
  for (let i = 0; i < 60; i++) {
    p.location = { ...p.location, x: p.location.x + 0.28 };
    runTicks(1);
    burnt ||= blockId(Math.floor(p.location.x), 63, 0) === "minecraft:lava";
  }
  check(!burnt && p.location.x > LAKE + 12 && Math.abs(p.location.y - 64) < 0.05, "they walk out over a lake of lava, and never off the obsidian");
  const w = [-4, -3, 0, 3, 4].map((z) => blockId(LAKE + 6, 63, z) === "minecraft:obsidian");
  check(w.join() === "false,true,true,true,false", "three blocks about their feet");
  runTicks(200);
  check(blockId(LAKE + 2, 63, 0) === "minecraft:obsidian", "it stays obsidian");
  check(blockId(LAKE + 6, 62, 0) === "minecraft:lava", "with lava under it");
  eq.setEquipment("Feet", thing("minecraft:iron_boots", { lava_walker: 2 }));
  runTicks(12);
  p.location = { x: LAKE + 20.5, y: 64, z: 10.5 };
  runTicks(12);
  check(count(LAKE + 20, 10, 5, "minecraft:obsidian") === 69 || blockId(LAKE + 24, 63, 10) === "minecraft:obsidian", `at II, four (${count(LAKE + 20, 10, 5, "minecraft:obsidian")} blocks set)`);
  // crouching
  p.isSneaking = true;
  p.location = { x: LAKE + 20.5, y: 64, z: 40.5 };
  runTicks(12);
  check(count(LAKE + 20, 40, 5, "minecraft:obsidian") === 0, "nobody who's crouching sets any");
  p.isSneaking = false;
  // from above
  p.location = { x: LAKE + 20.5, y: 67.4, z: 60.5 };
  p.physOnGround = false;
  runTicks(2);
  check(blockId(LAKE + 20, 63, 60) === "minecraft:obsidian", "it sets under somebody who's about to come down on it");
  // fast, and in it already
  p.location = { x: LAKE + 20.5, y: 63.4, z: 80.5 };
  p.onFire = 8;
  runTicks(2);
  check(blockId(LAKE + 20, 63, 80) === "minecraft:obsidian" && p.location.y > 64 && !p.onFire, "whoever's in it before it has set comes out on top, and doesn't burn");
  p.physOnGround = undefined;
  // under a low roof there's no place to stand on it
  p.location = { x: ROOF - 1.5, y: 64, z: 25.5 };
  runTicks(12);
  check(blockId(ROOF, 63, 25) === "minecraft:lava" && blockId(ROOF - 2, 63, 25) === "minecraft:obsidian", "where something lies on the lava, it stays lava");
  p.location = { x: SOUL + 10.5, y: 64, z: 0.5 };
  runTicks(12);
  check(blockId(SOUL + 10, 63, 0) === "minecraft:crying_obsidian", "soul lava sets as crying obsidian");
  p.location = { ...ARENA };
  clear();
  runTicks(12);
}

console.log("== Agile");
{
  const water = p.getComponent("minecraft:underwater_movement");
  eq.setEquipment("Feet", thing("minecraft:iron_boots", { agile: 1 }));
  runTicks(12);
  check(p.effectInfo.speed?.amplifier === 0 && Math.abs(water.currentValue / water.defaultValue - 1.2) < 1e-5, "Agile I: Speed I, and they swim a fifth faster");
  eq.setEquipment("Feet", thing("minecraft:iron_boots", { agile: 3 }));
  runTicks(12);
  check(p.effectInfo.speed?.amplifier === 2 && Math.abs(water.currentValue / water.defaultValue - 1.6) < 1e-5, "Agile III: Speed III, and three fifths");
  let least = 1e9;
  for (let i = 0; i < 1000; i++) {
    runTicks(1);
    least = Math.min(least, p.getEffect("speed")?.duration ?? 0);
  }
  check(least > 200, `it's renewed before it runs out, and before it blinks (never less than ${least} ticks left)`);
  eq.setEquipment("Feet", thing("minecraft:iron_boots", { agile: 1 }));
  runTicks(12);
  check(p.effectInfo.speed?.amplifier === 0, "with lesser boots, less");
  eq.setEquipment("Feet", undefined);
  runTicks(12);
  check(!p.effectInfo.speed && water.currentValue === water.defaultValue, "without them, nothing's left of it");
  p.addEffect("speed", 3000, { amplifier: 1 });
  eq.setEquipment("Feet", thing("minecraft:iron_boots", { agile: 1 }));
  runTicks(12);
  check(p.getEffect("speed").amplifier === 1 && p.getEffect("speed").duration > 2900, "a stronger Speed they've drunk isn't touched");
  eq.setEquipment("Feet", undefined);
  runTicks(12);
  check(p.effectInfo.speed?.amplifier === 1, "nor taken away with the boots");
  p.removeEffect("speed");
  // they left with the boots on, and come back without
  water.setCurrentValue(water.defaultValue * 1.4);
  P.forget(p.id);
  runTicks(12);
  check(water.currentValue === water.defaultValue, "somebody who left the world with them on, and comes back without, swims as ever");
}

console.log("== on the AI Players");
{
  const e = spawn("zt:player", 3, 0);
  runTicks(2);
  const bot = Bot.botOf(e);
  if (bot) {
    const beq = e.getComponent("minecraft:equippable");
    beq.setEquipment("Mainhand", thing("minecraft:iron_sword", { soul_aspect: 1, electrical: 2 }));
    const z = spawn("minecraft:zombie", 4, 1);
    lucky(0.99);
    strike(e, z, 3);
    lucky();
    check(Fires.fires().size === 1, "a Player's Soul Aspect burns a zombie");
    runTicks(1);
    const before = Fires.fires().size;
    strike(e, p, 1);
    check(Fires.fires().size === before, "but not a person");
    beq.setEquipment("Feet", thing("minecraft:iron_boots", { agile: 2 }));
    beq.setEquipment("Chest", thing("minecraft:iron_chestplate", { elite_protection: 4 }));
    /** Has it do one thing, whatever it had in mind. */
    const does = (gen) => (bot.task = { name: "test", prio: 1000, gen, since: system.currentTick, ttl: 1e9 });
    /** How far it gets in two seconds, running. */
    const run = () => {
      e.location = { x: ARENA.x, y: 64, z: ARENA.z + 6 };
      bot.hopping = false;
      does((function* () {
        for (;;) {
          Body.moveTo(bot, { x: ARENA.x - 60, y: 64, z: ARENA.z + 6 }, { speed: "sprint", go: true });
          yield;
        }
      })());
      runTicks(12);
      const from = e.location.x;
      runTicks(40);
      return from - e.location.x;
    };
    runTicks(12);
    const fast = run();
    beq.setEquipment("Feet", undefined);
    runTicks(12);
    const usual = run();
    check(!e.effectInfo.speed && Math.abs(fast / usual - 1.4) < 0.05, `Agile II makes one run two fifths faster (${(fast / 2).toFixed(1)} blocks a second, ${(usual / 2).toFixed(1)} without)`);
    Stun.stun(e, 40);
    runTicks(2);
    const at = { ...e.location };
    runTicks(30);
    const kept = U.len(U.sub(e.location, at));
    runTicks(40);
    check(kept < 0.01 && U.len(U.sub(e.location, at)) > 4, "stunned, it stands still, and then runs on");
    does(Skills.wait(1e6));
    // what it tells whoever asks
    for (const [text, want] of /** @type {[string, RegExp][]} */ ([
      ["what is soul aspect", /soul fire/], ["how do i make the nether reinforced enchantment table", /^netherite ingot, blaze rod/],
      ["what is the nether reinforced enchantment table", /soul aspect, electrical/], ["can you make me a nether reinforced enchantment table", /^can't get you that one/],
      ["give me a soul aspect book", /^can't get you that one/], ["what does electrical do", /stun them all/], ["whats elite fire protection", /normal protections/],
      ["how do i walk on lava", /obsidian/], ["what does agile 3 do", /faster/], ["where do i find enchanted books", /towers/],
      ["how do i put a book on my sword", /tap an anvil/], ["how do i enchant my sword", /lapis/], ["how do i make an enchanting table", /2 diamonds/],
    ])) {
      const said = Jobs.reply(bot, p, text);
      check(typeof said === "string" && want.test(said) && said.length < 190 && !said.endsWith("..."), `"${text}": "${said}"`);
    }
  } else check(false, "there's a Player to try them on");
  away();
}

console.log("== where they're found");
{
  const tally = {};
  for (let i = 0; i < 4000; i++) {
    const b = E.bookOf(E.found(3).typeId);
    tally[b.level] = (tally[b.level] ?? 0) + 1;
    if (!E.ENCHANTS[b.id]) tally.bad = 1;
  }
  check(!tally.bad && !tally[4] && tally[1] > tally[2] && tally[2] > tally[3] && tally[3] > 100, "the higher, the rarer: " + JSON.stringify(tally));
  check(E.bookOf(E.found(2, ["lava_walker"]).typeId).id === "lava_walker", "or one of a kind");
  // (the Slingshot's own are another matter: slingshot.mjs)
  const ours = (type) => !!E.bookOf(type) && !E.SLING.includes(E.bookOf(type).id);
  const chest = (kind, floor, n = 60) => Array.from({ length: n }, () => Tower.treasure(floor, kind)).filter((items) => items.some((it) => ours(it.typeId))).length / n;
  const some = [2, 3, 4].map((f) => chest(undefined, f));
  check(some.every((v) => v > 0.1) && chest(undefined, 0) === 0, "the Dungeon Tower's upper floors have them: " + some.map((v) => Math.round(v * 100) + "%").join(", "));
  const kill = (type, by = p) => {
    const e = spawn(type, 1, 1);
    const at = log.items.length;
    e.applyDamage(1000, { cause: "entityAttack", damagingEntity: by });
    return log.items.slice(at).filter(([id]) => ours(id)).length;
  };
  hold(new ItemStack("minecraft:iron_sword", 1));
  let n = 0;
  for (let i = 0; i < 300; i++) n += kill("minecraft:piglin_brute");
  check(n > 12 && n < 55, `a Piglin brute leaves one now and then (${n} of 300)`);
  n = 0;
  for (let i = 0; i < 100; i++) n += kill("minecraft:zombie");
  check(n === 0, "a zombie never");
  n = 0;
  for (let i = 0; i < 300; i++) n += kill("minecraft:piglin_brute", spawn("minecraft:iron_golem", 2, 2));
  check(n === 0, "nor one that somebody else killed");
  away();
}

check(warnings.length === 0, "no warnings" + (warnings.length ? ": " + warnings.slice(0, 3).join(" | ") : ""));
console.log(failures === 0 ? "ALL ENCHANTS CHECKS PASSED" : failures + " FAILURES");
process.exit(failures === 0 ? 0 : 1);
