// Gilded Netherite: the Block Extractor and what it draws out of what; the smithing table's menu, and what a piece
// keeps; what the weapons do to whom, and the armor for whoever wears it; and where the template's found.
//   node tools/sim/run.mjs gilded          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EnchantmentTypes, GameMode, ItemStack, Player, blockId, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";
import { ui } from "@minecraft/server-ui";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
sim.oneHand = true;
sim.terrain = (dimId, x, y) => (y >= 64 ? "minecraft:air" : "minecraft:stone");
await import("./scripts/main.js");
const G = await import("./scripts/gilded.js");
const E = await import("./scripts/enchants.js");
const Glowite = await import("./scripts/glowite.js");
const Fires = await import("./scripts/fires.js");
const Soul = await import("./scripts/soul_lava.js");
const Gen = await import("./scripts/nether_gen.js");
const Titan = await import("./scripts/titan.js");
const U = await import("./scripts/util.js");
const over = world.getDimension("overworld");
const nether = world.getDimension("nether");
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
const joins = (x, z, dim = over) => {
  const who = new Player(dim, { x, y: 64, z });
  dim.entities.push(who);
  return who;
};
const p = joins(0.5, 0.5);
const bag = p.getComponent("minecraft:inventory").container;
const eq = p.getComponent("minecraft:equippable");
const hp = p.getComponent("minecraft:health");
const hold = (item) => bag.setItem(p.selectedSlotIndex, item);
const held = () => bag.getItem(p.selectedSlotIndex);
const items = (c = bag) => Array.from({ length: c.size }, (_, i) => c.getItem(i)).filter(Boolean);
const count = (id) => items().reduce((n, it) => n + (it.typeId === id ? it.amount : 0), 0);
const clear = () => {
  for (let i = 0; i < bag.size; i++) bag.setItem(i, undefined);
  for (const s of ["Head", "Chest", "Legs", "Feet", "Offhand"]) eq.setEquipment(s, undefined);
};
const luck = Math.random;
const lucky = (v) => {
  Math.random = v === undefined ? luck : () => v;
};
let answer = () => ({ canceled: true });
ui.answer = (form, who) => answer(form, who);
const buttons = (form) => form.items.filter((i) => i.type === "button").map((b) => plain(b.text));
const said = () => plain(log.messages.filter((m) => m.startsWith("[actionbar]")).at(-1) ?? "");
/** A tap on a block: is it left to the game? @returns {boolean} */
const tap = (at, who = p) => {
  const block = who.dimension.getBlock(at);
  const ev = { player: who, block, itemStack: who.getComponent("minecraft:equippable").getEquipment("Mainhand"), isFirstEvent: true, blockFace: "Up", cancel: false };
  world.beforeEvents.playerInteractWithBlock.fire(ev);
  if (!ev.cancel && block.typeId === G.EXTRACTOR && !who.isSneaking) comp.onPlayerInteract({ player: who, block, dimension: who.dimension });
  return !ev.cancel;
};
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
const stack = (id, n = 1) => new ItemStack(id, n);

