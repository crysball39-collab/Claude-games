// Necromancer Titan simulation: his birth; every attack, and how each of them is dodged; his orbs shot out of the
// air; the white-hot orb burst in his face, over his staff and off it; his nova, and a wall to hide behind; his
// obelisks, that shield and heal him, and his fall when the last one goes; his fury, and the titan he calls back
// from its grave; his acolytes and their ranks; a fight with the Ultima Iron Golem; his death, loot, and the
// Growth Serum on Necromancers.
//   node tools/sim/run.mjs necrotitan
import { ItemStack, log, Player, runTicks, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};

await import("./scripts/main.js");
const Everest = await import("./scripts/everest.js");
const C = await import("./scripts/titan_common.js");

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
const all = (type) => ow.getEntities({ type });
const clear = (...types) => types.flatMap(all).forEach((e) => (e.valid = false));
const ACOLYTE = "zt:necromancer_minion";
const dead = () => ow.getEntities({ tags: ["zt_titan_dead"] });
const nobody = () => {
  clear(ACOLYTE);
  dead().forEach((e) => (e.valid = false));
};

console.log("birth");
const player = new Player(ow, { x: 0, y: 64, z: 40 });
const friend = new Player(ow, { x: 400, y: 64, z: 14 });
ow.entities.push(player, friend);
protect(player);
protect(friend);
const titan = ow.spawnEntity("zt:necromancer_titan", { x: 0, y: 64, z: 0 });
const state = () => C.titans.get(titan.id);
runTicks(1);
check(titan.props["zt:birth"] === true && titan.props["zt:grow"] < 0.1, "rises from the ground at a Necromancer's size");
check(log.messages.some((m) => m.includes("a Necromancer Titan is rising")), "players are told a Necromancer Titan is rising");
let n = log.messages.length;
const early = hpOf(titan);
titan.applyDamage(50, { cause: "entityAttack", damagingEntity: player });
check(hpOf(titan) === early, "nothing hurts him before he's up");
runTicks(250);
check(titan.props["zt:birth"] === false && titan.props["zt:grow"] === 1, "fully grown after 12 seconds");
check(hpOf(titan) === 150000, "full 150,000 HP");
check(titan.props["zt:anim"] === 11, "laughs awake");
check(/while his obelisks stand; and when his orb burns white, hit it/.test(since(n)), "players are told how to beat him");

console.log("attacks");
/** wait for one of his attacks, with his prey held at a distance */
function waitFor(anim, ahead, side = 0, up = 0, ticks = 20000) {
  let got = false;
  // (one he's just starting, not the end of the last one)
  runTicks(600, () => titan.props["zt:anim"] !== anim);
  runTicks(ticks, () => {
    if (all(ACOLYTE).length > 2) nobody();
    player.location = around(titan, ahead, side, up);
    return (got = titan.props["zt:anim"] === anim);
  });
  return got;
}
/** the damage to somebody while something happens */
function harm(who, fn) {
  const d = who.damageTaken;
  fn();
  return Math.round(who.damageTaken - d);
}
/** through the attack he's in, his prey where `at` says (or where it was), and nobody to help him @param {(t: number) => any} [at] */
function through(at, ticks = 400) {
  const anim = titan.props["zt:anim"];
  const still = { ...player.location };
  let t = 0;
  runTicks(ticks, () => {
    t++;
    clear(ACOLYTE, "zt:blue_orb");
    player.location = at?.(t) ?? { ...still };
    return titan.props["zt:anim"] !== anim;
  });
  return t;
}
const seen = new Set();
let orbs = 0;
let hands = 0;
const counted = new Set();
let was = { ...titan.location };
let fastest = 0;
runTicks(12000, (t) => {
  const anim = titan.props["zt:anim"];
  seen.add(anim);
  // (gone and back elsewhere is one thing; but he never shoots across the map otherwise)
  if (anim !== 12) fastest = Math.max(fastest, flat(was, titan.location));
  was = { ...titan.location };
  friend.location = { x: titan.location.x + 300, y: 64, z: titan.location.z };
  const phase = Math.floor(t / 400) % 5;
  if (anim === 0 || t % 40 === 0) {
    if (phase === 0) player.location = around(titan, 14, 1);
    else if (phase === 1) player.location = around(titan, 38, 4);
    else if (phase === 2) player.location = around(titan, 60, -6);
    else if (phase === 3) player.location = around(titan, 86, 0);
    else player.location = around(titan, 26, 0, t % 2000 > 1800 ? 44 : 0);
  }
  for (const e of ow.entities) {
    if (counted.has(e.id)) continue;
    if (e.typeId === "zt:titan_orb") (orbs++, counted.add(e.id));
    if (e.typeId === "zt:grave_hand") (hands++, counted.add(e.id));
  }
  if (t % 900 === 0) nobody();
});
const NAMES = { 1: "sweep", 2: "orbs", 3: "beam", 4: "summoning", 5: "hands", 6: "slam", 7: "nova", 9: "drain", 12: "blink" };
for (const [id, name] of Object.entries(NAMES)) check(seen.has(Number(id)), "uses his " + name);
check(fastest < 1, "he glides, and never jumps about (" + fastest.toFixed(2) + " blocks a tick)");
check(orbs >= 12 && hands >= 6, "sends orbs and hands (" + orbs + ", " + hands + ")");
check(player.damageTaken > 1000, "hurts his prey (" + Math.round(player.damageTaken) + " damage)");
check(friend.damageTaken === 0, "and nobody a long way off");
friend.valid = false;
nobody();

