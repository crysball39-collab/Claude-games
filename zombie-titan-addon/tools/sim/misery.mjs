// The Soul of Misery, which Asmodeus leaves (soul_of_misery.js), in a player's hands: what it does as the Soul of Blight does, but harder; its
// rings of Devilstars; its Hellshield; and what it does for whoever has it on them.
//   node tools/sim/run.mjs misery          ZT_TRACE=1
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
const Soul = await import("./scripts/soul_of_misery.js");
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
  s.ready = [0, 0, 0, 0, 0, 0];
  s.lastUse = -99;
  world.afterEvents.itemUse.fire({ source: p, itemStack: hand.Mainhand });
}
const SHOTS = ["zt:blight_rocket", "zt:chaos_ray"];
const Blight = await import("./scripts/soul_of_blight.js");

console.log("in the hand");
{
  const n = log.messages.length;
  hold(new ItemStack(Soul.ITEM, 1));
  runTicks(25);
  const lore = hand.Mainhand.getLore();
  check(said(n, /Soul of Misery.*Devil Gatling/s) && lore.length >= 8 && lore.length <= 20 && lore.every((l) => l.length <= 50), `it says what it does (${lore.length} lines)`);
  check(Soul.MODES.every((m) => lore.some((l) => l.includes(m))), "all six of them");
  const modes = [];
  for (let k = 0; k < 6; k++) {
    p.isSneaking = true;
    runTicks(2);
    p.isSneaking = false;
    runTicks(2);
    modes.push(Soul.state(p).mode);
  }
  check(modes.join() === "1,2,3,4,5,0", "crouching goes through them, one after the other, and round again");
  const mine = Object.keys(pack("ZombieTitan_RP/animations/soul_of_misery.animation.json").animations);
  const theirs = Object.keys(pack("ZombieTitan_RP/animations/soul_of_blight.animation.json").animations);
  const from = log.animations.length;
  for (let k = 0; k < 6; k++) {
    cast(k);
    runTicks(90);
  }
  const shown = log.animations.slice(from).map(String).join(" ");
  check([...mine, ...theirs].every((m) => shown.includes(m)), "each of them has its own move");
  check(!SHOTS.some((id) => all(id).length), "with nobody about, it harms nobody, and nothing's left of it");
  const more = ["gunDamage", "rockets", "rocketDamage", "rayDamage", "crushDamage", "crushWide"];
  check(more.every((k) => Soul.CFG[k] >= Blight.CFG[k] * 1.25), "what the Soul of Blight does, it does harder: " + more.map((k) => `${k} ${Blight.CFG[k]} -> ${Soul.CFG[k]}`).join(", "));
}
runTicks(160);

console.log("what both of them do");
{
  const foe = put("minecraft:husk", 14.5, 0.5);
  const friend = put("minecraft:villager_v2", 7.5, 0.5);
  look({ x: 14.5, y: 65, z: 0.5 });
  cast(0);
  pass(70);
  check(foe.damageTaken === 6 * CFG.gunDamage && foe.effectInfo?.wither, `Devil Gatling: ${foe.damageTaken} damage in two and a half seconds, and it withers`);
  foe.damageTaken = 0;
  const seen = new Set();
  cast(1);
  pass(110, () => all("zt:blight_rocket").forEach((o) => seen.add(o.id)));
  check(seen.size === 8 && foe.damageTaken >= 7 * CFG.rocketDamage && !all("zt:blight_rocket").length, `Rocket Salvo: ${seen.size} of them, ${foe.damageTaken} damage`);
  foe.damageTaken = 0;
  let on = 0;
  let thick = 0;
  cast(2);
  pass(90, () => {
    const r = all("zt:chaos_ray")[0];
    if (!r) return;
    on++;
    thick = Math.max(thick, r.props["zt:thick"]);
  });
  check(on >= CFG.rayTicks - 2 && thick === CFG.rayThick && foe.damageTaken >= 6 * CFG.rayDamage && !all("zt:chaos_ray").length, `Misery Ray: ${foe.damageTaken} damage in ${(on / 20).toFixed(1)} seconds`);
  foe.damageTaken = 0;
  cast(3);
  pass(50);
  check(foe.damageTaken === CFG.crushDamage, `Mind Crush: ${foe.damageTaken}`);
  check(friend.damageTaken === 0 && !friend.effectInfo?.wither, "and the villager who stands before it has nothing to fear");
  clear();
}

