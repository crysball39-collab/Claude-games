// What Players say. Their lines go into the game's chat as "<Name> text", typed out at a
// person's pace, in each Player's own style (cheerful, chill, grumpy, nerdy, competitive): about
// what happens to them (a creeper, diamonds, dying, the dragon), hellos and goodbyes, and answers
// when someone talks to them (from its menu: tap a Player, then Talk). What people say is read by
// bot_words.js, and bot_jobs.js answers it and does what they asked.
//
// With an AI's key typed into the Player API, a Player's answers come from that AI instead:
// the request goes to the Player AI Bridge pack (it can reach the internet only on a dedicated
// server), and the answer comes back as a script event. The AI may add what the Player should do
// in angle brackets (<do get me 10 iron>), and the Player does it. Without the bridge, Players
// answer by themselves.
import { system, world } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as D from "./bot_data.js";
import * as Inv from "./bot_inv.js";
import * as Jobs from "./bot_jobs.js";
import { LINES, line, maybe, remember, say, send } from "./bot_lines.js";
import * as People from "./bot_people.js";
import * as Sense from "./bot_senses.js";
/** @typedef {import("@minecraft/server").Player} Player */

export { line, say } from "./bot_lines.js";
export { reply } from "./bot_jobs.js";
const nice = (id) => D.bare(String(id)).replace(/_/g, " ");

// ---------------------------------------------------------------- what happens to it
/** @param {any} bot @param {any} ev @param {number} now */
function onEvent(bot, ev, now) {
  switch (ev.kind) {
    case "saw":
      if (Sense.CREEPERS.has(ev.typeId) && now - (bot.saidCreeper ?? 0) > 1200) {
        let d = 99;
        try {
          d = B.dist(ev.entity.location, bot.entity.location);
        } catch {
          d = 99;
        }
        if (d < 10) {
          bot.saidCreeper = now;
          maybe(bot, "creeper", {}, 0.5);
        }
      }
      break;
    case "greet":
      // (they're talking already)
      if (bot.lastSpoke?.name === ev.name && system.currentTick - bot.lastSpoke.at < 1200) break;
      if (bot.hitsFrom?.[ev.name] && system.currentTick - bot.hitsFrom[ev.name].at < 600) break;
      if (ev.player || Math.random() < 0.4) maybe(bot, "greet", { n: ev.name }, 0.9);
      break;
    case "tool_broke":
      maybe(bot, "tool_broke", { x: nice(ev.id) }, 0.7);
      break;
    case "crafted":
      if (/diamond_|netherite_|iron_pickaxe|enchanting_table|shield|bed$/.test(ev.id)) maybe(bot, "crafted", { x: nice(ev.id) }, 0.6);
      break;
    case "respawned":
      maybe(bot, "respawned", {}, 0.7);
      break;
    case "joined":
      maybe(bot, "joined", {}, 0.6);
      break;
    case "enchanted":
      maybe(bot, "enchanted", { x: (ev.list ?? []).map(([n, l]) => nice(n) + " " + l).join(", ") }, 0.7);
      break;
    case "dragon_dead":
      say(bot, line(bot, "dragon_dead"));
      break;
    default:
      if (LINES[ev.kind]) maybe(bot, ev.kind, ev, ev.kind === "elytra" || ev.kind === "found_portal_room" ? 1 : 0.6);
  }
}
/** It died: a line about it a moment after. @param {any} bot @param {string | undefined} cause @param {string | undefined} by */
export function onDied(bot, cause, by) {
  if (by && world.getAllPlayers().some((p) => p.name === by)) maybe(bot, "killed_by_player", { n: by }, 0.9);
  else maybe(bot, "died", {}, 0.8);
}
/**
 * A real player hit it: a knock or two it takes (a friend's, one more). Then it hits back, if it's
 * the kind to, until they've had enough (bot_brain.js), or keeps out of their way.
 * @param {any} bot @param {Player} p
 */
export function onHurtBy(bot, p) {
  const now = system.currentTick;
  bot.hitsFrom ??= {};
  bot.why = undefined;
  const was = bot.hitsFrom[p.name];
  /** @type {{n: number, at: number, id: string, said?: number}} */
  const h = (bot.hitsFrom[p.name] = { n: was && now - was.at < 600 && now >= was.at ? was.n + 1 : 1, at: now, id: p.id });
  const most = People.liking(bot, p.name) >= 2 ? 4 : 3;
  bot.friends[p.name] = (bot.friends[p.name] ?? 0) - 0.5;
  if (h.n === 1) say(bot, line(bot, "hurt_by_player", { n: p.name }), { reply: true, delay: 10 });
  if (h.n < most || bot.angry.has(p.id)) return;
  if (bot.persona.brave > 0.45 && B.health(bot) > 8 && B.health({ entity: p }) > 5) {
    bot.angry.add(p.id);
    if (now - (h.said ?? was?.said ?? -1e9) > 400) {
      h.said = now;
      say(bot, line(bot, "angry", { n: p.name }), { reply: true });
    } else h.said = was?.said;
  } else if (h.n % 5 === most) say(bot, line(bot, "leave_me", { n: p.name }), { reply: true });
}