console.log("the sweep");
check(waitFor(1, 30), "he swings his staff");
check(harm(player, () => through()) >= 190, "whoever's under it is hit");
const k = player.knockbacks.at(-1);
{
  const yaw = (titan.getRotation().y * Math.PI) / 180;
  const left = { x: Math.cos(yaw), z: Math.sin(yaw) };
  check(k && k.x * left.x + k.z * left.z > 1, "and thrown off to his left");
}
check(waitFor(1, 30), "(again)");
check(harm(player, () => through(() => around(titan, -30))) === 0, "but nobody behind him");

console.log("the orbs");
check(waitFor(2, 60), "he shoots his orbs");
runTicks(60, () => all("zt:titan_orb").length >= 3);
let shots = all("zt:titan_orb");
check(shots.length === 3 && shots.every((o) => o.props["zt:hot"] !== true), "three of them (" + shots.length + ")");
check(harm(player, () => runTicks(120, () => all("zt:titan_orb").length === 0)) > 60, "and they find their prey");
check(all("zt:titan_orb").length === 0, "all of them burst");
runTicks(200, () => titan.props["zt:anim"] === 0);
check(waitFor(2, 60), "(again)");
runTicks(60, () => all("zt:titan_orb").length >= 3);
shots = all("zt:titan_orb");
n = harm(player, () => {
  for (const [i, o] of shots.entries()) (i % 2 ? strike : (p, x) => shoot(p, x, x.location))(player, o);
});
check(shots.every((o) => !o.valid) && n === 0, "shot or struck, they burst in the air, and hurt nobody");
runTicks(200, () => titan.props["zt:anim"] === 0);

