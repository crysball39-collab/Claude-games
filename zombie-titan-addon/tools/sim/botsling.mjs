// A Player with a slingshot, and one with Ghost Peppers: it shoots what's a way off (and with resin whoever comes at it), eats a
// pepper before a fight that's worth it, can't walk while it's stuck in resin itself, makes a slingshot out of what it has, and
// knows what to say about all that, and about Asmodeus.
//   node tools/sim/run.mjs botsling          ZT_SEED=<n> ZT_TRACE=1|2 ZT_ONLY=<part of a scene's name>
import { ItemStack, runTicks, sim, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
sim.terrain = (_, x, y, z) => (y < 64 ? "minecraft:stone" : "minecraft:air");
sim.items = true;
sim.mobs = true;
sim.groundVyHidden = true;
world.timeOfDay = 1000;
await import("./scripts/main.js");
const Bot = await import("./scripts/bot.js");
const B = await import("./scripts/bot_body.js");
const C = await import("./scripts/bot_combat.js");
const Inv = await import("./scripts/bot_inv.js");
const Jobs = await import("./scripts/bot_jobs.js");
const Sense = await import("./scripts/bot_senses.js");
const W = await import("./scripts/bot_words.js");
const Pr = await import("./scripts/bot_progress.js");
const G = await import("./scripts/bot_gather.js");
const Pepper = await import("./scripts/pepper.js");
const Sling = await import("./scripts/slingshot.js");
const Stuck = await import("./scripts/stuck.js");
const { person } = await import("./person.mjs");
const over = world.getDimension("overworld");
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
let failures = 0;
function check(cond, msg) {
  if (cond) console.log("  ok   " + msg);
  else {
    failures++;
    console.log("  FAIL " + msg);
  }
}
// (in Creative, so that it's the Player they go for)
const steve = person(over, { x: 60.5, y: 64, z: 0.5 });
steve.gameMode = "Creative";
const only = process.env.ZT_ONLY;
const scene = (name, fn) => {
  if (only && !name.includes(only)) return;
  console.log(name);
  fn();
};

/** What was done to mobs, by cause; and whom a slingshot's shot hit. */
let dealt = {};
world.afterEvents.entityHurt.subscribe((ev) => {
  if (ev.hurtEntity.typeId === "zt:player" || ev.damageSource.damagingEntity?.typeId !== "zt:player") return;
  const { cause } = Sling.asShot(ev.hurtEntity, ev.damageSource);
  dealt[cause] = (dealt[cause] ?? 0) + ev.damage;
  if (process.env.ZT_TRACE) process.stderr.write(`HIT ${system.currentTick} ${ev.damage.toFixed(1)} ${ev.damageSource.cause} on ${ev.hurtEntity.typeId}\n`);
});
const GEAR = [["iron_sword", 1], ["shield", 1], ["iron_helmet", 1], ["iron_chestplate", 1], ["iron_leggings", 1], ["iron_boots", 1], ["cooked_beef", 16]];
/** A Player at a place, with these things on it, and nothing of its own to do. */
function player(at, kit) {
  const e = over.spawnEntity("zt:player", at);
  runTicks(2);
  const bot = Bot.botOf(e);
  bot.persona.brave = 0.8;
  bot.style = "chill";
  bot.hunger = 20;
  bot.home = { dim: "minecraft:overworld", pos: { x: 0, y: 64, z: 0 }, chests: [], stash: {}, stations: {} };
  bot.stepCool ??= {};
  for (const s of Pr.STEPS) bot.stepCool[s.id] = 1e9;
  for (const [id, n] of kit) Inv.add(bot, new ItemStack(id.includes(":") ? id : "minecraft:" + id, n));
  Inv.equipArmor(bot);
  // (with somebody it stays by, or it'd be off mining)
  bot.friends.Steve = 5;
  steve.location = { x: at.x, y: 64, z: at.z - 2 };
  steve.baseY = 64;
  Jobs.reply(bot, steve, "follow me");
  runTicks(20);
  // (to one side of where its foes come from: it doesn't shoot past a friend, and it looks at them now and then)
  steve.location = off(bot, 1.5, -2.5);
  dealt = {};
  return bot;
}
/** So far from where it stands. @param {any} bot @param {number} dx @param {number} dz */
const off = (bot, dx, dz) => ({ x: bot.entity.location.x + dx, y: 64, z: bot.entity.location.z + dz });
const gone = () => {
  for (const b of Bot.live()) b.entity.remove();
  Bot.bots.clear();
  for (const e of [...over.entities]) if (e.valid && e.typeId !== "minecraft:player") e.remove();
  runTicks(3);
};
/** So many ticks of it, or till they're dead. @param {any} bot @param {any[]} foes @param {number} ticks @param {(t: number) => void} [each] */
function fight(bot, foes, ticks, each) {
  const t0 = system.currentTick;
  runTicks(ticks, (t) => {
    each?.(t);
    if (process.env.ZT_TRACE === "2" && t % 10 === 0) {
      const l = bot.entity.location;
      process.stderr.write(`   ${t} at ${l.x.toFixed(1)},${l.z.toFixed(1)} hp ${B.health(bot).toFixed(0)} task ${bot.task?.name} use ${bot.use} holds ${Inv.held(bot)?.typeId} | ` +
        foes.map((f) => (f.valid ? `${f.typeId.slice(10)} ${B.flat(l, f.location).toFixed(1)} hp ${f.getComponent("minecraft:health")?.currentValue}` : "dead")).join(", ") + "\n");
    }
    return bot.dead || foes.every((f) => !f.valid);
  });
  return system.currentTick - t0;
}

scene("a slingshot, and somebody who shoots", () => {
  // (they'd burn by day)
  world.timeOfDay = 18000;
  for (const [what, ammo, n] of [["iron nuggets", "iron_nugget", 40], ["amethyst shards", "amethyst_shard", 40]]) {
    const bot = player({ x: 0.5, y: 64, z: 0.5 }, [...GEAR, ["zt:slingshot", 1], [ammo, n]]);
    const sk = over.spawnEntity("minecraft:skeleton", off(bot, 13, 0));
    const took = fight(bot, [sk], 900);
    const used = n - Inv.count(bot, "minecraft:" + ammo);
    check(!sk.valid && !bot.dead, `with ${what} it gets a skeleton 13 blocks off (${(took / 20).toFixed(0)} s)`);
    check(used > 0 && (dealt.projectile ?? 0) > 0, `shooting back: ${used} shots, ${dealt.projectile ?? 0} damage with them`);
    gone();
  }
  const bot = player({ x: 0.5, y: 64, z: 0.5 }, [["zt:slingshot", 1], ["gold_nugget", 9], ["copper_nugget", 9]]);
  check(C.shooter(bot, 9)?.ammo?.id === "gold" && C.shooter(bot, 20)?.ammo?.id === "copper" && !C.canShoot(bot, 40), "near by it takes what hits harder, further off what gets there");
  Inv.add(bot, new ItemStack("minecraft:bow", 1));
  check(C.shooter(bot)?.ammo, "a bow's no use without arrows");
  Inv.add(bot, new ItemStack("minecraft:arrow", 5));
  check(C.shooter(bot)?.item === "minecraft:bow", "with them it takes that");
  gone();
  world.timeOfDay = 1000;
});

scene("resin for whoever comes at it", () => {
  const bot = player({ x: 0.5, y: 64, z: 0.5 }, [...GEAR, ["zt:slingshot", 1], ["resin_clump", 12]]);
  const husk = over.spawnEntity("minecraft:husk", off(bot, 13, 0));
  let held = 0;
  fight(bot, [husk], 900, () => {
    if (husk.valid && Stuck.stuck(husk)) held++;
  });
  const used = 12 - Inv.count(bot, "minecraft:resin_clump");
  check(held > 20 && !husk.valid, `it gets stuck on the way (${(held / 20).toFixed(1)} s), and then gets the sword`);
  check(used >= 1 && used <= 6, `${used} clumps of resin for that: none at somebody who's stuck already`);
  check((dealt.entityAttack ?? 0) > 10, "the sword does the rest");
  gone();
});

scene("somebody in its way", () => {
  const bot = player({ x: 0.5, y: 64, z: 0.5 }, [...GEAR, ["zt:slingshot", 1], ["resin_clump", 12], ["bow", 1]]);
  const pig = over.spawnEntity("minecraft:husk", off(bot, 12, 0));
  const gun = () => C.shooter(bot, 12, pig);
  const clear = () => C.lineOfFire(bot, pig, gun());
  check(clear(), "with nobody there it has a clear shot");
  steve.location = off(bot, 5, 0);
  check(!clear(), "but not past a friend");
  steve.location = off(bot, 5, 1.5);
  check(clear(), "who stands a step to the side it does");
  const other = over.spawnEntity("minecraft:villager_v2", off(bot, 7, 0.2));
  check(!clear(), "nor past a villager");
  other.location = off(bot, 16, 0);
  check(clear(), "whoever's behind them is none of its business");
  other.remove();
  const golem = over.spawnEntity("zt:iron_golem_minion", off(bot, 6, 0));
  check(!clear(), "nor past an Iron Golem Minion");
  golem.remove();
  const sheep = over.spawnEntity("minecraft:sheep", off(bot, 6, 0));
  check(clear(), "a sheep has to look out for itself");
  sheep.remove();
  steve.location = off(bot, 5, 0);
  const n = Inv.count(bot, "minecraft:resin_clump");
  const it = C.shoot(bot, pig);
  for (let k = 0; k < 60 && !it.next().done; k++) runTicks(1);
  check(Inv.count(bot, "minecraft:resin_clump") === n, "and if somebody steps in the way as it draws, it holds its shot");
  gone();
});

scene("stuck in resin itself", () => {
  const bot = player({ x: 0.5, y: 64, z: 0.5 }, GEAR);
  steve.location = { x: 40.5, y: 64, z: 0.5 };
  runTicks(60);
  check(bot.entity.location.x > 3 && bot.entity.location.x < 30, "it's on its way to somebody");
  Stuck.stick(bot.entity);
  // (if it was in the air just then, it comes down first)
  runTicks(6);
  const l = { ...bot.entity.location };
  let n = 0;
  let far = 0;
  while (Stuck.stuck(bot.entity) && n++ < 100) {
    runTicks(1);
    far = Math.max(far, B.flat(l, bot.entity.location));
  }
  check(far < 0.6, `in resin it doesn't get away from there (${far.toFixed(2)} blocks)`);
  check(n > 10 && n < 70, `and it struggles till it's out of it (${(n / 20).toFixed(1)} s instead of 4)`);
  runTicks(40);
  check(B.flat(l, bot.entity.location) > 3, "then on it goes");
  // somebody at hand it still strikes
  const husk = over.spawnEntity("minecraft:husk", { x: bot.entity.location.x + 1.8, y: 64, z: bot.entity.location.z });
  runTicks(4);
  Stuck.stick(bot.entity);
  dealt = {};
  runTicks(30);
  check((dealt.entityAttack ?? 0) > 0, "and it strikes whoever's near it even while it's stuck");
  husk.remove();
  gone();
});

scene("a Ghost Pepper before a fight", () => {
  const bot = player({ x: 0.5, y: 64, z: 0.5 }, [...GEAR, ["zt:ghost_pepper", 3]]);
  const two = [over.spawnEntity("minecraft:husk", off(bot, 13, 1.5)), over.spawnEntity("minecraft:husk", off(bot, 13.5, -1.5))];
  let burnt = 0;
  fight(bot, two, 900, () => {
    if (two.some((h) => h.valid && (h.onFire ?? 0) > 0)) burnt++;
  });
  check(Inv.count(bot, "zt:ghost_pepper") === 2 && Pepper.spicy(bot.entity) > 0, `two at once: it eats one, and one only (${Inv.count(bot, "zt:ghost_pepper")} left)`);
  check(burnt > 5 && two.every((h) => !h.valid), "and they burn");
  gone();
  const calm = player({ x: 0.5, y: 64, z: 0.5 }, [...GEAR, ["zt:ghost_pepper", 3]]);
  fight(calm, [over.spawnEntity("minecraft:husk", off(calm, 13, 1.5))], 600);
  check(Inv.count(calm, "zt:ghost_pepper") === 3, "for one it doesn't");
  calm.hunger = 12;
  runTicks(200);
  check(calm.hunger > 15 && Inv.count(calm, "zt:ghost_pepper") === 3, "nor because it's hungry, while there's steak");
  gone();
  const blazer = player({ x: 0.5, y: 64, z: 0.5 }, [...GEAR, ["zt:ghost_pepper", 3]]);
  check(Inv.bestFood(blazer, 8) === "minecraft:cooked_beef" && Inv.bestFood(blazer, 8, true) !== "zt:ghost_pepper", "it's too good to be just food");
  gone();
});

scene("making one", () => {
  const bot = player({ x: 0.5, y: 64, z: 0.5 }, [["stick", 4], ["string", 2], ["leather", 2], ["copper_ingot", 2]]);
  const step = (id) => Pr.STEPS.find((s) => s.id === id);
  check(step("slingshot").need(bot) && !step("nuggets").need(bot), "with string and leather on it, it has a mind to make one");
  const run = (gen, n = 600) => {
    let r;
    runTicks(n, () => (r = gen.next()).done);
    return r?.value;
  };
  run(step("slingshot").go(bot));
  check(Inv.has(bot, Sling.ITEM) && Inv.count(bot, "minecraft:leather") === 1 && Inv.count(bot, "minecraft:string") === 1 && Inv.count(bot, "minecraft:stick") === 3, "it does, of a stick, a string and a leather");
  check(!step("slingshot").need(bot) && step("nuggets").need(bot), "then it wants something to shoot");
  run(step("nuggets").go(bot));
  check(Inv.count(bot, "minecraft:copper_nugget") === 9 && Inv.count(bot, "minecraft:copper_ingot") === 1 && !step("nuggets").need(bot), "nine nuggets of an ingot");
  // (nuggets of an ingot, an ingot of nuggets: it doesn't go round in circles)
  const t0 = process.hrtime.bigint();
  run(G.obtain(bot, "minecraft:gold_ingot", 2, { deadline: system.currentTick + 400 }), 500);
  check(Number(process.hrtime.bigint() - t0) < 4e9 && !Inv.has(bot, "minecraft:gold_nugget"), "and it doesn't make ingots of nuggets of ingots");
  gone();
});

scene("asked about it", () => {
  const bot = player({ x: 60.5, y: 64, z: 3.5 }, GEAR);
  steve.location = { x: 60.5, y: 64, z: 0.5 };
  bot.friends.Steve = 5;
  const ask = (text) => {
    const a = Jobs.reply(bot, steve, text);
    if (process.env.ZT_TRACE) process.stderr.write(`   ${text} -> ${JSON.stringify(W.understand(text))}\n`);
    return typeof a === "string" ? a : JSON.stringify(a);
  };
  for (const [text, want] of /** @type {[string, RegExp][]} */ ([
    ["how do i make a slingshot", /a stick, a string and a leather/],
    ["whats a sling shot", /hold to draw it, let go to shoot/],
    ["what ammo does the slingshot use", /copper nuggets go far.*crouch to switch/],
    ["how do i enchant my slingshot", /force, ricochet and shatter.*enchanting table/],
    ["what does force do", /half a heart more/],
    ["what does richochet 3 do", /bounces off blocks/],
    ["what is shatter", /5 splinters/],
    ["where do i find ghost peppers", /soul sand valleys/],
    ["what does a ghost pepper do", /30 seconds/],
    ["what are the blue peppers", /soul sand/],
    ["what does spicy do", /milk/],
    ["how do i get out of resin", /jump/],
    ["how do i beat asmodeus", /(?:astaroths.*4x|bring a bow)/],
    ["kill asmodius", /giant pillar/],
    ["where is asmodeus", /altar and a key/],
    ["how do i summon asmodeus", /2 obsidian, the asmodeus keyhole, 2 obsidian.*diamond block.*asmodeus key$/],
    ["how do i build asmodeuss altar", /diamond block/],
    ["where do i get the asmodeus key", /osmatron drops it/],
    ["where do i get an asmodeus keyhole", /osmatron drops one/],
    ["get me the asmodeus key", /can't get you that one.*osmatron/],
    ["what does the soul of misery do", /gatling/],
    ["how do i get demonstone", /arena/],
    ["how do i kill trites", /withers/],
    ["how do i fight an astaroth", /3 stars/],
    ["where are the grells", /asmodeus/],
    ["how do i beat a grigori", /flies/],
    ["how do i make the osmatron trials keyhole", /tripwire hook/],
  ])) {
    const a = ask(text);
    check(want.test(a) && !/\.\.\."?$/.test(a) && a.length < 195, `"${text}": "${a}"`);
  }
  const got = ask("make me a slingshot");
  check(/slingshot/.test(got) && !/can't|no idea/.test(got), `"make me a slingshot": "${got}"`);
  gone();
});

scene("Asmodeus, and his brood", () => {
  const bot = player({ x: 0.5, y: 64, z: 0.5 }, GEAR);
  for (const [type, what] of [["zt:trite", "a Trite"], ["zt:grell", "a Grell"]]) {
    B.heal(bot, 20);
    const e = over.spawnEntity(type, { x: 7.5, y: 64, z: 0.5 });
    fight(bot, [e], 1200);
    check(!e.valid && !bot.dead, `${what} it fights`);
  }
  check(["zt:trite", "zt:grell", "zt:grigori"].every((id) => Sense.HOSTILE.has(id)) && ["zt:astaroth", "zt:asmodeus"].every((id) => Sense.DREAD.has(id)), "it knows which of them to fight, and which to keep away from");
  for (const [type, off, what] of [["zt:astaroth", 14, "an Astaroth"], ["zt:asmodeus", 40, "Asmodeus"]]) {
    B.heal(bot, 20);
    const e = over.spawnEntity(type, { x: bot.entity.location.x + off, y: 64, z: 0.5 });
    const d0 = B.flat(bot.entity.location, e.location);
    let fled = 0;
    let far = 0;
    runTicks(300, (t) => {
      if (process.env.ZT_TRACE === "2" && t % 20 === 0) {
        const l = bot.entity.location;
        process.stderr.write(`   ${t} at ${l.x.toFixed(1)},${l.z.toFixed(1)} task ${bot.task?.name} ${B.flat(l, e.location).toFixed(1)} off\n`);
      }
      if (bot.task?.name === "flee") fled++;
      if (bot.entity.valid) far = Math.max(far, B.flat(bot.entity.location, e.location));
      return bot.dead;
    });
    const want = type === "zt:asmodeus" ? 60 : 46;
    check(fled > 25 && far > want, `${what} it runs from (${d0.toFixed(0)} blocks off, then ${far.toFixed(0)})`);
    // Steve's still there, and it was to follow him
    let near = 1e9;
    let back = 0;
    let deaths = 0;
    runTicks(900, () => {
      if (bot.dead) deaths++;
      const d = B.flat(bot.entity.location, e.location);
      if (process.env.ZT_TRACE === "2" && system.currentTick % 20 === 0) {
        const l = bot.entity.location;
        process.stderr.write(`   ${system.currentTick} at ${l.x.toFixed(1)},${l.z.toFixed(1)} task ${bot.task?.name} ${d.toFixed(1)} off ${e.location.x.toFixed(1)},${e.location.z.toFixed(1)} hp ${B.health(bot).toFixed(0)}\n`);
      }
      near = Math.min(near, d);
      if (d < want - 12) back++;
    });
    // (an Astaroth walks after it, and Asmodeus leaps)
    check(!bot.dead && !deaths && near > (type === "zt:asmodeus" ? 26 : 24) && back < 260, `and it waits for Steve out of its reach (never nearer than ${near.toFixed(0)}, ${(back / 20).toFixed(0)} of 45 seconds near enough to look)`);
    e.remove();
    for (const x of [...over.entities]) if (x.valid && x.typeId !== "minecraft:player" && x.typeId !== "zt:player") x.remove();
    runTicks(500, () => B.flat(bot.entity.location, steve.location) < 5);
    check(B.flat(bot.entity.location, steve.location) < 6, "and comes back to him when it's gone");
  }
  gone();
});

check(!warnings.length, `nothing went wrong in the scripts (${[...new Set(warnings)].slice(0, 3).join(" | ")})`);
console.log(failures ? `${failures} FAILED` : "all well");
process.exit(failures ? 1 : 0);
