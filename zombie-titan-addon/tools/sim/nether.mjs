// What's new in the Nether's ground: soul lava (its bucket, how it runs and dries up, what water does
// to it, being in it), the springs, lakes and seas of it that nether_gen.js makes where the world's
// generator has left a mark, and the Obsidian Piglin ships: a place on the lava for each, tight and
// clear, their chests, and the crew that comes aboard with someone near and gets fewer as it dies.
//   node tools/sim/run.mjs nether          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GameMode, ItemStack, Player, blockContainer, blockId, blockPerm, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";
import { nbt } from "./nbt.mjs";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
await import("./scripts/main.js");
const Soul = await import("./scripts/soul_lava.js");
const Gen = await import("./scripts/nether_gen.js");
const { SHIP, SINK } = await import("./scripts/piglin_ship.js");
const nether = world.getDimension("nether");
const ow = world.getDimension("overworld");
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
const trace = (...a) => process.env.ZT_TRACE && console.log("    ..", ...a);
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
runTicks(1);
sim.items = true;

const level = (dim, x, y, z) => (blockId(dim, x, y, z) === Soul.BLOCK ? blockPerm(x, y, z, dim)?.getState("zt:level") ?? 0 : -1);
/** Runs until the soul lava has come to rest. */
function rest(max = 600) {
  let n = 0;
  while (n < max && (Soul.pending() || n < 12)) {
    runTicks(1);
    n++;
  }
  return n;
}
/** Every block of it in a box. */
function soulIn(dim, a, b) {
  const out = [];
  for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) for (let z = a.z; z <= b.z; z++) if (blockId(dim, x, y, z) === Soul.BLOCK) out.push({ x, y, z, l: level(dim, x, y, z) });
  return out;
}

// ---------------------------------------------------------------- the bucket, and running
console.log("soul lava");
const p = new Player(ow, { x: 0.5, y: 64, z: 0.5 });
ow.entities.push(p);
runTicks(20);
const hand = (id, n = 1) => {
  const it = id ? new ItemStack(id, n) : undefined;
  p.components["minecraft:equippable"].slots.Mainhand = it;
  p.components["minecraft:inventory"].container.setItem(0, it);
};
const held = () => p.components["minecraft:inventory"].container.getItem(0);
const at = { x: 8, y: 64, z: 0 };
/** As the game does it: the item's block goes down, and then the event. */
function pour(x, y, z) {
  hand(Soul.BUCKET);
  setBlock(ow, x, y, z, Soul.BLOCK, { "zt:level": 0 });
  world.afterEvents.playerPlaceBlock.fire({ player: p, dimension: ow, block: ow.getBlock({ x, y, z }) });
}
pour(at.x, at.y, at.z);
rest();
{
  const all = soulIn(ow, { x: -4, y: 60, z: -12 }, { x: 20, y: 66, z: 12 });
  const far = Math.max(...all.map((c) => Math.abs(c.x - at.x) + Math.abs(c.z - at.z)));
  check(held()?.typeId === "minecraft:bucket" && level(ow, 8, 64, 0) === Soul.TOP, "poured out of its bucket: it lies as a source, and the bucket is empty");
  check(all.length === 61 && far === 5 && all.every((c) => c.y === 64 && (c.l === 1 || c.l === Math.abs(c.x - at.x) + Math.abs(c.z - at.z) + 1)),
    `it runs five blocks each way, lower with every step (${all.length} blocks)`);
}
// a wall in the way, and a hole
setBlock(ow, 10, 64, 0, "minecraft:stone");
Soul.disturbed(ow, { x: 10, y: 64, z: 0 });
setBlock(ow, 6, 63, 0, "minecraft:air");
setBlock(ow, 6, 62, 0, "minecraft:air");
world.afterEvents.playerBreakBlock.fire({ player: p, block: ow.getBlock({ x: 6, y: 63, z: 0 }), dimension: ow, brokenBlockPermutation: { type: { id: "minecraft:stone" }, getState: () => undefined } });
rest();
check(level(ow, 6, 63, 0) === Soul.FALLING && level(ow, 6, 62, 0) === Soul.FALLING && blockId(ow, 10, 64, 0) === "minecraft:stone", "it falls down a hole dug beside it, and leaves a wall alone");
// taking it up again: with an empty bucket, by a tap on it
hand("minecraft:bucket", 3);
const comp = sim.blockComponents.get("zt:soul_lava");
comp.onPlayerInteract({ player: p, block: ow.getBlock({ x: 9, y: 64, z: 0 }), dimension: ow });
check(held()?.typeId === "minecraft:bucket" && level(ow, 9, 64, 0) === 2, "a bucket takes nothing from where it only runs");
comp.onPlayerInteract({ player: p, block: ow.getBlock({ x: 8, y: 64, z: 0 }), dimension: ow });
{
  const inv = p.components["minecraft:inventory"].container;
  const full = Array.from({ length: 36 }, (_, i) => inv.getItem(i)).filter((i) => i?.typeId === Soul.BUCKET);
  check(held()?.amount === 2 && full.length === 1, "it fills one bucket of three, from the source");
}
rest(900);
check(soulIn(ow, { x: -4, y: 60, z: -12 }, { x: 20, y: 66, z: 12 }).length === 0, "and with its source gone, all of it dries up");
// a tap on it that the block hears of twice, or that the game counts as using the bucket on nothing
setBlock(ow, 3, 65, 0, Soul.BLOCK, { "zt:level": 1 });
hand("minecraft:bucket");
p.rotation.y = -90;
world.afterEvents.itemUse.fire({ source: p, itemStack: held() });
check(held()?.typeId === Soul.BUCKET && blockId(ow, 3, 65, 0) === "minecraft:air", "a bucket used while looking at it fills just the same");
p.gameMode = GameMode.Creative;
runTicks(10);
setBlock(ow, 3, 64, 0, Soul.BLOCK, { "zt:level": 1 });
hand("minecraft:bucket");
comp.onPlayerInteract({ player: p, block: ow.getBlock({ x: 3, y: 64, z: 0 }), dimension: ow });
check(held()?.typeId === "minecraft:bucket", "in Creative the bucket stays as it is");
p.gameMode = GameMode.Survival;
rest();

