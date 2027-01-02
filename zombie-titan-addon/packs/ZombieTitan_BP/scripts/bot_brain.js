// A Player's mind: what it does from moment to moment. Every half second it weighs what needs
// doing, most urgent first: getting out of lava or a wall, running from what it can't fight,
// fighting off what attacks it (or its friends), eating, drinking a potion, what people ask of it
// (bot_jobs.js), being with someone: following, guarding, helping or waiting (bot_people.js),
// going to bed when people do, greeting people, chores (a full
// inventory, a furnace to empty, torches, repairs, trades), getting on with the game, and when
// there's nothing else, hanging around. A more urgent thing interrupts a less urgent one, and it
// goes straight from one thing to the next.
import { ItemStack, system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as C from "./bot_combat.js";
import * as D from "./bot_data.js";
import * as G from "./bot_gather.js";
import * as Inv from "./bot_inv.js";
import * as Jobs from "./bot_jobs.js";
import * as People from "./bot_people.js";
import * as P from "./bot_progress.js";
import * as Sense from "./bot_senses.js";
import * as S from "./bot_skills.js";
import * as St from "./bot_stations.js";
import * as T from "./bot_travel.js";
import * as W from "./bot_world.js";
import * as SoulMagmatizm from "./soul_magmatizm.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {{name: string, prio: number, gen: () => Generator<undefined, any>, ttl?: number}} Offer */

const m = D.mc;
export const PRIO = { danger: 100, flee: 90, fight: 80, heal: 75, eat: 70, rest: 65, request: 60, sleep: 55, follow: 50, greet: 45, recover: 44,
  chores: 40, progress: 30, idle: 5 };

// ---------------------------------------------------------------- running tasks
/** End the task it's doing (its `finally` blocks run: it lets go of what it held). @param {any} bot */
export function stopTask(bot) {
  const t = bot.task;
  bot.task = null;
  if (t) {
    bot.abort = true;
    try {
      t.gen.return(undefined);
    } catch {
      /* ignore */
    } finally {
      bot.abort = false;
    }
  }
  B.stop(bot);
  bot.sneak = false;
  bot.slow = false;
  bot.busyLook = false;
  if (bot.pose === 3) B.setPose(bot, 0);
  if (bot.use !== 0) B.setUse(bot, 0);
}
/** @param {any} bot @param {Offer} o @param {number} now */
function startTask(bot, o, now) {
  stopTask(bot);
  bot.task = { name: o.name, prio: o.prio, gen: o.gen(), since: now, ttl: o.ttl ?? 12000 };
  bot.taskName = o.name;
}
/** @param {any} bot @param {boolean} ok @param {number} now */
function finishTask(bot, ok, now) {
  const t = bot.task;
  bot.task = null;
  bot.lastTask = t?.name ?? "";
  bot.lastResult = ok;
  B.stop(bot);
  bot.sneak = false;
  bot.slow = false;
  bot.busyLook = false;
  if (bot.use !== 0 && bot.use !== 7) B.setUse(bot, 0);
  // (a step of the game that failed rests by itself: straight on to another; and a fight that came
  // to nothing doesn't stop it from fighting the next one)
  if (t && !ok && !/^(progress|fight|flee)$/.test(t.name)) (bot.driveCool ??= {})[t.name] = now + 60;
  // (nor may one that ends as soon as it starts keep it from everything else)
  bot.spins = t && !ok && now - t.since < 2 ? (bot.spins ?? 0) + 1 : 0;
  if (bot.spins > 3) {
    bot.spins = 0;
    (bot.driveCool ??= {})[t.name] = now + 20;
  }
}

// ---------------------------------------------------------------- the drives
/** Things to see to first: lava, a block in its face, drowning, falling. @param {any} bot @returns {Offer | undefined} */
function danger(bot) {
  const e = bot.entity;
  const dim = e.dimension;
  const l = e.location;
  const feet = B.idAt(dim, l);
  const head = B.idAt(dim, { x: l.x, y: l.y + 1.5, z: l.z });
  if (/lava/.test(feet) || /lava/.test(head)) return { name: "lava", prio: PRIO.danger, gen: () => escapeLava(bot), ttl: 200 };
  // a block where its body is (its head, or its middle: squeezed into one)
  for (const dy of [1.5, 0.6]) {
    const p = { x: l.x, y: l.y + dy, z: l.z };
    const info = D.blockInfo(dy === 1.5 ? head : B.idAt(dim, p));
    if (info.kind === "solid" && bot.pose !== 3 && info.h >= 0) return { name: "unstuck", prio: PRIO.danger, gen: () => unstuck(bot, B.blockPos(p)), ttl: 300 };
  }
  bot.underwater = bot.headInWater ? (bot.underwater ?? 0) + 10 : 0;
  if (bot.underwater > 180) return { name: "air", prio: PRIO.danger, gen: () => surface(bot), ttl: 300 };
  // falling far with water to hand: a bucket clutch
  let v;
  try {
    v = e.getVelocity();
  } catch {
    v = { x: 0, y: 0, z: 0 };
  }
  if (!bot.onGround && !bot.inWater && v.y < -0.75 && Inv.has(bot, m("water_bucket"))) {
    return { name: "clutch", prio: PRIO.danger, gen: () => clutch(bot), ttl: 80 };
  }
  let burning = false;
  try {
    burning = !!e.getComponent("minecraft:onfire");
  } catch {
    burning = false;
  }
  if (burning && !bot.inWater && St.hasPotion(bot, "fire_resistance") && !e.getEffect?.("fire_resistance")) {
    return { name: "fireres", prio: PRIO.danger, gen: () => St.drink(bot, "fire_resistance"), ttl: 60 };
  }
  return undefined;
}
/** @param {any} bot */
function* escapeLava(bot) {
  if (St.hasPotion(bot, "fire_resistance")) {
    try {
      if (!bot.entity.getEffect("fire_resistance")) yield* St.drink(bot, "fire_resistance");
    } catch {
      /* ignore */
    }
  }
  const dim = bot.entity.dimension;
  const f = B.feet(bot);
  let best;
  let bestD = Infinity;
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      for (let dy = -1; dy <= 2; dy++) {
        const p = { x: f.x + dx, y: f.y + dy, z: f.z + dz };
        const k = D.blockInfo(B.idAt(dim, p)).kind;
        if (k !== "air" && k !== "pass") continue;
        if (D.blockInfo(B.idAt(dim, { ...p, y: p.y + 1 })).kind !== "air") continue;
        if (!D.isFloor(B.idAt(dim, { ...p, y: p.y - 1 }))) continue;
        const d = Math.hypot(dx, dy, dz);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
    }
  }
  for (let t = 0; t < 100; t++) {
    const l = bot.entity.location;
    if (!/lava/.test(B.idAt(dim, l)) && !/lava/.test(B.idAt(dim, { ...l, y: l.y + 1 }))) break;
    if (best) B.moveTo(bot, { x: best.x + 0.5, y: best.y, z: best.z + 0.5 }, { speed: "sprint", tol: 0.2 });
    B.jump(bot);
    yield;
  }
  B.stop(bot);
  return true;
}
/** Its head is in a block (gravel fell on it, it was squeezed): dig out. @param {any} bot @param {any} p */
function* unstuck(bot, p) {
  const ok = yield* S.mineBlock(bot, p, { pathing: true, noCollect: true });
  if (!ok) {
    // can't dig it: step out of it
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = { x: p.x + dx, y: p.y, z: p.z + dz };
      if (D.blockInfo(B.idAt(bot.entity.dimension, q)).kind === "air") {
        for (let t = 0; t < 20; t++) {
          B.moveTo(bot, { x: q.x + 0.5, y: q.y - 1, z: q.z + 0.5 });
          yield;
        }
        break;
      }
    }
  }
  return true;
}
/** Up for air. @param {any} bot */
function* surface(bot) {
  const dim = bot.entity.dimension;
  for (let t = 0; t < 200 && bot.headInWater; t++) {
    const l = bot.entity.location;
    if (D.isFloor(B.idAt(dim, { ...l, y: l.y + 2 }))) {
      // a ceiling: sideways to open water
      B.moveTo(bot, { x: l.x + B.forward(bot.yaw).x * 2, y: l.y + 2, z: l.z + B.forward(bot.yaw).z * 2 });
    } else B.moveTo(bot, { x: l.x, y: l.y + 3, z: l.z });
    B.jump(bot);
    yield;
  }
  bot.underwater = 0;
  return true;
}
/** Water placed just before it lands breaks the fall; it scoops it back up after. @param {any} bot */
function* clutch(bot) {
  const dim = bot.entity.dimension;
  Inv.hold(bot, m("water_bucket"));
  B.lookAt(bot, { ...bot.entity.location, y: bot.entity.location.y - 5 }, 20, 6);
  for (let t = 0; t < 60 && !bot.onGround && !bot.inWater; t++) {
    const l = bot.entity.location;
    let ground;
    for (let dy = 1; dy <= 3 && !ground; dy++) {
      const q = { x: Math.floor(l.x), y: Math.floor(l.y) - dy, z: Math.floor(l.z) };
      if (D.isFloor(B.idAt(dim, q))) ground = q;
    }
    if (ground) {
      const p = { x: ground.x, y: ground.y + 1, z: ground.z };
      yield* S.placeBlock(bot, p, m("water_bucket"), { under: true });
      yield* S.until(() => bot.onGround || bot.inWater, 20);
      yield* S.wait(6);
      // and the water back in the bucket
      try {
        if (/water/.test(B.idAt(dim, p)) && Inv.has(bot, m("bucket"))) {
          dim.setBlockType(p, "minecraft:air");
          Inv.take(bot, m("bucket"), 1);
          Inv.add(bot, new ItemStack(m("water_bucket"), 1));
        }
      } catch {
        /* ignore */
      }
      return true;
    }
    yield;
  }
  return true;
}

