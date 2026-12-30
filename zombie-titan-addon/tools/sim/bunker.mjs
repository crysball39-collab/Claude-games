// What lives in the fallout, and what keeps it out: the bunker's blocks (their recipes, how tough
// they are, a Blast Door without a gap in it); Radioactive Skeletons (their arrows go through a
// Hazmat suit, a raised shield stops them) and Radioactive Creepers (High radiation for ten
// blocks round where one blows up, for a minute); what radiation raises. Then bunkers: a nuke
// 250 blocks off, what it leaves of two of them (all of it) and of what's round them (ash), the
// people and animals inside; how much radiation each keeps out; a hole, a window, a door left
// open, and where the detector says the leak is; bunkers of every shape, and how much looking
// it takes to know they're sealed.
//   node tools/sim/run.mjs bunker          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ItemStack, Player, blockId, blockPerm, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};

await import("./scripts/main.js");
const N = await import("./scripts/nukes.js");
const R = await import("./scripts/radiation.js");
const S = await import("./scripts/shelter.js");
const Bullets = await import("./scripts/bullets.js");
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
// (a text too wide for one line is broken into two, the second starting in the color the first ends in)
const said = (from, re) => log.messages.slice(from).some((m) => re.test(m.replace(/\n(§.)*/g, " ")));
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
runTicks(1);
const comp = (name) => sim.blockComponents.get(name);

// =============================================================================================
console.log("the data");
const recipe = (name) => pack(`ZombieTitan_BP/recipes/${name}.json`)["minecraft:recipe_shaped"];
const block = (name) => pack(`ZombieTitan_BP/blocks/${name}.json`)["minecraft:block"];
const lang = readFileSync(join(root, "packs", "ZombieTitan_RP", "texts", "en_US.lang"), "utf8");
for (const [name, title] of [["bunker_metal", "Nuclear Bunker Metal Block"], ["bunker_tiling", "Nuclear Bunker Tiling"], ["blast_door", "Nuclear Blast Door"]]) {
  const b = block(name).components;
  const r = block("reinforced_" + name).components;
  const blast = (c) => c["minecraft:destructible_by_explosion"].explosion_resistance;
  check(recipe(name).result.item === "zt:" + name && recipe("reinforced_" + name).result.item === "zt:reinforced_" + name &&
    recipe("reinforced_" + name).unlock !== null && lang.includes(`tile.zt:${name}.name=${title}`) && lang.includes(`tile.zt:reinforced_${name}.name=Reinforced ${title}`),
    `${title}: crafted, and a Reinforced one`);
  check(blast(b) >= 1200 && blast(r) > blast(b), `(no blast breaks them: resistance ${blast(b)} and ${blast(r)}, obsidian's is 1200)`);
}
const geo = pack("ZombieTitan_RP/models/blocks/bunker.geo.json")["minecraft:geometry"][0];
const panel = geo.bones.find((b) => b.name === "closed").cubes[0];
const doorMat = block("blast_door").components["minecraft:material_instances"]["*"];
check(panel.size[0] === 16 && panel.size[1] === 16 && doorMat.render_method === "opaque", "a Blast Door fills its doorway: no window");
const gear = pack("ZombieTitan_BP/loot_tables/entities/radioactive_skeleton_gear.json").pools[0].entries[0].name;
const skelJson = pack("ZombieTitan_BP/entities/radioactive_skeleton.json")["minecraft:entity"].components;
check(gear === "minecraft:bow" && skelJson["minecraft:shooter"].def === R.SHOT && skelJson["minecraft:fire_immune"], "a Radioactive Skeleton has a bow and its own arrows, and the sun doesn't burn it");
const boom = pack("ZombieTitan_BP/entities/radioactive_creeper.json")["minecraft:entity"];
check(boom.component_groups["minecraft:exploding"]["minecraft:explode"].power === 3 && boom.components["minecraft:behavior.swell"], "a Radioactive Creeper blows up like any creeper");
check(["Radioactive Skeleton", "Radioactive Creeper"].every((n) => lang.includes(`=${n}\n`) && lang.includes(`=Spawn ${n}\n`)), "both named, with spawn eggs");

