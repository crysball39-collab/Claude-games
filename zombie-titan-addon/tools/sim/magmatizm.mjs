// Magmatizm: the Lava Totem and where it works, the Nether shaking, how he comes; his four attacks one by
// one, whom they hit and how they're got away from; how he moves; his death and what he leaves; and the
// Soul of Fire in a player's hands.
//   node tools/sim/run.mjs magmatizm          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Difficulty, GameMode, ItemStack, Player, blockId, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";
import { shown } from "./screen.mjs";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
// a lava ocean, with a shore to its east that ends at a wall; a pond ashore; a ceiling over it all
const SHORE = 40;
const WALL = 66;
const PIT = { x: 58, z: 14 };
sim.terrain = (dimId, x, y, z) => {
  if (dimId !== "minecraft:nether") return y < 64 ? "minecraft:stone" : "minecraft:air";
  if (y < 1 || y > 120) return "minecraft:bedrock";
  if (y > 84 || (x >= WALL && y > 31)) return "minecraft:netherrack";
  if (y > 31) return "minecraft:air";
  if (x < SHORE) return y < 8 ? "minecraft:netherrack" : z > 300 && y > 24 ? "zt:soul_lava" : "minecraft:lava";
  if (Math.hypot(x - PIT.x, z - PIT.z) < 4 && y > 28) return "minecraft:lava";
  return "minecraft:netherrack";
};
await import("./scripts/main.js");
const Magma = await import("./scripts/magmatizm.js");
const Shape = await import("./scripts/magmatizm_shape.js");
const Totem = await import("./scripts/lava_totem.js");
const Soul = await import("./scripts/soul_of_fire.js");
const Serpent = await import("./scripts/lava_serpent.js");
const U = await import("./scripts/util.js");
const nether = world.getDimension("nether");
const over = world.getDimension("overworld");
const warded = (/** @type {any} */ e) => e.matches({ families: ["warded"] });
/** What everyone sees him do, by either way it's told. */
const doing = (/** @type {any} */ e) => shown(e, "magmatizm", (m) => m.act);
/** Which of his five shards aren't seen about him. */
const gone = (/** @type {any} */ e) => shown(e, "magmatizm", (m) => m.hidden.filter((q) => /^shard\d$/.test(q)).join(" "));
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
Serpent.CFG.spawn.chance = 0;
runTicks(1);

/** As in the game: for half a second after a blow, only what the next is harder by counts. */
function tender(e) {
  const raw = e.applyDamage.bind(e);
  let at = -99;
  let by = 0;
  e.applyDamage = (n, o) => {
    const now = system.currentTick;
    if (now - at < 10) {
      if (n <= by) return false;
      const more = n - by;
      by = n;
      return raw(more, o);
    }
    at = now;
    by = n;
    return raw(n, o);
  };
  return e;
}
const p = tender(new Player(nether, { x: SHORE + 3.5, y: 32, z: 0.5 }));
nether.entities.push(p);
sim.items = true;
const hand = p.components["minecraft:equippable"].slots;
const bag = p.components["minecraft:inventory"].container;
const hold = (it) => {
  hand.Mainhand = it;
  bag.setItem(0, it);
};
const use = () => world.afterEvents.itemUse.fire({ source: p, itemStack: hand.Mainhand });
const all = (type, dim = nether) => dim.entities.filter((o) => o.valid && o.typeId === type);
const things = (id) => all("minecraft:item").filter((o) => o.getComponent("minecraft:item").itemStack.typeId === id);
/** @type {{ tick: number, damage: number, cause: string }[]} */
const hurts = [];
world.afterEvents.entityHurt.subscribe(({ hurtEntity, damage, damageSource }) => {
  if (hurtEntity === p) hurts.push({ tick: system.currentTick, damage, cause: damageSource.cause });
});
const heal = () => {
  const hp = p.components["minecraft:health"];
  if (hp.currentValue < 20) hp.resetToMaxValue();
  p.dead = false;
  p.onFire = 0;
};
/** (Colors and line breaks aside.) */
const said = (n, what) => log.messages.slice(n).some((m) => what.test(m.replace(/§./g, "").replace(/\n/g, " ")));
const NOW = () => system.currentTick;

