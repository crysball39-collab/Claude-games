// The Dread Tower and the Dread Lich. The template first, as the world generator sets it down: ten
// runes one over the other, a way up from the door that each gate shuts and nothing else does, light
// everywhere so nothing spawns there by itself, and room for the dead to rise. Then the climb: ten
// floors in order, better and better armored, Dread Knights from the fourth, the Necromancer on the
// fifth (with this tower's undead, and in its colors), gates and chests. Then the Lich: each of his
// four attacks, what there is to do against them, how he gets about, his second phase, his death;
// and one called up out in the open. (The staff he leaves has a test of its own: dreaded.mjs.)
//   node tools/sim/run.mjs dread          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GameMode, ItemStack, Player, blockContainer, blockId, blockPerm, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";
import { Structure } from "./structure.mjs";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};

await import("./scripts/main.js");
const T = await import("./scripts/tower.js");
const N = await import("./scripts/necromancer.js");
const D = await import("./scripts/dread.js");
const Fires = await import("./scripts/fires.js");
const Lich = await import("./scripts/dread_lich.js");
const U = await import("./scripts/util.js");
const Bullets = await import("./scripts/bullets.js");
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
const trace = (...a) => process.env.ZT_TRACE && console.log("    ..", ...a);
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
runTicks(1);
const KIND = T.DREAD;
const STEP = 8;
const FLOORS = KIND.floors.length;
const LAST = FLOORS - 1;

// ---------------------------------------------------------------- the template
console.log("the tower");
const tower = new Structure(ow, root, "dread_tower", { mid: 19, gate: KIND.gate });
for (const name of ["dread_light", "dread_lantern", "dread_brazier", "dread_gate"]) {
  tower.glow["zt:" + name] = pack(`ZombieTitan_BP/blocks/${name}.json`)["minecraft:block"].components["minecraft:light_emission"];
}
tower.glow[KIND.rune] = 5; // (a burnt-out one's)
const [W, H, L] = tower.size;
check(FLOORS === 10, "ten floors");
check(H <= 128 && W <= 64 && L <= 64, `the template is ${W} x ${H} x ${L}: no bigger than the game takes`);
check(!tower.unknown("1.26.50").length && !tower.unknown("1.21.90").length, `every block in it is one the game has, in 1.21.90 as in 1.26.50 (${tower.unknown("1.21.90").join(", ") || "all"})`);
{
  // (the world generator plants its trees after it has built)
  const soil = tower.open().filter((b) => /:(dirt|grass_block|podzol|coarse_dirt|dirt_with_roots|moss_block|mud|muddy_mangrove_roots|mycelium|farmland)$/.test(b.id));
  check(soil.length === 0, `no earth open to the sky that a tree could sprout on, in front of the door or in his hall (${soil.length} blocks of it)`);
}
const towers = [0, 1, 2, 3].map((r) => tower.place(1000 + r * 120, 63, 1000, r));
for (const t of towers) {
  const all = [...ow.getBlocks({ from: { x: t.x - 14, y: t.y, z: t.z - 14 }, to: { x: t.x + 14, y: t.y + 100, z: t.z + 14 } }, { includeTypes: [KIND.rune, KIND.gate] }).getBlockLocationIterator()];
  const gates = Array.from({ length: LAST }, (_, f) => all.filter((p) => blockId(ow, p.x, p.y, p.z) === KIND.gate && p.y > t.y + STEP * f && p.y < t.y + STEP * (f + 1)).length);
  const straight = Array.from({ length: FLOORS }, (_, f) => T.read(ow, { x: t.x, y: t.y + STEP * f, z: t.z })).every((r, f) => r && r.kind === KIND && r.floor === f && r.phase === T.PHASE.WAITING);
  check(straight && all.length === FLOORS + 9 * LAST && gates.every((n) => n === 9), `turned ${t.r * 90}°: ten runes eight blocks apart, a gate of nine blocks on each floor but the last`);
}
/** The one that's climbed. */
const t = towers[1];
const near = (x, z) => Math.hypot(x - t.x, z - t.z) <= 28;
const door = t.at(0, 0, 24);
/** Everywhere there is to walk to, with every gate open. @type {Map<string, number[]>} */
let ways;
{
  let shut = true;
  for (let f = 0; f < FLOORS; f++) {
    const open = new Set(Array.from({ length: f * STEP }, (_, i) => t.y + 1 + i));
    ways = tower.walk({ x: door.x, y: t.y + 1, z: door.z }, open, near);
    for (let g = 0; g < FLOORS; g++) {
      if (ways.has([t.x, t.y + STEP * g + 1, t.z].join()) === g <= f) continue;
      shut = false;
      trace(`with ${f} gates open, floor ${g + 1} is ${g <= f ? "out of reach" : "in reach"}`);
    }
  }
  check(shut, "on foot, without a jump: up to the first gate still shut, and with all of them open, to the top");
  const lit = tower.light(t, 27, H);
  let dark = 0;
  let least = 15;
  for (const [x, h, z] of ways.values()) {
    const top = h > t.y + STEP * LAST;
    if (Math.hypot(x - t.x, z - t.z) > (top ? 14.4 : 12.4) || h % 1) continue; // (nothing spawns on half a block)
    const n = lit(x, Math.floor(h + 0.01), z);
    least = Math.min(least, n);
    if (n < 1) dark++;
  }
  check(dark === 0, `nowhere dark enough for monsters to spawn by themselves (the least light: ${least})`);
  let bad = 0;
  let missed = 0;
  for (let f = 0; f < FLOORS; f++) {
    const top = f === LAST;
    const m = { x: t.x + 0.5, y: t.y + STEP * f + 1, z: t.z + 0.5 };
    for (let i = 0; i < 100; i++) {
      const at = U.freeSpot(ow, m, top ? 0 : 2.5, top ? KIND.top.spread : KIND.room.spread, { tries: 60 });
      if (!at) missed++;
      else if (!ways.has([Math.floor(at.x), at.y, Math.floor(at.z)].join())) {
        bad++;
        trace(`floor ${f + 1}: ${at.x - t.x}, ${at.y - t.y}, ${at.z - t.z} on ${blockId(ow, Math.floor(at.x), at.y - 1, Math.floor(at.z))}`);
      }
    }
  }
  check(bad === 0 && missed === 0, `the dead rise only where someone can walk to them (${bad} of 1000 places out of reach, ${missed} not found)`);
}

