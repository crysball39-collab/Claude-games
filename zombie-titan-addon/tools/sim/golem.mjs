// Ultima Iron Golem simulation: its birth; that it lets players be till one strikes it, one of its golems or
// a villager near it; every attack, and that none of them touches anybody else; its fist in the air, knocked
// back into its chest; the bare core, the Dark Fists on it, and hard blocks under its hammer; mending itself,
// and being broken off; its fury, its golems and their ranks; a fight with the other titans; its death, loot,
// and the Growth Serum on iron golems.
//   node tools/sim/run.mjs golem
import { ItemStack, log, Player, runTicks, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};

await import("./scripts/main.js");
const Golem = await import("./scripts/ultima_golem.js");
const Everest = await import("./scripts/everest.js");

const ow = world.getDimension("overworld");
// (no titan of its own accord)
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
let failures = 0;
function check(cond, msg) {
  if (cond) console.log("  ok   " + msg);
  else {
    failures++;
    console.log("  FAIL " + msg);
  }
}
function protect(p) {
  const hp = p.getComponent("minecraft:health");
  hp.max = 1e9;
  hp.setCurrentValue(1e9);
}
const hpOf = (e) => e.getComponent("minecraft:health").currentValue;
const setHp = (e, v) => e.getComponent("minecraft:health").setCurrentValue(v);
const since = (n) => log.messages.slice(n).join("\n").replace(/§./g, "");
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** a point `ahead` blocks in front of the titan and `side` blocks to its right, wherever it faces */
function around(t, ahead, side = 0, up = 0) {
  const yaw = (t.getRotation().y * Math.PI) / 180;
  const f = { x: -Math.sin(yaw), z: Math.cos(yaw) };
  const r = { x: -Math.cos(yaw), z: -Math.sin(yaw) };
  return { x: t.location.x + f.x * ahead + r.x * side, y: 64 + up, z: t.location.z + f.z * ahead + r.z * side };
}
const swing = (p, t) => world.afterEvents.entityHitEntity.fire({ damagingEntity: p, hitEntity: t });
/** a blow: the damage, and the swing the scripts hear of */
function strike(p, t, amount = 10) {
  t.applyDamage(amount, { cause: "entityAttack", damagingEntity: p });
  swing(p, t);
}
function shoot(p, t, where, type = "minecraft:arrow") {
  const shot = ow.spawnEntity(type, where);
  world.afterEvents.projectileHitEntity.fire({
    projectile: shot, dimension: ow, location: where, hitVector: { x: 0, y: 0, z: 1 }, source: p,
    getEntityHit: () => ({ entity: t }),
  });
  shot.valid = false;
}
const holding = (p, id) => (p.components["minecraft:equippable"].slots.Mainhand = id ? new ItemStack(id) : undefined);
const minionsOf = () => ow.getEntities({ type: "zt:iron_golem_minion" });
const clearMinions = () => minionsOf().forEach((m) => (m.valid = false));

