// What Players say, and how: lines for what happens to them and around them, in each one's own
// style (cheerful, chill, grumpy, nerdy, competitive), typed out at a person's pace into the
// game's chat as "<Name> text"; and what they know about the pack's bosses, for whoever asks.
import { system, world } from "@minecraft/server";
import * as D from "./bot_data.js";

export const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------------------------------------------------------------- what things are called
/** @type {Record<string, string>} item id -> what people call it, where that isn't the id in words */
const CALLED = { log: "wood", iron_ingot: "iron", gold_ingot: "gold", copper_ingot: "copper", netherite_ingot: "netherite", lapis_lazuli: "lapis", glowstone_dust: "glowstone",
  cooked_beef: "steak", cooked_porkchop: "pork", cooked_chicken: "cooked chicken", cooked_mutton: "mutton", ender_eye: "eye of ender", white_wool: "wool", clay_ball: "clay",
  brick_block: "brick block", normal_stone_slab: "stone slab", stone_stairs: "cobblestone stair", normal_stone_stairs: "stone stair", noteblock: "note block",
  frame: "item frame", stonecutter_block: "stonecutter", wooden_door: "door", oak_sign: "sign", oak_boat: "boat", oak_slab: "wooden slab", oak_stairs: "wooden stair",
  oak_fence: "fence", web: "cobweb", reeds: "sugar cane", stone_tool: "stone", glass_pane: "glass pane", hay_block: "hay bale", mob_spawner: "spawner" };
/** What there's "some" of, not "a": "3 iron", "some wood". */
const MASS = new Set(("wood iron gold copper netherite lapis redstone quartz coal charcoal glowstone obsidian cobblestone stone deepslate cobbled_deepslate smooth_stone netherrack blackstone dirt sand " +
  "gravel clay glass food bread steak pork mutton beef porkchop chicken rabbit cod salmon wool string leather paper sugar wheat gunpowder flint sugar_cane raw_iron raw_gold raw_copper " +
  "cooked_chicken cooked_cod cooked_salmon cooked_rabbit armor rotten_flesh blaze_powder magma_cream nether_wart ancient_debris end_stone rail tnt").split(" ").map((x) => x.replace(/_/g, " ")));
/** "minecraft:iron_ingot" -> "iron" @param {string} id */
export function called(id) {
  const b = D.bare(String(id));
  return CALLED[b] ?? b.replace(/^zt:/, "").replace(/_/g, " ");
}
/** @param {string} w */
function many(w) {
  if (w === "eye of ender") return "eyes of ender";
  if (/(s|planks)$/.test(w)) return w;
  if (/shelf$/.test(w)) return w.replace(/f$/, "ves");
  if (/(ch|sh|x)$/.test(w)) return w + "es";
  if (/[^aeiou]y$/.test(w)) return w.replace(/y$/, "ies");
  if (/potato$|tomato$/.test(w)) return w + "es";
  return w + "s";
}
/** "10 iron", "a diamond sword", "3 torches", "iron boots", "some wood" (no number: 0). @param {number} n @param {string} id */
export function some(n, id) {
  const w = called(id);
  if (n < 1 || w === "food") return "some " + (MASS.has(w) ? w : many(w));
  if (MASS.has(w)) return n + " " + w;
  if (n > 1) return n + " " + (/(boots|leggings|shears)$/.test(w) ? "pairs of " + w : many(w));
  if (/(boots|leggings|shears|planks)$/.test(w)) return w === "planks" ? "1 plank" : w;
  return (/^[aeiou]/.test(w) ? "an " : "a ") + w;
}
/** "10 iron, 3 torches and a bed" @param {string[]} list */
export function listed(list) {
  return list.length < 2 ? list[0] ?? "" : list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
}