// ---------------------------------------------------------------- the data
console.log("where it grows, and who's in it");
{
  /** Does a biome filter let a biome with these tags through? */
  const lets = (f, tags) => (f.all_of ? f.all_of.every((g) => lets(g, tags)) : f.any_of ? f.any_of.some((g) => lets(g, tags)) : tags.includes(f.value) === (f.operator === "=="));
  const biomes = JSON.parse(readFileSync(join(root, "tools/sim/biomes.json"), "utf8"));
  const grows = (name) => {
    const filters = pack(`ZombieTitan_BP/worldgen/structures/${name}.json`)["minecraft:jigsaw"].biome_filters;
    return Object.keys(biomes).filter((b) => filters.every((f) => lets(f, biomes[b].tags)));
  };
  const snowy = grows("dread_tower");
  const dry = grows("dungeon_tower");
  // (it snows where it's colder than 0.15)
  check(["ice_plains", "ice_plains_spikes", "ice_mountains", "cold_taiga", "grove"].every((b) => snowy.includes(b)) && snowy.every((b) => biomes[b].temperature < 0.15),
    `it grows where it snows and nowhere else: ${snowy.join(", ")}`);
  check(!snowy.some((b) => biomes[b].tags.some((g) => /ocean|river|beach|peaks|slopes|caves/.test(g))), "(on land that's fairly level: no seas, rivers, shores, slopes or peaks)");
  check(dry.length > 30 && dry.every((b) => !snowy.includes(b) && biomes[b].temperature >= 0.15), `the Dungeon Tower never where it does (${dry.length} biomes, none of them snowy)`);
  const set = pack("ZombieTitan_BP/worldgen/structure_sets/dread_tower.json")["minecraft:structure_set"];
  const other = pack("ZombieTitan_BP/worldgen/structure_sets/dungeon_tower.json")["minecraft:structure_set"];
  check(set.structures[0].structure === "zt:dread_tower" && set.placement.salt !== other.placement.salt, "/locate structure zt:dread_tower");

  /** How much of a blow of 10 gets through what a tier wears, on average (some of its pieces come by chance). */
  const POINTS = { leather: [1, 3, 2, 1], chainmail: [2, 5, 4, 1], iron: [2, 6, 5, 2], diamond: [3, 8, 6, 3], netherite: [3, 8, 6, 3] };
  const TOUGH = { diamond: 2, netherite: 3 };
  const through = (table) => {
    /** What it might be wearing, and how likely that is. */
    let sets = [{ p: 1, armor: 0, tough: 0, protect: 0 }];
    for (const { entries, conditions } of pack("ZombieTitan_BP/" + table).pools) {
      const m = /^minecraft:([a-z]+)_(helmet|chestplate|leggings|boots)$/.exec(entries[0].name);
      if (!m) continue;
      const chance = conditions?.find((c) => c.condition === "random_chance")?.chance ?? 1;
      const guard = (entries[0].functions ?? []).flatMap((fn) => fn.enchants ?? []).filter((e) => e.id === "protection").reduce((a, e) => a + e.level, 0);
      sets = sets.flatMap((w) => [{ ...w, p: w.p * (1 - chance) },
        { p: w.p * chance, armor: w.armor + POINTS[m[1]][["helmet", "chestplate", "leggings", "boots"].indexOf(m[2])], tough: w.tough + (TOUGH[m[1]] ?? 0), protect: w.protect + guard }]);
    }
    return sets.reduce((a, w) => a + w.p * 10 * (1 - Math.min(20, Math.max(w.armor / 5, w.armor - 40 / (w.tough + 8))) / 25) * (1 - 0.04 * w.protect), 0);
  };
  for (const kind of ["zombie", "skeleton", "knight"]) {
    const ent = pack(`ZombieTitan_BP/entities/dread_${kind}.json`)["minecraft:entity"];
    /** @type {number[]} */
    const lets = [];
    let ok = true;
    for (let tier = 1; tier <= 9; tier++) {
      const add = ent.events["zt:tier_" + tier];
      const table = ent.component_groups[add.add.component_groups[0]]["minecraft:equipment"].table;
      const names = pack("ZombieTitan_BP/" + table).pools.map((p) => p.entries.map((e) => e.name));
      if (!/_helmet$/.test(names[0][0]) || !/_chestplate$/.test(names[1][0]) || add.remove.component_groups.length !== 8) ok = false;
      const hand = names[names.length - 1];
      if (kind !== "knight" && !(kind === "skeleton" ? hand.join() === "minecraft:bow" : hand.every((n) => /_(sword|axe)$/.test(n)))) ok = false;
      lets.push(through(table));
    }
    // (knights come from the fourth floor on)
    const harder = lets.every((n, i) => !i || (kind === "knight" && i < 4 ? n <= lets[i - 1] : n < lets[i - 1] - 0.05));
    check(ok && harder, `Dread ${kind}s: each floor's better armored than the last (of a blow of 10 there gets through, floor by floor: ${lets.map((n) => n.toFixed(1)).join(", ")})`);
  }
  const him = pack("ZombieTitan_BP/entities/dread_lich.json")["minecraft:entity"].components;
  const hud = readFileSync(join(root, "packs/ZombieTitan_RP/ui/hud_screen.json"), "utf8");
  check(him["minecraft:health"].max === 500 && him["minecraft:health"].value === 500 && Lich.HP === 500 && him["minecraft:boss"].name === "Dread Lich" && hud.includes("'Dread Lich'"),
    "the Dread Lich has 500 health, and a boss bar of his own");
}

