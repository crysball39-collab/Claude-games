// Ultima Iron Golem, the iron golem titan: 43 blocks of riveted iron round a heart of molten metal.
//
// Like the Titans mod's Iron Golem Titan ("friendly unless attacked"), and like any iron golem, it's
// nobody's enemy at first. It hunts the other titans, and whatever else is big enough to be worth
// its while, and lets players be, till one strikes it, one of its golems, or a villager or golem near
// it. Then it and its golems are after that player, and nobody else, till the player falls or it has
// forgotten (foes, below).
//
// 100,000 HP. Its weak spot is its core: while the doors of its chest stand open, everything hurts it
// four times as much. They burst open when its own fist is knocked back into it (hit or shoot the
// rocket fist while it's in the air), and when its hammer blow comes down on something harder than
// iron; and it opens them itself, to mend what's broken. Hurt it enough meanwhile and it breaks down.
import { system, world } from "@minecraft/server";
import * as C from "./titan_common.js";
import * as U from "./util.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const MINION = "zt:iron_golem_minion";
/** A fist in flight, and a lump of the iron it throws. */
export const FIST = "zt:iron_fist";
const LUMP = "zt:iron_lump";
/** The tag of whoever has made an enemy of it: its golems go for them alone (gen_golem_data.py). */
export const FOE = "zt_golem_foe";

const CFG = {
  maxHp: 100000,
  baseAttack: 160,
  walkSpeed: 0.27,
  turnRate: 3,
  meleeRange: 25,
  approachRange: 15,
  targetRange: 96,
  enragedAt: 0.25,
  minionCap: 8,
  minionCapEnraged: 12,
  eggBirthTicks: 200,
  naturalBirthTicks: 860,
  serumBirthTicks: 160,
  xpReward: 50000,
  footAhead: 3,
  footSide: 4,
  /** what bursts out of it when its own fist comes back into its chest */
  fistBack: 1500,
  /** mending itself: from when to when it heals, how much a tick, how much hurt breaks it off, and how long till it can again */
  mend: [32, 140],
  mendHeal: 45,
  mendBreak: 500,
  mendRest: 2400,
  /** how long it holds a grudge (ticks since it was last struck) */
  grudge: 6000,
};

const ANIM = {
  NONE: 0, UPPERCUT: 1, HAMMER: 2, STOMP: 3, ROCKET: 4, MAGNET: 5, HAIL: 6, MEND: 7, STUN: C.STUN, CYCLONE: 9, CALL: 10,
  AWAKEN: C.WAKE, BOTH: 12, BIRTH: C.BIRTH, LEAP: C.LEAP,
};
const DURATION = { 1: 50, 2: 84, 3: 94, 4: 400, 5: 122, 6: 108, 7: 170, 8: 240, 9: 112, 10: 100, 11: 100, 12: 440, 14: 50 };
// keep turning toward the target until this tick of each attack
const TRACK_UNTIL = { 1: 16, 2: 34, 3: 24, 4: 26, 5: 78, 6: 16, 7: 0, 8: 0, 9: 0, 10: 20, 11: 20, 12: 42, 14: 11 };

const EMBER = { red: 1, green: 0.62, blue: 0.22 };
const STEEL = { red: 0.92, green: 0.94, blue: 1 };

// =============================================================================
// whom it's after
// =============================================================================
/** Who has made an enemy of it: their entity id -> till when (tick). @type {Map<string, number>} */
const foes = new Map();
/** Villagers and golems: strike one near it, and it's its business. */
const WARDS = new Set(["minecraft:villager", "minecraft:villager_v2", "minecraft:wandering_trader", "minecraft:iron_golem", "minecraft:snow_golem",
  MINION]);
/** People: players, and the Players the add-on makes. */
const PEOPLE = new Set(["minecraft:player", "zt:player"]);

/** @param {Entity} v */
export function isFoe(v) {
  return foes.has(v.id);
}

/** @param {Entity} v @param {string[]} families */
function oneOf(v, families) {
  return families.some((f) => {
    try {
      return v.matches({ families: [f] });
    } catch {
      return false;
    }
  });
}

/** Its blows fall wide of whom it isn't fighting: people it has nothing against, villagers, pets, cattle. @param {Entity} v @param {any} s */
function mayHurt(v, s) {
  if (v.id === s.target?.id) return true;
  if (PEOPLE.has(v.typeId)) return isFoe(v);
  return oneOf(v, ["monster", "zt_ally"]);
}

/** @param {Dimension} dim @param {Vector3} location @param {number} range @returns {Entity[]} */
function foesNear(dim, location, range) {
  if (!foes.size) return [];
  try {
    return [...dim.getPlayers({ location, maxDistance: range }).filter(U.isVulnerablePlayer), ...dim.getEntities({ type: "zt:player", location, maxDistance: range })]
      .filter(isFoe);
  } catch {
    return [];
  }
}

/** The likeliest of all it might fight: its foes, the other titans, what struck it, and anything big. @param {Entity} e @param {any} s @returns {Entity | undefined} */
function pickTarget(e, s) {
  const loc = e.location;
  /** @type {Entity | undefined} */
  let best;
  let least = Infinity;
  const weigh = (/** @type {Entity} */ v, /** @type {number} */ handicap) => {
    const d = U.dist2D(v.location, loc) - U.bodySize(v).r + handicap;
    if (d < least) {
      least = d;
      best = v;
    }
  };
  for (const p of foesNear(e.dimension, loc, CFG.targetRange)) weigh(p, 0);
  for (const t of C.rivals(e, s, CFG.targetRange)) weigh(t, -10);
  // (while the Necromancer Titan's obelisks stand, it's no use hitting him)
  try {
    for (const o of e.dimension.getEntities({ type: "zt:soul_obelisk", location: loc, maxDistance: CFG.targetRange })) weigh(o, -45);
  } catch {
    /* ignore */
  }
  if (s.revenge && (!U.isValid(s.revenge) || system.currentTick > s.revengeUntil || s.revenge.dimension.id !== e.dimension.id)) s.revenge = undefined;
  if (s.revenge && U.dist2D(s.revenge.location, loc) < 64) weigh(s.revenge, 5);
  for (const m of U.livingAround(e.dimension, loc, 40, { excludeFamilies: ["zt_golem", "inanimate"] })) {
    if (worthIt(m)) weigh(m, 15);
  }
  return best;
}