/** Run from what it can't beat. @param {any} bot @returns {Offer | undefined} */
function flee(bot) {
  const dread = Sense.seenWhere(bot, (s) => {
    const r = Sense.fearOf(bot, s);
    return r > 0 && B.dist(s.entity.location, bot.entity.location) < r;
  }, 60);
  if (dread.length) {
    const far = Math.max(...dread.map((s) => Sense.fearOf(bot, s))) + 8;
    return { name: "flee", prio: PRIO.flee, gen: () => C.flee(bot, dread.map((s) => s.entity.location), Math.min(48, far)), ttl: 400 };
  }
  // a Lava Serpent rearing up, or its tail coming out of the lava: out of its reach, whatever else
  // it's doing (shooting at it, it sees to that by itself)
  const serpent = C.scorcher(bot);
  if (serpent && !(bot.task?.name === "fight" && C.canShoot(bot, 17))) return { name: "flee", prio: PRIO.flee, ttl: 100, gen: () => C.outOfReach(bot, serpent) };
  const now = system.currentTick;
  const l = bot.entity.location;
  // someone who won't stop hitting it, and it won't hit back: out of their way
  const by = bot.lastAttacker;
  if (by && by.typeId === "minecraft:player" && now - (bot.lastAttackerAt ?? -1e9) < 60 && by.isValid && !bot.angry.has(by.id) && !C.sparring(bot, by.id) &&
      (bot.hitsFrom?.[by.name]?.n ?? 0) >= 2 && B.dist(by.location, l) < 7) {
    return { name: "flee", prio: PRIO.flee, ttl: 100, gen: () => C.flee(bot, [by.location], bot.hitsFrom[by.name].n >= 4 ? 18 : 9) };
  }
  // (with its back to the wall it fights)
  if (now < (bot.cornered ?? -1)) return undefined;
  const foes = C.foesNear(bot, 18).filter((f) => {
    const s = bot.seen.get(f.e.id);
    return s && now - s.at < 80 && Sense.isThreat(bot, s) && C.getsAt(bot, f.e);
  });
  if (!foes.length) return undefined;
  const hp = B.health(bot);
  const weapon = Inv.bestWeapon(bot);
  const unarmed = !weapon || D.toolInfo(weapon).damage < 4;
  const away = (list, far) => ({ name: "flee", prio: PRIO.flee, ttl: 400, gen: function* () {
    bot.cautious = true;
    // down a mine or a cave: a wall across it, between them and it
    if (G.underground(bot) && (yield* C.wallOff(bot, list.map((f) => f.e.location)))) return true;
    // blocks to hand, and only things that can't reach it up there or shoot it: up a pillar
    if (list.length > 1 && list.every((f) => f.how === "melee" && !/spider/.test(f.id)) && S.scaffoldCount(bot) >= 3 && bot.world.build && (yield* C.towerUp(bot, 3))) {
      yield* C.fromTower(bot);
      return true;
    }
    return yield* C.flee(bot, list.map((f) => f.e.location), far);
  } });
  // nothing to fight with: away from what's after it (a sprinting player outruns a zombie)
  if (unarmed) {
    const near = foes.filter((f) => f.how !== "boom" ? hp < 18 && f.how === "melee" && B.dist(f.e.location, l) < 8 : B.dist(f.e.location, l) < 6);
    if (near.length) return away(near, near.every((f) => f.how === "boom") ? 12 : 24);
  }
  // it's losing, or about to: away while it can
  if (C.losing(bot, foes)) return away(foes, foes.some((f) => f.how === "shoot" || f.how === "fly") ? 26 : 22);
  // hurt, with nothing to hide behind: out of the sight of what shoots, until it's better
  const archers = foes.filter((f) => f.how === "shoot" || f.how === "fly");
  if (bot.cautious && archers.length && hp < 16 && archers.some((f) => B.dist(f.e.location, l) > 3.5) && Inv.getEquip(bot, "Offhand")?.typeId !== m("shield")) return away(archers, 26);
  return undefined;
}