// ---------------------------------------------------------------- the climb
console.log("the climb");
const rune = (f) => ({ x: t.x, y: t.y + STEP * f, z: t.z });
const phase = (f) => T.read(ow, rune(f))?.phase;
const gatesOn = (f) => [...ow.getBlocks({ from: { x: t.x - 12, y: t.y + STEP * f + 1, z: t.z - 12 }, to: { x: t.x + 12, y: t.y + STEP * f + 4, z: t.z + 12 } }, { includeTypes: [KIND.gate] }).getBlockLocationIterator()].length;
const ann = new Player(ow, { x: door.x + 0.5, y: 64, z: door.z + 0.5 });
ann.name = "Ann";
ow.entities.push(ann);
const hp = ann.getComponent("minecraft:health");
const go = (p, dx, f, dz, up = 1) => {
  const at = t.at(dx, STEP * f + up, dz);
  p.location = { x: at.x + 0.5, y: at.y, z: at.z + 0.5 };
};
const BOSSES = [N.TYPE, Lich.TYPE];
const undead = () => ow.getEntities({ tags: [N.TOWER_TAG] }).filter((e) => !BOSSES.includes(e.typeId));
const boss = (type) => ow.getEntities({ type })[0];
const strike = (e, n = 1000, who = ann) => e.applyDamage(n, { cause: "entityAttack", damagingEntity: who });
const plain = (m) => m.replace(/§./g, "").replace(/\n/g, " ");
const shown = (from, re) => log.messages.slice(from).some((m) => re.test(plain(m)));
const alive = () => {
  hp.setCurrentValue(20);
  return true;
};
/** Fights a floor to its end, killing whatever stands: what came, wave by wave. */
function clear(f, max = 2000) {
  const waves = [];
  let last = -1;
  runTicks(max, () => {
    alive();
    const fight = [...T.fights.values()].find((g) => g.at.y === t.y + STEP * f);
    if (!fight || fight.state === "won") return !!fight;
    if (fight.wave !== last) {
      last = fight.wave;
      if (last > 0) waves.push([]);
    }
    if (fight.rising.length === 0) {
      for (const e of undead()) {
        waves[waves.length - 1]?.push(e);
        strike(e);
      }
    }
    return false;
  });
  return waves;
}
const chestAt = (f) => blockContainer(ow, { x: t.x, y: t.y + STEP * f + 1, z: t.z });
const inside = (f) => (chestAt(f)?.slots ?? []).filter(Boolean);
const count = (list, type) => list.filter((e) => e.typeId === type).length;
const kinds = (w) => [count(w, N.DREAD_ZOMBIE), count(w, N.DREAD_SKELETON), count(w, N.DREAD_KNIGHT)];
const reached = (e) => ways.has([Math.floor(e.location.x), e.location.y, Math.floor(e.location.z)].join());

runTicks(40);
check(phase(0) === 0 && !T.fights.size, "it sleeps while someone's only outside");
let from = log.messages.length;
go(ann, 3, 9, 6);
runTicks(40);
check(phase(9) === 0 && !T.fights.size && shown(from, /clear the floor below first/), "flown up to the tenth floor: it stays cold until the ones below are won");
/** A floor of waves: who comes, how well armored, and what's left when it's won. */
function floorOf(f) {
  const { name, tier, waves: want } = T.DREAD_FLOORS[f];
  from = log.messages.length;
  const parts = log.particleAt.length;
  go(ann, 0, f, 5);
  runTicks(24);
  const named = shown(from, new RegExp(`Floor ${f + 1} / ${name}$`));
  const xp = ann.xp;
  const waves = clear(f);
  const counts = waves.map(kinds);
  const asked = want.map(([z, s, k]) => [z, s, k ?? 0]);
  const circles = log.particleAt.slice(parts).filter((p) => /_circle$/.test(p.id));
  const won = phase(f) === 2 && ann.xp === xp + T.DREAD_FLOORS[f].xp;
  runTicks(T.CFG.chestAt + 5);
  check(named && JSON.stringify(counts) === JSON.stringify(asked) && waves.flat().every((e) => e.spawnEvent === "zt:tier_" + tier && e.events.includes("zt:bind")) &&
    circles.length === waves.flat().length && circles.every((p) => p.id === "zt:dread_circle") && won && gatesOn(f) === 0 && (f > 7 || gatesOn(f + 1) === 9) && inside(f).length >= 5,
    `floor ${f + 1}, ${name}: ${counts.map((c) => c.reduce((a, n) => a + n)).join(", then ")} of tier ${tier}${counts.some((c) => c[2]) ? `, ${counts.reduce((a, c) => a + c[2], 0)} of them Dread Knights` : ""}; the gate falls, and there's a chest`);
}
for (let f = 0; f < 4; f++) floorOf(f);
{
  const all = T.DREAD_FLOORS.filter((g) => !g.boss);
  const enemies = all.map((g) => g.waves.flat().reduce((a, n) => a + n, 0));
  check(all.every((g, i) => !i || g.tier > all[i - 1].tier) && enemies.every((n, i) => !i || n >= enemies[i - 1]) && T.DREAD_FLOORS.every((g, f) => f >= 3 || g.waves.every((w) => !w[2])),
    `every floor has better armor than the one below, and never fewer of them (${enemies.join(", ")})`);
}

