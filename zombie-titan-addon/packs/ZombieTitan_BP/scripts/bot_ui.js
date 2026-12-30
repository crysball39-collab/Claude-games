// The Players' menus. Tap a Player to talk to it, befriend it, ask it to follow you, wait, help
// or guard you, have it get you something, give it what you're holding, ask it for something
// it has, see its inventory and how it's doing, or ask it to do something (take you to a village,
// build you a house, clear the place of monsters...). The Player API item lists the Players in
// the world, calls all of them at once, and sets things for all of them: how many there can be,
// whether they build, how chatty they are, and the AI that talks for them (where you type its key).
import { system, world } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import * as Bot from "./bot.js";
import * as B from "./bot_body.js";
import * as Chat from "./bot_chat.js";
import * as D from "./bot_data.js";
import * as Inv from "./bot_inv.js";
import * as Jobs from "./bot_jobs.js";
import * as People from "./bot_people.js";
import * as St from "./bot_stations.js";
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Entity} Entity */

const nice = (id) => D.bare(String(id)).replace(/_/g, " ");
const DIMS = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "End" };

/** How it's doing, the way the game's HUD would show it. @param {any} bot @param {Player} player */
function status(bot, player) {
  const hp = Math.ceil(B.health(bot));
  const then = Jobs.waiting(bot, player);
  const lines = [
    `§cHealth ${hp}/20§r   §6Hunger ${bot.hunger}/20§r   §7Armour ${Inv.armorPoints(bot)}§r   §aLevel ${bot.level}§r`,
    `§7Doing:§r ${Jobs.busyWith(bot, player)}`,
    ...(then.length ? [`§7Then:§r ${then.join(", ")}`] : []),
    `§7Holding:§r ${Inv.held(bot) ? nice(Inv.held(bot).typeId) : "nothing"}`,
    `§7Progress:§r ${bot.progress.dragon ? "beat the Ender Dragon" : "on " + (bot.progress.stage ?? "wood") + " (" + bot.progress.done.length + " steps done)"}`,
    `§7Where:§r ${DIMS[bot.entity.dimension.id] ?? bot.entity.dimension.id}, ${B.feet(bot).x} ${B.feet(bot).y} ${B.feet(bot).z}`,
    `§7Kills ${bot.stats.kills}, deaths ${bot.stats.deaths}, blocks mined ${bot.stats.mined}`,
  ];
  return lines.join("\n");
}

/**
 * Its menu, for the player who tapped it.
 * @param {Player} player @param {Entity} e
 */
export function openMenu(player, e) {
  const bot = Bot.botOf(e);
  if (!bot || bot.dead) return;
  const name = player.name;
  const friend = (bot.friends[name] ?? 0) >= 3;
  const following = bot.follow === name;
  const helping = following && bot.helping?.who === name;
  const guarding = bot.guard?.who === name;
  // it turns to face whoever's talking to it
  B.lookAtEntity(bot, player, 80, 3);
  /** @type {Array<[string, () => void]>} */
  const actions = [];
  // (what it just asked: yes or no)
  const asked = Jobs.asking(bot, name);
  const form = new ActionFormData().title(bot.name).body((asked?.text ? `§e"${asked.text}"§r\n\n` : "") + status(bot, player) + (friend ? "\n§aYou're friends.§r" : ""));
  const add = (label, fn) => {
    form.button(label);
    actions.push([label, fn]);
  };
  const order = (words) => tell(player, bot, words);
  if (asked) {
    add("Yes", () => order("yes"));
    add("No", () => order("no"));
  }
  add("Talk", () => talk(player, bot));
  if (!friend) add("Befriend", () => befriend(player, bot));
  add(following ? "Stop following me" : "Follow me", () => order(following ? "stop following me" : "follow me"));
  add(bot.stay ? "You can go" : "Wait here", () => order(bot.stay ? "you can go" : "wait here"));
  add(helping ? "Stop helping me" : "Help me with this", () => order(helping ? "stop helping me" : "help me"));
  add(guarding ? "Stop guarding me" : "Guard me", () => order(guarding ? "stop guarding me" : "guard me"));
  add("Get me something...", () => errand(player, bot));
  add("Give it what you're holding", () => give(player, bot));
  add("Ask it for something", () => ask(player, bot));
  add("Its inventory", () => inventory(player, bot));
  add("Ask it to...", () => tasks(player, bot));
  form.show(player).then((r) => {
    if (r.canceled || r.selection === undefined) return;
    try {
      actions[r.selection]?.[1]();
    } catch (err) {
      console.warn("[Titans] Player menu: " + err);
    }
  }).catch(() => {});
}