console.log("== what it is");
const NAMES = ["sword", "pickaxe", "axe", "shovel", "hoe", "spear", "helmet", "chestplate", "leggings", "boots"];
{
  const item = (n) => pack(`ZombieTitan_BP/items/${n}.json`)["minecraft:item"].components;
  const all = Object.fromEntries(NAMES.map((n) => [n, item("gilded_netherite_" + n)]));
  check(all.sword["minecraft:damage"] === 10 || all.sword["minecraft:damage"]?.value === 10, "the sword deals 10");
  const armor = (n, set) => item(set + n)["minecraft:wearable"].protection;
  const worn = NAMES.slice(6);
  const sum = (set) => worn.reduce((n, a) => n + armor(a, set), 0);
  check(worn.every((n) => armor(n, "gilded_netherite_") > armor(n, "glowite_")) || sum("gilded_netherite_") > sum("glowite_"), `more armor than Glowite: ${sum("gilded_netherite_")} to ${sum("glowite_")}`);
  const NETHERITE = { sword: 2031, pickaxe: 2031, axe: 2031, shovel: 2031, hoe: 2031, spear: 2031, helmet: 407, chestplate: 592, leggings: 555, boots: 481 };
  check(NAMES.every((n) => all[n]["minecraft:durability"].max_durability > NETHERITE[n]), "every piece lasts longer than netherite's: " + NAMES.map((n) => all[n]["minecraft:durability"].max_durability).join(", "));
  check(NAMES.every((n) => all[n]["minecraft:fire_resistant"]?.value), "and none burns up in lava");
  const told = NAMES.filter((n, i) => {
    const [line, more] = G.BETTER[n];
    const c = all[n];
    return i < 6 ? parseInt(line.slice(1)) !== (c["minecraft:damage"]?.value ?? c["minecraft:damage"])
      : parseInt(line) !== armor(n, "gilded_netherite_") || !more.startsWith(`${c["minecraft:durability"].max_durability} durability (${NETHERITE[n]})`);
  });
  check(!told.length, "and the smithing menu says so as it is" + (told.length ? ": not " + told.join(", ") : ""));
  const recipe = (n) => pack(`ZombieTitan_BP/recipes/${n}.json`);
  const shaped = (n) => {
    const r = recipe(n)["minecraft:recipe_shaped"];
    const c = {};
    for (const ch of r.pattern.join("").replace(/ /g, "")) c[(r.key[ch].item ?? r.key[ch]).replace(/^\w+:/, "")] = (c[(r.key[ch].item ?? r.key[ch]).replace(/^\w+:/, "")] ?? 0) + 1;
    return { c, to: r.result };
  };
  const ex = shaped("block_extractor");
  check(ex.c.redstone === 1 && ex.c.iron_ingot === 4 && ex.c.amethyst_shard === 4 && Object.keys(ex.c).length === 3, "the extractor's made of " + Object.entries(ex.c).map(([k, v]) => `${v} ${k}`).join(", "));
  const ingot = shaped("gilded_ingot");
  check(ingot.c.gilded_nugget === 9, "nine nuggets make an ingot");
}

