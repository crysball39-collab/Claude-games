// The Necromancer's Staff in a player's hands: its two abilities (crouch to switch, use to cast),
// what each hits and spares, the undead it raises, whose side they're on and how long they stay.
// And every archer whose shots the scripts swap for arrows of their own: they hit what they're
// aimed at, though the game aims over it; and a skeleton Zealot keeps its distance.
//   node tools/sim/run.mjs staff          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ItemStack, Player, log, runTicks, setBlock, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};

await import("./scripts/main.js");
const St = await import("./scripts/staff.js");
const Bullets = await import("./scripts/bullets.js");
const Necro = await import("./scripts/necromancer.js");
const ow = world.getDimension("overworld");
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
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
runTicks(1);
const hpOf = (e) => e.getComponent("minecraft:health").currentValue;
const since = (n) => log.messages.slice(n);

// ---------------------------------------------------------------- the files
console.log("the staff");
const item = pack("ZombieTitan_BP/items/necromancer_staff.json")["minecraft:item"];
const ic = item.components;
check(item.description.identifier === St.ITEM && ic["minecraft:max_stack_size"] === 1 && ic["minecraft:rarity"] === "epic", "one to a stack, epic");
check(!!ic["minecraft:use_modifiers"] && ic["minecraft:cooldown"].type === "use", "using it reaches the script, and it shows when it has to rest");
const lang = readFileSync(join(root, "packs", "ZombieTitan_RP", "texts", "en_US.lang"), "utf8");
check(lang.includes(`item.${St.ITEM}.name=Necromancer's Staff`), "named the Necromancer's Staff");
const att = pack("ZombieTitan_RP/attachables/necromancer_staff.json")["minecraft:attachable"].description;
const model = pack("ZombieTitan_RP/models/entity/necromancer_staff.geo.json")["minecraft:geometry"][0];
const anims = pack("ZombieTitan_RP/animations/staff.animation.json").animations;
check(att.identifier === St.ITEM && att.geometry.default === model.description.identifier && ["staff", "orb", "halo", "motes"].every((b) => model.bones.some((o) => o.name === b)),
  "its own model in the hand: the staff, and the orb that floats over it");
check(Object.values(att.animations).filter((a) => a.startsWith("animation.")).every((a) => a in anims) && "animation.zt.staff.cast" in anims && "animation.zt.staff.summon" in anims,
  "held upright, thrust out for the orbs, raised for the summoning");

console.log("the allies' minds");
{
  /** Does a target filter let this in? */
  const lets = (f, families) => {
    if (f.all_of) return f.all_of.every((g) => lets(g, families));
    if (f.any_of) return f.any_of.some((g) => lets(g, families));
    if (f.test !== "is_family") throw new Error("filter " + f.test);
    const has = families.includes(f.value);
    return f.operator === "!=" ? !has : has;
  };
  const goes = (/** @type {any} */ b, /** @type {string[]} */ families) => b.entity_types.some((t) => lets(t.filters, families));
  const ZOMBIE = ["zombie", "undead", "monster", "mob"];
  const friends = [["player"], ["villager", "mob"], ["irongolem", "mob"], ["undead_ally", "undead", "mob"], ["snowgolem", "mob"]];
  for (const kind of ["zombie", "skeleton"]) {
    const e = pack(`ZombieTitan_BP/entities/ally_${kind}.json`)["minecraft:entity"];
    const c = e.components;
    const tame = e.component_groups["zt:bound"];
    const all = [c["minecraft:behavior.hurt_by_target"], c["minecraft:behavior.nearest_attackable_target"], tame["minecraft:behavior.owner_hurt_by_target"], tame["minecraft:behavior.owner_hurt_target"]];
    check(all.every((b) => b && goes(b, ZOMBIE)) && all.every((b) => friends.every((f) => !goes(b, f))),
      `a ${kind} fights monsters, whatever hurts it or its player, and whatever its player hurts; never players, villagers, golems or its own`);
    check(!!tame["minecraft:is_tamed"] && !!tame["minecraft:behavior.follow_owner"] && c["minecraft:tameable"].tame_event.event === "zt:bind" && !c["minecraft:type_family"].family.includes("monster"),
      `and follows its player (it's no monster: golems leave it be)`);
    check(c["minecraft:tameable"].tame_items !== St.ITEM, "taming one by hand can't use up the staff");
  }
  const bow = pack("ZombieTitan_BP/entities/ally_skeleton.json")["minecraft:entity"].components;
  const r = bow["minecraft:behavior.ranged_attack"];
  check(bow["minecraft:shooter"].def === St.SHOT && r.attack_radius >= 12 && r.attack_interval_min > 0 && r.attack_interval_max >= r.attack_interval_min, `the skeleton shoots from up to ${r.attack_radius} blocks`);
}

