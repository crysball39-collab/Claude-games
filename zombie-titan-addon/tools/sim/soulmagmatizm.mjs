// Soul Magmatizm: the Soul Lava Totem and where it works, how he comes, what he does harder than the other,
// and the four things only he does: whom they hit, and how they're got away from; a fight; his end and what
// he leaves; and the Soul of Soul Fire in a player's hands.
//   node tools/sim/run.mjs soulmagmatizm          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GameMode, ItemStack, Player, blockId, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";
import { shown } from "./screen.mjs";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
// a lava ocean, with a shore to its east that ends at a wall; ashore a lake of soul lava, and a pool of it; a ceiling over it all
const SHORE = 40;
const WALL = 86;
const LAKE = { x: 66, z: -60, r: 8 };
const POOL = { x: 62, z: 40, r: 4 };
const inside = (o, x, z) => Math.hypot(x + 0.5 - o.x, z + 0.5 - o.z) < o.r;
sim.terrain = (dimId, x, y, z) => {
  if (dimId !== "minecraft:nether") return y < 64 ? "minecraft:stone" : "minecraft:air";
  if (y < 1 || y > 120) return "minecraft:bedrock";
  if (y > 84 || (x >= WALL && y > 31)) return "minecraft:netherrack";
  if (y > 31) return "minecraft:air";
  if (x < SHORE) return y < 8 ? "minecraft:netherrack" : "minecraft:lava";
  if ((inside(LAKE, x, z) || inside(POOL, x, z)) && y > 28) return "zt:soul_lava";
  return "minecraft:netherrack";
};
await import("./scripts/main.js");
const Magma = await import("./scripts/magmatizm.js");
const Mine = await import("./scripts/soul_magmatizm.js");
const Shape = await import("./scripts/soul_magmatizm_shape.js");
const Totem = await import("./scripts/lava_totem.js");
const Soul = await import("./scripts/soul_of_soul_fire.js");
const Fires = await import("./scripts/fires.js");
const Serpent = await import("./scripts/lava_serpent.js");
const U = await import("./scripts/util.js");
const { CFG } = Mine;
const nether = world.getDimension("nether");
const over = world.getDimension("overworld");
const warded = (/** @type {any} */ e) => e.matches({ families: ["warded"] });
/** What everyone sees him do, by either way it's told. */
const doing = (/** @type {any} */ e) => shown(e, "soul_magmatizm", (m) => m.act, "magmatizm");
/** Which of his five shards aren't seen about him. */
const gone = (/** @type {any} */ e) => shown(e, "soul_magmatizm", (m) => m.hidden.filter((q) => /^shard\d$/.test(q)).join(" "), "magmatizm");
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
Serpent.CFG.spawn.chance = 0;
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
const still = { x: SHORE + 6.5, y: 32, z: 0.5 };
const p = tender(new Player(nether, { ...still }));
nether.entities.push(p);
// (up and down as well: the simulator's players only look round)
p.getViewDirection = () => {
  const f = U.forward(p.rotation.y);
  const down = p.rotation.x * U.DEG;
  return { x: f.x * Math.cos(down), y: -Math.sin(down), z: f.z * Math.cos(down) };
};
/** The player looks at a place. */
const look = (to) => {
  const h = p.getHeadLocation();
  p.rotation = { x: -Math.asin(U.norm(U.sub(to, h)).y) / U.DEG, y: U.yawTo(h, to) };
};
sim.items = true;
const hand = p.components["minecraft:equippable"].slots;
const bag = p.components["minecraft:inventory"].container;
const hold = (it) => {
  hand.Mainhand = it;
  bag.setItem(0, it);
};
const use = () => world.afterEvents.itemUse.fire({ source: p, itemStack: hand.Mainhand });
const all = (type, dim = nether) => dim.entities.filter((o) => o.valid && o.typeId === type);
const things = (id) => all("minecraft:item").filter((o) => o.getComponent("minecraft:item").itemStack.typeId === id);
/** @type {{ tick: number, damage: number, cause: string }[]} */
const hurts = [];
world.afterEvents.entityHurt.subscribe(({ hurtEntity, damage, damageSource }) => {
  if (hurtEntity === p) hurts.push({ tick: system.currentTick, damage, cause: damageSource.cause });
});
/** (What the fire takes is counted apart.) */
const blows = () => hurts.filter((h) => h.cause === "entityAttack");
const thrown = [];
const knock = p.applyKnockback.bind(p);
p.applyKnockback = (h, v) => {
  thrown.push(v);
  return knock(h, v);
};
const heal = () => {
  const hp = p.components["minecraft:health"];
  if (hp.currentValue < 20) hp.resetToMaxValue();
  p.dead = false;
  p.onFire = 0;
};
const said = (n, what) => log.messages.slice(n).some((m) => what.test(m.replace(/§./g, "").replace(/\n/g, " ")));
const NOW = () => system.currentTick;

