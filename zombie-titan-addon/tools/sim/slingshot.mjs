// The Slingshot (slingshot.js) and what it shoots: how it's drawn and let go of, what it takes out of whose hand, how hard and how
// far each thing flies, the resin that holds whoever it hits (stuck.js), and its own enchants: what they do, and where they're had.
//   node tools/sim/run.mjs slingshot          ZT_TRACE=1
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Entity, GameMode, ItemStack, Player, log, runTicks, setBlock, sim, system, unloadedChunks, world } from "@minecraft/server";
import { ui } from "@minecraft/server-ui";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
sim.oneHand = true;
sim.terrain = (_, x, y, z) => (y < 64 ? "minecraft:stone" : "minecraft:air");
await import("./scripts/main.js");
const S = await import("./scripts/slingshot.js");
const Stuck = await import("./scripts/stuck.js");
const E = await import("./scripts/enchants.js");
const T = await import("./scripts/enchant_table.js");
const Tower = await import("./scripts/tower.js");
const U = await import("./scripts/util.js");
const over = world.getDimension("overworld");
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
const NOW = () => system.currentTick;
const settle = async (n = 2) => {
  for (let i = 0; i < 6; i++) await null;
  runTicks(n);
  for (let i = 0; i < 6; i++) await null;
};
/** Runs on for so long, or till something's so; how long that took. */
function till(n, so) {
  for (let t = 1; t <= n; t++) {
    runTicks(1);
    if (so()) return t;
  }
  return 0;
}
const AMMO = Object.fromEntries(S.AMMO.map((a) => [a.id, a]));
const plain = (t) => t.replace(/§./g, "").replace(/\s+/g, " ");
/** Everything it's said, in one line. */
const said = () => plain(log.messages.join(" "));
const HERE = { x: 0.5, y: 64, z: 0.5 };
function joins(at) {
  const who = new Player(over, { ...at });
  over.entities.push(who);
  // (up and down as well: the simulator's players only look round)
  who.getViewDirection = () => {
    const f = U.forward(who.rotation.y);
    const down = who.rotation.x * U.DEG;
    return { x: f.x * Math.cos(down), y: -Math.sin(down), z: f.z * Math.cos(down) };
  };
  return who;
}
const p = joins(HERE);
const bag = p.getComponent("minecraft:inventory").container;
const eq = p.getComponent("minecraft:equippable");
const clear = () => {
  for (let i = 0; i < bag.size; i++) bag.setItem(i, undefined);
  eq.setEquipment("Offhand", undefined);
};
/** A slingshot in hand (with its enchants), and this to shoot. */
function take(levels = {}, ...ammo) {
  clear();
  runTicks(1);
  p.selectedSlotIndex = 0;
  bag.setItem(0, E.write(new ItemStack(S.ITEM, 1), levels));
  ammo.forEach(([id, n], k) => bag.setItem(3 + k, new ItemStack(AMMO[id].item, n)));
  p.location = { ...HERE };
  p.rotation = { x: 0, y: 0 };
  p.isSneaking = false;
  runTicks(2);
}
const count = (id) => {
  let n = 0;
  for (let i = 0; i < bag.size; i++) if (bag.getItem(i)?.typeId === AMMO[id].item) n += bag.getItem(i).amount;
  return n;
};
const sling = () => bag.getItem(0);
const use = { press: () => {
  const ev = { source: p, itemStack: sling() };
  world.afterEvents.itemUse.fire(ev);
  world.afterEvents.itemStartUse.fire({ ...ev, useDuration: 72000 });
}, release: () => {
  world.afterEvents.itemReleaseUse.fire({ source: p, itemStack: sling(), useDuration: 71000 });
  world.afterEvents.itemStopUse.fire({ source: p, itemStack: sling(), useDuration: 71000 });
}, tap: () => world.afterEvents.itemUse.fire({ source: p, itemStack: sling() }) };
const shots = () => over.entities.filter((e) => e.valid && S.isShot(e.typeId));
/** Every shot that's been loosed, and every one that's landed. */
const loosed = [];
const landed = [];
{
  const spawn = over.spawnEntity.bind(over);
  over.spawnEntity = (type, at, o) => {
    const e = spawn(type, at, o);
    if (S.isShot(type)) loosed.push({ e, type, at: { ...at }, t: NOW() });
    return e;
  };
  world.afterEvents.projectileHitBlock.subscribe((ev) => landed.push({ type: ev.projectile.typeId, at: { ...ev.location }, t: NOW() }));
}
/** Draws it, lets go, and waits till all of it's come down. */
function shoot(x = 0, y = 0, hold = () => {}) {
  p.rotation = { x, y };
  use.press();
  for (let i = 0; i < S.CFG.draw; i++) hold(), runTicks(1);
  hold();
  use.release();
  for (let i = 0; i < 220 && (shots().length || S.state.flying.size || S.state.bursts.size || i < 2); i++) hold(), runTicks(1);
}
const mob = (type, at) => over.spawnEntity(type, at);
/** Just as it is, with nothing of its own to do. */
const spawn0 = (type, at) => {
  const e = new Entity(over, type, at);
  over.entities.push(e);
  return e;
};
const hp = (e) => e.getComponent("minecraft:health").currentValue;
const gone = (...list) => list.forEach((e) => (e.valid = false));
/** What a shot does to somebody six blocks off. */
function struck(type, levels, id, at = { x: 0.5, y: 64, z: 6.5 }) {
  take(levels, [id, 5]);
  const e = mob(type, at);
  const was = hp(e);
  // (aimed at the middle of it)
  const mid = at.y + U.bodySize(e).h / 2 - (64 + 1.52);
  shoot(-Math.atan2(mid + 0.02 * 36 / AMMO[id].speed ** 2, 6) / U.DEG);
  const did = was - hp(e);
  return { e, did };
}

