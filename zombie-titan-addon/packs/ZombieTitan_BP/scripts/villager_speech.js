// The villagers speaking: what they say stands over their heads while they say it, in their own voices; they talk with one
// another (and pass on what they've seen and heard), cry out when there's danger, and talk with players who crouch and
// tap them, or tap Talk. Their words come from their minds (villager_lines.js), or, if it's been chosen in the Villager
// Settings and there's a Player AI Bridge, from a real AI that's told what's in their minds.
import { system, world } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import * as B from "./bot_body.js";
import * as Chat from "./bot_chat.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import * as L from "./villager_lines.js";
import * as M from "./villager_mind.js";
import { settings } from "./villager_settings.js";
import * as Vil from "./villager_village.js";
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const { pick, nameOf } = M;

// ---------------------------------------------------------------- what stands over its head
/** Where the players are, asked once every few ticks. */
const watch = { at: -99, list: /** @type {Array<{p: Player, l: Vector3, dim: string}>} */ ([]) };
export function players() {
  const now = system.currentTick;
  if (now - watch.at > 4) {
    watch.at = now;
    watch.list = [];
    for (const p of world.getAllPlayers()) {
      try {
        watch.list.push({ p, l: p.location, dim: p.dimension.id });
      } catch {
        /* just left */
      }
    }
  }
  return watch.list;
}
/** How far the nearest player is. @param {any} v */
export function playerNear(v) {
  const l = v.entity.location;
  const dim = v.entity.dimension.id;
  let best = Infinity;
  for (const q of players()) if (q.dim === dim) best = Math.min(best, B.dist(q.l, l));
  return best;
}

/** Break what's said into short lines. @param {string} text @param {number} [width] */
export function lines(text, width = 27) {
  const out = [];
  let row = "";
  for (const word of text.split(" ")) {
    if (row && row.length + 1 + word.length > width) {
      out.push(row);
      row = word;
    } else row = row ? row + " " + word : word;
  }
  if (row) out.push(row);
  return out;
}
/** What it's called when it says nothing. @param {any} v */
export function title(v) {
  const j = v.child ? "child" : V.jobName(v.job);
  return `§f${v.mind.n}\n§7${j}`;
}
/** @param {any} v @param {string} tag */
function show(v, tag) {
  if (v.tag === tag) return;
  v.tag = tag;
  try {
    v.entity.nameTag = tag;
  } catch {
    /* gone */
  }
}
/** Has somebody given it another name (with a name tag)? @param {any} v */
function renamed(v) {
  if (v.tag === undefined) return;
  let is;
  try {
    is = v.entity.nameTag;
  } catch {
    return;
  }
  if (is === v.tag || !is) return;
  const n = is.replace(/§./g, "").split("\n")[0].trim().slice(0, 24);
  if (!n || n === v.mind.n) return;
  v.mind.n = n;
  v.mind.own = true;
  v.tag = undefined;
  M.changed(v);
  say(v, pick([`${n}? I like the sound of that.`, `${n}. Yes. That's me from now on.`, `${n}! What a fine name.`]), { sound: "yes" });
}
/** Over its head: what it says, or who it is to somebody who comes near. @param {any} v @param {number} now */
export function tagTick(v, now) {
  renamed(v);
  const s = v.speech;
  if (s && s.until > now) return;
  if (s) {
    v.speech = undefined;
    B.prop(v, "zt:say", 0);
    if (acting(v) === "talk" && !v.with) Body.setAct(v, "none");
  }
  const d = playerNear(v);
  show(v, d < (v.tag ? 8 : 6.5) && v.pose !== 2 ? title(v) : "");
}
const acting = (/** @type {any} */ v) => V.ACTS[v.act];

/** How long something takes to say (and read). @param {string} text */
export const long = (text) => Math.min(130, 34 + Math.round(text.length * 1.15));
/**
 * Say something. What matters less doesn't cut off what matters more.
 * @param {any} v @param {string} text
 * @param {{prio?: number, sound?: string, quiet?: boolean, to?: any, always?: boolean}} [o] sound: idle, yes, no or haggle; quiet: under its breath; always: even if they're
 *   told to keep quiet (it answers a player)
 * @returns {number} how long that takes, in ticks (0 if it didn't)
 */