// ---------------------------------------------------------------- in the hand
const player = new Player(ow, { x: 0, y: 64, z: 0 });
ow.entities.push(player);
const slots = player.components["minecraft:equippable"].slots;
player.setRotation({ x: 0, y: 0 }); // (facing +z)
let n = log.messages.length;
/** One press: both of the game's events, as it sends them. */
const use = () => {
  world.afterEvents.itemUse.fire({ source: player, itemStack: slots.Mainhand });
  world.afterEvents.itemStartUse.fire({ source: player, itemStack: slots.Mainhand, useDuration: 5 });
};
const crouch = (ticks = 5) => {
  player.isSneaking = true;
  runTicks(ticks);
  player.isSneaking = false;
  runTicks(2);
};
const mode = () => St.MODES[St.state(player).mode];
const orbs = () => Bullets.flying().filter((b) => b.type === Bullets.ORB);
const allies = () => [St.ZOMBIE, St.SKELETON].flatMap((type) => ow.getEntities({ type }));
/** Something that doesn't move or fight back. */
function dummy(x, z, type = "minecraft:zombie", hp = 500) {
  const e = ow.spawnEntity(type, { x: player.location.x + x, y: 64, z: player.location.z + z });
  const h = e.getComponent("minecraft:health");
  h.max = hp;
  h.value = hp;
  return e;
}

console.log("switching by crouching");
crouch();
check(!since(n).some((m) => m.includes("Staff")), "without the staff in hand, crouching does nothing");
n = log.messages.length;
slots.Mainhand = new ItemStack(St.ITEM, 1);
runTicks(2);
check(mode() === "Triple Blue Orbs", "it starts on Triple Blue Orbs");
check(since(n).some((m) => m.includes("Triple Blue Orbs") && m.includes("crouch to switch")), "and says so, and how to switch");
check((slots.Mainhand.getLore?.() ?? []).some((l) => l.includes("Summon Undead Allies")), "its two abilities are written on it");
n = log.messages.length;
crouch(60);
check(mode() === "Summon Undead Allies" && since(n).filter((m) => m.includes("Summon Undead Allies")).length === 1, "crouching switches to Summon Undead Allies, once however long it's held");
crouch();
check(mode() === "Triple Blue Orbs", "crouching again switches back");
check(orbs().length === 0 && allies().length === 0, "switching casts nothing");
crouch();
world.afterEvents.playerLeave.fire({ playerId: player.id, playerName: player.name });
runTicks(2);
check(mode() === "Summon Undead Allies", "it remembers which, for a player who comes back");
crouch();