// ---------------------------------------------------------------- the Necromancer's in here too
{
  from = log.messages.length;
  go(ann, 0, 4, 7);
  runTicks(24);
  let him;
  runTicks(200, () => !!(him = boss(N.TYPE)));
  check(phase(4) === 1 && shown(from, /Floor 5 \/ The Necromancer's Sanctum/) && !!him && him.location.y === t.y + STEP * 4 + 1 && him.hasTag(N.TOWER_TAG), "the fifth floor: the Necromancer rises out of its rune");
  runTicks(90, () => void alive());
  const guards = undead().filter((e) => !e.hasTag(N.RAISED_TAG));
  check(JSON.stringify(kinds(guards)) === "[2,2,0]" && guards.every((e) => e.spawnEvent === "zt:tier_5"), "four guards come up with him");
  guards.forEach((e) => strike(e));
  N.states().get(him.id).summonAt = system.currentTick;
  let raised = [];
  runTicks(300, () => alive() && (raised = ow.getEntities({ tags: [N.RAISED_TAG] })).length > 0);
  runTicks(5);
  raised = ow.getEntities({ tags: [N.RAISED_TAG] });
  check(raised.length >= 2 && raised.every((e) => /^zt:(dread|armored)_/.test(e.typeId) && reached(e)), `he raises the dead here as well (${[...new Set(raised.map((e) => e.typeId.slice(3)))].join(", ")})`);
  him.location = { x: t.x + 0.5, y: 64, z: t.z + 24.5 };
  runTicks(30, () => void alive());
  check(him.location.y === t.y + STEP * 4 + 1 && Math.hypot(him.location.x - t.x, him.location.z - t.z) < 10, "(and keeps to his sanctum)");
  runTicks(60, () => him.getProperty("zt:ward") === false);
  const things = log.items.length;
  const xp = ann.xp;
  strike(him);
  runTicks(2);
  check(phase(4) === 2 && gatesOn(4) === 9, "he falls, and the floor's won");
  runTicks(T.CFG.bossChestAt + 5);
  check(gatesOn(4) === 0 && inside(4).length >= 6 && ann.xp === xp + 260 + N.CFG.xp && log.items.slice(things).some(([id]) => id === N.STAFF), "his staff, a chest, and the way up to the sixth");
  check(!undead().length && !T.fights.size, "(nothing of his is left)");
}
for (let f = 5; f < 9; f++) floorOf(f);

// ---------------------------------------------------------------- the Dread Lich
console.log("the Dread Lich");
// (his hall is open to the sky, and it snows there: all of this goes on in the snow)
let snow = 0;
for (let x = -15; x <= 15; x++) {
  for (let z = -15; z <= 15; z++) {
    const b = [t.x + x, t.y + STEP * 9 + 1, t.z + z];
    if (Math.hypot(x, z) > 14.5 || blockId(ow, ...b) !== "minecraft:air" || !U.standable(ow, ...b)) continue;
    setBlock(ow, ...b, "minecraft:snow_layer", { height: (x * 7 + z * 13 + 400) % 5, covered_bit: false });
    snow++;
  }
}
/** Is something flat drawn over the snow, where it's drawn? */
const overSnow = (p) => {
  const cell = Math.floor(p.y);
  const id = blockId(ow, Math.floor(p.x), cell, Math.floor(p.z));
  return id !== "minecraft:snow_layer" || p.y > cell + (blockPerm(Math.floor(p.x), cell, Math.floor(p.z), ow).getState("height") + 1) / 8;
};
check(snow > 300, `(with ${snow} blocks of his hall under snow)`);
from = log.messages.length;
go(ann, 0, 9, 9);
runTicks(24);
check(phase(9) === 1 && shown(from, /Floor 10 \/ The Throne of the Dread Lich/), "the tenth floor wakes");
/** @type {any} */
let him;
runTicks(200, () => !!(him = boss(Lich.TYPE)));
const home = { x: t.x + 0.5, y: t.y + STEP * 9 + 1, z: t.z + 0.5 };
check(!!him && U.dist2D(him.location, home) < 0.1 && him.location.y === home.y && him.hasTag(N.TOWER_TAG), "he rises out of the rune itself");
const health = () => him.getComponent("minecraft:health").currentValue;
check(him.getProperty("zt:ward") === true && !strike(him, 50) && health() === 500, "nothing hurts him while he does");
const anims = new Set();
runTicks(60, () => void anims.add(him.getProperty("zt:anim")));
check(anims.has(Lich.ANIM.APPEAR) && anims.has(Lich.ANIM.LAUGH) && him.getProperty("zt:ward") === false && log.sounds.includes("zt.lich.laugh"), "he laughs at whoever's come, and then he can be hurt");
check(!undead().length, "alone: he brings no guards, he makes them");

const orbs = () => Bullets.flying().filter((b) => b.type === Bullets.DREAD);
const state = () => Lich.states().get(him.id);
const ACTS = ["shoot", "summon", "slam", "spin"];
const NEVER = 1e9;
/** Lets him do one thing only (or nothing), and starts him on it. */
function only(act) {
  const s = state();
  for (const a of ACTS) s.ready[a] = a === act ? 0 : NEVER;
  s.blinkAt = NEVER;
  s.rest = 0;
}
/** Waits till he's done with whatever it is. */
const idle = () => {
  only("");
  runTicks(200, () => alive() && !state().act);
  runTicks(60, () => alive() && !orbs().length && !D.surging().length);
  Fires.fires().clear();
  for (const e of ow.getEntities({ tags: [N.RAISED_TAG] })) strike(e);
};
/** Puts him in the middle and her `d` blocks off to one side. */
const apart = (d) => {
  him.location = { ...home };
  ann.location = { x: home.x, y: home.y, z: home.z + d };
};
const took = (fn) => {
  const was = ann.damageTaken;
  fn();
  return ann.damageTaken - was;
};
const tally = (list, key) => {
  const m = new Map();
  for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return [...m.values()];
};

/** One whole attack of three volleys: every orb that left the staff, and when. */
function volleys(d) {
  apart(d);
  only("shoot");
  const seen = new Map();
  let begun = 0;
  runTicks(80, () => {
    alive();
    if (state().act === "shoot" && !begun) begun = system.currentTick;
    if (begun) only("");
    for (const b of orbs()) if (!seen.has(b.entity.id)) seen.set(b.entity.id, { t: system.currentTick, at: { ...b.entity.location }, dir: U.norm(b.vel), speed: U.len(b.vel), big: b.entity.getProperty("zt:big"), b });
    return begun > 0 && !state().act;
  });
  runTicks(40, () => alive() && !orbs().length);
  return [...seen.values()];
}
idle();
{
  const P = Lich.PHASES[0];
  let shots = [];
  const hurts = took(() => (shots = volleys(8)));
  const times = tally(shots, (s) => s.t);
  check(shots.length === 9 && times.length === 3 && times.every((n) => n === 3) && shots.every((s) => s.b.owner === him && s.b.damage === P.orbs.damage), "he shoots three times running, three green orbs each time");
  check(shots.every((s) => !s.big), "(small ones, for now)");
  const angle = (a, b) => (Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)) * 180) / Math.PI;
  const [left, middle, right] = shots.map((s) => s.dir);
  check([angle(left, middle), angle(middle, right)].every((a) => Math.abs(a - P.orbs.fan) < 0.5) && angle(middle, U.norm(U.sub(U.centerOf(ann), shots[1].at))) < 4 && shots.every((s) => s.at.y > him.location.y + 2),
    `fanned out ${P.orbs.fan}° apart, the middle one straight at her`);
  check(hurts === 3 * P.orbs.damage && log.sounds.includes("zt.dread_orb.burst"), `standing still, one of each three hits her: ${hurts} damage`);
  ann.components["minecraft:equippable"].slots.Offhand = new ItemStack("minecraft:shield", 1);
  ann.isSneaking = true;
  ann.rotation = { x: 0, y: 180 };
  const behind = took(() => volleys(8));
  ann.isSneaking = false;
  ann.components["minecraft:equippable"].slots.Offhand = undefined;
  check(behind === 0 && log.sounds.includes("item.shield.block"), "a raised shield stops them");
  const slow = Math.hypot(8, 1.5) / P.orbs.speed;
  trace("an orb's in the air for", slow.toFixed(0), "ticks");
}
{
  const P = Lich.PHASES[0];
  idle();
  apart(8);
  only("summon");
  const parts = log.particleAt.length;
  runTicks(100, () => alive() && ow.getEntities({ tags: [N.RAISED_TAG] }).length > 0);
  only("");
  runTicks(5);
  const raised = ow.getEntities({ tags: [N.RAISED_TAG] });
  check(raised.length >= P.undead[0] && raised.length <= P.undead[1] && raised.every((e) => e.spawnEvent === "zt:tier_6" && e.hasTag(N.TOWER_TAG) && e.events.includes("zt:summon") && reached(e)) &&
    kinds(raised)[0] > 0 && kinds(raised)[1] > 0 && log.particleAt.slice(parts).filter((p) => p.id === "zt:dread_circle").length === raised.length, `he summons undead: ${raised.length} of them, in diamond, out of green circles on the floor`);
  check(log.particleAt.slice(parts).filter((p) => p.id === "zt:dread_circle").every(overSnow), "(drawn over the snow, not under it)");
  let most = 0;
  runTicks(1500, () => {
    alive();
    if (!state().act) only("summon");
    most = Math.max(most, ow.getEntities({ tags: [N.RAISED_TAG] }).length);
  });
  check(most >= 5 && most <= P.cap, `never more than ${P.cap} of them at once (${most})`);
  check(!raised[0].applyDamage(5, { cause: "projectile", damagingEntity: him }) && !him.applyDamage(5, { cause: "entityAttack", damagingEntity: raised[0] }), "his dead and he can't hurt each other");
  idle();
}