console.log("birth");
const player = new Player(ow, { x: 0, y: 64, z: 20 });
const friend = new Player(ow, { x: 8, y: 64, z: 14 });
ow.entities.push(player, friend);
protect(player);
protect(friend);
const golem = ow.spawnEntity("zt:ultima_iron_golem", { x: 0, y: 64, z: 0 });
runTicks(1);
check(golem.props["zt:birth"] === true && golem.props["zt:grow"] < 0.1, "rises from the ground at iron golem size");
check(log.messages.some((m) => m.includes("an Ultima Iron Golem is rising")), "players are told an Ultima Iron Golem is rising");
let n = log.messages.length;
runTicks(210);
check(golem.props["zt:birth"] === false && golem.props["zt:grow"] === 1, "fully grown after 10 seconds");
check(hpOf(golem) === 100000, "full 100,000 HP");
check(golem.props["zt:anim"] === 11, "beats its chest awake");
check(/won't lay a hand on you/.test(since(n)), "players are told it won't hurt them unless they strike it");

console.log("nobody's enemy");
runTicks(120);
n = log.messages.length;
let idle = true;
runTicks(600, () => {
  if (golem.props["zt:anim"] !== 0 || golem.props["zt:angry"]) idle = false;
  player.location = around(golem, 9, 3);
});
check(idle && player.damageTaken === 0, "leaves players alone, right at its feet");
const lost = [0, 1, 2].map((i) => ow.spawnEntity("minecraft:zombie", around(golem, 8, i * 3 - 3)));
for (const z of lost) z.components["minecraft:health"].setCurrentValue(20);
runTicks(400, () => {
  player.location = around(golem, 9, 5);
  friend.location = around(golem, 9, -5);
  return lost.every((z) => hpOf(z) <= 0 || !z.valid);
});
check(lost.every((z) => hpOf(z) <= 0 || !z.valid), "treads zombies into the ground");
check(player.damageTaken === 0 && friend.damageTaken === 0, "and not the players beside them");
for (const z of lost) z.valid = false;
const crowd = ow.spawnEntity("minecraft:iron_golem", { x: 300, y: 64, z: 300 });
check(Everest.spared(golem) && Everest.spared(crowd), "Everest and the staffs spare it while it's nobody's enemy");
crowd.valid = false;

console.log("making an enemy of it");
player.gameMode = "Creative";
n = log.messages.length;
strike(player, golem);
runTicks(20);
check(!player.hasTag(Golem.FOE) && player.damageTaken === 0, "it pays no attention to a player in Creative");
player.gameMode = "Survival";
runTicks(40);
n = log.messages.length;
strike(player, golem);
runTicks(12);
check(player.hasTag(Golem.FOE) && !friend.hasTag(Golem.FOE), "whoever strikes it is its foe, and nobody else");
check(/You have made an enemy of the Ultima Iron Golem/.test(since(n)), "and is told so, and how to beat it");
check(golem.props["zt:angry"] === true, "its eyes turn red");
check(!Everest.spared(golem), "from then on Everest and the staffs don't spare it");

console.log("attacks");
const seen = new Set();
let lifted = 0;
let lumps = 0;
let fists = 0;
const counted = new Set();
let was = { ...golem.location };
let fastest = 0;
runTicks(12000, (t) => {
  const anim = golem.props["zt:anim"];
  seen.add(anim);
  // (every leap starts from where it stands, not from where the last one did)
  fastest = Math.max(fastest, flat(was, golem.location));
  was = { ...golem.location };
  // (five minutes without a blow, and it lets you be)
  if (t % 2000 === 0) strike(player, golem, 1);
  // near it, a way off, and far off, in turns; now and then up in the air over it
  const phase = Math.floor(t / 400) % 4;
  if (anim === 0 || t % 40 === 0) {
    if (phase === 0) player.location = around(golem, 14, 1);
    else if (phase === 1) player.location = around(golem, 34, 4);
    else if (phase === 2) player.location = around(golem, 60, -6);
    else player.location = around(golem, 18, 0, t % 1600 > 1400 ? 26 : 0);
  }
  if (anim === 1 && player.knockbacks.some((k) => k.y >= 1.8)) lifted++;
  friend.location = around(golem, 12, 5);
  for (const e of ow.entities) {
    if (counted.has(e.id)) continue;
    if (e.typeId === "zt:iron_lump") (lumps++, counted.add(e.id));
    if (e.typeId === "zt:iron_fist") (fists++, counted.add(e.id));
  }
  if (minionsOf().length > 6) clearMinions();
});
const NAMES = { 1: "uppercut", 2: "hammer", 3: "stomp", 4: "rocket fist", 5: "magnet", 6: "iron hail", 9: "cyclone", 10: "call", 14: "leap" };
for (const [id, name] of Object.entries(NAMES)) check(seen.has(Number(id)), "uses its " + name);
check(fastest > 0.8 && fastest < 2.2, "no leap or step takes it further than it can go (" + fastest.toFixed(2) + " blocks a tick)");
check(lifted > 0, "the uppercut flings its foe into the sky");
check(lumps >= 12, "iron rains down (" + lumps + " lumps)");
check(fists > 0, "fires its fists (" + fists + ")");
check(player.damageTaken > 1000, "hurts its foe (" + Math.round(player.damageTaken) + " damage)");
check(friend.damageTaken === 0, "and never the friend standing at its feet");
check(ow.entities.filter((e) => e.valid && e.typeId === "zt:iron_lump").length <= 20, "the iron it threw is cleared away again");

console.log("its fist, in the air");
/** wait till it's doing nothing, then for a fist in flight */
function fistOut() {
  let fist;
  strike(player, golem, 1);
  runTicks(6000, () => {
    player.location = around(golem, 45, 0);
    friend.location = around(golem, 30, 25);
    if (golem.props["zt:anim"] !== 4) return false;
    fist = ow.getEntities({ type: "zt:iron_fist" })[0];
    return !!fist;
  });
  return fist;
}
let fist = fistOut();
check(!!fist && golem.props["zt:fists"] === 1, "the right one's away, and gone from its arm");
const dmg0 = player.damageTaken;
let held = false;
const at0 = { ...player.location };
runTicks(300, () => {
  player.location = { ...at0 };
  if (fist.valid && fist.props["zt:held"]) held = true;
  return golem.props["zt:fists"] === 0;
});
check(held, "it hangs before its foe a moment before it strikes");
check(player.damageTaken - dmg0 >= 300, "and strikes (" + Math.round(player.damageTaken - dmg0) + ")");
check(!fist.valid && golem.props["zt:fists"] === 0, "then flies home, onto its wrist");
runTicks(200, () => golem.props["zt:anim"] === 0);

for (const how of ["by hand", "with an arrow"]) {
  fist = fistOut();
  runTicks(200, () => fist.props["zt:held"] || !fist.valid);
  holding(player, "minecraft:diamond_sword");
  setHp(golem, 90000);
  n = log.messages.length;
  if (how === "by hand") strike(player, fist);
  else shoot(player, fist, fist.location);
  const d = player.damageTaken;
  let hp = 0;
  runTicks(120, () => {
    if (golem.props["zt:open"]) return true;
    hp = hpOf(golem);
    return false;
  });
  check(golem.props["zt:open"] === true && golem.props["zt:anim"] === 8, "hit " + how + " it flies back into its chest: the doors burst open, and it's stunned");
  check(player.damageTaken === d, "without striking anybody on the way");
  check(hp - hpOf(golem) >= 1400 && hp - hpOf(golem) <= 1600, "its own fist costs it 1,500 (" + Math.round(hp - hpOf(golem)) + ")");
  check(/own fist smashed the doors/.test(since(n)), "it's announced");
  if (how === "by hand") {
    let h = hpOf(golem);
    golem.applyDamage(10, { cause: "entityAttack", damagingEntity: player });
    check(Math.abs(h - hpOf(golem) - 40) < 0.01, "its bare core takes four times as much");
    holding(player, "zt:dark_fists");
    h = hpOf(golem);
    golem.applyDamage(9, { cause: "entityAttack", damagingEntity: player });
    check(Math.abs(h - hpOf(golem) - 180) < 0.01, "and twenty times as much from the Dark Fists");
    // (nobody to mend it)
    h = hpOf(golem);
    runTicks(100, () => (clearMinions(), false));
    check(hpOf(golem) <= h, "it doesn't heal meanwhile");
  }
  runTicks(240, () => !golem.props["zt:open"]);
  check(golem.props["zt:open"] === false, "after about eleven seconds its chest is shut again");
  let h = hpOf(golem);
  golem.applyDamage(9, { cause: "entityAttack", damagingEntity: player });
  if (how === "by hand") check(Math.abs(h - hpOf(golem) - 45) < 0.01, "shut, the Dark Fists do five times as much");
  holding(player, "minecraft:diamond_sword");
  h = hpOf(golem);
  golem.applyDamage(10, { cause: "entityAttack", damagingEntity: player });
  if (how === "by hand") check(Math.abs(h - hpOf(golem) - 10) < 0.01, "and a sword does what it does");
  runTicks(200, () => golem.props["zt:anim"] === 0);
}

console.log("what can't hurt it");
let hp0 = hpOf(golem);
for (const cause of ["fire", "lava", "lightning", "entityExplosion", "blockExplosion", "magic", "fall"]) golem.applyDamage(500, { cause });
const mate = ow.spawnEntity("zt:iron_golem_minion", around(golem, 30, 30));
golem.applyDamage(500, { cause: "entityAttack", damagingEntity: mate });
check(hpOf(golem) === hp0, "fire, lava, lightning, explosions, magic and its own golems");
mate.valid = false;

console.log("something harder than iron");
/** wait for one of its attacks, with its foe held at a distance */
function waitFor(anim, ahead, side = 0, up = 0, ticks = 20000) {
  let got = false;
  // (one it's just starting, not the end of the last one)
  runTicks(500, () => golem.props["zt:anim"] !== anim);
  runTicks(ticks, (t) => {
    if (t % 2000 === 0) strike(player, golem, 1);
    player.location = around(golem, ahead, side, up);
    friend.location = around(golem, 30, 25);
    return (got = golem.props["zt:anim"] === anim);
  });
  return got;
}
runTicks(720);
check(waitFor(2, 14), "it swings its hammer");
for (let x = -26; x <= 26; x++) for (let z = -26; z <= 26; z++) ow.setBlockType({ x: Math.floor(golem.location.x) + x, y: 63, z: Math.floor(golem.location.z) + z }, "minecraft:obsidian");
n = log.messages.length;
runTicks(60, () => golem.props["zt:open"]);
check(golem.props["zt:open"] === true && /harder than iron/.test(since(n)), "on obsidian its fists ring, and the doors of its chest spring open");
for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) ow.setBlockType({ x: Math.floor(golem.location.x) + x, y: 63, z: Math.floor(golem.location.z) + z }, "minecraft:grass_block");
runTicks(300, () => golem.props["zt:anim"] === 0);