/** What the player said goes in the chat too, as players' chat does. @param {Player} player @param {string} text */
function say(player, text) {
  world.sendMessage(`<${player.name}> ${text}`);
}
/** Tell it something from the menu: it answers, and does it. @param {Player} player @param {any} bot @param {string} words */
function tell(player, bot, words) {
  say(player, words);
  if (!bot.dead) Chat.command(bot, player, words);
}

/** @param {Player} player @param {any} bot */
function talk(player, bot) {
  new ModalFormData().title("Talk to " + bot.name).textField("Say something", "hi!").submitButton("Say").show(player).then((r) => {
    if (r.canceled || !r.formValues) return;
    const text = String(r.formValues[0] ?? "").trim().slice(0, 200);
    if (!text) return;
    say(player, text);
    if (!bot.dead) Chat.hear(bot, player, text);
  }).catch(() => {});
}

/** Ask to be friends: a friendly Player says yes; one you've been hitting won't. @param {Player} player @param {any} bot */
function befriend(player, bot) {
  say(player, "want to be friends?");
  const hits = bot.hitsFrom?.[player.name]?.n ?? 0;
  const chance = 0.35 + bot.persona.friendly * 0.5 + (bot.friends[player.name] ?? 0) * 0.15 - hits * 0.2;
  system.runTimeout(() => {
    if (bot.dead) return;
    if (Math.random() < chance) {
      bot.friends[player.name] = Math.max(3, bot.friends[player.name] ?? 0);
      bot.angry.delete(player.id);
      Chat.say(bot, { cheerful: "yes!! friends :D", chill: "sure, friends", grumpy: "...fine. friends", nerdy: "friendship accepted",
        competitive: "ok, but I'm still beating you to the End" }[bot.style] ?? "sure!", { reply: true });
    } else {
      bot.friends[player.name] = (bot.friends[player.name] ?? 0) + 0.7;
      Chat.say(bot, ["hmm, maybe later", "I don't know you yet", "ask me again sometime"][Math.floor(Math.random() * 3)], { reply: true });
    }
  }, 20);
}

/** Hand it what you're holding. @param {Player} player @param {any} bot */
function give(player, bot) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  const slot = player.selectedSlotIndex;
  const it = inv?.getItem(slot);
  if (!it) {
    player.sendMessage("§7You're not holding anything.");
    return;
  }
  if (Inv.freeSlots(bot) === 0 && !Inv.stacks(bot).some((s) => s.item.isStackableWith(it) && s.item.amount + it.amount <= s.item.maxAmount)) {
    Chat.say(bot, "my inventory's full, sorry", { reply: true });
    return;
  }
  inv.setItem(slot, undefined);
  Inv.add(bot, it);
  B.swing(bot);
  bot.friends[player.name] = Math.min(10, (bot.friends[player.name] ?? 0) + (/diamond|netherite|enchanted|golden_apple|elytra/.test(it.typeId) ? 2 : 1));
  say(player, "here, have " + (it.amount > 1 ? it.amount + " " : "a ") + nice(it.typeId));
  Chat.say(bot, { cheerful: "thank you!! :D", chill: "thanks", grumpy: "oh. thanks", nerdy: "thank you, that's useful", competitive: "nice, thanks" }[bot.style] ?? "thanks!", { reply: true });
  Inv.equipArmor(bot);
}

/** What people send a Player for most. */
export const WANTED = ["food", "wood", "cobblestone", "coal", "iron", "gold", "diamonds", "torches", "pickaxe", "axe", "shovel", "sword", "bow", "arrows", "shield", "armor", "bed", "crafting table",
  "furnace", "chest", "doors", "ladders", "planks", "sticks", "stone bricks", "glass", "sand", "dirt", "wool", "leather", "string", "bread", "bucket", "water bucket", "boat", "flint and steel",
  "obsidian", "redstone", "lapis", "ender pearls", "blaze rods", "gunpowder", "books", "enchanting table"];