/** One slam: the surges it sets off, and what it does to her. `each` runs every tick. */
function slams(d, each = () => {}) {
  apart(d);
  only("slam");
  let begun = false;
  let first;
  const all = new Set();
  const hurts = took(() => {
    runTicks(110, () => {
      alive();
      if (state().act === "slam") begun = true;
      if (begun) only("");
      const now = D.surging();
      for (const s of now) all.add(s);
      if (now.length && !first) first = now.map((s) => ({ dir: s.dir, by: s.by }));
      each(now);
      return begun && !state().act && !now.length;
    });
  });
  return { hurts, first, all: [...all] };
}
{
  const P = Lich.PHASES[0];
  const parts = log.particleAt.length;
  const { hurts, first, all } = slams(6);
  const angles = first.map((s) => (((Math.atan2(s.dir.x, s.dir.z) * 180) / Math.PI + 360) % 360)).map(Math.round).sort((a, b) => a - b);
  check(all.length === 4 && first.length === 4 && first.every((s) => s.by === him) && angles.join() === "0,90,180,270", "he slams the ground: four surges of green energy, a quarter turn apart, one of them straight at her");
  check(hurts === P.surges.damage && ann.knockbacks[ann.knockbacks.length - 1].y > 0.4, `it throws her into the air, for ${hurts}`);
  const spikes = log.particleAt.slice(parts).filter((p) => p.id === "zt:dread_spike");
  check(spikes.length >= 4 * 8 && spikes.every((p) => [0, 1, 2].includes(p.y - home.y)) && spikes.some((p) => p.y > home.y) && log.sounds.includes("zt.lich.slam"), `it tears along the ground as it goes, and up the steps of his throne (${spikes.length} bursts)`);
  check(log.particleAt.slice(parts).filter((p) => /^zt:dread_(scar|wave)$/.test(p.id)).every(overSnow), "(what it burns into the floor shows over the snow)");
  const near = slams(1.8);
  check(near.hurts === P.surges.damage, `someone right under the staff feels the blow, and only once (${near.hurts})`);
  const aside = slams(6, (now) => now.length && (ann.location = { x: home.x + 4, y: home.y, z: home.z + 4 }));
  check(aside.hurts === 0, "someone who steps aside, between two of them, isn't hurt");
  const over = slams(6, (now) => {
    const up = now.some((s) => Math.abs(s.d - 6) < 3);
    ann.location.y = home.y + (up ? 1.2 : 0);
  });
  check(over.hurts === 0, "nor is someone who jumps over it as it passes");
  // a wall across the way
  const wall = [];
  for (let x = -2; x <= 2; x++) for (let y = 0; y < 3; y++) wall.push([Math.floor(home.x) + x, home.y + y, Math.floor(home.z) + 4]);
  const was = wall.map((b) => blockId(ow, ...b));
  for (const b of wall) setBlock(ow, ...b, "minecraft:cobblestone");
  const walled = slams(6);
  check(walled.hurts === 0 && walled.all.some((s) => s.d < 4.6), "a wall stops it");
  wall.forEach((b, i) => setBlock(ow, ...b, was[i]));
  idle();
}

