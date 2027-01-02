// How a village grows: somebody from elsewhere who's heard there's a bed, or work, comes walking in; two who are fond of
// each other have a child when there's room for one; whoever has no trade takes one up where there's a table nobody's
// at (a crafting table makes a builder, the barracks' board a guard, an empty minecart a miner); and whoever can't find
// a bed sets out for another village that has one.
import { system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import * as Life from "./villager_life.js";
import * as L from "./villager_lines.js";
import * as M from "./villager_mind.js";
import { settings } from "./villager_settings.js";
import * as S from "./villager_speech.js";
import * as Vil from "./villager_village.js";
import { adopt, often } from "./villagers.js";
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const { rand, pick, want } = M;
const flat = B.flat;
/** More than this and nobody else moves in: a phone has to draw them all. */
export const MOST = 30;

/**
 * Another villager: the game's own, as the game makes them, with the trade it's to have.
 * @param {Dimension} dim @param {Vector3} at @param {number} job @param {{child?: boolean, parents?: any[], then?: (v: any) => void}} [o]
 */
export function bring(dim, at, job, o = {}) {
  let e;
  try {
    e = dim.spawnEntity(V.TYPE, at, /** @type {any} */ ({ spawnEvent: o.child ? "minecraft:entity_born" : "minecraft:spawn_from_village" }));
  } catch (err) {
    U.trouble("bringing a villager", err);
    return undefined;
  }
  system.runTimeout(() => {
    try {
      if (!e.isValid) return;
      if (!o.child) {
        // (the game makes one in twenty a child, and one in ten a nitwit)
        const now = /** @type {any} */ (e.getComponent("minecraft:variant"))?.value ?? 0;
        if (job === V.JOB.nitwit) e.triggerEvent("zt:become_nitwit");
        else {
          if (e.getComponent("minecraft:is_baby") || now === V.JOB.nitwit) e.triggerEvent("zt:become_nobody");
          if (job) e.triggerEvent(V.JOBS[job].event);
        }
      }
      if (!settings().smart) return;
      const v = adopt(e);
      if (o.parents) {
        v.mind = { ...M.born(v, { child: true, parents: o.parents }), n: v.mind.n, k: { parents: o.parents.map((p) => p.mind.n) } };
        for (const p of o.parents) {
          v.mind.rel[p.mind.n] = 6;
          p.mind.rel[v.mind.n] = 6;
        }
      }
      o.then?.(v);
    } catch (err) {
      U.trouble("a new villager", err);
    }
  }, 4);
  return e;
}

// ---------------------------------------------------------------- who the village wants
/** Trades it has too few of, and a place for: the first's wanted most. @param {any} vil @returns {number[]} */
export function wanting(vil) {
  const people = Vil.folkOf(vil).filter((v) => !v.child);
  const want = V.wanted(people.length);
  const have = (/** @type {number} */ j) => people.filter((v) => v.job === j || v.mind.k.will === j).length;
  const out = [];
  const s = settings();
  if (s.build && have(V.JOB.builder) < want[V.JOB.builder]) out.push(V.JOB.builder);
  const barracks = vil.houses.some((/** @type {any} */ h) => h.kind === "barracks" && h.done);
  if (barracks && have(V.JOB.guard) < want[V.JOB.guard]) out.push(V.JOB.guard);
  if (s.build && vil.houses.some((/** @type {any} */ h) => h.done) && have(V.JOB.miner) < want[V.JOB.miner]) out.push(V.JOB.miner);
  return out;
}
/** Somewhere at the village's edge that somebody could come walking in from. @param {any} vil @returns {Vector3 | undefined} */
export function edge(vil) {
  const dim = world.getDimension(vil.dim);
  const near = S.players().filter((q) => q.dim === vil.dim);
  for (let k = 0; k < 16; k++) {
    const a = Math.random() * 360;
    const f = B.forward(a);
    const r = Math.min(46, vil.r * 0.8) * (0.8 + Math.random() * 0.25);
    const x = Math.floor(vil.x + f.x * r);
    const z = Math.floor(vil.z + f.z * r);
    const y = U.groundY(dim, x, z, vil.y + 24, 50);
    if (y === undefined || !Body.roomAt(dim, { x, y, z }) || !V.ground(B.idAt(dim, { x, y: y - 1, z }))) continue;
    // (not out of thin air before somebody's eyes)
    if (near.some((q) => B.dist(q.l, { x, y, z }) < 12)) continue;
    return { x: x + 0.5, y, z: z + 0.5 };
  }
  return undefined;
}
/** @param {any} vil @param {number} job what it's come to do (0: whatever there is) */
function arrive(vil, job) {
  const at = edge(vil);
  if (!at) return false;
  vil.lastNew = world.getDay() * 24000 + world.getTimeOfDay();
  Vil.changed(vil);
  bring(world.getDimension(vil.dim), at, 0, {
    then: (v) => {
      if (job) v.mind.k.will = job;
      Vil.join(v, vil);
      v.arriving = vil;
      Vil.chronicle(vil, `${v.mind.n} came to live with us.`);
      for (const w of Vil.folkOf(vil)) if (w !== v && w.awake && Math.random() < 0.5) M.remember(w, "newcomer", { w: v.mind.n, v: 0.4 });
      M.changed(v);
    },
  });
  return true;
}
want({
  id: "arrive", who: (v) => v.arriving, score: () => 60, words: () => "looking for a place to stay", run: function* (v) {
    const vil = v.arriving;
    v.arriving = undefined;
    const mid = Vil.middle(vil);
    const at = Life.spotNear(v, mid, 2, 6);
    if (at) yield* Body.goTo(v, { ...at, r: 2 }, { tries: 3, near: true });
    const w = Life.company(v, 12);
    if (w) {
      yield* Body.face(v, w.entity.getHeadLocation());
      S.say(v, L.line(v, "moved", { what: vil.name }), { prio: 3 });
      yield 60;
      S.say(w, pick(["You're very welcome here.", `Welcome to ${vil.name}!`, "There's always room for one more."]), { prio: 3 });
      M.warm(v, w, 1);
      M.warm(w, v, 0.5);
      yield 40;
    }
    M.feel(v, "joy", 0.4, `I've found a home in ${vil.name}`);
    return true;
  },
});
often.village.push((vil, now) => {
  const people = Vil.folkOf(vil);
  const time = world.getTimeOfDay();
  const t = Vil.clock();
  if (vil.scanned < 0 || !people.length) return;
  // the newcomers: recruits for the barracks come quickly, others one a day
  const grown = people.filter((v) => !v.child);
  const idle = grown.filter((v) => v.job === 0 && !v.mind.k.will).length;
  const last = vil.lastNew ?? -99999;
  if (time > 400 && time < 11500 && people.length < MOST && !Vil.alarmed(vil)) {
    const wants = wanting(vil);
    // (the first builder's there before there's a bed to spare: that's who makes one)
    const first = wants[0] === V.JOB.builder && !grown.some((v) => v.job === V.JOB.builder);
    const pause = first ? 1200 : wants[0] === V.JOB.guard ? 1600 : wants.length ? 5000 : 24000;
    const beds = Life.freeBeds(vil).length;
    if (!idle && t - last > pause && (first || (wants[0] === V.JOB.guard ? barracksRoom(vil) : beds > 0))) arrive(vil, wants[0] ?? 0);
  }
  // somebody who's nothing to do, and a trade that's wanted: they've a mind to try it
  if (now % 400 < 40) {
    for (const j of wanting(vil)) {
      const v = grown.find((w) => w.job === 0 && !w.mind.k.will);
      if (!v) break;
      v.mind.k.will = j;
      M.changed(v);
    }
  }
  // a child, when there's room, and two who're fond of each other
  if (time > 1000 && time < 11000 && t - (vil.lastChild ?? -99999) > 30000 && people.length < MOST && vil.store.food > 12 && people.filter((v) => v.child).length < 1 + people.length / 6 && Life.freeBeds(vil).length > 0) {
    for (const a of grown) {
      if (a.job === V.JOB.guard || !a.awake || a.threat) continue;
      const b = grown.find((w) => w !== a && w.awake && M.likes(a, w) > 3 && M.likes(w, a) > 3 && B.dist(w.entity.location, a.entity.location) < 9 && !w.mind.k.parents?.includes(a.mind.n) && !a.mind.k.parents?.includes(w.mind.n));
      if (!b) continue;
      vil.lastChild = t;
      vil.store.food -= 6;
      const l = a.entity.location;
      S.hearts(a);
      S.hearts(b);
      bring(a.entity.dimension, { x: l.x, y: l.y, z: l.z }, 0, { child: true, parents: [a, b], then: (c) => {
        Vil.join(c, vil);
        Vil.chronicle(vil, `${c.mind.n} was born to ${a.mind.n} and ${b.mind.n}.`);
        for (const p of [a, b]) {
          M.feel(p, "joy", 1, `we've a little one, ${c.mind.n}`);
          M.feel(p, "pride", 0.5, `we've a little one, ${c.mind.n}`);
        }
        for (const w of Vil.folkOf(vil)) if (w !== a && w !== b && w !== c) M.remember(w, "birth", { w: c.mind.n, v: 0.5 });
      } });
      break;
    }
  }
});
/** Is there a bed in the barracks that's nobody's? @param {any} vil */
export const barracksRoom = (vil) => vil.beds.some((/** @type {number[]} */ s) => Life.barracksBed(vil, s) && !Life.owner(vil, s));

// ---------------------------------------------------------------- taking up a trade
/** An empty minecart near a place. @param {Dimension} dim @param {Vector3} at @param {number} [far] */
export function emptyCart(dim, at, far = 48) {
  try {
    return dim.getEntities({ type: V.CART, location: at, maxDistance: far }).filter((c) => !/** @type {any} */ (c.getComponent("minecraft:rideable"))?.getRiders?.().length)
      .sort((a, b) => B.dist(a.location, at) - B.dist(b.location, at))[0];
  } catch {
    return undefined;
  }
}
/** Whose table is whose. @param {any} vil @param {number[]} s */
export function tableOwner(vil, s) {
  vil.desks ??= {};
  const o = vil.desks[s[0] + "," + s[1] + "," + s[2]];
  if (!o) return undefined;
  if (world.getDay() - o[1] > 3) {
    delete vil.desks[s[0] + "," + s[1] + "," + s[2]];
    return undefined;
  }
  return o[0];
}
/** The table it works at: its own, or one of its trade that's nobody's. @param {any} v @returns {number[] | undefined} */
export function tableOf(v) {
  const vil = v.vil;
  const m = v.mind;
  const dim = v.entity.dimension;
  const site = V.JOBS[v.job]?.site ?? [];
  if (!site.length) return undefined;
  if (m.s) {
    const id = B.idAt(dim, Vil.at(m.s));
    if (!B.blockAt(dim, Vil.at(m.s)) || site.includes(id)) {
      if (vil) (vil.desks ??= {})[m.s.slice(0, 3).join()] = [m.n, world.getDay()];
      return m.s;
    }
    m.s = undefined;
  }
  const l = v.entity.location;
  if (!vil) {
    const near = Vil.find(dim, { x: Math.floor(l.x) - 10, y: Math.floor(l.y) - 4, z: Math.floor(l.z) - 10 }, { x: Math.floor(l.x) + 10, y: Math.floor(l.y) + 4, z: Math.floor(l.z) + 10 }, site)[0];
    if (near) m.s = [near.x, near.y, near.z];
    return m.s;
  }
  const open = vil.sites.filter((/** @type {number[]} */ s) => s[3] === v.job && (v.job === V.JOB.guard || !tableOwner(vil, s)) && !v.noTables?.has(s.join()));
  const s = open.sort((/** @type {number[]} */ a, /** @type {number[]} */ b) => B.dist(Vil.at(a), l) - B.dist(Vil.at(b), l))[0];
  if (!s) return undefined;
  m.s = s.slice(0, 3);
  (vil.desks ??= {})[m.s.join()] = [m.n, world.getDay()];
  M.changed(v);
  return m.s;
}
/** Tables with nobody at them, and what they'd make of somebody. @param {any} v @returns {Array<{at: Vector3, job: number}>} */
function openings(v) {
  const vil = v.vil;
  const will = v.mind.k.will;
  const want = V.wanted(Vil.folkOf(vil).length);
  const out = [];
  for (const s of vil.sites) {
    const job = s[3];
    if (job === V.JOB.guard ? Vil.countOf(vil, job) >= want[job] || !barracksRoom(vil) : tableOwner(vil, s) || (job === V.JOB.builder && Vil.countOf(vil, job) >= want[job] + 1)) continue;
    if (will && job !== will) continue;
    // (there's a crafting table in many a house: that alone doesn't make everybody a builder)
    if (!will && job === V.JOB.builder && Vil.countOf(vil, job) >= want[job]) continue;
    out.push({ at: Vil.at(s), job });
  }
  return out;
}
/** It's found its calling. @param {any} v @param {number} job */
export function become(v, job) {
  delete v.mind.k.will;
  try {
    v.entity.triggerEvent(V.JOBS[job].event);
    if (job >= V.JOB.builder) v.mind.j = job;
    if (job === V.JOB.guard) {
      const h = v.entity.getComponent("minecraft:health");
      system.runTimeout(() => {
        try {
          h?.resetToMaxValue();
        } catch {
          /* as it is */
        }
      }, 3);
    }
  } catch (err) {
    U.trouble("a villager taking up a trade", err);
  }
  M.changed(v);
}
want({
  id: "find work", who: (v) => !v.child && v.job === 0 && v.vil && !v.arriving, rest: 400, words: "looking for work",
  score: (v, c) => {
    if (c.night || v.vil.scanned < 0) return 0;
    // (the game gives its own trades out itself, if it's left a moment)
    v.idleSince ??= c.now;
    const will = v.mind.k.will;
    if (will === V.JOB.miner) return 44;
    const o = openings(v);
    if (!o.length) return will === V.JOB.builder ? 44 : 0;
    return will || c.now - v.idleSince > 1200 ? 44 : 0;
  },
  run: function* (v) {
    const vil = v.vil;
    const dim = v.entity.dimension;
    const will = v.mind.k.will;
    if (will === V.JOB.miner || (!will && Vil.countOf(vil, V.JOB.miner) < 1)) {
      const cart = emptyCart(dim, v.entity.location);
      if (cart) {
        if (!(yield* Body.goTo(v, { ...B.blockPos(cart.location), r: 1.6 }, { tries: 2 }))) return false;
        yield* Body.face(v, cart.location);
        Body.setAct(v, "think");
        yield 50;
        Body.setAct(v, "none");
        become(v, V.JOB.miner);
        return true;
      }
      // (it's brought one: a miner's nobody without a cart)
      if (will === V.JOB.miner) {
        const at = Life.spotNear(v, v.entity.location, 1.2, 3);
        if (!at) return false;
        yield* Body.face(v, { x: at.x + 0.5, y: at.y, z: at.z + 0.5 });
        Body.swing(v);
        try {
          dim.spawnEntity(V.CART, { x: at.x + 0.5, y: at.y + 0.1, z: at.z + 0.5 });
        } catch {
          return false;
        }
        yield 30;
        become(v, V.JOB.miner);
        return true;
      }
    }
    const o = Vil.nearish(openings(v), (x) => B.dist(x.at, v.entity.location), 2);
    if (!o) {
      if (will !== V.JOB.builder) return false;
      // a builder who finds no crafting table puts its own down, by the bell
      const at = Life.spotNear(v, Vil.middle(vil), 4, 9);
      if (!at || !(yield* Body.goBeside(v, at, { tries: 2 }))) return false;
      if (!Body.roomAt(dim, at)) return false;
      dim.setBlockType(at, "minecraft:crafting_table");
      Body.swing(v);
      U.sound(dim, "use.wood", at, 0.8, 0.8);
      vil.sites.push([at.x, at.y, at.z, V.JOB.builder]);
      Vil.changed(vil);
      yield 20;
      become(v, V.JOB.builder);
      return true;
    }
    if (!Vil.claim(vil, "table" + B.key(o.at), v)) return false;
    if (!(yield* Body.goBeside(v, o.at, { tries: 2 }))) return false;
    if (B.idAt(dim, o.at) in { "minecraft:air": 1 }) return false;
    Body.setAct(v, o.job === V.JOB.guard ? "read" : "think");
    yield 60;
    Body.setAct(v, "none");
    if (v.job !== 0) return true;
    v.mind.s = [o.at.x, o.at.y, o.at.z];
    become(v, o.job);
    return true;
  },
});
/** Whoever has no trade (yet) helps where it can. */
want({
  id: "help out", who: (v) => !v.child && v.job === 0 && v.vil, rest: 300, words: "giving a hand", score: (v, c) => (c.work && !c.rain ? 15 + v.mind.t.diligent * 12 + v.mind.t.kind * 6 : 0),
  run: function* (v) {
    const vil = v.vil;
    const d = vil.doors[rand(vil.doors.length)];
    if (!d) return false;
    const at = Life.spotNear(v, Vil.at(d), 1.5, 3);
    if (!at || !(yield* Body.goTo(v, { ...at, r: 1 }, { tries: 1 }))) return false;
    // sweeping somebody's doorstep, or carrying a bundle from one house to the next
    if (Math.random() < 0.5) {
      Body.hold(v, "minecraft:stick");
      Body.setAct(v, "sweep");
      for (let i = 0; i < 6; i++) {
        U.sound(v.entity.dimension, "step.grass", v.entity.location, 0.4, 1.2);
        yield 22;
      }
    } else {
      Body.hold(v, pick(["minecraft:hay_block", "minecraft:oak_log", "minecraft:white_wool"]));
      Body.setAct(v, "carry");
      const e = vil.doors[rand(vil.doors.length)];
      const to = Life.spotNear(v, Vil.at(e), 1.5, 3);
      if (to) yield* Body.goTo(v, { ...to, r: 1 }, { tries: 1, speed: Body.SPEED.stroll });
      yield 20;
    }
    Body.setAct(v, "none");
    Body.hold(v);
    M.feel(v, "pride", 0.1, "I've been of some use");
    return true;
  },
});

// ---------------------------------------------------------------- off to another village
want({
  id: "move away", who: (v) => v.vil && !v.child && v.job !== V.JOB.guard && v.job !== V.JOB.builder, rest: 6000, words: (v) => `on my way to ${v.bound?.name ?? "somewhere new"}`,
  score: (v, c) => {
    if (c.night || c.rain || v.mind.b || !v.vil.beds.length || v.vil.scanned < 0) return 0;
    if (Life.freeBeds(v.vil).length || world.getDay() - (v.mind.k.homeless ??= world.getDay()) < 1) return 0;
    return place(v) ? 42 : 0;
  },
  run: function* (v) {
    const to = place(v);
    if (!to) return false;
    const from = v.vil;
    v.bound = to;
    S.say(v, L.line(v, "leaving", { what: to.name }), { prio: 4 });
    for (const w of Vil.folkOf(from)) if (w !== v && w.awake) M.remember(w, "left", { w: v.mind.n, s: to.name, v: 0.4 });
    Vil.chronicle(from, `${v.mind.n} left for ${to.name}.`);
    yield 60;
    const ok = yield* Body.goTo(v, { x: to.x, z: to.z, r: Math.min(20, to.r) }, { tries: 8, wet: true });
    v.bound = undefined;
    if (!ok) return false;
    from.folkAt = -99;
    Vil.join(v, to);
    delete v.mind.k.homeless;
    v.mind.s = undefined;
    v.arriving = to;
    Vil.chronicle(to, `${v.mind.n} came to us from ${from.name}.`);
    return true;
  },
});
/** Another village with a bed to spare, not too far to walk to. @param {any} v */
const place = (v) => Vil.villages.filter((w) => w !== v.vil && w.dim === v.vil.dim && flat(w, v.vil) < 420 && Life.freeBeds(w).length > 0).sort((a, b) => flat(a, v.vil) - flat(b, v.vil))[0];
