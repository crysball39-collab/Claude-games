// A Smart Villager's day, whatever its trade: getting up and going to bed, eating, talking, meeting at the bell of an
// evening, sitting in the sun, getting in out of the rain, children at play; and running for its life, and what it does
// when it's hit. None of it goes by a timetable: each of these is something it may want to do, and how much depends on the
// hour, on how it feels and on what's about.
import { system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import { heal, toss } from "./villager_hands.js";
import * as L from "./villager_lines.js";
import * as M from "./villager_mind.js";
import * as S from "./villager_speech.js";
import * as Vil from "./villager_village.js";
/** @typedef {import("@minecraft/server").Vector3} Vector3 */
/** @typedef {import("@minecraft/server").Entity} Entity */

const { pick, rand, want } = M;
const { SPEED } = Body;
const flat = B.flat;
const key3 = (/** @type {number[]} */ s) => s.join();

// ---------------------------------------------------------------- hours and beds
/** Is it this one's time to be asleep? The guards sleep by day. @param {any} v @param {number} [time] */
export function bedtime(v, time = world.getTimeOfDay()) {
  const t = time - v.mind.r * 0.5;
  if (v.job === V.JOB.guard) return t > 1400 && t < 9600;
  return t > (v.child ? 12300 : 12900) && t < 23500;
}
/** Is a bed one of the barracks'? @param {any} vil @param {number[]} s */
export const barracksBed = (vil, s) => vil.houses.some((/** @type {any} */ h) => h.kind === "barracks" && s[0] >= h.x0 && s[0] <= h.x1 && s[2] >= h.z0 && s[2] <= h.z1);
/** Whose a bed is, if it's anybody's who's still about. @param {any} vil @param {number[]} s */
export function owner(vil, s) {
  vil.homes ??= {};
  const o = vil.homes[key3(s)];
  if (!o) return undefined;
  if (world.getDay() - o[1] > 3) {
    delete vil.homes[key3(s)];
    return undefined;
  }
  return o[0];
}
/** @param {any} vil */
export const freeBeds = (vil) => vil.beds.filter((/** @type {number[]} */ s) => !owner(vil, s) && !barracksBed(vil, s));
/** Where it sleeps: its own bed, or one that's nobody's, which is its own from now on. @param {any} v @returns {number[] | undefined} */
export function bedOf(v) {
  const m = v.mind;
  const vil = v.vil;
  const dim = v.entity.dimension;
  if (m.b) {
    const there = B.blockAt(dim, Vil.at(m.b));
    if (!there || there.typeId === "minecraft:bed") {
      if (vil && there) (vil.homes ??= {})[key3(m.b)] = [m.n, world.getDay()];
      return m.b;
    }
    m.b = undefined;
    M.changed(v);
  }
  if (!vil) return undefined;
  const l = v.entity.location;
  const guard = v.job === V.JOB.guard;
  const open = vil.beds.filter((/** @type {number[]} */ s) => !owner(vil, s) && !v.noBeds?.has(key3(s)) && barracksBed(vil, s) === guard && Math.abs(s[1] - l.y) < 24);
  const s = open.sort((/** @type {number[]} */ a, /** @type {number[]} */ b) => B.dist(Vil.at(a), l) - B.dist(Vil.at(b), l))[0];
  if (!s) return undefined;
  m.b = [...s];
  (vil.homes ??= {})[key3(s)] = [m.n, world.getDay()];
  Vil.changed(vil);
  M.changed(v);
  return m.b;
}
/** It can't get at that bed. @param {any} v */
export function noBed(v) {
  const m = v.mind;
  if (!m.b) return;
  (v.noBeds ??= new Set()).add(key3(m.b));
  if (v.vil?.homes) delete v.vil.homes[key3(m.b)];
  m.b = undefined;
  M.changed(v);
}
/** Is it under a roof (as it was a second ago: looking takes time)? @param {any} v */
export function indoors(v) {
  const now = system.currentTick;
  const l = v.entity.location;
  const r = v.roof;
  if (r && now - r.at < 60 && flat(r, l) < 1.2) return r.is;
  v.roof = { at: now, x: l.x, z: l.z, is: B.roofed(v.entity.dimension, l) };
  return v.roof.is;
}

/** Somewhere to stand by its bed, or by somebody's who won't mind. @param {any} v */
export function home(v) {
  const s = bedOf(v) ?? (v.vil ? Vil.nearish(v.vil.beds, (b) => flat(Vil.at(b), v.entity.location), 3) : undefined);
  return s && Vil.at(s);
}

/** @param {any} v @returns {Generator<number | undefined, any>} */
function* sleep(v) {
  const s = bedOf(v);
  if (s) {
    const p = Vil.at(s);
    S.remark(v, "yawn", {}, { chance: 0.5 });
    const near = B.dist(v.entity.location, p) < 2.6;
    if (near || (yield* Body.goBeside(v, p, { speed: SPEED.walk, tries: 3 }))) {
      if (!bedtime(v)) return true;
      if (Body.lieDown(v, p)) {
        v.stirred = undefined;
        const lain = system.currentTick;
        while (bedtime(v) && v.pose === 2) {
          yield 30 + rand(20);
          if (v.stirred) break;
          // (its bed's been taken from under it)
          if (!Body.bedAt(v.entity.dimension, p)) break;
        }
        Body.getUp(v);
        const t = system.currentTick - lain;
        if (v.stirred) {
          S.say(v, L.line(v, "woken"), { prio: 3 });
          yield 40;
        } else if (t > 3000) {
          M.feel(v, "joy", 0.15, "I slept well");
          v.mind.w.rest = Math.min(v.mind.w.rest, 0.15);
          heal(v.entity, 40);
          S.remark(v, "upAgain", {}, { chance: 0.7 });
          yield 30;
        }
        return true;
      }
    }
    v.restless = (v.restless ?? 0) + 1;
    if (v.restless > 2) {
      noBed(v);
      v.restless = 0;
    }
  }
  // nowhere to lie down: under a roof if there's one, sitting
  if (!indoors(v) && (v.hemmed ?? 0) < 2) {
    const h = home(v);
    if (h) yield* Body.goTo(v, { ...h, r: 2.5 }, { tries: 2 });
  }
  Body.sit(v);
  while (bedtime(v) && !v.stirred && !v.threat) yield 50;
  v.stirred = undefined;
  Body.stand(v);
  M.feel(v, "sad", 0.1, s ? "I couldn't get to my bed" : "I've no bed of my own");
  return true;
}
want({ id: "sleep", still: true, score: (v, c) => (bedtime(v, c.time) && !(c.now - (v.stirred ?? -9999) < 240) ? 66 + M.needs(v, "rest") * 10 : 0), run: sleep, words: "on my way to bed" });

// ---------------------------------------------------------------- food
/** @param {any} v @returns {Generator<number | undefined, any>} */
function* eat(v) {
  const h = home(v);
  // (at home if it isn't far; else where it stands, as people do)
  if (h && flat(h, v.entity.location) < 30 && (v.hemmed ?? 0) < 2 && Math.random() < 0.7) yield* Body.goTo(v, { ...h, r: 2 }, { tries: 1 });
  const some = Vil.take(v.vil, "food", 1);
  if (!some) {
    S.say(v, pick(["There's nothing left in the store.", "Nothing. Not a crumb."]), { prio: 2 });
    M.feel(v, "sad", 0.2, "the store's empty");
    M.eased(v, "food", 0.35);
    yield 60;
    return true;
  }
  const was = v.holding;
  Body.hold(v, pick(["minecraft:bread", "minecraft:bread", "minecraft:apple", "minecraft:baked_potato", "minecraft:carrot"]));
  if (Math.random() < 0.4 && !v.with) Body.sit(v);
  Body.setAct(v, "eat");
  for (let i = 0; i < 7; i++) {
    const l = v.entity.location;
    U.sound(v.entity.dimension, "random.eat", { x: l.x, y: l.y + 1.4, z: l.z }, 0.35, 0.9 + Math.random() * 0.3);
    yield 9;
  }
  U.sound(v.entity.dimension, "random.burp", v.entity.location, 0.15, 1.1);
  Body.setAct(v, "none");
  Body.hold(v, was);
  Body.stand(v);
  M.eased(v, "food", 1);
  heal(v.entity, 6);
  M.feel(v, "joy", 0.12, "I've had a good meal");
  S.remark(v, "ate");
  return true;
}
want({ id: "eat", still: true, score: (v, c) => { const f = M.needs(v, "food"); return f > 0.45 && !c.night ? f * (c.time > 5200 && c.time < 7200 ? 74 : 56) : 0; }, run: eat, words: "having a bite to eat", rest: 1200 });

// ---------------------------------------------------------------- company
/** Somebody to talk to: near, free, and the better liked the better. @param {any} v @param {number} far */
export function company(v, far) {
  const l = v.entity.location;
  let best;
  let most = -Infinity;
  for (const w of v.vil ? Vil.folkOf(v.vil) : Vil.people.values()) {
    if (w === v || !S.free(w) || w.entity.dimension.id !== v.entity.dimension.id) continue;
    const d = B.dist(w.entity.location, l);
    if (d > far || (v.talkedTo === w.mind.n && Math.random() < 0.7)) continue;
    const s = M.likes(v, w) * 1.5 - d + (v.child === w.child ? 4 : 0) + Math.random() * 6;
    if (s > most) {
      most = s;
      best = w;
    }
  }
  return best;
}
/** @param {any} v @returns {Generator<number | undefined, any>} */
function* chat(v) {
  const w = company(v, (v.hemmed ?? 0) >= 2 ? 3 : 16);
  if (!w) return false;
  v.talkedTo = w.mind.n;
  const r = yield* S.converse(v, w);
  return r;
}
want({ id: "chat", still: true, score: (v, c) => { const n = M.needs(v, "talk"); return n > 0.3 && (!c.night || v.job === V.JOB.guard) && company(v, 12) ? n * (18 + v.mind.t.chatty * 26) : 0; }, run: chat, words: "having a word with somebody", rest: 260 });

/** A spot near a place that's fit to stand on. @param {any} v @param {Vector3} p @param {number} r0 @param {number} r1 */
export function spotNear(v, p, r0, r1) {
  const dim = v.entity.dimension;
  for (let k = 0; k < 14; k++) {
    const a = Math.random() * 6.283;
    const r = r0 + Math.random() * (r1 - r0);
    const x = Math.floor(p.x + Math.sin(a) * r);
    const z = Math.floor(p.z + Math.cos(a) * r);
    for (const dy of [0, 1, -1, 2, -2, 3, -3]) {
      const q = { x, y: Math.floor(p.y) + dy, z };
      if (Body.roomAt(dim, q) && Body.toll(B.idAt(dim, { x, y: q.y - 1, z })) < 30) return q;
    }
  }
  return undefined;
}

/** Out of the water, by the nearest bank. @param {any} v @returns {Generator<number | undefined, any>} */
function* getDry(v) {
  const dim = v.entity.dimension;
  const l = B.blockPos(v.entity.location);
  /** @type {Vector3[]} */
  const banks = [];
  for (let r = 1; r < 14 && banks.length < 3; r++) for (let k = 0; k < 8 * r; k++) {
    const side = Math.floor(k / (2 * r));
    const along = (k % (2 * r)) - r;
    const x = l.x + [along, r, -along, -r][side];
    const z = l.z + [-r, along, r, -along][side];
    for (const dy of [1, 2, 0, 3, -1]) {
      const q = { x, y: l.y + dy, z };
      if (Body.roomAt(dim, q) && !/water/.test(B.idAt(dim, q)) && !/water/.test(B.idAt(dim, { ...q, y: q.y - 1 }))) {
        banks.push(q);
        break;
      }
    }
  }
  banks.sort((a, b) => B.dist(a, l) - B.dist(b, l));
  for (const q of banks.slice(0, 4)) if (yield* Body.goTo(v, { ...q, r: 0.7 }, { tries: 1, wet: true, straight: true })) return true;
  return false;
}
want({ id: "get dry", score: (v) => (v.inWater && v.entity.isInWater ? 71 : 0), run: getDry, words: "getting out of the water", rest: 60 });

/** Of an evening, and whenever there's something to hear: at the bell, with the others. @param {any} v @returns {Generator<number | undefined, any>} */
function* gather(v) {
  const vil = v.vil;
  const mid = Vil.middle(vil);
  const at = spotNear(v, mid, 2.5, 6);
  if (!at || !(yield* Body.goTo(v, { ...at, r: 1 }, { speed: SPEED.stroll * 1.15, tries: 2 }))) return false;
  Body.lookAt(v, { x: mid.x + 0.5, y: mid.y + 1, z: mid.z + 0.5 }, 60);
  for (let i = 0; i < 3 + rand(4); i++) {
    yield 60 + rand(120);
    const w = company(v, 9);
    if (w && Math.random() < 0.3 + v.mind.t.chatty * 0.6) yield* S.converse(v, w);
    else if (Math.random() < 0.3) {
      const other = v.sees?.find((/** @type {any} */ s) => s.kind === "ours" || s.kind === "person");
      if (other) Body.lookAtEntity(v, other.e, 60);
      S.remark(v, world.getTimeOfDay() > 11200 ? "sunset" : "think", {}, { chance: 0.3 });
    }
    if (v.child && Math.random() < 0.5) return true;
  }
  M.eased(v, "fun", 0.3);
  return true;
}
want({ id: "gather", who: (v) => v.vil, score: (v, c) => (c.time > 8800 && c.time < 11600 && !c.rain ? 24 + M.needs(v, "talk") * 20 + v.mind.t.cheerful * 6 : 0), run: gather, words: "going to the bell to see who's about", rest: 900 });

// ---------------------------------------------------------------- idle hours
/** @param {any} v @returns {Generator<number | undefined, any>} */
function* stroll(v) {
  const l = v.entity.location;
  const vil = v.vil;
  let to;
  const way = vil && Vil.nearish(vil.paths.filter(() => Math.random() < 0.25), (p) => Math.abs(flat(Vil.at(p), l) - 14), 12);
  if (way) to = { x: way[0], y: way[1] + 1, z: way[2] };
  else to = spotNear(v, vil ? { x: vil.x, y: l.y, z: vil.z } : l, 5, vil ? 18 : 12);
  if (!to || !(yield* Body.goTo(v, { ...to, r: 1.2 }, { speed: SPEED.stroll, tries: 1 }))) return false;
  for (let i = 0; i < 1 + rand(3); i++) {
    yield 30 + rand(60);
    // something that catches its eye
    const dim = v.entity.dimension;
    const at = B.blockPos(v.entity.location);
    const f = v.mind.t.curious > 0.4 && Math.random() < 0.4 ? Vil.find(dim, { x: at.x - 4, y: at.y - 1, z: at.z - 4 }, { x: at.x + 4, y: at.y + 1, z: at.z + 4 }, FLOWERS)[0] : undefined;
    if (f) {
      Body.lookAt(v, { x: f.x + 0.5, y: f.y + 0.3, z: f.z + 0.5 }, 70, 1);
      S.remark(v, "flower", {}, { chance: 0.35 });
      yield 60;
    } else if (Vil.night() && v.mind.q === 6) S.remark(v, "stars", {}, { chance: 0.6 });
    else if (v.mind.q === 0) S.remark(v, "humming", {}, { chance: 0.25, quiet: true });
    else if (v.mind.q === 1) S.remark(v, "counting", {}, { chance: 0.25, quiet: true });
    else S.remark(v, "think", {}, { chance: 0.1, quiet: true });
  }
  M.eased(v, "fun", 0.25);
  return true;
}
const FLOWERS = "poppy dandelion cornflower allium azure_bluet oxeye_daisy blue_orchid lily_of_the_valley red_tulip orange_tulip white_tulip pink_tulip sunflower rose_bush peony lilac torchflower".split(" ").map((s) => "minecraft:" + s);
want({ id: "stroll", score: (v, c) => (c.night || c.rain ? 0 : 7 + v.mind.t.curious * 8 + M.needs(v, "fun") * 8), run: stroll, words: "stretching my legs", rest: 200 });

/** Sit down a while and let the world go by. @param {any} v @returns {Generator<number | undefined, any>} */
function* rest(v) {
  if (!indoors(v) && Math.random() < 0.5 && (v.hemmed ?? 0) < 2) {
    const to = spotNear(v, v.entity.location, 2, 7);
    if (to) yield* Body.goTo(v, { ...to, r: 0.8 }, { speed: SPEED.stroll, tries: 1 });
  }
  Body.sit(v);
  const reads = v.mind.t.curious > 0.6 && Math.random() < 0.3;
  if (reads) {
    Body.hold(v, "minecraft:book");
    Body.setAct(v, "read");
  }
  for (let i = 0; i < 3 + rand(5); i++) {
    yield 50 + rand(60);
    if (!reads && Math.random() < 0.25) {
      Body.setAct(v, "think");
      yield 40;
      Body.setAct(v, "none");
    }
    if (v.threat || v.danger) break;
  }
  if (reads) Body.hold(v);
  Body.stand(v);
  M.eased(v, "rest", 0.12);
  M.eased(v, "fun", reads ? 0.3 : 0.12);
  return true;
}
want({ id: "rest", still: true, score: (v, c) => (c.rain && !indoors(v) ? 0 : 5 + M.needs(v, "rest") * 22 + (1 - v.mind.t.diligent) * 7), run: rest, words: "having a sit-down", rest: 700 });

/** Home for the evening, and in out of the rain. @param {any} v @returns {Generator<number | undefined, any>} */
function* inside(v) {
  const h = home(v);
  if (!h) return false;
  if (Vil.weather.rain && Math.random() < 0.4) S.remark(v, Vil.weather.storm ? "storm" : "rain", {}, { chance: 0.6 });
  if (!(indoors(v) && flat(h, v.entity.location) < 4) && !(yield* Body.goTo(v, { ...h, r: 2 }, { speed: Vil.weather.rain ? SPEED.hurry : SPEED.walk, tries: 2 }))) return false;
  const act = pick(["think", "sit", "sit", "read", "none"]);
  if (act === "sit") Body.sit(v);
  else if (act === "read") {
    Body.hold(v, "minecraft:book");
    Body.setAct(v, "read");
  } else if (act === "think") Body.setAct(v, "think");
  for (let i = 0; i < 4 + rand(4); i++) {
    yield 60 + rand(60);
    const w = Math.random() < 0.35 ? company(v, 5) : undefined;
    if (w) {
      Body.setAct(v, "none");
      yield* S.converse(v, w);
    }
    if (v.threat || bedtime(v)) break;
  }
  if (act === "read") Body.hold(v);
  Body.stand(v);
  M.eased(v, "rest", 0.1);
  return true;
}
want({
  id: "home", score: (v, c) => {
    if (c.rain) return v.mind.q === 2 ? 4 : 46 - v.mind.t.diligent * 8;
    return c.time > 11300 && c.time < 13200 && v.job !== V.JOB.guard ? 38 + (1 - v.mind.t.brave) * 10 : 0;
  }, run: inside, words: () => (Vil.weather.rain ? "getting in out of the rain" : "on my way home"), rest: 100,
});
want({ id: "rain", who: (v) => v.mind.q === 2, score: (v, c) => (c.rain && !c.night ? 34 : 0), run: function* (v) {
  const to = spotNear(v, v.entity.location, 3, 9);
  if (to) yield* Body.goTo(v, { ...to, r: 1 }, { speed: SPEED.stroll, tries: 1 });
  S.remark(v, "rainLover", {}, { chance: 1 });
  Body.lookAt(v, { x: v.entity.location.x, y: v.entity.location.y + 9, z: v.entity.location.z + 3 }, 100);
  Body.setAct(v, "cheer");
  yield 40;
  Body.setAct(v, "none");
  M.feel(v, "joy", 0.2, "it's raining, and I love the rain");
  yield 100;
  return true;
}, words: "standing in the rain. Isn't it lovely?", rest: 500 });

// ---------------------------------------------------------------- hello
/** @param {any} v @returns {Generator<number | undefined, any>} */
function* greet(v) {
  const u = v.urge;
  v.urge = undefined;
  if (!u) return false;
  let e = u.e;
  try {
    if (!e.isValid) return false;
  } catch {
    return false;
  }
  const k = M.keyOf(e);
  const day = world.getDay();
  (v.greeted ??= new Map()).set(k, day);
  const d = B.dist(e.location, v.entity.location);
  const r = M.likes(v, k);
  // those who like them, or wonder who they are, come nearer
  if (d > 5 && r > -1 && (r > 3 || Math.random() < v.mind.t.curious * 0.8)) {
    const q = B.blockPos(e.location);
    yield* Body.goTo(v, { ...q, r: 2.6 }, { speed: r > 4 ? SPEED.hurry : SPEED.walk, tries: 1, near: true, until: () => !e.isValid || B.dist(e.location, v.entity.location) < 3.6 });
    if (!e.isValid) return true;
  }
  yield* Body.face(v, e.getHeadLocation());
  Body.lookAtEntity(v, e, 80, 2);
  const first = !M.recall(v, "met", Infinity, k);
  const text = u.topic ? L.line(v, u.topic, { who: k, what: u.what }) : L.hello(v, e);
  const t = S.say(v, text, { prio: 2 });
  if (r > -2) Body.setAct(v, "wave");
  if (k.startsWith("@")) {
    M.remember(v, "met", { w: k, v: first ? 0.45 : 0.2 });
    M.warm(v, k, first ? 0.3 : 0.1);
  }
  yield 34;
  Body.setAct(v, "none");
  yield Math.max(10, t - 34);
  // and a word more from those who've something to tell
  const n = k.startsWith("@") && r > -1 && Math.random() < 0.25 + v.mind.t.chatty * 0.6 ? M.news(v, k, 0.34) : undefined;
  if (n && e.isValid && B.dist(e.location, v.entity.location) < 8) {
    const s = L.tell(v, n);
    if (s) {
      M.told(v, k, n);
      Body.lookAtEntity(v, e, 90, 2);
      Body.setAct(v, "talk");
      yield S.say(v, s, { prio: 2 }) || 30;
      Body.setAct(v, "none");
    }
  }
  return true;
}
want({ id: "greet", still: true, score: (v, c) => (v.urge && v.urge.until > c.now ? 47 : 0), run: greet, words: "saying hello" });

/** Who a present goes to: whoever it has most to thank for. @param {any} v @returns {Generator<number | undefined, any>} */
function* present(v) {
  const s = v.sees?.find((/** @type {any} */ x) => x.seen && x.type === "minecraft:player" && M.likes(v, x.e) > 3.5);
  if (!s) return false;
  const e = s.e;
  const k = M.keyOf(e);
  const q = B.blockPos(e.location);
  yield* Body.goTo(v, { ...q, r: 2.4 }, { speed: SPEED.hurry, tries: 1, near: true, until: () => !e.isValid || B.dist(e.location, v.entity.location) < 3 });
  if (!e.isValid || B.dist(e.location, v.entity.location) > 5) return false;
  const what = PRESENTS[V.JOBS[v.job]?.id] ?? (v.child ? "minecraft:poppy" : "minecraft:bread");
  Body.hold(v, what);
  Body.lookAtEntity(v, e, 80, 2);
  yield 14;
  yield S.say(v, L.line(v, "gift", { who: k }), { prio: 3 }) || 20;
  Body.swing(v);
  toss(v, e, what);
  Body.hold(v);
  v.mind.k.gave = world.getDay();
  if (v.mind.f.thanks) v.mind.f.thanks[0] *= 0.4;
  M.feel(v, "joy", 0.2, `I gave ${M.nameOf(k)} something nice`);
  S.hearts(v);
  return true;
}
/** What each has to give. @type {Record<string, string>} */
const PRESENTS = { farmer: "minecraft:bread", fisherman: "minecraft:cooked_cod", shepherd: "minecraft:white_wool", fletcher: "minecraft:arrow", librarian: "minecraft:book", cartographer: "minecraft:empty_map", cleric: "minecraft:glass_bottle",
  armorer: "minecraft:iron_nugget", weaponsmith: "minecraft:flint", toolsmith: "minecraft:iron_nugget", butcher: "minecraft:cooked_beef", leatherworker: "minecraft:leather", mason: "minecraft:brick", nitwit: "minecraft:dandelion",
  builder: "minecraft:ladder", guard: "minecraft:arrow", miner: "minecraft:raw_iron" };
want({ id: "present", score: (v, c) => (!c.night && v.mind.k.gave !== c.day && M.felt(v, "thanks") > 0.35 && v.sees?.some((/** @type {any} */ x) => x.seen && x.type === "minecraft:player" && M.likes(v, x.e) > 3.5) ? 40 : 0), run: present,
  words: "looking for somebody I owe a present" });

// ---------------------------------------------------------------- children
/** @param {any} v @returns {Generator<number | undefined, any>} */
function* play(v) {
  const l = v.entity.location;
  const mate = (v.vil ? Vil.folkOf(v.vil) : []).filter((/** @type {any} */ w) => w !== v && w.child && Vil.here(w) && w.awake && w.pose !== 2 && B.dist(w.entity.location, l) < 32 && !w.threat).sort(() => Math.random() - 0.5)[0];
  const ground = v.vil ? { x: v.vil.x, y: l.y, z: v.vil.z } : l;
  if (mate && (!mate.task || mate.task.prio < 50)) {
    // tag: one runs, the other's after it, and then the other way round
    let it = v;
    const over = () => !Vil.here(mate) || v.threat || mate.threat || !M.doing(mate, "played");
    M.start(mate, "played", (function* () {
      while (v.playing === mate) yield 20;
      return true;
    })(), 49, "playing");
    v.playing = mate;
    try {
      for (let round = 0; round < 3 + rand(3); round++) {
        const other = it === v ? mate : v;
        S.say(it, L.line(it, "play"), { prio: 2, sound: "yes" });
        for (let t = 0; t < 26 && !over(); t++) {
          const a = it.entity.location;
          const b = other.entity.location;
          if (flat(a, b) < 1.2) break;
          Body.moveTo(it, b, { speed: SPEED.run * 1.02, tol: 0.4 });
          // (away from whoever's "it", and not further off than the village)
          const k = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          const back = flat(b, ground) > 16 ? 0.9 : 0.15;
          const to = { x: b.x + ((b.x - a.x) / k) * 4 + (ground.x - b.x) * back * 0.3 + Math.sin(t) * 2, y: b.y, z: b.z + ((b.z - a.z) / k) * 4 + (ground.z - b.z) * back * 0.3 + Math.cos(t) * 2 };
          if (Body.roomAt(other.entity.dimension, B.blockPos(to)) || Body.roomAt(other.entity.dimension, { ...B.blockPos(to), y: Math.floor(to.y) + 1 })) Body.moveTo(other, to, { speed: SPEED.run * 0.95, tol: 0.3 });
          else Body.stop(other);
          yield 6;
        }
        if (over()) break;
        Body.swing(it);
        Body.stop(v);
        Body.stop(mate);
        it = other;
        yield 12;
      }
    } finally {
      v.playing = undefined;
      if (Vil.here(mate)) Body.stop(mate);
    }
    for (const w of [v, mate]) {
      if (!Vil.here(w)) continue;
      M.eased(w, "fun", 0.8);
      M.eased(w, "talk", 0.4);
      M.feel(w, "joy", 0.25, `I played with ${(w === v ? mate : v).mind.n}`);
      M.warm(w, w === v ? mate : v, 0.5);
    }
    return true;
  }
  // nobody to play with: after a hen, or round and round
  const beast = v.sees?.find((/** @type {any} */ s) => s.kind === "beast" && s.seen && s.d < 12);
  for (let i = 0; i < 4 && !v.threat; i++) {
    if (beast?.e.isValid) {
      if (i === 0) S.say(v, pick(["Come here, you!", "I'm going to get you!"]), { prio: 2 });
      yield* Body.goTo(v, { ...B.blockPos(beast.e.location), r: 1.5 }, { speed: SPEED.run, tries: 1, near: true });
    } else {
      const to = spotNear(v, ground, 3, 12);
      if (to) yield* Body.goTo(v, { ...to, r: 1 }, { speed: SPEED.run, tries: 1 });
    }
    yield 10 + rand(20);
  }
  M.eased(v, "fun", 0.6);
  return true;
}
want({ id: "play", who: (v) => v.child, score: (v, c) => (c.night || c.rain || v.playing ? 0 : 18 + M.needs(v, "fun") * 40), run: play, words: "playing", rest: 160 });
/** Children look on at work, and go after the grown. @param {any} v @returns {Generator<number | undefined, any>} */
function* tagAlong(v) {
  const w = (v.vil ? Vil.folkOf(v.vil) : []).filter((/** @type {any} */ x) => !x.child && Vil.here(x) && x.pose !== 2 && B.dist(x.entity.location, v.entity.location) < 30).sort(() => Math.random() - 0.5)[0];
  if (!w) return false;
  for (let i = 0; i < 5; i++) {
    if (!Vil.here(w) || v.threat) return true;
    yield* Body.goTo(v, { ...B.blockPos(w.entity.location), r: 2 }, { speed: SPEED.hurry, tries: 1, near: true });
    Body.lookAtEntity(v, w.entity, 80);
    yield 50 + rand(50);
  }
  if (S.free(w) && Math.random() < 0.5) yield* S.converse(v, w);
  M.eased(v, "fun", 0.3);
  return true;
}
want({ id: "tag along", who: (v) => v.child, score: (v, c) => (c.night || c.rain ? 0 : 14 + v.mind.t.curious * 12), run: tagAlong, words: "seeing what the grown-ups are up to", rest: 600 });

// ---------------------------------------------------------------- sad days and good days
want({
  id: "mourn", who: (v) => v.grief, score: (v, c) => (v.grief.until < c.now ? 0 : c.night ? 0 : 45), words: () => "saying goodbye to somebody", run: function* (v) {
    const g = v.grief;
    v.grief = undefined;
    const to = spotNear(v, g.at, 1.5, 4);
    if (!to || !(yield* Body.goTo(v, { ...to, r: 1 }, { speed: SPEED.stroll, tries: 2 }))) return false;
    yield* Body.face(v, { x: g.at.x, y: g.at.y + 0.3, z: g.at.z });
    Body.setAct(v, v.job === V.JOB.cleric ? "pray" : "cry");
    S.say(v, L.line(v, "mourn", { who: g.who }), { prio: 3 });
    for (let i = 0; i < 6; i++) {
      Body.lookAt(v, { x: g.at.x, y: g.at.y, z: g.at.z }, 60, 2);
      yield 50;
    }
    Body.setAct(v, "none");
    return true;
  },
});
want({
  id: "cheer", who: (v) => v.glad, score: (v, c) => (v.glad.until < c.now ? 0 : 48), words: () => "celebrating", run: function* (v) {
    const g = v.glad;
    v.glad = undefined;
    if (g.at && flat(g.at, v.entity.location) > 8) {
      const to = spotNear(v, g.at, 2, 6);
      if (to) yield* Body.goTo(v, { ...to, r: 1 }, { speed: SPEED.hurry, tries: 1, near: true });
    }
    if (g.at) yield* Body.face(v, { x: g.at.x, y: g.at.y + 1, z: g.at.z });
    Body.setAct(v, "cheer");
    S.remark(v, "cheer", {}, { chance: 0.8 });
    yield 70 + rand(50);
    Body.setAct(v, "none");
    M.eased(v, "fun", 0.5);
    return true;
  },
});
/** Good news for the whole village. @param {any} vil @param {string} why @param {Vector3} [at] */
export function rejoice(vil, why, at) {
  for (const v of Vil.folkOf(vil)) {
    M.feel(v, "joy", 0.35, why);
    if (!v.threat && v.pose !== 2 && Math.random() < 0.7) v.glad = { until: system.currentTick + 1200, at };
  }
}

// ---------------------------------------------------------------- danger
/** What else somebody may do about a danger than run from it (a guard, a smith with a golem near): true if they see to it. @type {Array<(v: any, d: any, now: number) => boolean>} */
export const bold = [];

/** Somewhere to run to: behind a door, if that's not toward what it's running from. @param {any} v @param {any} d @param {Set<string>} no */
function refuge(v, d, no) {
  const l = v.entity.location;
  const own = v.mind.b && key3(v.mind.b);
  const far = flat(d.at, l);
  let best;
  let least = Infinity;
  if (d.kind !== "giant" && v.vil) {
    for (const s of v.vil.beds) {
      const k = key3(s);
      if (no.has(k)) continue;
      const q = Vil.at(s);
      const a = B.dist(q, l);
      const b = flat(q, d.at);
      if (a > 60 || b < 6 || b < a * 0.7) continue;
      const turn = Math.abs(B.wrap(B.yawTo(l, q) - B.yawTo(l, d.at)));
      if (turn < 45 && far < a) continue;
      const c = a - b * 0.35 - (k === own ? 10 : 0);
      if (c < least) {
        least = c;
        best = { ...q, k, door: true };
      }
    }
  }
  if (best) return best;
  // no house: away from it
  const dim = v.entity.dimension;
  const back = B.yawTo(d.at, l);
  const run = d.kind === "giant" ? 34 : 17;
  for (const turn of [0, 25, -25, 55, -55, 90, -90]) {
    const f = B.forward(back + turn);
    for (const k of [run, run * 0.6]) {
      const x = Math.floor(l.x + f.x * k);
      const z = Math.floor(l.z + f.z * k);
      const y = U.groundY(dim, x, z, l.y + 8, 24);
      if (y !== undefined && Body.roomAt(dim, { x, y: Math.floor(y), z })) return { x, y: Math.floor(y), z, k: "", door: false };
    }
  }
  return undefined;
}
/** Shut whatever door's open near it. @param {any} v */
export function shutDoors(v) {
  const l = B.blockPos(v.entity.location);
  for (const s of v.vil?.doors ?? []) if (Math.abs(s[0] - l.x) < 6 && Math.abs(s[2] - l.z) < 6 && Math.abs(s[1] - l.y) < 3) Body.door(v, { x: s[0], y: s[1], z: s[2] }, false);
}
/** @param {any} v @returns {Generator<number | undefined, any>} */
function* flee(v) {
  Body.stand(v);
  Body.hold(v);
  const no = new Set();
  const what = v.danger?.type;
  const fresh = () => v.danger && system.currentTick - v.danger.t < 260;
  try {
    for (let k = 0; k < 6 && fresh(); k++) {
      const to = refuge(v, v.danger, no);
      if (!to) {
        yield 10;
        continue;
      }
      const near = B.dist(to, v.entity.location) < 3 && indoors(v);
      const start = system.currentTick;
      const ok = near || (yield* Body.goTo(v, { x: to.x, y: to.y, z: to.z, r: to.door ? 1.8 : 2 }, {
        speed: SPEED.run, tries: 1, near: true, wet: true, nodes: 1600,
        // (it's in the way after all)
        until: () => to.door && system.currentTick - start > 30 && v.threat && v.threat.d < 6 && Math.abs(B.wrap(B.yawTo(v.entity.location, to) - B.yawTo(v.entity.location, v.threat))) < 50,
      }));
      if (!ok || !(near || B.flat(to, v.entity.location) < 4)) {
        if (to.k) no.add(to.k);
        continue;
      }
      if (!to.door) continue;
      shutDoors(v);
      Body.setPose(v, "crouch");
      Body.setAct(v, "cower");
      S.remark(v, "inside", {}, { chance: 0.5, quiet: true });
      while (fresh()) {
        yield 10;
        if (v.threat && v.threat.d < 3.6 && v.threat.seen) {
          // it's got in
          no.add(to.k);
          break;
        }
        if (v.danger && Math.random() < 0.3) Body.lookAt(v, v.danger.at, 20);
      }
      Body.setPose(v, "stand");
      Body.setAct(v, "none");
    }
  } finally {
    v.danger = fresh() ? v.danger : undefined;
    if (v.pose === 1) Body.setPose(v, "stand");
  }
  if (!v.danger) {
    yield 30;
    if (v.mind.f.fear) v.mind.f.fear[0] *= 0.6;
    S.remark(v, "safe", {}, { chance: 0.6, prio: 2 });
    M.feel(v, "joy", 0.1, what ? `${V.folk(what)} came, and I got away` : "it's over");
    yield 20;
  }
  return true;
}

/** What it does about what's out there (every time it's looked about). @param {any} v @param {number} now */
export function danger(v, now) {
  const s = v.threat;
  const d0 = v.danger;
  if (s && (s.kind === "giant" ? s.d < 60 : s.d < (v.job === V.JOB.guard ? 22 : 15))) v.danger = { e: s.e, id: s.id, type: s.type, kind: s.kind, at: { x: s.x, y: s.y, z: s.z }, d: s.d, t: now, seen: s.seen };
  else if (v.warned && now - v.warned.t < 30 && B.dist(v.warned.at, v.entity.location) < 30) {
    v.danger = { type: v.warned.type, kind: "monster", at: v.warned.at, d: B.dist(v.warned.at, v.entity.location), t: now, told: true };
    v.warned = undefined;
  }
  const d = v.danger;
  if (!d) return;
  if (now - d.t > 260) {
    v.danger = undefined;
    return;
  }
  if (!d0) {
    M.feel(v, "fear", d.kind === "giant" ? 1 : d.told ? 0.25 : 0.45, d.told ? "somebody cried out" : `there was ${V.folk(d.type)}`);
    if (!d.told) M.remember(v, d.kind === "giant" ? "giant" : "monster", { w: d.type, at: d.at, v: d.kind === "giant" ? 1 : 0.6 });
  }
  for (const fn of bold) if (fn(v, d, now)) return;
  // (safe behind its own door, it stays there)
  if (v.pose === 2 && d.kind !== "giant" && !(s && s.d < 4)) return;
  if (v.task && v.task.prio >= 94) return;
  if (!d.told) S.cry(v, d);
  M.start(v, "flee", flee(v), 94, () => `hiding from ${V.folk(d.type)}`);
}
M.onSight.push((v, s) => {
  const day = world.getDay();
  if (s.kind === "person") {
    const k = M.keyOf(s.e);
    if (v.task && v.task.prio > 46) return;
    v.greeted ??= new Map();
    const since = v.greeted.get(k);
    const first = !M.recall(v, "met", Infinity, k);
    if (since === day || s.d > 12) return;
    // (they don't all run up at once)
    if (!first && Math.random() > 0.25 + v.mind.t.cheerful * 0.35 + Math.max(0, M.likes(v, k)) * 0.08) return;
    v.urge = { e: s.e, until: system.currentTick + 160 };
    try {
      const h = s.e.getComponent("minecraft:health");
      if (h && h.currentValue < h.effectiveMax * 0.35) v.urge.topic = "hurtYou";
    } catch {
      /* as well as can be seen */
    }
  } else if (s.kind === "golem") S.remark(v, "golem", {}, { chance: 0.08 });
  else if (s.kind === "beast" && s.d < 6) S.remark(v, "beast", {}, { chance: 0.05 });
});
M.onSound.push((v, h) => {
  const now = system.currentTick;
  if (v.pose === 2) return;
  Body.lookAt(v, h.at, 40, 1);
  if (h.kind === "boom") {
    M.feel(v, "fear", h.d < 24 ? 0.5 : 0.25, "there was a great bang");
    M.remember(v, "boom", { at: h.at, v: h.d < 30 ? 0.6 : 0.35 });
    if (now - (v.startled ?? -999) > 200) S.remark(v, "boom", {}, { chance: 0.6, prio: 3 });
    v.startled = now;
  } else if (h.kind === "bell" && v.vil && Vil.alarmed(v.vil)) {
    const a = v.vil.alarm;
    v.warned = { type: a.what, at: a.at, t: now };
    S.remark(v, "bell", {}, { chance: 0.25, prio: 3 });
  } else if (h.kind === "break" || h.kind === "place" || h.kind === "door") {
    if (Vil.night() && !h.by?.mind && Math.random() < 0.2) S.remark(v, "noise", {}, { chance: 0.5, quiet: true });
  }
});

/** Ring the bell: everybody in the village hears it. @param {any} v @param {any} vil */
export function* ring(v, vil) {
  const p = Vil.middle(vil);
  if (!(yield* Body.goBeside(v, p, { speed: SPEED.run, tries: 1, reach: 2 }))) return false;
  for (let i = 0; i < 4; i++) {
    Body.swing(v);
    const at = { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 };
    U.sound(v.entity.dimension, "block.bell.hit", at, 2, 1);
    M.sound(v.entity.dimension, at, "bell", v);
    yield 14;
  }
  vil.rung = system.currentTick;
  return true;
}
// somebody who's near the bell and keeps their head rings it before they run
bold.push((v, d, now) => {
  const vil = v.vil;
  if (!vil?.bells.length || v.child || v.job === V.JOB.guard || d.kind === "giant" || (vil.rung && now - vil.rung < 1200) || (vil.ringer && Vil.here(vil.ringer) && M.doing(vil.ringer, "ring"))) return !!v.task && v.task.name === "ring";
  const p = Vil.middle(vil);
  const l = v.entity.location;
  if (v.mind.t.brave < 0.35 || flat(p, l) > 14 || flat(p, d.at) < 7 || d.d < 6) return false;
  vil.ringer = v;
  if (!d.told) S.cry(v, d);
  M.start(v, "ring", ring(v, vil), 95, "ringing the bell");
  return true;
});

// ---------------------------------------------------------------- being hit
/** Called when somebody hits one of them, for the guards: (victim, who did it). @type {Array<(v: any, by: Entity) => void>} */
export const crimes = [];
/** @param {any} v @param {any} source the damage source @param {number} damage */
export function onHurt(v, source, damage) {
  const now = system.currentTick;
  v.hurtAt = now;
  const by = source.damagingEntity;
  let type = "";
  try {
    type = by?.typeId ?? "";
  } catch {
    type = "";
  }
  if (v.pose === 2) {
    v.stirred = now;
    Body.getUp(v);
  }
  const person = type === "minecraft:player" || type === "zt:player";
  if (type) v.hitBy = { type, t: now, e: by };
  if (person) {
    const k = M.keyOf(by);
    const again = !!M.recall(v, "punched", 24000, k) && now - (v.punchedAt ?? -9999) < 1200;
    v.punchedAt = now;
    M.warm(v, k, -Math.min(4, 1.5 + damage * 0.3));
    M.feel(v, v.mind.t.brave > 0.6 ? "anger" : "fear", 0.4, `${M.nameOf(k)} hit me`);
    M.feel(v, "sad", 0.15, `${M.nameOf(k)} hit me`);
    M.remember(v, "punched", { w: k, at: v.entity.location, v: 0.8 });
    if (v.leader === by) S.stop(v);
    v.talking = undefined;
    for (const fn of crimes) fn(v, by);
    // whoever sees it thinks the less of them
    for (const w of Vil.people.values()) {
      if (w === v || !w.awake || !Vil.here(w) || !M.seesNow(w, by.id)) continue;
      M.warm(w, k, -1);
      M.remember(w, "punched", { w: k, v: 0.4, h: v.mind.n });
    }
    if (v.job === V.JOB.guard) return;
    S.say(v, L.line(v, again ? "hitAgain" : "hitByYou", { who: k }), { prio: 8, sound: "hit" });
    if (!v.task || v.task.prio < 93) M.start(v, "run off", runOff(v, by), 93, () => `getting away from ${M.nameOf(k)}`);
    return;
  }
  S.say(v, L.line(v, "hurt"), { prio: 6, sound: "hit" });
  if (type && Vil.monster({ e: by, type })) {
    M.feel(v, "fear", 0.5, `${V.folk(type)} got me`);
    M.remember(v, "hurt", { w: type, at: v.entity.location, v: 0.8 });
    const l = by.location;
    v.danger = { e: by, id: by.id, type, kind: "monster", at: l, d: B.dist(l, v.entity.location), t: now, seen: true };
    danger(v, now);
  }
}
/** Away from somebody who's hit it. @param {any} v @param {Entity} by @returns {Generator<number | undefined, any>} */
function* runOff(v, by) {
  Body.stand(v);
  for (let k = 0; k < 2; k++) {
    let at;
    try {
      at = by.location;
    } catch {
      break;
    }
    if (flat(at, v.entity.location) > 14) break;
    const to = refuge(v, { at, kind: "monster", type: "minecraft:player" }, new Set());
    if (!to) break;
    yield* Body.goTo(v, { x: to.x, y: to.y, z: to.z, r: 2 }, { speed: SPEED.run, tries: 1, near: true, nodes: 1400 });
  }
  yield 40;
  return true;
}
/** One of them's dead: what that is to the others. @param {any} v @param {string} cause the type of whatever did it ("" if nobody did) @param {Vector3} at */
export function onDeath(v, cause, at) {
  const vil = v.vil;
  const n = v.mind.n;
  const taken = /zombie|husk|drowned/.test(cause);
  for (const w of Vil.people.values()) {
    if (w === v || !Vil.here(w) || (w.vil !== vil && !M.seesNow(w, v.id))) continue;
    const r = M.likes(w, n);
    const saw = M.seesNow(w, v.id);
    M.remember(w, "death", { w: n, s: cause, at, v: saw ? 1 : 0.6 });
    M.feel(w, "sad", 0.3 + Math.max(0, r) * 0.06, `${n} is gone`);
    if (cause === "minecraft:player" && v.hitBy?.e) M.warm(w, v.hitBy.e, saw ? -6 : -3);
    if (r > 0.5 || w.mind.t.kind > 0.7) w.grief = { who: n, at, until: system.currentTick + 6000 };
  }
  if (vil) {
    if (vil.homes) for (const [k, o] of Object.entries(vil.homes)) if (o[0] === n) delete vil.homes[k];
    Vil.chronicle(vil, `${n} the ${v.child ? "child" : V.jobName(v.job)} ${taken ? "was taken by the walking dead" : cause ? `was killed by ${cause === "minecraft:player" ? "a stranger" : V.folk(cause)}` : "died"}.`);
  }
}
/** A monster's been killed near them: who by? @param {Vector3} at @param {import("@minecraft/server").Dimension} dim @param {string} type @param {any} by */
export function onMonsterKilled(at, dim, type, by) {
  const k = M.keyOf(by);
  for (const w of Vil.people.values()) {
    if (!w.awake || !Vil.here(w) || w.entity.dimension.id !== dim.id || B.dist(w.entity.location, at) > 20) continue;
    if (w.danger?.type === type) w.danger.t = Math.min(w.danger.t, system.currentTick - 200);
    if (!k || k === w.mind.n) continue;
    const afraid = M.felt(w, "fear") > 0.2 || w.threat;
    M.remember(w, afraid && k.startsWith("@") ? "saved" : "kill", { w: k, s: V.folk(type), at, v: afraid ? 0.85 : 0.45 });
    if (!afraid) continue;
    M.warm(w, k, 1.6);
    M.feel(w, "thanks", 0.5, `${M.nameOf(k)} saved us from ${V.folk(type)}`);
    if (k.startsWith("@")) w.urge = { e: by, until: system.currentTick + 500, topic: "thanksSaved" };
  }
}
/** Something of theirs has been broken by a player. @param {import("@minecraft/server").Dimension} dim @param {Vector3} at @param {string} id @param {any} by */
export function onTheft(dim, at, id, by) {
  const what = id === "minecraft:bed" ? "a bed" : id === "minecraft:bell" ? "our bell" : id in V.CROPS ? "our crops" : /_door$/.test(id) ? "somebody's door" : V.SITE_OF.has(id) ? "somebody's table" : undefined;
  if (!what) return;
  const k = M.keyOf(by);
  for (const w of Vil.people.values()) {
    if (!w.awake || !Vil.here(w) || w.entity.dimension.id !== dim.id || !M.seesNow(w, by.id)) continue;
    M.remember(w, "theft", { w: k, s: what, at, v: 0.5 });
    M.warm(w, k, -0.9);
    M.feel(w, "anger", 0.2, `${M.nameOf(k)} broke ${what}`);
    S.remark(w, "hitAgain", {}, { chance: 0.1 });
  }
}