/** One whirl from start to end. */
function spins(d, each = () => {}) {
  apart(d);
  only("spin");
  let begun = 0;
  const path = [];
  const hurts = took(() => {
    runTicks(260, () => {
      alive();
      if (state().act === "spin" && !begun) begun = system.currentTick;
      if (begun) only("");
      if (state().act === "spin") path.push({ ...him.location });
      each(system.currentTick - begun, begun > 0);
      return begun > 0 && !state().act;
    });
  });
  return { hurts, path, ticks: system.currentTick - begun };
}
{
  const P = Lich.PHASES[0];
  const parts = log.particleAt.length;
  let lit = false;
  const { path, hurts, ticks } = spins(7, () => void (lit ||= Fires.fires().has(ann.id)));
  const steps = path.slice(1).map((p, i) => U.dist2D(p, path[i]));
  const gone = U.dist2D(path[0], path[path.length - 1]);
  check(ticks >= P.spinTicks - 2 && ticks <= P.spinTicks + 2 && path.every((p) => p.y === home.y), "he comes down on the floor and spins his staff, six seconds of it");
  check(gone > 4 && Math.max(...steps) < P.spinSpeed + 0.001 && P.spinSpeed * 20 < 4.3 * 0.65 && U.dist2D(path[path.length - 1], ann.location) < 2,
    `slowly after her all the while (${gone.toFixed(1)} blocks, ${(P.spinSpeed * 20).toFixed(1)} a second: she walks 4.3)`);
  const rings = log.particleAt.slice(parts).filter((p) => p.id === "zt:dread_ring");
  check(rings.length >= 30 && rings.every((p) => Math.abs(p.y - home.y) < 0.1), "a ring of green flames goes round with it");
  check(lit && hurts >= P.spinDamage * 3 && Fires.fires().has(ann.id), `whoever it reaches is hurt again and again (${hurts}), and catches green fire`);
  // which burns on
  ann.location = { x: home.x, y: home.y, z: home.z + 13 };
  him.location = { ...home };
  only("");
  const before = ann.damageTaken;
  const burns = [];
  let last = before;
  runTicks(200, () => {
    alive();
    if (ann.damageTaken > last) burns.push(ann.damageTaken - last);
    last = ann.damageTaken;
    return !Fires.fires().size;
  });
  check(burns.length >= 4 && burns.length <= 6 && burns.every((n) => n === P.burn.damage), `it burns on for five seconds: ${burns.join(", ")}`);
  const burn = () => D.ignite(ann, him, P.burn);
  burn();
  ann.addEffect("fire_resistance", 400);
  const half = took(() => runTicks(120, () => void alive()));
  ann.removeEffect("fire_resistance");
  check(half === (burns.length * P.burn.damage) / 2, `Fire Resistance halves it (${half})`);
  burn();
  ann.isInWater = true;
  runTicks(2);
  check(!Fires.fires().size && log.sounds.includes("random.fizz"), "water puts it out");
  burn();
  check(!Fires.fires().size, "(and nobody in water catches it)");
  ann.isInWater = false;
  const away = spins(7, (_, on) => {
    // (she walks away from him, round the hall)
    if (!on) return;
    const a = Math.atan2(ann.location.z - home.z, ann.location.x - home.x) + 0.215 / 9;
    ann.location = { x: home.x + Math.cos(a) * 9, y: home.y, z: home.z + Math.sin(a) * 9 };
  });
  check(away.hurts === 0, "someone who walks away from it isn't caught");
  idle();
}

// how he gets about
{
  apart(1.5);
  only("");
  state().blinkAt = 0;
  let warded = false;
  runTicks(200, () => {
    alive();
    if (him.getProperty("zt:anim") === Lich.ANIM.VANISH && him.getProperty("zt:ward")) warded = true;
    return U.dist2D(him.location, home) > 3;
  });
  check(warded && U.dist2D(him.location, ann.location) >= Lich.CFG.near && him.location.y === home.y && reached(him), "someone right on top of him: in the end he's gone, and back across the hall");
  runTicks(12);
  check(him.getProperty("zt:ward") === false && him.getProperty("zt:anim") === 0, "(and can be hurt again)");
  him.location = { x: t.x + 0.5, y: 64, z: t.z + 24.5 };
  runTicks(30, () => void alive());
  check(him.location.y === home.y && U.dist2D(him.location, home) < 14, "he can't be got out of his hall");
  idle();
}

/** How much he'd do in a minute to someone who just stands there, his dead aside. */
function minute() {
  apart(7);
  const s = state();
  for (const a of ACTS) s.ready[a] = a === "summon" ? NEVER : 0;
  s.blinkAt = NEVER;
  const did = new Set();
  const n = took(() => {
    runTicks(1200, () => {
      alive();
      if (s.act) did.add(s.act);
      s.ready.summon = NEVER;
      if (!s.act) him.location = { ...home };
    });
  });
  idle();
  return { n, did };
}
const first = minute();
check(["shoot", "slam", "spin"].every((a) => first.did.has(a)), "left to himself he uses them all");