// ---------------------------------------------------------------- the totem
console.log("the Lava Totem");
{
  const r = pack("ZombieTitan_BP/recipes/lava_totem.json")["minecraft:recipe_shaped"];
  const n = {};
  for (const c of r.pattern.join("")) n[r.key[c].item] = (n[r.key[c].item] ?? 0) + 1;
  check(n["zt:lava_serpent_head"] === 1 && n["minecraft:netherite_ingot"] === 5 && n["zt:blackstone_patch"] === 3 && r.result.item === Totem.TOTEM,
    "it's made from a Lava Serpent Head, five Netherite Ingots and three Blackstone Patches");
}
{
  // not in the Overworld
  over.entities.push(p);
  nether.entities.splice(nether.entities.indexOf(p), 1);
  p.dimension = over;
  p.location = { x: 0.5, y: 64, z: 0.5 };
  hold(new ItemStack(Totem.TOTEM, 1));
  const n = log.messages.length;
  runTicks(12);
  use();
  runTicks(2);
  check(hand.Mainhand?.typeId === Totem.TOTEM && !all("minecraft:item", over).length && said(n, /lava ocean of the Nether/), "in the Overworld it stays in the hand, and says where it belongs");
  nether.entities.push(p);
  over.entities.splice(over.entities.indexOf(p), 1);
  p.dimension = nether;
}
{
  // on dry land
  p.location = { x: SHORE + 6.5, y: 32, z: -20.5 };
  p.rotation = { x: 0, y: -90 };
  runTicks(12);
  use();
  check(!hand.Mainhand && things(Totem.TOTEM).length === 1, "used, it's thrown");
  bag.setItem(0, undefined);
  runTicks(60);
  const o = things(Totem.TOTEM)[0];
  check(o && U.dist2D(o.location, p.location) > 3 && o.location.y >= 32 && Totem.states().waking.length === 0, `on dry ground it just lies there (${U.dist2D(o.location, p.location).toFixed(1)} blocks off)`);
  o.remove();
}
{
  // in a pond
  p.location = { x: PIT.x - 6.5, y: 32, z: PIT.z + 0.5 };
  p.rotation = { x: 10, y: -90 };
  hold(new ItemStack(Totem.TOTEM, 1));
  const n = log.messages.length;
  runTicks(20);
  use();
  bag.setItem(0, undefined);
  let back = false;
  runTicks(80, () => {
    const o = things(Totem.TOTEM)[0];
    if (said(n, /too small/)) back = o && U.len(U.sub(o.location, p.location)) < 2.2;
    return back;
  });
  check(back && Totem.states().waking.length === 0, "a pond's no ocean: it comes back to whoever threw it, and says so");
  for (const o of things(Totem.TOTEM)) o.remove();
}
{
  // too peaceful
  p.location = { x: SHORE + 2.5, y: 32, z: 0.5 };
  p.rotation = { x: 0, y: 90 };
  const was = world.getDifficulty;
  world.getDifficulty = () => Difficulty.Peaceful;
  hold(new ItemStack(Totem.TOTEM, 1));
  const n = log.messages.length;
  runTicks(20);
  use();
  bag.setItem(0, undefined);
  runTicks(80, () => said(n, /peaceful/));
  check(said(n, /peaceful/) && things(Totem.TOTEM).length === 1 && Totem.states().waking.length === 0, "in Peaceful he sleeps on");
  world.getDifficulty = was;
  for (const o of things(Totem.TOTEM)) o.remove();
}

