// Asmodeus: how he comes up out of the ground; his attacks, one by one, whom they hit and how they're got away from; the Chaos Orb;
// his Hellshield and the Astaroths that keep it up; how he rebuilds himself; Grigori after whoever flies; how he goes on after the
// world's been left; what he does when he's left to himself; and his end, what comes out of him and what he leaves.
// (asmodeusaltar.mjs is about the altar and the arena, brood.mjs about what each of his brood does by itself.)
//   node tools/sim/run.mjs asmodeus          ZT_TRACE=1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GameMode, ItemStack, Player, blockId, log, runTicks, setBlock, sim, system, world } from "@minecraft/server";
import { shown } from "./screen.mjs";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
const HOME = { x: 8, y: 70, z: 8 };
sim.terrain = (dimId, x, y) => (y < 66 ? "minecraft:stone" : y < 69 ? "minecraft:dirt" : y === 69 ? "minecraft:grass_block" : "minecraft:air");
await import("./scripts/main.js");
const Altar = await import("./scripts/asmodeus_altar.js");
const Asmo = await import("./scripts/asmodeus.js");
const Brood = await import("./scripts/asmodeus_brood.js");
const Shape = await import("./scripts/asmodeus_shape.js");
const C = await import("./scripts/titan_common.js");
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
const p = tender(new Player(over, { x: HOME.x + 3.5, y: HOME.y, z: HOME.z + 4.5 }));
const friend = tender(new Player(over, { x: HOME.x - 25.5, y: HOME.y, z: HOME.z + 3.5 }));
friend.name = "Alex";
over.entities.push(p, friend);
const hand = p.components["minecraft:equippable"].slots;
const hold = (it) => {
  hand.Mainhand = it;
  p.components["minecraft:inventory"].container.setItem(0, it);
};
const all = (type) => over.entities.filter((o) => o.valid && o.typeId === type);
const things = (id) => all("minecraft:item").filter((o) => o.getComponent("minecraft:item").itemStack.typeId === id);
const clean = (m) => m.replace(/§./g, "").replace(/\n/g, " ");
const said = (n, what) => log.messages.slice(n).some((m) => what.test(clean(m)));
const at = (x, y, z) => blockId(over, HOME.x + x, HOME.y + y, HOME.z + z);
const NOW = () => system.currentTick;
const AIR = "minecraft:air";

// ---------------------------------------------------------------- the altar's built, and the key turned twice
const altar = [
  ...["minecraft:obsidian", "minecraft:obsidian", Altar.KEYHOLE, "minecraft:obsidian", "minecraft:obsidian"].map((id, y) => [id, 0, y, 0]),
  ...[[0, -2], [2, 0], [0, 2], [-2, 0]].flatMap(([x, z]) => ["minecraft:obsidian", "minecraft:obsidian", "minecraft:obsidian", "minecraft:diamond_block"].map((id, y) => [id, x, y, z])),
];
for (const [id, x, y, z] of altar) setBlock(over, HOME.x + x, HOME.y + y, HOME.z + z, id);
hold(new ItemStack(Altar.KEY, 1));
for (let k = 0; k < 2; k++) {
  runTicks(12);
  sim.blockComponents.get("zt:asmodeus_keyhole").onPlayerInteract({ player: p, block: over.getBlock({ x: HOME.x, y: HOME.y + 2, z: HOME.z }), dimension: over, face: "North" });
}
const a = Altar.arenas()[0];
runTicks(1500, () => Altar.arenas()[0]?.at === "call");
check(a && Altar.arenas()[0].at === "call" && p.music === Altar.THEME, "his altar's woken, his arena's there and his theme's playing");

