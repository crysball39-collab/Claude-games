// A day's work, trade by trade. Nobody stands about at a table all day: farmers reap and sow, fishers sit by the water,
// shepherds shear, butchers hunt and fetch beasts out of the pens, smiths mend the iron guardian, clerics look after the
// hurt, mapmakers go and see what's behind the hills, librarians read to the children, and the nitwits mow the lawns and
// mend the paths. What comes of it goes into the village's store, and some of it into their stalls.
import { system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import { tableOf } from "./villager_growth.js";
import * as H from "./villager_hands.js";
import * as Life from "./villager_life.js";
import * as M from "./villager_mind.js";
import * as S from "./villager_speech.js";
import * as Vil from "./villager_village.js";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const { rand, pick, want } = M;
const { SPEED } = Body;
const J = V.JOB;
const flat = B.flat;
/** How keen it is on a piece of work of its trade, in working hours. @param {any} v @param {any} c @param {number} n */
const keen = (v, c, n) => (c.work && !(c.rain && !Life.indoors(v) && v.mind.q !== 2) ? n * (0.75 + v.mind.t.diligent * 0.5) : 0);
/** It's done a bit of good. @param {any} v @param {string} count what's counted in its mind @param {number} n */
export function did(v, count, n = 1) {
  v.mind.k[count] = (v.mind.k[count] ?? 0) + n;
  M.changed(v);
}

// ---------------------------------------------------------------- at their tables
/** What each makes at its table, out of the store and into it: [needs, gives, where it's told]. @type {Record<number, [Record<string, number>, Record<string, number>]>} */
const MAKES = {
  [J.farmer]: [{ wheat: 3 }, { food: 4 }], [J.fisherman]: [{ fish: 2 }, { food: 4 }], [J.shepherd]: [{ wool: 1 }, {}], [J.fletcher]: [{ wood: 1 }, { arrows: 8 }], [J.librarian]: [{}, {}], [J.cartographer]: [{}, {}],
  [J.cleric]: [{}, { potions: 1 }], [J.armorer]: [{ iron: 1 }, { tools: 1 }], [J.weaponsmith]: [{ iron: 1 }, { tools: 1 }], [J.toolsmith]: [{ iron: 1 }, { tools: 1 }], [J.butcher]: [{ meat: 1 }, { food: 5 }],
  [J.leatherworker]: [{ leather: 1 }, {}], [J.mason]: [{}, { stone: 10 }], [J.builder]: [{}, {}], [J.guard]: [{}, {}],
};
/** @param {any} v @param {Vector3} p @param {any} job */
function fuss(v, p, job) {
  const dim = v.entity.dimension;
  const at = { x: p.x + 0.5, y: p.y + 1.1, z: p.z + 0.5 };
  if (job.sound) U.sound(dim, job.sound, at, 0.6, 0.95 + Math.random() * 0.1);
  if (job.id === "cleric") U.particle(dim, "minecraft:basic_bubble_particle_manual", at);
  else if (job.id === "butcher" || job.id === "armorer") U.particle(dim, "minecraft:basic_smoke_particle", at);
  else if (job.act === "hammer") U.particle(dim, "minecraft:critical_hit_emitter", at);
  else if (job.id === "farmer") U.particle(dim, "minecraft:crop_growth_emitter", at);
}
want({
  id: "table", who: (v) => !v.child && v.job && v.job !== J.nitwit && v.job !== J.miner && v.job !== J.guard, rest: 700, score: (v, c) => (c.work && !v.noTable ? 27 + v.mind.t.diligent * 12 : 0), words: (v) => `working at my ${stall(v)}`,
  run: function* (v) {
    const s = tableOf(v);
    const job = V.JOBS[v.job];
    if (!s) return false;
    const p = Vil.at(s);
    if (!(yield* Body.goBeside(v, p, { tries: 2 }))) {
      v.tableFails = (v.tableFails ?? 0) + 1;
      if (v.tableFails > 2 && v.vil) {
        // (that one can't be got at: another, then)
        (v.noTables ??= new Set()).add(s.join() + "," + v.job);
        delete v.vil.desks?.[s.join()];
        v.mind.s = undefined;
        v.tableFails = 0;
      }
      return false;
    }
    v.tableFails = 0;
    Body.hold(v, job.tool);
    Body.setAct(v, job.act);
    S.remark(v, pick(["work", job.id, job.id]), {}, { chance: 0.5 });
    const turns = 5 + rand(5);
    for (let i = 0; i < turns; i++) {
      Body.lookAt(v, { x: p.x + 0.5, y: p.y + 0.9, z: p.z + 0.5 }, 60, 1);
      fuss(v, p, job);
      if (job.act === "hammer") {
        for (let k = 0; k < 3; k++) {
          Body.swing(v);
          yield 15;
        }
      } else yield 45;
    }
    const [needs, gives] = MAKES[v.job] ?? [{}, {}];
    if (Object.entries(needs).every(([k, n]) => Vil.take(v.vil, k, n))) for (const [k, n] of Object.entries(gives)) Vil.put(v.vil, k, n);
    if (v.job === J.librarian) write(v);
    restock(v);
    M.feel(v, "pride", 0.12, "I've done a good bit of work");
    S.remark(v, "workDone", {}, { chance: 0.3 });
    return true;
  },
});
const stall = (/** @type {any} */ v) => ({ farmer: "compost", fisherman: "barrel", shepherd: "loom", fletcher: "bench", librarian: "book", cartographer: "maps", cleric: "brews", armorer: "furnace", weaponsmith: "grindstone", toolsmith: "bench", butcher: "smokehouse",
  leatherworker: "hides", mason: "stones", builder: "drawings" }[V.JOBS[v.job]?.id] ?? "table");
/** Its stall is filled again, up to three times a day (as the game has it after work). @param {any} v */
export function restock(v) {
  const k = v.mind.k;
  const day = world.getDay();
  if (k.stock?.[0] !== day) k.stock = [day, 0];
  if (k.stock[1] >= 3) return;
  k.stock[1]++;
  try {
    v.entity.triggerEvent("zt:resupplied");
    system.runTimeout(() => {
      try {
        if (Vil.here(v)) v.entity.triggerEvent("minecraft:resupply_trades");
      } catch {
        /* next time */
      }
    }, 2);
  } catch {
    /* next time */
  }
}
/** The chronicle's kept by the librarian: what's been heard goes in it. @param {any} v */
function write(v) {
  if (!v.vil) return;
  const m = M.news(v, "the book", 0.35);
  if (!m) return;
  M.told(v, "the book", m);
  const t = m.k === "monster" || m.k === "giant" ? `${V.folk(m.w ?? "")[0].toUpperCase()}${V.folk(m.w ?? "").slice(1)} was seen ${M.whereabouts(v, m) || "near the village"}.` : m.k === "saved" ? `${M.nameOf(m.w)} saved one of us.` : m.k === "found" ? `${M.nameOf(m.s)} struck ${m.w}.` : "";
  if (t) Vil.chronicle(v.vil, t);
}

// ---------------------------------------------------------------- farmers
/** Crops that are ripe, near to far. @param {any} v @param {number} most */
function ripe(v, most) {
  const dim = v.entity.dimension;
  const l = v.entity.location;
  const out = [];
  for (const s of v.vil?.fields ?? []) {
    const p = { x: s[0], y: s[1] + 1, z: s[2] };
    const b = B.blockAt(dim, p);
    if (!b || !(b.typeId in V.CROPS)) continue;
    if (Number(b.permutation.getState("growth")) >= V.CROPS[b.typeId]) out.push({ p, id: b.typeId, d: flat(p, l) });
  }
  return out.sort((a, b) => a.d - b.d).slice(0, most);
}
/** Field with nothing growing on it. @param {any} v */
function bare(v) {
  const dim = v.entity.dimension;
  return (v.vil?.fields ?? []).map((/** @type {number[]} */ s) => ({ x: s[0], y: s[1] + 1, z: s[2] })).filter((/** @type {Vector3} */ p) => B.idAt(dim, p) === "minecraft:air" && B.idAt(dim, { ...p, y: p.y - 1 }) === "minecraft:farmland");
}
/** Near enough to a spot in the field to work it. @param {any} v @param {Vector3} p @returns {Generator<number | undefined, boolean>} */
function* upTo(v, p) {
  const l = v.entity.location;
  if (Math.hypot(l.x - p.x - 0.5, l.z - p.z - 0.5) < 2.2 && Math.abs(l.y - p.y) < 2) return true;
  return yield* Body.goTo(v, { ...p, r: 1.6 }, { tries: 1, speed: SPEED.walk });
}
want({
  id: "harvest", who: (v) => v.job === J.farmer && v.vil?.fields.length, rest: 300, words: "bringing in the harvest",
  score: (v, c) => {
    const k = keen(v, c, 46);
    return k && ripe(v, 1).length ? k : 0;
  },
  run: function* (v) {
    const dim = v.entity.dimension;
    Body.hold(v, "minecraft:iron_hoe");
    S.remark(v, "farmer", {}, { chance: 0.5 });
    let n = 0;
    for (const { p, id } of ripe(v, 14)) {
      if (!(yield* upTo(v, p))) continue;
      const b = B.blockAt(dim, p);
      if (!b || b.typeId !== id || Number(b.permutation.getState("growth")) < V.CROPS[id]) continue;
      yield* Body.face(v, H.mid(p), 16);
      Body.swing(v);
      try {
        // (and the next one's sown in its place)
        b.setPermutation(b.permutation.withState("growth", 0));
      } catch {
        continue;
      }
      H.noise(dim, "dig", id, p);
      const [item, food] = V.HARVEST[id];
      Vil.put(v.vil, item === "minecraft:wheat" ? "wheat" : "food", item === "minecraft:wheat" ? 2 : food);
      n++;
      yield 9 + rand(6);
    }
    if (!n) return false;
    did(v, "crops", n);
    M.feel(v, "joy", 0.15, "the harvest's good");
    return true;
  },
});
want({
  id: "tend", who: (v) => v.job === J.farmer && v.vil?.fields.length, rest: 500, score: (v, c) => keen(v, c, 36), words: "hoeing the field",
  run: function* (v) {
    const dim = v.entity.dimension;
    const l = v.entity.location;
    const empty = bare(v).sort((/** @type {any} */ a, /** @type {any} */ b) => flat(a, l) - flat(b, l)).slice(0, 10);
    const crop = pick(Object.keys(V.CROPS));
    Body.hold(v, empty.length ? "minecraft:wheat_seeds" : "minecraft:iron_hoe");
    for (const p of empty) {
      if (!(yield* upTo(v, p))) continue;
      if (B.idAt(dim, p) !== "minecraft:air") continue;
      yield* Body.face(v, { x: p.x + 0.5, y: p.y, z: p.z + 0.5 }, 16);
      H.lay(v, p, { id: crop, states: { growth: 0 } });
      yield 8 + rand(5);
    }
    if (empty.length) return true;
    // nothing to sow: between the rows with the hoe, and a handful of compost for the slow ones
    for (let i = 0; i < 5; i++) {
      const s = Vil.nearish(v.vil.fields, (q) => flat(Vil.at(q), v.entity.location), 24);
      if (!s || !(yield* upTo(v, { x: s[0], y: s[1] + 1, z: s[2] }))) continue;
      const p = { x: s[0], y: s[1] + 1, z: s[2] };
      yield* Body.face(v, { x: p.x + 0.5, y: p.y - 0.2, z: p.z + 0.5 }, 30);
      if (i % 2) {
        Body.hold(v, "minecraft:bone_meal");
        Body.swing(v);
        grow(dim, p);
        yield 20;
        Body.hold(v, "minecraft:iron_hoe");
      }
      Body.setAct(v, "dig");
      for (let k = 0; k < 3; k++) {
        U.sound(dim, "step.gravel", H.mid(p), 0.5, 0.9);
        yield 16;
      }
      Body.setAct(v, "none");
    }
    S.remark(v, "farmer", {}, { chance: 0.4 });
    return true;
  },
});
/** A handful of compost: whatever's sown there is further on. @param {any} dim @param {Vector3} p */
function grow(dim, p) {
  const b = B.blockAt(dim, p);
  if (!b || !(b.typeId in V.CROPS)) return;
  const g = Number(b.permutation.getState("growth"));
  const most = V.CROPS[b.typeId];
  if (g < most) {
    try {
      b.setPermutation(b.permutation.withState("growth", Math.min(most, g + 1 + rand(3))));
    } catch {
      return;
    }
  }
  U.particle(dim, "minecraft:crop_growth_emitter", { x: p.x + 0.5, y: p.y + 0.4, z: p.z + 0.5 });
  U.sound(dim, "item.bone_meal.use", p, 0.6, 1);
}

// ---------------------------------------------------------------- fishers
/** A bank by open water, and where to cast: looked for once in a while. @param {any} v @returns {{at: Vector3, to: Vector3} | undefined} */
function bank(v) {
  const now = system.currentTick;
  if (v.bank && now - v.bank.when < 12000) return v.bank.is;
  const dim = v.entity.dimension;
  const c = v.vil ? { x: v.vil.x, y: v.vil.y, z: v.vil.z } : B.blockPos(v.entity.location);
  let best;
  let least = Infinity;
  for (let x = -40; x < 40; x += 20) {
    for (let z = -40; z < 40; z += 20) {
      const a = { x: Math.floor(c.x) + x, y: Math.floor(c.y) - 8, z: Math.floor(c.z) + z };
      for (const w of Vil.find(dim, a, { x: a.x + 19, y: Math.floor(c.y) + 6, z: a.z + 19 }, ["minecraft:water"])) {
        if ((w.x * 7 + w.z * 3) % 5 || B.idAt(dim, { ...w, y: w.y + 1 }) !== "minecraft:air") continue;
        // (a ditch in a field isn't a fishing ground)
        if (!["1,0", "-1,0", "0,1", "0,-1"].every((k) => /water/.test(B.idAt(dim, { x: w.x + Number(k.split(",")[0]), y: w.y, z: w.z + Number(k.split(",")[1]) })))) continue;
        for (let r = 2; r < 5; r++) {
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const p = { x: w.x + dx * r, y: w.y + 1, z: w.z + dz * r };
            if (!Body.roomAt(dim, p) || /farmland/.test(B.idAt(dim, { ...p, y: p.y - 1 }))) continue;
            const d = flat(p, v.entity.location) + r;
            if (d < least) {
              least = d;
              best = { at: p, to: { x: w.x + 0.5, y: w.y + 0.9, z: w.z + 0.5 } };
            }
          }
        }
      }
    }
  }
  v.bank = { when: now, is: best };
  return best;
}
want({
  id: "fish", who: (v) => v.job === J.fisherman, rest: 500, words: "fishing. Shh",
  score: (v, c) => {
    const k = c.time > 200 && c.time < 11500 && !c.night ? 44 * (0.75 + v.mind.t.diligent * 0.5) : 0;
    return k && bank(v) ? k : 0;
  },
  run: function* (v) {
    const b = bank(v);
    if (!b) return false;
    const dim = v.entity.dimension;
    Body.hold(v, "minecraft:fishing_rod");
    if (!(yield* Body.goTo(v, { ...b.at, r: 0.8 }, { tries: 2 }))) {
      v.bank = { when: system.currentTick, is: undefined };
      return false;
    }
    for (let n = 0; n < 2 + rand(3); n++) {
      yield* Body.face(v, b.to);
      Body.swing(v);
      U.sound(dim, "entity.fishing_bobber.throw", v.entity.location, 0.6, 1);
      Body.setAct(v, "fish");
      yield 22;
      U.sound(dim, "random.splash", b.to, 0.2, 1.4);
      U.particle(dim, "minecraft:water_splash_particle_manual", b.to);
      const t = 120 + rand(260);
      for (let k = 0; k < t; k += 20) {
        Body.lookAt(v, b.to, 30, 1);
        if (Math.random() < 0.2) U.particle(dim, "minecraft:water_splash_particle_manual", b.to);
        if (k === 60) S.remark(v, "fisherman", {}, { chance: 0.25, quiet: true });
        yield 20;
        if (v.threat) return true;
      }
      // a bite
      U.sound(dim, "mob.fishing_bobber.splash", b.to, 0.5, 1);
      for (let k = 0; k < 4; k++) U.particle(dim, "minecraft:water_splash_particle_manual", { x: b.to.x + Math.random() * 0.6 - 0.3, y: b.to.y + 0.1, z: b.to.z + Math.random() * 0.6 - 0.3 });
      Body.swing(v);
      Body.setAct(v, "hold");
      if (Math.random() < 0.75) {
        Body.hold(v, pick(["minecraft:cod", "minecraft:cod", "minecraft:salmon"]));
        Vil.put(v.vil, "fish", 1);
        did(v, "fish");
        M.feel(v, "joy", 0.12, "they're biting");
      }
      yield 40;
      Body.hold(v, "minecraft:fishing_rod");
      Body.setAct(v, "none");
    }
    return true;
  },
});

