// What there is to know about Smart Villagers before one of them has so much as opened its eyes: the
// jobs and where they're done, what houses are made of where they live, what they're called, and what
// they call things. They don't know this is a game, and none of its words are theirs: a creeper's "a
// hisser" to them, and the Overworld's just the world.
import * as D from "./bot_data.js";

/** The game's own villager (there's no other): Smart or not, it's the same one. */
export const TYPE = "minecraft:villager_v2";
export const GOLEM = "minecraft:iron_golem";
export const BOARD = "zt:recruiting_board";

// (both in the order of tools/gen_villager_art.py's lists)
export const ACTS = ["none", "hold", "table", "hammer", "sweep", "carry", "fish", "aim", "eat", "think", "wave", "cheer", "cry", "point", "talk", "cower", "dig", "read", "pray", "mine"];
export const POSES = ["stand", "crouch", "sleep", "sit", "ride"];
export const MOODS = ["calm", "happy", "sad", "afraid", "angry"];

const mc = (names) => names.split(" ").map((n) => (n.includes(":") ? n : "minecraft:" + n));

/**
 * The jobs, by the number the game gives them (minecraft:variant); the last three are ours.
 * site: the table its job's done at; tool: what it has in its hand at work; act: what it's seen doing at its table;
 * sound: what that sounds like.
 * @typedef {{id: string, name: string, site: string[], tool?: string, act: string, sound?: string, event: string, smith?: boolean, own?: boolean}} Job
 * @type {Job[]}
 */
export const JOBS = [
  { id: "none", name: "villager", site: [], act: "none", event: "minecraft:become_unskilled" },
  { id: "farmer", name: "farmer", site: mc("composter"), tool: "minecraft:iron_hoe", act: "table", sound: "mob.villager.work_farmer", event: "minecraft:become_farmer" },
  { id: "fisherman", name: "fisher", site: mc("barrel"), tool: "minecraft:fishing_rod", act: "table", sound: "mob.villager.work_fisherman", event: "minecraft:become_fisherman" },
  { id: "shepherd", name: "shepherd", site: mc("loom"), tool: "minecraft:shears", act: "table", sound: "mob.villager.work_shepherd", event: "minecraft:become_sheperd" },
  { id: "fletcher", name: "fletcher", site: mc("fletching_table"), tool: "minecraft:flint", act: "table", sound: "mob.villager.work_fletcher", event: "minecraft:become_fletcher" },
  { id: "librarian", name: "librarian", site: mc("lectern"), tool: "minecraft:writable_book", act: "read", sound: "mob.villager.work_librarian", event: "minecraft:become_librarian" },
  { id: "cartographer", name: "mapmaker", site: mc("cartography_table"), tool: "minecraft:filled_map", act: "table", sound: "mob.villager.work_cartographer", event: "minecraft:become_cartographer" },
  { id: "cleric", name: "cleric", site: mc("brewing_stand"), tool: "minecraft:glass_bottle", act: "table", sound: "mob.villager.work_cleric", event: "minecraft:become_cleric" },
  { id: "armorer", name: "armorer", site: mc("blast_furnace lit_blast_furnace"), tool: "minecraft:iron_ingot", act: "hammer", sound: "mob.villager.work_armorer", event: "minecraft:become_armorer", smith: true },
  { id: "weaponsmith", name: "weaponsmith", site: mc("grindstone"), tool: "minecraft:iron_sword", act: "hammer", sound: "mob.villager.work_weaponsmith", event: "minecraft:become_weaponsmith", smith: true },
  { id: "toolsmith", name: "toolsmith", site: mc("smithing_table"), tool: "minecraft:iron_ingot", act: "hammer", sound: "mob.villager.work_toolsmith", event: "minecraft:become_toolsmith", smith: true },
  { id: "butcher", name: "butcher", site: mc("smoker lit_smoker"), tool: "minecraft:iron_axe", act: "table", sound: "mob.villager.work_butcher", event: "minecraft:become_butcher" },
  { id: "leatherworker", name: "leatherworker", site: mc("cauldron"), tool: "minecraft:leather", act: "table", sound: "mob.villager.work_leatherworker", event: "minecraft:become_leatherworker" },
  { id: "mason", name: "mason", site: mc("stonecutter_block"), tool: "minecraft:iron_pickaxe", act: "hammer", sound: "mob.villager.work_mason", event: "minecraft:become_mason" },
  { id: "nitwit", name: "nitwit", site: [], tool: "minecraft:iron_shovel", act: "none", event: "zt:become_nitwit" },
  { id: "builder", name: "builder", site: mc("crafting_table"), tool: "minecraft:iron_axe", act: "hammer", sound: "block.scaffolding.place", event: "zt:become_builder", own: true },
  { id: "guard", name: "guard", site: [BOARD], tool: "minecraft:iron_sword", act: "none", event: "zt:become_guard", own: true },
  { id: "miner", name: "miner", site: [], tool: "minecraft:iron_pickaxe", act: "none", event: "zt:become_miner", own: true },
];
/** The number of a job by its name. @type {Record<string, number>} */
export const JOB = Object.fromEntries(JOBS.map((j, n) => [j.id, n]));
/** The block a job's done at -> the job. @type {Map<string, number>} */
export const SITE_OF = new Map(JOBS.flatMap((j, n) => j.site.map((id) => /** @type {[string, number]} */ ([id, n]))));
export const SITES = [...SITE_OF.keys()];
/** What a miner's job is done from: a cart nobody's in. */
export const CART = "minecraft:minecart";
/** @param {number} n */
export const jobName = (n) => JOBS[n]?.name ?? "villager";
/** "a butcher", "an armorer" @param {string} s */
export const aOr = (s) => (/^[aeiou]/i.test(s) ? "an " : "a ") + s;