// ---------------------------------------------------------------- he comes
console.log("he comes");
const him = () => all(Altar.ASMODEUS)[0];
const st = () => C.titans.get(him().id);
const health = (e) => e.getComponent("minecraft:health");
const hp = () => health(him()).currentValue;
/** What everyone sees him do, by either way it's told. */
const doing = () => shown(him(), "asmodeus", (m) => m.act);
const skin = () => shown(him(), "asmodeus", (m) => m.texture);
const warded = () => him().matches({ families: ["warded"] });
const strike = (e, n) => e.applyDamage(n, { cause: "entityAttack", damagingEntity: p });
const mid = Altar.middle(a);
p.location = { x: mid.x + 6, y: HOME.y, z: mid.z };
friend.location = { x: mid.x - 35, y: HOME.y, z: mid.z + 8 };
runTicks(200, () => !!him());
check(!!him() && Altar.arenas()[0].at === "fight" && U.dist2D(him().location, mid) < 0.1, "Asmodeus comes in the middle of it");
runTicks(1);
check(doing() === "arrive", "up out of the ground, for everyone to see (" + doing() + ")");
check(health(him()).effectiveMax === 250000 && hp() === 250000, "with 250,000 health");
strike(him(), 500);
check(hp() === 250000, "and nothing hurts him before he's there");
{
  const from = p.damageTaken;
  const m = log.messages.length;
  const thrown = p.knockbacks.length;
  runTicks(300, () => st().anim !== Asmo.ANIM.ARRIVE);
  check(p.knockbacks.length > thrown && p.damageTaken - from < 18 && !p.dead && !friend.dead, `who's over him is thrown off, but not killed (${(p.damageTaken - from).toFixed(1)})`);
  check(said(m, /ASMODEUS, the Demonic Mastermind, has come\. Three phases, 250,000 health/), "and he says who he is");
  check(!warded() && st().anim === 0 && doing() === "stand", `then the fight's on (${doing()})`);
}
strike(him(), 500);
check(hp() === 249500, "and he can be hurt");
{
  const gilded = pack("ZombieTitan_BP/entities/asmodeus.json")["minecraft:entity"].components["minecraft:damage_sensor"].triggers;
  check(gilded.some((t) => t.damage_multiplier === 25 && JSON.stringify(t).includes("zt:gilded_netherite_sword")), "Gilded weapons do 25 times as much to him, too");
}

// ---------------------------------------------------------------- his attacks
const { ANIM, HITS } = Asmo;
/** @param {Player} q */
function protect(q) {
  const h = health(q);
  h.max = 1e9;
  h.setCurrentValue(1e9);
}
protect(p);
protect(friend);
const AWAY = { x: HOME.x + 400, y: HOME.y, z: HOME.z + 9 };
friend.location = { ...AWAY };
/** @type {{ tick: number, damage: number }[]} */
const hurts = [];
world.afterEvents.entityHurt.subscribe(({ hurtEntity, damage, damageSource }) => {
  if (hurtEntity === p) hurts.push({ tick: NOW(), damage, by: damageSource?.damagingEntity?.typeId });
});
/** How high somebody is, so many ticks into a jump. */
const JUMP = [0, 0.42, 0.753, 1.001, 1.166, 1.249, 1.252, 1.177, 1.024, 0.795, 0.495, 0.121];
/** A place about the middle: which way (0: ahead of him), how far, how high. */
const spot = (deg, far, up = 0) => ({ x: mid.x - Math.sin((deg * Math.PI) / 180) * far, y: HOME.y + up, z: mid.z + Math.cos((deg * Math.PI) / 180) * far });
/** Round him at a run (0.28 blocks a tick), from a tick on. */
const round = (from, far, way = 1, speed = 0.28) => (t) => spot((way * Math.max(0, t - from) * speed * 180) / (Math.PI * far), far);
/** Behind the giant pillar that's straight ahead of him. */
const BEHIND = spot(0, 51);
const SHOTS = ["zt:chaos_orb", "zt:chaos_ray"];
const BROOD = [Brood.TRITE, Brood.ASTAROTH, Brood.GRELL, Brood.GRIGORI];
const clear = () => {
  for (const e of over.entities) if (e.valid && BROOD.includes(e.typeId)) e.remove();
};
const as = new Map();
/**
 * One of his attacks, from the middle of his arena, at somebody 30 blocks ahead of him; where: where they are, tick by tick.
 * @param {number} act @param {{ phase?: number, where?: (t: number, s: any) => any, each?: (t: number, s: any) => any, after?: number, yaw?: number, from?: any }} [o]
 */
function attack(act, { phase = 0, where = () => spot(0, 30), each, after = 60, yaw = 0, from: start = mid } = {}) {
  const e = him();
  const s = st();
  clear();
  for (const id of SHOTS) for (const x of all(id)) x.remove();
  Object.assign(s, { orbs: [], rings: [], holes: [], guards: [], coming: 0, turn: 0, aim: 0, yaw, phase, shield: false, target: p, cooldown: 1e9, grellAt: 1e9, mendAt: 1e9, shieldAt: 1e9 });
  health(e).setCurrentValue([200000, 120000, 40000][phase]);
  C.prop(e, s, "zt:look", phase);
  e.location = { ...start };
  let last = where(0, s);
  p.location = { ...last };
  p.velocity = { x: 0, y: 0, z: 0 };
  Asmo.begin(e, s, act);
  const from = hurts.length;
  let t = 0;
  let idle = 0;
  let long = 0;
  runTicks(1100, () => {
    t++;
    s.cooldown = 1e9;
    const l = where(t, s);
    p.velocity = U.sub(l, last);
    p.location = { ...l };
    last = l;
    each?.(t, s);
    if (s.anim === act) long = t;
    if (s.anim === act && t === 4) as.set(act, (as.get(act) ?? new Set()).add(doing()));
    return s.anim === 0 && !s.orbs.length && !s.rings.length && ++idle > after;
  });
  const got = hurts.slice(from);
  return { n: got.length, sum: Math.round(got.reduce((m, h) => m + h.damage, 0)), most: Math.round(Math.max(0, ...got.map((h) => h.damage))), long };
}
const say = (r) => `${r.n} hits, ${r.sum}`;

