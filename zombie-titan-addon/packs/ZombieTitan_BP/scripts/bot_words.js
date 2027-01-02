// Understanding what people say to a Player. People type as people do ("pls get me 10 iron",
// "gimme some wood", "kill that creeper!!", "wheres ur house"), so what they said is first put
// into plain words (short forms and common misspellings written out, names and politeness
// taken off), then read for what it asks: an act, and what it's about (items and how many, a
// mob, a place, coordinates). What a Player does about it is in bot_jobs.js.
import * as D from "./bot_data.js";
import { HUNT, SOURCES } from "./bot_gather.js";

const m = D.mc;
/**
 * @typedef {{item?: string, kind?: string, mat?: string, n?: number, one?: boolean, all?: boolean, half?: boolean, lots?: boolean, name: string}} Thing
 *   item: an id or a group ("log", "food"); kind: gear with no material said ("sword", "armor")
 * @typedef {{act: string, things?: Thing[], unknown?: string, mobs?: string[], mob?: string, who?: string, place?: string,
 *   pos?: {x: number, y?: number, z: number}, what?: string, mine?: boolean, self?: boolean, all?: boolean, ask?: boolean, raw?: string,
 *   n?: number, set?: boolean, more?: boolean, last?: boolean, hungry?: boolean, instead?: boolean, from?: string}} Intent
 *   (n: "10 more", and with set "make it 10"; more: of what it's getting them already; last: of what it
 *   was asked for before; instead: in place of what it's on; from: "chest")
 */

// ---------------------------------------------------------------- how people type
/** @type {Record<string, string>} */
const WRITTEN = {};
/** @param {string} plain @param {string} ways */
const says = (plain, ways) => {
  for (const w of ways.split(" ")) WRITTEN[w] = plain;
};
says("please", "pls plz plez pleas plss plzz plase pleaze pleasee");
says("give me", "gimme gimmie gime gimmi gmme");
says("give", "gib giv gve giev");
says("dying", "dyin");
says("let me", "lemme");
says("want to", "wanna");
says("going to", "gonna");
says("got to", "gotta");
says("you", "u ya yu uu");
says("your", "ur yer");
says("are", "r");
says("why", "y");
says("i am", "im i'm");
says("i will", "ill i'll");
says("i have", "ive i've");
says("you are", "youre you're");
says("do not", "dont don't dnt dun");
says("can not", "cant can't cannot");
says("will not", "wont won't");
says("is not", "isnt isn't aint ain't");
says("did not", "didnt didn't");
says("what is", "whats what's wats wuts");
says("where is", "wheres where's");
says("how is", "hows how's");
says("who is", "whos who's");
says("it is", "its it's");
says("that is", "thats that's");
says("there is", "theres there's");
says("let us", "lets let's");
says("what", "wat wut wht");
says("where", "were whare");
says("thanks", "thx ty tysm tyy thanx thnx thank tks thankyou");
says("ok", "k kk okay okey oki okie kay");
says("yes", "ye yh yea yeah yep yup ya yess yesss yus yeh aye affirmative");
says("no", "nah nope naw noo nooo");
says("what are you doing", "wyd wydd wud wya");
says("how are you", "hru");
says("bye", "cya byebye cyaa goodbye gtg g2g bai baii");
says("hi", "hey hello yo sup hiya howdy hii hiii heyy heyyy hai helo henlo heya greetings ello ey ayo oi");
says("sorry", "sry srry soz sori");
says("because", "cuz bc cus coz");
says("with", "w wit");
says("something", "smth sth somthing");
says("everything", "evrything everythin");
says("follow", "fallow folow follw foloow folo flow folllow follo");
says("come", "cum comr coem");
says("stay", "sty stey");
says("wait", "wate wiat w8 wai");
says("here", "hear hre heer");
says("house", "hous huose hause");
says("diamond", "dimond daimond diamon dimand dimind diamod diomond daimon dia dias diamonds dimonds daimonds diamons");
says("obsidian", "obsidan obsidion obisidan obsidean obsedian obi obby");
says("armor", "armour armer amor armr armors");
says("pickaxe", "pick pic pickax picaxe pikaxe pickaxes picks pickace");
says("sword", "swrod sord swords sworde swor");
says("cobblestone", "cobble cobbelstone cobblestones");
says("creeper", "creper creeprs creapers creaper");
says("skeleton", "skelly skelton skeletin skellies skele skeli skelatons skelaton");
says("zombie", "zombi zomby zombee zombys");
says("weapon", "wepon weopon wepons weapin");
says("titan", "tital tytan titen");
says("magmatizm", "magmatism magmatizim magmatizum magmatisim magmatsm magmatzm magmatizam");
says("gilded", "guilded gildid gildded gilden gildet guilted");
says("extractor", "extracter extracto extracktor exctractor extactor");
says("osmatron", "osmotron osmatrom osmotrom osmatrn osmatren osmaton osmatorn osmatran ozmatron");
says("blight", "blite blyte bligth blihgt");
says("asmodeus", "asmodeous asmodius asmodus asmodues asmodeos asmodaeus asmodeuse asmodeu asmodeaus asmedeus asmadeus asmodes azmodeus osmodeus");
says("misery", "mysery misary missery miserey");
says("astaroth", "asteroth astaroh astorath astarot");
says("grell", "grel"), says("trite", "tryte");
says("slingshot", "slingshoot slinghot slingsot slingshit slingshott slinshot sligshot slingshots");
says("pepper", "peper peppr papper pepers pepperz");
says("ricochet", "richochet ricochete ricoshet richocet ricochette ricoche");
says("serpent", "serpant serpint serpents sepent");
says("nether", "neter nethr neather neither");
says("village", "vilage villige villige villege");
says("protect", "protec protekt");
says("guard", "gard gaurd gurad");
says("torch", "tourch toarch");
says("chest", "ches chset");
says("food", "foods fod foood");
says("iron", "irons irn iorn");
says("wood", "wod wood's woods woood");
says("stone", "ston stones");
says("furnace", "furnance furnes furnice");
says("half", "haf hlf");
says("stop", "stp stahp stopp stahhp");
says("nevermind", "nvm nvmd nvmind nevermid nevermined");
says("actually", "actualy acctually actully acually");
says("attack", "atack attak atk attac");
says("build", "bild biuld buld bulid");
says("find", "fnd");
says("get", "git gt");
says("bring", "brng");
says("some", "sum som");
says("him", "em");
says("until", "til till");
says("that will", "thatll that'll");
says("it will", "itll it'll");
says("coordinates", "coords cords coord");

/** Words that carry nothing by themselves at the start or end of a request. */
const START = new RegExp("^(?:(?:hi|ok|so|um+|uh+|well|now|then|and|but|also|oh|hmm+|bro|bruh|dude|man|buddy|friend|bestie|mate|please|just|quick|quickly|maybe|guys|everyone|" +
  "alright|right|listen|real quick|(?:i think )?(?:we|you) (?:should|have to|need to|must|got to)(?: go and| go)?|" +
  "(?:can|could|will|would) you(?: guys| all)?(?: please| just| possibly| maybe| kindly| quickly)*|do you (?:want to|mind)|you can|i (?:want|need|would like) you to|" +
  "why do not you|how about you|go and|go ahead and|try to|try and|start to|i said|i think you should|if you can) )+");
const END = / (?:please|bro|bruh|dude|man|buddy|mate|now|right now|ok|thanks|quick|quickly|fast|asap|real quick|for me please|if you can|if you want|for a (?:bit|while|sec|second|minute)|lol|xd|haha|again|real fast|already|then|too)+$/;

