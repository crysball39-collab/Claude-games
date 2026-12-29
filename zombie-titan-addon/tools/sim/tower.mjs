// The Dungeon Tower and the Necromancer. The template itself first, set down all four ways round
// (the game turns a tower at random): five runes one over the other, a way up from the door that
// each gate shuts and nothing else does, light everywhere so nothing spawns there by itself, and
// room for the dead to rise. Then the climb: floors in order, waves by tier, gates and chests;
// leaving in the middle of a fight, a world shut down in the middle of one, Peaceful, more players,
// a rune blown up. Then the Necromancer: his orbs (and a shield against them), his dead, how he
// gets away from someone, what changes at half his health, his death; and one out in the open.
//   node tools/sim/run.mjs tower          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Entity, GameMode, ItemStack, Player, blockContainer, blockId, blockPerm, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};

await import("./scripts/main.js");
const T = await import("./scripts/tower.js");
const N = await import("./scripts/necromancer.js");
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

// ---------------------------------------------------------------- the template
/** Reads little-endian NBT. @param {Buffer} b */
function nbt(b) {
  let at = 0;
  const read = { 1: () => b.readInt8((at += 1) - 1), 2: () => b.readInt16LE((at += 2) - 2), 3: () => b.readInt32LE((at += 4) - 4),
    4: () => Number(b.readBigInt64LE((at += 8) - 8)), 5: () => b.readFloatLE((at += 4) - 4), 6: () => b.readDoubleLE((at += 8) - 8) };
  const text = () => {
    const n = b.readUInt16LE((at += 2) - 2);
    return b.toString("utf8", at, (at += n));
  };
  const value = (tag) => {
    if (read[tag]) return read[tag]();
    if (tag === 8) return text();
    if (tag === 9) {
      const kind = read[1]();
      const n = read[3]();
      return Array.from({ length: n }, () => value(kind));
    }
    const out = {};
    for (let t; (t = read[1]()) !== 0;) {
      const name = text();
      out[name] = value(t);
    }
    return out;
  };
  const tag = read[1]();
  text();
  return value(tag);
}
const template = nbt(readFileSync(join(root, "packs/ZombieTitan_BP/structures/zt/dungeon_tower.mcstructure")));
const [W, H, L] = template.size;
const palette = template.structure.palette.default.block_palette;
const cells = template.structure.block_indices[0];
const MID = 13;
const turnBy = [([x, z]) => [x, z], ([x, z]) => [-z, x], ([x, z]) => [-x, -z], ([x, z]) => [z, -x]];

/** Sets a tower down with its first rune at (x, y, z), turned r quarter turns. */
function place(x0, y0, z0, r) {
  let n = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] < 0) continue;
    const b = palette[cells[i]];
    // (where the world grows one, the jigsaw block turns into plain stone)
    const id = b.name === "minecraft:jigsaw" ? "minecraft:cobbled_deepslate" : b.name;
    const [dx, dz] = turnBy[r]([Math.floor(i / (H * L)) - MID, (i % L) - MID]);
    setBlock(ow, x0 + dx, y0 + (Math.floor(i / L) % H), z0 + dz, id, id === b.name ? b.states : {});
    n++;
  }
  return { x: x0, y: y0, z: z0, r, n, at: (dx, dy, dz) => { const [x, z] = turnBy[r]([dx, dz]); return { x: x0 + x, y: y0 + dy, z: z0 + z }; } };
}