// ---------------------------------------------------------------- shepherds
/** @param {any} v @param {string} type */
const woolly = (v, type) => type === "minecraft:sheep";
/** Sheep that could do with a shearing: in the pens, or loose. @param {any} v */
function shaggy(v) {
  const all = [...H.beasts(v, 30, (t) => woolly(v, t)), ...(v.vil ? H.pens(v.vil).flatMap((p) => H.penned(v, p, (t) => woolly(v, t))) : [])];
  return all.filter((s) => {
    try {
      return !s.e.getComponent("minecraft:is_sheared");
    } catch {
      return false;
    }
  });
}
want({
  id: "shear", who: (v) => v.job === J.shepherd, rest: 1200, words: "shearing",
  score: (v, c) => {
    const k = keen(v, c, 46);
    return k && shaggy(v).length ? k : 0;
  },
  run: function* (v) {
    const l = v.entity.location;
    const s = shaggy(v).sort((a, b) => flat(a, l) - flat(b, l))[0];
    if (!s) return false;
    Body.hold(v, "minecraft:shears");
    if (!(yield* reach(v, s.e, SPEED.walk))) return leavePen(v);
    yield* Body.face(v, s.e.location);
    Body.swing(v);
    try {
      s.e.triggerEvent("minecraft:on_sheared");
    } catch {
      return yield* leavePen(v);
    }
    U.sound(v.entity.dimension, "mob.sheep.shear", s.e.location, 1, 1);
    Vil.put(v.vil, "wool", 1 + rand(3));
    S.remark(v, "shepherd", {}, { chance: 0.6 });
    Body.hold(v, "minecraft:white_wool");
    Body.setAct(v, "carry");
    yield 40;
    Body.setAct(v, "none");
    did(v, "sheared");
    yield* leavePen(v);
    return true;
  },
});
/** Go up to a beast, through the gate if it's in a pen. True if it's within reach. @param {any} v @param {Entity} e @param {number} speed @returns {Generator<number | undefined, boolean>} */
export function* reach(v, e, speed) {
  const inPen = v.vil && H.penOf(v.vil, e.location);
  if (inPen && !(yield* H.throughGate(v, inPen, true))) return false;
  for (let k = 0; k < 5; k++) {
    if (!alive(e)) return false;
    const o = e.location;
    if (B.dist(o, v.entity.location) < 2.3) return true;
    const q = B.blockPos(o);
    yield* Body.goTo(v, { ...q, r: 1.3 }, { speed, tries: 1, near: true, nodes: 1400, until: () => !alive(e) || B.dist(e.location, v.entity.location) < 1.9 || flat(e.location, { x: q.x + 0.5, z: q.z + 0.5 }) > 3 });
    yield 2;
  }
  return alive(e) && B.dist(e.location, v.entity.location) < 2.6;
}
export const alive = (/** @type {Entity} */ e) => {
  try {
    return e.isValid && (e.getComponent("minecraft:health")?.currentValue ?? 1) > 0;
  } catch {
    return false;
  }
};
/** Out of whatever pen it's in, and shut the gate. @param {any} v @param {() => boolean} [hold] */
export function* leavePen(v, hold) {
  const p = v.vil && H.penOf(v.vil, v.entity.location);
  if (!p) return true;
  return yield* H.throughGate(v, p, false, hold);
}
/** Whoever sees to the beasts: the shepherd, or a farmer if there's none (or the butcher). @param {any} v */
const keeper = (v) => v.job === J.shepherd || ((v.job === J.farmer || v.job === J.butcher) && v.vil && !Vil.countOf(v.vil, J.shepherd));
want({
  id: "feed", who: (v) => keeper(v) && v.vil, rest: 4000, score: (v, c) => (keen(v, c, 1) && H.pens(v.vil).some((p) => H.penned(v, p, (t) => V.PENNED.has(t)).length) ? keen(v, c, 38) : 0), words: "feeding the animals",
  run: function* (v) {
    const dim = v.entity.dimension;
    const open = H.pens(v.vil).map((p) => ({ p, all: H.penned(v, p, (t) => V.PENNED.has(t)) })).filter((x) => x.all.length);
    const q = open[rand(open.length)];
    if (!q) return false;
    Body.hold(v, "minecraft:wheat");
    if (!(yield* H.throughGate(v, q.p, true))) return false;
    for (const s of q.all.slice(0, 4)) {
      if (!alive(s.e) || !(yield* reach(v, s.e, SPEED.walk))) continue;
      yield* Body.face(v, s.e.location);
      Body.swing(v);
      U.sound(dim, "random.eat", s.e.location, 0.5, 0.9);
      U.particle(dim, "minecraft:heart_particle", { x: s.e.location.x, y: s.e.location.y + 1.3, z: s.e.location.z });
      yield 25;
    }
    // two of a kind, and room for one more: there's a young one
    const day = world.getDay();
    if (v.vil.bred !== day && q.all.length < 9) {
      const two = q.all.find((a) => q.all.filter((b) => b.type === a.type).length >= 2);
      if (two && alive(two.e)) {
        try {
          const e = dim.spawnEntity(two.type, two.e.location, /** @type {any} */ ({ spawnEvent: "minecraft:entity_born" }));
          v.vil.bred = day;
          U.particle(dim, "minecraft:heart_particle", { x: e.location.x, y: e.location.y + 1, z: e.location.z });
          S.say(v, pick(["Well, look at you, little one!", "There's a new one in the pen!", "Hello, tiny."]), { prio: 2 });
          M.feel(v, "joy", 0.25, "there's a new little one in the pen");
        } catch {
          /* another day */
        }
      }
    }
    yield* leavePen(v);
    return true;
  },
});