/** The thing to fight right now, if any. @param {any} bot @param {number} now */
export function target(bot, now) {
  const l = bot.entity.location;
  bot.ignore ??= new Map();
  const ok = (e) => {
    try {
      return e && e.isValid && C.alive(e) && e.dimension.id === bot.entity.dimension.id &&
        // (one that would lead it away from whoever it's with it lets be)
        (B.dist(e.location, l) < 3.5 || ((bot.ignore.get(e.id) ?? 0) < now && !People.tooFarOff(bot, e, 4)));
    } catch {
      return false;
    }
  };
  // something going for a friend, or for whoever (or whatever) it guards
  const theirs = People.foeFor(bot, now, ok);
  // whoever just hit it comes first (not a titan: it keeps out of its way), unless that keeps off
  if (bot.lastAttacker && now - (bot.lastAttackerAt ?? 0) < 100 && ok(bot.lastAttacker) && B.dist(bot.lastAttacker.location, l) < (theirs ? 5 : 16)) {
    const a = bot.lastAttacker;
    if (!People.tooStrong(a) && !C.sparring(bot, a.id) && (a.typeId !== "minecraft:player" || bot.angry.has(a.id)) && C.getsAt(bot, a)) return a;
  }
  if (theirs) return theirs;
  // badly hurt: it only fights what's on top of it; hurt, it leaves things that shoot alone
  // (once it has run from them, until it's healed up)
  const hp = B.health(bot);
  const weak = hp < 10;
  if (bot.cautious && hp >= 18) bot.cautious = false;
  const shy = (hp < 14 && Inv.getEquip(bot, "Offhand")?.typeId !== m("shield")) || bot.cautious;
  const seen = Sense.seenWhere(bot, (s) => Sense.isThreat(bot, s) && !People.tooStrong(s.entity) && !bot.peace?.includes(s.typeId) &&
    ok(s.entity) && B.dist(s.entity.location, l) < (weak || (shy && C.RANGED.has(s.typeId)) ? 3.5 : C.RANGED.has(s.typeId) ? 18 : 12), 60);
  // a creeper is for hitting and backing off, unless it's hurt; what's shut out can stay there
  const pick = seen.find((s) => (!Sense.CREEPERS.has(s.typeId) || B.health(bot) > 8) && C.getsAt(bot, s.entity));
  return pick?.entity;
}
/** @param {any} bot @param {number} now @returns {Offer | undefined} */
function fight(bot, now) {
  const t = target(bot, now);
  if (!t) return undefined;
  const person = t.typeId === "minecraft:player";
  return { name: "fight", prio: PRIO.fight, ttl: 1200, gen: function* () {
    // (one that's on top of it it sees off first, wherever they've got to meanwhile)
    let there = false;
    const r = yield* C.fight(bot, t, { leave: person ? () => People.enough(bot, t) : (x) => {
      if (B.dist(x.location, bot.entity.location) <= 4) return false;
      // (or something's at whoever it guards)
      there = People.neededThere(bot, x);
      return there || People.tooFarOff(bot, x) || People.goneOn(bot, x);
    } });
    if (person) {
      People.makePeace(bot, t);
      return true;
    }
    // what it dropped (not with others still shooting at it: later)
    if (r === "killed" && bot.lastTargetPos && !C.shootersNear(bot, 20)) yield* S.collect(bot, bot.lastTargetPos, 7, 60);
    else if (r === "lost" || r === "timeout") bot.ignore.set(t.id, system.currentTick + (there || bot.ward || People.tooFarOff(bot, t) ? 60 : 400));
    else if (r === "flee") {
      bot.cautious = true;
      yield* C.flee(bot, [bot.lastTargetPos ?? t.location], 22);
    }
    if (bot.defend === t) bot.defend = undefined;
    if (r === "lost" && !there && C.RANGED.has(t.typeId)) People.cantGetAt(bot, t);
    return r === "killed";
  } };
}