/** How many of each a village wants, for so many people. @param {number} people @returns {Record<number, number>} */
export function wanted(people) {
  return { [JOB.builder]: people >= 14 ? 3 : people >= 6 ? 2 : 1, [JOB.miner]: people >= 10 ? 2 : 1, [JOB.guard]: 7 };
}

// =============================================================================
// what they build with, where they live (minecraft:mark_variant)
// =============================================================================
/**
 * @typedef {{base: string, floor: string, wall: string, post: string, stairs: string, slab: string, fence: string, gate: string, door: string,
 *   roof: string, top: string, rampart: string, cap: string, rampartPost: string, bed: string, ground: string, path: string}} Palette
 * base: what the walls stand on; post: the corners (lies or stands by its axis); roof/top: stairs and the slab along the ridge;
 * rampart, cap and rampartPost: the village's wall; ground: what the land's topped with; path: what's trodden into it
 */
/** @param {string} w the wood @param {Record<string, string>} [o] */
function wooden(w, o = {}) {
  const p = w === "oak" ? "" : w + "_";
  return /** @type {Palette} */ (Object.fromEntries(Object.entries({
    base: "cobblestone", floor: w + "_planks", wall: w + "_planks", post: w + "_log", stairs: w + "_stairs", slab: w + "_slab", fence: w + "_fence",
    gate: p + "fence_gate", door: p ? p + "door" : "wooden_door", roof: w + "_stairs", top: w + "_slab", rampart: "cobblestone", cap: "cobblestone_wall",
    rampartPost: w + "_log", bed: "bed", ground: "grass_block", path: "grass_path", ...o,
  }).map(([k, v]) => [k, D.mc(v)])));
}
/** @type {Palette[]} plains, desert, jungle, savanna, snow, swamp, taiga */
export const PALETTES = [
  wooden("oak", { roof: "stone_stairs", top: "cobblestone_slab" }),
  wooden("jungle", { base: "sandstone", floor: "smooth_sandstone", wall: "sandstone", post: "cut_sandstone", roof: "sandstone_stairs", top: "sandstone_slab", rampart: "sandstone",
    cap: "sandstone_wall", rampartPost: "chiseled_sandstone", ground: "sand", path: "smooth_sandstone" }),
  wooden("jungle", { base: "mossy_cobblestone", rampart: "mossy_cobblestone", cap: "mossy_cobblestone_wall" }),
  wooden("acacia", { wall: "orange_terracotta", base: "acacia_log" }),
  wooden("spruce", { wall: "stripped_spruce_log", rampart: "stone_bricks", cap: "stone_brick_wall" }),
  wooden("dark_oak", { base: "mud_bricks", rampart: "mud_bricks", cap: "mud_brick_wall" }),
  wooden("spruce", { base: "mossy_cobblestone" }),
];
/** The wood each of these lands has, and what's planted there again. */
export const SAPLINGS = ["oak_sapling", "jungle_sapling", "jungle_sapling", "acacia_sapling", "spruce_sapling", "dark_oak_sapling", "spruce_sapling"].map(D.mc);