// ---------------------------------------------------------------- butchers
/** What a butcher may take of some beasts: not the last two of a kind. @param {any[]} all */
function spare(all) {
  const n = {};
  for (const s of all) n[s.type] = (n[s.type] ?? 0) + 1;
  return all.filter((s) => n[s.type] > 2);
}
/** Blow after blow till it's down. True if it is. @param {any} v @param {Entity} e @param {number} [time] @returns {Generator<number | undefined, boolean>} */
function* slaughter(v, e, time = 700) {
  const end = system.currentTick + time;
  Body.hold(v, "minecraft:iron_axe");
  while (alive(e) && system.currentTick < end) {
    if (B.dist(e.location, v.entity.location) > 2.4) {
      const q = B.blockPos(e.location);
      yield* Body.goTo(v, { ...q, r: 1.2 }, { speed: SPEED.run, tries: 1, near: true, nodes: 1200, until: () => !alive(e) || B.dist(e.location, v.entity.location) < 2 || flat(e.location, { x: q.x + 0.5, z: q.z + 0.5 }) > 2.5 });
      yield 1;
      continue;
    }
    Body.stop(v);
    Body.lookAt(v, { x: e.location.x, y: e.location.y + 0.7, z: e.location.z }, 14, 3);
    yield 4;
    if (!alive(e)) break;
    H.strike(v, e, 6);
    yield 11;
  }
  return !alive(e);
}
/** What's left of a beast, picked up and put by. @param {any} v @param {Vector3} at @param {string} type */
function* butchered(v, at, type) {
  yield 8;
  const n = H.gather(v, at, /beef|porkchop|mutton|chicken|rabbit|leather|feather|wool/, 3.5);
  Vil.put(v.vil, "meat", 2);
  if (/cow/.test(type)) Vil.put(v.vil, "leather", 1);
  did(v, "butchered");
  void n;
  Body.hold(v, { "minecraft:cow": "minecraft:beef", "minecraft:pig": "minecraft:porkchop", "minecraft:sheep": "minecraft:mutton", "minecraft:chicken": "minecraft:chicken", "minecraft:rabbit": "minecraft:rabbit" }[type] ?? "minecraft:beef");
  Body.setAct(v, "carry");
}
/** Into the smoker with it. @param {any} v @returns {Generator<number | undefined, boolean>} */
function* smoke(v) {
  const s = tableOf(v);
  if (!s || !(yield* Body.goBeside(v, Vil.at(s), { tries: 2 }))) return false;
  const p = Vil.at(s);
  Body.setAct(v, "table");
  for (let i = 0; i < 4; i++) {
    fuss(v, p, V.JOBS[J.butcher]);
    U.sound(v.entity.dimension, "block.smoker.smoke", p, 0.8, 1);
    yield 30;
  }
  S.remark(v, "butcher", {}, { chance: 0.6 });
  if (Vil.take(v.vil, "meat", 1)) Vil.put(v.vil, "food", 5);
  restock(v);
  Body.setAct(v, "none");
  return true;
}
want({
  id: "hunt", who: (v) => v.job === J.butcher, rest: 2400, words: "out hunting",
  score: (v, c) => {
    const k = keen(v, c, 44);
    return k && game(v).length ? k : 0;
  },
  run: function* (v) {
    const l = v.entity.location;
    const s = Vil.nearish(game(v), (q) => flat(q, l), 3);
    if (!s || !Vil.claim(v.vil, "beast" + s.id, v, 1200)) return false;
    const type = s.type;
    Body.hold(v, "minecraft:iron_axe");
    S.remark(v, "hunt", {}, { chance: 0.5, quiet: true });
    if (!(yield* reach(v, s.e, SPEED.hurry))) return false;
    let at = s.e.location;
    const gen = slaughter(v, s.e);
    for (;;) {
      if (alive(s.e)) at = s.e.location;
      const r = gen.next();
      if (r.done) {
        if (!r.value) return false;
        break;
      }
      yield Number(r.value);
    }
    M.remember(v, "hunted", { w: type, at, v: 0.12 });
    yield* butchered(v, at, type);
    yield* smoke(v);
    return true;
  },
});
/** What there is to hunt: nobody's beasts, loose, and not the last of them. @param {any} v */
function game(v) {
  const c = v.vil;
  return spare(H.beasts(v, 42, H.isMeat)).filter((s) => !c || flat(s, c) < c.r + 40);
}
want({
  id: "lead", who: (v) => v.job === J.butcher && v.vil, rest: 5000, words: "fetching one from the pen",
  score: (v, c) => {
    const k = keen(v, c, 42);
    return k && stock(v).length ? k : 0;
  },
  run: function* (v) {
    const c = pick(stock(v));
    if (!c || !Vil.claim(v.vil, "beast" + c.s.id, v, 1600)) return false;
    const e = c.s.e;
    Body.hold(v, "minecraft:lead");
    if (!(yield* reach(v, e, SPEED.walk))) return yield* leavePen(v), false;
    yield* Body.face(v, e.location);
    Body.swing(v);
    H.leash(v, e, true);
    S.remark(v, "lead", {}, { chance: 0.8 });
    yield 12;
    try {
      // out with it, and home
      const steps = (/** @type {Generator<number | undefined, any>} */ gen) => towing(v, e, gen);
      yield* steps(H.throughGate(v, c.pen, false, () => {
        H.tug(v, e);
        return alive(e) && c.pen.cells.has(Math.floor(e.location.x) + "," + Math.floor(e.location.z)) && B.dist(e.location, v.entity.location) < 9;
      }));
      const s = tableOf(v);
      const to = s ? Vil.at(s) : c.pen.out;
      const home = Body.standBy(v, to, 1) ?? to;
      yield* steps(Body.goTo(v, { ...home, r: 1 }, { speed: SPEED.stroll * 1.1, tries: 3 }));
      for (let t = 0; t < 40 && alive(e) && B.dist(e.location, v.entity.location) > 3; t++) {
        H.tug(v, e);
        yield 3;
      }
    } finally {
      if (alive(e)) H.leash(v, e, false);
    }
    if (!alive(e) || B.dist(e.location, v.entity.location) > 14) return false;
    let at = e.location;
    const gen = slaughter(v, e, 500);
    for (;;) {
      if (alive(e)) at = e.location;
      const r = gen.next();
      if (r.done) {
        if (!r.value) return false;
        break;
      }
      yield Number(r.value);
    }
    yield* butchered(v, at, c.s.type);
    yield* smoke(v);
    did(v, "fetched");
    return true;
  },
});
/** Those of the pens that can be spared. @param {any} v */
const stock = (v) => H.pens(v.vil).flatMap((pen) => spare(H.penned(v, pen, H.isMeat)).map((s) => ({ pen, s })));
/** Do something while a beast's on the lead behind it. @param {any} v @param {Entity} e @param {Generator<number | undefined, any>} gen */
function* towing(v, e, gen) {
  let n = 0;
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
    const t = Math.max(1, Number(r.value) || 1);
    for (let k = 0; k < t; k++) {
      if (++n % 3 === 0 && alive(e)) H.tug(v, e);
      yield 1;
    }
    // (it's pulled loose: wait for it)
    if (alive(e) && B.dist(e.location, v.entity.location) > 6.5) {
      const at = v.move;
      Body.stop(v);
      for (let k = 0; k < 20 && alive(e) && B.dist(e.location, v.entity.location) > 3.5; k++) {
        H.tug(v, e);
        yield 3;
      }
      v.move = at;
    }
  }
}