/** What a block's body fills, from the floor of its cell up: [from, to], or nothing. */
function body(x, y, z, open) {
  const id = blockId(ow, x, y, z);
  if (/:(air|soul_fire|web)$|candle$|carpet$|lantern$/.test(id) && id !== "minecraft:sea_lantern") return undefined;
  if (id === T.GATE && open.has(y)) return undefined;
  if (id.endsWith("_slab")) return blockPerm(x, y, z, ow)?.getState("minecraft:vertical_half") === "top" ? [0.5, 1] : [0, 0.5];
  return [0, 1];
}
/** Can a body 1.8 tall be at a height over a column? */
function fits(x, h, z, top, open) {
  for (let y = Math.floor(h); y < top; y++) {
    const b = body(x, y, z, open);
    if (b && y + b[1] > h + 1e-6 && y + b[0] < top - 1e-6) return false;
  }
  return true;
}
/** Everywhere someone can walk to from a place, stepping up half a block at a time at most (nobody jumps). @returns {Map<string, number[]>} */
function walk(from, open, limit) {
  const seen = new Map();
  const todo = [[from.x, from.y, from.z]];
  seen.set(todo[0].join(), todo[0]);
  while (todo.length) {
    const [x, h, z] = todo.pop();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const nz = z + dz;
      if (!limit(nx, nz)) continue;
      // the highest place to stand there within a step up or three blocks down
      for (let h2 = h + 0.5; h2 >= h - 3; h2 -= 0.5) {
        const cell = Math.floor(h2 - 0.01);
        const under = body(nx, cell, nz, open);
        if (!under || Math.abs(cell + under[1] - h2) > 0.01) continue;
        const top = Math.max(h, h2) + 1.8;
        if (!fits(nx, h2, nz, top, open) || !fits(x, h, z, top, open)) break;
        const k = [nx, h2, nz].join();
        if (!seen.has(k)) {
          seen.set(k, [nx, h2, nz]);
          todo.push([nx, h2, nz]);
        }
        break;
      }
    }
  }
  return seen;
}
const GLOW = { "minecraft:soul_lantern": 10, "minecraft:sea_lantern": 15, "minecraft:soul_fire": 10, "minecraft:crying_obsidian": 10, "zt:dungeon_rune": 5, "zt:dungeon_gate": 5 };
/** The light from blocks at every cell of a tower (a burnt-out rune's, and half blocks taken to stop light). */
function light(t) {
  const lit = new Map();
  let edge = [];
  const each = (fn) => {
    for (let x = t.x - 20; x <= t.x + 20; x++) for (let z = t.z - 20; z <= t.z + 20; z++) for (let y = t.y; y < t.y + 62; y++) fn(x, y, z);
  };
  each((x, y, z) => {
    const id = blockId(ow, x, y, z);
    if (id === "minecraft:air" || id === "minecraft:stone") return;
    const candle = /candle$/.test(id) && blockPerm(x, y, z, ow)?.getState("lit") ? 3 * (Number(blockPerm(x, y, z, ow)?.getState("candles")) + 1) : 0;
    const n = GLOW[id] ?? candle;
    if (n) {
      lit.set([x, y, z].join(), n);
      edge.push([x, y, z, n]);
    }
  });
  const passes = (id) => (/:(air|web|soul_fire)$|glass$|candle$|carpet$|lantern$|gate$/).test(id) && id !== "minecraft:sea_lantern";
  while (edge.length) {
    const next = [];
    for (const [x, y, z, n] of edge) {
      if (n <= 1 || lit.get([x, y, z].join()) !== n) continue;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const p = [x + dx, y + dy, z + dz];
        if (!passes(blockId(ow, ...p)) || (lit.get(p.join()) ?? 0) >= n - 1) continue;
        lit.set(p.join(), n - 1);
        next.push([...p, n - 1]);
      }
    }
    edge = next;
  }
  return lit;
}

console.log("the tower, all four ways round");
const towers = [0, 1, 2, 3].map((r) => place(1000 + r * 100, 63, 1000, r));
trace(`${W} x ${H} x ${L}, ${towers[0].n} blocks`);
check(H <= 128 && W <= 64 && L <= 64, `the template is ${W} x ${H} x ${L}: no bigger than the game takes`);
/** @type {Map<string, number[]>[]} */
const reach = [];
for (const t of towers) {
  const runes = [0, 1, 2, 3, 4].map((f) => T.read(ow, { x: t.x, y: t.y + 8 * f, z: t.z }));
  const all = [...ow.getBlocks({ from: { x: t.x - 14, y: t.y, z: t.z - 20 }, to: { x: t.x + 14, y: t.y + 66, z: t.z + 20 } }, { includeTypes: [T.RUNE, T.GATE] }).getBlockLocationIterator()];
  const gates = [0, 1, 2, 3].map((f) => all.filter((p) => blockId(ow, p.x, p.y, p.z) === T.GATE && p.y > t.y + 8 * f && p.y < t.y + 8 * f + 8).length);
  const straight = runes.every((r, f) => r && r.floor === f && r.phase === T.PHASE.WAITING) && all.length === 5 + 36 && gates.every((n) => n === 9);
  // the way up, from in front of the door: with the gates up to a floor open, that floor and no further
  const near = (x, z) => Math.hypot(x - t.x, z - t.z) <= 20;
  const door = t.at(0, 0, 17);
  let shut = true;
  let last;
  for (let f = 0; f < 5; f++) {
    const open = new Set(Array.from({ length: f * 8 }, (_, i) => t.y + 1 + i));
    last = walk({ x: door.x, y: t.y + 1, z: door.z }, open, near);
    for (let g = 0; g < 5; g++) if (last.has([t.x, t.y + 8 * g + 1, t.z].join()) !== (g <= f)) shut = false;
  }
  reach.push(/** @type {any} */ (last));
  // lit: every place a monster could stand on the way
  const lit = light(t);
  let dark = 0;
  let least = 15;
  for (const [x, h, z] of /** @type {Map<string, number[]>} */ (last).values()) {
    if (Math.hypot(x - t.x, z - t.z) > 11.4 || h % 1) continue;       // (nothing spawns on half a block)
    const n = lit.get([x, Math.floor(h + 0.01), z].join()) ?? 0;
    least = Math.min(least, n);
    if (n < 1) dark++;
  }
  check(straight, `turned ${t.r * 90}°: five runes eight blocks apart, a gate of nine blocks on each floor but the last`);
  check(shut, "   on foot, without a jump: up to the first gate still shut, and with all of them open, to the top");
  check(dark === 0, `   nowhere dark enough for monsters to spawn by themselves (the least light: ${least})`);
}
{
  // enough room for the biggest wave, only in the room itself, and all of it within reach
  const t = towers[1];
  const ways = reach[1];
  let bad = 0;
  let missed = 0;
  for (let f = 0; f < 5; f++) {
    const m = { x: t.x + 0.5, y: t.y + 8 * f + 1, z: t.z + 0.5 };
    for (let i = 0; i < 120; i++) {
      const at = U.freeSpot(ow, m, f === 4 ? 0 : 2.5, f === 4 ? T.CFG.bossSpread : T.CFG.spread, { tries: 60 });
      if (!at) missed++;
      else if (!ways.has([Math.floor(at.x), at.y, Math.floor(at.z)].join())) bad++;
    }
  }
  check(bad === 0 && missed === 0, `the dead rise only where someone can walk to them (${bad} of 600 places out of reach, ${missed} not found)`);
}