console.log("Devilstar Stream");
{
  // at every distance and on every side
  const foes = [[6, 0], [0, 9], [-12, 3], [4, -16], [-9, -22]].map(([x, z]) => put("minecraft:husk", x + 0.5, z + 0.5));
  const friend = put("minecraft:villager_v2", 3.5, 2.5);
  const far = put("minecraft:husk", 44.5, 0.5);
  const drawn = log.particles.length;
  cast(4);
  pass(80);
  check(log.particles.slice(drawn).filter((id) => id === "zt:devilstar").length === CFG.rings * CFG.stars, `${CFG.rings} rings of ${CFG.stars} stars`);
  trace(foes.map((f) => f.damageTaken));
  check(foes.every((f) => f.damageTaken <= CFG.rings * CFG.starDamage) && foes.filter((f) => f.damageTaken).length >= 3 && foes[0].damageTaken >= 2 * CFG.starDamage, `they cut what's about, the more the nearer it is (${foes.map((f) => f.damageTaken).join(", ")})`);
  check(foes.filter((f) => f.damageTaken).every((f) => f.effectInfo?.wither), "and wither it");
  check(!friend.damageTaken && !far.damageTaken, "but no villager, nor who's further off than they go");
  clear();
  const hid = put("minecraft:husk", 6.5, 0.5);
  for (let y = 64; y < 68; y++) for (let z = -6; z < 7; z++) setBlock(over, 4, y, z, "minecraft:obsidian");
  cast(4);
  pass(80);
  check(!hid.damageTaken, "nor anybody behind a wall");
  for (let y = 64; y < 68; y++) for (let z = -6; z < 7; z++) setBlock(over, 4, y, z, "minecraft:air");
  clear();
  const titan = titanAt(20.5);
  titan.damageTaken = 0;
  cast(4);
  pass(80);
  check(titan.damageTaken >= 3 * CFG.starDamage, `a titan's legs are wide enough for all of them (${titan.damageTaken})`);
  clear();
}

console.log("Hellshield");
{
  const hp = p.getComponent("minecraft:health");
  const zombie = put("minecraft:zombie", 1.9, 0.5);
  const archer = put("minecraft:skeleton", 14.5, 0.5);
  hp.setCurrentValue(6);
  // (they've drunk something already)
  p.addEffect("resistance", 1000, { amplifier: 0 });
  const from = NOW();
  cast(5);
  let least = 99;
  let up = 0;
  let shells = log.particles.length;
  const was = zombie.knockbacks.length;
  const shot = archer.knockbacks.length;
  const sounds = log.sounds.length;
  runTicks(200, () => {
    const t = NOW() - from;
    if (t === 20) for (const id of ["resistance", "regeneration"]) p.removeEffect(id);
    if (t % 10 === 0 && t > 0 && t < CFG.shieldTicks && t !== 20) {
      p.applyDamage(15, { cause: "entityAttack", damagingEntity: zombie });
      world.afterEvents.entityHitEntity.fire({ damagingEntity: t % 20 ? zombie : archer, hitEntity: p });
    }
    if (t <= CFG.shieldTicks) least = Math.min(least, hp.currentValue);
    if (Soul.states.shields.size) up = t;
    return !Soul.states.shields.size;
  });
  check(least >= 6 && Math.abs(up - CFG.shieldTicks) < 3, `for ${(up / 20).toFixed(1)} seconds nothing hurts them, whatever's taken from them meanwhile (${least} health at the least)`);
  check(hp.currentValue === 20, "and they get better");
  check(zombie.knockbacks.length > was && archer.knockbacks.length === shot, "whoever strikes them is thrown back (but not who's far off)");
  check(log.sounds.slice(sounds).includes("zt.soul_of_misery.glance") && log.particles.slice(shells).filter((id) => id === "zt:misery_shell").length > 30, "one sees and hears it");
  const left = p.getEffect("resistance");
  check(left?.amplifier === 0 && Math.abs(left.duration - (1000 - CFG.shieldTicks)) < 5, `what they'd drunk before goes on (${left?.duration} ticks left of it)`);
  p.removeEffect("resistance");
  p.applyDamage(5, { cause: "entityAttack", damagingEntity: zombie });
  check(hp.currentValue === 15, "and then they can be hurt again");
  const n = log.messages.length;
  Soul.state(p).lastUse = -99;
  Soul.onUse(p);
  check(said(n, /Hellshield recharging/) && !Soul.states.shields.size, "it has to rest");
  // it doesn't need it in the hand, and it ends with them
  cast(5);
  runTicks(5);
  hold(undefined);
  runTicks(20);
  const on = Soul.states.shields.size;
  p.applyDamage(5, { cause: "entityAttack", damagingEntity: zombie });
  check(on === 1 && hp.currentValue >= 15, "it goes on with something else in the hand");
  world.afterEvents.entityDie.fire({ deadEntity: p, damageSource: { cause: "void" } });
  check(!Soul.states.shields.size, "and ends if the player dies");
  for (const id of ["resistance", "fire_resistance"]) p.removeEffect(id);
  clear();
}

console.log("on them");
{
  hold(undefined);
  const sick = () => {
    p.addEffect("poison", 200, { amplifier: 1 });
    p.addEffect("wither", 200, { amplifier: 1 });
    runTicks(12);
    return [!!p.getEffect("poison"), !!p.getEffect("wither")].join();
  };
  check(sick() === "true,true", "(without it, one's sick)");
  bag.setItem(5, new ItemStack(Soul.ITEM, 1));
  check(sick() === "false,false", "on the hotbar, it keeps poison and withering away");
  bag.setItem(5, undefined);
}
check(warnings.length === 0, "no warnings" + (warnings.length ? ": " + warnings.slice(0, 3).join(" | ") : ""));
process.exit(failures ? 1 : 0);