// =============================================================================================
console.log("Radioactive Skeletons");
const sam = new Player(ow, { x: 5000.5, y: 64, z: 5010.5 });
sam.name = "Jo";
ow.entities.push(sam);
const slots = sam.components["minecraft:equippable"].slots;
const hp = sam.getComponent("minecraft:health");
const heal = () => {
  hp.setCurrentValue(20);
  sam.effectInfo = {};
  sam.effects = [];
};
const suitUp = (on) => Object.entries(R.HAZMAT).forEach(([slot, id]) => (slots[slot] = on ? new ItemStack(id, 1) : undefined));
const skel = ow.spawnEntity(R.SKELETON, { x: 5000.5, y: 64, z: 5000.5 });
/** Its bow looses a shot at someone, as the game does it. */
function shootAt(target, from = skel) {
  const head = from.getHeadLocation();
  const shot = ow.spawnEntity(R.SHOT, { x: head.x, y: head.y, z: head.z + 0.6 });
  const pr = shot.getComponent("minecraft:projectile");
  pr.owner = from;
  const t = { x: target.location.x, y: target.location.y + 1, z: target.location.z };
  const d = Math.hypot(t.x - shot.location.x, t.y - shot.location.y, t.z - shot.location.z);
  pr.shoot({ x: ((t.x - shot.location.x) / d) * 1.6, y: ((t.y - shot.location.y) / d) * 1.6, z: ((t.z - shot.location.z) / d) * 1.6 });
  return shot;
}
suitUp(true);
let m0 = log.messages.length;
const shot = shootAt(sam);
runTicks(2);
const arrow = Bullets.flying().find((b) => b.type === R.ARROW);
check(!shot.valid && !!arrow && arrow.owner === skel, "its shot becomes a radioactive arrow");
check(Math.abs(arrow?.entity.getProperty("zt:yaw")) <= 2 && Math.abs(arrow.entity.getProperty("zt:pitch") - 4) <= 2,
  `pointing the way it flies (yaw ${arrow?.entity.getProperty("zt:yaw")}, pitch ${arrow?.entity.getProperty("zt:pitch")})`);
runTicks(8);
let r = R.reading(sam);
check(sam.damageTaken === R.CFG.arrow.damage, `it hits for ${sam.damageTaken}`);
check(r.pieces === 4 && r.arrow === 3 && r.felt === 3 && r.env === 0, "and goes through a whole Hazmat suit: High radiation");
check(said(m0, /through your Hazmat suit.*HIGH/) && log.sounds.includes("zt.radioactive.pierce"), "(told so)");
const h0 = sam.damageTaken;
runTicks(170);
check(sam.effectInfo.hunger?.amplifier === 2 && sam.effectInfo.nausea && sam.effectInfo.weakness?.amplifier === 1, "it makes you as ill as High does");
check(sam.damageTaken - h0 >= 2, `and hurts (${sam.damageTaken - h0} more)`);
runTicks(40);
check(R.reading(sam).felt === 0 && R.reading(sam).raw === 0, `for ${R.CFG.arrowDose.ticks / 20} seconds`);
// a shield
heal();
slots.Offhand = new ItemStack("minecraft:shield", 1);
sam.isSneaking = true;
sam.rotation = { x: 0, y: 180 };
const s0 = sam.damageTaken;
shootAt(sam);
runTicks(10);
check(sam.damageTaken === s0 && R.reading(sam).arrow === 0 && log.sounds.includes("item.shield.block"), "a raised shield stops it");
check(slots.Offhand.getComponent("minecraft:durability").damage > 0, "(and wears for it)");
sam.rotation = { x: 0, y: 0 };
shootAt(sam);
runTicks(10);
check(sam.damageTaken > s0 && R.reading(sam).arrow === 3, "but not from behind");
sam.isSneaking = false;
slots.Offhand = undefined;
runTicks(R.CFG.arrowDose.ticks);
// what else it hits
sam.teleport({ x: 5020.5, y: 64, z: 5000.5 });
const zed = ow.spawnEntity("minecraft:zombie", { x: 5000.5, y: 64, z: 5005.5 });
const vil = ow.spawnEntity("minecraft:villager_v2", { x: 5000.5, y: 64, z: 5008.5 });
shootAt(vil);
runTicks(10);
check(zed.damageTaken === 0 && vil.damageTaken === R.CFG.arrow.damage, "monsters are spared, a villager isn't");
const vh = vil.damageTaken;
runTicks(200);
check(vil.damageTaken > vh, "(and is contaminated)");
for (const e of [zed, vil, skel]) e.remove();