console.log("his beam");
check(waitFor(3, 60), "he takes aim with his beam");
runTicks(30, () => all("zt:titan_orb").length === 1);
let core = all("zt:titan_orb")[0];
check(core?.props["zt:hot"] === true, "his orb burns white");
runTicks(30, () => all("zt:soul_beam").length === 1);
const ray = all("zt:soul_beam")[0];
check(!!ray, "the beam comes out of it");
let near = 1e9;
const spotOf = () => {
  // where the beam ends: from its start, along its yaw and pitch
  const yaw = (ray.getRotation().y * Math.PI) / 180;
  const pitch = (ray.props["zt:pitch"] * Math.PI) / 180;
  const r = ray.props["zt:reach"];
  return { x: ray.location.x - Math.sin(yaw) * Math.cos(pitch) * r, y: ray.location.y - Math.sin(pitch) * r, z: ray.location.z + Math.cos(yaw) * Math.cos(pitch) * r };
};
let first;
let last;
const stood = { ...player.location };
n = harm(player, () => runTicks(120, () => {
  player.location = { ...stood };
  if (!ray.valid) return true;
  last = spotOf();
  first ??= last;
  near = Math.min(near, flat(last, player.location));
  return false;
}));
check(first && flat(first, stood) > 10 && Math.abs(first.y - 64) < 1.6, "it comes down on the ground short of its prey (" + flat(first, stood).toFixed(1) + " blocks)");
check(near < 2, "walks on, and finds whoever stands still");
check(n >= 100, "and burns them (" + n + ")");
check(!ray.valid && !core.valid, "then it goes out, and the orb with it");
runTicks(200, () => titan.props["zt:anim"] === 0);
setHp(titan, 150000);
runTicks(600);
check(waitFor(3, 40), "(again)");
runTicks(60, () => all("zt:soul_beam").length === 1);
{
  // away from it, at a sprint
  let a = 0;
  const c = { ...titan.location };
  const r0 = flat(player.location, c);
  const a0 = Math.atan2(player.location.z - c.z, player.location.x - c.x);
  n = harm(player, () => through((t) => {
    a = (t * 0.28) / r0;
    return { x: c.x + Math.cos(a0 + a) * r0, y: 64, z: c.z + Math.sin(a0 + a) * r0 };
  }));
}
check(n <= 45, "keep running, and it hardly touches you (" + n + ")");
runTicks(200, () => titan.props["zt:anim"] === 0);

console.log("the orb in his face");
/** his orb white-hot, in the attack asked for */
function whiteHot(anim, ahead) {
  if (!waitFor(anim, ahead)) return undefined;
  let orb;
  runTicks(60, () => !!(orb = all("zt:titan_orb").find((o) => o.props["zt:hot"])));
  return orb;
}
for (const [how, anim] of [["shot over his staff", 3], ["struck by hand, off his staff", 7]]) {
  runTicks(1200);
  setHp(titan, 140000);
  core = whiteHot(anim, 40);
  check(!!core, "it burns white");
  if (!core) continue;
  if (anim === 7) {
    runTicks(60);
    const p = core.location;
    const a = around(titan, 30);
    check(Math.hypot(p.x - a.x, p.z - a.z) < 3 && p.y - 64 < 26, "it hangs before him, where an arrow reaches it (" + (p.y - 64).toFixed(0) + " up)");
    check(core.props["zt:size"] > 14, "and swells (" + core.props["zt:size"] / 10 + " times its size)");
  }
  const before = hpOf(titan);
  n = log.messages.length;
  // (his own dead don't set it off)
  const bones = ow.spawnEntity("minecraft:skeleton", around(titan, 50));
  shoot(bones, core, core.location);
  check(core.valid && titan.props["zt:anim"] === anim, "his own dead can hit it and nothing happens");
  bones.valid = false;
  if (anim === 3) shoot(player, core, core.location);
  else strike(player, core);
  check(!core.valid && titan.props["zt:anim"] === 8 && titan.props["zt:stunned"] === true, how + ", it bursts, and down he goes");
  check(before - hpOf(titan) === 3000, "it costs him 3,000 (" + (before - hpOf(titan)) + ")");
  check(/bursts in his face/.test(since(n)), "it's announced");
  check(all("zt:soul_beam").length === 0, "no beam comes of it");
  runTicks(20);
  let h = hpOf(titan);
  holding(player, "minecraft:diamond_sword");
  titan.applyDamage(10, { cause: "entityAttack", damagingEntity: player });
  check(Math.abs(h - hpOf(titan) - 50) < 0.01, "down, he takes five times as much");
  holding(player, "zt:dark_fists");
  h = hpOf(titan);
  titan.applyDamage(9, { cause: "entityAttack", damagingEntity: player });
  check(Math.abs(h - hpOf(titan) - 180) < 0.01, "and twenty times as much from the Dark Fists");
  // (nobody to mend him, or to fight for him)
  h = hpOf(titan);
  const d = player.damageTaken;
  runTicks(150, () => (nobody(), clear("zt:blue_orb"), false));
  check(hpOf(titan) <= h, "he doesn't heal meanwhile");
  check(player.damageTaken === d, "and does nothing to anybody");
  runTicks(140, () => titan.props["zt:anim"] === 0);
  check(titan.props["zt:stunned"] === false, "then he gets up again");
  h = hpOf(titan);
  titan.applyDamage(9, { cause: "entityAttack", damagingEntity: player });
  check(Math.abs(h - hpOf(titan) - 45) < 0.01, "on his feet the Dark Fists do five times as much");
  holding(player, "minecraft:diamond_sword");
  h = hpOf(titan);
  titan.applyDamage(10, { cause: "entityAttack", damagingEntity: player });
  check(Math.abs(h - hpOf(titan) - 10) < 0.01, "and a sword does what it does");
}