console.log("his attacks: Devil Gatling");
for (const phase of [0, 1, 2]) {
  p.effects.length = 0;
  p.addEffect("strength", 1e6);
  p.addEffect("speed", 1e6);
  p.addEffect("night_vision", 1e6);
  const before = p.getEffects().length;
  const r = attack(ANIM.GATLING, { phase });
  const left = p.getEffects().map((f) => f.typeId.replace("minecraft:", "")).filter((id) => id !== "wither");
  const ill = p.effects.includes("wither");
  // (in the first they just run; in the others they turn round every time a ring's shown)
  let way = 1;
  let deg = 0;
  let rings = 0;
  const q = attack(ANIM.GATLING, { phase, where: (t) => {
    const n = log.particles.filter((x) => (x.id ?? x) === "zt:target_ring").length;
    if (phase && n > rings) way = -way;
    rings = n;
    return spot((deg += (way * 0.28 * 180) / (Math.PI * 34)), 34);
  } });
  const on = attack(ANIM.GATLING, { phase, where: round(0, 34) });
  const c = attack(ANIM.GATLING, { phase, where: () => BEHIND });
  check(r.n >= 6 && ill, `phase ${phase + 1}: whoever stands still is riddled, and withers (${say(r)}, in ${r.long} ticks)`);
  check(left.length < before, `and loses what helps them (${before - left.length} of ${before} effects)`);
  check(q.n <= 1 && c.n === 0, `but not whoever ${phase ? "turns round as they see the ring" : "runs"}, nor whoever's behind a giant pillar (${say(q)}; ${say(c)})`);
  if (phase) check(on.n >= 3, `running straight on is no good any more (${say(on)})`);
}
console.log("Devilstar Stream");
for (const phase of [0, 1, 2]) {
  const total = (d) => [0, 77, 140, 231].map((deg) => attack(ANIM.STREAM, { phase, where: () => spot(deg, d) })).reduce((x, y) => ({ n: x.n + y.n, sum: x.sum + y.sum, long: y.long }));
  const r = total(34);
  const close = total(16);
  const c = attack(ANIM.STREAM, { phase, where: () => BEHIND });
  // (whoever watches the stars goes to one side or the other, whichever's further from the next to come by)
  let l = spot(0, 30);
  const H = HITS.star;
  const q = attack(ANIM.STREAM, { phase, where: (t, s) => {
    const d = U.dist2D(l, mid);
    const coming = [...Shape_rings(s)].filter((k) => k.r < d + 1).sort((x, y) => y.r - x.r).slice(0, 2);
    const safe = (deg) => Math.min(1e9, ...coming.map((k) => {
      const each = 360 / H.many[phase];
      const off = Math.abs(U.wrapDeg(((deg - k.turn) % each + each * 1.5) % each - each / 2));
      return Math.min(3, off * U.DEG * d);
    }));
    const now = U.yawTo(mid, l);
    const step = (0.28 / d) / U.DEG;
    const best = [0, step, -step].sort((x, y) => safe(now + y * 3) - safe(now + x * 3))[0];
    const a = now + best;
    return (l = { ...U.offsetFrom(mid, a, d), y: HOME.y });
  } });
  check(r.n >= 4 && close.n > r.n, `phase ${phase + 1}: whoever stands still is cut, and nearer to him more often (four times over: ${say(r)}; ${say(close)}, in ${r.long} ticks)`);
  check(q.n === 0 && c.n === 0, `but not who slips between them, nor who's behind a giant pillar (${say(q)}; ${say(c)})`);
}
/** The rings of stars on their way: how far out, and how they're turned (degrees). */
function* Shape_rings(s) {
  const first = Shape.STREAM.first;
  const every = Shape.STREAM.every;
  const k0 = Asmo.CFG.pace[s.phase];
  for (let k = 0; k < Shape.STREAM.most; k++) {
    const since = (s.t - (first + k * every)) / k0;
    if (s.anim !== ANIM.STREAM && since < 0) continue;
    const r = since * HITS.star.speed[s.phase];
    if (since > -6 && r < 64) yield { r, turn: (((k % 2) / 2 + k * 0.08) * 360) / HITS.star.many[s.phase] };
  }
}
console.log("Demon Leap");
for (const phase of [0, 1, 2]) {
  // (from the middle, at somebody at the edge: he lands as near to them as he gets)
  const r = attack(ANIM.LEAP, { phase, where: () => spot(0, 20) });
  const l = { ...him().location };
  let high = 0;
  // (they see the ring, and run out of it: further off from him; and then they jump)
  let up = -99;
  let far = 20;
  const q = attack(ANIM.LEAP, { phase, where: (t, s) => {
    if (t > 8 && far < 33) far += 0.28;
    high = Math.max(high, Shape.LEAP.high);
    const ring = s.rings.find((x) => x.r < U.dist2D(x.at, p.location) + 1 && x.r > U.dist2D(x.at, p.location) - 6);
    if (ring && t - up > 12) up = t;
    return spot(0, far, JUMP[t - up] ?? 0);
  } });
  check(r.n >= 1 && r.most >= 70 && Math.abs(U.dist2D(l, mid) - 16) < 1, `phase ${phase + 1}: he comes down on them, ${U.dist2D(l, mid).toFixed(0)} blocks from the middle (${say(r)}, in ${r.long} ticks)`);
  check(q.n === 0, `but not if they've got away, and jump over the ring (${say(q)})`);
}
{
  let most = 0;
  let air = 0;
  let down = 0;
  let was;
  // every one of his nine places, one after the other
  const places = new Set();
  for (let k = 0; k < 12; k++) {
    attack(ANIM.LEAP, { from: him().location, where: () => spot(k * 77, 44), after: 2, each: (t, s) => {
      const l = him().location;
      if (was) most = Math.max(most, U.dist2D(was, l));
      was = { ...l };
      if (s.anim === ANIM.LEAP && s.t > Shape.LEAP.off && s.t < Shape.LEAP.land) air++;
      if (Math.abs(l.y - HOME.y) > 0.6) down++;
    } });
    const l = him().location;
    places.add(`${Math.round(l.x - mid.x)},${Math.round(l.z - mid.z)}`);
  }
  check(places.size >= 4 && [...places].every((k) => k.split(",").every((n) => [0, 16, -16].includes(+n))) && most < 1.6 && !down, `always to one of nine places about the middle, all the way there and back to the ground (${places.size} of them, ${most.toFixed(2)} blocks a tick)`);
}
console.log("Blade Stab");
for (const phase of [0, 1, 2]) {
  const r = attack(ANIM.STAB, { phase });
  const q = attack(ANIM.STAB, { phase, where: round(0, 30) });
  const far = attack(ANIM.STAB, { phase, where: () => spot(0, 54) });
  check(r.n === phase + 1, `phase ${phase + 1}: ${phase + 1} through whoever stands there (${say(r)}, in ${r.long} ticks)`);
  check(q.n === 0 && far.n === 0, `but not through whoever keeps running, nor beyond his reach (${say(q)}; ${say(far)})`);
}
console.log("Crushing Drop");
for (const phase of [0, 1, 2]) {
  const r = attack(ANIM.SLAM, { phase, where: () => spot(20, 6) });
  let up = -99;
  const q = attack(ANIM.SLAM, { phase, where: (t, s) => {
    // (they jump as he comes down)
    if (s.anim === ANIM.SLAM && s.t >= Shape.SLAM.hit - 4 && t - up > 99) up = t;
    return spot(0, Math.min(14, 6 + Math.max(0, t - 5) * 0.28), JUMP[t - up] ?? 0);
  } });
  check(r.n >= 1 && r.most >= 75, `phase ${phase + 1}: all of him, on whoever's under him (${say(r)}, in ${r.long} ticks)`);
  check(q.n === 0, `who's out in time, and jumps the ring, gets away (${say(q)})`);
}
console.log("Call of the Trites");
{
  let holes = 0;
  const r = attack(ANIM.CALL, { where: () => spot(0, 30), each: (t, s) => void (holes = Math.max(holes, s.holes.length)), after: 1 });
  const here = all(Brood.TRITE);
  check(holes >= 4 && here.length === holes && here.every((e) => U.dist2D(e.location, p.location) < 16), `they come up out of the ground about whoever's there (${here.length} of them)`);
  check(here.every((e) => e.hasTag(Brood.HIS) && e.matches({ families: ["zt_ally"] })), "they're his, and they stay");
  for (let k = 0; k < 4; k++) {
    Asmo.begin(him(), st(), ANIM.CALL);
    runTicks(100, () => void (st().cooldown = 1e9));
  }
  check(all(Brood.TRITE).length <= Asmo.CFG.trites.alive, `never too many of them (${all(Brood.TRITE).length})`);
  sim.mobs = true;
  runTicks(200, () => void (st().cooldown = 1e9));
  sim.mobs = false;
  check(hurts.some((h) => h.by === Brood.TRITE), "and they bite");
  trace(say(r));
  clear();
}
console.log("Chaos Orb");
for (const phase of [1, 2]) {
  let rays = 0;
  let orbs = 0;
  let thin = 0;
  let hot = 0;
  let near = 1e9;
  const look = () => {
    orbs = Math.max(orbs, all("zt:chaos_orb").length);
    const r = all("zt:chaos_ray");
    rays = Math.max(rays, r.length);
    for (const x of r) x.props["zt:thick"] > 3 ? hot++ : thin++;
    const o = all("zt:chaos_orb")[0];
    if (o) near = Math.min(near, U.dist2D(o.location, p.location));
  };
  const r = attack(ANIM.ORB, { phase, each: look });
  check(orbs === 1 && near < 3 && r.n >= 1 && r.most >= 60, `phase ${phase + 1}: it goes after whoever's there, and bursts on them (${say(r)}, in ${r.long} ticks)`);
  rays = thin = hot = 0;
  near = 1e9;
  const before = hurts.length;
  // at a walk, round and round him
  const q = attack(ANIM.ORB, { phase, where: round(20, 30, 1, 0.216), each: look });
  check(rays === HITS.ray.many[phase] && thin > hot * 2 && near > 3, `whoever walks is faster than it (${near.toFixed(1)} blocks off at the nearest), and light breaks out of it ${rays} ways at a time, thin first and then hot (${say(q)})`);
  check(hurts.slice(before).every((h) => h.damage < 60), "it isn't the orb that hits them then");
  check(!SHOTS.some((id) => all(id).length), "and nothing of it's left over");
}
{
  // into a pillar: somebody stands behind one
  let end;
  const r = attack(ANIM.ORB, { phase: 1, where: () => BEHIND, each: () => {
    const o = all("zt:chaos_orb")[0];
    if (o) end = { ...o.location };
  } });
  check(r.n === 0 && end && U.dist2D(end, BEHIND) > 3.5 && Altar.fromMiddle(a, end) > 36, `it runs into a giant pillar, and whoever's behind that is none the worse (${say(r)}; ${end && Altar.fromMiddle(a, end).toFixed(1)} from the middle)`);
}
{
  const names = [...as].map(([act, how]) => `${act}: ${[...how].join(" or ")}`);
  trace(names.join(", "));
  check(as.size === 7 && [...as.values()].every((how) => how.size === 1) && new Set([...as.values()].map((how) => [...how][0])).size === 7, `and everybody sees which of the seven it is (${[...as.values()].map((how) => [...how].join(" or ")).join(", ")})`);
}
console.log("how he goes about it");
{
  const e = him();
  const s = st();
  Object.assign(s, { phase: 0, yaw: 0 });
  C.prop(e, s, "zt:look", 0);
  health(e).setCurrentValue(200000);
  e.location = { ...mid };
  const seen = new Set();
  const sights = new Set();
  let spin = 0;
  let yaw = s.yaw;
  let still = 0;
  const from = hurts.length;
  const [ahead, right] = Shape.FEET[3];
  let t = 0;
  runTicks(260, () => {
    t++;
    s.cooldown = 1e9;
    p.location = t < 140 ? spot(130, 44) : U.offsetFrom(e.location, s.yaw, ahead, right);
    seen.add(e.props["zt:go"]);
    sights.add(doing());
    if (t < 140) spin = Math.max(spin, Math.abs(U.wrapDeg(s.yaw - yaw)));
    yaw = s.yaw;
    still = Math.max(still, U.dist2D(e.location, mid));
    if (t === 139) check(Math.abs(U.wrapDeg(s.yaw - U.yawTo(e.location, p.location))) < 12 && seen.has(2) && spin < 1.8 && still < 0.01, `he turns to whoever he's after, blade by blade, on the spot (${spin.toFixed(1)} degrees a tick; seen: ${[...sights].join(", ")})`);
  });
  check(hurts.length > from, "whoever's under a blade as it comes down feels it");
  // beside him: his gun's round first
  Object.assign(s, { yaw: 0, turn: 0 });
  p.location = spot(50, 40);
  runTicks(14, () => void (s.cooldown = 1e9));
  check(Math.abs(U.wrapDeg(s.yaw + e.props["zt:turn"] - U.yawTo(e.location, p.location))) < 4, "his gun points at them long before he does");
  p.gameMode = GameMode.Creative;
  e.location = { x: mid.x + 16, y: HOME.y, z: mid.z };
  s.home = { ...mid };
  runTicks(400, () => void (s.cooldown = Math.min(s.cooldown, 10)));
  check(Altar.fromMiddle(a, e.location) < 2, `with nobody there he goes back to the middle (${Altar.fromMiddle(a, e.location).toFixed(1)})`);
  p.gameMode = GameMode.Survival;
}