// ---------------------------------------------------------------- Triple Blue Orbs
console.log("Triple Blue Orbs");
{
  const at = 8;
  const off = Math.tan((St.CFG.fan * Math.PI) / 180) * at;
  const row = [dummy(-off, at), dummy(0, at), dummy(off, at)];
  use();
  const three = orbs();
  check(three.length === 3 && three.every((o) => o.owner === player && o.damage === St.CFG.orbDamage), `one press sends out three blue orbs, his to answer for (${three.length})`);
  const yaws = three.map((o) => (Math.atan2(-o.vel.x, o.vel.z) * 180) / Math.PI).sort((a, b) => a - b);
  check(Math.abs(yaws[1] - yaws[0] - St.CFG.fan) < 1 && Math.abs(yaws[2] - yaws[1] - St.CFG.fan) < 1, `fanned out ${yaws.map((y) => y.toFixed(0)).join(", ")} degrees`);
  check(log.animations.some(([, a]) => a === "animation.zt.staff.cast"), "the staff thrust out before them");
  runTicks(12);
  check(row.every((e) => 500 - hpOf(e) === St.CFG.orbDamage), `each hits for ${St.CFG.orbDamage} (${row.map((e) => 500 - hpOf(e)).join(", ")})`);
  check(log.particles.includes("zt:soul_burst") && orbs().length === 0, "and bursts");
  use();
  check(orbs().length === 0, "it can't be hurried");
  runTicks(St.CFG.orbRest);
  use();
  check(orbs().length === 3, "a second after the last, three more");
  runTicks(20);
  for (const e of row) e.remove();
  runTicks(20);

  // right up close, all three
  const close = dummy(0.2, 1.2);
  use();
  runTicks(4);
  check(500 - hpOf(close) === St.CFG.orbDamage * 3, `all three hit something right in front of you (${500 - hpOf(close)})`);
  close.remove();
  runTicks(20);

  // whom they spare
  const friend = new Player(ow, { x: 0, y: 64, z: 3 });
  friend.name = "Alex";
  ow.entities.push(friend);
  const others = [dummy(0, 4, "minecraft:villager_v2", 20), dummy(0, 5, "minecraft:iron_golem", 100), dummy(0, 6, "minecraft:cow", 10), dummy(0, 7, St.SKELETON, 30)];
  others[2].components["minecraft:is_tamed"] = {};
  const wild = dummy(0, 9);
  use();
  runTicks(14);
  check(hpOf(friend) === 20 && hpOf(others[0]) === 20 && hpOf(others[1]) === 100 && hpOf(others[2]) === 10 && hpOf(others[3]) === 30, "they pass by players, villagers, golems, pets and allies");
  check(500 - hpOf(wild) === St.CFG.orbDamage, "and hit the monster behind them");
  friend.valid = false;
  ow.entities = ow.entities.filter((e) => e !== friend);
  for (const e of others) e.remove();
  runTicks(20);

  // walls (once the two that missed have faded)
  runTicks(60);
  for (let x = -6; x <= 6; x++) for (let y = 64; y < 70; y++) setBlock(ow, x, y, 5, "minecraft:stone");
  use();
  runTicks(20);
  check(hpOf(wild) === 500 - St.CFG.orbDamage && orbs().length === 0, "a wall stops them");
  for (let x = -6; x <= 6; x++) for (let y = 64; y < 70; y++) setBlock(ow, x, y, 5, "minecraft:air");
  // nose to the wall: they don't come out behind it
  for (let x = -3; x <= 3; x++) for (let y = 64; y < 70; y++) setBlock(ow, x, y, 1, "minecraft:stone");
  runTicks(20);
  use();
  runTicks(20);
  check(hpOf(wild) === 500 - St.CFG.orbDamage && orbs().length === 0, "even with your nose to it");
  for (let x = -3; x <= 3; x++) for (let y = 64; y < 70; y++) setBlock(ow, x, y, 1, "minecraft:air");
  wild.remove();
  runTicks(20);

  // looking down from a height, and up
  const look = player.getViewDirection;
  const low = dummy(0, 7);
  player.location = { x: 0, y: 72, z: 0 };
  const h = player.getHeadLocation();
  const d = { x: 0, y: 65 - h.y, z: 7 };
  const l = Math.hypot(d.y, d.z);
  player.getViewDirection = () => ({ x: 0, y: d.y / l, z: d.z / l });
  use();
  runTicks(20);
  check(500 - hpOf(low) >= St.CFG.orbDamage, "aimed down from a height, they go where you look");
  low.remove();
  player.getViewDirection = () => ({ x: 0, y: 1, z: 0 });
  runTicks(20);
  use();
  check(orbs().length === 3 && orbs().every((o) => o.vel.y > 1), "and straight up, straight up");
  player.getViewDirection = look;
  player.location = { x: 0, y: 64, z: 0 };
  runTicks(90);
  check(orbs().length === 0, "what they miss with fades");
}

// ---------------------------------------------------------------- Summon Undead Allies
console.log("Summon Undead Allies");
crouch();
check(mode() === "Summon Undead Allies", "(chosen)");
n = log.messages.length;
let p0 = log.particles.length;
use();
const circles = log.particleAt.slice(p0).filter((p) => p.id === "zt:summon_circle");
check(circles.length === 4 && allies().length === 0, `four circles open (${circles.length})`);
check(circles.every((c) => Math.hypot(c.x, c.z) >= 1.2 && Math.hypot(c.x, c.z) <= 6) && circles.every((a) => circles.every((b) => a === b || Math.hypot(a.x - b.x, a.z - b.z) >= 1.5)),
  `round the player, apart from each other (${circles.map((c) => Math.hypot(c.x, c.z).toFixed(1)).join(", ")} blocks off)`);
