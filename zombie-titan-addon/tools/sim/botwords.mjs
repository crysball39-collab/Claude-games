// What Players make of what people say: several hundred phrases as people type them (phrases.txt,
// each with how it should be read), and everything the menus can say for you: every thing it can
// be sent for in every amount, every place it can take you to, every task and every order for
// all of them at once. Each has to be read as the request it is, never as small talk.
//   node tools/sim/run.mjs botwords
import fs from "node:fs";
import { log, Player, runTicks, sim, world } from "@minecraft/server";
import { ui } from "@minecraft/server-ui";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
sim.terrain = (dim, x, y) => (dim === "minecraft:overworld" ? (y === 63 ? "minecraft:grass_block" : y >= 60 && y < 63 ? "minecraft:dirt" : undefined) : undefined);
world.timeOfDay = 1000;
await import("./scripts/main.js");
const { understand } = await import("./scripts/bot_words.js");
const Bot = await import("./scripts/bot.js");
const People = await import("./scripts/bot_people.js");
const ow = world.getDimension("overworld");
let failures = 0;
function check(cond, msg) {
  if (cond) console.log("  ok   " + msg);
  else {
    failures++;
    console.log("  FAIL " + msg);
  }
}

const NAMES = { names: ["PickaxePia"], people: ["Steve", "MinerMax", "Mia_Crafts"] };
const short = (x) => (x.all ? "all " : "") + (x.lots ? "lots " : "") + (x.n ?? "?") + "x" + (x.item ? x.item.replace("minecraft:", "") : "kind:" + x.kind + (x.mat ? "/" + x.mat : ""));
/** How it reads a line, in the words of phrases.txt. */
function read(say, o = NAMES) {
  return understand(say, o).map((g) => [g.act, (g.things ?? []).map(short).join("+"), g.unknown ? "??" + g.unknown : "", g.mob ? "mob:" + g.mob : "", g.place ? "@" + g.place : "",
    g.pos ? `(${g.pos.x},${g.pos.y ?? "-"},${g.pos.z})` : "", g.who ? "who:" + g.who : "", g.what && g.act !== "chat" && g.act !== "how" ? "what:" + g.what : "",
    g.mine ? "mine" : "", g.self ? "self" : "", g.from ? "from:" + g.from : "", g.all ? "ALL" : "", g.n ? "n:" + g.n : "", g.set ? "set" : "", g.more ? "more" : ""].filter(Boolean).join(" ")).join(" | ");
}

console.log("what people type");
{
  const lines = fs.readFileSync("./phrases.txt", "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#"));
  let bad = 0;
  for (const l of lines) {
    const at = l.lastIndexOf(" => ");
    const say = l.slice(0, at);
    const want = l.slice(at + 4).trim();
    const got = read(say);
    if (got === want) continue;
    bad++;
    console.log(`       "${say}" is read as "${got}", not "${want}"`);
  }
  check(!bad && lines.length > 450, `${lines.length - bad} of ${lines.length} phrases read as they're meant`);
  // capitals, marks and spaces make no difference
  const same = [["GET ME 10 IRON!!!", "get me 10 iron"], ["  follow   me  ", "follow me"], ["Go to 100, 64, -200.", "go to 100 64 -200"], ["get me 10 minecraft:iron_ingot", "get me 10 iron"], ["Build me a house?", "build me a house"]];
  const off = same.filter(([a, b]) => read(a) !== read(b));
  check(!off.length, `capitals, marks and spaces don't matter${off.length ? ": " + off.map(([a]) => `"${a}" ${read(a)}`).join("; ") : ""}`);
  // nothing anyone types may trip it up
  const odd = ["", " ", "???", "...", "-", "0", "-5", "99999999999999", "get me -5 iron", "get me 0 iron", "go to 1 2 3 4 5 6", "\u00e9\u00e8 \u4f60\u597d \ud83d\ude00", "a".repeat(200), "get ".repeat(50), "and and and",
    "from the chest", "get me", "take me to", "1 2 3", "x y z", "<follow>", "%s %d", "constructor", "__proto__", "get me toString", "give me hasOwnProperty"];
  let broke = "";
  for (const t of odd) {
    try {
      for (const g of understand(t, NAMES)) for (const x of g.things ?? []) if (x.n !== undefined && !(x.n >= 1 && x.n <= 100000)) broke ||= `"${t}" asks for ${x.n}`;
    } catch (e) {
      broke ||= `"${t}": ${e}`;
    }
  }
  check(!broke, `gibberish, odd numbers and odd letters don't trip it up${broke ? " (" + broke + ")" : ""}`);
}