const HOW_MANY = ["A few", "1", "2", "3", "5", "10", "16", "32", "64"];
/** Send it for something. @param {Player} player @param {any} bot */
function errand(player, bot) {
  new ModalFormData().title(`What should ${bot.name} get you?`)
    .dropdown("Get me", WANTED.map((w) => w[0].toUpperCase() + w.slice(1)), { defaultValueIndex: 0 })
    .dropdown("How many", HOW_MANY, { defaultValueIndex: 0 })
    .textField("Or type what you want", "2 iron pickaxes and 10 bread")
    .submitButton("Ask").show(player).then((r) => {
      if (r.canceled || !r.formValues) return;
      const [what, many, typed] = r.formValues;
      const text = String(typed ?? "").trim().slice(0, 120);
      if (text) tell(player, bot, /^(?:get|bring|make|find|craft|fetch|give|cook|mine|chop)\b/i.test(text) ? text : "get me " + text);
      else tell(player, bot, `get me ${Number(many) ? HOW_MANY[Number(many)] : "some"} ${WANTED[Number(what)] ?? "food"}`);
    }).catch(() => {});
}

/** Ask it for one of its things. @param {Player} player @param {any} bot */
function ask(player, bot) {
  const tally = new Map();
  for (const { item } of Inv.stacks(bot)) tally.set(item.typeId, (tally.get(item.typeId) ?? 0) + item.amount);
  const ids = [...tally.keys()].slice(0, 30);
  if (!ids.length) {
    Chat.say(bot, "I don't have anything", { reply: true });
    return;
  }
  const form = new ActionFormData().title("Ask " + bot.name + " for...");
  for (const id of ids) form.button(`${nice(id)} x${tally.get(id)}`);
  form.show(player).then((r) => {
    if (r.canceled || r.selection === undefined) return;
    const id = ids[r.selection];
    const words = "can I have some " + nice(id) + "?";
    say(player, words);
    if (!bot.dead) Chat.command(bot, player, words, [{ act: "give", things: [{ item: id, name: nice(id) }] }]);
  }).catch(() => {});
}

/** Everything it carries. @param {Player} player @param {any} bot */
function inventory(player, bot) {
  const c = Inv.container(bot);
  const fmt = (it) => (it ? `${nice(it.typeId)}${it.amount > 1 ? " x" + it.amount : ""}${it.nameTag ? ' "' + it.nameTag + '"' : ""}` : "-");
  const hot = [];
  const rest = [];
  if (c) {
    for (let i = 0; i < c.size; i++) {
      const it = c.getItem(i);
      if (i < 9) hot.push(`${i + 1}: ${fmt(it)}`);
      else if (it) rest.push(fmt(it));
    }
  }
  const worn = ["Head", "Chest", "Legs", "Feet"].map((s) => fmt(Inv.getEquip(bot, s))).join(", ");
  const pots = Object.entries(St.potions(bot)).map(([k, n]) => `${nice(k)} x${n}`).join(", ") || "none";
  const body = [`§eHands:§r ${fmt(Inv.held(bot))} | ${fmt(Inv.getEquip(bot, "Offhand"))}`, `§eArmour:§r ${worn}`, `§eHotbar:§r`, ...hot,
    `§eInventory (${c ? c.size - 9 : 27} slots):§r ${rest.join(", ") || "empty"}`, `§ePotions:§r ${pots}`, `§eLevel:§r ${bot.level}`].join("\n");
  new ActionFormData().title(bot.name + "'s inventory").body(body).button("OK").show(player).catch(() => {});
}