// ---------------------------------------------------------------- talking to it
/** It answers someone by itself (and does what they asked). @param {any} bot @param {any} p @param {string} text */
function answer(bot, p, text) {
  const r = Jobs.reply(bot, p, text);
  if (r) say(bot, r, { reply: true });
}
/**
 * Someone said something to it. It answers (by itself, or through the AI) and maybe does
 * what was asked.
 * @param {any} bot @param {Player} p @param {string} text
 */
export function hear(bot, p, text) {
  remember(bot, p.name, text);
  if (!People.cross(bot, p)) People.like(bot, p.name, 0.2);
  bot.lastSpoke = { name: p.name, at: system.currentTick };
  bot.greeted[p.name] = system.currentTick;
  B.lookAtEntity(bot, p, 60, 2);
  const ai = aiConfig();
  if (ai && ai.on && ai.key) askAi(bot, p, text, ai);
  else answer(bot, p, text);
}
/**
 * Something asked from its menu: it answers by itself (so it surely does it), not the AI.
 * intents: what that means, if the menu knows better than the words.
 * @param {any} bot @param {Player} p @param {string} text @param {any[]} [intents]
 */
export function command(bot, p, text, intents) {
  remember(bot, p.name, text);
  bot.greeted[p.name] = system.currentTick;
  bot.lastSpoke = { name: p.name, at: system.currentTick };
  B.lookAtEntity(bot, p, 60, 2);
  if (!intents) {
    answer(bot, p, text);
    return;
  }
  const r = Jobs.respond(bot, p, intents);
  if (r) say(bot, r, { reply: true });
}

// ---------------------------------------------------------------- the AI
const AI_KEY = "zt:ai";
/** @returns {{on: boolean, provider: string, key: string, model?: string, url?: string} | undefined} */
export function aiConfig() {
  try {
    const raw = world.getDynamicProperty(AI_KEY);
    return raw ? JSON.parse(String(raw)) : undefined;
  } catch {
    return undefined;
  }
}
/** @param {any} cfg */
export function setAiConfig(cfg) {
  world.setDynamicProperty(AI_KEY, cfg ? JSON.stringify(cfg) : undefined);
}
/** Is the bridge there (it answered a ping)? */
export const bridge = { seen: -1, warned: false };
/** request id -> {bot, player, text, at} */
const pending = new Map();