// =============================================================================================
console.log("Radioactive Creepers");
suitUp(false);
heal();
const near = { x: 6000.5, y: 64, z: 6000.5 };
sam.teleport({ x: 6005.5, y: 64, z: 6000.5 });
const blowUp = (e) => {
  const ev = { source: e, dimension: ow, getImpactedBlocks: () => [], cancel: false };
  world.beforeEvents.explosion.fire(ev);
  world.afterEvents.explosion.fire(ev);
  e.valid = false;
};
const plain = ow.spawnEntity("minecraft:creeper", { ...near });
blowUp(plain);
runTicks(3);
check(R.cloudsNow().length === 0, "an ordinary creeper leaves no radiation");
blowUp(ow.spawnEntity(R.CREEPER, { ...near }));
runTicks(3);
check(R.cloudsNow().length === 1, "a Radioactive Creeper leaves some (one cloud of it)");
const lvl = (x, y, z) => R.levelAt("minecraft:overworld", { x, y, z });
check([[0, 0, 0], [9.5, 0, 0], [0, 0, -9.5], [6, 0, 6], [0, 8.5, 0]].every(([x, y, z]) => lvl(near.x + x, near.y + y, near.z + z) === 3), "High for ten blocks round");
check([[10.5, 0, 0], [0, 0, 10.5], [8, 0, 8], [0, 12, 0]].every(([x, y, z]) => lvl(near.x + x, near.y + y, near.z + z) === 0), "and none past that");
check(log.particles.includes("zt:radiation_burst") && log.particleAt.some((q) => q.id === "zt:radiation_cloud" && q.vars["variable.radius"] > 5) &&
  log.sounds.includes("zt.radioactive.burst"), "a burst, and a green cloud of it hanging there");
const c0 = sam.damageTaken;
runTicks(170);
check(sam.effectInfo.hunger?.amplifier === 2 && sam.effectInfo.nausea && sam.damageTaken - c0 >= 2, `it makes you ill, and hurts (${sam.damageTaken - c0})`);
suitUp(true);
heal();
runTicks(80);
check(R.reading(sam).env === 3 && R.reading(sam).felt === 0 && !sam.effectInfo.hunger, "a Hazmat suit keeps this off");
runTicks(R.CFG.cloud.ticks);
check(R.cloudsNow().length === 0 && lvl(near.x, near.y, near.z) === 0, `it clears after ${R.CFG.cloud.ticks / 20} seconds`);

// =============================================================================================
console.log("what radiation raises");
R.CFG.convertChance = 1;
suitUp(false);
sam.teleport({ x: 7006.5, y: 64, z: 7000.5 });
sam.setGameMode("Creative");
for (const [from, to] of [["minecraft:skeleton", R.SKELETON], ["minecraft:stray", R.SKELETON], ["minecraft:creeper", R.CREEPER]]) {
  R.release(ow, { x: 7000.5, y: 64, z: 7000.5 });
  const e = ow.spawnEntity(from, { x: 7000.5, y: 64, z: 7000.5 });
  if (!e.getComponent("minecraft:health")) {
    trace("(no health for " + from + " in the mock)");
    continue;
  }
  e.getComponent("minecraft:health").setCurrentValue(2);
  runTicks(300, () => !e.valid);
  runTicks(40);
  const up = ow.getEntities({ type: to })[0];
  check(!!up, `${from.slice(10)} killed by radiation rises as a ${to === R.SKELETON ? "Radioactive Skeleton" : "Radioactive Creeper"}`);
  const full = up?.getComponent("minecraft:health").currentValue;
  runTicks(200);
  check(up?.getComponent("minecraft:health").currentValue === full, "(which it doesn't hurt)");
  up?.remove();
}
sam.setGameMode("Survival");
runTicks(R.CFG.cloud.ticks);