// ---------------------------------------------------------------- the totem
console.log("the Soul Lava Totem");
for (const name of ["soul_lava_totem", "soul_lava_totem_under", "soul_lava_totem_over"]) {
  const r = pack(`ZombieTitan_BP/recipes/${name}.json`)["minecraft:recipe_shaped"];
  const n = {};
  for (const c of r.pattern.join("")) n[r.key[c].item] = (n[r.key[c].item] ?? 0) + 1;
  check(n["zt:lava_totem"] === 1 && n["zt:soul_lava_bucket"] === 1 && r.result[0].item === Totem.SOUL_TOTEM && r.result[1].item === "minecraft:bucket",
    `a Lava Totem and a Bucket of Soul Lava make it, and the bucket's left (${r.pattern.join(" / ")})`);
}
{
  over.entities.push(p);
  nether.entities.splice(nether.entities.indexOf(p), 1);
  p.dimension = over;
  p.location = { x: 0.5, y: 64, z: 0.5 };
  hold(new ItemStack(Totem.SOUL_TOTEM, 1));
  const n = log.messages.length;
  runTicks(12);
  use();
  runTicks(2);
  check(hand.Mainhand?.typeId === Totem.SOUL_TOTEM && !all("minecraft:item", over).length && said(n, /Soul Lava Totem.*soul lava/), "in the Overworld it stays in the hand, and says where it belongs");
  nether.entities.push(p);
  over.entities.splice(over.entities.indexOf(p), 1);
  p.dimension = nether;
}
/** Throws it from a place, the way that's said, and waits for what comes of it. */
function toss(from, yaw, pitch, till) {
  p.location = { ...from };
  p.rotation = { x: pitch, y: yaw };
  hold(new ItemStack(Totem.SOUL_TOTEM, 1));
  const n = log.messages.length;
  runTicks(20);
  use();
  bag.setItem(0, undefined);
  runTicks(80, () => till(n));
  return n;
}
{
  const n = toss({ x: POOL.x - 5.5, y: 32, z: POOL.z + 0.5 }, -90, 10, (k) => said(k, /too small/));
  check(said(n, /too small/) && Totem.states().waking.length === 0 && things(Totem.SOUL_TOTEM).length === 1, "a pool of soul lava's too small: it comes back, and says so");
  for (const o of things(Totem.SOUL_TOTEM)) o.remove();
  // the lake
  toss({ x: LAKE.x - LAKE.r - 2.5, y: 32, z: LAKE.z + 0.5 }, -90, 0, () => Totem.states().waking.length > 0);
  const w = Totem.states().waking[0];
  check(w && inside(LAKE, Math.floor(w.at.x), Math.floor(w.at.z)) && w.at.y === 32, `a lake of it will do: he's to come up in it (${w?.at.x}, ${w?.at.z})`);
  Totem.states().waking.length = 0;
  // from its very edge
  toss({ x: LAKE.x - LAKE.r + 0.9, y: 32, z: LAKE.z + 0.5 }, -90, 80, () => Totem.states().waking.length > 0);
  check(Totem.states().waking.length === 1, "from anywhere in it");
  Totem.states().waking.length = 0;
}
let e;
{
  toss({ x: SHORE + 2.5, y: 32, z: 0.5 }, 90, 0, () => Totem.states().waking.length > 0);
  const w = Totem.states().waking[0];
  check(w && w.at.x < SHORE - 3 && !things(Totem.SOUL_TOTEM).length, "and so will a lava ocean");
  const n = log.messages.length;
  const a0 = log.particleAt.length;
  runTicks(200, () => all(Mine.TYPE).length > 0);
  check(log.particleAt.slice(a0).some((o) => o.id === "zt:nether_rubble") && log.particleAt.slice(a0).some((o) => o.id === "zt:soul_lava_surge"), "the Nether shakes, and the lava boils blue");
  e = all(Mine.TYPE)[0];
  runTicks(1);
  check(doing(e) === "rise" && warded(e) && e.getComponent("minecraft:health").currentValue === 1500, "then he's there, rising, and nothing hurts him: 1500 health");
  const s = Magma.states().get(e.id);
  runTicks(300, () => s.act !== "rise");
  check(said(n, /\[title\].*Soul Magmatizm/) && !warded(e) && doing(e) === "float" && e.location.y > 33.4 && e.location.y < 34, `he roars and says who he is (his point at ${e.location.y.toFixed(1)}, the lava at 32)`);
  const plain = pack("ZombieTitan_BP/entities/magmatizm.json")["minecraft:entity"].components;
  const his = pack("ZombieTitan_BP/entities/soul_magmatizm.json")["minecraft:entity"].components;
  check(his["minecraft:health"].max === 2 * plain["minecraft:health"].max && his["minecraft:boss"].name === "Soul Magmatizm", "twice Magmatizm's");
}
const s = Magma.states().get(e.id);
const hpOf = () => e.getComponent("minecraft:health");
{
  hold(new ItemStack(Totem.TOTEM, 1));
  p.location = { x: SHORE + 2.5, y: 32, z: 0.5 };
  p.rotation = { x: 0, y: 90 };
  const n = log.messages.length;
  s.rest = 9999;
  runTicks(20);
  use();
  bag.setItem(0, undefined);
  runTicks(80, () => said(n, /awake already/));
  check(said(n, /Soul Magmatizm is awake already/) && things(Totem.TOTEM).length === 1, "nor can a Lava Totem call the other while he's about");
  for (const o of things(Totem.TOTEM)) o.remove();
}