// water
pour(8, 64, 20);
rest();
setBlock(ow, 8, 65, 20, "minecraft:water");
hand("minecraft:water_bucket");
world.afterEvents.playerInteractWithBlock.fire({ player: p, block: ow.getBlock({ x: 8, y: 64, z: 20 }), dimension: ow, beforeItemStack: held(), itemStack: new ItemStack("minecraft:bucket", 1) });
runTicks(70);
check(blockId(ow, 8, 64, 20) === "minecraft:crying_obsidian", "water over its source makes crying obsidian");
rest(900);
check(soulIn(ow, { x: -4, y: 60, z: 8 }, { x: 20, y: 66, z: 32 }).length === 0, "and what ran from it goes");
setBlock(ow, 8, 65, 20, "minecraft:air");

// ---------------------------------------------------------------- being in it
const hurts = [];
world.afterEvents.entityHurt.subscribe((ev) => hurts.push({ id: ev.hurtEntity.typeId, n: ev.damage, cause: ev.damageSource.cause, tick: system.currentTick }));
for (let x = 40; x < 50; x++) for (let z = 0; z < 10; z++) for (let y = 60; y < 64; y++) setBlock(ow, x, y, z, Soul.BLOCK, { "zt:level": y === 63 ? 1 : 0 });
const pool = { x: 44.5, y: 62.2, z: 4.5 };
/** Puts them in it for some ticks; how much it hurt. */
function dip(ticks, before) {
  const hp = p.components["minecraft:health"];
  hp.resetToMaxValue();
  p.location = { ...pool };
  hurts.length = 0;
  log.commands.length = 0;
  before?.();
  let n = 0;
  for (let i = 0; i < ticks; i++) {
    p.location = { ...pool };
    hp.resetToMaxValue();
    runTicks(1);
  }
  n = hurts.filter((h) => h.id === "minecraft:player").reduce((a, h) => a + h.n, 0);
  return n;
}
{
  const n = dip(40);
  check(n >= 24 && n <= 40, `two seconds in it cost ${n} health (lava takes 16)`);
  check(hurts.every((h) => h.cause === "lava") && p.onFire > 0, "as lava does, and it sets them alight");
  check(log.commands.some((c) => /^fog @s push zt:soul_lava/.test(c)), "with their eyes in it, all they see is blue");
  p.location = { x: 0.5, y: 64, z: 0.5 };
  log.commands.length = 0;
  runTicks(5);
  check(log.commands.some((c) => /^fog @s remove/.test(c)), "and out of it they see again");
  p.addEffect("fire_resistance", 2000, {});
  const some = dip(40);
  check(some >= 2 && some <= 6, `Fire Resistance leaves a little of it (${some})`);
  p.removeEffect("fire_resistance");
  p.gameMode = GameMode.Creative;
  check(dip(40) === 0, "it does nothing to someone in Creative");
  p.gameMode = GameMode.Survival;
  p.isJumping = true;
  dip(10);
  check(!!p.getEffect("levitation"), "they swim up in it while they jump");
  p.isJumping = false;
  dip(4);
  check(!p.getEffect("levitation") && !!p.getEffect("slow_falling"), "and sink slowly when they don't");
  p.location = { x: 38.5, y: 64, z: 4.5 };
  runTicks(60);
}
{
  const spot = (dx) => ({ x: 42.5 + dx, y: 63.1, z: 6.5 });
  const cow = ow.spawnEntity("minecraft:cow", spot(0));
  const blaze = ow.spawnEntity("minecraft:blaze", spot(2));
  const coal = ow.spawnItem(new ItemStack("minecraft:coal", 3), spot(3));
  const debris = ow.spawnItem(new ItemStack("minecraft:netherite_ingot", 1), spot(4));
  const proof = ["zt:obsidian_sword", "zt:glowite_chestplate", "zt:dreaded_staff", "zt:lava_totem"].map((id) => ow.spawnItem(new ItemStack(id, 1), spot(4)));
  const hp = cow.components["minecraft:health"].currentValue;
  const hs = blaze.components["minecraft:health"].currentValue;
  for (let i = 0; i < 30; i++) {
    for (const [e, d] of [[cow, 0], [blaze, 2], [coal, 3], [debris, 4], ...proof.map((e) => [e, 4])]) if (e.valid) e.location = spot(d);
    runTicks(1);
  }
  check(!cow.valid || cow.components["minecraft:health"].currentValue < hp, "it burns a cow that's in it");
  check(blaze.valid && blaze.components["minecraft:health"].currentValue === hs, "but not a blaze");
  check(!coal.valid && debris.valid, "coal dropped in it is gone; netherite isn't");
  check(proof.every((e) => e.valid), "nor is anything of the pack's own that fire can't burn");
  for (const e of proof) e.remove();
  cow.remove();
  blaze.remove();
  debris.remove();
}
// ---------------------------------------------------------------- soul magma
console.log("soul magma");
{
  const step = sim.blockComponents.get("zt:soul_magma");
  check(typeof step?.onStepOn === "function", "its component is registered");
  for (let x = 80; x < 90; x++) for (let z = 0; z < 4; z++) setBlock(ow, x, 63, z, "zt:soul_magma");
  const php = p.components["minecraft:health"];
  const feet = p.components["minecraft:equippable"].slots;
  /** What it does to somebody standing there for so long. */
  const stand = (ticks = 40) => {
    php.setCurrentValue(20);
    for (let i = 0; i < ticks; i++) {
      p.location = { x: 82.5, y: 64, z: 1.5 };
      runTicks(1);
    }
    return 20 - php.currentValue;
  };
  hand(undefined);
  p.isInLava = false;
  check(stand() === 8, "whoever stands on it is hurt twice as much as by magma: 2 every half second");
  check(log.messages.some((m) => /Crouch/.test(m)), "and told what to do about it");
  p.isSneaking = true;
  check(stand() === 0, "crouching, not at all");
  p.isSneaking = false;
  p.addEffect("fire_resistance", 200, {});
  check(stand() === 0, "nor with Fire Resistance");
  p.removeEffect("fire_resistance");
  const Enchants = await import("./scripts/enchants.js");
  feet.Feet = Enchants.write(new ItemStack("minecraft:diamond_boots", 1), { lava_walker: 1 });
  check(stand() === 0, "nor in boots that walk on lava");
  feet.Feet = undefined;
  p.location = { x: 95.5, y: 64, z: 1.5 };
  const husk = ow.spawnEntity("minecraft:husk", { x: 84.5, y: 64, z: 2.5 });
  const blaze = ow.spawnEntity("minecraft:blaze", { x: 86.5, y: 64, z: 2.5 });
  for (const e of [husk, blaze]) step.onStepOn({ entity: e, block: ow.getBlock({ x: 84, y: 63, z: 2 }), dimension: ow });
  const was = husk.components["minecraft:health"].currentValue;
  const cool = blaze.components["minecraft:health"].currentValue;
  runTicks(20);
  check(was - husk.components["minecraft:health"].currentValue === 4 && blaze.components["minecraft:health"].currentValue === cool, "it burns a mob that's on it, but not a blaze");
  husk.location = { x: 95.5, y: 64, z: 2.5 };
  runTicks(20);
  check(was - husk.components["minecraft:health"].currentValue === 4 && !(await import("./scripts/soul_magma.js")).treading().has(husk.id), "till it's off it again");
  husk.remove();
  blaze.remove();
  const rules = ["nether_valley_soul_magma", "nether_sea_soul_magma"].map((n) => pack(`ZombieTitan_BP/feature_rules/${n}.json`)["minecraft:feature_rules"]);
  check(rules.every((r) => r.description.places_feature === "zt:nether_soul_magma_feature") && pack("ZombieTitan_BP/features/nether_soul_magma_feature.json")["minecraft:ore_feature"].replace_rules[0].places_block === "zt:soul_magma",
    "it's in the ground of the Soul Sand Valley, and by the soul lava oceans");
}
check(warnings.length === 0, "nothing went wrong in the scripts" + (warnings.length ? ": " + warnings[0] : ""));
p.remove();
ow.entities.splice(ow.entities.indexOf(p), 1);

