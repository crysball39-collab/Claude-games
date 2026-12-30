// The Players and you: a person in a world like the game's (person.mjs walks about in
// realworld.mjs) has a Player follow them walking, sprinting and jumping along, wait, come, lead
// the way, fetch things (through a zombie's attack, and through the world being saved and loaded
// again), change its mind when they change theirs, feed them, cook for them, look in a chest and
// fill one, guard them, help them chop wood, bring back what they lost when they died, spar with
// them, and put up with a few knocks: it hits back in the end, but never kills them.
//   node tools/sim/run.mjs botpeople        ZT_WORLD=<seed> ZT_BIOME=forest|taiga|mixed ZT_ONLY=<part of a scene's name>
import { ItemStack, blockId, log, runTicks, sim, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
const { realWorld } = await import("./realworld.mjs");
const W0 = realWorld(Number(process.env.ZT_WORLD ?? 7), { biome: /** @type {any} */ (process.env.ZT_BIOME ?? "forest") });
sim.terrain = W0.terrain;
sim.items = true;
sim.mobs = true;
sim.machines = true;
sim.groundVyHidden = true;
world.timeOfDay = 1000;
await import("./scripts/main.js");
const Bot = await import("./scripts/bot.js");
const B = await import("./scripts/bot_body.js");
const Inv = await import("./scripts/bot_inv.js");
const Jobs = await import("./scripts/bot_jobs.js");
const Chat = await import("./scripts/bot_chat.js");
const { person, chat } = await import("./person.mjs");
const ow = world.getDimension("overworld");
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
let failures = 0;
function check(cond, msg) {
  if (cond) console.log("  ok   " + msg);
  else {
    failures++;
    console.log("  FAIL " + msg);
  }
}

const sp = W0.spawn;
const ground = (x, z) => W0.surface(Math.floor(x), Math.floor(z)) + 1;
for (let g = 0; g < 48; g++) {
  const type = ["sheep", "cow", "pig", "chicken"][g % 4];
  const an = g * 2.399;
  const r = 12 + Math.sqrt(g) * 26;
  for (let k = 0; k < 3; k++) {
    const x = Math.round(sp.x + Math.cos(an) * r) + k;
    const z = Math.round(sp.z + Math.sin(an) * r) + (k % 2);
    if (W0.surface(x, z) >= 63) ow.spawnEntity("minecraft:" + type, { x: x + 0.5, y: ground(x, z), z: z + 0.5 });
  }
}
const steve = person(ow, { x: sp.x + 0.5, y: sp.y, z: sp.z + 0.5 });
const hp = (e) => e.getComponent("minecraft:health")?.currentValue ?? 0;
/** The Player of the scene (its state lives on when its body is a new one). @type {any} */
let bot;
let n0 = 0;
let time = 1000;
let t0 = 0;
let heard = 0;
/** the scene, and where a block was first in its body */
let where = "";
let stuck = "";
/** what it said since the scene began */
const said = () => chat(n0, bot.name);
/** Run until a test passes (or time's up). */
function until(cond, ticks, each) {
  let ok = false;
  const s = system.currentTick;
  runTicks(ticks, () => {
    world.timeOfDay = time;
    steve.step();
    each?.(system.currentTick - s);
    if (process.env.ZT_TRACE) for (; heard < log.messages.length; heard++) if (typeof log.messages[heard] === "string") process.stderr.write(`${system.currentTick - t0} ${log.messages[heard]}\n`);
    const now = Bot.live().find((b) => b.name === bot.name);
    if (now) bot = now;
    if (sim.buried && !stuck) stuck = `${where} at ${system.currentTick - t0}, ${B.blockPos(bot.entity.location).x},${B.blockPos(bot.entity.location).y},${B.blockPos(bot.entity.location).z}: ${bot.now}`;
    if (process.env.ZT_TRACE && system.currentTick % Number(process.env.ZT_EVERY ?? 40) === 0) {
      const l = bot.entity.location;
      const near = process.env.ZT_EVERY ? ow.getEntities({ location: l, maxDistance: 16 }).filter((e) => /:(zombie|husk|skeleton|creeper|spider)$/.test(e.typeId))
        .map((e) => `${e.typeId.slice(10)} ${B.dist(e.location, l).toFixed(1)} y${e.location.y.toFixed(1)} hp${hp(e)}`).join(" ") : "";
      process.stderr.write(`${system.currentTick - t0} [${bot.task?.name}] ${bot.doing ?? ""} | ${bot.now ?? ""} | ${bot.job?.kind ?? "-"}+${bot.requests.length} @ ${l.x.toFixed(0)},${l.y.toFixed(0)},${l.z.toFixed(0)} from them ${B.dist(l, steve.location).toFixed(0)} (hp ${hp(steve)}) hp ${B.health(bot)} ${near}${process.env.ZT_EVERY ? ` ${l.x.toFixed(2)},${l.y.toFixed(2)},${l.z.toFixed(2)} step ${bot.stepNow ? [bot.stepNow.x, bot.stepNow.y, bot.stepNow.z, bot.stepNow.how, bot.stepNow.mine ? "mine" : ""].join(",") : "-"} to ${bot.move ? [bot.move.to.x, bot.move.to.y, bot.move.to.z].map((v) => v?.toFixed(1)).join(",") : "-"}` : ""}\n`);
    }
    ok = !!cond();
    return ok;
  });
  return ok;
}
const tell = (words) => Chat.command(bot, steve, words);
/** Dry ground with room to stand, as near as there is to here (r: with land that far round it, and no cliffs). */
function openLand(x0, z0, r = 0) {
  const open = (x, z) => W0.surface(x, z) >= 63 && [0, 1, 2].every((k) => blockId(ow, x, ground(x, z) + k, z) === "minecraft:air");
  for (let n = 0; n < 1600; n++) {
    const a = n * 2.399;
    const d = Math.sqrt(n) * 1.5;
    const x = Math.round(x0 + Math.cos(a) * d);
    const z = Math.round(z0 + Math.sin(a) * d);
    if (![0, 1, 2, 3].every((k) => open(x + k, z)) || Math.abs(ground(x + 3, z) - ground(x, z)) > 1) continue;
    let bad = 0;
    for (let k = 0; r && k < 36; k++) {
      const q = [x + Math.cos(k * 0.7) * r * (0.3 + (k % 4) * 0.23), z + Math.sin(k * 0.7) * r * (0.3 + (k % 4) * 0.23)].map(Math.round);
      if (W0.surface(q[0], q[1]) < 63 || Math.abs(ground(q[0], q[1]) - ground(x, z)) > 5) bad++;
    }
    if (bad <= 3) return { x, z };
  }
  return { x: x0, z: z0 };
}
/** Someone new for each scene, in the same world. */
function scene(label, o = {}) {
  if (process.env.ZT_ONLY && !label.includes(process.env.ZT_ONLY)) return false;
  console.log(label);
  where = label;
  for (const b of Bot.live()) b.entity.remove();
  Bot.bots.clear();
  for (const e of [...ow.entities]) if (/:(zombie|husk|skeleton|creeper|spider|item|xp_orb)$/.test(e.typeId)) e.remove();
  const [dx, dz] = o.at ?? [0, 0];
  const { x, z } = openLand(sp.x + dx, sp.z + dz, o.land ?? 0);
  steve.stopHere();
  if (steve.dead || hp(steve) <= 0) steve.respawn({ x: x + 0.5, y: ground(x, z), z: z + 0.5 });
  steve.location = { x: x + 0.5, y: ground(x, z), z: z + 0.5 };
  steve.baseY = steve.location.y;
  steve.got.clear();
  steve.getComponent("minecraft:health").setCurrentValue(20);
  time = o.time ?? 1000;
  world.timeOfDay = time;
  runTicks(2);
  const off = o.off ?? 3;
  const egg = ow.spawnEntity("zt:player", { x: x + off + 0.5, y: ground(x + off, z), z: z + 0.5 });
  runTicks(2);
  bot = Bot.botOf(egg);
  bot.style = "chill";
  bot.friends.Steve = o.like ?? 5;
  for (const [id, n] of Object.entries(o.give ?? {})) for (let k = n; k > 0; k -= 64) Inv.add(bot, new ItemStack("minecraft:" + id, Math.min(64, k)));
  n0 = log.messages.length;
  t0 = system.currentTick;
  return true;
}
/** A mob beside someone. */
function foe(type, by, dx, dz) {
  const x = Math.floor(by.x) + dx;
  const z = Math.floor(by.z) + dz;
  return ow.spawnEntity("minecraft:" + type, { x: x + 0.5, y: steve.floorAt(x, z, Math.round(by.y)) ?? ground(x, z), z: z + 0.5 });
}
/** The nearest trunk standing about here (not one they've been to for nothing). */
function treeNear(l, not = new Set()) {
  let best;
  for (let x = Math.floor(l.x) - 30; x < l.x + 30; x++) {
    for (let z = Math.floor(l.z) - 30; z < l.z + 30; z++) {
      const d = Math.hypot(x - l.x, z - l.z);
      if (not.has(x + "," + z)) continue;
      if ((!best || d < best.d) && /_log$/.test(blockId(ow, x, ground(x, z), z))) best = { x, z, d };
    }
  }
  return best;
}
const gone = (e) => !e.isValid || hp(e) <= 0;
/** Somewhere it can walk to about this far off. */
function walkTo(r, how, a0 = 0) {
  for (let k = 0; k < 12; k++) {
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5;
    if (steve.go(steve.location.x + Math.cos(a) * r, steve.location.z + Math.sin(a) * r, how) > r * 0.8) return true;
  }
  return false;
}

if (scene("follow me", { land: 16 })) {
  tell("follow me");
  until(() => bot.follow === "Steve" && said().length, 80);
  check(bot.follow === "Steve" && said().length > 0, `says so ("${said()[0]}") and follows`);
  for (const [how, r, a, most, end] of /** @type {Array<[string, number, number, number, number]>} */ ([["walk", 50, 0, 10, 6], ["sprint", 55, 2, 16, 8], ["hop", 55, 4, 28, 16]])) {
    walkTo(r, how, a);
    const d = [];
    until(() => !steve.route.length, 900, (t) => t > 40 && d.push(B.flat(bot.entity.location, steve.location)));
    d.sort((x, y) => x - y);
    const med = d[d.length >> 1];
    check(med <= end + 2 && d[d.length - 1] <= most, `keeps up as they ${{ walk: "walk", sprint: "sprint", hop: "sprint and jump" }[how]} (${med.toFixed(1)} blocks behind, at most ${d[d.length - 1].toFixed(1)})`);
    check(until(() => B.flat(bot.entity.location, steve.location) < 5, 160), "and comes up to them when they stop");
  }
  tell("wait here");
  until(() => bot.stay, 60);
  const at = { ...bot.entity.location };
  walkTo(30, "walk", 1);
  until(() => false, 300);
  check(B.dist(bot.entity.location, at) < 5 && B.dist(steve.location, at) > 15, "wait here: stays where it was told to");
  tell("ok come");
  check(until(() => B.flat(bot.entity.location, steve.location) < 4, 500), "ok come: and it comes");
  until(() => false, 200);
  check(bot.follow === "Steve" && !bot.stay && B.flat(bot.entity.location, steve.location) < 5, "and stays with them, as before (it doesn't go back to where it waited)");
  tell("guard me");
  until(() => bot.guard, 60);
  tell("stay there");
  until(() => bot.stay && !bot.guard, 60);
  tell("come on");
  check(until(() => bot.guard?.who === "Steve" && bot.follow === "Steve" && !bot.stay, 60), "guard me, stay there, come on: it guards them again");
}

if (scene("lead the way", { at: [70, 40], land: 16 })) {
  const spawn = Jobs.locate(bot, steve, "spawn").pos;
  const way = B.flat(steve.location, spawn);
  tell("lead me to spawn");
  let far = 0;
  const there = until(() => B.flat(bot.entity.location, spawn) < 8 && B.flat(steve.location, spawn) < 12, 2400, (t) => {
    far = Math.max(far, B.flat(bot.entity.location, steve.location));
    // (they walk after it, stopping to look at things now and then)
    if (t % 20 === 0 && t % 400 > 120 && B.flat(bot.entity.location, steve.location) > 5) steve.go(Math.floor(bot.entity.location.x), Math.floor(bot.entity.location.z), "walk");
  });
  check(there && far < 24, `takes them the ${way.toFixed(0)} blocks there, waiting when they fall behind (never more than ${far.toFixed(0)} off)`);
  until(() => !bot.job, 200);
  check(!bot.job, `and says they're there: "${said().at(-1)}"`);
}

if (scene("get me 6 wood, and a zombie on the way", { give: { stone_sword: 1, bread: 3 }, time: 15000 })) {
  tell("get me 6 wood");
  until(() => bot.job?.kind === "get", 100);
  until(() => false, 80);
  const z = foe("zombie", bot.entity.location, 4, 2);
  const won = until(() => gone(z), 600);
  check(won, "deals with the zombie first");
  check(until(() => steve.has(/_log$/) >= 6, 3000) && until(() => !bot.job, 60), `then goes on, and hands over ${steve.has(/_log$/)} logs`);
}

if (scene("a job through a reload")) {
  tell("get me 12 cobblestone");
  until(() => bot.job?.kind === "get", 100);
  until(() => false, 300);
  const was = bot;
  Bot.save(bot);
  const raw = String(bot.entity.getDynamicProperty("zt:bot"));
  const here = { ...bot.entity.location };
  const stuff = Inv.stacks(bot).map((s) => s.item.clone());
  bot.entity.remove();
  // (the scripts start afresh with the world)
  Bot.bots.clear();
  runTicks(3);
  const egg = ow.spawnEntity("zt:player", here);
  egg.setDynamicProperty("zt:bot", raw);
  const c = egg.getComponent("minecraft:inventory").container;
  for (const it of stuff) c.addItem(it);
  runTicks(3);
  bot = Bot.botOf(egg);
  check(bot && bot !== was && bot.name === was.name && bot.job?.kind === "get", "the world loads again: it still knows what it was asked for");
  check(until(() => steve.has("cobblestone") >= 12, 4000), `and brings it (${steve.has("cobblestone")} cobblestone)`);
}

if (scene("changing their mind")) {
  tell("get me 30 wood");
  until(() => false, 200);
  tell("stop");
  until(() => false, 60);
  check(!bot.job && !bot.requests.length, "stop: it stops");
  tell("keep going");
  until(() => bot.job, 60);
  check(bot.job?.kind === "get", "keep going: it goes on with it");
  until(() => false, 60);
  tell("actually get me 5 stone instead");
  until(() => false, 40);
  const one = 1 + bot.requests.length;
  check(until(() => steve.has(/cobblestone|:stone$/) >= 5, 4000) && one === 1 && steve.has(/_log$/) < 30, `"actually get me 5 stone instead": stone it is (${steve.has(/cobblestone|:stone$/)})`);
  steve.got.clear();
  tell("2 more");
  check(until(() => steve.has(/cobblestone|:stone$/) >= 2, 2000), `"2 more": brings ${steve.has(/cobblestone|:stone$/)} more`);
}

// (somewhere of its own: it leaves holes. What it digs up at their feet they may pick up themselves)
if (scene("another number of it", { at: [96, -36], land: 8, give: { stone_shovel: 1 } })) {
  const about = (n) => steve.has("dirt") >= n && steve.has("dirt") <= n + 4;
  const want = () => bot.job?.list?.[0]?.n ?? 0;
  tell("get me 12 dirt");
  until(() => want() === 12, 200);
  tell("make it 20");
  until(() => false, 30);
  const twenty = want();
  tell("10 more");
  until(() => false, 30);
  const thirty = want();
  tell("get me 12 dirt");
  until(() => false, 30);
  check(twenty === 20 && thirty === 30 && want() === 12 && !bot.requests.length, `"make it 20", "10 more", "get me 12 dirt": ${twenty}, ${thirty} and ${want()}, and one job of it all`);
  check(until(() => steve.has("dirt") >= 12, 2400) && about(12), `it brings ${steve.has("dirt")}`);
  until(() => !bot.job, 100);
  tell("make it 15");
  check(until(() => steve.has("dirt") >= 15, 1200) && about(15), `"make it 15", and it has just handed them 12: it brings 3 more (${steve.has("dirt")})`);
  until(() => !bot.job, 100);
  steve.got.clear();
  tell("get me 60 dirt");
  until(() => Inv.count(bot, "minecraft:dirt") >= 6, 1600);
  const has = Inv.count(bot, "minecraft:dirt");
  tell("thats enough");
  check(until(() => steve.has("dirt") >= 6 && !bot.job, 600) && steve.has("dirt") < 20, `"thats enough" with ${has} of 60: it brings what it has (${steve.has("dirt")})`);
}

if (scene("food", { give: { bread: 6, coal: 4, cobblestone: 10, stone_pickaxe: 1 } })) {
  tell("im hungry");
  check(until(() => steve.has("bread") > 0, 300), `hungry: it hands over ${steve.has("bread")} bread`);
  tell("cook this");
  until(() => false, 40);
  ow.spawnItem(new ItemStack("minecraft:beef", 5), { x: steve.location.x + 1.5, y: steve.location.y + 0.5, z: steve.location.z + 0.5 });
  check(until(() => steve.has("cooked_beef") >= 5, 2400), `"cook this": five beef come back cooked (${steve.has("cooked_beef")})`);
}

if (scene("a chest", { give: { dirt: 40, cobblestone: 94, sand: 12, stone_pickaxe: 1, bread: 5 } })) {
  const x = Math.floor(steve.location.x) + 4;
  const z = Math.floor(steve.location.z) + 5;
  const box = { x, y: ground(x, z), z };
  ow.setBlockType(box, "minecraft:chest");
  const inside = () => {
    const c = ow.getBlock(box)?.getComponent("minecraft:inventory")?.container;
    const m = {};
    for (let i = 0; c && i < c.size; i++) if (c.getItem(i)) m[c.getItem(i).typeId.slice(10)] = (m[c.getItem(i).typeId.slice(10)] ?? 0) + c.getItem(i).amount;
    return m;
  };
  const c = ow.getBlock(box).getComponent("minecraft:inventory").container;
  c.addItem(new ItemStack("minecraft:iron_ingot", 7));
  c.addItem(new ItemStack("minecraft:gold_ingot", 3));
  tell("get me 5 iron from the chest");
  check(until(() => steve.has("iron_ingot") >= 5, 500) && inside().iron_ingot === 2 && inside().gold_ingot === 3, `takes 5 iron out of it, and only that (${JSON.stringify(inside())})`);
  until(() => !bot.job, 100);
  tell("get me 2 diamonds from the chest");
  check(until(() => said().some((m) => /\b(no|not|isn't|aren't|don't)\b.*(diamond|there|chest)/i.test(m)), 400), `says when there's none in it: "${said().at(-1)}"`);
  tell("no");
  until(() => false, 60);
  tell("put your stuff in the chest");
  check(until(() => (inside().sand ?? 0) >= 12 && (inside().cobblestone ?? 0) >= 50, 600) && Inv.has(bot, "minecraft:stone_pickaxe") && Inv.has(bot, "minecraft:bread"),
    `puts its things in, and keeps its pickaxe, its food and some dirt to build with (${JSON.stringify(inside())})`);
}

if (scene("give me iron, and they walk on", { at: [60, 20], land: 16, give: { iron_ingot: 12, bread: 5, stone_sword: 1 } })) {
  steve.pickup = true;
  steve.got.clear();
  tell("give me 8 iron");
  walkTo(20, "walk", 1);
  until(() => steve.has("iron_ingot") >= 8, 500);
  check(steve.has("iron_ingot") === 8, `goes along with them and gives it to them when they stop (${steve.has("iron_ingot")} of 8): "${said().at(-1)}"`);
  // they walk off just as it throws them something, and don't see it
  steve.pickup = false;
  bot.handed = undefined;
  tell("give me 3 bread");
  until(() => bot.handed, 300);
  walkTo(20, "walk", 1);
  steve.pickup = true;
  const before = said().length;
  until(() => steve.has("bread") >= 3, 700);
  check(steve.has("bread") >= 3, `what they left lying it brings after them (${steve.has("bread")} of 3 bread): "${said()[before] ?? ""}"`);
}

if (scene("guard me", { at: [70, 40], land: 24, give: { iron_sword: 1, bread: 8, shield: 1, cobblestone: 12 }, time: 15000 })) {
  tell("guard me");
  until(() => bot.guard, 60);
  const foes = [foe("zombie", steve.location, 9, 0)];
  walkTo(30, "walk", 2);
  until(() => gone(foes[0]), 500);
  foes.push(foe("zombie", steve.location, 8, 3), foe("zombie", steve.location, -9, 0));
  until(() => foes.every(gone), 700);
  foes.push(foe("skeleton", steve.location, -12, 4));
  let went = false;
  until(() => foes.every(gone), 700, () => {
    // (told to get out of its sight, they do)
    if (went || !said().some((m) => /skeleton/i.test(m) && /behind|sight/i.test(m))) return;
    went = true;
    const q = steve.location;
    const s = foes[3].location;
    const a = Math.atan2(q.z - s.z, q.x - s.x);
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) if (steve.go(q.x + Math.cos(a + turn) * 20, q.z + Math.sin(a + turn) * 20, "walk") > 12) break;
  });
  // (one that fell in a river can stay there; and if there's no way to the archer, it says so and shields them)
  const wet = (e) => /water/.test(blockId(ow, Math.floor(e.location.x), Math.floor(e.location.y), Math.floor(e.location.z)));
  const told = said().some((m) => /skeleton/i.test(m) && /behind|sight/i.test(m));
  const about = foes.filter((e) => !gone(e) && B.dist(e.location, steve.location) < 14 && !wet(e) && !(told && e.typeId === "minecraft:skeleton"));
  check(!about.length && hp(steve) >= 11 && B.health(bot) > 0, `three zombies and an archer, and they've ${hp(steve)} of 20 health left${about.length ? ` (${about.map((e) => e.typeId.slice(10)).join(", ")} still there)` : ""}`);
}

if (scene("an archer out of reach", { at: [150, 60], land: 20, give: { iron_sword: 1, wooden_pickaxe: 1, cobblestone: 12 }, time: 15000 })) {
  // in a stand on a tower, shut in but for a loophole: it won't come down
  tell("guard me");
  until(() => bot.guard, 60);
  const q = steve.location;
  const [x, y, z] = [Math.floor(q.x) - 9, Math.floor(q.y), Math.floor(q.z)];
  for (let dx = -1; dx <= 12; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dy = -3; dy < 10; dy++) {
        const at = { x: x + dx, y: y + dy, z: z + dz };
        const hole = dz === 0 && ((dx === 0 && (dy === 6 || dy === 7)) || (dx === 1 && dy === 7));
        if (dx <= 1 && Math.abs(dz) <= 1 && dy <= 8) ow.setBlockType(at, hole ? "minecraft:air" : "minecraft:obsidian");
        else if (dy >= 0 && /leaves|_log/.test(blockId(ow, at.x, at.y, at.z))) ow.setBlockType(at, "minecraft:air");
      }
    }
  }
  const archer = ow.spawnEntity("minecraft:skeleton", { x: x + 0.5, y: y + 6, z: z + 0.5 });
  until(() => bot.screens?.length, 400);
  const up = (bot.screens ?? []).map((c) => ({ ...c }));
  const then = hp(steve);
  until(() => false, 500);
  // (behind trees, it never gets a shot at them)
  if (!up.length && hp(steve) === 20) check(true, "it never gets a shot at them here");
  else check(up.length > 0 && up.length <= 5 && hp(steve) >= then - 4, `puts something in the way of its arrows (${up.length}; ${then} health then, ${hp(steve)} 25 seconds on)`);
  archer.remove();
  until(() => !bot.screens?.length, 600);
  until(() => false, 60);
  check(up.every((c) => /air/.test(blockId(ow, c.x, c.y, c.z))), "and takes them away again after");
}

if (scene("help me get wood", { at: [44, 24], land: 16, give: { stone_axe: 1 } })) {
  tell("help me");
  // (once it has a lot of logs it hands them over)
  steve.pickup = true;
  let cut = 0;
  const been = new Set();
  const mined = bot.stats.mined;
  until(() => false, 1500, (t) => {
    if (t % 40 !== 0 || t < 60) return;
    if (steve.chop()) cut++;
    else if (!steve.route.length) {
      const tree = treeNear(steve.location, been);
      if (!tree) return;
      been.add(tree.x + "," + tree.z);
      steve.go(tree.x, tree.z, "walk");
    }
  });
  const logs = Inv.count(bot, (id) => /_log$/.test(id)) + steve.has(/_log$/);
  check(cut >= 3 && bot.stats.mined - mined >= 4 && logs >= 4, `sees them chop wood (${cut}) and chops too (${bot.stats.mined - mined})`);
  check(B.flat(bot.entity.location, steve.location) < 24, "not far from them");
}

if (scene("they die", { give: { stone_sword: 1 } })) {
  tell("follow me");
  walkTo(24, "walk", 1);
  until(() => !steve.route.length, 300);
  until(() => false, 40);
  const l = { ...steve.location };
  for (const [id, n] of [["iron_pickaxe", 1], ["bread", 5], ["cobblestone", 20]]) ow.spawnItem(new ItemStack("minecraft:" + id, n), { x: l.x + Math.random(), y: l.y + 0.3, z: l.z + Math.random() });
  steve.pickup = false;
  steve.applyDamage(1000);
  until(() => false, 60);
  steve.respawn({ x: sp.x + 0.5, y: sp.y, z: sp.z + 0.5 });
  steve.baseY = sp.y;
  steve.stopHere();
  steve.pickup = true;
  if (!until(() => steve.has("iron_pickaxe"), 200)) tell("can you get my stuff back");
  check(until(() => steve.has("iron_pickaxe") && steve.has("bread") >= 5 && steve.has("cobblestone") >= 20, 1500), `picks up what they dropped and brings it to them (${[...steve.got].map(([i, n]) => n + " " + i.slice(10)).join(", ")})`);
}

if (scene("a few knocks", { give: { iron_sword: 1 }, like: 3 })) {
  const hit = (n = 1) => {
    // (from beside it: it walks on, and they come after it)
    if (B.dist(bot.entity.location, steve.location) > 3) {
      const l = bot.entity.location;
      steve.location = { x: l.x + 1.6, y: l.y, z: l.z };
      steve.baseY = l.y;
    }
    bot.entity.applyDamage(n, { cause: "entityAttack", damagingEntity: steve });
  };
  // (a timid one runs instead)
  bot.persona.brave = 0.9;
  hit();
  until(() => false, 80);
  check(hp(steve) === 20 && said().length > 0, `one knock: it only says "${said()[0]}"`);
  let low = 20;
  for (let k = 0; k < 9; k++) {
    if (B.health(bot) > 6) hit(2);
    until(() => false, 24, () => (low = Math.min(low, hp(steve))));
  }
  check(low < 20, `many: it hits back (they're down to ${low})`);
  // (they stand there and take it)
  until(() => false, 600, () => (low = Math.min(low, hp(steve))));
  check(low >= 4 && !steve.dead, `but never kills them (${low} left at the lowest)`);
  tell("sorry");
  until(() => false, 100);
  const now = hp(steve);
  steve.location = { x: bot.entity.location.x + 2, y: bot.entity.location.y, z: bot.entity.location.z };
  steve.baseY = steve.location.y;
  until(() => false, 200);
  check(hp(steve) >= now, `"sorry": it leaves them be ("${said().at(-1)}")`);
}

if (scene("1v1 me", { give: { stone_sword: 1 } })) {
  tell("1v1 me");
  let low = 20;
  let hits = 0;
  until(() => false, 700, (t) => {
    if (hp(steve) < low) hits++;
    low = Math.min(low, hp(steve));
    if (t > 80 && t % 15 === 0 && t < 260 && !said().some((m) => /gg|rematch|draw/i.test(m)) && B.dist(bot.entity.location, steve.location) < 3.5) bot.entity.applyDamage(3, { cause: "entityAttack", damagingEntity: steve });
  });
  check(hits > 0 && low > 0 && !steve.dead && B.health(bot) > 0, `a friendly fight: it lands ${hits} blows and stops in time (they had ${low} left)`);
  check(!(bot.spar?.until > system.currentTick) && !bot.angry.size && /gg|good|nice|fun|close|win|won|round|rematch|fight|beat/i.test(said().at(-1) ?? ""), `and it's over: "${said().at(-1)}"`);
}

console.log("");
check(!sim.buried, "it never built into its own body" + (sim.buried ? ` (${sim.buried} ticks; ${stuck})` : ""));
check(!steve.fell, "nor dug the ground out from under them");
check(warnings.length === 0, "no script errors" + (warnings.length ? ": " + warnings.slice(0, 3).join(" | ") : ""));
console.log(failures ? `${failures} failed` : "all good");
process.exit(failures ? 1 : 0);