console.log("the nova");
setHp(titan, 150000);
runTicks(1200);
check(waitFor(7, 34), "he lets go of his orb");
nobody();
n = harm(player, () => through((t) => (t < 100 ? { ...player.location } : undefined)));
check(n > 300, "out in the open it's the end of you (" + n + ")");
runTicks(1200);
check(waitFor(7, 34), "(again)");
nobody();
{
  // three high and five wide, between it and you
  const at = around(titan, 60);
  const wall = [];
  for (let i = -4; i <= 4; i++) for (let y = 64; y < 70; y++) for (const back of [0, 1]) {
    const w = around(titan, 57 - back, i);
    const b = { x: Math.floor(w.x), y, z: Math.floor(w.z) };
    ow.setBlockType(b, "minecraft:stone");
    wall.push(b);
  }
  n = harm(player, () => through(() => at));
  check(n === 0, "behind a wall it doesn't reach you (" + n + ")");
  for (const b of wall) ow.setBlockType(b, "minecraft:air");
}
runTicks(1200);
check(waitFor(7, 34), "(again)");
nobody();
n = harm(player, () => through(() => around(titan, 95)));
check(n === 0, "nor a long way off");

console.log("hands, and the slam");
check(waitFor(5, 30), "hands come up out of the ground");
let marks = 0;
const p0 = log.particles.length;
const fingers = new Set();
n = harm(player, () => {
  const c = { ...player.location };
  through(() => (all("zt:grave_hand").forEach((h) => fingers.add(h)), c));
});
marks = log.particles.slice(p0).filter((id) => id === "zt:summon_circle").length;
check(marks >= 3, "each where a mark was on the ground (" + marks + ")");
check(n > 180, "and close on whoever stays there (" + n + ")");
runTicks(80);
check(fingers.size >= 3 && [...fingers].every((h) => !h.valid), "then they're gone again (" + fingers.size + " hands)");
check(waitFor(5, 30), "(again)");
{
  const c = around(titan, 30);
  n = harm(player, () => {
    // (a block sideways every 4 ticks: a walk)
    through((t) => ({ x: c.x + t * 0.21, y: 64, z: c.z }));
    runTicks(50, (t) => (player.location = { x: player.location.x + 0.21, y: 64, z: c.z }, false));
  });
}
check(n < 450, "keep walking, and most of them miss (" + n + ")");
check(waitFor(6, 18), "drives his staff into the ground");
check(harm(player, () => through()) >= 150, "the ground breaks under whoever's near");
check(waitFor(6, 30), "(again)");
{
  let hit = 0;
  const others = [0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
    const c = around(titan, 20.8);
    const p = new Player(ow, { x: c.x + Math.cos((a * Math.PI) / 180) * 30, y: 64, z: c.z + Math.sin((a * Math.PI) / 180) * 30 });
    ow.entities.push(p);
    protect(p);
    return p;
  });
  through(() => around(titan, 90));
  runTicks(40);
  hit = others.filter((p) => p.damageTaken > 0).length;
  check(hit < 8, "his fire runs out in furrows, with room between them (" + hit + " of 8 people were in one's way)");
  others.forEach((p) => (p.valid = false));
}