// ---------------------------------------------------------------- lines, by style
/** @type {Record<string, Record<string, string[]>>} event -> style ("*" for any) -> lines; {n} is a name, {x} a thing */
export const LINES = {
  greet: {
    cheerful: ["hi {n}!", "hey {n} :D", "{n}! hiii", "hello {n}!"], chill: ["yo {n}", "hey", "sup {n}"],
    grumpy: ["oh. hi {n}", "{n}.", "hey I guess"], nerdy: ["greetings {n}", "hello {n}! did you know creepers were a failed pig model", "hi {n}"],
    competitive: ["{n}! race you to diamonds", "hey {n}, bet I get to the End first", "yo {n}"],
  },
  creeper: { "*": ["creeper!!", "CREEPER", "aw man", "nope nope creeper"], grumpy: ["of course there's a creeper"], nerdy: ["creeper, 3 block blast radius, backing off"] },
  died: {
    cheerful: ["oops :(", "noooo my stuff", "rip me", "welp"], chill: ["rip", "oh well", "that happens"],
    grumpy: ["this game hates me", "seriously?!", "ugh"], nerdy: ["that was statistically unlikely", "noted for next time"],
    competitive: ["lag!!", "that didn't count", "unfair"],
  },
  killed_by_player: { "*": ["{n} why", "{n} that wasn't nice", "really {n}?"], grumpy: ["{n} you'll pay for that"], competitive: ["gg {n}. rematch"] },
  hurt_by_player: { "*": ["hey!", "ow", "{n} stop", "why did you hit me?", "{n}??"], grumpy: ["watch it {n}", "do that again and see"], cheerful: ["ouch! {n}!"] },
  angry: { "*": ["ok that's it {n}", "you asked for it", "fine, let's fight"] },
  leave_me: { "*": ["stop it {n}!!", "{n} leave me alone", "why are you doing this", "I'm out of here"], grumpy: ["{n} I'm warning you", "get lost {n}"], cheerful: ["{n} please stop :("] },
  had_enough: { "*": ["had enough?", "ok, enough. are we good?", "don't do that again"], grumpy: ["told you so", "next time I won't stop"], cheerful: ["ok let's stop, are we friends again?"], competitive: ["ez. don't start what you can't finish"] },
  calm_again: { "*": ["ok, let's just stop", "fine. truce", "are we good now?"], grumpy: ["hmph"], cheerful: ["ok, truce :)"] },
  respawned: { "*": ["back", "ok I'm back", "respawned"], grumpy: ["back. annoyed but back"] },
  tool_broke: { "*": ["my {x} broke", "rip my {x}", "aw, my {x} broke"], nerdy: ["{x} durability depleted"] },
  diamonds: { "*": ["DIAMONDS!", "diamonds!!", "found diamonds :D"], chill: ["oh nice, diamonds"], competitive: ["DIAMONDS. told you"] },
  iron: { "*": ["got some iron", "iron!", "nice, iron"] },
  crafted: { "*": ["made a {x}", "crafted a {x}", "new {x} :)"], competitive: ["{x}. upgrade"] },
  built_home: { "*": ["finished my house :)", "house done!", "home sweet home"], grumpy: ["house is built. don't touch it"] },
  built_portal: { "*": ["portal's ready", "nether portal done", "nether time"] },
  entered_nether: { "*": ["it's so hot here", "made it to the nether", "ok nether, be nice"], grumpy: ["I hate the nether"] },
  found_fortress: { "*": ["found a fortress!", "nether fortress over here", "fortress!"] },
  blaze: { "*": ["got blaze rods", "blaze rods :)"] },
  found_stronghold: { "*": ["I think there's a stronghold down here", "stronghold!!"] },
  found_portal_room: { "*": ["found the portal room!", "END PORTAL"] },
  end_portal: { "*": ["portal is open...", "here goes"] },
  entered_end: { "*": ["I'm in the end", "the end... dragon time", "ok where's the dragon"] },
  dragon_dead: { "*": ["GG!! the dragon is dead", "WE BEAT THE DRAGON", "gg dragon"], chill: ["gg. dragon's done"], competitive: ["dragon down. ez"] },
  elytra: { "*": ["GOT AN ELYTRA", "elytra!!", "I found wings :D"] },
  home_from_end: { "*": ["back home", "made it back", "home!"] },
  traded: { "*": ["good trade", "thanks villager", "nice deal"], grumpy: ["villagers are such ripoffs"] },
  enchanted: { "*": ["ooh, {x}", "enchanted my gear", "got {x}"] },
  brewed: { "*": ["made some potions", "potions done"] },
  lost_friend: { "*": ["{n} where did you go?", "{n}?? hello?", "lost {n}"] },
  joined: { "*": ["hi everyone", "hello!", "hey all"], grumpy: ["..."], chill: ["sup"] },
  night: { "*": ["it's getting dark", "night time, careful", "mobs are coming out"], grumpy: ["night again"] },
  morning: { "*": ["morning!", "it's day again", "good morning"] },
  idle: {
    cheerful: ["this is fun", "I love this world", "anyone want to build something?"], chill: ["nice day", "vibing", "hm"],
    grumpy: ["why is everything so far", "need more iron", "ugh mobs"], nerdy: ["fun fact: you can't sleep in the nether", "a day here is 20 minutes", "bedrock edition has no attack cooldown"],
    competitive: ["who's got the most diamonds?", "speedrun time", "I'm winning"],
  },
  // ---- doing things for people
  ok: { cheerful: ["sure!", "yep, on it :)", "ok!!", "yay, sure"], chill: ["sure", "ok", "got it", "np"], grumpy: ["fine", "ugh, ok", "ok ok", "if I must"],
    nerdy: ["on it", "acknowledged", "sure, one moment", "affirmative"], competitive: ["easy", "watch me", "too easy", "on it"] },
  no: { cheerful: ["hmm, no sorry", "not that, sorry :("], chill: ["nah", "nah, I'm good"], grumpy: ["no.", "nope", "do it yourself"], nerdy: ["negative", "I'd rather not"],
    competitive: ["nah", "only if you beat me"] },
  cross: { "*": ["why should I? you hit me", "no. you hit me", "say sorry first"], grumpy: ["after you hit me? no way"], cheerful: ["you were mean to me :("] },
  here_you_go: { "*": ["here you go", "here, {x}", "catch", "{x} for you"], cheerful: ["here you go :D", "{x} for you!!"], grumpy: ["here. {x}. happy?"], competitive: ["{x}. told you I'd be quick"] },
  left_it: { "*": ["you left your {x} {n}, bringing it", "{n} you forgot your {x}", "wait {n}, your {x}!"], grumpy: ["{n}. you left your {x} on the ground."] },
  keep_it: { "*": ["I'll hold on to your {x}, just ask", "ok I'll carry the {x} for you {n}"] },
  got_it: { "*": ["got your {x}, coming to you", "{x} done, omw to you", "ok I've got the {x}, coming"], nerdy: ["{x} acquired, returning"], competitive: ["got the {x}. easy. coming"] },
  so_far: { "*": ["still on it: {x}", "{x} so far", "got {x}, still going"] },
  nothing_yet: { "*": ["nothing yet, still {x}", "still {x}", "no luck so far, still {x}"] },
  cant_get: { "*": ["sorry {n}, couldn't get {x}", "no luck with {x}, sorry", "I couldn't find any {x} :("], grumpy: ["there's no {x} anywhere. I looked"], nerdy: ["search for {x} unsuccessful"] },
  archer: { "*": ["{n} get behind something, I can't get to that {x}", "stay behind me {n}, I can't reach that {x}", "{x} over there {n}, no way to it from here. get out of its sight"] },
  cant_reach: { "*": ["I can't get to you {n}", "how do I get to you? I'm stuck", "can't find a way to you {n}"] },
  waiting: { "*": ["waiting for you {n}", "come on {n}, this way", "you coming {n}?"] },
  arrived: { "*": ["here we are", "this is it", "ta-da", "we're here"] },
  im_here: { "*": ["I'm here", "made it", "ok I'm here"] },
  // ---- looking out for them
  creeper_behind: { "*": ["CREEPER BEHIND YOU {n}!!", "{n} CREEPER!!", "{n} WATCH OUT creeper!"] },
  run_from: { "*": ["{n} RUN!! {x}!!", "RUN {n}, it's {x}!", "{x}!!! {n} get out of there"], competitive: ["{x}! {n} run, I'll... also run"], grumpy: ["{x}. great. RUN {n}"] },
  wait_off: { "*": ["I'll wait for you over here {n}, that thing's too much for me", "{n} I'm staying back here till that's gone", "not going near that. I'm right here {n}"], competitive: ["{n} you can have that one. I'll wait here"], grumpy: ["that one's all yours, {n}. I'm waiting here"] },
  you_hurt: { "*": ["{n} you're low, eat something", "{n} you ok? you look hurt", "careful {n}, you're almost dead"] },
  have_food: { "*": ["{n}, take this and eat", "here {n}, eat", "food for you {n}, eat it"] },
  friend_died: { cheerful: ["noo {n} :("], chill: ["rip {n}", "f"], grumpy: ["told you {n}"], nerdy: ["{n} no. your stuff stays for 5 minutes"], competitive: ["rip {n}. I'm still alive btw"] },
  your_stuff: { "*": ["your stuff's at {x}, {n}. 5 minutes till it's gone", "{n} your things are at {x}, hurry", "I'll stay by your stuff {n}, it's at {x}"] },
  welcome_back: { "*": ["wb {n}", "{n}! you're back", "hey {n}, welcome back"], cheerful: ["{n} is back!! hi :D"] },
  want_help: { "*": ["want a hand with that, {n}?", "need help {n}?", "want me to help, {n}?"], grumpy: ["you're doing that all alone, {n}? want help?"], competitive: ["{n} I could do that twice as fast. want help?"] },
  my_turn: { "*": ["I'll get this one", "got your back {n}", "on it!"] },
  too_strong: { "*": ["no way I'm fighting {x}", "{x}?? that'd kill me in one hit", "me against {x}? lol no"], competitive: ["{x}... ok even I can't beat that alone"], nerdy: ["{x} deals way more damage than I have health. no"] },
  night_over: { "*": ["morning. let's go", "made it through the night"] },
  copied: { "*": ["haha", ":)", "hehe hi", "lol hi"] },
  back_to_it: { "*": ["back to my stuff then", "ok, off to do my thing", "cya, back to work"] },
};
/** @param {any} bot @param {string} key @param {Record<string, string>} [vars] */
export function line(bot, key, vars = {}) {
  const set = LINES[key];
  if (!set) return "";
  // (its own way of putting it more often than what anyone would say)
  const own = set[bot.style] ?? [];
  const list = [...own, ...own, ...(set["*"] ?? (own.length ? [] : Object.values(set)[0]))];
  return tidy(pick(list).replace(/\{(\w)\}/g, (_, k) => vars[k] ?? ""));
}
/** "your a bed" -> "your bed", "made a iron pickaxe" -> "made an iron pickaxe", "a iron boots" -> "iron boots". @param {string} s */
const tidy = (s) => s.replace(/\b(the|your|my|any|new) (?:an?|some) (?=\w)/g, "$1 ").replace(/\ban? (?=(?:\w+ )?(?:boots|leggings|shears|planks)\b)/g, "").replace(/\ba (?=[aeio])(?!one\b)/g, "an ");
/** "a rocket ship", "some coins". @param {string} w */
export const aThing = (w) => (/^(?:an?|the|some|my|your|this|that) /.test(w) ? w : /s$/.test(w) ? w : (/^[aeiou]/.test(w) ? "an " : "a ") + w);