// ---------------------------------------------------------------- a Nether
/** Its floor at a place: an ocean of lava to the west, land to the east, hills in both. */
const floorAt = (x, z) => Math.round(30 + 13 * Math.tanh((x - 40) / 30) + 5 * Math.sin(x / 19) + 4 * Math.sin(z / 23 + 1) + 2 * Math.sin((x + z) / 9) + Math.sin(x / 3 + z / 4));
const roofAt = (x, z) => Math.round(86 + 7 * Math.sin(x / 27 + z / 33) + 3 * Math.sin(z / 11));
const inSoulBiome = (x, z) => x < -208 && x >= -272 && z >= 0 && z < 64;
sim.terrain = (dim, x, y, z) => {
  if (dim !== "minecraft:nether") return undefined;
  if (y < 4 || y > 123) return "minecraft:bedrock";
  if (y <= floorAt(x, z) || y >= roofAt(x, z)) return "minecraft:netherrack";
  if (y <= 31) return "minecraft:lava";
  return "minecraft:air";
};
const q = new Player(nether, { x: 0, y: 60, z: 300 });
nether.entities.push(q);
/** A mark, as the world's generator leaves it. (A ship's lies at the corner of its chunk, a block lower than the structure's file says: the game does that.) */
const mark = (x, y, z, kind) => setBlock(nether, x, y, z, kind === "old" ? Gen.OLD : Gen.MARKS[kind]);
/** Runs until all that's to be built is. */
function build(max = 4000) {
  let n = 0;
  runTicks(60);
  while (n < max && Gen.working()) {
    runTicks(5);
    n += 5;
  }
  return n;
}