/** (it leaves zombies and the like to its golems, and to its feet) @param {Entity} m */
function worthIt(m) {
  try {
    return (m.getComponent("minecraft:health")?.effectiveMax ?? 0) >= 90 && oneOf(m, ["monster"]);
  } catch {
    return false;
  }
}

/** Someone has struck it, or one of those it watches over. @param {Entity} who @param {Entity} e @param {any} s */
function anger(who, e, s) {
  if (who.typeId === "minecraft:player" && !U.isVulnerablePlayer(/** @type {Player} */ (who))) {
    U.actionbar(/** @type {Player} */ (who), "§7It pays no attention to players in Creative.");
    return;
  }
  const known = foes.has(who.id);
  foes.set(who.id, system.currentTick + CFG.grudge);
  if (known) return;
  try {
    who.addTag(FOE);
  } catch {
    /* (its golems will find out on their own) */
  }
  s.targetTick = 0;
  const dim = e.dimension;
  U.sound(dim, "zt.golem.roar", e.location, 4, 0.9);
  U.sound(dim, "zt.golem.angry", who.location, 1.5, 0.8);
  if (who.typeId === "minecraft:player") {
    /** @type {Player} */ (who).sendMessage("§c§lYou have made an enemy of the Ultima Iron Golem! §r§7Hit or shoot its flying §efist§7 to knock it back into its chest: " +
      "the doors burst open, and its §6molten core§7 takes four times the damage.");
  }
}

/** Whether anybody at all is its enemy. (While nobody is, what spares golems spares it and its golems too: everest.js.) */
export function atWar() {
  return foes.size > 0;
}

/** It lets someone be: they fell, or it's been long enough. @param {string} id @param {boolean} [tell] */
export function forgive(id, tell) {
  if (!foes.delete(id)) return;
  let who;
  try {
    who = world.getEntity(id);
    who?.removeTag(FOE);
  } catch {
    /* gone, or dead: the tag goes when they're back (housekeeping) */
  }
  if (tell && who?.typeId === "minecraft:player") /** @type {Player} */ (who).sendMessage("§aThe Ultima Iron Golem has forgiven you.");
}

/** Anything at all was hurt: was it one of those it watches over, and did a person do it? @param {Entity} hurt @param {Entity | undefined} attacker */
export function onAnyHurt(hurt, attacker) {
  if (!WARDS.has(hurt.typeId) || !attacker || !PEOPLE.has(attacker.typeId)) return;
  for (const s of C.titans.values()) {
    if (s.T !== ULTIMA_GOLEM || !U.isValid(s.entity) || s.props["zt:birth"]) continue;
    if (s.entity.dimension.id === hurt.dimension.id && U.dist2D(s.entity.location, hurt.location) < 48) anger(attacker, s.entity, s);
  }
}

/** @param {Entity} e @param {any} s @param {Entity} attacker */
function onHurt(e, s, attacker) {
  if (PEOPLE.has(attacker.typeId)) {
    anger(attacker, e, s);
    return;
  }
  if (oneOf(attacker, ["zt_golem"])) return;
  s.revenge = attacker;
  s.revengeUntil = system.currentTick + 200;
}

// =============================================================================
// its blows
// =============================================================================
/** @param {any} s */
function baseDamage(s) {
  return s.props["zt:enraged"] ? CFG.baseAttack * 1.25 : CFG.baseAttack;
}

/** The doors of its chest. @param {Entity} e @param {any} s @param {boolean} open */
function setOpen(e, s, open) {
  s.open = open;
  C.prop(e, s, "zt:open", open);
}

/** @param {Entity} e @param {any} s @param {Entity} target @param {number} d @param {number} dy @param {number} off @param {number} hp */
function chooseAttack(e, s, target, d, dy, off, hp) {
  const tick = system.currentTick;
  const reach = d - U.bodySize(target).r;
  const go = (/** @type {number} */ id) => {
    C.startAnim(e, s, id);
    return true;
  };
  // (it waits for its fists to come back before it does anything with them)
  if (off > 45 || s.fists.length) return false;
  // whatever flies or stands high above it gets a fist up into it, near; and one sent after it, far
  if (dy > 14) {
    if (reach < 24) return go(ANIM.UPPERCUT);
    return reach < 80 && U.chance(1 / 20) ? go(rocket(s)) : false;
  }
  // worn down, it kneels to mend itself (once in a while, and with nobody at its feet)
  if (hp < CFG.maxHp * 0.6 && tick >= (s.mendAt ?? 0) && reach > 12 && U.chance(1 / 15)) return go(ANIM.MEND);
  const crowd = C.victims(e, s, e.location, 20).length;
  if (crowd >= 5 && tick >= (s.cycloneAt ?? 0)) return go(ANIM.CYCLONE);
  if (reach <= CFG.meleeRange) {
    const r = Math.random();
    if (r < 0.3) return go(ANIM.UPPERCUT);
    if (r < 0.56) return go(ANIM.HAMMER);
    if (r < 0.74) return go(ANIM.STOMP);
    if (r < 0.88 && tick >= (s.cycloneAt ?? 0)) return go(ANIM.CYCLONE);
    if (reach > 10 && tick >= (s.magnetAt ?? 0)) return go(ANIM.MAGNET);
    return go(U.chance(0.5) ? ANIM.UPPERCUT : ANIM.HAMMER);
  }
  if (!U.chance(1 / 35)) return false;
  const r = Math.random();
  if (r < 0.38 && reach < 80) return go(rocket(s));
  if (r < 0.62 && reach < 72) return go(ANIM.HAIL);
  if (r < 0.78 && reach < 42 && tick >= (s.magnetAt ?? 0)) return go(ANIM.MAGNET);
  if (r < 0.88 && tick >= (s.callAt ?? 0)) return go(ANIM.CALL);
  if (reach > 28 && reach < 60) return go(ANIM.LEAP);
  return false;
}

/** One fist, or when it's furious both. @param {any} s */
function rocket(s) {
  return s.props["zt:enraged"] || U.chance(0.2) ? ANIM.BOTH : ANIM.ROCKET;
}

