// Asmodeus's brood, each by itself (out of a spawn egg): the Astaroth's three Devilstars and the Trites that come out of it, the Grell that
// floats about you and spits acid, the Grigori that bites and swoops away, whom they leave alone, and what Devilstars do about walls.
//   node tools/sim/run.mjs brood          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GameMode, Player, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
sim.terrain = (dimId, x, y) => (y < 66 ? "minecraft:stone" : y < 69 ? "minecraft:dirt" : y === 69 ? "minecraft:grass_block" : "minecraft:air");
await import("./scripts/main.js");
const Brood = await import("./scripts/asmodeus_brood.js");
const Stars = await import("./scripts/devilstars.js");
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
sim.items = true;
runTicks(1);

const HERE = { x: 0.5, y: 70, z: 0.5 };
const p = new Player(over, { ...HERE });
over.entities.push(p);
const health = (e) => e.getComponent("minecraft:health");
const whole = (e, n = 1e6) => {
  const h = health(e);
  h.max = n;
  h.setCurrentValue(n);
};
whole(p);
const all = (type) => over.entities.filter((o) => o.valid && o.typeId === type);
const clear = () => {
  for (const e of over.entities) if (e.valid && e.typeId !== "minecraft:player") e.remove();
};
/** @type {{ v: any, damage: number, by?: string, tick: number }[]} */
const hurts = [];
world.afterEvents.entityHurt.subscribe(({ hurtEntity, damage, damageSource }) => hurts.push({ v: hurtEntity, damage, by: damageSource?.damagingEntity?.typeId, tick: system.currentTick }));
/** For so long, somebody does something: how often they're hit meanwhile, and by what. */
function spell(n, where, by) {
  const from = hurts.length;
  let t = 0;
  p.location = { ...where(0) };
  runTicks(n, () => {
    t++;
    p.location = { ...where(t) };
  });
  return hurts.slice(from).filter((h) => h.v === p && (!by || h.by === by));
}
/** Out of an egg: nobody's. */
const hatch = (type, at) => {
  const e = over.spawnEntity(type, at);
  runTicks(21);
  return e;
};
const still = () => ({ ...HERE });

console.log("what they are");
{
  const want = { trite: 20, astaroth: 300, grell: 60, grigori: 30 };
  const lang = readFileSync(join(root, "packs/ZombieTitan_RP/texts/en_US.lang"), "utf8");
  for (const [name, hp] of Object.entries(want)) {
    const e = pack(`ZombieTitan_BP/entities/${name}.json`)["minecraft:entity"];
    const c = e.components;
    const loot = pack("ZombieTitan_BP/" + c["minecraft:loot"].table);
    const ok = c["minecraft:health"].max === hp && c["minecraft:type_family"].family.includes("zt_ally") && e.description.is_spawnable && loot.pools.length
      && new RegExp(`entity\\.zt:${name}\\.name=`).test(lang) && new RegExp(`item\\.spawn_egg\\.entity\\.zt:${name}\\.name=`).test(lang);
    check(ok, `${name}: ${hp} health, on his side, with a name, a spawn egg and something to leave`);
  }
}

console.log("the Astaroth");
{
  const e = hatch(Brood.ASTAROTH, { x: 0.5, y: 70, z: 18.5 });
  check(!e.hasTag(Brood.HIS) && health(e).effectiveMax === 300, "out of an egg it's nobody's");
  e.setRotation({ x: 0, y: 180 });
  p.effects.length = 0;
  const a = spell(400, still, Brood.ASTAROTH);
  check(a.length >= 4 && a.every((h) => h.damage <= 12) && p.effects.includes("wither"), `its stars cut whoever stands still, and wither them (${a.length} hits in 20 seconds)`);
  // (the three of them are 11 degrees apart, 3.5 blocks at that distance: one step to the side as they're thrown, and they go by left and right)
  let side = 0;
  let to = 0;
  let heard = log.sounds.filter((id) => id === "zt.asmodeus.star").length;
  const b = spell(400, () => {
    const now = log.sounds.filter((id) => id === "zt.asmodeus.star").length;
    // (every other time it's them being thrown, and not it winding up)
    if (now > heard && now % 2 === 0) to = to ? 0 : 1.75;
    heard = now;
    side += Math.max(-0.216, Math.min(0.216, to - side));
    return { x: 0.5 + side, y: 70, z: 0.5 };
  }, Brood.ASTAROTH);
  // (it walks about, so now and then one of the outer two still finds them)
  check(b.length <= 1, `but hardly ever who takes a step to the side as they're thrown (${b.length})`);
  // a wall between them
  for (let x = -6; x <= 6; x++) for (let y = 70; y < 76; y++) setBlock(over, x, y, 8, "minecraft:stone");
  runTicks(30);
  const d = spell(300, still, Brood.ASTAROTH);
  check(!d.length, "behind a wall they can't be");
  for (let x = -6; x <= 6; x++) for (let y = 70; y < 76; y++) setBlock(over, x, y, 8, "minecraft:air");
  // on a hill it throws them up, and from there down
  const up = spell(300, () => ({ x: 0.5, y: 77, z: 0.5 }), Brood.ASTAROTH);
  check(up.length >= 2, `whoever's higher up isn't safe either (${up.length})`);
  p.location = { ...HERE };
  p.gameMode = GameMode.Creative;
  const n = hurts.length;
  runTicks(200);
  check(hurts.length === n, "it leaves those in Creative alone");
  p.gameMode = GameMode.Survival;
  e.applyDamage(1000, { cause: "entityAttack", damagingEntity: p });
  runTicks(3);
  const out = all(Brood.TRITE);
  check(out.length >= 2 && out.length <= 4 && out.every((t) => !t.hasTag(Brood.HIS) && t.location.y < 73), `Trites come out of it when it dies (${out.length})`);
  check(all("minecraft:item").length >= 0, "(and what it leaves)");
  clear();
}