console.log("== what it is");
{
  const r = pack("ZombieTitan_BP/recipes/slingshot.json")["minecraft:recipe_shapeless"];
  const from = r?.ingredients.map((i) => i.item + (i.count > 1 ? " x" + i.count : "")).sort();
  check(JSON.stringify(from) === '["minecraft:leather","minecraft:stick","minecraft:string"]' && r.tags.includes("crafting_table"), `a stick, a string and a piece of leather make one, in any order and so in the inventory's own grid (${from})`);
  const c = pack("ZombieTitan_BP/items/slingshot.json")["minecraft:item"].components;
  check(c["minecraft:use_modifiers"].use_duration > 60 && c["minecraft:use_modifiers"].movement_modifier > 0.5, "it can be held drawn as long as they like, and they can walk with it");
  check(S.CFG.draw === 12, `it's drawn in 0.6 seconds (${S.CFG.draw / 20})`);
  const names = readFileSync(join(root, "packs/ZombieTitan_RP/texts/en_US.lang"), "utf8");
  check(names.includes("item.zt:slingshot.name=Slingshot\n") && S.AMMO.every((a) => names.includes(`entity.zt:sling_${a.id}.name=`)), "it has its name, and so have its shots");
  check(S.AMMO.every((a) => existsSync(join(root, `packs/ZombieTitan_RP/entity/sling_${a.id}.entity.json`)) && existsSync(join(root, `packs/ZombieTitan_BP/entities/sling_${a.id}.json`))), "each thing it shoots is a projectile of its own, with its own looks");
  const shot = (a) => pack(`ZombieTitan_BP/entities/sling_${a.id}.json`)["minecraft:entity"].components["minecraft:projectile"];
  check(S.AMMO.every((a) => shot(a).gravity === a.falls && shot(a).inertia === S.CFG.drag.air && shot(a).liquid_inertia === S.CFG.drag.water), "and falls, and slows down, as the script has it");
}

console.log("== in the hand");
{
  log.messages.length = 0;
  take({});
  check(/Nothing to shoot/.test(said()), `with nothing to shoot, it says what it takes (${said()})`);
  use.press();
  runTicks(20);
  use.release();
  runTicks(5);
  check(!loosed.length && !S.state.draws.size, "and it isn't drawn");
  const lore = sling().getLore().map(plain);
  check(lore.length === 7 && lore.every((l) => l.length <= 50) && /^Hold use/.test(lore[0]) && lore.some((l) => l === "Copper Nugget: 1.5 hearts, long range") && lore.some((l) => l === "Resin Clump: half a heart, mid range, sticky"),
    `what it does is written on it: ${lore.join(" / ")}`);
  log.messages.length = 0;
  take({}, ["gold", 7]);
  check(/Gold Nugget x7/.test(said()), `and with something to shoot, what that is (${said()})`);
}

console.log("== drawing it");
{
  take({}, ["copper", 64]);
  loosed.length = 0;
  log.sounds.length = 0;
  log.animations.length = 0;
  let t0 = NOW();
  use.press();
  check(S.state.draws.size === 1 && log.sounds.includes("zt.slingshot.draw") && log.animations.some((a) => a[1] === "animation.zt.slingshot.draw"), "use, and it's being drawn: one sound, one gesture, though the game tells of a press twice");
  check(log.sounds.filter((s) => s === "zt.slingshot.draw").length === 1, "(and only one)");
  const ready = till(40, () => log.sounds.includes("zt.slingshot.ready"));
  check(ready >= 12 && ready <= 13, `it's ready after ${ready} ticks (0.6 seconds)`);
  runTicks(60);
  check(!loosed.length, "held, it stays drawn as long as they like");
  use.release();
  runTicks(1);
  check(loosed.length === 1 && log.sounds.includes("zt.slingshot.shoot") && log.animations.some((a) => a[1] === "animation.zt.slingshot.loose"), "they let go, and it shoots at once (once, though the game tells of that twice as well)");
  runTicks(60);

  loosed.length = 0;
  t0 = NOW();
  use.press();
  runTicks(4);
  use.release();
  check(!loosed.length, "let go of too soon, it isn't wasted...");
  till(30, () => loosed.length > 0);
  check(loosed.length === 1 && loosed[0].t - t0 >= 12 && loosed[0].t - t0 <= 13, `...it goes on being drawn, and shoots when it is (after ${loosed[0]?.t - t0} ticks)`);
  runTicks(60);

  loosed.length = 0;
  t0 = NOW();
  use.tap();
  till(30, () => loosed.length > 0);
  check(loosed.length === 1 && loosed[0].t - t0 >= 12 && loosed[0].t - t0 <= 13, `and so does a tap by itself (after ${loosed[0]?.t - t0} ticks)`);
  runTicks(60);

  loosed.length = 0;
  use.press();
  runTicks(6);
  p.selectedSlotIndex = 1;
  runTicks(30);
  check(!loosed.length && !S.state.draws.size, "put away half drawn, it doesn't shoot");
  p.selectedSlotIndex = 0;
  use.release();
  runTicks(20);
  check(!loosed.length, "nor when it's taken up again");

  loosed.length = 0;
  for (let i = 0; i < 100; i++) {
    use.tap();
    runTicks(1);
  }
  runTicks(20);
  check(loosed.length >= 7 && loosed.length <= 9, `tapped like mad for 5 seconds, it still takes its 0.6 seconds each time: ${loosed.length} shots`);
  runTicks(80);
}