/** @param {any} bot @returns {Offer | undefined} */
function heal(bot) {
  const hp = B.health(bot);
  if (hp > 8) return undefined;
  if (St.hasPotion(bot, "healing")) return { name: "heal", prio: PRIO.heal, gen: () => St.drink(bot, "healing"), ttl: 60 };
  if (St.hasPotion(bot, "regeneration")) return { name: "heal", prio: PRIO.heal, gen: () => St.drink(bot, "regeneration"), ttl: 60 };
  let burning = false;
  try {
    burning = !!bot.entity.getComponent("minecraft:onfire") || (bot.entity.onFire ?? 0) > 0;
  } catch {
    burning = false;
  }
  if ((hp <= 6 || (hp <= 9 && burning)) && Inv.has(bot, m("golden_apple"))) {
    // burning and hurt: the apple comes before running (the fire won't wait), unless something
    // is shooting at it: out of its sight first (standing still to eat, it'd be hit again), the
    // apple once it's in cover, or at once if it's about to die
    const shot = bot.lastAttacker && C.RANGED.has(bot.lastAttacker.typeId) && system.currentTick - (bot.lastAttackerAt ?? -1e9) < 60;
    return { name: "heal", prio: burning && (!shot || hp <= 3) ? PRIO.flee + 2 : PRIO.heal, gen: () => S.eat(bot, m("golden_apple")), ttl: 60 };
  }
  return undefined;
}
/** @param {any} bot @param {number} now @returns {Offer | undefined} */
function eat(bot, now) {
  const hp = B.health(bot);
  // hungry; or hurt, and too hungry to heal (it heals from 18 up, fastest when full)
  const want = bot.hunger <= 14 || (hp < 20 && bot.hunger < 18) || (hp < 14 && bot.hunger < 20);
  if (!want) return undefined;
  const food = Inv.bestFood(bot, 20 - bot.hunger, bot.hunger <= 6);
  if (!food) return undefined;
  // a fight first, unless it's starving
  if (bot.hunger > 6 && target(bot, now)) return undefined;
  return { name: "eat", prio: PRIO.eat, gen: () => S.eat(bot, food), ttl: 80 };
}

/**
 * Behind a wall it put up with something after it: its breath back first, as players do: a sword
 * if it has none and the makings of one, a bite to eat, and its health, before it goes on.
 * @param {any} bot @param {number} now @returns {Offer | undefined}
 */
function rest(bot, now) {
  const w = bot.walled;
  if (!w || w.rested || now - w.at > 1000 || now < w.at || !C.shutIn(bot)) return undefined;
  const heals = () => B.health(bot) < 18 && (bot.hunger >= 18 || !!Inv.bestFood(bot, 20 - bot.hunger));
  if (!heals() && !G.canArm(bot)) return undefined;
  return { name: "rest", prio: PRIO.rest, ttl: 1600, gen: function* () {
    G.doing(bot, "getting its breath back behind a wall");
    B.stop(bot);
    if (G.canArm(bot)) yield* G.armItself(bot);
    for (let t = 0; t < 1200 && heals() && C.shutIn(bot); t++) {
      if (t % 50 === 0) {
        const p = w.from[0];
        const l = bot.entity.location;
        if (p) B.lookAt(bot, { x: p.x + (Math.random() - 0.5) * 2, y: l.y + 1.2 + Math.random() * 0.6, z: p.z + (Math.random() - 0.5) * 2 }, 60, 1);
      }
      yield;
    }
    w.rested = true;
    w.until = system.currentTick + 1200;
    return true;
  } };
}

/** Is it night (time to sleep)? */
function isNight() {
  const t = world.getTimeOfDay();
  return t >= 12542 && t <= 23400;
}
/** Is a person near it in bed (they want the night over)? @param {any} bot */
function peopleAsleep(bot) {
  try {
    return bot.entity.dimension.getPlayers({ location: bot.entity.location, maxDistance: 96 }).some((p) => p.isSleeping);
  } catch {
    return false;
  }
}
/**
 * Bed: when the people about go to bed it goes too. By itself it only lies down for a moment
 * each evening (its bed is where it comes back if it dies): the night is for mining.
 * @param {any} bot @param {number} now @returns {Offer | undefined}
 */