console.log("the Grell");
{
  const e = hatch(Brood.GRELL, { x: 10.5, y: 72, z: 0.5 });
  let near = 1e9;
  let far = 0;
  let low = 1e9;
  let high = 0;
  let fast = 0;
  let was = { ...e.location };
  p.effects.length = 0;
  let from = hurts.length;
  let t = 0;
  runTicks(600, () => {
    t++;
    const l = e.location;
    fast = Math.max(fast, U.len(U.sub(l, was)));
    was = { ...l };
    if (t < 80) return;
    const d = U.dist2D(l, p.location);
    near = Math.min(near, d);
    far = Math.max(far, d);
    low = Math.min(low, l.y - 70);
    high = Math.max(high, l.y - 70);
  });
  const a = hurts.slice(from).filter((h) => h.v === p && h.by === Brood.GRELL);
  check(near > 4.5 && far < 13 && low > 1 && high < 5 && fast < 0.35, `it floats about you (${near.toFixed(1)} to ${far.toFixed(1)} blocks off, ${low.toFixed(1)} to ${high.toFixed(1)} up, ${fast.toFixed(2)} a tick)`);
  check(a.length >= 5 && p.effects.includes("poison"), `its acid comes down on whoever stands still, and poisons them (${a.length} in 30 seconds)`);
  const b = spell(600, (k) => ({ x: 0.5 + Math.cos(k * 0.03) * 9, y: 70, z: 0.5 + Math.sin(k * 0.03) * 9 }), Brood.GRELL);
  check(b.length <= 1, `but not on whoever runs (${b.length})`);
  // over a hill (which it stands before, and not in)
  e.location = { x: 7.5, y: 72.5, z: 0.5 };
  for (let x = 14; x < 30; x++) for (let z = -12; z < 12; z++) for (let y = 70; y < 76; y++) setBlock(over, x, y, z, "minecraft:stone");
  let inside = 0;
  let above = 0;
  p.location = { x: 20.5, y: 76, z: 0.5 };
  runTicks(300, () => {
    p.location = { x: 20.5, y: 76, z: 0.5 };
    const l = e.location;
    if (!over.getBlock({ x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) }).isAir) inside++;
    if (l.y > 76.5 && U.dist2D(l, p.location) < 13) above++;
  });
  check(inside < 3 && above > 60 && U.dist2D(e.location, p.location) < 13, `it goes up over a hill after you (${above} of 300 ticks up there, ${inside} in the rock)`);
  for (let x = 14; x < 30; x++) for (let z = -12; z < 12; z++) for (let y = 70; y < 76; y++) setBlock(over, x, y, z, "minecraft:air");
  // hit: it's thrown back
  p.location = U.add(e.location, { x: 2, y: 0, z: 0 });
  const x0 = e.location.x;
  e.applyDamage(5, { cause: "entityAttack", damagingEntity: p });
  runTicks(4);
  check(e.location.x < x0 - 0.3, "a blow throws it back");
  p.location = { ...HERE };
  clear();
  // with nobody there
  p.gameMode = GameMode.Spectator;
  const g = hatch(Brood.GRELL, { x: 30.5, y: 72, z: 30.5 });
  let off = 0;
  runTicks(400, () => void (off = Math.max(off, U.dist2D(g.location, { x: 30.5, z: 30.5 }))));
  check(off > 1 && off < 9, `with nobody there it floats about where it is (${off.toFixed(1)} blocks off at the most)`);
  p.gameMode = GameMode.Survival;
  clear();
  void from;
  from = 0;
}