export function say(v, text, o = {}) {
  if (!text || !Vil.here(v) || (v.pose === 2 && !o.always)) return 0;
  const now = system.currentTick;
  const prio = o.prio ?? 1;
  if (v.speech && v.speech.until > now && v.speech.prio > prio) return 0;
  const t = long(text);
  voice(v, o.sound ?? (/\?$/.test(text) ? "haggle" : "idle"), o.quiet ? 0.35 : prio > 5 ? 1 : 0.7);
  if (!settings().speech && !o.always) return 0;
  v.speech = { text, until: now + t, prio };
  v.lastSaid = { text, at: now };
  show(v, "§f" + lines(text).slice(0, 5).join("\n§f") + `\n§7${v.mind.n}`);
  B.prop(v, "zt:say", 1);
  system.runTimeout(() => {
    if (Vil.here(v) && (!v.speech || v.speech.text === text)) B.prop(v, "zt:say", 0);
  }, Math.min(t, 14 + text.length));
  if (settings().chat && !o.quiet) {
    const l = v.entity.location;
    for (const q of players()) if (q.dim === v.entity.dimension.id && B.dist(q.l, l) < 18) q.p.sendMessage(`§7<§f${v.mind.n}§7> §f${text}`);
  }
  return t;
}
/** Its voice. @param {any} v @param {string} kind @param {number} [volume] */
export function voice(v, kind, volume = 0.7) {
  const now = system.currentTick;
  if (now - (v.voiced ?? -99) < 12 || kind === "none") return;
  v.voiced = now;
  const at = v.entity.location;
  U.sound(v.entity.dimension, "mob.villager." + kind, { x: at.x, y: at.y + 1.6, z: at.z }, volume, v.child ? 1.45 : v.mind.p);
}
/** Say one of the lines for something, now and then (the talkative more often). @param {any} v @param {string} topic @param {Record<string, any>} [vars] @param {any} [o] chance: how likely it is at all */
export function remark(v, topic, vars, o = {}) {
  if (Math.random() > (o.chance ?? 0.5) * (0.5 + v.mind.t.chatty)) return 0;
  // (nobody talks without end: not all of them at once, either)
  const now = system.currentTick;
  if (!o.prio && now - (v.lastSaid?.at ?? -999) < 200) return 0;
  return say(v, L.line(v, topic, vars), o);
}

/**
 * Cry out about a danger: those who hear it know too.
 * @param {any} v @param {any} s what it's seen ({type, x, y, z, kind})
 */
export function cry(v, s) {
  const now = system.currentTick;
  if (now - (v.cried ?? -999) < 260) return;
  v.cried = now;
  const type = s.type;
  say(v, L.line(v, s.kind === "giant" ? "giant" : "monster", { what: V.folk(type) }), { prio: 8, sound: "hit" });
  const l = v.entity.location;
  if (v.vil && Vil.villageAt(v.entity.dimension.id, l, 24) === v.vil) Vil.alarm(v.vil, s, type, v);
  M.sound(v.entity.dimension, l, "cry", v);
  for (const w of Vil.people.values()) {
    if (w === v || !w.awake || !Vil.here(w) || w.entity.dimension.id !== v.entity.dimension.id || B.dist(w.entity.location, l) > 22) continue;
    w.warned = { type, at: { x: s.x, y: s.y, z: s.z }, t: now, by: v };
    M.remember(w, s.kind === "giant" ? "giant" : "monster", { w: type, at: s, v: 0.4, h: v.mind.n });
  }
}

// ---------------------------------------------------------------- with one another
/** Is somebody free to talk? @param {any} w */
export const free = (w) => Vil.here(w) && w.awake && w.pose !== 2 && w.pose !== 4 && !w.busy && !w.with && !w.threat && (!w.task || w.task.prio < 36) && !w.speech;
/** Stand and listen (and answer) as long as the other one's talking. @param {any} w @param {any} v @returns {Generator<number, void>} */
function* listen(w, v) {
  try {
    for (let t = 0; t < 260 && v.with === w && Vil.here(v); t++) {
      const d = B.flat(w.entity.location, v.entity.location);
      if (d > 7) break;
      if (w.pose !== 3) Body.stop(w);
      Body.lookAtEntity(w, v.entity, 20, 2);
      yield 6;
    }
  } finally {
    if (w.with === v) w.with = undefined;
    Body.setAct(w, "none");
  }
}
/**
 * Go up to somebody and talk a while: hello, whatever's new, or this and that. What's told is known to both after.
 * @param {any} v @param {any} w @param {{far?: number}} [o] @returns {Generator<number | undefined, boolean>}
 */