// ---------------------------------------------------------------- smiths
/** Iron golems that could do with a smith. @param {any} v @param {number} far */
export const dented = (v, far) => Vil.about(v.entity.dimension, v.entity.location).filter((s) => s.type === V.GOLEM && flat(s, v.entity.location) < far && H.whole(s.e) < 0.97);
want({
  id: "mend golem", who: (v) => V.JOBS[v.job]?.smith, rest: 400, score: (v, c) => (!c.night && !c.alarm && dented(v, 36).length ? 50 : 0), words: "mending the iron guardian",
  run: function* (v) {
    const l = v.entity.location;
    const s = dented(v, 36).sort((a, b) => flat(a, l) - flat(b, l))[0];
    if (!s || !Vil.claim(v.vil, "golem" + s.id, v)) return false;
    Body.hold(v, "minecraft:iron_ingot");
    if (!(yield* reach(v, s.e, SPEED.hurry))) return false;
    S.remark(v, "mend", {}, { chance: 0.8 });
    for (let n = 0; n < 8 && alive(s.e) && H.whole(s.e) < 0.97; n++) {
      if (B.dist(s.e.location, v.entity.location) > 3 && !(yield* reach(v, s.e, SPEED.hurry))) break;
      Body.lookAt(v, { x: s.e.location.x, y: s.e.location.y + 1.6, z: s.e.location.z }, 30, 2);
      Body.setAct(v, "hammer");
      for (let k = 0; k < 2; k++) {
        Body.swing(v);
        yield 14;
      }
      if (!alive(s.e)) break;
      H.heal(s.e, Vil.take(v.vil, "iron", 1) ? 25 : 8);
      U.sound(v.entity.dimension, "mob.irongolem.repair", s.e.location, 0.8, 1);
      U.particle(v.entity.dimension, "minecraft:critical_hit_emitter", { x: s.e.location.x, y: s.e.location.y + 1.6, z: s.e.location.z });
    }
    Body.setAct(v, "none");
    did(v, "mended");
    M.feel(v, "pride", 0.3, "I've mended the iron guardian");
    return true;
  },
});

