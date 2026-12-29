// The dead that fight for a player: those the Necromancer's Staff calls up (staff.js), and those of
// the Dreaded Staff (dreaded_staff.js). Circles of light open round the player, and they climb out of
// them. They're tame, as a wolf is (how they behave is in their data: gen_staff.py, loyal), and they
// stay till their time's up, or till their player falls, leaves, or goes to another dimension: then
// they crumble. How their arrows fly is here too: past everyone they shouldn't hurt.
import { system } from "@minecraft/server";
import * as Bullets from "./bullets.js";
import { spared } from "./everest.js";
import * as Necro from "./necromancer.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

/** What an ally's bow looses, before it's swapped for an arrow flown from here. */
export const SHOT = "zt:soul_shot";
/** What a staff and its allies may hurt: not players, pets, villagers or golems, nor each other. @param {Entity} e */
export const foe = (e) => !spared(e);

/**
 * raise: who rises, one from each circle; near, far: how far from the player (blocks); riseAfter: how long after the
 * circles open (ticks); life: how long they stay; cap: how many one player may have; leash: left further
 * behind than this, they're brought along; arrowSpeed (blocks a tick), arrowDamage: their archers'
 * @typedef {{ raise: string[], near: number, far: number, riseAfter: number, life: number, cap: number, leash: number,
 *   arrowSpeed: number, arrowDamage: number }} Terms
 */
/**
 * kinds: by their ids, what each is called, what it holds, and how big its circle is; color: of their names;
 * hue: the light they come in; spark: what comes off them as their time runs out, and where an arrow hits; arrow: what their arrows are
 * @typedef {{ kinds: Record<string, { name: string, holds?: string, circle?: number }>, color: string, hue: Necro.Hue, spark: string, arrow: string }} Looks
 */

/** Every staff's. @type {Band[]} */
const bands = [];

/** One staff's dead, whoever's they are. */
export class Band {
  /** @param {Terms} terms @param {Looks} looks */
  constructor(terms, looks) {
    this.terms = terms;
    this.looks = looks;
    /** Circles with the dead still to climb out of them. @type {{ p: Player, dim: Dimension, spots: Vector3[], at: number }[]} */
    this.rising = [];
    /**
     * Every one up: entity id -> whose it is, and when its time's up. bound: it's tame (until it is, it's tried again).
     * @type {Map<string, { e: Entity, owner: string, until: number, bound: boolean }>}
     */
    this.allies = new Map();
    bands.push(this);
  }

  /** The circles open round a player. @param {Player} p @param {number} now @returns {boolean} false: there's nowhere for them to rise */
  call(p, now) {
    const { raise, near, far, riseAfter } = this.terms;
    const { kinds, hue } = this.looks;
    const dim = p.dimension;
    const l = p.location;
    const eyes = p.getHeadLocation();
    const mid = { x: l.x, y: U.groundY(dim, l.x, l.z, l.y + 0.5, 16) ?? l.y, z: l.z };
    /** @type {Vector3[]} */
    const spots = [];
    const apart = (/** @type {Vector3} */ at) => spots.every((o) => U.dist2D(o, at) >= 1.6);
    const seen = (/** @type {Vector3} */ at) => U.clearLine(dim, eyes, { x: at.x, y: at.y + 1, z: at.z });
    for (let i = 0; i < raise.length; i++) {
      const at = U.freeSpot(dim, mid, near, far, { ok: (o) => apart(o) && seen(o), span: 3 }) ?? U.freeSpot(dim, mid, 0, far, { ok: apart, span: 3 });
      if (at) spots.push(at);
    }
    // (hemmed in, on a stair, on a carpet: where they stand themselves will do)
    if (!spots.length && p.isOnGround) spots.push({ x: l.x, y: l.y, z: l.z });
    if (!spots.length) return false;
    spots.forEach((at, i) => Necro.circle(dim, at, kinds[raise[i]].circle ?? 1.1, hue));
    this.rising.push({ p, dim, spots, at: now + riseAfter });
    return true;
  }

  /** One of them climbs out of its circle. @param {Dimension} dim @param {Vector3} at @param {string} type @param {Player} p @param {number} tick */
  up(dim, at, type, p, tick) {
    const { kinds, color, hue } = this.looks;
    const kind = kinds[type];
    let e;
    try {
      e = dim.spawnEntity(type, at);
      e.nameTag = `${color}${p.name}'s ${kind.name}`;
      e.setRotation({ x: 0, y: p.getRotation().y });
    } catch {
      if (!e) return;
    }
    this.allies.set(e.id, { e, owner: p.id, until: tick + this.terms.life, bound: bind(e, p) });
    U.particle(dim, hue.burst, { x: at.x, y: at.y + 0.9, z: at.z });
    const it = e;
    const { holds } = kind;
    if (holds) {
      system.runTimeout(() => {
        if (U.isValid(it)) Necro.equip(it, [["slot.weapon.mainhand", holds]]);
      }, 2);
    }
  }

  /** Lets a player's go: all but the newest few. @param {string} id @param {number} [keep] */
  dismiss(id, keep = 0) {
    const theirs = [...this.allies].filter(([, a]) => a.owner === id);
    for (const [k, a] of theirs.slice(0, Math.max(0, theirs.length - keep))) {
      this.allies.delete(k);
      Necro.crumble(a.e);
    }
    if (!keep) this.rising = this.rising.filter((r) => r.p.id !== id);
  }

