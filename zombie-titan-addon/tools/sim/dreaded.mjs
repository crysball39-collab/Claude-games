// The Dreaded Staff, which the Dread Lich leaves (dread.mjs sees it fall), in a player's hands:
// its four abilities (crouch to switch, use to cast), what each of them hits and whom it spares, the
// green fire it lights, the dead it raises, and what happens when it's put away in the middle of
// something, or its player falls.
//   node tools/sim/run.mjs dreaded          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ItemStack, Player, log, runTicks, setBlock, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};

await import("./scripts/main.js");
const Dr = await import("./scripts/dreaded_staff.js");
const D = await import("./scripts/dread.js");
const Fires = await import("./scripts/fires.js");
const Lich = await import("./scripts/dread_lich.js");
const Bullets = await import("./scripts/bullets.js");
const N = await import("./scripts/necromancer.js");
const U = await import("./scripts/util.js");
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
const { CFG } = Dr;
const hpOf = (e) => e.getComponent("minecraft:health").currentValue;
const since = (n) => log.messages.slice(n).map((m) => m.replace(/§./g, "").replace(/\n/g, " "));

// ---------------------------------------------------------------- the files
console.log("the staff");
const item = pack("ZombieTitan_BP/items/dreaded_staff.json")["minecraft:item"];
const ic = item.components;
check(item.description.identifier === Dr.ITEM && Dr.ITEM === Lich.STAFF && ic["minecraft:max_stack_size"] === 1 && ic["minecraft:rarity"] === "epic", "what the Lich drops: one to a stack, epic");
check(!!ic["minecraft:use_modifiers"] && ic["minecraft:cooldown"].type === "use" && ic["minecraft:use_modifiers"].movement_modifier === 1, "using it reaches the script, and doesn't slow whoever holds it");
const lang = readFileSync(join(root, "packs", "ZombieTitan_RP", "texts", "en_US.lang"), "utf8");
check(lang.includes(`item.${Dr.ITEM}.name=The Dreaded Staff`), "named The Dreaded Staff");
const att = pack("ZombieTitan_RP/attachables/dreaded_staff.json")["minecraft:attachable"].description;
const model = pack("ZombieTitan_RP/models/entity/dreaded_staff.geo.json")["minecraft:geometry"][0];
const anims = pack("ZombieTitan_RP/animations/dreaded_staff.animation.json").animations;
const reset = pack("ZombieTitan_RP/animations/zt_misc.animation.json").animations;
check(att.identifier === Dr.ITEM && att.geometry.default === model.description.identifier && model.bones.some((b) => /orb/.test(b.name)), "its own model in the hand, green orb and all");
check(Object.values(att.animations).filter((a) => a.startsWith("animation.")).every((a) => a in anims) && ["volley", "summon", "slam", "spin"].every((a) => `animation.zt.dreaded.${a}` in anims),
  "each ability has a gesture of its own");
check(anims["animation.zt.dreaded.spin"].animation_length * 20 >= CFG.spinTicks && "animation.zt.player.reset" in reset, "(the whirl lasts as long as the ring of flames)");

