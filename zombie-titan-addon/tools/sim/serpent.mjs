// The Lava Serpent: it keeps to its lava, sees a player on the shore, hisses, breathes fire and whips
// its tail, what each of those hits and doesn't, and whether everyone sees it do so; stone out of lava, and
// itself again back in it; what it leaves, and where; the Soul Lava Serpent; where they come from, and where not.
//   node tools/sim/run.mjs serpent          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GameMode, ItemStack, Player, blockId, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";
import { shown } from "./screen.mjs";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
// a sea of lava, 31 deep, with a shore to its east, an island in it, a pond ashore, and further along one of soul lava
const SHORE = 40;
const inSea = (x, z) => x < SHORE && !(Math.hypot(x + 20, z - 60) < 9);
sim.terrain = (dimId, x, y, z) => {
  if (dimId !== "minecraft:nether") return y < 64 ? "minecraft:stone" : "minecraft:air";
  if (y < 1 || y > 120) return "minecraft:bedrock";
  if (y > 31) return "minecraft:air";
  if (inSea(x, z)) return z > 300 && z < 420 && y > 24 ? "zt:soul_lava" : "minecraft:lava";
  if (Math.hypot(x - 80, z) < 3.5 && y === 31) return "minecraft:lava";
  return "minecraft:netherrack";
};
await import("./scripts/main.js");
const Serpent = await import("./scripts/lava_serpent.js");
const U = await import("./scripts/util.js");
const Nether = await import("./scripts/nether_gen.js");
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
const trace = (...a) => process.env.ZT_TRACE && console.log("    ..", ...a);
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
const often = Serpent.CFG.spawn.chance;
Serpent.CFG.spawn.chance = 0;
runTicks(1);

const p = new Player(nether, { x: SHORE + 2.5, y: 32, z: 0.5 });
nether.entities.push(p);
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
/** Watches one for so long, with the player moving as told: what it did, and whether it kept to its lava. */
function hunt(e, ticks, move) {
  const out = { seen: {}, acts: {}, first: undefined, hits: 0, breath: 0, whip: 0, dry: 0, deepest: 99, highest: 0, turns: 0, near: 99 };
  let was = "";
  let yaw = e.rotation.y;
  const from = system.currentTick;
  hurts.length = 0;
  runTicks(ticks, () => {
    heal();
    move?.(system.currentTick - from);
    if (!e.valid) return true;
    const s = Serpent.states().get(e.id);
    const l = e.location;
    if (s.act !== was) {
      if (s.act) {
        out.acts[s.act] = (out.acts[s.act] ?? 0) + 1;
        out.first ??= system.currentTick - from;
        const looks = shown(e, "lava_serpent", (m) => m.act);
        if (!(out.seen[s.act] ??= []).includes(looks)) out.seen[s.act].push(looks);
        trace(system.currentTick - from, s.act, "at", l.x.toFixed(1), l.z.toFixed(1), "from them", U.dist2D(l, p.location).toFixed(1));
      }
      was = s.act;
    }
    if (!/lava/.test(blockId(nether, Math.floor(l.x), Math.floor(l.y + 0.3), Math.floor(l.z)))) out.dry++;
    out.deepest = Math.min(out.deepest, l.y);
    out.highest = Math.max(out.highest, l.y);
    out.turns = Math.max(out.turns, Math.abs(U.wrapDeg(e.rotation.y - yaw)));
    yaw = e.rotation.y;
    out.near = Math.min(out.near, U.dist2D(l, p.location));
    return undefined;
  });
  for (const h of hurts) {
    if (h.cause === "fire") out.breath += h.damage;
    else if (h.cause === "entityAttack") out.whip += h.damage;
    out.hits++;
  }
  return out;
}