// ---------------------------------------------------------------- clerics
/** Who's hurt. @param {any} v */
const ailing = (v) => [...Vil.people.values()].filter((w) => w !== v && Vil.here(w) && w.awake && !w.threat && w.entity.dimension.id === v.entity.dimension.id && B.dist(w.entity.location, v.entity.location) < 36 && H.whole(w.entity) < 0.8)
  .map((w) => ({ e: w.entity, w, n: H.whole(w.entity) })).concat((v.sees ?? []).filter((/** @type {any} */ s) => s.seen && s.kind === "person" && M.likes(v, s.e) > -1 && H.whole(s.e) < 0.6).map((/** @type {any} */ s) => ({ e: s.e, w: undefined, n: H.whole(s.e) })));
want({
  id: "heal", who: (v) => v.job === J.cleric, rest: 200, score: (v, c) => (ailing(v).length ? 56 : 0), words: "looking after somebody who's hurt",
  run: function* (v) {
    const s = ailing(v).sort((a, b) => a.n - b.n)[0];
    if (!s) return false;
    Body.hold(v, "minecraft:glass_bottle");
    if (!(yield* reach(v, s.e, SPEED.hurry))) return false;
    yield* Body.face(v, s.e.getHeadLocation());
    S.say(v, pick(["Hold still, this may sting.", "Let me see. Oh, that's nothing. Well, it's something.", "Drink this. All of it.", "There, there. Sit down a moment."]), { prio: 3 });
    Body.setAct(v, "table");
    yield 50;
    Body.setAct(v, "none");
    if (!alive(s.e)) return true;
    Body.swing(v);
    try {
      s.e.addEffect("regeneration", 200, { amplifier: 1 });
    } catch {
      H.heal(s.e, 8);
    }
    const l = s.e.location;
    U.sound(v.entity.dimension, "random.glass", l, 0.2, 1.6);
    for (let k = 0; k < 6; k++) U.particle(v.entity.dimension, "minecraft:villager_happy", { x: l.x + Math.random() - 0.5, y: l.y + 0.6 + Math.random() * 1.2, z: l.z + Math.random() - 0.5 });
    did(v, "healed");
    M.feel(v, "pride", 0.2, "I could help somebody");
    if (s.w) {
      M.warm(s.w, v, 1.5);
      M.feel(s.w, "thanks", 0.4, `${v.mind.n} looked after me`);
      yield 20;
      S.say(s.w, pick([`Thank you, ${v.mind.n}.`, "Oh, that's better already."]), { prio: 2 });
    }
    return true;
  },
});
want({
  id: "pray", who: (v) => v.job === J.cleric, still: true, rest: 3000, score: (v, c) => (c.night ? 0 : 16), words: "saying a few words for the village",
  run: function* (v) {
    Body.setAct(v, "pray");
    yield 160;
    Body.setAct(v, "none");
    M.feel(v, "joy", 0.1, "I've found some peace");
    return true;
  },
});