console.log("he drinks");
runTicks(600);
setHp(titan, 100000);
state().wards = 3;
check(waitFor(9, 24), "he holds out his hand");
nobody();
{
  const h = hpOf(titan);
  n = harm(player, () => through());
  check(n >= 100, "and drinks the life out of whoever he sees (" + n + ")");
  check(hpOf(titan) - h > 1500 && hpOf(titan) - h < 4500, "and heals by it (" + Math.round(hpOf(titan) - h) + ")");
}
runTicks(600);
check(waitFor(9, 24), "(again)");
nobody();
check(harm(player, () => through(() => around(titan, -20))) === 0, "get out of his sight, and he gets nothing");

console.log("what can't hurt him");
{
  const h = hpOf(titan);
  runTicks(1);
  for (const cause of ["magic", "wither", "fall", "drowning", "suffocation"]) titan.applyDamage(500, { cause });
  const mate = ow.spawnEntity(ACOLYTE, around(titan, 30, 30));
  titan.applyDamage(500, { cause: "entityAttack", damagingEntity: mate });
  check(hpOf(titan) >= h, "magic, withering, falls, and his own acolytes");
  mate.valid = false;
}

console.log("the dead");
nobody();
runTicks(700);
check(waitFor(4, 30), "he raises his staff over the dead");
nobody();
through();
check(dead().length >= 3, "and up they come, in armor (" + dead().length + ")");
check(dead().every((d) => /^zt:armored_(zombie|skeleton)$/.test(d.typeId)), "armored zombies and skeletons");
{
  const z = dead()[0];
  z.applyDamage(1, { cause: "entityAttack", damagingEntity: titan });
  const before = dead().map(hpOf);
  waitFor(6, 14);
  dead().forEach((d) => (d.location = { ...player.location }));
  through();
  check(dead().every((d, i) => hpOf(d) >= (before[i] ?? 0) - 0.5), "his own blows don't touch them");
}
nobody();

console.log("his obelisks");
runTicks(400, () => titan.props["zt:anim"] === 0);
state().wards = 0;
setHp(titan, 110000);
n = log.messages.length;
runTicks(4000, () => (player.location = around(titan, 40), nobody(), all("zt:soul_obelisk").length === 4));
check(titan.props["zt:anim"] === 10, "at three quarters of his health he calls for his obelisks");
let ob = all("zt:soul_obelisk");
check(ob.length === 4 && titan.props["zt:ward"] === true, "four of them, and a shield round him");
check(/Four Soul Obelisks shield the Necromancer Titan/.test(since(n)), "it's announced, and what to do about it");
check(ob.every((o) => flat(o.location, titan.location) > 20 && flat(o.location, titan.location) < 44), "round about him");
{
  let h = hpOf(titan);
  titan.applyDamage(5000, { cause: "entityAttack", damagingEntity: player });
  check(hpOf(titan) === h, "nothing hurts him now");
  n = log.actionbars?.length ?? 0;
  strike(player, titan);
  h = hpOf(titan);
  runTicks(200, () => (player.location = around(titan, 60), false));
  check(hpOf(titan) - h > 800, "and they heal him (" + Math.round((hpOf(titan) - h) / 10) + " a second)");
}
{
  const a = ob[0];
  const minion = ow.spawnEntity("zt:zombie_minion", a.location);
  a.applyDamage(50, { cause: "entityAttack", damagingEntity: minion });
  check(hpOf(a) === 300, "his own side can't break them");
  minion.valid = false;
  a.applyDamage(160, { cause: "entityAttack", damagingEntity: player });
  runTicks(1);
  check(a.props["zt:cracked"] === true, "hurt, one cracks");
}
for (let i = 0; i < 4; i++) {
  n = log.messages.length;
  const h = hpOf(titan);
  ob[i].applyDamage(400, { cause: i % 2 ? "projectile" : "entityAttack", damagingEntity: player });
  runTicks(1);
  if (i < 3) check(titan.props["zt:ward"] === true && new RegExp(`${3 - i} still stand`).test(since(n)), 3 - i + " left: still shielded");
  else {
    check(titan.props["zt:ward"] === false && titan.props["zt:anim"] === 8 && titan.props["zt:stunned"] === true, "the last one falls, and so does he");
    check(h - hpOf(titan) > 2800, "it costs him 3,000");
    runTicks(1);
    const g = hpOf(titan);
    titan.applyDamage(10, { cause: "entityAttack", damagingEntity: player });
    check(Math.abs(g - hpOf(titan) - 50) < 0.01, "and there he lies, five times as soft");
  }
}
runTicks(400, () => titan.props["zt:anim"] === 0);
runTicks(400);
check(state().wards === 1 && all("zt:soul_obelisk").length === 0, "he doesn't raise them again until he's down to half");
state().wards = 0;
setHp(titan, 110000);
runTicks(4000, () => (player.location = around(titan, 40), nobody(), all("zt:soul_obelisk").length === 4));
check(titan.props["zt:ward"] === true, "(again)");
runTicks(2450, () => (player.location = around(titan, 60), nobody(), false));
check(all("zt:soul_obelisk").length === 0 && titan.props["zt:ward"] === false, "left alone they crumble by themselves in two minutes");

