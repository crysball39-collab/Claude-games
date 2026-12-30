// Titan minions, zombie, skeleton, creeper, spider, silverfish, iron golem and necromancer alike (Java Titans mod tiers):
//   Loyalist - fights for its titan
//   Priest   - heals nearby injured allies, including the titan
//   Zealot   - fast and strong, leaps at its prey (a skeleton leaps back from it, and goes on shooting)
//   Templar  - the strongest; brings lightning down on the titan's enemies (a golem brings its fists down
//              among them instead: lightning would hurt whoever it's looking after)
// The Necromancer Titan's are acolytes of his: they all shoot blue orbs off their staffs. A zealot shoots three,
// and is gone in a burst of souls when somebody comes too near; a templar raises an armored dead man now and then.
import { system, world } from "@minecraft/server";
import * as Bullets from "./bullets.js";
import * as Necro from "./necromancer.js";
import { MINION as ACOLYTE } from "./necromancer_titan.js";
import { MINION_IDS, sideOf } from "./titan.js";
import { isFoe, MINION as GOLEM } from "./ultima_golem.js";
import { stunned } from "./stun.js";
import { RAISED } from "./titan_common.js";
import * as U from "./util.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const PRIEST = 1;
const ZEALOT = 2;
const TEMPLAR = 3;
/** The one that fights with a bow. */
const ARCHER = "zt:skeleton_minion";
/** How close its prey comes before an archer leaps back from it. */
const TOO_CLOSE = 6;
/** A golem templar's blow: how far round it, and how hard. */
const SLAM = { radius: 5.5, damage: 14 };
/**
 * The acolytes' orbs, by rank: how long between them (ticks), how hard, and how many at once. From how far; how long
 * after its staff goes up one leaves it, and how fast; and how near is too near, how often one slips away and raises the dead.
 */
const ORBS = {
  every: [60, 80, 50, 50], damage: [5, 5, 5, 9], fan: [1, 1, 3, 1], reach: 22, castTicks: 18, shootAt: 8, speed: 0.75,
  tooClose: 4.5, slipEvery: 140, raiseEvery: 300, dead: 4, tier: 3,
};
/** @type {Map<string, {next: number, cast: number, heal?: number, slip?: number, raise?: number}>} */
const minions = new Map();

/** @param {Entity} e */
function variantOf(e) {
  try {
    return e.getComponent("minecraft:variant")?.value ?? 0;
  } catch {
    return 0;
  }
}

export function minionTick(tick) {
  if (tick % 10 !== 0) return;
  for (const dimId of ["overworld", "nether", "the_end"]) {
    let list = [];
    try {
      const dim = world.getDimension(dimId);
      for (const type of MINION_IDS) list = list.concat(dim.getEntities({ type }));
    } catch {
      continue;
    }
    for (const m of list) {
      try {
        tickMinion(m, tick);
      } catch {
        /* ignore */
      }
    }
  }
  if (tick % 200 === 0) {
    for (const id of minions.keys()) {
      const e = world.getEntity(id);
      if (!e) minions.delete(id);
    }
  }
}

/** @param {Entity} m @param {number} tick */
function tickMinion(m, tick) {
  const v = variantOf(m);
  let st = minions.get(m.id);
  if (!st) {
    st = { next: tick + U.randInt(40, 120), cast: 0 };
    minions.set(m.id, st);
  }
  if (st.cast > 0 && tick >= st.cast) {
    st.cast = 0;
    try {
      m.setProperty("zt:casting", false);
    } catch {
      /* ignore */
    }
  }
  if (tick < st.next || stunned(m)) return;
  if (m.typeId === ACOLYTE) {
    tickAcolyte(m, v, st, tick);
    return;
  }
  const dim = m.dimension;
  const loc = m.location;
  if (v === PRIEST) {
    st.next = tick + 100;
    if (heal(m)) cast(m, st, tick, 30);
  } else if (v === TEMPLAR && m.typeId === GOLEM) {
    st.next = tick + 80;
    if (!nearestEnemy(m, SLAM.radius)) return;
    cast(m, st, tick, 16);
    system.runTimeout(() => slam(m), 12);
  } else if (v === TEMPLAR) {
    st.next = tick + 120;
    const target = nearestEnemy(m, 24);
    if (!target) return;
    cast(m, st, tick, 30);
    U.sound(dim, "mob.evocation_illager.cast_spell", loc, 1, 0.6);
    // "brings down judgement from the heavens" a second later
    system.runTimeout(() => {
      if (!U.isValid(target) || !U.isValid(m)) return;
      try {
        target.dimension.spawnEntity("minecraft:lightning_bolt", target.location);
      } catch {
        /* ignore */
      }
    }, 20);
  } else if (v === ZEALOT) {
    st.next = tick + 60;
    const target = nearestEnemy(m, 10);
    if (!target) return;
    const d = U.sub(target.location, loc);
    const l = Math.sqrt(d.x * d.x + d.z * d.z) || 1;
    // (an archer has no business at your throat: it springs back out of reach)
    const archer = m.typeId === ARCHER;
    if (archer && l > TOO_CLOSE) return;
    const push = archer ? -0.8 : 0.9;
    try {
      m.applyImpulse({ x: (d.x / l) * push, y: archer ? 0.4 : 0.55, z: (d.z / l) * push });
    } catch {
      /* ignore */
    }
  } else {
    st.next = tick + 200;
  }
}