function sleep(bot, now) {
  const e = bot.entity;
  if (e.dimension.id !== "minecraft:overworld" || !isNight() || bot.pose === 3 || target(bot, now)) return undefined;
  // someone told it to, back when it was still light
  if (bot.sleepAsked) {
    bot.sleepAsked = false;
    Jobs.add(bot, { kind: "sleep" });
    return undefined;
  }
  const together = peopleAsleep(bot);
  if (!together && (bot.follow || now - (bot.sleptAt ?? -1e9) < 12000)) return undefined;
  // a bed it knows nearby, or one it carries
  const isBed = (pos) => /bed/.test(B.idAt(e.dimension, pos));
  const bed = bot.spawn?.dim === e.dimension.id && B.dist(bot.spawn.pos, e.location) < 64 && isBed(bot.spawn.pos) ? bot.spawn.pos
    : bot.home?.bed && bot.home.dim === e.dimension.id && B.dist(bot.home.bed, e.location) < 64 && isBed(bot.home.bed) ? bot.home.bed : undefined;
  const long = together ? undefined : 160 + Math.floor(Math.random() * 160);
  if (bed && (together || B.dist(bed, e.location) < 24)) {
    return { name: "sleep", prio: PRIO.sleep, ttl: 13000, gen: function* () {
      bot.sleptAt = system.currentTick;
      return yield* S.sleep(bot, bed, long);
    } };
  }
  if (together && Inv.has(bot, (id) => /bed$/.test(id)) && !G.underground(bot)) {
    return { name: "sleep", prio: PRIO.sleep, ttl: 13000, gen: function* () {
      bot.sleptAt = system.currentTick;
      const spot = S.spotNear(bot, 2);
      if (!spot) return false;
      if (!(yield* S.placeBlock(bot, spot, (id) => /bed$/.test(id)))) return false;
      yield* S.sleep(bot, spot);
      // in the morning it takes its bed along
      if (!bot.home || B.dist(bot.home.pos, spot) > 24) {
        yield* S.mineBlock(bot, spot);
        bot.spawn = null;
      }
      return true;
    } };
  }
  return undefined;
}
/**
 * Caught out in the dark with nothing to dig a mine with and in no state to fight: a hole to wait
 * in until it's better, or until morning.
 * @param {any} bot @param {number} now @returns {Offer | undefined}
 */
function hide(bot, now) {
  if (bot.entity.dimension.id !== "minecraft:overworld" || !isNight() || !bot.world.build) return undefined;
  // (not when there's someone about, or something it's been asked to do: they'd be on their own)
  if (bot.follow || bot.guard || bot.helping || bot.job || People.peopleNear(bot, 24).length) return undefined;
  if ((G.pickTier(bot) >= 1 && B.health(bot) >= 10) || (G.armed(bot) && B.health(bot) >= 14)) return undefined;
  if (now - (bot.hidAt ?? -1e9) < 3000 || G.underground(bot) || bot.inWater) return undefined;
  if (B.health(bot) >= 14 && (bot.persona.brave > 0.6 || !Sense.seenWhere(bot, (x) => Sense.isThreat(bot, x), 200).length)) return undefined;
  if (target(bot, now)) return undefined;
  bot.hidAt = now;
  return { name: "shelter", prio: PRIO.sleep, ttl: 4000, gen: () => shelter(bot) };
}
/** Dig two blocks down and cover its head: a hole to wait out the night in, as players do. @param {any} bot */
function* shelter(bot) {
  G.doing(bot, "hiding in a hole until it's better");
  const f = B.feet(bot);
  const dim = bot.entity.dimension;
  for (let dy = 1; dy <= 2; dy++) {
    const p = { x: f.x, y: f.y - dy, z: f.z };
    if (!D.isFloor(B.idAt(dim, p))) continue;
    if (!(yield* S.mineBlock(bot, p, { pathing: true }))) return false;
    yield* S.until(() => bot.onGround, 20);
  }
  const top = { x: f.x, y: f.y, z: f.z };
  if (D.blockInfo(B.idAt(dim, top)).kind === "air") yield* S.placeBlock(bot, top, S.SCAFFOLD);
  for (let t = 0; t < 3000 && isNight(); t++) {
    if (t % 100 === 0) B.lookAt(bot, { ...bot.entity.location, y: bot.entity.location.y + 1, x: bot.entity.location.x + Math.random() * 2 - 1 }, 60, 1);
    // well again (or too hungry to get well)
    if (t > 100 && (B.health(bot) >= 18 || bot.hunger < 18)) break;
    yield;
  }
  // out again
  yield* S.mineBlock(bot, top, { pathing: true });
  return true;
}

// ---------------------------------------------------------------- friends and people
/** @param {any} bot @param {number} now @returns {Offer | undefined} */
function social(bot, now) {
  // what someone asked
  if (Jobs.ready(bot, now)) return { name: "request", prio: PRIO.request, ttl: 72000, gen: () => Jobs.runJob(bot) };
  // with someone
  if (bot.follow && People.following(bot, now)) {
    if (bot.helping) return { name: "help", prio: PRIO.follow, ttl: 72000, gen: () => People.helpTask(bot) };
    return { name: "follow", prio: PRIO.follow, ttl: 72000, gen: () => People.followTask(bot) };
  }
  if (bot.stay) return { name: "stay", prio: PRIO.follow, ttl: 72000, gen: () => People.stayTask(bot) };
  // someone new about: say hello
  for (const s of Sense.seenWhere(bot, (x) => x.typeId === "minecraft:player" || x.typeId === "zt:player", 40)) {
    const name = s.entity.typeId === "minecraft:player" ? /** @type {Player} */ (s.entity).name : s.entity.nameTag;
    if (!name || B.dist(s.entity.location, bot.entity.location) > 16) continue;
    // (hello again only after ten minutes without seeing them)
    const before = bot.greeted[name] ?? -99999;
    bot.greeted[name] = now;
    if (now - before < 12000) continue;
    return { name: "greet", prio: PRIO.greet, ttl: 120, gen: () => greet(bot, s.entity, name) };
  }
  return undefined;
}
/** Look at someone, wave and say hello. @param {any} bot @param {Entity} who @param {string} name */
function* greet(bot, who, name) {
  B.stop(bot);
  B.lookAtEntity(bot, who, 60, 3);
  yield* S.wait(8);
  B.setUse(bot, 7);
  bot.events.push({ kind: "greet", name, player: who.typeId === "minecraft:player", at: system.currentTick });
  yield* S.wait(30);
  B.setUse(bot, 0);
  return true;
}