export function* converse(v, w, o = {}) {
  const apart = () => B.flat(v.entity.location, w.entity.location);
  if (apart() > 2.6) {
    const l = B.blockPos(w.entity.location);
    if (!(yield* Body.goTo(v, { x: l.x, y: l.y, z: l.z, r: 1.6 }, { speed: v.child ? Body.SPEED.hurry : Body.SPEED.stroll * 1.2, tries: 2, until: () => apart() < 2.3 || !free(w) }))) if (apart() > 3.5) return false;
  }
  if (!free(w) || apart() > 4) return false;
  v.with = w;
  w.with = v;
  M.start(w, "listen", listen(w, v), 37, () => `talking to ${v.mind.n}`);
  const both = [v, w];
  try {
    const key = M.keyOf(w);
    let n;
    /** @type {{lines: string[], topic: string, news?: any}} */
    let talk;
    const first = M.news(v, key, v.mind.t.chatty > 0.6 ? 0.18 : 0.26);
    const known = [...new Set([...Object.keys(v.mind.rel), ...Object.keys(w.mind.rel)])].filter((k) => k !== key && k !== v.mind.n);
    if (first && (n = L.tell(v, first))) talk = { lines: [n, L.reply(w, first)], topic: "news", news: first };
    else if (known.length && Math.random() < 0.3) talk = L.gossip(v, w, pick(known));
    else if (!v.child && !w.child && Math.random() < 0.35) talk = { lines: [pick([`How's the work going, ${w.mind.n}?`, `Busy, ${w.mind.n}?`, `What have you been up to, ${w.mind.n}?`]), L.aboutWork(w), pick(["Good to hear.", "I don't envy you.", "Well, keep at it.", "Let me know if you need a hand."])], topic: "work" };
    else if (Math.random() < 0.3) talk = { lines: [pick([`How are you, ${w.mind.n}?`, "You look thoughtful. All well?"]), L.howAmI(w), M.strongest(w).what === "sad" ? pick(["It'll pass. Come and have some soup.", "I'm sorry to hear it."]) : pick(["Glad to hear it.", "Same here."])], topic: "how" };
    else talk = L.chatter(v, w);
    // a word of greeting, if they haven't met today
    const day = world.getDay();
    v.greeted ??= new Map();
    if (v.greeted.get(key) !== day) {
      v.greeted.set(key, day);
      (w.greeted ??= new Map()).set(v.mind.n, day);
      yield* turn(v, w, L.hello(v, w));
      yield* turn(w, v, L.hello(w, v));
    }
    let who = v;
    for (const s of talk.lines) {
      const other = who === v ? w : v;
      if (!Vil.here(other) || w.with !== v || v.threat || w.threat) return true;
      yield* turn(who, other, s);
      who = other;
    }
    if (talk.news) share(v, w, talk.news);
    const like = M.likes(v, key);
    for (const x of both) {
      M.eased(x, "talk", 0.7);
      M.warm(x, x === v ? w : v, 0.25 + Math.random() * 0.3);
      if (like > 2) M.feel(x, "joy", 0.08, `I had a good talk with ${(x === v ? w : v).mind.n}`);
    }
    // somebody who's low gets cheered up by somebody who cares
    if (M.felt(w, "sad") > 0.4 && v.mind.t.kind > 0.5) {
      yield* turn(v, w, pick(["Come here. It'll be all right.", "You're not alone, you know."]));
      w.mind.f.sad[0] *= 0.6;
      M.warm(w, v, 1);
    }
    return true;
  } finally {
    for (const x of both) {
      if (x.with === (x === v ? w : v)) x.with = undefined;
      if (Vil.here(x)) Body.setAct(x, "none");
    }
  }
}
/** One of them says something and the other listens. @param {any} v @param {any} w @param {string} text */
function* turn(v, w, text) {
  Body.lookAtEntity(v, w.entity, 60, 2);
  Body.lookAtEntity(w, v.entity, 60, 2);
  yield 6;
  const t = say(v, text, { prio: 2 }) || (settings().speech ? 20 : 34);
  Body.setAct(v, "talk");
  Body.setAct(w, "none");
  yield Math.max(24, t - 8);
  Body.setAct(v, "none");
  yield 6;
}
/** What one of them's told is the other's to know, too. @param {any} v @param {any} w @param {any} m */
export function share(v, w, m) {
  M.told(v, w.mind.n, m);
  M.told(w, v.mind.n, M.remember(w, m.k, { w: m.w, s: m.s, v: Math.max(0.15, m.v * 0.7), h: m.h ?? v.mind.n, t: m.t, at: m.x === undefined ? undefined : { x: m.x, z: m.z ?? 0 } }));
  // (and it's felt: what's told of a friend, or of something at the door)
  if (/monster|giant|hurt/.test(m.k)) M.feel(w, "fear", 0.15, `${v.mind.n} told me what's out there`);
  else if (/punched|theft/.test(m.k) && m.w?.startsWith("@")) M.warm(w, m.w, -0.8);
  else if (/saved|gift|kill/.test(m.k) && m.w?.startsWith("@")) M.warm(w, m.w, 0.6);
  else if (m.k === "death") M.feel(w, "sad", 0.2, `${nameOf(m.w)} is gone`);
  else if (/birth|built|found/.test(m.k)) M.feel(w, "joy", 0.15, m.k === "birth" ? "there's a new baby in the village" : `they've ${m.k === "built" ? "finished" : "found"} ${m.w}`);
}