// ---------------------------------------------------------------- his attacks, one by one
const ANIM = { bullets: 1, impale: 2, beam: 3, summon: 4, geysers: Mine.ANIM.GEYSERS, wheel: Mine.ANIM.WHEEL, rain: Mine.ANIM.RAIN, gaze: Mine.ANIM.GAZE };
let post = { x: 0, y: 0, z: 0 };
/** Has him do one thing from where he was put, while the player does as told. */
function act(name, move, each) {
  runTicks(130, () => {
    s.rest = 9999;
    heal();
    return !Fires.fires().size && !s.own.rain?.length && !s.own.marks?.length;
  });
  Fires.fires().clear();
  e.location = { ...post };
  s.vel = { x: 0, y: 0, z: 0 };
  s.spot = { ...post };
  s.moveAt = NOW() + 9999;
  move?.(0);
  s.yaw = U.yawTo(post, p.location);
  s.pitch = 0;
  s.foe = p;
  s.sees = true;
  s.act = name;
  s.t = 0;
  s.salvo = new Map();
  s.props["zt:anim"] = ANIM[name];
  U.signal(e, "zt:anim", "zt:act", ANIM[name]);
  hurts.length = 0;
  thrown.length = 0;
  const from = NOW();
  const out = { damage: 0, hits: 0, ticks: 0, seen: new Set(), looks: new Set() };
  const step = () => {
    heal();
    move?.(NOW() - from);
    for (const o of nether.entities) if (o.typeId.startsWith("zt:") && o.valid) out.seen.add(o.typeId + "|" + o.id);
  };
  runTicks(500, () => {
    step();
    if (s.act === name && s.t > 1) out.looks.add(doing(e));
    each?.(out);
    return s.act !== name;
  });
  out.ticks = NOW() - from;
  // (what's in the air still lands; and he does nothing else)
  runTicks(70, () => {
    s.rest = 9999;
    step();
    each?.(out);
  });
  for (const h of blows()) out.damage += h.damage;
  out.hits = blows().length;
  out.count = (type) => [...out.seen].filter((k) => k.startsWith(type + "|")).length;
  s.rest = 9999;
  return out;
}
/** Puts him somewhere, facing the player, at rest. */
function at(x, y, z) {
  post = { x, y, z };
  e.location = { x, y, z };
  s.vel = { x: 0, y: 0, z: 0 };
  s.spot = { x, y, z };
  s.moveAt = NOW() + 9999;
  s.rest = 9999;
  s.yaw = U.yawTo(e.location, p.location);
  runTicks(30, () => {
    s.moveAt = NOW() + 9999;
  });
}
/** Runs up and down the shore, as fast as people run. */
const run = (t) => {
  const k = (t * 0.28) % 48;
  p.location = { x: SHORE + 6.5, y: 32, z: -12 + (k < 24 ? k : 48 - k) };
};
const faced = (r, name) => check([...r.looks].join() === name, `(and is seen to: ${[...r.looks].join(", ")})`);
console.log("what the other does, harder");
{
  p.location = { ...still };
  at(SHORE - 7, 33.6, 0.5);
  let r = act("bullets");
  trace(JSON.stringify(hurts));
  // (what the fire's just taken comes off the next blow, as it does in the game)
  check(r.count("zt:soul_laser_bullet") === 9 && r.damage <= 9 * CFG.laser.damage && r.damage >= 9 * CFG.laser.damage - 4 * CFG.fire && CFG.laser.damage > Magma.CFG.laser.damage, `nine blue bolts, ${CFG.laser.damage} damage each (his ${Magma.CFG.laser.damage}): ${r.damage}`);
  check(hurts.some((h) => h.cause === "magic" && h.damage === CFG.fire), "and who's hit burns with soul fire");
  faced(r, "bullets");
  let bare = "";
  r = act("impale", undefined, () => {
    if (gone(e).length > bare.length) bare = gone(e);
  });
  trace(JSON.stringify(blows()));
  check(r.count(Mine.SHARD) === 5 && bare === "shard0 shard1 shard2 shard3 shard4" && r.hits >= 2 && r.damage >= 2 * CFG.shard.damage, `his five shards, ${CFG.shard.damage} each (his ${Magma.CFG.shard.damage}): ${r.damage} for somebody who only stands there`);
  check(!s.shards.length && gone(e) === "", "and all of them home again");
  r = act("beam");
  check(r.count(Mine.RAY) === 1 && !all(Mine.RAY).length && r.damage >= 20, `the beam (${r.damage})`);
  p.location = { x: SHORE + 14.5, y: 32, z: 0.5 };
  at(SHORE + 1, 33.6, 0.5);
  act("summon");
  const m = all(Mine.MINI);
  check(m.length === CFG.minis.many && m.every((o) => o.getComponent("minecraft:health").currentValue === 28), `${m.length} Soul Mini Shards, 28 health`);
  // one of them hits somebody
  Fires.fires().clear();
  p.applyDamage(7, { cause: "entityAttack", damagingEntity: m[0] });
  check(Fires.fires().has(p.id), "whom they hit burns too");
  Fires.fires().clear();
  m[0].applyDamage(5, { cause: "entityAttack", damagingEntity: e });
  check(m[0].damageTaken === 0, "(not each other)");
  for (const o of m) o.remove();
}
console.log("Soul Geysers");
{
  p.location = { ...still };
  at(SHORE - 7, 33.6, 0.5);
  const a0 = log.particleAt.length;
  /** @type {{ at: any, seen: number, up: number }[]} */
  const marks = [];
  const track = () => {
    for (const m of s.own.marks ?? []) {
      let o = marks.find((q) => q.at === m.at);
      if (!o) marks.push(o = { at: m.at, seen: NOW(), up: 0 });
      if (m.e && !o.up) o.up = NOW();
    }
  };
  let r = act("geysers", undefined, track);
  trace(r.ticks, marks.length, JSON.stringify(hurts), JSON.stringify(thrown));
  faced(r, "geysers");
  const circles = log.particleAt.slice(a0).filter((o) => o.id === "zt:soul_magma_circle");
  check(marks.length >= 9 && circles.length === marks.length && marks.every((m) => m.up - m.seen >= Shape.GEYSERS.wait - 1), `${marks.length} circles in three lots, and each a second before the geyser`);
  check(r.count(Mine.GEYSER) === marks.length && !all(Mine.GEYSER).length, "a column out of every one, and gone again");
  check(r.hits === 3 && r.damage >= 3 * CFG.geyser.damage - 2 * CFG.fire && thrown.some((v) => v > 0.8), `one under somebody who only stands there each time (${r.damage}), and they're thrown up`);
  check(hurts.some((h) => h.cause === "magic"), "burning with soul fire");
  // walking about, a quarter of a second behind with what they see, by whichever way keeps clear of the circles
  let hit = 0;
  for (let k = 0; k < 4; k++) {
    let yaw = 0;
    let heading = 0;
    hit += act("geysers", (t) => {
      if (!t) return;
      const near = (s.own.marks ?? []).filter((m) => m.t >= 5).map((m) => m.at);
      let best = -99;
      for (let turn = 0; turn < 360; turn += 30) {
        let room = 9;
        for (let n = 2; n <= 24; n += 2) {
          const to = U.offsetFrom(p.location, yaw + turn, n * 0.21);
          if (to.x < SHORE + 1) room = -9;
          for (const c of near) room = Math.min(room, U.dist2D(to, c) - CFG.geyser.wide - 0.4);
        }
        const good = Math.min(room, 0.6) - Math.min(turn, 360 - turn) / 900;
        if (good > best) [best, heading] = [good, yaw + turn];
        if (!near.length) break;
      }
      yaw = heading;
      const to = U.offsetFrom(p.location, yaw, 0.21);
      // (he aims by how they move)
      p.velocity = { x: to.x - p.location.x, y: 0, z: to.z - p.location.z };
      p.location = { x: to.x, y: 32, z: to.z };
    }).hits;
    p.location = { ...still };
  }
  p.velocity = { x: 0, y: 0, z: 0 };
  check(hit <= 2, `whoever watches the circles walks out of them (hit ${hit} times of 12)`);
  // up on something high
  p.location = { x: still.x, y: 44, z: 0.5 };
  for (let y = 32; y < 44; y++) setBlock(nether, SHORE + 6, y, 0, "minecraft:netherrack");
  p.location = { ...still, z: 3.5, y: 46 };
  marks.length = 0;
  r = act("geysers", undefined, track);
  check(r.damage === 0, "they don't reach somebody far over them");
  for (let y = 32; y < 44; y++) setBlock(nether, SHORE + 6, y, 0, "minecraft:air");
  // out at sea
  p.location = { x: -60.5, y: 33, z: 0.5 };
  at(-70, 33.6, 0.5);
  marks.length = 0;
  r = act("geysers", undefined, track);
  check(marks.length >= 3 && marks.every((m) => m.at.y === 32) && r.hits >= 2, "over the ocean they come out of the lava");
}
console.log("Wheel of Shards");
{
  p.location = { ...still };
  at(SHORE - 3, 33.6, 0.5);
  let far = 0;
  let near = 99;
  let low = 99;
  let bare = "";
  let jump = 0;
  const last = new Map();
  const track = () => {
    if (gone(e).length > bare.length) bare = gone(e);
    for (const f of s.shards) {
      if (f.stage !== "wheel") continue;
      const mid = Magma.eye(s);
      const d = U.dist2D(f.pos, mid);
      far = Math.max(far, d);
      near = Math.min(near, d);
      low = Math.min(low, f.pos.y);
      if (last.has(f.i)) jump = Math.max(jump, U.len(U.sub(f.pos, last.get(f.i))));
      last.set(f.i, { ...f.pos });
    }
  };
  let r = act("wheel", undefined, track);
  trace(r.ticks, far.toFixed(1), near.toFixed(1), low.toFixed(1), jump.toFixed(2), JSON.stringify(blows()));
  faced(r, "wheel");
  check(r.count(Mine.SHARD) === 5 && bare === "shard0 shard1 shard2 shard3 shard4" && far > CFG.wheel.far - 0.6 && far <= CFG.wheel.far + 0.5, `all five leave him and go round him, up to ${far.toFixed(0)} blocks off`);
  check(jump < 1.6, `without a jump (at most ${jump.toFixed(2)} blocks a tick)`);
  check(low < p.location.y + 1.4, "as high as somebody's chest");
  const gaps = blows().slice(1).map((h, i) => h.tick - blows()[i].tick);
  check(r.hits >= 1 && r.damage >= CFG.wheel.damage && gaps.every((g) => g >= CFG.wheel.again || g > 12), `hitting whoever stands in the way (${r.hits} times)`);
  check(!s.shards.length && gone(e) === "" && r.ticks < 260, `and they're home again after ${(r.ticks / 20).toFixed(0)} seconds`);
  // in under him
  let hit = act("wheel", (t) => {
    p.location = { x: t < 24 ? still.x : post.x + 1.5, y: 32, z: 0.5 };
  }).hits;
  hit += act("wheel", (t) => {
    p.location = { x: t < 24 ? still.x : post.x + 1.5, y: 32, z: 0.5 };
  }).hits;
  check(hit <= 1, `under him one's safe (hit ${hit} times in two)`);
  // behind a wall
  p.location = { ...still };
  for (let z = -8; z <= 8; z++) for (let y = 32; y <= 44; y++) setBlock(nether, SHORE + 3, y, z, "minecraft:netherrack");
  check(act("wheel").damage === 0, "and behind something solid");
  for (let z = -8; z <= 8; z++) for (let y = 32; y <= 44; y++) setBlock(nether, SHORE + 3, y, z, "minecraft:air");
}
console.log("Soul Rain");
{
  p.location = { ...still };
  at(SHORE - 7, 33.6, 0.5);
  const falls = new Map();
  let shook = 0;
  let most = 0;
  let high = 0;
  const a0 = log.particleAt.length;
  const track = () => {
    most = Math.max(most, s.own.rain?.length ?? 0);
    for (const q of s.own.rain ?? []) {
      if (!falls.has(q.e.id)) falls.set(q.e.id, { from: NOW(), landed: 0, at: q.at });
      const f = falls.get(q.e.id);
      high = Math.max(high, q.from - q.at.y);
      if (q.t >= CFG.rain.falls && !f.landed) f.landed = NOW();
      if (q.e.valid && q.e.getProperty("zt:shake")) shook++;
    }
  };
  let r = act("rain", undefined, track);
  trace(r.ticks, falls.size, most, high.toFixed(1), JSON.stringify(blows()));
  faced(r, "rain");
  check(falls.size >= CFG.rain.many[0] - 2 && r.count(Mine.SHARD) === falls.size, `${falls.size} splinters of his crown come down`);
  check([...falls.values()].every((f) => f.landed - f.from >= CFG.rain.falls - 1) && log.particleAt.slice(a0).filter((o) => o.id === "zt:soul_magma_circle").length === falls.size, "each with its circle to be seen most of a second before");
  check(high === CFG.rain.high && shook > 20, `out of the dark, ${high} blocks up; they stick, and shake`);
  check(r.hits >= 3 && !all(Mine.SHARD).length && !s.own.rain.length, `hurting somebody who only stands there (${r.hits} times, ${r.damage}), and not one's left`);
  let hit = 0;
  let there = 0;
  for (let k = 0; k < 3; k++) hit += act("rain", run).hits;
  check(hit < 3 * r.hits * 0.9, `running helps (${hit} times in three, where standing still's about ${3 * r.hits})`);
  // hitting one that's stuck
  p.location = { ...still };
  const hp0 = hpOf().currentValue;
  act("rain", undefined, () => {
    const q = (s.own.rain ?? []).find((o) => o.t > CFG.rain.falls + 2 && o.t < CFG.rain.falls + 6);
    if (!q || there++) return;
    world.afterEvents.entityHitEntity.fire({ damagingEntity: p, hitEntity: q.e });
    check(!q.e.valid && !s.own.rain.includes(q), "a blow to one that's stuck breaks it");
  });
  check(there && hp0 - hpOf().currentValue === CFG.shard.reel, `and he feels it (${hp0 - hpOf().currentValue})`);
  // under a low ceiling
  for (let x = SHORE - 5; x < SHORE + 18; x++) for (let z = -12; z <= 12; z++) setBlock(nether, x, 42, z, "minecraft:netherrack");
  falls.clear();
  high = 0;
  act("rain", undefined, track);
  check(high <= 9, `under a ceiling they come from right below it (${high.toFixed(1)} blocks up)`);
  for (let x = SHORE - 5; x < SHORE + 18; x++) for (let z = -12; z <= 12; z++) setBlock(nether, x, 42, z, "minecraft:air");
}
console.log("Soul Gaze");
{
  p.location = { ...still };
  at(SHORE - 7, 33.6, 0.5);
  hpOf().setCurrentValue(1000);
  let n = log.messages.length;
  let blind = 0;
  let r = act("gaze", () => look(Magma.eye(s)), () => {
    if (p.getEffect("blindness")) blind++;
  });
  trace(r.ticks, JSON.stringify(hurts), blind);
  faced(r, "gaze");
  check(said(n, /\[title\] Look away!/), "it's told to look away");
  check(r.hits === 1 && r.damage === CFG.gaze.damage && blind >= CFG.gaze.blind - 2, `who looks him in the eye is hurt (${r.damage}), and sees nothing for ${(blind / 20).toFixed(0)} seconds`);
  check(hpOf().currentValue === 1000 + CFG.gaze.heals, `and he's the stronger for it (${hpOf().currentValue - 1000})`);
  check(hurts[0].tick > 0 && hurts.some((h) => h.cause === "magic"), "burning with soul fire");
  runTicks(80);
  n = log.messages.length;
  blind = 0;
  r = act("gaze", () => look({ x: p.location.x + 10, y: 34, z: p.location.z }), () => {
    if (p.getEffect("blindness")) blind++;
  });
  check(r.damage === 0 && !blind && hpOf().currentValue === 1000 + CFG.gaze.heals && said(n, /didn't meet his eye/), "who looks away isn't");
  // behind a wall
  for (let z = -8; z <= 8; z++) for (let y = 32; y <= 44; y++) setBlock(nether, SHORE + 3, y, z, "minecraft:netherrack");
  check(act("gaze", () => look(Magma.eye(s))).damage === 0, "nor who's behind something solid");
  for (let z = -8; z <= 8; z++) for (let y = 32; y <= 44; y++) setBlock(nether, SHORE + 3, y, z, "minecraft:air");
  p.gameMode = GameMode.Creative;
  check(act("gaze", () => look(Magma.eye(s))).damage === 0, "nor anybody in Creative");
  p.gameMode = GameMode.Survival;
  hpOf().resetToMaxValue();
}

// ---------------------------------------------------------------- a fight
console.log("a fight");
function fight(ticks, move) {
  const out = { seen: {}, acts: {}, rests: [], damage: 0, fastest: 0, buried: 0, low: 99 };
  s.rest = 10;
  s.moveAt = 0;
  let was = s.act;
  let ended = 0;
  let from = { ...e.location };
  hurts.length = 0;
  const t0 = NOW();
  runTicks(ticks, () => {
    heal();
    move?.(NOW() - t0);
    if (!e.valid) return true;
    if (s.act !== was) {
      if (s.act) {
        out.acts[s.act] = (out.acts[s.act] ?? 0) + 1;
        if (!(out.seen[s.act] ??= []).includes(doing(e))) out.seen[s.act].push(doing(e));
        if (ended) out.rests.push(NOW() - ended);
      } else ended = NOW();
      was = s.act;
    }
    const l = e.location;
    out.fastest = Math.max(out.fastest, U.len(U.sub(l, from)));
    from = { ...l };
    out.low = Math.min(out.low, l.y);
    if (blockId(nether, Math.floor(l.x), Math.floor(l.y + 3), Math.floor(l.z)) !== "minecraft:air") out.buried++;
    return undefined;
  });
  for (const h of hurts) out.damage += h.damage;
  return out;
}
{
  p.location = { ...still };
  at(SHORE - 9, 33.6, 0.5);
  s.roared = false;
  const hale = fight(5000, run);
  trace(JSON.stringify(hale.acts), hale.damage, hale.fastest.toFixed(2));
  const names = ["bullets", "impale", "beam", "summon", "geysers", "wheel", "rain", "gaze"];
  check(names.every((k) => hale.acts[k] >= 1), `he does all eight of what he does (${Object.entries(hale.acts).map(([k, v]) => `${k} ${v}`).join(", ")}, in four minutes)`);
  check(Object.keys(hale.acts).every((a) => hale.seen[a].join() === a), "and each time he's seen to, by his property alone and by his variant alone");
  check(hale.low >= 32.4 && hale.buried === 0 && hale.fastest <= 0.5, `he floats, over the lava and over the ground, smoothly (at most ${hale.fastest.toFixed(2)} blocks a tick)`);
  check(!all(Mine.GEYSER).length || s.own.marks.length > 0, "nothing's left standing about");
  for (const o of all(Mine.MINI)) o.remove();
  const n = log.messages.length;
  e.applyDamage(hpOf().currentValue - 740, { cause: "entityAttack", damagingEntity: p });
  const r = fight(1200, run);
  check(r.acts.roar === 1 && r.seen.roar.join() === "roar" && said(n, /Soul Magmatizm's cracks burn/), "half his health gone, he roars");
}
{
  // the world's loaded again, in the middle of his rain
  s.rest = 9999;
  runTicks(240, () => !s.act);
  p.location = { ...still };
  at(SHORE - 7, 33.6, 0.5);
  s.foe = p;
  s.act = "rain";
  s.t = 0;
  runTicks(60);
  const some = all(Mine.SHARD).length;
  Magma.states().clear();
  runTicks(45);
  check(some > 2 && Magma.states().has(e.id) && !all(Mine.SHARD).length, "loaded again with the world he goes on, and what he'd lost is cleared away");
}

// ---------------------------------------------------------------- his end
console.log("his end");
{
  const q = Magma.states().get(e.id);
  p.location = { ...still };
  e.location = { x: SHORE - 8, y: 33.6, z: 0.5 };
  q.home = { ...e.location };
  q.foe = p;
  q.sees = true;
  q.rest = 9999;
  runTicks(300, () => !q.act);
  q.act = "geysers";
  q.t = 0;
  runTicks(40);
  for (const o of all("minecraft:item")) o.remove();
  const xp = p.xp;
  const n = log.messages.length;
  const up = all(Mine.GEYSER).length;
  e.applyDamage(4000, { cause: "entityAttack", damagingEntity: p });
  runTicks(1);
  check(up > 0 && !all(Mine.GEYSER).length && !all(Mine.SHARD).length && all("zt:soul_magmatizm_corpse").length === 1 && !all(Mine.TYPE).length, "killed in the middle of it, what was his goes with him");
  runTicks(200, () => !all("zt:soul_magmatizm_corpse").length);
  const d = Object.fromEntries(all("minecraft:item").map((o) => [o.getComponent("minecraft:item").itemStack.typeId, o.getComponent("minecraft:item").itemStack.amount]));
  trace(JSON.stringify(d));
  check(d[Mine.PRIZE] === 1, "he leaves the Soul of Soul Fire");
  check(d["zt:osmatron_trial_key"] === 1 && d["minecraft:netherite_ingot"] >= 2 && d["zt:magma_goop"] >= 6 && d["zt:blackstone_patch"] >= 3 && d["zt:soul_magma"] >= 8, "an Osmatron Trial Key, netherite, Magma Goop, Blackstone Patches and Soul Magma");
  check(p.xp - xp >= 1400 && said(n, /Soul Magmatizm goes to pieces.*Steve/), "with much experience, and everybody's told");
  check(!Magma.states().size && !all(Mine.MINI).length, "nothing of his is left about");
}
{
  const g = nether.spawnEntity(Mine.TYPE, { x: SHORE + 14, y: 32, z: -30 });
  runTicks(3);
  check(doing(g) === "rise" && warded(g), "a spawn egg calls him up wherever it's used");
  runTicks(140);
  g.remove();
  runTicks(2);
  check(!Magma.states().size, "taken away, he's forgotten");
}

// ---------------------------------------------------------------- the Soul of Soul Fire
console.log("the Soul of Soul Fire");
{
  for (const o of nether.entities) if (o !== p && o.valid) o.remove();
  Fires.fires().clear();
  runTicks(2);
  const X = SHORE + 12.5;
  p.location = { x: X, y: 32, z: 0.5 };
  p.rotation = { x: 0, y: -90 };
  p.isSneaking = false;
  p.effects = [];
  /** Those who stay where they're put, and never die of it. @type {{ o: any, to: any }[]} */
  const there = [];
  const put = (type, dx, dz, tame = false) => {
    const o = tender(nether.spawnEntity(type, { x: X + dx, y: 32, z: 0.5 + dz }));
    o.damageTaken = 0;
    o.flung = 0;
    // (or a zombie's gone after the first blow)
    const health = o.getComponent("minecraft:health");
    health.max = health.value = 500;
    const raw = o.applyKnockback?.bind(o);
    o.applyKnockback = (h, v) => {
      o.flung = Math.max(o.flung, v);
      return raw?.(h, v);
    };
    there.push({ o, to: { x: X + dx, y: 32, z: 0.5 + dz }, tame });
    return o;
  };
  const keep = () => {
    heal();
    for (const { o, to } of there) {
      if (!o.valid) continue;
      o.getComponent("minecraft:health")?.resetToMaxValue();
      o.location = { ...to };
    }
  };
  const pass = (n, each) => runTicks(n, () => {
    keep();
    return each?.();
  });
  const clear = () => {
    for (const { o } of there.splice(0)) if (o.valid) o.remove();
    Fires.fires().clear();
  };
  /** One of its abilities, used at once. */
  const cast = (mode) => {
    const st = Soul.state(p);
    st.mode = mode;
    st.ready = Soul.MODES.map(() => 0);
    st.lastUse = -99;
    use();
  };
  let n = log.messages.length;
  hold(new ItemStack(Soul.ITEM, 1));
  pass(25);
  const lore = hand.Mainhand.getLore().map((l) => l.replace(/§./g, ""));
  trace(JSON.stringify(lore));
  check(said(n, /Soul of Soul Fire.*Soul Bullets/s) && Soul.MODES.every((m) => lore.some((l) => l.includes(m))), "taken in the hand, it says what it does, and it's all written on it");
  const seen = [];
  for (let k = 0; k < 6; k++) {
    p.isSneaking = true;
    pass(2);
    p.isSneaking = false;
    pass(2);
    seen.push(Soul.state(p).mode);
  }
  check(seen.join() === "1,2,3,4,5,0", `crouching goes through all six of what it does (${Soul.MODES.join(", ")})`);
  const moves = Object.keys(pack("ZombieTitan_RP/animations/soul_of_soul_fire.animation.json").animations).concat(Object.keys(pack("ZombieTitan_RP/animations/soul_of_fire.animation.json").animations));
  const a0 = log.animations.length;

  // the bolts
  let foe = put("zt:dread_knight", 10, 0);
  let friend = put("minecraft:villager_v2", 5, 0);
  const shots = new Set();
  look(U.centerOf(foe));
  cast(0);
  pass(60, () => {
    for (const o of all("zt:soul_laser_bullet")) shots.add(o.id);
  });
  const C = Soul.CFG;
  trace("bolts", foe.damageTaken);
  check(shots.size === 9 && foe.damageTaken >= 9 * C.boltDamage - 9 && friend.damageTaken === 0, `Soul Bullets: nine bolts, twice as hard as the Soul of Fire's (${foe.damageTaken}), and past a villager who's in the way`);
  check(Fires.fires().has(foe.id) && !Fires.fires().has(friend.id), "burning with soul fire");
  clear();
  // the beam
  foe = put("zt:dread_knight", 14, 0);
  friend = put("minecraft:villager_v2", 7, 0);
  let lit = 0;
  look(U.centerOf(foe));
  cast(1);
  pass(100, () => {
    lit += all(Mine.RAY).length;
  });
  trace("beam", foe.damageTaken, lit);
  check(lit >= C.beamTicks - 2 && lit <= C.beamTicks + 1 && !all(Mine.RAY).length && foe.damageTaken >= 7 * C.beamDamage - 8 && friend.damageTaken === 0, `Soul Beam: ${(lit / 20).toFixed(1)} seconds of it (${foe.damageTaken})`);
  clear();
  // geysers
  const some = [put("minecraft:zombie", 10, 0), put("minecraft:zombie", 16, 5), put("minecraft:skeleton", 12, -5)];
  const behind = put("minecraft:zombie", -8, 0);
  friend = put("minecraft:villager_v2", 10.6, 0.4);
  p.rotation = { x: 0, y: -90 };
  cast(2);
  let up = 0;
  pass(50, () => {
    up = Math.max(up, all(Mine.GEYSER).length);
  });
  trace("geysers", up, some.map((o) => o.damageTaken + "/" + o.flung));
  check(up === 3 && some.every((o) => o.damageTaken > C.geyser.damage && o.damageTaken < C.geyser.damage * 1.5 && o.flung > 0.8) && !all(Mine.GEYSER).length, "Soul Geysers: one under each of those before the player, and up they go");
  check(behind.damageTaken === 0 && friend.damageTaken === 0, "not whoever's behind them, nor the villager beside");
  clear();
  up = 0;
  cast(2);
  pass(60, () => {
    up = Math.max(up, all(Mine.GEYSER).length);
  });
  check(up >= 3, `with nobody there, a row of them (${up} at a time)`);
  // the wheel
  foe = put("zt:dread_knight", 2.6, 0);
  const far = put("minecraft:zombie", 0, 7.5);
  friend = put("minecraft:villager_v2", 0, -3);
  cast(3);
  let on = 0;
  let out = 0;
  pass(40, () => {
    if (all(Soul.SPLINTER).length === 5) on++;
    for (const o of all(Soul.SPLINTER)) out = Math.max(out, U.dist2D(o.location, p.location));
  });
  // (a sword in the hand meanwhile)
  hold(new ItemStack("minecraft:iron_sword", 1));
  bag.setItem(3, new ItemStack(Soul.ITEM, 1));
  pass(190, () => {
    if (all(Soul.SPLINTER).length === 5) on++;
    for (const o of all(Soul.SPLINTER)) out = Math.max(out, U.dist2D(o.location, p.location));
  });
  trace("wheel", on, out.toFixed(1), foe.damageTaken);
  check(on >= C.wheelTicks - 3 && on <= C.wheelTicks + 1 && !all(Soul.SPLINTER).length && out > 3.6 && out < 5.2, `Wheel of Shards: five of them round the player for ${(on / 20).toFixed(0)} seconds, up to ${out.toFixed(1)} blocks off, even with a sword in the hand`);
  check(foe.damageTaken >= 6 * C.wheelDamage && far.damageTaken === 0 && friend.damageTaken === 0, `cutting whoever comes near (${foe.damageTaken}), not the villager`);
  bag.setItem(3, undefined);
  hold(new ItemStack(Soul.ITEM, 1));
  pass(12);
  clear();
  // the rain
  foe = put("zt:dread_knight", 18, 3);
  const beside = put("minecraft:zombie", 20, 0);
  friend = put("minecraft:villager_v2", 18, 0.5);
  look({ x: X + 18, y: 32, z: 2 });
  cast(4);
  const fell = new Set();
  pass(130, () => {
    for (const o of all(Soul.SPLINTER)) fell.add(o.id);
  });
  trace("rain", fell.size, foe.damageTaken, beside.damageTaken);
  check(fell.size >= C.splinters - 3 && !all(Soul.SPLINTER).length, `Soul Rain: ${fell.size} splinters come down where the player looks, and none's left`);
  check(foe.damageTaken >= 3 * C.rain.damage && beside.damageTaken >= C.rain.damage && friend.damageTaken === 0, `on whoever's there (${foe.damageTaken} and ${beside.damageTaken})`);
  clear();
  // the gaze
  foe = put("zt:dread_knight", 12, 0);
  const side = put("minecraft:zombie", 10, 5);
  const back = put("minecraft:zombie", -6, 0);
  friend = put("minecraft:villager_v2", 8, -2);
  p.rotation = { x: 0, y: -90 };
  const hp = p.getComponent("minecraft:health");
  cast(5);
  runTicks(4, keep);
  hp.setCurrentValue(10);
  runTicks(22, () => {
    for (const { o, to } of there) o.location = { ...to };
  });
  trace("gaze", foe.damageTaken, side.damageTaken, hp.currentValue);
  check(foe.damageTaken >= C.gazeDamage && side.damageTaken >= C.gazeDamage && back.damageTaken === 0 && friend.damageTaken === 0, `Soul Gaze: it burns those before the player (${foe.damageTaken}), not those behind`);
  check(!!foe.getEffect?.("slowness") && !!foe.getEffect?.("weakness"), "leaves them dazed");
  check(hp.currentValue === 10 + 2 * C.heals, `and heals the player for each (${hp.currentValue - 10})`);
  clear();
  const played = [...new Set(log.animations.slice(a0).map(([, o]) => o))].filter((o) => /soul_of/.test(o));
  check(played.length === 6 && played.every((o) => moves.includes(o)), "each with a movement of the arms that the pack has");
  n = log.messages.length;
  use();
  check(said(n, /recharging/), "then it has to rest");
  // put away in the middle of the beam
  cast(1);
  pass(10);
  const was = all(Mine.RAY).length;
  hold(undefined);
  pass(2);
  check(was === 1 && !all(Mine.RAY).length, "put away, the beam stops");
  // dead in the middle of the wheel
  hold(new ItemStack(Soul.ITEM, 1));
  pass(12);
  cast(3);
  pass(20);
  const five = all(Soul.SPLINTER).length;
  Soul.onPlayerDeath(p.id);
  check(five === 5 && !all(Soul.SPLINTER).length, "dead, their wheel's gone");
}
{
  // at home in fire, and in soul fire
  hold(undefined);
  runTicks(12, heal);
  Fires.fires().clear();
  const deep = { x: LAKE.x, y: 30, z: LAKE.z };
  p.location = { ...deep };
  hurts.length = 0;
  runTicks(100, heal);
  const without = hurts.length;
  p.location = { ...still };
  runTicks(20, heal);
  Fires.ignite(p, undefined, Fires.SOUL, { ticks: 200, damage: 2 });
  const caught = Fires.fires().has(p.id);
  bag.setItem(5, new ItemStack(Soul.ITEM, 1));
  runTicks(22);
  check(caught && !Fires.fires().has(p.id), "on the hotbar, it puts soul fire out");
  Fires.ignite(p, undefined, Fires.SOUL, { ticks: 200, damage: 2 });
  check(!Fires.fires().has(p.id), "which doesn't take hold of them again");
  Fires.ignite(p, undefined, Fires.GREEN, { ticks: 20, damage: 1 });
  check(Fires.fires().has(p.id), "(the green one does)");
  Fires.fires().clear();
  p.location = { ...deep };
  hurts.length = 0;
  runTicks(100);
  check(without >= 5 && hurts.length === 0 && !!p.effectInfo?.fire_resistance, `and lava, soul lava and fire don't hurt (without it: ${without} times in five seconds)`);
  bag.setItem(5, undefined);
  p.location = { ...still };
  runTicks(20);
}

check(warnings.length === 0, `no warnings ${warnings.slice(0, 3).join(" | ")}`);
console.log(failures ? `${failures} FAILED` : "ALL SOUL MAGMATIZM CHECKS PASSED");
process.exit(failures ? 1 : 0);