// ---------------------------------------------------------------- mapmakers
want({
  id: "explore", who: (v) => v.job === J.cartographer && v.vil, rest: 4000, score: (v, c) => (c.time > 500 && c.time < 8000 ? keen(v, { ...c, work: true }, 40) : 0), words: "seeing what's out there",
  run: function* (v) {
    const vil = v.vil;
    const dim = v.entity.dimension;
    const a = Math.random() * 360;
    const f = B.forward(a);
    const r = vil.r + 6 + rand(26);
    const to = { x: Math.floor(vil.x + f.x * r), z: Math.floor(vil.z + f.z * r) };
    Body.hold(v, "minecraft:filled_map");
    if (!B.blockAt(dim, { x: to.x, y: vil.y, z: to.z })) return false;
    yield* Body.goTo(v, { ...to, r: 5 }, { tries: 2, near: true });
    if (flat(v.entity.location, vil) < 24) return false;
    const l = v.entity.location;
    for (const turn of [0, 110, -110]) {
      const g = B.forward(a + turn);
      Body.lookAt(v, { x: l.x + g.x * 12, y: l.y + 2, z: l.z + g.z * 12 }, 60, 2);
      yield 50;
    }
    Body.setAct(v, "read");
    S.remark(v, "cartographer", {}, { chance: 0.9 });
    yield 90;
    Body.setAct(v, "none");
    // what's there: water, a wood, another village
    const b = B.blockPos(l);
    const near = Vil.villages.find((w) => w !== vil && w.dim === vil.dim && flat(w, l) < 160);
    const wet = Vil.find(dim, { x: b.x - 15, y: b.y - 6, z: b.z - 15 }, { x: b.x + 15, y: b.y + 3, z: b.z + 15 }, ["minecraft:water"]).length;
    const what = near ? `the way to ${near.name}` : wet > 60 ? "a fine stretch of water" : "the lie of the land";
    did(v, "mapped");
    v.mind.k.map = what;
    M.feel(v, "pride", 0.25, `I've got ${what} on my map now`);
    const at = Life.spotNear(v, Vil.middle(vil), 3, 7);
    if (at) yield* Body.goTo(v, { ...at, r: 2 }, { tries: 2 });
    return true;
  },
});