// ---------------------------------------------------------------- his phases
console.log("the Hellshield");
/** Brought down to so much health by a blow. */
const down = (to) => {
  health(him()).setCurrentValue(to + 60);
  strike(him(), 60);
};
const guards = () => all(Brood.ASTAROTH);
/** Nothing of his own to do meanwhile. */
const wait = (n, until = () => false) => runTicks(n, () => {
  st().cooldown = 1e9;
  return until();
});
{
  const e = him();
  const s = st();
  clear();
  Object.assign(s, { orbs: [], rings: [], holes: [], guards: [], coming: 0, phase: 0, shield: false, yaw: 0, cooldown: 1e9 });
  C.startAnim(e, s, C.NONE);
  C.prop(e, s, "zt:look", 0);
  e.location = { ...mid };
  p.location = spot(0, 24);
  friend.location = spot(30, 30);
  wait(20);
  check(skin() === "default" && s.phase === 0, "in his first phase he's as he came");
  let m = log.messages.length;
  const thrown = p.knockbacks.length;
  down(150000);
  wait(3);
  check(s.anim === ANIM.SHIFT && doing() === "shift" && warded(), "at 60 % of his health something breaks out of him, and meanwhile nothing hurts him");
  wait(140, () => s.anim === 0);
  check(s.phase === 1 && skin() === "second" && said(m, /Phase 2: HELLSHIELD/) && p.knockbacks.length > thrown, `it's his second phase: everybody sees and is told so, and is thrown back (${skin()})`);
  check(guards().length === 4 && guards().every((g) => Altar.fromMiddle(a, g.location) > 20), `two Astaroths for each of the two of them (${guards().length})`);
  check(shown(him(), "asmodeus", () => him().props["zt:look"]) === 4, "his shield's there to be seen");
  const h = hp();
  m = log.messages.length;
  strike(e, 5000);
  world.afterEvents.entityHitEntity.fire({ damagingEntity: p, hitEntity: e });
  check(hp() === h && said(m, /Hellshield » kill his Astaroths first: 4 are left/), "nothing hurts him; whoever tries is told what to do instead");
  const fed = log.particles.length;
  wait(40);
  check(log.particles.slice(fed).filter((q) => (q.id ?? q) === "zt:hell_feed").length >= 12, "one sees where the shield comes from");
  // one's got lost
  const lost = guards()[0];
  lost.location = { x: mid.x + 90, y: HOME.y, z: mid.z };
  wait(24);
  check(Altar.fromMiddle(a, lost.location) < 42, "one that's strayed is brought back");
  for (const g of guards().slice(0, 3)) strike(g, 1000);
  wait(20);
  check(guards().length === 1 && warded() && s.shield, "with one of them left it still holds");
  m = log.messages.length;
  strike(guards()[0], 1000);
  wait(14);
  check(!s.shield && !warded() && s.anim === ANIM.STUN && doing() === "stun" && him().props["zt:down"] && said(m, /The Hellshield bursts, and he's stunned/), "with the last of them dead it bursts, and he's stunned");
  check(all(Brood.TRITE).length >= 4, `(and Trites come out of every one that dies: ${all(Brood.TRITE).length})`);
  clear();
  const b = hp();
  strike(e, 100);
  const four = b - hp();
  wait(140, () => s.anim === 0);
  const c = hp();
  strike(e, 100);
  check(four === 400 && c - hp() === 100 && !him().props["zt:down"], `meanwhile everything hurts him four times as much (${four}, and then ${c - hp()} again)`);
  // and after a while there are more
  let back = 0;
  let t = 0;
  runTicks(900, () => {
    t++;
    s.cooldown = Math.min(s.cooldown, t < 300 ? 1e9 : 5);
    if (s.shield) back = t;
    return !!back;
  });
  wait(40);
  check(back > 400 && s.shield && guards().length === 4 && warded(), `half a minute later it's up again (${back} ticks after he'd got up)`);

  // left as the world is left, and come back to
  clear_others();
  p.location = spot(0, 52);
  friend.location = spot(20, 54);
  Object.assign(s, { yaw: 180, cooldown: 1e9 });
  Asmo.begin(e, s, ANIM.ORB);
  wait(60);
  check(all("zt:chaos_orb").length === 1, "(he's spat an orb)");
  C.titans.clear();
  runTicks(60, () => !!st());
  const again = st();
  check(again && again !== s && again.phase === 1 && again.shield && warded() && !all("zt:chaos_orb").length, "left and come back to, he goes on where he was: in the same phase, and with his shield");
  wait(140);
  check(again.shield && again.guards.length === 4, `which his Astaroths still keep up (${again.guards.length})`);
  for (const g of guards()) strike(g, 1000);
  wait(14);
  check(!again.shield && again.anim === ANIM.STUN, "till they're dead");
  clear();
}
/** All but his Astaroths. */
function clear_others() {
  for (const e of over.entities) if (e.valid && [Brood.TRITE, Brood.GRELL, Brood.GRIGORI].includes(e.typeId)) e.remove();
}
console.log("how he rebuilds himself");
{
  const e = him();
  const s = st();
  wait(140, () => s.anim === 0);
  const m = log.messages.length;
  down(50000);
  wait(140, () => s.anim === 0 && s.phase === 2);
  check(s.phase === 2 && skin() === "third" && !s.shield && !warded() && said(m, /Phase 3: REBUILD/), `at 20 % it's his last phase (${skin()})`);
  check(guards().length === 2, `with one Astaroth for each of them (${guards().length})`);
  health(e).setCurrentValue(30000);
  const h = hp();
  wait(100);
  const more = (hp() - h) / 5;
  check(Math.abs(more - 250) < 30, `they heal him (${more} a second, the two of them)`);
  health(e).setCurrentValue(49990);
  wait(60);
  check(hp() === 50000, "but never above 20 %");
  let grells = 0;
  wait(400, () => void (grells = Math.max(grells, all(Brood.GRELL).length)));
  check(grells >= 4 && grells <= Asmo.CFG.grells.alive, `Grells come, two for each of them, and never too many (${grells})`);
  for (const g of [...guards(), ...all(Brood.GRELL)]) strike(g, 1000);
  clear();
  health(e).setCurrentValue(30000);
  const i = hp();
  wait(60);
  check(hp() === i, "with his Astaroths dead, nothing heals him any more");
  s.mendAt = NOW() + 30;
  let came = 0;
  runTicks(200, () => {
    s.cooldown = Math.min(s.cooldown, 5);
    return (came = guards().length) > 0;
  });
  check(came === 1, "but now and then he calls another");
  clear();
}
console.log("whoever flies");
{
  const e = him();
  const s = st();
  Object.assign(s, { grellAt: 1e9, mendAt: 1e9, cooldown: 1e9 });
  p.location = spot(0, 30, 24);
  p.isGliding = true;
  friend.location = { ...AWAY };
  const from = hurts.length;
  let most = 0;
  let ring = 0;
  runTicks(500, () => {
    s.cooldown = 1e9;
    p.location = spot(0, 30, 24);
    most = Math.max(most, all(Brood.GRIGORI).length);
    ring++;
  });
  const bites = hurts.slice(from).filter((h) => h.by === Brood.GRIGORI).length;
  check(most >= 2 && most <= Asmo.CFG.grigori.alive && bites >= 3, `Grigori go after them (${most} at a time; ${bites} bites)`);
  p.isGliding = false;
  p.location = spot(0, 30);
  clear();
  trace(ring, e.typeId);
}

// ---------------------------------------------------------------- left to himself
console.log("left to himself");
{
  const e = him();
  const s = st();
  const used = [new Map(), new Map(), new Map()];
  let twice = 0;
  let out = 0;
  let last;
  let before = 0;
  let most = 0;
  let shields = 0;
  for (const phase of [0, 1, 2]) {
    health(e).setCurrentValue([200000, 120000, 40000][phase]);
    s.phase = Math.max(phase, 0);
    runTicks(300, () => !s.orbs.length && s.anim === 0);
    clear();
    C.startAnim(e, s, C.NONE);
    e.triggerEvent("zt:unward");
    Object.assign(s, { phase, shield: false, guards: [], holes: [], coming: 0, cooldown: 0, shieldAt: NOW() + 400, mendAt: NOW() + 400, grellAt: NOW() + 200 });
    C.prop(e, s, "zt:look", phase);
    before = 0;
    let deg = 0;
    let far = 30;
    let l = spot(0, 30);
    let t = 0;
    runTicks(5000, () => {
      t++;
      health(e).setCurrentValue([200000, 120000, 40000][phase]);
      // (now and then they run in under him)
      if (t % 60 === 0) far = t % 600 === 0 ? 9 : Math.max(8, Math.min(52, far + U.rand(-16, 16)));
      deg += U.rand(-0.4, 0.8);
      const to = spot(deg, far);
      if (!Altar.PILLARS.some((q) => Math.max(Math.abs(q.x + HOME.x - to.x), Math.abs(q.z + HOME.z - to.z)) < 4)) l = to;
      p.location = { ...l };
      // (they kill an Astaroth now and then, and the Trites about them)
      if (t % 260 === 0 && guards()[0]) strike(guards()[0], 1000);
      if (t % 200 === 100) for (const v of over.entities.filter((x) => x.valid && x.typeId === "zt:trite").slice(0, 3)) strike(v, 1000);
      if (s.anim !== before && s.anim !== 0) {
        if (s.anim === last && s.anim < 8) (twice++, trace("twice", s.anim, "phase", s.phase, "tick", t));
        used[phase].set(s.anim, (used[phase].get(s.anim) ?? 0) + 1);
        if (s.anim < 8) last = s.anim;
        if (s.anim === ANIM.STUN) shields++;
      }
      before = s.anim;
      out = Math.max(out, Altar.fromMiddle(a, e.location));
      most = Math.max(most, over.entities.filter((x) => x.valid && [...SHOTS, ...BROOD].includes(x.typeId)).length);
    });
  }
  const names = Object.fromEntries(Object.entries(ANIM).map(([k, v]) => [v, k]));
  trace(used.map((u) => [...u].map(([k, v]) => names[k] + " " + v).join(", ")).join(" | "));
  const his = (i) => [...used[i].keys()].filter((k) => k < 8).length;
  trace([0, 1, 2].map((i) => [...used[i].keys()].join(",")).join(" | "));
  check(his(0) === 6 && his(1) === 7 && his(2) === 7, `he does all of it: ${his(0)} things in his first phase, all ${his(1)} in his second and his third`);
  check(!twice, "never the same twice running");
  check(shields >= 2, `and his shield's been broken more than once (${shields} times)`);
  check(out < 24, `he never goes far from the middle (${out.toFixed(1)} blocks at the most)`);
  check(most < 40, `there's never too much of his about (${most} things at once)`);
}

// ---------------------------------------------------------------- his end
console.log("his end");
{
  const e = him();
  const s = st();
  clear();
  Object.assign(s, { phase: 2, shield: false, guards: [], coming: 0, cooldown: 1e9, grellAt: 1e9, mendAt: 1e9 });
  C.prop(e, s, "zt:look", 2);
  C.startAnim(e, s, C.NONE);
  e.triggerEvent("zt:unward");
  e.location = { ...mid };
  p.location = spot(0, 30);
  Asmo.begin(e, s, ANIM.ORB);
  wait(70);
  Brood.bring(over, Brood.GRELL, spot(20, 20, 6));
  check(all("zt:chaos_orb").length === 1 && all(Brood.GRELL).length === 1, "(an orb of his is out, and a Grell)");
  health(e).setCurrentValue(40);
  strike(e, 60);
  runTicks(2);
  const corpse = all("zt:asmodeus_corpse")[0];
  check(!him() && !!corpse, "he falls");
  check(!all("zt:chaos_orb").length && !all("zt:chaos_ray").length && !all(Brood.GRELL).length, "what he'd spat is gone with him, and so's his brood");
  check(Altar.arenas()[0].at === "still", "his arena rests");
  let trites = 0;
  let music = 0;
  let loot = 0;
  let rose = 0;
  let t = 0;
  runTicks(700, () => {
    t++;
    trites = Math.max(trites, all(Brood.TRITE).length);
    if (!music && !p.music) music = t;
    if (!loot && things("zt:soul_of_misery").length) loot = t;
    if (!rose && at(0, 2, 0) === Altar.KEYHOLE) rose = t;
    return !!rose && !all("zt:asmodeus_corpse").length;
  });
  check(trites === 8 && loot > 190, `his brain swells and bursts, and eight Trites come out of it (${trites}; what he leaves ${loot} ticks after)`);
  const left = Object.fromEntries([...new Set(all("minecraft:item").map((o) => o.getComponent("minecraft:item").itemStack.typeId))].map((id) => [id, things(id).reduce((n, o) => n + o.getComponent("minecraft:item").itemStack.amount, 0)]));
  trace(JSON.stringify(left));
  check(left["zt:soul_of_misery"] === 1, "he leaves the Soul of Misery");
  check(left["minecraft:netherite_ingot"] >= 8 && left["zt:gilded_ingot"] >= 3 && left["minecraft:diamond"] >= 40 && Asmo.LOOT.every(([id]) => left[id]), "and a great deal else");
  check(music > 0, `his theme ends (${music} ticks after)`);
  check(rose > 300 && altar.filter(([id, x, y, z]) => at(x, y, z) === id).length === altar.length && !all("zt:asmodeus_corpse").length, `and his altar stands again, so that he can be called once more (${rose} ticks after)`);
  check(Altar.arenas()[0].at === "still", "(his arena's still there)");
  void AIR;
}

check(!warnings.length, "no warnings" + (warnings.length ? ": " + warnings.slice(0, 3).join(" | ") : ""));
console.log(failures ? `${failures} FAILED` : "ALL TESTS PASSED");
process.exit(failures ? 1 : 0);