console.log("mending itself");
setHp(golem, 50000);
clearMinions();
check(waitFor(7, 40), "worn down, it kneels to mend itself");
runTicks(30);
check(golem.props["zt:open"] === true, "its chest is open meanwhile");
hp0 = hpOf(golem);
runTicks(120);
check(hpOf(golem) - hp0 > 3500 && hpOf(golem) - hp0 < 6500, "left alone, it heals (" + Math.round(hpOf(golem) - hp0) + ")");
runTicks(60, () => golem.props["zt:anim"] === 0);
check(golem.props["zt:open"] === false, "and shuts its chest again");
setHp(golem, 50000);
clearMinions();
runTicks(2400);
setHp(golem, 50000);
check(waitFor(7, 40), "after a while it can again");
runTicks(40);
n = log.messages.length;
for (let i = 0; i < 40 && golem.props["zt:anim"] === 7; i++) {
  golem.applyDamage(15, { cause: "entityAttack", damagingEntity: player });
  runTicks(4);
}
check(golem.props["zt:anim"] === 8 && /breaks down/.test(since(n)), "hurt enough meanwhile, it breaks down instead");
runTicks(300, () => golem.props["zt:anim"] === 0);

console.log("its golems");
clearMinions();
n = log.messages.length;
check(waitFor(10, 40), "calls its golems");
runTicks(80);
check(minionsOf().length >= 3 && minionsOf().every((m) => m.spawnEvent?.startsWith("zt:as_")), "they climb out of the ground, in the four ranks (" + minionsOf().length + ")");
clearMinions();
const rank = (event, variant, at) => {
  const m = ow.spawnEntity("zt:iron_golem_minion", at, { spawnEvent: event });
  m.components["minecraft:variant"] = { value: variant };
  return m;
};
const templar = rank("zt:as_templar", 3, { x: 400, y: 64, z: 400 });
const bystander = new Player(ow, { x: 402, y: 64, z: 400 });
ow.entities.push(bystander);
protect(bystander);
const husk = ow.spawnEntity("minecraft:husk", { x: 398, y: 64, z: 400 });
husk.components["minecraft:health"].max = 1e6;
husk.components["minecraft:health"].setCurrentValue(1e6);
runTicks(260, () => {
  templar.location = { x: 400, y: 64, z: 400 };
  husk.location = { x: 398, y: 64, z: 400 };
  bystander.location = { x: 402, y: 64, z: 400 };
});
check(hpOf(husk) < 1e6 && husk.knockbacks.some((k) => k.y > 0.5), "a templar brings its fists down among monsters, and up they go");
check(bystander.damageTaken === 0, "but not on a player who's done nothing");
const priest = rank("zt:as_priest", 1, { x: 404, y: 64, z: 404 });
const theirs = ow.spawnEntity("zt:zombie_minion", { x: 405, y: 64, z: 404 });
setHp(templar, 50);
setHp(theirs, 5);
runTicks(260);
check(hpOf(templar) > 50, "a priest heals its own side");
check(hpOf(theirs) <= 5, "and not the other titans' minions");
swing(templar, husk);
const up = husk.knockbacks.at(-1);
check(up && up.y > 0.4 && Math.abs(up.x) < 0.01, "their blows toss whoever they hit into the air");
for (const e of [templar, priest, theirs, husk]) e.valid = false;