// ---------------------------------------------------------------- his second phase
console.log("his second phase");
{
  const P = Lich.PHASES[1];
  const Q = Lich.PHASES[0];
  apart(6);
  him.getComponent("minecraft:health").setCurrentValue(251);
  runTicks(10, () => void alive());
  check(him.getProperty("zt:phase") === 0 && !state().act, "at 251 health he's still in the first,");
  from = log.messages.length;
  const knocks = ann.knockbacks.length;
  strike(him, 1);
  runTicks(3);
  check(him.getProperty("zt:anim") === Lich.ANIM.ROAR && him.getProperty("zt:ward") === true && !strike(him, 50), "at 250 he roars, and nothing hurts him while he does");
  runTicks(Lich.CFG.roarTicks + 4, () => {
    alive();
    only("");
    return false;
  });
  check(him.getProperty("zt:phase") === 1 && ann.knockbacks.length > knocks && shown(from, /The Dread Lich: Enough. BURN!/) && him.getEffect("speed") && him.getProperty("zt:ward") === false && health() === 250,
    "he bursts into green flames, throws her back, and is quicker for good");
  idle();

  let shots = [];
  volleys(8);
  const hurts = took(() => (shots = volleys(8)));
  const span = Math.max(...shots.map((s) => s.t)) - Math.min(...shots.map((s) => s.t));
  check(shots.length === 9 && shots.every((s) => s.big && s.b.damage === P.orbs.damage && s.speed > Q.orbs.speed * 1.3) && span === P.shots[2] - P.shots[0] && span < Q.shots[2] - Q.shots[0],
    `the orbs come faster, harder (${P.orbs.damage}, not ${Q.orbs.damage}) and bigger: ${hurts} damage`);
  // near misses: the burst reaches her
  const wall = [];
  for (let x = -3; x <= 3; x++) for (let y = 0; y < 4; y++) wall.push([Math.floor(home.x) + x, home.y + y, Math.floor(home.z) + 7]);
  const was = wall.map((b) => blockId(ow, ...b));
  for (const b of wall) setBlock(ow, ...b, "minecraft:cobblestone");
  apart(5.9);
  const near = ann.damageTaken;
  D.orbs(ow, { x: home.x + 1.7, y: home.y + 1, z: home.z + 3 }, { x: 0, y: 0, z: 1 }, 0, him, { ...P.orbs, fan: 0.01, hits: D.notMonsters });
  runTicks(10);
  check(ann.damageTaken - near > 0 && ann.damageTaken - near < P.orbs.damage * 3, `one that only bursts beside her still hurts (${(ann.damageTaken - near).toFixed(1)} from three)`);
  wall.forEach((b, i) => setBlock(ow, ...b, was[i]));
  idle();

  apart(8);
  only("summon");
  runTicks(100, () => alive() && ow.getEntities({ tags: [N.RAISED_TAG] }).length > 0);
  only("");
  runTicks(5);
  const raised = ow.getEntities({ tags: [N.RAISED_TAG] });
  check(raised.length >= P.undead[0] && raised.length <= P.undead[1] && kinds(raised)[2] === 1 && raised.every((e) => e.spawnEvent === "zt:tier_8" && reached(e)), `more of the dead, better armored, and a Dread Knight among them (${kinds(raised).join(" + ")})`);
  idle();

  const slammed = slams(6);
  check(slammed.all.length === 8 && slammed.hurts === P.surges.damage && P.surges.damage > Q.surges.damage && slammed.all.every((s) => s.width > Q.surges.width && s.length > Q.surges.length && s.speed > Q.surges.speed),
    `his slam: four surges, then four more between them, wider, longer and faster (${slammed.hurts} damage)`);
  const turned = slammed.all.map((s) => Math.round((((Math.atan2(s.dir.x, s.dir.z) * 180) / Math.PI + 360) % 360) / 45)).map((n) => n % 8).sort();
  check(turned.join() === "0,1,2,3,4,5,6,7", "(one every eighth of a turn)");
  idle();

  const { hurts: spun, path } = spins(7);
  const steps = path.slice(1).map((p, i) => U.dist2D(p, path[i]));
  check(Math.max(...steps) > Q.spinSpeed * 1.3 && P.spinSpeed * 20 < 4.3 && P.ring > Q.ring && spun > 0, `his spin: a wider ring (${P.ring} blocks), and faster (${(P.spinSpeed * 20).toFixed(1)} a second: still no faster than a walk)`);
  idle();
  const second = minute();
  check(second.n > first.n * 1.6, `to someone who just stood there he'd do ${second.n.toFixed(0)} damage in a minute, not ${first.n.toFixed(0)}`);
}

// ---------------------------------------------------------------- his death
console.log("his death");
{
  apart(6);
  only("summon");
  runTicks(100, () => alive() && ow.getEntities({ tags: [N.RAISED_TAG] }).length > 0);
  only("");
  runTicks(60, () => alive() && !state().act);
  him.getComponent("minecraft:health").setCurrentValue(5);
  from = log.messages.length;
  const things = log.items.length;
  const xp = ann.xp;
  const lot = ow.getEntities({ tags: [N.RAISED_TAG] });
  strike(him, 20);
  check(lot.length > 2 && !him.isValid && shown(from, /The Dread Lich has fallen to Ann!/) && ow.getEntities({ type: Lich.CORPSE }).length === 1, "he falls: his body plays it out");
  runTicks(2);
  check(phase(9) === 2, "the last rune burns out");
  runTicks(Lich.DEATH.burst);
  const left = log.items.slice(things).map(([id, n]) => `${n} ${id.replace("minecraft:", "")}`);
  check(left.filter((s) => s === "1 zt:dreaded_staff").length === 1 && left.includes("1 totem_of_undying") && left.some((s) => /netherite_ingot/.test(s)) && left.some((s) => /diamond/.test(s)),
    `the fire in him gets out, and he leaves ${left.join(", ")}`);
  runTicks(30);
  check(lot.every((e) => !e.isValid) && undead().length === 0 && ow.getEntities({ type: Lich.CORPSE }).length === 0, "the dead he raised fall apart, and he's gone");
  check(ann.xp === xp + 800 + Lich.CFG.xp, `experience for him and for the tower (${ann.xp - xp})`);
  runTicks(60);
  check(inside(9).length >= 10 && inside(9).some((i) => i.typeId === "minecraft:netherite_ingot") && inside(9).some((i) => i.typeId === "minecraft:netherite_chestplate"), `the last chest: ${inside(9).map((i) => i.amount + " " + i.typeId.slice(10)).join(", ")}`);
  go(ann, 0, 9, 9);
  runTicks(60);
  check(phase(9) === 2 && !T.fights.size && !boss(Lich.TYPE), "a tower that's won stays won");
}

