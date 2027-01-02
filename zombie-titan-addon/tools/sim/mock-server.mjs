// A tiny stand-in for @minecraft/server, just enough to run the add-on's
// scripts in Node and smoke-test them (flat stone world at y = 64).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nbt } from "./nbt.mjs";
const listeners = () => {
  const subs = [];
  return {
    subs,
    subscribe(fn, opts) {
      subs.push({ fn, opts });
      return fn;
    },
    unsubscribe() {},
    fire(ev) {
      for (const { fn, opts } of subs) {
        if (opts?.entityTypes) {
          const e = ev.deadEntity ?? ev.hurtEntity ?? ev.entity;
          if (e && !opts.entityTypes.includes(e.typeId)) continue;
        }
        fn(ev);
      }
    },
  };
};

// lines too wide for the action bar of a phone (its touch buttons cover the rest): a test that shows one fails
const tooWide = new Set();
process.on("exit", () => {
  for (const line of tooWide) console.log("  FAIL  too wide for a phone's action bar (" + line.replace(/§./g, "").length + "): " + line);
  if (tooWide.size) process.exitCode = 1;
});
export const log = { sounds: [], particles: [], particleAt: [], messages: [], commands: [], items: [], errors: [], explosions: [], animations: [], teleports: [] };

export const GameMode = { Survival: "Survival", Creative: "Creative", Adventure: "Adventure", Spectator: "Spectator" };
export const Difficulty = { Peaceful: "Peaceful", Easy: "Easy", Normal: "Normal", Hard: "Hard" };
export const Direction = { Down: "Down", East: "East", North: "North", South: "South", Up: "Up", West: "West" };
export const EquipmentSlot = { Mainhand: "Mainhand", Offhand: "Offhand", Head: "Head", Chest: "Chest", Legs: "Legs", Feet: "Feet" };
export const ItemLockMode = { inventory: "inventory", none: "none", slot: "slot" };
export const EasingType = { InOutSine: "InOutSine", Linear: "Linear", OutQuad: "OutQuad" };
export const InputPermissionCategory = { Camera: 1, Movement: 2, LateralMovement: 4, Sneak: 5, Jump: 6 };
export const HudVisibility = { Hide: "Hide", Reset: "Reset" };

let nextId = 1;
let tickCounter = 0;
// what a script may do in a tick by the clock, it does by the simulator's clock: a run comes out the
// same however busy the computer is
const clockStart = Date.now();
Date.now = () => clockStart + tickCounter * 50;
const intervals = [];
const timeouts = [];

export const system = {
  get currentTick() {
    return tickCounter;
  },
  runInterval(fn, n = 1) {
    intervals.push({ fn, n });
    return intervals.length;
  },
  runTimeout(fn, n = 1) {
    timeouts.push({ fn, at: tickCounter + n });
    return timeouts.length;
  },
  run(fn) {
    timeouts.push({ fn, at: tickCounter });
  },
  runJob(gen) {
    jobs.push(gen);
    return jobs.length;
  },
  afterEvents: { scriptEventReceive: listeners() },
  sendScriptEvent(id, message) {
    if (typeof id !== "string" || !/^[a-z0-9_]+:[a-z0-9_]+$/.test(id)) throw new Error("bad script event id " + id);
    if (String(message).length > 2048) throw new Error("script event message over 2048 characters");
    timeouts.push({ fn: () => system.afterEvents.scriptEventReceive.fire({ id, message: String(message), sourceType: "Server" }), at: tickCounter + 1 });
  },
  beforeEvents: { startup: listeners(), shutdown: listeners() },
};
const jobs = [];

/**
 * The startup event (scripts register their custom components in it): fired before the first
 * tick, as the game fires it before the world loads. Tests find what was registered in
 * sim.blockComponents and sim.itemComponents.
 */
let startedUp = false;
export function startup() {
  if (startedUp) return;
  startedUp = true;
  const registry = (map) => ({
    registerCustomComponent(name, c) {
      if (typeof name !== "string" || !/^[a-z0-9_]+:[a-z0-9_]+$/.test(name) || name.startsWith("minecraft:")) throw new Error("bad custom component name " + name);
      if (map.has(name)) throw new Error("custom component registered twice: " + name);
      map.set(name, c);
    },
  });
  system.beforeEvents.startup.fire({ blockComponentRegistry: registry(sim.blockComponents), itemComponentRegistry: registry(sim.itemComponents) });
}

export function runTicks(n, each) {
  if (!startedUp) startup();
  for (let i = 0; i < n; i++) {
    tickCounter++;
    for (const d of dims.values()) d._physics();
    if (sim.machines) machinesTick();
    for (const t of [...timeouts]) {
      if (t.at <= tickCounter) {
        timeouts.splice(timeouts.indexOf(t), 1);
        t.fn();
      }
    }
    // jobs get a slice of each tick, like system.runJob
    for (const job of [...jobs]) {
      for (let k = 0; k < 40; k++) {
        if (job.next().done) {
          jobs.splice(jobs.indexOf(job), 1);
          break;
        }
      }
    }
    for (const iv of intervals) if (tickCounter % iv.n === 0) iv.fn();
    // a callback returning true stops early
    if (each && each(tickCounter) === true) return;
  }
}

export class MolangVariableMap {
  constructor() {
    this.vars = {};
  }
  setFloat(k, v) {
    this.vars[k] = v;
  }
  setVector3(k, v) {
    if (![v.x, v.y, v.z].every(Number.isFinite)) throw new Error("bad vector " + k);
    this.vars[k] = v;
  }
  setColorRGB(k, v) {
    this.vars[k] = v;
  }
  setColorRGBA(k, v) {
    this.vars[k] = v;
  }
}

export class BlockVolume {
  constructor(from, to) {
    this.from = from;
    this.to = to;
  }
}

// the pack's items (run.mjs writes them): stack sizes and durability
const ITEMS = (() => {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), "items.json"), "utf8"));
  } catch {
    return {};
  }
})();

// vanilla items the Players use: how many stack, how long tools last, what food gives
const NOT_STACKABLE = /(_sword|_pickaxe|_axe|_shovel|_hoe|_helmet|_chestplate|_leggings|_boots|^minecraft:bow$|crossbow|^minecraft:shield$|potion|_bucket$|_bed$|elytra|totem_of_undying|flint_and_steel|^minecraft:shears$|fishing_rod|trident|^minecraft:saddle$|_boat$|minecart|enchanted_book|writable_book|written_book|music_disc|^minecraft:cake$|_stew$|_soup$|_smithing_template$|^minecraft:mace$)/;
const STACK16 = /(ender_pearl|^minecraft:egg$|snowball|^minecraft:bucket$|_sign$|_banner$|honey_bottle|armor_stand)/;
const TIER_DURABILITY = { wooden: 59, stone: 131, iron: 250, golden: 32, diamond: 1561, netherite: 2031 };
const ARMOR_DURABILITY = { leather: [55, 80, 75, 65], chainmail: [165, 240, 225, 195], iron: [165, 240, 225, 195],
  golden: [77, 112, 105, 91], diamond: [363, 528, 495, 429], netherite: [407, 592, 555, 481] };
const OTHER_DURABILITY = { bow: 384, crossbow: 465, shield: 336, flint_and_steel: 64, shears: 238, fishing_rod: 384,
  trident: 250, elytra: 432, turtle_helmet: 275, mace: 500 };
function vanillaDurability(id) {
  const n = id.replace(/^minecraft:/, "");
  const tool = n.match(/^(wooden|stone|iron|golden|diamond|netherite)_(sword|pickaxe|axe|shovel|hoe)$/);
  if (tool) return TIER_DURABILITY[tool[1]];
  const armor = n.match(/^(leather|chainmail|iron|golden|diamond|netherite)_(helmet|chestplate|leggings|boots)$/);
  if (armor) return ARMOR_DURABILITY[armor[1]][["helmet", "chestplate", "leggings", "boots"].indexOf(armor[2])];
  return OTHER_DURABILITY[n];
}
const FOOD = { apple: [4, 0.3], bread: [5, 0.6], cooked_beef: [8, 0.8], beef: [3, 0.3], cooked_porkchop: [8, 0.8],
  porkchop: [3, 0.3], cooked_chicken: [6, 0.6], chicken: [2, 0.3], cooked_mutton: [6, 0.8], mutton: [2, 0.3],
  carrot: [3, 0.6], potato: [1, 0.3], baked_potato: [5, 0.6], golden_apple: [4, 1.2], enchanted_golden_apple: [4, 1.2],
  golden_carrot: [6, 1.2], rotten_flesh: [4, 0.1], cookie: [2, 0.1], melon_slice: [2, 0.3], sweet_berries: [2, 0.1],
  cooked_cod: [5, 0.6], cooked_salmon: [6, 0.8], cod: [2, 0.1], salmon: [2, 0.1], pumpkin_pie: [8, 0.3],
  beetroot: [1, 0.6], dried_kelp: [1, 0.3], cooked_rabbit: [5, 0.6], rabbit: [3, 0.3], mushroom_stew: [6, 0.6] };
// the game's enchantments: how high each goes, what it goes on, and its rivals (a thing takes one of them)
const ARMORS = "helmet chestplate leggings boots";
const EDGES = "sword axe spear mace";
const DIGS = "pickaxe axe shovel hoe shears";
const ENCHANTMENTS = {
  protection: [4, ARMORS, "ward"], fire_protection: [4, ARMORS, "ward"], blast_protection: [4, ARMORS, "ward"], projectile_protection: [4, ARMORS, "ward"],
  thorns: [3, ARMORS], binding: [1, ARMORS + " elytra"], respiration: [3, "helmet"], aqua_affinity: [1, "helmet"], swift_sneak: [3, "leggings"],
  feather_falling: [4, "boots"], soul_speed: [3, "boots"], depth_strider: [3, "boots", "step"], frost_walker: [2, "boots", "step"],
  sharpness: [5, EDGES, "edge"], smite: [5, EDGES, "edge"], bane_of_arthropods: [5, EDGES, "edge"], density: [5, "mace", "edge"], breach: [4, "mace", "edge"],
  fire_aspect: [2, "sword spear mace"], knockback: [2, "sword spear"], looting: [3, "sword spear"], wind_burst: [3, "mace"], lunge: [3, "spear"],
  efficiency: [5, DIGS], silk_touch: [1, DIGS, "touch"], fortune: [3, DIGS, "touch"],
  power: [5, "bow"], punch: [2, "bow"], flame: [1, "bow"], infinity: [1, "bow", "last"], multishot: [1, "crossbow", "shot"], piercing: [4, "crossbow", "shot"],
  quick_charge: [3, "crossbow"], impaling: [5, "trident"], loyalty: [3, "trident"], riptide: [3, "trident", "call"], channeling: [1, "trident", "call"],
  luck_of_the_sea: [3, "fishing_rod"], lure: [3, "fishing_rod"], unbreaking: [3], mending: [1, undefined, "last"], vanishing: [1],
};
const bare = (id) => id.replace(/^minecraft:/, "");
const SLOT_OF = { helmet: "ArmorHead", chestplate: "ArmorTorso", leggings: "ArmorLegs", boots: "ArmorFeet", sword: "Sword", axe: "Axe", pickaxe: "Pickaxe", shovel: "Shovel",
  hoe: "Hoe", spear: "MeleeSpear", bow: "Bow", crossbow: "Crossbow", trident: "Spear", mace: "Sword", shears: "Shears", shield: "Shield", elytra: "Elytra", fishing_rod: "FishingRod",
  flint_and_steel: "Flintsteel" };
const SLOT_NAMED = { armor_head: "helmet", armor_torso: "chestplate", armor_legs: "leggings", armor_feet: "boots" };
/** What sort of thing an item is, to an enchantment ("book" takes any); undefined: it takes none. */
function enchantSort(id) {
  const own = ITEMS[id];
  if (own) return own.slot && (SLOT_NAMED[own.slot] ?? own.slot);
  const n = bare(id);
  if (n === "book" || n === "enchanted_book") return "book";
  const m = /^(?:[a-z]+_)?(helmet|chestplate|leggings|boots|sword|axe|pickaxe|shovel|hoe|spear)$/.exec(n);
  return m ? m[1] : SLOT_OF[n] && n;
}
export const EnchantmentTypes = {
  get(id) {
    const e = ENCHANTMENTS[bare(id)];
    return e ? { id: "minecraft:" + bare(id), maxLevel: e[0] } : undefined;
  },
  getAll() {
    return Object.keys(ENCHANTMENTS).map((id) => EnchantmentTypes.get(id));
  },
};
/** Why a thing won't take an enchantment ("" if it does). */
function wontTake(item, { type, level }) {
  const id = bare(typeof type === "string" ? type : type.id);
  const e = ENCHANTMENTS[id];
  if (!e) throw new Error("EnchantmentTypeUnknownIdError: " + id);
  if (!Number.isInteger(level) || level < 1 || level > e[0]) throw new Error(`EnchantmentLevelOutOfBoundsError: ${id} ${level}`);
  const sort = enchantSort(item.typeId);
  if (sort !== "book" && e[1] && !e[1].split(" ").includes(sort)) return `${id} doesn't go on ${item.typeId}`;
  const rival = e[2] && item.enchants.find((x) => bare(x.id) !== id && ENCHANTMENTS[bare(x.id)]?.[2] === e[2]);
  return rival ? `${id} doesn't go with ${rival.id}` : "";
}
export class EnchantmentType {
  constructor(id) {
    this.id = id.includes(":") ? id : "minecraft:" + id;
    this.maxLevel = 5;
  }
}

export class ItemStack {
  constructor(typeId, amount = 1) {
    if (typeof typeId === "object" && typeId?.id) typeId = typeId.id;
    if (!typeId.includes(":")) typeId = "minecraft:" + typeId;
    if (amount < 1 || amount > 255) throw new Error("bad amount " + amount);
    const def = ITEMS[typeId];
    if (amount > this.constructor.maxOf(typeId)) {
      throw new Error(`${typeId} stacks to ${this.constructor.maxOf(typeId)}, not ${amount}`);
    }
    this.typeId = typeId;
    this.amount = amount;
    this.lore = [];
    this.lockMode = "none";
    this.keepOnDeath = false;
    this.nameTag = undefined;
    this.enchants = [];
    this.dyn = {};
    const maxDur = def?.durability ?? vanillaDurability(typeId);
    if (maxDur) {
      const self = this;
      this.durability = { damage: 0, get maxDurability() {
        return maxDur;
      }, set damageValue(v) {
        self.durability.damage = v;
      } };
    }
  }
  static maxOf(id) {
    const def = ITEMS[id];
    if (def) return def.maxStack;
    if (NOT_STACKABLE.test(id)) return 1;
    if (STACK16.test(id)) return 16;
    return 64;
  }
  get maxAmount() {
    return ItemStack.maxOf(this.typeId);
  }
  get isStackable() {
    return this.maxAmount > 1;
  }
  get type() {
    return { id: this.typeId };
  }
  isStackableWith(other) {
    return !!other && other.typeId === this.typeId && this.maxAmount > 1 && other.nameTag === this.nameTag &&
      JSON.stringify(other.lore) === JSON.stringify(this.lore) && !this.enchants.length && !other.enchants.length;
  }
  clone() {
    const c = new ItemStack(this.typeId, this.amount);
    c.lore = [...this.lore];
    c.lockMode = this.lockMode;
    c.keepOnDeath = this.keepOnDeath;
    c.nameTag = this.nameTag;
    c.enchants = this.enchants.map((e) => ({ ...e }));
    c.dyn = { ...this.dyn };
    if (this.durability) c.durability.damage = this.durability.damage;
    return c;
  }
  getComponent(id) {
    const name = id.replace(/^minecraft:/, "");
    if (name === "durability") return this.durability;
    if (name === "food") {
      const f = FOOD[this.typeId.replace(/^minecraft:/, "")];
      return f ? { nutrition: f[0], saturationModifier: f[1], canAlwaysEat: /golden_apple/.test(this.typeId), usingConvertsTo: "" } : undefined;
    }
    if (name === "enchantable") {
      const self = this;
      const sort = enchantSort(this.typeId);
      if (!sort) return undefined;
      const find = (t) => {
        const id = bare(typeof t === "string" ? t : t.id);
        if (!ENCHANTMENTS[id]) throw new Error("EnchantmentTypeUnknownIdError: " + id);
        return self.enchants.find((x) => bare(x.id) === id);
      };
      const told = (e) => e && { type: EnchantmentTypes.get(e.id), level: e.level };
      return {
        slots: SLOT_OF[sort] ? [SLOT_OF[sort]] : [],
        getEnchantments: () => self.enchants.map(told),
        getEnchantment: (t) => told(find(t)),
        hasEnchantment: (t) => !!find(t),
        addEnchantment: (e) => {
          const no = wontTake(self, e);
          if (no) throw new Error("EnchantmentTypeNotCompatibleError: " + no);
          const id = "minecraft:" + bare(typeof e.type === "string" ? e.type : e.type.id);
          self.enchants = self.enchants.filter((x) => x.id !== id);
          self.enchants.push({ id, level: e.level });
        },
        addEnchantments: (list) => list.forEach((e) => self.getComponent("enchantable").addEnchantment(e)),
        removeEnchantment: (t) => {
          const had = find(t);
          self.enchants = self.enchants.filter((x) => x !== had);
        },
        removeAllEnchantments: () => {
          self.enchants = [];
        },
        canAddEnchantment: (e) => !wontTake(self, e),
      };
    }
    return undefined;
  }
  hasComponent(id) {
    return !!this.getComponent(id);
  }
  getLore() {
    return this.lore;
  }
  setLore(l) {
    // (as the game does)
    if ((l?.length ?? 0) > 20) throw new Error("more than 20 lines of lore");
    for (const line of l ?? []) if (line.length > 50) throw new Error(`a line of lore longer than 50: ${line}`);
    this.lore = l ?? [];
  }
  getDynamicProperty(k) {
    return this.dyn[k];
  }
  setDynamicProperty(k, v) {
    if (this.maxAmount > 1) throw new Error("dynamic properties only on unstackable items");
    if (v === undefined) delete this.dyn[k];
    else this.dyn[k] = v;
  }
  getTags() {
    const own = ITEMS[this.typeId]?.tags ?? [];
    const m = /^minecraft:(wooden|stone|iron|golden|diamond|netherite)_(sword|pickaxe|axe|shovel|hoe)$/.exec(this.typeId);
    return m ? [...own, `minecraft:${m[1]}_tier`, `minecraft:is_${m[2]}`, ...(m[2] === "sword" ? [] : ["minecraft:digger"])] : own;
  }
  hasTag(t) {
    return this.getTags().includes(t);
  }
}

