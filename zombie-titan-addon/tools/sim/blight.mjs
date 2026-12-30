// The Soul of Blight, which Osmatron leaves (soul_of_blight.js), in a player's hands: its four abilities, whom they hurt
// and whom they don't, and what it does for whoever has it on them.
//   node tools/sim/run.mjs blight          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ItemStack, Player, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
sim.terrain = (_, x, y, z) => (y < 64 ? "minecraft:stone" : "minecraft:air");
await import("./scripts/main.js");
const Soul = await import("./scripts/soul_of_blight.js");
const C = await import("./scripts/titan_common.js");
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
const CFG = Soul.CFG;

/** As in the game: for half a second after a blow, only what the next is harder by counts. */
function tender(e) {
  const raw = e.applyDamage.bind(e);
  let at = -99;
  let by = 0;
  e.applyDamage = (n, o) => {
    const now = NOW();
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
const HERE = { x: 0.5, y: 64, z: 0.5 };
const p = new Player(over, { ...HERE });
over.entities.push(p);
// (up and down as well: the simulator's players only look round)
p.getViewDirection = () => {
  const f = U.forward(p.rotation.y);
  const down = p.rotation.x * U.DEG;
  return { x: f.x * Math.cos(down), y: -Math.sin(down), z: f.z * Math.cos(down) };
};
sim.items = true;
const hand = p.components["minecraft:equippable"].slots;
const bag = p.components["minecraft:inventory"].container;
const hold = (it) => {
  hand.Mainhand = it;
  bag.setItem(0, it);
};
const all = (type) => over.entities.filter((o) => o.valid && o.typeId === type);
/** (Colors and line breaks aside.) */
const said = (n, what) => log.messages.slice(n).some((m) => what.test(m.replace(/§./g, "").replace(/\n/g, " ")));
/** Somebody who stays where they're put, and never dies of it. @type {{ e: any, at: any }[]} */
const there = [];
function put(type, x, z, y = 64) {
  const e = tender(over.spawnEntity(type, { x, y, z }));
  e.damageTaken = 0;
  const hp = e.getComponent("minecraft:health");
  hp.max = Math.max(hp.max, 10000);
  hp.resetToMaxValue();
  there.push({ e, at: { x, y, z } });
  return e;
}
/** (And whoever a titan has called.) */
const clear = () => {
  there.length = 0;
  for (const e of over.entities) if (e !== p && e.valid) e.remove();
  runTicks(2);
};
/** So many ticks, with everybody kept where they are, and well. */
const pass = (n, each) => runTicks(n, () => {
  for (const { e, at } of there) {
    if (!e.valid) continue;
    e.getComponent("minecraft:health").resetToMaxValue();
    e.location = { ...at };
    // (a titan only stands there)
    const s = C.titans.get(e.id);
    if (s) s.cooldown = 1e9;
  }
  return each?.();
});
/** A titan, grown up, without his sword (he parries with it). */
function titanAt(x) {
  const e = put("zt:zombie_titan", x, 0.5);
  runTicks(300, () => C.titans.get(e.id)?.birthT > 1);
  C.titans.get(e.id).birthT = 1e6;
  runTicks(4);
  C.startAnim(e, C.titans.get(e.id), C.NONE);
  C.prop(e, C.titans.get(e.id), "zt:armed", false);
  pass(4);
  e.damageTaken = 0;
  return e;
}
/** The player looks at a place. */
function look(at) {
  const h = p.getHeadLocation();
  const d = U.norm(U.sub(at, h));
  p.rotation = { x: -Math.asin(d.y) * 57.29578, y: U.yawTo({ x: 0, y: 0, z: 0 }, d) };
}
/** One of its abilities, used at once. */
function cast(mode) {
  const s = Soul.state(p);
  s.mode = mode;
  s.ready = [0, 0, 0, 0];
  s.lastUse = -99;
  world.afterEvents.itemUse.fire({ source: p, itemStack: hand.Mainhand });
}
const SHOTS = ["zt:blight_rocket", "zt:blight_beam"];

console.log("in the hand");
{
  const n = log.messages.length;
  hold(new ItemStack(Soul.ITEM, 1));
  runTicks(25);
  check(said(n, /Soul of Blight.*Minigun/s) && hand.Mainhand.getLore().length === 6, "it says what it does");
  const modes = [];
  for (let k = 0; k < 4; k++) {
    const m = log.messages.length;
    p.isSneaking = true;
    runTicks(2);
    p.isSneaking = false;
    runTicks(2);
    const mode = Soul.state(p).mode;
    modes.push(mode);
    check(said(m, new RegExp(Soul.MODES[mode])), "crouching switches to " + Soul.MODES[mode]);
  }
  check(modes.join() === "1,2,3,0", "one after the other, and round again");
  const moves = Object.keys(pack("ZombieTitan_RP/animations/soul_of_blight.animation.json").animations);
  const from = log.animations.length;
  for (let k = 0; k < 4; k++) {
    cast(k);
    runTicks(90);
  }
  const shown = log.animations.slice(from).map((a) => a.name ?? a.id ?? a.animation ?? String(a)).join(" ");
  check(moves.length === 4 && moves.every((m) => shown.includes(m)), "each of them has its own move");
  check(!SHOTS.some((id) => all(id).length), "with nobody about, it harms nobody, and nothing's left of it");
}

console.log("Minigun");
{
  const foe = put("minecraft:husk", 14.5, 0.5);
  const behind = put("minecraft:husk", 18.5, 0.5);
  const friend = put("minecraft:villager_v2", 7.5, 0.5);
  look({ x: 14.5, y: 65, z: 0.5 });
  const m = log.particles.length;
  cast(0);
  pass(70);
  check(foe.damageTaken === 6 * CFG.gunDamage, `${foe.damageTaken} damage in two and a half seconds`);
  check(behind.damageTaken === 0 && friend.damageTaken === 0, "to the first that's in the way: neither to who's behind it, nor to a villager before it");
  check(log.particles.slice(m).filter((x) => x === "zt:osma_tracer").length >= 20, "and one sees it");
  const n = log.messages.length;
  Soul.state(p).lastUse = -99;
  Soul.onUse(p);
  check(said(n, /Minigun recharging/), "then it has to rest");
  // a wall, and then somebody very big
  foe.damageTaken = 0;
  for (let y = 64; y < 70; y++) for (let z = -3; z < 4; z++) setBlock(over, 10, y, z, "minecraft:obsidian");
  cast(0);
  pass(70);
  check(foe.damageTaken === 0, "not through a wall");
  for (let y = 64; y < 70; y++) for (let z = -3; z < 4; z++) setBlock(over, 10, y, z, "minecraft:air");
  clear();
  const titan = titanAt(24.5);
  for (const y of [66, 90]) {
    titan.damageTaken = 0;
    look({ x: 24.5, y, z: 0.5 });
    cast(0);
    pass(70);
    check(titan.damageTaken > 5 * CFG.gunDamage, `a titan's hit ${y < 70 ? "in the legs" : "in the head"} as well (${titan.damageTaken})`);
  }
  clear();
}

console.log("Rocket Salvo");
{
  const foes = [put("minecraft:husk", 22.5, 0.5), put("minecraft:husk", 20.5, 9.5), put("minecraft:husk", 20.5, -8.5)];
  const friend = put("minecraft:villager_v2", 22.5, 2.5);
  look({ x: 22.5, y: 65, z: 0.5 });
  const seen = new Set();
  cast(1);
  let long = 0;
  pass(110, () => {
    for (const o of all("zt:blight_rocket")) seen.add(o.id);
    if (all("zt:blight_rocket").length) long++;
  });
  trace(foes.map((f) => f.damageTaken), long);
  check(seen.size === CFG.rockets && !all("zt:blight_rocket").length, `six of them, all gone in ${(long / 20).toFixed(1)} seconds`);
  check(foes.every((f) => f.damageTaken >= 1.5 * CFG.rocketDamage), `they find their way to all three (${foes.map((f) => f.damageTaken).join(", ")})`);
  check(friend.damageTaken === 0, "and don't harm a villager who stands beside one");
  clear();
  // all six at one
  const one = put("minecraft:husk", 22.5, 0.5);
  cast(1);
  pass(110);
  check(one.damageTaken >= 5 * CFG.rocketDamage, `at a single one, every one of them's felt (${one.damageTaken})`);
  clear();
  // somebody very big, and at the ground where there's nobody
  const titan = titanAt(30.5);
  titan.damageTaken = 0;
  look({ x: 30.5, y: 88, z: 0.5 });
  cast(1);
  pass(110);
  check(titan.damageTaken >= 5 * CFG.rocketDamage, `a titan (${titan.damageTaken})`);
  clear();
  look({ x: 16.5, y: 64, z: 0.5 });
  const late = put("minecraft:husk", 16.5, 30.5);
  const m = log.particles.length;
  cast(1);
  pass(110);
  check(log.particles.slice(m).filter((x) => x === "zt:osma_blast").length === 6 && late.damageTaken === 0, "with nothing there they come down where the player looks");
  clear();
}

console.log("Blight Ray");
{
  const foes = [put("minecraft:husk", 10.5, 0.5), put("minecraft:husk", 16.5, 0.5), put("minecraft:husk", 30.5, 0.5)];
  const side = put("minecraft:husk", 16.5, 4.5);
  const friend = put("minecraft:villager_v2", 7.5, 0.5);
  look({ x: 30.5, y: 65, z: 0.5 });
  let on = 0;
  cast(2);
  pass(90, () => {
    if (all("zt:blight_beam").length) on++;
  });
  check(on >= CFG.rayTicks - 2 && on <= CFG.rayTicks + 1 && !all("zt:blight_beam").length, `it lasts ${(on / 20).toFixed(1)} seconds`);
  check(foes.every((f) => f.damageTaken >= 6 * CFG.rayDamage), `it goes through all three (${foes.map((f) => f.damageTaken).join(", ")})`);
  check(foes.every((f) => f.effectInfo?.wither), "and withers them");
  check(side.damageTaken === 0 && friend.damageTaken === 0 && !friend.effectInfo?.wither, "not who's beside it, nor a villager");
  // it goes with the player's eyes, and stops as it's put away
  cast(2);
  pass(12);
  side.damageTaken = 0;
  look({ x: 16.5, y: 65, z: 4.5 });
  pass(20);
  check(side.damageTaken >= CFG.rayDamage, "it goes with the player's eyes");
  hold(undefined);
  pass(2);
  check(!all("zt:blight_beam").length, "put away, it stops");
  hold(new ItemStack(Soul.ITEM, 1));
  pass(4);
  cast(2);
  pass(10);
  const lit = all("zt:blight_beam").length;
  world.afterEvents.entityDie.fire({ deadEntity: p, damageSource: { cause: "fall" } });
  pass(1);
  check(lit === 1 && !all("zt:blight_beam").length, "and if the player dies, too");
  clear();
}

console.log("Mind Crush");
{
  const foes = [put("minecraft:husk", 20.5, 0.5), put("minecraft:husk", 24.5, 4.5), put("minecraft:zombie", 16.5, -4.5)];
  const outside = put("minecraft:husk", 33.5, 0.5);
  const friend = put("minecraft:villager_v2", 21.5, 3.5);
  look({ x: 20.5, y: 65, z: 0.5 });
  let lifted = 0;
  let when = 0;
  const from = NOW();
  cast(3);
  pass(50, () => {
    lifted = Math.max(lifted, foes.filter((f) => f.effectInfo?.levitation).length);
    if (friend.effectInfo?.levitation || outside.effectInfo?.levitation) lifted = 99;
    if (!when && foes.every((f) => f.damageTaken)) when = NOW() - from;
  });
  check(lifted === 3, "whoever's about the place the player looks at is lifted: the monsters");
  check(foes.every((f) => f.damageTaken === CFG.crushDamage) && Math.abs(when - CFG.crushSlam) < 3, `and thrown down after ${(when / 20).toFixed(1)} seconds: ${CFG.crushDamage} damage to each`);
  check(outside.damageTaken === 0 && friend.damageTaken === 0, "neither a villager there, nor who's further off");
  check(!foes.some((f) => f.effectInfo?.levitation), "and nobody's left hanging");
  // the ground, and put away in the middle of it
  look({ x: 18.5, y: 64, z: 2.5 });
  cast(3);
  pass(12);
  const up = foes.filter((f) => f.effectInfo?.levitation).length;
  hold(undefined);
  pass(2);
  check(up > 0 && !foes.some((f) => f.effectInfo?.levitation), "put away before they're thrown down, it lets go of them");
  hold(new ItemStack(Soul.ITEM, 1));
  pass(4);
  clear();
  const titan = titanAt(24.5);
  titan.damageTaken = 0;
  look({ x: 24.5, y: 80, z: 0.5 });
  cast(3);
  pass(50);
  check(titan.damageTaken >= CFG.crushDamage, `a titan's too heavy to lift, but feels it (${titan.damageTaken})`);
  clear();
}

console.log("on them");
{
  hold(undefined);
  const sick = () => {
    p.addEffect("poison", 200, { amplifier: 1 });
    p.addEffect("wither", 200, { amplifier: 1 });
    p.addEffect("speed", 200, { amplifier: 1 });
    runTicks(12);
    return [!!p.getEffect("poison"), !!p.getEffect("wither"), !!p.getEffect("speed")].join();
  };
  check(sick() === "true,true,true", "(without it, one's sick)");
  bag.setItem(5, new ItemStack(Soul.ITEM, 1));
  check(sick() === "false,false,true", "on the hotbar, it keeps poison and withering away, and nothing else");
  bag.setItem(5, undefined);
  bag.setItem(20, new ItemStack(Soul.ITEM, 1));
  check(sick() === "true,true,true", "(deep in the pack, it doesn't)");
  bag.setItem(20, undefined);
  hand.Offhand = new ItemStack(Soul.ITEM, 1);
  check(sick() === "false,false,true", "and in the other hand it does");
  hand.Offhand = undefined;
}
check(warnings.length === 0, "no warnings" + (warnings.length ? ": " + warnings.slice(0, 3).join(" | ") : ""));
process.exit(failures ? 1 : 0);
