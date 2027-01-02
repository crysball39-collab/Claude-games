// The Villager Settings item's menu (Smart or Vanilla, speech, building, speed, bringing a villager of any trade, and
// what there is to know about the village you're in), and the barracks' recruiting board.
import { system, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import * as B from "./bot_body.js";
import * as Chat from "./bot_chat.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import * as Growth from "./villager_growth.js";
import * as M from "./villager_mind.js";
import { choose, settings } from "./villager_settings.js";
import * as Vil from "./villager_village.js";
import * as Folk from "./villagers.js";
/** @typedef {import("@minecraft/server").Player} Player */

export const ITEM = "zt:villager_settings";

/** @typedef {[string, string | undefined, () => void]} Choice label, picture, what it does */
/** A menu of buttons. @param {Player} p @param {string} title @param {string} body @param {Choice[]} choices */
function menu(p, title, body, choices) {
  const form = new ActionFormData().title(title).body(body);
  for (const [label, icon] of choices) form.button(label, icon);
  form.show(p).then((r) => {
    if (!r.canceled && r.selection !== undefined) choices[r.selection]?.[2]();
  }).catch((err) => U.trouble("the Villager Settings", err));
}
const SPEECH = ["Quiet", "In their own words", "A real AI finds the words"];

/** @param {Player} p */
export function openSettings(p) {
  const s = settings();
  const again = (/** @type {any} */ what) => {
    choose(what);
    openSettings(p);
  };
  const near = s.smart ? [...Vil.people.values()].filter(Vil.here).length : 0;
  const body = s.smart
    ? `§fVillagers are §aSmart§f: they feel, think, see, hear, talk and do their jobs.§r\n§7${near === 1 ? "1 villager is" : near + " villagers are"} about right now. Crouch and tap one to talk to it.§r`
    : "§fVillagers are §eVanilla§f: they do what they do in the normal game.§r";
  /** @type {Choice[]} */
  const list = [[s.smart ? "Villagers: §2Smart§r\n§8Tap to make them Vanilla" : "Villagers: §6Vanilla§r\n§8Tap to make them Smart", "textures/items/zt_villager_settings", () => {
    setSmart(!s.smart, p);
    openSettings(p);
  }]];
  if (s.smart) {
    list.push(
      [`Speech: §1${SPEECH[s.speech]}§r\n§8What they feel, see, hear and think, said aloud`, undefined, () => speech(p)],
      [`Building and digging: ${s.build ? "§2On" : "§4Off"}§r\n§8Builders' houses and walls, miners' shafts`, undefined, () => again({ build: !s.build })],
      [`Working speed: §1${s.fast ? "Fast" : "Normal"}§r\n§8How quickly builders and miners work`, undefined, () => again({ fast: !s.fast })],
      [`Their words in the chat too: ${s.chat ? "§2On" : "§4Off"}§r`, undefined, () => again({ chat: !s.chat })],
      ["Bring a villager\n§8Of any job, to where you are", undefined, () => bringOne(p)],
      ["About this village\n§8Who lives here, and what's happened", undefined, () => aboutHere(p)],
    );
  } else list.push(["Bring a villager\n§8To where you are", undefined, () => bringOne(p)]);
  list.push(["Close", undefined, () => undefined]);
  menu(p, "Villager Settings", body, list);
}
/** @param {boolean} on @param {Player} [p] */
export function setSmart(on, p) {
  choose({ smart: on });
  Folk.all(on);
  p?.sendMessage(on ? "§aThe villagers are Smart now." : "§eThe villagers are Vanilla now.");
}
/** @param {Player} p */
function speech(p) {
  const s = settings();
  const cfg = Chat.aiConfig();
  const ready = !!(cfg?.on && cfg.key);
  const to = (/** @type {number} */ n) => () => {
    choose({ speech: n });
    if (n === 2 && !ready) {
      p.sendMessage("§7They'll find their own words until there's an AI to ask: see the §fAI Players' Settings§7 item (it needs the §fPlayer AI Bridge§7 pack and a key).");
    }
    openSettings(p);
  };
  const mark = (/** @type {number} */ n) => (s.speech === n ? "§2" : "§0");
  menu(p, "Villagers: speech", "§fHow are they to speak?§r\n\n§7In their own words: each says what's in its own mind. It works for everybody, with nothing to set up.\n\nA real AI: when you talk to one, an AI that's told what it feels, sees, hears, remembers and thinks answers for it. " +
    `That needs the Player AI Bridge pack and a key, as the AI Players do (${ready ? "§ayou have that§7" : "§eyou don't have that yet§7"}).§r`, [
    [`${mark(0)}${SPEECH[0]}§r\n§8They nod and wave, and that's all`, undefined, to(0)],
    [`${mark(1)}${SPEECH[1]}§r`, undefined, to(1)],
    [`${mark(2)}${SPEECH[2]}§r`, undefined, to(2)],
    ["Back", undefined, () => openSettings(p)],
  ]);
}

/** The trades in the order they're offered. */
const ORDER = [V.JOB.builder, V.JOB.guard, V.JOB.miner, 1, 11, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, V.JOB.nitwit, 0];
/** @param {Player} p */
function bringOne(p) {
  /** @type {Choice[]} */
  const list = ORDER.map((j) => [j === 0 ? "No job yet" : j === V.JOB.nitwit ? "Nitwit\n§8Mows lawns, mends paths" : cap(V.jobName(j)) + (HINT[j] ? `\n§8${HINT[j]}` : ""), undefined, () => place(p, j)]);
  list.push(["Back", undefined, () => openSettings(p)]);
  menu(p, "Bring a villager", "§7It comes to where you're looking, in the clothes of the land.§r", list);
}
/** @type {Record<number, string>} */
const HINT = { [V.JOB.builder]: "Houses, walls, iron golems", [V.JOB.guard]: "Iron sword or crossbow", [V.JOB.miner]: "Shafts, ores", 11: "Hunts, and leads animals in", 8: "Smith: mends and rides golems", 9: "Smith: mends and rides golems", 10: "Smith: mends and rides golems" };
const cap = (/** @type {string} */ s) => s[0].toUpperCase() + s.slice(1);
/** @param {Player} p @param {number} job */
function place(p, job) {
  const dim = p.dimension;
  const l = p.location;
  const f = B.forward(p.getRotation().y);
  let at = { x: l.x + f.x * 2, y: l.y, z: l.z + f.z * 2 };
  for (const k of [3, 2, 1, 0]) {
    const q = { x: l.x + f.x * k, y: l.y, z: l.z + f.z * k };
    const y = U.groundY(dim, q.x, q.z, l.y + 2, 6);
    if (y !== undefined && Body.roomAt(dim, { x: Math.floor(q.x), y: Math.floor(y), z: Math.floor(q.z) })) {
      at = { x: Math.floor(q.x) + 0.5, y, z: Math.floor(q.z) + 0.5 };
      break;
    }
  }
  const e = Growth.bring(dim, at, job);
  if (!e) return void p.sendMessage("§cThere's no room here.");
  U.sound(dim, "mob.villager.idle", at, 1, 1);
  return undefined;
}

/** What there is to know about a village. @param {any} vil */
export function account(vil) {
  const people = Vil.folkOf(vil);
  const grown = people.filter((/** @type {any} */ v) => !v.child);
  const by = new Map();
  for (const v of grown) by.set(v.job, (by.get(v.job) ?? 0) + 1);
  const jobs = [...by].sort((a, b) => b[1] - a[1]).map(([j, n]) => `${n} ${n === 1 ? V.jobName(j) : many(V.jobName(j))}`).join(", ");
  const kids = people.length - grown.length;
  const houses = vil.houses.filter((/** @type {any} */ h) => h.done && h.kind !== "minehead" && h.kind !== "pit");
  const s = vil.store;
  const out = [
    `§f${people.length} ${people.length === 1 ? "person lives" : "people live"} here:§r ${jobs || "nobody grown"}${kids ? `, ${kids} ${kids === 1 ? "child" : "children"}` : ""}.`,
    `§fBeds:§r ${vil.beds.length}. §fBuilt by its builders:§r ${houses.length ? houses.map((/** @type {any} */ h) => h.name ?? h.kind).join(", ") : "nothing yet"}.`,
    `§fWall:§r ${vil.wall?.done ? "finished, with its gates" : vil.wall ? "being built" : "not begun"}. §fMine:§r ${vil.mine ? `${vil.mine.dug ?? 0} blocks dug` : "none yet"}.`,
  ];
  if (vil.work) out.push(`§fNow building:§r ${vil.work.name}${vil.work.total ? ` (${Math.floor((vil.work.done / vil.work.total) * 100)}%)` : ""}.`);
  out.push(`§fIn store:§r ${["wood", "stone", "iron", "emerald", "food", "meat", "arrows"].map((k) => `${Math.floor(s[k] ?? 0)} ${k}`).join(", ")}.`);
  const log = vil.log.slice(-9).reverse().map((/** @type {[number, string]} */ [d, t]) => `§7Day ${d}:§r ${t}`);
  if (log.length) out.push("", "§fThe chronicle§r", ...log);
  return out.join("\n");
}
const many = (/** @type {string} */ s) => (s === "fisher" ? "fishers" : s + "s");
/** @param {Player} p */
function aboutHere(p) {
  const vil = Vil.villageAt(p.dimension.id, p.location, 30);
  menu(p, vil ? vil.name : "No village here", vil ? account(vil) : "§7There's no village here that anybody knows of. One's found round a bell, or round beds that villagers sleep in.§r", [["Back", undefined, () => openSettings(p)], ["Close", undefined, () => undefined]]);
}

// ---------------------------------------------------------------- the recruiting board
/** @param {Player} p @param {import("@minecraft/server").Block} block */
export function readBoard(p, block) {
  const vil = Vil.villageAt(block.dimension.id, block.location, 20);
  const guards = vil ? Vil.folkOf(vil).filter((/** @type {any} */ v) => v.job === V.JOB.guard) : [];
  const want = V.wanted(20)[V.JOB.guard];
  const rows = guards.map((/** @type {any} */ v) => `§f${v.mind.n}§r, ${v.post === "gate" ? "at the gate" : "inside the walls"}: ${health(v)}, ${M.busyWith(v)}`);
  menu(p, "Recruiting board", vil ? `§7GUARDS WANTED for ${vil.name}. Two for the main gate, five for inside. Iron sword or crossbow, a bed, and three meals a day.§r\n\n§fSigned on: ${guards.length} of ${want}§r\n${rows.join("\n")}` :
    "§7GUARDS WANTED. But there's no village here to guard yet.§r", [["Close", undefined, () => undefined]]);
}
/** @param {any} v */
function health(v) {
  try {
    const h = v.entity.getComponent("minecraft:health");
    const k = h.currentValue / h.effectiveMax;
    return k > 0.95 ? "fit and well" : k > 0.5 ? "a little bruised" : "badly hurt";
  } catch {
    return "fit and well";
  }
}
system.beforeEvents.startup.subscribe((ev) => {
  ev.blockComponentRegistry.registerCustomComponent("zt:recruiting_board", {
    onPlayerInteract({ block, player }) {
      if (player) readBoard(player, block);
    },
  });
});

/** /scriptevent zt:villagers smart|vanilla @param {string} message @param {Player} [p] */
export function command(message, p) {
  const m = message.trim().toLowerCase();
  const tell = (/** @type {string} */ s) => (p ? p.sendMessage(s) : world.sendMessage(s));
  if (/^(smart|on)$/.test(m)) setSmart(true, p);
  else if (/^(vanilla|normal|off)$/.test(m)) setSmart(false, p);
  else if (!m && p) openSettings(p);
  else tell("§7/scriptevent zt:villagers smart §8or§7 vanilla");
}