// ---------------------------------------------------------------- the data
console.log("the armored undead, and him");
{
  const want = ["leather", "chainmail", "iron", "diamond", "netherite"];
  let ok = true;
  for (const kind of ["zombie", "skeleton"]) {
    const ent = pack(`ZombieTitan_BP/entities/armored_${kind}.json`)["minecraft:entity"];
    for (let tier = 1; tier <= 5; tier++) {
      const add = ent.events["zt:tier_" + tier];
      const group = ent.component_groups[add.add.component_groups[0]];
      const pools = pack("ZombieTitan_BP/" + group["minecraft:equipment"].table).pools;
      const names = pools.map((p) => p.entries.map((e) => e.name));
      if (names[0][0] !== `minecraft:${want[tier - 1]}_helmet` || names[1][0] !== `minecraft:${want[tier - 1]}_chestplate` || pools[0].conditions || pools[1].conditions) ok = false;
      const hand = names[names.length - 1];
      if (kind === "skeleton" ? hand.join() !== "minecraft:bow" : !hand.every((n) => /_(sword|axe)$/.test(n))) ok = false;
      if (add.remove.component_groups.length !== 4) ok = false;
    }
  }
  check(ok, "a helmet and a chestplate always, of their tier's: leather, chain, iron, diamond, netherite; a sword or axe, or a bow");
  const him = pack("ZombieTitan_BP/entities/necromancer.json")["minecraft:entity"].components;
  const hud = readFileSync(join(root, "packs/ZombieTitan_RP/ui/hud_screen.json"), "utf8");
  check(him["minecraft:health"].max === 150 && him["minecraft:health"].value === 150 && N.HP === 150 && him["minecraft:boss"].name === "Necromancer" && hud.includes("zt_necromancer_bar"),
    "the Necromancer has 150 health, and a boss bar of his own");
  const set = pack("ZombieTitan_BP/worldgen/structure_sets/dungeon_tower.json")["minecraft:structure_set"];
  check(set.structures[0].structure === "zt:dungeon_tower", "/locate structure zt:dungeon_tower");
}

// ---------------------------------------------------------------- the climb
console.log("the climb");
const t = towers[1];
const rune = (f) => ({ x: t.x, y: t.y + 8 * f, z: t.z });
const phase = (f) => T.read(ow, rune(f))?.phase;
const gatesOn = (f) => [...ow.getBlocks({ from: { x: t.x - 10, y: t.y + 8 * f + 1, z: t.z - 10 }, to: { x: t.x + 10, y: t.y + 8 * f + 4, z: t.z + 10 } }, { includeTypes: [T.GATE] }).getBlockLocationIterator()].length;
const ann = new Player(ow, { x: t.x + 0.5, y: 64, z: t.z + 30.5 });
ann.name = "Ann";
ow.entities.push(ann);
const hp = ann.getComponent("minecraft:health");
const go = (p, dx, f, dz, up = 1) => {
  const at = t.at(dx, 8 * f + up, dz);
  p.location = { x: at.x + 0.5, y: at.y, z: at.z + 0.5 };
};
const undead = () => ow.getEntities({ tags: [N.TOWER_TAG] }).filter((e) => e.typeId !== N.TYPE);
const boss = () => ow.getEntities({ type: N.TYPE })[0];
const strike = (e, n = 1000, who = ann) => e.applyDamage(n, { cause: "entityAttack", damagingEntity: who });
const shown = (from, re) => log.messages.slice(from).some((m) => re.test(m));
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
    const fight = [...T.fights.values()].find((g) => g.at.y === t.y + 8 * f);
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