console.log("fury");
nobody();
runTicks(400, () => titan.props["zt:anim"] === 0);
state().wards = 3;
setHp(titan, 36000);
player.location = around(titan, 45, 0);
n = log.messages.length;
runTicks(12);
check(titan.props["zt:enraged"] === true, "below a quarter of his health he's furious");
check(/The Necromancer Titan is ENRAGED/.test(since(n)), "the fury is announced");
/** the great dead @returns {any[]} */
const greats = () => [...all("zt:zombie_titan"), ...all("zt:skeleton_titan")];
runTicks(1500, () => (setHp(titan, 36000), greats().length > 0));
runTicks(2);
let raised = greats();
check(raised.length === 1 && raised[0].props["zt:birth"] === true, "a dead titan climbs out of its grave (" + (raised[0]?.typeId ?? "none") + ")");
check(/The dead do as he tells them/.test(since(n)), "it's announced");
const great = raised[0];
setHp(titan, 36000);
runTicks(115, () => (player.location = around(titan, 60), false));
check(great.props["zt:birth"] === false && Math.abs(hpOf(great) - 7000) < 60, "up in six seconds, with a third of its strength (" + hpOf(great) + ")");
clear("zt:zombie_minion", "zt:skeleton_minion");
runTicks(1500, () => (setHp(titan, 36000), (player.location = around(titan, 60)), false));
check(all("zt:zombie_minion").length + all("zt:skeleton_minion").length === 0, "it has no minions of its own");
{
  const m0 = log.messages.length;
  const i0 = log.items.length;
  const xp0 = player.xp;
  setHp(great, 5);
  player.location = { x: great.location.x + 30, y: 64, z: great.location.z };
  // (whatever it has up to shield it)
  great.applyDamage(500, { cause: "override" });
  runTicks(2);
  check(!great.valid && !ow.entities.some((e) => e.valid && /titan_corpse/.test(e.typeId)), "killed, it's simply gone");
  check(/falls back into its grave/.test(since(m0)) && log.items.length === i0 && player.xp === xp0, "with nothing to leave behind");
}
setHp(titan, 36000);
runTicks(700, () => (setHp(titan, 36000), false));
n = 0;
runTicks(3000, () => {
  setHp(titan, 36000);
  player.location = around(titan, 50, 0);
  n = Math.max(n, all("zt:titan_orb").filter((o) => !o.props["zt:hot"]).length);
  if (dead().length > 6 || all(ACOLYTE).length > 8) nobody();
});
check(n >= 5, "five orbs at a time now (" + n + ")");
check(greats().length === 0, "but only one titan, once");
nobody();