console.log("springs and lakes");
{
  let pools = 0;
  let lakes = 0;
  let leaks = 0;
  let marks = 0;
  let big = 0;
  let uncovered = 0;
  const tried = 36;
  const spots = [];
  for (let i = 0; i < tried; i++) spots.push({ x: 120 + (i % 6) * 64 + 8, z: 1000 + Math.floor(i / 6) * 64 + 8 });
  for (const s of spots) mark(s.x, 6, s.z, "spring");
  for (const s of spots) {
    q.location = { x: s.x + 40, y: 80, z: s.z + 10 };
    build();
    if (blockId(nether, s.x, 6, s.z) === Gen.MARKS.spring) marks++;
    const cells = soulIn(nether, { x: s.x - 31, y: 20, z: s.z - 31 }, { x: s.x + 31, y: 100, z: s.z + 31 });
    if (!cells.length) continue;
    const top = Math.max(...cells.map((c) => c.y));
    const n = cells.filter((c) => c.y === top).length;
    big = Math.max(big, n);
    if (n > 110) lakes++;
    else pools++;
    for (const c of cells) {
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
        if (blockId(nether, c.x + dx, c.y + dy, c.z + dz) === "minecraft:air") {
          leaks++;
          trace("leak", c, dx, dy, dz);
        }
      }
      if (c.y === top && blockId(nether, c.x, c.y + 1, c.z) !== "minecraft:air") uncovered++;
      if ((c.y === top) !== (c.l === Soul.TOP)) leaks++;
    }
  }
  check(marks === 0, "every mark is used up");
  check(pools >= tried * 0.4 && lakes >= 2, `${pools} pools and ${lakes} lakes came of ${tried} marks on land (the biggest ${big} blocks across the top)`);
  check(leaks === 0, `not one block of it has anywhere to run (${leaks})`);
  check(uncovered === 0, `and all of it lies open to the air (${uncovered} covered)`);
}
{
  // somebody stands right where one is to be
  const s = { x: 520, z: 520 };
  mark(s.x, 6, s.z, "spring");
  q.location = { x: s.x, y: floorAt(s.x, s.z) + 1, z: s.z };
  runTicks(600);
  check(blockId(nether, s.x, 6, s.z) === Gen.MARKS.spring, "none is dug under somebody's feet");
  q.location = { x: s.x + 45, y: 70, z: s.z };
  build();
  check(blockId(nether, s.x, 6, s.z) !== Gen.MARKS.spring, "it is once they've walked on");
}