// ---------------------------------------------------------------- what they know
/** How to beat the big ones (mob name -> what to say, a line at a time). */
export const TIPS = {
  "zombie titan": ["put obsidian where you stand, and run sideways when it does its downward slash. its sword breaks on the obsidian and it's stunned for 7 seconds",
    "hit it then. dark fists do 5x. nothing hurts it while it holds the sword"],
  "skeleton titan": ["obsidian where you stand, and run sideways when it lifts its bow for a bow slam. the bow hits the obsidian and it falls over for 22 seconds",
    "hit it while it's down, dark fists do 5x"],
  "creeper titan": ["it puts its head on the ground after a head slam, a body slam or a thunder clap. run in and hit the head before it gets up",
    "then it lies there for 23 seconds. dark fists do 5x"],
  "spider titan": ["hit its legs 8 times, with a sword or arrows, from the side. then it drops flat for 21 seconds and you can hurt it"],
  omegafish: ["shoot it with 6 arrows and it flips on its back for about 19 seconds. swords do nothing before that"],
  "necromancer titan": ["break his four soul obelisks when they come up, nothing hurts him till they're all gone",
    "when his orb burns white, shoot it or hit it: it blows up in his face and he falls. everything does 5x then, dark fists 20x"],
  "ultima iron golem": ["it's friendly unless you hit it, its golems or a villager. so just don't",
    "if you must: stand on obsidian when it swings the hammer, or shoot the rocket fist back at it. its chest opens and the core takes 4x"],
  "soul obelisk": ["break all four, that's what's healing him"],
  crabulon: ["keep moving when it shoots, watch for the red circles on the floor, and jump when it lands. bring good armor and kill the little crabs"],
  necromancer: ["bring a shield and a bow, and keep a pillar between you and his skeletons. he teleports if you stay on top of him"],
  "dread lich": ["keep moving sideways, block the orbs, and walk away when he spins his staff. water puts out the green fire",
    "kill what he summons before he can call more. at half health he gets bigger and faster"],
  "lava serpent": ["stay back from the lava and shoot it with a bow. when it rears up it breathes fire, and when it turns its back here comes the tail. both reach like 16 blocks",
    "out of the lava it turns to stone. and piglins hate it, so let them help"],
  "soul lava serpent": ["like a lava serpent but it hits twice as hard and has twice the health. fire resistance only keeps half its fire out. bow, and stay like 20 blocks back",
    "get it out of the lava and it's just a statue. a pickaxe breaks those"],
  magmatizm: ["run sideways when he points his shards at you. they get stuck in the ground after, and hitting one hurts him",
    "when light starts bouncing between his shards get behind a wall, there's a big beam coming. a bow helps, he floats around over the lava"],
  osmatron: ["get behind a giant pillar when he shoots, jump his claw and the rings, and leave red circles",
    "when he charges, have a pillar behind you. he runs into it and everything does 4x. dark fists 5x"],
  asmodeus: ["get behind a giant pillar when his gun starts, slip between his stars and get out of the red ring. at 60% you have to kill his astaroths, then he's stunned and everything does 4x",
    "bring a bow, he leaps all over the place. a gilded weapon does 25x, dark fists 5x and way more while he's stunned. and don't fly, his grigori go after you"],
  trite: ["kill it quick, its bite withers you. they leap, so hit them as they come"],
  astaroth: ["it's slow and throws 3 stars at a time. go sideways, get close and hit it. step back when it dies, little ones come out"],
  grell: ["shoot it, it floats around you and spits acid. just don't stand still"],
  grigori: ["it swoops at you and bites, hit it when it comes. they're after whoever flies"],
  "mini shard": ["two or three hits and it's gone. just don't let all of them get around you"],
  "soul magmatizm": ["like magmatizm, with twice the health. when his eye shuts, turn your back to him. whoever he looks in the face goes blind, and he heals",
    "get off the blue circles, stay 15 blocks back when his shards whirl around him, and break the splinters that stick in the ground, that hurts him"],
  "soul mini shard": ["like a mini shard but it sets you on soul fire, and that hurts twice as much. water puts it out"],
  "piglin brute": ["it doesn't care about gold and it hits really hard. shield up, or shoot it from far away"],
  "dread knight": ["he hits hard and swings wide. use a shield, step back when he swings, then hit"],
  creeper: ["hit it, step back, hit it again. it needs 1.5 seconds next to you to blow up. or use a bow"],
  skeleton: ["use a shield or run zigzag till you're close, then don't stop hitting"],
  zombie: ["just keep hitting it, it has to get close to you"],
  spider: ["it's fast but weak. they leave you alone in daylight"],
  enderman: ["don't look at its face. if it's mad, stand in water or under a 2 block high roof"],
  blaze: ["snowballs hurt it, and fire resistance makes it easy. hide between its shots"],
  wither: ["fight it in a tight tunnel, with a bow first. below half health arrows don't work, use a sword"],
  warden: ["don't fight it. sneak, throw something somewhere else, and leave"],
  "ender dragon": ["shoot the crystals on the towers first, then hit it when it lands on the fountain. bring a bow and lots of blocks"],
  witch: ["get close and hit it fast, it stops to drink. milk clears the poison"],
  ghast: ["hit its fireballs back at it, or shoot it with a bow"],
  figure: ["you can't kill it. it's blind: crouch and don't make noise"],
  seek: ["just run. crouch under what's in the way and don't stop"],
  rush: ["get in a closet when the lights flicker"],
  ambush: ["get in a closet when the lights flicker, and stay ready: it comes back a few times"],
};
/**
 * About what's only in this pack, whatever else is named with it ("obsidian bricks" are no obsidian, "a soul aspect book" is no
 * book): the Osmatron Trials, and the enchants of the Nether Reinforced Enchantment Table. True: nothing else goes by that name,
 * so there's no fetching it either. @type {Array<[RegExp, string[], boolean?]>}
 */