// ---------------------------------------------------------------- he wakes
console.log("the Nether shakes");
let e;
{
  p.gameMode = GameMode.Creative;
  hold(new ItemStack(Totem.TOTEM, 1));
  runTicks(20);
  use();
  check(hand.Mainhand?.typeId === Totem.TOTEM, "(in Creative it isn't used up)");
  p.gameMode = GameMode.Survival;
  hold(undefined);
  runTicks(80, () => Totem.states().waking.length > 0);
  const w = Totem.states().waking[0];
  check(!!w && !things(Totem.TOTEM).length, "in the ocean it sinks");
  check(w && w.at.y === 32 && w.at.x < SHORE - 3 && U.dist2D(w.at, w.sunk) <= Totem.CFG.ocean.within + 1, `he's to come up in the open, near it (${w?.at.x.toFixed(0)}, ${w?.at.z.toFixed(0)}: ${U.dist2D(w.at, p.location).toFixed(0)} blocks from the player)`);
  const c0 = log.commands.length;
  const a0 = log.particleAt.length;
  const t0 = NOW();
  runTicks(200, () => all(Magma.TYPE).length > 0);
  const rubble = log.particleAt.slice(a0).filter((o) => o.id === "zt:nether_rubble").map((o) => o.vars["variable.dir"] ?? o.vars.dir);
  const from = { ceiling: 0, ground: 0, walls: 0 };
  for (const d of rubble) from[d.y < -0.5 ? "ceiling" : d.y > 0.5 ? "ground" : "walls"]++;
  const quakes = log.commands.slice(c0).filter((c) => /camerashake/.test(c)).map((c) => Number(/@s ([\d.]+)/.exec(c)[1]));
  trace(JSON.stringify(from), quakes.length, quakes[0], quakes[quakes.length - 1]);
  check(from.ceiling > 4 && from.ground > 4 && from.walls > 2, `bits come off the ceiling (${from.ceiling}), the walls (${from.walls}) and the ground (${from.ground})`);
  check(quakes.length > 15 && quakes[quakes.length - 1] > quakes[0] * 2, `and it shakes harder and harder (${quakes[0]} to ${quakes[quakes.length - 1]})`);
  check(NOW() - t0 > 80 && NOW() - t0 < 140, `for ${((NOW() - t0) / 20).toFixed(1)} seconds`);
  e = all(Magma.TYPE)[0];
  const s = Magma.states().get(e.id);
  runTicks(1);
  check(e.location.y < 26 && doing(e) === "rise" && warded(e), "then he's there, deep under the lava, and is seen to rise");
  e.applyDamage(50, { cause: "entityAttack", damagingEntity: p });
  check(e.damageTaken === 0, "nothing hurts him yet");
  const hp = e.getComponent("minecraft:health");
  check(hp.currentValue === 750, "750 health");
  let last = e.location.y;
  let back = 0;
  const n = log.messages.length;
  let up = 0;
  const looks = [];
  runTicks(300, () => {
    if (looks.at(-1) !== doing(e)) looks.push(doing(e));
    if (e.location.y < last - 1e-6) back++;
    last = e.location.y;
    if (!up && e.location.y >= 33.5) up = s.t;
    return s.act !== "rise";
  });
  check(back === 0 && e.location.y > 33.4 && e.location.y < 34, `he rises out of it (his point at ${e.location.y.toFixed(2)}, the lava at 32)`);
  check(said(n, /\[title\].*Magmatizm/) && !warded(e) && s.act === "" && looks.filter((a) => a !== "float").join() === "rise" && doing(e) === "float", `roars, says who he is, and it begins (seen: ${looks.join(", ")})`);
}
const s = Magma.states().get(e.id);
const hpOf = () => e.getComponent("minecraft:health");
{
  // a second one
  hold(new ItemStack(Totem.TOTEM, 1));
  const n = log.messages.length;
  s.rest = 9999;
  runTicks(20);
  use();
  bag.setItem(0, undefined);
  runTicks(80, () => said(n, /awake already/));
  check(said(n, /awake already/) && Totem.states().waking.length === 0 && things(Totem.TOTEM).length === 1, "a second totem can't call another while he's about");
  for (const o of things(Totem.TOTEM)) o.remove();
}