/** @param {string} t */
function plain(t) {
  let s = t;
  try {
    s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  } catch {
    /* as it is */
  }
  s = s.toLowerCase().replace(/[\u2018\u2019`\u00b4]/g, "'").replace(/minecraft:/g, "").replace(/_/g, " ");
  s = s.replace(/pick axe/g, "pickaxe").replace(/1 ?v ?1/g, "duel").replace(/\bnever mind\b/g, "nevermind").replace(/crafting bench/g, "crafting table");
  // (a sum of stacks, coordinates with commas: keep the numbers apart)
  s = s.replace(/[^a-z0-9'?,\-~&+. ]+/g, " ").replace(/\.(?!\d)/g, " ").replace(/([a-z])[-~]+(?=[a-z])/g, "$1 ").replace(/([,?&+])/g, " $1 ");
  // "sooooo", "pleeease", "nooo": three of a letter or more are one (or two)
  s = s.replace(/([a-z])\1{2,}/g, "$1$1");
  return s.split(/\s+/).filter(Boolean).map((w) => WRITTEN[w] ?? WRITTEN[w.replace(/([a-z])\1/g, "$1")] ?? w).join(" ");
}
/** Take the Player's own name off (all of it, or how friends would shorten it). @param {string} t @param {string[]} names */
function unnamed(t, names) {
  let s = " " + t + " ";
  for (const n of names) {
    const whole = plain(n).trim();
    if (!whole) continue;
    const parts = [whole, whole.replace(/ /g, ""), ...whole.split(" "), ...String(n).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/)]
      .filter((x) => x.length >= 3);
    for (const p of new Set(parts)) {
      // (a name that's a thing too stays in a request: "get me a pickaxe" to PickaxePia)
      const word = p !== whole && (thing(p) || mobIn(p));
      const hi = /^ (?:hi|ok|so|please|thanks|yes|no) /.exec(s)?.[0] ?? " ";
      if (s.slice(hi.length - 1).startsWith(` ${p} `) && !(word && hi === " ")) s = hi + s.slice(hi.length + p.length + 1);
      if (s.endsWith(` ${p} `) && !word) s = s.slice(0, -(p.length + 1));
    }
  }
  return s.trim();
}

// ---------------------------------------------------------------- numbers
const NUMBERS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, hundred: 100 };

/**
 * How many a phrase says, and the phrase without it.
 * @param {string} t @returns {{n?: number, one?: boolean, all?: boolean, half?: boolean, lots?: boolean, rest: string}}
 */
function amount(t) {
  let s = " " + t.trim() + " ";
  let n;
  let all = false;
  let lots = false;
  let half = false;
  const take = (/** @type {RegExp} */ re, /** @type {(k: RegExpExecArray) => void} */ fn) => {
    const k = re.exec(s);
    if (!k) return false;
    fn(k);
    s = s.slice(0, k.index) + " " + s.slice(k.index + k[0].length);
    return true;
  };
  const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUMBERS[w] ?? 1);
  const N = "(\\d+|" + Object.keys(NUMBERS).join("|") + ")";
  take(/ half (?:a |of a )?stacks?(?: of)? /, () => (n = 32)) ||
    take(new RegExp(` (?:${N} |a |an )?stacks?(?: of)? `), (k) => (n = 64 * (k[1] ? num(k[1]) : 1))) ||
    take(/ (?:a )?couple(?: of)? /, () => (n = 2)) || take(/ (?:a )?dozen(?: of)? /, () => (n = 12)) || take(/ (?:a )?few(?: of)? /, () => (n = 4)) ||
    take(/ (?:a lot|lots|tons|loads|a ton|a bunch|bunch|heaps|as many|as much|plenty|many|much)(?: of)? /, () => (lots = true)) ||
    take(/ half(?: of)?(?: your| the| my) /, () => (half = true)) ||
    take(/ (?:all|every|everything)(?: of)?(?: your| the| my)? /, () => (all = true)) ||
    take(new RegExp(` x ?${N} | ${N} ?x | ${N} `), (k) => (n = num(k[1] ?? k[2] ?? k[3])));
  const one = n === undefined && !all && !half && !lots && / an? /.test(s);
  return { n: n === undefined ? undefined : Math.max(1, Math.min(n, 512)), one, all, half, lots, rest: s.replace(/\s+/g, " ").trim() };
}

// ---------------------------------------------------------------- items
/** One of a thing: "torches" -> "torch". @param {string} w */
function one(w) {
  if (w.length < 4 || /ss$|us$|is$/.test(w) || w === "string" || w === "planks" || w === "bricks" || w === "leggings" || w === "boots") return w;
  if (/^(?:zombie|cookie|pie|genie|selfie)s$/.test(w)) return w.slice(0, -1);
  if (/ies$/.test(w)) return w.slice(0, -3) + "y";
  if (/(ch|sh|x|o)es$/.test(w) && w !== "shoes") return w.slice(0, -2);
  if (/wolves$/.test(w)) return "wolf";
  if (/men$/.test(w)) return w.slice(0, -2) + "an";
  if (/s$/.test(w)) return w.slice(0, -1);
  return w;
}
const single = (t) => t.split(" ").map(one).join(" ");

/** What people call things -> an item id, or a group. @type {Map<string, string>} */
const ITEMS = new Map();
const call = (id, ways) => {
  for (const w of ways.split(",")) ITEMS.set(single(w.trim()), D.GROUPS[id] || id === "food" ? id : m(id));
};
{
  const ids = new Set([...D.RECIPES.map((r) => r.out), ...Object.keys(SOURCES), ...Object.keys(HUNT), ...Object.keys(D.FOOD).map(m), ...Object.values(D.SMELT).map(m)]);
  for (const r of D.RECIPES) for (const k of Object.keys(r.needs)) ids.add(k);
  for (const list of Object.values(D.GROUPS)) for (const id of list) ids.add(id);
  for (const id of ids) ITEMS.set(single(D.bare(id).replace(/_/g, " ")), id);
  call("log", "wood,log,tree,tree log,lumber,timber,wood log,oak,oak wood,trunk");
  call("planks", "plank,planks,wood plank,wooden plank,board");
  call("cobblestone", "stone,rock,cobblestone,cobble stone,rubble");
  call("smooth_stone", "smooth stone");
  call("stone_bricks", "stone brick,stone bricks");
  call("coal", "coal,coal ore,fuel");
  call("iron_ingot", "iron,iron ingot,iron bar,metal,ingot,smelted iron");
  call("raw_iron", "raw iron,iron ore");
  call("gold_ingot", "gold,gold ingot,gold bar");
  call("raw_gold", "raw gold,gold ore");
  call("copper_ingot", "copper,copper ingot");
  call("raw_copper", "raw copper,copper ore");
  call("diamond", "diamond,diamond ore,gem");
  call("redstone", "redstone,redstone dust,redstone ore");
  call("lapis_lazuli", "lapis,lapis lazuli,lapis ore");
  call("quartz", "quartz,nether quartz");
  call("netherite_ingot", "netherite,netherite ingot");
  call("ancient_debris", "ancient debris,debris");
  call("glowstone_dust", "glowstone,glowstone dust");
  call("food", "food,something to eat,snack,lunch,dinner,breakfast,grub,meal,anything to eat");
  call("cooked_beef", "meat,steak,beef,cooked beef,burger,hamburger,cow meat");
  call("cooked_porkchop", "pork,porkchop,pork chop,bacon,ham,cooked porkchop");
  call("cooked_chicken", "chicken,cooked chicken,chicken meat");
  call("cooked_mutton", "mutton,cooked mutton,lamb");
  call("beef", "raw beef,raw steak,raw meat");
  call("golden_apple", "golden apple,gapple,gold apple,g apple");
  call("enchanted_golden_apple", "enchanted golden apple,god apple,notch apple,enchanted gapple");
  call("torch", "torch,light,lights");
  call("wool", "wool");
  call("bed", "bed");
  call("wooden_door", "door,wood door,wooden door,oak door");
  call("crafting_table", "crafting table,workbench,work bench,table,crafter");
  call("furnace", "furnace,oven,stove");
  call("glass_bottle", "bottle,glass bottle");
  call("clay_ball", "clay,clay ball");
  call("water_bucket", "water,water bucket,bucket of water,bucket water");
  call("lava_bucket", "lava,lava bucket,bucket of lava");
  call("flint_and_steel", "flint and steel,flint n steel,lighter,flint steel");
  call("ender_pearl", "ender pearl,pearl,enderpearl,epearl,endpearl");
  call("ender_eye", "eye of ender,ender eye,eye,eyes of ender,eye ender");
  call("blaze_rod", "blaze rod,rod,blazerod");
  call("slime_ball", "slime ball,slimeball,slime");
  call("sugar_cane", "sugar cane,sugarcane,cane,reed");
  call("enchanting_table", "enchanting table,enchantment table,enchant table");
  call("bookshelf", "bookshelf,book shelf,bookcase");
  call("iron_block", "iron block,block of iron");
  call("stonecutter_block", "stonecutter,stone cutter");
  call("gunpowder", "gunpowder,gun powder");
  call("dirt", "dirt,mud,soil,earth");
  call("wheat_seeds", "seed,seeds,wheat seed");
  call("stick", "stick");
  call("arrow", "arrow,ammo");
  call("oak_boat", "boat,rowboat,row boat,wooden boat");
  call("oak_slab", "slab,wood slab,wooden slab,plank slab");
  call("oak_stairs", "stair,wood stair,wooden stair");
  call("oak_fence", "fence,wood fence,wooden fence");
  call("fence_gate", "gate,fence gate");
  call("oak_sign", "sign,wooden sign");
  call("trapdoor", "trapdoor,trap door");
  call("wooden_button", "button,wood button");
  call("wooden_pressure_plate", "pressure plate,wood pressure plate");
  call("frame", "item frame,frame,picture frame");
  call("painting", "painting,picture");
  call("rail", "rail,track,train track,minecart rail,minecart track");
  call("minecart", "minecart,mine cart,cart");
  call("glass_pane", "glass pane,pane,window");
  call("iron_bars", "iron bar block,iron bars,bars,jail bar");
  call("cobblestone_wall", "wall,stone wall,cobblestone wall");
  call("cobblestone_slab", "cobblestone slab");
  call("normal_stone_slab", "stone slab");
  call("stone_stairs", "stone stair,cobblestone stair");
  call("tnt", "tnt,dynamite,explosive");
  call("fishing_rod", "fishing rod,fishing pole");
  call("shears", "shear,scissor");
  call("noteblock", "note block,noteblock");
  call("brick_block", "brick block");
  call("hay_block", "hay,hay bale,hay block");
  call("zt:slingshot", "slingshot,sling shot,sling");
  call("zt:ghost_pepper", "ghost pepper,blue pepper,pepper,spicy pepper");
  for (const x of ["gold", "diamond", "emerald", "lapis", "redstone"]) call(x + "_block", `${x} block,block of ${x}`);
}
/** Gear, by what it is (any material). */
const GEAR = { sword: "sword", weapon: "sword", blade: "sword", pickaxe: "pickaxe", axe: "axe", hatchet: "axe", shovel: "shovel", spade: "shovel", hoe: "hoe",
  helmet: "helmet", hat: "helmet", cap: "helmet", chestplate: "chestplate", shirt: "chestplate", leggings: "leggings", legging: "leggings", pant: "leggings", trouser: "leggings",
  boots: "boots", boot: "boots", shoe: "boots", armor: "armor", "armor set": "armor", tool: "tools", gear: "armor" };
const MATERIALS = { wood: "wooden", wooden: "wooden", stone: "stone", cobblestone: "stone", iron: "iron", metal: "iron", gold: "golden", golden: "golden", diamond: "diamond",
  leather: "leather", netherite: "netherite" };
/** Every single word that names a thing (to forgive a wrong letter). */
const VOCAB = [...new Set([...ITEMS.keys(), ...Object.keys(GEAR), ...Object.keys(MATERIALS)].flatMap((k) => k.split(" ")))].filter((w) => w.length >= 5);

/** One letter wrong, missing, too many, or two swapped? @param {string} a @param {string} b */
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const ra = a.slice(i);
  const rb = b.slice(i);
  return ra.slice(1) === rb || ra === rb.slice(1) || ra.slice(1) === rb.slice(1) || (ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
}
/** Words like a thing's name that mean something else. */
const COMMON = new Set(("break breaks steve plant place think there where which light night right fight world other after first great still stand under about again going later " +
  "party peace quiet ready start today tower trust watch white whole wrong clean clear close happy large learn level quick round scary silly skill sleep small smart smile space speed " +
  "story super taste teach throw tired touch trade twice video visit waste weird worry worth house horse alone around another being could would should every found might never " +
  "people person really friend please monster mobs cheat board beach bored brave stick stuck stock stack sticky").split(" "));
/** @param {string} w */
function spelled(w) {
  if (w.length < 5 || VOCAB.includes(w) || COMMON.has(w)) return w;
  return VOCAB.find((v) => near(w, v)) ?? w;
}

/** The thing a phrase names (the longest name in it), if any. @param {string} phrase @returns {Thing | undefined} */
export function thing(phrase) {
  const words = single(phrase).split(" ").filter(Boolean);
  for (const fix of [false, true]) {
    const ws = fix ? words.map(spelled) : words;
    for (let len = Math.min(4, ws.length); len >= 1; len--) {
      for (let i = 0; i + len <= ws.length; i++) {
        const name = ws.slice(i, i + len).join(" ");
        // gear: "iron sword", "sword", "diamond armor"
        const last = ws[i + len - 1];
        const mat = MATERIALS[ws[i]];
        if (GEAR[name]) return { kind: GEAR[name], name: GEAR[name] };
        if (len === 2 && mat && GEAR[last]) {
          const kind = GEAR[last];
          const id = m(mat + "_" + kind);
          return ITEMS.has(D.bare(id).replace(/_/g, " ")) ? { item: id, name: `${ws[i]} ${kind}` } : { kind, mat, name: `${ws[i]} ${kind}` };
        }
        const id = ITEMS.get(name);
        if (id) return { item: id, name };
      }
    }
  }
  return undefined;
}

/** Words that never name a thing. */
const NOISE = new Set(("a an the some any more of your my our his her their me us you i we it this that these those from for to in on at with please one more extra another good " +
  "nice new fresh best few lot spare own back out up down off over here there now real really very so and also just is are be have has had do does did not no yes ok can will would could " +
  "if when then because kind sort type item items thing things stuff something anything full whole complete entire set sets pair ").split(" "));
/** What goes with a number that's all there is to it: "make it 20", "i only need 5", "5 is enough". */
const NUMBER = new RegExp("^(?:(?:no|yes|ok|actually|wait|sorry|just|only|about|like|maybe|now|then|really|total|in total|enough|please|not \\d+|,|" +
  "(?:of )?(?:them|those|it|that|these)|make (?:it|that|them)|(?:get|bring|give|find)(?: me| us)?(?: it| that| them)?|(?:it|that) (?:is|should be|was)|is|(?:will|would|should) (?:do|be enough|be fine|be ok)|" +
  "(?:is|are) (?:enough|fine|ok|good|plenty|all i need)|(?:i|we) (?:only |just |really |actually )?(?:need|want|said|meant|mean)) ?)*$");

/** What's left of a phrase besides the things it names. @param {string} t */
function leftover(t) {
  return t.split(" ").filter((w) => w && !NOISE.has(w) && !/^\d+$|^[?,&+]$/.test(w) && NUMBERS[w] === undefined && !/^(?:stacks?|half|dozen|couple|all|every|x)$/.test(w) &&
    !thing(w) && !MATERIALS[w] && !VOCAB.includes(one(w)));
}
/**
 * The things in a request: "10 iron and some wood" -> two of them. And the words it couldn't make
 * anything of, when there's nothing it knows.
 * @param {string} t @returns {{things: Thing[], unknown?: string}}
 */
export function things(t) {
  // ("full diamond", "a full set of iron": the armor)
  t = t.replace(/\b(?:full|set of|complete) (leather|iron|gold|golden|diamond|netherite)(?= |$)(?! (?:armor|gear|sets?|tools?|pickaxes?|axes?|swords?|shovels?|hoes?|blocks?|ingots?|ores?)\b)/, "$1 armor")
    .replace(/\b(leather|iron|gold|golden|diamond|netherite) set\b/, "$1 armor");
  /** @type {Thing[]} */
  const out = [];
  let unknown;
  const parts = t.replace(/\bflint and steel\b/g, "flint n steel").split(/ (?:,|&|\+|and|plus|or) /);
  for (const part of parts) {
    const a = amount(part);
    let what = thing(a.rest);
    // ("everything", "all your stuff")
    if (!what && a.all) what = { name: "everything", kind: "all" };
    if (!what) {
      const left = a.rest.split(" ").filter((w) => w && !NOISE.has(w) && !/^\d+$|^[?,]$/.test(w));
      if (left.length) unknown ??= left.slice(0, 3).join(" ");
      continue;
    }
    if (out.some((x) => x.item === what.item && x.kind === what.kind && x.mat === what.mat)) continue;
    out.push({ ...what, n: a.n, ...(a.one ? { one: true } : {}), ...(a.all ? { all: true } : {}), ...(a.half ? { half: true } : {}), ...(a.lots ? { lots: true } : {}) });
    if (out.length >= 5) break;
  }
  return { things: out, unknown: out.length ? undefined : unknown };
}

// ---------------------------------------------------------------- mobs and places
/** @type {Map<string, string[]>} what people call mobs -> their ids */
const MOBS = new Map();
const mob = (ids, ways) => {
  for (const w of ways.split(",")) MOBS.set(single(w.trim()), ids.split(" ").map((x) => (x.includes(":") ? x : m(x))));
};
mob("zombie husk drowned zombie_villager zombie_villager_v2 zt:shroom_zombie zt:radiation_zombie zt:armored_zombie zt:dread_zombie", "zombie");
mob("skeleton stray bogged parched zt:shroom_skeleton zt:radioactive_skeleton zt:armored_skeleton zt:dread_skeleton", "skeleton");
mob("creeper zt:radioactive_creeper", "creeper");
mob("spider cave_spider", "spider");
mob("cave_spider", "cave spider");
for (const id of ("husk drowned stray bogged witch slime enderman blaze ghast wither_skeleton phantom pillager vindicator ravager vex silverfish endermite guardian elder_guardian " +
  "warden wither ender_dragon hoglin zoglin piglin shulker magma_cube breeze creaking cow pig sheep chicken rabbit wolf horse cat fox bee iron_golem snow_golem bat squid goat " +
  "zt:zombie_titan zt:skeleton_titan zt:creeper_titan zt:spider_titan zt:omegafish zt:necromancer_titan zt:ultima_iron_golem zt:crabulon zt:shroomy_crab zt:dread_lich zt:dread_knight " +
  "zt:necromancer zt:figure zt:seek zt:rush zt:ambush zt:shroom_zombie zt:shroom_skeleton zt:radiation_zombie zt:radioactive_skeleton zt:radioactive_creeper " +
  "zt:lava_serpent zt:soul_lava_serpent zt:magmatizm zt:soul_magmatizm zt:mini_shard zt:soul_mini_shard zt:osmatron zt:asmodeus zt:trite zt:astaroth zt:grell zt:grigori piglin_brute").split(" ")) {
  mob(id, id.replace(/^zt:/, "").replace(/_/g, " "));
}
mob("villager_v2 villager wandering_trader", "villager,trader,wandering trader");
mob("zombie_pigman zombified_piglin", "pigman,zombie pigman,zombified piglin,pig man");
mob("evocation_illager evoker", "evoker");
mob("ender_dragon", "dragon,ender dragon");
mob("zt:shroomy_crab", "crab,shroomy crab");
mob("zt:dread_lich", "lich,dread lich");
mob("zt:dread_knight", "knight,dread knight");
mob("zt:ultima_iron_golem", "ultima iron golem,iron golem titan,golem titan,iron titan,ultima golem,ultima");
mob("zt:lava_serpent zt:soul_lava_serpent", "lava serpent,serpent,lava snake,lava worm");
mob("zt:soul_lava_serpent", "soul lava serpent,soul serpent,blue serpent,blue lava serpent,soul lava snake,soul snake");
mob("zt:magmatizm", "magmatizm,magma boss,shard boss,lava boss");
mob("zt:osmatron", "osmatron,brain boss,brain monster,brain titan,giant brain");
mob("zt:asmodeus", "asmodeus,demonic mastermind,mastermind,demon boss,demon titan");
mob("zt:soul_magmatizm", "soul magmatizm,blue magmatizm,soul magma boss,soul lava boss,soul shard boss,soul boss,blue magma boss");
mob("zt:mini_shard zt:soul_mini_shard", "mini shard,shard minion,mini shard minion");
mob("zt:soul_mini_shard", "soul mini shard,mini soul shard,blue mini shard,soul shard minion,soul shard");
mob("piglin_brute", "piglin brute,brute");
mob("wolf", "wolf,dog");
/** "the mobs", "everything": whatever is hostile. */
const FOES = /\b(mobs?|monsters?|hostiles?|enem(?:y|ies)|bad guys|baddies|everything|undead|those things|them all|them|all of them)\b/;
export const THAT = /^(?:it|that|this|him|her|that one|this one|that thing|this thing|that mob|the thing|that guy)$/;

/** The mob a phrase names: its ids and what to call it. @param {string} phrase @returns {{ids: string[], name: string} | undefined} */
export function mobIn(phrase) {
  const ws = single(phrase).split(" ").filter(Boolean);
  for (let len = Math.min(3, ws.length); len >= 1; len--) {
    for (let i = 0; i + len <= ws.length; i++) {
      const name = ws.slice(i, i + len).join(" ");
      const ids = MOBS.get(name);
      if (ids) return { ids, name };
    }
  }
  return undefined;
}

/** A place it may know. @param {string} t @returns {string | undefined} */
function placeIn(t) {
  if (/\b(where i (?:just |last )?(?:died|got killed)|my (?:death|stuff|things|items|loot|grave|body)|i died|death spot|death point)\b/.test(t)) return "death";
  if (/^(?:take|lead|show|bring|guide) (?:me|us) there$/.test(t)) return "there";
  if (/\bmy (?:house|home|base|bed|place|hut)\b/.test(t)) return "mine";
  if (/\b(?:house|home|base|hut|place|bed|cabin)\b/.test(t)) return "home";
  if (/\bvillages?\b/.test(t)) return "village";
  if (/\b(?:end portal|stronghold)\b/.test(t)) return "stronghold";
  if (/\bfortress\b/.test(t)) return "fortress";
  if (/\bportal\b/.test(t)) return "portal";
  if (/\bspawner|dungeon\b/.test(t) && !/tower/.test(t)) return "spawner";
  if (/\bspawn\b/.test(t)) return "spawn";
  if (/\bnether\b/.test(t)) return "nether";
  return undefined;
}

/** Coordinates in a request: "100 64 -200", "x 100 z 20", "100, -200". @param {string} t */
function coordsIn(t) {
  /** @type {Record<string, number>} */
  const named = {};
  // (a "y" alone has been read as "why")
  for (const [, k, v] of t.matchAll(/\b(x|y|z|why) ?(-? ?\d+)\b/g)) named[k === "why" ? "y" : k] = Number(v.replace(/ /g, ""));
  if (named.x !== undefined && named.z !== undefined) return { x: named.x, y: named.y, z: named.z };
  // two or three numbers in a row
  const row = /(?:^| )(-? ?\d+(?:\.\d+)?)(?: ,)? (-? ?\d+(?:\.\d+)?)(?:(?: ,)? (-? ?\d+(?:\.\d+)?))?(?= |$)/.exec(t);
  if (!row) return undefined;
  const [a, b, c] = row.slice(1).map((v) => (v === undefined ? undefined : Math.round(Number(v.replace(/ /g, "")))));
  if (a === undefined || b === undefined) return undefined;
  return c === undefined ? { x: a, y: undefined, z: b } : { x: a, y: b, z: c };
}

// ---------------------------------------------------------------- what it asks
const HOUSE = "(?:house|home|base|hut|shelter|cabin|cottage|mansion)";
const FETCH = "(?:get|bring|fetch|find|grab|make|craft|mine|chop|collect|gather|cook|smelt|obtain|farm|hunt|dig|cut|look for|search for|buy|catch|pick up|pick|go get|build|give|harvest|bake)";

/**
 * What one request asks for.
 * @param {string} s in plain words @param {{names?: string[], people?: string[]}} o
 * @returns {Intent}
 */
function read(s, o) {
  const ask = / \?$/.test(s) || /^(?:who|what|where|when|why|how|which|do you|did you|are you|is|are there|have you|does|can i)\b/.test(s);
  const bare = s.replace(/ ?\?/g, "").trim();
  // politeness and fillers off, both ends
  let t = (bare.replace(/^(?:(?:no|wait|yes|ok|hi|,) )+(?=stop|do not|come|follow|quit|cancel)/, "") + " ").replace(START, "").trim();
  for (let k = 0; k < 3; k++) t = t.replace(END, "").trim();
  if (!t) t = bare;
  const is = (re) => re.test(t);
  /** @returns {Intent} */
  const done = (act, more = {}) => ({ act, ask, ...more });
  // the same again, or more of it
  if (/^no more\b/.test(bare)) return done("stop");
  const again = (bare + " ").replace(START, "").trim();
  if (/^(?:(?:do|try) (?:it|that|this) (?:again|once more)|again|once more|(?:the )?same again|(?:(?:i|we) (?:still )?(?:need|want) |(?:get|give|bring|make|craft|find|fetch) (?:me |us )?)?(?:another(?: one)?|one more(?: time)?))$/.test(again) ||
      /^(?:(?:i|we) (?:still )?(?:need|want) |(?:get|give|bring|make|craft|find|fetch) (?:me |us )?)?(?:(?:a )?(?!no\b|any\b)\S+ )?more(?: of (?:that|those|them|it|these))?(?: please)?$/.test(again)) {
    // ("one more" of ten is one)
    return done("again", { n: /\b(?:one more|another one)(?! time)\b/.test(again) ? 1 : amount(again.replace(/\b(?:one more|another)(?: one| time)?\b/, "")).n });
  }
  // another number of it: "another 10", "make it 20", "i only need 5", "that's enough"
  if (/^(?:high|(?:give me|slap me) (?:a )?(?:high )?)(?: ?)(?:5|five)$/.test(bare)) return done("emote", { what: "five" });
  const number = amount(again.replace(/^not \d+ (?:, )?(?:but )?(?=\d)/, ""));
  if (number.n && /^(?:(?:(?:i|we) (?:still )?(?:need|want)|get(?: me)?|give me|bring(?: me)?) )?(?:another|(?:an )?(?:extra|additional))$/.test(number.rest)) return done("again", { n: number.n });
  if (number.n && NUMBER.test(number.rest)) return done("again", { n: number.n, set: true });
  const enough = /^(?:ok |alright )?(?:(?:that|this|it) (?:is|will be|should be) |you (?:have|got) |i (?:have|got) )?(?:enough|plenty)((?: \S+){0,3})$/.exec(bare);
  if (/^(?:that|this|it) (?:will|should) do(?: it)?$/.test(bare) || (enough && !ask && !leftover((enough[1] ?? "").replace(/\b(?:already|for now|thanks)\b/g, " ")).length)) return done("enough");
  if (/^(?:ok |alright )?you (?:can|may) (?:go|leave)\b/.test(bare)) return done("free");
  // "let's ...": the two of them together
  const us = /^let us (.*)$/.exec(t)?.[1];
  if (us) {
    const place = /\bto\b|\bhome\b/.test(us) ? placeIn(us) : undefined;
    const pos = coordsIn(us);
    if (/^(?:go|head|travel|walk|run|get)\b/.test(us) && (place || pos)) return done("lead", { place, pos });
    if (/^(?:go|roll|move|do this|do it|get going|explore|go explor\w*|go adventur\w*|walk|run)(?: together)?$/.test(us)) return done("follow");
    if (/^(?:be friends|team up)/.test(us)) return done("friend");
    t = us;
    if (/^(?:go )?(?:mine|mining|work|dig|digging|chop|chopping|farm|farming|build|building|gather|fight|fighting)(?: together)?$/.test(us)) return done("help", { what: us });
  }
  const rest = (re) => t.replace(re, "").trim();
  // someone it names, other than itself and the one talking
  const who = (o.people ?? []).find((n) => {
    const p = plain(n);
    const first = p.split(" ")[0];
    return p.length >= 3 && (` ${t} `.includes(` ${p} `) || (first.length >= 3 && !NOISE.has(first) && !thing(first) && ` ${t} `.includes(` ${first} `)));
  });

  // ---- short answers and manners
  if (is(/^(?:yes|ok|sure|go ahead|do it|of course|alright|please|yes please|sounds good|good idea|deal|sure thing|go for it|why not|definitely|absolutely|yes you can|yes do it)$/) || (bare === "please")) return done("yes");
  if (is(/^(?:no|no thanks|not now|maybe later|later|do not|never|no way|not really|i am good|i am fine|no need)$/)) return done("no");
  if (is(/^thanks?\b/) || is(/\bthanks?( you)?( so much| a lot)?$/)) return done("thanks");
  if (is(/^(?:bye|see you|good night|goodnight|gn|brb|(?:i will )?be right back|i have to go|i got to go|afk)\b/)) return done(is(/night|gn/) ? "goodnight" : is(/brb|afk|right back/) ? "brb" : "bye");
  if (is(/^(?:i am )?back$/)) return done("greet");
  if (is(/\b(?:kill yourself|kys|self destruct|explode|jump off|die)\b/) && !is(/\b(?:did|did not|not) (?:i|you)? ?die\b/) && !ask) return done("insult");
  if (is(/^(?:here you go|here|this is for you|have this|take this|do you want (?:this|these|it)|want this|for you|i (?:have|got) (?:something|this) for you|catch)(?: |$)/)) return done("offer");
  if (is(/^(?:i am )?(?:so |very |really )?sorry\b/) || is(/^my bad$/)) return done("sorry");
  if (is(/^hi$/) || (is(/^(?:hi|good morning|morning|gm|welcome back|wb|good evening|good afternoon)(?: |$)/) && t.split(" ").length <= 4 && !ask)) return done("greet");
  if (is(/^(?:are you (?:there|here|still there|awake|around)|can you (?:hear|see) (?:me|us)|anyone(?: here| there)?|you there)\b/) || /^can you (?:hear|here|see) (?:me|us)\b/.test(bare)) return done("here");
  if (is(/^what is up$/)) return done("doing");

  // ---- stop, don't
  if (is(/\b(?:stop|quit|no more|do not) (?:follow|following|chasing|coming)/)) return done("unfollow");
  if (is(/\b(?:stop|quit) (?:guard|guarding|protecting|defending)/)) return done("unguard");
  if (is(/\b(?:stop|quit) (?:help|helping)/) || is(/^i do not need (?:your )?help/)) return done("unhelp");
  if (is(/^(?:stop|cancel|nevermind|forget it|forget about it|forget that|enough|halt|abort|do not do that|do not worry about it|that is enough|quit it)\b/) || is(/\b(?:stop|quit) (?:it|that|everything|doing)/)) return done("stop");
  if (is(/^(?:watch out|look out|behind you|careful|be careful|run away|it is behind you)\b/)) return done("careful");
  if (is(/^(?:go away|leave me alone|get lost|get out|leave|back off|shoo|move|move away|get away|you are in (?:my|the) way|get out of (?:my|the) way)\b/)) return done(is(/\b(?:way|move)\b|back off/) ? "aside" : "away");
  if (is(/^do not (?:attack|kill|hit|hurt|fight|touch|shoot)\b/)) {
    const mo = mobIn(t);
    if (!mo && !who && is(/\bmy\b/)) return done("respect");
    return done("peace", { mobs: mo?.ids, mob: mo?.name, who });
  }
  if (is(/^do not (?:break|take|steal|destroy|grief|go in|open)\b/) || is(/^stay (?:out|off|away)(?: of| from)? my\b/)) return done("respect");
  if (is(/^do not (?:move|go|leave)\b/)) return done("stay");
  if (is(/^do not (?:get lost|die|fall|drown|worry|be (?:sad|mad|scared|late|long))\b/)) return done("careful", { what: "ok" });
  if (is(/^do not\b/)) return done("stop");

  // ---- how it's getting on
  if (is(/^(?:are you|you are|you) stuck\b/) || is(/^(?:did you|you) get stuck\b/)) return done("stuck");
  if (is(/\b(?:taking|take|takes) (?:so|too|that|this|you so|you too|you that|you this) long\b/) || is(/^how (?:much )?longer?\b/) || is(/^(?:almost|nearly) (?:done|there|finished|ready)\b/) ||
      is(/^are you (?:almost|nearly) (?:done|there|finished|ready|back)\b/)) return done("doing");
  if (is(/\b(?:did|have) you (?:just |ever )?(?:die|died|dead)\b/) || is(/^how (?:many times|often) (?:did|have) you (?:die|died)\b/)) return done("deaths");
  if (is(/^how (?:many|much)(?: of (?:them|it|those|that))? (?:do|did|have) you (?:have|got|get|gotten|made|make|found|find)?(?: (?:so far|now|left|got))?$/)) return done("have", { last: true });

  // ---- questions about it and the world
  if (is(/\bwhat (?:are|were) you (?:doing|up to|working on|making|building|getting)\b/) || is(/^(?:are you busy|what is the plan|what is your plan|how is it going with|status|what now|what next)\b/) || is(/^are you (?:done|finished|ready)\b/) ||
    is(/^(?:did you (?:get|find|finish)(?: it| them| my .*)?|how is (?:it|the .*) (?:going|coming)(?: along)?|have you got (?:it|them)|got it)$/)) return done("doing");
  if (is(/^what happened\b|^(?:who|what) killed (?:you|him|her|them)\b|^how did you die\b/)) return done("news");
  // ("how many iron do i need for armor": about the armor)
  const goal = is(/\bhow (?:many|much)\b/) ? /\b(?:for|to (?:make|craft|build)) (.+)$/.exec(t)?.[1] : undefined;
  if (goal && things(goal).things.length) return done("how", things(goal));
  if (is(/\bhow (?:many|much)\b/) && !is(/\b(?:health|hp|hearts?|hunger)\b/)) {
    const w = things(t.replace(/how (?:many|much)/, ""));
    if (w.things.length && is(/\b(?:you|got|have)\b/) && !is(/\b(?:need|takes?|make)\b/)) return done("have", w);
    if (w.things.length) return done("how", w);
  }
  if (is(/\bhow (?:do|can|could|should|would|does|did) ?(?:i|you|we|one|he|she|they|a|the)?\b|^how to\b/) || is(/\b(?:recipe|tips?|advice)\b/) || is(/^what (?:do|does|is|should) .*(?:need|weakness|beat|kill|defeat)/)) {
    const mo = mobIn(t);
    if (mo && is(/\b(?:beat|kill|defeat|fight|slay|stop|survive|escape|hurt|damage|weakness|tips?|advice|against|win)\b/)) return done("beat", { mobs: mo.ids, mob: mo.name });
    const w = things(rest(/^.*?\b(?:make|craft|get|find|build|cook|need for|need to make|obtain|recipe for|recipe|mine)\b/) || t);
    if (w.things.length && !is(/^what do you need/)) return done("how", w);
    if (is(/\bhow (?:do|can|to) ?(?:i|you|we)?\b/) && !is(/\byou do\b/)) return done("how", { unknown: w.unknown, place: placeIn(t), what: t });
  }
  if (ask && is(/^(?:what (?:does|do|is|are)|is|are|does|do|who is|tell me about)\b/) && !is(/\b(?:you|your)\b/)) {
    const mo = mobIn(t);
    if (mo) return done("beat", { mobs: mo.ids, mob: mo.name, what: "about" });
  }
  if (is(/\b(?:what do you need|do you need (?:anything|something|help|stuff)|what can i (?:get|give|do)|how can i help|need (?:any )?help|what are you missing|do you want anything)\b/) && ask) return done("need");
  if (is(/\b(?:what (?:do|did) you have|what have you got|what is in your (?:inventory|bag|pockets?)|show me your (?:inventory|stuff|things|items)|your inventory|what (?:items|stuff|tools|armor|weapons?) do you have|what you got|inventory)\b/) && !is(/\b(?:clean|clear|empty|drop|sort)\b/)) return done("inventory");
  if (is(/\b(?:do you have|have you got|you got|you have|got any|any spare|do you own)\b/) && (ask || is(/\bgot any\b/))) {
    const w = things(rest(/^.*?\b(?:do you have|have you got|you got|you have|got any|any spare|do you own)\b/));
    if (/\b(?:a |any )?(?:house|home|base)\b/.test(t) && !w.things.length) return done("where", { place: "home" });
    if (w.things.length) return done("have", w);
    if (/\b(?:friends?|name|girlfriend|boyfriend|life)\b/.test(t)) return done("chat", { what: t });
    if (w.unknown) return done("have", w);
  }
  if (is(/^(?:where|have you (?:seen|found)|did you (?:see|find)|do you know (?:where|of)|is there|are there|which way|seen any|what are (?:the|your|my) coordinates|coordinates|location|your location)\b/) || is(/\bwhere (?:are|is|am|can|do|did)\b/)) {
    if (is(/\bam i\b|\bmy (?:coordinates|location)\b|^where i am/)) return done("where", { what: "me" });
    if (is(/\bwhere (?:are|did|were) you\b|\byour (?:coordinates|location)\b|^(?:coordinates|location)$|\bare you at\b|\bwhere you at\b/)) return done("where", { what: "you" });
    if (is(/\bdid i die\b/)) return done("where", { place: "death" });
    const place = placeIn(t);
    if (place) return done("where", { place });
    if (who) return done("where", { who });
    const mo = mobIn(t);
    let w = things(rest(/^.*?\b(?:find|get|seen|see|is|are|any|some)\b/));
    if (!w.things.length) w = things(t);
    // ("a lava serpent" is no lava)
    if (mo && w.things.every((x) => mo.name.length > x.name.length && mo.name.includes(x.name))) return done("where", { mobs: mo.ids, mob: mo.name });
    if (w.things.length) return done("where", w);
    if (mo) return done("where", { mobs: mo.ids, mob: mo.name });
    return done("where", { unknown: w.unknown });
  }
  if (is(/\b(?:what can you do|what do you (?:know|understand|do)|commands|what should i (?:say|tell you)|what can i (?:say|tell|ask)|how do you work|help menu)\b/)) return done("abilities");
  const mood = /\b(?:(?:are )?you (?:ok|good|fine|alright)(?: \w+)?$)/.test(bare) && !/\bnot\b/.test(bare);
  if (mood || is(/\b(?:how are you|are you ok|you ok|you alright|how do you feel|how is it going|how you doing|are you (?:hurt|hungry|alright|sad|happy|mad|tired|good|fine|alive|bored)|how much (?:health|hp|hunger)|what level are you|your (?:health|hp|level|hearts?))\b/)) return done("status");
  if (is(/^it is (?:almost |nearly |getting |so |too |already )*(?:night|day|dark|late|morning)(?: time)?$/) && !is(/\b(?:too|so) dark/)) return done("time");
  if (is(/\b(?:what time|is it (?:day|night|morning|dark|late)|when (?:is|will) .*(?:day|night|morning|dark)|time is it|what day)\b/)) return done("time");
  if (is(/\b(?:who are you|what is your name|your name|who is this)\b/) || is(/^(?:tell me|talk) about (?:you|yourself)\b/)) return done("name");
  if (is(/\b(?:are you (?:a |an )?(?:bot|real|human|npc|ai|robot|person|computer|fake|mob|player)|you a bot|is this a bot|you are (?:a |an )?(?:bot|ai|npc|robot|fake))\b/)) return done("real");
  if (is(/\b(?:are we|are you my|be my|be|want to be|become|we are|you are my|can we be) (?:a |best |my )?(?:friends?|bestie|besties|team|teammates?|bff|partners?|allies|ally)\b/) || is(/^(?:friends|team up|team|let us team|teammates|truce|peace)$/)) return done("friend");
  if (is(/\bdo you (?:like|love|hate|trust|miss) (?:me|us)\b/)) return done("like");
  if (is(/\bwhat (?:should|do|can|shall) (?:we|i) (?:do|play|build)\b/) || is(/\bi am bored\b/) || is(/\bwhat is (?:next|fun)\b/)) return done("bored");

  // ---- where to be
  if (is(/(?<!where )\bi (?:just )?(?:died|got killed)\b/) || is(/\b(?:get|fetch|bring|grab|recover|find|pick up|save|collect)(?: me)?(?: back)? my (?:stuff|things|items|loot|gear)\b/)) return done("recover");
  if (is(/\b(?:duel|(?:want to|do you want to) fight$|^fight$|fight me|battle me|pvp|spar|fight us|versus me|vs me|come at me)\b/) && !is(/\b(?:help|with me)\b/)) return done("duel");
  if (is(/^(?:follow|come with|come along|tag along|join|stick with|stay with|stay close|stay near|walk with|keep up|come on|let us go|go with|travel with|come explore|let us explore|follow along|accompany|with me)\b/) && !coordsIn(t)) {
    if (who && !is(/\b(?:me|us)\b/)) return done("follow", { who });
    return done("follow");
  }
  if (is(/^(?:come|get|run|go) (?:here|over here|over|back here|back to me|to me|closer)\b/) || is(/^(?:come|come here|over here|return|come back|here|teleport to me|tp to me|tp me|tp|meet me|come to (?:me|my .*))$/)) return done("come");
  if (is(/^(?:stay|wait|hold on|hold up|stand still|freeze|sit|stand here|stand there|remain|chill here|wait up|hang on)\b/) && !is(/\bwith\b/)) return done("stay");
  if (is(/^(?:go on|carry on|keep (?:going|at it|doing (?:that|it|what .*))|continue|resume|as you were|(?:go )?back to (?:it|work|what .*))\b/)) return done("goOn");
  if (is(/^(?:you can go|you can leave|you are free|dismissed|go do|do your|do whatever|go play|go have fun|go explore|explore|go adventure|you are dismissed|free)\b/)) return done("free");
  if (is(/^(?:take|lead|guide|show|bring|walk|escort) (?:me|us)\b/) || is(/^(?:lead the way|show the way|you lead|let us go to|can we go to|go with me to)\b/)) {
    const place = placeIn(t.replace(/^(?:take|bring|show|lead) (?:me|us) home/, "$& my home"));
    const pos = coordsIn(t);
    if ((place || pos) && !is(/^(?:bring|show) (?:me|us) (?!to\b|home\b|the way|back|your (?:house|home|base)|where|the)/)) return done("lead", { place, pos });
    if (is(/^(?:lead the way|you lead|show the way|lead|guide)/)) return done("lead", {});
    // ("bring me 5 wood" comes further down)
    if (is(/^show (?:me|us) (?:what|your)/)) return done("inventory");
    if (is(/^(?:take|lead|guide|show) (?:me|us) (?:to|the|around|some)/)) {
      const w = things(t);
      const mo = mobIn(t);
      return done("where", { ...w, mobs: mo?.ids, mob: mo?.name });
    }
  }
  const at = coordsIn(t);
  if (at && is(/^(?:go|walk|run|travel|come|move|head|explore|meet me|check|teleport|tp|be|swim|sprint)\b/)) return done("goto", { pos: at });
  if (is(/\b(?:go(?:ing)? to (?:bed|sleep)|sleep|bed ?time|time for bed|take a nap|nap|skip the night|go bed)\b/)) return done("sleep");
  if (is(/^(?:go|walk|run|head|return|get|travel)(?: back)?(?: to)?(?: the| your| our| my| a)* (?:house|home|base|hut|bed)\b/) || is(/^(?:home|go home)$/)) return done(is(/\bmy (?:house|home|base|bed)\b/) ? "goto" : "home", { place: is(/\bmy (?:house|home|base|bed)\b/) ? "mine" : "home" });
  if (is(/^(?:go|walk|run|head|travel|return)(?: back)? to\b/)) {
    const place = placeIn(t);
    if (place) return done("goto", { place });
    if (who) return done("follow", { who });
  }

  // ---- fighting beside someone
  if (is(/^(?:guard|protect|defend|cover|escort|watch|keep (?:me|us) safe|be my (?:bodyguard|guard|knight|protector)|i need protection|bodyguard|look after)\b/) && !is(/^watch (?:this|me|out|that)/)) {
    if (is(/\b(?:here|this|house|home|base|place|spot|door|gate|area|farm|village|animals?|chests?|it)\b/) && !is(/\bme\b/)) return done("guard", { place: "here" });
    return done("guard", { who: is(/\b(?:me|us|my|bodyguard)\b/) ? undefined : who });
  }
  if (is(/^(?:kill|attack|fight|slay|murder|destroy|shoot|get rid of|take out|clear|clear out|hit|beat|defeat|help me (?:kill|fight|beat|defeat)|help (?:kill|fight)|deal with|get|punch|smack|assassinate)\b/) || is(/\b(?:sic|get) (?:them|em|him)\b/)) {
    const obj = rest(/^(?:help (?:me|us) )?(?:get rid of|take out|clear out|deal with|\w+) ?/).replace(/^(?:the|a|an|that|this|those|these|all the|all|every|some|any) /g, "").replace(/ (?:for me|over there|behind (?:me|you)|here|there|near (?:me|you|here)|around here)$/, "");
    const mo = mobIn(obj);
    // ("get me a cow" isn't a fight; "get that zombie" is)
    const verb = is(/^(?:get (?!rid|that|the|those|these|this|him|them|it)|clear\b)/);
    if (mo && !(verb && things(obj).things.length)) return done("attack", { mobs: mo.ids, mob: mo.name, all: is(/\ball\b|\bevery\b/) });
    if (!verb && who) return done("attack", { who });
    if (!verb && FOES.test(t)) return done("attack", { mob: "monsters", all: true });
    if (!verb && THAT.test(rest(/^(?:help (?:me|us) )?(?:get rid of|take out|deal with|\w+) ?/))) return done("attack", { what: "that" });
    if (!verb && !obj) return done("attack", { what: "that" });
    if (is(/^clear\b/) && FOES.test(t)) return done("attack", { mob: "monsters", all: true });
  }
  if (who && is(/^(?:help|assist|save|rescue)\b/)) return done("help", { who });
  if (is(/^(?:break|mine|dig|dig up|chop|cut|destroy|remove|hit)(?: up| down| out)? (?:this|that|it|these|those|here|there|this one|that one)(?: (?:block|tree|one|thing|stone|ore|wall))?$/)) return done("mineThat");
  if (is(/^(?:help|assist|save|rescue)(?: me| us)?$/) || is(/^(?:give|lend) (?:me|us) (?:a )?(?:hand|help)/) || is(/^(?:help|assist) (?:me|us)?(?: ?with)?(?: (?:this|that|it|my .*|the .*|out|here|work|working))?$/) ||
    is(/^(?:help|assist)(?: me| us)?(?: to)? (?:mine|dig|chop|build|farm|fight|explore|gather|clear|work|with (?:mining|digging|chopping|building|farming|fighting|the .*|my .*))$/) ||
    is(/^i (?:want|need|am trying|am going|have|would like) to (?:build|mine|dig|chop|farm|fight|explore|gather|clear)\b/) ||
    is(/^(?:i need (?:your )?help|work with me|mine with me|dig with me|chop with me|do what i do|copy me|build with me|farm with me|gather with me|let us (?:mine|work|dig|chop|farm)|mine together|i need a hand|a little help)\b/)) return done("help");
  if (is(/\bi am (?:lost|stuck)\b/)) return done("lost");
  if (is(/\bi (?:am|have) (?:so |very |really |still |getting |kinda |pretty |a bit |a little |also )*(?:hungry|starving|no food)\b/) || is(/\bi need (?:to eat|food)\b/) || is(/^feed me\b/)) return done("get", { things: [{ item: "food", name: "food" }], hungry: true });
  if (is(/\bi am (?:almost dead|dying|hurt|low|about to die|on low health|half a heart|nearly dead)\b/) || is(/^(?:heal me|low health|i need (?:health|healing))\b/)) return done("heal");

  // ---- things to do
  if (is(/^(?:help (?:me|us) )?(?:smelt|cook|bake|burn) (?:this|that|it|these|those|them)\b/) ||
    is(/^(?:make|turn|change|melt) (?:this|that|it|these|those|them) (?:into|to|in)\b/)) return done("offer", { what: "cook" });
  if (is(/^(?:put|place|store|stash|dump|leave|deposit|drop off|drop|move) .*\b(?:in|into|inside)(?: the| my| your| our| a| that| this)* (?:chests?|barrels?|storage)\b/) || is(/^(?:store|stash|deposit|drop off) (?:your|the|all|every|everything)\b/)) return done("store");
  if (is(/\b(?:light (?:up|this|the|it|here|my|our)|(?:place|put|set)(?: down| up)?(?: some| more| a few| the| your)* ?torch(?:es)?|torch (?:this|the|up)|more light|it is (?:too |so |really )?dark|brighten)\b/)) return done("light");
  if (is(new RegExp(`^(?:help me |help us )?(?:build|make|construct|create|design)(?: me| us| yourself| you)?(?: a| an| the| my| our| your| another| one)*(?: \\w+)? ${HOUSE}\\b`))) return done("build", { what: "house", mine: is(/\b(?:me|us|my|our)\b/), self: is(/\byour(?:self)?\b/) });
  if (is(/^(?:help me |help us )?(?:build|make|construct|open|light|create)\b.*\bportal\b/)) return done("build", { what: "portal" });
  const thingy = /^(?:help me |help us )?(?:build|make|construct|create|dig|plant)(?: me| us)?(?: a| an| the| some| my| our)*(?: (?:big|small|huge|nice|cool|giant|little))? (farm|bridge|tower|castle|wall|fence|statue|pool|road|path|roof|garden|barn|bunker|tunnel|hole|treehouse|village|city|ship|car|plane|trees?|room|floor|stairs?|staircase|rail|railway|rollercoaster|trap|mob farm)s?\b/.exec(t);
  // ("make me some stairs": the blocks; "build me a wall": the real thing)
  if (thingy && !(is(/^(?:help (?:me|us) )?make\b/) && thing(thingy[1]))) return done("build", { what: "other", unknown: thingy[1] });
  if (is(/^(?:place|put|set)(?: down| up| out)?\b/)) {
    const w = things(t.replace(/^(?:place|put|set)(?: down| up| out)?\b/, " "));
    if (w.things.length && w.things[0].item) return done("place", w);
  }
  if (is(/\b(?:drop|throw away|throw out|toss|get rid of|clean|clear|empty|sort)\b.*\b(?:junk|trash|garbage|inventory|useless)\b/)) return done("drop");
  if (is(/^(?:trade|go trade|talk to the villagers?|do some trading)\b/) || is(/\btrade with (?:the |a )?villagers?\b/)) return done("trade");
  if (is(/^(?:trade|swap|exchange)$|\b(?:we|you|want to) (?:trade|swap)\b/)) return done("swap");
  if (is(/^(?:trade|swap|exchange)\b/)) return done("trade");
  if (is(/\benchant\b/) && !is(/table/)) return done("enchant");
  if (is(/^(?:repair|fix|mend)\b/)) return done("repair");
  if (is(/^(?:eat|go eat|have some food|eat something)\b/)) return done("eat");
  if (is(/^(?:equip|wear|put on|use|hold|try) (?:this|that|it|these|those)\b/) || is(/^put (?:this|that|it|these|those) on\b/)) return done("offer");
  if (is(/^(?:equip|wear|put on|use)\b.*\b(?:armor|gear|helmet|chestplate|leggings|boots|shield)\b/)) return done("wear");
  if (is(/^(?:harvest|farm|replant|pick|water)\b.*\b(?:crops?|farm|fields?|plants?)\b/) || is(/^(?:go )?(?:farm|harvest)$/)) return done("harvest");

  // ---- things to give and to fetch
  const forSelf = is(/\b(?:yourself|for you|your own)\b/);
  // ("get me 5 iron from the chest": out of a chest, not out of the ground)
  const inBox = /\b(?:from|out of|in|inside) (?:(?:the|my|your|our|that|this|a) )*(?:chests?|barrels?|storage)\b/;
  const box = inBox.test(t) ? { from: "chest" } : {};
  const more = /\b(?:more|another|extra)\b/.test(t) ? { more: true } : {};
  const u = t.replace(inBox, " ").replace(/\s+/g, " ").trim();
  if (box.from && is(/^(?:take|pull|pick)\b/)) return done("get", { ...things(u.replace(/^(?:take|pull|pick)(?: out| up)?\b/, " ")), ...box });
  if (is(/^(?:give|hand|pass|share|toss|throw|lend|drop|spare|trade)\b/) || is(/\b(?:can|could|may) (?:i|we) (?:have|get|borrow|take|use)\b/) || is(/^i will take\b/)) {
    const w = things(u.replace(/^(?:give|hand|pass|share|toss|throw|lend|drop|spare)(?: me| us| him| her| them)?|\b(?:can|could|may) (?:i|we) (?:have|get|borrow|take|use)\b/, " ").replace(/^\s*(?:over|out|down)\b/, ""));
    const to = who && !is(/\bme\b/) ? { who } : {};
    if (box.from) return done("get", { ...w, ...to, ...box });
    if ((w.things.length === 1 && w.things[0].kind === "all") || (!w.things.length && is(/\byour (?:stuff|things|items|inventory|loot)\b/))) return done("give", { all: true, ...to });
    return done("give", { ...w, ...to });
  }
  if (is(new RegExp(`^(?:help (?:me|us) )?(?:go )?(?:${FETCH})\\b`)) || is(/^(?:i|we) (?:really |still |also |kinda |do |just )*(?:need|want|could use|would like|am out of|are out of|ran out of|have no|do not have|am looking for|am trying to)\b/) || is(/^go (?:mining|chopping|hunting|fishing|farming)\b/)) {
    if (is(/^go (?:mining|fishing|farming|hunting|chopping)\b/)) {
      const k = /^go (\w+)/.exec(t)?.[1];
      if (k === "chopping") return done("get", { things: [{ item: "log", name: "wood" }], self: true });
      if (k === "hunting") return done("get", { things: [{ item: "food", name: "food" }], self: true });
      return done("free", { what: k });
    }
    if (is(/^get down$/)) return done("emote", { what: "sneak" });
    if (is(/^get (?:in|on|off|out|up|ready)\b/)) return done("chat", { what: t });
    const phrase = u.replace(new RegExp(`^(?:help (?:me|us) )?(?:go )?(?:and )?(?:${FETCH})(?: down| up)?(?: me| us| yourself)?\\b|^(?:i|we) (?:really |still |also |kinda |do |just )*(?:need|want|could use|would like|am out of|are out of|ran out of|have no|do not have|am looking for|am trying to)\\b(?: to (?:${FETCH})\\b)?`), " ");
    // killing something for what it drops ("get a cow")
    const w = things(phrase);
    if (box.from) return done("get", { ...w, ...box });
    // ("smelt some sand": it's glass they want)
    if (is(/^(?:help (?:me|us) )?(?:smelt|cook|bake|burn)\b/)) {
      for (const x of w.things) {
        const out = x.item && D.SMELT[D.bare(x.item)];
        if (out) Object.assign(x, { item: m(out), name: out.replace(/_/g, " ") });
      }
    }
    if (w.things.length) return done("get", { ...w, self: forSelf, ...more });
    const mo = mobIn(phrase);
    // "find a village"
    const spot = placeIn(phrase);
    if (spot && is(/\b(?:find|looking for|look for|search for|get to|want to go)\b/)) return done("where", { place: spot });
    if (mo && is(/^(?:go )?hunt\b/)) return done("attack", { mobs: mo.ids, mob: mo.name });
    if (mo) return done("get", { unknown: mo.name, mob: mo.name, mobs: mo.ids });
    if (/\bwork\b/.test(phrase)) return done("free");
    if (is(/^get (?:down|it|that|this|them)\b/)) return done("chat", { what: t });
    if (w.unknown && !is(/^(?:i|we) want to\b/)) return done("get", { ...w, self: forSelf });
  }

  // ---- little things
  if (is(/^(?:jump|hop|bounce|flip|(?:do )?(?:a )?(?:back ?|front ?)?flips?)\b/)) return done("emote", { what: "jump" });
  if (is(/^(?:dance|party|twerk|do a dance|bust a move)\b/)) return done("emote", { what: "dance" });
  if (is(/^(?:wave|say hi|say hello)\b/)) return done("emote", { what: "wave" });
  if (is(/^(?:sneak|crouch|shift|duck|get down)\b/)) return done("emote", { what: "sneak" });
  if (is(/^(?:spin|turn around|do a spin|twirl)\b/)) return done("emote", { what: "spin" });
  if (is(/^(?:look|watch|look at me|look here|look at this|check this out)\b/)) return done("emote", { what: "look" });
  if (is(/^(?:run|hurry|hurry up|faster|speed up|sprint|quick|go go go|go)$/) || is(/\bhurry\b/)) return done("hurry");
  if (is(/\b(?:joke|funny|sing|story|something funny)\b/)) return done("joke");
  if (is(/\b(?:noob|bad|trash|stupid|idiot|dumb|loser|suck|sucks|hate you|ugly|annoying|useless|worst|shut up|dummy)\b/) && !is(/\b(?:not|zombie|creeper|mobs?|skeleton)\b/)) return done("insult");
  if (!ask && is(/\b(?:gg|good job|nice|well done|cool|awesome|wow|great|good|amazing|love you|best|perfect|love it|pog|epic|smart|you rock|good work|proud)\b/)) return done("praise");
  if (is(/^(?:lol|lmao|haha|hehe|xd|rofl|lmfao|hah|ha|lolol)\b/)) return done("laugh");
  if (is(/\b(?:nether|the end|dragon|end city|elytra)\b/)) return done("goals");
  // "creeper!!", "there's a zombie behind you"
  const mo = mobIn(t);
  const said = mo ? single(t).replace(mo.name, " ").split(" ").filter((x) => x && !NOISE.has(x) && !/^(?:there|see|look|watch|behind|near|coming|attacking|chasing|incoming|outside|help|run|big|huge|\d+|,|oh|god|omg|guy|bro|dude|zombie|titan|house|door|village|tree|base)$/.test(x)) : [];
  if (mo && !ask && !said.length) return done("alert", { mobs: mo.ids, mob: mo.name });
  // just a thing: "iron?" asks if it has some, "10 wood" asks for it
  const w = things(t);
  if (w.things.length && !leftover(t).length) return ask ? done("have", w) : done("get", { ...w, ...more });
  if (is(/^why\b/)) return done("why");
  return done("chat", { what: t });
}

/** Acts that make it do something (the rest it just answers). */
export const DOES = new Set(["unfollow", "unguard", "unhelp", "stop", "enough", "goOn", "again", "stuck", "store", "away", "aside", "follow", "come", "stay", "free", "lead", "goto", "sleep", "home", "guard", "attack", "help",
  "recover", "heal", "alert", "mineThat", "place", "offer", "light", "build", "drop", "trade", "enchant", "repair", "eat", "wear", "harvest", "give", "get", "emote", "duel", "peace"]);

/** How someone who's changed their mind begins ("actually, ", "nvm, ", "forget the wood, "), and how they end. */
const CHANGED = /^(?:(?:nevermind (?:that|it|the \w+)|nevermind|forget (?:about )?(?:it|that|the \w+)|(?:i )?changed my mind|scratch that|on second thought|not that(?: one)?|actually|instead|no(?! (?:more|one|way|need|problem|thanks|idea|clue|u)\b)|wait|hmm+|oh|ok|well|so|,)(?: |$))+/;
const INSTEAD = / (?:instead(?: of .*)?|rather)$/;
/**
 * What someone said, as one or more things asked ("get some wood then make me a sword").
 * @param {string} text @param {{names?: string[], people?: string[]}} [o] names: what the Player is called; people: who else there is
 * @returns {Intent[]}
 */
export function understand(text, o = {}) {
  let t = unnamed(plain(text), o.names ?? []).replace(/\bgo and (?=get|find|fetch|bring|mine|chop|kill|build|make|look|grab|collect)/g, "");
  if (!t || t === "?") return [{ act: t ? "chat" : "greet", what: t }];
  // "actually, get me stone instead": in place of what it's on
  let instead = false;
  const turn = CHANGED.exec(t)?.[0] ?? "";
  if (/actually|nevermind|forget|changed|scratch|second|not that|instead|\bno\b/.test(turn)) {
    const left = t.slice(turn.length).trim();
    if (!left || left === "?") {
      if (/changed|second|not that|wait.*\bno\b|\bno\b.*wait/.test(turn)) return [{ act: "stop", what: "changed" }];
      if (/nevermind|forget|scratch/.test(turn)) return [{ act: "stop" }];
    } else if (DOES.has(read(left.replace(INSTEAD, ""), o).act)) {
      t = left;
      instead = true;
    }
  }
  if (INSTEAD.test(t)) {
    t = t.replace(INSTEAD, "");
    instead = true;
  }
  /** @type {Intent[]} */
  const out = [];
  const parts = t.split(/ (?:, )?(?:and then|then|after that|and after that) /);
  for (const part of parts) {
    // "go home and sleep", "get wood and make me a sword": two things, if what follows the "and"
    // is something to do by itself (not "iron and coal")
    const bits = part.split(/ (?:, )?and /);
    let cur = bits[0];
    for (const b of bits.slice(1)) {
      const verb = /^(?:please |then |also )?(?:follow|come|stay|wait|go|take|lead|build|make|craft|get|bring|fetch|find|give|kill|attack|fight|guard|protect|help|sleep|drop|mine|chop|light|put|place|cook|trade|enchant|repair|fix|eat|jump|dance)\b/.test(b);
      if (verb && DOES.has(read(b, o).act)) {
        out.push(read(cur, o));
        cur = b;
      } else cur += " and " + b;
    }
    out.push(read(cur, o));
  }
  // (a "hi" before a request is just manners)
  if (instead && out.length) out[0].instead = true;
  const real = out.filter((x) => !["greet", "chat", "yes", "thanks"].includes(x.act));
  return (real.length ? real : out.slice(0, 1)).slice(0, 4);
}