console.log("== the Block Extractor");
const AT = { x: 3, y: 64, z: 0 };
const comp = sim.blockComponents.get("zt:block_extractor");
const working = (at = AT) => over.getBlock(at).permutation.getState("zt:working");
const loads = () => over.entities.filter((e) => e.valid && e.typeId === G.LOAD);
{
  setBlock(over, AT.x, AT.y, AT.z, G.EXTRACTOR);
  check(!!comp?.onPlayerInteract && !!comp.onTick && !!comp.onPlayerBreak, "its component is registered at startup");
  for (const [from, o] of Object.entries(G.TRACES)) {
    clear();
    hold(stack(from, 1));
    runTicks(12);
    const own = tap(AT);
    runTicks(2);
    const [e] = loads();
    const looks = e && e.props["zt:look"] === o.look && working() === 1 && U.len(U.sub(e.location, { x: 3.5, y: 64.375, z: 0.5 })) < 1e-6;
    check(!own && looks && count(from) === 1 && !count(G.NUGGET), `${from.slice(10)} goes in (and stays theirs till it's done)`);
    runTicks(25);
    check(!count(from) && count(o.left) === 1 && count(G.NUGGET) === 1 && working() === 0 && !loads().length, `and leaves ${o.left.slice(10)} and a Gilded Nugget: "${said()}"`);
  }
  // a stack of it
  clear();
  hold(stack("minecraft:gilded_blackstone", 40));
  runTicks(12);
  const t0 = system.currentTick;
  tap(AT);
  runTicks(100);
  const early = count(G.NUGGET);
  check(early > 4 && early < 9 && count("minecraft:gilded_blackstone") === 40 - early && count("minecraft:blackstone") === early, `a stack goes one by one (${early} after five seconds): "${said()}"`);
  let n = 0;
  while (working() && n++ < 60) runTicks(10);
  check(count(G.NUGGET) === 40 && count("minecraft:blackstone") === 40 && !count("minecraft:gilded_blackstone"), `all 40 in ${((system.currentTick - t0) / 20).toFixed(0)} seconds: "${said()}"`);
  // a tap stops it; one right after the first doesn't
  clear();
  hold(stack("minecraft:gold_ore", 20));
  runTicks(12);
  tap(AT);
  runTicks(4);
  tap(AT);
  runTicks(12);
  check(working() === 1, "a tap held down doesn't stop it again at once");
  runTicks(30);
  tap(AT);
  runTicks(2);
  const kept = count("minecraft:gold_ore");
  check(working() === 0 && kept + count("minecraft:stone") === 20 && count("minecraft:stone") === count(G.NUGGET) && !loads().length, `another tap does, and the ${kept} that weren't done are theirs`);
  // walking off; what's in the bag; somebody else
  runTicks(12);
  tap(AT);
  runTicks(5);
  p.location = { x: 40, y: 64, z: 0.5 };
  runTicks(30);
  check(working() === 0 && count("minecraft:gold_ore") === kept, `walking off stops it, and costs nothing: "${said()}"`);
  p.location = { x: 0.5, y: 64, z: 0.5 };
  hold(undefined);
  bag.setItem(12, stack("minecraft:nether_gold_ore", 3));
  bag.setItem(13, stack("minecraft:gold_ore", 2));
  let { seen, own } = await through(AT, "Nether Gold Ore");
  check(!own && seen[0].titleText === "Block Extractor" && buttons(seen[0]).length === 3, "with an empty hand, its menu: " + buttons(seen[0]).join(" | ").replace(/\n/g, ", "));
  check(working() === 1, "what's chosen there goes in");
  const q = joins(2.5, 2.5);
  q.getComponent("minecraft:inventory").container.setItem(0, stack("minecraft:gold_ore", 5));
  tap(AT, q);
  runTicks(1);
  check(working() === 1 && G.atWork().size === 1 && /somebody else/.test(said()), "nobody else can set it to work meanwhile, or stop it");
  runTicks(80);
  check(count("minecraft:netherrack") === 3 && working() === 0, "and it's done");
  q.remove();
  over.entities = over.entities.filter((e) => e !== q);
  // what it can't use
  clear();
  hold(stack("minecraft:cobblestone", 8));
  ({ seen, own } = await through(AT));
  check(!own && /Gilded Blackstone, Nether Gold Ore, Gold Ore and Deepslate Gold Ore/.test(plain(seen[0].bodyText)), "anything else in hand: it says what it takes");
  p.isSneaking = true;
  check(tap(AT) && !G.atWork().size, "crouching, a block's set down beside it as ever");
  p.isSneaking = false;
  // a full bag
  for (let i = 0; i < bag.size; i++) bag.setItem(i, stack("minecraft:dirt", 64));
  hold(stack("minecraft:gold_ore", 2));
  const lying = log.items.length;
  runTicks(12);
  tap(AT);
  runTicks(60);
  check(log.items.length >= lying + 2 && count("minecraft:gold_ore") === 0, "with a full bag, what comes out lies at their feet");
  // broken while it works; left running
  clear();
  hold(stack("minecraft:gold_ore", 5));
  runTicks(12);
  tap(AT);
  runTicks(5);
  comp.onPlayerBreak({ block: over.getBlock(AT), player: p, dimension: over });
  setBlock(over, AT.x, AT.y, AT.z, "minecraft:air");
  runTicks(30);
  check(!G.atWork().size && !loads().length && count("minecraft:gold_ore") === 5, "mined while it works, it stops, and nothing's lost");
  setBlock(over, AT.x, AT.y, AT.z, G.EXTRACTOR, { "zt:working": 1 });
  over.spawnEntity(G.LOAD, { x: 3.5, y: 64.375, z: 0.5 });
  comp.onTick({ block: over.getBlock(AT), dimension: over });
  check(working() === 0 && !loads().length, "one left running when the world was shut comes to rest");
}