/** A priest mends its titan, and whoever of its side is near. @param {Entity} m @returns {boolean} whether anybody needed it */
function heal(m) {
  const dim = m.dimension;
  const loc = m.location;
  let healed = false;
  const side = sideOf(m.typeId);
  const titans = side.titans.flatMap((type) => dim.getEntities({ type, location: loc, maxDistance: 48 }));
  for (const t of titans) {
    // (a titan called back from its grave has all it's getting)
    if (t.hasTag(RAISED)) continue;
    const hp = t.getComponent("minecraft:health");
    if (hp && hp.currentValue < hp.effectiveMax) {
      hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 60));
      U.particle(dim, "minecraft:heart_particle", U.add(t.location, { x: 0, y: U.bodySize(t).h * 0.7, z: 0 }));
      healed = true;
    }
  }
  const allies = side.minions.flatMap((type) => dim.getEntities({ type, location: loc, maxDistance: 10 }));
  for (const ally of allies) {
    const hp = ally.getComponent("minecraft:health");
    if (hp && hp.currentValue < hp.effectiveMax) {
      hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 8));
      U.particle(dim, "minecraft:heart_particle", U.add(ally.location, { x: 0, y: 2.2, z: 0 }));
      healed = true;
    }
  }
  return healed;
}

// ------------------------------------------------------------------ the acolytes
/** @param {Entity} m @param {number} v @param {any} st @param {number} tick */
function tickAcolyte(m, v, st, tick) {
  const dim = m.dimension;
  const loc = m.location;
  st.next = tick + 10;
  if (v === PRIEST && tick >= (st.heal ?? 0)) {
    st.heal = tick + 100;
    if (heal(m)) {
      cast(m, st, tick, ORBS.castTicks);
      st.next = tick + 30;
      return;
    }
  }
  const foe = enemiesOf(m, ORBS.reach)
    .map((e) => ({ e, d: U.len(U.sub(e.location, loc)) - U.bodySize(e).r }))
    .sort((a, b) => a.d - b.d)
    .find((c) => U.clearLine(dim, { x: loc.x, y: loc.y + 1.7, z: loc.z }, U.centerOf(c.e)));
  if (!foe) return;
  if (v === ZEALOT && foe.d < ORBS.tooClose && tick >= (st.slip ?? 0) && slip(m, foe.e)) {
    st.slip = tick + ORBS.slipEvery;
    st.next = tick + 20;
    return;
  }
  cast(m, st, tick, ORBS.castTicks);
  try {
    m.addEffect("slowness", ORBS.castTicks, { amplifier: 5, showParticles: false });
    m.setRotation({ x: 0, y: U.yawTo(loc, foe.e.location) });
  } catch {
    /* ignore */
  }
  if (v === TEMPLAR && tick >= (st.raise ?? 0) && deadNear(m).length < ORBS.dead) {
    st.raise = tick + ORBS.raiseEvery;
    st.next = tick + 60;
    raise(m, foe.e);
    return;
  }
  st.next = tick + ORBS.every[v] + U.randInt(-5, 10);
  system.runTimeout(() => shoot(m, foe.e, v), ORBS.shootAt);
}