// ---------------------------------------------------------------- his attacks, one by one
/** Has him do one thing from where he was put, while the player does as told. */
function act(name, move, each) {
  e.location = { ...post };
  s.vel = { x: 0, y: 0, z: 0 };
  s.spot = { ...post };
  s.moveAt = NOW() + 9999;
  move?.(0);
  s.yaw = U.yawTo(post, p.location);
  const anim = { bullets: 1, impale: 2, beam: 3, summon: 4 }[name];
  s.foe = p;
  s.sees = true;
  s.act = name;
  s.t = 0;
  s.salvo = new Map();
  s.props["zt:anim"] = anim;
  U.signal(e, "zt:anim", "zt:act", anim);
  hurts.length = 0;
  const from = NOW();
  const out = { damage: 0, hits: 0, ticks: 0, seen: new Set(), most: 0 };
  runTicks(400, () => {
    heal();
    move?.(NOW() - from);
    each?.(out);
    for (const o of nether.entities) if (o.typeId.startsWith("zt:") && o.valid) out.seen.add(o.typeId + "|" + o.id);
    return s.act !== name;
  });
  // (what's in the air still lands)
  runTicks(14, () => {
    heal();
    move?.(NOW() - from);
  });
  out.ticks = NOW() - from - 14;
  for (const h of hurts) out.damage += h.damage;
  out.hits = hurts.length;
  out.count = (type) => [...out.seen].filter((k) => k.startsWith(type + "|")).length;
  s.rest = 9999;
  return out;
}
let post = { x: 0, y: 0, z: 0 };
/** Puts him somewhere, facing the player, at rest. */
function at(x, y, z) {
  post = { x, y, z };
  e.location = { x, y, z };
  s.vel = { x: 0, y: 0, z: 0 };
  s.spot = { x, y, z };
  s.moveAt = NOW() + 9999;
  s.rest = 9999;
  s.yaw = U.yawTo(e.location, p.location);
  runTicks(30, () => {
    s.moveAt = NOW() + 9999;
  });
}
const still = { x: SHORE + 3.5, y: 32, z: 0.5 };
/** Runs up and down the shore, as fast as people run. */
const run = (t) => {
  const k = (t * 0.28) % 48;
  p.location = { x: SHORE + 3.5, y: 32, z: -12 + (k < 24 ? k : 48 - k) };
};
console.log("Laser Bullets");
{
  p.location = { ...still };
  at(SHORE - 7, 33.6, 0.5);
  let r = act("bullets");
  trace(JSON.stringify(hurts));
  check(r.count("zt:laser_bullet") === 9, "three bursts of three purple bolts");
  const bursts = new Set(hurts.map((h) => Math.floor((h.tick - hurts[0].tick) / 16)));
  check(r.damage === 9 * Magma.CFG.laser.damage && bursts.size === 3, `every one of them's felt by somebody who only stands there (${r.damage} in ${bursts.size} bursts)`);
  hand.Offhand = new ItemStack("minecraft:shield", 1);
  p.isSneaking = true;
  p.rotation = { x: 0, y: U.yawTo(p.location, e.location) };
  r = act("bullets");
  check(r.damage === 0, "a raised shield stops them");
  p.isSneaking = false;
  hand.Offhand = undefined;
  let hit = 0;
  for (let k = 0; k < 4; k++) hit += act("bullets", run).damage;
  p.location = { ...still };
  check(hit < 4 * 45 * 0.6, `running helps (${hit} in four times, where standing still's ${4 * 45})`);
  p.gameMode = GameMode.Creative;
  r = act("bullets");
  check(r.damage === 0, "and nobody's hurt in Creative");
  p.gameMode = GameMode.Survival;
}
console.log("Shard Impale");
{
  p.location = { ...still };
  at(SHORE - 7, 33.6, 0.5);
  let most = 0;
  let bare = "";
  let stuck = 0;
  let shook = 0;
  const points = [];
  let r = act("impale", undefined, () => {
    most = Math.max(most, e.getProperty("zt:shards"));
    if (gone(e).length > bare.length) bare = gone(e);
    stuck = Math.max(stuck, s.shards.filter((f) => f.stage === "stuck").length);
    for (const f of s.shards) if (f.stage === "stuck" && f.e.getProperty("zt:shake")) shook++;
    for (const f of s.shards) if (f.t === 1 && f.stage === "stuck") points.push(U.add(f.pos, U.scale(f.dir, Shape.SHARD_TIP)));
  });
  trace(JSON.stringify(hurts), r.ticks, most, stuck, points.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}`).join(" "));
  check(r.count("zt:magma_shard") === 5 && most === 31 && bare === "shard0 shard1 shard2 shard3 shard4", `all five of his shards fly at them, and aren't about him then (${bare})`);
  check(points.length === 5 && stuck >= 2 && shook > 10 && points.every((q) => blockId(nether, Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)) === "minecraft:netherrack"), "stick in what's behind them, and shake loose");
  check(r.hits >= 2 && r.damage >= 20, `hurting somebody who only stands there (${r.damage})`);
  check(e.getProperty("zt:shards") === 0 && gone(e) === "" && !all("zt:magma_shard").length && !s.shards.length, `and every one's back in its place after ${(r.ticks / 20).toFixed(1)} seconds`);
  let hit = 0;
  for (let k = 0; k < 3; k++) hit += act("impale", run).damage;
  check(hit < 3 * r.damage * 0.75, `running helps (${hit} in three times)`);
  p.location = { ...still };
  // hitting one while it's stuck
  const hp0 = hpOf().currentValue;
  let struck = 0;
  r = act("impale", undefined, () => {
    const f = s.shards.find((o) => o.stage === "stuck" && o.t > 4);
    if (f && !struck) {
      struck = NOW();
      world.afterEvents.entityHitEntity.fire({ damagingEntity: p, hitEntity: f.e });
      check(f.stage === "home", "a blow to one that's stuck knocks it loose at once");
    }
  });
  check(struck && hp0 - hpOf().currentValue === Magma.CFG.shard.reel, `and he feels it (${hp0 - hpOf().currentValue})`);
  // one that's flying
  const hp1 = hpOf().currentValue;
  let flew = 0;
  act("impale", undefined, () => {
    const f = s.shards.find((o) => o.stage === "fly");
    if (f && !flew++) world.afterEvents.entityHitEntity.fire({ damagingEntity: p, hitEntity: f.e });
  });
  check(flew && hpOf().currentValue === hp1, "(not while it's flying)");
}
console.log("Reflecting Beam");
{
  p.location = { ...still };
  at(SHORE - 7, 33.6, 0.5);
  const n = log.sounds.length;
  let first = 0;
  let ray = 0;
  let where = 0;
  let turn = 0;
  let yaw = s.yaw;
  const r = act("beam", undefined, () => {
    turn = Math.max(turn, Math.abs(U.wrapDeg(s.yaw - yaw)));
    yaw = s.yaw;
    const b = all("zt:light_beam")[0];
    if (!b) return;
    ray++;
    first ||= s.t;
    where = Math.max(where, U.len(U.sub(b.location, Magma.place(s, Shape.DOT))));
  });
  const pings = log.sounds.slice(n).filter((q) => q === "zt.magma.ping").length;
  trace(JSON.stringify(hurts), "beam", first, ray, where.toFixed(2), "turn", turn.toFixed(1));
  check(pings === Shape.BEAM.bounces.length && pings > 20, `the light goes from shard to shard, ${pings} times`);
  const gaps = Shape.BEAM.bounces.slice(1).map((b, i) => b[0] - Shape.BEAM.bounces[i][0]);
  check(gaps[0] >= 7 && gaps[gaps.length - 1] === 1 && gaps.every((g, i) => !i || g <= gaps[i - 1]), `faster and faster (from ${gaps[0]} ticks a time to one)`);
  check(first >= Shape.BEAM.fire && ray >= 75, `then the beam's there for ${(ray / 20).toFixed(1)} seconds`);
  check(where < 0.6, "out of the point where the light meets");
  check(r.damage >= 12 && hurts.every((h) => h.tick), `it burns somebody who only stands there (${r.damage})`);
  check(!all("zt:light_beam").length, "and is gone again");
  let hit = 0;
  // (one way, all the while)
  for (let k = 0; k < 2; k++) hit += act("beam", (t) => {
    p.location = { x: SHORE + 3.5, y: 32, z: -14 + 0.28 * Math.max(0, t - 95) };
  }).damage;
  check(hit <= 8, `running from it keeps them out of it (${hit} in two times)`);
  // behind a wall
  p.location = { ...still };
  for (let z = -8; z <= 8; z++) for (let y = 32; y <= 42; y++) setBlock(nether, SHORE + 1, y, z, "minecraft:netherrack");
  check(act("beam").damage === 0, "and it doesn't go through walls");
  for (let z = -8; z <= 8; z++) for (let y = 32; y <= 42; y++) setBlock(nether, SHORE + 1, y, z, "minecraft:air");
}
console.log("Summon Minions");
{
  p.location = { x: SHORE + 12.5, y: 32, z: 0.5 };
  at(SHORE - 1, 33.6, 0.5);
  act("summon");
  let m = all(Magma.MINI);
  check(m.length === 3 && m.every((o) => blockId(nether, Math.floor(o.location.x), Math.floor(o.location.y) - 1, Math.floor(o.location.z)) === "minecraft:netherrack"), "three Mini Shards, out of the ground");
  check(m.every((o) => U.dist2D(o.location, p.location) <= Magma.CFG.minis.far + 1 && U.dist2D(o.location, p.location) >= 2), "about the player");
  act("summon");
  act("summon");
  m = all(Magma.MINI);
  check(m.length === Magma.CFG.minis.cap, `never more than ${Magma.CFG.minis.cap}`);
  const c = pack("ZombieTitan_BP/entities/mini_shard.json")["minecraft:entity"].components;
  check(c["minecraft:attack"].damage >= 3 && !!c["minecraft:behavior.melee_box_attack"] && !!c["minecraft:behavior.nearest_attackable_target"], "they go for people, and hit them");
  m[0].applyDamage(5, { cause: "entityAttack", damagingEntity: m[1] });
  m[0].applyDamage(5, { cause: "lava" });
  check(m[0].damageTaken === 0, "not each other; and lava does nothing to them");
  for (const o of m) o.remove();
  // over the open sea there's only the lava to come out of
  p.location = { x: -60.5, y: 34, z: 0.5 };
  at(-70, 33.6, 0.5);
  act("summon");
  m = all(Magma.MINI);
  check(m.length === 3 && m.every((o) => o.location.y === 32), "far out on the ocean they come up out of the lava");
  for (const o of m) o.remove();
}