// =============================================================================================
console.log("bunkers");
const box = (x0, y0, z0, x1, y1, z1, wall, floor, inside = "minecraft:air") => {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    const edge = x === x0 || x === x1 || z === z0 || z === z1;
    setBlock(ow, x, y, z, y === y0 || y === y1 ? floor : edge ? wall : inside);
  }
};
const door = (x, y, z, id, dir, open = 0) => {
  for (const k of [0, 1]) {
    setBlock(ow, x, y + k, z, id, { "zt:open": open, "zt:hinge_right": 0, "minecraft:cardinal_direction": dir, "minecraft:multi_block_part": k });
  }
};
const solve = (x, y, z) => {
  sim.searched = 0;
  const t = performance.now();
  const room = S.sealedNow(ow, { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
  trace(`${room ? `sealed, ${room.cells} blocks${room.strong ? ", Reinforced" : ""}` : "not sealed"}: ${sim.searched} searches, ${(performance.now() - t).toFixed(1)} ms`);
  return room;
};
// one of plain blocks, half dug in, with a door in its south wall; one Reinforced; both 250
// blocks from where the nuke will hit
box(246, 61, -4, 254, 67, 4, S.METAL, S.TILING);
door(250, 62, 4, S.DOOR, "north");
box(246, 61, 26, 254, 67, 34, S.STRONG_METAL, S.STRONG_TILING);
door(250, 62, 34, S.STRONG_DOOR, "north");
setBlock(ow, 247, 62, -3, "minecraft:chest");
setBlock(ow, 248, 62, -3, "minecraft:glass");
setBlock(ow, 249, 62, -3, "minecraft:oak_planks");
setBlock(ow, 250, 62, -3, "minecraft:poppy");
// (outside, a tree and a shed of planks)
for (let y = 64; y < 68; y++) setBlock(ow, 240, y, 0, "minecraft:oak_log");
setBlock(ow, 243, 64, 0, "minecraft:oak_planks");
const a = solve(250, 63, 0);
check(a?.is === "sealed" && !a.strong && a.cells === 7 * 5 * 7, `a room of Bunker Metal and Tiling with a shut Blast Door is sealed (${a?.cells} blocks of room)`);
const b = solve(250, 63, 30);
check(b?.is === "sealed" && b.strong, "one of Reinforced blocks, Reinforced sealed");
check(!solve(250, 63, 12) && !solve(250, 70, 0), "between them, and up on the roof: open air");
// who's in and who's out
const mk = (name, x, y, z) => {
  const p = new Player(ow, { x, y, z });
  p.name = name;
  ow.entities.push(p);
  return p;
};
sam.teleport({ x: 250.5, y: 62, z: 0.5 });
heal();
const ada = mk("Ada", 250.5, 62, 30.5);
const outside = mk("Max", 250.5, 64, 60.5);
outside.setGameMode("Creative");
const inCow = ow.spawnEntity("minecraft:cow", { x: 252.5, y: 62, z: 1.5 });
const outCow = ow.spawnEntity("minecraft:cow", { x: 242.5, y: 64, z: 4.5 });
const fade0 = [sam, ada, outside].map((p) => p.cameraLog.length);
const dmg0 = [sam.damageTaken, ada.damageTaken, sam.knockbacks.length];
log.sounds.length = 0;
N.detonate(0, ow, { x: 0.5, y: 64, z: 0.5 }, true);
check(sam.cameraLog.length === fade0[0] && ada.cameraLog.length === fade0[1] && outside.cameraLog.length > fade0[2], "a nuke goes off 250 blocks away: no flash gets into a bunker");
runTicks(30);
check(sam.damageTaken === dmg0[0] && ada.damageTaken === dmg0[1] && sam.knockbacks.length === dmg0[2], "nor the shockwave (it would have killed them)");
check(inCow.valid && !outCow.valid, "a cow in there with them lives, one outside doesn't");
check(log.sounds.includes("zt.nuke.rumble") && log.commands.some((c) => c.startsWith("camerashake")), "just a shudder and a rumble");
runTicks(200);
const intact = (x0, y0, z0, x1, y1, z1, wall, floor) => {
  let gone = 0;
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    const edge = x === x0 || x === x1 || z === z0 || z === z1;
    const want = y === y0 || y === y1 ? floor : edge ? wall : undefined;
    const id = blockId(ow, x, y, z);
    if (want && id !== want && !/blast_door/.test(id)) gone++;
  }
  return gone === 0;
};
check(intact(246, 61, -4, 254, 67, 4, S.METAL, S.TILING) && intact(246, 61, 26, 254, 67, 34, S.STRONG_METAL, S.STRONG_TILING) &&
  blockId(ow, 250, 62, 4) === S.DOOR && blockId(ow, 250, 63, 34) === S.STRONG_DOOR, "their walls, floors, ceilings and doors don't turn to ash");
check(blockId(ow, 247, 62, -3) === "minecraft:chest" && blockId(ow, 248, 62, -3) === "minecraft:glass" && blockId(ow, 249, 62, -3) === "minecraft:oak_planks" &&
  blockId(ow, 250, 62, -3) === "minecraft:poppy" && blockId(ow, 250, 64, 0) === "minecraft:air", "nor what's inside: a chest, glass, planks, a flower");
check(blockId(ow, 240, 65, 0) === N.ASH && blockId(ow, 243, 64, 0) === N.ASH && blockId(ow, 245, 62, 0) === N.ASH && blockId(ow, 250, 60, 0) === N.ASH &&
  blockId(ow, 256, 63, 40) === N.ASH, "everything round them does: the tree, the shed, the ground at the walls and under the floor");

console.log("radiation and bunkers");
const at = (p) => R.reading(p);
check(at(outside).outside === 5 && at(sam).outside === 5, "it's DANGER there");
check(at(sam).env === 2 && at(sam).room?.is === "sealed", "a plain bunker soaks up most of it: DANGER outside, Medium inside");
check(at(ada).env === 0 && at(ada).felt === 0, "a Reinforced one all of it: None inside");
const adaHurt = ada.damageTaken;
ada.effectInfo = {};
runTicks(200);
check(ada.damageTaken === adaHurt && Object.keys(ada.effectInfo).length === 0, "nothing happens to whoever's in there");
check(!log.particleAt.some((q) => q.id === "zt:ash_fall" && q.player === ada.id && q.tick > 40), "no ash falls in there");
const cowInB = ow.spawnEntity("minecraft:cow", { x: 252.5, y: 62, z: 31.5 });
runTicks(400);
check(cowInB.valid && cowInB.damageTaken === 0, "nor to a cow");
suitUp(true);
check(at(sam).felt === 0, "in a Hazmat suit, a plain bunker is enough too");
suitUp(false);
// at each level
const levels = (room, out) => Math.max(0, out - S.soak(room));
check([1, 2, 3].every((l) => levels(a, l) === 0) && levels(a, 4) === 1 && levels(a, 5) === 2 && [1, 2, 3, 4, 5].every((l) => levels(b, l) === 0),
  "plain blocks keep out Low to High (Low gets through from Extreme, Medium from DANGER), Reinforced everything");

console.log("holes");
const detector = new ItemStack(R.DETECTOR, 1);
slots.Mainhand = detector;
const ada2 = ada.components["minecraft:equippable"].slots;
ada2.Mainhand = new ItemStack(R.DETECTOR, 1);
m0 = log.messages.length;
runTicks(20);
check(said(m0, /MEDIUM.*Bunker: (§.)*sealed.*outside: .*DANGER/) && said(m0, /NONE.*Reinforced bunker: (§.)*sealed.*outside: .*DANGER/), "the detector reads it off");
const dig = (x, y, z, by = ada) => {
  const perm = blockPerm(x, y, z, ow);
  setBlock(ow, x, y, z, "minecraft:air");
  world.afterEvents.playerBreakBlock.fire({ player: by, block: ow.getBlock({ x, y, z }), dimension: ow, brokenBlockPermutation: perm, itemStackBeforeBreak: undefined });
};
const put = (x, y, z, id) => {
  setBlock(ow, x, y, z, id);
  world.afterEvents.playerPlaceBlock.fire({ player: ada, block: ow.getBlock({ x, y, z }), dimension: ow });
};
m0 = log.messages.length;
dig(246, 64, 32);
runTicks(20);
check(at(ada).env === 5 && at(ada).room?.is === "leaking", "one block out of the wall and it all gets in");
const leak = at(ada).room?.hole;
check(leak?.x === 246 && leak.y === 64 && leak.z === 32, `the detector says where: ${leak?.x} ${leak?.y} ${leak?.z}`);
check(said(m0, /getting into the bunker/) && said(m0, /leaks at 246 64 32/) && log.particleAt.some((q) => q.id === "zt:radiation_leak" && Math.abs(q.x - 246.5) < 0.1),
  "(and shows it)");
put(246, 64, 32, "minecraft:glass");
runTicks(50);
check(at(ada).env === 5, "a window doesn't keep it out");
put(246, 64, 32, "minecraft:iron_block");
runTicks(50);
check(at(ada).env === 5, "nor does plain iron");
put(246, 64, 32, S.METAL);
runTicks(50);
check(at(ada).env === 2 && !at(ada).room?.strong, "plain Bunker Metal in a Reinforced wall: only as good as the plain one");
put(246, 64, 32, S.STRONG_METAL);
runTicks(50);
check(at(ada).env === 0 && at(ada).room?.strong, "mended with a Reinforced block, it keeps everything out again");
// the ceiling and the floor
dig(248, 67, 29);
runTicks(20);
check(at(ada).env === 5 && at(ada).room?.hole?.y === 67, "a hole in the ceiling leaks as well");
put(248, 67, 29, S.STRONG_TILING);
dig(253, 61, 33);
runTicks(50);
check(at(ada).env === 5 && at(ada).room?.hole?.y === 61, "and one in the floor");
put(253, 61, 33, S.STRONG_TILING);
runTicks(50);
check(at(ada).env === 0, "(both mended)");

console.log("Blast Doors");
const doorBlock = () => ow.getBlock({ x: 250, y: 62, z: 34 });
log.sounds.length = 0;
comp("zt:door").onPlayerInteract({ block: doorBlock(), player: ada, dimension: ow });
check(blockPerm(250, 62, 34, ow).getState("zt:open") === 1 && blockPerm(250, 63, 34, ow).getState("zt:open") === 1 && log.sounds.includes("zt.blast_door.open"),
  "tapped, a Blast Door swings open, both halves");
runTicks(20);
check(at(ada).env === 5 && at(ada).room?.hole?.z === 34, "open, it lets the radiation in");
comp("zt:door").onPlayerInteract({ block: ow.getBlock({ x: 250, y: 63, z: 34 }), player: ada, dimension: ow });
runTicks(20);
check(blockPerm(250, 62, 34, ow).getState("zt:open") === 0 && log.sounds.includes("zt.blast_door.close") && log.sounds.includes("zt.blast_door.bolt"), "tapped again, it slams shut");
check(at(ada).env === 0, "and keeps it out");
// standing right at the door, in its own block
ada.teleport({ x: 250.5, y: 62, z: 34.3 });
runTicks(10);
check(at(ada).env === 0 && at(ada).room?.is === "sealed", "standing against the shut door, in its doorway, they're still inside");
ada.teleport({ x: 250.5, y: 62, z: 30.5 });
// redstone
comp("zt:door").onRedstoneUpdate({ block: doorBlock(), dimension: ow, powerLevel: 15 });
check(blockPerm(250, 62, 34, ow).getState("zt:open") === 1, "redstone opens it");
runTicks(20);
check(blockPerm(250, 62, 34, ow).getState("zt:open") === 0, "and it shuts when the power goes");
runTicks(20);

console.log("creepers and bunkers");
sam.teleport({ x: 8000.5, y: 62, z: 8000.5 });
box(7996, 61, 7996, 8004, 66, 8004, S.METAL, S.TILING);
slots.Mainhand = undefined;
runTicks(20);
check(at(sam).env === 0 && at(sam).room === undefined, "(a bunker far from any fallout: nothing to work out)");
slots.Mainhand = detector;
runTicks(5);
check(at(sam).room?.is === "sealed", "but the detector will try it out for you");
slots.Mainhand = undefined;
R.release(ow, { x: 7992.5, y: 64, z: 8000.5 });
runTicks(20);
check(at(sam).outside === 3 && at(sam).env === 0, "a Radioactive Creeper blows up outside: High there, None within");
R.release(ow, { x: 8002.5, y: 62, z: 8000.5 });
runTicks(20);
check(at(sam).env === 3 && at(sam).room?.is === "sealed", "one that got in with you is another matter");
runTicks(R.CFG.cloud.ticks);

console.log("bunkers of every shape");
// two rooms and a crooked passage between them
box(9000, 60, 9000, 9010, 65, 9010, S.METAL, S.TILING);
box(9016, 56, 9000, 9026, 61, 9010, S.METAL, S.TILING);
for (let x = 9010; x <= 9016; x++) for (let y = 59; y <= 63; y++) for (let z = 9004; z <= 9006; z++) {
  if (blockId(ow, x, y, z) === "minecraft:air" && z !== 9004 && z !== 9006) continue;
  setBlock(ow, x, y, z, z === 9005 && (y === 61 || y === 62 || (x > 9012 && y === 60)) && x < 9016 ? "minecraft:air" : S.METAL);
}
setBlock(ow, 9010, 61, 9005, "minecraft:air");
setBlock(ow, 9010, 62, 9005, "minecraft:air");
setBlock(ow, 9016, 60, 9005, "minecraft:air");
const two = solve(9005, 62, 9005);
check(two?.is === "sealed" && S.known(ow, { x: 9021.5, y: 58.5, z: 9005.5 }) === two, `two rooms joined by a passage are one bunker (${two?.cells} blocks)`);
S.reset();
// stone, wool, a wooden door inside make no difference
box(9100, 60, 9000, 9110, 66, 9010, S.METAL, S.TILING, "minecraft:stone");
for (let y = 61; y < 65; y++) for (let x = 9103; x < 9107; x++) for (let z = 9003; z < 9007; z++) setBlock(ow, x, y, z, "minecraft:air");
check(solve(9104, 62, 9004)?.is === "sealed", "a lining of stone inside the shell is fine");
// diagonal gaps don't leak
S.reset();
box(9200, 60, 9000, 9206, 64, 9006, S.METAL, S.TILING);
setBlock(ow, 9200, 62, 9000, "minecraft:stone");
check(solve(9203, 62, 9003)?.is === "sealed", "a corner post isn't needed (nothing gets through edge to edge)");
// a big hall
S.reset();
box(9300, 60, 9000, 9340, 72, 9040, S.STRONG_METAL, S.STRONG_TILING);
const hall = solve(9320, 62, 9020);
check(hall?.is === "sealed" && hall.strong && hall.cells === 39 * 11 * 39, `a hall 39 by 39 and 11 high is no trouble (${hall?.cells} blocks)`);
S.reset();
setBlock(ow, 9300, 71, 9001, "minecraft:air");
check(!solve(9320, 62, 9020), "(nor is finding one block missing from its far corner)");
// a reinforced room in a plain one
S.reset();
box(9400, 58, 9000, 9412, 68, 9012, S.METAL, S.TILING);
box(9403, 60, 9003, 9409, 65, 9009, S.STRONG_METAL, S.STRONG_TILING);
check(solve(9406, 62, 9006)?.strong === true && solve(9401, 62, 9001)?.strong === false, "a Reinforced room within a plain bunker is Reinforced; the space round it, plain");
// a cellar under a house with a plain roof
S.reset();
box(9500, 50, 9000, 9506, 54, 9006, S.METAL, S.TILING);
box(9500, 63, 9000, 9506, 68, 9006, "minecraft:oak_planks", "minecraft:oak_planks");
check(solve(9503, 52, 9003)?.is === "sealed" && !solve(9503, 65, 9003), "a bunker under a wooden house: sealed below, not above");

// =============================================================================================
check(warnings.length === 0, "no warnings" + (warnings.length ? ": " + warnings.slice(0, 5).join(" | ") : ""));
console.log(failures === 0 ? "ALL GOOD" : `${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