/** @param {Entity} e @param {any} s @param {Entity | undefined} target */
function runAttack(e, s, target) {
  const dim = e.dimension;
  const loc = e.location;
  const yaw = s.yaw;
  const base = baseDamage(s);
  switch (s.anim) {
    case ANIM.UPPERCUT: {
      if (C.crossed(s, 16)) U.sound(dim, "zt.titan.swing", loc, 3, 0.7);
      if (C.crossed(s, 20)) uppercut(e, s, target, base);
      break;
    }
    case ANIM.HAMMER: {
      if (C.crossed(s, 20)) U.sound(dim, "zt.golem.creak", loc, 3, 0.7);
      if (C.crossed(s, 36)) U.sound(dim, "zt.titan.swing", loc, 3, 0.6);
      if (C.crossed(s, 42)) hammer(e, s, base);
      break;
    }
    case ANIM.STOMP: {
      if (C.crossed(s, 30)) C.stomp(e, s, 2, base);
      if (C.crossed(s, 62)) C.stomp(e, s, -2, base);
      break;
    }
    case ANIM.ROCKET:
    case ANIM.BOTH: {
      if (C.crossed(s, 10)) U.sound(dim, "zt.golem.creak", loc, 3, 0.9);
      if (s.t > 8 && s.t < 28 && s.t % 4 < 2) U.particle(dim, "zt:sparks", wrist(e, s, 1));
      if (C.crossed(s, 28)) launch(e, s, 1, target);
      if (s.anim === ANIM.BOTH && C.crossed(s, 44)) launch(e, s, -1, target);
      // (it holds its arm out until its fist is back on it)
      if (s.t > 60 && !s.fists.length) s.t = DURATION[s.anim];
      break;
    }
    case ANIM.MAGNET:
      magnet(e, s, base);
      break;
    case ANIM.HAIL: {
      if (C.crossed(s, 20)) {
        C.groundPound(e, s, U.offsetFrom(loc, yaw, 17), 10, base, 2);
        U.sound(dim, "zt.golem.dig", loc, 4, 0.7);
      }
      if (s.t > 22 && s.t < 40 && s.t % 4 < 2) U.particle(dim, "zt:rumble", U.offsetFrom(loc, yaw, 17), { radius: 8 });
      if (C.crossed(s, 52)) hail(e, s, target);
      break;
    }
    case ANIM.MEND:
      mend(e, s);
      break;
    case ANIM.STUN: {
      if (s.t > 10 && s.t < 216 && s.t % 12 === 0) {
        const at = U.offsetFrom(loc, yaw, 11, U.rand(-4, 4), U.rand(20, 28));
        U.particle(dim, "zt:sparks", at);
        U.particle(dim, "zt:spark_burst", at, { color: EMBER });
      }
      if (s.t % 60 === 30) U.sound(dim, "zt.golem.creak", loc, 3, 0.6);
      if (C.crossed(s, 224)) {
        setOpen(e, s, false);
        U.sound(dim, "zt.golem.door", loc, 4, 0.8);
        U.tell(dim, loc, 96, "§7The Ultima Iron Golem slams its chest shut.");
      }
      break;
    }
    case ANIM.CYCLONE:
      cyclone(e, s, target, base);
      break;
    case ANIM.CALL: {
      for (const k of [16, 28, 40]) {
        if (C.crossed(s, k)) {
          U.sound(dim, "zt.golem.clang", loc, 4, 0.7 + k / 200);
          U.particle(dim, "zt:spark_burst", U.offsetFrom(loc, yaw, 9, 0, 27), { color: STEEL });
          U.quake(dim, loc, 48, 0.8, 0.3);
        }
      }
      if (C.crossed(s, 64)) call(e, s);
      break;
    }
    case ANIM.AWAKEN: {
      if (C.crossed(s, 24)) U.sound(dim, "zt.golem.creak", loc, 4, 0.8);
      if (C.crossed(s, 70)) {
        U.sound(dim, "zt.golem.clang", loc, 5, 0.6);
        U.sound(dim, "zt.golem.roar", loc, 4, 0.8);
        U.particle(dim, "zt:spark_burst", U.offsetFrom(loc, yaw, 15, 0, 26), { color: STEEL });
        U.quake(dim, loc, 64, 1.5, 0.8);
      }
      break;
    }
    default:
      break;
  }
}

/** The blow iron golems deal, from the ground up: it flings you into the sky. @param {Entity} e @param {any} s @param {Entity | undefined} target @param {number} base */
function uppercut(e, s, target, base) {
  const dim = e.dimension;
  const loc = e.location;
  const f = U.forward(s.yaw);
  const at = U.offsetFrom(loc, s.yaw, 15, 2, 0);
  C.hitZone(e, s, at, 11, -3, 14, base * 1.5, (v) => U.knock(v, f.x, f.z, 1.8, 1.9));
  // (and on up: whoever's over it is hit harder still)
  if (U.isValid(target) && target.location.y - loc.y > 12 && U.dist2D(target.location, loc) < 32) {
    const tl = target.location;
    for (const v of C.victims(e, s, tl, 8)) {
      if (s.hitThisSwing.has(v.id)) continue;
      s.hitThisSwing.add(v.id);
      U.hurt(v, base * 2.5, e);
      U.knock(v, f.x, f.z, 3, 0.9);
    }
    U.particle(dim, "minecraft:huge_explosion_emitter", tl);
  }
  U.particle(dim, "zt:shockwave_dust", at, { radius: 9 });
  U.sound(dim, "zt.golem.throw", at, 4, 0.7);
  U.sound(dim, "zt.titan.slam", at, 2, 1.2);
  U.quake(dim, at, 48, 1.8, 0.5);
}

/** Both fists into the ground: a crater, and a ring of it that runs out over the ground. @param {Entity} e @param {any} s @param {number} base */
function hammer(e, s, base) {
  const dim = e.dimension;
  const loc = e.location;
  const at = U.offsetFrom(loc, s.yaw, 17);
  C.groundPound(e, s, at, 12, base * 3, 3.5);
  U.sound(dim, "zt.golem.clang", at, 5, 0.5);
  U.particle(dim, "zt:sparks", { x: at.x, y: at.y + 1, z: at.z });
  s.rings.push({ at, r: 12, dim });
  // on something harder than itself, its fists ring, and the shock springs the doors of its chest
  if (system.currentTick < (s.warySince ?? -9999) + 700) return;
  const hard = C.findHardBlock(dim, loc, s.yaw, [10, 24], 9, [-2, 1]);
  if (!hard) return;
  s.warySince = system.currentTick;
  breakOpen(e, s, "§e§lCLANG! §r§eIts fists struck something harder than iron, and the doors of its chest sprang open!");
}

