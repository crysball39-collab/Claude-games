// The guards. By day they're at the barracks: they sleep, practise on the straw men and eat; from the evening till the
// morning they're on watch, two at the main gate once the builders have finished the wall and the others going round
// inside. They've an iron sword or a crossbow. They run from nothing: what comes for the village they fight, each picking
// whom to go for, and whoever strikes one of theirs (a player too) gets as good as they gave. Nobody tells them where to
// walk: they go where they haven't looked for a while.
import { system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import { clearSight } from "./bot_senses.js";
import * as Bullets from "./bullets.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import * as H from "./villager_hands.js";
import { alive } from "./villager_jobs.js";
import * as Life from "./villager_life.js";
import * as L from "./villager_lines.js";
import * as M from "./villager_mind.js";
import * as P from "./villager_plans.js";
import * as S from "./villager_speech.js";
import * as Vil from "./villager_village.js";
import { often, onFelled } from "./villagers.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const { rand, pick, want } = M;
const { SPEED } = Body;
const GUARD = V.JOB.guard;
const flat = B.flat;
/** What a crossbow shoots. */
export const BOLT = "zt:bolt";
const SWORD = "minecraft:iron_sword";
const CROSSBOW = "minecraft:crossbow";
/** What a blow and a bolt do (half hearts), and a blow at somebody who's only to be taught a lesson. */
const BLOW = 6;
const SHOT = 8;
const LESSON = 4;
/** What a bolt goes through: it's loosed between the bars. */
const GAPS = /fence_gate|iron_bars|glass_pane/;
/** How far from the village they'll follow something. */
const LEASH = 26;

/** What it carries: of seven, four have swords and three have crossbows. @param {any} v @returns {"sword" | "crossbow"} */
export function armOf(v) {
  const m = v.mind;
  if (!m.arm) {
    const all = v.vil ? Vil.folkOf(v.vil).filter((w) => w !== v && w.job === GUARD && w.mind.arm) : [];
    const bows = all.filter((w) => w.mind.arm === "crossbow").length;
    m.arm = all.length ? ((bows + 1) / (all.length + 1) <= 0.5 ? "crossbow" : "sword") : "sword";
    M.changed(v);
  }
  return m.arm;
}
/** @param {any} v */
const arm = (v) => Body.hold(v, armOf(v) === "crossbow" ? CROSSBOW : SWORD);
/** Is it their watch: from the evening to the morning? @param {any} v @param {number} [time] */
export const onWatch = (v, time = world.getTimeOfDay()) => time > 11400 + v.mind.r * 0.2 || time < 1200 + v.mind.r * 0.2;

// ---------------------------------------------------------------- the gates
/** The gates of a village whose wall's finished. @param {any} vil */
export function gates(vil) {
  if (!vil?.wall?.done) return undefined;
  if (vil.gatesOf !== vil.wall) {
    vil.gatesOf = vil.wall;
    vil.gatesAre = P.gates(vil);
  }
  return vil.gatesAre;
}
/** @param {any} vil @param {{x: number, z: number}} p */
const within = (vil, p) => p.x > vil.wall.x0 && p.x < vil.wall.x1 + 1 && p.z > vil.wall.z0 && p.z < vil.wall.z1 + 1;
// whoever's going in or out goes by a gate
Body.ways.by = (v, goal, l = v.entity.location) => {
  const g = gates(v.vil);
  if (!g) return undefined;
  const inside = within(v.vil, l);
  if (inside === within(v.vil, goal)) return undefined;
  const far = (/** @type {any} */ q) => flat(q.at, l) + flat(q.at, goal);
  const q = far(g.main) <= far(g.back) ? g.main : g.back;
  return inside ? [q.into, q.out] : [q.out, q.into];
};
/** Is the main gate open: all of it, or any? @param {any} v @param {any} g */
const isOpen = (v, g) => g.main.bars.some((/** @type {Vector3} */ b) => B.blockAt(v.entity.dimension, b)?.permutation.getState("open_bit") === true);
/** @param {any} v @param {any} g @param {boolean} open */
function swingGate(v, g, open) {
  let n = 0;
  for (const b of g.main.bars) if (Body.door(v, b, open)) n++;
  if (n) Body.swing(v);
  return n > 0;
}
/** Two for the main gate, as long as there's one: those who've been at it longest. @param {any} vil */
function posts(vil) {
  const all = Vil.folkOf(vil).filter((v) => v.job === GUARD);
  const g = gates(vil);
  const had = all.filter((v) => v.mind.post);
  const gate = g ? had.concat(all.filter((v) => !v.mind.post).sort((a, b) => a.mind.born - b.mind.born)).slice(0, 2) : [];
  for (const v of all) {
    const n = gate.indexOf(v);
    if (n < 0 && v.mind.post && g) v.mind.post = undefined;
    if (n >= 0 && !v.mind.post) {
      v.mind.post = 1;
      M.changed(v);
    }
    v.post = n < 0 ? "inside" : "gate";
    v.postAt = Math.max(0, n);
  }
  // (one of each, if they can be: a sword and a crossbow)
  if (gate.length === 2 && armOf(gate[0]) === armOf(gate[1])) {
    const other = all.find((v) => !gate.includes(v) && armOf(v) !== armOf(gate[0]));
    if (other) {
      const a = gate[1].mind.arm;
      gate[1].mind.arm = other.mind.arm;
      other.mind.arm = a;
      for (const v of [gate[1], other]) {
        M.changed(v);
        if (v.holding === SWORD || v.holding === CROSSBOW) arm(v);
      }
    }
  }
}
often.village.push((vil) => posts(vil));

// ---------------------------------------------------------------- whom to fight
/** How much life somebody has left. @param {Entity} e */
const life = (e) => {
  try {
    return e.getComponent("minecraft:health")?.currentValue ?? 0;
  } catch {
    return 0;
  }
};
/** Still to be reckoned with? @param {any} g a grudge */
const owed = (g) => g && system.currentTick < g.until && g.blows > 0 && alive(g.e);
/** May a guard's bolt hit that? @param {any} v @param {Entity} e */
function mark(v, e) {
  if (v.grudge && e.id === v.grudge.id && owed(v.grudge)) return true;
  let type = "";
  try {
    type = e.typeId;
  } catch {
    return false;
  }
  return Vil.monster({ e, type });
}
/** How many it takes for one of those. @type {Map<string, number>} */
const TAKES = new Map();
/** @param {Entity} e @param {string} type @param {string} [kind] */
function takes(e, type, kind) {
  if (kind === "giant") return 99;
  let n = TAKES.get(type);
  if (!n) {
    let most = 20;
    try {
      most = e.getComponent("minecraft:health")?.effectiveMax ?? 20;
    } catch {
      /* three, then */
    }
    TAKES.set(type, (n = most > 90 ? 6 : most > 45 ? 4 : 3));
  }
  return n;
}
/** Does it leave the gate for something there? Only if it's at the gate as well. @param {any} o @param {Vector3} at */
const bound = (o, at) => o.post === "gate" && onWatch(o) && !!gates(o.vil) && flat(gates(o.vil).main.at, at) > 16;
/** Is it for this one to go? Not if there's enough of them at it, or nearer to it. @param {any} v @param {Vector3} at @param {number} n how many it takes @param {string} [id] what it is, if that's known */
function called(v, at, n, id) {
  const d = B.dist(at, v.entity.location);
  if (d < 7) return true;
  if (bound(v, at)) return false;
  let k = 0;
  for (const o of Vil.people.values()) {
    if (o === v || o.job !== GUARD || !o.awake || !o.smart || o.vil !== v.vil || !Vil.here(o) || o.entity.dimension.id !== v.entity.dimension.id) continue;
    if (o.foe ? o.foe.id === id || (!id && flat(o.foe.e.location, at) < 10) : !bound(o, at) && B.dist(o.entity.location, at) < d) k++;
  }
  return k < n;
}
/** Whom it goes for now: what's nearest, what's at it already, what nobody else has taken on. @param {any} v */
function foe(v) {
  const now = system.currentTick;
  const l = v.entity.location;
  const bow = armOf(v) === "crossbow";
  const vil = v.vil;
  let best;
  let most = -Infinity;
  for (const s of v.sees ?? []) {
    if ((s.kind !== "monster" && s.kind !== "giant") || !alive(s.e)) continue;
    const at = s.e.location;
    const d = B.dist(at, l);
    const mine = v.hitBy?.e?.id === s.id && now - v.hitBy.t < 240;
    // (an enderman's left alone as long as it leaves them alone)
    if (s.type === "minecraft:enderman" && !mine) continue;
    if (vil && d > 9 && flat(at, vil) > vil.r + LEASH) continue;
    // (there's enough of them at it)
    if (!mine && v.foe?.id !== s.id && !called(v, at, takes(s.e, s.type, s.kind), s.id)) continue;
    // (out of a sword's reach up there)
    if (!bow && at.y - l.y > 4 && s.kind !== "giant") continue;
    let w = 30 - d + (mine ? 9 : 0) + (v.foe?.id === s.id ? 4 : 0);
    if (/creeper/.test(s.type)) w += bow ? 14 : -5;
    for (const o of Vil.people.values()) if (o !== v && o.job === GUARD && o.foe?.id === s.id) w -= 5;
    if (w > most) {
      most = w;
      best = { e: s.e, id: s.id, type: s.type, d };
    }
  }
  const g = v.grudge;
  if (owed(g) && g.e.dimension.id === v.entity.dimension.id) {
    const d = B.dist(g.e.location, l);
    if ((!best || d < best.d) && d < 40 && !(vil && flat(g.e.location, vil) > vil.r + LEASH)) return { e: g.e, id: g.id, type: g.e.typeId, d, person: true };
  }
  return best;
}
/** Somebody's struck one of theirs. @param {any} g the guard @param {Entity} by @param {number} blows */
function grudge(g, by, blows) {
  const now = system.currentTick;
  const old = g.grudge;
  g.grudge = { e: by, id: by.id, until: now + 500, blows: Math.min(40, (old && old.id === by.id && now < old.until ? Math.max(0, old.blows) : 0) + blows) };
}
Life.crimes.push((victim, by) => {
  const at = by.location;
  const near = [...Vil.people.values()].filter((g) => g.job === GUARD && g.awake && g.smart && !g.busy && Vil.here(g) && g.entity.dimension.id === by.dimension.id)
    .map((g) => ({ g, d: B.dist(g.entity.location, at) })).sort((a, b) => a.d - b.d);
  let n = 0;
  for (const { g, d } of near) {
    const me = g === victim;
    // (three of them will do to settle it)
    if (!me && (g.vil !== victim.vil || d > 36 || bound(g, at) || ++n > 3)) continue;
    grudge(g, by, me ? 3 : 2);
    if (g.pose === 2) Body.getUp(g);
    if (me || d < 16) S.say(g, L.line(g, "struck", { who: M.keyOf(by) }), { prio: me ? 9 : 7, sound: "no" });
    if (!M.doing(g, "fight")) M.start(g, "fight", fight(g), 96, () => "having it out with somebody");
  }
});
Life.bold.push((v, d, now) => {
  if (v.job !== GUARD) return false;
  if (M.doing(v, "fight")) return true;
  if (d.type === "minecraft:enderman" && !(v.hitBy?.type === d.type && now - v.hitBy.t < 300)) return true;
  // (others have gone, or are nearer: it stays where it is, and keeps its eyes open)
  if (d.told ? !called(v, d.at, 2 + (Vil.alarmed(v.vil)?.n ?? 1)) : !foe(v)) {
    if (!d.told && v.vil && !Vil.alarmed(v.vil)) Vil.alarm(v.vil, d.at, d.type, v);
    if (v.pose !== 2 && !v.move) Body.lookAt(v, d.at, 30, 2);
    return true;
  }
  // (they've just been there, and there was nothing)
  if (d.told && now - (v.looked ?? -999) < 200) return true;
  if (v.pose === 2) Body.getUp(v);
  if (!d.told) {
    S.say(v, L.line(v, "halt", { what: V.folk(d.type) }), { prio: 6, sound: "no" });
    if (v.vil) Vil.alarm(v.vil, d.at, d.type, v);
  }
  M.feel(v, "anger", 0.3, `${V.folk(d.type)} came at us`);
  M.start(v, "fight", fight(v), 96, () => `fighting ${V.folk(v.foe?.type ?? d.type)}`);
  return true;
});
often.person.push((v, now) => {
  if (v.job !== GUARD) return;
  const a = Vil.alarmed(v.vil);
  const l = v.entity.location;
  // a cry for help: whoever's near enough comes, out of bed too
  if (a && !v.danger && !M.doing(v, "fight") && now - (v.looked ?? -999) > 200 && B.dist(a.at, l) < 64 && a.by !== v && called(v, a.at, 2 + (a.n ?? 1))) {
    if (v.pose === 2) Body.getUp(v);
    v.danger = { type: a.what, kind: "monster", at: a.at, d: B.dist(a.at, l), t: now, told: true };
    M.start(v, "fight", fight(v), 96, () => `off to fight ${V.folk(a.what)}`);
  }
  // (a guard's wounds close by themselves, given a little peace)
  if (now - (v.hurtAt ?? -999) > 200 && !v.foe) H.heal(v.entity, 1);
});

// ---------------------------------------------------------------- the fight
/** How near its blade it has to be. @param {Entity} e */
const reachOf = (e) => U.bodySize(e).r + 2.1;
/** Out of reach of it again, a few steps, without taking its eyes off it. @param {any} v @param {Entity} e @param {number} ticks @returns {Generator<number, void>} */
function* backOff(v, e, ticks) {
  const dim = v.entity.dimension;
  const l = v.entity.location;
  const yaw = B.yawTo(e.location, l);
  const y = Body.footing(v).y;
  for (const turn of [0, 30, -30, 60, -60, 90, -90]) {
    const f = B.forward(yaw + turn);
    const ok = [1, 2, 3].every((k) => {
      const q = { x: Math.floor(l.x + f.x * k), y, z: Math.floor(l.z + f.z * k) };
      return Body.roomAt(dim, q) || Body.roomAt(dim, { ...q, y: y - 1 }) || (k > 1 && Body.roomAt(dim, { ...q, y: y + 1 }));
    });
    if (!ok) continue;
    for (let t = 0; t < ticks && alive(e); t += 2) {
      Body.lookAtEntity(v, e, 6, 3);
      Body.moveTo(v, { x: l.x + f.x * 4, y, z: l.z + f.z * 4 }, { speed: SPEED.hurry });
      yield 2;
    }
    Body.stop(v);
    return;
  }
  yield 2;
}
/** With the sword. @param {any} v @param {any} s @returns {Generator<number | undefined, void>} */
function* slash(v, s) {
  const e = s.e;
  const now = system.currentTick;
  const l = v.entity.location;
  const o = e.location;
  const d = flat(o, l);
  const r = reachOf(e);
  Body.lookAtEntity(v, e, 20, 3);
  if (d < r && Math.abs(o.y - l.y) < 2.4 + U.bodySize(e).h / 2) {
    if (now >= (v.blow ?? 0)) {
      const hit = H.strike(v, e, s.person ? LESSON : BLOW);
      U.sound(v.entity.dimension, hit ? "game.player.attack.strong" : "game.player.attack.nodamage", l, 0.7, 1);
      v.blow = now + 13;
      if (s.person && v.grudge) v.grudge.blows--;
      if (/creeper/.test(s.type)) yield* backOff(v, e, 16);
    }
    // (not standing in each other's faces)
    if (d < 1.1) Body.moveTo(v, { x: l.x + (l.x - o.x) * 2, y: l.y, z: l.z + (l.z - o.z) * 2 }, { speed: SPEED.walk });
    else Body.stop(v);
    yield 2;
    return;
  }
  if (d < 6 && Math.abs(o.y - l.y) < 0.8 && clearSight(v.entity.dimension, Body.eye(v), { x: o.x, y: o.y + 0.9, z: o.z })) {
    Body.moveTo(v, o, { speed: SPEED.run, go: true });
    yield 2;
    return;
  }
  const q = B.blockPos(o);
  const ok = yield* Body.goTo(v, { ...q, r: Math.max(1.4, r - 0.8) }, {
    speed: SPEED.run, tries: 1, near: true, wet: true, nodes: 1500,
    until: () => !alive(e) || flat(e.location, v.entity.location) < r || flat(e.location, { x: q.x + 0.5, z: q.z + 0.5 }) > 3 || (owed(v.grudge) && !s.person && v.grudge.e.id !== e.id && B.dist(v.grudge.e.location, v.entity.location) < 4),
  });
  if (!ok) v.balked = (v.balked ?? 0) + 1;
  yield 2;
}
/** Is there a clear line for a bolt from where it stands? @param {any} v @param {Vector3} to */
function line(v, to) {
  const from = bowAt(v, to);
  const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const n = Math.ceil(d / 0.5);
  for (let k = 1; k < n; k++) {
    const p = { x: from.x + ((to.x - from.x) * k) / n, y: from.y + ((to.y - from.y) * k) / n, z: from.z + ((to.z - from.z) * k) / n };
    const id = B.idAt(v.entity.dimension, p);
    if (id !== "minecraft:air" && !GAPS.test(id) && U.stops(v.entity.dimension, p)) return false;
  }
  return true;
}
/** Where its crossbow is, held up at something. @param {any} v @param {Vector3} to */
function bowAt(v, to) {
  const e = Body.eye(v);
  const d = Math.hypot(to.x - e.x, to.z - e.z) || 1;
  return { x: e.x + ((to.x - e.x) / d) * 0.6, y: e.y - 0.15, z: e.z + ((to.z - e.z) / d) * 0.6 };
}
/** Loose a bolt at a place. @param {any} v @param {Vector3} to @param {(e: Entity) => boolean} hits */
function loose(v, to, hits) {
  const dim = v.entity.dimension;
  const from = bowAt(v, to);
  const d = U.norm(U.sub(to, from));
  const off = () => (Math.random() - 0.5) * 0.035;
  Bullets.fire(dim, BOLT, from, U.norm({ x: d.x + off(), y: d.y + off() * 0.6, z: d.z + off() }), 1.9, v.entity, SHOT, { points: true, pop: "minecraft:critical_hit_emitter", bang: "random.bowhit", hits, through: GAPS });
  U.sound(dim, "crossbow.shoot", v.entity.location, 1, 0.95 + Math.random() * 0.1);
  M.sound(dim, from, "shot", v);
  Body.swing(v);
}
/** With the crossbow. @param {any} v @param {any} s @returns {Generator<number | undefined, void>} */
function* shoot(v, s) {
  const e = s.e;
  const dim = v.entity.dimension;
  const d = B.dist(e.location, v.entity.location);
  Body.lookAtEntity(v, e, 20, 3);
  if (d < 3.6 + U.bodySize(e).r) {
    // too near: a knock with the stock of it, and back
    if (d < reachOf(e) && system.currentTick >= (v.blow ?? 0)) {
      H.strike(v, e, 3);
      if (s.person && v.grudge) v.grudge.blows--;
      v.blow = system.currentTick + 16;
    }
    yield* backOff(v, e, 14);
    return;
  }
  const goal = U.centerOf(e);
  if (d > 20 || !line(v, goal)) {
    const q = B.blockPos(e.location);
    yield* Body.goTo(v, { ...q, r: 5 }, {
      speed: SPEED.hurry, tries: 1, near: true, nodes: 1500,
      until: () => !alive(e) || (B.dist(e.location, v.entity.location) < 17 && line(v, U.centerOf(e))) || flat(e.location, { x: q.x + 0.5, z: q.z + 0.5 }) > 4,
    });
    yield 2;
    if (!alive(e) || !line(v, U.centerOf(e))) return;
  }
  Body.stop(v);
  if (!v.loaded) {
    // (the fletcher's arrows, as long as there are any: after that they make do with sticks, slowly)
    const some = !v.vil || Vil.take(v.vil, "arrows", 0.25);
    Body.setAct(v, "hold");
    for (let t = 0; t < (some ? 22 : 44); t += 2) {
      if (t === 0) U.sound(dim, "crossbow.loading.start", v.entity.location, 0.7, 1);
      if (t === 12) U.sound(dim, "crossbow.loading.middle", v.entity.location, 0.7, 1);
      if (!alive(e) || B.dist(e.location, v.entity.location) < 3.2) return;
      Body.lookAtEntity(v, e, 10, 3);
      yield 2;
    }
    U.sound(dim, "crossbow.loading.end", v.entity.location, 0.7, 1);
    v.loaded = true;
  }
  Body.setAct(v, "aim");
  for (let t = 0; t < 8; t += 2) {
    Body.lookAtEntity(v, e, 10, 3);
    yield 2;
    if (!alive(e)) return;
  }
  // (at where it'll be when the bolt gets there)
  const c = U.centerOf(e);
  const t = B.dist(c, v.entity.location) / 1.9;
  const u = e.getVelocity();
  const to = { x: c.x + u.x * t, y: c.y, z: c.z + u.z * t };
  if (!line(v, to)) return;
  v.loaded = false;
  loose(v, to, (o) => mark(v, o));
  if (s.person && v.grudge) v.grudge.blows--;
  yield 6;
}
/** To arms, until there's nobody left to fight. @param {any} v @returns {Generator<number | undefined, any>} */
export function* fight(v) {
  Body.stand(v);
  arm(v);
  let quiet = 0;
  let person = false;
  let went = false;
  v.balked = 0;
  try {
    for (let k = 0; k < 900; k++) {
      const s = foe(v);
      v.foe = s;
      if (!s) {
        Body.setAct(v, "hold");
        const at = v.danger?.at;
        const l = v.entity.location;
        if (at && !went && flat(at, l) > 5 && !(v.vil && flat(at, v.vil) > v.vil.r + LEASH)) {
          went = true;
          yield* Body.goTo(v, { x: at.x, z: at.z, r: 3.5 }, { speed: SPEED.run, tries: 2, near: true, nodes: 2200, until: () => !!foe(v) });
          continue;
        }
        if (++quiet > 9) break;
        // is that all of them?
        const a = Math.random() * 6.283;
        Body.lookAt(v, { x: l.x + Math.sin(a) * 9, y: l.y + 1.2, z: l.z + Math.cos(a) * 9 }, 16, 2);
        yield 9;
        continue;
      }
      quiet = 0;
      person = !!s.person;
      if (v.danger) v.danger.t = system.currentTick;
      if (person && !U.isVulnerablePlayer(/** @type {any} */ (s.e)) && s.type === "minecraft:player") {
        // (nothing it does to this one has any effect: it stands there and glares)
        if (s.d > 3) yield* Body.goTo(v, { ...B.blockPos(s.e.location), r: 2 }, { speed: SPEED.run, tries: 1, near: true, until: () => B.dist(s.e.location, v.entity.location) < 3 });
        Body.stop(v);
        Body.lookAtEntity(v, s.e, 40, 3);
        Body.setAct(v, "point");
        yield 50;
        v.grudge = undefined;
        continue;
      }
      // (somebody who's had enough, and isn't hitting back, is let go)
      if (person && life(s.e) < 6 && system.currentTick - (v.hurtAt ?? -999) > 60) {
        v.grudge = undefined;
        continue;
      }
      if (armOf(v) === "crossbow") yield* shoot(v, s);
      else yield* slash(v, s);
      if (v.balked > 6) {
        // it can't get at it
        v.balked = 0;
        yield 60;
      }
    }
  } finally {
    v.foe = undefined;
    v.danger = undefined;
    v.looked = system.currentTick;
    if (v.act === V.ACTS.indexOf("aim") || v.act === V.ACTS.indexOf("point")) Body.setAct(v, "hold");
  }
  Body.stop(v);
  S.remark(v, person ? "enough" : "safe", {}, { chance: person ? 1 : 0.35, prio: 3 });
  yield 30;
  return true;
}
// one of them's put something down
onFelled.push((v, type) => {
  const k = v.mind.k;
  k.felled = (k.felled ?? 0) + 1;
  M.changed(v);
  M.feel(v, "pride", 0.25, `I put ${V.folk(type)} down`);
  if (v.job === GUARD) S.remark(v, "felled", {}, { chance: 0.4, prio: 4 });
});

// ---------------------------------------------------------------- on watch
/** Look out over there for a while, a little this way and that. @param {any} v @param {Vector3} way @param {number} ticks */
function scan(v, way, ticks) {
  const l = v.entity.location;
  const yaw = B.yawTo(l, way) + (Math.random() - 0.5) * 80;
  const f = B.forward(yaw);
  Body.lookAt(v, { x: l.x + f.x * 12, y: l.y + 1 + Math.random(), z: l.z + f.z * 12 }, ticks, 1);
}
want({
  id: "gate", who: (v) => v.job === GUARD && v.vil, words: "watching the gate",
  score: (v, c) => (v.post === "gate" && gates(v.vil) && onWatch(v, c.time) ? 64 : 0),
  run: function* (v) {
    const vil = v.vil;
    const end = system.currentTick + 1400 + rand(500);
    arm(v);
    if (Vil.night() && system.currentTick - (v.mounted ?? -9999) > 6000) S.remark(v, "onDuty", {}, { chance: 0.7 });
    v.mounted = system.currentTick;
    while (system.currentTick < end && onWatch(v) && v.post === "gate") {
      const g = gates(vil);
      if (!g) return true;
      const dark = Vil.night();
      // before it's dark they stand outside, either side of it; then they come in and shut it
      const spot = (dark ? g.main.posts : g.main.front)[v.postAt];
      if (!Body.near(v, spot, 0.6)) {
        if (!(yield* Body.goTo(v, { ...spot, r: 0.1 }, { tries: 2, speed: SPEED.walk }))) return false;
      }
      Body.setAct(v, "hold");
      const now = system.currentTick;
      if (dark && near(v, g, vil, now)) {
        yield 20;
        continue;
      }
      if (isOpen(v, g) === dark && !(dark && vil.gateFor > now)) {
        const mid = H.mid(g.main.at);
        Body.lookAt(v, mid, 24, 2);
        yield 12;
        swingGate(v, g, !dark);
        yield 12;
      }
      scan(v, g.main.out, 70);
      yield 40 + rand(50);
    }
    Body.setAct(v, "none");
    return true;
  },
});
/** Somebody they know is at the gate of a night: it's opened for them. @param {any} v @param {any} g @param {any} vil @param {number} now */
function near(v, g, vil, now) {
  const s = (v.sees ?? []).find((/** @type {any} */ x) => x.kind === "person" && flat(x, g.main.at) < 5.5);
  if (!s || Vil.alarmed(vil)) return false;
  const k = M.keyOf(s.e);
  const liked = M.likes(v, k);
  Body.lookAtEntity(v, s.e, 40, 2);
  if (liked < -2) {
    if (now - (v.halted ?? -999) > 400) S.say(v, L.line(v, "halt", { what: "stranger" }), { prio: 4, sound: "no" });
    v.halted = now;
    return true;
  }
  if (!isOpen(v, g)) {
    swingGate(v, g, true);
    if (now - (v.halted ?? -999) > 400) S.say(v, pick(["Oh, it's you. In you come, quickly.", "Halt! Who... oh. Come on through.", "Be quick about it. I don't like it open at night.", "Mind how you go out there."]), { prio: 4, sound: "yes" });
    v.halted = now;
  }
  vil.gateFor = now + 50;
  return true;
}
/** Places worth a look on the rounds: doors, tables, the pen, the inside of the wall, along the paths. @param {any} vil @returns {Vector3[]} */
function beats(vil) {
  if (vil.beats && vil.beatsAt === vil.scanned && vil.beatsWall === !!vil.wall?.done) return vil.beats;
  /** @type {Vector3[]} */
  const out = [];
  for (const s of vil.doors) out.push(Vil.at(s));
  for (const s of vil.bells) out.push(Vil.at(s));
  for (const p of H.pens(vil)) out.push(p.gate);
  (vil.paths ?? []).forEach((/** @type {any} */ s, /** @type {number} */ n) => n % 17 === 0 && out.push(Array.isArray(s) ? Vil.at(s) : s));
  const w = vil.wall?.done && vil.wall;
  if (w) {
    const mx = (w.x0 + w.x1) >> 1;
    const mz = (w.z0 + w.z1) >> 1;
    for (const x of [w.x0 + 3, mx, w.x1 - 3]) for (const z of [w.z0 + 3, mz, w.z1 - 3]) if (x !== mx || z !== mz) out.push({ x, y: NaN, z });
  }
  // (they guard the inside: what's beyond the wall is for the two at the gate to see)
  vil.beats = w ? out.filter((p) => within(vil, p)) : out;
  vil.beatsAt = vil.scanned;
  vil.beatsWall = !!w;
  return vil.beats;
}
want({
  id: "patrol", who: (v) => v.job === GUARD && v.vil, words: "making the rounds",
  score: (v, c) => (v.post !== "gate" && onWatch(v, c.time) ? 62 : 0),
  run: function* (v) {
    const vil = v.vil;
    const now = system.currentTick;
    arm(v);
    Body.setAct(v, "hold");
    if (Vil.night() && now - (v.mounted ?? -9999) > 6000) S.remark(v, "onDuty", {}, { chance: 0.7 });
    v.mounted = now;
    const seen = (vil.beaten ??= new Map());
    let legs = 0;
    for (let k = 0; k < 4 && onWatch(v); k++) {
      const l = v.entity.location;
      // where nobody's been for the longest, and it isn't too far
      let best;
      let most = -Infinity;
      for (const p of beats(vil)) {
        const key = p.x + "," + p.z;
        const age = Math.min(4000, system.currentTick - (seen.get(key) ?? -4000));
        const w = age / 130 - Math.abs(flat(p, l) - 14) * 0.5 + Math.random() * 9;
        if (w > most && flat(p, l) > 4) {
          most = w;
          best = { p, key };
        }
      }
      if (!best) return false;
      seen.set(best.key, system.currentTick);
      const p = best.p;
      if (!(yield* Body.goTo(v, { x: p.x, z: p.z, r: 2, ...(Number.isNaN(p.y) ? {} : { y: p.y }) }, { speed: SPEED.walk, tries: 1, near: true }))) {
        yield 20;
        continue;
      }
      legs++;
      const mid = Vil.middle(vil);
      const at = v.entity.location;
      for (let t = 0; t < 2 + rand(3); t++) {
        // outward, mostly
        scan(v, Math.random() < 0.7 ? { x: at.x * 2 - mid.x, y: at.y, z: at.z * 2 - mid.z } : mid, 50);
        yield 36 + rand(30);
      }
      if (Math.random() < 0.05) S.remark(v, "work", {}, { chance: 0.5, quiet: true });
    }
    return legs > 0;
  },
});

// ---------------------------------------------------------------- at the barracks
/** The straw men before the barracks. @param {any} vil @returns {Array<{x: number, y: number, z: number, from: Vector3}>} */
function dummies(vil) {
  if (vil.straw && vil.strawOf === vil.houses.length) return vil.straw;
  vil.strawOf = vil.houses.length;
  vil.straw = [];
  for (const h of vil.houses) if (h.kind === "barracks") for (const s of P.stand(h, V.PALETTES[vil.biome] ?? V.PALETTES[0])) if (s.id === "minecraft:hay_block") vil.straw.push({ x: s.x, y: s.y, z: s.z });
  return vil.straw;
}
want({
  id: "practise", who: (v) => v.job === GUARD && v.vil, words: "practising on the straw man", rest: 1500,
  score: (v, c) => (!Life.bedtime(v, c.time) && !onWatch(v, c.time) && !c.rain && dummies(v.vil).length ? 42 + v.mind.t.diligent * 10 : 0),
  run: function* (v) {
    const vil = v.vil;
    const dim = v.entity.dimension;
    const l = v.entity.location;
    const s = dummies(vil).filter((q) => B.idAt(dim, q) === "minecraft:hay_block" && !Vil.taken(vil, "straw" + B.key(q), v)).sort((a, b) => flat(a, l) - flat(b, l))[0];
    if (!s) return false;
    Vil.claim(vil, "straw" + B.key(s), v, 900);
    arm(v);
    const mid = H.mid(s);
    const bow = armOf(v) === "crossbow";
    let n = 0;
    if (bow) {
      // from some way off
      const from = [6, 5, 7, 4].flatMap((r) => [0, 45, 90, 135, 180, 225, 270, 315].map((a) => ({ x: Math.floor(mid.x + B.forward(a).x * r), y: s.y - 1, z: Math.floor(mid.z + B.forward(a).z * r) })))
        .filter((q) => Body.roomAt(dim, q)).sort((a, b) => flat(a, l) - flat(b, l))[0];
      if (!from || !(yield* Body.goTo(v, { ...from, r: 0.5 }, { tries: 2 }))) return false;
      for (; n < 5 + rand(4) && !v.danger; n++) {
        Body.lookAt(v, mid, 60, 2);
        U.sound(dim, "crossbow.loading.middle", v.entity.location, 0.5, 1);
        yield 26;
        Body.setAct(v, "aim");
        yield 14;
        loose(v, { ...mid, y: mid.y + 0.2 + Math.random() * 0.8 }, () => false);
        yield 14;
      }
    } else {
      if (!(yield* Body.goTo(v, { x: s.x, y: s.y - 1, z: s.z, r: 1.4 }, { tries: 2 })) && flat(mid, v.entity.location) > 2.6) return false;
      Body.setAct(v, "hold");
      for (; n < 10 + rand(10) && !v.danger; n++) {
        Body.lookAt(v, mid, 40, 2);
        Body.swing(v);
        yield 4;
        U.sound(dim, "hit.grass", mid, 0.8, 0.9 + Math.random() * 0.2);
        yield 9 + rand(8);
      }
    }
    Body.setAct(v, "none");
    M.eased(v, "fun", 0.3);
    return n > 0;
  },
});
