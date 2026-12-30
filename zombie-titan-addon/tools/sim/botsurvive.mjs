// A Player on its own in trouble: out of a river with high banks, its pickaxe breaking deep in the
// mine (and then the way back out as it came), hurt in a tunnel with zombies in it, a night in the
// open with nothing but some dirt, and a lot to smelt with three furnaces.
//   node tools/sim/run.mjs botsurvive       ZT_WORLD=<seed> ZT_BIOME=forest|taiga|mixed ZT_ONLY=<part of a scene's name>
import { ItemStack, blockId, log, runTicks, sim, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
const { realWorld } = await import("./realworld.mjs");
const W0 = realWorld(Number(process.env.ZT_WORLD ?? 7), { biome: /** @type {any} */ (process.env.ZT_BIOME ?? "forest") });
// far off from there: three stretches of river (the water's top block is y 62), and a tunnel in the rock
const RIVER = 5000;
const TUNNEL = 7000;
const BANKS = [{ h: 1, of: "dirt" }, { h: 3, of: "stone" }, { h: 5, of: "stone", low: 14 }];
const river = (x, y, z) => {
  const { h, of, low } = BANKS[Math.min(2, Math.max(0, Math.floor((x - RIVER + 100) / 200)))];
  const u = ((x - RIVER + 100) % 200) - 100;
  const bank = u >= 4 || u <= -8;
  let top = bank ? 62 + h : 58;
  if (low && u >= 4 && u <= 6 && Math.abs(z - low) <= 1) top = 62 + Math.max(0, u - 4);
  if (y <= top) return y === top ? (bank ? "minecraft:grass_block" : "minecraft:sand") : "minecraft:" + (y > top - 3 ? of : "stone");
  return y <= 62 && top < 62 ? "minecraft:water" : "minecraft:air";
};
const tunnel = (x, y, z) => (y > 70 ? "minecraft:air" : z === 0 && (y === 30 || y === 31) && x >= TUNNEL && x <= TUNNEL + 40 ? "minecraft:air" : "minecraft:stone");
sim.terrain = (dim, x, y, z) => (x >= TUNNEL - 500 ? tunnel(x, y, z) : x >= RIVER - 100 ? river(x, y, z) : W0.terrain(dim, x, y, z));
sim.items = true;
sim.mobs = true;
sim.machines = true;
sim.groundVyHidden = true;
world.timeOfDay = 1000;
await import("./scripts/main.js");
const Bot = await import("./scripts/bot.js");
const B = await import("./scripts/bot_body.js");
const D = await import("./scripts/bot_data.js");
const Inv = await import("./scripts/bot_inv.js");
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
/** Open ground by the spawn, two blocks of it (not up against a tree). */
const open = (() => {
  for (let n = 0; n < 900; n++) {
    const x = Math.round(sp.x + Math.cos(n * 2.399) * Math.sqrt(n));
    const z = Math.round(sp.z + Math.sin(n * 2.399) * Math.sqrt(n));
    const y = W0.surface(x, z) + 1;
    if (n > 8 && y > 63 && [-1, 0, 1].every((k) => [-1, 0, 1].every((q) => Math.abs(W0.surface(x + k, z + q) + 1 - y) <= 1 && blockId(ow, x + k, y + 1, z + q) === "minecraft:air" && blockId(ow, x + k, y + 2, z + q) === "minecraft:air"))) return { x: x + 0.5, y, z: z + 0.5 };
  }
  return { x: sp.x + 0.5, y: sp.y, z: sp.z + 0.5 };
})();
const steve = person(ow, { x: sp.x + 0.5, y: sp.y, z: sp.z + 0.5 });
/** @type {any} */
let bot;
let n0 = 0;
let t0 = 0;
let heard = 0;
let stuck = "";
let clock = 1000;
let passes = false;
const said = () => chat(n0, bot.name);
const tell = (words) => Chat.command(bot, steve, words);
const picks = () => Inv.stacks(bot).filter(({ item }) => D.toolInfo(item.typeId).type === "pickaxe").length;
/** Run until a test passes (or time's up). */
function until(cond, ticks, each) {
  let ok = false;
  const s = system.currentTick;
  runTicks(ticks, () => {
    if (passes) clock = (clock + 1) % 24000;
    world.timeOfDay = clock;
    steve.step();
    each?.(system.currentTick - s);
    if (process.env.ZT_TRACE) {
      for (; heard < log.messages.length; heard++) if (typeof log.messages[heard] === "string") process.stderr.write(`${system.currentTick - t0} ${log.messages[heard]}\n`);
      if (system.currentTick % Number(process.env.ZT_EVERY ?? 40) === 0) {
        const l = bot.entity.location;
        process.stderr.write(`${system.currentTick - t0} [${bot.task?.name}] ${bot.doing ?? ""} | ${bot.now ?? ""} | ${bot.job?.kind ?? "-"} @ ${l.x.toFixed(1)},${l.y.toFixed(1)},${l.z.toFixed(1)} hp ${B.health(bot)} food ${bot.hunger} picks ${picks()} ${Inv.summary(bot, 7)}\n`);
      }
    }
    if (sim.buried && !stuck) stuck = `${system.currentTick - t0}: ${bot.now} at ${JSON.stringify(B.feet(bot))}`;
    ok = !!cond();
    return ok;
  });
  return ok;
}
/** A Player with these things at a place, and (with their) someone who's known it for a while. */
function scene(label, at, o = {}) {
  if (process.env.ZT_ONLY && !label.includes(process.env.ZT_ONLY)) return false;
  console.log(label);
  for (const b of Bot.live()) b.entity.remove();
  Bot.bots.clear();
  for (const e of [...ow.entities]) if (/:(zombie|husk|skeleton|creeper|spider|item|xp_orb)$/.test(e.typeId)) e.remove();
  clock = o.time ?? 1000;
  passes = !!o.passes;
  world.timeOfDay = clock;
  steve.stopHere();
  const p = o.steve ?? { x: sp.x + 0.5, y: sp.y, z: sp.z + 0.5 };
  if (steve.dead || (steve.getComponent("minecraft:health")?.currentValue ?? 0) <= 0) steve.respawn({ ...p });
  steve.getComponent("minecraft:health").setCurrentValue(20);
  steve.location = { ...p };
  steve.baseY = p.y;
  steve.got.clear();
  steve.pickup = true;
  // (not into the table the last one left there)
  for (const dy of [0, 1]) if (!/air|water/.test(blockId(ow, Math.floor(at.x), Math.floor(at.y) + dy, Math.floor(at.z)))) ow.getBlock({ x: Math.floor(at.x), y: Math.floor(at.y) + dy, z: Math.floor(at.z) }).setType("minecraft:air");
  const egg = ow.spawnEntity("zt:player", at);
  runTicks(2);
  bot = Bot.botOf(egg);
  bot.style = "chill";
  bot.persona.brave = 0.6;
  bot.friends.Steve = 5;
  for (const [id, n] of Object.entries(o.give ?? {})) for (let k = n; k > 0; k -= 64) Inv.add(bot, new ItemStack("minecraft:" + id, Math.min(64, k)));
  n0 = log.messages.length;
  t0 = system.currentTick;
  heard = log.messages.length;
  return true;
}
const mob = (type, x, y, z) => ow.spawnEntity("minecraft:" + type, { x, y, z });

for (const [k, { h, of, low }] of BANKS.entries()) {
  const x = RIVER + k * 200;
  if (!scene(`a river, its banks ${h} high, of ${of}${low ? ", with a low way out further along" : ""}`, { x: x + 1.5, y: 61.5, z: 0.5 }, { steve: { x: x + 6.5, y: 63 + h, z: 0.5 } })) continue;
  tell("follow me");
  const t = system.currentTick;
  const ok = until(() => bot.onGround && !bot.inWater && B.flat(bot.entity.location, steve.location) < 4 && Math.abs(bot.entity.location.y - steve.location.y) < 1.2, 1000);
  check(ok && system.currentTick - t < [160, 480, 800][k], `out of it and beside them after ${system.currentTick - t} ticks`);
}

if (scene("down a mine, and its pickaxe breaks", open, { give: { crafting_table: 1, oak_log: 5, bread: 8, stone_sword: 1, torch: 16 } })) {
  const old = new ItemStack("minecraft:stone_pickaxe", 1);
  const wear = old.getComponent("minecraft:durability");
  wear.damage = wear.maxDurability - 40;
  Inv.add(bot, old);
  tell("get me 5 raw iron");
  let broke;
  let made;
  let deep;
  let mined = 0;
  until(() => steve.has("raw_iron") >= 5, 9000, () => {
    const y = bot.entity.location.y;
    const now = system.currentTick;
    if (!broke && !picks()) broke = { y, at: now };
    if (broke && !made && picks()) made = { y, at: now };
    if (!deep && Inv.count(bot, "minecraft:raw_iron") >= 5) deep = { y, at: now, mined: bot.stats.mined };
    if (deep && steve.has("raw_iron") < 5) mined = bot.stats.mined - deep.mined;
  });
  check(steve.has("raw_iron") >= 5, `brings 5 raw iron, from y ${deep?.y.toFixed(0)} (${((system.currentTick - t0) / 1200).toFixed(1)} minutes)`);
  check(!broke || (made && made.y < sp.y - 4 && made.at - broke.at < 700), broke ? `its pickaxe breaks at y ${broke.y.toFixed(0)}: it makes another right there (${made ? made.at - broke.at + " ticks, y " + made.y.toFixed(0) : "never"})` : "(its pickaxe lasted)");
  check(mined < 90, `and goes back out without digging the whole way again (${mined} blocks)`);
}

if (scene("wood wanted, and a house of logs and planks right there", open)) {
  // (a village house: posts of logs, walls of planks, a doorway)
  const posts = [];
  const o = { x: Math.floor(open.x) + 3, y: open.y, z: Math.floor(open.z) - 2 };
  for (let x = 0; x < 5; x++) {
    for (let z = 0; z < 5; z++) {
      for (let y = 0; y < 5; y++) {
        const p = { x: o.x + x, y: o.y + y, z: o.z + z };
        const post = (x === 0 || x === 4) && (z === 0 || z === 4) && y < 4;
        const wall = (x === 0 || x === 4 || z === 0 || z === 4 || y === 4) && !(x === 2 && z === 0 && y < 2);
        ow.getBlock(p).setType(post ? "minecraft:oak_log" : wall ? "minecraft:oak_planks" : "minecraft:air");
        if (post) posts.push(p);
      }
    }
  }
  tell("get me 12 logs");
  const ok = until(() => steve.has(/_log$/) >= 12, 4800);
  const left = posts.filter((p) => blockId(ow, p.x, p.y, p.z) === "minecraft:oak_log").length;
  check(ok && left === posts.length, `brings 12 logs from trees (${system.currentTick - t0} ticks), and leaves the house alone (${left} of ${posts.length} logs still there)`);
}

if (scene("hurt, in a tunnel with zombies", { x: TUNNEL + 20.5, y: 30, z: 0.5 }, { time: 15000, give: { cobblestone: 20, bread: 3, stone_pickaxe: 1 } })) {
  bot.entity.getComponent("minecraft:health").setCurrentValue(5);
  for (const dx of [9, 11, 13]) mob("zombie", TUNNEL + 20.5 + dx, 30, 0.5);
  let low = 20;
  until(() => bot.dead, 1000, () => (low = Math.min(low, B.health(bot))));
  check(!bot.dead && B.health(bot) >= 10, `shuts itself in and gets better (${low} health at worst, ${B.health(bot)} now)`);
}

if (scene("a night in the open", open, { time: 12300, passes: true, give: { stone_sword: 1, dirt: 20, bread: 3, stone_pickaxe: 1 } })) {
  let low = 20;
  let hurt = 0;
  let was = 20;
  const at = { 800: "zombie", 1400: "zombie", 2200: "skeleton", 3200: "zombie", 4200: "creeper", 5200: "zombie", 6200: "zombie", 7200: "skeleton" };
  until(() => bot.dead || clock > 23600, 12000, (t) => {
    if (at[t]) {
      const l = bot.entity.location;
      const x = Math.floor(l.x) + (t % 400 ? 16 : -16);
      mob(at[t], x + 0.5, W0.surface(x, Math.floor(l.z) + 5) + 1, Math.floor(l.z) + 5.5);
    }
    const h = B.health(bot);
    if (h < was) hurt += was - h;
    was = h;
    low = Math.min(low, h);
  });
  check(!bot.dead && low >= 5, `comes through it (${low.toFixed(0)} health at worst, ${hurt.toFixed(0)} lost in all)`);
  passes = false;
  clock = 1000;
  const l0 = { ...bot.entity.location };
  check(until(() => B.dist(bot.entity.location, l0) > 6, 900), "and is off again in the morning");
}

if (scene("a lot to smelt", open, { give: { raw_iron: 24, coal: 8, furnace: 3, crafting_table: 1, stone_pickaxe: 1 } })) {
  tell("make me iron armor");
  const on = new Set();
  const four = () => ["helmet", "chestplate", "leggings", "boots"].every((k) => steve.has("iron_" + k));
  const ok = until(four, 4800, () => {
    for (const s of bot.smelting ?? []) if (s.pos) on.add([s.pos.x, s.pos.y, s.pos.z].join());
  });
  check(ok && system.currentTick - t0 < 2600, `24 iron, in ${on.size || "?"} furnaces at once: a whole set of armor after ${system.currentTick - t0} ticks`);
  check(until(() => Inv.count(bot, "minecraft:furnace") >= 3, 400), `and it takes its furnaces along (${Inv.count(bot, "minecraft:furnace")})`);
}

console.log("");
check(!sim.buried, "it never built into its own body" + (sim.buried ? ` (${sim.buried} ticks; ${stuck})` : ""));
check(warnings.length === 0, "no script errors" + (warnings.length ? ": " + warnings.slice(0, 3).join(" | ") : ""));
console.log(failures ? `${failures} failed` : "all good");
process.exit(failures ? 1 : 0);