console.log("== what it takes");
{
  take({}, ["copper", 3], ["iron", 2], ["resin", 1]);
  shoot();
  check(count("copper") === 2 && count("iron") === 2, "a shot takes one out of their bag");
  eq.setEquipment("Offhand", new ItemStack(AMMO.gold.item, 2));
  loosed.length = 0;
  shoot();
  check(loosed[0]?.type === "zt:sling_gold" && eq.getEquipment("Offhand")?.amount === 1 && count("copper") === 2, "what's in their other hand goes first");
  shoot();
  check(!eq.getEquipment("Offhand"), "till it's gone");
  loosed.length = 0;
  shoot();
  check(loosed[0]?.type === "zt:sling_copper" && count("copper") === 1, "then it's what they've chosen again");
  // crouching
  const crouch = () => {
    p.isSneaking = true;
    runTicks(1);
    p.isSneaking = false;
    runTicks(1);
  };
  log.messages.length = 0;
  crouch();
  check(/Iron Nugget x2 2 hearts, mid range/.test(said()), `they crouch, and it's the next (${said()})`);
  loosed.length = 0;
  shoot();
  check(loosed[0]?.type === "zt:sling_iron", "which it shoots");
  log.messages.length = 0;
  crouch();
  check(/Resin Clump x1/.test(said()), `and the next, past what they haven't got (${said()})`);
  check(p.getDynamicProperty("zt:sling_ammo") === 4, "it's remembered for next time");
  log.messages.length = 0;
  shoot();
  check(/That was your last Resin Clump/.test(said()), "it says when it was the last");
  loosed.length = 0;
  shoot();
  check(loosed[0]?.type === "zt:sling_copper", "and shoots what else there is");
  log.messages.length = 0;
  crouch();
  check(/Iron Nugget x1/.test(said()), `(and crouching goes on from that: ${said()})`);
  // in Creative
  clear();
  bag.setItem(0, new ItemStack(S.ITEM, 1));
  p.gameMode = GameMode.Creative;
  p.getGameMode = () => p.gameMode;
  loosed.length = 0;
  const worn = sling().getComponent("minecraft:durability").damage;
  shoot();
  check(loosed.length === 1 && sling().getComponent("minecraft:durability").damage === worn, "in Creative it takes nothing, and doesn't wear out");
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    crouch();
    loosed.length = 0;
    shoot();
    seen.add(loosed[0]?.type);
  }
  check(seen.size === 5, "and shoots all five things there are");
  p.gameMode = GameMode.Survival;
}

console.log("== how hard and how far");
{
  const want = { copper: 3, iron: 4, gold: 5, amethyst: 6, resin: 1 };
  for (const [id, n] of Object.entries(want)) {
    const { e, did } = struck("minecraft:cow", {}, id);
    check(did === n, `${AMMO[id].name}: ${S.hearts(n)} (${did})`);
    gone(e);
  }
  const far = {};
  for (const id of Object.keys(want)) {
    take({}, [id, 1]);
    landed.length = 0;
    shoot(0);
    far[id] = Math.hypot(landed[0].at.x - HERE.x, landed[0].at.z - HERE.z);
  }
  trace("shot level, they come down after", far);
  check(far.copper > far.iron * 1.25 && far.iron > far.gold * 1.3 && Math.abs(far.copper - far.amethyst) < 1 && Math.abs(far.iron - far.resin) < 1,
    `shot level, they come down after ${Object.entries(far).map(([k, v]) => `${v.toFixed(1)} (${k})`).join(", ")} blocks`);
  // what "flat" says of each: aimed at somebody's middle that far off, it still hits them
  for (const id of Object.keys(want)) {
    take({}, [id, 1]);
    const e = mob("minecraft:zombie", { x: 0.5, y: 64, z: 0.5 + AMMO[id].flat });
    const was = hp(e);
    shoot(-Math.atan2(0.2, AMMO[id].flat) / U.DEG - (AMMO[id].falls / 2) * (AMMO[id].flat / AMMO[id].speed ** 2) / U.DEG);
    check(hp(e) < was, `${id}: aimed a little high, it reaches somebody ${AMMO[id].flat} blocks off`);
    gone(e);
  }
  // who it mustn't hurt
  const q = joins({ x: 0.5, y: 64, z: 5.5 });
  take({}, ["iron", 9]);
  const was = hp(q);
  world.gameRules.pvp = false;
  shoot(5);
  check(hp(q) === was, "where players can't hurt each other, it doesn't either");
  world.gameRules.pvp = true;
  shoot(5);
  check(hp(q) === was - 4, "where they can, it does");
  q.valid = false;
  over.entities = over.entities.filter((e) => e !== q);
}

// (in 1.20.0 it was all left to the game's own projectile, and to what the game told of it: nobody was hurt by any shot in a real world)
console.log("== whatever the game makes of its projectile");
{
  const spawn = over.spawnEntity;
  const ray = over.getEntitiesFromRay;
  const Projectile = Object.getPrototypeOf(spawn.call(over, "zt:sling_copper", { x: 50, y: 90, z: 50 }).getComponent("minecraft:projectile"));
  over.entities.at(-1).valid = false;
  const shootIt = Projectile.shoot;
  const ways = {
    "the game never says what it's hit": () => (sim.untold = true),
    "damage by a projectile does none": () => (sim.harmless = new Set(["projectile"])),
    "neither works": () => {
      sim.untold = true;
      sim.harmless = new Set(["projectile"]);
    },
    "it can't be made at all": () => (over.spawnEntity = (type, at, o) => {
      if (S.isShot(type)) throw new Error("no such entity");
      return spawn.call(over, type, at, o);
    }),
    "it can't be shot": () => (Projectile.shoot = () => {
      throw new Error("no");
    }),
    "it's gone the moment it's loosed, and it says it's hit whoever shot it": () => (Projectile.shoot = function () {
      const e = this.entity;
      e.valid = false;
      world.afterEvents.projectileHitEntity.fire({ projectile: e, dimension: over, location: { ...e.location }, hitVector: { x: 0, y: 0, z: 1 }, source: p, getEntityHit: () => ({ entity: p }) });
    }),
    "it's stopped by the block they stand on, or so it says": () => (Projectile.shoot = function () {
      const e = this.entity;
      e.valid = false;
      world.afterEvents.projectileHitBlock.fire({ projectile: e, dimension: over, location: { ...e.location }, hitVector: { x: 0, y: 0, z: 1 }, source: p,
        getBlockHit: () => ({ block: over.getBlock({ x: 0, y: 63, z: 0 }), face: "Up", faceLocation: { x: 0.5, y: 1, z: 0.5 } }) });
    }),
    "it can't be asked who's in the way": () => (over.getEntitiesFromRay = () => {
      throw new Error("no");
    }),
    "nobody's ever in the way, it says": () => (over.getEntitiesFromRay = () => []),
  };
  for (const [what, so] of Object.entries(ways)) {
    so();
    const did = S.AMMO.map((a) => {
      const { e, did: n } = struck("minecraft:cow", {}, a.id);
      const held = Stuck.stuck(e);
      gone(e);
      return n === a.damage && held === (a.id === "resin") ? "" : `${a.id}: ${n}`;
    }).filter(Boolean);
    take({ ricochet: 2, shatter: 1, force: 3 }, ["copper", 1]);
    log.sounds.length = 0;
    shoot(20);
    const bounces = log.sounds.filter((s) => s === "zt.slingshot.ricochet").length;
    check(!did.length && bounces === 2 && log.sounds.includes("zt.slingshot.shatter") && !S.state.flying.size && !shots().length, `${what}: they're hurt all the same (${did.join(", ") || "each as it should"}), and it bounces and breaks`);
    sim.untold = undefined;
    sim.harmless = undefined;
    over.spawnEntity = spawn;
    over.getEntitiesFromRay = ray;
    Projectile.shoot = shootIt;
  }

  // what's seen is where it is
  take({}, ["copper", 1]);
  p.rotation = { x: -25, y: 30 };
  use.press();
  runTicks(S.CFG.draw);
  use.release();
  let apart = 0;
  let seen = 0;
  for (let i = 0; i < 60; i++) {
    runTicks(1);
    for (const f of S.state.flying.values()) {
      if (!f.e.valid) continue;
      // (within a tick of each other: which of the two goes first is the game's business)
      const d = [0, 1, -1].map((k) => U.len(U.sub(f.e.location, U.add(f.pos, U.scale(f.vel, k)))));
      apart = Math.max(apart, Math.min(...d));
      seen++;
    }
  }
  check(seen > 40 && apart < 0.05, `the one that's seen flies just as the script has it (${apart.toFixed(3)} blocks apart at most, in ${seen} ticks)`);
  for (let i = 0; i < 200 && S.state.flying.size; i++) runTicks(1);
}

