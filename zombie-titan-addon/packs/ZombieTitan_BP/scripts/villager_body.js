// A Smart Villager's body: the game's own villager, with its own goals held back (villager_v2.json:
// zt:smart). It walks where its mind sends it, by the paths where there are paths and round the
// fields, opens doors and shuts them behind it, turns its head to what it looks at, holds its tools and
// works with its arms. Its mind (villager_mind.js) and its work (villager_jobs.js and the others) say what
// it does; this runs every tick.
//
// What goes over several ticks is a generator: `yield n` waits that many ticks (1 if it's left out).
import { ItemStack, system } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as D from "./bot_data.js";
import * as P from "./bot_path.js";
import * as U from "./util.js";
import * as V from "./villager_data.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("@minecraft/server").Dimension} Dimension */

/** How fast they go, blocks a tick: about, with somewhere to be, late, and for their lives. */
export const SPEED = { stroll: 0.1, walk: 0.135, hurry: 0.185, run: 0.245 };
/** How hard to push to go that fast (they find it out as they walk; shared by all of them). */
export const PUSH = { ground: 1 };
const DEG = Math.PI / 180;
export const EYE = 1.62;
const FACING = ["south", "west", "north", "east"];

/** What walking on each kind of ground (or through it) costs them besides the walk, in sixteenths of a block. @param {string} id */
export function toll(id) {
  if (id === "minecraft:air" || id === "minecraft:grass_path") return 0;
  if (id in V.CROPS || id === "minecraft:farmland") return 42;
  if (id === "minecraft:bed" || id === "minecraft:hay_block") return 90;
  if (D.blockInfo(id).kind === "pass") return /torch|lantern|flower_pot|candle/.test(id) ? 30 : 1;
  if (/^minecraft:(grass_block|dirt|podzol|sand|red_sand|snow|moss_block|coarse_dirt|mycelium)$/.test(id)) return 7;
  // (nobody walks over the tables)
  if (V.SITE_OF.has(id) || /chest|bookshelf|furnace|cactus|magma|leaves/.test(id)) return 70;
  return 2;
}

/** The body of somebody who's just been met. @param {Entity} entity @returns {Record<string, any>} */
export function bodyOf(entity) {
  const r = entity.getRotation();
  return {
    entity, phase: Math.floor(Math.random() * 20), yaw: r.y, headYaw: r.y, headPitch: 0, props: {}, pose: 0, act: 0, mood: 0, holding: undefined,
    move: undefined, look: undefined, glance: undefined, still: 0, onGround: true, inWater: false, blocked: new Map(), child: false, swingN: 0,
  };
}

// ---------------------------------------------------------------- where it is
/** @param {any} v */
export const eye = (v) => {
  const l = v.entity.location;
  return { x: l.x, y: l.y + (v.pose === 2 ? 0.3 : v.pose === 3 ? 1.1 : v.child ? 0.85 : EYE), z: l.z };
};
/** The block it stands in (on a path, a slab or a carpet its feet are a little into the one below). @param {any} v */
export function footing(v) {
  const l = v.entity.location;
  const dim = v.entity.dimension;
  const f = B.blockPos(l);
  if (l.y - f.y > 0.05 && D.isFloor(B.idAt(dim, f))) f.y++;
  if (!v.onGround && !v.inWater) {
    for (let k = 0; k < 3; k++) {
      const under = D.blockInfo(B.idAt(dim, { ...f, y: f.y - 1 })).kind;
      if (under !== "air" && under !== "pass") break;
      f.y--;
    }
  }
  return f;
}
/** Is there room to stand at a block: ground under it, and nothing in it or over it? @param {Dimension} dim @param {Vector3} p */
export function roomAt(dim, p) {
  return D.isPassable(B.idAt(dim, p)) && D.isPassable(B.idAt(dim, { x: p.x, y: p.y + 1, z: p.z })) && D.isFloor(B.idAt(dim, { x: p.x, y: p.y - 1, z: p.z })) &&
    D.blockInfo(B.idAt(dim, p)).kind !== "danger";
}
/** Is it within r of the middle of a block (the height counts for less)? @param {any} v @param {Vector3} p @param {number} [r] */
export function near(v, p, r = 1) {
  const l = v.entity.location;
  return Math.hypot(l.x - Math.floor(p.x) - 0.5, l.z - Math.floor(p.z) - 0.5) <= r && Math.abs(l.y - p.y) <= Math.max(1.6, r);
}