// ---------------------------------------------------------------- with players
/** Stay with a player who's talking to it. @param {any} v @param {Player} p @returns {Generator<number, void>} */
function* attend(v, p) {
  v.talking = p;
  try {
    for (let t = 0; t < 400 && v.talking === p; t++) {
      let there = false;
      try {
        there = p.isValid && p.dimension.id === v.entity.dimension.id && B.dist(p.location, v.entity.location) < 9;
      } catch {
        there = false;
      }
      if (!there || (v.threat && v.threat.d < 10)) break;
      Body.stop(v);
      Body.lookAtEntity(v, p, 20, 4);
      yield 4;
    }
  } finally {
    if (v.talking === p) v.talking = undefined;
  }
}
/** Done talking. @param {any} v @param {Player} p */
function part(v, p) {
  if (v.talking === p) v.talking = undefined;
}

/** A player wants a word with it. @param {Player} p @param {any} v */
export function talk(p, v) {
  if (!Vil.here(v)) return;
  if (v.child === undefined) return;
  const key = M.keyOf(p);
  if (v.busy) return;
  if (v.threat && v.threat.d < 12 && v.job !== V.JOB.guard) {
    say(v, pick(["Not now! Can't you see?", "Later! Run!"]), { prio: 9, always: true });
    return;
  }
  const slept = v.pose === 2;
  if (!M.doing(v, "attend")) v.was = v.task && !slept ? M.busyWith(v) : undefined;
  if (slept) {
    M.drop(v);
    Body.getUp(v);
    M.warm(v, key, -0.3);
  }
  M.start(v, "attend", attend(v, p), 97, () => `talking to ${p.name}`);
  const text = slept ? L.line(v, "woken") + " " + pick(["Do you know what time it is?", "It's the middle of the night!"]) : L.hello(v, p);
  M.eased(v, "talk", 0.3);
  M.remember(v, "met", { w: key, v: 0.3 });
  if (!settings().speech) {
    // (they're to keep quiet: a nod, and what there is to be seen)
    Body.setAct(v, "wave");
    voice(v, M.likes(v, key) < -2 ? "no" : "yes");
  }
  panel(p, v, text);
}

/** What a player holds. @param {Player} p */
function heldBy(p) {
  try {
    const inv = p.getComponent("minecraft:inventory")?.container;
    return inv?.getItem(p.selectedSlotIndex);
  } catch {
    return undefined;
  }
}
/** The questions anybody might ask, and what answers them. @type {Array<[string, (v: any, p: Player) => string]>} */
const ASK = [
  ["How are you?", (v) => L.howAmI(v)],
  ["What are you doing?", (v) => doing(v)],
  ["Seen or heard anything?", (v, p) => {
    const n = L.anyNews(v, M.keyOf(p));
    if (n.m) M.told(v, M.keyOf(p), n.m);
    return n.text;
  }],
  ["How's your work?", (v) => L.aboutWork(v)],
  ["Tell me about this village", (v) => L.aboutVillage(v)],
  ["Tell me about yourself", (v) => L.aboutMe(v)],
];
/** What it was at before it was spoken to. @param {any} v */
function doing(v) {
  const w = v.was;
  return w ? pick([`I was ${w}.`, `Just ${w}. And you?`]) : pick(["Nothing much. Having a think.", "Oh, this and that."]);
}

/** The talk itself: what it says (and what it thinks), and what you may say. @param {Player} p @param {any} v @param {string} text */
export function panel(p, v, text) {
  if (!Vil.here(v)) return;
  const on = settings().speech > 0;
  if (on) say(v, text, { prio: 7, always: true });
  const key = M.keyOf(p);
  const held = heldBy(p);
  const ai = aiOn();
  const face = { calm: "calm", happy: "happy", sad: "sad", afraid: "afraid", angry: "angry" }[M.faceOf(v)];
  const r = M.likes(v, key);
  const form = new ActionFormData().title(`${v.mind.n}${v.child ? "" : `, ${V.jobName(v.job)}`}`)
    .body(`${on ? `§f"${text}"§r` : "§7(They keep quiet. You can change that with the Villager Settings.)§r"}\n\n§7${v.mind.n} looks ${face}, and ${r > 5 ? "likes you very much" : r > 1.5 ? "likes you" : r < -4 ? "wants nothing to do with you" : r < -1 ? "is wary of you" : "doesn't know you well"}.\n§oThinking: ${L.thought(v)}§r`);
  /** @type {Array<() => void>} */
  const acts = [];
  const add = (/** @type {string} */ label, /** @type {() => void} */ fn) => {
    form.button(label);
    acts.push(fn);
  };
  if (on) {
    for (const [q, fn] of ASK) {
      add(q, () => {
        v.heardFrom = { who: key, text: q };
        if (ai) askAi(v, p, q, () => fn(v, p));
        else panel(p, v, fn(v, p));
      });
    }
    add("Say something else...", () => typed(p, v));
  }
  if (held) add(`Give: ${V.thing(held.typeId)}`, () => give(p, v));
  if (!v.child || on) add(v.leader === p ? "Stay here." : "Come with me.", () => (v.leader === p ? stay(p, v) : panel(p, v, lead(p, v))));
  add("Goodbye.", () => {
    say(v, L.line(v, Vil.night() ? "byeNight" : "bye", { who: key }), { prio: 7, always: on });
    part(v, p);
  });
  form.show(p).then((res) => {
    if (res.canceled || res.selection === undefined) return part(v, p);
    if (!Vil.here(v)) return undefined;
    acts[res.selection]?.();
    return undefined;
  }).catch(() => part(v, p));
}