console.log("== whom it meets");
{
  // everybody, great and small: aimed at their middle
  const all = ["minecraft:chicken", "minecraft:silverfish", "minecraft:spider", "minecraft:enderman", "minecraft:creeper", "zt:trite", "zt:astaroth", "zt:grell", "zt:shroomy_crab", "zt:player", "zt:mini_shard",
    "zt:dread_knight", "zt:dread_lich", "zt:necromancer"];
  const great = ["zt:zombie_titan", "zt:skeleton_titan", "zt:creeper_titan", "zt:spider_titan", "zt:omegafish", "zt:ultima_iron_golem", "zt:necromancer_titan", "zt:osmatron", "zt:asmodeus", "zt:crabulon", "zt:magmatizm"];
  const missed = [];
  for (const [list, far] of [[all, 7], [great, 24]]) {
    for (const type of list) {
      take({}, ["amethyst", 1]);
      const e = spawn0(type, { x: 0.5, y: 64, z: 0.5 + far });
      // (born and grown, and not yet in a rage)
      for (const [k, v] of Object.entries({ "zt:birth": false, "zt:armed": false, "zt:enraged": false })) if (k in e.props) e.setProperty(k, v);
      const hurt = [];
      const note = world.afterEvents.entityHurt.subscribe((ev) => ev.hurtEntity === e && ev.damageSource.damagingEntity === p && hurt.push(ev.damage));
      const mid = 64 + Math.min(U.bodySize(e).h / 2, 12) - (64 + 1.52);
      shoot(-Math.atan2(mid + 0.02 * (far / 2.6) ** 2, far) / U.DEG);
      world.afterEvents.entityHurt.unsubscribe(note);
      // (four of the titans block whatever a player does to them, as long as they aren't stunned: that's their files' business)
      const blocked = e.events.filter((x) => /^zt:(bone|creeper|spider|omegafish)_block$/.test(x)).length;
      trace(type, hurt, blocked);
      if (hurt.length + blocked !== 1) missed.push(`${type} (${hurt.length}, ${blocked})`);
      gone(e);
      runTicks(1);
    }
  }
  check(!missed.length, `each of ${all.length} sorts, from a silverfish up, and ${great.length} giants: hit once (${missed.join(", ") || "all of them"})`);

  // the titans that no arrow hurts any more, once they're in a rage, aren't hurt by this either
  const soft = ["zt:zombie_titan", "zt:skeleton_titan", "zt:creeper_titan"].filter((type) => {
    take({}, ["amethyst", 1]);
    const e = spawn0(type, { x: 0.5, y: 64, z: 24.5 });
    e.setProperty("zt:birth", false);
    e.setProperty("zt:enraged", true);
    if ("zt:stunned" in e.props) e.setProperty("zt:stunned", true);
    const was = hp(e);
    shoot(-20);
    gone(e);
    return hp(e) < was;
  });
  check(!soft.length, `titans in a rage, whom no arrow hurts, it doesn't either (${soft.join(", ") || "none of 3"})`);

  // and only them: somebody just beside its way isn't hit
  const wide = [];
  for (const x of [1.4, -0.6, 1.9, -1.1]) {
    take({}, ["copper", 1]);
    const e = mob("minecraft:zombie", { x: 0.5 + x, y: 64, z: 7.5 });
    const was = hp(e);
    shoot(2);
    if (was !== hp(e)) wide.push(x);
    gone(e);
  }
  check(wide.join() === "-0.6", `somebody it only just misses is hit, somebody a block beside its way isn't (${wide.join(", ")})`);

  // at random: wherever they are, and it's aimed right
  let hits = 0;
  let none = 0;
  const N = 60;
  for (let i = 0; i < N; i++) {
    take({}, ["copper", 1]);
    const a = Math.random() * 360;
    const d = 3 + Math.random() * 14;
    const f = U.forward(a);
    const e = mob("minecraft:zombie", { x: 0.5 + f.x * d, y: 64 + (i % 3 ? 0 : Math.random() * 4), z: 0.5 + f.z * d });
    e.baseY = e.location.y;
    const was = hp(e);
    const up = (y) => -Math.atan2(y + 0.02 * (d / 2.6) ** 2, d) / U.DEG;
    shoot(up(e.location.y + 0.95 - 65.52), a);
    hits += was - hp(e) === 3;
    const then = hp(e);
    bag.setItem(3, new ItemStack(AMMO.copper.item, 1));
    runTicks(10);
    // (a block past the nearest corner of its head, measured across the way the shot goes: steep or flat)
    const near = d - 0.45;
    const top = e.location.y + 1.95 - 65.52 + 0.02 * (d / 2.6) ** 2;
    shoot(-(Math.atan2(top, near) + Math.asin(1 / Math.hypot(top, near))) / U.DEG, a);
    none += then === hp(e);
    gone(e);
  }
  check(hits === N && none === N, `aimed right at somebody, ${hits} of ${N} hit, wherever they are; aimed over their heads, ${none} miss`);

  // not its own shooter, nor what they ride
  take({}, ["iron", 2]);
  const horse = mob("minecraft:cow", { ...HERE });
  p.components["minecraft:riding"] = { entityRidingOn: horse };
  const [mine, its] = [hp(p), hp(horse)];
  shoot(-90);
  shoot(60);
  check(hp(p) === mine && hp(horse) === its, "shot straight up, it comes down past whoever shot it; and it doesn't hit what they ride");
  delete p.components["minecraft:riding"];
  gone(horse);

  // what only the game knows to be in its way
  take({}, ["copper", 1]);
  const boat = mob("minecraft:boat", { x: 0.5, y: 64, z: 6.5 });
  const told = [];
  for (let i = 0; i < 3; i++) runTicks(1);
  p.rotation = { x: 12, y: 0 };
  use.press();
  runTicks(S.CFG.draw);
  use.release();
  runTicks(1);
  S.onStruck((e, by, at, type) => told.push([e.typeId, by === p, type]));
  const e = shots()[0];
  world.afterEvents.projectileHitEntity.fire({ projectile: e, dimension: over, location: { ...boat.location }, hitVector: { x: 0, y: 0, z: 1 }, source: p, getEntityHit: () => ({ entity: boat }) });
  check(told.join() === "minecraft:boat,true,zt:sling_copper" && !S.state.flying.size && !shots().length, "a boat stops it, if the game says so");

  // a fist that's been thrown, a shard: they don't live, but it hits them, and whoever's business that is gets to know
  told.length = 0;
  for (const type of ["zt:iron_fist", "zt:magma_shard", "zt:soul_magma_shard", "zt:titan_orb"]) {
    take({}, ["copper", 1]);
    p.rotation = { x: 2, y: 0 };
    use.press();
    runTicks(S.CFG.draw);
    use.release();
    // (one that's nobody's is soon cleared away: then there's another)
    let o = spawn0(type, { x: 0.5, y: 64, z: 8.5 });
    for (let i = 0; i < 40 && S.state.flying.size; i++) {
      if (!o.valid) o = spawn0(type, { x: 0.5, y: 64, z: 8.5 });
      runTicks(1);
    }
    gone(o);
    runTicks(1);
  }
  check(told.map((t) => t[0]).join() === "zt:iron_fist,zt:magma_shard,zt:soul_magma_shard,zt:titan_orb", `thrown fists, shards and orbs are hit, and that's told (${told.map((t) => t[0].slice(3)).join(", ")})`);
  // but not what's only there to be looked at
  told.length = 0;
  take({}, ["copper", 1]);
  const cloud = spawn0("zt:mushroom_cloud", { x: 0.5, y: 64, z: 5.5 });
  const cow = mob("minecraft:cow", { x: 0.5, y: 64, z: 8.5 });
  const was = hp(cow);
  shoot(5);
  check(told.join().startsWith("minecraft:cow") && hp(cow) === was - 3, "what's only there to be looked at doesn't stop it");
  gone(cloud, cow);

  // a raised shield
  const q = joins({ x: 0.5, y: 64, z: 6.5 });
  q.rotation = { x: 0, y: 180 };
  q.getComponent("minecraft:equippable").setEquipment("Offhand", new ItemStack("minecraft:shield", 1));
  take({}, ["resin", 9]);
  q.isSneaking = true;
  let had = hp(q);
  shoot(3);
  check(hp(q) === had && !Stuck.stuck(q), "a raised shield stops it, resin and all");
  q.isSneaking = false;
  shoot(3);
  check(hp(q) === had - 1 && Stuck.stuck(q), "lowered, it doesn't");
  q.valid = false;
  Stuck.release(q.id);
  over.entities = over.entities.filter((x) => x !== q);

  // an AI Player with its shield up: it takes it, and nothing comes of it (held where it is: it has a mind of its own)
  const bot = spawn0("zt:player", { x: 0.5, y: 64, z: 6.5 });
  let up = true;
  // (what it's dealt, not what it has left: it heals, as players do)
  let dealt = 0;
  const hears = world.afterEvents.entityHurt.subscribe((ev) => (dealt += ev.hurtEntity === bot ? ev.damage : 0));
  const held = () => {
    bot.location = { x: 0.5, y: 64, z: 6.5 };
    bot.setProperty("zt:blocking", up);
  };
  had = hp(bot);
  shoot(3, 0, held);
  check(hp(bot) === had && !Stuck.stuck(bot), "an AI Player's shield stops it too");
  up = false;
  shoot(3, 0, held);
  check(dealt === 1 && Stuck.stuck(bot), "lowered, it doesn't");
  world.afterEvents.entityHurt.unsubscribe(hears);
  Stuck.release(bot.id);
  gone(bot);

  // where nothing's loaded, it's gone
  for (let x = -6; x < 7; x++) unloadedChunks.add(`${x},2`);
  take({}, ["copper", 1]);
  loosed.length = 0;
  shoot(-10);
  check(loosed.length === 1 && !shots().length && !S.state.flying.size, "where the world isn't loaded, that's the end of it, and nothing hangs in the air");
  unloadedChunks.clear();
  // in water it doesn't get far
  for (let z = 2; z < 24; z++) for (let y = 64; y < 68; y++) setBlock(over, 0, y, z, "minecraft:water");
  landed.length = 0;
  log.particles.length = 0;
  take({}, ["copper", 1]);
  let last = 0;
  p.rotation = { x: 0, y: 0 };
  use.press();
  runTicks(S.CFG.draw);
  use.release();
  for (let i = 0; i < 200 && (S.state.flying.size || i < 2); i++) {
    runTicks(1);
    for (const f of S.state.flying.values()) last = Math.max(last, f.pos.z);
  }
  check(last > 4 && last < 14, `in water it's soon slow: it gets ${last.toFixed(1)} blocks, not ${(24).toFixed(0)}`);
  for (let z = 2; z < 24; z++) for (let y = 64; y < 68; y++) setBlock(over, 0, y, z, "minecraft:air");
}