/** A ring in the ground runs out from its fists: jump it. @param {Entity} e @param {any} s */
function tickRings(e, s) {
  for (const ring of [...s.rings]) {
    const from = ring.r;
    ring.r += 1.3;
    if (ring.r > 38) s.rings.splice(s.rings.indexOf(ring), 1);
    if (Math.floor(ring.r / 5) > Math.floor(from / 5)) U.particle(ring.dim, "zt:shockwave", ring.at, { radius: ring.r });
    for (const v of C.victims(e, s, ring.at, ring.r + 3)) {
      const d = U.dist2D(v.location, ring.at);
      if (s.ringHits.has(v.id) || d < from - 1 || d > ring.r + 0.5 || Math.abs(v.location.y - ring.at.y) > 5 || !onGround(v)) continue;
      s.ringHits.set(v.id, system.currentTick + 30);
      U.hurt(v, baseDamage(s) * 0.6, e);
      const away = U.sub(v.location, ring.at);
      U.knock(v, away.x, away.z, 0.9, 0.9);
    }
  }
  for (const [id, until] of s.ringHits) if (system.currentTick > until) s.ringHits.delete(id);
}

/** @param {Entity} v */
function onGround(v) {
  try {
    return v.isOnGround;
  } catch {
    return true;
  }
}

/** Worn or held iron: the magnet has a better grip on it. @param {Entity} v */
function ironOn(v) {
  try {
    const eq = v.getComponent("minecraft:equippable");
    if (!eq) return false;
    return ["Head", "Chest", "Legs", "Feet", "Mainhand", "Offhand"].some((slot) =>
      /iron_|chainmail|bucket|shears|shield|anvil|rail|minecart/.test(eq.getEquipment(/** @type {any} */ (slot))?.typeId ?? ""));
  } catch {
    return false;
  }
}

/** It spreads its arms, and everything is dragged in to it, iron first; then its hands meet. @param {Entity} e @param {any} s @param {number} base */
function magnet(e, s, base) {
  const dim = e.dimension;
  const loc = e.location;
  if (C.crossed(s, 12)) {
    s.magnetAt = system.currentTick + 300;
    U.sound(dim, "zt.golem.magnet", loc, 4, 0.7);
  }
  if (s.t >= 16 && s.t < 76 && Math.floor(s.t / 4) > Math.floor(s.prevT / 4)) {
    U.particle(dim, "zt:magnet", U.offsetFrom(loc, s.yaw, 10, 0, 1.5), { radius: 26 });
    for (const v of C.victims(e, s, loc, 42)) {
      const l = v.location;
      const d = U.dist2D(l, loc);
      if (d < 9 || U.bodySize(v).h > 12) continue;
      const iron = ironOn(v);
      U.knock(v, loc.x - l.x, loc.z - l.z, iron ? 0.85 : 0.42, onGround(v) ? 0.12 : 0.02);
      if (iron && v.typeId === "minecraft:player" && s.t < 40) U.actionbar(/** @type {Player} */ (v), "§7It's dragging you in by your §firon§7!");
    }
  }
  if (C.crossed(s, 76)) U.sound(dim, "zt.titan.swing", loc, 4, 0.6);
  if (C.crossed(s, 82)) {
    const at = U.offsetFrom(loc, s.yaw, 16);
    C.hitZone(e, s, at, 13, -3, 24, base * 2.5, (v) => {
      const away = U.sub(v.location, loc);
      U.knock(v, away.x, away.z, 3.6, 1.0);
    });
    U.particle(dim, "zt:shockwave", at, { radius: 26 });
    U.particle(dim, "minecraft:huge_explosion_emitter", U.offsetFrom(loc, s.yaw, 26, 0, 12));
    U.particle(dim, "zt:spark_burst", U.offsetFrom(loc, s.yaw, 26, 0, 14), { color: STEEL });
    U.sound(dim, "zt.golem.clap", at, 5, 0.8);
    U.sound(dim, "zt.golem.clang", at, 4, 0.4);
    U.quake(dim, at, 90, 3, 0.8);
  }
}

/** Its body whirls round on its hips, and the wind of it throws everybody about. @param {Entity} e @param {any} s @param {Entity | undefined} target @param {number} base */
function cyclone(e, s, target, base) {
  const dim = e.dimension;
  const loc = e.location;
  if (C.crossed(s, 4)) {
    s.cycloneAt = system.currentTick + 360;
    U.sound(dim, "zt.golem.creak", loc, 4, 1.1);
  }
  if (s.t < 20 || s.t >= 92) return;
  if (U.isValid(target)) {
    const d = U.dist2D(target.location, loc);
    if (d > 6) C.followGround(e, s, Math.min(0.34, d - 5), U.yawTo(loc, target.location), false);
  }
  if (Math.floor(s.t / 8) > Math.floor(s.prevT / 8)) {
    U.sound(dim, "zt.golem.whirl", loc, 4, 0.7);
    U.particle(dim, "zt:cyclone", loc, { radius: 20 });
    s.hitThisSwing.clear();
    C.hitZone(e, s, loc, 20, -3, 26, base * 0.5, (v) => {
      // round and round, and up
      const out = U.sub(v.location, loc);
      U.knock(v, out.z * 1.2 + out.x * 0.4, -out.x * 1.2 + out.z * 0.4, 1.5, 0.75);
    });
    U.quake(dim, loc, 48, 0.9, 0.5);
    C.trample(e, s);
  }
}

/** Iron golems climb out of the ground round it. @param {Entity} e @param {any} s */
function call(e, s) {
  const dim = e.dimension;
  const loc = e.location;
  s.callAt = system.currentTick + 700;
  U.sound(dim, "zt.golem.roar", loc, 5, 0.7);
  U.particle(dim, "minecraft:knockback_roar_particle", U.offsetFrom(loc, s.yaw, 9, 0, 38));
  U.quake(dim, loc, 72, 1.8, 1.2);
  for (const v of C.victims(e, s, loc, 16)) {
    const away = U.sub(v.location, loc);
    U.knock(v, away.x, away.z, 2.4, 0.6);
  }
  const cap = s.props["zt:enraged"] ? CFG.minionCapEnraged : CFG.minionCap;
  const n = Math.max(0, Math.min(4, cap + 2 - C.countMinionsAt(dim, loc, MINION)));
  for (let i = 0; i < n; i++) C.spawnMinion(dim, MINION, undefined, C.randomAround(e, 12, 20));
  if (n) U.tell(dim, loc, 96, "§f§lThe Ultima Iron Golem calls its golems!");
}