console.log("what 1.16.0 left behind");
{
  // a mark of the old kind says what it's for by where it lies
  const [spring, sea, ship] = [{ x: 1032, z: 5000 + 8 - 0 }, { x: -1000 + 8 - 8, z: 5000 }, { x: -1407, z: 5008 }];
  spring.z = 5000 - (5000 % 16) + 8;
  sea.x = -1008 + 8;
  sea.z = spring.z;
  mark(spring.x - (spring.x % 16) + 8, 6, spring.z, "old");
  mark(sea.x, 7, sea.z, "old");
  mark(ship.x, 7, ship.z, "old");
  q.location = { x: sea.x + 45, y: 60, z: sea.z };
  build();
  let soul = 0;
  let lava = 0;
  for (let x = -1008; x < -992; x++) for (let z = sea.z - 8; z < sea.z + 8; z++) {
    if (blockId(nether, x, 31, z) === Soul.BLOCK) soul++;
    if (blockId(nether, x, 31, z) === "minecraft:lava") lava++;
  }
  check(soul > 200 && lava === 0 && blockId(nether, sea.x, 7, sea.z) !== Gen.OLD, "an old mark in the middle of its chunk, at a sea's height, is a piece of a sea");
  const before = Gen.ships().length;
  q.location = { x: ship.x + 50, y: 60, z: ship.z };
  build();
  check(Gen.ships().length === before + 1 && soulIn(nether, { x: ship.x - 40, y: 31, z: ship.z - 40 }, { x: ship.x + 40, y: 31, z: ship.z + 40 }).length === 0,
    "one at that height in the corner of its chunk is a ship's, and no soul lava comes of it");
}
{
  // the slab of soul lava that came of a ship's mark
  const [cx, cz] = [-110, 330];
  const [x, z] = [cx * 16, cz * 16];
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) for (let y = 5; y <= 31; y++) {
    if (blockId(nether, x + i, y, z + j) === "minecraft:lava") setBlock(nether, x + i, y, z + j, Soul.BLOCK, { "zt:level": y === 31 ? 1 : 0 });
  }
  const before = Gen.ships().length;
  const n = soulIn(nether, { x, y: 5, z }, { x: x + 15, y: 31, z: z + 15 }).length;
  q.location = { x: x + 60, y: 60, z: z + 8 };
  build();
  const left = soulIn(nether, { x: x - 16, y: 5, z: z - 16 }, { x: x + 31, y: 31, z: z + 31 }).length;
  const s = Gen.ships().at(-1);
  check(n > 256 && left === 0, `a slab of soul lava out on an ocean of lava (${n} blocks) is lava again`);
  check(Gen.ships().length === before + 1 && Math.hypot(s.x + SHIP[s.v].size[0] / 2 - x, s.z + SHIP[s.v].size[2] / 2 - z) < 45, "and has the ship that should have been there");
}
{
  // but not a piece of a real sea: neither one with more of it beside it, nor one whose neighbours are still to be made
  const flood = (cx, cz) => {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) if (blockId(nether, cx * 16 + i, 31, cz * 16 + j) === "minecraft:lava") setBlock(nether, cx * 16 + i, 31, cz * 16 + j, Soul.BLOCK, { "zt:level": 1 });
  };
  const [a, b, c] = [[-150, 330], [-149, 330], [-150, 345]];
  for (const [cx, cz] of [a, b, c]) flood(cx, cz);
  mark((c[0] + 1) * 16 + 8, 7, (c[1] + 1) * 16 + 8, "sea");
  const before = Gen.ships().length;
  const count = (cx, cz) => soulIn(nether, { x: cx * 16, y: 31, z: cz * 16 }, { x: cx * 16 + 15, y: 31, z: cz * 16 + 15 }).length;
  const was = [a, b, c].map((k) => count(...k));
  for (const k of [a, c]) {
    q.location = { x: k[0] * 16 + 60, y: 60, z: k[1] * 16 + 8 };
    build();
  }
  check([a, b, c].every((k, i) => count(...k) === was[i] && was[i] > 100) && Gen.ships().length === before, "two chunks of it side by side stay a sea; and so does one beside a chunk whose mark is still there");
}
{
  // pools that hang in the air, on top of sixteen blocks of nothing, as 1.16.0 could make them; and one in the ground at the same height
  const land = (x0, z0) => {
    for (let x = x0 - 8; x <= x0 + 8; x++) for (let z = z0 - 8; z <= z0 + 8; z++) for (let y = 70; y <= 79; y++) setBlock(nether, x, y, z, y > 76 && Math.hypot(x - x0, z - z0) > 7 ? "minecraft:air" : "minecraft:soul_soil");
  };
  const pool = (x0, y0, z0, r) => {
    for (let x = x0 - 7; x <= x0 + 7; x++) for (let z = z0 - 7; z <= z0 + 7; z++) {
      const d = Math.hypot(x - x0, z - z0);
      if (d <= r) {
        setBlock(nether, x, y0, z, Soul.BLOCK, { "zt:level": 1 });
        if (d < r - 1.5) setBlock(nether, x, y0 - 1, z, Soul.BLOCK, { "zt:level": 0 });
      } else if (d < r + 1.4) setBlock(nether, x, y0, z, ["minecraft:soul_soil", "minecraft:blackstone", "minecraft:magma", "minecraft:soul_sand"][(x + z) & 3]);
      if (d > r && d < r + 1.4 && ((x * 7 + z) & 7) === 0) setBlock(nether, x, y0 + 1, z, "minecraft:soul_fire");
    }
  };
  const at = { x: 1400, z: 7000 };
  pool(at.x, 79, at.z, 3);
  pool(at.x + 40, 63, at.z + 3, 4);
  land(at.x + 3, at.z + 50);
  pool(at.x + 3, 79, at.z + 50, 4);
  const all = (x, y, z) => {
    let n = 0;
    for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) for (let k = -5; k <= 5; k++) if (blockId(nether, x + i, y + k, z + j) !== "minecraft:air") n++;
    return n;
  };
  const was = [all(at.x, 79, at.z), all(at.x + 40, 63, at.z + 3), soulIn(nether, { x: at.x - 6, y: 77, z: at.z + 41 }, { x: at.x + 12, y: 79, z: at.z + 59 }).length];
  q.location = { x: at.x + 20, y: 90, z: at.z - 30 };
  build();
  const now = [all(at.x, 79, at.z), all(at.x + 40, 63, at.z + 3), soulIn(nether, { x: at.x - 6, y: 77, z: at.z + 41 }, { x: at.x + 12, y: 79, z: at.z + 59 }).length];
  check(was[0] > 40 && was[1] > 60 && now[0] === 0 && now[1] === 0, `pools hung in mid-air are gone, with their shores and fires (${was[0]} and ${was[1]} blocks of them, ${now[0] + now[1]} left)`);
  check(now[2] === was[2] && was[2] > 40, "one at the same height that lies in the ground stays");
}

