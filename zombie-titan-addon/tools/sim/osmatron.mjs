// Osmatron: the four blocks and their pillar, the key and when it's refused, the arena that spreads from it
// over hills and water, walls and giant pillars and all; how he comes; his three phases and his ten attacks, one by
// one, whom they hit and how they're got away from; his death and what he leaves; and the Soul of Blight in a
// player's hands.
//   node tools/sim/run.mjs osmatron          ZT_TRACE=1   ZT_DUMP=<file>: the arena's blocks, for a picture of it
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Difficulty, GameMode, ItemStack, Player, blockId, log, runTicks, setBlock, sim, system, unloadedChunks, world } from "@minecraft/server";
import { shown } from "./screen.mjs";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
// hills to the east, a lake to the west, a tarn on a terrace to the north, and level ground between
const HOME = { x: 8, y: 70, z: 8 };
const ground = (x, z) => {
  const e = x - HOME.x;
  if (z < HOME.z - 60 && Math.abs(e) < 24) return 70;
  if (e > 20) return 69 + Math.min(34, Math.floor((e - 20) * 0.8 + 3 * Math.sin(z / 9)));
  if (e < -30) return 69 - Math.min(14, Math.floor((-30 - e) * 0.6));
  return 69;
};
sim.terrain = (dimId, x, y, z) => {
  if (dimId !== "minecraft:overworld") return y < 64 ? "minecraft:netherrack" : "minecraft:air";
  const g = ground(x, z);
  if (y === g) return g < 66 ? "minecraft:sand" : "minecraft:grass_block";
  if (y < g) return y < g - 3 ? "minecraft:stone" : "minecraft:dirt";
  if (z < HOME.z - 60 && Math.abs(x - HOME.x) < 24) return y <= 73 ? "minecraft:water" : "minecraft:air";
  return y <= 66 ? "minecraft:water" : "minecraft:air";
};
await import("./scripts/main.js");
const Trials = await import("./scripts/osmatron_trials.js");
const Osma = await import("./scripts/osmatron.js");
const Shape = await import("./scripts/osmatron_shape.js");
const C = await import("./scripts/titan_common.js");
const U = await import("./scripts/util.js");
const over = world.getDimension("overworld");
const nether = world.getDimension("nether");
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