console.log("== what it's taken for");
{
  // (it hurts as a blow does, for that's what's sure to; but nothing that comes of a blow comes of it)
  take({}, ["copper", 9]);
  const got = [];
  const sub = world.afterEvents.entityHurt.subscribe((ev) => got.push([ev.damageSource.cause, S.asShot(ev.hurtEntity, ev.damageSource).cause]));
  const e = mob("minecraft:cow", { x: 0.5, y: 64, z: 6.5 });
  shoot(6);
  check(got.join() === "entityAttack,projectile", `a shot's told as a shot (${got.join()})`);
  got.length = 0;
  runTicks(20);
  e.applyDamage(1, { cause: "entityAttack", damagingEntity: p });
  check(got.join() === "entityAttack,entityAttack", `and a blow as a blow (${got.join()})`);
  world.afterEvents.entityHurt.unsubscribe(sub);
  gone(e);
  // what helps against arrows helps against it, and not what helps against blasts
  const costs = (levels) => {
    const q = joins({ x: 0.5, y: 64, z: 6.5 });
    q.rotation = { x: 0, y: 180 };
    const eq = q.getComponent("minecraft:equippable");
    for (const [slot, piece] of [["Head", "helmet"], ["Chest", "chestplate"], ["Legs", "leggings"], ["Feet", "boots"]]) {
      const it = new ItemStack(`minecraft:iron_${piece}`, 1);
      E.write(it, levels);
      eq.setEquipment(slot, it);
    }
    runTicks(12);
    bag.setItem(3, new ItemStack(AMMO.amethyst.item, 1));
    const had = hp(q);
    shoot(3);
    const lost = had - hp(q);
    q.valid = false;
    over.entities = over.entities.filter((x) => x !== q);
    return lost;
  };
  take({}, ["amethyst", 1]);
  const [plain, blasts, shots4] = [costs({}), costs({ elite_blast_protection: 4 }), costs({ elite_projectile_protection: 4 })];
  check(plain > 1 && blasts === plain && Math.abs(shots4 - plain * 0.2) < 1e-6, `Elite Projectile Protection helps against it: ${plain.toFixed(2)} without, ${shots4.toFixed(2)} with all four at IV (and ${blasts.toFixed(2)} with Elite Blast Protection)`);

  // somebody who's eaten a Ghost Pepper sets nobody on fire with it
  const Pepper = await import("./scripts/pepper.js");
  take({}, ["copper", 9]);
  Pepper.onEat(p);
  const a = mob("minecraft:cow", { x: 0.5, y: 64, z: 6.5 });
  let lit = 0;
  for (const o of [a]) o.setOnFire = () => (lit++, true);
  shoot(6);
  check(hp(a) < 10 && !lit, "spicy or not, it sets nobody alight");
  runTicks(12);
  a.applyDamage(1, { cause: "entityAttack", damagingEntity: p });
  check(lit > 0, "(a blow does)");
  Pepper.cool(p.id, true);
  gone(a);
}