runTicks(40);
check(phase(0) === 0 && !T.fights.size, "it sleeps while someone's only outside");
let from = log.messages.length;
go(ann, 0, 2, 3);
runTicks(40);
check(phase(2) === 0 && !T.fights.size && shown(from, /clear the floor below first/), "in through a window on the third floor: it stays cold until the ones below are won");
from = log.messages.length;
world.difficulty = "Peaceful";
go(ann, 0, 0, 4);
runTicks(40);
check(phase(0) === 0 && shown(from, /Peaceful/), "nothing wakes in Peaceful");
world.difficulty = "Normal";
from = log.messages.length;
const heard = log.sounds.length;
runTicks(24);
check(phase(0) === 1 && shown(from, /Floor 1 \/ §7The Guardroom/) && log.sounds.slice(heard).includes("zt.dungeon.wake"), "someone comes in: the rune burns red, and the floor is named");
const circles = log.particleAt.length;
runTicks(T.CFG.intro - 4);
const drawn = log.particleAt.slice(circles).filter((p) => p.id === "zt:summon_circle");
runTicks(T.CFG.climb + 4);
const first = undead();
check(drawn.length === 3 && first.length === 3 && first.every((e) => e.typeId === N.ZOMBIE && e.spawnEvent === "zt:tier_1" && e.events.includes("zt:bind")) &&
  first.every((e) => drawn.some((c) => Math.hypot(c.x - e.location.x, c.z - e.location.z) < 0.1)), "three Armored Zombies in leather climb out of three circles");
check(first.every((e) => Math.hypot(e.location.x - ann.location.x, e.location.z - ann.location.z) >= 2), "(none of them under anyone's feet)");

// leaving in the middle of it
go(ann, 0, 0, 25);
from = log.messages.length;
runTicks(T.CFG.leaveAfter - 20);
const stillOn = phase(0) === 1 && undead().length === 3;
runTicks(40);
check(stillOn && phase(0) === 0 && undead().length === 0 && !T.fights.size && shown(from, /Floor 1 starts over/), "ten seconds with nobody there: the dead sink back, and it starts over");
go(ann, 0, 0, 4);
runTicks(T.CFG.intro + T.CFG.climb + 30);
check(phase(0) === 1 && undead().length === 3, "someone's back: it wakes again");

// the world shut down in the middle of it: the fight's forgotten, the dead and the rune aren't
T.fights.clear();
const before = undead();
runTicks(30);
check(before.every((e) => !e.isValid), "a world shut down mid-fight: the old dead are gone when it's back,");
runTicks(T.CFG.intro + T.CFG.climb + 30);
check(phase(0) === 1 && undead().length === 3, "and the floor starts over");

// one that wanders off
const stray = undead()[0];
stray.location = { x: t.x + 0.5, y: 64, z: t.z + 26.5 };
runTicks(25);
check(Math.hypot(stray.location.x - t.x, stray.location.z - t.z) < 8 && stray.isValid, "one that strays out of the door is fetched back");

// the first floor, won
const xp = ann.xp;
let waves = clear(0);
check(waves.length === 2 && waves[0].length === 3 && waves[1].length === 3 && waves[1].filter((e) => e.typeId === N.SKELETON).length === 1, "then a second wave: two zombies and a skeleton with a bow");
check(phase(0) === 2 && ann.xp === xp + 20 && gatesOn(0) === 9, "won: the rune burns out, and there's experience in it");
const rows = [];
runTicks(T.CFG.chestAt + 10, () => void rows.push(gatesOn(0)));
check(rows.includes(6) && rows.includes(3) && rows[rows.length - 1] === 0 && gatesOn(1) === 9, "the gate falls to dust a row at a time (and no other floor's)");
const chestAt = (f) => blockContainer(ow, { x: t.x, y: t.y + 8 * f + 1, z: t.z });
const inside = (f) => (chestAt(f)?.slots ?? []).filter(Boolean);
check(inside(0).length >= 5 && inside(0).some((i) => i.typeId === "minecraft:iron_ingot"), `a chest stands on it: ${inside(0).map((i) => i.amount + " " + i.typeId.slice(10)).join(", ")}`);
check(!T.fights.size, "(and that's that floor done)");