console.log("a sea of it");
{
  for (let cx = -17; cx < -12; cx++) for (let cz = 0; cz < 4; cz++) if (inSoulBiome(cx * 16 + 8, cz * 16 + 8)) mark(cx * 16 + 8, 7, cz * 16 + 8, "sea");
  q.location = { x: -230, y: 70, z: 30 };
  build();
  let lava = 0;
  let soul = 0;
  let wrong = 0;
  for (let x = -272; x < -208; x++) {
    for (let z = 0; z < 64; z++) {
      if (!inSoulBiome(x, z)) continue;
      for (let y = 5; y <= 32; y++) {
        const id = blockId(nether, x, y, z);
        if (id === "minecraft:lava") lava++;
        if (id === Soul.BLOCK) {
          soul++;
          if ((y === 31) !== (level(nether, x, y, z) === Soul.TOP)) wrong++;
        }
      }
    }
  }
  check(lava === 0 && soul > 10000, `all the lava of its chunks is soul lava now (${soul} blocks)`);
  check(wrong === 0, "whole blocks of it, and at the top the ones that lie a little lower");
  check(blockId(nether, -208, 31, 30) === "minecraft:lava", "and next door it's lava as ever");
  rest();
  check(Soul.pending() === 0, "none of it is on the move");
}