// The blocks of one version of Minecraft (ZT_MC, default the newest in vanilla-blocks.json,
// which run.mjs puts in the working directory with custom-blocks.json for the pack's own):
// id -> { state: allowed values }. Without those files any well-formed id passes.
function loadBlocks() {
  let vanilla;
  let custom = {};
  try {
    vanilla = JSON.parse(readFileSync(join(process.cwd(), "vanilla-blocks.json"), "utf8"));
    custom = JSON.parse(readFileSync(join(process.cwd(), "custom-blocks.json"), "utf8"));
  } catch {
    return undefined;
  }
  const want = process.env.ZT_MC || vanilla.base;
  const base = vanilla.versions[vanilla.base];
  const v = vanilla.versions[want];
  if (!v) throw new Error("no block list for Minecraft " + want);
  const props = { ...base.props, ...v.props };
  const names = { ...base.blocks };
  if (want !== vanilla.base) {
    for (const id of v.removed) delete names[id];
    Object.assign(names, v.blocks);
  }
  const table = new Map();
  for (const [id, list] of Object.entries(names)) table.set(id, Object.fromEntries(list.map((k) => [k, props[k]])));
  for (const [id, states] of Object.entries(custom)) table.set(id, states);
  return { version: want, table };
}
export const blocks = loadBlocks();

function checkState(id, k, v) {
  const allowed = blocks?.table.get(id)?.[k];
  if (!blocks) {
    if (!["string", "number", "boolean"].includes(typeof v)) throw new Error("bad block state " + k);
    return;
  }
  if (!allowed) throw new Error(`block ${id} has no state ${k} in Minecraft ${blocks.version}`);
  if (!allowed.some((a) => a === v)) throw new Error(`${JSON.stringify(v)} is not a value of ${id} state ${k} in Minecraft ${blocks.version}`);
}

export const BlockTypes = {
  get(id) {
    if (blocks) return blocks.table.has(id) ? { id } : undefined;
    return id.startsWith("minecraft:") ? { id } : undefined;
  },
  getAll() {
    return blocks ? [...blocks.table.keys()].map((id) => ({ id })) : [];
  },
};

export class BlockPermutation {
  constructor(id, states) {
    this.type = { id };
    this.states = { ...(states ?? {}) };
  }
  static resolve(id, states) {
    if (typeof id !== "string" || !/^(minecraft|zt):[a-z0-9_]+$/.test(id)) throw new Error("bad block id " + id);
    if (blocks && !blocks.table.has(id)) throw new Error(`no block ${id} in Minecraft ${blocks.version}`);
    for (const [k, v] of Object.entries(states ?? {})) checkState(id, k, v);
    return new BlockPermutation(id, states);
  }
  withState(k, v) {
    checkState(this.type.id, k, v);
    return new BlockPermutation(this.type.id, { ...this.states, [k]: v });
  }
  getState(k) {
    return this.states[k];
  }
  getAllStates() {
    return { ...this.states };
  }
}

// Chunks a test marks as not loaded ("cx,cz"): placing or reading blocks there throws, as in the game.
export const unloadedChunks = new Set();
export class LocationInUnloadedChunkError extends Error {}
export class UnloadedChunksError extends Error {}
function chunkUnloaded(x, z) {
  return unloadedChunks.has(`${Math.floor(x / 16)},${Math.floor(z / 16)}`);
}
function areaUnloaded(a, b) {
  if (!unloadedChunks.size) return false;
  for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x) + 15; x += 16) {
    for (let z = Math.min(a.z, b.z); z <= Math.max(a.z, b.z) + 15; z += 16) {
      if (chunkUnloaded(Math.min(x, Math.max(a.x, b.x)), Math.min(z, Math.max(a.z, b.z)))) return true;
    }
  }
  return false;
}

const stoneTop = 64;
/**
 * Switches for the Player tests (all off by default, so the other tests keep the old flat world):
 *   terrain  (dimId, x, y, z) => block id or undefined: the world under what scripts place
 *   items    spawnItem makes item entities that fall and can be picked up
 *   mobs     hostile mobs chase and hit players (and Players), passive ones wander, the dragon flies
 *   portals  entities that stand in a portal go to the other dimension
 *   machines furnaces smelt, brewing stands brew, water poured on lava makes obsidian
 * And what a real world has been seen to do, whatever the documentation says:
 *   shapes   slabs, stairs, paths, fields and beds aren't whole cubes to a body (and it walks up half a block), as in the game
 *   folk     villagers and iron golems have bodies, which scripts push about; the undead are after villagers too, and golems after monsters
 *   untold   nobody's told of what a slingshot's projectile has hit
 *   harmless causes of damage that do none (a Set)
 */
export const sim = { terrain: null, items: false, mobs: false, portals: false, machines: false,
  blockComponents: new Map(), itemComponents: new Map() };