// ------------------------------------------------------------------ iron hail
/** The iron it tore up comes down again: where, is marked a second and more before. @param {Entity} e @param {any} s @param {Entity | undefined} target */
function hail(e, s, target) {
  const dim = e.dimension;
  U.sound(dim, "zt.golem.throw", e.location, 5, 0.5);
  U.sound(dim, "zt.golem.roar", e.location, 3, 1);
  const mid = U.isValid(target) ? target.location : U.offsetFrom(e.location, s.yaw, 30);
  const n = s.props["zt:enraged"] ? 20 : 12;
  for (let i = 0; i < n; i++) {
    // (every third where its prey stands by then, the rest all round)
    const a = Math.random() * Math.PI * 2;
    const r = i % 3 === 0 ? 0 : U.rand(3, 15);
    s.lumps.push({ dim, prey: i % 3 === 0 ? target : undefined, at: { x: mid.x + Math.cos(a) * r, y: mid.y, z: mid.z + Math.sin(a) * r }, wait: 6 + i * 5, t: -1 });
  }
}

const LUMP_FALL = 26;
const LUMP_HEIGHT = 46;
/** @param {Entity} e @param {any} s */
function tickLumps(e, s) {
  for (const l of [...s.lumps]) {
    if (l.t < 0) {
      if (--l.wait > 0) continue;
      l.t = 0;
      if (U.isValid(l.prey) && l.prey.dimension.id === l.dim.id) l.at = { x: l.prey.location.x, y: l.prey.location.y, z: l.prey.location.z };
      const gy = U.groundY(l.dim, l.at.x, l.at.z, l.at.y + 6, 40);
      if (gy !== undefined) l.at.y = gy;
      try {
        l.e = l.dim.spawnEntity(LUMP, { x: l.at.x, y: l.at.y + LUMP_HEIGHT, z: l.at.z });
        l.e.setRotation({ x: 0, y: U.rand(-180, 180) });
      } catch {
        s.lumps.splice(s.lumps.indexOf(l), 1);
        continue;
      }
      U.particle(l.dim, "zt:target_ring", U.onFloor(l.dim, l.at, 0.1), { radius: 4 });
      continue;
    }
    l.t++;
    if (l.t < LUMP_FALL) {
      if (U.isValid(l.e)) {
        // (it falls faster and faster)
        const y = l.at.y + LUMP_HEIGHT * (1 - (l.t / LUMP_FALL) ** 1.6);
        glide(l.e, { x: l.at.x, y, z: l.at.z });
        if (l.t % 3 === 0) U.particle(l.dim, "zt:sparks", l.e.location);
      }
      continue;
    }
    if (l.t === LUMP_FALL) {
      const hit = new Set();
      for (const v of C.victims(e, s, l.at, 18)) {
        if (U.dist2D(v.location, l.at) > 4 + U.bodySize(v).r || Math.abs(v.location.y - l.at.y) > 6 || hit.has(v.id)) continue;
        hit.add(v.id);
        U.hurt(v, baseDamage(s) * 0.7, e);
        const away = U.sub(v.location, l.at);
        U.knock(v, away.x, away.z, 1.3, 0.5);
      }
      U.particle(l.dim, "zt:shockwave_dust", l.at, { radius: 4 });
      U.particle(l.dim, "zt:iron_chips", { x: l.at.x, y: l.at.y + 0.6, z: l.at.z });
      U.sound(l.dim, "zt.golem.lump", l.at, 2.5, U.rand(0.6, 0.8));
      U.quake(l.dim, l.at, 20, 1, 0.3);
    }
    if (l.t > LUMP_FALL + 24) {
      remove(l.e);
      U.particle(l.dim, "zt:iron_chips", { x: l.at.x, y: l.at.y + 0.6, z: l.at.z });
      s.lumps.splice(s.lumps.indexOf(l), 1);
    } else if (U.isValid(l.e)) glide(l.e, l.at);
  }
}

/** Takes something without a mind of its own to a place, smoothly, in a tick. @param {Entity} e @param {Vector3} to */
function glide(e, to) {
  try {
    const v = U.sub(to, e.location);
    e.clearVelocity();
    e.applyImpulse(v);
  } catch {
    /* gone */
  }
}

/** @param {Entity | undefined} e */
function remove(e) {
  try {
    if (U.isValid(e)) e.remove();
  } catch {
    /* ignore */
  }
}

// ------------------------------------------------------------------ rocket fist
/** From a fist's feet to its middle. */
const MID = 3;
/** Out over its prey, held there a moment, then the punch: how far off, for how long, how far through. */
const HOLD = 6.5;
const HOLD_TICKS = 16;
const PUNCH_TICKS = 9;

/** Where a wrist is while it holds that arm out. @param {Entity} e @param {any} s @param {number} side */
function wrist(e, s, side) {
  return U.offsetFrom(e.location, s.yaw, 24, side * 14, 29);
}

/** @param {any} s @param {Entity} e */
function showFists(e, s) {
  const away = s.fists.reduce((/** @type {number} */ n, /** @type {any} */ f) => n | (f.side > 0 ? 1 : 2), 0);
  C.prop(e, s, "zt:fists", away);
}

/** @param {Entity} e @param {any} s @param {number} side @param {Entity | undefined} target */
function launch(e, s, side, target) {
  const dim = e.dimension;
  if (!U.isValid(target)) return;
  const at = wrist(e, s, side);
  let fist;
  try {
    fist = dim.spawnEntity(FIST, { x: at.x, y: at.y - MID, z: at.z });
    fist.setRotation({ x: 0, y: s.yaw });
  } catch (err) {
    C.warn("fist: " + err);
    return;
  }
  s.fists.push({ e: fist, side, stage: "out", t: 0, target, hits: new Set(), yaw: s.yaw, props: {} });
  showFists(e, s);
  U.sound(dim, "zt.golem.rocket", at, 5, 0.8);
  U.particle(dim, "minecraft:huge_explosion_emitter", at);
  U.particle(dim, "zt:sparks", at);
  U.quake(dim, e.location, 56, 1.6, 0.5);
}