// the rest of the way up
for (const [f, name, tier, want] of [[1, "The Crypt", 2, [[3, 1], [2, 2]]], [2, "The Armory", 3, [[3, 1], [2, 2], [3, 2]]], [3, "The Library", 4, [[3, 2], [3, 2], [4, 2]]]]) {
  from = log.messages.length;
  go(ann, 3, f, 0);
  runTicks(24);
  const named = shown(from, new RegExp(`Floor ${f + 1} / §7${name}`));
  waves = clear(f);
  const counts = waves.map((w) => [w.filter((e) => e.typeId === N.ZOMBIE).length, w.filter((e) => e.typeId === N.SKELETON).length]);
  runTicks(T.CFG.chestAt + 5);
  check(named && JSON.stringify(counts) === JSON.stringify(want) && waves.flat().every((e) => e.spawnEvent === "zt:tier_" + tier) && phase(f) === 2 && gatesOn(f) === 0 && inside(f).length >= 5,
    `floor ${f + 1}, ${name}: ${counts.map(([z, s]) => `${z} + ${s}`).join(", then ")}, all of tier ${tier}`);
}

// ---------------------------------------------------------------- the Necromancer
console.log("the Necromancer");
from = log.messages.length;
go(ann, 0, 4, 8);
runTicks(24);
check(phase(4) === 1 && shown(from, /Floor 5 \/ §7The Necromancer's Chamber/), "the fifth floor wakes");
let him;
runTicks(200, () => !!(him = boss()));
check(!!him && Math.hypot(him.location.x - t.x - 0.5, him.location.z - t.z - 0.5) < 0.1 && him.location.y === t.y + 33 && him.hasTag(N.TOWER_TAG), "he rises out of the rune itself");
check(him.getProperty("zt:ward") === true && !strike(him, 50) && him.getComponent("minecraft:health").currentValue === 150, "nothing hurts him while he does");
const anims = new Set();
runTicks(50, () => void anims.add(him.getProperty("zt:anim")));
check(anims.has(N.ANIM.APPEAR) && anims.has(N.ANIM.LAUGH) && him.getProperty("zt:ward") === false, "he laughs at whoever's come, and then he can be hurt");
runTicks(12);
check(undead().length === 2 && undead().every((e) => e.spawnEvent === "zt:tier_5") && undead().some((e) => e.typeId === N.SKELETON), "two guards in netherite come up with him");
undead().forEach((e) => strike(e));

// his orbs
const orbs = () => Bullets.flying().filter((b) => b.type === Bullets.ORB);
const state = () => N.states().get(him.id);
/** Keeps him where he is and Ann where she is, out of his way: how things go. */
let orb;
runTicks(200, () => {
  alive();
  orb = orbs()[0];
  return !!orb;
});
check(!!orb && orb.damage === N.CFG.orbDamage && orb.owner === him && blockId(ow, Math.floor(orb.entity.location.x), Math.floor(orb.entity.location.y), Math.floor(orb.entity.location.z)) === "minecraft:air" &&
  orb.entity.location.y > him.location.y + 1.8, "a blue orb leaves the tip of his staff");
const aimed = U.norm(U.sub(U.centerOf(ann), orb.entity.location));
check(U.dist2D(aimed, U.norm(orb.vel)) < 0.08, "straight at her");
let hurts = ann.damageTaken;
runTicks(40, () => ann.damageTaken > hurts);
check(ann.damageTaken - hurts === N.CFG.orbDamage && log.sounds.includes("zt.blue_orb.burst"), `it hits her for ${ann.damageTaken - hurts}`);
// a shield
alive();
ann.components["minecraft:equippable"].slots.Offhand = new ItemStack("minecraft:shield", 1);
ann.isSneaking = true;
hurts = ann.damageTaken;
let blocked = 0;
runTicks(300, () => {
  ann.rotation = { x: 0, y: U.yawTo(ann.location, him.location) };
  undead().forEach((e) => strike(e));
  if (log.sounds.includes("item.shield.block")) blocked++;
  return blocked > 0;
});
check(blocked > 0 && ann.damageTaken === hurts, "a raised shield stops one");
ann.isSneaking = false;
ann.components["minecraft:equippable"].slots.Offhand = undefined;

// his dead
state().summonAt = system.currentTick;
state().rest = 0;
const already = ow.getEntities({ tags: [N.RAISED_TAG] }).length;
const ps = log.particleAt.length;
runTicks(140, () => {
  alive();
  return ow.getEntities({ tags: [N.RAISED_TAG] }).length > already;
});
const raised = ow.getEntities({ tags: [N.RAISED_TAG] });
check(raised.length >= 2 && raised.length <= 3 && raised.every((e) => /tier_[23]$/.test(e.spawnEvent) && e.hasTag(N.TOWER_TAG) && e.events.includes("zt:summon")) &&
  log.particleAt.slice(ps).filter((p) => p.id === "zt:summon_circle").length === raised.length, `he raises ${raised.length} of the dead out of circles on the floor`);
check(raised.every((e) => reach[1].has([Math.floor(e.location.x), e.location.y, Math.floor(e.location.z)].join())), "(inside his chamber)");
let most = 0;
runTicks(1200, () => {
  alive();
  if (state().summonAt > system.currentTick + 30) state().summonAt = system.currentTick + 30;
  most = Math.max(most, ow.getEntities({ tags: [N.RAISED_TAG] }).length);
});
check(most >= 5 && most <= N.CFG.cap, `never more than ${N.CFG.cap} of them at once (${most})`);
for (const e of ow.getEntities({ tags: [N.RAISED_TAG] })) strike(e);

// up close
runTicks(60, () => alive() && !state().act);
state().blinkAt = 0;
state().summonAt = system.currentTick + 5000;
const was = { ...him.location };
let gone = 0;
let warded = false;
runTicks(200, () => {
  alive();
  if (him.getProperty("zt:anim") === N.ANIM.VANISH && him.getProperty("zt:ward")) warded = true;
  if (!gone && Math.hypot(him.location.x - was.x, him.location.z - was.z) > 3) gone = system.currentTick;
  if (!gone) ann.location = { x: him.location.x + 1.5, y: him.location.y, z: him.location.z };
  return gone > 0;
});
check(gone > 0 && warded && Math.hypot(him.location.x - ann.location.x, him.location.z - ann.location.z) >= N.CFG.near && reach[1].has([Math.floor(him.location.x), him.location.y, Math.floor(him.location.z)].join()),
  "someone right on top of him: a second later he's gone, and back across the room");
runTicks(12);
check(him.getProperty("zt:ward") === false && him.getProperty("zt:anim") === 0, "(and can be hurt again)");
// knocked out of his chamber
him.location = { x: t.x + 0.5, y: 64, z: t.z + 24.5 };
runTicks(30, () => void alive());
check(him.location.y === t.y + 33 && Math.hypot(him.location.x - t.x, him.location.z - t.z) < 11, "he can't be got out of his chamber");

// nobody of the dungeon's hurts another
const one = N.rise(ow, { ...him.location }, N.ZOMBIE, 2, { tags: [N.TOWER_TAG] });
check(!one.applyDamage(5, { cause: "projectile", damagingEntity: him }) && !him.applyDamage(5, { cause: "entityAttack", damagingEntity: one }), "his dead and he can't hurt each other");
strike(one);

// half his health
go(ann, 0, 4, 8);
runTicks(20, () => alive() && !state().act);
him.getComponent("minecraft:health").setCurrentValue(76);
strike(him, 2);
anims.clear();
let three = 0;
let soon = 0;
const half = system.currentTick;
runTicks(400, () => {
  alive();
  anims.add(him.getProperty("zt:anim"));
  if (!soon && ow.getEntities({ tags: [N.RAISED_TAG] }).length) soon = system.currentTick - half;
  three = Math.max(three, orbs().length);
  return three >= 3 && soon > 0;
});
check(anims.has(N.ANIM.LAUGH) && three === 3 && soon > 0 && soon < 200, `half his health gone: he laughs, three orbs come at a time, and more dead (${soon} ticks on)`);

// his death
him.getComponent("minecraft:health").setCurrentValue(5);
runTicks(60, () => him.getProperty("zt:ward") === false);
from = log.messages.length;
const things = log.items.length;
const wasXp = ann.xp;
const lot = ow.getEntities({ tags: [N.RAISED_TAG] });
const stood = { ...him.location };
strike(him, 20);
check(!him.isValid && shown(from, /The Necromancer has fallen to §fAnn/) && ow.getEntities({ type: N.CORPSE }).length === 1, "he falls: his body plays it out");
runTicks(2);
check(phase(4) === 2, "the last rune burns out");
runTicks(N.DEATH.burst);
const left = log.items.slice(things).map(([id, n]) => `${n} ${id.replace("minecraft:", "")}`);
check(left.filter((s) => s === "1 zt:necromancer_staff").length === 1 && left.some((s) => s === "1 totem_of_undying") && left.some((s) => /diamond/.test(s)),
  `his orb bursts and he leaves ${left.join(", ")}`);
runTicks(30);
check(lot.every((e) => !e.isValid) && undead().length === 0 && ow.getEntities({ type: N.CORPSE }).length === 0, "the dead he raised fall apart, and he's dust");
check(ann.xp === wasXp + 250 + N.CFG.xp, `experience for him and for the tower (${ann.xp - wasXp})`);
runTicks(40);
check(inside(4).length >= 8 && inside(4).some((i) => i.typeId === "minecraft:netherite_scrap") && inside(4).some((i) => i.typeId === "minecraft:diamond_chestplate"), `the last chest: ${inside(4).map((i) => i.amount + " " + i.typeId.slice(10)).join(", ")}`);
go(ann, 0, 4, 8);
runTicks(60);
check(phase(4) === 2 && !T.fights.size && !boss(), "a tower that's won stays won");
trace(stood);

// ---------------------------------------------------------------- other ways it can go
console.log("other ways it can go");
{
  // the gate still up, the world shut down just as a floor was won
  const u = towers[2];
  setBlock(ow, u.x, u.y, u.z, T.RUNE, { "zt:floor": 0, "zt:phase": 2 });
  ann.location = { x: u.x + 3.5, y: 64, z: u.z + 0.5 };
  runTicks(30);
  const n = [...ow.getBlocks({ from: { x: u.x - 10, y: 64, z: u.z - 10 }, to: { x: u.x + 10, y: 67, z: u.z + 10 } }, { includeTypes: [T.GATE] }).getBlockLocationIterator()].length;
  check(n === 0, "a gate left standing on a floor that's won falls when someone comes");
  // three of them at once, and one watching
  const v = { x: u.x, y: u.y + 8, z: u.z };
  const others = ["Bo", "Cy", "Di"].map((name, i) => {
    const p = new Player(ow, { x: v.x + 2.5 + i, y: v.y + 1, z: v.z + 0.5 });
    p.name = name;
    ow.entities.push(p);
    return p;
  });
  others[2].gameMode = GameMode.Spectator;
  ann.location = { x: v.x + 0.5, y: v.y + 1, z: v.z + 3.5 };
  runTicks(T.CFG.intro + T.CFG.climb + 40);
  check(undead().length === 8, `three players (and one watching) meet twice as many: ${undead().length} where one meets 4`);
  // everyone but the one who's watching goes
  others.slice(0, 2).forEach((p) => (p.location = { x: 5000, y: 64, z: 5000 }));
  ann.location = { x: 5000, y: 64, z: 5000 };
  runTicks(T.CFG.leaveAfter + 20);
  check(!T.fights.size && T.read(ow, v).phase === 0, "someone only watching doesn't hold a floor");
  others.forEach((p) => (p.valid = false));
  runTicks(1);
  ow.entities = ow.entities.filter((e) => !others.includes(e));

  // the rune blown away in the middle of a fight
  ann.location = { x: v.x + 0.5, y: v.y + 1, z: v.z + 3.5 };
  runTicks(T.CFG.intro + T.CFG.climb + 40);
  const had = undead().length;
  setBlock(ow, v.x, v.y, v.z, "zt:ash_block");
  runTicks(20);
  check(had === 4 && !undead().length && !T.fights.size, "a nuke takes the rune: the fight goes with it");
  // the floor above one whose rune is gone
  const w = { x: u.x, y: u.y + 16, z: u.z };
  ann.location = { x: w.x + 0.5, y: w.y + 1, z: w.z + 3.5 };
  runTicks(30);
  check(T.read(ow, w).phase === 1, "and the floor above it wakes all the same");
  // no room to rise in
  T.fights.clear();
  undead().forEach((e) => e.remove());
  setBlock(ow, w.x, w.y, w.z, T.RUNE, { "zt:floor": 2, "zt:phase": 0 });
  const filled = [];
  for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) if (Math.hypot(x, z) < 7.4 && blockId(ow, w.x + x, w.y + 1, w.z + z) === "minecraft:air") filled.push([w.x + x, w.y + 1, w.z + z]);
  for (const p of filled) setBlock(ow, ...p, "minecraft:cobblestone");
  ann.location = { x: w.x + 0.5, y: w.y + 2, z: w.z + 3.5 };
  runTicks(300);
  check(T.read(ow, w).phase === 1 && !undead().length, "a room filled up so nothing can rise in it isn't won by that");
  for (const p of filled) setBlock(ow, ...p, "minecraft:air");
  runTicks(100);
  check(undead().length > 0, "(once there's room, they rise)");
  ann.location = { x: 5000, y: 64, z: 5000 };
  runTicks(T.CFG.leaveAfter + 20);
}
{
  // dressing them, should the game not have
  const real = Entity.prototype.runCommand;
  Entity.prototype.runCommand = function (cmd) {
    log.commands.push(cmd);
    return { successCount: /^testfor/.test(cmd) ? 0 : 1 };
  };
  const c = log.commands.length;
  const e = N.rise(ow, { x: 4000.5, y: 64, z: 4000.5 }, N.SKELETON, 3);
  runTicks(4);
  Entity.prototype.runCommand = real;
  const did = log.commands.slice(c).filter((s) => s.startsWith("replaceitem"));
  check(did.length === 3 && did.some((s) => /armor\.head 0 iron_helmet$/.test(s)) && did.some((s) => /armor\.chest 0 iron_chestplate$/.test(s)) && did.some((s) => /mainhand 0 bow$/.test(s)),
    "one that comes up bare is dressed by hand");
  const c2 = log.commands.length;
  runTicks(1);
  N.rise(ow, { x: 4010.5, y: 64, z: 4000.5 }, N.ZOMBIE, 1);
  runTicks(4);
  check(!log.commands.slice(c2).some((s) => s.startsWith("replaceitem")), "(one that's dressed already is left alone)");
  for (const u of ow.getEntities({}).filter((x) => [N.ZOMBIE, N.SKELETON].includes(x.typeId))) u.remove();
  trace(e?.id);
}
{
  // what the chests hold: only what the game has, no more than a stack of anything
  let bad = 0;
  let books = 0;
  const seen = new Set();
  for (let f = 0; f < 5; f++) {
    for (let i = 0; i < 300; i++) {
      const got = T.treasure(f);
      if (got.length < 5 + T.LOOT[f].sure.length || got.length > 27 || got.some((it) => it.amount < 1 || it.amount > it.maxAmount)) bad++;
      for (const it of got) {
        seen.add(it.typeId);
        if (it.getComponent("minecraft:enchantable")?.getEnchantments?.().length) books++;
      }
    }
  }
  check(bad === 0 && books > 200, `1500 chests filled: ${seen.size} kinds of thing in them, ${books} of them enchanted`);
}

// ---------------------------------------------------------------- one out in the open
console.log("one called up by a spawn egg, out in the open");
{
  ann.location = { x: 7000.5, y: 64, z: 7000.5 };
  alive();
  for (let x = -2; x < 3; x++) setBlock(ow, 7000 + x, 64, 7006, "minecraft:short_grass");
  him = ow.spawnEntity(N.TYPE, { x: 7008.5, y: 64, z: 7000.5 });
  runTicks(3);
  check(him.getProperty("zt:ward") === true && him.getProperty("zt:anim") === N.ANIM.APPEAR, "he makes his entrance there too");
  hurts = ann.damageTaken;
  let seen = 0;
  runTicks(700, () => {
    alive();
    seen = Math.max(seen, ow.getEntities({ tags: [N.RAISED_TAG] }).length);
  });
  check(ann.damageTaken > hurts && seen >= 2 && !ow.getEntities({ tags: [N.TOWER_TAG] }).length, `he fights (${ann.damageTaken - hurts} damage in 35 seconds) and raises his dead (${seen})`);
  // nobody in sight: behind a wall
  for (let z = -6; z <= 6; z++) for (let y = 64; y < 72; y++) setBlock(ow, 7004, y, 7000 + z, "minecraft:stone");
  him.location = { x: 7008.5, y: 64, z: 7000.5 };
  state().blinkAt = 0;
  runTicks(260, () => alive() && U.dist2D(him.location, { x: 7008.5, y: 0, z: 7000.5 }) > 2);
  runTicks(20, () => void alive());
  check(U.dist2D(him.location, { x: 7008.5, y: 0, z: 7000.5 }) > 2 && state().sees, "a wall between them: he turns up on her side of it");
  // creative: he can be hit, and doesn't mind who does it
  ann.gameMode = GameMode.Creative;
  runTicks(30);
  const n = orbs().length;
  runTicks(120);
  check(orbs().length <= n && !state().foe, "he leaves a creative player be");
  ann.gameMode = GameMode.Survival;
  strike(him, 1000);
  runTicks(80);
  check(!boss() && !ow.getEntities({ tags: [N.RAISED_TAG] }).length && !ow.getEntities({ type: N.CORPSE }).length, "and dies there like anywhere");
}

check(sim !== undefined && warnings.length === 0, `no warnings (${warnings.length}${warnings.length ? ": " + warnings[0] : ""})`);
console.log(failures === 0 ? "tower OK" : `${failures} checks failed`);
process.exit(failures === 0 ? 0 : 1);