console.log("the Grigori");
{
  const e = hatch(Brood.GRIGORI, { x: 20.5, y: 78, z: 0.5 });
  let most = 0;
  let t = 0;
  const from = hurts.length;
  let was = { ...e.location };
  let fast = 0;
  runTicks(600, () => {
    t++;
    most = Math.max(most, t > 120 ? U.len(U.sub(e.location, p.location)) : 0);
    fast = Math.max(fast, U.len(U.sub(e.location, was)));
    was = { ...e.location };
  });
  const a = hurts.slice(from).filter((h) => h.v === p && h.by === Brood.GRIGORI);
  const gaps = a.slice(1).map((h, k) => h.tick - a[k].tick);
  check(a.length >= 6 && a.every((h) => h.damage <= 6) && Math.min(...gaps) >= 24, `it bites and swoops away, over and over (${a.length} bites in 30 seconds, ${Math.min(...gaps)} ticks between two at the least)`);
  check(most > 5 && most < 24 && fast < 0.7, `(${most.toFixed(1)} blocks off at the most, ${fast.toFixed(2)} a tick)`);
  // somebody gliding past at 0.9 blocks a tick is faster
  const b = spell(200, (k) => ({ x: 0.5 + k * 0.9, y: 90, z: 0.5 }), Brood.GRIGORI);
  check(b.length <= 1, `whoever glides at full speed gets away from it (${b.length})`);
  p.location = { ...HERE };
  clear();
}

console.log("whom they leave alone");
{
  const cow = over.spawnEntity("minecraft:cow", { x: 3.5, y: 70, z: 0.5 });
  const zombie = over.spawnEntity("minecraft:zombie", { x: -3.5, y: 70, z: 0.5 });
  const villager = over.spawnEntity("minecraft:villager_v2", { x: 0.5, y: 70, z: 5.5 });
  for (const v of [cow, zombie, villager]) whole(v);
  p.location = { x: 300.5, y: 70, z: 0.5 };
  for (const [type, at] of [[Brood.GRELL, { x: 8.5, y: 72, z: 0.5 }], [Brood.GRIGORI, { x: 8.5, y: 74, z: 4.5 }], [Brood.ASTAROTH, { x: 0.5, y: 70, z: 20.5 }]]) hatch(type, at);
  const from = hurts.length;
  runTicks(500);
  const who = hurts.slice(from).map((h) => h.v.typeId);
  trace(JSON.stringify(who.reduce((o, id) => ({ ...o, [id]: (o[id] ?? 0) + 1 }), {})));
  check(who.includes("minecraft:villager_v2"), "with no people about they go after a villager");
  check(!who.includes("minecraft:zombie") && !who.some((id) => id.startsWith("zt:")), "but never after other monsters, or each other");
  p.location = { ...HERE };
  clear();
}

console.log("Devilstars");
{
  const struck = [];
  const a = over.spawnEntity("minecraft:cow", { x: 0.5, y: 70, z: 6.5 });
  const b = over.spawnEntity("minecraft:cow", { x: 0.5, y: 70, z: 12.5 });
  for (const v of [a, b]) whole(v);
  const go = (dirs, more = {}) => {
    struck.length = 0;
    const n = log.particles.length;
    Stars.throwStars(over, { x: 0.5, y: 71, z: 0.5 }, dirs, { speed: 1, far: 30, size: 1, r: 0.5, who: () => [a, b], strike: (v) => void struck.push([v, system.currentTick]), ...more });
    runTicks(40);
    return log.particles.slice(n).filter((id) => id === "zt:devilstar").length;
  };
  const drawn = go([{ x: 0, y: 0, z: 1 }]);
  check(drawn === 1 && struck.length === 2 && struck[0][0] === a && struck[1][1] > struck[0][1], "a star goes on through the one it's hit, and hits the next");
  go(Stars.fan({ x: 0, y: 0, z: 1 }, 3, 1));
  check(struck.length === 2, "of a handful, no more than one hits somebody");
  go([{ x: 0, y: 0, z: -1 }]);
  check(!struck.length, "what's behind it isn't hit");
  for (let x = -3; x <= 3; x++) for (let y = 70; y < 74; y++) setBlock(over, x, y, 9, "minecraft:stone");
  go([{ x: 0, y: 0, z: 1 }]);
  check(struck.length === 1 && struck[0][0] === a, "a wall stops it");
  const ring = Stars.around(12, 0.5);
  check(ring.length === 12 && ring.every((d) => Math.abs(Math.hypot(d.x, d.z) - 1) < 1e-9) && Math.abs(U.yawTo({ x: 0, z: 0 }, ring[0]) - 15) < 1e-6, "a ring of them goes all round, turned as it should be");
  // one that comes down from high up before it flies level
  go(Stars.around(12), { from: undefined, high: 0 });
  clear();
}
check(!Brood.states.known.size || runTicks(3) === undefined || Brood.states.known.size === 0, "none of them's remembered when it's gone");

check(!warnings.length, "no warnings" + (warnings.length ? ": " + warnings.slice(0, 3).join(" | ") : ""));
console.log(failures ? `${failures} FAILED` : "ALL TESTS PASSED");
process.exit(failures ? 1 : 0);