// ---------------------------------------------------------------- a fight
console.log("a fight");
/** Lets him do as he likes for so long. */
function fight(ticks, move) {
  const out = { seen: {}, acts: {}, rests: [], fastest: 0, turned: 0, low: 99, buried: 0, near: [], damage: 0, blind: 0 };
  s.rest = 10;
  s.moveAt = 0;
  let was = s.act;
  let ended = 0;
  let from = { ...e.location };
  let yaw = s.yaw;
  hurts.length = 0;
  const t0 = NOW();
  runTicks(ticks, () => {
    heal();
    move?.(NOW() - t0);
    if (!e.valid) return true;
    if (s.act !== was) {
      if (s.act) {
        out.acts[s.act] = (out.acts[s.act] ?? 0) + 1;
        if (!(out.seen[s.act] ??= []).includes(doing(e))) out.seen[s.act].push(doing(e));
        if (ended) out.rests.push(NOW() - ended);
      } else ended = NOW();
      was = s.act;
    }
    const l = e.location;
    out.fastest = Math.max(out.fastest, U.len(U.sub(l, from)));
    from = { ...l };
    out.turned = Math.max(out.turned, Math.abs(U.wrapDeg(s.yaw - yaw)));
    yaw = s.yaw;
    out.low = Math.min(out.low, l.y);
    if (blockId(nether, Math.floor(l.x), Math.floor(l.y + 3), Math.floor(l.z)) !== "minecraft:air") out.buried++;
    out.near.push(U.dist2D(l, p.location));
    return undefined;
  });
  for (const h of hurts) out.damage += h.damage;
  out.near.sort((a, b) => a - b);
  return out;
}
p.location = { ...still };
at(SHORE - 9, 33.6, 0.5);
hpOf().setCurrentValue(750);
s.roared = false;
const hale = fight(5000, run);
trace(JSON.stringify(hale.acts), hale.fastest.toFixed(2), hale.turned.toFixed(1), hale.low.toFixed(2), hale.buried, hale.near[0].toFixed(1), hale.near[hale.near.length >> 1].toFixed(1), hale.near[hale.near.length - 1].toFixed(1), hale.damage);
{
  const { acts } = hale;
  check(acts.bullets >= 5 && acts.impale >= 4 && acts.beam >= 3 && acts.summon >= 1, `he does all four of what he does (${Object.entries(acts).map(([k, v]) => `${k} ${v}`).join(", ")}, in four minutes)`);
  check(Object.keys(acts).every((a) => hale.seen[a].join() === a), `and each time he's seen to, by his property alone and by his variant alone (${JSON.stringify(hale.seen)})`);
  check(!acts.roar, "(hale, he doesn't roar)");
  check(hale.low >= 32.4 && hale.buried === 0, `he floats, over the lava and over the ground (never under ${hale.low.toFixed(1)})`);
  check(hale.fastest <= 0.5 && hale.turned <= Magma.CFG.turn + 0.01, `smoothly (at most ${hale.fastest.toFixed(2)} blocks and ${hale.turned.toFixed(1)} degrees a tick)`);
  check(hale.near[hale.near.length >> 1] < 18, `never far off (half the time within ${hale.near[hale.near.length >> 1].toFixed(0)} blocks)`);
}
for (const o of all(Magma.MINI)) o.remove();
{
  // half of him gone
  const n = log.messages.length;
  e.applyDamage(hpOf().currentValue - 370, { cause: "entityAttack", damagingEntity: p });
  const r = fight(1200, run);
  check(r.acts.roar === 1 && r.seen.roar.join() === "roar" && said(n, /cracks burn/), "half his health gone, he roars, once");
  hpOf().setCurrentValue(60);
  const f = fight(5000, (t) => {
    run(t);
    hpOf().setCurrentValue(60);
  });
  const rest = (o) => o.rests.reduce((a, b) => a + b, 0) / o.rests.length;
  trace(JSON.stringify(f.acts), rest(hale).toFixed(0), rest(f).toFixed(0), f.damage, hale.damage);
  check(rest(f) < rest(hale) * 0.6, `and leaves less and less time between (${(rest(hale) / 20).toFixed(1)} seconds, and at the end ${(rest(f) / 20).toFixed(1)})`);
}
{
  // they run off inland, and further than he'll follow
  for (const o of all(Magma.MINI)) o.remove();
  p.location = { x: SHORE + 20.5, y: 32, z: 34.5 };
  fight(700);
  check(U.dist2D(e.location, p.location) < 22, `he comes after somebody who runs off (${U.dist2D(e.location, p.location).toFixed(0)} blocks away)`);
  p.location = { x: SHORE + 12.5, y: 32, z: 400.5 };
  const f = fight(900);
  check(U.dist2D(e.location, s.home) <= Magma.CFG.leash + 2 && !f.acts.bullets && !f.acts.beam, `but not further than ${Magma.CFG.leash} blocks from where he rose`);
}