console.log("the allies' minds");
{
  const lets = (f, families) => {
    if (f.all_of) return f.all_of.every((g) => lets(g, families));
    if (f.any_of) return f.any_of.some((g) => lets(g, families));
    if (f.test !== "is_family") throw new Error("filter " + f.test);
    const has = families.includes(f.value);
    return f.operator === "!=" ? !has : has;
  };
  const goes = (b, families) => b.entity_types.some((t) => lets(t.filters, families));
  const MONSTER = ["zombie", "undead", "monster", "mob"];
  const friends = [["player"], ["villager", "mob"], ["irongolem", "mob"], ["undead_ally", "undead", "mob"], ["snowgolem", "mob"]];
  const was = pack("ZombieTitan_BP/entities/ally_zombie.json")["minecraft:entity"].components;
  for (const kind of ["zombie", "skeleton", "knight"]) {
    const e = pack(`ZombieTitan_BP/entities/dread_ally_${kind}.json`)["minecraft:entity"];
    const c = e.components;
    const tame = e.component_groups["zt:bound"];
    const all = [c["minecraft:behavior.hurt_by_target"], c["minecraft:behavior.nearest_attackable_target"], tame["minecraft:behavior.owner_hurt_by_target"], tame["minecraft:behavior.owner_hurt_target"]];
    check(all.every((b) => b && goes(b, MONSTER)) && all.every((b) => friends.every((f) => !goes(b, f))) && !!tame["minecraft:behavior.follow_owner"] && !c["minecraft:type_family"].family.includes("monster"),
      `a ${kind} fights monsters and whatever its player fights; never players, villagers, golems or its own`);
  }
  const knight = pack("ZombieTitan_BP/entities/dread_ally_knight.json")["minecraft:entity"].components;
  check(knight["minecraft:health"].max > was["minecraft:health"].max * 2 && knight["minecraft:attack"].damage > was["minecraft:attack"].damage * 1.5, `the knight has ${knight["minecraft:health"].max} health and hits for ${knight["minecraft:attack"].damage}`);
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
const mode = () => Dr.MODES[Dr.state(player).mode];
const choose = (name) => {
  for (let i = 0; i < 4 && mode() !== name; i++) crouch();
};
const rested = () => {
  Dr.state(player).ready.fill(0);
  Dr.state(player).lastUse = -99;
};
const orbs = () => Bullets.flying().filter((b) => b.type === Bullets.DREAD);
const allies = () => [Dr.KNIGHT, Dr.ZOMBIE, Dr.SKELETON].flatMap((type) => ow.getEntities({ type }));
const played = (from, name) => log.animations.slice(from).some(([, a]) => a === "animation.zt.dreaded." + name);
/** Something that doesn't move or fight back. */
function dummy(x, z, type = "minecraft:zombie", hp = 500) {
  const e = ow.spawnEntity(type, { x: player.location.x + x, y: 64, z: player.location.z + z });
  const h = e.getComponent("minecraft:health");
  h.max = hp;
  h.value = hp;
  return e;
}
/** Everyone it mustn't hurt, stood in a row from (x, z) on. @param {[number, number][]} places */
function friends(places) {
  const kinds = ["minecraft:villager_v2", "minecraft:iron_golem", "minecraft:cow", Dr.SKELETON, "zt:ally_zombie"];
  const friend = new Player(ow, { x: places[0][0], y: 64, z: places[0][1] });
  friend.name = "Alex";
  ow.entities.push(friend);
  const others = kinds.map((k, i) => dummy(places[i + 1][0], places[i + 1][1], k, 100));
  others[2].components["minecraft:is_tamed"] = {};
  return {
    fine: () => friend.damageTaken === 0 && others.every((e) => hpOf(e) === 100) && [friend, ...others].every((e) => !Fires.fires().has(e.id)),
    who: () => [friend, ...others].filter((e) => e.damageTaken).map((e) => e.typeId).join(", "),
    gone: () => {
      friend.valid = false;
      ow.entities = ow.entities.filter((e) => e !== friend);
      for (const e of others) e.remove();
      runTicks(1);
    },
  };
}
/** Whom a cast hurt: their losses once it's over. */
const losses = (list) => list.map((e) => 500 - hpOf(e));

console.log("switching by crouching");
slots.Mainhand = new ItemStack(Dr.ITEM, 1);
runTicks(2);
check(Dr.MODES.join(", ") === "Triple Orb Shots, Summon Undead, Ground Slam, Staff Spin", `four abilities: ${Dr.MODES.join(", ")}`);
check(mode() === "Triple Orb Shots" && since(n).some((m) => m.includes("Triple Orb Shots") && m.includes("crouch to switch")), "it starts on the first, and says so, and how to switch");
check(Dr.MODES.every((m) => (slots.Mainhand.getLore?.() ?? []).some((l) => l.includes(m))), "all four are written on it");
{
  const seen = [];
  for (let i = 0; i < 4; i++) {
    n = log.messages.length;
    crouch(i === 1 ? 60 : 5);
    seen.push(mode());
    if (!since(n).some((m) => m.includes(mode()))) seen.push("(unsaid)");
  }
  check(seen.join() === [...Dr.MODES.slice(1), Dr.MODES[0]].join(), "crouching goes round them, one at a time however long it's held, and names each");
  crouch();
  crouch();
  world.afterEvents.playerLeave.fire({ playerId: player.id, playerName: player.name });
  runTicks(2);
  check(mode() === "Ground Slam", "it remembers which, for a player who comes back");
  check(!orbs().length && !allies().length && !D.surging().length, "switching casts nothing");
}

// ---------------------------------------------------------------- Triple Orb Shots
console.log("Triple Orb Shots");
choose("Triple Orb Shots");
{
  const at = 14; // (far enough that they stand further apart than a burst reaches)
  const off = Math.tan((CFG.fan * Math.PI) / 180) * at;
  const row = [dummy(-off, at), dummy(0, at), dummy(off, at)];
  const a0 = log.animations.length;
  use();
  /** @type {Map<string, { t: number, b: any, big: boolean }>} */
  const shots = new Map();
  const watch = () => {
    for (const b of orbs()) if (!shots.has(b.entity.id)) shots.set(b.entity.id, { t: system.currentTick, b, big: b.entity.getProperty("zt:big") });
  };
  runTicks(45, watch);
  const times = [...new Set([...shots.values()].map((s) => s.t))];
  check(shots.size === 9 && times.length === 3 && times[1] - times[0] === CFG.volleyEvery && times[2] - times[1] === CFG.volleyEvery, "one press: three volleys of three, half a second apart");
  check([...shots.values()].every((s) => s.b.owner === player && s.b.damage === CFG.orbDamage && s.big) && played(a0, "volley"), "big green orbs, the player's to answer for");
  check(losses(row).every((d) => d === CFG.orbDamage * 3), `each hits for ${CFG.orbDamage}, three times running (${losses(row).join(", ")})`);
  for (const e of row) e.remove();
  runTicks(CFG.volleyRest);

  // the bursts reach what's near, and only that
  const hit = dummy(0, 8);
  const beside = dummy(1.4, 8.4);
  const far = dummy(5.5, 8);
  use();
  runTicks(40);
  check(500 - hpOf(hit) >= CFG.orbDamage * 3 && 500 - hpOf(beside) > 0 && hpOf(far) === 500, `where they burst, whatever's near is hurt too (${losses([beside]).join()}), and nothing further off`);
  for (const e of [hit, beside, far]) e.remove();

  // it can't be hurried
  runTicks(CFG.volleyRest);
  runTicks(90);
  shots.clear();
  for (let i = 0; i < 8; i++) {
    use();
    runTicks(5, watch);
  }
  runTicks(CFG.volleyRest - 45, watch);
  check(shots.size === 9, `pressing on and on doesn't hurry it (${shots.size} orbs)`);

  // whom they spare: a crowd between the player and a monster
  runTicks(60);
  const f = friends([[0, 3], [0.2, 4], [-0.2, 5], [0.1, 6], [0, 7], [0, 8]]);
  const wild = dummy(0, 9);
  use();
  runTicks(40);
  check(f.fine(), `they pass by players, villagers, golems, pets and allies, and their bursts spare them (${f.who() || "nobody hurt"})`);
  check(500 - hpOf(wild) >= CFG.orbDamage * 3, "and hit the monster behind them");
  f.gone();
  // walls
  runTicks(80);
  let had = hpOf(wild);
  for (let x = -8; x <= 8; x++) for (let y = 64; y < 72; y++) setBlock(ow, x, y, 5, "minecraft:stone");
  use();
  runTicks(50);
  check(hpOf(wild) === had && orbs().length === 0, "a wall stops them");
  for (let x = -8; x <= 8; x++) for (let y = 64; y < 72; y++) setBlock(ow, x, y, 5, "minecraft:air");
  wild.remove();
  // put away between two volleys
  runTicks(90);
  shots.clear();
  use();
  runTicks(4, watch);
  slots.Mainhand = undefined;
  runTicks(40, watch);
  check(shots.size === 3, `put away between two volleys, it shoots no more (${shots.size} orbs)`);
  slots.Mainhand = new ItemStack(Dr.ITEM, 1);
  runTicks(80);
}

// ---------------------------------------------------------------- Ground Slam
console.log("Ground Slam");
choose("Ground Slam");
{
  rested();
  const a0 = log.animations.length;
  // one ahead, one to each side, one behind, one right by, one between two of them
  const ahead = dummy(0, 9);
  const round = [dummy(-9, 0), dummy(9, 0), dummy(0, -9)];
  const by = dummy(0.5, 2);
  const between = dummy(7, 7);
  use();
  runTicks(CFG.slamAt - 1);
  check(!D.surging().length && by.damageTaken === 0, "the staff goes up first,");
  runTicks(1);
  const running = [...D.surging()];
  check(running.length === 4 && running.some((s) => s.dir.z > 0.99) && Math.abs(running.reduce((a, s) => a + s.dir.x + s.dir.z, 0)) < 1e-6 && played(a0, "slam"),
    "then its foot strikes the ground: four surges, one the way the player faces");
  runTicks(40);
  check([ahead, ...round].every((e) => 500 - hpOf(e) === CFG.slamDamage), `each hits what's in its way for ${CFG.slamDamage} (${losses([ahead, ...round]).join(", ")})`);
  check(500 - hpOf(by) === CFG.slamDamage && by.knockbacks.length === 1 && hpOf(between) === 500, "what's right there feels the blow once; what's between them, nothing");
  for (const e of [ahead, ...round, by, between]) e.remove();
  n = log.messages.length;
  use();
  runTicks(CFG.slamAt + 1);
  check(!D.surging().length && since(n).some((m) => /recharging.*\d+s/.test(m)), "then it has to rest");
  n = log.messages.length;
  runTicks(CFG.slamRest);
  check(since(n).some((m) => m.includes("Ground Slam ready!")), "(and says when it has)");
  const f = friends([[0, 2], [0, 5], [5, 0], [-5, 0], [0, -5], [0, 8]]);
  use();
  runTicks(50);
  check(f.fine(), `it spares players, villagers, golems, pets and allies (${f.who() || "nobody hurt"})`);
  f.gone();
  // nothing under them
  rested();
  player.location = { x: 0, y: 90, z: 0 };
  n = log.messages.length;
  use();
  runTicks(CFG.slamAt + 1);
  check(!D.surging().length && since(n).some((m) => m.includes("no ground")) && Dr.state(player).ready[2] === 0, "high in the air there's no ground to strike, and it isn't used up");
  player.location = { x: 0, y: 64, z: 0 };
  runTicks(5);
}

// ---------------------------------------------------------------- Staff Spin
console.log("Staff Spin");
choose("Staff Spin");
{
  rested();
  const a0 = log.animations.length;
  const near = dummy(2.5, 0);
  const far = dummy(7, 0);
  const p0 = log.particleAt.length;
  use();
  runTicks(CFG.spinTicks + 2);
  const rings = log.particleAt.slice(p0).filter((p) => p.id === "zt:dread_ring");
  check(played(a0, "spin") && rings.length > 25 && rings.every((p) => p.y === 64), "round and round, with a ring of green flames about the player's feet");
  const hits = near.knockbacks.length;
  check(hits >= 7 && hits <= 9 && 500 - hpOf(near) >= hits * CFG.spinDamage && hpOf(far) === 500, `what's in it is hit ${hits} times in five seconds (${losses([near]).join()} damage); what isn't, isn't`);
  check(Fires.fires().has(near.id), "and burns green");
  const was = hpOf(near);
  runTicks(CFG.burn.ticks + 10);
  check(!Fires.fires().size && was - hpOf(near) >= CFG.burn.damage * 5, `for six seconds more (${was - hpOf(near)})`);
  near.remove();
  far.remove();

  // it goes with the player
  rested();
  const path = [dummy(6, 0), dummy(12, 0), dummy(18, 0)];
  use();
  runTicks(CFG.spinTicks + 2, () => void (player.location.x += 0.2));
  check(path.every((e) => 500 - hpOf(e) > 0), `it goes with the player: everything they walk through is hit (${losses(path).join(", ")})`);
  for (const e of path) e.remove();
  Fires.fires().clear();
  player.location = { x: 0, y: 64, z: 0 };

  const f = friends([[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [2, 2], [-2, 2]]);
  rested();
  use();
  runTicks(CFG.spinTicks + 2);
  check(f.fine(), `it spares players, villagers, golems, pets and allies (${f.who() || "nobody hurt"})`);
  f.gone();

  // put away in the middle of it
  rested();
  const by = dummy(2, 0);
  use();
  runTicks(30);
  slots.Mainhand = new ItemStack("minecraft:apple", 1);
  const a1 = log.animations.length;
  runTicks(3);
  const then = by.knockbacks.length;
  runTicks(60);
  check(then > 0 && by.knockbacks.length === then && log.animations.slice(a1).some(([, a]) => a === "animation.zt.player.reset"), "put away in the middle of it, it's over: no ring, and no whirling arms");
  slots.Mainhand = new ItemStack(Dr.ITEM, 1);
  runTicks(3);
  // one thing at a time
  rested();
  use();
  runTicks(10);
  choose("Triple Orb Shots");
  use();
  runTicks(5);
  check(!orbs().length, "one thing at a time: nothing else can be cast while it whirls");
  // and falling ends it
  const k = by.knockbacks.length;
  player.applyDamage(100, { cause: "entityAttack" });
  runTicks(20);
  check(by.knockbacks.length <= k + 1, "when the player falls, so does it");
  player.respawn({ x: 0, y: 64, z: 0 });
  by.remove();
  Fires.fires().clear();
  runTicks(120);
}

// ---------------------------------------------------------------- Summon Undead
console.log("Summon Undead");
choose("Summon Undead");
let rose = 0;
{
  rested();
  n = log.messages.length;
  const p0 = log.particleAt.length;
  const a0 = log.animations.length;
  use();
  const circles = log.particleAt.slice(p0).filter((p) => /_circle$/.test(p.id));
  check(circles.length === 5 && circles.every((p) => p.id === "zt:dread_circle") && !allies().length && played(a0, "summon") && since(n).some((m) => m.includes("Rise, and serve me!")), "five green circles open");
  runTicks(CFG.riseAfter + 1);
  const up = allies();
  rose = system.currentTick;
  check(up.filter((e) => e.typeId === Dr.KNIGHT).length === 1 && up.filter((e) => e.typeId === Dr.ZOMBIE).length === 2 && up.filter((e) => e.typeId === Dr.SKELETON).length === 2, "a second later a Dread Knight, two zombies and two skeletons climb out");
  check(up.every((e) => e.getComponent("minecraft:tameable").tamedToPlayerId === player.id) && up.some((e) => e.nameTag === "§aSteve's Knight"), "all of them the player's, and named so");
  // their arrows
  const s = up.find((e) => e.typeId === Dr.SKELETON);
  s.location = { x: 3.5, y: 64, z: 0.5 };
  const foe = dummy(3.5, 14.5);
  player.location = { x: 3.5, y: 64, z: 6.5 }; // (right in its line)
  const a = ow.spawnEntity("zt:soul_shot", { x: 3.5, y: 65.5, z: 0.5 });
  a.getComponent("minecraft:projectile").owner = s;
  a.getComponent("minecraft:projectile").shoot({ x: 0, y: 0.3, z: 1.5 });
  runTicks(1);
  const arrow = Bullets.flying().find((b) => b.owner === s);
  runTicks(14);
  check(arrow?.type === Bullets.ARROW && 500 - hpOf(foe) === CFG.arrowDamage && hpOf(player) === 20, `their skeletons' green arrows fly past the player into the monster (${500 - hpOf(foe)})`);
  foe.remove();
  player.location = { x: 0, y: 64, z: 0 };
  // whom they and the staff's own magic spare
  const foul = dummy(0, 3);
  D.slam(ow, { x: 0, y: 64, z: 0 }, 0, foul, { shock: 6, surges: { damage: 10, speed: 1, length: 10, width: 3, size: 1, hits: D.notMonsters } });
  const hurt = allies().some((e) => e.damageTaken > 0);
  runTicks(20);
  foul.remove();
  check(hurt, "(a monster's magic does hurt them)");
  runTicks(CFG.life - (system.currentTick - rose) - 20);
  const stayed = allies().length;
  runTicks(45);
  check(stayed === 5 && !allies().length && !Dr.allyStates().size, `they stay ${CFG.life / 20} seconds, then crumble`);
}
{
  rested();
  for (let i = 0; i < 3; i++) {
    use();
    runTicks(CFG.riseAfter + 2);
    rested();
  }
  check(allies().length === CFG.cap, `never more than ${CFG.cap} of them`);
  player.applyDamage(100, { cause: "entityAttack" });
  runTicks(2);
  check(!allies().length, "when their player falls, they fall");
  player.respawn({ x: 0, y: 64, z: 0 });
  runTicks(5);
}

// ---------------------------------------------------------------- both staffs, and him
console.log("both staffs, and him");
{
  // the Necromancer's Staff still has its own abilities, its own chosen one and its own rest
  const St = await import("./scripts/staff.js");
  choose("Ground Slam");
  slots.Mainhand = new ItemStack(St.ITEM, 1);
  runTicks(3);
  crouch();
  check(St.MODES[St.state(player).mode] === "Summon Undead Allies" && mode() === "Ground Slam", "each staff keeps its own choice");
  slots.Mainhand = new ItemStack(Dr.ITEM, 1);
  runTicks(3);

  // against the one who left it
  const him = ow.spawnEntity(Lich.TYPE, { x: 0, y: 64, z: 9 });
  const hp = player.getComponent("minecraft:health");
  runTicks(200, () => {
    hp.setCurrentValue(20);
    return him.getProperty("zt:ward") === false && !Lich.states().get(him.id).act;
  });
  him.location = { x: 0, y: 64, z: 9 };
  Lich.states().get(him.id).blinkAt = 1e9;
  Lich.states().get(him.id).rest = 200;
  rested();
  use();
  runTicks(40, () => void hp.setCurrentValue(20));
  check(500 - hpOf(him) === CFG.slamDamage, `another like him feels it too (${500 - hpOf(him)})`);
  him.kill();
  runTicks(5);
  for (const e of ow.getEntities({ tags: [N.RAISED_TAG] })) e.remove();
  runTicks(100);
}
check(Object.values(U).length > 10 && warnings.length === 0, `no warnings (${warnings.length}${warnings.length ? ": " + warnings[0] : ""})`);
console.log(failures === 0 ? "dreaded OK" : `${failures} checks failed`);
process.exit(failures === 0 ? 0 : 1);