/** Something typed. @param {Player} p @param {any} v */
function typed(p, v) {
  new ModalFormData().title(v.mind.n).textField(`What do you say to ${v.mind.n}?`, "say anything").submitButton("Say it").show(p).then((r) => {
    const text = String(r.formValues?.[0] ?? "").trim().slice(0, 200);
    if (r.canceled || !text) return panel(p, v, pick(["Yes?", "Go on, I'm listening.", "You were about to say something?"]));
    v.heardFrom = { who: M.keyOf(p), text };
    if (aiOn()) askAi(v, p, text, () => answer(v, p, text));
    else panel(p, v, answer(v, p, text));
    return undefined;
  }).catch(() => part(v, p));
}

/** What it makes of something said to it, out of its own head. @param {any} v @param {Player} p @param {string} text */
export function answer(v, p, text) {
  const s = " " + text.toLowerCase().replace(/[^a-z' ]/g, " ").replace(/\s+/g, " ") + " ";
  const has = (/** @type {RegExp} */ re) => re.test(s);
  const key = M.keyOf(p);
  const r = M.likes(v, key);
  const ask = (/** @type {number} */ n) => ASK[n][1](v, p);
  if (has(/ (sorry|apologi[sz]e|forgive me|my bad) /)) {
    const day = world.getDay();
    if (r < 0 && v.mind.k.sorry !== day) {
      v.mind.k.sorry = day;
      M.warm(v, key, 2);
      return r < -6 ? "Words are easy. Show me you mean it." : pick(["All right. We'll say no more about it.", "I forgive you. Just don't do it again."]);
    }
    return r < 0 ? "You've said that already." : "Whatever for?";
  }
  if (has(/ (thanks?|thank you|cheers|ty|thx) /)) return pick(["You're welcome.", "Any time.", "It's nothing."]);
  if (has(/ (minecraft|video ?game|this is a game|npc|a bot|an ai|robot|computer|simulation|controller|phone|mojang|creative mode|survival mode|not real) /)) {
    return pick(["A what? I don't follow you at all.", "You travellers and your strange words.", "Is that something to eat?", "I've never heard of it. Is it far from here?", "Have you been out in the sun too long?"]);
  }
  if (has(/ (stay|wait here|stop following|don'?t follow|go home|leave me) /)) return v.leader === p ? (stop(v), L.line(v, "stay")) : pick(["I wasn't going anywhere.", "As you like."]);
  if (has(/ (follow|come (with|along|here)|come on|let'?s go|walk with me) /)) return lead(p, v);
  if (has(/ (joke|funny|laugh|make me smile) /)) {
    return pick(["A hen walks up to the baker. 'Got any bread?' 'No.' 'Got any bread?' 'NO!' ...I forget how it ends.", "What's brown and sticky? A stick!", "Why did the fisherman sit in the field? He was waiting for the rain!", "I asked the iron guardian for a joke. It's still thinking."]);
  }
  if (has(/ (how are you|how do you feel|you ok|you okay|feeling|what'?s wrong|are you (sad|happy|angry|scared|afraid)) /)) return ask(0);
  if (has(/ (what are you (doing|up to)|what'?s up|busy|wyd) /)) return ask(1);
  if (has(/ (news|heard|seen|happened|rumou?rs?|gossip|going on) /)) return ask(2);
  if (has(/ (your name|who are you|about you|yourself|how old) /)) return ask(5);
  if (has(/ (zombies?|monsters?|creepers?|skeletons?|spiders?|undead|danger|dangerous|safe|scared|night) /)) {
    const m = M.recall(v, /monster|giant|hurt/, 96000);
    return m ? L.tell(v, m) : pick(["Bar your door after dark. That's all I'll say.", "Nothing lately. Touch wood.", "They come when the sun's gone. Always have."]);
  }
  if (has(/ (titans?|giants?|boss|demons?) /)) return M.recall(v, "giant") ? L.tell(v, M.recall(v, "giant")) : "My grandmother used to frighten us with giants. I never saw one. I hope I never do.";
  if (has(/ (mine|mines|ores?|iron|emeralds?|diamonds?) /)) return v.vil?.mine ? `There's a mine ${M.whereabouts(v, v.vil.mine)}. ${pick(["Mind the edge.", "They've found good iron there."])}` : "You'd need to dig for that. I wouldn't know where to start.";
  if (has(/ (walls?|gates?|house|houses|build|building|barracks|guards?) /)) return v.vil?.work ? `They're working on ${v.vil.work.name}.` : L.aboutVillage(v);
  if (has(/ (village|town|this place|live here|people) /)) return ask(4);
  if (has(/ (jobs?|work|trade|farm|farming) /)) return ask(3);
  if (has(/ (rain|raining|weather|sun|storm|cold|snow) /)) return Vil.weather.rain ? L.line(v, v.mind.q === 2 ? "rainLover" : "inRain", { who: key }) : pick(["Lovely day, isn't it?", "It'll rain soon. I can feel it in my knee."]);
  if (has(/ (food|hungry|eat|bread|cook) /)) return M.needs(v, "food") > 0.5 ? L.line(v, "hungry") : pick(["There's bread at the store, if you're hungry.", "I've eaten, thank you."]);
  if (has(/ (friends?|love|like me|like you|hate) /)) return r > 4 ? "You're one of my favourite people. Don't tell the others." : r < -2 ? "After what you did? No." : pick(["I hardly know you. But you seem all right.", "Ask me again in a week."]);
  if (has(/ (hello|hi|hey|good (morning|day|evening)|greetings|yo|sup) /)) return L.hello(v, p);
  if (has(/ (bye|goodbye|see you|farewell|good night) /)) return L.line(v, Vil.night() ? "byeNight" : "bye", { who: key });
  if (has(/ (stupid|idiot|ugly|shut up|dumb|i('| wi)ll kill you|kill you) /)) {
    M.warm(v, key, -1.5);
    M.feel(v, v.mind.t.brave > 0.6 ? "anger" : "sad", 0.3, `${p.name} was rude to me`);
    return v.mind.t.brave > 0.6 ? "Say that again. Go on." : pick(["That's not very nice.", "Why would you say that?"]);
  }
  if (has(/ (yes|yeah|yep|ok|okay|sure) /)) return pick(["Good.", "That's settled, then.", "I thought so."]);
  if (has(/ (no|nope|nah) /)) return pick(["No? Well, all right.", "Suit yourself."]);
  if (/\?\s*$/.test(text)) return pick(["I couldn't say.", "That's a good question. Ask the librarian.", "I've never thought about it.", "You ask strange things, you know that?"]);
  return pick(["Is that so?", "Hm. I see.", "You don't say!", "Well, well.", "I'll have to think about that.", "Tell me more some time."]);
}

// ---------------------------------------------------------------- coming along, and presents
/** Ask it to come along. What it says to that. @param {Player} p @param {any} v */
export function lead(p, v) {
  const key = M.keyOf(p);
  const r = M.likes(v, key);
  if (r < -1) return "With you? No.";
  if ((v.hemmed ?? 0) >= 2) return L.line(v, "cant");
  if (Vil.night() && v.mind.t.brave < 0.6 && r < 4) return "Now? In the dark? Ask me in the morning.";
  v.leader = p;
  system.runTimeout(() => {
    if (!Vil.here(v) || v.leader !== p) return;
    part(v, p);
    M.start(v, "follow", follow(v, p), 88, () => `going with ${p.name}`);
  }, 10);
  return L.line(v, "follow", { who: key });
}
/** @param {any} v */
export function stop(v) {
  v.leader = undefined;
  if (M.doing(v, "follow")) M.drop(v);
}
/** @param {Player} p @param {any} v */
function stay(p, v) {
  stop(v);
  panel(p, v, L.line(v, "stay"));
}
/** Go where a player goes, until it's told to stay. @param {any} v @param {Player} p @returns {Generator<number | undefined, boolean>} */
function* follow(v, p) {
  let lost = 0;
  try {
    while (v.leader === p) {
      let l;
      try {
        if (!p.isValid || p.dimension.id !== v.entity.dimension.id) break;
        l = p.location;
      } catch {
        break;
      }
      const d = B.dist(l, v.entity.location);
      if (d > 60 || lost > 6) {
        say(v, pick(["Wait! Where did you go?", "I've lost them. I'd better go home."]), { prio: 4 });
        break;
      }
      if (d > 3.4) {
        const q = B.blockPos(l);
        const ok = yield* Body.goTo(v, { ...q, r: 2 }, { speed: d > 9 ? Body.SPEED.run : d > 5 ? Body.SPEED.hurry : Body.SPEED.walk, tries: 1, nodes: 1800, near: true,
          until: () => v.leader !== p || !p.isValid || B.dist(p.location, { x: q.x + 0.5, y: q.y, z: q.z + 0.5 }) > 3.5 });
        lost = ok || B.dist(p.location, v.entity.location) < d ? 0 : lost + 1;
        yield 2;
      } else {
        Body.stop(v);
        Body.lookAtEntity(v, p, 20, 1);
        yield 8;
      }
    }
    return true;
  } finally {
    if (v.leader === p) v.leader = undefined;
  }
}

/** What it makes of a present. @param {any} v @param {string} id @returns {{take: boolean, joy: number, warm: number, food?: boolean}} */
export function worth(v, id) {
  const n = id.replace(/^minecraft:/, "");
  const job = V.JOBS[v.job];
  if (n === "emerald") return { take: true, joy: 0.4, warm: 1.6 };
  if (n === "emerald_block" || /^(diamond|netherite_ingot|golden_apple|enchanted_golden_apple)$/.test(n)) return { take: true, joy: 0.7, warm: 3 };
  if (V.food(id) && !/rotten|spider_eye|poison|pufferfish/.test(n)) return { take: true, joy: 0.3, warm: 1, food: true };
  if (/flower|tulip|poppy|dandelion|orchid|allium|bluet|daisy|cornflower|lily|rose|peony|lilac|sunflower|torchflower|petal|azalea/.test(n)) return { take: true, joy: 0.35, warm: 1.1 };
  if (job?.tool === id || (v.job === V.JOB.guard && /_sword$|^shield$|^crossbow$/.test(n))) return { take: true, joy: 0.45, warm: 1.5 };
  if (/^(iron_ingot|gold_ingot|book|paper|compass|clock|wool|.*_wool|leather|string|arrow|torch|lantern|cake|cookie|bell|painting|.*_dye|honey_bottle|amethyst_shard|feather|flint|coal|stick|lead|music_disc.*)$/.test(n)) return { take: true, joy: 0.2, warm: 0.7 };
  return { take: false, joy: 0, warm: 0.05 };
}
/** A present from a player's hand. @param {Player} p @param {any} v */
export function give(p, v) {
  const held = heldBy(p);
  if (!held) return panel(p, v, pick(["Your hands are empty.", "What is it? I don't see anything."]));
  const id = held.typeId;
  const w = worth(v, id);
  const key = M.keyOf(p);
  const what = V.thing(id);
  const named = /s$|bread|wool|paper|leather|coal|string|meat|beef|pork/.test(what) ? what : V.aOr(what);
  if (!w.take) return panel(p, v, L.line(v, "givenOdd", { what: named }));
  try {
    const inv = p.getComponent("minecraft:inventory")?.container;
    if (inv && p.getGameMode() !== "Creative") {
      if (held.amount > 1) {
        held.amount--;
        inv.setItem(p.selectedSlotIndex, held);
      } else inv.setItem(p.selectedSlotIndex, undefined);
    }
  } catch {
    return panel(p, v, "Oh, you keep it.");
  }
  // (the tenth loaf of the day isn't what the first one was)
  const day = world.getDay();
  const g = (v.mind.k.gifts ??= [day, 0]);
  if (g[0] !== day) v.mind.k.gifts = [day, 1];
  else g[1]++;
  const k = 1 / Math.max(1, v.mind.k.gifts[1] - 2);
  M.feel(v, "thanks", w.joy * k, `${p.name} gave me ${named}`);
  M.feel(v, "joy", w.joy * 0.7 * k, `${p.name} gave me ${named}`);
  M.warm(v, key, w.warm * k);
  M.remember(v, "gift", { w: key, s: named, v: 0.5 });
  if (w.food) {
    M.eased(v, "food", 0.6);
    Body.setAct(v, "eat");
    system.runTimeout(() => Vil.here(v) && acting(v) === "eat" && Body.setAct(v, "none"), 50);
  }
  if (id === "minecraft:iron_ingot") Vil.put(v.vil, "iron", 1);
  hearts(v);
  return panel(p, v, L.line(v, "given", { who: key, what: named }));
}
/** @param {any} v */
export function hearts(v) {
  const l = v.entity.location;
  for (let i = 0; i < 4; i++) U.particle(v.entity.dimension, "minecraft:heart_particle", { x: l.x + Math.random() - 0.5, y: l.y + 1.6 + Math.random() * 0.7, z: l.z + Math.random() - 0.5 });
}

// ---------------------------------------------------------------- a real AI for their words
/** Is a real AI to find their words (and is there one)? */
export function aiOn() {
  if (settings().speech !== 2) return false;
  const cfg = Chat.aiConfig();
  return !!(cfg?.on && cfg.key);
}
/** @type {Map<string, {v: any, p: Player, at: number, own: () => string}>} */
const pending = new Map();
/** What the AI's told about the villager whose words it's to find: who it is, and what's in its mind. @param {any} v @param {Player} p */
function inMind(v, p) {
  const m = v.mind;
  const key = M.keyOf(p);
  const r = M.likes(v, key);
  const s = M.strongest(v);
  const ways = Object.entries(m.t).filter(([, x]) => x > 0.7 || x < 0.3).map(([k, x]) => (x > 0.7 ? "very " : "not at all ") + k).join(", ") || "even-tempered";
  const mem = [...m.mem].sort((a, b) => b.v * 1e5 + b.t - a.v * 1e5 - a.t).slice(0, 6).map((x) => L.tell(v, x)).filter(Boolean).join(" ");
  const sees = (v.sees ?? []).filter((x) => x.seen).slice(0, 5).map((x) => (x.kind === "ours" ? Vil.people.get(x.id)?.mind.n ?? "a neighbour" : x.kind === "person" ? nameOf(M.keyOf(x.e)) : V.folk(x.type))).join(", ");
  const n = V.JOBS[v.job]?.name;
  return `You are ${m.n}, ${v.child ? "a child" : n === "villager" ? "a villager with no trade yet" : V.aOr(n === "nitwit" ? "cheerful fool who mows the lawns and mends the paths" : n)} in ${v.vil ? `the small village of ${v.vil.name}` : "the wilds"}. ` +
    `You are ${ways}. You feel ${s.what === "calm" ? "calm" : s.what}${s.why ? ` because ${s.why}` : ""}. You are ${m.w.food > 0.6 ? "hungry" : "not hungry"} and ${m.w.rest > 0.6 ? "tired" : "rested"}. ` +
    `You were ${v.was ?? "having a think"}. It is ${Vil.night() ? "night" : "day"}${Vil.weather.rain ? " and raining" : ""}. You see: ${sees || "nobody else"}. You remember: ${mem || "nothing much"} ` +
    `You are talking to ${p.name}, whom you ${r > 4 ? "love dearly" : r > 1 ? "like" : r < -3 ? "fear and distrust" : r < -1 ? "are wary of" : "hardly know"}. ` +
    "This village is the only world you know: you have never heard of games, players, blocks, mobs or computers, and words like those mean nothing to you. You call zombies the walking dead, creepers hissers and skeletons rattlebones. " +
    "Answer as this villager, aloud, in plain country speech: one or two short sentences, under 160 characters, with no quotation marks, no emojis and no description of actions.";
}
/** Ask the AI what the villager answers. If it doesn't come, the villager finds its own words. @param {any} v @param {Player} p @param {string} text @param {() => string} own */
export function askAi(v, p, text, own) {
  const cfg = Chat.aiConfig();
  if (!cfg) return panel(p, v, own());
  const id = "v" + M.rand(1e9).toString(36) + (system.currentTick % 100000).toString(36);
  const key = M.keyOf(p);
  v.talk ??= [];
  if (v.talk.length && v.talk[0].with !== key) v.talk = [];
  const msgs = [...v.talk.slice(-6).map(({ role, content }) => ({ role, content })), { role: "user", content: text }];
  const out = { provider: cfg.provider, key: cfg.key, model: cfg.model, url: cfg.url };
  let sys = inMind(v, p);
  let body = JSON.stringify({ id, cfg: out, sys, msgs });
  while (body.length > 2040 && msgs.length > 1) {
    msgs.shift();
    body = JSON.stringify({ id, cfg: out, sys, msgs });
  }
  if (body.length > 2040) {
    // (its memories are what there's most of)
    sys = sys.replace(/You remember: .*? You are talking/, "You are talking");
    body = JSON.stringify({ id, cfg: out, sys, msgs });
  }
  v.talk.push({ with: key, role: "user", content: text });
  Body.setAct(v, "think");
  if (body.length > 2048) return panel(p, v, own());
  pending.set(id, { v, p, at: system.currentTick, own });
  try {
    system.sendScriptEvent("zt:ai_request", body);
  } catch {
    pending.delete(id);
    panel(p, v, own());
  }
  return undefined;
}
/** An answer from the bridge: true if it was for one of the villagers. @param {string} message */
export function onAiReply(message) {
  let data;
  try {
    data = JSON.parse(message);
  } catch {
    return false;
  }
  const req = pending.get(data.id);
  if (!req) return false;
  pending.delete(data.id);
  Chat.bridge.seen = system.currentTick;
  const text = data.error ? "" : String(data.text ?? "").replace(/[§<>"]/g, "").replace(/\*[^*]*\*/g, "").replace(/\s+/g, " ").trim().slice(0, 200);
  got(req, text);
  return true;
}
/** @param {{v: any, p: Player, own: () => string}} req @param {string} text */
function got(req, text) {
  const { v, p } = req;
  if (!Vil.here(v)) return;
  if (acting(v) === "think") Body.setAct(v, "none");
  const out = text || req.own();
  (v.talk ??= []).push({ with: M.keyOf(p), role: "assistant", content: out });
  if (v.talk.length > 12) v.talk.splice(0, 4);
  let near = false;
  try {
    near = p.isValid && B.dist(p.location, v.entity.location) < 9;
  } catch {
    near = false;
  }
  if (near) panel(p, v, out);
  else part(v, p);
}
/** Answers that don't come. */
export function aiTick() {
  const now = system.currentTick;
  for (const [id, req] of pending) {
    if (now - req.at < 260) continue;
    pending.delete(id);
    got(req, "");
  }
}