console.log("his acolytes");
setHp(titan, 150000);
runTicks(400, () => titan.props["zt:anim"] === 0);
runTicks(500, () => (player.location = around(titan, 60), false));
check(all(ACOLYTE).length > 0 && all(ACOLYTE).every((m) => m.spawnEvent?.startsWith("zt:as_") || m.spawnEvent === undefined), "they climb out of the ground (" + all(ACOLYTE).length + ")");
nobody();
titan.location = { ...titan.location };
const rank = (event, variant, at) => {
  const m = ow.spawnEntity(ACOLYTE, at, { spawnEvent: event });
  m.components["minecraft:variant"] = { value: variant };
  return m;
};
const orbsOf = (m) => all("zt:blue_orb").filter((o) => flat(o.location, m.location) < 14).length;
for (const [event, variant, fan] of [["zt:as_loyalist", 0, 1], ["zt:as_zealot", 2, 3], ["zt:as_templar", 3, 1], ["zt:as_priest", 1, 1]]) {
  const at = { x: 700 + variant * 80, y: 64, z: 700 };
  const m = rank(event, variant, at);
  const prey = new Player(ow, { x: at.x, y: 64, z: at.z + 12 });
  ow.entities.push(prey);
  protect(prey);
  let most = 0;
  let cast = false;
  runTicks(400, () => {
    m.location = { ...at };
    prey.location = { x: at.x, y: 64, z: at.z + 12 };
    most = Math.max(most, orbsOf(m));
    cast ||= m.props["zt:casting"] === true;
  });
  const name = event.replace("zt:as_", "");
  check(most === fan && cast, "a " + name + " shoots " + (fan > 1 ? "three orbs" : "an orb") + " off its staff at a time");
  check(prey.damageTaken > 0, "and they hurt (" + prey.damageTaken.toFixed(0) + ")");
  if (event === "zt:as_templar") {
    const risen = ow.getEntities({ location: at, maxDistance: 40 }).filter((e) => /^zt:armored_/.test(e.typeId));
    check(risen.length > 0, "a templar raises the armored dead (" + risen.length + ")");
    risen.forEach((e) => (e.valid = false));
  }
  if (event === "zt:as_zealot") {
    prey.location = { x: at.x, y: 64, z: at.z + 2 };
    m.location = { ...at };
    runTicks(200, () => flat(m.location, at) > 4);
    check(flat(m.location, at) > 4, "come too near a zealot, and it's gone, and back a few steps off");
  }
  if (event === "zt:as_priest") {
    const hurt = rank("zt:as_templar", 3, { x: at.x + 4, y: 64, z: at.z });
    const theirs = ow.spawnEntity("zt:iron_golem_minion", { x: at.x - 4, y: 64, z: at.z });
    setHp(hurt, 20);
    setHp(theirs, 20);
    runTicks(220);
    check(hpOf(hurt) > 20 && hpOf(theirs) <= 20, "a priest heals its own side, and nobody else's");
    hurt.valid = false;
    theirs.valid = false;
  }
  m.valid = false;
  prey.valid = false;
}