// ---------------------------------------------------------------- what's seen of it
/** What it's seen doing (V.ACTS). @param {any} v @param {string} name */
export function setAct(v, name) {
  const n = Math.max(0, V.ACTS.indexOf(name));
  if (v.act === n) return;
  v.act = n;
  U.signal(v.entity, "zt:act", "zt:act", n);
}
/** How it holds itself (V.POSES). @param {any} v @param {string} name */
export function setPose(v, name) {
  const n = Math.max(0, V.POSES.indexOf(name));
  if (v.pose === n) return;
  v.pose = n;
  B.prop(v, "zt:pose", n);
}
/** How it looks to feel (V.MOODS). @param {any} v @param {string} name */
export function setMood(v, name) {
  const n = Math.max(0, V.MOODS.indexOf(name));
  if (v.mood === n) return;
  v.mood = n;
  B.prop(v, "zt:mood", n);
}
/** Swing its arm: a blow, or a block broken or laid. @param {any} v */
export function swing(v) {
  v.swingN = (v.swingN + 1) % 8;
  B.prop(v, "zt:swing", v.swingN);
}
/** What it has in its hand (nothing if it's left out). @param {any} v @param {string} [id] */
export function hold(v, id) {
  if (v.holding === id) return;
  // (a child's hands are in its sleeves)
  if (v.child && id) return;
  v.holding = id;
  const e = v.entity;
  try {
    const eq = e.getComponent("minecraft:equippable");
    if (eq) {
      eq.setEquipment(/** @type {any} */ ("Mainhand"), id ? new ItemStack(id, 1) : undefined);
      return;
    }
  } catch {
    /* not in this version: the command, then */
  }
  try {
    e.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${id ?? "air"}`);
  } catch {
    /* empty hands, then */
  }
}

// ---------------------------------------------------------------- what its mind asks of it
/** Look at a place for a while (prio: the higher wins until its time's up). @param {any} v @param {Vector3} p @param {number} [ticks] @param {number} [prio] */
export function lookAt(v, p, ticks = 30, prio = 1) {
  const now = system.currentTick;
  if (v.look && v.look.until > now && v.look.prio > prio) return;
  v.look = { p: { x: p.x, y: p.y, z: p.z }, until: now + ticks, prio };
}
/** Look somebody in the face. @param {any} v @param {Entity} e @param {number} [ticks] @param {number} [prio] */
export function lookAtEntity(v, e, ticks = 30, prio = 1) {
  try {
    lookAt(v, e.getHeadLocation(), ticks, prio);
    v.look.entity = e;
  } catch {
    /* gone */
  }
}
/** Walk straight to a place nearby. @param {any} v @param {Vector3} to @param {{speed?: number, tol?: number, go?: boolean}} [o] */
export function moveTo(v, to, o = {}) {
  v.move = { to: { x: to.x, y: to.y, z: to.z }, speed: o.speed ?? SPEED.walk, tol: o.tol ?? 0.15, go: !!o.go };
}
/** @param {any} v */
export function stop(v) {
  v.move = undefined;
}

// ---------------------------------------------------------------- every tick
/** @param {any} v @param {number} now */
export function tick(v, now) {
  const m = v.move;
  // (standing about takes little: every fourth tick does)
  if (!m && !v.settle && (now + v.phase) % 4) return;
  const e = v.entity;
  const loc = e.location;
  if (v.pose === 2 || v.pose === 4) return;
  const vel = e.getVelocity();
  const ground = (v.onGround = e.isOnGround);
  const wet = (v.inWater = e.isInWater);
  let want = { x: 0, z: 0 };
  if (m) {
    const dx = m.to.x - loc.x;
    const dz = m.to.z - loc.z;
    const d = Math.hypot(dx, dz);
    // (children run where the grown walk, and the old and the hurt take their time)
    let speed = m.speed * (v.gait ?? 1);
    if (wet) speed = Math.min(speed, 0.1);
    if (d > m.tol) {
      const k = (m.go ? speed : Math.min(speed, d)) / d;
      want = { x: dx * k, z: dz * k };
    }
    gauge(v, loc, ground && !wet);
    // against a step that it hasn't walked up: a hop
    const far = Math.hypot(loc.x - v.lastLoc.x, loc.z - v.lastLoc.z);
    v.held = far < speed * 0.3 && d > m.tol + 0.1 ? (v.held ?? 0) + 1 : 0;
  }
  v.lastLoc = { x: loc.x, y: loc.y, z: loc.z };
  // (thrown back by a blow, it doesn't stop dead)
  const firm = ground ? (now - (v.hurtAt ?? -99) < 6 ? 0.25 : 1) : wet ? 0.35 : 0;
  let iy = 0;
  if (m && v.held > 3 && (ground || wet)) {
    const ahead = stepAhead(e.dimension, loc, want);
    if (ahead === "up") iy = 0.42 - vel.y;
    else if (wet && ahead) {
      // out of the water, as somebody pulls themselves up a bank
      if (v.held > 16) {
        try {
          e.teleport(/** @type {Vector3} */ (ahead));
          v.held = 0;
        } catch {
          /* next time, then */
        }
      } else iy = Math.max(0, 0.3 - vel.y);
    }
  }
  // in over its head, or on its way up out of it: it swims
  if (wet && !iy && ((m && m.to.y > loc.y + (v.held > 3 ? 0 : 0.4)) || /water/.test(B.idAt(e.dimension, { x: loc.x, y: loc.y + 1.5, z: loc.z })))) iy = Math.max(0, 0.13 - vel.y);
  if (m || v.settle || iy) {
    const gain = ground ? PUSH.ground : 1;
    let ix = (want.x * gain - vel.x) * firm;
    let iz = (want.z * gain - vel.z) * firm;
    if (!firm && m) {
      const f = Math.hypot(want.x - vel.x, want.z - vel.z);
      const k = f ? Math.min(1, 0.05 / f) : 0;
      ix = (want.x - vel.x) * k;
      iz = (want.z - vel.z) * k;
    }
    v.pushed = m && firm === 1 && !iy && Math.hypot(want.x, want.z) > 0.06 ? want : undefined;
    if (Math.abs(ix) > 1e-4 || Math.abs(iz) > 1e-4 || iy) {
      try {
        e.applyImpulse({ x: ix, y: iy, z: iz });
      } catch {
        /* it's just gone */
      }
    }
    // (once it's stopped, whoever bumps into it may push it)
    v.settle = m ? 3 : Math.max(0, (v.settle ?? 0) - 1);
  }
  turn(v, now, want, loc);
}

/** How far the last push took it: less than it meant to go, and they all push a little harder. @param {any} v @param {Vector3} loc @param {boolean} firm */
function gauge(v, loc, firm) {
  v.lastLoc ??= { x: loc.x, y: loc.y, z: loc.z };
  const p = v.pushed;
  if (!p || !firm) {
    v.evens = 0;
    return;
  }
  const f = Math.hypot(p.x, p.z);
  const dx = loc.x - v.lastLoc.x;
  const dz = loc.z - v.lastLoc.z;
  const ratio = (dx * p.x + dz * p.z) / (f * f);
  if (ratio > 0.25 && ratio < 3 && Math.abs(dx * p.z - dz * p.x) / f < 0.02) {
    v.evens = (v.evens ?? 0) + 1;
    if (v.evens > 6 && ratio < 0.94) PUSH.ground = Math.min(2.2, PUSH.ground * 1.02);
    else if (v.evens > 6 && ratio > 1.06) PUSH.ground = Math.max(0.5, PUSH.ground * 0.98);
  } else v.evens = 0;
}

/** What's in front of its feet: "up" a step it could take, where it'd stand on a bank, or nothing. @param {Dimension} dim @param {Vector3} loc @param {{x: number, z: number}} want */
function stepAhead(dim, loc, want) {
  const f = Math.hypot(want.x, want.z);
  if (f < 0.01) return undefined;
  const x = loc.x + (want.x / f) * 0.6;
  const z = loc.z + (want.z / f) * 0.6;
  for (const by of [Math.floor(loc.y + 0.1), Math.floor(loc.y + 0.1) + 1]) {
    if (!D.isFloor(B.idAt(dim, { x, y: by, z })) || !D.isPassable(B.idAt(dim, { x, y: by + 1, z })) || !D.isPassable(B.idAt(dim, { x, y: by + 2, z }))) continue;
    if (/water/.test(B.idAt(dim, loc))) return { x: Math.floor(x) + 0.5, y: by + 1, z: Math.floor(z) + 0.5 };
    return by === Math.floor(loc.y + 0.1) ? "up" : undefined;
  }
  return undefined;
}

/** Its head turns to what it looks at, or along its way, or glances about; its body after it. @param {any} v @param {number} now @param {{x: number, z: number}} want @param {Vector3} loc */
function turn(v, now, want, loc) {
  const k = v.move ? 1 : 4;
  const going = Math.hypot(want.x, want.z) > 0.02;
  const from = eye(v);
  let target;
  if (v.look && v.look.until > now) {
    if (v.look.entity) {
      try {
        if (v.look.entity.isValid) v.look.p = v.look.entity.getHeadLocation();
      } catch {
        v.look.entity = undefined;
      }
    }
    target = v.look.p;
  } else if (going) {
    const f = Math.hypot(want.x, want.z);
    target = { x: from.x + (want.x / f) * 6, y: from.y - 1, z: from.z + (want.z / f) * 6 };
  } else {
    if (!v.glance || v.glance.until < now) {
      if (Math.random() < 0.1) {
        const yaw = (v.yaw + (Math.random() - 0.5) * 130) * DEG;
        v.glance = { p: { x: from.x - Math.sin(yaw) * 8, y: from.y - 2.5 + Math.random() * 3.5, z: from.z + Math.cos(yaw) * 8 }, until: now + 30 + Math.floor(Math.random() * 70) };
      }
    }
    target = v.glance && v.glance.until >= now ? v.glance.p : undefined;
  }
  if (target) {
    const yaw = B.yawTo(from, target);
    const pitch = Math.max(-75, Math.min(75, -Math.atan2(target.y - from.y, Math.hypot(target.x - from.x, target.z - from.z)) / DEG));
    v.headYaw = B.wrap(v.headYaw + clamp(B.wrap(yaw - v.headYaw), 15 * k));
    v.headPitch += clamp(pitch - v.headPitch, 10 * k);
  }
  if (going) v.yaw = B.wrap(v.yaw + clamp(B.wrap(Math.atan2(-want.x, want.z) / DEG - v.yaw), 16));
  const rel = B.wrap(v.headYaw - v.yaw);
  // (whoever it stands and looks at, it turns to)
  const slack = v.look && v.look.until > now && !going ? 18 : 50;
  if (Math.abs(rel) > slack) v.yaw = B.wrap(v.yaw + Math.sign(rel) * Math.min(Math.abs(rel) - slack + 5, 9 * k));
  const ly = Math.round(clamp(B.wrap(v.headYaw - v.yaw), 78));
  const lx = Math.round(clamp(v.headPitch, 78));
  if (going || Math.abs(B.wrap(v.yaw - (v.sentYaw ?? 999))) > 0.5 || (now + v.phase) % 40 < 4) {
    v.sentYaw = v.yaw;
    try {
      v.entity.setRotation({ x: v.headPitch, y: v.yaw });
    } catch {
      /* it's just gone */
    }
  }
  if (Math.abs((v.props["zt:look_x"] ?? 0) - lx) >= 2) B.prop(v, "zt:look_x", lx);
  if (Math.abs((v.props["zt:look_y"] ?? 0) - ly) >= 2) B.prop(v, "zt:look_y", ly);
  void loc;
}
const clamp = (x, far) => Math.max(-far, Math.min(far, x));

/** Is it looking at a place, or near enough? @param {any} v @param {Vector3} p @param {number} [deg] */
export const facing = (v, p, deg = 25) => Math.abs(B.wrap(B.yawTo(v.entity.location, p) - v.headYaw)) <= deg;

// ---------------------------------------------------------------- doors and gates
/** Doors somebody of theirs has opened, and who's to shut them (shared: two in a doorway don't shut it on each other). @type {Map<string, number>} */
const opened = new Map();
const doorKey = (dim, p) => dim.id + B.key(p);
/** Open a door, a gate or a trapdoor, or shut it. True if it moved. @param {any} v @param {Vector3} p @param {boolean} open */
export function door(v, p, open) {
  const dim = v.entity.dimension;
  const b = B.blockAt(dim, p);
  if (!b || D.blockInfo(b.typeId).kind !== "door") return false;
  try {
    const low = /_door$/.test(b.typeId) && b.permutation.getState("upper_block_bit") ? b.below() : b;
    if (!low) return false;
    const key = doorKey(dim, low.location);
    if (!!low.permutation.getState("open_bit") === open) return false;
    if (!open) {
      // not on somebody who's just coming through
      const at = { x: low.x + 0.5, y: low.y, z: low.z + 0.5 };
      if ((opened.get(key) ?? 0) > system.currentTick || dim.getEntities({ location: at, maxDistance: 1.1, excludeTypes: ["minecraft:item"] }).some((e) => e.id !== v.entity.id)) return false;
      opened.delete(key);
    } else opened.set(key, system.currentTick + 12);
    low.setPermutation(low.permutation.withState("open_bit", open));
    const what = /fence_gate/.test(b.typeId) ? "fence_gate" : /trapdoor/.test(b.typeId) ? "wooden_trapdoor" : "wooden_door";
    dim.playSound(`${open ? "open" : "close"}.${what}`, { x: low.x + 0.5, y: low.y + 0.5, z: low.z + 0.5 }, { volume: 0.6, pitch: 1 });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- getting about
/** How far ahead it plans: further off than this it goes a stretch at a time. */
const LEG = 44;

/** Wait so many ticks. @param {number} n */
export function* wait(n) {
  if (n > 0) yield n;
}
/** Turn to a place before it does something there. @param {any} v @param {Vector3} p @param {number} [ticks] */
export function* face(v, p, ticks = 24) {
  stop(v);
  for (let t = 0; t < 10; t++) {
    lookAt(v, p, ticks, 2);
    if (facing(v, p, 30) && Math.abs(B.wrap(v.headYaw - v.yaw)) < 45) return;
    yield 2;
  }
}

/**
 * @typedef {{speed?: number, tries?: number, nodes?: number, until?: () => any, wet?: boolean, near?: boolean, straight?: boolean}} GoOptions
 * tries: how many ways it tries; nodes: how hard it looks for one; until: it stops short as soon as this says so; wet: it doesn't mind
 * swimming; near: getting nearer is as good as getting there
 */
/**
 * Plan a way (a few milliseconds a tick, shared by everybody).
 * @param {any} v @param {any} goal @param {GoOptions} [o] @returns {Generator<number | undefined, P.Route>}
 */
export function* plan(v, goal, o = {}) {
  const now = system.currentTick;
  for (const [k, until] of v.blocked) if (until <= now) v.blocked.delete(k);
  const gen = P.search(v.entity.dimension, footing(v), goal, {
    maxNodes: o.nodes ?? 2600, maxDrop: 3, noLeap: true, weight: 1.25, avoidWater: !o.wet, ground: toll, blocked: v.blocked.size ? new Set(v.blocked.keys()) : undefined,
  });
  let route;
  for (;;) {
    const r = gen.next();
    if (r.done) {
      route = r.value;
      break;
    }
    yield 1;
  }
  v.hemmed = !route.complete && !route.lost && route.expanded < 40 ? (v.hemmed ?? 0) + 1 : 0;
  return route;
}

/** Where to go by first, if there's something in the way that's known of: a village's wall has gates (villager_guard.js). @type {{by?: (v: any, goal: any, from?: Vector3) => Vector3[] | undefined}} */
export const ways = {};

/**
 * Go somewhere on foot: within r of the middle of a block (leave out y for any height). True if it got there.
 * @param {any} v @param {{x: number, y?: number, z: number, r?: number}} goal @param {GoOptions} [o]
 * @returns {Generator<number | undefined, boolean>}
 */
export function* goTo(v, goal, o = {}) {
  const by = o.straight ? undefined : ways.by?.(v, goal);
  for (const p of by ?? []) if (!(yield* goTo(v, { ...p, r: 1 }, { ...o, straight: true, near: false }))) break;
  const r = goal.r ?? 1;
  const there = () => {
    const l = v.entity.location;
    return Math.hypot(l.x - Math.floor(goal.x) - 0.5, l.z - Math.floor(goal.z) - 0.5) <= r + 0.45 && (goal.y === undefined || Math.abs(footing(v).y - goal.y) <= Math.max(1, Math.min(r, 3)));
  };
  const tries = o.tries ?? 3;
  let fails = 0;
  for (let leg = 0; leg < 24 && fails < tries; leg++) {
    if (o.until?.()) break;
    if (there()) {
      stop(v);
      return true;
    }
    const at = footing(v);
    const dx = goal.x - at.x;
    const dz = goal.z - at.z;
    const d = Math.hypot(dx, dz);
    const far = d > LEG + 8 + r;
    const aim = far ? { x: Math.floor(at.x + (dx * LEG) / d), z: Math.floor(at.z + (dz * LEG) / d), r: 5 } : { ...goal, x: Math.floor(goal.x), z: Math.floor(goal.z), y: goal.y === undefined ? undefined : Math.floor(goal.y), r };
    const route = yield* plan(v, aim, fails ? { ...o, nodes: (o.nodes ?? 2600) * 2 } : o);
    if (route.lost) continue;
    if (!route.path.length) {
      fails++;
      yield 12;
      continue;
    }
    const ok = yield* follow(v, route, o);
    if (!ok || (!route.complete && route.path.length < 3)) fails++;
    if (ok && o.near && !route.complete) break;
  }
  stop(v);
  return there();
}

/** Walk a way that's planned. False if it can't get on. @param {any} v @param {P.Route} route @param {GoOptions} o @returns {Generator<number | undefined, boolean>} */
function* follow(v, route, o) {
  const steps = route.way;
  const e = v.entity;
  const dim = e.dimension;
  const at = (s) => ({ x: s.x + 0.5, y: s.y, z: s.z + 0.5 });
  const mid = (d) => ({ x: d[0] + 0.5, y: d[1] + 0.5, z: d[2] + 0.5 });
  let from = at(footing(v));
  /** doors it's opened, to shut behind it @type {number[][]} */
  const open = [];
  let best = Infinity;
  let still = 0;
  let i = 0;
  const on = () => {
    from = at(steps[i++]);
    best = Infinity;
    still = 0;
  };
  try {
    while (i < steps.length) {
      if (o.until?.()) return true;
      const s = steps[i];
      const l = e.location;
      const to = at(s);
      const h = B.flat(l, to);
      const dy = l.y - s.y;
      if (s.door && h < 2.4) {
        const m = mid(s.door);
        if (door(v, m, true)) {
          lookAt(v, m, 10, 2);
          swing(v);
          open.push(s.door);
        }
      }
      if (open.length && B.dist(l, mid(open[0])) > 1.9 && B.flat(from, mid(open[0])) < 1.9) door(v, mid(/** @type {number[]} */ (open.shift())), false);
      const next = steps[i + 1];
      const len = B.flat(from, to);
      const ux = len > 0.1 ? (to.x - from.x) / len : 0;
      const uz = len > 0.1 ? (to.z - from.z) / len : 0;
      const past = (l.x - to.x) * ux + (l.z - to.z) * uz;
      const aside = Math.abs((l.x - to.x) * uz - (l.z - to.z) * ux);
      let bend = -1;
      if (next) {
        const n = at(next);
        const k = B.flat(to, n);
        bend = k > 0.1 && len > 0.1 ? ((n.x - to.x) * ux + (n.z - to.z) * uz) / k : 0;
      }
      const goes = bend > 0.5;
      const firm = v.onGround || v.inWater;
      let there;
      if (s.how === "swim") there = h < 0.5 && Math.abs(dy) < 1.2;
      else if (s.how === "climb") there = h < 0.45 && Math.abs(dy) < 0.6;
      else there = Math.abs(dy) < (s.how === "up" ? 0.75 : 1.1) && (h < (next ? 0.42 : 0.3) || (goes && past > -0.15 && aside < 0.42)) && (goes || firm);
      if (there) {
        on();
        continue;
      }
      if (firm && dy < -1.6 && s.how !== "climb" && s.how !== "swim" && !v.inWater) return false;
      let aim = to;
      if (still > 6 && len > 0.6 && s.how === "walk") {
        // caught on a corner: back onto the line it should be on
        const along = Math.min(len, Math.max(0, len + past) + 0.25);
        aim = { x: from.x + ux * along, y: s.y, z: from.z + uz * along };
      }
      // somebody's in its way, or it in theirs: a step aside (to the right, both of them)
      if (still > 12 && still < 20) aim = { x: l.x - uz * 0.8 + ux * 0.3, y: l.y, z: l.z + ux * 0.8 + uz * 0.3 };
      moveTo(v, aim, { speed: (s.how === "down" && from.y - s.y > 1) || s.door ? Math.min(SPEED.walk, o.speed ?? SPEED.walk) : o.speed ?? SPEED.walk, tol: 0.08, go: goes });
      if (s.how === "climb") climb(v, to, dy);
      const d = B.dist(l, to);
      if (d < best - 0.04) {
        best = d;
        still = 0;
      } else if (++still > 34) {
        // nothing in its way that it can see, or a step its legs should have got it up: there it is
        if (h < 1.7 && Math.abs(dy) < 1.5 && roomAt(dim, s) && (s.how === "up" || v.jams > 1)) {
          try {
            e.teleport({ x: to.x, y: s.y, z: to.z });
            v.jams = 0;
            on();
            yield 1;
            continue;
          } catch {
            return false;
          }
        }
        v.jams = (v.jams ?? 0) + 1;
        if (h < 1.5 && s.how !== "climb") {
          for (const y of [s.y, s.y + 1]) if (D.blockInfo(B.idAt(dim, { x: s.x, y, z: s.z })).kind === "pass") v.blocked.set(`${s.x},${y},${s.z}`, system.currentTick + 2400);
        }
        return false;
      }
      yield 1;
    }
    v.jams = 0;
    return true;
  } finally {
    stop(v);
    if (open.length) system.runTimeout(() => open.forEach((d) => door(v, mid(d), false)), 16);
  }
}

/** Up a ladder, or down it. @param {any} v @param {Vector3} to @param {number} dy how far over where it's going it is */
function climb(v, to, dy) {
  try {
    const vy = v.entity.getVelocity().y;
    if (dy < -0.1) v.entity.applyImpulse({ x: 0, y: 0.16 - vy, z: 0 });
    else if (dy > 0.3) v.entity.applyImpulse({ x: 0, y: -0.12 - vy, z: 0 });
  } catch {
    /* it's just gone */
  }
}

/**
 * Somewhere to stand by a block, that it can work at it from: [the place, which way the block is]. Nearest to where it is first.
 * @param {any} v @param {Vector3} p @param {number} [reach] how far beside it @returns {Vector3 | undefined}
 */
export function standBy(v, p, reach = 1) {
  const dim = v.entity.dimension;
  const l = v.entity.location;
  /** @type {Vector3[]} */
  const spots = [];
  for (let d = 1; d <= reach && !spots.length; d++) {
    for (let x = -d; x <= d; x++) for (let z = -d; z <= d; z++) {
      if (Math.max(Math.abs(x), Math.abs(z)) !== d) continue;
      for (const y of [0, -1, 1]) {
        const q = { x: p.x + x, y: p.y + y, z: p.z + z };
        if (roomAt(dim, q)) {
          spots.push(q);
          break;
        }
      }
    }
  }
  // (straight in front of it rather than at a corner)
  const cost = (q) => B.dist(l, { x: q.x + 0.5, y: q.y, z: q.z + 0.5 }) + (q.x !== p.x && q.z !== p.z ? 1.5 : 0) + Math.abs(q.y - p.y) * 0.5;
  return spots.sort((a, b) => cost(a) - cost(b))[0];
}
/** Go and stand by a block and turn to it. True if it's there. @param {any} v @param {Vector3} p @param {GoOptions & {reach?: number}} [o] */
export function* goBeside(v, p, o = {}) {
  const mid = { x: p.x + 0.5, y: p.y + 0.6, z: p.z + 0.5 };
  const l = v.entity.location;
  if (!(B.flat(l, mid) < 1.5 && Math.abs(l.y - p.y) < 1.6)) {
    const at = standBy(v, p, o.reach ?? 1);
    if (!at || !(yield* goTo(v, { ...at, r: 0.4 }, o))) {
      if (!(B.flat(v.entity.location, mid) < 2.3 && Math.abs(v.entity.location.y - p.y) < 2)) return false;
    }
  }
  yield* face(v, mid);
  return true;
}

// ---------------------------------------------------------------- lying down and sitting
/** How a bed lies: its foot and its head, and which way its sleeper's feet point. @param {Dimension} dim @param {Vector3} p either half */
export function bedAt(dim, p) {
  const b = B.blockAt(dim, p);
  if (b?.typeId !== "minecraft:bed") return undefined;
  let way = 0;
  let isHead = false;
  try {
    way = Number(b.permutation.getState("direction") ?? 0) & 3;
    isHead = !!b.permutation.getState("head_piece_bit");
  } catch {
    /* as it may */
  }
  // (a bed's direction: 0 its head to the south, 1 west, 2 north, 3 east)
  const d = [{ x: 0, z: 1 }, { x: -1, z: 0 }, { x: 0, z: -1 }, { x: 1, z: 0 }][way];
  const foot = isHead ? { x: b.x - d.x, y: b.y, z: b.z - d.z } : { x: b.x, y: b.y, z: b.z };
  const head = { x: foot.x + d.x, y: foot.y, z: foot.z + d.z };
  return { foot, head, way, yaw: B.wrap(way * 90 + 180), middle: { x: (foot.x + head.x) / 2 + 0.5, y: foot.y + 0.5625, z: (foot.z + head.z) / 2 + 0.5 } };
}
/** Into bed: it lies down with its head on the pillow. @param {any} v @param {Vector3} p */
export function lieDown(v, p) {
  const bed = bedAt(v.entity.dimension, p);
  if (!bed) return false;
  stop(v);
  hold(v);
  setAct(v, "none");
  try {
    v.entity.triggerEvent("zt:lie_down");
    v.entity.teleport(bed.middle, { rotation: { x: 0, y: bed.yaw } });
  } catch {
    return false;
  }
  v.yaw = v.headYaw = bed.yaw;
  v.headPitch = 0;
  v.asleepIn = bed.foot;
  setPose(v, "sleep");
  return true;
}
/** Up again, and out of bed: beside it, where there's room. @param {any} v */
export function getUp(v) {
  if (v.pose !== 2) return;
  setPose(v, "stand");
  const dim = v.entity.dimension;
  const bed = v.asleepIn && bedAt(dim, v.asleepIn);
  v.asleepIn = undefined;
  try {
    v.entity.triggerEvent("zt:get_up");
    if (!bed) return;
    const spots = [];
    for (const half of [bed.foot, bed.head]) for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) spots.push({ x: half.x + x, y: half.y, z: half.z + z });
    const out = spots.find((q) => roomAt(dim, q)) ?? { x: bed.foot.x, y: bed.foot.y + 0.6, z: bed.foot.z };
    v.entity.teleport({ x: out.x + 0.5, y: out.y, z: out.z + 0.5 });
  } catch {
    /* it'll find its feet */
  }
}
/** Sit down where it is (on a step, if there's one under it). @param {any} v */
export function sit(v) {
  stop(v);
  setPose(v, "sit");
}
/** @param {any} v */
export function stand(v) {
  if (v.pose === 2) getUp(v);
  else if (v.pose !== 4) setPose(v, "stand");
}
/** Which way something looks, by its compass name. @param {string} name */
export const yawOf = (name) => FACING.indexOf(name) * 90;