// ---------------------------------------------------------------- librarians
want({
  id: "read aloud", who: (v) => v.job === J.librarian && v.vil, rest: 3600, score: (v, c) => (c.time > 6500 && c.time < 11800 && !c.rain && Vil.folkOf(v.vil).some((w) => w.child && w.awake && w.pose !== 2) ? 38 : 0), words: "reading to the children",
  run: function* (v) {
    const vil = v.vil;
    const at = Life.spotNear(v, Vil.middle(vil), 3, 6);
    if (!at || !(yield* Body.goTo(v, { ...at, r: 1 }, { tries: 2 }))) return false;
    Body.hold(v, "minecraft:book");
    S.say(v, pick(["Story time! Who wants to hear a story?", "Gather round, children."]), { prio: 3 });
    const kids = Vil.folkOf(vil).filter((w) => w.child && w.awake && w.pose !== 2 && !w.threat && !w.busy && B.dist(w.entity.location, v.entity.location) < 40).slice(0, 5);
    for (const w of kids) M.start(w, "story", hearing(w, v), 52, "listening to a story");
    yield 60;
    Body.setAct(v, "read");
    const real = vil.log.length ? pick(vil.log)[1] : "";
    const tale = pick([
      ["Once, when your grandmother was small, there came a giant, as tall as the hills...", "...and every step he took shook the apples off the trees.", "So they rang the bell, and rang it, and rang it, until his ears hurt so much that he went home again.", "And that's why we have a bell."],
      ["There was once a hen who wanted to see the world...", "She walked over seven hills and through seven woods...", "...and do you know what she found there? Another hen, who'd walked the other way!", "And they both agreed that it was nicer at home."],
      ["A long time ago, a smith made a friend out of iron...", "He gave it a big heart and no words at all.", "And whenever something came out of the dark, it stood in front of the children. Just stood there.", "It's standing there still."],
      ["Open the chronicle of our village, and what does it say?", real || "It says that once there was nothing here but grass.", `And look at it now! That's ${vil.name}, and that's us.`],
    ]);
    for (const s of tale) {
      yield S.say(v, s, { prio: 3 }) || 60;
      yield 14;
      if (v.threat) break;
    }
    Body.setAct(v, "none");
    for (const w of kids) if (Vil.here(w) && M.doing(w, "story")) {
      M.eased(w, "fun", 0.6);
      M.warm(w, v, 0.6);
      M.feel(w, "joy", 0.2, `${v.mind.n} told us a story`);
      if (Math.random() < 0.6) S.say(w, pick(["Again! Again!", "Is that true?", "Then what happened?", "I liked the hen best."]), { prio: 2 });
      M.drop(w);
    }
    M.feel(v, "joy", 0.25, "the children like my stories");
    return true;
  },
});
/** @param {any} w @param {any} v @returns {Generator<number | undefined, any>} */
function* hearing(w, v) {
  const at = Life.spotNear(w, v.entity.location, 1.6, 3.4);
  if (at) yield* Body.goTo(w, { ...at, r: 0.8 }, { speed: SPEED.run, tries: 1, near: true });
  Body.sit(w);
  for (let t = 0; t < 60 && Vil.here(v) && M.doing(v, "read aloud"); t++) {
    Body.lookAtEntity(w, v.entity, 30, 2);
    yield 15;
  }
  Body.stand(w);
  return true;
}

// ---------------------------------------------------------------- bringing what they've made to whoever needs it
/** Who each makes things for: [what's in its hand, what it says]. @type {Record<number, {to: number[], holds: string, says: string[]}>} */
const MAKES_FOR = {
  [J.fletcher]: { to: [J.guard], holds: "minecraft:arrow", says: ["Fresh arrows for the watch.", "Two dozen, straight as you like."] },
  [J.weaponsmith]: { to: [J.guard], holds: "minecraft:iron_sword", says: ["I've put a new edge on it. Careful.", "Here. Sharp again."] },
  [J.armorer]: { to: [J.guard], holds: "minecraft:iron_chestplate", says: ["Try that on. It should turn a blade.", "I've beaten the dents out."] },
  [J.toolsmith]: { to: [J.miner, J.builder, J.farmer], holds: "minecraft:iron_pickaxe", says: ["There. Good as new.", "Try not to break this one."] },
  [J.farmer]: { to: [J.guard, J.builder, J.miner, J.cleric], holds: "minecraft:bread", says: ["You've not eaten, have you? Here.", "Bread. Still warm."] },
  [J.butcher]: { to: [J.guard, J.builder, 0], holds: "minecraft:cooked_beef", says: ["Something for your supper.", "I kept the best bit for you."] },
  [J.leatherworker]: { to: [J.guard, J.miner, J.nitwit], holds: "minecraft:leather_boots", says: ["Your boots. They'll hold now.", "New soles. Mind the puddles."] },
};
want({
  id: "bring", who: (v) => MAKES_FOR[v.job] && v.vil, rest: 3600, score: (v, c) => (c.work && !c.rain ? 17 + v.mind.t.kind * 14 : 0), words: "bringing somebody something",
  run: function* (v) {
    const m = MAKES_FOR[v.job];
    const w = Vil.folkOf(v.vil).filter((x) => x !== v && m.to.includes(x.job) && S.free(x) && B.dist(x.entity.location, v.entity.location) < 50).sort(() => Math.random() - 0.5)[0];
    if (!w) return false;
    Body.hold(v, m.holds);
    Body.setAct(v, "carry");
    if (!(yield* reach(v, w.entity, SPEED.walk)) || !S.free(w)) return false;
    yield* Body.face(v, w.entity.getHeadLocation());
    Body.setAct(v, "none");
    const t = S.say(v, pick(m.says), { prio: 2 });
    Body.lookAtEntity(w, v.entity, 80, 2);
    yield Math.max(30, t);
    Body.swing(v);
    Body.hold(v);
    if (!Vil.here(w)) return true;
    S.say(w, pick([`Thank you, ${v.mind.n}!`, "Just what I needed.", `You're a good sort, ${v.mind.n}.`]), { prio: 2, sound: "yes" });
    M.warm(w, v, 0.8);
    M.warm(v, w, 0.4);
    M.feel(w, "thanks", 0.3, `${v.mind.n} brought me something`);
    M.feel(v, "joy", 0.15, `${w.mind.n} was glad of it`);
    M.remember(w, "gift", { w: v.mind.n, s: V.thing(m.holds), v: 0.3 });
    yield 30;
    return true;
  },
});