console.log("== resin");
{
  log.particles.length = 0;
  const { e } = struck("minecraft:zombie", {}, "resin");
  const t0 = NOW();
  check(Stuck.stuck(e) && e.getEffect("slowness")?.amplifier === 255, "whoever it hits is stuck");
  check(log.particles.includes("zt:resin_gob") && log.particles.includes("zt:resin_splash"), "with gobs of it on them");
  log.particles.length = 0;
  const free = till(120, () => !Stuck.stuck(e));
  check(free >= 78 && free <= 81, `for 4 seconds (free ${free} ticks after it came down)`);
  check(log.particles.filter((id) => id === "zt:resin_drip").length > 12 && log.particles.includes("zt:resin_puddle"), "and it drips off them, into a puddle");
  gone(e);
  // a player
  const q = joins({ x: 0.5, y: 64, z: 5.5 });
  const stuckFor = (jump) => {
    q.isJumping = false;
    Stuck.stick(q);
    for (let t = 1; t < 200; t++) {
      jump(t);
      runTicks(1);
      if (!Stuck.stuck(q)) return t;
    }
    return 0;
  };
  log.messages.length = 0;
  const still = stuckFor(() => {});
  check(still >= 80 && still <= 81, `a player who does nothing is held as long (${still} ticks)`);
  check(log.messages.some((m) => /Stuck in resin! Jump to get free \|+$/.test(plain(m))), "and is told how to get out");
  const often = stuckFor((t) => (q.isJumping = t % 6 < 3));
  check(often > 15 && often < 40, `one who jumps again and again is out after ${often}`);
  const holding = stuckFor(() => (q.isJumping = true));
  check(holding > 30 && holding < 55, `one who holds the button down after ${holding}`);
  check(log.messages.some((m) => /You're free!/.test(m)), "and is told so");
  check(!q.getEffect("slowness"), "and nothing holds them back any more");
  over.entities = over.entities.filter((o) => o !== q);
  // who's too great
  const boss = mob("zt:crabulon", { x: 20.5, y: 64, z: 20.5 });
  check(!Stuck.stick(boss) && !Stuck.stuck(boss), "a boss doesn't stick to anything");
  gone(boss);
}

console.log("== Force");
for (const [l, more] of [[1, 1], [2, 2], [3, 3]]) {
  const { e, did } = struck("minecraft:cow", { force: l }, "copper");
  check(did === 3 + more, `Force ${E.roman(l)}: ${S.hearts(more)} more (${did})`);
  gone(e);
}

console.log("== Ricochet");
{
  for (let l = 0; l <= 4; l++) {
    take(l ? { ricochet: l } : {}, ["copper", 1]);
    landed.length = 0;
    shoot(20);
    check(landed.length === l + 1, `${l ? E.label("ricochet", l) : "without it"}: it touches the ground ${landed.length} time${landed.length === 1 ? "" : "s"}, and flies on ${l}`);
    trace(landed.map((h) => `${h.at.y.toFixed(2)}|${h.at.z.toFixed(2)}@${h.t}`).join(" "));
    check(landed.every((h, i) => !i || h.at.z > landed[i - 1].at.z), "  (always onward)");
  }
  // off a wall, and round a corner
  for (let y = 64; y < 70; y++) for (let x = -4; x < 30; x++) setBlock(over, x, y, 12, "minecraft:stone");
  const e = mob("minecraft:cow", { x: 10.5, y: 64, z: 4.5 });
  // (in at 45 degrees and a bit up, out at the same: from 0.5 | 0.5 against the wall at z 12, x 6.5 or so; then back to 4.5)
  take({ ricochet: 1 }, ["copper", 5]);
  const was = hp(e);
  const turn = -Math.atan2(10, 11.5 + 7.5) / U.DEG;
  for (let pitch = -8; pitch < 4 && hp(e) === was; pitch += 1) {
    bag.setItem(3, new ItemStack(AMMO.copper.item, 5));
    shoot(pitch, turn);
  }
  check(hp(e) === was - 3, `off a wall, it gets somebody it was never aimed at (${was - hp(e)})`);
  gone(e);
  for (let y = 64; y < 70; y++) for (let x = -4; x < 30; x++) setBlock(over, x, y, 12, "minecraft:air");

  // in a room, off its floor, its roof and all four walls: it comes off each as it ought to
  const room = (id) => {
    for (let x = -6; x <= 6; x++) for (let y = 64; y <= 72; y++) for (let z = -6; z <= 6; z++) if (Math.max(Math.abs(x), Math.abs(z)) === 6 || y === 72) setBlock(over, x, y, z, id);
  };
  room("minecraft:stone");
  const sides = { floor: [70, 0], roof: [-70, 0], south: [0, 10], west: [0, 100], north: [0, 190], east: [0, 280] };
  const wrong = Object.entries(sides).filter(([, [pitch, yaw]]) => {
    take({ ricochet: 1 }, ["copper", 1]);
    p.rotation = { x: pitch, y: yaw };
    use.press();
    runTicks(S.CFG.draw);
    use.release();
    const first = [...S.state.flying.values()][0];
    for (let i = 0; i < 20 && [...S.state.flying.values()][0]?.left; i++) runTicks(1);
    const then = [...S.state.flying.values()][0];
    const to = first && then && { x: then.way.x - first.way.x, y: then.way.y - first.way.y, z: then.way.z - first.way.z };
    for (let i = 0; i < 60 && S.state.flying.size; i++) runTicks(1);
    // (what changes is the way it goes across the wall, and that alone; the fall on its way there aside)
    const k = pitch ? "y" : yaw % 180 === 10 ? "z" : "x";
    const others = ["x", "y", "z"].filter((o) => o !== k);
    return !to || Math.abs(Math.abs(to[k]) - 2 * Math.abs(first.way[k])) > 0.1 || Math.sign(to[k]) === Math.sign(first.way[k]) || others.some((o) => Math.abs(to[o]) > 0.1);
  });
  check(!wrong.length, `in a room it comes off the floor, the roof and all four walls as it ought to (${wrong.map((w) => w[0]).join(", ") || "all six"})`);
  room("minecraft:air");
}

console.log("== Shatter");
{
  const flock = [];
  const ring = (type, r, n) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      flock.push(mob(type, { x: 0.5 + Math.sin(a) * r, y: 64, z: 9.5 + Math.cos(a) * r }));
    }
  };
  let hits = 0;
  let first = 0;
  let wrong = 0;
  let spared = 0;
  const N = 12;
  const seen = [];
  const draw = over.spawnParticle.bind(over);
  over.spawnParticle = (id, at, vars) => {
    if (id === "zt:sling_shard") seen.push(NOW());
    return draw(id, at, vars);
  };
  for (let i = 0; i < N; i++) {
    flock.length = 0;
    const mid = mob("minecraft:zombie", { x: 0.5, y: 64, z: 7.5 });
    ring("minecraft:zombie", 2.2, 9);
    const pet = mob("minecraft:villager_v2", { x: 1.6, y: 64, z: 8.6 });
    const was = new Map([mid, pet, ...flock].map((e) => [e, hp(e)]));
    take({ shatter: 1 }, ["amethyst", 1]);
    shoot(3);
    if (was.get(mid) - hp(mid) === 6) first++;
    for (const e of flock) {
      const did = was.get(e) - hp(e);
      if (did === 3) hits++;
      else if (did) wrong++;
    }
    if (hp(pet) === was.get(pet)) spared++;
    gone(mid, pet, ...flock);
  }
  check(first === N, `it does what it does to whoever it hits (${first} of ${N} times), once`);
  check(seen.length === 5 * N, `and breaks into 5 splinters (${seen.length / N})`);
  check(hits > N && !wrong, `which do half of it to whoever's about: ${(hits / N).toFixed(1)} hit by each shot, 3 each, nothing else (${wrong})`);
  check(spared === N, "but not to a villager standing by");
  // against a wall
  seen.length = 0;
  for (let y = 64; y < 70; y++) for (let x = -4; x < 6; x++) setBlock(over, x, y, 12, "minecraft:stone");
  const near = Array.from({ length: 8 }, (_, k) => mob("minecraft:zombie", { x: -3 + k, y: 64, z: 10 }));
  const total = () => near.reduce((n, e) => n + 20 - hp(e), 0);
  p.location = { ...HERE };
  for (let i = 0; i < 6; i++) {
    take({ shatter: 1, force: 3 }, ["gold", 1]);
    shoot(-16);
  }
  trace("against a wall", total(), near.map((e) => hp(e)));
  check(seen.length === 30 && total() > 0 && total() % 2.5 === 0, `on a wall it does so too; Force isn't for the splinters (2.5 each, ${total()} in all)`);
  gone(...near);
  // resin, with its splinters
  // (none of them right in the way)
  const some = [-3, -2, -1, 2, 3, 4].map((x) => mob("minecraft:zombie", { x, y: 64, z: 10 }));
  for (let i = 0; i < 3; i++) {
    take({ shatter: 1 }, ["resin", 1]);
    shoot(-3);
  }
  check(some.some((e) => Stuck.stuck(e)), "and resin's splinters stick too");
  runTicks(41);
  check(!some.some((e) => Stuck.stuck(e)), "for half as long");
  gone(...some);
  for (let y = 64; y < 70; y++) for (let x = -4; x < 6; x++) setBlock(over, x, y, 12, "minecraft:air");
  // both: it bounces as often as it may, and breaks at the end
  seen.length = 0;
  take({ shatter: 1, ricochet: 2 }, ["copper", 1]);
  landed.length = 0;
  shoot(20);
  check(landed.length === 3 && seen.length === 5, "with Ricochet as well, it breaks at the last of its bounces");
  over.spawnParticle = draw;
}