console.log("grudges");
strike(player, golem, 1);
n = log.messages.length;
player.location = { x: golem.location.x + 150, y: 64, z: golem.location.z };
runTicks(5900);
check(player.hasTag(Golem.FOE), "it remembers for nearly five minutes");
runTicks(140);
check(!player.hasTag(Golem.FOE) && /has forgiven you/.test(since(n)), "and then forgives whoever left it alone");

console.log("those it watches over");
const villager = ow.spawnEntity("minecraft:villager_v2", around(golem, 20, 20));
check(!friend.hasTag(Golem.FOE), "(the friend is still a friend)");
friend.location = around(golem, 22, 20);
villager.applyDamage(1, { cause: "entityAttack", damagingEntity: friend });
runTicks(2);
check(friend.hasTag(Golem.FOE), "strike a villager near it, and you're its foe too");
friend.location = { ...friend.location, x: friend.location.x + 500 };
world.afterEvents.entityDie.fire({ deadEntity: friend, damageSource: { cause: "entityAttack", damagingEntity: golem } });
runTicks(21);
check(!friend.hasTag(Golem.FOE), "once you've fallen it forgives you");
bystander.location = { x: golem.location.x + 200, y: 64, z: golem.location.z };
const far = ow.spawnEntity("minecraft:villager_v2", { ...bystander.location });
far.applyDamage(1, { cause: "entityAttack", damagingEntity: bystander });
runTicks(2);
check(!bystander.hasTag(Golem.FOE), "what happens far away from it is none of its business");
far.valid = false;
villager.valid = false;