// ---------------------------------------------------------------- chores
/** @param {any} bot @param {string} name @param {number} now @param {number} every */
function ready(bot, name, now, every) {
  bot.choreAt ??= {};
  if ((bot.choreAt[name] ?? -every) + every > now) return false;
  bot.choreAt[name] = now;
  return true;
}
/** What it keeps on it when it puts things away in its chest. @param {string} id @param {number} n */
function keepOnMe(id, n) {
  if (/_(sword|pickaxe|axe|shovel|hoe|helmet|chestplate|leggings|boots)$|bow$|slingshot$|shield|bucket|flint_and_steel|shears|ender_eye|ender_pearl|blaze_rod|blaze_powder|elytra|potion|totem/.test(id)) return true;
  if (/torch|arrow|bed$|crafting_table|furnace|_nugget$|amethyst_shard|resin_clump|ghost_pepper$/.test(id)) return true;
  if (D.FOOD[D.bare(id)] && !D.BAD_FOOD.has(D.bare(id))) return true;
  if (id === m("cobblestone") || id === m("dirt") || id === m("netherrack")) return n <= 64;
  return false;
}
/** @param {any} bot @param {number} now @returns {Offer | undefined} */
function chores(bot, now) {
  const e = bot.entity;
  const dim = e.dimension;
  // things left smelting
  const job = (bot.smelting ?? []).find((j) => j.dim === dim.id && j.ready <= now && B.dist(j.pos, e.location) < 64);
  if (job && ready(bot, "furnace", now, 200)) {
    return { name: "chores", prio: PRIO.chores, ttl: 1600, gen: function* () {
      G.doing(bot, "getting what it left in the furnace");
      const n = yield* S.takeSmelted(bot, job);
      // (no way back to it: that's that)
      if (n < 0) bot.smelting = (bot.smelting ?? []).filter((j) => j !== job);
      yield* S.packUp(bot, [job.pos]);
      return n > 0;
    } };
  }
  // pockets full: put things away at home, or throw out junk
  if (Inv.freeSlots(bot) <= 1 && ready(bot, "full", now, 400)) {
    const h = bot.home;
    // near home (not down a mine under it): put things away in its chest
    if (h && h.dim === dim.id && B.dist(h.pos, e.location) < 48 && h.chests?.length && !G.underground(bot)) {
      return { name: "chores", prio: PRIO.chores, ttl: 2400, gen: function* () {
        G.doing(bot, "putting things away in its chest");
        const before = new Map(Inv.stacks(bot).map((s) => [s.item.typeId, Inv.count(bot, s.item.typeId)]));
        const n = yield* S.deposit(bot, h.chests[0], (id, k) => keepOnMe(id, k));
        for (const [id, k] of before) G.noteStash(bot, id, k - Inv.count(bot, id));
        if (Inv.freeSlots(bot) <= 1) yield* S.tossJunk(bot);
        return n > 0;
      } };
    }
    return { name: "chores", prio: PRIO.chores, ttl: 600, gen: () => S.tossJunk(bot) };
  }
  // its things where it died, before they vanish (five minutes)
  const ds = bot.deathSpot;
  // (killed by something: not straight back with nothing to fight it with while it's still
  // there; once it's gone, or dead, or burned up in the morning, back for them)
  const armedNow = () => {
    const w = Inv.bestWeapon(bot);
    return !!w && D.toolInfo(w).damage >= 4;
  };
  const killerThere = () => {
    if (!ds?.byId) return !!ds?.by;
    try {
      const k = world.getEntity(ds.byId);
      return !!k && k.isValid && C.alive(k) && B.dist(k.location, ds.pos) < 16;
    } catch {
      return false;
    }
  };
  if (ds && ds.dim === dim.id && world.getAbsoluteTime() - ds.at < 5400 && !bot.recovered && B.dist(ds.pos, e.location) < 200 &&
    !/lava|void/.test(String(ds.cause)) && (!ds.by || armedNow() || !killerThere())) {
    bot.recovered = true;
    return { name: "recover", prio: PRIO.recover, ttl: 3000, gen: function* () {
      G.doing(bot, "going back for its things");
      if (!(yield* T.travel(bot, ds.pos, { r: 3 }))) return false;
      yield* S.collect(bot, ds.pos, 6, 200);
      return true;
    } };
  }
  // a dark tunnel: a torch
  if (G.underground(bot) && Inv.has(bot, m("torch")) && dim.id === "minecraft:overworld" && ready(bot, "torch", now, 200)) {
    const last = bot.lastTorch;
    if (!last || B.dist(last, e.location) > 10) {
      bot.lastTorch = { ...e.location };
      return { name: "chores", prio: PRIO.chores, ttl: 200, gen: () => G.torchHere(bot) };
    }
  }
  // a village: trade spare things for what it wants, ring the bell
  if (ready(bot, "trade", now, 6000)) {
    const vs = St.villagersNear(bot, 32);
    if (vs.length) {
      W.remember("village", dim.id, vs[0].location, {}, 96);
      const wants = [m("ender_pearl"), m("bread"), m("arrow"), m("iron_chestplate"), m("shield"), m("bow"), m("golden_carrot")].filter((id) => !Inv.has(bot, id, id === m("arrow") ? 32 : id === m("bread") ? 8 : 1));
      return { name: "chores", prio: PRIO.chores, ttl: 3000, gen: () => St.tradeFor(bot, wants) };
    }
  }
  if (ready(bot, "bell", now, 24000) && S.findBlocks(dim, e.location, [m("bell")], 8, 4).length) {
    return { name: "chores", prio: PRIO.chores, ttl: 300, gen: () => St.ringBell(bot) };
  }
  if (ready(bot, "compost", now, 6000) && S.findBlocks(dim, e.location, [m("composter")], 16, 4).length) {
    return { name: "chores", prio: PRIO.chores, ttl: 1200, gen: () => St.compost(bot) };
  }
  // worn gear: an anvil or a grindstone near
  if (ready(bot, "repair", now, 6000)) {
    if (S.findBlocks(dim, e.location, [m("anvil"), m("chipped_anvil"), m("damaged_anvil")], 24, 6).length) {
      return { name: "chores", prio: PRIO.chores, ttl: 1200, gen: () => St.anvilRepair(bot) };
    }
    if (S.findBlocks(dim, e.location, [m("grindstone")], 24, 6).length) return { name: "chores", prio: PRIO.chores, ttl: 1200, gen: () => St.grind(bot) };
  }
  if (bot.level >= 5 && Inv.has(bot, m("lapis_lazuli")) && ready(bot, "enchant", now, 6000) &&
    S.findBlocks(dim, e.location, [m("enchanting_table")], 24, 6).length) {
    return { name: "chores", prio: PRIO.chores, ttl: 1200, gen: () => St.enchant(bot) };
  }
  // fire resistance for the Nether, if it can brew it
  if (bot.progress.stage === "blaze" && !St.hasPotion(bot, "fire_resistance") && Inv.has(bot, m("magma_cream")) && Inv.has(bot, m("nether_wart")) &&
    Inv.has(bot, m("blaze_powder")) && ready(bot, "brew", now, 12000)) {
    return { name: "chores", prio: PRIO.chores, ttl: 3000, gen: () => St.brew(bot, "fire_resistance", 3) };
  }
  // a present for a friend nearby, now and then
  if (ready(bot, "gift", now, 18000)) {
    const friend = People.peopleNear(bot, 8).find((p) => People.liking(bot, p.name) >= 3);
    const spare = [m("cooked_beef"), m("bread"), m("iron_ingot"), m("diamond"), m("golden_apple")].find((id) => Inv.count(bot, id) >= (id === m("diamond") ? 6 : 16));
    if (friend && spare) Jobs.add(bot, { kind: "give", who: friend.name, list: [{ item: spare, n: spare === m("diamond") ? 1 : 3 }] });
  }
  return undefined;
}

