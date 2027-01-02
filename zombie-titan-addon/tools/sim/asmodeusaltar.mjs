// Asmodeus's altar: how it's built, what's said while it isn't whole, the key and when it's refused; the announcement on everybody's
// screen, his theme and who hears it when; the arena that spreads out from it over hills and water, and what it does to whoever's in its way;
// and how the altar stands again once he's beaten, with no more in it than was used up.
//   node tools/sim/run.mjs asmodeusaltar     ZT_TRACE=1   ZT_DUMP=<file>: the arena's blocks, for a picture of it
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Difficulty, ItemStack, Player, blockId, log, runTicks, setBlock, sim, system, unloadedChunks, world } from "@minecraft/server";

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
const Altar = await import("./scripts/asmodeus_altar.js");
const Trials = await import("./scripts/osmatron_trials.js");
const Osma = await import("./scripts/osmatron.js");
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

const p = new Player(over, { x: HOME.x + 3.5, y: HOME.y, z: HOME.z + 0.5 });
const friend = new Player(over, { x: HOME.x - 25.5, y: HOME.y, z: HOME.z + 3.5 });
friend.name = "Alex";
const far = new Player(over, { x: HOME.x + 400, y: 104, z: HOME.z });
far.name = "Sam";
over.entities.push(p, friend, far);
const hand = p.components["minecraft:equippable"].slots;
const bag = p.components["minecraft:inventory"].container;
const hold = (it) => {
  hand.Mainhand = it;
  bag.setItem(0, it);
};
const all = (type, dim = over) => dim.entities.filter((o) => o.valid && o.typeId === type);
/** (Colors and line breaks aside.) */
const clean = (m) => m.replace(/§./g, "").replace(/\n/g, " ");
const said = (n, what) => log.messages.slice(n).some((m) => what.test(clean(m)));
const at = (x, y, z, dim = over) => blockId(dim, HOME.x + x, HOME.y + y, HOME.z + z);
const AIR = "minecraft:air";
const OBSIDIAN = "minecraft:obsidian";
const DIAMOND = "minecraft:diamond_block";

// ---------------------------------------------------------------- what Osmatron leaves
console.log("the key and the keyhole");
{
  const left = Osma.LOOT.map(([id, least]) => [id, least]);
  check(left.some(([id, n]) => id === Altar.KEY && n === 1) && left.some(([id, n]) => id === Altar.KEYHOLE && n === 1), "Osmatron always leaves an Asmodeus Key and an Asmodeus Keyhole");
  const item = pack("ZombieTitan_BP/items/asmodeus_key.json")["minecraft:item"];
  check(item.description.identifier === Altar.KEY && item.components["minecraft:fire_resistant"] !== undefined, "the key doesn't burn");
  const lang = readFileSync(join(root, "packs/ZombieTitan_RP/texts/en_US.lang"), "utf8");
  check(/item\.zt:asmodeus_key\.name=Asmodeus Key/.test(lang) && /tile\.zt:asmodeus_keyhole\.name=Asmodeus Keyhole/.test(lang), "both have their names");
}
const comp = sim.blockComponents.get("zt:asmodeus_keyhole");
check(!!comp?.onPlayerInteract && !!comp?.onTick, "the keyhole can be used");