/** Ask it to do something. @param {Player} player @param {any} bot */
function tasks(player, bot) {
  const grave = People.graveOf(player.name);
  /** @type {Array<[string, string | (() => void)]>} label, and what you say (or a form for more) */
  const list = [["Come here", "come here"], ["Take me to...", () => places(player, bot)], ["Go to coordinates...", () => coordinates(player, bot)], ["Go home", "go home"],
    ...(grave && People.freshGrave(grave) ? [/** @type {[string, string]} */ (["Get my things from where I died", "get my stuff back"])] : []),
    ["Kill the monsters here", "kill all the monsters"], ["Guard this place", "guard this place"], ["Light this place up", "light this place up"],
    ["Build me a house", "build me a house"], ...(bot.home ? [] : [/** @type {[string, string]} */ (["Build itself a house", "build yourself a house"])]),
    ["Build a Nether portal", "build a nether portal"], ["Harvest the crops", "harvest the crops"], ["Sleep", "go to bed"],
    ["Trade with the villagers", "go trade with the villagers"], ["Enchant its gear", "enchant your stuff"], ["Fix its gear", "repair your stuff"], ["Drop its junk", "drop your junk"],
    ["Fight me for fun", "fight me"], ["Step aside", "move out of my way"], ["Stop everything", "stop"]];
  const form = new ActionFormData().title("Ask " + bot.name + " to...");
  for (const [label] of list) form.button(label);
  form.show(player).then((r) => {
    if (r.canceled || r.selection === undefined || bot.dead) return;
    const what = list[r.selection][1];
    if (typeof what === "string") tell(player, bot, what);
    else what();
  }).catch(() => {});
}
/** Where it can take you: what you call it, what you say, the place. */
export const PLACES = [["A village", "take me to a village", "village"], ["My bed", "take me to my house", "mine"], ["Its house", "take me to your house", "home"], ["Where I died", "take me to where i died", "death"],
  ["A Nether portal", "take me to a nether portal", "portal"], ["A Nether fortress", "take me to a nether fortress", "fortress"], ["The stronghold", "take me to the stronghold", "stronghold"],
  ["A spawner", "take me to a spawner", "spawner"], ["World spawn", "take me to spawn", "spawn"]];
/** @param {Player} player @param {any} bot */
function places(player, bot) {
  const form = new ActionFormData().title(`Where should ${bot.name} take you?`);
  for (const [label, , place] of PLACES) {
    const spot = Jobs.locate(bot, player, place);
    const where = typeof spot === "string" ? "doesn't know one yet" : spot.dim === player.dimension.id ? Jobs.wayTo(player.location, spot.pos) : "in the " + (DIMS[spot.dim] ?? "other world");
    form.button(`${label}\n§8${where}`);
  }
  form.show(player).then((r) => {
    if (r.canceled || r.selection === undefined) return;
    tell(player, bot, PLACES[r.selection][1]);
  }).catch(() => {});
}
/** @param {Player} player @param {any} bot */
function coordinates(player, bot) {
  const l = player.location;
  new ModalFormData().title(`Where should ${bot.name} go?`)
    .textField("Coordinates (x y z, or just x z)", `${Math.floor(l.x)} ${Math.floor(l.y)} ${Math.floor(l.z)}`)
    .toggle("Take me with it", { defaultValue: false })
    .submitButton("Go").show(player).then((r) => {
      const at = String(r.formValues?.[0] ?? "").replace(/[^-\d. ]+/g, " ").trim().slice(0, 40);
      if (r.canceled || !at) return;
      tell(player, bot, (r.formValues?.[1] ? "take me to " : "go to ") + at);
    }).catch(() => {});
}

// ---------------------------------------------------------------- the Player API item
const PROVIDERS = [["off", "Off (Players answer by themselves)"], ["anthropic", "Claude (Anthropic)"], ["openai", "OpenAI"],
  ["gemini", "Gemini (Google)"], ["custom", "Other (OpenAI-compatible URL)"]];