console.log("what the menus say");
{
  const egg = ow.spawnEntity("zt:player", { x: 0.5, y: 64, z: 0.5 });
  runTicks(2);
  const bot = Bot.botOf(egg);
  bot.friends.Steve = 5;
  const steve = new Player(ow, { x: 3, y: 64, z: 0.5 });
  steve.name = "Steve";
  ow.entities.push(steve);
  // (they died here a while ago: "Get my things from where I died" shows)
  try {
    People.personDied?.(steve);
  } catch {
    /* no grave: the list is one shorter */
  }
  let answers = [];
  const seen = [];
  ui.answer = (form) => {
    seen.push(form);
    const f = answers.shift();
    return f ? f(form) : { canceled: true };
  };
  const button = (label) => (form) => {
    const i = form.items.filter((x) => x.type === "button").findIndex((b) => b.text.startsWith(label));
    if (i < 0) throw new Error("no button " + label + " in " + form.titleText);
    return { canceled: false, selection: i };
  };
  /** Tap through it; what it had you say. */
  async function tap(...steps) {
    answers = steps;
    seen.length = 0;
    const n = log.messages.length;
    world.afterEvents.playerInteractWithEntity.fire({ player: steve, target: bot.entity });
    for (let i = 0; i < 8; i++) await Promise.resolve();
    const m = log.messages.slice(n).find((x) => typeof x === "string" && x.startsWith("<Steve> "));
    bot.job = undefined;
    bot.requests = [];
    bot.asked = undefined;
    bot.follow = null;
    bot.guard = bot.stay = bot.helping = undefined;
    return m?.slice(8);
  }
  const TALK = /^(?:chat|greet|laugh|praise|why|yes|no|$)/;
  const names = { names: [bot.name], people: ["Steve"] };
  const wrong = [];
  const meant = (label, words, want) => {
    const r = words === undefined ? "(said nothing)" : read(words, names);
    if (words === undefined || TALK.test(r) || r.includes("??") || (want && !want.test(r))) wrong.push(`${label}: "${words}" -> ${r}`);
  };
  // its first page
  for (const [label, want] of [["Follow me", /^follow$/], ["Wait here", /^stay$/], ["Help me with this", /^help$/], ["Guard me", /^guard$/]]) meant(label, await tap(button(label)), want);
  bot.follow = "Steve";
  meant("Stop following me", await tap(button("Stop following me")), /^unfollow$/);
  bot.stay = { dim: "minecraft:overworld", pos: { x: 0, y: 64, z: 0 } };
  meant("You can go", await tap(button("You can go")), /^free$/);
  bot.guard = { who: "Steve" };
  meant("Stop guarding me", await tap(button("Stop guarding me")), /^unguard$/);
  bot.follow = "Steve";
  bot.helping = { who: "Steve" };
  meant("Stop helping me", await tap(button("Stop helping me")), /^unhelp$/);
  check(!wrong.length, `its buttons: follow, wait, help, guard, and stopping each${wrong.length ? "\n       " + wrong.join("\n       ") : ""}`);

  // everything it can be sent for, in every amount
  wrong.length = 0;
  let form;
  await tap(button("Get me something"), (f) => ((form = f), { canceled: true }));
  const [what, many] = form.items.filter((x) => x.type === "dropdown").map((x) => x.options);
  let sent = 0;
  for (let i = 0; i < what.length; i++) {
    for (let k = 0; k < many.length; k++) {
      const words = await tap(button("Get me something"), () => ({ canceled: false, formValues: [i, k, ""] }));
      sent++;
      meant(`${many[k]} ${what[i]}`, words, k ? new RegExp(`^get ${many[k]}x`) : /^get \?x/);
    }
  }
  check(!wrong.length && sent === what.length * many.length && sent > 350, `${sent} errands from its list (${what.length} things)${wrong.length ? "\n       " + wrong.slice(0, 12).join("\n       ") : ""}`);
  wrong.length = 0;
  for (const [typed, want] of [["2 iron pickaxes and 10 bread", /^get 2xiron_pickaxe\+10xbread$/], ["make me a shield", /^get \?xshield$/], ["some oak planks", /^get \?x/], ["5 bread from the chest", /^get 5xbread from:chest$/]]) {
    meant(typed, await tap(button("Get me something"), () => ({ canceled: false, formValues: [0, 0, typed] })), want);
  }
  check(!wrong.length, `and what you type there yourself${wrong.length ? "\n       " + wrong.join("\n       ") : ""}`);

  // the tasks
  wrong.length = 0;
  await tap(button("Ask it to..."), (f) => ((form = f), { canceled: true }));
  const tasks = form.items.filter((x) => x.type === "button").map((x) => x.text);
  const plain = tasks.filter((t) => !t.endsWith("..."));
  const reads = {};
  for (const t of plain) {
    const words = await tap(button("Ask it to..."), button(t));
    meant(t, words);
    if (words) reads[t] = read(words, names);
  }
  check(!wrong.length && plain.length >= 16, `${plain.length} tasks from its other list${wrong.length ? "\n       " + wrong.join("\n       ") : ""}`);
  check(new Set(Object.values(reads)).size === plain.length, "no two of them mean the same");
  // places and coordinates
  wrong.length = 0;
  await tap(button("Ask it to..."), button("Take me to..."), (f) => ((form = f), { canceled: true }));
  const places = form.items.filter((x) => x.type === "button").map((x) => x.text);
  const where = new Set();
  for (const p of places) {
    const words = await tap(button("Ask it to..."), button("Take me to..."), button(p));
    meant(p, words, /^lead @/);
    where.add(words && read(words, names));
  }
  check(!wrong.length && where.size === places.length && places.length >= 9, `${places.length} places to be taken to, each its own${wrong.length ? "\n       " + wrong.join("\n       ") : ""}`);
  wrong.length = 0;
  for (const [at, take, want] of [["100 64 -200", false, /^goto \(100,64,-200\)$/], ["100 -200", false, /^goto \(100,-,-200\)$/], ["x: -5, y: 70, z: 12", true, /^lead \(-5,70,12\)$/]]) {
    meant(at, await tap(button("Ask it to..."), button("Go to coordinates..."), () => ({ canceled: false, formValues: [at, take] })), want);
  }
  check(!wrong.length, `coordinates, alone or with you${wrong.length ? "\n       " + wrong.join("\n       ") : ""}`);

  // all of them at once, from the Player API
  wrong.length = 0;
  const { openApi } = await import("./scripts/bot_ui.js");
  let calls = [];
  answers = [(f) => ((calls = f.items.filter((x) => x.type === "button").map((x) => x.text).filter((t) => t.startsWith("Everyone: "))), { canceled: true })];
  openApi(steve);
  for (let i = 0; i < 6; i++) await Promise.resolve();
  for (const c of calls) meant(c, c.slice(10));
  check(!wrong.length && calls.length === 6, `${calls.length} orders for everyone${wrong.length ? "\n       " + wrong.join("\n       ") : ""}`);
}
check(!warnings.length, "no script errors" + (warnings.length ? ": " + warnings.slice(0, 3).join("; ") : ""));
console.log(failures ? `${failures} failed` : "all good");
process.exit(failures ? 1 : 0);