/** An orb off its staff, or three. @param {Entity} m @param {Entity} foe @param {number} v */
function shoot(m, foe, v) {
  if (!U.isValid(m) || !U.isValid(foe) || foe.dimension.id !== m.dimension.id) return;
  const from = U.offsetFrom(m.location, U.yawTo(m.location, foe.location), 0.7, 0.35, 1.75);
  const dir = U.norm(U.sub(U.centerOf(foe), from));
  const n = ORBS.fan[v];
  for (let k = 0; k < n; k++) {
    const a = (k - (n - 1) / 2) * 13 * U.DEG;
    Bullets.fire(m.dimension, Bullets.ORB, from, { x: dir.x * Math.cos(a) - dir.z * Math.sin(a), y: dir.y, z: dir.x * Math.sin(a) + dir.z * Math.cos(a) }, ORBS.speed, m,
      ORBS.damage[v], { pop: "zt:soul_burst", bang: "zt.blue_orb.burst", blockable: true });
  }
  U.sound(m.dimension, "zt.necromancer.shoot", from, 0.8, U.rand(1.15, 1.3));
}

/** Gone from under somebody's nose, and back a few steps off. @param {Entity} m @param {Entity} foe */
function slip(m, foe) {
  const dim = m.dimension;
  const l = m.location;
  const at = U.freeSpot(dim, l, 6, 11, { span: 3, tries: 24, ok: (p) => U.dist2D(p, foe.location) > 7 });
  if (!at) return false;
  U.particle(dim, "zt:soul_burst", { x: l.x, y: l.y + 1, z: l.z });
  U.sound(dim, "zt.necromancer.vanish", l, 0.8, 1.3);
  try {
    m.teleport(at, { facingLocation: foe.location });
  } catch {
    return false;
  }
  U.particle(dim, "zt:soul_burst", { x: at.x, y: at.y + 1, z: at.z });
  return true;
}

/** @param {Entity} m */
const deadNear = (m) => m.dimension.getEntities({ tags: [Necro.RAISED_TAG], location: m.location, maxDistance: 32 });

/** One of the armored dead, up out of the ground beside it. @param {Entity} m @param {Entity} foe */
function raise(m, foe) {
  const dim = m.dimension;
  const at = U.freeSpot(dim, m.location, 2, 5, { span: 3, tries: 30 });
  if (!at) return;
  Necro.circle(dim, at);
  U.sound(dim, "zt.necromancer.summon", at, 0.8, 1.2);
  system.runTimeout(() => {
    if (!U.isValid(m)) return;
    Necro.rise(dim, at, U.chance(0.5) ? Necro.ZOMBIE : Necro.SKELETON, ORBS.tier, {
      tags: [Necro.RAISED_TAG], summoned: true, facing: U.isValid(foe) ? foe.location : m.location });
  }, 22);
}

/** Its fists come down, and everything it's fighting round it goes up. @param {Entity} m */
function slam(m) {
  if (!U.isValid(m)) return;
  const dim = m.dimension;
  const at = m.location;
  U.particle(dim, "zt:shockwave", at, { radius: SLAM.radius });
  U.particle(dim, "zt:shockwave_dust", at, { radius: SLAM.radius });
  U.sound(dim, "mob.irongolem.throw", at, 1, 0.6);
  for (const e of enemiesOf(m, SLAM.radius)) {
    U.hurt(e, SLAM.damage, m);
    U.knock(e, e.location.x - at.x, e.location.z - at.z, 0.9, 0.8);
  }
}

/** @param {Entity} m @param {any} st @param {number} tick @param {number} duration */
function cast(m, st, tick, duration) {
  st.cast = tick + duration;
  try {
    m.setProperty("zt:casting", true);
  } catch {
    /* ignore */
  }
}

/**
 * Whom it fights: people, for the titans' minions (and iron golems, for an acolyte's orbs reach them); for golems whoever their titan's after, and monsters.
 * @param {Entity} m @param {number} range @returns {Entity[]}
 */
function enemiesOf(m, range) {
  const dim = m.dimension;
  const at = m.location;
  if (m.typeId !== GOLEM) {
    const people = [...dim.getPlayers({ location: at, maxDistance: range }).filter(U.isVulnerablePlayer), ...dim.getEntities({ type: "zt:player", location: at, maxDistance: range })];
    return m.typeId === ACOLYTE ? [...people, ...dim.getEntities({ families: ["irongolem"], location: at, maxDistance: range + 8 })] : people;
  }
  return U.livingAround(dim, at, range, { excludeFamilies: ["zt_golem", "inanimate"] }).filter((e) => isFoe(e) || monster(e));
}

/** @param {Entity} e */
function monster(e) {
  try {
    return e.matches({ families: ["monster"] });
  } catch {
    return false;
  }
}

/** @param {Entity} m @param {number} range @returns {Entity | undefined} */
function nearestEnemy(m, range) {
  let best;
  let bestD = Infinity;
  for (const p of enemiesOf(m, range)) {
    const d = U.len(U.sub(p.location, m.location));
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}