check(log.animations.some(([, a]) => a === "animation.zt.staff.summon"), "the staff held high");
runTicks(St.CFG.riseAfter + 1);
let up = allies();
check(up.filter((e) => e.typeId === St.ZOMBIE).length === 2 && up.filter((e) => e.typeId === St.SKELETON).length === 2, `a second later two zombies and two skeletons climb out (${up.length})`);
const rose = system.currentTick;
check(up.every((e) => e.getComponent("minecraft:tameable").tamedToPlayerId === player.id && e.getComponent("minecraft:is_tamed")), "all four are the player's");
check(up.some((e) => e.nameTag === "§bSteve's Zombie") && up.some((e) => e.nameTag === "§bSteve's Skeleton"), "and named so");
check(up.every((e) => circles.some((c) => Math.hypot(c.x - e.location.x, c.z - e.location.z) < 0.1)), "each out of its own circle");
{
  const z = up.find((e) => e.typeId === St.ZOMBIE);
  z.applyDamage(8, { cause: "entityAttack", damagingEntity: player });
  z.applyDamage(8, { cause: "projectile", damagingEntity: up.find((e) => e.typeId === St.SKELETON) });
  check(hpOf(z) === 40, "their player can't hurt them, nor they each other");
  const m = dummy(9, 9);
  z.applyDamage(8, { cause: "entityAttack", damagingEntity: m });
  check(hpOf(z) === 32, "monsters can");
  m.remove();
}
n = log.messages.length;
use();
runTicks(St.CFG.riseAfter + 2);
check(allies().length === 4 && since(n).some((m) => /recharging.*\d+s/.test(m)), `no more until it has rested (${since(n).find((m) => m.includes("recharging"))?.replace(/§./g, "").replace("[actionbar] ", "")})`);
crouch();
use();
check(orbs().length === 3, "the orbs needn't wait for that");
runTicks(20);

console.log("they fight for you");
{
  const s = up.find((e) => e.typeId === St.SKELETON);
  s.location = { x: 3.5, y: 64, z: 0.5 };
  const foe = dummy(3.5, 14.5);
  player.location = { x: 3.5, y: 64, z: 6.5 }; // (right in its line)
  const loose = (/** @type {number} */ up2, /** @type {number} */ aside = 0) => {
    const a = ow.spawnEntity(St.SHOT, { x: s.location.x, y: 65.5, z: s.location.z });
    a.getComponent("minecraft:projectile").owner = s;
    a.getComponent("minecraft:projectile").shoot({ x: aside, y: up2, z: 1.5 });
    return a;
  };
  const shot = loose(0.3);
  runTicks(1);
  const arrow = Bullets.flying().find((b) => b.type === Bullets.SOUL);
  check(!shot.valid && arrow?.owner === s, "what its bow looses becomes a blue arrow");
  check(arrow.entity.props["zt:yaw"] !== undefined && Math.abs(arrow.entity.props["zt:yaw"]) < 8, "pointing the way it flies");
  runTicks(14);
  check(500 - hpOf(foe) === St.CFG.arrowDamage && hpOf(player) === 20, `past its player, into the monster, though it was aimed over it (${500 - hpOf(foe)})`);
  // a cow by its line, and nothing else: it's the monster it wants
  const cow = dummy(3.2, 8, "minecraft:cow", 10);
  loose(0.3);
  runTicks(16);
  check(500 - hpOf(foe) === St.CFG.arrowDamage * 2, "a cow standing by its line isn't what it was aimed at");
  cow.remove();
  foe.remove();
  // point-blank: it lands before it's swapped
  const near = dummy(3.5, 1.4);
  world.afterEvents.projectileHitEntity.fire({ projectile: { typeId: St.SHOT, isValid: false }, dimension: ow, location: { ...near.location }, hitVector: { x: 0, y: 0, z: 1 }, source: s,
    getEntityHit: () => ({ entity: near }) });
  check(500 - hpOf(near) === St.CFG.arrowDamage, "one that lands at once hurts all the same");
  near.remove();
  player.location = { x: 0, y: 64, z: 0 };
}