// ---------------------------------------------------------------- idle
/** Nothing to do: wander a little near home, look at things. @param {any} bot */
function* idle(bot) {
  G.doing(bot, "hanging around");
  const l = bot.entity.location;
  const base = bot.home && bot.home.dim === bot.entity.dimension.id && B.dist(bot.home.pos, l) < 48 ? bot.home.pos : l;
  const a = Math.random() * Math.PI * 2;
  const r = 4 + Math.random() * 10;
  yield* S.goTo(bot, { x: Math.floor(base.x + Math.cos(a) * r), z: Math.floor(base.z + Math.sin(a) * r), r: 2 }, { tries: 1, maxNodes: 600, noBuild: true });
  const near = Sense.seenWhere(bot, (s) => s.typeId === "minecraft:player" || s.typeId === "zt:player" || Sense.FOOD_ANIMALS.has(s.typeId), 80)[0];
  if (near) B.lookAtEntity(bot, near.entity, 60, 1);
  const pause = 20 + Math.floor(Math.random() * 60);
  if (!near && Math.random() < 0.3) yield* S.think(bot, pause);
  else yield* S.wait(pause);
  return true;
}

// ---------------------------------------------------------------- looking about the world
/** Remember villages, fortresses, spawners and strongholds it sees. @param {any} bot */
function survey(bot) {
  const e = bot.entity;
  const dim = e.dimension;
  const l = e.location;
  try {
    const v = dim.getEntities({ type: "minecraft:villager_v2", location: l, maxDistance: 48 })[0];
    if (v) W.remember("village", dim.id, v.location, {}, 96);
  } catch {
    /* ignore */
  }
  if (dim.id === "minecraft:nether") {
    const f = S.findBlocks(dim, l, [m("nether_brick"), m("nether_brick_fence")], 16, 8)[0];
    if (f) W.remember("fortress", dim.id, f, {}, 96);
  }
  const sp = S.findBlocks(dim, l, [m("mob_spawner")], 12, 6)[0];
  if (sp) W.remember("spawner", dim.id, sp, {}, 8);
  if (dim.id === "minecraft:overworld" && G.underground(bot)) {
    const frame = S.findBlocks(dim, l, [m("end_portal_frame")], 16, 8)[0];
    if (frame) W.remember("stronghold", dim.id, frame, { room: frame }, 160);
  }
}

/** Gold on in the Nether (piglins leave you alone), the best armour elsewhere. @param {any} bot */
function dress(bot) {
  const nether = bot.entity.dimension.id === "minecraft:nether";
  if (!nether) {
    Inv.equipArmor(bot);
    bot.wearsGold = false;
    return;
  }
  const worn = ["Head", "Chest", "Legs", "Feet"].map((s) => Inv.getEquip(bot, s)?.typeId ?? "");
  if (worn.some((id) => /golden_/.test(id))) {
    bot.wearsGold = true;
    return;
  }
  const c = Inv.container(bot);
  if (!c) return;
  for (let i = 0; i < c.size; i++) {
    const it = c.getItem(i);
    const a = D.armorInfo(it?.typeId);
    if (!a || a.material !== "golden") continue;
    const slot = D.ARMOR_EQUIP[a.slot];
    const old = Inv.getEquip(bot, slot);
    c.setItem(i, old);
    Inv.setEquip(bot, slot, it);
    bot.wearsGold = true;
    return;
  }
  Inv.equipArmor(bot);
}