/** Every fist in the air, a tick on. @param {Entity} e @param {any} s @param {number} fury */
function tickFists(e, s, fury) {
  if (!s.fists.length) return;
  const dim = e.dimension;
  const firing = s.anim === ANIM.ROCKET || s.anim === ANIM.BOTH;
  for (const f of [...s.fists]) {
    if (!U.isValid(f.e) || f.e.dimension.id !== dim.id) {
      s.fists.splice(s.fists.indexOf(f), 1);
      showFists(e, s);
      continue;
    }
    f.t++;
    const at = U.add(f.e.location, { x: 0, y: MID, z: 0 });
    if (f.stage !== "back" && f.stage !== "sent" && (!firing || !U.isValid(f.target) || f.target.dimension.id !== dim.id || f.t > 110)) stage(f, "back");
    if (f.stage === "out" || f.stage === "draw") {
      const size = U.bodySize(f.target);
      const aim = { x: f.target.location.x, y: f.target.location.y + (size.h > 6 ? size.h * 0.6 : Math.min(size.h, 2) * 0.5 + 1.4), z: f.target.location.z };
      const line = U.sub(aim, at);
      const hold = HOLD + size.r;
      if (f.stage === "out") {
        const left = U.len(line) - hold;
        const step = Math.min(1.5 * (fury > 1 ? 1.2 : 1), Math.max(0.2, left));
        point(f, line);
        fly(f, U.add(at, U.scale(U.norm(line), step)));
        if (f.t % 2 === 0) U.particle(dim, "zt:fist_trail", at);
        if (left < 1.5) {
          stage(f, "draw");
          U.sound(dim, "zt.golem.creak", at, 2.5, 1.3);
        }
      } else {
        // it hangs before you, shivering, draws back... (now's the time to hit it)
        point(f, line);
        const back = hold + 3.2 * Math.sin((Math.min(1, f.t / HOLD_TICKS) * Math.PI) / 2);
        const dir = U.norm({ x: line.x, y: Math.max(-0.5, Math.min(0.5, line.y / Math.max(1, U.len(line)))) * U.len(line), z: line.z });
        fly(f, U.add(U.sub(aim, U.scale(dir, back)), { x: U.rand(-0.12, 0.12), y: U.rand(-0.12, 0.12), z: U.rand(-0.12, 0.12) }));
        if (f.t % 4 === 0) U.particle(dim, "zt:sparks", at);
        if (f.t >= (fury > 1 ? HOLD_TICKS - 5 : HOLD_TICKS)) {
          f.dir = U.norm(U.sub(aim, at));
          stage(f, "punch");
          U.sound(dim, "zt.titan.swing", at, 3, 1);
        }
      }
    } else if (f.stage === "punch") {
      fly(f, U.add(at, U.scale(f.dir, 1.9)));
      U.particle(dim, "zt:fist_trail", at);
      punch(e, s, f, at);
      if (f.t >= PUNCH_TICKS) stage(f, "back");
    } else {
      // home: onto its wrist, or into its chest
      const sent = f.stage === "sent";
      const goal = sent ? U.offsetFrom(e.location, s.yaw, 9, 0, 27) : wrist(e, s, f.side);
      const line = U.sub(goal, at);
      const left = U.len(line);
      if (sent) point(f, line);
      fly(f, U.add(at, U.scale(U.norm(line), Math.min(left, sent ? 2.6 : 2.1))));
      if (f.t % 2 === 0) U.particle(dim, sent ? "zt:sparks" : "zt:fist_trail", at);
      if (left > (sent ? 5 : 2.5) && f.t < 160) continue;
      remove(f.e);
      s.fists.splice(s.fists.indexOf(f), 1);
      showFists(e, s);
      U.sound(dim, "zt.golem.clang", at, 4, sent ? 0.5 : 0.9);
      if (!sent) continue;
      U.particle(dim, "minecraft:huge_explosion_emitter", goal);
      // (before they're open: it's the doors that take this one)
      U.hurt(e, CFG.fistBack, undefined);
      if (!U.isValid(e) || (e.getComponent("minecraft:health")?.currentValue ?? 0) <= 0) return;
      breakOpen(e, s, "§e§lCLANG! §r§eIts own fist smashed the doors of its chest open!");
    }
  }
}

/** @param {any} f @param {string} to */
function stage(f, to) {
  f.stage = to;
  f.t = 0;
  try {
    f.e.setProperty("zt:home", to === "back");
    f.e.setProperty("zt:held", to === "draw");
  } catch {
    /* ignore */
  }
}

/** Knuckles first. @param {any} f @param {Vector3} dir */
function point(f, dir) {
  const flat = Math.sqrt(dir.x * dir.x + dir.z * dir.z);
  const yaw = (Math.atan2(-dir.x, dir.z) * 180) / Math.PI;
  const pitch = Math.round((Math.atan2(-dir.y, flat) * 180) / Math.PI);
  try {
    f.e.setRotation({ x: 0, y: yaw });
    if (f.props.pitch !== pitch) {
      f.props.pitch = pitch;
      f.e.setProperty("zt:pitch", Math.max(-90, Math.min(90, pitch)));
    }
  } catch {
    /* ignore */
  }
}

/** @param {any} f @param {Vector3} middle where its middle is to be, next tick */
function fly(f, middle) {
  glide(f.e, { x: middle.x, y: middle.y - MID, z: middle.z });
}

/** @param {Entity} e @param {any} s @param {any} f @param {Vector3} at */
function punch(e, s, f, at) {
  const dim = e.dimension;
  for (const v of C.victims(e, s, at, 48)) {
    if (f.hits.has(v.id)) continue;
    const size = U.bodySize(v);
    const l = v.location;
    if (U.dist2D(l, at) > 4 + size.r || at.y - 4 > l.y + size.h || at.y + 4 < l.y) continue;
    f.hits.add(v.id);
    U.hurt(v, baseDamage(s) * 2, e);
    U.knock(v, f.dir.x, f.dir.z, 4, 0.9);
    U.particle(dim, "minecraft:huge_explosion_emitter", at);
    U.sound(dim, "zt.golem.throw", at, 4, 0.8);
    U.sound(dim, "zt.titan.slam", at, 2, 1.3);
    U.quake(dim, at, 32, 1.5, 0.4);
  }
}