console.log("== wear");
{
  take({}, ["copper", 64]);
  const d = () => sling()?.getComponent("minecraft:durability");
  const was = d().damage;
  shoot();
  shoot();
  check(d().damage === was + 2 && d().maxDurability === 250, `each shot wears it a little (${d().damage} of ${d().maxDurability})`);
  const it = sling();
  const c = it.getComponent("minecraft:durability");
  c.damage = 249;
  bag.setItem(0, it);
  log.messages.length = 0;
  log.sounds.length = 0;
  shoot();
  check(!sling() && /It broke!/.test(log.messages.join()) && log.sounds.includes("random.break"), "till it breaks");
}

console.log("== its enchants");
/** Presses the first button that says one of these. */
const pressed = (...texts) => (form) => {
  const buttons = form.items.filter((i) => i.type === "button").map((b) => plain(b.text));
  for (const text of texts) {
    const i = buttons.findIndex((b) => b.includes(text));
    if (i >= 0) return { canceled: false, selection: i };
  }
  return { canceled: true };
};
const at = (x, z, id) => {
  setBlock(over, x, 64, z, id);
  return over.getBlock({ x, y: 64, z });
};
/** Somebody taps a block with what's in their hand: is that kept from the game? */
function taps(block) {
  const ev = { block, player: p, itemStack: sling(), cancel: false };
  world.beforeEvents.playerInteractWithBlock.fire(ev);
  return ev.cancel;
}
{
  check(E.SLING.join() === "force,ricochet,shatter" && E.ENCHANTS.force.max === 3 && E.ENCHANTS.ricochet.max === 4 && E.ENCHANTS.shatter.max === 1, "Force I to III, Ricochet I to IV, and Shatter");
  check(E.label("shatter", 1) === "Shatter" && E.label("ricochet", 4) === "Ricochet IV", "what has one level only goes without a number");
  const it = E.write(new ItemStack(S.ITEM, 1), { force: 2, ricochet: 4, shatter: 1 });
  check(JSON.stringify(E.read(it)) === '{"force":2,"ricochet":4,"shatter":1}', `a slingshot carries all three at once (${it.getLore().map(plain).slice(0, 3).join(", ")})`);
  check(!E.fits("force", new ItemStack("minecraft:bow", 1)) && !E.fits("electrical", it) && E.fits("shatter", it), "they go on a slingshot and nothing else, and nothing else of the Nether's goes on it");

  clear();
  bag.setItem(0, new ItemStack(S.ITEM, 1));
  p.level = 30;
  runTicks(2);
  const table = at(3, 0, "minecraft:enchanting_table");
  p.location = { x: 2.5, y: 64, z: 0.5 };
  p.selectedSlotIndex = 5;
  bag.setItem(5, new ItemStack("minecraft:iron_sword", 1));
  check(!(() => {
    const ev = { block: table, player: p, itemStack: bag.getItem(5), cancel: false };
    world.beforeEvents.playerInteractWithBlock.fire(ev);
    return ev.cancel;
  })(), "an ordinary enchanting table stays the game's own for everything else");
  p.selectedSlotIndex = 0;
  bag.setItem(5, new ItemStack("minecraft:lapis_lazuli", 20));
  ui.answer = pressed("Ricochet II", "Ricochet");
  check(taps(table), "tapped with a slingshot in hand, it opens this pack's menu");
  await settle(3);
  await settle(3);
  const now = E.read(sling());
  check(now.ricochet === 2 && p.level === 30 - T.PRICE.ricochet[1] && bag.getItem(5).amount === 14, `and puts Ricochet II on it, for ${T.PRICE.ricochet[1]} levels and 6 lapis lazuli (${JSON.stringify(now)}, ${p.level} left)`);
  runTicks(20);
  ui.answer = pressed("own screen");
  const first = taps(table);
  await settle(3);
  runTicks(20);
  check(first && !taps(table), "the table's own screen is a button away, for Unbreaking and Mending");
  runTicks(T.CFG.pass + 20);
  check(taps(table), "(for a while)");
  await settle(3);
  p.isSneaking = true;
  check(!taps(table), "or crouch");
  p.isSneaking = false;
  runTicks(20);

  // the books
  const names = readFileSync(join(root, "packs/ZombieTitan_RP/texts/en_US.lang"), "utf8");
  check(names.includes("item.zt:enchanted_book_shatter_1.name=Enchanted Book (Shatter)") && names.includes("(Force III)") && names.includes("(Ricochet IV)"), "they're had as books as well");
  clear();
  bag.setItem(0, new ItemStack(S.ITEM, 1));
  bag.setItem(1, new ItemStack(E.bookId("shatter", 1), 1));
  check(T.merges(p).length === 1 && T.merges(p)[0].id === "shatter", "a book goes on a slingshot at an anvil");
  const luck = Math.random;
  Math.random = () => 0.001;
  const before = log.items.length;
  const z = mob("minecraft:zombie", { x: 5.5, y: 64, z: 5.5 });
  world.afterEvents.entityDie.fire({ deadEntity: z, damageSource: { cause: "entityAttack", damagingEntity: p } });
  Math.random = luck;
  const what = log.items.slice(before).map(([id]) => id).find((id) => E.bookOf(id));
  check(E.SLING.includes(E.bookOf(what)?.id), `a monster of the Overworld may leave one (${what})`);
  const chests = new Set();
  for (let i = 0; i < 400; i++) chests.add(E.bookOf(E.found(3).typeId).id);
  check(!E.SLING.some((id) => chests.has(id)), "what's found in the Nether is never one of these");
  check(Tower.LOOT.slice(0, 3).every((f) => f.some.some((r) => r[0] === "sling_book")), "and the Dungeon Tower's first chests may hold one");
}

console.log("== all in all");
check(!S.state.flying.size && !S.state.bursts.size && !Stuck.stuckOnes().size, `nothing's left behind (${S.state.flying.size}, ${S.state.bursts.size}, ${Stuck.stuckOnes().size})`);
check(!warnings.length, `nothing went wrong in the scripts (${[...new Set(warnings)].slice(0, 3).join(" | ")})`);
console.log(failures ? `${failures} FAILED` : "all well");
process.exit(failures ? 1 : 0);