console.log("fury");
setHp(golem, 24000);
player.location = around(golem, 45, 0);
n = log.messages.length;
runTicks(12);
check(golem.props["zt:enraged"] === true && golem.props["zt:cracks"] === 3, "below a quarter of its health its cracks glow");
check(/ENRAGED/.test(since(n)), "the fury is announced");
let both = 0;
strike(player, golem, 1);
runTicks(5000, () => {
  setHp(golem, 24000);
  player.location = around(golem, 45, 0);
  both = Math.max(both, golem.props["zt:fists"]);
  if (minionsOf().length > 6) clearMinions();
  return both === 3;
});
check(both === 3, "it fires both its fists at once");
runTicks(400, () => golem.props["zt:fists"] === 0);

console.log("titans");
clearMinions();
Golem.forgive(player.id);
player.location = around(golem, 180, 0);
setHp(golem, 100000);
runTicks(400, () => golem.props["zt:anim"] === 0);
const zt = ow.spawnEntity("zt:zombie_titan", around(golem, 60, 0));
runTicks(230);
const zhp = hpOf(zt);
let hunted = 0;
let took = 0;
const t0 = log.messages.length;
runTicks(9000, () => {
  hunted++;
  for (const m of ow.getEntities({ type: "zt:zombie_minion" })) m.valid = false;
  took = 100000 - hpOf(golem);
  return !zt.valid;
});
check(zhp === 20000 && !zt.valid, "a Zombie Titan and it go for each other, and it wins (" + Math.round(hunted / 20) + " seconds)");
check(took > 1000, "though the Zombie Titan hurt it (" + Math.round(took) + ")");
check(/Zombie Titan has been slain/.test(since(t0)), "the Zombie Titan's death is announced");