// ---------------------------------------------------------------- the ships
console.log("the ships");
const plan = (s) => SHIP[s.v];
/** Fills the lava up to its surface round a ship and looks whether any gets into her; and that nothing's wrong with where she lies. */
function survey(s) {
  const [sx, sy, sz] = plan(s).size;
  let wet = 0;
  for (let x = 0; x < sx; x++) for (let z = 0; z < sz; z++) if (/lava/.test(sim.terrain("minecraft:nether", s.x + x, 31, s.z + z))) wet++;
  const seen = new Set();
  const todo = [[-1, 3, -1]];
  let inside = 0;
  const hold = new Set(plan(s).crew.filter((c) => c[1] < SINK).map((c) => c.join()));
  while (todo.length) {
    const [x, y, z] = todo.pop();
    const k = `${x},${y},${z}`;
    if (seen.has(k) || x < -1 || z < -1 || x > sx || z > sz || y < 0 || y > SINK) continue;
    seen.add(k);
    const id = blockId(nether, s.x + x, s.y + y, s.z + z);
    if (!/lava|:air/.test(id)) continue;
    if (hold.has(k)) inside++;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) todo.push([x + dx, y + dy, z + dz]);
  }
  return { wet: wet / (sx * sz), inside, sy };
}
{
  // open ocean: a mark of the kind /locate finds
  const old = Gen.ships().length;
  const m = { x: -120, z: 408 };
  mark(m.x, 7, m.z, "ship");
  q.location = { x: m.x + 58, y: 60, z: m.z };
  build();
  const s = Gen.ships().at(-1);
  check(Gen.ships().length === old + 1 && blockId(nether, m.x, 7, m.z) !== Gen.MARKS.ship, "a mark out on the ocean becomes a ship");
  const r = survey(s);
  check(r.wet >= 0.95, `she's afloat: ${Math.round(r.wet * 100)}% of her place was lava`);
  check(s.y === 31 - SINK && blockId(nether, s.x + 12, s.y, s.z + Math.floor(plan(s).size[2] / 2)) !== "minecraft:lava", "as deep in it as she was built to lie");
  check(r.inside === 0, "no lava has a way into her hold");
  const cx = s.x + plan(s).size[0] / 2;
  const cz = s.z + plan(s).size[2] / 2;
  check(Math.hypot(cx - m.x, cz - m.z) < 45, `she lies ${Math.round(Math.hypot(cx - m.x, cz - m.z))} blocks from the place /locate names`);
  const lots = plan(s).chests.map(([x, y, z, kind]) => {
    const c = blockContainer(nether, { x: s.x + x, y: s.y + y, z: s.z + z });
    return { kind, items: c ? Array.from({ length: c.size }, (_, i) => c.getItem(i)).filter(Boolean) : [] };
  });
  check(lots.length === 5 && lots.every((l) => l.items.length >= 6), `five chests, all of them full of something (${lots.map((l) => l.items.length).join(", ")})`);
  const captain = lots.find((l) => l.kind === 1);
  // (a Gilded Upgrade Template now and then)
  const chest = blockContainer(nether, { x: s.x + plan(s).chests[0][0], y: s.y + plan(s).chests[0][1], z: s.z + plan(s).chests[0][2] });
  const before = Array.from({ length: chest.size }, (_, i) => chest.getItem(i));
  const often = [0, 1].map((kind) => {
    let n = 0;
    for (let i = 0; i < 600; i++) {
      for (let k = 0; k < chest.size; k++) chest.setItem(k, undefined);
      Gen.stow(chest, kind);
      for (let k = 0; k < chest.size; k++) n += chest.getItem(k)?.typeId === "zt:gilded_upgrade_smithing_template";
    }
    return n / 600;
  });
  before.forEach((it, k) => chest.setItem(k, it));
  check(Math.abs(often[1] - 0.25) < 0.07 && often[0] > 0.01 && often[0] < 0.08, `a Gilded Upgrade Template is in ${Math.round(often[1] * 100)}% of the captains' chests, and in ${Math.round(often[0] * 100)}% of the crews'`);
  check(!!captain && ["minecraft:gold_block", "minecraft:netherite_scrap", "minecraft:ancient_debris"].every((id) => captain.items.some((i) => i.typeId === id)), "the captain's has gold blocks, netherite scrap and ancient debris");
  // her crew
  const crew = () => nether.entities.filter((e) => e.valid && e.hasTag("zt:ship_crew"));
  q.location = { x: cx, y: 60, z: cz + 45 };
  runTicks(50);
  const piglins = crew().filter((e) => e.typeId === "minecraft:piglin");
  // (a ship built with someone near has them too)
  const brutes = crew().filter((e) => e.typeId === "minecraft:piglin_brute");
  check(piglins.length >= 10 && piglins.length <= 15 && brutes.length >= 1 && brutes.length <= 2, `her crew: ${piglins.length} piglins and ${brutes.length} piglin brute${brutes.length > 1 ? "s" : ""}`);
  check(piglins.some((e) => e.spawnEvent === "spawn_adult_ranged") && piglins.some((e) => e.spawnEvent === "spawn_adult_melee"), "some with crossbows, some with swords, and no children");
  const stands = crew().every((e) => {
    const [x, y, z] = [e.location.x, e.location.y, e.location.z].map(Math.floor);
    return !/air|lava/.test(blockId(nether, x, y - 1, z)) && [0, 1].every((h) => /:(air|crimson_.*slab|.*carpet)$/.test(blockId(nether, x, y + h, z)));
  });
  check(stands, "each stands on her planks, with room over their head");
  // two of them die, one falls overboard and is lost; everyone goes, and comes back
  const kill = (e) => {
    world.afterEvents.entityDie.fire({ deadEntity: e, damageSource: { cause: "entityAttack", damagingEntity: q } });
    e.valid = false;
  };
  const full = piglins.length;
  kill(piglins[0]);
  kill(piglins[1]);
  kill(brutes[0]);
  piglins[2].valid = false;
  runTicks(60);
  check(crew().length === full + brutes.length - 4, "nobody takes their places while someone's there");
  q.location = { x: cx, y: 60, z: cz + 55 };
  runTicks(60);
  const now = crew();
  check(now.filter((e) => e.typeId === "minecraft:piglin").length === full - 2 && now.filter((e) => e.typeId === "minecraft:piglin_brute").length === brutes.length - 1,
    `the dead stay dead; whoever only got lost is back (${now.length} aboard)`);
  for (const e of now) kill(e);
  q.location = { x: cx, y: 60, z: cz + 200 };
  runTicks(60);
  q.location = { x: cx, y: 60, z: cz + 55 };
  runTicks(60);
  check(crew().length === 0, "and once they're all dead, she's yours");
}
{
  // where there's no lava at all: she lies in a cavern of her own
  const old = Gen.ships().length;
  const m = { x: 408, z: 2008 };
  mark(m.x, 7, m.z, "ship");
  q.location = { x: m.x + 58, y: 70, z: m.z };
  build(8000);
  const s = Gen.ships().at(-1);
  check(Gen.ships().length === old + 1, "a mark under solid ground becomes one too: /locate never leads nowhere");
  if (s) {
    const [sx, sy, sz] = plan(s).size;
    let blocked = 0;
    let lava = 0;
    for (let x = -4; x < sx + 4; x++) for (let z = -4; z < sz + 4; z++) if (blockId(nether, s.x + x, 31, s.z + z) === "minecraft:lava") lava++;
    // (all round her, outside her own blocks, there has to be air to see her by)
    for (let x = 0; x < sx; x++) for (let y = SINK + 1; y < sy; y++) for (let z = 0; z < sz; z++) if (blockId(nether, s.x + x, s.y + y, s.z + z) === "minecraft:netherrack") blocked++;
    check(blocked < 60 && lava > 150, `in a cavern big enough for her, on a lake of lava (${lava} blocks of it about her, ${blocked} blocks of rock in the corners)`);
  }
}
{
  // (since 26.50 a fence keeps which sides it joins on itself, and has to be told)
  for (const s of Gen.ships()) {
    const [sx, sy, sz] = SHIP[s.v].size;
    let fences = 0, wrong = 0;
    const solid = (t) => t && !/air|fence|stairs|slab|lantern|chest|lava/.test(t);
    for (let x = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) {
      const at = [s.x + x, s.y + y, s.z + z];
      const t = blockId(nether, ...at);
      if (!/fence/.test(t)) continue;
      fences++;
      const st = blockPerm(...at, nether).getAllStates();
      for (const [n, dx, dz] of [["north", 0, -1], ["east", 1, 0], ["south", 0, 1], ["west", -1, 0]]) {
        const by = blockId(nether, at[0] + dx, at[1], at[2] + dz);
        if (st["minecraft:connection_" + n] !== (by === t || solid(by))) wrong++;
      }
    }
    check(fences > 50 && !wrong, `the ${fences} fences of her rails are joined up (${s.v})`);
    break;
  }
  // ordinary marks out at sea bring one now and then, and never two together
  const before = Gen.ships().length;
  let n = 0;
  for (let i = 0; i < 60; i++) {
    const m = { x: -400 - (i % 10) * 160 + 8, z: 3000 + Math.floor(i / 10) * 160 + 8 };
    mark(m.x, 6, m.z, "spring");
    q.location = { x: m.x + 45, y: 60, z: m.z };
    build();
    n++;
  }
  const more = Gen.ships().length - before;
  check(more >= 2 && more <= 16, `${more} more ships from ${n} marks out on the ocean`);
  const all = Gen.ships();
  const near = all.some((a, i) => all.some((b, j) => j > i && Math.hypot(a.x - b.x, a.z - b.z) < 60));
  check(!near, "none lies on top of another");
}
check(JSON.parse(world.getDynamicProperty("zt:ships")).length === Math.min(160, Gen.ships().length), "the world remembers them");
{
  // the game doesn't put her there when it's asked to: it's asked another way; and if that's no use either, her mark's there for another time
  for (const how of ["quietly", "fails"]) {
    const m = { x: -2400 + 1, z: how === "fails" ? 9600 : 9200 };
    mark(m.x, 7, m.z, "ship");
    sim.noPlacing = how;
    log.commands.length = 0;
    log.messages.length = 0;
    const [before, told] = [Gen.ships().length, warnings.length];
    q.location = { x: m.x + 50, y: 60, z: m.z };
    build();
    runTicks(120);
    check(log.commands.some((c) => /^structure load "zt:piglin_ship_[xz]" -?\d+ \d+ -?\d+$/.test(c)) && Gen.ships().length === before && blockId(nether, m.x, 7, m.z) === Gen.MARKS.ship &&
      nether.entities.every((e) => !e.valid || !e.hasTag("zt:ship_crew") || Math.hypot(e.location.x - m.x, e.location.z - m.z) > 90),
      `a ship the game doesn't set down (${how}) is asked for by command, and then kept for another time, without a crew in the lava`);
    check(warnings.length > told && log.messages.some((t) => /Something went wrong/.test(typeof t === "string" ? t : "")), "and it's said that something went wrong");
    warnings.length = told;
  }
  sim.noPlacing = undefined;
}