/** Somebody hit a fist in the air, by hand or with a shot: back into its chest it goes. @param {Entity} fist @param {Entity | undefined} by */
export function onFistStruck(fist, by) {
  for (const s of C.titans.values()) {
    const f = s.fists?.find((/** @type {any} */ o) => o.e.id === fist.id);
    if (!f) continue;
    if (f.stage === "back" || f.stage === "sent") return;
    const at = U.add(fist.location, { x: 0, y: MID, z: 0 });
    f.by = by;
    stage(f, "sent");
    U.particle(fist.dimension, "zt:spark_burst", at, { color: STEEL });
    U.particle(fist.dimension, "zt:shockwave", at, { radius: 5 });
    U.sound(fist.dimension, "zt.golem.clang", at, 3, 1.3);
    if (by?.typeId === "minecraft:player") U.actionbar(/** @type {Player} */ (by), "§a§lYou knocked its fist back at it!");
    return;
  }
}

/** The doors of its chest burst open, and it reels. @param {Entity} e @param {any} s @param {string} text */
function breakOpen(e, s, text) {
  const dim = e.dimension;
  const loc = e.location;
  C.startAnim(e, s, ANIM.STUN);
  setOpen(e, s, true);
  s.rings = [];
  U.sound(dim, "zt.golem.door", loc, 5, 0.5);
  U.sound(dim, "zt.golem.hurt", loc, 5, 0.5);
  U.quake(dim, loc, 80, 2.5, 1);
  U.tell(dim, loc, 128, text + " §aIts §6molten core§a lies bare: everything hurts it four times as much for the next 11 seconds!");
}

/** Down on one knee, its chest open, it mends itself; hurt it enough, and it breaks down instead. @param {Entity} e @param {any} s */
function mend(e, s) {
  const dim = e.dimension;
  const loc = e.location;
  const health = e.getComponent("minecraft:health");
  if (C.crossed(s, 2)) {
    s.mendAt = system.currentTick + CFG.mendRest;
    s.mendHurt = 0;
    s.mendHp = undefined;
  }
  if (C.crossed(s, 18)) U.sound(dim, "zt.titan.fall", loc, 2, 1.2);
  if (C.crossed(s, 24)) {
    setOpen(e, s, true);
    U.sound(dim, "zt.golem.door", loc, 5, 0.7);
    U.tell(dim, loc, 96, "§6The Ultima Iron Golem opens its chest to mend itself! §eIts core is bare: hit it hard, and it breaks down.");
  }
  if (s.t > CFG.mend[0] && s.t < CFG.mend[1] && health) {
    const now = health.currentValue;
    // (what it has lost since the last tick, over what it healed then)
    if (s.mendHp !== undefined && now < s.mendHp - 0.5) s.mendHurt += s.mendHp - now;
    if (s.mendHurt >= CFG.mendBreak) {
      breakOpen(e, s, "§e§lIt breaks down! §r§eYou hurt it too much for it to mend itself.");
      return;
    }
    const next = Math.min(CFG.maxHp, now + CFG.mendHeal * (s.t - s.prevT));
    C.setHealth(e, next, CFG.maxHp);
    s.mendHp = next;
    if (Math.floor(s.t / 10) > Math.floor(s.prevT / 10)) {
      U.particle(dim, "zt:spark_burst", U.offsetFrom(loc, s.yaw, 12, U.rand(-3, 3), U.rand(14, 22)), { color: EMBER });
      U.sound(dim, "zt.golem.mend", loc, 3, U.rand(0.6, 0.8));
    }
  }
  if (C.crossed(s, 146)) {
    setOpen(e, s, false);
    U.sound(dim, "zt.golem.door", loc, 5, 0.9);
  }
}

// =============================================================================
// every tick
// =============================================================================
/** @param {Entity} e @param {any} s @param {Entity | undefined} target @param {number} fury */
function everyTick(e, s, target, fury) {
  tickFists(e, s, fury);
  tickLumps(e, s);
  tickRings(e, s);
  const tick = system.currentTick;
  if (tick % 10 === 0) {
    // (its eyes turn red)
    C.prop(e, s, "zt:angry", !!target);
    // it cracks as it's worn down, a quarter of its health at a time
    const hp = e.getComponent("minecraft:health")?.currentValue ?? CFG.maxHp;
    const cracks = Math.max(0, Math.min(3, 3 - Math.floor((hp - 1) / (CFG.maxHp / 4))));
    if (cracks > (s.props["zt:cracks"] ?? 0)) {
      U.sound(e.dimension, "zt.golem.crack", e.location, 5, 0.5);
      U.particle(e.dimension, "zt:iron_chips", U.offsetFrom(e.location, s.yaw, 6, 0, 26));
    }
    C.prop(e, s, "zt:cracks", cracks);
  }
  // it can't be troubled to swing at zombies: with nothing better to do, it treads on them
  if (!target && s.anim === ANIM.NONE && tick % 80 === 0 && C.victims(e, s, e.location, 11).length) C.startAnim(e, s, ANIM.STOMP);
}

/** Every second: grudges run out, and stray fists and lumps are cleared away. @param {number} tick */
function housekeeping(tick) {
  const now = system.currentTick;
  for (const [id, until] of [...foes]) if (now > until) forgive(id, true);
  for (const p of world.getAllPlayers()) {
    try {
      if (p.hasTag(FOE) && !foes.has(p.id)) p.removeTag(FOE);
    } catch {
      /* ignore */
    }
  }
  if (tick % 100 !== 0) return;
  const inUse = new Set();
  for (const s of C.titans.values()) for (const f of [...(s.fists ?? []), ...(s.lumps ?? [])]) if (f.e) inUse.add(f.e.id);
  for (const id of ["overworld", "nether", "the_end"]) {
    try {
      const dim = world.getDimension(id);
      for (const type of [FIST, LUMP]) for (const o of dim.getEntities({ type })) if (!inUse.has(o.id)) o.remove();
      for (const b of dim.getEntities({ type: "zt:player", tags: [FOE] })) if (!foes.has(b.id)) b.removeTag(FOE);
    } catch {
      /* ignore */
    }
  }
}

/** Its golems strike as iron golems do: up you go. @param {Entity} v */
export function onMinionHit(v) {
  U.knock(v, 0, 0, 0, 0.55);
}

// =============================================================================
// its end (corpse entity, 300 ticks): it sinks to its knees, its chest falls
// open, its fire goes out, and it goes over like a tower
// =============================================================================
const LOOT = /** @type {Array<[string, number, number]>} */ ([
  ["minecraft:iron_block", 24, 48],
  ["minecraft:iron_ingot", 64, 128],
  ["minecraft:gold_ingot", 24, 48],
  ["minecraft:poppy", 16, 32],
  ["minecraft:vine", 8, 24],
  ["minecraft:emerald", 16, 32],
  ["minecraft:diamond", 16, 32],
  ["minecraft:netherite_scrap", 4, 8],
]);