// =============================================================================
// the world about them
// =============================================================================
/** Ground that grows or lies there by itself: what may be built on, levelled or dug. @param {string} id */
export function ground(id) {
  return /^minecraft:(grass_block|dirt|coarse_dirt|podzol|mycelium|dirt_with_roots|mud|sand|red_sand|gravel|clay|snow|stone|granite|diorite|andesite|sandstone|red_sandstone|moss_block|terracotta|.*_terracotta)$/.test(id);
}
/** What grows on a lawn and is mown (flowers aren't). */
export const WEEDS = new Set(mc("short_grass tall_grass fern large_fern tallgrass bush deadbush short_dry_grass tall_dry_grass"));
/** What lies or grows on the ground and is in nobody's way: gone without a thought where a house is to stand. @param {string} id */
export const litter = (id) => {
  const i = D.blockInfo(id);
  return i.kind === "pass" && !!i.natural;
};
export const CROPS = { "minecraft:wheat": 7, "minecraft:carrots": 7, "minecraft:potatoes": 7, "minecraft:beetroot": 7 };
/** What each of them gives: [what's eaten or stored, how much food that is]. */
export const HARVEST = { "minecraft:wheat": ["minecraft:wheat", 1], "minecraft:carrots": ["minecraft:carrot", 2], "minecraft:potatoes": ["minecraft:potato", 2], "minecraft:beetroot": ["minecraft:beetroot", 2] };
/** Ores, and how much a miner wants each: iron and emeralds are what it goes down for. */
export const ORES = new Map(/** @type {Array<[string, number]>} */ ([
  ...mc("emerald_ore deepslate_emerald_ore").map((id) => [id, 10]), ...mc("iron_ore deepslate_iron_ore raw_iron_block").map((id) => [id, 8]),
  ...mc("diamond_ore deepslate_diamond_ore").map((id) => [id, 6]), ...mc("gold_ore deepslate_gold_ore").map((id) => [id, 4]), ...mc("lapis_ore deepslate_lapis_ore").map((id) => [id, 3]),
  ...mc("redstone_ore lit_redstone_ore deepslate_redstone_ore lit_deepslate_redstone_ore copper_ore deepslate_copper_ore coal_ore deepslate_coal_ore").map((id) => [id, 2]),
]));
/** What an ore's called, and what comes of it. @param {string} id @returns {{name: string, item: string, n: number}} */
export function oreOf(id) {
  const k = /(emerald|iron|diamond|gold|lapis|redstone|copper|coal)/.exec(id)?.[1] ?? "iron";
  const item = { emerald: "emerald", iron: "raw_iron", diamond: "diamond", gold: "raw_gold", lapis: "lapis_lazuli", redstone: "redstone", copper: "raw_copper", coal: "coal" }[k];
  return { name: k === "redstone" ? "red dust" : k === "lapis" ? "blue stone" : k, item: D.mc(/** @type {string} */ (item)), n: { lapis: 6, redstone: 4, copper: 3 }[k] ?? 1 };
}
/** Animals a butcher's after, and what of them ends up in the smokehouse. */
export const MEAT = { "minecraft:cow": ["beef", "a cow"], "minecraft:pig": ["pork", "a pig"], "minecraft:sheep": ["mutton", "a sheep"], "minecraft:chicken": ["fowl", "a hen"], "minecraft:rabbit": ["hare", "a hare"] };
/** Those that live in the village's pens. */
export const PENNED = new Set(mc("cow pig sheep chicken"));