// ---------------------------------------------------------------- the files
console.log("the files");
{
  const block = pack("ZombieTitan_BP/blocks/soul_lava.json")["minecraft:block"];
  const culling = pack("ZombieTitan_RP/block_culling/soul_lava.json")["minecraft:block_culling_rules"];
  const geo = pack("ZombieTitan_RP/models/blocks/soul_lava.geo.json")["minecraft:geometry"].map((g) => g.description.identifier);
  const used = block.permutations.map((x) => x.components["minecraft:geometry"]).filter(Boolean);
  check(used.length === 6 && used.every((g) => geo.includes(g.identifier) && g.culling === culling.description.identifier), "each height it lies at has its shape, and its rules for what isn't drawn");
  const flips = pack("ZombieTitan_RP/textures/flipbook_textures.json").map((f) => f.atlas_tile);
  check(["zt_soul_lava", "zt_soul_lava_flow", "zt_soul_magma"].every((t) => flips.includes(t)), "it moves, and soul magma glows and dims");
  const biome = pack("ZombieTitan_BP/biomes/soul_lava_ocean.json")["minecraft:biome"];
  const client = pack("ZombieTitan_RP/biomes/soul_lava_ocean.client_biome.json")["minecraft:client_biome"];
  const rule = pack("ZombieTitan_BP/feature_rules/nether_soul_sea.json")["minecraft:feature_rules"];
  const tag = rule.conditions["minecraft:biome_filter"][0].value;
  check(biome.description.identifier === client.description.identifier && biome.components["minecraft:tags"].tags.includes(tag) && rule.distribution.y === Gen.SEA_Y && rule.distribution.x === 8 && rule.distribution.z === 8 &&
    pack("ZombieTitan_BP/features/nether_soul_sea_feature.json")["minecraft:single_block_feature"].places_block === Gen.MARKS.sea,
    "the biome of the soul lava oceans has its look, its tag and its mark");
  const bucket = pack("ZombieTitan_BP/items/soul_lava_bucket.json")["minecraft:item"];
  check(bucket.description.identifier === Soul.BUCKET && bucket.components["minecraft:block_placer"].block === Soul.BLOCK && bucket.components["minecraft:max_stack_size"] === 1 &&
    bucket.components["minecraft:fire_resistant"].value, "its bucket is an item that pours it out, and doesn't burn in it");
  const ship = pack("ZombieTitan_BP/worldgen/structures/piglin_ship.json")["minecraft:jigsaw"];
  const left = nbt(readFileSync(join(root, "packs/ZombieTitan_BP/structures/zt/piglin_ship_mark.mcstructure"))).structure.palette.default.block_palette.map((b) => b.name);
  check(ship.description.identifier === "zt:piglin_ship" && left.includes(Gen.MARKS.ship) && !left.includes(Gen.MARKS.sea) && ship.start_height.value.absolute >= 5 && ship.start_height.value.absolute <= 11,
    "/locate structure zt:piglin_ship finds a mark of the ships' kind");
  const spring = pack("ZombieTitan_BP/feature_rules/nether_spring.json")["minecraft:feature_rules"];
  check(spring.description.places_feature === "zt:nether_spring_feature" && pack("ZombieTitan_BP/features/nether_spring_feature.json")["minecraft:single_block_feature"].places_block === Gen.MARKS.spring &&
    Object.values(Gen.MARKS).concat(Gen.OLD).every((m) => pack(`ZombieTitan_BP/blocks/${m.slice(3)}.json`)["minecraft:block"].description.identifier === m), "each kind has a mark of its own");
}
check(warnings.length === 0, "nothing went wrong in the scripts" + (warnings.length ? ": " + warnings[0] : ""));
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