console.log("its end");
runTicks(400, () => golem.props["zt:anim"] === 0);
runTicks(400);
for (const e of ow.entities) if (/corpse|minion/.test(e.typeId)) e.valid = false;
player.location = around(golem, 16, 0);
holding(player, "zt:dark_fists");
player.xp = 0;
const items0 = log.items.length;
n = log.messages.length;
setHp(golem, 40);
golem.applyDamage(9, { cause: "entityAttack", damagingEntity: player });
check(!golem.valid, "it dies");
runTicks(2);
const corpse = ow.getEntities({ type: "zt:ultima_iron_golem_corpse" })[0];
check(!!corpse, "a corpse plays the fall");
check(/The Ultima Iron Golem has been slain/.test(since(n)), "its death is announced");
player.location = { x: golem.location.x + 60, y: 64, z: golem.location.z };
runTicks(180);
const drops = log.items.slice(items0);
const total = (id) => drops.filter(([i]) => i === id).reduce((a, [, c]) => a + c, 0);
check(total("minecraft:iron_block") >= 24 && total("minecraft:iron_ingot") >= 64, "drops iron (" + total("minecraft:iron_block") + " blocks, " + total("minecraft:iron_ingot") + " ingots)");
check(total("minecraft:poppy") >= 16 && total("minecraft:diamond") >= 16 && total("minecraft:netherite_scrap") >= 4, "poppies, diamonds and netherite scrap");
check(player.xp === 50000, "50,000 XP (" + player.xp + ")");
runTicks(130);
check(!corpse.valid, "corpse removed after the sequence");
check(!ow.entities.some((e) => e.valid && (e.typeId === "zt:iron_fist" || e.typeId === "zt:iron_lump")), "nothing of it is left in the air");

console.log("growth serum");
for (const [type, x] of [["minecraft:iron_golem", 1200], ["zt:iron_golem_minion", 1600]]) {
  const mob = ow.spawnEntity(type, { x, y: 64, z: 200 });
  runTicks(1);
  const bottle = ow.spawnEntity("zt:growth_serum", { x, y: 65, z: 200 });
  bottle.valid = false;
  world.afterEvents.projectileHitEntity.fire({
    projectile: bottle, dimension: ow, location: { x, y: 65, z: 200 }, hitVector: { x: 0, y: -1, z: 0 }, source: player,
    getEntityHit: () => ({ entity: mob }),
  });
  runTicks(1);
  const grown = ow.getEntities({ type: "zt:ultima_iron_golem" }).filter((t) => Math.abs(t.location.x - x) < 1);
  check(!mob.valid && grown.length === 1, "an " + type.replace(/^.*:/, "").replaceAll("_", " ") + " grows into an Ultima Iron Golem");
}

console.log("");
if (warnings.length) {
  console.log("script warnings:");
  for (const w of warnings.slice(0, 20)) console.log("  " + w);
}
console.log(failures === 0 && warnings.length === 0 ? "ALL GOOD" : `${failures} failures, ${warnings.length} warnings`);
process.exit(failures === 0 && warnings.length === 0 ? 0 : 1);