// =============================================================================
// what they call things
// =============================================================================
/** @type {Record<string, [string, string]>} one of them, and many */
const FOLK = {
  zombie: ["one of the walking dead", "the walking dead"], husk: ["a dried-up walking dead", "the walking dead"], drowned: ["one of the drowned", "the drowned"],
  zombie_villager: ["one of our own, taken by the rot", "the rotten ones"], zombie_villager_v2: ["one of our own, taken by the rot", "the rotten ones"],
  skeleton: ["a rattlebones", "rattlebones"], stray: ["a frozen rattlebones", "rattlebones"], bogged: ["a mossy rattlebones", "rattlebones"], parched: ["a rattlebones", "rattlebones"],
  creeper: ["a hisser", "hissers"], spider: ["a crawler", "crawlers"], cave_spider: ["a little blue crawler", "crawlers"], enderman: ["a tall shadow", "tall shadows"],
  witch: ["a swamp witch", "witches"], slime: ["a jelly", "jellies"], phantom: ["a night-wing", "night-wings"], silverfish: ["a stone mite", "stone mites"],
  pillager: ["a raider", "raiders"], vindicator: ["a raider with an axe", "raiders"], evocation_illager: ["a raider's wizard", "raiders"], evoker: ["a raider's wizard", "raiders"],
  ravager: ["the raiders' great horned beast", "great horned beasts"], vex: ["a little winged horror", "winged horrors"], warden: ["the thing that lives in the deep dark", "deep things"],
  wither: ["a three-headed curse", "curses"], creaking: ["a walking tree", "walking trees"], breeze: ["a whirling thing", "whirling things"],
  iron_golem: ["the iron guardian", "the iron guardians"], wolf: ["a wolf", "wolves"], cat: ["a cat", "cats"], cow: ["a cow", "cows"], pig: ["a pig", "pigs"], sheep: ["a sheep", "sheep"],
  chicken: ["a hen", "hens"], rabbit: ["a hare", "hares"], horse: ["a horse", "horses"], wandering_trader: ["the trader with the llamas", "traders"], fox: ["a fox", "foxes"], bee: ["a bee", "bees"],
  player: ["a stranger", "strangers"], "zt:player": ["a traveller", "travellers"],
  "zt:zombie_titan": ["a dead giant as tall as the hills", "giants"], "zt:skeleton_titan": ["a giant of bones", "giants"], "zt:creeper_titan": ["a hisser as big as a hill", "giants"],
  "zt:spider_titan": ["a crawler as big as a hill", "giants"], "zt:ultima_iron_golem": ["an iron giant", "giants"], "zt:necromancer_titan": ["the giant who wakes the dead", "giants"],
  "zt:osmatron": ["a horror on six black legs", "giants"], "zt:asmodeus": ["the demon himself", "demons"], "zt:crabulon": ["a crab as big as the mill", "great crabs"],
  "zt:necromancer": ["the one who wakes the dead", "wizards"], "zt:dread_lich": ["the floating dead king", "dead kings"], "zt:radiation_zombie": ["a glowing walking dead", "the glowing dead"],
  "zt:radioactive_creeper": ["a glowing hisser", "glowing hissers"], "zt:radioactive_skeleton": ["a glowing rattlebones", "glowing rattlebones"],
};
/** What they call something they see. @param {string} id @param {boolean} [many] */
export function folk(id, many = false) {
  const names = FOLK[D.bare(id)];
  if (names) return names[many ? 1 : 0];
  if (/titan|lich|demon/.test(id)) return many ? "giants" : "some giant thing";
  if (/skeleton/.test(id)) return many ? "rattlebones" : "a rattlebones";
  if (/zombie|knight/.test(id)) return many ? "the walking dead" : "one of the walking dead";
  if (/creeper/.test(id)) return many ? "hissers" : "a hisser";
  if (/spider/.test(id)) return many ? "crawlers" : "a crawler";
  const plain = D.bare(id).replace(/^zt:/, "").replace(/_v2$/, "").replace(/_/g, " ");
  return many ? plain + "s" : aOr(plain);
}
/** What they call something you hold or give them. @param {string} id */
export function thing(id) {
  const n = D.bare(id).replace(/^zt:/, "").replace(/^(cooked|raw)_/, "").replace(/_block$/, "").replace(/_/g, " ");
  return n.replace(/^wooden door$/, "door").replace(/^emerald$/, "green stone").replace(/ ingot$/, "");
}
/** Is that good to eat? @param {string} id */
export const food = (id) => id in D.FOOD || D.bare(id) in D.FOOD;