// ---------------------------------------------------------------- the altar
console.log("the altar");
/** Puts a block down as a player does. */
function place(id, x, y, z, dim = over) {
  setBlock(dim, x, y, z, id);
  world.afterEvents.playerPlaceBlock.fire({ player: p, dimension: dim, block: dim.getBlock({ x, y, z }) });
}
const tap = (x, y, z, dim = over, who = p) => {
  runTicks(12);
  comp.onPlayerInteract({ player: who, block: dim.getBlock({ x, y, z }), dimension: dim, face: "North" });
};
const key = (n = 1) => new ItemStack(Altar.KEY, n);
/** All of it, as the player's own words have it: 5 obsidian with the keyhole third; a block away from its 4 sides, 3 obsidian and a diamond block. */
const parts = (posts = [[0, -2], [2, 0], [0, 2], [-2, 0]]) => [
  ...[OBSIDIAN, OBSIDIAN, Altar.KEYHOLE, OBSIDIAN, OBSIDIAN].map((id, y) => [id, 0, y, 0]),
  ...posts.flatMap(([x, z]) => [OBSIDIAN, OBSIDIAN, OBSIDIAN, DIAMOND].map((id, y) => [id, x, y, z])),
];
const lift = (o, list = parts(), dim = over) => list.forEach(([, x, y, z]) => setBlock(dim, o.x + x, o.y + y, o.z + z, AIR));
{
  // step by step: what's still missing is said each time, and shown
  let n = log.messages.length;
  const list = parts();
  place(OBSIDIAN, HOME.x + 30 - 30, HOME.y, HOME.z);
  check(log.messages.length === n, "obsidian by itself means nothing");
  place(OBSIDIAN, HOME.x, HOME.y + 1, HOME.z);
  const before = log.particles.length;
  place(Altar.KEYHOLE, HOME.x, HOME.y + 2, HOME.z);
  check(said(n, /18 more blocks/) && log.particles.slice(before).filter((q) => (q.id ?? q) === "zt:hell_hint").length === 18, "with the keyhole on it, it's told how many blocks are to come, and flames show where");
  hold(key());
  n = log.messages.length;
  tap(HOME.x, HOME.y + 2, HOME.z);
  check(said(n, /isn't finished/) && said(n, /Stack 5 obsidian, with the Asmodeus Keyhole as the 3rd block/) && hand.Mainhand, "tapped too early, the keyhole says how it's built, and leaves the key alone");
  check(said(n, /the pillar's 4th block \(obsidian\), 5th block \(obsidian\)/) && said(n, /the whole post to the north/), "and what's missing, by its name");
  for (const [id, x, y, z] of list.slice(3, -1)) place(id, HOME.x + x, HOME.y + y, HOME.z + z);
  n = log.messages.length;
  tap(HOME.x, HOME.y + 2, HOME.z);
  check(said(n, /Still missing: - the west post's 4th block \(a diamond block\)/), "down to the last diamond block");
  n = log.messages.length;
  const [id, x, y, z] = list.at(-1);
  place(id, HOME.x + x, HOME.y + y, HOME.z + z);
  check(said(n, /His altar burns\. Put an Asmodeus Key into its keyhole/), "and when it's there, the altar burns");
  check([...log.messages].every((m) => m.split("\n").every((l) => clean(l).length < 260)), "in words that fit");
}
{
  // RLCraft's own way: the posts at the corners
  const o = { x: HOME.x + 10, y: HOME.y, z: HOME.z + 12 };
  const list = parts([[2, -2], [2, 2], [-2, 2], [-2, -2]]);
  const n = log.messages.length;
  for (const [id, x, y, z] of list) place(id, o.x + x, o.y + y, o.z + z);
  check(said(n, /His altar burns/), "posts at its corners will do as well");
  lift(o, list);
}
{
  // in the Nether
  const o = { x: 5, y: 64, z: 5 };
  over.entities.splice(over.entities.indexOf(p), 1);
  nether.entities.push(p);
  p.dimension = nether;
  p.location = { x: 9.5, y: 64, z: 5.5 };
  for (const [id, x, y, z] of parts()) place(id, o.x + x, o.y + y, o.z + z, nether);
  const n = log.messages.length;
  tap(o.x, o.y + 2, o.z, nether);
  check(said(n, /only wakes in the Overworld/) && hand.Mainhand && !Altar.arenas().length, "in the Nether it doesn't wake");
  nether.entities.splice(nether.entities.indexOf(p), 1);
  over.entities.push(p);
  p.dimension = over;
  p.location = { x: HOME.x + 3.5, y: HOME.y, z: HOME.z + 0.5 };
}
hold(undefined);
let n = log.messages.length;
tap(HOME.x, HOME.y + 2, HOME.z);
check(said(n, /takes an Asmodeus Key\. Osmatron has one/), "without the key, the keyhole says what it takes, and who has it");
hold(key(2));
{
  const was = world.getDifficulty;
  world.getDifficulty = () => Difficulty.Peaceful;
  n = log.messages.length;
  tap(HOME.x, HOME.y + 2, HOME.z);
  check(said(n, /too peaceful/) && hand.Mainhand.amount === 2, "in Peaceful he doesn't come");
  world.getDifficulty = was;
  setBlock(over, HOME.x, HOME.y + 9, HOME.z, "minecraft:stone");
  n = log.messages.length;
  tap(HOME.x, HOME.y + 2, HOME.z);
  check(said(n, /open sky/) && hand.Mainhand.amount === 2, "nor under a roof");
  setBlock(over, HOME.x, HOME.y + 9, HOME.z, AIR);
  // one of Osmatron's arenas beside it; and the other way round
  Trials.arenas().push({ x: HOME.x + 100, y: HOME.y, z: HOME.z + 100, at: "still", down: [] });
  n = log.messages.length;
  tap(HOME.x, HOME.y + 2, HOME.z);
  check(said(n, /another arena too near/) && hand.Mainhand.amount === 2, "nor where his arena would cut into one of Osmatron's");
  Trials.arenas().length = 0;
}
n = log.messages.length;
tap(HOME.x, HOME.y + 2, HOME.z);
check(said(n, /125 blocks wide\. Everything within 62 blocks of this altar will be flattened/) && hand.Mainhand.amount === 2 && !Altar.arenas().length, "the first turn of the key asks whether you're sure, and says what it'll do");

// ---------------------------------------------------------------- the announcement
console.log("the announcement");
// (a hut and a tree in its way; a friend in a hole; and somebody where a wall will be)
for (let x = 18; x < 24; x++) for (let z = -4; z < 3; z++) for (let y = 0; y < 5; y++) setBlock(over, HOME.x + x - 40, HOME.y + y, HOME.z + z, "minecraft:oak_planks");
for (let y = 0; y < 9; y++) setBlock(over, HOME.x - 10, HOME.y + y, HOME.z + 14, "minecraft:oak_log");
for (const dy of [-1, -2, -3]) setBlock(over, HOME.x - 26, HOME.y + dy, HOME.z + 3, AIR);
friend.location = { x: HOME.x - 25.5, y: HOME.y - 3, z: HOME.z + 3.5 };
const waller = new Player(over, { x: HOME.x + 20.5, y: HOME.y, z: HOME.z + 60.5 });
waller.name = "Kai";
const pillared = new Player(over, { x: HOME.x + 0.9, y: HOME.y, z: HOME.z + 45.2 });
pillared.name = "Ray";
over.entities.push(waller, pillared);
n = log.messages.length;
let sounds = log.sounds.length;
tap(HOME.x, HOME.y + 2, HOME.z);
const a = Altar.arenas()[0];
check(a?.at === "herald" && hand.Mainhand?.amount === 1, "the second turn wakes it, and one key's gone");
check(over.getBlock({ x: HOME.x, y: HOME.y + 2, z: HOME.z }).permutation.getState("zt:key") === 1, "the key's seen in the keyhole");
{
  let title = 0;
  let shout = 0;
  let music = 0;
  let floor = 0;
  let k = 0;
  const heard = sounds;
  runTicks(200, () => {
    k++;
    const now = log.messages.slice(n).filter((m) => /^\[title\]/.test(m) && /ASMODEUS \/ The Demonic Mastermind!/.test(clean(m))).length;
    if (!title && now) title = k;
    if (!shout && log.sounds.slice(heard).includes("zt.asmodeus.shout")) shout = k;
    if (!music && p.music) music = k;
    if (!floor && Altar.arenas()[0].at === "floor") floor = k;
    if (k === 60) {
      const m = log.messages.length;
      tap(HOME.x, HOME.y + 2, HOME.z);
      check(said(m, /called already/) && hand.Mainhand?.amount === 1, "a second key isn't taken meanwhile");
    }
    return !!floor && !!music;
  });
  const titles = log.messages.slice(n).filter((m) => /^\[title\]/.test(m)).length;
  const shouts = log.sounds.slice(heard).filter((s) => s === "zt.asmodeus.shout").length;
  check(title > 0 && title === shout && titles === 4 && shouts === 4, `his name's on everybody's screen, and the yell with it (${titles} screens, ${shouts} yells, ${title} ticks after the key), but not for who's 400 blocks away`);
  check(music > shout + 70 && Math.abs(music - floor) < 8, `then his theme starts, and the arena with it (${music - shout} ticks later)`);
  check(p.music === Altar.THEME && friend.music === Altar.THEME && !far.music, "for all who are there");
  const defs = pack("ZombieTitan_RP/sounds/sound_definitions.json").sound_definitions;
  const files = ["zt.asmodeus.shout", Altar.THEME].map((id) => defs[id]?.sounds?.[0]?.name).map((f) => f && readFileSync(join(root, "packs/ZombieTitan_RP", f + ".ogg")).length);
  check(files.every((b) => b > 20000), `both are in the pack (${files.map((b) => Math.round(b / 1024) + " KB").join(", ")})`);
}

// ---------------------------------------------------------------- the arena
console.log("the arena");
{
  let ticks = 0;
  let lifted = false;
  let half = 0;
  // (the world's left halfway, and come back to; and a chunk of it isn't there for a while)
  runTicks(1500, () => {
    ticks++;
    if (friend.location.y >= HOME.y) lifted = true;
    if (ticks === 40) unloadedChunks.add("2,2");
    if (ticks === 240) unloadedChunks.delete("2,2");
    const w = [...Altar.states().works.values()][0];
    if (!half && w?.high > 8) {
      half = ticks;
      Altar.reread();
    }
    return !!half && Altar.arenas()[0].at !== "floor";
  });
  trace("built in", ticks, "ticks, left and begun again at", half, "; blocks:", log.filled);
  check(Altar.arenas()[0].at === "call" && half > 0 && ticks < 1200, `it's built, though the world was left halfway and a part of it wasn't loaded for a while (${ticks} ticks)`);
  check(lifted && !friend.dead, "whoever's in a hole is brought up onto the floor");
}
{
  let holes = 0;
  let litter = 0;
  let floor = 0;
  let lights = 0;
  const altar = new Set(parts().map(([, x, , z]) => x + " " + z));
  for (let x = -56; x <= 56; x++) for (let z = -56; z <= 56; z++) {
    floor++;
    if (at(x, -1, z) !== Altar.paving(x, z)) holes++;
    if (at(x, -1, z) === Altar.CRYSTAL) lights++;
    if (Altar.PILLARS.some((q) => Math.max(Math.abs(q.x - x), Math.abs(q.z - z)) < 4) || altar.has(x + " " + z)) continue;
    for (let y = 0; y < 60; y += y < 12 ? 1 : 6) if (at(x, y, z) !== AIR) (litter++, trace("in the way:", x, y, z, at(x, y, z)));
  }
  check(!holes && !litter, `its floor's flat and whole, and hut, tree and hill are gone (${floor} blocks of it; ${holes} missing, ${litter} in the way)`);
  check(lights > 300, `and lights shine out of it (${lights})`);
  const whole = parts().every(([id, x, y, z]) => at(x, y, z) === id);
  check(whole, "the altar's still there, every block of it");
}
{
  // a star of five points in a ring: seen from its middle, along each of its points there's light at the tip, and none halfway between two at 0.6 of the way
  const S = Altar.SIZE.star;
  const lit = (r, deg) => {
    const x = Math.round(Math.sin((deg * Math.PI) / 180) * r);
    const z = Math.round(-Math.cos((deg * Math.PI) / 180) * r);
    return [-1, 0, 1].some((dx) => [-1, 0, 1].some((dz) => at(x + dx, -1, z + dz) === Altar.CRYSTAL));
  };
  const tips = [0, 72, 144, 216, 288];
  check(tips.every((d) => lit(S - 2, d)) && tips.every((d) => !lit(S * 0.72, d + 36)) && Array.from({ length: 72 }, (_, k) => lit(S, k * 5)).every(Boolean), "a star of five points burns in its middle, in a ring");
}
{
  let gaps = 0;
  let round = 0;
  const { floor, wall, gate, door, high } = Altar.SIZE;
  for (let k = -wall; k <= wall; k++) for (const [x, z] of [[k, floor + 2], [k, -floor - 2], [floor + 2, k], [-floor - 2, k]]) {
    round++;
    const open = Math.min(Math.abs(x), Math.abs(z)) <= gate;
    for (let y = open ? door : 0; y < high; y++) if (at(x, y, z) === AIR) gaps++;
  }
  check(!gaps, `walls all round it, ${high} blocks high (${round} places looked at, ${gaps} gaps)`);
  const flames = (x0, z0, x1, z1, y) => {
    let c = 0;
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (at(x, y, z) === Altar.FIRE) c++;
    return c;
  };
  check(flames(-wall, -wall, wall, wall, high) > 800, `green fire burns all along the top of them (${flames(-wall, -wall, wall, wall, high)})`);
  let whole = 0;
  for (const q of Altar.PILLARS) if (Array.from({ length: Altar.SIZE.tall }, (_, y) => at(q.x, y, q.z)).every((id) => id === Altar.BRICK || id === Altar.CRYSTAL) && at(q.x, Altar.SIZE.tall, q.z) === Altar.FIRE) whole++;
  check(whole === 16 && Altar.PILLARS.length === 16, `and on sixteen pillars, ${Altar.SIZE.tall} high`);
  // (his star, over each gate, on the inside)
  const star = [[0, -1], [0, 1], [1, 0], [-1, 0]].map(([dx, dz]) => {
    let c = 0;
    for (let u = -9; u <= 9; u++) for (let y = 15; y <= 33; y++) if (at(dx ? dx * (floor + 1) : u, y, dz ? dz * (floor + 1) : u) === Altar.CRYSTAL) c++;
    return c;
  });
  check(star.every((c) => c > 80), `his star shines over each of the gates (${star.join(", ")} lights)`);
}
{
  const open = [[60, 0], [-60, 0], [0, 60], [0, -60]].map(([x, z]) => at(x, 2, z) === AIR);
  check(open[0] && open[1] && open[2], "a gate leads in from each side");
  check(!open[3] && at(0, 7, -60) !== AIR, "but where water would run in, it's shut");
  let wet = 0;
  for (let x = -58; x <= 58; x += 2) for (let z = -58; z <= 58; z += 2) for (let y = 0; y < 6; y++) if (/water/.test(at(x, y, z))) wet++;
  check(!wet, "there's no water in it, for all the lake beside it");
  const lead = (dx, dz) => {
    let y = 0;
    for (let k = 57; k < 72; k++) {
      const here = (h) => at(dx * k, h, dz * k);
      const free = (h) => here(h) === AIR;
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
  const free = (q) => {
    const l = q.location;
    return [0, 1].every((h) => at(Math.floor(l.x) - HOME.x, Math.floor(l.y) - HOME.y + h, Math.floor(l.z) - HOME.z) === AIR);
  };
  check(free(waller) && !waller.dead && free(pillared) && !pillared.dead, `whoever stood where a wall or a pillar came up isn't in it (${Altar.fromMiddle(a, waller.location).toFixed(1)} and ${Altar.fromMiddle(a, pillared.location).toFixed(1)} from the middle)`);
}
if (process.env.ZT_DUMP) {
  const out = [];
  for (let x = -76; x <= 76; x++) for (let z = -76; z <= 76; z++) for (let y = -16; y < 70; y++) {
    const id = at(x, y, z);
    if (id !== AIR) out.push(`${x} ${y} ${z} ${id}`);
  }
  writeFileSync(process.env.ZT_DUMP, out.join("\n"));
}
{
  const areas = log.commands.filter((c) => /tickingarea add/.test(c));
  const [x0, , z0, x1, , z1] = (/add ([-\d ]+) \w+$/.exec(areas[0] ?? "")?.[1] ?? "").split(" ").map(Number);
  const most = (lo, hi) => Math.max(...Array.from({ length: 16 }, (_, k) => Math.floor((hi + k) / 16) - Math.floor((lo + k) / 16) + 1));
  check(areas.length > 0 && x1 - x0 >= 2 * Altar.SIZE.wall && most(x0, x1) * most(z0, z1) <= 100, `it's kept loaded while it's needed (${most(x0, x1)} by ${most(z0, z1)} chunks)`);
  check(/^\w+$/.test(Altar.states().areas.name({ x: -12, z: -7 })), "under a name that commands understand");
}
if (warnings.length) console.log("warnings:\n  " + [...new Set(warnings)].join("\n  "));
check(!warnings.length, "no warnings");
console.log(failures ? `${failures} FAILED` : "ALL TESTS PASSED");
process.exit(failures ? 1 : 0);