// ---------------------------------------------------------------- nitwits
/** Tufts on the lawns, where there's nobody at them. @param {any} v */
function tufts(v) {
  const vil = v.vil;
  const l = v.entity.location;
  const most = vil.r - 2;
  return vil.weeds.filter((/** @type {number[]} */ s) => flat(Vil.at(s), vil) < most && Math.abs(s[1] - l.y) < 12);
}
want({
  id: "mow", who: (v) => v.job === J.nitwit && v.vil, rest: 200, words: "cutting the grass! Look how neat it is!",
  score: (v, c) => (c.time > 600 && c.time < 11500 && !c.rain && v.vil.weeds.length ? 40 + v.mind.t.diligent * 8 : 0),
  run: function* (v) {
    const vil = v.vil;
    const dim = v.entity.dimension;
    const s = Vil.nearish(tufts(v), (q) => flat(Vil.at(q), v.entity.location), 8);
    if (!s) return false;
    Body.hold(v, "minecraft:iron_hoe");
    S.remark(v, "nitwit", {}, { chance: 0.35 });
    if (!(yield* Body.goTo(v, { ...Vil.at(s), r: 1.2 }, { tries: 1 }))) {
      vil.weeds = vil.weeds.filter((/** @type {any} */ q) => q !== s);
      return false;
    }
    // everything within reach of where it stands, then a step further
    let n = 0;
    for (let k = 0; k < 8; k++) {
      const l = v.entity.location;
      const at = vil.weeds.filter((/** @type {number[]} */ q) => Math.hypot(q[0] + 0.5 - l.x, q[2] + 0.5 - l.z) < 2.6 && Math.abs(q[1] - l.y) < 2);
      for (const q of at) {
        vil.weeds.splice(vil.weeds.indexOf(q), 1);
        const p = Vil.at(q);
        if (!V.WEEDS.has(B.idAt(dim, p)) || Vil.theirs(dim, p)) continue;
        Body.lookAt(v, { x: p.x + 0.5, y: p.y, z: p.z + 0.5 }, 20, 2);
        Body.setAct(v, "sweep");
        yield 9;
        Body.swing(v);
        if (/tall|large_fern/.test(B.idAt(dim, p)) && V.WEEDS.has(B.idAt(dim, { ...p, y: p.y + 1 }))) H.gone(dim, { ...p, y: p.y + 1 }, 0);
        H.gone(dim, p, 0.7);
        n++;
        yield 4;
      }
      Body.setAct(v, "none");
      const next = Vil.nearish(tufts(v), (q) => flat(Vil.at(q), v.entity.location), 2);
      if (!next || flat(Vil.at(next), v.entity.location) > 9 || v.threat) break;
      if (!(yield* Body.goTo(v, { ...Vil.at(next), r: 1.2 }, { tries: 1 }))) {
        vil.weeds = vil.weeds.filter((/** @type {any} */ q) => q !== next);
        break;
      }
    }
    did(v, "mown", n);
    M.feel(v, "pride", 0.2, "the lawn's as neat as can be");
    return true;
  },
});
want({
  id: "mend path", who: (v) => v.job === J.nitwit && v.vil, rest: 300, words: "mending the path. I'm very important",
  score: (v, c) => (c.time > 600 && c.time < 11500 && !c.rain && v.vil.gaps.length ? 46 + v.mind.t.diligent * 8 : 0),
  run: function* (v) {
    const vil = v.vil;
    const dim = v.entity.dimension;
    const path = V.PALETTES[vil.biome]?.path ?? "minecraft:grass_path";
    Body.hold(v, "minecraft:iron_shovel");
    let n = 0;
    for (let k = 0; k < 6 && vil.gaps.length; k++) {
      const s = Vil.nearish(vil.gaps, (q) => flat(Vil.at(q), v.entity.location), 1);
      if (!s || (k && flat(Vil.at(s), v.entity.location) > 20)) break;
      vil.gaps.splice(vil.gaps.indexOf(s), 1);
      const p = Vil.at(s);
      if (!(yield* Body.goBeside(v, p, { tries: 1 })) && !Body.near(v, { ...p, y: p.y + 1 }, 2.4)) continue;
      yield* Body.face(v, { x: p.x + 0.5, y: p.y + 1, z: p.z + 0.5 });
      Body.setAct(v, "dig");
      for (let t = 0; t < 3; t++) {
        U.sound(dim, "step.gravel", H.mid(p), 0.6, 0.9);
        yield 12;
      }
      Body.setAct(v, "none");
      if (!V.ground(B.idAt(dim, p)) || Vil.theirs(dim, p)) continue;
      const over = { ...p, y: p.y + 1 };
      if (V.litter(B.idAt(dim, over))) H.gone(dim, over, 0.3);
      if (B.idAt(dim, over) !== "minecraft:air") continue;
      if (H.lay(v, p, { id: path })) n++;
      vil.paths.push([p.x, p.y, p.z]);
      yield 10;
    }
    if (!n) return false;
    S.remark(v, "nitwit", {}, { chance: 0.7 });
    did(v, "paths", n);
    M.feel(v, "pride", 0.3, "I've mended the path. Me!");
    return true;
  },
});
want({
  id: "sweep", who: (v) => v.job === J.nitwit && v.vil?.paths.length, rest: 400, score: (v, c) => (c.time > 600 && c.time < 11500 && !c.rain ? 24 : 0), words: "sweeping the path",
  run: function* (v) {
    for (let k = 0; k < 4; k++) {
      const s = Vil.nearish(v.vil.paths.filter(() => Math.random() < 0.3), (q) => Math.abs(flat(Vil.at(q), v.entity.location) - 6), 8);
      if (!s || !(yield* Body.goTo(v, { x: s[0], y: s[1] + 1, z: s[2], r: 1 }, { tries: 1, speed: SPEED.stroll }))) return k > 0;
      Body.hold(v, "minecraft:stick");
      Body.setAct(v, "sweep");
      for (let t = 0; t < 5; t++) {
        U.sound(v.entity.dimension, "step.grass", v.entity.location, 0.4, 1.3);
        yield 18;
      }
      Body.setAct(v, "none");
    }
    return true;
  },
});