const DIM_PREFIX = { "minecraft:overworld": "", "minecraft:nether": "n|", "minecraft:the_end": "e|" };
function dimIdOf(dim) {
  return typeof dim === "string" ? dim : (dim?.id ?? "minecraft:overworld");
}
function keyOf(dim, x, y, z) {
  return (DIM_PREFIX[dimIdOf(dim)] ?? "") + `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
}
/** Which 16-block sections of the world hold something in a map of blocks (a look-up in any other needn't build a key). */
const sectionNo = (dim, x, y, z) => (((x >> 4) + 131072) * 262144 + (z >> 4) + 131072) * 192 + ((y >> 4) + 16) * 3 + dim;
class BlockMap extends Map {
  sections = new Set();
  set(k, v) {
    const dim = k[1] === "|" ? (k[0] === "n" ? 1 : 2) : 0;
    const [x, y, z] = (dim ? k.slice(2) : k).split(",");
    this.sections.add(sectionNo(dim, Number(x), Number(y), Number(z)));
    return super.set(k, v);
  }
}
export const blockOverrides = new BlockMap();
/** Redstone power at blocks, as tests set it: "x,y,z" (dimension prefixed as in placed) -> power. */
export const redstone = new Map();
/** @param {any} dim @param {number} x @param {number} y @param {number} z @param {number} power */
export function setRedstone(dim, x, y, z, power) {
  redstone.set(keyOf(dim, x, y, z), power);
}
/** every block a script placed: "x,y,z" -> permutation ("n|x,y,z" in the Nether, "e|x,y,z" in the End) */
export const placed = new BlockMap();
/** The kinds of block ever placed (a search for others needn't look). */
const everPlaced = new Set();
/** Blocks with water in them as well ("x,y,z", as placed). */
export const waterlogged = new Set();
const DIM_NO = { "minecraft:overworld": 0, "minecraft:nether": 1, "minecraft:the_end": 2 };
function blockAt(dim, x, y, z) {
  const id = dimIdOf(dim);
  x = Math.floor(x);
  y = Math.floor(y);
  z = Math.floor(z);
  const sec = sectionNo(DIM_NO[id] ?? 0, x, y, z);
  if (blockOverrides.sections.has(sec) || placed.sections.has(sec)) {
    const key = (DIM_PREFIX[id] ?? "") + `${x},${y},${z}`;
    if (blockOverrides.has(key)) return blockOverrides.get(key);
    const p = placed.get(key);
    if (p) return p.type.id;
  }
  const t = sim.terrain?.(id, x, y, z);
  if (t) return t;
  return y < stoneTop ? "minecraft:stone" : "minecraft:air";
}
export function blockPerm(x, y, z, dim) {
  if (!placed.sections.has(sectionNo(DIM_NO[dimIdOf(dim)] ?? 0, Math.floor(x), Math.floor(y), Math.floor(z)))) return undefined;
  return placed.get(keyOf(dim, x, y, z));
}
/** A block's id, for tests. */
export function blockId(dim, x, y, z) {
  return blockAt(dim, x, y, z);
}
/** Sections (sixteen blocks each way) that are known to be all air, or not to be. */
const airy = new Map();
/**
 * Is a block in a section that's nothing but air? Such a one the game never looks into, so that asking for blocks in it finds none, not
 * even the air (which is how 1.16.0 came to hang pools of soul lava in the air).
 */
function inEmptySection(dim, x, y, z) {
  const [sx, sy, sz] = [x >> 4, y >> 4, z >> 4];
  const key = `${dimIdOf(dim)} ${sx},${sy},${sz}`;
  let empty = airy.get(key);
  if (empty === undefined) {
    empty = true;
    for (let i = 0; i < 4096 && empty; i++) empty = blockAt(dim, sx * 16 + (i & 15), sy * 16 + ((i >> 4) & 15), sz * 16 + (i >> 8)) === "minecraft:air";
    airy.set(key, empty);
  }
  return empty;
}
/** Put a block, for tests (no checks). */
export function setBlock(dim, x, y, z, id, states) {
  placeBlock(dim, { x, y, z }, new BlockPermutation(id.includes(":") ? id : "minecraft:" + id, states));
}
const blockContainers = new Map();
const CONTAINER_SIZES = { chest: 27, trapped_chest: 27, barrel: 27, furnace: 3, lit_furnace: 3, blast_furnace: 3,
  lit_blast_furnace: 3, smoker: 3, lit_smoker: 3, brewing_stand: 5, hopper: 5, dispenser: 9, dropper: 9 };
function containerSizeOf(id) {
  const n = id.replace(/^minecraft:/, "");
  if (/shulker_box$/.test(n)) return 27;
  return CONTAINER_SIZES[n];
}
/** The container of a chest, furnace, brewing stand... (made on first use, as a block entity is). */
export function blockContainer(dim, loc) {
  const id = blockAt(dim, loc.x, loc.y, loc.z);
  const size = containerSizeOf(id);
  if (!size) return undefined;
  const key = keyOf(dim, loc.x, loc.y, loc.z);
  let c = blockContainers.get(key);
  if (!c || c.size !== size) {
    c = new Container(size);
    c.blockKey = key;
    c.blockId = id;
    c.dim = dimIdOf(dim);
    c.loc = { x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) };
    blockContainers.set(key, c);
  }
  return c;
}
function placeBlock(dim, loc, perm) {
  const key = keyOf(dim, loc.x, loc.y, loc.z);
  blockOverrides.delete(key);
  waterlogged.delete(key);
  const before = placed.get(key)?.type.id;
  placed.set(key, perm);
  if (airy.size) airy.delete(`${dimIdOf(dim)} ${Math.floor(loc.x) >> 4},${Math.floor(loc.y) >> 4},${Math.floor(loc.z) >> 4}`);
  everPlaced.add(perm.type.id);
  // a block entity goes with its block (a lit furnace keeps its contents)
  if (blockContainers.has(key) && before !== perm.type.id) {
    const sameKind = (a, b) => a && b && a.replace("lit_", "") === b.replace("lit_", "");
    if (!sameKind(before, perm.type.id)) blockContainers.delete(key);
  }
  if (sim.machines) liquidsMeet(dim, loc, perm.type.id);
}
const LAVA = new Set(["minecraft:lava", "minecraft:flowing_lava"]);
const WATER = new Set(["minecraft:water", "minecraft:flowing_water"]);
/** Water poured next to (or onto) a lava source turns it to obsidian; lava next to water makes cobblestone. */
function liquidsMeet(dim, loc, id) {
  const near = [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  if (WATER.has(id)) {
    for (const [dx, dy, dz] of near) {
      const p = { x: Math.floor(loc.x) + dx, y: Math.floor(loc.y) + dy, z: Math.floor(loc.z) + dz };
      if (blockAt(dim, p.x, p.y, p.z) === "minecraft:lava") placed.set(keyOf(dim, p.x, p.y, p.z), new BlockPermutation("minecraft:obsidian", {}));
    }
  } else if (LAVA.has(id)) {
    for (const [dx, dy, dz] of near) {
      if (WATER.has(blockAt(dim, Math.floor(loc.x) + dx, Math.floor(loc.y) + dy, Math.floor(loc.z) + dz))) {
        placed.set(keyOf(dim, loc.x, loc.y, loc.z), new BlockPermutation("minecraft:cobblestone", {}));
        return;
      }
    }
  }
}

/** Blocks a body passes through (everything else is a full cube to the physics here). */
const PASSES = /^minecraft:(air|cave_air|void_air|light_block.*|water|flowing_water|lava|flowing_lava|short_grass|tall_grass|grass|fern|large_fern|deadbush|dead_bush|seagrass|kelp|vine|ladder|torch|wall_torch|soul_torch|redstone_torch|lantern|fire|soul_fire|portal|end_portal|end_gateway|snow_layer|.*_carpet|carpet|rail|.*_rail|redstone_wire|.*pressure_plate|.*_button|lever|.*_sign|.*standing_sign|.*wall_sign|.*_banner|standing_banner|wall_banner|.*_sapling|sapling|dandelion|poppy|.*_tulip|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|sunflower|lilac|rose_bush|peony|.*_mushroom|wheat|carrots|potatoes|beetroot|sweet_berry_bush|web|cobweb|tripwire|string|nether_wart|crimson_roots|warped_roots|nether_sprouts|twisting_vines|weeping_vines|glow_lichen|hanging_roots|cave_vines.*|pink_petals|leaf_litter|wildflowers|bush|firefly_bush|short_dry_grass|tall_dry_grass|cactus_flower|closed_eyeblossom|open_eyeblossom|torchflower|pitcher_plant|golden_dandelion|reeds)$|^zt:soul_lava$/;
/** (each kind of block worked out once) */
const passes = new Map();
const PASSABLE = { test(id) {
  let v = passes.get(id);
  if (v === undefined) passes.set(id, v = PASSES.test(id));
  return v;
} };
const OPENABLE = /door|trapdoor|fence_gate/;
function collides(id, perm, dim, x, y, z) {
  if (PASSABLE.test(id)) return false;
  if (OPENABLE.test(id) && perm?.getState?.("open_bit")) return false;
  // a door's top half is open when its bottom half is (the game keeps the state below)
  if (/door/.test(id) && perm?.getState?.("upper_block_bit") && dim && blockPerm(x, y - 1, z, dim)?.getState?.("open_bit")) return false;
  return true;
}

class Block {
  constructor(dim, x, y, z) {
    this.dimension = dim;
    this.location = { x, y, z };
    this.x = x;
    this.y = y;
    this.z = z;
  }
  get typeId() {
    return blockAt(this.dimension, this.x, this.y, this.z);
  }
  get type() {
    return { id: this.typeId };
  }
  get permutation() {
    return blockPerm(this.x, this.y, this.z, this.dimension) ?? new BlockPermutation(this.typeId, {});
  }
  get isValid() {
    return true;
  }
  get isWaterlogged() {
    return waterlogged.has(keyOf(this.dimension, this.x, this.y, this.z));
  }
  setWaterlogged(on) {
    if (typeof on !== "boolean") throw new Error("setWaterlogged takes a boolean");
    if (chunkUnloaded(this.x, this.z)) throw new LocationInUnloadedChunkError("location is in an unloaded chunk");
    if (on && (this.isAir || this.isLiquid)) throw new Error("can't waterlog " + this.typeId);
    const key = keyOf(this.dimension, this.x, this.y, this.z);
    if (on) waterlogged.add(key);
    else waterlogged.delete(key);
  }
  get isAir() {
    return /^minecraft:(air|cave_air|void_air)$/.test(this.typeId) || this.typeId.startsWith("minecraft:light_block");
  }
  get isLiquid() {
    // (the pack's soul lava is a block like any other, as far as the game knows)
    return /^minecraft:(flowing_)?(water|lava)$/.test(this.typeId);
  }
  /** (the simulator's own: the game's blocks don't say) */
  get _solid() {
    return !this.isAir && !/carpet|barrier|light_block|candle|lantern|chain/.test(this.typeId);
  }
  getComponent(id) {
    if (id === "minecraft:inventory" || id === "inventory") {
      const c = blockContainer(this.dimension, this.location);
      return c ? { container: c, isValid: true } : undefined;
    }
    return undefined;
  }
  above(n = 1) {
    return new Block(this.dimension, this.x, this.y + n, this.z);
  }
  below(n = 1) {
    return new Block(this.dimension, this.x, this.y - n, this.z);
  }
  north(n = 1) {
    return new Block(this.dimension, this.x, this.y, this.z - n);
  }
  south(n = 1) {
    return new Block(this.dimension, this.x, this.y, this.z + n);
  }
  east(n = 1) {
    return new Block(this.dimension, this.x + n, this.y, this.z);
  }
  west(n = 1) {
    return new Block(this.dimension, this.x - n, this.y, this.z);
  }
  center() {
    return { x: this.x + 0.5, y: this.y + 0.5, z: this.z + 0.5 };
  }
  bottomCenter() {
    return { x: this.x + 0.5, y: this.y, z: this.z + 0.5 };
  }
  setPermutation(perm) {
    this.dimension.setBlockPermutation(this.location, perm);
  }
  setType(id) {
    this.dimension.setBlockType(this.location, id);
  }
  getItemStack(amount = 1) {
    if (this.isAir || this.isLiquid) return undefined;
    return new ItemStack(this.typeId.replace(/^minecraft:lit_/, "minecraft:"), amount);
  }
  getTags() {
    return [];
  }
  hasTag() {
    return false;
  }
  getRedstonePower() {
    return redstone.get(keyOf(this.dimension, this.x, this.y, this.z)) ?? 0;
  }
}

class Component {
  constructor(owner) {
    this.owner = owner;
  }
}

/** How fast somebody goes, one way or another. */
class Speed extends Component {
  constructor(owner, value) {
    super(owner);
    this.defaultValue = value;
    this.currentValue = value;
    this.effectiveMin = 0;
    this.effectiveMax = 3.4e38;
  }
  setCurrentValue(v) {
    if (!Number.isFinite(v) || v < 0) throw new Error("bad speed " + v);
    // (the game keeps these as single floats)
    this.currentValue = Math.fround(v);
    return true;
  }
  resetToDefaultValue() {
    this.currentValue = this.defaultValue;
  }
}

class Health extends Component {
  constructor(owner, max) {
    super(owner);
    this.own = max;
    this.value = max;
  }
  /** (a group may give it more) */
  get max() {
    return groupNow(this.owner, "minecraft:health")?.max ?? this.own;
  }
  set max(v) {
    this.own = v;
  }
  get currentValue() {
    return this.value;
  }
  get effectiveMax() {
    return this.max;
  }
  setCurrentValue(v) {
    if (!Number.isFinite(v)) throw new Error("bad health " + v);
    this.value = Math.max(0, Math.min(this.max, v));
    return true;
  }
  resetToMaxValue() {
    this.value = this.max;
  }
}

// In the real API `owner` is the shooter, which scripts may set, so the
// projectile entity itself is kept separately.
class Projectile {
  constructor(entity) {
    this.entity = entity;
    this.owner = undefined;
  }
  shoot(vel) {
    if (![vel.x, vel.y, vel.z].every(Number.isFinite)) throw new Error("bad shot");
    this.entity.velocity = { ...vel };
    this.entity.flying = true;
  }
}

/** A mob that can be tamed: to whom it is, and the event that taming it triggers. */
class Tameable extends Component {
  constructor(entity, def) {
    super(entity);
    this.entity = entity;
    this.def = def;
    this.tamedToPlayerId = undefined;
  }
  get isTamed() {
    return this.tamedToPlayerId !== undefined;
  }
  get tamedToPlayer() {
    return world.getAllPlayers().find((p) => p.id === this.tamedToPlayerId);
  }
  tame(player) {
    if (player?.typeId !== "minecraft:player") throw new Error("only a player can tame");
    if (this.isTamed) return false;
    this.tamedToPlayerId = player.id;
    if (this.def.tame_event?.event) this.entity.triggerEvent(this.def.tame_event.event);
    return true;
  }
}

class Equippable extends Component {
  constructor(owner) {
    super(owner);
    this.slots = { Mainhand: undefined };
  }
  /** The bag, if what's in this slot is what a player's picked in it (tests that want that: sim.oneHand). */
  bagFor(slot) {
    return sim.oneHand && slot === "Mainhand" && this.owner?.typeId === "minecraft:player" ? this.owner.components["minecraft:inventory"].container : undefined;
  }
  getEquipment(slot) {
    if (!EquipmentSlot[slot]) throw new Error("bad equipment slot " + slot);
    const bag = this.bagFor(slot);
    if (bag) return bag.getItem(this.owner.selectedSlotIndex);
    const it = this.slots[slot];
    return it?.clone ? it.clone() : it;
  }
  setEquipment(slot, item) {
    if (!EquipmentSlot[slot]) throw new Error("bad equipment slot " + slot);
    const bag = this.bagFor(slot);
    if (bag) bag.setItem(this.owner.selectedSlotIndex, item);
    else this.slots[slot] = item?.clone ? item.clone() : item;
    return true;
  }
  getEquipmentSlot(slot) {
    const self = this;
    return {
      get typeId() {
        return self.getEquipment(slot)?.typeId;
      },
      getItem: () => self.getEquipment(slot),
      setItem: (it) => self.setEquipment(slot, it),
    };
  }
}

const FAMILIES = {
  "zt:zombie_titan": ["zombie_titan", "titan", "zt_ally", "zombie", "undead", "monster", "mob"],
  "zt:zombie_minion": ["zombie_minion", "zt_ally", "zombie", "undead", "monster", "mob"],
  "zt:zombie_titan_corpse": ["zt_ally", "inanimate"],
  "zt:proto_ball": ["zt_ally", "projectile"],
  "zt:skeleton_titan": ["skeleton_titan", "titan", "zt_ally", "skeleton", "undead", "monster", "mob"],
  "zt:skeleton_minion": ["skeleton_minion", "zt_ally", "skeleton", "undead", "monster", "mob"],
  "zt:skeleton_titan_corpse": ["zt_ally", "inanimate"],
  "zt:titan_arrow": ["zt_ally", "projectile"],
  "zt:growth_serum": ["projectile"],
  "zt:creeper_titan": ["creeper_titan", "titan", "zt_ally", "creeper", "monster", "mob"],
  "zt:creeper_minion": ["creeper_minion", "zt_ally", "creeper", "monster", "mob"],
  "zt:creeper_titan_corpse": ["zt_ally", "inanimate"],
  "minecraft:creeper": ["creeper", "monster", "mob"],
  "minecraft:spider": ["spider", "arthropod", "monster", "mob"],
  "minecraft:cave_spider": ["cave_spider", "spider", "arthropod", "monster", "mob"],
  "minecraft:silverfish": ["silverfish", "arthropod", "monster", "mob"],
  "minecraft:player": ["player"],
  "minecraft:zombie": ["zombie", "monster", "mob"],
  "minecraft:skeleton": ["skeleton", "undead", "monster", "mob"],
  "minecraft:husk": ["zombie", "monster", "mob"],
  "minecraft:cow": ["cow", "mob"],
  "minecraft:villager_v2": ["villager", "mob"],
  "zt:figure": ["figure", "zt_figure", "monster", "mob"],
  "zt:seek": ["seek", "zt_seek", "monster", "mob"],
  "zt:figure_bar": ["zt_doors_bar", "zt_doors_prop", "inanimate"],
  "zt:seek_bar": ["zt_doors_bar", "zt_doors_prop", "inanimate"],
  "zt:figure_lure": ["zt_figure_lure", "zt_doors_prop", "inanimate"],
  "zt:hotel_door": ["zt_hotel_door", "zt_doors_prop", "inanimate"],
  "zt:library_book": ["zt_library_book", "zt_doors_prop", "inanimate"],
  "zt:library_paper": ["zt_library_paper", "zt_doors_prop", "inanimate"],
  "zt:library_lamp": ["zt_library_lamp", "zt_doors_prop", "inanimate"],
  "zt:chandelier": ["zt_chandelier", "zt_doors_prop", "inanimate"],
  "zt:seek_hand": ["zt_seek_hand", "zt_doors_prop", "inanimate"],
  "zt:seek_eye": ["zt_seek_eye", "zt_doors_prop", "inanimate"],
};
const DOORS_PROPS = new Set(["zt:figure_bar", "zt:seek_bar", "zt:figure_lure", "zt:hotel_door", "zt:library_book",
  "zt:library_paper", "zt:library_lamp", "zt:chandelier", "zt:seek_hand", "zt:seek_eye"]);
const HEALTH = {
  "zt:zombie_titan": 20000, "zt:zombie_minion": 30, "zt:zombie_titan_corpse": 1, "minecraft:player": 20, "minecraft:zombie": 20,
  "minecraft:villager_v2": 20, "zt:skeleton_titan": 20000, "zt:skeleton_minion": 30, "zt:skeleton_titan_corpse": 1,
  "minecraft:skeleton": 20, "minecraft:husk": 20, "minecraft:cow": 10,
  "zt:creeper_titan": 25000, "zt:creeper_minion": 30, "zt:creeper_titan_corpse": 1, "minecraft:creeper": 20,
  "minecraft:spider": 16, "minecraft:cave_spider": 12, "minecraft:silverfish": 8,
  "zt:figure": 50000, "zt:seek": 1000, "zt:figure_bar": 100, "zt:seek_bar": 100, "zt:figure_lure": 1, "zt:hotel_door": 1,
  "zt:library_book": 1, "zt:library_paper": 1, "zt:library_lamp": 1, "zt:chandelier": 1, "zt:seek_hand": 1, "zt:seek_eye": 1,
  // the rest of the vanilla mobs the Player tests meet
  "minecraft:pig": 10, "minecraft:sheep": 8, "minecraft:chicken": 4, "minecraft:mooshroom": 10, "minecraft:rabbit": 3,
  "minecraft:stray": 20, "minecraft:drowned": 20, "minecraft:enderman": 40, "minecraft:blaze": 20, "minecraft:ghast": 10,
  "minecraft:zombie_pigman": 20, "minecraft:zombified_piglin": 20, "minecraft:piglin": 16, "minecraft:wither_skeleton": 20,
  "minecraft:magma_cube": 16, "minecraft:slime": 16, "minecraft:witch": 26, "minecraft:warden": 500, "minecraft:iron_golem": 100,
  "minecraft:ender_dragon": 200, "minecraft:ender_crystal": 1, "minecraft:shulker": 30, "minecraft:endermite": 8,
  "minecraft:piglin_brute": 50, "minecraft:hoglin": 40, "minecraft:zoglin": 40,
};
const PROPS = {
  "zt:zombie_titan": { "zt:anim": 0, "zt:moving": false, "zt:armed": true, "zt:enraged": false, "zt:birth": false, "zt:grow": 1 },
  "zt:zombie_titan_corpse": { "zt:armed": false },
  "zt:zombie_minion": { "zt:casting": false },
  "zt:skeleton_titan": { "zt:anim": 0, "zt:moving": false, "zt:stunned": false, "zt:enraged": false, "zt:birth": false, "zt:grow": 1 },
  "zt:skeleton_minion": { "zt:casting": false },
  "zt:creeper_titan": { "zt:anim": 0, "zt:moving": false, "zt:stunned": false, "zt:enraged": false, "zt:birth": false, "zt:grow": 1 },
  "zt:creeper_titan_corpse": { "zt:fuse": 0, "zt:enraged": false },
  "zt:creeper_minion": { "zt:casting": false },
  "zt:figure": { "zt:gait": 0, "zt:act": 0 },
  "zt:seek": { "zt:anim": 0 },
  "zt:hotel_door": { "zt:open": false, "zt:locked": false, "zt:guided": false, "zt:plate": 0, "zt:yaw": 0 },
  "zt:library_lamp": { "zt:fallen": false, "zt:yaw": 0 },
  "zt:library_book": { "zt:yaw": 0 },
  "zt:library_paper": { "zt:yaw": 0 },
  "zt:chandelier": { "zt:state": 0 },
  "zt:seek_hand": { "zt:anim": 0, "zt:yaw": 0 },
  "zt:seek_eye": { "zt:pair": false, "zt:size": 1.0, "zt:yaw": 0 },
};
const PROP_RANGES = { "zt:gait": [0, 2], "zt:act": [0, 4], "zt:plate": [0, 13], "zt:state": [0, 2], "zt:size": [0.4, 2.0],
  "zt:yaw": [-180, 180] };
// The pack's own entities, read from its files by run.mjs: these win over the tables above.
const ENTITIES = (() => {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), "entities.json"), "utf8"));
  } catch {
    return {};
  }
})();
for (const [id, def] of Object.entries(ENTITIES)) {
  FAMILIES[id] = def.families;
  if (def.health !== undefined) HEALTH[id] = def.health;
  PROPS[id] = Object.fromEntries(Object.entries(def.props).map(([k, p]) => {
    const fallback = { bool: false, int: p.range?.[0] ?? 0, float: p.range?.[0] ?? 0, enum: p.values?.[0] }[p.type];
    return [k, typeof p.default === typeof fallback ? p.default : fallback];
  }));
}
/** What a component of one of the pack's own entities is now: the last of its groups to have it wins, and then the entity itself. */
export function componentNow(e, id) {
  const def = ENTITIES[e.typeId];
  if (!def) return undefined;
  for (const g of [...(e.groups ?? [])].reverse()) if (def.groups?.[g]?.[id]) return def.groups[g][id];
  return def.base?.[id];
}
/** The same, of its groups alone. */
function groupNow(e, id) {
  const def = e?.groups?.size ? ENTITIES[e.typeId] : undefined;
  if (!def) return undefined;
  for (const g of [...e.groups].reverse()) if (def.groups?.[g]?.[id]) return def.groups[g][id];
  return undefined;
}
/** How much harm the blow does that a damage sensor is asked about, and what its health was. */
let blow;
/** The game's own mobs that fire doesn't hurt. */
const FIREPROOF = new Set(["blaze", "ghast", "magma_cube", "strider", "wither", "wither_skeleton", "zombie_pigman", "ender_dragon", "warden", "shulker",
  "zoglin", "vex", "creaking", "npc", "ender_crystal"].map((n) => "minecraft:" + n));
/** An entity's families, as they are now. */
const familiesOf = (e) => componentNow(e, "minecraft:type_family")?.family ?? FAMILIES[e.typeId] ?? [];
/** An effect somebody's under, if it hasn't run out yet. */
function feels(e, id) {
  const i = e.effectInfo?.[id];
  return i && !(i.until <= tickCounter) ? i : undefined;
}
/** Which groups an event gives an entity, and which it takes. */
function doEvent(e, d, other) {
  if (!d || (d.filters && !sensorFilter(d.filters, e, other))) return;
  const known = ENTITIES[e.typeId].groups ?? {};
  for (const g of [...(d.add?.component_groups ?? []), ...(d.remove?.component_groups ?? [])]) if (!known[g]) throw new Error(`${e.typeId} has no component group ${g}`);
  for (const g of d.remove?.component_groups ?? []) e.groups.delete(g);
  for (const g of d.add?.component_groups ?? []) {
    e.groups.delete(g);
    e.groups.add(g);
  }
  for (const [id, v] of Object.entries(d.set_property ?? {})) e.setProperty(id, v);
  for (const s of d.sequence ?? []) doEvent(e, s, other);
  if (d.randomize?.length) {
    let at = Math.random() * d.randomize.reduce((n, r) => n + (r.weight ?? 1), 0);
    doEvent(e, d.randomize.find((r) => (at -= r.weight ?? 1) < 0) ?? d.randomize[0], other);
  }
}

/** What somebody holds (with sim.oneHand that's what their bag has in the slot they've chosen). */
const inHand = (e) => (sim.oneHand ? e.components?.["minecraft:equippable"]?.getEquipment("Mainhand") : e.held)?.typeId;
/** Does a damage sensor filter pass? (the tests this pack uses; anything else is a mock gap) */
function sensorFilter(f, self, other) {
  if (!f) return true;
  if (Array.isArray(f)) return f.every((g) => sensorFilter(g, self, other));
  if (f.all_of) return f.all_of.every((g) => sensorFilter(g, self, other));
  if (f.any_of) return f.any_of.some((g) => sensorFilter(g, self, other));
  const subj = (f.subject ?? "self") === "other" ? other : self;
  let result;
  if (f.test === "is_family") result = !!subj && familiesOf(subj).includes(f.value);
  else if (f.test === "bool_property") result = !!subj && subj.props?.[f.domain] === (f.value ?? true);
  else if (f.test === "int_property") result = !!subj && subj.props?.[f.domain] === f.value;
  else if (f.test === "has_equipment") result = !!subj && f.domain === "hand" && inHand(subj) === f.value;
  else if (f.test === "has_component") result = !!subj && subj.hasComponent(f.value);
  else if (f.test === "is_variant") result = (subj?.getComponent("minecraft:variant")?.value ?? 0) === f.value;
  else if (f.test === "is_mark_variant") result = (subj?.getComponent("minecraft:mark_variant")?.value ?? 0) === f.value;
  else if (f.test === "is_skin_id") result = (subj?.getComponent("minecraft:skin_id")?.value ?? 0) === f.value;
  else if (f.test === "is_difficulty") result = world.difficulty.toLowerCase() === f.value;
  else if (f.test === "has_biome_tag") result = (sim.biomeTags ?? ["plains"]).includes(f.value);
  else if (f.test === "has_damage") result = f.value === "fatal" && !!blow && blow.amount >= blow.health;
  else throw new Error("mock damage sensor: no filter test " + f.test);
  return (f.operator ?? "==") === "!=" ? !result : result;
}
/**
 * An entity's damage sensor from its behaviour file: the first trigger whose cause and filters
 * match decides. Returns the damage dealt (0 when the trigger says it deals none).
 */
function sensed(self, amount, opts) {
  blow = { amount, health: self.components["minecraft:health"]?.currentValue ?? 0 };
  const cause = String(opts?.cause ?? "none").replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
  for (const t of ENTITIES[self.typeId]?.sensor ?? []) {
    if (t.cause && t.cause !== "all" && t.cause !== cause) continue;
    if (!sensorFilter(t.on_damage?.filters, self, opts?.damagingEntity)) continue;
    if (t.on_damage?.event) {
      self.events.push(t.on_damage.event);
      world.afterEvents.dataDrivenEntityTrigger.fire({ entity: self, eventId: t.on_damage.event, getModifiers: () => [] });
    }
    if (t.deals_damage === "no" || t.deals_damage === false) return 0;
    return amount * (t.damage_multiplier ?? 1);
  }
  return amount;
}

/** A property value the game would refuse, as an error message (or undefined). */
function badProperty(typeId, id, v) {
  const p = ENTITIES[typeId]?.props[id];
  if (!p) return undefined;
  if (p.type === "bool") return typeof v === "boolean" ? undefined : `${id} must be true or false`;
  if (p.type === "enum") return p.values.includes(v) ? undefined : `${id} has no value ${v}`;
  if (typeof v !== "number" || !Number.isFinite(v)) return `${id} must be a number`;
  if (p.type === "int" && !Number.isInteger(v)) return `${id} must be whole: ${v}`;
  if (p.range && (v < p.range[0] || v > p.range[1])) return `${id} out of range ${v}`;
  return undefined;
}

const PROJECTILES = new Set(["zt:proto_ball", "zt:titan_arrow", "zt:growth_serum", "minecraft:fireball", "minecraft:arrow", "minecraft:ender_pearl",
  "minecraft:small_fireball", "zt:spore_arrow", "zt:radioactive_shot", "zt:soul_shot"]);
/** Projectiles that fly straight and fade: how much they hurt (a Shroom Skeleton's arrow: nothing, it's swapped for a bullet). */
const STRAIGHT = { "minecraft:small_fireball": 5, "zt:spore_arrow": 0, "zt:radioactive_shot": 0, "zt:soul_shot": 0 };
/** A slingshot's shots: how they fall is said in their files, and what they do is the script's business. @type {Record<string, { gravity: number, inertia: number }>} */
const SLUNG = {};
for (const [id, def] of Object.entries(ENTITIES)) {
  if (!def.families.includes("sling_shot")) continue;
  SLUNG[id] = def.projectile;
  PROJECTILES.add(id);
}
/** The blocks on the way from one point to another, one after the other: which, which side of it that comes in by, and where. */
function* crossed(from, to) {
  const crossings = [];
  for (const [k, low, high] of [["x", Direction.West, Direction.East], ["y", Direction.Down, Direction.Up], ["z", Direction.North, Direction.South]]) {
    const d = to[k] - from[k];
    const [a, b] = [Math.floor(from[k]), Math.floor(to[k])];
    const way = Math.sign(d);
    for (let c = a; c !== b; c += way) crossings.push({ k, way, t: (c + (way > 0 ? 1 : 0) - from[k]) / d, face: way > 0 ? low : high });
  }
  crossings.sort((p, q) => p.t - q.t);
  const cell = { x: Math.floor(from.x), y: Math.floor(from.y), z: Math.floor(from.z) };
  for (const { k, way, t, face } of crossings) {
    cell[k] += way;
    yield { face, cell, at: { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t } };
  }
}
/** The first solid one of them. */
function entered(from, to, solid) {
  for (const c of crossed(from, to)) if (solid(c.cell)) return c;
  const cell = { x: Math.floor(to.x), y: Math.floor(to.y), z: Math.floor(to.z) };
  return solid(cell) ? { face: Direction.Up, cell, at: { ...to } } : undefined;
}
/**
 * Arrows (the Player tests): they fly, drop, stick in blocks and hurt what they hit. A blaze's
 * fireball flies straight (no gravity), burns what it hits for 5, sets it alight, and is gone.
 */
function arrowTick(dim, e) {
  const v = e.velocity;
  const fireball = e.typeId in STRAIGHT;
  const slung = SLUNG[e.typeId];
  if (fireball && tickCounter - (e.spawnTick ?? tickCounter) > 100) {
    e.valid = false;
    return;
  }
  const steps = Math.max(1, Math.ceil(Math.hypot(v.x, v.y, v.z) / 0.5));
  const owner = e.components["minecraft:projectile"]?.owner;
  for (let k = 0; k < steps; k++) {
    const was = e.location;
    e.location = { x: e.location.x + v.x / steps, y: e.location.y + v.y / steps, z: e.location.z + v.z / steps };
    const came = entered(was, e.location, (c) => collides(blockAt(dim, c.x, c.y, c.z), blockPerm(c.x, c.y, c.z, dim), dim, c.x, c.y, c.z));
    if (came) {
      e.flying = false;
      if (slung) e.location = came.at;
      if (!slung || !sim.untold) world.afterEvents.projectileHitBlock.fire({ projectile: e, dimension: dim, location: { ...e.location }, hitVector: { ...v }, source: owner,
        getBlockHit: () => ({ block: dim.getBlock(came.cell), face: came.face, faceLocation: { x: came.at.x - came.cell.x, y: came.at.y - came.cell.y, z: came.at.z - came.cell.z } }) });
      e.valid = false;
      return;
    }
    for (const t of dim.entities) {
      if (!t.valid || t === e || t === owner || !t.components["minecraft:health"] || t.typeId === "minecraft:item") continue;
      if (fireball && t.typeId === owner?.typeId) continue;
      const { w, h } = bodyBox(t);
      const l = t.location;
      if (Math.abs(e.location.x - l.x) <= w / 2 + 0.3 && Math.abs(e.location.z - l.z) <= w / 2 + 0.3 && e.location.y >= l.y - 0.3 && e.location.y <= l.y + h + 0.3) {
        e.flying = false;
        const dmg = slung ? 0 : fireball ? STRAIGHT[e.typeId] : e.mobDmg ?? Math.ceil(Math.hypot(v.x, v.y, v.z) * 2);
        // (a shot a shield stops sets nothing alight)
        const hurt = dmg > 0 && t.applyDamage(dmg, { cause: "projectile", damagingEntity: owner, damagingProjectile: e });
        if (e.typeId === "minecraft:small_fireball" && hurt && !FIRE_PROOF.has(t.typeId)) t.onFire = Math.max(t.onFire ?? 0, 5);
        if (!slung || !sim.untold) world.afterEvents.projectileHitEntity.fire({ projectile: e, dimension: dim, location: { ...e.location }, hitVector: { ...v }, source: owner, getEntityHit: () => ({ entity: t }) });
        e.valid = false;
        return;
      }
    }
  }
  if (slung) for (const k of ["x", "y", "z"]) v[k] = v[k] * slung.inertia - (k === "y" ? slung.gravity : 0);
  else if (!fireball) {
    v.x *= 0.99;
    v.z *= 0.99;
    v.y = v.y * 0.99 - 0.05;
  }
  if (e.location.y < dim.heightRange.min) e.valid = false;
}

/** What else can be ridden (the pack's own, and the game's that it adds to, say so in their files), and how high up. */
const RIDES = { "minecraft:minecart": 0.1, "minecraft:boat": 0.1, "minecraft:horse": 1.1 };
/** Who's up on somebody. */
class Seats extends Component {
  get seatCount() {
    return componentNow(this.owner, "minecraft:rideable")?.seat_count ?? 1;
  }
  getRiders() {
    this.owner.riders = (this.owner.riders ?? []).filter((r) => r.valid && r.mount === this.owner);
    return [...this.owner.riders];
  }
  addRider(r) {
    if (!r?.valid) throw new Error("nobody to ride");
    const wants = componentNow(this.owner, "minecraft:rideable")?.family_types;
    if (r === this.owner || this.getRiders().length >= this.seatCount || (wants && !wants.some((f) => familiesOf(r).includes(f)))) return false;
    if (r.mount?.valid) new Seats(r.mount).ejectRider(r);
    r.mount = this.owner;
    this.owner.riders.push(r);
    return true;
  }
  ejectRider(r) {
    if (r.mount === this.owner) r.mount = undefined;
    this.getRiders();
  }
  ejectRiders() {
    for (const r of this.getRiders()) this.ejectRider(r);
  }
}
/** The game's animals that can be led. */
const LEASHED = new Set(["cow", "mooshroom", "pig", "sheep", "chicken", "horse", "goat", "wolf", "cat", "rabbit"].map((n) => "minecraft:" + n));
class Leash extends Component {
  get isLeashed() {
    return !!this.holder?.valid;
  }
  get leashHolder() {
    return this.isLeashed ? this.holder : undefined;
  }
  get leashHolderEntityId() {
    return this.leashHolder?.id;
  }
  leashTo(holder) {
    if (!holder?.valid) throw new Error("nobody to hold the lead");
    this.holder = holder;
  }
  unleash() {
    this.holder = undefined;
  }
}

export class Entity {
  constructor(dim, typeId, loc) {
    this.id = String(nextId++);
    this.typeId = typeId;
    this.dimension = dim;
    this.location = { ...loc };
    this.rotation = { x: 0, y: 0 };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.valid = true;
    this.nameTag = "";
    this.props = { ...(PROPS[typeId] ?? {}) };
    this.dyn = {};
    this.groups = new Set();
    this.effects = [];
    this.damageTaken = 0;
    this.events = [];
    this.components = {};
    if (HEALTH[typeId]) this.components["minecraft:health"] = new Health(this, HEALTH[typeId]);
    if (PROJECTILES.has(typeId)) this.components["minecraft:projectile"] = new Projectile(this);
    if (ENTITIES[typeId]?.inventory) {
      this.components["minecraft:inventory"] = { container: new Container(ENTITIES[typeId].inventory), inventorySize: ENTITIES[typeId].inventory };
    }
    if (ENTITIES[typeId]?.tameable) this.components["minecraft:tameable"] = new Tameable(this, ENTITIES[typeId].tameable);
    if (HEALTH[typeId] && typeId !== "minecraft:player") this.components["minecraft:equippable"] = new Equippable(this);
    if (LEASHED.has(typeId)) this.components["minecraft:leashable"] = new Leash(this);
    this.tags = new Set();
    if (["zt:zombie_minion", "zt:skeleton_minion", "zt:creeper_minion", "zt:silverfish_minion", "zt:iron_golem_minion", "zt:necromancer_minion"].includes(typeId)) {
      this.components["minecraft:variant"] = { value: 0 };
    }
    this.knockbacks = [];
    this.isInWater = false;
    this.isSwimming = false;
    this.effectInfo = {};
  }
  get isValid() {
    return this.valid;
  }
  get isOnGround() {
    if (this.physOnGround !== undefined) return this.physOnGround;
    const l = this.location;
    if (Math.abs(l.y - Math.round(l.y)) > 0.01) return false;
    return new Block(this.dimension, Math.floor(l.x), Math.round(l.y) - 1, Math.floor(l.z))._solid;
  }
  getRotation() {
    return { ...this.rotation };
  }
  lookAt(t) {
    if (![t.x, t.y, t.z].every(Number.isFinite)) throw new Error("bad lookAt");
    const head = this.getHeadLocation();
    const dx = t.x - head.x;
    const dz = t.z - head.z;
    this.rotation = { x: (-Math.atan2(t.y - head.y, Math.hypot(dx, dz)) * 180) / Math.PI, y: (Math.atan2(-dx, dz) * 180) / Math.PI };
  }
  getEffects() {
    return Object.keys(this.effectInfo).map((id) => this.getEffect(id)).filter(Boolean);
  }
  extinguishFire() {
    this.onFire = 0;
    return true;
  }
  tryTeleport(loc, opts) {
    this.teleport(loc, opts);
    return true;
  }
  addTag(t) {
    this.tags.add(t);
    return true;
  }
  removeTag(t) {
    return this.tags.delete(t);
  }
  hasTag(t) {
    return this.tags.has(t);
  }
  getTags() {
    return [...this.tags];
  }
  setRotation(r) {
    if (!Number.isFinite(r.y) || !Number.isFinite(r.x)) throw new Error("bad rotation");
    this.rotation = { ...r };
  }
  getProperty(id) {
    if (!(id in this.props)) throw new Error(`${this.typeId} has no property ${id}`);
    return this.props[id];
  }
  setProperty(id, v) {
    if (!(id in this.props)) throw new Error(`${this.typeId} has no property ${id}`);
    const bad = badProperty(this.typeId, id, v);
    if (bad) throw new Error(`${this.typeId}: ${bad}`);
    if (typeof v !== typeof this.props[id]) throw new Error(`property ${id} type ${typeof v}`);
    if (id === "zt:anim" && (v < 0 || v > 15 || !Number.isInteger(v))) throw new Error("anim out of range " + v);
    if (["zt:yaw", "zt:plate", "zt:gait", "zt:act", "zt:state"].includes(id) && !Number.isInteger(v)) throw new Error(id + " must be whole: " + v);
    if ((id === "zt:grow" || id === "zt:fuse") && (v < 0 || v > 1)) throw new Error(id + " out of range " + v);
    // (the old table, for entities the pack's files don't describe)
    const range = ENTITIES[this.typeId] ? undefined : PROP_RANGES[id];
    if (range && (v < range[0] || v > range[1])) throw new Error(id + " out of range " + v);
    if (this.typeId === "zt:seek" && id === "zt:anim" && v > 3) throw new Error("seek anim out of range " + v);
    if (this.typeId === "zt:seek_hand" && id === "zt:anim" && v > 2) throw new Error("hand anim out of range " + v);
    this.props[id] = v;
  }
  getDynamicProperty(k) {
    return this.dyn[k];
  }
  setDynamicProperty(k, v) {
    this.dyn[k] = v;
  }
  triggerEvent(id) {
    const def = ENTITIES[this.typeId];
    if (def && !def.events.includes(id)) throw new Error(`${this.typeId} has no event ${id}`);
    this.events.push(id);
    if (def) doEvent(this, def.does?.[id]);
    if (def?.adds?.[id]?.includes("minecraft:is_tamed")) this.components["minecraft:is_tamed"] = {};
    world.afterEvents.dataDrivenEntityTrigger.fire({ entity: this, eventId: id, getModifiers: () => [] });
  }
  getComponent(id) {
    // the game gives a burning entity an onfire component
    if (id === "minecraft:onfire") return (this.onFire ?? 0) > 0 ? { onFireTicksRemaining: this.onFire * 20 } : undefined;
    if (id === "minecraft:type_family") {
      const fams = familiesOf(this);
      return { getTypeFamilies: () => [...fams], hasTypeFamily: (f) => fams.includes(f) };
    }
    if (id === "minecraft:variant" || id === "minecraft:mark_variant" || id === "minecraft:skin_id") return this.components[id] ?? componentNow(this, id);
    if (id === "minecraft:is_baby") return componentNow(this, id) ?? this.components[id];
    if (id === "minecraft:rideable" && !this.components[id]) return componentNow(this, id) || this.typeId in RIDES ? new Seats(this) : undefined;
    if (id === "minecraft:riding" && !this.components[id]) return this.mount?.valid ? { entityRidingOn: this.mount } : undefined;
    if (id === "minecraft:fire_immune") return componentNow(this, id) || FIREPROOF.has(this.typeId) ? {} : undefined;
    return this.components[id];
  }
  hasComponent(id) {
    return !!this.getComponent(id);
  }
  applyDamage(amount, opts) {
    if (!Number.isFinite(amount) || amount < 0) throw new Error("bad damage " + amount);
    const hp = this.components["minecraft:health"];
    if (!hp || sim.harmless?.has(String(opts?.cause))) return false;
    // the pack's own entities: their damage sensors, read from their behaviour files
    if (ENTITIES[this.typeId]) {
      amount = sensed(this, amount, opts);
      if (amount <= 0) return false;
    }
    if (familiesOf(this).includes("zt_ally") && opts?.damagingEntity && familiesOf(opts.damagingEntity).includes("zt_ally")) return false;
    if (feels(this, "fire_resistance") && /fire|lava/.test(String(opts?.cause))) return false;
    // worn armour takes the edge off blows, arrows and blasts, as in the game
    if (/entityAttack|projectile|Explosion/.test(String(opts?.cause))) {
      const eq = this.components["minecraft:equippable"];
      let armor = 0;
      for (const slot of ["Head", "Chest", "Legs", "Feet"]) {
        const m = /^minecraft:(leather|chainmail|iron|golden|diamond|netherite)_(helmet|chestplate|leggings|boots)$/.exec(eq?.getEquipment(slot)?.typeId ?? "");
        if (m) armor += ({ leather: [1, 3, 2, 1], chainmail: [2, 5, 4, 1], iron: [2, 6, 5, 2], golden: [2, 5, 3, 1], diamond: [3, 8, 6, 3], netherite: [3, 8, 6, 3] })[m[1]][["helmet", "chestplate", "leggings", "boots"].indexOf(m[2])];
      }
      if (armor) amount *= 1 - Math.min(20, Math.max(armor / 5, armor - amount / 2)) / 25;
    }
    // Resistance: a fifth off for each of its levels, as long as it lasts
    if (feels(this, "resistance") && !/void|starve|override|selfDestruct|none/.test(String(opts?.cause))) {
      amount *= Math.max(0, 1 - 0.2 * (this.effectInfo.resistance.amplifier + 1));
    }
    // (the Player tests) hurt a moment ago: half a second in which only a harder blow counts,
    // and then only by what it's harder
    if (sim.mobs && (MOB_AI[this.typeId] || BODIES.has(this.typeId)) && !/fire|lava|void|fall|override/.test(String(opts?.cause))) {
      if (tickCounter - (this.hurtTick ?? -99) < 10) {
        if (amount <= this.hurtBy) return false;
        const more = amount - this.hurtBy;
        this.hurtBy = amount;
        amount = more;
      } else {
        this.hurtTick = tickCounter;
        this.hurtBy = amount;
      }
    }
    this.damageTaken += amount;
    if (opts?.damagingEntity && opts.damagingEntity !== this) this.angryAt = opts.damagingEntity;
    hp.setCurrentValue(hp.currentValue - amount);
    world.afterEvents.entityHurt.fire({ hurtEntity: this, damage: amount, damageSource: { cause: opts?.cause, damagingEntity: opts?.damagingEntity, damagingProjectile: opts?.damagingProjectile } });
    if (hp.currentValue <= 0 && this.valid && !this.dead) {
      this.dead = true;
      dropLoot(this, opts?.damagingEntity);
      if (this.typeId === "minecraft:ender_dragon") dragonDied(this.dimension);
      if (this.typeId === "minecraft:ender_crystal") this.dimension.createExplosion(this.location, 6, { source: this });
      world.afterEvents.entityDie.fire({ deadEntity: this, damageSource: { cause: opts?.cause, damagingEntity: opts?.damagingEntity } });
      if (this.typeId !== "minecraft:player") this.valid = false;
    }
    return true;
  }
  kill() {
    const hp = this.components["minecraft:health"];
    if (hp && hp.currentValue > 0) {
      hp.setCurrentValue(0);
      if (!this.dead) {
        this.dead = true;
        world.afterEvents.entityDie.fire({ deadEntity: this, damageSource: { cause: "override" } });
      }
    }
    if (this.typeId !== "minecraft:player") this.valid = false;
    return true;
  }
  teleport(loc, opts) {
    if (![loc.x, loc.y, loc.z].every(Number.isFinite)) throw new Error("bad teleport");
    if (!this.valid) throw new Error("teleport of removed entity");
    log.teleports.push({ id: this.id, typeId: this.typeId, tick: tickCounter, age: tickCounter - (this.spawnTick ?? 0),
      jump: Math.hypot(loc.x - this.location.x, loc.y - this.location.y, loc.z - this.location.z) });
    this.location = { x: loc.x, y: loc.y, z: loc.z };
    if (opts?.dimension && opts.dimension !== this.dimension) {
      this.dimension.entities = this.dimension.entities.filter((e) => e !== this);
      this.dimension = opts.dimension;
      opts.dimension.entities.push(this);
    }
    if (opts?.rotation) this.rotation = { ...opts.rotation };
    if (opts?.facingLocation) {
      const d = { x: opts.facingLocation.x - loc.x, z: opts.facingLocation.z - loc.z };
      this.rotation = { x: 0, y: (Math.atan2(-d.x, d.z) * 180) / Math.PI };
    }
  }
  getVelocity() {
    // (sim.groundVyHidden: as some engines do, a body standing on the ground reads no fall speed,
    // though gravity is still pulling it down; a jump worked out from it comes out short)
    if (sim.groundVyHidden && this.physOnGround) return { x: this.velocity.x, y: 0, z: this.velocity.z };
    return { ...this.velocity };
  }
  setOnFire(seconds) {
    this.onFire = seconds;
    return true;
  }
  applyKnockback(h, v) {
    if (![h.x, h.z, v].every(Number.isFinite)) throw new Error("bad knockback");
    this.knockbacks.push({ x: h.x, z: h.z, y: v, tick: tickCounter });
    // with bodies simulated (the Player tests), a knock moves them
    if (sim.mobs && (MOB_AI[this.typeId] || BODIES.has(this.typeId))) {
      this.velocity.x = this.velocity.x / 2 + h.x;
      this.velocity.z = this.velocity.z / 2 + h.z;
      this.velocity.y = Math.max(this.velocity.y, v);
      // (it can't steer till it lands)
      this.knockedAt = tickCounter;
    }
  }
  applyImpulse(v) {
    if (![v.x, v.y, v.z].every(Number.isFinite)) throw new Error("bad impulse");
    if (this.typeId === "minecraft:player") throw new Error("applyImpulse on player");
    this.velocity.x += v.x;
    this.velocity.y += v.y;
    this.velocity.z += v.z;
  }
  clearVelocity() {
    this.velocity = { x: 0, y: 0, z: 0 };
  }
  addEffect(id, dur, o) {
    if (!Number.isFinite(dur) || dur <= 0) throw new Error("bad effect duration " + dur);
    this.effects.push(id);
    this.effectInfo[id] = { duration: dur, amplifier: o?.amplifier ?? 0, until: tickCounter + dur };
  }
  removeEffect(id) {
    const had = id in this.effectInfo;
    delete this.effectInfo[id];
    this.effects = this.effects.filter((e) => e !== id);
    return had;
  }
  getEffect(id) {
    const e = feels(this, id);
    return e && { typeId: id, isValid: true, amplifier: e.amplifier, duration: e.until === undefined ? e.duration : e.until - tickCounter };
  }
  getEntitiesFromViewDirection(opts) {
    const from = this.getHeadLocation();
    const dir = this.getViewDirection();
    const max = opts?.maxDistance ?? 64;
    const out = [];
    for (const e of this.dimension.entities) {
      if (!e.valid || e === this || e.typeId === "minecraft:item") continue;
      const box = bodyBox(e);
      for (let d = 0; d <= max; d += 0.25) {
        const p = { x: from.x + dir.x * d, y: from.y + dir.y * d, z: from.z + dir.z * d };
        if (Math.abs(p.x - e.location.x) <= box.w / 2 && Math.abs(p.z - e.location.z) <= box.w / 2 && p.y >= e.location.y && p.y <= e.location.y + box.h) {
          out.push({ entity: e, distance: d });
          break;
        }
      }
    }
    return out.sort((a, b) => a.distance - b.distance);
  }
  getBlockFromViewDirection(opts) {
    const from = this.getHeadLocation();
    const dir = this.getViewDirection();
    return this.dimension.getBlockFromRay(from, dir, opts);
  }
  remove() {
    this.valid = false;
  }
  matches(opts) {
    if (opts.families) return opts.families.every((f) => familiesOf(this).includes(f));
    return true;
  }
  getHeadLocation() {
    return { x: this.location.x, y: this.location.y + 1.62, z: this.location.z };
  }
  getViewDirection() {
    const yaw = (this.rotation.y * Math.PI) / 180;
    return { x: -Math.sin(yaw), y: 0, z: Math.cos(yaw) };
  }
  playAnimation(a, o) {
    if (typeof a !== "string" || !a.startsWith("animation.")) throw new Error("bad animation " + a);
    log.animations.push([this.id, a, tickCounter]);
  }
  runCommand(cmd) {
    log.commands.push(cmd);
    return { successCount: 1 };
  }
}

export class Player extends Entity {
  constructor(dim, loc) {
    super(dim, "minecraft:player", loc);
    this.name = "Steve";
    this.gameMode = GameMode.Survival;
    this.isSneaking = false;
    this.isSprinting = false;
    this.isJumping = false;
    this.isFlying = false;
    this.isGliding = false;
    this.selectedSlotIndex = 0;
    this.level = 0;
    this.music = null;
    this.permissions = {};
    this.cameraLog = [];
    const self = this;
    this.camera = {
      isValid: true,
      setCamera(preset, opts) {
        if (preset !== "minecraft:free") throw new Error("unknown camera preset " + preset);
        self.cameraLog.push(["set", opts?.facingEntity ? "entity" : "location"]);
        self.cameraOn = true;
      },
      clear() {
        self.cameraLog.push(["clear"]);
        self.cameraOn = false;
      },
      fade(o) {
        self.cameraLog.push(["fade"]);
      },
    };
    this.inputPermissions = {
      setPermissionCategory(cat, on) {
        self.permissions[cat] = on;
      },
      isPermissionCategoryEnabled(cat) {
        return self.permissions[cat] !== false;
      },
    };
    this.cooldowns = {};
    this.xp = 0;
    this.components["minecraft:equippable"] = new Equippable(this);
    this.components["minecraft:inventory"] = { container: new Container(36) };
    this.components["minecraft:underwater_movement"] = new Speed(this, 0.02);
    this.hud = "Reset";
    this.onScreenDisplay = {
      setActionBar: (t) => {
        log.messages.push("[actionbar] " + t);
        for (const line of t.split("\n")) if (line.replace(/§./g, "").length > 48) tooWide.add(line);
      },
      setTitle: (t, o) => log.messages.push("[title] " + t + (o?.subtitle ? " / " + o.subtitle : "")),
      setHudVisibility: (v) => {
        if (v !== "Hide" && v !== "Reset") throw new Error("bad hud visibility " + v);
        this.hud = v;
      },
      resetHudElementsVisibility: () => {
        this.hud = "Reset";
      },
    };
  }
  get held() {
    return this.components["minecraft:equippable"].slots.Mainhand;
  }
  getGameMode() {
    return this.gameMode;
  }
  setGameMode(m) {
    if (!Object.values(GameMode).includes(m)) throw new Error("bad game mode " + m);
    this.gameMode = m;
  }
  playMusic(id, o) {
    if (typeof id !== "string") throw new Error("bad music");
    this.music = id;
  }
  stopMusic() {
    this.music = null;
  }
  playSound(id, o) {
    log.sounds.push(id);
  }
  respawn(loc) {
    const hp = this.components["minecraft:health"];
    hp.resetToMaxValue();
    this.dead = false;
    this.damageTaken = 0;
    if (loc) this.location = { ...loc };
    world.afterEvents.playerSpawn.fire({ player: this, initialSpawn: false });
  }
  sendMessage(t) {
    log.messages.push(t);
  }
  startItemCooldown(c, t) {
    this.cooldowns[c] = t;
  }
  getItemCooldown(c) {
    return this.cooldowns[c] ?? 0;
  }
  playAnimation(a, o) {
    if (typeof a !== "string" || !a.startsWith("animation.")) throw new Error("bad animation " + a);
    log.commands.push("anim " + a);
    log.animations.push([this.id, a, tickCounter]);
  }
  /** A particle only this player sees. */
  spawnParticle(id, loc, vars) {
    if (![loc.x, loc.y, loc.z].every(Number.isFinite)) throw new Error("bad particle location " + id);
    log.particles.push(id);
    log.particleAt.push({ id, x: loc.x, y: loc.y, z: loc.z, vars: vars?.vars ?? {}, tick: tickCounter, player: this.id });
  }
  /** How an entity's property looks to this player alone. */
  setPropertyOverrideForEntity(e, id, v) {
    if (!e?.valid) throw new Error("override on a gone entity");
    if (!(id in (PROPS[e.typeId] ?? {}))) throw new Error(`${e.typeId} has no property ${id}`);
    const bad = badProperty(e.typeId, id, v);
    if (bad) throw new Error(bad);
    e.overrides ??= new Map();
    e.overrides.set(this.id + "|" + id, v);
  }
  removePropertyOverrideForEntity(e, id) {
    e.overrides?.delete(this.id + "|" + id);
  }
  addExperience(n) {
    this.xp += n;
    return this.xp;
  }
  addLevels(n) {
    if (!Number.isInteger(n)) throw new Error("levels must be whole: " + n);
    this.level = Math.max(0, this.level + n);
    return this.level;
  }
}

class Container {
  constructor(size) {
    this.size = size;
    this.slots = new Array(size).fill(undefined);
  }
  get isValid() {
    return true;
  }
  get emptySlotsCount() {
    return this.slots.filter((x) => !x).length;
  }
  _check(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.size) throw new Error("slot out of range " + i);
  }
  // as in the game, getItem hands out a copy: changes count only once set back
  getItem(i) {
    this._check(i);
    const it = this.slots[i];
    return it?.clone ? it.clone() : it;
  }
  setItem(i, item) {
    this._check(i);
    if (item && item.maxAmount !== undefined && item.amount > item.maxAmount) throw new Error(`${item.typeId} x${item.amount} is more than a stack`);
    this.slots[i] = item?.clone ? item.clone() : item;
  }
  /** Stacks onto matching stacks, then fills empty slots; returns what didn't fit. */
  addItem(item) {
    let left = item.amount;
    for (let i = 0; i < this.size && left > 0; i++) {
      const s = this.slots[i];
      if (s && s.isStackableWith?.(item)) {
        const n = Math.min(s.maxAmount - s.amount, left);
        if (n > 0) {
          s.amount += n;
          left -= n;
        }
      }
    }
    for (let i = 0; i < this.size && left > 0; i++) {
      if (this.slots[i]) continue;
      const n = Math.min(item.maxAmount ?? 64, left);
      const c = item.clone ? item.clone() : item;
      c.amount = n;
      this.slots[i] = c;
      left -= n;
    }
    if (left <= 0) return undefined;
    const rest = item.clone ? item.clone() : item;
    rest.amount = left;
    return rest;
  }
  getSlot(i) {
    this._check(i);
    const self = this;
    return {
      isValid: true,
      getItem: () => self.getItem(i),
      setItem: (it) => self.setItem(i, it),
      hasItem: () => !!self.slots[i],
      get typeId() {
        return self.slots[i]?.typeId;
      },
      get amount() {
        return self.slots[i]?.amount ?? 0;
      },
    };
  }
  transferItem(fromSlot, toContainer) {
    this._check(fromSlot);
    const it = this.slots[fromSlot];
    if (!it) return undefined;
    this.slots[fromSlot] = undefined;
    const left = toContainer.addItem(it);
    if (left) this.slots[fromSlot] = left;
    return left;
  }
  moveItem(fromSlot, toSlot, toContainer) {
    this._check(fromSlot);
    const it = this.slots[fromSlot];
    if (!it) return;
    const there = toContainer.slots[toSlot];
    if (there && !there.isStackableWith?.(it)) throw new Error("slot taken");
    if (there) {
      const n = Math.min(there.maxAmount - there.amount, it.amount);
      there.amount += n;
      it.amount -= n;
      if (it.amount <= 0) this.slots[fromSlot] = undefined;
    } else {
      toContainer.slots[toSlot] = it;
      this.slots[fromSlot] = undefined;
    }
  }
  swapItems(slot, otherSlot, otherContainer) {
    const a = this.slots[slot];
    this.slots[slot] = otherContainer.slots[otherSlot];
    otherContainer.slots[otherSlot] = a;
  }
  clearAll() {
    this.slots.fill(undefined);
  }
}

// ---------------------------------------------------------------- bodies (the Player tests)
const FLYERS = new Set(["minecraft:blaze", "minecraft:ender_dragon", "minecraft:ghast", "minecraft:phantom", "minecraft:ender_crystal",
  "minecraft:bat", "minecraft:allay", "minecraft:vex"]);
function bodyBox(e) {
  const c = e.groups?.size ? componentNow(e, "minecraft:collision_box") : ENTITIES[e.typeId]?.collision;
  if (c) return { w: c.width, h: c.height };
  if (e.typeId === "minecraft:item" || e.typeId === "minecraft:xp_orb") return { w: 0.25, h: 0.25 };
  if (e.typeId === "minecraft:player") return { w: 0.6, h: 1.8 };
  return { w: 0.6, h: MOB_HEIGHT[e.typeId] ?? 1.8 };
}
const MOB_HEIGHT = { "minecraft:spider": 0.9, "minecraft:cave_spider": 0.5, "minecraft:chicken": 0.8, "minecraft:cow": 1.4,
  "minecraft:pig": 0.9, "minecraft:sheep": 1.3, "minecraft:enderman": 2.9, "minecraft:creeper": 1.7, "minecraft:ender_crystal": 2 };
function cellsTouching(dim, e, test) {
  const { w, h } = bodyBox(e);
  const l = e.location;
  for (let x = Math.floor(l.x - w / 2 + 1e-6); x <= Math.floor(l.x + w / 2 - 1e-6); x++) {
    for (let y = Math.floor(l.y + 1e-6); y <= Math.floor(l.y + h - 1e-6); y++) {
      for (let z = Math.floor(l.z - w / 2 + 1e-6); z <= Math.floor(l.z + w / 2 - 1e-6); z++) {
        const id = blockAt(dim, x, y, z);
        if (test(id, x, y, z)) return true;
      }
    }
  }
  return false;
}
/** With sim.shapes, blocks that aren't whole cubes are as they are in the game: boxes in their own cell. */
const shapes = new Map();
const FULL = [[0, 0, 0, 1, 1, 1]];
const SHAPES = {
  path: [[0, 0, 0, 1, 15 / 16, 1]], bed: [[0, 0, 0, 1, 9 / 16, 1]], low: [[0, 0, 0, 1, 0.5, 1]], high: [[0, 0.5, 0, 1, 1, 1]],
  // (which way they climb: east, west, south, north)
  stairs: [[0.5, 0, 1, 1], [0, 0, 0.5, 1], [0, 0.5, 1, 1], [0, 0, 1, 0.5]].map(([x0, z0, x1, z1]) => [false, true].map((over) => [over ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1], [x0, over ? 0 : 0.5, z0, x1, over ? 0.5 : 1, z1]])),
};
function shapeOf(id, perm) {
  let k = shapes.get(id);
  if (k === undefined) shapes.set(id, k = /_slab$/.test(id) && !/double/.test(id) ? "slab" : /_stairs$/.test(id) ? "stairs" : /:(grass_path|farmland)$/.test(id) ? "path" : id === "minecraft:bed" ? "bed" : "");
  if (!k) return FULL;
  if (k === "slab") return perm?.getState?.("minecraft:vertical_half") === "top" ? SHAPES.high : SHAPES.low;
  if (k === "stairs") return SHAPES.stairs[perm?.getState?.("weirdo_direction") ?? 0][perm?.getState?.("upside_down_bit") ? 1 : 0];
  return SHAPES[k];
}
/** The boxes of solid blocks a body at a place would be in. */
function solidBoxes(dim, l, w, h) {
  const out = [];
  for (let x = Math.floor(l.x - w / 2 + 1e-7); x <= Math.floor(l.x + w / 2 - 1e-7); x++) for (let y = Math.floor(l.y + 1e-7); y <= Math.floor(l.y + h - 1e-7); y++) for (let z = Math.floor(l.z - w / 2 + 1e-7); z <= Math.floor(l.z + w / 2 - 1e-7); z++) {
    const id = blockAt(dim, x, y, z);
    const perm = blockPerm(x, y, z, dim);
    if (!collides(id, perm, dim, x, y, z)) continue;
    for (const b of shapeOf(id, perm)) {
      const q = { x0: x + b[0], y0: y + b[1], z0: z + b[2], x1: x + b[3], y1: y + b[4], z1: z + b[5] };
      if (l.x + w / 2 > q.x0 + 1e-7 && l.x - w / 2 < q.x1 - 1e-7 && l.y + h > q.y0 + 1e-7 && l.y < q.y1 - 1e-7 && l.z + w / 2 > q.z0 + 1e-7 && l.z - w / 2 < q.z1 - 1e-7) out.push(q);
    }
  }
  return out;
}
function moveAxisIn(dim, e, axis, d) {
  const { w, h } = bodyBox(e);
  const p = { ...e.location };
  p[axis] += d;
  const l = e.location;
  const within = (q) => l.x + w / 2 > q.x0 + 1e-4 && l.x - w / 2 < q.x1 - 1e-4 && l.z + w / 2 > q.z0 + 1e-4 && l.z - w / 2 < q.z1 - 1e-4 && l.y + h > q.y0 + 1e-4 && l.y < q.y1 - 1e-4;
  const hit = solidBoxes(dim, p, w, h).filter((q) => !within(q));
  for (const q of hit) {
    if (axis === "y") p.y = d > 0 ? Math.min(p.y, q.y0 - h) : Math.max(p.y, q.y1);
    else p[axis] = d > 0 ? Math.min(p[axis], q[axis + "0"] - w / 2) : Math.max(p[axis], q[axis + "1"] + w / 2);
  }
  e.location[axis] = p[axis];
  return hit.length > 0;
}
/** Moves a body along one axis, stopping at solid blocks; true if it hit one. */
function moveAxis(dim, e, axis, d) {
  if (!d) return false;
  if (sim.shapes) return moveAxisIn(dim, e, axis, d);
  const { w, h } = bodyBox(e);
  const p = { ...e.location };
  p[axis] += d;
  const x0 = Math.floor(p.x - w / 2 + 1e-7), x1 = Math.floor(p.x + w / 2 - 1e-7);
  const y0 = Math.floor(p.y + 1e-7), y1 = Math.floor(p.y + h - 1e-7);
  const z0 = Math.floor(p.z - w / 2 + 1e-7), z1 = Math.floor(p.z + w / 2 - 1e-7);
  let hit = false;
  let bound = d > 0 ? Infinity : -Infinity;
  // (as in the game: a block it's in already doesn't stop it)
  const l = e.location;
  const within = (x, y, z) => l.x + w / 2 > x + 1e-4 && l.x - w / 2 < x + 1 - 1e-4 && l.z + w / 2 > z + 1e-4 && l.z - w / 2 < z + 1 - 1e-4 && l.y + h > y + 1e-4 && l.y < y + 1 - 1e-4;
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        const id = blockAt(dim, x, y, z);
        if (!collides(id, blockPerm(x, y, z, dim), dim, x, y, z)) continue;
        if (within(x, y, z)) {
          if (e.typeId === "zt:player") sim.buried = (sim.buried ?? 0) + 1;
          continue;
        }
        hit = true;
        if (axis === "y") bound = d > 0 ? Math.min(bound, y - h) : Math.max(bound, y + 1);
        else if (axis === "x") bound = d > 0 ? Math.min(bound, x - w / 2) : Math.max(bound, x + 1 + w / 2);
        else bound = d > 0 ? Math.min(bound, z - w / 2) : Math.max(bound, z + 1 + w / 2);
      }
    }
  }
  if (hit) p[axis] = bound;
  e.location[axis] = p[axis];
  return hit;
}
function stepBody(dim, e) {
  const v = e.velocity;
  const inWater = cellsTouching(dim, e, (id) => WATER.has(id));
  const inLava = cellsTouching(dim, e, (id) => LAVA.has(id));
  const onLadder = cellsTouching(dim, e, (id) => /ladder|vine/.test(id));
  e.isInWater = inWater;
  e.isInLava = inLava;
  const flyer = FLYERS.has(e.typeId) || e.noGravity;
  if (onLadder && v.y < -0.15) v.y = -0.15;
  const y0 = e.location.y;
  // as the game does: move, then gravity (a jump of 0.42 rises 1.25 blocks)
  const hitY = moveAxis(dim, e, "y", v.y);
  const landed = hitY && v.y < 0;
  if (hitY) v.y = 0;
  if (!flyer) v.y -= inWater || inLava ? 0.02 : e.typeId === "minecraft:item" ? 0.04 : 0.08;
  const from = { ...e.location };
  let hitX = moveAxis(dim, e, "x", v.x);
  let hitZ = moveAxis(dim, e, "z", v.z);
  // up a block without a jump, for whoever's legs are long enough
  const step = hitX || hitZ ? componentNow(e, "minecraft:variable_max_auto_step")?.base_value ?? (sim.shapes ? 0.5625 : 0) : 0;
  if ((step >= 1 || sim.shapes) && step && (e.physOnGround || landed)) {
    const plain = { ...e.location };
    e.location = { ...from };
    moveAxis(dim, e, "y", Math.min(1, step));
    const [x, z] = [moveAxis(dim, e, "x", v.x), moveAxis(dim, e, "z", v.z)];
    moveAxis(dim, e, "y", from.y - e.location.y);
    if (Math.hypot(e.location.x - from.x, e.location.z - from.z) > Math.hypot(plain.x - from.x, plain.z - from.z) + 1e-4) [hitX, hitZ] = [x, z];
    else e.location = plain;
  }
  if (hitX) v.x = 0;
  if (hitZ) v.z = 0;
  e.blockedSideways = hitX || hitZ;
  // standing on something?
  const under = { ...e.location, y: e.location.y - 0.01 };
  const saved = e.location;
  e.location = under;
  const { w, h } = bodyBox(e);
  const ground = sim.shapes ? solidBoxes(dim, under, w, h).some((q) => q.y1 <= saved.y + 1e-4) : cellsTouching(dim, e, (id, x, y, z) => y < saved.y && collides(id, blockPerm(x, y, z, dim), dim, x, y, z));
  e.location = saved;
  e.physOnGround = landed || ground;
  if (!e.physOnGround && !inWater && e.location.y < y0) e.fallDist = (e.fallDist ?? 0) + (y0 - e.location.y);
  if (e.physOnGround || inWater || onLadder) {
    if ((e.fallDist ?? 0) > 3 && e.physOnGround && !inWater && !flyer && e.typeId !== "minecraft:item") {
      e.applyDamage(Math.floor(e.fallDist - 3), { cause: "fall" });
    }
    e.fallDist = 0;
  }
  if (inWater || inLava) {
    v.x *= 0.8;
    v.y *= 0.8;
    v.z *= 0.8;
  } else if (flyer) {
    v.x *= 0.91;
    v.y *= 0.91;
    v.z *= 0.91;
  } else {
    v.y *= 0.98;
    const f = e.physOnGround ? 0.546 : 0.91;
    v.x *= f;
    v.z *= f;
  }
  if (inLava && e.typeId !== "minecraft:item") {
    e.onFire = 15;
    if (!feels(e, "fire_resistance") && tickCounter % 10 === 0) e.applyDamage(4, { cause: "lava" });
  }
  if (e.typeId !== "minecraft:item" && cellsTouching(dim, e, (id) => /^minecraft:(fire|soul_fire)$/.test(id))) e.onFire = Math.max(e.onFire ?? 0, 8);
  if ((e.onFire ?? 0) > 0) {
    if (inWater) e.onFire = 0;
    else if (tickCounter % 20 === 0) {
      e.onFire--;
      if (!feels(e, "fire_resistance") && e.typeId !== "minecraft:item" && !FIRE_PROOF.has(e.typeId)) e.applyDamage(1, { cause: "fireTick" });
    }
  }
  if (e.location.y < dim.heightRange.min - 64 && e.valid) e.applyDamage(1000, { cause: "void" });
}
const FIRE_PROOF = new Set(["minecraft:blaze", "minecraft:ender_dragon", "minecraft:magma_cube", "minecraft:wither_skeleton",
  "minecraft:zombie_pigman", "minecraft:zombified_piglin", "minecraft:ghast", "minecraft:strider"]);

// ---------------------------------------------------------------- mobs (sim.mobs)
// (from the game's behaviour files: a movement of m makes m * m / 0.454 blocks a tick)
const MOB_AI = {
  "minecraft:zombie": { kind: "melee", speed: 0.115, dmg: 3, reach: 1.7 },
  "minecraft:husk": { kind: "melee", speed: 0.115, dmg: 3, reach: 1.7 },
  "minecraft:spider": { kind: "melee", speed: 0.195, dmg: 2, reach: 1.7, leaps: true },
  "minecraft:cave_spider": { kind: "melee", speed: 0.195, dmg: 2, reach: 1.5, leaps: true },
  "minecraft:skeleton": { kind: "ranged", speed: 0.135, dmg: 3, range: 15, cooldown: 60 },
  "minecraft:stray": { kind: "ranged", speed: 0.135, dmg: 3, range: 15, cooldown: 60 },
  "minecraft:creeper": { kind: "creeper", speed: 0.125 },
  // as its behaviour file has it: bursts of three fireballs 0.3 s apart every 3 to 5 s, and a
  // hit (6) when something is within 2 blocks
  "minecraft:blaze": { kind: "blaze", speed: 0.05, dmg: 6, range: 24, cooldown: 60, hover: 3 },
  "minecraft:enderman": { kind: "neutral", speed: 0.15, dmg: 7, reach: 2.2 },
  "minecraft:zombie_pigman": { kind: "neutral", speed: 0.12, dmg: 5, reach: 1.7 },
  "minecraft:zombified_piglin": { kind: "neutral", speed: 0.12, dmg: 5, reach: 1.7 },
  "minecraft:piglin": { kind: "neutral", speed: 0.1, dmg: 5, reach: 1.7 },
  "minecraft:wither_skeleton": { kind: "melee", speed: 0.12, dmg: 8, reach: 2 },
  "zt:mini_shard": { kind: "melee", speed: 0.185, dmg: 4, reach: 1.7 },
  "zt:soul_mini_shard": { kind: "melee", speed: 0.225, dmg: 7, reach: 1.8 },
  "zt:trite": { kind: "melee", speed: 0.225, dmg: 6, reach: 1.5, leaps: true },
  "zt:astaroth": { kind: "melee", speed: 0.127, dmg: 12, reach: 2.6 },
  "minecraft:cow": { kind: "passive" },
  "minecraft:pig": { kind: "passive" },
  "minecraft:sheep": { kind: "passive" },
  "minecraft:chicken": { kind: "passive" },
  "minecraft:villager_v2": { kind: "passive" },
  "minecraft:ender_dragon": { kind: "dragon" },
};
const MOB_LOOT = {
  "minecraft:cow": [["minecraft:beef", 1, 3], ["minecraft:leather", 0, 2]],
  "minecraft:pig": [["minecraft:porkchop", 1, 3]],
  "minecraft:sheep": [["minecraft:mutton", 1, 2], ["minecraft:white_wool", 1, 1]],
  "minecraft:chicken": [["minecraft:chicken", 1, 1], ["minecraft:feather", 0, 2]],
  "minecraft:zombie": [["minecraft:rotten_flesh", 0, 2]],
  "minecraft:husk": [["minecraft:rotten_flesh", 0, 2]],
  "minecraft:skeleton": [["minecraft:bone", 0, 2], ["minecraft:arrow", 0, 2]],
  "minecraft:spider": [["minecraft:string", 0, 2]],
  "minecraft:creeper": [["minecraft:gunpowder", 0, 2]],
  "minecraft:enderman": [["minecraft:ender_pearl", 0, 1]],
  "minecraft:wither_skeleton": [["minecraft:coal", 0, 1], ["minecraft:bone", 0, 2]],
};
function dropLoot(e, killer) {
  if (!sim.items) return;
  const table = MOB_LOOT[e.typeId] ?? [];
  // blaze rods only drop for a player (killed_by_player_or_pets)
  const rods = e.typeId === "minecraft:blaze" && killer?.typeId === "minecraft:player" ? [["minecraft:blaze_rod", 0, 1]] : [];
  for (const [id, lo, hi] of [...table, ...rods]) {
    const n = lo + Math.floor(Math.random() * (hi - lo + 1));
    if (n > 0) e.dimension.spawnItem(new ItemStack(id, n), { ...e.location, y: e.location.y + 0.5 });
  }
}
function playerTargets(dim, e, range) {
  let best;
  let bestD = range;
  for (const t of dim.entities) {
    if (!t.valid || t === e || !(familiesOf(t).includes("player") || (sim.folk && PREY_ON.has(e.typeId) && /villager|iron_golem/.test(t.typeId)))) continue;
    if (t.typeId === "minecraft:player" && (t.gameMode === "Creative" || t.gameMode === "Spectator" || t.dead)) continue;
    const d = Math.hypot(t.location.x - e.location.x, t.location.y - e.location.y, t.location.z - e.location.z);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}
const PREY_ON = new Set(["minecraft:zombie", "minecraft:husk", "minecraft:pillager", "minecraft:vindicator"]);
/** Undead that burn in sunlight (a husk doesn't). */
const SUN_BURNS = new Set(["minecraft:zombie", "minecraft:skeleton", "minecraft:stray", "minecraft:drowned", "minecraft:zombie_villager",
  "minecraft:zombie_villager_v2", "minecraft:phantom"]);
/** Nothing that blocks the sky above a spot (leaves shade as well as solid blocks do). */
function underSky(dim, x, y, z) {
  for (let yy = Math.floor(y) + 2; yy < Math.min(dim.heightRange.max, Math.floor(y) + 60); yy++) {
    const id = blockAt(dim, x, yy, z);
    if (id === "minecraft:air" || PASSABLE.test(id)) continue;
    return false;
  }
  return true;
}
/** Can a mob at `from` see `to` (nothing solid between)? */
function lineOfSight(dim, from, to) {
  const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  for (let k = 0.5; k < d - 0.5; k += 0.25) {
    const x = from.x + ((to.x - from.x) * k) / d;
    const y = from.y + ((to.y - from.y) * k) / d;
    const z = from.z + ((to.z - from.z) * k) / d;
    const id = blockAt(dim, Math.floor(x), Math.floor(y), Math.floor(z));
    if (id !== "minecraft:air" && !PASSABLE.test(id)) return false;
  }
  return true;
}
/**
 * The way a mob on foot takes round what's between it and its target, as the game's mobs find one:
 * the places to go through, nearest first (to the nearest place it can get to, if not all the way).
 */
function mobWay(dim, e, target) {
  const open = (x, y, z) => {
    const id = blockAt(dim, x, y, z);
    return id === "minecraft:air" || PASSABLE.test(id);
  };
  const wet = (x, y, z) => /water|lava/.test(blockAt(dim, x, y, z));
  const floor = (x, y, z) => !open(x, y, z) && !wet(x, y, z);
  const at = { x: Math.floor(e.location.x), y: Math.floor(e.location.y + 0.4), z: Math.floor(e.location.z) };
  const to = { x: Math.floor(target.location.x), y: Math.floor(target.location.y + 0.4), z: Math.floor(target.location.z) };
  const from = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  from.set(key(at.x, at.y, at.z), null);
  let edge = [at];
  let best = at;
  let bestD = Infinity;
  while (edge.length && from.size < 700) {
    const next = [];
    for (const n of edge) {
      const d = Math.hypot(n.x - to.x, (n.y - to.y) * 1.5, n.z - to.z);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
      if (d < 1.1) {
        next.length = 0;
        edge = [];
        break;
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = n.x + dx;
        const z = n.z + dz;
        let y;
        if (!open(x, n.y + 1, z)) continue;
        if (floor(x, n.y, z)) {
          if (!open(x, n.y + 2, z) || !open(n.x, n.y + 2, n.z)) continue;
          y = n.y + 1;
        } else if (!open(x, n.y, z)) continue;
        else {
          let down = 0;
          while (down <= 3 && open(x, n.y - 1 - down, z)) down++;
          if (down > 3 || !floor(x, n.y - 1 - down, z)) continue;
          y = n.y - down;
        }
        const k = key(x, y, z);
        if (from.has(k)) continue;
        from.set(k, n);
        next.push({ x, y, z });
      }
    }
    edge = next;
  }
  const way = [];
  for (let n = best; n; n = from.get(key(n.x, n.y, n.z))) way.unshift(n);
  return way.slice(1);
}
function mobTick(dim, e) {
  const ai = MOB_AI[e.typeId];
  if (!ai || e.dead) return;
  e.cool = Math.max(0, (e.cool ?? 0) - 1);
  // by day, out under the sky, the undead burn
  if (SUN_BURNS.has(e.typeId) && !sim.noSunBurn && dim.id === "minecraft:overworld" && tickCounter % 20 === 0 && !e.isInWater) {
    const t = world.timeOfDay % 24000;
    if (t < 12500 && underSky(dim, Math.floor(e.location.x), e.location.y, Math.floor(e.location.z))) e.onFire = Math.max(e.onFire ?? 0, 8);
  }
  if (ai.kind === "dragon") return dragonTick(dim, e);
  if (ai.kind === "passive") {
    // (a smart villager's own ways are held back: villager_v2.json's zt:smart)
    if (e.groups?.has("zt:smart")) return;
    if (tickCounter % 60 === 0) e.wander = { x: (Math.random() - 0.5) * 0.08, z: (Math.random() - 0.5) * 0.08 };
    if (e.wander) {
      e.velocity.x = e.wander.x;
      e.velocity.z = e.wander.z;
    }
    return;
  }
  // a shooter doesn't fire the moment it appears
  if (e.cool === 0 && e.firstShot === undefined && ai.cooldown) {
    e.firstShot = true;
    e.cool = 10 + Math.floor(Math.random() * ai.cooldown);
  }
  let target;
  if (ai.kind === "neutral") {
    target = e.angryAt && e.angryAt.valid ? e.angryAt : undefined;
  } else target = playerTargets(dim, e, 16);
  if (!target) return;
  const dx = target.location.x - e.location.x;
  const dz = target.location.z - e.location.z;
  const dy = target.location.y - e.location.y;
  const d = Math.hypot(dx, dy, dz);
  const flat = Math.hypot(dx, dz) || 1;
  e.rotation = { x: 0, y: (Math.atan2(-dx, dz) * 180) / Math.PI };
  if (ai.kind === "blaze") return blazeTick(dim, e, ai, target, d);
  // knocked back: it flies till it lands
  if (e.knockedAt !== undefined) {
    if (e.physOnGround && tickCounter - e.knockedAt > 2) e.knockedAt = undefined;
    else if (tickCounter - e.knockedAt > 30) e.knockedAt = undefined;
  }
  const flying = e.knockedAt !== undefined;
  // an archer comes within range and in sight of what it's after, and stands there to shoot (on
  // Bedrock it makes no attempt to get out of the way; `sim.shyArchers`: it gives ground like Java's)
  const sees = ai.kind === "ranged" && lineOfSight(dim, { x: e.location.x, y: e.location.y + 1.5, z: e.location.z }, { x: target.location.x, y: target.location.y + 1.4, z: target.location.z });
  const sp = ai.kind === "ranged" ? (!sees || d > ai.range - 3 ? ai.speed : sim.shyArchers && d < 4 ? -ai.speed / 2 : 0)
    : ai.kind === "creeper" && e.fuse > 0 ? 0 : d > (ai.reach ?? 1.2) * 0.8 ? ai.speed : 0;
  if (!flying) {
    let hx = dx / flat;
    let hz = dz / flat;
    if (sp > 0 && flat > 1.5) {
      // straight at it, unless something has stopped it or it can't see it: then the way round
      if (e.blockedSideways) e.held = (e.held ?? 0) + 1;
      if (tickCounter - (e.wayAt ?? -99) >= 20 && (e.held > 6 || e.way || !lineOfSight(dim, { x: e.location.x, y: e.location.y + 1.4, z: e.location.z }, { x: target.location.x, y: target.location.y + 1.4, z: target.location.z }))) {
        e.wayAt = tickCounter + Math.floor(Math.random() * 5);
        e.way = mobWay(dim, e, target);
        e.held = 0;
        if (e.way.length < 2) e.way = undefined;
      }
      while (e.way?.length && Math.hypot(e.way[0].x + 0.5 - e.location.x, e.way[0].z + 0.5 - e.location.z) < 0.35) e.way.shift();
      if (e.way && !e.way.length) e.way = undefined;
      if (e.way) {
        const wx = e.way[0].x + 0.5 - e.location.x;
        const wz = e.way[0].z + 0.5 - e.location.z;
        const w = Math.hypot(wx, wz) || 1;
        hx = wx / w;
        hz = wz / w;
      }
    }
    e.velocity.x = hx * sp;
    e.velocity.z = hz * sp;
    if (ai.hover !== undefined) e.velocity.y = Math.max(-0.08, Math.min(0.08, (target.location.y + ai.hover - e.location.y) * 0.05));
    else if (e.blockedSideways && e.physOnGround) e.velocity.y = 0.42;
    // a spider jumps at what it's after
    else if (ai.leaps && e.physOnGround && d > 2 && d < 4 && Math.random() < 0.1) {
      e.velocity.x = (dx / flat) * 0.4;
      e.velocity.z = (dz / flat) * 0.4;
      e.velocity.y = 0.4;
      e.knockedAt = tickCounter;
    }
  }
  if (ai.kind === "creeper") {
    // it lights its fuse within two and a half blocks, stands still while it hisses, and gives
    // up when what it's after gets six away (or out of its sight)
    const near = d < 6 && lineOfSight(dim, { x: e.location.x, y: e.location.y + 1.4, z: e.location.z }, { x: target.location.x, y: target.location.y + 1.4, z: target.location.z });
    if ((e.fuse ?? 0) > 0 ? near : d < 2.5 && near) e.fuse = (e.fuse ?? 0) + 1;
    else e.fuse = 0;
    if ((e.fuse ?? 0) >= 30) {
      dim.createExplosion(e.location, 3, { breaksBlocks: false, source: e });
      for (const v of [...dim.entities]) {
        if (!v.valid || v === e || !v.components["minecraft:health"]) continue;
        const r = Math.hypot(v.location.x - e.location.x, v.location.y - e.location.y, v.location.z - e.location.z);
        if (r >= 6) continue;
        const i = 1 - r / 6;
        v.applyDamage(Math.round(((i * i + i) / 2) * 42 + 1), { cause: "entityExplosion", damagingEntity: e });
      }
      e.valid = false;
    }
    return;
  }
  if (e.cool > 0) return;
  if (ai.kind === "ranged" && d <= ai.range) {
    // it has to see what it shoots at
    if (!sees) return;
    e.cool = ai.cooldown;
    // a real arrow at where its target is now (a little high, for the drop), its aim off a bit
    const from = { x: e.location.x, y: e.location.y + 1.5, z: e.location.z };
    const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.09;
    const to = { x: target.location.x, y: target.location.y + 1.1 + flat * 0.12, z: target.location.z };
    const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
    const v = { x: (to.x - from.x) / len + g(), y: (to.y - from.y) / len + g(), z: (to.z - from.z) / len + g() };
    const arrow = new Entity(dim, "minecraft:arrow", { x: from.x + v.x, y: from.y + v.y, z: from.z + v.z });
    arrow.spawnTick = tickCounter;
    arrow.mobDmg = ai.dmg;
    arrow.components["minecraft:projectile"].owner = e;
    arrow.components["minecraft:projectile"].shoot({ x: v.x * 1.6, y: v.y * 1.6, z: v.z * 1.6 });
    dim.entities.push(arrow);
  } else if (d <= (ai.reach ?? 1.7)) {
    e.cool = 20;
    // a blow throws it back
    if (target.applyDamage(ai.dmg, { cause: "entityAttack", damagingEntity: e }) && BODIES.has(target.typeId)) {
      target.velocity.x = target.velocity.x / 2 + (dx / flat) * 0.4;
      target.velocity.z = target.velocity.z / 2 + (dz / flat) * 0.4;
      target.velocity.y = Math.max(target.velocity.y, 0.36);
    }
  }
}
/**
 * A blaze: it hangs in the air a few blocks above its target, drifting in when it's far off;
 * bursts of three fireballs (each a real projectile that can miss, or be blocked) with seconds
 * between, and a hit for anything that comes within 2 blocks.
 */
function blazeTick(dim, e, ai, target, d) {
  const dx = target.location.x - e.location.x;
  const dz = target.location.z - e.location.z;
  const flat = Math.hypot(dx, dz) || 1;
  const sp = d > 12 ? ai.speed : d < 2 ? ai.speed : 0;
  e.wobble = (e.wobble ?? Math.random() * 6) + 0.02;
  e.velocity.x = (dx / flat) * sp + Math.cos(e.wobble) * 0.02;
  e.velocity.z = (dz / flat) * sp + Math.sin(e.wobble) * 0.02;
  e.velocity.y = Math.max(-0.08, Math.min(0.08, (target.location.y + ai.hover - e.location.y) * 0.05));
  if (e.cool > 0) return;
  if (d < 2) {
    e.cool = 20;
    target.applyDamage(ai.dmg, { cause: "entityAttack", damagingEntity: e });
    return;
  }
  if (d > ai.range) return;
  // a burst: three shots six ticks apart, then 60 to 100 ticks before the next
  e.burst = e.burst > 0 ? e.burst - 1 : 2;
  e.cool = e.burst > 0 ? 6 : 60 + Math.floor(Math.random() * 41);
  const from = { x: e.location.x, y: e.location.y + 1.2, z: e.location.z };
  const to = { x: target.location.x, y: target.location.y + 0.9, z: target.location.z };
  const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
  // its aim wanders a little (the behaviour file's uncertainty)
  const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.12;
  const dir = { x: (to.x - from.x) / len + g(), y: (to.y - from.y) / len + g(), z: (to.z - from.z) / len + g() };
  const n = Math.hypot(dir.x, dir.y, dir.z);
  const ball = new Entity(dim, "minecraft:small_fireball", { x: from.x + (dir.x / n) * 0.8, y: from.y + (dir.y / n) * 0.8, z: from.z + (dir.z / n) * 0.8 });
  ball.spawnTick = tickCounter;
  ball.components["minecraft:projectile"].owner = e;
  ball.components["minecraft:projectile"].shoot({ x: (dir.x / n) * 1.3, y: (dir.y / n) * 1.3, z: (dir.z / n) * 1.3 });
  dim.entities.push(ball);
  dim.playSound("mob.blaze.shoot", e.location);
}
/** The dragon circles the island, now and then perches on the fountain, and the crystals heal it. */
function dragonTick(dim, e) {
  e.noGravity = true;
  e.phaseT = (e.phaseT ?? 0) + 1;
  if (!e.phase) e.phase = "circle";
  if (e.phase === "circle") {
    e.angle = (e.angle ?? 0) + 0.03;
    const want = { x: Math.cos(e.angle) * 30, y: 80, z: Math.sin(e.angle) * 30 };
    e.velocity = { x: (want.x - e.location.x) * 0.2, y: (want.y - e.location.y) * 0.2, z: (want.z - e.location.z) * 0.2 };
    if (e.phaseT > 500) {
      e.phase = "perch";
      e.phaseT = 0;
    }
  } else {
    const want = { x: 0, y: 64, z: 0 };
    e.velocity = { x: (want.x - e.location.x) * 0.1, y: (want.y - e.location.y) * 0.1, z: (want.z - e.location.z) * 0.1 };
    if (e.phaseT % 40 === 20) {
      for (const t of dim.entities) {
        if (!t.valid || !familiesOf(t).includes("player")) continue;
        if (Math.hypot(t.location.x, t.location.z) < 7 && Math.abs(t.location.y - 64) < 6) t.applyDamage(6, { cause: "entityAttack", damagingEntity: e });
      }
    }
    if (e.phaseT > 260) {
      e.phase = "circle";
      e.phaseT = 0;
    }
  }
  if (tickCounter % 10 === 0) {
    const crystals = dim.entities.filter((c) => c.valid && c.typeId === "minecraft:ender_crystal");
    if (crystals.length) {
      const hp = e.components["minecraft:health"];
      hp.setCurrentValue(hp.currentValue + 1);
    }
  }
}
/** The dragon is dead: the exit portal lights up. */
function dragonDied(dim) {
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) placed.set(keyOf(dim, x, 63, z), new BlockPermutation("minecraft:end_portal", {}));
  placed.set(keyOf(dim, 0, 64, 0), new BlockPermutation("minecraft:bedrock", {}));
  placed.set(keyOf(dim, 96, 75, 0), new BlockPermutation("minecraft:end_gateway", {}));
}

// ---------------------------------------------------------------- portals (sim.portals)
function buildNetherPortal(dim, base) {
  const { x, y, z } = base;
  for (let dx = -1; dx <= 2; dx++) {
    for (let dy = -1; dy <= 3; dy++) {
      const frame = dx === -1 || dx === 2 || dy === -1 || dy === 3;
      placed.set(keyOf(dim, x + dx, y + dy, z), new BlockPermutation(frame ? "minecraft:obsidian" : "minecraft:portal", frame ? {} : { portal_axis: "x" }));
    }
  }
  for (let dx = -1; dx <= 2; dx++) for (let dz = -1; dz <= 1; dz++) {
    if (dz !== 0) placed.set(keyOf(dim, x + dx, y - 1, z + dz), new BlockPermutation("minecraft:obsidian", {}));
  }
}
function portalTick(dim, e) {
  if (e.typeId !== "zt:player" && e.typeId !== "minecraft:player") return;
  e.portalCool = Math.max(0, (e.portalCool ?? 0) - 1);
  const feet = blockAt(dim, e.location.x, e.location.y + 0.2, e.location.z);
  if (feet === "minecraft:portal") e.portalTicks = (e.portalTicks ?? 0) + 1;
  else e.portalTicks = 0;
  if (e.portalCool > 0) return;
  let to;
  let at;
  if (feet === "minecraft:portal" && e.portalTicks >= 80) {
    const toNether = dim.id === "minecraft:overworld";
    to = dims.get(toNether ? "nether" : "overworld");
    const k = toNether ? 1 / 8 : 8;
    const base = { x: Math.floor(e.location.x * k), y: toNether ? 40 : 70, z: Math.floor(e.location.z * k) };
    buildNetherPortal(to, base);
    at = { x: base.x + 0.5, y: base.y, z: base.z + 0.5 };
  } else if (feet === "minecraft:end_portal") {
    if (dim.id === "minecraft:the_end") {
      to = dims.get("overworld");
      at = { x: 0.5, y: 64, z: 0.5 };
    } else {
      to = dims.get("the_end");
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        placed.set(keyOf(to, 100 + dx, 48, dz), new BlockPermutation("minecraft:obsidian", {}));
        for (let dy = 49; dy <= 51; dy++) placed.set(keyOf(to, 100 + dx, dy, dz), new BlockPermutation("minecraft:air", {}));
      }
      at = { x: 100.5, y: 49, z: 0.5 };
    }
  } else if (feet === "minecraft:end_gateway" && dim.id === "minecraft:the_end") {
    to = dim;
    at = { x: 1000.5, y: 70, z: 0.5 };
  }
  if (!to) return;
  e.portalTicks = 0;
  e.portalCool = 200;
  e.velocity = { x: 0, y: 0, z: 0 };
  e.teleport(at, { dimension: to });
}

// ---------------------------------------------------------------- machines (sim.machines)
const SMELTS = {
  "minecraft:raw_iron": "minecraft:iron_ingot", "minecraft:raw_gold": "minecraft:gold_ingot", "minecraft:raw_copper": "minecraft:copper_ingot",
  "minecraft:iron_ore": "minecraft:iron_ingot", "minecraft:gold_ore": "minecraft:gold_ingot", "minecraft:sand": "minecraft:glass",
  "minecraft:cobblestone": "minecraft:stone", "minecraft:beef": "minecraft:cooked_beef", "minecraft:porkchop": "minecraft:cooked_porkchop",
  "minecraft:chicken": "minecraft:cooked_chicken", "minecraft:mutton": "minecraft:cooked_mutton", "minecraft:potato": "minecraft:baked_potato",
  "minecraft:cod": "minecraft:cooked_cod", "minecraft:salmon": "minecraft:cooked_salmon", "minecraft:oak_log": "minecraft:charcoal",
  "minecraft:birch_log": "minecraft:charcoal", "minecraft:spruce_log": "minecraft:charcoal", "minecraft:ancient_debris": "minecraft:netherite_scrap",
  "minecraft:kelp": "minecraft:dried_kelp", "minecraft:clay_ball": "minecraft:brick",
};
const FUEL = { "minecraft:coal": 1600, "minecraft:charcoal": 1600, "minecraft:coal_block": 16000, "minecraft:lava_bucket": 20000,
  "minecraft:blaze_rod": 2400, "minecraft:stick": 100, "minecraft:oak_planks": 300, "minecraft:birch_planks": 300,
  "minecraft:spruce_planks": 300, "minecraft:oak_log": 300, "minecraft:birch_log": 300, "minecraft:spruce_log": 300,
  "minecraft:dried_kelp_block": 4000 };
function machinesTick() {
  for (const c of blockContainers.values()) {
    const id = c.blockId.replace("minecraft:lit_", "minecraft:");
    if (/furnace|smoker/.test(id)) furnaceTick(c, id);
    else if (id === "minecraft:brewing_stand") brewTick(c);
  }
}
function furnaceTick(c, id) {
  const fast = id !== "minecraft:furnace";
  const input = c.slots[0];
  const out = SMELTS[input?.typeId];
  const okKind = !fast || (id === "minecraft:smoker" ? /beef|pork|chicken|mutton|potato|cod|salmon|kelp/.test(input?.typeId ?? "") :
    /raw_|_ore|debris/.test(input?.typeId ?? ""));
  const room = !c.slots[2] || (c.slots[2].typeId === out && c.slots[2].amount < 64);
  if ((c.burn ?? 0) <= 0) {
    if (out && okKind && room && c.slots[1] && FUEL[c.slots[1].typeId]) {
      const f = c.slots[1];
      c.burn = FUEL[f.typeId] / (fast ? 2 : 1);
      if (f.typeId === "minecraft:lava_bucket") c.slots[1] = new ItemStack("minecraft:bucket", 1);
      else if (--f.amount <= 0) c.slots[1] = undefined;
    } else {
      c.cook = 0;
      return;
    }
  }
  c.burn--;
  if (!out || !okKind || !room) {
    c.cook = 0;
    return;
  }
  c.cook = (c.cook ?? 0) + 1;
  if (c.cook >= (fast ? 100 : 200)) {
    c.cook = 0;
    if (--input.amount <= 0) c.slots[0] = undefined;
    if (c.slots[2]) c.slots[2].amount++;
    else c.slots[2] = new ItemStack(out, 1);
  }
}
const BREWS = { "minecraft:nether_wart": "awkward", "minecraft:magma_cream": "fire_resistance", "minecraft:glistering_melon_slice": "healing",
  "minecraft:sugar": "swiftness", "minecraft:blaze_powder": "strength", "minecraft:ghast_tear": "regeneration", "minecraft:golden_carrot": "night_vision" };
function brewTick(c) {
  const ing = c.slots[0];
  const bottles = [1, 2, 3].filter((i) => c.slots[i] && /potion/.test(c.slots[i].typeId));
  if (!ing || !BREWS[ing.typeId] || !bottles.length) {
    c.brew = 0;
    return;
  }
  if ((c.fuel ?? 0) <= 0) {
    if (c.slots[4]?.typeId !== "minecraft:blaze_powder") return;
    c.fuel = 20;
    if (--c.slots[4].amount <= 0) c.slots[4] = undefined;
  }
  c.brew = (c.brew ?? 0) + 1;
  if (c.brew < 400) return;
  c.brew = 0;
  c.fuel--;
  for (const i of bottles) c.slots[i].brewed = BREWS[ing.typeId];
  if (--ing.amount <= 0) c.slots[0] = undefined;
}

const BODIES = { has: (id) => id === "zt:player" || (sim.folk && (id === "minecraft:villager_v2" || id === "minecraft:iron_golem")) };
/** Somebody up on somebody goes where they go. */
function carried(e) {
  const m = e.mount;
  if (!m?.valid || m.dimension !== e.dimension) {
    e.mount = undefined;
    return false;
  }
  const seat = componentNow(m, "minecraft:rideable")?.seats?.[0]?.position ?? [0, RIDES[m.typeId] ?? 1, 0];
  const yaw = (m.rotation.y * Math.PI) / 180;
  e.location = { x: m.location.x - seat[0] * Math.cos(yaw) - seat[2] * Math.sin(yaw), y: m.location.y + seat[1], z: m.location.z - seat[0] * Math.sin(yaw) + seat[2] * Math.cos(yaw) };
  e.velocity = { x: 0, y: 0, z: 0 };
  return true;
}
/** Pulled along by its lead; too far, and it snaps. */
function led(e) {
  const leash = e.components["minecraft:leashable"];
  const h = leash?.leashHolder;
  if (!h) return;
  const [dx, dy, dz] = [h.location.x - e.location.x, h.location.y - e.location.y, h.location.z - e.location.z];
  const d = Math.hypot(dx, dy, dz);
  if (d > 12 || h.dimension !== e.dimension) {
    leash.unleash();
    return;
  }
  if (d < 2.6) return;
  e.wander = undefined;
  const k = Math.min(0.22, 0.05 * d) / (Math.hypot(dx, dz) || 1);
  e.velocity.x = dx * k;
  e.velocity.z = dz * k;
  if (e.blockedSideways && e.physOnGround) e.velocity.y = 0.42;
}
class Dimension {
  constructor(id) {
    this.id = id;
    this.entities = [];
    this.heightRange = id === "minecraft:nether" ? { min: 0, max: 128 } : id === "minecraft:the_end" ? { min: 0, max: 256 } : { min: -64, max: 320 };
  }
  _physics() {
    const people = this.entities.filter((e) => e.valid && (e.typeId === "zt:player" || e.typeId === "minecraft:player"));
    for (const e of [...this.entities]) {
      if (!e.valid || e.dimension !== this) continue;
      if (e.mount && carried(e)) continue;
      // an animal standing far from everyone isn't ticked (as beyond the game's simulation distance)
      if (sim.mobs && e.physOnGround && MOB_AI[e.typeId]?.kind === "passive" && people.length &&
          !people.some((p) => Math.abs(p.location.x - e.location.x) < 72 && Math.abs(p.location.z - e.location.z) < 72)) continue;
      if (sim.mobs && MOB_AI[e.typeId]) mobTick(this, e);
      if (e.components["minecraft:leashable"]?.holder) led(e);
      if (sim.portals) portalTick(this, e);
      if (e.dimension !== this) continue;
      if (BODIES.has(e.typeId) || (sim.items && e.typeId === "minecraft:item") || (sim.mobs && MOB_AI[e.typeId])) {
        if (e.valid) stepBody(this, e);
        continue;
      }
      const arrow = e.flying && ((sim.mobs && (e.typeId === "minecraft:arrow" || e.typeId === "minecraft:ender_pearl" || e.typeId === "minecraft:small_fireball")) ||
        e.typeId === "zt:spore_arrow" || e.typeId === "zt:radioactive_shot" || e.typeId === "zt:soul_shot" || e.typeId in SLUNG);
      if (!arrow) {
        e.location.x += e.velocity.x;
        e.location.y += e.velocity.y;
        e.location.z += e.velocity.z;
      }
      if (arrow) {
        arrowTick(this, e);
      } else if (e.flying) {
        e.velocity.y -= 0.05;
        if (e.location.y <= stoneTop) {
          e.location.y = stoneTop;
          e.flying = false;
          world.afterEvents.projectileHitBlock.fire({ projectile: e, dimension: this, location: { ...e.location }, hitVector: e.velocity, source: undefined, getBlockHit: () => ({}) });
          e.valid = false;
        }
      } else if (e.typeId !== "zt:zombie_titan" && e.typeId !== "zt:zombie_titan_corpse") {
        e.velocity = { x: 0, y: 0, z: 0 };
      } else {
        e.velocity = { x: e.velocity.x * 0.91, y: e.velocity.y * 0.98, z: e.velocity.z * 0.91 };
      }
    }
    this.entities = this.entities.filter((e) => (e.valid || e.typeId === "minecraft:player") && e.dimension === this);
  }
  _query(opts = {}) {
    let list = this.entities.filter((e) => e.valid);
    if (opts.type) list = list.filter((e) => e.typeId === opts.type);
    if (opts.excludeFamilies) list = list.filter((e) => !opts.excludeFamilies.some((f) => familiesOf(e).includes(f)));
    if (opts.families) list = list.filter((e) => opts.families.every((f) => familiesOf(e).includes(f)));
    if (opts.excludeTypes) list = list.filter((e) => !opts.excludeTypes.includes(e.typeId));
    if (opts.tags) list = list.filter((e) => opts.tags.every((t) => e.tags.has(t)));
    if (opts.excludeTags) list = list.filter((e) => !opts.excludeTags.some((t) => e.tags.has(t)));
    if (opts.location && opts.volume) {
      const l = opts.location;
      const v = opts.volume;
      list = list.filter((e) => e.location.x >= l.x && e.location.x <= l.x + v.x && e.location.y >= l.y && e.location.y <= l.y + v.y &&
        e.location.z >= l.z && e.location.z <= l.z + v.z);
    }
    if (opts.location && opts.maxDistance !== undefined) {
      const l = opts.location;
      list = list.filter((e) => Math.hypot(e.location.x - l.x, e.location.y - l.y, e.location.z - l.z) <= opts.maxDistance);
    }
    if (opts.closest && opts.location) {
      const l = opts.location;
      list.sort((a, b) => Math.hypot(a.location.x - l.x, a.location.z - l.z) - Math.hypot(b.location.x - l.x, b.location.z - l.z));
      list = list.slice(0, opts.closest);
    }
    return list;
  }
  getEntities(opts) {
    return this._query(opts);
  }
  getPlayers(opts = {}) {
    return this._query({ ...opts, type: "minecraft:player" });
  }
  spawnEntity(id, loc, opts) {
    if (![loc.x, loc.y, loc.z].every(Number.isFinite)) throw new Error("bad spawn location");
    if (id.startsWith("zt:") && Object.keys(ENTITIES).length && !ENTITIES[id]) throw new Error("no entity " + id);
    if (opts?.spawnEvent && ENTITIES[id] && !ENTITIES[id].events.includes(opts.spawnEvent)) throw new Error(`${id} has no event ${opts.spawnEvent}`);
    const e = id === "minecraft:player" ? new Player(this, loc) : new Entity(this, id, loc);
    e.spawnEvent = opts?.spawnEvent;
    e.spawnTick = tickCounter;
    if (e.components["minecraft:variant"] && opts?.spawnEvent) {
      e.components["minecraft:variant"].value = { "zt:as_loyalist": 0, "zt:as_priest": 1, "zt:as_zealot": 2, "zt:as_templar": 3 }[opts.spawnEvent];
    }
    this.entities.push(e);
    // (what one of the pack's own does as it's made: another event can be asked for instead)
    doEvent(e, ENTITIES[id]?.does?.[opts?.spawnEvent ?? "minecraft:entity_spawned"]);
    timeouts.push({ fn: () => world.afterEvents.entitySpawn.fire({ entity: e, cause: "Spawned" }), at: tickCounter });
    return e;
  }
  spawnItem(item, loc) {
    if (![loc.x, loc.y, loc.z].every(Number.isFinite)) throw new Error("bad item location");
    log.items.push([item.typeId, item.amount]);
    const e = new Entity(this, "minecraft:item", loc);
    e.components["minecraft:item"] = { itemStack: item.clone ? item.clone() : item };
    if (sim.items) {
      e.spawnTick = tickCounter;
      this.entities.push(e);
    }
    return e;
  }
  spawnParticle(id, loc, vars) {
    if (![loc.x, loc.y, loc.z].every(Number.isFinite)) throw new Error("bad particle location " + id);
    log.particles.push(id);
    log.particleAt.push({ id, x: loc.x, y: loc.y, z: loc.z, vars: vars?.vars ?? {}, tick: tickCounter });
  }
  playSound(id, loc, o) {
    if (![loc.x, loc.y, loc.z].every(Number.isFinite)) throw new Error("bad sound location " + id);
    log.sounds.push(id);
  }
  getBlock(l) {
    if (l.y < this.heightRange.min || l.y >= this.heightRange.max) throw new Error("LocationOutOfWorldBoundaries");
    if (chunkUnloaded(l.x, l.z)) throw new LocationInUnloadedChunkError("location is in an unloaded chunk");
    return new Block(this, Math.floor(l.x), Math.floor(l.y), Math.floor(l.z));
  }
  getTopmostBlock(xz, minHeight) {
    if (chunkUnloaded(xz.x, xz.z)) throw new LocationInUnloadedChunkError("location is in an unloaded chunk");
    if (!sim.terrain) {
      for (let y = Math.min(this.heightRange.max - 1, minHeight ?? this.heightRange.max - 1); y >= stoneTop - 1; y--) {
        const b = new Block(this, Math.floor(xz.x), y, Math.floor(xz.z));
        if (!b.isAir) return b;
      }
      return new Block(this, Math.floor(xz.x), stoneTop - 1, Math.floor(xz.z));
    }
    const x = Math.floor(xz.x);
    const z = Math.floor(xz.z);
    for (let y = this.heightRange.max - 1; y >= (minHeight ?? this.heightRange.min); y--) if (blockId(this, x, y, z) !== "minecraft:air") return new Block(this, x, y, z);
    return undefined;
  }
  getBlockBelow(l, opts) {
    const max = opts?.maxDistance ?? 64;
    for (let d = 1; d <= max; d++) {
      const b = this.getBlock({ x: l.x, y: Math.floor(l.y) - d, z: l.z });
      if (!b) return undefined;
      if (b.isAir || (b.isLiquid && !opts?.includeLiquidBlocks) || (!opts?.includePassableBlocks && !b.isLiquid && PASSABLE.test(b.typeId))) continue;
      return b;
    }
    return undefined;
  }
  getBlockAbove(l, opts) {
    const max = opts?.maxDistance ?? 64;
    for (let d = 1; d <= max; d++) {
      const y = Math.floor(l.y) + d;
      if (y >= this.heightRange.max) return undefined;
      const b = this.getBlock({ x: l.x, y, z: l.z });
      if (b.isAir || (b.isLiquid && !opts?.includeLiquidBlocks) || (!opts?.includePassableBlocks && !b.isLiquid && PASSABLE.test(b.typeId))) continue;
      return b;
    }
    return undefined;
  }
  /** Is there a block in a volume that passes the filter? */
  containsBlock(volume, filter, allowUnloaded) {
    const a = volume.from;
    const b = volume.to;
    if (Math.min(a.y, b.y) < this.heightRange.min || Math.max(a.y, b.y) >= this.heightRange.max) throw new Error("LocationOutOfWorldBoundaries");
    if (!allowUnloaded && areaUnloaded(a, b)) throw new UnloadedChunksError("the area has unloaded chunks");
    const inc = filter?.includeTypes ? new Set(filter.includeTypes) : undefined;
    const exc = filter?.excludeTypes ? new Set(filter.excludeTypes) : undefined;
    if (!inc && !exc) throw new Error("containsBlock needs a filter");
    // (the pack's own blocks are only where something put them)
    if (inc && [...inc].every((t) => t.startsWith("zt:") && !everPlaced.has(t))) return false;
    sim.searched = (sim.searched ?? 0) + 1;
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) {
      for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) {
        for (let z = Math.min(a.z, b.z); z <= Math.max(a.z, b.z); z++) {
          if (chunkUnloaded(x, z)) continue;
          const id = blockAt(this, x, y, z);
          if ((!inc || inc.has(id)) && !exc?.has(id) && !(id === "minecraft:air" && inEmptySection(this, x, y, z))) return true;
        }
      }
    }
    return false;
  }
  /** Every block in a volume that passes the filter (the game's ListBlockVolume, as an iterator). */
  getBlocks(volume, filter, allowUnloaded) {
    const a = volume.from;
    const b = volume.to;
    if (!allowUnloaded && areaUnloaded(a, b)) throw new UnloadedChunksError("the area has unloaded chunks");
    const n = (Math.abs(b.x - a.x) + 1) * (Math.abs(b.y - a.y) + 1) * (Math.abs(b.z - a.z) + 1);
    if (n > 1000000) throw new Error("getBlocks volume too big: " + n);
    const inc = filter?.includeTypes ? new Set(filter.includeTypes.map((t) => (t.includes(":") ? t : "minecraft:" + t))) : undefined;
    const exc = filter?.excludeTypes ? new Set(filter.excludeTypes.map((t) => (t.includes(":") ? t : "minecraft:" + t))) : undefined;
    const found = [];
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) {
      for (let y = Math.max(this.heightRange.min, Math.min(a.y, b.y)); y <= Math.min(this.heightRange.max - 1, Math.max(a.y, b.y)); y++) {
        for (let z = Math.min(a.z, b.z); z <= Math.max(a.z, b.z); z++) {
          if (allowUnloaded && chunkUnloaded(x, z)) continue;
          const id = blockAt(this, x, y, z);
          if (inc && !inc.has(id)) continue;
          if (exc && exc.has(id)) continue;
          if (id === "minecraft:air" && inEmptySection(this, x, y, z)) continue;
          found.push({ x, y, z });
        }
      }
    }
    return {
      getBlockLocationIterator: () => found[Symbol.iterator](),
      getCapacity: () => found.length,
      isInside: (l) => found.some((f) => f.x === Math.floor(l.x) && f.y === Math.floor(l.y) && f.z === Math.floor(l.z)),
    };
  }
  getEntitiesAtBlockLocation(l) {
    return this.entities.filter((e) => e.valid && Math.floor(e.location.x) === Math.floor(l.x) &&
      Math.floor(e.location.y) === Math.floor(l.y) && Math.floor(e.location.z) === Math.floor(l.z));
  }
  getBlockFromRay(origin, dir, opts) {
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const far = (opts?.maxDistance ?? 64) / l;
    const end = { x: origin.x + dir.x * far, y: origin.y + dir.y * far, z: origin.z + dir.z * far };
    const first = { face: Direction.Up, cell: { x: Math.floor(origin.x), y: Math.floor(origin.y), z: Math.floor(origin.z) }, at: origin };
    for (const c of (function* () {
      yield first;
      yield* crossed(origin, end);
    })()) {
      if (c.cell.y < this.heightRange.min || c.cell.y >= this.heightRange.max) return undefined;
      const b = this.getBlock(c.cell);
      if (b.isAir) continue;
      if (b.isLiquid && !opts?.includeLiquidBlocks) continue;
      if (!b.isLiquid && !opts?.includePassableBlocks && PASSABLE.test(b.typeId)) continue;
      if (opts?.includeTypes && !opts.includeTypes.includes(b.typeId)) continue;
      if (opts?.excludeTypes && opts.excludeTypes.includes(b.typeId)) continue;
      return { block: b, face: c.face, faceLocation: { x: c.at.x - c.cell.x, y: c.at.y - c.cell.y, z: c.at.z - c.cell.z } };
    }
    return undefined;
  }
  /** Everyone whose body a line goes through, nearest first. */
  getEntitiesFromRay(origin, dir, opts) {
    const l = Math.hypot(dir.x, dir.y, dir.z);
    if (!(l > 0)) throw new Error("a ray that goes nowhere");
    if (chunkUnloaded(origin.x, origin.z)) throw new LocationInUnloadedChunkError("location is in an unloaded chunk");
    const u = { x: dir.x / l, y: dir.y / l, z: dir.z / l };
    let far = opts?.maxDistance ?? 64;
    const wall = opts?.ignoreBlockCollision ? undefined : this.getBlockFromRay(origin, dir, { ...opts, maxDistance: far });
    if (wall) far = Math.hypot(wall.block.x + wall.faceLocation.x - origin.x, wall.block.y + wall.faceLocation.y - origin.y, wall.block.z + wall.faceLocation.z - origin.z);
    const hits = [];
    for (const e of this.entities) {
      if (!e.valid) continue;
      const { w, h } = bodyBox(e);
      const at = e.location;
      let [a, b] = [0, far];
      for (const [o, d, low, high] of [[origin.x, u.x, at.x - w / 2, at.x + w / 2], [origin.y, u.y, at.y, at.y + h], [origin.z, u.z, at.z - w / 2, at.z + w / 2]]) {
        if (Math.abs(d) < 1e-9) {
          if (o < low || o > high) b = -1;
          continue;
        }
        a = Math.max(a, Math.min((low - o) / d, (high - o) / d));
        b = Math.min(b, Math.max((low - o) / d, (high - o) / d));
      }
      if (a <= b) hits.push({ entity: e, distance: a });
    }
    return hits.sort((p, q) => p.distance - q.distance);
  }
  fillBlocks(vol, block, opts) {
    log.commands.push("fill");
    const a = vol.from;
    const b = vol.to;
    const n = (Math.abs(b.x - a.x) + 1) * (Math.abs(b.y - a.y) + 1) * (Math.abs(b.z - a.z) + 1);
    if (n > 32768) throw new Error("fill too large: " + n);
    if (Math.min(a.y, b.y) < this.heightRange.min || Math.max(a.y, b.y) >= this.heightRange.max) throw new Error("fill outside the world");
    let perm;
    if (typeof block === "string") perm = BlockPermutation.resolve(block);
    else if (block instanceof BlockPermutation) perm = block;
    else throw new Error("not a block");
    const f = opts?.blockFilter;
    for (const list of [f?.includeTypes, f?.excludeTypes]) {
      for (const t of list ?? []) if (blocks && !blocks.table.has(t)) throw new Error("fill filter: no block " + t);
    }
    if ((f?.includeTypes && !f.includeTypes.length)) throw new Error("fill filter: an empty include list");
    const inc = f?.includeTypes ? new Set(f.includeTypes) : undefined;
    const exc = f?.excludeTypes ? new Set(f.excludeTypes) : undefined;
    const only = f?.includePermutations;
    if (only && !only.every((p) => p instanceof BlockPermutation)) throw new Error("fill filter: not a permutation");
    if (!opts?.ignoreChunkBoundErrors && areaUnloaded(a, b)) throw new UnloadedChunksError("the area has unloaded chunks");
    let filled = 0;
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) {
      for (let z = Math.min(a.z, b.z); z <= Math.max(a.z, b.z); z++) {
        if (chunkUnloaded(x, z)) continue;
        for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) {
          if (inc || exc) {
            const id = blockAt(this, x, y, z);
            if (inc && !inc.has(id)) continue;
            if (exc && exc.has(id)) continue;
          }
          if (only) {
            const here = blockPerm(x, y, z, this) ?? new BlockPermutation(blockAt(this, x, y, z), {});
            if (!only.some((p) => p.type.id === here.type.id && Object.entries(p.states).every(([k, v]) => (here.getState(k) ?? 0) === v))) continue;
          }
          placeBlock(this, { x, y, z }, perm);
          filled++;
        }
      }
    }
    log.filled = (log.filled ?? 0) + filled;
    return { getCapacity: () => filled };
  }
  setBlockPermutation(loc, perm) {
    if (!(perm instanceof BlockPermutation)) throw new Error("not a permutation");
    if (![loc.x, loc.y, loc.z].every(Number.isInteger)) throw new Error("block location not whole: " + JSON.stringify(loc));
    if (chunkUnloaded(loc.x, loc.z)) throw new LocationInUnloadedChunkError("location is in an unloaded chunk");
    placeBlock(this, loc, perm);
  }
  setBlockType(loc, id) {
    const perm = BlockPermutation.resolve(id);
    if (chunkUnloaded(loc.x, loc.z)) throw new LocationInUnloadedChunkError("location is in an unloaded chunk");
    placeBlock(this, loc, perm);
  }
  createExplosion(loc, r, o) {
    if (![loc.x, loc.y, loc.z, r].every(Number.isFinite)) throw new Error("bad explosion");
    log.commands.push("explosion");
    log.explosions.push({ ...loc, radius: r, breaksBlocks: !!o?.breaksBlocks, tick: tickCounter });
    return true;
  }
  runCommand(c) {
    log.commands.push(c);
    return { successCount: 1 };
  }
}

const dims = new Map([
  ["overworld", new Dimension("minecraft:overworld")],
  ["nether", new Dimension("minecraft:nether")],
  ["the_end", new Dimension("minecraft:the_end")],
]);

/** The structures in the pack's own files, each read once. */
const templates = new Map();
function template(name) {
  if (!templates.has(name)) {
    const [space, id] = name.split(":");
    templates.set(name, nbt(readFileSync(join(process.env.ZT_ROOT ?? "../..", "packs", "ZombieTitan_BP", "structures", space, id + ".mcstructure"))));
  }
  return templates.get(name);
}

const worldDyn = {};
export const world = {
  structureManager: {
    /** Sets one down with its lowest corner at a place (turned or mirrored: not here). sim.noPlacing: it does nothing, or fails. */
    place(name, dim, at, opts) {
      if (sim.noPlacing === "fails") throw new Error("Structure not found");
      if (sim.noPlacing) return;
      if (opts && Object.keys(opts).length) throw new Error("structureManager.place: no options here");
      if (![at.x, at.y, at.z].every(Number.isInteger)) throw new Error("bad structure location");
      const t = template(name);
      const [W, H, L] = t.size;
      if (areaUnloaded(at, { x: at.x + W - 1, y: at.y, z: at.z + L - 1 })) throw new UnloadedChunksError("the area has unloaded chunks");
      const palette = t.structure.palette.default.block_palette;
      const cells = t.structure.block_indices[0];
      for (let i = 0; i < cells.length; i++) {
        if (cells[i] < 0) continue;
        const b = palette[cells[i]];
        placeBlock(dim, { x: at.x + Math.floor(i / (H * L)), y: at.y + (Math.floor(i / L) % H), z: at.z + (i % L) }, new BlockPermutation(b.name, b.states));
      }
      log.commands.push("structure " + name);
    },
  },
  beforeEvents: {
    playerInteractWithBlock: listeners(),
    playerBreakBlock: listeners(),
    itemUse: listeners(),
    explosion: listeners(),
    playerInteractWithEntity: listeners(),
  },
  timeOfDay: 14000,
  difficulty: Difficulty.Normal,
  gameRules: { mobGriefing: true, doMobLoot: true, doMobSpawning: true, pvp: true },
  afterEvents: {
    entitySpawn: listeners(),
    entityDie: listeners(),
    entityHurt: listeners(),
    entityHitEntity: listeners(),
    projectileHitBlock: listeners(),
    projectileHitEntity: listeners(),
    itemUse: listeners(),
    itemStartUse: listeners(),
    itemReleaseUse: listeners(),
    itemStopUse: listeners(),
    itemCompleteUse: listeners(),
    playerBreakBlock: listeners(),
    playerSpawn: listeners(),
    playerLeave: listeners(),
    playerInteractWithEntity: listeners(),
    playerInteractWithBlock: listeners(),
    playerPlaceBlock: listeners(),
    dataDrivenEntityTrigger: listeners(),
    explosion: listeners(),
    weatherChange: listeners(),
  },
  getDefaultSpawnLocation() {
    // as in the game, the height isn't known until the spawn chunk loads
    return { x: 0, y: 32767, z: 0 };
  },
  getDimension(id) {
    const d = dims.get(id.replace("minecraft:", ""));
    if (!d) throw new Error("no dimension " + id);
    return d;
  },
  getAllPlayers() {
    return [...dims.values()].flatMap((d) => d.entities.filter((e) => e.typeId === "minecraft:player"));
  },
  getEntity(id) {
    for (const d of dims.values()) for (const e of d.entities) if (e.id === id && e.valid) return e;
    return undefined;
  },
  getTimeOfDay() {
    return this.timeOfDay;
  },
  getAbsoluteTime() {
    return tickCounter + 100000;
  },
  day: 0,
  getDay() {
    return this.day;
  },
  getDifficulty() {
    return this.difficulty;
  },
  getDynamicProperty(k) {
    return worldDyn[k];
  },
  setDynamicProperty(k, v) {
    if (typeof v === "string" && v.length > 32767) throw new Error(`dynamic property ${k} is too long: ${v.length}`);
    worldDyn[k] = v;
  },
  getDynamicPropertyIds() {
    return Object.keys(worldDyn).filter((k) => worldDyn[k] !== undefined);
  },
  sendMessage(t) {
    log.messages.push(t);
  },
};
