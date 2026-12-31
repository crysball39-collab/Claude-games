// A Player on the shore of one of the Nether's lava oceans, walking along it with somebody, and what's new
// there: a Lava Serpent (with a bow it shoots it, from out of its reach whenever it rears up; without
// one it gets away from the lava), one that's turned to stone (a statue: nothing to fight), soul lava,
// Magmatizm (it runs), his bolts (its shield), his Mini Shards (it fights them), Soul Magmatizm, his, and his eye (it turns
// away), and what it says when it's asked about all that.
//   node tools/sim/run.mjs botnether          ZT_SEED=<n> ZT_TRACE=1|2 ZT_ONLY=<part of a scene's name>
import { ItemStack, blockId, runTicks, sim, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
// lava to the west of x = 40 (soul lava north of z = 300), with a wavy shore; netherrack to the east, with a few pillars and steps about
const shore = (z) => 40 + Math.round(2 * Math.sin(z / 7));
const pillar = (x, z) => ((x * 73856093) ^ (z * 19349663)) % 97 === 0;
sim.terrain = (dimId, x, y, z) => {
  if (dimId !== "minecraft:nether") return y < 64 ? "minecraft:stone" : "minecraft:air";
  if (y < 1 || y > 120) return "minecraft:bedrock";
  if (x < shore(z)) return y > 31 ? "minecraft:air" : y < 6 ? "minecraft:netherrack" : z > 300 ? "zt:soul_lava" : "minecraft:lava";
  if (y <= 31) return "minecraft:netherrack";
  return x > shore(z) + 5 && y < 36 && pillar(x, z) ? "minecraft:netherrack" : "minecraft:air";
};
sim.items = true;
sim.mobs = true;
sim.groundVyHidden = true;
world.timeOfDay = 1000;
await import("./scripts/main.js");
const Bot = await import("./scripts/bot.js");
const B = await import("./scripts/bot_body.js");
const Inv = await import("./scripts/bot_inv.js");
const Jobs = await import("./scripts/bot_jobs.js");
const Pr = await import("./scripts/bot_progress.js");
const Serpent = await import("./scripts/lava_serpent.js");
const Magma = await import("./scripts/magmatizm.js");
const Bullets = await import("./scripts/bullets.js");
const Soul = await import("./scripts/soul_magmatizm.js");
const { GAZE } = await import("./scripts/soul_magmatizm_shape.js");
const U = await import("./scripts/util.js");
const { person } = await import("./person.mjs");
const nether = world.getDimension("nether");
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
Serpent.CFG.spawn.chance = 0;
let failures = 0;
function check(cond, msg) {
  if (cond) console.log("  ok   " + msg);
  else {
    failures++;
    console.log("  FAIL " + msg);
  }
}
// (in Creative, so that it's the Player they go for)
const steve = person(nether, { x: 60.5, y: 32, z: 0.5 });
steve.gameMode = "Creative";
const only = process.env.ZT_ONLY;
const scene = (name, fn) => {
  if (only && !name.includes(only)) return;
  console.log(name);
  fn();
};

let hurt = 0;
/** what hurt it, by cause */
let by = {};
world.afterEvents.entityHurt.subscribe((ev) => {
  if (ev.hurtEntity.typeId !== "zt:player") return;
  hurt += ev.damage;
  by[ev.damageSource.cause] = (by[ev.damageSource.cause] ?? 0) + ev.damage;
  if (process.env.ZT_TRACE) process.stderr.write(`HURT ${system.currentTick} ${ev.damage.toFixed(1)} ${ev.damageSource.cause} by ${ev.damageSource.damagingEntity?.typeId}\n`);
});

const IRON = [["iron_sword", 1], ["shield", 1], ["iron_helmet", 1], ["iron_chestplate", 1], ["iron_leggings", 1], ["iron_boots", 1], ["cooked_beef", 32], ["cobblestone", 32], ["iron_pickaxe", 1]];
const GILDED = IRON.map(([id, n]) => /** @type {[string, number]} */ ([id.replace(/^iron_/, "zt:gilded_netherite_"), n]));
const BOW = [["bow", 1], ["arrow", 64]];
/** A Player at a place, with these things on it, and nothing of its own to do; by itself, or following Steve. */
function player(at, kit, along = false) {
  steve.stopHere();
  steve.location = along ? { ...at, x: at.x + 3 } : { x: 400.5, y: 32, z: 0.5 };
  steve.baseY = 32;
  const e = nether.spawnEntity("zt:player", at);
  runTicks(2);
  const bot = Bot.botOf(e);
  bot.persona.brave = 0.8;
  bot.style = "chill";
  bot.hunger = 20;
  bot.home = { dim: "minecraft:overworld", pos: { x: 0, y: 64, z: 0 }, chests: [], stash: {}, stations: {} };
  bot.known.netherPortal = { dim: "minecraft:nether", pos: { x: 90, y: 32, z: 0 } };
  bot.stepCool ??= {};
  for (const s of Pr.STEPS) bot.stepCool[s.id] = 1e9;
  for (const [id, n] of kit) Inv.add(bot, new ItemStack(id.includes(":") ? id : "minecraft:" + id, n));
  Inv.equipArmor(bot);
  if (along) {
    bot.friends.Steve = 5;
    Jobs.reply(bot, steve, "follow me");
  }
  runTicks(20);
  hurt = 0;
  by = {};
  return bot;
}
const gone = () => {
  for (const b of Bot.live()) b.entity.remove();
  Bot.bots.clear();
  for (const e of [...nether.entities]) if (e.valid && e.typeId !== "minecraft:player") e.remove();
  runTicks(3);
};
/** Runs a scene: how near it came to a thing, whether it was ever in lava, and how it ended. */
function watch(bot, foe, ticks, till) {
  const out = { near: 99, lava: 0, dead: false, took: 0, tasks: {} };
  const t0 = system.currentTick;
  const z0 = bot.entity.location.z;
  runTicks(ticks, (t) => {
    // (up and down along the shore, with a stop at each end)
    if (bot.follow && t % 200 === 20) {
      const z = Math.round(z0 + (t % 400 < 200 ? 14 : -14));
      steve.go(shore(z) + 6, z, "walk");
    }
    steve.step();
    if (bot.dead || !bot.entity.valid) return (out.dead = true);
    const l = bot.entity.location;
    if (foe?.valid) out.near = Math.min(out.near, B.flat(l, foe.location));
    if (/lava/.test(blockId(nether, Math.floor(l.x), Math.floor(l.y), Math.floor(l.z)))) out.lava++;
    const task = bot.task?.name ?? "-";
    out.tasks[task] = (out.tasks[task] ?? 0) + 1;
    if (process.env.ZT_TRACE === "2" && t % 10 === 0) {
      process.stderr.write(`   ${t} at ${l.x.toFixed(1)},${l.y.toFixed(1)},${l.z.toFixed(1)} hp ${B.health(bot).toFixed(1)} task ${task} use ${bot.use} doing ${bot.doing} | foe ${foe?.valid ? `${B.flat(l, foe.location).toFixed(1)} off, hp ${foe.getComponent("minecraft:health")?.currentValue} anim ${foe.getProperty("zt:anim")}` : "-"}\n`);
    }
    return !!till?.(t);
  });
  out.took = system.currentTick - t0;
  return out;
}

scene("a Lava Serpent, and a bow", () => {
  /** @type {any[]} */
  const all = [];
  for (let k = 0; k < 4; k++) {
    const z = 40 * k + 0.5;
    const bot = player({ x: shore(z) + 5.5, y: 32, z }, [...IRON, ...BOW], true);
    const e = nether.spawnEntity(Serpent.TYPE, { x: shore(z) - 13, y: 30, z: z + 6 });
    world.afterEvents.entitySpawn.fire({ entity: e, cause: "Spawned" });
    const r = watch(bot, e, 3600, () => !e.valid);
    all.push({ ...r, killed: !e.valid && !r.dead, hurt, by, arrows: Inv.count(bot, "minecraft:arrow") });
    console.log(`    (${r.dead ? "it DIED" : !e.valid ? "killed it" : "gave up"} after ${(r.took / 20).toFixed(0)} seconds: ${hurt.toFixed(0)} damage ${JSON.stringify(by)}, ${64 - Inv.count(bot, "minecraft:arrow")} arrows, never nearer than ${r.near.toFixed(1)}, ${r.lava} ticks in lava, ${JSON.stringify(r.tasks)})`);
    gone();
  }
  check(all.filter((r) => r.killed).length >= 3, `it shoots it dead (${all.filter((r) => r.killed).length} of 4 times)`);
  check(all.every((r) => !r.dead), "and lives");
  check(all.every((r) => r.lava === 0), "without a foot in the lava");
  check(all.reduce((n, r) => n + r.hurt, 0) / 4 < 30, `at the cost of ${(all.reduce((n, r) => n + r.hurt, 0) / 4).toFixed(0)} health a time`);
});

scene("a Lava Serpent, and nothing to shoot it with", () => {
  /** @type {any[]} */
  const all = [];
  for (let k = 0; k < 4; k++) {
    const z = 40 * k + 0.5;
    const bot = player({ x: shore(z) + 5.5, y: 32, z }, IRON, true);
    const e = nether.spawnEntity(Serpent.TYPE, { x: shore(z) - 13, y: 30, z: z + 6 });
    world.afterEvents.entitySpawn.fire({ entity: e, cause: "Spawned" });
    const r = watch(bot, e, 1800);
    all.push({ ...r, hurt });
    console.log(`    (${r.dead ? `it DIED after ${(r.took / 20).toFixed(0)} seconds` : "alive after a minute and a half"}: ${hurt.toFixed(0)} damage ${JSON.stringify(by)}, ${r.lava} ticks in lava, ${JSON.stringify(r.tasks)})`);
    gone();
  }
  check(all.every((r) => r.lava === 0), "along the shore with somebody, it doesn't go in after it");
  check(all.filter((r) => !r.dead).length >= 3, `and mostly lives (${all.filter((r) => !r.dead).length} of 4 times)`);
});

scene("a Lava Serpent, by itself with no bow", () => {
  /** @type {any[]} */
  const all = [];
  for (let k = 0; k < 4; k++) {
    const z = 40 * k + 20.5;
    // (its portal's right there, so that's where it hangs about)
    const bot = player({ x: shore(z) + 5.5, y: 32, z }, IRON);
    bot.known.netherPortal.pos = { x: shore(z) + 5, y: 32, z: Math.floor(z) };
    const e = nether.spawnEntity(Serpent.TYPE, { x: shore(z) - 11, y: 30, z: z + 4 });
    world.afterEvents.entitySpawn.fire({ entity: e, cause: "Spawned" });
    const r = watch(bot, e, 600);
    const far = r.dead ? 0 : B.flat(bot.entity.location, e.location);
    all.push({ ...r, hurt, far });
    console.log(`    (${r.dead ? "it DIED" : `${far.toFixed(0)} blocks off after half a minute`}, ${hurt.toFixed(0)} damage ${JSON.stringify(by)}, ${r.lava} ticks in lava, ${JSON.stringify(r.tasks)})`);
    gone();
  }
  check(all.every((r) => !r.dead && r.lava === 0), "it gets away with its life, and doesn't go in after it");
  check(all.filter((r) => r.far > 16).length >= 3, `and stays out of its reach (${all.map((r) => r.far.toFixed(0)).join(", ")} blocks off)`);
});

scene("a Soul Lava Serpent in soul lava, and a bow", () => {
  /** @type {any[]} */
  const all = [];
  for (let k = 0; k < 4; k++) {
    const z = 340.5 + 15 * k;
    const bot = player({ x: shore(z) + 5.5, y: 32, z }, [...IRON, ...BOW], true);
    const e = nether.spawnEntity(Serpent.SOUL, { x: shore(z) - 13, y: 30, z: z + 6 });
    world.afterEvents.entitySpawn.fire({ entity: e, cause: "Spawned" });
    const r = watch(bot, e, 4800, () => !e.valid);
    all.push({ ...r, killed: !e.valid && !r.dead, hurt });
    console.log(`    (${r.dead ? "it DIED" : !e.valid ? "killed it" : "gave up"} after ${(r.took / 20).toFixed(0)} seconds: ${hurt.toFixed(0)} damage ${JSON.stringify(by)}, ${r.lava} ticks in it, never nearer than ${r.near.toFixed(1)}, ${JSON.stringify(r.tasks)})`);
    gone();
  }
  check(all.every((r) => r.lava === 0), "it keeps out of it, as it does out of lava");
  check(all.filter((r) => !r.dead).length >= 3, `and mostly lives (${all.filter((r) => !r.dead).length} of 4 times), though that one's bigger and hits twice as hard`);
});

scene("a statue", () => {
  const z = 0.5;
  const bot = player({ x: shore(z) + 14.5, y: 32, z }, [...IRON, ...BOW]);
  const e = nether.spawnEntity(Serpent.TYPE, { x: shore(z) + 20.5, y: 32, z });
  world.afterEvents.entitySpawn.fire({ entity: e, cause: "Spawned" });
  e.setProperty("zt:look", Serpent.LOOK.STONE);
  e.triggerEvent("zt:petrify");
  Serpent.states().get(e.id).look = Serpent.LOOK.STONE;
  const before = Inv.count(bot, "minecraft:arrow");
  // (nothing else comes by, or it'd fight that)
  const r = watch(bot, e, 400, () => void nether.entities.filter((o) => o.valid && ![e.typeId, "zt:player", "minecraft:player", "minecraft:arrow"].includes(o.typeId)).forEach((o) => o.remove()));
  check(!r.tasks.fight && !r.tasks.flee && Inv.count(bot, "minecraft:arrow") === before && e.getComponent("minecraft:health").currentValue === 50, `one that's turned to stone it lets be (${JSON.stringify(r.tasks)})`);
  gone();
});

scene("Mini Shards", () => {
  /** @type {any[]} */
  const all = [];
  for (let k = 0; k < 4; k++) {
    const z = 40 * k + 0.5;
    const bot = player({ x: shore(z) + 24.5, y: 32, z }, IRON);
    const l = bot.entity.location;
    const minis = [0, 1, 2].map((i) => nether.spawnEntity(Magma.MINI, { x: l.x + 7 * Math.cos(i * 2.1), y: 32, z: l.z + 7 * Math.sin(i * 2.1) }));
    const r = watch(bot, minis[0], 1200, () => minis.every((m) => !m.valid));
    all.push({ ...r, hurt, left: minis.filter((m) => m.valid).length });
    console.log(`    (${r.dead ? "it DIED" : `${3 - all[k].left} of 3 dead`} after ${(r.took / 20).toFixed(0)} seconds, ${hurt.toFixed(0)} damage, ${JSON.stringify(r.tasks)})`);
    gone();
  }
  check(all.every((r) => !r.dead) && all.filter((r) => !r.left).length >= 3, `three of them it fights, and wins (${all.filter((r) => !r.left).length} of 4 times)`);
});

scene("Soul Mini Shards", () => {
  /** @type {any[]} */
  const all = [];
  for (let k = 0; k < 4; k++) {
    const z = 40 * k + 0.5;
    const bot = player({ x: shore(z) + 24.5, y: 32, z }, GILDED);
    const l = bot.entity.location;
    const minis = [0, 1, 2].map((i) => nether.spawnEntity(Soul.MINI, { x: l.x + 7 * Math.cos(i * 2.1), y: 32, z: l.z + 7 * Math.sin(i * 2.1) }));
    const r = watch(bot, minis[0], 1200, () => minis.every((m) => !m.valid));
    all.push({ ...r, hurt, left: minis.filter((m) => m.valid).length });
    console.log(`    (${r.dead ? "it DIED" : `${3 - all[k].left} of 3 dead`} after ${(r.took / 20).toFixed(0)} seconds, ${hurt.toFixed(0)} damage, ${JSON.stringify(r.tasks)})`);
    gone();
  }
  check(all.every((r) => !r.dead) && all.filter((r) => !r.left).length >= 3, `three of them it fights in Gilded Netherite, and wins (${all.filter((r) => !r.left).length} of 4 times)`);
});

scene("Soul Magmatizm", () => {
  const z = 0.5;
  const bot = player({ x: shore(z) + 16.5, y: 32, z }, [...IRON, ...BOW], true);
  const e = nether.spawnEntity(Soul.TYPE, { x: shore(z) - 4, y: 34, z });
  world.afterEvents.entitySpawn.fire({ entity: e, cause: "Spawned" });
  const d0 = B.flat(bot.entity.location, e.location);
  let far = 0;
  const r = watch(bot, e, 240, () => {
    if (!bot.dead && e.valid) far = Math.max(far, B.flat(bot.entity.location, e.location));
    return false;
  });
  console.log(`    (${r.dead ? "it DIED" : "alive"}, from ${d0.toFixed(0)} to ${far.toFixed(0)} blocks off, ${hurt.toFixed(0)} damage, ${JSON.stringify(r.tasks)})`);
  check((r.tasks.flee ?? 0) > 60 && !r.tasks.fight && far > d0 + 10, `him it runs from as well (${d0.toFixed(0)} blocks off, then ${far.toFixed(0)})`);
  gone();
});

scene("his eye", () => {
  // it stands and watches him, whatever else it might do (from where there's no pillar between them)
  let z = 0.5;
  while (!U.clearLine(nether, { x: shore(z) + 28.5, y: 33.6, z }, { x: shore(z) - 2, y: 38, z }) || !U.clearLine(nether, { x: shore(z) + 28.5, y: 33.6, z }, { x: shore(z) - 2, y: 34.5, z })) z += 3;
  const met = { heedless: 0, itself: 0 };
  for (const how of /** @type {const} */ (["heedless", "itself"])) {
    for (let k = 0; k < 6; k++) {
      const bot = player({ x: shore(z) + 28.5, y: 32, z }, IRON);
      const e = nether.spawnEntity(Soul.TYPE, { x: shore(z) - 2, y: 34, z });
      world.afterEvents.entitySpawn.fire({ entity: e, cause: "Spawned" });
      runTicks(3);
      const s = Magma.states().get(e.id);
      bot.task = { name: "test", prio: 1000, since: system.currentTick, ttl: 1e9, gen: (function* () {
        while (true) {
          B.stop(bot);
          yield;
        }
      })() };
      const keep = () => {
        s.rest = 9999;
        if (!s.act) s.moveAt = system.currentTick + 9999;
        bot.look = { p: Magma.eye(s), until: system.currentTick + 5, prio: 99 };
        if (how === "heedless") bot.shun = undefined;
      };
      runTicks(60, () => void keep());
      hurt = 0;
      Magma.start(s, "gaze", Soul.ANIM.GAZE);
      runTicks(GAZE.end - 4, () => void keep());
      if (hurt >= Soul.CFG.gaze.damage * 0.3) met[how]++;
      if (process.env.ZT_TRACE) process.stderr.write(`   ${how} ${hurt.toFixed(1)} at ${B.dist(bot.entity.location, e.location).toFixed(0)} blocks, ${JSON.stringify(by)}\n`);
      gone();
    }
  }
  check(met.heedless >= 5 && met.itself <= 1, `it turns its back on him before his eye opens (it met it ${met.itself} of 6 times; ${met.heedless} of 6 if it went on staring)`);
});

scene("Magmatizm", () => {
  const z = 0.5;
  const bot = player({ x: shore(z) + 16.5, y: 32, z }, [...IRON, ...BOW], true);
  const e = nether.spawnEntity(Magma.TYPE, { x: shore(z) - 4, y: 34, z });
  world.afterEvents.entitySpawn.fire({ entity: e, cause: "Spawned" });
  const d0 = B.flat(bot.entity.location, e.location);
  let far = 0;
  const r = watch(bot, e, 240, () => {
    if (!bot.dead && e.valid) far = Math.max(far, B.flat(bot.entity.location, e.location));
    return false;
  });
  console.log(`    (${r.dead ? "it DIED" : "alive"}, from ${d0.toFixed(0)} to ${far.toFixed(0)} blocks off, ${hurt.toFixed(0)} damage, ${JSON.stringify(r.tasks)})`);
  check((r.tasks.flee ?? 0) > 60 && !r.tasks.fight && far > d0 + 10, `him it runs from (${d0.toFixed(0)} blocks off, then ${far.toFixed(0)})`);
  gone();
});

scene("bolts, and a shield", () => {
  const z = 0.5;
  const bot = player({ x: shore(z) + 34.5, y: 32, z }, IRON, true);
  const from = { x: bot.entity.location.x - 12, y: 34, z: z + 3 };
  const by = nether.spawnEntity("minecraft:armor_stand", from);
  let shot = 0;
  let landed = 0;
  for (let k = 0; k < 12; k++) {
    const b = Bullets.fire(nether, Bullets.LASER, from, U.norm(U.sub(U.centerOf(bot.entity), from)), 0.9, by, 5, { blockable: true });
    shot++;
    const before = hurt;
    runTicks(30, () => {
      steve.step();
      return !b.valid;
    });
    if (hurt > before) landed++;
    runTicks(20);
  }
  check(landed <= 3, `it raises its shield to what it sees coming (${landed} of ${shot} bolts get through)`);
  gone();
});

scene("asked about it", () => {
  const bot = player({ x: 70.5, y: 32, z: 0.5 }, IRON, true);
  const ask = (text) => {
    const a = Jobs.reply(bot, steve, text);
    if (process.env.ZT_TRACE) process.stderr.write(`   "${text}" -> ${JSON.stringify(a)}\n`);
    return typeof a === "string" ? a : JSON.stringify(a);
  };
  for (const [text, want] of /** @type {[string, RegExp][]} */ ([
    ["how do i beat the lava serpent", /bow|stone/],
    ["how do I kill magmatism?", /shards/],
    ["where can i find a lava serpent", /lava oceans/],
    ["where is magmatizm", /lava totem/],
    ["how do i summon magmatizm", /5 netherite ingots/],
    ["how do you make a lava totem", /5 netherite ingots/],
    ["where do i find a piglin ship", /locate structure zt:piglin_ship/],
    ["what is soul lava", /blue lava/],
    ["what does the soul of fire do", /lasers/],
    ["how do i get blackstone patches", /lava serpents/],
    ["kill magmatizm", /shards/],
    ["how do i beat osmatron", /giant pillar.*4x. dark fists 5x$/],
    ["kill osmotron", /giant pillar/],
    ["where is osmatron", /pillar and a key/],
    ["how do i start the osmatron trials", /block base, osmate brick, keyhole, obsidian brick.*everything$/],
    ["how do i summon osmatron", /osmatron trial key on the keyhole/],
    ["where do i get an osmatron trial key", /magmatizm drops it/],
    ["how do i make obsidian bricks", /4 obsidian in a square/],
    ["how do you craft osmate brick", /an iron ingot in the middle/],
    ["how do i make an osmatronated block base", /magma goop/],
    ["how do i make the osmatron trials keyhole", /tripwire hook/],
    ["get me 10 obsidian bricks", /can't get you that one/],
    ["what does the soul of blight do", /minigun/],
    ["how do i beat soul magmatizm", /turn your back/],
    ["kill soul magmatism", /turn your back/],
    ["where is soul magmatizm", /soul lava totem/],
    ["how do i summon soul magmatizm", /bucket of soul lava/],
    ["how do i make a soul lava totem", /a lava totem and a bucket of soul lava/],
    ["what does the soul of soul fire do", /geysers/],
    ["what is soul magma", /twice as hard as magma/],
    ["how do i kill soul mini shards", /water/],
    ["where are the soul mini shards", /soul magmatizm/],
    ["how do i make a block extractor", /amethyst shards in the corners, iron ingots on the sides, redstone in the middle/],
    ["whats an extracter", /gilded nugget/],
    ["how to get guilded nuggets", /block extractor/],
    ["how do i get gilded ingots", /9 nuggets/],
    ["where do i find a gilded upgrade template", /piglin ships.*bastions/],
    ["how do i make a gilded sword", /smithing table/],
    ["how do i get gilded netherite armor", /smithing table/],
    ["get me a gilded netherite sword", /can't get you that one.*smithing table/],
    ["where can i find gilded blackstone", /bastions/],
    ["what is the best armor", /gilded/],
    ["whats the best sword", /titans/],
    ["how do i fight a piglin brute", /gold/],
    ["where are the piglin brutes", /ships/],
  ])) {
    const a = ask(text);
    check(want.test(a) && !/\.\.\."?$/.test(a), `"${text}": "${a}"`);
  }
  gone();
});

check(warnings.length === 0, "no script errors" + (warnings.length ? ": " + warnings.slice(0, 3).join(" | ") : ""));
console.log(failures === 0 ? "ALL GOOD" : `${failures} failures`);
process.exit(failures === 0 ? 0 : 1);