console.log("they stay by you");
{
  player.location = { x: 60, y: 64, z: 0 };
  runTicks(11);
  up = allies();
  check(up.length === 4 && up.every((e) => Math.hypot(e.location.x - 60, e.location.z) < 6), "left far behind, they're brought along");
  player.location = { x: 0, y: 64, z: 0 };
  runTicks(11);
  runTicks(St.CFG.life - (system.currentTick - rose) - 90);
  check(allies().length === 4, "for a minute");
  p0 = log.particles.length;
  runTicks(60);
  check(allies().length === 4 && log.particles.slice(p0).filter((p) => p === "zt:staff_spark").length > 12, "(sparking as their time runs out)");
  runTicks(45);
  check(allies().length === 0 && St.allyStates().size === 0, `then they crumble (${((system.currentTick - rose) / 20).toFixed(0)} s)`);
}

console.log("again, and again");
{
  crouch();
  check(mode() === "Summon Undead Allies", "(chosen)");
  n = log.messages.length;
  use();
  runTicks(St.CFG.riseAfter + 1);
  check(allies().length === 4 && since(n).some((m) => m.includes("Rise, and fight for me")), "rested, it raises four more");
  const first = new Set(allies().map((e) => e.id));
  n = log.messages.length;
  runTicks(St.CFG.summonRest - St.CFG.riseAfter + 1);
  check(since(n).some((m) => m.includes("ready!")), "it says when it's ready again");
  use();
  runTicks(St.CFG.riseAfter + 1);
  check(allies().length === 8, "four more while the last are still up");
  St.state(player).ready[1] = 0;
  use();
  runTicks(St.CFG.riseAfter + 1);
  check(allies().length === St.CFG.cap && allies().every((e) => !first.has(e.id)), `never more than ${St.CFG.cap}: the oldest crumble`);
  // the player falls
  player.applyDamage(100, { cause: "entityAttack" });
  runTicks(2);
  check(allies().length === 0, "when their player falls, they fall");
  player.respawn({ x: 0, y: 64, z: 0 });
  runTicks(5);
  St.state(player).ready[1] = 0;
  use();
  runTicks(3);
  world.afterEvents.playerLeave.fire({ playerId: player.id, playerName: player.name });
  runTicks(St.CFG.riseAfter + 5);
  check(allies().length === 0, "none rise for a player who has left");
  St.state(player).ready[1] = 0;
  runTicks(5);
  use();
  runTicks(St.CFG.riseAfter + 1);
  check(allies().length === 4, "(four up)");
  player.teleport({ x: 0, y: 64, z: 0 }, { dimension: world.getDimension("nether") });
  runTicks(11);
  check(allies().length === 0, "when the player goes to another dimension, they crumble");
  player.teleport({ x: 0, y: 64, z: 0 }, { dimension: ow });
  runTicks(5);
}

console.log("where there's no room, and left-over ones");
{
  St.state(player).ready[1] = 0;
  player.location = { x: 0, y: 140, z: 0 };
  n = log.messages.length;
  use();
  check(since(n).some((m) => m.includes("no room")) && St.state(player).ready[1] === 0, "high in the air there's nowhere for them to rise, and it isn't used up");
  player.location = { x: 0, y: 64, z: 0 };
  // down in a shaft one block wide
  for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) for (let y = 64; y < 68; y++) if (x || z) setBlock(ow, x, y, z, "minecraft:stone");
  player.location = { x: 0.5, y: 64, z: 0.5 };
  runTicks(5);
  use();
  runTicks(St.CFG.riseAfter + 1);
  check(allies().length === 4 && allies().every((e) => Math.floor(e.location.x) === 0 && Math.floor(e.location.z) === 0), "in a shaft they come up right by the player, not in the stone");
  for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) for (let y = 64; y < 68; y++) if (x || z) setBlock(ow, x, y, z, "minecraft:air");
  world.afterEvents.playerLeave.fire({ playerId: player.id, playerName: player.name });
  check(allies().length === 0, "(gone with their player)");

  // some the world was saved with
  const mine = ow.spawnEntity(St.ZOMBIE, { x: 3, y: 64, z: 3 });
  mine.getComponent("minecraft:tameable").tame(player);
  const stray = ow.spawnEntity(St.SKELETON, { x: 90, y: 64, z: 90 });
  stray.getComponent("minecraft:tameable").tamedToPlayerId = "someone gone";
  const called = ow.spawnEntity(St.SKELETON, { x: 5, y: 64, z: 5 });
  runTicks(60);
  check(mine.valid && St.allyStates().get(mine.id)?.owner === player.id, "one the world was saved with is still its player's");
  check(!stray.valid, "one whose player isn't here crumbles");
  check(called.valid && called.getComponent("minecraft:tameable").tamedToPlayerId === player.id, "one called up by a command joins whoever's by");
  runTicks(St.CFG.life);
  check(!mine.valid && !called.valid, "their minute runs out too");
}
slots.Mainhand = undefined;
runTicks(3);