console.log("== at a smithing table");
const TABLE = { x: -2, y: 64, z: 0 };
{
  setBlock(over, TABLE.x, TABLE.y, TABLE.z, "minecraft:smithing_table");
  clear();
  runTicks(250);
  check(tap(TABLE), "whoever has nothing to do with this gets the game's own screen");
  hold(stack(G.TEMPLATE, 2));
  check(/tap a smithing table/.test((runTicks(12), said())), `the template in hand: "${said()}"`);
  let { seen, own } = await through(TABLE);
  check(!own && /still need a Gilded Ingot and a netherite sword, tool or piece of armor\./.test(plain(seen[0].bodyText)), "with the template in hand: what's missing (" + plain(seen[0].bodyText).split("\n").find((l) => /still/.test(l)) + ")");
  runTicks(250);
  bag.setItem(5, stack(G.INGOT, 3));
  const sword = stack("minecraft:netherite_sword");
  sword.nameTag = "Old Faithful";
  sword.getComponent("enchantable").addEnchantment({ type: EnchantmentTypes.get("sharpness"), level: 5 });
  sword.getComponent("enchantable").addEnchantment({ type: EnchantmentTypes.get("looting"), level: 3 });
  sword.getComponent("durability").damage = 700;
  sword.setLore(["§7from my grandfather"]);
  E.write(sword, { electrical: 2 });
  bag.setItem(6, sword);
  bag.setItem(7, stack("minecraft:diamond_axe"));
  eq.setEquipment("Chest", stack("minecraft:netherite_chestplate"));
  ({ seen, own } = await through(TABLE, "Old Faithful", "Gild it"));
  check(buttons(seen[0]).length === 3 && buttons(seen[0])[0].startsWith("Netherite Chestplate (on you)") && buttons(seen[0])[1].startsWith("Old Faithful"), "a list of what can be gilded: " + buttons(seen[0]).join(" | ").replace(/\n/g, ", "));
  check(/25 times the damage to titans/.test(plain(seen[1].bodyText)) && !/trim/.test(seen[1].bodyText), "then what comes of it");
  const now = bag.getItem(6);
  const ench = now?.getComponent("enchantable").getEnchantments().map((e) => `${e.type.id.slice(10)} ${e.level}`).sort().join(", ");
  check(now?.typeId === "zt:gilded_netherite_sword" && now.nameTag === "Old Faithful" && ench === "looting 3, sharpness 5", `it's a ${now?.typeId}, still called ${now?.nameTag}, with ${ench}`);
  check(E.read(now).electrical === 2 && now.getComponent("durability").damage === 700 && now.getLore().some((l) => /grandfather/.test(l)) && now.getLore().some((l) => /Electrical II/.test(plain(l))), "with its Electrical II, its lore, and its wear");
  check(count(G.TEMPLATE) === 1 && count(G.INGOT) === 2, "for one template and one ingot");
  ({ seen } = await through(TABLE, "Netherite Chestplate", "Gild it"));
  check(/armor trim doesn't come along/.test(plain(seen[1].bodyText)) && eq.getEquipment("Chest").typeId === "zt:gilded_netherite_chestplate", "what's worn is gilded where it is; it says that a trim won't stay");
  check(!count(G.TEMPLATE) && count(G.INGOT) === 1, "and that was the last template");
  bag.setItem(8, stack("minecraft:netherite_axe"));
  check(tap(TABLE), "without a template or an ingot in hand, nor all it takes, the table's own again");
  // every piece, in Creative
  clear();
  p.setGameMode(GameMode.Creative);
  let all = 0;
  for (const n of NAMES) {
    hold(stack(G.INGOT, 1));
    bag.setItem(9, stack("minecraft:netherite_" + n));
    await through(TABLE, "Netherite " + n[0].toUpperCase() + n.slice(1), "Gild it");
    all += bag.getItem(9)?.typeId === "zt:gilded_netherite_" + n && held().amount === 1;
  }
  check(all === 10, `all ten kinds of netherite gear can be gilded; in Creative for nothing (${all})`);
  p.setGameMode(GameMode.Survival);
  // the table's own screen
  clear();
  hold(stack(G.TEMPLATE, 1));
  bag.setItem(5, stack(G.INGOT, 1));
  bag.setItem(6, stack("minecraft:netherite_boots"));
  await through(TABLE, "The smithing table's own");
  check(tap(TABLE), "whoever wants the table's own screen gets it with the next tap");
  runTicks(250);
  p.isSneaking = true;
  check(tap(TABLE), "crouching, it's always the table's own");
  p.isSneaking = false;
  // put away while the menu's open
  let k = 0;
  answer = () => {
    if (k++ === 1) bag.setItem(6, stack("minecraft:stick"));
    return { canceled: false, selection: 0 };
  };
  runTicks(12);
  tap(TABLE);
  for (let i = 0; i < 4; i++) await settle();
  answer = () => ({ canceled: true });
  check(bag.getItem(6).typeId === "minecraft:stick" && count(G.TEMPLATE) === 1 && count(G.INGOT) === 1, `whoever's put it away by then keeps all they had: "${said()}"`);
}

console.log("== what it does");
{
  clear();
  const fresh = (id, at = { x: 6, y: 64, z: 6 }) => {
    const e = over.spawnEntity(id, at);
    runTicks(1);
    return e;
  };
  const blow = (e, n = 11, by = p, cause = "entityAttack") => {
    const h = e.getComponent("minecraft:health");
    const was = h.currentValue;
    e.applyDamage(n, { cause, damagingEntity: by });
    return was - h.currentValue;
  };
  for (const n of ["sword", "axe", "spear"]) {
    const cow = fresh("minecraft:cow");
    cow.getComponent("minecraft:health").setCurrentValue(10);
    hold(stack("zt:gilded_netherite_" + n));
    blow(cow, 2);
    check(cow.onFire === G.CFG.burn, `struck with the ${n}, a cow burns (${cow.onFire} seconds)`);
    cow.remove();
  }
  const z = fresh("minecraft:zombie");
  hold(stack("minecraft:netherite_sword"));
  blow(z, 2);
  check(!z.onFire, "not off plain netherite");
  hold(stack("zt:gilded_netherite_sword"));
  blow(z, 2, p, "projectile");
  check(!z.onFire, "nor from an arrow");
  z.setOnFire(16);
  blow(z, 2);
  check(z.onFire === 16, "a longer fire of the game's own (Fire Aspect) goes on");
  z.remove();
  const blaze = fresh("minecraft:blaze");
  blow(blaze, 2);
  check(!blaze.onFire || Fires.fireproof(blaze), "what fire can't hurt doesn't burn");
  blaze.remove();
  const soul = E.write(stack("zt:gilded_netherite_sword"), { soul_aspect: 1 });
  hold(soul);
  const pig = fresh("minecraft:pig");
  blow(pig, 1);
  check(!pig.onFire && Fires.fires().has(pig.id), "with Soul Aspect on it, it's soul fire instead");
  Fires.putOut(pig.id);
  pig.remove();

  // the giants
  const LIST = ["zombie_titan", "skeleton_titan", "creeper_titan", "spider_titan", "omegafish", "ultima_iron_golem", "necromancer_titan", "osmatron", "asmodeus"];
  check(Titan.TITAN_IDS.length === LIST.length && LIST.every((n) => Titan.TITAN_IDS.includes("zt:" + n)), "the nine giants there are");
  for (const n of LIST) {
    const e = over.spawnEntity("zt:" + n, { x: 30, y: 64, z: 30 });
    // (open to a blow, whatever that takes with each)
    const open = () => {
      for (const [k, v] of [["zt:birth", false], ["zt:armed", false], ["zt:enraged", false], ["zt:stunned", n !== "necromancer_titan"], ["zt:down", false], ["zt:hot", false]]) if (e.props[k] !== undefined) e.setProperty(k, v);
      if (n === "osmatron") for (const g of [...e.groups]) if (/ward/.test(g)) e.groups.delete(g);
    };
    const strike = (...a) => (open(), blow(e, ...a));
    hold(stack("minecraft:netherite_sword"));
    const plainly = strike(9);
    hold(stack("zt:gilded_netherite_sword"));
    const gilded = strike(11);
    hold(stack("zt:gilded_netherite_hoe"));
    const hoe = strike(8);
    const arrow = strike(9, p, "projectile");
    const spell = (() => {
      const h = e.getComponent("minecraft:health");
      const was = h.currentValue;
      open();
      U.hurt(e, 20, p);
      return was - h.currentValue;
    })();
    check(plainly === 9 && gilded === 275 && hoe === 200 && arrow <= 9 && Math.abs(spell - 20) < 1e-6, `${n}: ${plainly} from a netherite sword, ${gilded} from a gilded one (hoe ${hoe}, an arrow ${arrow}, a spell of 20 cast before ${spell.toFixed(0)})`);
    e.remove();
  }
  const cow = fresh("minecraft:cow");
  cow.getComponent("minecraft:health").setCurrentValue(10);
  hold(stack("zt:gilded_netherite_sword"));
  U.hurt(cow, 4, p);
  check(cow.getComponent("minecraft:health").currentValue === 6, "on anything else a spell does what it always does");
  cow.remove();
  runTicks(5);
}

console.log("== the armor");
{
  clear();
  const z = over.spawnEntity("minecraft:zombie", { x: 3, y: 64, z: 0.5 });
  runTicks(1);
  const hit = (n) => {
    hp.setCurrentValue(20);
    p.knockbacks = [];
    p.applyDamage(n, { cause: "entityAttack", damagingEntity: z });
    return { left: hp.currentValue, push: Math.hypot(p.knockbacks.at(-1)?.x ?? 0, p.knockbacks.at(-1)?.z ?? 0) };
  };
  const wear = (set, slots = ["Head", "Chest", "Legs", "Feet"]) => slots.forEach((s) => eq.setEquipment(s, stack(set + { Head: "helmet", Chest: "chestplate", Legs: "leggings", Feet: "boots" }[s])));
  check(hit(6).left === 14, "a hit of 6 without any");
  wear("zt:glowite_");
  const g = [hit(6), hit(12)];
  wear("zt:gilded_netherite_");
  const n = [hit(6), hit(12)];
  check(Math.abs(n[0].left - (14 + 6 * 0.28)) < 1e-6 && Math.abs(n[1].left - (8 + 12 * 0.4)) < 1e-6 && n[0].left > g[0].left && n[1].left > g[1].left, `the full set takes ${(100 * (n[0].left - 14) / 6).toFixed(0)}% off a hit of 6 and ${(100 * (n[1].left - 8) / 12).toFixed(0)}% off one of 12 (Glowite: 20% and 30%)`);
  check(Math.abs(n[0].push - 0.32) < 1e-9 && n[0].push > g[0].push, "and holds 80% of the push (Glowite: 60%)");
  wear("zt:glowite_", ["Head", "Legs"]);
  check(Math.abs(hit(6).left - (14 + 6 * 0.24)) < 1e-6, "pieces of both count together");
  z.remove();
  clear();
  hp.setCurrentValue(20);
}

console.log("== in lava, and soul lava");
{
  const burnt = NAMES.concat("ingot", "nugget", "upgrade_smithing_template").map((n) => (NAMES.includes(n) ? "zt:gilded_netherite_" + n : "zt:gilded_" + n));
  const keeps = burnt.filter((id) => pack(`ZombieTitan_BP/items/${id.slice(3)}.json`)["minecraft:item"].components["minecraft:fire_resistant"]?.value);
  check(NAMES.every((n) => keeps.includes("zt:gilded_netherite_" + n)) && typeof Soul.soulTick === "function", "fire has nothing on: " + keeps.map((id) => id.slice(3)).join(", "));
}

console.log("== a bastion's treasure");
{
  const q = joins(100.5, 100.5, nether);
  const open = (at) => {
    const block = nether.getBlock(at);
    world.beforeEvents.playerInteractWithBlock.fire({ player: q, block, itemStack: undefined, isFirstEvent: true, blockFace: "Up", cancel: false });
  };
  const chest = (x, first = []) => {
    const at = { x, y: 64, z: 100 };
    setBlock(nether, x, 64, 100, "minecraft:chest");
    const c = nether.getBlock(at).getComponent("minecraft:inventory").container;
    first.forEach((id, i) => c.setItem(i, stack(id)));
    return { at, c };
  };
  const RICH = ["minecraft:netherite_upgrade_smithing_template", "minecraft:diamond_sword", "minecraft:gold_ingot"];
  const POOR = ["minecraft:netherite_upgrade_smithing_template", "minecraft:gold_ingot", "minecraft:crossbow"];
  const has = (c) => items(c).filter((i) => i.typeId === G.TEMPLATE).length;
  const fills = (c, what) => what.forEach((id, i) => c.setItem(i, stack(id)));
  lucky(0.1);
  let { at, c } = chest(101);
  open(at);
  fills(c, RICH);
  runTicks(5);
  check(has(c) === 1 && items(c).length === 4, "a treasure chest, as it's first opened: the template's with it");
  c.setItem(items(c).length, undefined);
  for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === G.TEMPLATE) c.setItem(i, undefined);
  open(at);
  runTicks(5);
  check(!has(c), "once: whoever's taken it doesn't find another");
  ({ at, c } = chest(103));
  open(at);
  runTicks(1);
  fills(c, RICH);
  runTicks(5);
  check(has(c) === 1, "also if the game takes a tick to fill it");
  ({ at, c } = chest(105));
  open(at);
  fills(c, POOR);
  runTicks(5);
  check(!has(c), "not in a bastion's other chests");
  ({ at, c } = chest(107, RICH));
  open(at);
  runTicks(5);
  check(has(c) === 1, "one that somebody opened before this pack was there counts, the first time");
  ({ at, c } = chest(109, RICH));
  world.afterEvents.playerPlaceBlock.fire({ player: q, block: nether.getBlock(at), dimension: nether });
  open(at);
  runTicks(5);
  check(!has(c), "but none that a player set down");
  lucky(0.5);
  ({ at, c } = chest(111));
  open(at);
  fills(c, RICH);
  runTicks(5);
  check(!has(c), "and most have none");
  // broken unopened
  lucky(0.1);
  ({ at, c } = chest(113));
  const lying = log.items.length;
  world.beforeEvents.playerBreakBlock.fire({ player: q, block: nether.getBlock(at), itemStack: undefined, cancel: false });
  setBlock(nether, at.x, at.y, at.z, "minecraft:air");
  for (const id of RICH) nether.spawnItem(stack(id), { x: at.x + 0.5, y: 64.5, z: 100.5 });
  runTicks(5);
  const fell = log.items.slice(lying).filter((i) => (i.typeId ?? i.item?.typeId ?? i) === G.TEMPLATE || JSON.stringify(i).includes(G.TEMPLATE)).length;
  check(fell === 1 || sim.items === false, "broken unopened, it lies there with the rest (" + fell + ")");
  lucky();
  const note = world.getDynamicProperty("zt:nether_chests");
  check(typeof note === "string" && note.split(";").length >= 5, "it's kept which have been seen: " + note);
  // how often, over many
  let got = 0;
  for (let i = 0; i < 400; i++) {
    const x = 1000 + i * 2;
    ({ at, c } = chest(x));
    open(at);
    fills(c, RICH);
    runTicks(2);
    got += has(c);
  }
  check(got > 50 && got < 112, `about one in five has it (${got} of 400)`);
  q.remove();
}

console.log("== on the ships");
check(Gen.GILDED.length === 2 && Gen.GILDED[1] === 0.25 && Gen.GILDED[0] < 0.1, `in the captain's chest one time in four, in each of the crew's ${Gen.GILDED[0] * 100}% of the time (nether.mjs sees a ship set down)`);
check(Glowite.SETS.length === 2, "two sets of armor are tough");

const bad = [...warnings, ...log.errors.map(String)];
check(bad.length === 0, "nothing went wrong meanwhile" + (bad.length ? ": " + bad.slice(0, 3).join(" | ") : ""));
console.log(failures ? `${failures} FAILED` : "gilded: all passed");
process.exit(failures ? 1 : 0);