// ---------------------------------------------------------------- the tick
/** @param {any} bot @param {number} now */
export function brainTick(bot, now) {
  const dimId = bot.entity.dimension.id;
  // (someone told it it's stuck: it looks at things afresh)
  if (bot.restart) {
    bot.restart = false;
    stopTask(bot);
    if (bot.job) bot.job.wait = 0;
  }
  if (bot.lastDim && bot.lastDim !== dimId) {
    // through a portal: whatever it was doing is done with. The portal it came out of is its
    // way back
    stopTask(bot);
    bot.events.push({ kind: "dimension", dim: dimId, at: now });
    const back = dimId === "minecraft:the_end" ? undefined : T.portalHere(bot);
    if (back) {
      W.remember("portal", dimId, back, {}, 8);
      if (dimId === "minecraft:nether") bot.known.netherPortal = { dim: dimId, pos: back };
    }
  }
  bot.lastDim = dimId;
  if ((now + bot.phase) % 2 === 0) {
    shieldReflex(bot, now);
    gazeReflex(bot, now);
  }
  if ((now + bot.phase) % 40 === 0) dress(bot);
  if ((now + bot.phase) % 100 === 25) survey(bot);
  if ((now + bot.phase) % 60 === 35) G.lookAbout(bot);
  // the people about: warned of what's behind them, fed when they're badly hurt, looked at back
  People.nodTick(bot, now);
  if ((now + bot.phase) % 10 === 3) People.lookOut(bot, now);
  if ((now + bot.phase) % 10 === 7) {
    S.crumb(bot);
    const l = bot.entity.location;
    if (!bot.movedFrom || B.dist(l, bot.movedFrom) > 1) {
      bot.movedFrom = { ...l };
      bot.movedAt = now;
    }
  }
  // a task running too long is stuck at something: let it go
  if (bot.task && now - bot.task.since > bot.task.ttl) stopTask(bot);
  if (!bot.task || (now + bot.phase) % 10 === 0) choose(bot, now);
  const t = bot.task;
  if (!t) return;
  let r;
  try {
    r = t.gen.next();
  } catch (err) {
    if ((bot.errors = (bot.errors ?? 0) + 1) < 6) console.warn("[Titans] Player " + bot.name + " (" + t.name + "): " + err + (err?.stack ? "\n" + err.stack : ""));
    finishTask(bot, false, now);
    return;
  }
  if (r.done && bot.task === t) finishTask(bot, !!r.value, now);
}

/**
 * A reflex: its shield up to what it sees coming at it (a fireball, an arrow), whatever it's
 * busy with (not mid-bite or with its bow drawn), and down again once it's past.
 * @param {any} bot @param {number} now
 */
function shieldReflex(bot, now) {
  if (bot.reflexUntil && now >= bot.reflexUntil) {
    bot.reflexUntil = 0;
    if (bot.use === 3) B.setUse(bot, 0);
  }
  if (bot.use !== 0 && bot.use !== 4 && bot.use !== 6 && bot.use !== 7 && !bot.reflexUntil) return;
  if (bot.pose === 3 || Inv.getEquip(bot, "Offhand")?.typeId !== m("shield")) return;
  const shot = C.incoming(bot);
  if (!shot) return;
  if (bot.use !== 3) B.setUse(bot, 3);
  // and it looks where it comes from
  const by = C.whoShot(bot);
  if (by) Sense.feel(bot, by, now);
  bot.reflexUntil = now + 5;
}

/** Another: Soul Magmatizm's shut his eye, and is about to open it on whoever's looking. It turns away (once it has seen it) till that's over. @param {any} bot @param {number} now */
function gazeReflex(bot, now) {
  if (bot.shun?.until > now) return;
  const g = SoulMagmatizm.opening(bot.entity.dimension, B.eye(bot));
  if (!g) bot.gazeAt = undefined;
  else if (now >= (bot.gazeAt ??= now + 14 + Math.floor(Math.random() * 12))) B.shun(bot, g.at, g.left + 6);
}

/** Weigh what to do, and switch to it if it's more urgent than what it's doing. @param {any} bot @param {number} now */
function choose(bot, now) {
  bot.driveCool ??= {};
  const cur = bot.task;
  /** @type {Offer | undefined} */
  let best;
  const consider = (o) => {
    if (!o) return;
    if ((bot.driveCool[o.name] ?? 0) > now) return;
    if (!best || o.prio > best.prio) best = o;
  };
  // only what could beat the current task is worth asking about
  const floor = cur ? cur.prio : -1;
  if (floor < PRIO.danger) consider(danger(bot));
  if (floor < PRIO.flee + 2) consider(heal(bot));
  if (floor < PRIO.flee) consider(flee(bot));
  if (floor < PRIO.fight) consider(fight(bot, now));
  if (floor < PRIO.eat) consider(eat(bot, now));
  if (floor < PRIO.rest) consider(rest(bot, now));
  if (floor < PRIO.request) consider(social(bot, now));
  if (floor < PRIO.sleep) consider(sleep(bot, now) ?? hide(bot, now));
  if (cur) {
    if (best && best.prio > cur.prio && best.name !== cur.name) startTask(bot, best, now);
    return;
  }
  consider(chores(bot, now));
  if (!bot.follow && !bot.stay) {
    consider({ name: "progress", prio: PRIO.progress, ttl: 36000, gen: () => P.progressTask(bot) });
  }
  consider({ name: "idle", prio: PRIO.idle, ttl: 1200, gen: () => idle(bot) });
  if (best) startTask(bot, best, now);
}