/** Whether everyone saw what it did, each time (it turns its back before it lashes out, and that's just swimming). */
const showing = ({ seen }) => ["hiss", "breath", "whip"].every((a) => seen[a]?.join() === a) && Object.keys(seen).every((a) => ["hiss", "breath", "whip"].includes(a) || seen[a].join() === "swim");

// ---------------------------------------------------------------- hunting
console.log("the Lava Serpent");
const e = nether.spawnEntity(Serpent.TYPE, { x: 8, y: 28, z: 10 });
world.afterEvents.entitySpawn.fire({ entity: e, cause: "Spawned" });
check(e.getComponent("minecraft:health").currentValue === 50, "50 health");
p.gameMode = GameMode.Creative;
{
  // (one that comes up beside somebody in Creative says that it'll leave them be; once)
  const said = () => log.messages.filter((m) => /while you're in Creative/.test(typeof m === "string" ? m : "")).length;
  const eggs = [0, 1].map((i) => nether.spawnEntity(Serpent.TYPE, { x: 34, y: 30, z: 4 + i }));
  runTicks(2);
  check(said() === 1, "beside somebody in Creative, they're told that it only attacks in Survival (once)");
  for (const o of eggs) o.remove();
  const r = hunt(e, 600);
  check(!r.first && r.dry === 0 && e.location.x < SHORE && r.near > 4, `with nobody to hunt it swims about in its lava (${e.location.x.toFixed(0)}, ${e.location.z.toFixed(0)}, between y ${r.deepest.toFixed(1)} and ${r.highest.toFixed(1)})`);
}
p.gameMode = GameMode.Survival;
e.location = { x: 14, y: 30, z: 0 };
{
  const sounds = log.particles.length;
  const r = hunt(e, 2400);
  trace(JSON.stringify(r));
  check(r.acts.hiss >= 1 && r.first < 60, `it sees a player on the shore, and hisses first (after ${r.first} ticks)`);
  check(r.acts.breath >= 5 && r.acts.whip >= 5, `it does both of what it does: ${r.acts.breath} breaths of fire and ${r.acts.whip} lashes of its tail in two minutes`);
  check(showing(r) && shown(e, "lava_serpent", (m) => m.texture) === "default", `and it's to be seen each time, by its property alone and by its variant alone (${JSON.stringify(r.seen)})`);
  check(r.breath > 60 && r.whip >= 24, `both of them hit somebody who only stands there (${r.breath} of fire, ${r.whip} of its tail)`);
  check(r.dry === 0 && r.turns < 9, `all from its lava: it never leaves it, and never turns faster than ${r.turns.toFixed(1)} degrees a tick`);
  check(log.particles.slice(sounds).includes("zt:serpent_fire") && log.particles.slice(sounds).includes("zt:lava_surge"), "its breath is to be seen, and the lava it throws up");
}
{
  // somebody who keeps moving along the shore, and in and out
  const z0 = p.location.z;
  const r = hunt(e, 2400, (t) => {
    p.location = { x: SHORE + 4 + 3 * Math.sin(t / 23), y: 32, z: z0 + 14 * Math.sin(t / 37) };
  });
  trace(JSON.stringify(r));
  check(r.acts.breath + r.acts.whip >= 8, `somebody running about it goes for as well (${r.acts.breath ?? 0} and ${r.acts.whip ?? 0})`);
  check(r.breath + r.whip < 200, `but keeping moving saves them most of it (${r.breath} of fire, ${r.whip} of its tail)`);
}
{
  // out of its reach
  p.location = { x: SHORE + 24, y: 32, z: 0.5 };
  runTicks(300);
  const r = hunt(e, 800);
  trace(JSON.stringify(r), JSON.stringify(e.location));
  check(r.hits === 0 && !r.acts.breath && !r.acts.whip && r.dry === 0, "well away from the shore nobody's in reach of it");
}
// a wall between them
p.location = { x: SHORE + 2.5, y: 32, z: 0.5 };
for (let z = -12; z <= 12; z++) for (let y = 32; y <= 44; y++) setBlock(nether, SHORE, y, z, "minecraft:netherrack");
{
  e.location = { x: 24, y: 30, z: 0 };
  Serpent.states().get(e.id).foe = undefined;
  Serpent.states().get(e.id).act = "";
  const r = hunt(e, 900);
  trace(JSON.stringify(r));
  check(r.breath === 0, "its fire doesn't go through a wall");
}
for (let z = -12; z <= 12; z++) for (let y = 32; y <= 44; y++) setBlock(nether, SHORE, y, z, "minecraft:air");

// ---------------------------------------------------------------- its fire and its tail, one by one
{
  const s = Serpent.states().get(e.id);
  const quiet = () => {
    s.act = "";
    s.rest = 9999;
    s.foe = undefined;
    s.dive = 0;
  };
  // Fire Resistance
  p.location = { x: SHORE + 2.5, y: 32, z: 0.5 };
  e.location = { x: 32, y: 30.6, z: 0.5 };
  p.addEffect("fire_resistance", 99999);
  quiet();
  s.rest = 0;
  s.plan = "breath";
  s.planned = s.met = system.currentTick;
  s.yaw = -90;
  let r = hunt(e, 100);
  check(r.acts.breath === 1 && r.breath === 0, "Fire Resistance keeps its fire out");
  p.removeEffect("fire_resistance");
  // under a roof the tail can't come down
  const lash = (y, roof) => {
    quiet();
    p.location = { x: SHORE + 2.5, y, z: 0.5 };
    e.location = { x: SHORE - 9, y: 30.6, z: 0.5 };
    if (roof) for (let x = SHORE; x < SHORE + 6; x++) for (let z = -2; z <= 3; z++) setBlock(nether, x, y + 3, z, "minecraft:netherrack");
    s.rest = 0;
    s.plan = "whip";
    s.planned = s.met = system.currentTick;
    s.foe = p;
    s.sees = true;
    s.yaw = 90;
    const q = hunt(e, 80);
    if (roof) for (let x = SHORE; x < SHORE + 6; x++) for (let z = -2; z <= 3; z++) setBlock(nether, x, y + 3, z, "minecraft:air");
    return q;
  };
  r = lash(32, false);
  check(r.acts.whip === 1 && r.whip === 8 && p.knockbacks.length > 0, "the lash of its tail does 8, and throws them");
  for (let x = SHORE; x < SHORE + 6; x++) for (let z = -2; z <= 3; z++) for (let y = 32; y < 35; y++) setBlock(nether, x, y, z, "minecraft:netherrack");
  r = lash(35, false);
  check(r.acts.whip === 1 && r.whip === 8, "somebody three blocks up it reaches as well");
  for (let x = SHORE; x < SHORE + 6; x++) for (let z = -2; z <= 3; z++) for (let y = 32; y < 35; y++) setBlock(nether, x, y, z, "minecraft:air");
  r = lash(32, true);
  check(r.acts.whip === 1 && r.whip === 0, "a roof over their head takes the blow");
  quiet();
}

// ---------------------------------------------------------------- what's after it, and what it's after
{
  const s = Serpent.states().get(e.id);
  p.location = { x: 200, y: 32, z: 0 };
  const pig = nether.spawnEntity("minecraft:piglin", { x: SHORE + 2.5, y: 32, z: 6.5 });
  e.location = { x: 28, y: 30.6, z: 4 };
  s.act = "";
  s.rest = 0;
  s.foe = undefined;
  runTicks(200);
  check(pig.damageTaken === 0, "it leaves piglins be");
  e.applyDamage(3, { cause: "projectile", damagingEntity: pig });
  runTicks(500, () => !pig.valid);
  check(pig.damageTaken >= 8, `till one hurts it: then it pays it back (${pig.damageTaken})`);
  const fam = pack("ZombieTitan_BP/entities/lava_serpent.json")["minecraft:entity"].components["minecraft:type_family"].family;
  check(fam.includes("wither") && fam.includes("monster"), "it's of the family that piglins and piglin brutes go for of their own accord");
  if (pig.valid) pig.remove();
}

// ---------------------------------------------------------------- stone
{
  console.log("out of its lava");
  const pick = new ItemStack("minecraft:iron_pickaxe", 1);
  const sword = new ItemStack("minecraft:diamond_sword", 1);
  p.location = { x: 65, y: 32, z: 0.5 };
  const g = nether.spawnEntity(Serpent.TYPE, { x: 60, y: 32, z: 0.5 });
  world.afterEvents.entitySpawn.fire({ entity: g, cause: "Spawned" });
  const looks = () => shown(g, "lava_serpent", (m) => `${m.act} ${m.texture}`);
  runTicks(6);
  const soon = looks();
  runTicks(8);
  check(soon === "swim default" && looks() === "stone stone" && g.events.includes("zt:petrify"), `on dry land it turns to stone, in less than a second, and that's to be seen by either way (${soon}, then ${looks()})`);
  hurts.length = 0;
  runTicks(200);
  check(hurts.length === 0 && Serpent.states().get(g.id).act === "", "stone hurts nobody");
  p.components["minecraft:equippable"].slots.Mainhand = sword;
  g.applyDamage(8, { cause: "entityAttack", damagingEntity: p });
  const x0 = g.location.x;
  world.afterEvents.entityHitEntity.fire({ damagingEntity: p, hitEntity: g });
  runTicks(2);
  check(g.damageTaken === 0 && g.location.x < x0 - 0.2, "a sword does nothing to it, but a blow shoves it along");
  p.components["minecraft:equippable"].slots.Mainhand = pick;
  g.applyDamage(5, { cause: "entityAttack", damagingEntity: p });
  check(g.damageTaken === 5, "a pickaxe hurts it");
  p.components["minecraft:equippable"].slots.Mainhand = undefined;
  // lava poured out beside it
  setBlock(nether, Math.floor(g.location.x) + 1, 32, 0, "minecraft:lava");
  // (bodies here fall through floors: this one's held up)
  const held = () => {
    if (g.location.y < 32) g.location.y = 32;
  };
  runTicks(10, held);
  const still = g.getProperty("zt:look");
  runTicks(12, held);
  check(still === 1 && looks() === "swim default" && g.events.includes("zt:melt"), "lava poured out at its side wakes it");
  const pool = (id) => {
    for (let x = 55; x < 65; x++) for (let z = -4; z < 5; z++) for (let y = 31; y < 34; y++) setBlock(nether, x, y, z, id);
  };
  pool("minecraft:lava");
  runTicks(60, held);
  check(g.getProperty("zt:look") === 0 && g.valid, "and in lava it stays awake");
  pool("minecraft:air");
  runTicks(14, held);
  check(looks() === "stone stone", "till somebody takes that away again");
  // one that comes back with the world is stone still, whatever has become of its property
  Serpent.states().delete(g.id);
  g.props["zt:look"] = 0;
  world.afterEvents.entitySpawn.fire({ entity: g, cause: "Loaded" });
  check(Serpent.states().get(g.id).look === Serpent.LOOK.STONE, "loaded again with the world it's known for the statue it is");
  g.props["zt:look"] = 1;
  // a statue broken up
  sim.items = true;
  p.components["minecraft:equippable"].slots.Mainhand = pick;
  const before = nether.entities.filter((o) => o.typeId === "minecraft:item").length;
  g.applyDamage(60, { cause: "entityAttack", damagingEntity: p });
  runTicks(2);
  const left = nether.entities.filter((o) => o.typeId === "minecraft:item").slice(before);
  check(!g.valid && left.length >= 2 && left.every((o) => U.dist2D(o.location, { x: 60, z: 0.5 }) < 4), "broken up, a statue leaves its things where it stood");
}

// ---------------------------------------------------------------- death
{
  console.log("its death");
  const at = { x: SHORE + 6.5, y: 32, z: 0.5 };
  p.location = { ...at };
  p.components["minecraft:equippable"].slots.Mainhand = undefined;
  const drops = {};
  let far = 0;
  let heads = 0;
  const N = 200;
  const xp = p.xp;
  for (let i = 0; i < N; i++) {
    const g = nether.spawnEntity(Serpent.TYPE, { x: 25, y: 30, z: 0.5 });
    world.afterEvents.entitySpawn.fire({ entity: g, cause: "Spawned" });
    const old = new Set(nether.entities.map((o) => o.id));
    g.applyDamage(60, { cause: "projectile", damagingEntity: p });
    for (const o of nether.entities.filter((q) => q.typeId === "minecraft:item" && !old.has(q.id))) {
      const it = o.getComponent("minecraft:item").itemStack;
      (drops[it.typeId] ??= []).push(it.amount);
      if (U.dist2D(o.location, at) > 2 || /lava/.test(blockId(nether, Math.floor(o.location.x), Math.floor(o.location.y - 0.5), Math.floor(o.location.z)))) far++;
      if (it.typeId === Serpent.HEAD) heads++;
      o.remove();
    }
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  check(drops[Serpent.PATCH]?.length === N && drops[Serpent.GOOP]?.length === N && Math.abs(mean(drops[Serpent.PATCH]) - 2) < 0.25,
    `every one leaves Blackstone Patches (${mean(drops[Serpent.PATCH]).toFixed(2)}) and Magma Goop (${mean(drops[Serpent.GOOP]).toFixed(2)})`);
  check(heads > N * 0.04 && heads < N * 0.18, `and now and then its head (${heads} of ${N})`);
  check(far === 0, "beside whoever killed it, not in the lava");
  check(p.xp - xp >= N * 10 || p.xp > xp, "with some experience");
  const bodies = nether.entities.filter((o) => o.typeId === Serpent.CORPSE).length;
  runTicks(80);
  check(bodies > 0 && nether.entities.filter((o) => o.typeId === Serpent.CORPSE).length === 0, "its body goes down in the lava, and is gone");
}

// ---------------------------------------------------------------- the one in soul lava
{
  console.log("the Soul Lava Serpent");
  p.location = { x: SHORE + 2.5, y: 32, z: 360.5 };
  p.gameMode = GameMode.Survival;
  const fire = log.particles.length;
  const g = nether.spawnEntity(Serpent.SOUL, { x: 26, y: 30.5, z: 360.5 });
  world.afterEvents.entitySpawn.fire({ entity: g, cause: "Spawned" });
  check(g.getComponent("minecraft:health").currentValue === 100, "100 health");
  let r = hunt(g, 2400);
  trace(JSON.stringify(r));
  const [burns, blows] = ["fire", "entityAttack"].map((c) => hurts.filter((h) => h.cause === c).map((h) => h.damage));
  check(r.acts.breath >= 5 && r.acts.whip >= 5 && r.dry === 0, `it hunts from its soul lava as the other does from its lava (${r.acts.breath} breaths, ${r.acts.whip} lashes)`);
  check(showing(r), `and is seen to (${JSON.stringify(r.seen)})`);
  check(burns.length > 5 && burns.every((n) => n === 6) && blows.length > 1 && blows.every((n) => n === 16), `twice as hard: its fire does ${burns[0]} each time, its tail ${blows[0]}`);
  const its = log.particles.slice(fire);
  check(its.includes("zt:serpent_soulfire") && !its.includes("zt:serpent_fire"), "its fire's blue");
  p.addEffect("fire_resistance", 99999);
  r = hunt(g, 1200);
  const through = hurts.filter((h) => h.cause === "magic");
  check(through.length > 2 && through.every((h) => h.damage === 3) && r.breath === 0, "and half of it gets through Fire Resistance");
  p.removeEffect("fire_resistance");
  // ordinary lava will do for it, and soul lava for the other
  const other = nether.spawnEntity(Serpent.TYPE, { x: 0, y: 30.5, z: 360.5 });
  world.afterEvents.entitySpawn.fire({ entity: other, cause: "Spawned" });
  p.gameMode = GameMode.Creative;
  g.location = { x: 10, y: 30.5, z: 100 };
  Serpent.states().get(g.id).foe = undefined;
  runTicks(60);
  check([g, other].every((o) => shown(o, "lava_serpent", (m) => m.texture) === "default"), "each stays awake in the other's lava, and keeps its own skin");
  g.location = { x: 70, y: 32, z: 100.5 };
  runTicks(14);
  check(shown(g, "lava_serpent", (m) => `${m.act} ${m.texture}`) === "stone stone", "out of lava it's stone too");
  other.remove();
  // what it leaves
  p.location = { x: SHORE + 6.5, y: 32, z: 0.5 };
  const drops = {};
  const N = 120;
  for (let i = 0; i < N; i++) {
    const o = nether.spawnEntity(Serpent.SOUL, { x: 25, y: 30, z: 0.5 });
    world.afterEvents.entitySpawn.fire({ entity: o, cause: "Spawned" });
    const old = new Set(nether.entities.map((q) => q.id));
    o.applyDamage(120, { cause: "projectile", damagingEntity: p });
    for (const q of nether.entities.filter((c) => c.typeId === "minecraft:item" && !old.has(c.id))) {
      const it = q.getComponent("minecraft:item").itemStack;
      (drops[it.typeId] ??= []).push(it.amount);
      q.remove();
    }
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  check(drops[Serpent.PATCH].length === N && Math.abs(mean(drops[Serpent.PATCH]) - 3.5) < 0.4 && Math.abs(mean(drops[Serpent.GOOP]) - 3.5) < 0.4 && drops[Serpent.HEAD].length > N * 0.1 && drops[Serpent.HEAD].length < N * 0.33,
    `it leaves more: ${mean(drops[Serpent.PATCH]).toFixed(2)} patches, ${mean(drops[Serpent.GOOP]).toFixed(2)} goop, and ${drops[Serpent.HEAD].length} heads of ${N}`);
  check(nether.entities.some((o) => o.valid && o.typeId === Serpent.SOUL_CORPSE), "and a body of its own kind goes down");
  runTicks(80);
  g.remove();
}

// ---------------------------------------------------------------- where they come from
{
  console.log("where they come from");
  runTicks(2);
  for (const o of nether.entities) if (o.typeId === Serpent.TYPE) o.remove();
  runTicks(2);
  p.location = { x: SHORE + 2.5, y: 32, z: 0.5 };
  p.gameMode = GameMode.Creative;
  Serpent.CFG.spawn.chance = often;
  const count = () => nether.entities.filter((o) => o.typeId === Serpent.TYPE && o.valid);
  let first;
  const from = system.currentTick;
  runTicks(9000, () => {
    if (!first && count().length) first = { t: system.currentTick - from, at: { ...count()[0].location } };
    return undefined;
  });
  const all = count();
  check(first && inSea(first.at.x, first.at.z) && U.dist2D(first.at, p.location) >= 22, `one comes up out of the ocean (after ${first && (first.t / 20).toFixed(0)} seconds, ${first && U.dist2D(first.at, p.location).toFixed(0)} blocks off)`);
  // (in the game those far off are taken away)
  const near = [72, 160].map((r) => all.filter((o) => U.len(U.sub(o.location, p.location)) < r).length);
  check(all.length >= 1 && near[0] <= 3 && near[1] <= 4, `and no more than a few at once (${near[0]} near, ${near[1]} about)`);
  {
    // where the ocean's of soul lava, it's one of those that comes
    for (const o of all) o.remove();
    p.location = { x: SHORE + 2.5, y: 32, z: 360.5 };
    Serpent.CFG.spawn.chance = 1;
    const kinds = new Set();
    let odd = 0;
    for (let i = 0; i < 12; i++) {
      runTicks(300);
      for (const o of nether.entities.filter((q) => q.valid && Serpent.isSerpent(q.typeId))) {
        kinds.add(o.typeId);
        const soul = o.location.z > 300 && o.location.z < 420;
        if (soul !== (o.typeId === Serpent.SOUL) && Math.min(Math.abs(o.location.z - 300), Math.abs(o.location.z - 420)) > 40) odd++;
        o.remove();
      }
    }
    check(kinds.has(Serpent.SOUL) && !odd, `where it's soul lava, a Soul Lava Serpent (${[...kinds].join(", ")})`);
    p.location = { x: SHORE + 2.5, y: 32, z: 0.5 };
  }
  // (none may come between taking those away and its getting peaceful)
  Serpent.CFG.spawn.chance = 0;
  for (const o of all) o.remove();
  runTicks(2);
  Serpent.CFG.spawn.chance = 1;
  const was = world.getDifficulty;
  world.getDifficulty = () => "Peaceful";
  runTicks(600);
  check(count().length === 0, "none in Peaceful");
  world.getDifficulty = was;
  p.location = { x: 95, y: 32, z: 0.5 };
  runTicks(1200);
  check(count().every((o) => inSea(o.location.x, o.location.z)), "none in a pond");
  for (const o of count()) o.remove();
  p.location = { x: 400, y: 32, z: 0.5 };
  runTicks(600);
  check(count().length === 0, "none far from an ocean");
}

// ---------------------------------------------------------------- the files
{
  console.log("the files");
  const items = [Serpent.PATCH, Serpent.GOOP, Serpent.HEAD].map((id) => pack(`ZombieTitan_BP/items/${id.slice(3)}.json`)["minecraft:item"]);
  check(items.every((i) => i.components["minecraft:fire_resistant"].value), "what it leaves are items, and none of them burn in lava");
  const icons = pack("ZombieTitan_RP/textures/item_texture.json").texture_data;
  check(items.every((i) => icons[i.components["minecraft:icon"]]), "each with its picture");
  const made = ["blackstone_from_patches", "magma_from_goop", "lava_bucket_from_goop"].map((n) => Object.values(pack(`ZombieTitan_BP/recipes/${n}.json`))[1].result.item);
  check(made.join() === "minecraft:blackstone,minecraft:magma,minecraft:lava_bucket", "patches make blackstone, and goop magma blocks and lava");
  for (const type of [Serpent.TYPE, Serpent.SOUL]) {
    const name = type.slice(3);
    const look = pack(`ZombieTitan_RP/entity/${name}.entity.json`)["minecraft:client_entity"].description;
    check(look.identifier === type && look.textures.default !== look.textures.stone && Object.values(look.textures).every((t) => readFileSync(join(root, "packs/ZombieTitan_RP", t + ".png")).length > 500),
      `${Serpent.KINDS[type].name}: its skin and its stone (${Object.values(look.textures).map((t) => t.split("/").pop()).join(", ")})`);
    const ent = pack(`ZombieTitan_BP/entities/${name}.json`)["minecraft:entity"];
    check(["zt:rear", "zt:sink", "zt:petrify", "zt:melt", ...Object.values(Serpent.ANIM).map((n) => `zt:act_${n}`)].every((ev) => ent.events[ev]) && ent.description.is_summonable && ent.description.is_spawnable, "and the events its script calls");
  }
}

const bad = warnings.filter((w) => !/no longer valid/.test(w));
check(bad.length === 0, `no warnings (${bad.slice(0, 3).join(" | ")})`);
void Nether;
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exit(failures ? 1 : 0);