  /** @param {number} tick @param {Player[]} people */
  tick(tick, people) {
    if (this.rising.length) {
      const now = this.rising.filter((r) => tick >= r.at);
      this.rising = this.rising.filter((r) => tick < r.at);
      for (const { p, dim, spots } of now) {
        if (!U.isValid(p) || p.dimension.id !== dim.id) continue;
        this.terms.raise.forEach((type, i) => this.up(dim, spots[i % spots.length], type, p, tick));
        this.dismiss(p.id, this.terms.cap);
      }
    }
    if (tick % 40 === 21) this.scan(tick, people);
    if (this.allies.size && tick % 10 === 0) this.mind(tick, people);
  }

  /** Each of them: gone with its time or with its player, brought along when it's left behind. @param {number} tick @param {Player[]} people */
  mind(tick, people) {
    const { hue, spark } = this.looks;
    for (const [id, a] of [...this.allies]) {
      if (!U.isValid(a.e)) {
        this.allies.delete(id);
        continue;
      }
      const p = people.find((o) => o.id === a.owner);
      if (tick >= a.until || !p || !living(p) || p.dimension.id !== a.e.dimension.id) {
        this.allies.delete(id);
        Necro.crumble(a.e);
        continue;
      }
      if (!a.bound) a.bound = bind(a.e, p);
      const l = a.e.location;
      if (U.len(U.sub(p.location, l)) > this.terms.leash) {
        const at = U.freeSpot(a.e.dimension, p.location, 1.5, 4, { span: 3 });
        if (at) {
          U.particle(a.e.dimension, hue.burst, { x: l.x, y: l.y + 1, z: l.z });
          try {
            a.e.teleport(at);
            U.particle(a.e.dimension, hue.burst, { x: at.x, y: at.y + 1, z: at.z });
          } catch {
            /* it stays where it is */
          }
        }
      }
      // (its last few seconds show)
      if (a.until - tick <= 80) U.particle(a.e.dimension, spark, U.centerOf(a.e));
    }
  }

  /** Finds any the world was loaded with, or that came by a command: they're their tamer's, or whoever's nearest. @param {number} tick @param {Player[]} people */
  scan(tick, people) {
    const done = new Set();
    for (const p of people) {
      const dim = p.dimension;
      if (done.has(dim.id)) continue;
      done.add(dim.id);
      for (const type of Object.keys(this.looks.kinds)) {
        for (const e of dim.getEntities({ type })) {
          if (this.allies.has(e.id) || !living(e)) continue;
          let owner;
          try {
            owner = e.getComponent("minecraft:tameable")?.tamedToPlayerId;
          } catch {
            owner = undefined;
          }
          owner ??= dim.getPlayers({ location: e.location, maxDistance: 16, closest: 1 })[0]?.id;
          this.allies.set(e.id, { e, owner: owner ?? "", until: tick + this.terms.life, bound: false });
        }
      }
    }
  }
}

/** Makes one theirs: it follows them, and fights their enemies. @param {Entity} e @param {Player} p @returns {boolean} whether it's tame now */
function bind(e, p) {
  let tame = false;
  try {
    const t = e.getComponent("minecraft:tameable");
    if (t && !t.isTamed) t.tame(p);
    tame = !!t?.isTamed;
  } catch {
    tame = false;
  }
  try {
    e.triggerEvent("zt:bind");
  } catch {
    /* ignore */
  }
  return tame;
}

/** @param {Entity} e */
function living(e) {
  try {
    return (e.getComponent("minecraft:health")?.currentValue ?? 0) > 0;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- their arrows
/** Whose band an archer is of. @param {Entity | undefined} archer */
function bandOf(archer) {
  let type;
  try {
    type = archer?.typeId;
  } catch {
    type = undefined;
  }
  return bands.find((b) => type !== undefined && type in b.looks.kinds) ?? bands[0];
}

/** One of them loosed its bow: the shot becomes an arrow of light flown from here, at what it was loosed at. @param {Entity} shot */
export function onShot(shot) {
  let owner;
  let at;
  let v;
  let dim;
  try {
    owner = shot.getComponent("minecraft:projectile")?.owner;
    at = shot.location;
    v = shot.getVelocity();
    dim = shot.dimension;
  } catch {
    return;
  }
  try {
    shot.remove();
  } catch {
    /* ignore */
  }
  const by = owner && U.isValid(owner) ? owner : undefined;
  const { terms, looks } = bandOf(by);
  const dir = Bullets.aimed(dim, looks.arrow, at, v, by, { hits: foe, likely: (e) => e.matches({ families: ["monster"] }) });
  if (dir) Bullets.fire(dim, looks.arrow, at, dir, terms.arrowSpeed, by, terms.arrowDamage, { pop: looks.spark, points: true, hits: foe });
}
/** A shot that landed before it was swapped (so close that it hit at once) hurts all the same. @param {Dimension} dim @param {Vector3} at @param {Entity} [hit] @param {Entity} [source] */
export function onShotHit(dim, at, hit, source) {
  const { terms, looks } = bandOf(source);
  U.particle(dim, looks.spark, at);
  if (hit && U.isValid(hit) && foe(hit)) U.hurt(hit, terms.arrowDamage, source);
}