// ---------------------------------------------------------------- the world's loaded again
{
  p.location = { ...still };
  const stray = nether.spawnEntity("zt:magma_shard", { x: 45, y: 33, z: 3 });
  Magma.states().clear();
  runTicks(45);
  check(Magma.states().has(e.id) && !stray.valid && e.getProperty("zt:shards") === 0, "loaded again with the world he goes on, and what he'd lost is cleared away");
}

// ---------------------------------------------------------------- his end
console.log("his end");
{
  const q = Magma.states().get(e.id);
  p.location = { ...still };
  e.location = { x: SHORE - 8, y: 33.6, z: 0.5 };
  q.home = { ...e.location };
  q.foe = p;
  q.sees = true;
  q.act = "summon";
  q.t = 0;
  runTicks(60, () => q.act !== "summon");
  q.act = "impale";
  q.t = 0;
  runTicks(36);
  const away = q.shards.length;
  for (const o of all("minecraft:item")) o.remove();
  const xp = p.xp;
  const n = log.messages.length;
  const minis = all(Magma.MINI).length;
  e.applyDamage(2000, { cause: "entityAttack", damagingEntity: p });
  runTicks(1);
  check(away > 0 && !all("zt:magma_shard").length && all(Magma.CORPSE).length === 1 && !all(Magma.TYPE).length, "killed with his shards away, they go with him");
  let soon = 0;
  let from = NOW();
  runTicks(200, () => {
    if (!soon && things(Magma.PRIZE).length) soon = NOW() - from;
    return !all(Magma.CORPSE).length;
  });
  const d = Object.fromEntries(all("minecraft:item").map((o) => [o.getComponent("minecraft:item").itemStack.typeId, o.getComponent("minecraft:item").itemStack.amount]));
  trace(JSON.stringify(d), "after", soon, "minis", minis);
  check(minis > 0 && !all(Magma.MINI).length && !all(Magma.CORPSE).length, "he goes to pieces, and his small ones with him");
  check(d[Magma.PRIZE] === 1 && soon >= Shape.DEATH.burst - 2 && soon < Shape.DEATH.gone, `and bursts, leaving the Soul of Fire (${(soon / 20).toFixed(1)} seconds after)`);
  check(d["zt:osmatron_trial_key"] === 1, "and an Osmatron Trial Key");
  check(d["minecraft:netherite_ingot"] >= 1 && d["zt:magma_goop"] >= 4 && d["zt:blackstone_patch"] >= 2, "with netherite, Magma Goop and Blackstone Patches");
  check(all("minecraft:item").every((o) => U.dist2D(o.location, p.location) < 3), "beside whoever felled him, not in the lava");
  check(p.xp - xp >= 700 && said(n, /goes to pieces.*Steve/), "with much experience, and everybody's told");
  check(!Magma.states().size && !all("zt:light_beam").length && !all("zt:laser_bullet").length, "nothing of his is left about");
}
{
  // a spawn egg, anywhere
  const g = nether.spawnEntity(Magma.TYPE, { x: SHORE + 14, y: 32, z: -30 });
  runTicks(3);
  check(doing(g) === "rise" && warded(g), "a spawn egg calls him up wherever it's used");
  runTicks(140);
  check(g.location.y > 32.5 && g.location.y < 36 && !warded(g), `there he comes up out of the ground (his point at ${g.location.y.toFixed(1)})`);
  g.remove();
  runTicks(2);
  check(!Magma.states().size && !all("zt:magma_shard").length, "taken away, he's forgotten");
}