// ---------------------------------------------------------------- other ways it can go
console.log("other ways it can go");
{
  // three of them on the ninth floor of another: no more than so many of the dead at once
  const u = towers[3];
  setBlock(ow, u.x, u.y + STEP * 7, u.z, KIND.rune, { "zt:floor": 7, "zt:phase": 2 });
  const v = { x: u.x, y: u.y + STEP * 8, z: u.z };
  const others = ["Bo", "Cy", "Di"].map((name, i) => {
    const p = new Player(ow, { x: v.x + 2.5 + i, y: v.y + 1, z: v.z + 0.5 });
    p.name = name;
    ow.entities.push(p);
    return p;
  });
  ann.location = { x: v.x + 0.5, y: v.y + 1, z: v.z + 3.5 };
  runTicks(T.CFG.intro + T.CFG.climb + 40);
  check(undead().length >= 16 && undead().length <= T.CFG.crowd + 1 && kinds(undead()).every((n) => n > 0), `four players on the ninth floor meet ${undead().length} at once, where one meets 8`);
  others.forEach((p) => (p.valid = false));
  ann.location = { x: 5000, y: 64, z: 5000 };
  runTicks(T.CFG.leaveAfter + 20);
  ow.entities = ow.entities.filter((e) => !others.includes(e));
  check(!undead().length && T.read(ow, v).phase === 0 && !T.fights.size, "with nobody there it's called off");

  // the world shut down in the middle of the last fight: it starts over, with one Lich
  setBlock(ow, u.x, v.y, u.z, KIND.rune, { "zt:floor": 8, "zt:phase": 2 });
  const w = { x: u.x, y: v.y + STEP, z: u.z };
  ann.location = { x: w.x + 0.5, y: w.y + 1, z: w.z + 6.5 };
  runTicks(T.CFG.intro + T.CFG.bossClimb + 100, () => void alive());
  const one = boss(Lich.TYPE);
  T.fights.clear();
  runTicks(T.CFG.intro + T.CFG.bossClimb + 60, () => void alive());
  check(!!one && !one.isValid && ow.getEntities({ type: Lich.TYPE }).length === 1, "the world shut down in the middle of the last fight: it starts over, with one of him");
  ann.location = { x: 5000, y: 64, z: 5000 };
  runTicks(T.CFG.leaveAfter + 20);
  check(!boss(Lich.TYPE) && T.read(ow, w).phase === 0, "and when everyone's gone, so is he");
}
{
  // what the chests hold: only what the game has, no more than a stack of anything
  let bad = 0;
  let books = 0;
  const seen = new Set();
  for (let f = 0; f < FLOORS; f++) {
    for (let i = 0; i < 200; i++) {
      const got = T.treasure(f, KIND);
      if (got.length < 5 + T.DREAD_LOOT[f].sure.length || got.length > 27 || got.some((it) => it.amount < 1 || it.amount > it.maxAmount)) bad++;
      for (const it of got) {
        seen.add(it.typeId);
        if (it.getComponent("minecraft:enchantable")?.getEnchantments?.().length) books++;
      }
    }
  }
  check(bad === 0 && books > 200, `2000 chests filled: ${seen.size} kinds of thing in them, ${books} of them enchanted`);
}

// ---------------------------------------------------------------- one out in the open
console.log("one called up by a spawn egg, out in the open");
{
  ann.location = { x: 7000.5, y: 64, z: 7000.5 };
  alive();
  him = ow.spawnEntity(Lich.TYPE, { x: 7008.5, y: 64, z: 7000.5 });
  runTicks(3);
  check(him.getProperty("zt:ward") === true && him.getProperty("zt:anim") === Lich.ANIM.APPEAR, "he makes his entrance there too");
  const did = new Set();
  let seen = 0;
  const hurts = took(() => {
    runTicks(1200, () => {
      alive();
      if (state()?.act) did.add(state().act);
      seen = Math.max(seen, ow.getEntities({ tags: [N.RAISED_TAG] }).length);
    });
  });
  check(hurts > 0 && seen >= 3 && ACTS.every((a) => did.has(a)) && !ow.getEntities({ tags: [N.TOWER_TAG] }).length, `he fights with all he has (${hurts} damage in a minute) and raises his dead (${seen})`);
  // nobody in sight: behind a wall
  idle();
  for (let z = -8; z <= 8; z++) for (let y = 64; y < 74; y++) setBlock(ow, 7004, y, 7000 + z, "minecraft:stone");
  him.location = { x: 7008.5, y: 64, z: 7000.5 };
  state().blinkAt = 0;
  runTicks(260, () => alive() && U.dist2D(him.location, { x: 7008.5, y: 0, z: 7000.5 }) > 2);
  runTicks(20, () => void alive());
  check(U.dist2D(him.location, { x: 7008.5, y: 0, z: 7000.5 }) > 2 && state().sees, "a wall between them: he turns up on her side of it");
  ann.gameMode = GameMode.Creative;
  runTicks(200, () => !state().act);
  runTicks(20);
  const n = orbs().length;
  runTicks(120);
  check(orbs().length <= n && !state().foe && !state().act, "he leaves a creative player be");
  ann.gameMode = GameMode.Survival;
  strike(him, 1000);
  runTicks(90);
  check(!boss(Lich.TYPE) && !ow.getEntities({ tags: [N.RAISED_TAG] }).length && !ow.getEntities({ type: Lich.CORPSE }).length, "and dies there like anywhere");
}

check(sim !== undefined && warnings.length === 0, `no warnings (${warnings.length}${warnings.length ? ": " + warnings[0] : ""})`);
console.log(failures === 0 ? "dread OK" : `${failures} checks failed`);
process.exit(failures === 0 ? 0 : 1);