/** @param {any} c */
function corpseTick(c) {
  const dim = c.entity.dimension;
  const loc = c.loc;
  const yaw = c.yaw;
  const t = c.t;
  if (t === 1) {
    U.sound(dim, "zt.golem.death", loc, 5, 0.5);
    U.sound(dim, "zt.golem.creak", loc, 5, 0.5);
    U.quake(dim, loc, 80, 1.2, 1.5);
  }
  if (t === 50 || t === 60) {
    U.sound(dim, t === 50 ? "zt.titan.fall" : "zt.golem.door", loc, 5, 0.8);
    U.particle(dim, "zt:shockwave_dust", loc, { radius: 12 });
    U.quake(dim, loc, 72, 2, 0.6);
  }
  if (t > 60 && t < 110 && t % 8 === 0) U.particle(dim, "zt:sparks", U.offsetFrom(loc, yaw, 11, U.rand(-3, 3), U.rand(14, 20)));
  if (t === 96) U.sound(dim, "zt.golem.creak", loc, 5, 0.4);
  if (t === 128) {
    U.sound(dim, "zt.titan.fall", loc, 5, 0.8);
    U.sound(dim, "zt.golem.clang", U.offsetFrom(loc, yaw, 20), 5, 0.4);
    U.sound(dim, "zt.titan.slam", U.offsetFrom(loc, yaw, 20), 5, 0.5);
    U.quake(dim, loc, 140, 4, 1.8);
    for (let d = 2; d <= 42; d += 5) U.particle(dim, "zt:shockwave_dust", U.offsetFrom(loc, yaw, d), { radius: 9 });
    U.particle(dim, "zt:shockwave", U.offsetFrom(loc, yaw, 20), { radius: 32 });
    const a = U.offsetFrom(loc, yaw, 0);
    const b = U.offsetFrom(loc, yaw, 42);
    for (const v of U.livingAround(dim, U.offsetFrom(loc, yaw, 20), 30, { excludeFamilies: ["zt_golem", "inanimate"] })) {
      if (U.isValid(v) && (U.distToSegment({ x: v.location.x, y: loc.y, z: v.location.z }, a, b) > 9 || U.bodySize(v).h > 12)) continue;
      U.hurt(v, 6, undefined, "fallingBlock");
      const r = U.rightOf(yaw);
      const side = (v.location.x - loc.x) * r.x + (v.location.z - loc.z) * r.z >= 0 ? 1 : -1;
      U.knock(v, r.x * side, r.z * side, 2.2, 0.7);
    }
  }
  if (t > 150 && t < 290 && t % 10 === 0) {
    const p = U.offsetFrom(loc, yaw, U.rand(2, 40), U.rand(-8, 8), U.rand(1, 6));
    U.particle(dim, t % 20 === 0 ? "minecraft:huge_explosion_emitter" : "zt:iron_chips", p);
    if (t % 30 === 0) U.sound(dim, "zt.golem.crack", p, 3, 0.7);
    for (let i = 0; i < 4; i++) {
      try {
        dim.spawnEntity("minecraft:xp_orb", U.offsetFrom(loc, yaw, U.rand(4, 38), U.rand(-6, 6), 9));
      } catch {
        /* ignore */
      }
    }
  }
}

// =============================================================================
// the type definition titan.js runs
// =============================================================================
export const ULTIMA_GOLEM = {
  id: "zt:ultima_iron_golem",
  name: "Ultima Iron Golem",
  color: "§f",
  corpse: "zt:ultima_iron_golem_corpse",
  minion: MINION,
  /** whose side it's on, whom its blows never land on, and how it stands up to the other titans (titan.js) */
  side: "golems",
  spares: ["zt_golem", "inanimate"],
  mayHurt,
  might: 4,
  bulk: 3,
  cfg: CFG,
  duration: DURATION,
  trackUntil: TRACK_UNTIL,
  /** as fast as ever when it's furious: what gives you your chance */
  steady: new Set([ANIM.STUN, ANIM.MEND]),
  snd: {
    step: "zt.golem.step", slam: "zt.titan.slam", roar: "zt.golem.roar", fall: "zt.titan.fall",
    quake: "zt.titan.quake", ambient: "zt.golem.ambient",
  },
  wakeText: "§7It watches over you: it hunts §fmonsters and titans§7, and won't lay a hand on you §cunless you strike it§7, its golems or a villager.",
  enragedText: "Its cracks glow with molten iron: it's faster, and fires both its fists.",
  /** a golem saved in the middle of something starts again, whole @param {Entity} e @param {any} s */
  init(e, s) {
    s.fists = [];
    s.lumps = [];
    s.rings = [];
    s.ringHits = new Map();
    s.open = false;
    for (const [id, v] of /** @type {[string, boolean | number][]} */ ([["zt:open", false], ["zt:fists", 0]])) {
      s.props[id] = v;
      try {
        e.setProperty(id, v);
      } catch {
        /* ignore */
      }
    }
  },
  /** @param {Entity} e @param {any} s */
  onBirthStart(e, s) {
    setOpen(e, s, false);
    C.prop(e, s, "zt:cracks", 0);
  },
  baseDamage,
  pickTarget,
  chooseAttack,
  runAttack,
  everyTick,
  onHurt,
  /** @param {Entity} e @param {any} s @param {number} ended */
  onAttackEnd(e, s, ended) {
    if (ended === ANIM.STUN || ended === ANIM.MEND) setOpen(e, s, false);
  },
  /** how much more everything hurts it just now (its damage sensor) @param {any} s */
  soft: (s) => (s.open ? 4 : 1),
  /** no healing with its chest open but what it does itself @param {any} s */
  canRegen(s) {
    return !s.open;
  },
  housekeeping,
  /** what it had in the air goes with it @param {Entity} corpse_ @param {any} s */
  corpseInit(corpse_, s) {
    for (const f of [...s.fists, ...s.lumps]) remove(f.e);
  },
  corpseSeq: { lootTick: 170, endTick: 300, lootAhead: 20, tick: corpseTick },
  loot() {
    return C.rollLoot(LOOT);
  },
};