// ---------------------------------------------------------------- the Soul of Fire
console.log("the Soul of Fire");
{
  for (const o of [...all("minecraft:item"), ...all(Magma.MINI)]) o.remove();
  p.location = { ...still };
  p.rotation = { x: 0, y: -90 };
  p.isSneaking = false;
  const n = log.messages.length;
  hold(new ItemStack(Soul.ITEM, 1));
  runTicks(25);
  check(said(n, /Soul of Fire.*Laser Bullets/s) && hand.Mainhand.getLore().length >= 3, "taken in the hand, it says what it does");
  const foe = tender(nether.spawnEntity("zt:dread_knight", { x: SHORE + 13.5, y: 32, z: 0.5 }));
  const well = () => foe.getComponent("minecraft:health").resetToMaxValue();
  const friend = nether.spawnEntity("minecraft:villager_v2", { x: SHORE + 8.5, y: 32, z: 0.5 });
  const seen = new Set();
  use();
  runTicks(60, () => {
    well();
    foe.location = { x: SHORE + 13.5, y: 32, z: 0.5 };
    friend.location = { x: SHORE + 8.5, y: 32, z: 0.5 };
    for (const o of all("zt:laser_bullet")) seen.add(o.id);
  });
  check(seen.size === 9 && foe.damageTaken === 9 * Soul.CFG.laserDamage, `Laser Bullets: nine bolts, ${foe.damageTaken} damage between them`);
  check(friend.damageTaken === 0, "past a villager who's in the way");
  // the other one
  p.isSneaking = true;
  runTicks(2);
  p.isSneaking = false;
  runTicks(1);
  check(Soul.state(p).mode === 1 && said(n, /Beam of Light/), "crouching switches to the Beam of Light");
  foe.damageTaken = 0;
  const lit = [];
  let there = 0;
  const setOnFire = foe.setOnFire?.bind(foe);
  foe.setOnFire = (sec, fx) => {
    lit.push(sec);
    return setOnFire?.(sec, fx);
  };
  use();
  runTicks(100, () => {
    well();
    foe.location = { x: SHORE + 13.5, y: 32, z: 0.5 };
    if (all("zt:light_beam").length) there++;
  });
  check(there >= Soul.CFG.beamTicks - 2 && there <= Soul.CFG.beamTicks + 1 && !all("zt:light_beam").length, `it lasts ${(there / 20).toFixed(1)} seconds`);
  check(foe.damageTaken >= 7 * Soul.CFG.beamDamage && lit.length > 0, `and burns what the player looks at (${foe.damageTaken})`);
  check(friend.damageTaken === 0, "but not the villager");
  const m = log.messages.length;
  use();
  check(!all("zt:light_beam").length && said(m, /recharging/), "then it has to rest");
  // put away in the middle of it
  Soul.state(p).ready = [0, 0];
  runTicks(6);
  use();
  runTicks(10);
  const on = all("zt:light_beam").length;
  hold(undefined);
  runTicks(2);
  check(on === 1 && !all("zt:light_beam").length, "put away, the beam stops");
  foe.remove();
  friend.remove();
}
{
  // at home in fire
  const deep = { x: 20.5, y: 30, z: 340.5 };
  p.effects = [];
  p.removeEffect?.("fire_resistance");
  p.location = { ...deep };
  hurts.length = 0;
  runTicks(100, heal);
  const without = hurts.length;
  p.location = { ...still };
  runTicks(20, heal);
  bag.setItem(5, new ItemStack(Soul.ITEM, 1));
  runTicks(20);
  p.location = { ...deep };
  hurts.length = 0;
  runTicks(100);
  check(without >= 5 && hurts.length === 0, `on the hotbar, it keeps even soul lava from hurting (without it: ${without} times in five seconds)`);
  check(!!p.effectInfo?.fire_resistance, "and lava and fire");
  bag.setItem(5, undefined);
  bag.setItem(20, new ItemStack(Soul.ITEM, 1));
  runTicks(20);
  hurts.length = 0;
  runTicks(60, heal);
  check(hurts.length > 0, "(deep in the pack, it doesn't)");
  bag.setItem(20, undefined);
  hand.Offhand = new ItemStack(Soul.ITEM, 1);
  runTicks(20);
  hurts.length = 0;
  runTicks(60);
  check(hurts.length === 0, "and in the other hand it does");
  hand.Offhand = undefined;
}

check(warnings.length === 0, "no warnings" + (warnings.length ? ": " + warnings.slice(0, 3).join(" | ") : ""));
console.log(failures === 0 ? "ALL MAGMATIZM CHECKS PASSED" : failures + " FAILURES");
process.exit(failures === 0 ? 0 : 1);