// ---------------------------------------------------------------- him and them
console.log("the Necromancer");
{
  const drops = readFileSync(join(process.cwd(), "scripts", "necromancer.js"), "utf8");
  check(Necro.STAFF === St.ITEM && /\[\[STAFF, 1\]/.test(drops), "he drops it (the tower's test sees it fall)");
}

// ---------------------------------------------------------------- the archers
console.log("the archers hit what they aim at");
const hp0 = player.getComponent("minecraft:health");
hp0.max = 1e6;
hp0.value = 1e6;
player.location = { x: 0.5, y: 64, z: 0.5 };
for (const [kind, shot, bullet, name] of [
  ["zt:shroom_skeleton", "zt:spore_arrow", Bullets.HOSTILE, "a Shroom Skeleton"],
  ["zt:radioactive_skeleton", "zt:radioactive_shot", Bullets.ARROW, "a Radioactive Skeleton"],
]) {
  let hits = 0;
  let straight = 0;
  const far = 14;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const archer = ow.spawnEntity(kind, { x: 0.5 + Math.cos(a) * far, y: 64, z: 0.5 + Math.sin(a) * far });
    const e = ow.spawnEntity(shot, { x: archer.location.x, y: 65.6, z: archer.location.z });
    e.getComponent("minecraft:projectile").owner = archer;
    // (the game aims over you by a fifth of how far off you are; every third is caught before it's moving)
    const v = { x: -Math.cos(a) * far, y: 64 + 1.1 - 65.6 + far * 0.2, z: -Math.sin(a) * far };
    const l = Math.hypot(v.x, v.y, v.z);
    if (k % 3) e.getComponent("minecraft:projectile").shoot({ x: (v.x / l) * 1.6, y: (v.y / l) * 1.6, z: (v.z / l) * 1.6 });
    const was = player.damageTaken;
    runTicks(1);
    if (Bullets.flying().some((b) => b.type === bullet)) straight++;
    runTicks(30);
    if (player.damageTaken > was) hits++;
    archer.remove();
    player.removeEffect?.("poison");
  }
  check(straight === 24 && hits >= 22, `${name} at ${far} blocks: ${hits} of ${straight} arrows hit, though the game aims them over your head`);
}

console.log("a skeleton Zealot keeps its distance");
{
  const z = ow.spawnEntity("zt:skeleton_minion", { x: 0.5, y: 64, z: 4.5 }, { spawnEvent: "zt:as_zealot" });
  const pushes = [];
  const impulse = z.applyImpulse.bind(z);
  z.applyImpulse = (v) => {
    pushes.push(v);
    impulse(v);
    z.velocity = { x: 0, y: 0, z: 0 };
  };
  runTicks(260);
  check(pushes.length >= 2 && pushes.every((v) => v.z > 0.5 && v.y > 0), `with you four blocks off it springs back from you (${pushes.length} times)`);
  pushes.length = 0;
  z.location = { x: 0.5, y: 64, z: 9.5 };
  runTicks(260);
  check(pushes.length === 0, "nine blocks off it stands and shoots: it never leaps at you");
  z.remove();
  const zz = ow.spawnEntity("zt:zombie_minion", { x: 0.5, y: 64, z: 9.5 }, { spawnEvent: "zt:as_zealot" });
  let toward = 0;
  zz.applyImpulse = (v) => {
    if (v.z < 0) toward++;
  };
  runTicks(260);
  check(toward >= 2, "(a zombie Zealot still leaps at you)");
  zz.remove();
}

check(warnings.length === 0, "no script warnings" + (warnings.length ? ": " + warnings.slice(0, 3).join(" | ") : ""));
console.log(failures === 0 ? "ALL GOOD" : failures + " FAILED");
process.exit(failures === 0 ? 0 : 1);