/** The Player API: the Players in the world, and the settings. @param {Player} player */
export function openApi(player) {
  const live = Bot.live();
  const form = new ActionFormData().title("Player API").body(`Players in this world: ${live.length} of ${Bot.settings().max}.\n` +
    `AI: ${aiLine()}`);
  form.button("Players");
  form.button("Settings and AI key");
  // all of them at once
  const calls = live.length ? ["follow me", "come here", "guard me", "help me", "wait here", "stop"] : [];
  for (const words of calls) form.button("Everyone: " + words);
  form.show(player).then((r) => {
    if (r.canceled || r.selection === undefined) return;
    if (r.selection === 0) list(player);
    else if (r.selection === 1) settingsForm(player);
    else if (calls[r.selection - 2]) {
      say(player, "everyone " + calls[r.selection - 2]);
      for (const bot of Bot.live()) Chat.command(bot, player, calls[r.selection - 2]);
    }
  }).catch(() => {});
}
function aiLine() {
  const ai = Chat.aiConfig();
  if (!ai || !ai.on || !ai.key) return "off";
  const p = PROVIDERS.find(([k]) => k === ai.provider)?.[1] ?? ai.provider;
  const seen = Chat.bridge.seen >= 0 && system.currentTick - Chat.bridge.seen < 72000;
  return `${p}, key ending ${ai.key.slice(-4)}${seen ? " §a(bridge connected)§r" : " §7(no bridge found yet)§r"}`;
}
/** @param {Player} player */
function list(player) {
  const live = Bot.live();
  if (!live.length) {
    player.sendMessage("§7There are no Players yet. Use a Player Spawn Egg.");
    return;
  }
  const form = new ActionFormData().title("Players");
  for (const bot of live) {
    form.button(`${bot.name}\n§8${DIMS[bot.entity.dimension.id] ?? ""} - ${Jobs.busyWith(bot, player)}`.slice(0, 80));
  }
  form.show(player).then((r) => {
    if (r.canceled || r.selection === undefined) return;
    const bot = live[r.selection];
    if (bot && !bot.dead) openMenu(player, bot.entity);
  }).catch(() => {});
}
/** @param {Player} player */
function settingsForm(player) {
  const s = Bot.settings();
  const ai = Chat.aiConfig() ?? { on: false, provider: "anthropic", key: "" };
  const pIndex = ai.on ? Math.max(0, PROVIDERS.findIndex(([k]) => k === ai.provider)) : 0;
  const form = new ModalFormData().title("Player API settings")
    .slider("Most Players at once", 1, 10, { valueStep: 1, defaultValue: s.max })
    .toggle("Players break and place blocks", { defaultValue: s.build })
    .toggle("Players keep the world around them going when they wander off (ticking areas)", { defaultValue: s.roam })
    .dropdown("How much they chat", ["Only when spoken to", "Sometimes", "A lot"], { defaultValueIndex: s.chat })
    .dropdown("AI that talks for them", PROVIDERS.map(([, label]) => label), { defaultValueIndex: pIndex })
    .textField(ai.key ? `API key (one is saved, ending ${ai.key.slice(-4)}: leave empty to keep it)` : "API key", "paste your key here")
    .textField("Model (optional)", "the provider's default", { defaultValue: ai.model ?? "" })
    .textField("Server URL (for Other only)", "https://.../v1/chat/completions", { defaultValue: ai.url ?? "" })
    .toggle("Forget the saved key", { defaultValue: false })
    .submitButton("Save");
  form.show(player).then((r) => {
    if (r.canceled || !r.formValues) return;
    const v = r.formValues;
    Bot.saveSettings({ max: Number(v[0]), build: !!v[1], roam: !!v[2], chat: Number(v[3]) });
    const provider = PROVIDERS[Number(v[4])]?.[0] ?? "off";
    const typed = String(v[5] ?? "").trim();
    const key = v[8] ? "" : typed || ai.key || "";
    if (provider === "off" || !key) {
      Chat.setAiConfig(key ? { ...ai, on: false, key } : undefined);
      player.sendMessage(provider === "off" ? "§aSaved. Players answer by themselves." : "§eSaved, but there's no key: Players answer by themselves.");
      return;
    }
    Chat.setAiConfig({ on: true, provider, key, model: String(v[6] ?? "").trim() || undefined, url: String(v[7] ?? "").trim() || undefined });
    player.sendMessage("§aSaved. The key stays in this world's save; anyone with the world file can read it.");
    // is the bridge there?
    const before = Chat.bridge.seen;
    try {
      system.sendScriptEvent("zt:ai_ping", "ping");
    } catch {
      /* ignore */
    }
    system.runTimeout(() => {
      if (Chat.bridge.seen > before) player.sendMessage("§a[Player AI] The AI bridge is running: Players will answer with the AI.");
      else player.sendMessage("§e[Player AI] The AI bridge isn't running here. AI answers need a dedicated server (BDS) with the Player AI Bridge pack; until then Players answer by themselves.");
    }, 40);
  }).catch(() => {});
}