console.log("the golem's obelisks");
{
  nobody();
  clear("zt:blue_orb");
  player.location = { x: titan.location.x + 260, y: 64, z: titan.location.z };
  runTicks(400, () => titan.props["zt:anim"] === 0);
  const golem = ow.spawnEntity("zt:ultima_iron_golem", around(titan, 70, 0));
  runTicks(230);
  state().wards = 0;
  setHp(titan, 110000);
  runTicks(4000, () => all("zt:soul_obelisk").length > 0);
  check(all("zt:soul_obelisk").length === 4, "fighting the Ultima Iron Golem he raises them too");
  let ticks = 0;
  runTicks(2300, () => {
    ticks++;
    setHp(golem, 90000);
    return titan.props["zt:ward"] === false;
  });
  check(titan.props["zt:ward"] === false && ticks < 2300, "the golem goes for them and breaks them (" + Math.round(ticks / 20) + " seconds)");
  const h1 = hpOf(titan);
  const g1 = hpOf(golem);
  runTicks(1200, () => (clear("zt:iron_golem_minion"), nobody(), false));
  check(titan.valid && golem.valid && hpOf(titan) < h1 && hpOf(golem) < g1, "and they hurt each other (" + Math.round(h1 - hpOf(titan)) + ", " + Math.round(g1 - hpOf(golem)) + ")");
  golem.valid = false;
  clear("zt:iron_fist", "zt:iron_lump", "zt:iron_golem_minion", "zt:soul_obelisk");
}

console.log("his end");
check(!Everest.spared(titan), "Everest and the staffs don't spare him");
runTicks(400, () => titan.props["zt:anim"] === 0);
nobody();
state().wards = 3;
player.location = around(titan, 30, 0);
holding(player, "zt:dark_fists");
player.xp = 0;
const items0 = log.items.length;
n = log.messages.length;
C.prop(titan, state(), "zt:ward", false);
runTicks(1);
setHp(titan, 40);
titan.applyDamage(9, { cause: "entityAttack", damagingEntity: player });
check(!titan.valid, "he dies");
runTicks(2);
const corpse = all("zt:necromancer_titan_corpse")[0];
check(!!corpse, "a corpse plays his end");
check(/The Necromancer Titan has been slain/.test(since(n)), "his death is announced");
player.location = { x: titan.location.x + 60, y: 64, z: titan.location.z };
runTicks(265);
const drops = log.items.slice(items0);
const total = (id) => drops.filter(([i]) => i === id).reduce((a, [, c]) => a + c, 0);
check(total("minecraft:bone") >= 64 && total("minecraft:lapis_lazuli") >= 64 && total("minecraft:diamond") >= 32, "drops bones, lapis and diamonds");
check(total("minecraft:netherite_ingot") >= 3 && total("minecraft:nether_star") === 1 && total("minecraft:totem_of_undying") >= 1, "netherite, a Nether Star and a Totem of Undying");
check(total("zt:necromancer_staff") === 1, "and a Necromancer's Staff");
check(player.xp === 75000, "75,000 XP (" + player.xp + ")");
runTicks(130);
check(!corpse.valid, "corpse removed after the sequence");
check(!ow.entities.some((e) => e.valid && /^zt:(titan_orb|soul_beam|grave_hand|soul_obelisk)$/.test(e.typeId)), "nothing of him is left behind");

console.log("growth serum");
for (const [type, x] of [["zt:necromancer", 1200], [ACOLYTE, 1600]]) {
  const mob = ow.spawnEntity(type, { x, y: 64, z: 200 });
  runTicks(1);
  const bottle = ow.spawnEntity("zt:growth_serum", { x, y: 65, z: 200 });
  bottle.valid = false;
  world.afterEvents.projectileHitEntity.fire({
    projectile: bottle, dimension: ow, location: { x, y: 65, z: 200 }, hitVector: { x: 0, y: -1, z: 0 }, source: player,
    getEntityHit: () => ({ entity: mob }),
  });
  runTicks(1);
  const grown = all("zt:necromancer_titan").filter((t) => Math.abs(t.location.x - x) < 1);
  check(!mob.valid && grown.length === 1, "a " + type.replace(/^.*:/, "").replaceAll("_", " ") + " grows into a Necromancer Titan");
}

console.log("");
if (warnings.length) {
  console.log("script warnings:");
  for (const w of warnings.slice(0, 20)) console.log("  " + w);
}
console.log(failures === 0 && warnings.length === 0 ? "ALL GOOD" : `${failures} failures, ${warnings.length} warnings`);
process.exit(failures === 0 && warnings.length === 0 ? 0 : 1);