/** Names, as they give them to their children. */
export const NAMES = ("Alder Anwen Arlo Ash Aster Barley Bram Bray Briar Brindle Burr Cedany Clove Cobb Coll Corin Dabney Dale Dunny Ebba Edda Ellis Elm Ember Emmer Esker Fane Farrow Fenn Fern Finch Flax " +
  "Flint Frey Garnet Gale Gorse Greer Hale Harrow Haven Hazel Heath Hob Hollis Idony Ivo Jory Juniper Keld Kestrel Lark Larkin Linden Loam Lorn Lowen Mallow Maple Marlow Merrin Moss Nettle Newt Oakley Oat " +
  "Odell Orrin Osk Pell Perrin Petal Pike Pip Quill Reed Ren Rook Rowan Rue Rush Sable Sage Sedge Sorrel Sparrow Starling Tamsin Tansy Tarn Teasel Thatch Thistle Thorn Tully Umber Vale Wick Willow Wren Yarrow Yew").split(" ");
/** A village's name is of two halves, by where it lies. */
const HALVES = [
  ["Ash Mill Thorn Green Long Fair Bell Elder Apple Clover", "ford brook wick field stead ham ton bury"], ["Sun Dune Amber Dry Palm Gold Ember", "well hold mar gate rest stone"],
  ["Vine Fern Green Rain Deep", "hollow shade root water"], ["Dust Gold Red High Lion", "ridge plain stead brush ton"], ["Frost White Winter Pale Snow Ice", "hollow mere hearth gate fell"],
  ["Mire Reed Moss Black Fog", "water fen hollow bank"], ["Pine Wolf Dark Grey Bramble Moss", "ridge wood hollow crag den"],
].map((h) => h.map((s) => s.split(" ")));
/** @param {number} biome @param {(n: number) => number} pick */
export function villageName(biome, pick) {
  const [a, b] = HALVES[biome] ?? HALVES[0];
  return a[pick(a.length)] + b[pick(b.length)];
}
/** Little ways they have, one each: [what it is, what they say of it]. */
export const QUIRKS = /** @type {Array<[string, string]>} */ ([
  ["hums", "I hum when I work. I don't even notice"], ["counts", "I count things. Steps, mostly. Don't ask me why"], ["rain", "I love the rain. Everybody runs inside, and I've the whole village to myself"],
  ["stones", "I keep pretty stones. I've a whole shelf of them"], ["dark", "I don't care for the dark. Never have"], ["cats", "The cats understand me. Better than some people"],
  ["stars", "On clear nights I like to look at the stars"], ["early", "I'm always the first one up. You should hear the birds"], ["late", "I'm no good in the morning. Talk to me after noon"],
  ["tales", "My grandmother told the best tales. I remember every one"], ["flowers", "I put a flower on my table every day. Makes the work go quicker"], ["bell", "I like the sound of our bell. It sounds like home"],
  ["water", "I could listen to running water all day"], ["clouds", "That one looks like a sheep. I mean the cloud"], ["bread", "I can smell fresh bread from the other end of the village"],
  ["left", "I always go round the well on the left. It's bad luck otherwise"],
]);