/** As in the game: for half a second after a blow, only what the next is harder by counts. */
function tender(e) {
  const raw = e.applyDamage.bind(e);
  let at = -99;
  let by = 0;
  e.applyDamage = (n, o) => {
    const now = system.currentTick;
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
const p = tender(new Player(over, { x: HOME.x + 3.5, y: HOME.y, z: HOME.z + 0.5 }));
const friend = tender(new Player(over, { x: HOME.x - 25.5, y: HOME.y, z: HOME.z + 3.5 }));
friend.name = "Alex";
over.entities.push(p, friend);
const hand = p.components["minecraft:equippable"].slots;
const bag = p.components["minecraft:inventory"].container;
const hold = (it) => {
  hand.Mainhand = it;
  bag.setItem(0, it);
};
const all = (type, dim = over) => dim.entities.filter((o) => o.valid && o.typeId === type);
const things = (id) => all("minecraft:item").filter((o) => o.getComponent("minecraft:item").itemStack.typeId === id);
/** (Colors and line breaks aside.) */
const said = (n, what) => log.messages.slice(n).some((m) => what.test(m.replace(/§./g, "").replace(/\n/g, " ")));
const at = (x, y, z, dim = over) => blockId(dim, HOME.x + x, HOME.y + y, HOME.z + z);
const NOW = () => system.currentTick;

// ---------------------------------------------------------------- the blocks and the pillar
console.log("the four blocks, their pillar and its key");
{
  const made = Object.fromEntries(["osmatronated_block_base", "osmate_brick", "osmatron_trials_keyhole", "obsidian_brick"].map((n) => {
    const r = pack(`ZombieTitan_BP/recipes/${n}.json`)["minecraft:recipe_shaped"];
    const of = {};
    for (const c of r.pattern.join("")) if (r.key[c]) of[r.key[c].item] = (of[r.key[c].item] ?? 0) + 1;
    return [r.result.item, { of, count: r.result.count ?? 1 }];
  }));
  check(Trials.PILLAR.every((id) => made[id]) && made["zt:obsidian_brick"].count === 4 && made["zt:obsidian_brick"].of["minecraft:obsidian"] === 4, "each of the four can be crafted; obsidian makes Obsidian Bricks");
  const known = new Set([...Trials.PILLAR, "zt:magma_goop"]);
  check(Object.values(made).every(({ of }) => Object.keys(of).every((id) => id.startsWith("minecraft:") || known.has(id))), "and what they're made of can be had");
}
const comp = sim.blockComponents.get("zt:osmatron_keyhole");
check(!!comp?.onPlayerInteract, "the keyhole can be used");
/** Puts a block down as a player does. */
function place(id, x, y, z, dim = over) {
  setBlock(dim, x, y, z, id);
  world.afterEvents.playerPlaceBlock.fire({ player: p, dimension: dim, block: dim.getBlock({ x, y, z }) });
}
const tap = (x, y, z, dim = over) => {
  runTicks(12);
  comp.onPlayerInteract({ player: p, block: dim.getBlock({ x, y, z }), dimension: dim, face: "North" });
};
const key = (n = 1) => new ItemStack(Trials.KEY, n);
{
  // upside down
  const o = { x: HOME.x + 10, y: HOME.y, z: HOME.z };
  let n = log.messages.length;
  [...Trials.PILLAR].reverse().forEach((id, k) => place(id, o.x, o.y + k, o.z));
  check(!said(n, /hums/), "stacked the wrong way round, nothing happens");
  hold(key());
  n = log.messages.length;
  tap(o.x, o.y + 1, o.z);
  check(said(n, /isn't right/) && said(n, /From the ground up: Osmatronated Block Base, Osmate Brick, Osmatron Trials Keyhole, Obsidian Brick/) && hand.Mainhand, "its keyhole says what order they go in, and leaves the key alone");
  for (let k = 0; k < 4; k++) setBlock(over, o.x, o.y + k, o.z, "minecraft:air");
}
{
  // in the Nether
  const o = { x: 5, y: 64, z: 5 };
  over.entities.splice(over.entities.indexOf(p), 1);
  nether.entities.push(p);
  p.dimension = nether;
  p.location = { x: 7.5, y: 64, z: 5.5 };
  Trials.PILLAR.forEach((id, k) => place(id, o.x, o.y + k, o.z, nether));
  const n = log.messages.length;
  tap(o.x, o.y + 2, o.z, nether);
  check(said(n, /only wakes in the Overworld/) && hand.Mainhand && !Trials.arenas().length, "in the Nether it doesn't wake");
  nether.entities.splice(nether.entities.indexOf(p), 1);
  over.entities.push(p);
  p.dimension = over;
  p.location = { x: HOME.x + 3.5, y: HOME.y, z: HOME.z + 0.5 };
}
let n = log.messages.length;
Trials.PILLAR.forEach((id, k) => place(id, HOME.x, HOME.y + k, HOME.z));
check(said(n, /The pillar hums/), "in the right order, the pillar hums");
hold(undefined);
n = log.messages.length;
tap(HOME.x, HOME.y + 2, HOME.z);
check(said(n, /takes an Osmatron Trial Key/), "without the key, the keyhole says what it takes");
hold(key(2));
{
  const was = world.getDifficulty;
  world.getDifficulty = () => Difficulty.Peaceful;
  n = log.messages.length;
  tap(HOME.x, HOME.y + 2, HOME.z);
  check(said(n, /too peaceful/) && hand.Mainhand.amount === 2, "in Peaceful he doesn't come");
  world.getDifficulty = was;
}
{
  setBlock(over, HOME.x, HOME.y + 9, HOME.z, "minecraft:stone");
  n = log.messages.length;
  tap(HOME.x, HOME.y + 2, HOME.z);
  check(said(n, /open sky/) && hand.Mainhand.amount === 2, "nor under a roof");
  setBlock(over, HOME.x, HOME.y + 9, HOME.z, "minecraft:air");
}
n = log.messages.length;
tap(HOME.x, HOME.y + 2, HOME.z);
check(said(n, /Everything within 62 blocks of this pillar will be flattened/) && hand.Mainhand.amount === 2 && !Trials.arenas().length, "the first turn of the key asks whether you're sure, and says what it'll do");

// ---------------------------------------------------------------- the arena
console.log("the arena");
// (a hut and a tree in its way; a friend in a hole; and somebody where a wall will be)
for (let x = 18; x < 24; x++) for (let z = -4; z < 3; z++) for (let y = 0; y < 5; y++) setBlock(over, HOME.x + x - 40, HOME.y + y, HOME.z + z, "minecraft:oak_planks");
for (let y = 0; y < 9; y++) setBlock(over, HOME.x - 10, HOME.y + y, HOME.z + 14, "minecraft:oak_log");
for (const dy of [-1, -2, -3]) setBlock(over, HOME.x - 26, HOME.y + dy, HOME.z + 3, "minecraft:air");
friend.location = { x: HOME.x - 25.5, y: HOME.y - 3, z: HOME.z + 3.5 };
const waller = tender(new Player(over, { x: HOME.x + 20.5, y: HOME.y, z: HOME.z + 55.5 }));
waller.name = "Kai";
over.entities.push(waller);
n = log.messages.length;
tap(HOME.x, HOME.y + 2, HOME.z);
const a = Trials.arenas()[0];
check(a?.at === "floor" && said(n, /The Osmatron Trials begin/) && hand.Mainhand?.amount === 1, "the second turn wakes it, and one key's gone");
check(over.getBlock({ x: HOME.x, y: HOME.y + 2, z: HOME.z }).permutation.getState("zt:key") === 1, "the key's seen in the keyhole");
n = log.messages.length;
tap(HOME.x, HOME.y + 2, HOME.z);
check(said(n, /under way already/) && hand.Mainhand?.amount === 1, "a second key isn't taken meanwhile");
hold(undefined);
{
  let ticks = 0;
  let most = 0;
  let fills = log.commands.length;
  let lifted = false;
  let half = 0;
  // (the world's left halfway, and come back to; and a chunk of it isn't there for a while)
  runTicks(1500, () => {
    ticks++;
    const m = log.commands.length - fills;
    fills = log.commands.length;
    if (m > most) most = m;
    if (friend.location.y >= HOME.y) lifted = true;
    if (ticks === 60) unloadedChunks.add("2,2");
    if (ticks === 260) unloadedChunks.delete("2,2");
    const w = [...Trials.states().works.values()][0];
    if (!half && w?.high > 8) {
      half = ticks;
      Trials.reread();
    }
    return !!half && Trials.arenas()[0].at !== "floor";
  });
  trace("built in", ticks, "ticks, left and begun again at", half, "; the most fills in a tick:", most, "; blocks:", log.filled);
  check(Trials.arenas()[0].at === "call" && half > 0 && ticks < 1200, `it's built, though the world was left halfway and a part of it wasn't loaded for a while (${ticks} ticks)`);
  check(lifted && !friend.dead, "whoever's in a hole is brought up onto the floor");
}
{
  let holes = 0;
  let litter = 0;
  let floor = 0;
  for (let x = -57; x <= 57; x++) for (let z = -57; z <= 57; z++) {
    const r = Math.hypot(x, z);
    if (r >= 54) continue;
    floor++;
    if (at(x, -1, z) !== Trials.paving(x, z)) holes++;
    if (Trials.PILLARS.some((q) => Math.hypot(q.x - x, q.z - z) < 7.2) || (!x && !z)) continue;
    for (let y = 0; y < 60; y += y < 12 ? 1 : 6) if (at(x, y, z) !== "minecraft:air" && !(y > 46 && r > 44)) (litter++, trace("in the way:", x, y, z, at(x, y, z)));
  }
  check(!holes && !litter, `its floor's flat and whole, and hut, tree and hill are gone (${floor} blocks of it; ${holes} missing, ${litter} in the way)`);
}
{
  let low = 0;
  let round = 0;
  for (let d = 0; d < 360; d += 2) {
    const x = Math.round(Math.sin((d * Math.PI) / 180) * 60);
    const z = Math.round(Math.cos((d * Math.PI) / 180) * 60);
    round++;
    const gate = Math.min(Math.abs(x), Math.abs(z)) <= Trials.SIZE.gate;
    for (let y = gate ? Trials.SIZE.door : 0; y < 48; y++) if (at(x, y, z) === "minecraft:air") low++;
  }
  const tall = { zombie: 32, golem: 43, osmatron: pack("ZombieTitan_BP/entities/osmatron.json")["minecraft:entity"].components["minecraft:collision_box"].height };
  check(!low && 48 >= Math.max(...Object.values(tall)), `walls all round it, 48 blocks high: higher than a titan (${round} places looked at, ${low} gaps)`);
  let whole = 0;
  for (const q of Trials.PILLARS) if (Array.from({ length: 45 }, (_, y) => at(q.x, y, q.z)).every((id) => id !== "minecraft:air")) whole++;
  check(whole === 8 && Trials.PILLARS.every((q) => Math.abs(Math.hypot(q.x, q.z) - 42) < 1), "and eight giant pillars, 45 high, about its middle");
}
{
  const open = [[60, 0], [-60, 0], [0, 60], [0, -60]].map(([x, z]) => at(x, 2, z) === "minecraft:air");
  check(open[0] && open[1] && open[2], "a gate leads in from each side");
  check(!open[3] && at(0, 7, -60) !== "minecraft:air", "but where water would run in, it's shut");
  let wet = 0;
  for (let x = -62; x <= 62; x += 2) for (let z = -62; z <= 62; z += 2) if (Math.hypot(x, z) < 57) for (let y = 0; y < 6; y++) if (/water/.test(at(x, y, z))) wet++;
  check(!wet, "there's no water in it, for all the lake beside it");
  // (from inside a gate outwards: never more than a block up or down, and room for whoever goes there)
  const lead = (dx, dz) => {
    let y = 0;
    for (let k = 57; k < 72; k++) {
      const here = (h) => at(dx * k, h, dz * k);
      const free = (h) => here(h) === "minecraft:air";
      while (free(y - 1) && y > -30) y--;
      const under = here(y - 1);
      if (!free(y)) y++;
      if (!free(y) || !free(y + 1)) return `stuck at ${k}`;
      if (/water/.test(under)) return "water";
    }
    return "out";
  };
  check(lead(0, 1) === "out" && lead(-1, 0) === "water", `and steps lead from a gate to the ground outside, or to the lake (${lead(0, 1)}, ${lead(-1, 0)})`);
}
{
  const w = waller.location;
  const r = Trials.fromMiddle(a, w);
  check(at(Math.floor(w.x) - HOME.x, 0, Math.floor(w.z) - HOME.z) === "minecraft:air" && at(Math.floor(w.x) - HOME.x, 1, Math.floor(w.z) - HOME.z) === "minecraft:air" && !waller.dead, `whoever stood where a wall came up isn't in it (${r.toFixed(1)} from the middle)`);
}
if (process.env.ZT_DUMP) {
  const out = [];
  for (let x = -76; x <= 76; x++) for (let z = -76; z <= 76; z++) for (let y = -16; y < 70; y++) {
    const id = at(x, y, z);
    if (id !== "minecraft:air") out.push(`${x} ${y} ${z} ${id}`);
  }
  writeFileSync(process.env.ZT_DUMP, out.join("\n"));
}
{
  // (the game takes no more than a hundred chunks in one, wherever they begin)
  const areas = log.commands.filter((c) => /tickingarea add/.test(c));
  const [x0, , z0, x1, , z1] = (/add ([-\d ]+) \w+$/.exec(areas[0] ?? "")?.[1] ?? "").split(" ").map(Number);
  const most = (lo, hi) => Math.max(...Array.from({ length: 16 }, (_, k) => Math.floor((hi + k) / 16) - Math.floor((lo + k) / 16) + 1));
  check(areas.length > 0 && x1 - x0 >= 2 * Trials.SIZE.wall && most(x0, x1) * most(z0, z1) <= 100, `it's kept loaded while it's needed (${most(x0, x1)} by ${most(z0, z1)} chunks)`);
  check(/^\w+$/.test(Trials.areaName({ x: -12, z: -7 })), "under a name that commands understand");
}
waller.location = { x: HOME.x + 400, y: 104, z: HOME.z };

// ---------------------------------------------------------------- he comes
console.log("he comes");
const him = () => all(Trials.OSMATRON)[0];
const st = () => C.titans.get(him().id);
const hp = () => him().getComponent("minecraft:health").currentValue;
/** What everyone sees him do, by either way it's told. */
const doing = () => shown(him(), "osmatron", (m) => m.act);
const skin = () => shown(him(), "osmatron", (m) => m.texture);
const warded = () => him().matches({ families: ["warded"] });
const mid = Trials.middle(a);
p.location = { x: mid.x + 6, y: HOME.y, z: mid.z };
friend.location = { x: mid.x - 35, y: HOME.y, z: mid.z + 8 };
runTicks(100, () => !!him());
check(!!him() && Trials.arenas()[0].at === "fight" && U.dist2D(him().location, mid) < 0.1, "Osmatron comes to the middle of it");
runTicks(1);
check(doing() === "arrive", "falling out of the sky, for everyone to see (" + doing() + ")");
check(him().getComponent("minecraft:health").effectiveMax === 100000 && hp() === 100000, "with 100,000 health");
him().applyDamage(500, { cause: "entityAttack", damagingEntity: p });
check(hp() === 100000, "and nothing hurts him before he's there");
{
  let hurt = 0;
  runTicks(200, () => {
    hurt = Math.max(hurt, p.damageTaken);
    return st().anim !== Osma.ANIM.ARRIVE;
  });
  check(at(0, 0, 0) === "minecraft:air" && at(0, 2, 0) === "minecraft:air", "he comes down on the pillar, and it's gone");
  check(hurt > 0 && hurt < 10 && !p.dead && !friend.dead, `who's under him is thrown, but not killed (${hurt})`);
  check(!warded() && st().anim === 0, "then the fight's on");
}
him().applyDamage(500, { cause: "entityAttack", damagingEntity: p });
check(hp() === 99500, "and he can be hurt");

// ---------------------------------------------------------------- his attacks
const { ANIM } = Osma;
/** @param {Player} q */
function protect(q) {
  const h = q.getComponent("minecraft:health");
  h.max = 1e9;
  h.setCurrentValue(1e9);
}
protect(p);
protect(friend);
friend.location = { x: HOME.x + 400, y: 104, z: HOME.z + 9 };
/** @type {{ tick: number, damage: number }[]} */
const hurts = [];
world.afterEvents.entityHurt.subscribe(({ hurtEntity, damage }) => {
  if (hurtEntity === p) hurts.push({ tick: NOW(), damage });
});
/** How high somebody is, so many ticks into a jump. */
const JUMP = [0, 0.42, 0.753, 1.001, 1.166, 1.249, 1.252, 1.177, 1.024, 0.795, 0.495, 0.121];
/** A place about the middle: which way (0: ahead of him), how far, how high. */
const spot = (deg, far, up = 0) => ({ x: mid.x - Math.sin((deg * Math.PI) / 180) * far, y: HOME.y + up, z: mid.z + Math.cos((deg * Math.PI) / 180) * far });
/** Round him at a run (0.28 blocks a tick), from a tick on. */
const round = (from, far, way = 1, speed = 0.28) => (t) => spot((way * Math.max(0, t - from) * speed * 180) / (Math.PI * far), far);
/** Behind the giant pillar that's nearest ahead of him, to his right. */
const BEHIND = spot(22.5, 50.5);
/** Every one of his that's about. */
const SHOTS = ["zt:osma_rocket", "zt:osma_laser", "zt:blight_glob", "zt:blight_pool"];
/**
 * One of his attacks, from the middle of his arena, at somebody 30 blocks ahead of him; where: where they are, tick by tick.
 * @param {number} act @param {{ phase?: number, where?: (t: number, s: any) => any, each?: (t: number, s: any) => any, after?: number, yaw?: number }} [o]
 */
const as = new Map();
function attack(act, { phase = 0, where = () => spot(0, 30), each, after = 60, yaw = 0 } = {}) {
  const e = him();
  const s = st();
  for (const x of [...s.flights, ...s.pools]) x.e.remove();
  Object.assign(s, { flights: [], pools: [], rings: [], fires: [], turn: 0, toe: 0, aim: 0, beam: 0, yaw, phase, target: p, cooldown: 1e9 });
  C.prop(e, s, "zt:phase", phase);
  e.location = { ...mid };
  let last = where(0, s);
  p.location = { ...last };
  p.velocity = { x: 0, y: 0, z: 0 };
  Osma.begin(e, s, act);
  const from = hurts.length;
  let t = 0;
  let idle = 0;
  let long = 0;
  runTicks(900, () => {
    t++;
    s.cooldown = 1e9;
    const l = where(t, s);
    p.velocity = U.sub(l, last);
    p.location = { ...l };
    last = l;
    each?.(t, s);
    if (s.anim === act) long = t;
    if (s.anim === act && t === 4) as.set(act, (as.get(act) ?? new Set()).add(doing()));
    return s.anim === 0 && !s.flights.length && !s.rings.length && ++idle > after;
  });
  const got = hurts.slice(from);
  return { n: got.length, sum: Math.round(got.reduce((m, h) => m + h.damage, 0)), most: Math.round(Math.max(0, ...got.map((h) => h.damage))), long };
}
const say = (r) => `${r.n} hits, ${r.sum}`;

console.log("his attacks: Claw Impale");
for (const phase of [0, 1, 2]) {
  const r = attack(ANIM.IMPALE, { phase });
  const q = attack(ANIM.IMPALE, { phase, where: round(2, 30) });
  check(r.n === phase + 1, `phase ${phase + 1}: ${phase + 1} through whoever stands there (${say(r)}, in ${r.long} ticks)`);
  check(q.n === 0, `but not through whoever keeps running (${say(q)})`);
}
console.log("Claw Sweep");
for (const phase of [0, 1, 2]) {
  const r = attack(ANIM.SWEEP, { phase });
  // (they jump as the claw comes: that's when it's been let go)
  let up = -1;
  const q = attack(ANIM.SWEEP, { phase, where: (t, s) => {
    if (Shape.SWEEP.starts.slice(0, phase + 1).some((k) => s.prevT < k + 2 && s.t >= k + 2)) up = t;
    return spot(0, 30, up >= 0 ? JUMP[t - up] ?? 0 : 0);
  } });
  const far = attack(ANIM.SWEEP, { phase, where: () => spot(0, 50) });
  check(r.n === phase + 1, `phase ${phase + 1}: ${phase + 1} over whoever stands in the way (${say(r)}, in ${r.long} ticks)`);
  check(q.n === 0 && far.n === 0, `but not who jumps, nor who's out of his reach (${say(q)}; ${say(far)})`);
}
console.log("Quake Stomp");
for (const phase of [0, 1, 2]) {
  const r = attack(ANIM.QUAKE, { phase });
  const close = attack(ANIM.QUAKE, { phase, where: () => spot(0, 10) });
  let up = -99;
  const q = attack(ANIM.QUAKE, { phase, where: (t, s) => {
    const ring = s.rings.find((x) => x.r < 30);
    if (ring && ring.r > 24 && t - up > 12) up = t;
    return spot(0, 30, JUMP[t - up] ?? 0);
  } });
  check(r.n === phase + 1 && close.sum > r.sum, `phase ${phase + 1}: ${phase + 1} rings, and it's worse under him (${say(r)}; ${say(close)})`);
  check(q.n === 0, `they can be jumped (${say(q)})`);
}
console.log("Minigun Barrage");
for (const phase of [0, 1, 2]) {
  const r = attack(ANIM.GUNS, { phase });
  const q = attack(ANIM.GUNS, { phase, where: round(4, 34) });
  const c = attack(ANIM.GUNS, { phase, where: () => BEHIND });
  check(r.n >= 4, `phase ${phase + 1}: whoever stands still is riddled (${say(r)}, in ${r.long} ticks)`);
  check(q.n <= 1 && c.n === 0, `whoever runs isn't, nor whoever's behind a giant pillar (${say(q)}; ${say(c)})`);
}
console.log("Rocket Salvo");
for (const phase of [0, 1, 2]) {
  let most = 0;
  const r = attack(ANIM.ROCKETS, { phase, each: () => (most = Math.max(most, all("zt:osma_rocket").length)) });
  // (whoever sees where each one's to come down goes where there's none)
  let l = spot(0, 32);
  let way = { x: 0, z: 0 };
  const q = attack(ANIM.ROCKETS, { phase, where: (t, s) => {
    // (they look every quarter of a second which way there's most room between them and the rings, when each comes down)
    if (t % 5 === 0) {
      const room = (w) => Math.min(3, ...s.flights.map((f) => U.dist2D(f.b, { x: l.x + w.x * 0.28 * (f.long - f.t), z: l.z + w.z * 0.28 * (f.long - f.t) }) - Osma.HITS.rocket.r - 0.3));
      const ways = [way, { x: 0, z: 0 }, ...Array.from({ length: 16 }, (_, k) => ({ x: Math.sin(k * 0.3927), z: Math.cos(k * 0.3927) }))]
        .filter((w) => Math.abs(U.dist2D({ x: l.x + w.x * 3, z: l.z + w.z * 3 }, mid) - 30) < 16);
      way = ways.reduce((best, w) => (room(w) > room(best) + 0.2 ? w : best), ways[0]);
    }
    return (l = { x: l.x + way.x * 0.28, y: l.y, z: l.z + way.z * 0.28 });
  } });
  check(r.n >= 2 && most >= 4, `phase ${phase + 1}: they come down on whoever stands still (${say(r)}; ${most} in the air at once)`);
  check(q.sum < r.sum / 2, `and much less on whoever keeps out of the rings (${say(q)})`);
}
check(!all("zt:osma_rocket").length, "and none of them's left over");

console.log("Death Laser");
for (const phase of [1, 2]) {
  let rays = 0;
  const r = attack(ANIM.LASER, { phase, each: () => (rays = Math.max(rays, all("zt:osma_laser").length)) });
  const q = attack(ANIM.LASER, { phase, where: round(4, 34) });
  const c = attack(ANIM.LASER, { phase, where: () => BEHIND });
  check(r.n >= 4 && rays === 1, `phase ${phase + 1}: whoever stands still burns (${say(r)}, in ${r.long} ticks)`);
  check(q.n <= 1 && c.n === 0, `whoever runs doesn't, nor whoever's behind a giant pillar (${say(q)}; ${say(c)})`);
  check(!all("zt:osma_laser").length, "and it's gone when he's done");
}
console.log("Ram Charge");
for (const phase of [1, 2]) {
  const r = attack(ANIM.RAM, { phase, where: () => spot(0, 26), after: 10 });
  check(r.n === 1 && r.sum >= 60, `phase ${phase + 1}: whoever's in his way is run down (${say(r)}, in ${r.long} ticks)`);
  check(Trials.fromMiddle(a, him().location) < 38, `he stops short of the walls (${Trials.fromMiddle(a, him().location).toFixed(1)} from the middle)`);
  // (off to the side once he doesn't look any more)
  const go = Shape.RAM.lock / Osma.CFG.pace[phase] + 6;
  const q = attack(ANIM.RAM, { phase, where: (t) => ({ ...spot(0, 30), x: mid.x + Math.max(0, t - go) * 0.28 }), after: 10 });
  check(q.n === 0, `but not whoever gets out of it (${say(q)})`);
}
{
  // into a pillar
  const from = hp();
  let down = 0;
  let four = 0;
  let stood = 0;
  let one = 0;
  const which = 0;
  const r = attack(ANIM.RAM, { phase: 1, yaw: 0, where: () => spot(-22.5, 50.5), each: (t, s) => {
    s.yaw = s.anim === ANIM.RAM && s.t < Shape.RAM.go ? U.yawTo(mid, spot(-22.5, 50.5)) : s.yaw;
    if (s.anim !== ANIM.STUN) return;
    down++;
    if (down === 40) {
      check(shown(him(), "osmatron", (m) => m.act) === "stun" && him().props["zt:down"], "into a giant pillar, and he's stunned");
      check(a !== Trials.arenas()[0] || a.down.length === 1, "and the pillar's broken (" + Trials.arenas()[0].down.join() + ")");
      const h = hp();
      him().applyDamage(100, { cause: "entityAttack", damagingEntity: p });
      four = h - hp();
    }
  } });
  one = hp();
  him().applyDamage(100, { cause: "entityAttack", damagingEntity: p });
  one -= hp();
  check(four === 400 && one === 100, `for ${down} ticks everything hurts him four times as much (${four}, afterwards ${one})`);
  const q = Trials.PILLARS[Trials.arenas()[0].down[0]];
  for (let y = 3; y < 45; y++) if (at(q.x, y, q.z) !== "minecraft:air") stood++;
  check(!stood && at(q.x, 1, q.z) !== "minecraft:air", "all of it's come down but its foot");
  trace("health before", from, "after", hp(), r, which);
}
console.log("Blight Rain");
for (const phase of [1, 2]) {
  let pools = 0;
  let globs = 0;
  p.effects.length = 0;
  const r = attack(ANIM.RAIN, { phase, each: () => {
    pools = Math.max(pools, all("zt:blight_pool").length);
    globs = Math.max(globs, all("zt:blight_glob").length);
  }, after: 200 });
  const ill = p.effects.includes("poison");
  const q = attack(ANIM.RAIN, { phase, where: round(2, 34), after: 200 });
  check(r.n >= 5 && ill && pools >= 5, `phase ${phase + 1}: it comes down on whoever stands still, and poisons them (${say(r)}; ${globs} in the air at once, ${pools} pools)`);
  check(q.sum < r.sum / 2, `whoever keeps moving gets less of it (${say(q)})`);
  check(!all("zt:blight_pool").length, "and in the end it dries up");
}
console.log("Mind Crush");
{
  let held = 0;
  const lifted = () => (p.effectInfo.levitation?.until > NOW() ? held++ : 0);
  const r = attack(ANIM.CRUSH, { phase: 2, each: lifted });
  check(r.n === 1 && r.sum >= 60 && held > 10, `whoever stays in the circle is lifted and thrown down (${say(r)}, in ${r.long} ticks)`);
  held = 0;
  // (a good half second to see it, and then away from it, where there's none of the others)
  let way;
  let l = spot(0, 30);
  const q = attack(ANIM.CRUSH, { phase: 2, each: lifted, where: (t, s) => {
    if (s.minds && t > Shape.CRUSH.mark + 11 && !way) {
      const away = Array.from({ length: 24 }, (_, k) => ({ x: Math.sin(k * 15 / 57.3), z: Math.cos(k * 15 / 57.3) }));
      way = away.sort((x, y) => Math.min(...s.minds.at.map((c) => U.dist2D(c, { x: l.x + y.x * 8, z: l.z + y.z * 8 }))) - Math.min(...s.minds.at.map((c) => U.dist2D(c, { x: l.x + x.x * 8, z: l.z + x.z * 8 }))))[0];
    }
    if (way && t < Shape.CRUSH.lift + 2) l = { x: l.x + way.x * 0.28, y: l.y, z: l.z + way.z * 0.28 };
    return l;
  } });
  check(q.n === 0 && !held, `whoever's out of it in time isn't (${say(q)})`);
}
console.log("Annihilation");
{
  let hot = 0;
  const r = attack(ANIM.STORM, { phase: 2, each: (t, s) => {
    if (!him().props["zt:hot"]) return;
    if (hot) return;
    const h = hp();
    him().applyDamage(100, { cause: "entityAttack", damagingEntity: p });
    hot = h - hp();
  } });
  const c = attack(ANIM.STORM, { phase: 2, where: () => BEHIND });
  const other = [[171, 19], [225, 25], [315, 35], [36, 44], [350, 17], [90, 50]].map(([deg, d]) => attack(ANIM.STORM, { phase: 2, where: () => spot(deg, d) }));
  check([r, ...other].every((x) => x.sum >= 80), `there's nowhere out in the open that's safe (${[r, ...other].map(say).join("; ")}, in ${r.long} ticks)`);
  check(c.n <= 1, `whoever's behind a giant pillar is safe but for a rocket (${say(c)})`);
  check(hot === 250 && !him().props["zt:hot"], `it overheats him: for a while everything hurts him 2.5 times as much (${hot})`);
  check(!SHOTS.slice(0, 2).some((id) => all(id).length), "and what he shot is gone");
  // (one's been run into already; a few more, and there'd be next to nothing to hide behind)
  const b = Trials.arenas()[0];
  for (const i of [2, 3, 5, 6]) Trials.breakPillar(b, i);
  runTicks(40);
  const few = Trials.standing(b).length;
  attack(ANIM.STORM, { phase: 2, where: () => BEHIND, each: (t) => t === 60 && check(few === 3 && Trials.standing(b).length === 8 && Trials.PILLARS.every((q) => at(q.x, 30, q.z) !== "minecraft:air"), "if only a few of the pillars stand, they all rise again as it begins") });
}

{
  const names = [...as].map(([act, how]) => `${act}: ${[...how].join(" or ")}`);
  trace(names.join(", "));
  check(as.size === 10 && [...as.values()].every((how) => how.size === 1) && new Set([...as.values()].map((how) => [...how][0])).size === 10,
    "and everybody sees which of the ten it is" + (as.size === 10 ? "" : " (" + names.join(", ") + ")"));
}
console.log("how he goes about it");
{
  const e = him();
  const s = st();
  Object.assign(s, { phase: 0, cooldown: 1e9, yaw: 0 });
  C.prop(e, s, "zt:phase", 0);
  e.location = { ...mid };
  // somebody far off: he comes, but not far from his place
  p.location = spot(90, 50);
  let far = 0;
  const seen = new Set();
  let fast = 0;
  let was = { ...e.location };
  let yaw = s.yaw;
  let spin = 0;
  runTicks(400, () => {
    s.cooldown = 1e9;
    p.location = spot(90, 50);
    seen.add(e.props["zt:go"]);
    fast = Math.max(fast, U.dist2D(was, e.location));
    spin = Math.max(spin, Math.abs(U.wrapDeg(s.yaw - yaw)));
    was = { ...e.location };
    yaw = s.yaw;
    far = Math.max(far, Trials.fromMiddle(a, e.location));
  });
  check(seen.has(2) && seen.has(1) && Math.abs(U.wrapDeg(s.yaw - U.yawTo(e.location, p.location))) < 12, `he turns to whoever he's after, on his feet, and goes for them (${[...seen].join()})`);
  check(far > 12 && far < Osma.CFG.home + 1, `but stays near the middle (${far.toFixed(1)} blocks off it at the most)`);
  check(fast < 0.32 && spin < 1.6, `as fast as his legs go (${fast.toFixed(2)} blocks and ${spin.toFixed(1)} degrees a tick)`);
  check(e.props["zt:go"] === 0 && !e.props["zt:moving"], "then he stands");
  // behind him: his upper half's round first
  p.location = spot(90 - 70, 40);
  runTicks(16, () => {
    s.cooldown = 1e9;
    p.location = spot(90 - 70, 40);
  });
  check(Math.abs(U.wrapDeg(s.yaw + e.props["zt:turn"] - U.yawTo(e.location, p.location))) < 4, "his upper half looks at them, whichever way he stands");
  // under his feet
  const from = hurts.length;
  runTicks(200, () => {
    s.cooldown = 1e9;
    // (they run along under his left hind claw, and he goes on turning to them)
    const [ahead, right] = Shape.FEET[5];
    p.location = U.offsetFrom(e.location, s.yaw, ahead + 1, right);
  });
  check(hurts.length > from, "whoever's under one of his claws feels it");
  p.gameMode = GameMode.Creative;
  e.location = spot(0, 12);
  runTicks(200, () => void (s.cooldown = 1e9));
  check(Trials.fromMiddle(a, e.location) < 4, "with nobody there he goes back to the middle");
  p.gameMode = GameMode.Survival;
}
{
  // left to himself, with somebody who's all over the place
  const e = him();
  const s = st();
  const used = [new Map(), new Map(), new Map()];
  let twice = 0;
  let out = 0;
  let last;
  let before = 0;
  let most = 0;
  s.cooldown = 0;
  for (const phase of [0, 1, 2]) {
    e.getComponent("minecraft:health").setCurrentValue([99000, 60000, 30000][phase]);
    if (phase) runTicks(200, () => s.phase === phase && s.anim === 0);
    let deg = 0;
    let far = 30;
    runTicks(6000, (t) => {
      if (t % 60 === 0) far = Math.max(8, Math.min(52, far + U.rand(-16, 16)));
      deg += U.rand(-0.4, 0.8);
      if (!Trials.PILLARS.some((q) => Math.hypot(q.x - spot(deg, far).x + mid.x, q.z - spot(deg, far).z + mid.z) < 6)) p.location = spot(deg, far);
      if (s.anim !== before && s.anim !== 0) {
        if (s.anim === last && s.anim !== ANIM.STUN) twice++;
        used[s.phase].set(s.anim, (used[s.phase].get(s.anim) ?? 0) + 1);
        if (s.anim !== ANIM.STUN && s.anim !== ANIM.SHIFT) last = s.anim;
      }
      before = s.anim;
      out = Math.max(out, Trials.fromMiddle(a, e.location));
      most = Math.max(most, over.entities.filter((x) => x.valid && SHOTS.includes(x.typeId)).length);
    });
  }
  const names = Object.fromEntries(Object.entries(ANIM).map(([k, v]) => [v, k]));
  trace(used.map((u) => [...u].map(([k, v]) => names[k] + " " + v).join(", ")).join(" | "));
  const his = (i) => [...used[i].keys()].filter((k) => ![ANIM.STUN, ANIM.SHIFT, ANIM.ROAR].includes(k)).length;
  check(his(0) === 5 && his(1) === 8 && his(2) === 10, `left to himself he does all of it: ${his(0)} things in his first phase, ${his(1)} in his second, all ${his(2)} in his third`);
  check(!twice, "never the same twice running");
  check(out < 40, `and he never leaves his arena (${out.toFixed(1)} blocks from the middle at the most)`);
  check(most < 40, `there's never too much of it about at once (${most} things)`);
}

// ---------------------------------------------------------------- his phases
console.log("his phases");
{
  const e = him();
  const s = st();
  /** Brought down to so much health by a blow. */
  const down = (to) => {
    e.getComponent("minecraft:health").setCurrentValue(to + 60);
    e.applyDamage(60, { cause: "entityAttack", damagingEntity: p });
  };
  Object.assign(s, { phase: 0, cooldown: 1e9 });
  C.startAnim(e, s, C.NONE);
  C.prop(e, s, "zt:phase", 0);
  e.getComponent("minecraft:health").setCurrentValue(100000);
  e.location = { ...mid };
  p.location = spot(0, 28);
  runTicks(20, () => void (s.cooldown = 1e9));
  check(skin() === "default" && s.phase === 0, "in his first he's as he came");
  for (const [phase, to, tex] of [[1, 66000, "fire"], [2, 33000, "blight"]]) {
    Trials.breakPillar(Trials.arenas()[0], phase);
    runTicks(40, () => void (s.cooldown = 1e9));
    const m = log.messages.length;
    const thrown = p.knockbacks.length;
    down(to);
    runTicks(3);
    check(s.anim === ANIM.SHIFT && doing() === "shift" && warded(), `at ${to === 66000 ? "two thirds" : "a third"} of his health something breaks out of him, and meanwhile nothing hurts him`);
    const h = hp();
    e.applyDamage(1000, { cause: "entityAttack", damagingEntity: p });
    check(hp() === h, "(nothing)");
    runTicks(120, () => s.anim === 0);
    check(s.phase === phase && skin() === tex && !warded() && said(m, new RegExp("Phase " + (phase + 1))), `it's his ${phase === 1 ? "second" : "third"} phase, and everybody sees and is told so (${skin()})`);
    check(p.knockbacks.length > thrown && !Trials.arenas()[0].down.length, "it throws back whoever's near, and the pillar he'd broken rises again");
    if (phase === 1) {
      s.cooldown = 1e9;
      e.applyDamage(100, { cause: "entityAttack", damagingEntity: p });
      check(hp() < h, "then he can be hurt again");
    }
  }
  // left as the world is left, and come back to
  Osma.begin(e, s, ANIM.LASER);
  runTicks(45);
  check(all("zt:osma_laser").length === 1, "(he's shooting)");
  C.titans.clear();
  runTicks(60, () => !!st());
  const again = st();
  check(again && again !== s && again.phase === 2 && !e.props["zt:hot"] && !e.props["zt:down"] && !warded(), "left and come back to, he goes on where he was: in the same phase");
  check(!all("zt:osma_laser").length, "and there's nothing left of his beam");
}

// ---------------------------------------------------------------- his end
console.log("his end");
{
  const e = him();
  const s = st();
  const arena = Trials.arenas()[0];
  C.startAnim(e, s, C.NONE);
  runTicks(30, () => void (s.cooldown = 1e9));
  Osma.begin(e, s, ANIM.ROCKETS);
  runTicks(28);
  check(all("zt:osma_rocket").length > 0, "(there are rockets in the air)");
  p.location = spot(0, 40);
  const m = log.messages.length;
  const xp = p.xp;
  e.getComponent("minecraft:health").setCurrentValue(50);
  runTicks(12);
  e.applyDamage(60, { cause: "entityAttack", damagingEntity: p });
  runTicks(3);
  const corpse = all("zt:osmatron_corpse")[0];
  check(!him() && corpse && said(m, /^Osmatron has been slain by Steve!/), "he's dead, and everyone's told");
  check(!SHOTS.some((id) => all(id).length), "what he'd shot goes with him");
  check(arena.at === "still", "his arena rests");
  runTicks(200, () => things("zt:soul_of_blight").length > 0);
  check(!things("zt:soul_of_blight").length, "it takes ten seconds and more till he's burst");
  runTicks(60, () => things("zt:soul_of_blight").length > 0);
  const soul = things("zt:soul_of_blight");
  check(soul.length === 1 && soul[0].getComponent("minecraft:item").itemStack.amount === 1, "he drops the Soul of Blight");
  check(things("zt:osmate_brick").length > 0 && things("minecraft:netherite_ingot").length > 0, "and more besides");
  check(p.xp - xp >= 50000, `and there's experience for it (${p.xp - xp})`);
  runTicks(420);
  check(!corpse.valid, "in the end there's nothing left of him");
  check(Trials.PILLAR.every((id, k) => at(0, k, 0) === id), "and the pillar stands in the middle again");
  // and once more
  p.location = { x: mid.x + 3, y: HOME.y, z: mid.z };
  hold(key());
  const n1 = log.messages.length;
  tap(HOME.x, HOME.y + 2, HOME.z);
  check(!hand.Mainhand && said(n1, /The Osmatron Trials begin/) && Trials.arenas().length === 1, "another key, and it all begins again: the same arena, without asking");
  let t = 0;
  runTicks(1500, () => (t++, !!him()));
  check(!!him() && t < 700, `he comes again (after ${t} ticks)`);
  runTicks(130);
  // gone some other way
  him().remove();
  runTicks(400);
  check(Trials.arenas()[0].at === "still", "if he's gone some other way, the arena rests as well");
  // the world's left before the pillar's back
  check(at(0, 0, 0) !== Trials.PILLAR[0], "(its pillar isn't there yet)");
  Trials.reread();
  runTicks(130);
  check(Trials.PILLAR.every((id, k) => at(0, k, 0) === id), "and the world left meanwhile, its pillar stands again all the same");
  check(/tickingarea remove/.test(log.commands.filter((c) => /tickingarea/.test(c) && c.endsWith(Trials.areaName(a))).pop() ?? ""), "and it isn't kept loaded any more");
}

// ---------------------------------------------------------------- without an arena
console.log("somewhere else");
{
  const x0 = HOME.x + 0.5;
  const far = { x: x0, y: 70, z: 600.5 };
  for (let x = -16; x < 17; x++) for (let y = 70; y < 90; y++) setBlock(over, HOME.x + x, y, 636, "minecraft:obsidian");
  p.location = { x: x0, y: 70, z: 575.5 };
  runTicks(5);
  over.spawnEntity("zt:osmatron", far);
  runTicks(5);
  runTicks(130, () => st()?.anim === 0);
  const e = him();
  const s = st();
  check(e && s && s.anim === 0 && !s.arena && !warded(), "called with a command, he comes there as well");
  Object.assign(s, { phase: 1, yaw: 0, target: p });
  C.prop(e, s, "zt:phase", 1);
  let at_ = 0;
  p.location = { x: x0, y: 70, z: 630.5 };
  Osma.begin(e, s, ANIM.RAM);
  runTicks(120, () => {
    p.location = { x: x0, y: 70, z: 630.5 };
    if (s.anim === ANIM.STUN && !at_) at_ = e.location.z;
  });
  check(at_ > 615 && at_ < 636, `he runs into a wall as well as into a pillar, and he's stunned (${(636 - at_).toFixed(1)} blocks from it)`);
  runTicks(300, () => s.anim === 0);
  const from = { ...e.location };
  runTicks(400, () => {
    s.cooldown = 1e9;
    p.location = { x: x0, y: 70, z: from.z - 80 };
  });
  check(U.dist2D(from, e.location) > 40, `there he goes after them as far as it takes (${U.dist2D(from, e.location).toFixed(0)} blocks)`);
  runTicks(1500, () => void (p.location = U.offsetFrom(e.location, 90, 30)));
  runTicks(200, () => !warded());
  e.applyDamage(1e9, { cause: "entityAttack", damagingEntity: p });
  runTicks(400);
  check(!him() && !all("zt:osmatron_corpse").length && !SHOTS.some((id) => all(id).length), "and dies as he does in his arena");
}
for (const w of [...new Set(warnings)]) console.log("WARN", w);
process.exit(failures ? 1 : 0);