/** What it tells the AI about itself and what's going on. @param {any} bot */
function context(bot) {
  const l = B.feet(bot);
  const dim = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "End" }[bot.entity.dimension.id];
  const friends = Object.entries(bot.friends).filter(([, v]) => v >= 3).map(([k]) => k).slice(0, 4).join(", ") || "none yet";
  return `You are ${bot.name}, a player in a Minecraft Bedrock world, chatting in the game's chat. ` +
    `Personality: ${bot.style}. Write like a real player: short, casual, lowercase is fine, no emojis, one or two short sentences, never more than 150 characters. ` +
    `Never say you are an AI or a bot. Right now you are ${Jobs.busyWith(bot)} in the ${dim} at ${l.x} ${l.y} ${l.z}. ` +
    `Health ${Math.round(B.health(bot))}/20, hunger ${bot.hunger}/20, level ${bot.level}. Inventory: ${Inv.summary(bot, 10)}. ` +
    `Progress: ${bot.progress.dragon ? "you have beaten the Ender Dragon" : "working toward the End; current step " + (bot.progress.stage ?? "starting out")}. ` +
    `Friends: ${friends}. If the player asks you to do something, end your reply with one tag that makes you do it: <do REQUEST>, the request in a few plain words. ` +
    "You can follow, guard or help someone, wait, come, fetch or make items, give what you have, fight mobs, build a house or a Nether portal, light a place up, " +
    "lead the way to a place, go somewhere, sleep, trade and stop. Like: <do follow me> <do get me 10 iron> <do give me 3 bread> <do kill the zombies> <do take me to a village>.";
}
/** Send a message to the AI bridge. @param {any} bot @param {Player} p @param {string} text @param {any} cfg */
function askAi(bot, p, text, cfg) {
  const id = bot.uid.slice(0, 4) + (system.currentTick % 100000).toString(36);
  const sys = context(bot);
  const msgs = (bot.history ?? []).slice(-8).map((h) => ({ role: h.who === bot.name ? "assistant" : "user", content: h.who === bot.name ? h.text : `${h.who}: ${h.text}` }));
  // the last line must be theirs
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") msgs.push({ role: "user", content: `${p.name}: ${text}` });
  const cfgOut = { provider: cfg.provider, key: cfg.key, model: cfg.model, url: cfg.url };
  let body = JSON.stringify({ id, cfg: cfgOut, sys, msgs });
  while (body.length > 2000 && msgs.length > 1) {
    msgs.shift();
    body = JSON.stringify({ id, cfg: cfgOut, sys, msgs });
  }
  if (body.length > 2000) body = JSON.stringify({ id, cfg: cfgOut, sys: sys.slice(0, 600), msgs: msgs.slice(-1) });
  pending.set(id, { bot, player: p, text, at: system.currentTick });
  try {
    system.sendScriptEvent("zt:ai_request", body);
  } catch {
    pending.delete(id);
    answer(bot, p, text);
  }
}
/** An answer from the bridge. @param {string} message */
export function onAiReply(message) {
  let data;
  try {
    data = JSON.parse(message);
  } catch {
    return;
  }
  bridge.seen = system.currentTick;
  const req = pending.get(data.id);
  if (!req) return;
  pending.delete(data.id);
  const bot = req.bot;
  if (bot.dead || !bot.entity?.isValid) return;
  if (data.error) {
    answer(bot, req.player, req.text);
    if (!bridge.warned && req.player?.isValid) {
      bridge.warned = true;
      req.player.sendMessage("§7[Player AI] The AI didn't answer: " + String(data.error).slice(0, 120));
    }
    return;
  }
  let text = String(data.text ?? "").trim();
  // what it should do, at the end: <do get me 10 iron> (or a word for it: <follow>, <give bread 3>)
  let trouble = "";
  const act = /<\s*(?:do\s+([^<>]{2,90}?)|(follow|stop|stay|come|home|sleep|build|trade|drop|give)\s*([a-z_:]+)?\s*(\d+)?)\s*>\s*$/i.exec(text);
  if (act) {
    text = text.slice(0, act.index).trim();
    trouble = Jobs.obey(bot, req.player, act[1] ?? tagWords(act[2].toLowerCase(), act[3], Number(act[4]) || 1));
  }
  text = text.replace(/[<>]/g, "").replace(/\s+/g, " ").slice(0, 200);
  if (text) say(bot, text, { reply: true });
  // (it can't, whatever the AI said)
  if (trouble) say(bot, trouble, { reply: true, delay: 50 });
}
/** What one of the AI's tags asks for, in words. @param {string} act @param {string | undefined} item @param {number} n */
function tagWords(act, item, n) {
  if (act === "give") return item ? `give me ${n} ${nice(item)}` : "give me something";
  return { follow: "follow me", stop: "stop", stay: "wait here", come: "come here", home: "go home", sleep: "go to bed", build: "build a house",
    trade: "trade with the villagers", drop: "drop your junk" }[act] ?? act;
}
/** Answers that never came: the Player answers by itself (and the player hears why, once). */
function aiTimeouts() {
  const now = system.currentTick;
  for (const [id, req] of pending) {
    if (now - req.at < 300) continue;
    pending.delete(id);
    const bot = req.bot;
    if (bot.dead) continue;
    answer(bot, req.player, req.text);
    if (!bridge.warned && req.player?.isValid) {
      bridge.warned = true;
      req.player.sendMessage("§7[Player AI] No answer from the AI bridge. Players can only use an AI on a dedicated server running the Player AI Bridge pack; they'll answer by themselves for now.");
    }
  }
}

// ---------------------------------------------------------------- the tick
/** @param {any} bot @param {number} now */
export function chatTick(bot, now) {
  if (bot.events.length) {
    for (const ev of bot.events) {
      try {
        onEvent(bot, ev, now);
      } catch {
        /* ignore */
      }
    }
    bot.events.length = 0;
  }
  // what it picked up worth a word
  for (const p of bot.picked.splice(0)) {
    bot.firsts ??= {};
    const kind = p.id === "minecraft:diamond" ? "diamonds" : p.id === "minecraft:raw_iron" ? "iron" : p.id === "minecraft:blaze_rod" ? "blaze" : undefined;
    if (kind && !bot.firsts[kind]) {
      bot.firsts[kind] = now;
      maybe(bot, kind, {}, 0.9);
    } else if (kind && now - bot.firsts[kind] > 24000) {
      bot.firsts[kind] = now;
      maybe(bot, kind, {}, 0.3);
    }
  }
  if (bot.chatQueue.length && bot.chatQueue[0].at <= now) send(bot, bot.chatQueue.shift().text);
  // the time of day, and idle chatter, now and then
  if ((now + bot.phase) % 1200 === 0) {
    const t = world.getTimeOfDay();
    if (bot.entity.dimension.id === "minecraft:overworld") {
      const night = t > 12500 && t < 23000;
      if (night !== bot.wasNight && bot.wasNight !== undefined) maybe(bot, night ? "night" : "morning", {}, 0.25);
      bot.wasNight = night;
    }
    if (now - (bot.lastChat ?? 0) > 6000) maybe(bot, "idle", {}, 0.12);
  }
}
/** Once a tick for all Players: AI answers that never came. */
export function aiTick() {
  if (pending.size) aiTimeouts();
}