export const OWN_FACTS = [
  [/\basmodeus(?:'?s)? key ?holes?\b/, ["osmatron drops one, with the key. it's the 3rd block of the pillar in the middle of asmodeus's altar. ask me how to summon him"], true],
  [/\basmodeus(?:'?s)? keys?\b/, ["osmatron drops it, and the keyhole with it. use it on the keyhole when asmodeus's altar stands. bring your best gear"], true],
  [/\basmodeus(?:'?s)? (?:altar|pillars?|arena)\b|\b(?:summon|spawn|call|wake|start|get to|find) (?:up )?(?:the )?(?:asmodeus|demonic mastermind|mastermind|demon (?:boss|titan))\b/,
    ["5 up in the middle: 2 obsidian, the asmodeus keyhole, 2 obsidian. leave a block free on all 4 sides, then 3 obsidian with a diamond block on top on each. then use the asmodeus key"], true],
  [/\bdemon ?(?:stone|crystal)\w*/, ["asmodeus's arena is made of it. he drops some when you beat him, it's pretty"], true],
  [/\bsoul of (?:the )?misery\b/, ["asmodeus drops it. a gatling, 8 rockets, a ray, a mind crush, rings of stars and a shield, crouch to switch. poison and wither can't get you while you carry it"], true],
  [/\bsling ?shot\b.*\benchant|\benchant\w*\b.*\bsling ?shot/, ["force, ricochet and shatter, and unbreaking and mending. tap an enchanting table with the slingshot in your hand. monsters drop books of them too"], true],
  [/\bforce (?:i{1,3}|[123]|enchant\w*|books?)\b|^(?:so )?(?:what|how)\b.*\b(?:is|does|about) (?:the )?force\b/, ["it's for slingshots. force 1 makes it do half a heart more, 2 a heart, 3 a heart and a half"], true],
  [/\bricochet/, ["it's for slingshots. the shot bounces off blocks, once for each level, so 4 times with ricochet 4"], true],
  [/\bshatter\b/, ["it's for slingshots. the shot breaks into 5 splinters when it hits something, and each does half the damage"], true],
  [/\b(?:ammo|ammunition|nuggets?|shoots?|bullets?|load)\b.*\bsling ?shot|\bsling ?shot\b.*\b(?:ammo|ammunition|nuggets?|shoots?|bullets?)\b/, ["copper nuggets go far, iron hits harder, gold harder but not far. amethyst shards are the best. resin holds them for 4 seconds. crouch to switch"], true],
  [/\bsling ?shot\b/, ["a stick, a string and a leather, you don't even need a table. hold to draw it, let go to shoot. it takes nuggets, amethyst shards or resin"]],
  [/\b(?:ghost|blue|spicy) peppers?\b|\bpepper (?:plants?|bush\w*)\b/, ["they're blue, on brown plants on the soul sand in soul sand valleys, in the nether. eat one and whoever you hit catches fire, for 30 seconds"]],
  [/\bspicy effect\b|^(?:so )?(?:what|why|how)\b.*\bspicy\b/, ["that's from a ghost pepper. for 30 seconds whoever you hit catches fire. milk stops it"], true],
  [/\bresin\b/, ["keep jumping, every jump gets you out of it half a second sooner. it's only 4 seconds anyway"]],
  [/\bkey ?holes?\b/, ["for osmatron's: osmate bricks in the corners, gold ingots between them, and a tripwire hook in the middle"], true],
  [/\bosmatron(?:'?s)? (?:trials? )?keys?\b/, ["magmatizm drops it, down in the nether. use it on the keyhole of the pillar and osmatron comes. bring good gear"], true],
  [/\bosmatronated\b|\b(?:block|osmatron|pillar) base\b/, ["osmate brick, redstone block, osmate brick on top. redstone block, magma goop, redstone block in the middle. 3 obsidian bricks at the bottom"], true],
  [/\bosmate\b/, ["nether bricks in the corners, redstone between them, an iron ingot in the middle. that makes 4 osmate bricks"], true],
  [/\bobsidian bricks?\b/, ["4 obsidian in a square. that makes 4 obsidian bricks"], true],
  [/\bosmatron(?:'?s)? (?:trials?|pillar|arena)\b|\b(?:summon|spawn|call|wake|start|get to|find) (?:up )?(?:the )?(?:osmatron|brain boss)\b/,
    ["bottom to top: osmatronated block base, osmate brick, keyhole, obsidian brick. then use an osmatron trial key on the keyhole. not near your house, the arena's huge and flattens everything"], true],
  [/\bextract\w*/, ["amethyst shards in the corners, iron ingots on the sides, redstone in the middle. use a gold ore or gilded blackstone on it, and you get a gilded nugget and the plain block"], true],
  [/\bgu?ilded (?:nuggets?|ingots?)\b/, ["put gilded blackstone, nether gold ore or gold ore in a block extractor. each one gives a gilded nugget, and 9 nuggets make a gilded ingot"], true],
  [/\bgu?ilded (?:upgrade|smithing|template)\w*/, ["in the chests of the piglin ships, the captain's most of all, and the treasure chests of bastions. it's rare. 7 diamonds and a gilded blackstone make a copy of one"], true],
  [/\bgu?ilded\b(?! blackstone)/, ["a piece of netherite gear, a gilded ingot and a gilded upgrade template at a smithing table. the sword does 10, sets mobs on fire, and hits titans 25 times as hard"], true],
  [/\bsoul (?:lava )?totem\b|\b(?:summon|spawn|call|wake) (?:up )?(?:the |a )?(?:soul|blue) (?:magmatizm|\w+ boss|boss)\b/, ["a lava totem and a bucket of soul lava make a soul lava totem. throw it in a big lake of soul lava in the nether, or in a lava ocean, and get back"], true],
  [/\bsoul of (?:the )?soul (?:fire|flames?)\b/, ["soul magmatizm drops it. bullets, a beam, geysers, a wheel of shards, soul rain and a gaze, crouch to switch. and fire, lava and soul fire don't hurt you while you've got it on your hotbar"], true],
  [/\bsoul magma\b(?! boss)/, ["it burns your feet twice as hard as magma, crouch on it and it doesn't. it's around soul lava and in the soul sand valley. or put a magma block and soul sand together"], true],
  [/\bsoul of (?:the )?blight\b/, ["osmatron drops it. minigun, homing rockets, a green beam and a mind crush, crouch to switch. and poison and wither can't get you while it's on your hotbar"], true],
  [/^(?:so )?(?:what|whats|what's)\b.*\b(?:nether(?:ite)?|reinforced) (?:reinforced )?(?:enchant\w*|table)/, ["it's an enchanting table for soul aspect, electrical, the elite protections, lava walker and agile. takes levels and lapis. ask me how to make one"], true],
  [/\b(?:nether(?:ite)?|reinforced) (?:reinforced )?(?:enchant\w*|table)/, ["netherite ingot, blaze rod, netherite ingot on top. crying obsidian, enchanting table, crying obsidian in the middle. 3 crying obsidian at the bottom"], true],
  [/soul aspect/, ["like fire aspect but with soul fire, burns twice as hard. for swords, axes, maces, tridents and spears. from a nether reinforced enchantment table, or a book"], true],
  [/\belectric(?:al|ity)?\b|\bstun (?:mobs?|monsters?|enem\w+|them|people|players?|things|some\w+)\b/, ["electrical: 3 in 10 hits jump to 4 more enemies and stun them all for 3 seconds. electrical 2 is nearly half your hits, 7 more and 5 seconds. bows can have it"], true],
  [/\belite (?:\w+ )?(?:prot\w*|armou?r|enchant\w*)/, ["like the normal protections but stronger, and it counts on top of them. one kind on each piece. from a nether reinforced enchantment table, or a book"], true],
  [/lava ?walk\w*|walk(?:ing)? (?:on|over) (?:the )?lava/, ["boots with lava walker. lava turns to obsidian when you walk on it, and soul lava to crying obsidian. crouch if you don't want that"], true],
  [/\bagile\b/, ["it makes your boots faster. agile 3 is like a speed 3 potion that never runs out, and you swim faster too"], true],
  [/best enchant/, ["sharpness 5 on a sword. or electrical 2 if there's a lot of them. and elite protection 4 on your armor"]],
  [/(?:new|what|which|special|custom|nether) enchant\w*/, ["soul aspect, electrical, the elite protections, lava walker and agile. you need a nether reinforced enchantment table for those, or you find them as books"]],
  [/\benchant (?:my|an?|this|the|things?|stuff|gear|armou?r|tools?|weapons?)\b/, ["an enchanting table, lapis and levels. bookshelves around it make it better, 15 is the most. or hold an enchanted book and tap an anvil"]],
  [/enchant\w* books?|\bbooks? (?:on|onto|with|and|to) (?:my|an?|the)\b/, ["the new ones are in the chests of the towers, the piglin ships and shroom fortresses, and some nether mobs drop them. hold one and tap an anvil to put it on something"]],
];
/** Things people ask that have one answer. @type {Array<[RegExp, string[]]>} */
export const FACTS = [
  [/best (?:armou?r|gear)|strongest armou?r/, ["gilded netherite. a gilded upgrade template's hard to find though, so netherite, then diamond. neither of the netherites burns in lava"]],
  [/best (?:sword|weapon)|strongest (?:sword|weapon)/, ["a netherite sword with sharpness 5, or an obsidian one, that does 15. for titans get a gilded one, it hits them 25 times as hard. or dark fists"]],
  [/best (?:food|thing to eat)/, ["golden carrots, or steak. steak's easier to get"]],
  [/(?:tame|get) (?:a |my |some )?(?:wolf|wolves|dog)/, ["give a wolf bones till you see hearts"]],
  [/tame (?:a |my )?cat|get (?:a )?cat/, ["sneak up on it with raw cod or salmon"]],
  [/tame (?:a |the )?horse|ride (?:a |the )?horse/, ["just get on it a few times till it stops throwing you off. then you need a saddle"]],
  [/breed|baby/, ["feed two of them what they like. wheat for cows and sheep, seeds for chickens, carrots for pigs"]],
  [/how (?:do|can) (?:i|you|we) fly|elytra/, ["you need an elytra from an end ship. or creative mode lol"]],
  [/favou?rite (?:block|thing|item|mob|color|food|game)/, ["obsidian. nothing breaks it", "diamond ore, obviously", "steak", "minecraft, duh"]],
  [/like minecraft|like this (?:game|world|server)/, ["yeah! I basically live here", "love it", "best game"]],
  [/how old are you/, ["old enough to have a house", "about 40 minecraft days", "not telling :P"]],
  [/can you fly/, ["not without an elytra"]],
  [/can you (?:teleport|tp)/, ["nope, I walk like everyone else"]],
  [/can you (?:swim|climb|jump|fight|mine|build|cook|craft)/, ["yeah of course", "sure can", "I'm pretty good at it actually"]],
  [/weather|raining|rain|sunny/, ["no idea, look up lol", "I like it sunny. fewer zombies"]],
  [/dread tower/, ["it's in snowy places. /locate structure zt:dread_tower finds it. ten floors, the necromancer's on the 5th and the lich on top"]],
  [/dungeon tower/, ["/locate structure zt:dungeon_tower finds one. five floors, a necromancer at the top. bring a shield"]],
  [/glowshroom/, ["glowing mushroom caverns way down, around y -36, in new chunks. crabulon lives there, so bring good gear"]],
  [/\bnukes?\b|missile|\bsilo/, ["you need a silo to launch one. and be very, very far away. like 4000 blocks"]],
  [/radiation|hazmat/, ["a hazmat suit keeps out most of it. and don't stay near where a nuke went off"]],
  [/growth serum/, ["8 glass around a bottle of dragon's breath. throw it at a mob and it grows into a titan, so not near your house"]],
  [/dark fists?/, ["obsidian in the corners, eyes of ender top and bottom, crying obsidian on the sides and a netherite ingot in the middle. best thing against titans"]],
  [/compact obsidian|obsidian (?:armou?r|sword|pickaxe|axe|shovel|hoe|tools?|gear|helmet|chestplate|leggings|boots)/, ["9 obsidian make a compact obsidian, then it's like any other gear, just with compact obsidian"]],
  [/glowite/, ["glowite ore is at y -30 and below, you need a diamond pickaxe. 4 particles and 4 diamonds make a raw ingot, and that goes in a BLAST furnace. a normal one blows up"]],
  [/lava totem|(?:summon|spawn|call|wake) (?:up )?(?:the |a )?(?:magmatizm|magma boss|lava boss)/, ["1 lava serpent head, 5 netherite ingots and 3 blackstone patches make a lava totem. throw it in a lava ocean in the nether, then stand back"]],
  [/soul of fire/, ["magmatizm drops it. hold it and you shoot purple lasers, crouch to switch to the big beam. and fire and lava don't hurt you while you've got it on your hotbar"]],
  [/soul lava/, ["it's blue lava, in the nether. hotter than the normal kind, a fire resistance potion only keeps half of it out. you can bucket it"]],
  [/gu?ilded blackstone/, ["it's in the bastions, down in the nether. piglins hate it when you break it though"]],
  [/(?:piglin|obsidian|pirate) (?:ship|boat)/, ["/locate structure zt:piglin_ship finds one, out on the lava oceans. 10 to 15 piglins and a brute or two, and chests inside. wear gold"]],
  [/magma goop|blackstone patch|serpent head/, ["lava serpents drop those. the head's rare, like 1 in 10, looting helps. the blue ones in soul lava drop more"]],
  [/crab totem|summon crabulon/, ["2 shroomy crab claws and 4 shroom patches make a crab totem. use it on the altar in the shroom fortress"]],
  [/gum ?gum|devil fruit/, ["it drops from leaves, like 1 in 100000. eat it and you turn to rubber, but then you can't swim"]],
  [/player api/, ["a book in the middle, glass pane on top, redstone left, right and under it"]],
  [/(?:where|what).*(?:from|live)/, ["I live here", "from spawn, like everybody"]],
  [/how (?:do|to) (?:i |you )?play/, ["wood, stone, iron, diamonds, nether, dragon. and don't dig straight down"]],
];

// ---------------------------------------------------------------- speaking
/** How talkative Players are: 0 only answers, 1 sometimes, 2 often. @param {any} bot */
export function talky(bot) {
  return bot.world?.chat ?? 1;
}
/**
 * Say something (after the time it takes to type it). reply: an answer (said even when quiet, and
 * quickly: small talk it was about to make can wait for another time).
 * @param {any} bot @param {string} text @param {{reply?: boolean, delay?: number}} [o]
 */
export function say(bot, text, o = {}) {
  if (!text) return;
  if (!o.reply && talky(bot) === 0) return;
  const now = system.currentTick;
  if (o.reply) bot.chatQueue = bot.chatQueue.filter((x) => !x.small);
  const last = bot.chatQueue.length ? bot.chatQueue[bot.chatQueue.length - 1].at : now;
  const typing = o.delay ?? (o.reply ? Math.min(60, 10 + text.length) : Math.min(100, 12 + text.length * 2));
  bot.chatQueue.push({ text: text.slice(0, 200), at: Math.max(now, last) + typing, small: !o.reply });
  if (bot.chatQueue.length > 6) bot.chatQueue.shift();
}
/** Maybe say a line about something (less often for quieter Players). @param {any} bot @param {string} key @param {any} [vars] @param {number} [chance] */
export function maybe(bot, key, vars, chance = 0.6) {
  const k = talky(bot);
  const p = chance * (k === 2 ? 1.3 : k === 1 ? 0.8 : 0) * (0.5 + bot.persona.chatty);
  if (Math.random() < p) say(bot, line(bot, key, vars));
}
/** Into the chat with it. @param {any} bot @param {string} text */
export function send(bot, text) {
  try {
    world.sendMessage(`<${bot.name}> ${text}`);
  } catch {
    return;
  }
  bot.lastChat = system.currentTick;
  remember(bot, bot.name, text);
}
/** Keep the last few lines of conversation (for the AI, and to answer sensibly). @param {any} bot @param {string} who @param {string} text */
export function remember(bot, who, text) {
  bot.history ??= [];
  bot.history.push({ who, text: text.slice(0, 200) });
  if (bot.history.length > 12) bot.history.shift();
}
