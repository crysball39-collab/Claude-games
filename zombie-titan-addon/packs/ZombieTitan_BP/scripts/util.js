// Shared helpers: vector math, effects, damage, ground finding.
import { BlockTypes, EquipmentSlot, GameMode, MolangVariableMap, world } from "@minecraft/server";
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const DEG = Math.PI / 180;

/** @param {number} yaw degrees (Minecraft: 0 = +Z/south, 90 = -X/west) */
export function forward(yaw) {
  return { x: -Math.sin(yaw * DEG), y: 0, z: Math.cos(yaw * DEG) };
}

/** Unit vector pointing to the entity's right-hand side. */
export function rightOf(yaw) {
  return { x: -Math.cos(yaw * DEG), y: 0, z: -Math.sin(yaw * DEG) };
}

/** @param {Vector3} from @param {Vector3} to */
export function yawTo(from, to) {
  return Math.atan2(-(to.x - from.x), to.z - from.z) / DEG;
}

export function wrapDeg(a) {
  a = ((a + 180) % 360 + 360) % 360 - 180;
  return a;
}

/** @param {Vector3} a @param {Vector3} b @returns {Vector3} */
export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

/** @param {Vector3} a @param {Vector3} b @returns {Vector3} */
export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/** @param {Vector3} a @param {number} s @returns {Vector3} */
export function scale(a, s) {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

/** @param {Vector3} a */
export function len(a) {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

/** @param {Vector3} a @returns {Vector3} */
export function norm(a) {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

/** @param {Vector3} a @param {Vector3} b */
export function dist2D(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

/** Point along `dir` from `origin`, `d` blocks out, with optional sideways and vertical offsets. */
export function offsetFrom(origin, yaw, ahead, side = 0, up = 0) {
  const f = forward(yaw);
  const r = rightOf(yaw);
  return { x: origin.x + f.x * ahead + r.x * side, y: origin.y + up, z: origin.z + f.z * ahead + r.z * side };
}

export function rand(min, max) {
  return min + Math.random() * (max - min);
}

export function randInt(min, max) {
  return Math.floor(min + Math.random() * (max - min + 1));
}

export function chance(p) {
  return Math.random() < p;
}

/** Distance from point p to segment a-b. */
/** @param {Vector3} p @param {Vector3} a @param {Vector3} b */
export function distToSegment(p, a, b) {
  const ab = sub(b, a);
  const ap = sub(p, a);
  const l2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
  let t = l2 > 0 ? (ap.x * ab.x + ap.y * ab.y + ap.z * ab.z) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return len(sub(p, add(a, scale(ab, t))));
}

// ---------------------------------------------------------------- entities
/** @param {Entity | undefined} e @returns {e is Entity} */
export function isValid(e) {
  try {
    return !!e && e.isValid;
  } catch {
    return false;
  }
}

/** What's gone wrong, each thing once. @type {Set<string>} */
const troubles = new Set();
/** (for the tests) */
export const troubled = () => troubles;
/** Nothing to tell anyone of: whatever it was about had gone, or its place wasn't loaded. */
const PASSING = /InvalidEntity|InvalidActor|Unloaded|unloaded|OutOfWorld|outside of the world|is invalid|not valid|not loaded/;
/**
 * Something went wrong that shouldn't have. It goes into the content log; and, the first few times, into the chat, so that
 * whoever's playing can say what it was.
 * @param {string} where @param {unknown} err
 */
export function trouble(where, err) {
  const what = `${where}: ${err instanceof Error ? err.message || err.name : err}`;
  if (troubles.has(what) || troubles.size > 80) return;
  troubles.add(what);
  const stack = err instanceof Error ? err.stack ?? "" : "";
  console.warn(`[Titans] ${what} ${stack}`);
  if (PASSING.test(`${/** @type {any} */ (err)?.constructor?.name} ${err}`) || troubles.size > 4) return;
  const at = /([a-z_0-9]+\.js:\d+)/.exec(stack)?.[1];
  try {
    world.sendMessage(`§8[Titans] §7Something went wrong in §f${what.slice(0, 160)}${at ? ` §8(${at})` : ""}§7. A screenshot of this helps to fix it`);
  } catch {
    /* nobody's there */
  }
}

/**
 * Tells everyone's screen what a mob's doing, or how it looks: by a property of its own, and by its event of that number,
 * which gives it a variant (tools/gen_nuke_data.py: acting). Its animations and its skin go by whichever comes through.
 * @param {Entity} e @param {string} prop @param {string} event @param {number} n
 */
export function signal(e, prop, event, n) {
  if (!isValid(e)) return;
  try {
    e.setProperty(prop, n);
  } catch (err) {
    trouble(`${e.typeId} ${prop}`, err);
  }
  try {
    e.triggerEvent(`${event}_${n}`);
  } catch (err) {
    trouble(`${e.typeId} ${event}_${n}`, err);
  }
}

/** What a mob's doing (its zt:anim), whichever way that comes through. @param {Entity} e @returns {number} */
export function doing(e) {
  let n = 0;
  try {
    n = Number(e.getProperty("zt:anim") ?? 0);
  } catch {
    /* gone, or it has no such thing */
  }
  try {
    return n || (e.getComponent("minecraft:mark_variant")?.value ?? 0);
  } catch {
    return n;
  }
}

/** Whom it's been told to. @type {Set<string>} */
const reminded = new Set();
/** Something that would attack has come up beside somebody in Creative, whom nothing attacks: they're told so, once for each kind. @param {Entity} e @param {string} name @param {number} [r] */
export function spares(e, name, r = 24) {
  try {
    for (const p of e.dimension.getPlayers({ location: e.location, maxDistance: r, gameMode: GameMode.Creative })) {
      if (reminded.has(p.id + e.typeId)) continue;
      reminded.add(p.id + e.typeId);
      p.sendMessage(`§6${name} §8» §7Like every mob, it leaves you alone while you're in Creative. In Survival it attacks`);
    }
  } catch {
    /* gone already */
  }
}

/** Horizontal radius and height used for hit tests (titans are huge). */
/** @param {Entity} e */
export function bodySize(e) {
  switch (e.typeId) {
    case "zt:zombie_titan":
    case "zt:skeleton_titan":
      return { r: 4, h: 32 };
    case "zt:creeper_titan":
      return { r: 4, h: 26 };
    case "zt:spider_titan":
      return { r: 14, h: 16 };
    case "zt:omegafish":
      return { r: 6, h: 8 };
    case "zt:ultima_iron_golem":
      return { r: 7, h: 43 };
    case "zt:necromancer_titan":
      return { r: 8, h: 49 };
    case "zt:osmatron":
      return { r: 12, h: 34 };
    case "zt:asmodeus":
      return { r: 13, h: 46 };
    case "zt:trite":
      return { r: 0.6, h: 0.8 };
    case "zt:astaroth":
      return { r: 1.2, h: 3.4 };
    case "zt:grell":
      return { r: 0.6, h: 2 };
    case "zt:grigori":
      return { r: 0.5, h: 0.8 };
    case "zt:titan_orb":
      return { r: 2.5, h: 5 };
    case "zt:soul_obelisk":
      return { r: 2.5, h: 17 };
    case "zt:iron_golem_minion":
      return { r: 0.8, h: 2.7 };
    case "zt:iron_fist":
      return { r: 3, h: 6 };
    case "zt:crabulon":
      return { r: 4.5, h: 6.5 };
    case "zt:shroomy_crab":
      return { r: 0.45, h: 0.6 };
    case "zt:necromancer":
      return { r: 0.45, h: 2.3 };
    case "zt:dread_lich":
      return { r: 0.6, h: 3.5 };
    case "zt:lava_serpent":
      return { r: 1.3, h: 2.6 };
    case "zt:soul_lava_serpent":
      return { r: 1.5, h: 2.9 };
    case "zt:magmatizm":
      return { r: 2.3, h: 6.2 };
    case "zt:soul_magmatizm":
      return { r: 2.75, h: 7.4 };
    case "zt:mini_shard":
      return { r: 0.45, h: 1.5 };
    case "zt:soul_mini_shard":
      return { r: 0.5, h: 1.7 };
    case "zt:dread_knight":
    case "zt:dread_ally_knight":
      return { r: 0.55, h: 2.5 };
    case "minecraft:ender_dragon":
      return { r: 6, h: 6 };
    case "minecraft:wither":
      return { r: 0.6, h: 3.5 };
    case "minecraft:ghast":
    case "minecraft:happy_ghast":
      return { r: 2, h: 4 };
    case "minecraft:ravager":
    case "minecraft:iron_golem":
      return { r: 0.8, h: 2.7 };
    default:
      return { r: 0.45, h: 1.9 };
  }
}

/** @param {Entity} e @returns {Vector3} */
export function centerOf(e) {
  const s = bodySize(e);
  const l = e.location;
  return { x: l.x, y: l.y + Math.min(s.h, 4) / 2, z: l.z };
}

/** True for players that can be hurt (not creative / spectator). */
/** @param {Player} p */
export function isVulnerablePlayer(p) {
  try {
    const gm = p.getGameMode();
    return gm !== GameMode.Creative && gm !== GameMode.Spectator;
  } catch {
    return false;
  }
}

const SKIP_TYPES = new Set([
  "minecraft:item",
  "minecraft:xp_orb",
  "minecraft:arrow",
  "minecraft:thrown_trident",
  "minecraft:snowball",
  "minecraft:egg",
  "minecraft:ender_pearl",
  "minecraft:painting",
  "minecraft:leash_knot",
  "minecraft:lightning_bolt",
  "minecraft:fireball",
  "minecraft:small_fireball",
  "minecraft:area_effect_cloud",
  "minecraft:armor_stand",
  "minecraft:falling_block",
  "minecraft:tnt",
  "minecraft:minecart",
  "minecraft:boat",
  "minecraft:chest_boat",
]);

/**
 * Living things around a point that can take damage.
 * @param {import("@minecraft/server").Dimension} dim
 */
export function livingAround(dim, location, radius, opts = {}) {
  let list = [];
  try {
    list = dim.getEntities({ location, maxDistance: radius, excludeFamilies: opts.excludeFamilies ?? ["inanimate"] });
  } catch {
    return [];
  }
  const out = [];
  for (const e of list) {
    if (!isValid(e) || SKIP_TYPES.has(e.typeId)) continue;
    if (opts.exclude && opts.exclude.includes(e)) continue;
    if (e.typeId === "minecraft:player" && !isVulnerablePlayer(/** @type {Player} */ (e))) continue;
    let hp;
    try {
      hp = e.getComponent("minecraft:health");
    } catch {
      hp = undefined;
    }
    if (!hp || hp.currentValue <= 0) continue;
    out.push(e);
  }
  return out;
}

/** What a blow comes to on a giant (titan.js sets it: they hit each other far harder than anything else does). */
let giants = (/** @type {Entity} */ target, /** @type {number} */ amount, /** @type {Entity} */ attacker, /** @type {string} */ cause) => amount;
/** @param {typeof giants} fn */
export function betweenGiants(fn) {
  giants = fn;
}

/** @param {Entity} target @param {number} amount @param {Entity | undefined} attacker @param {any} [cause] */
export function hurt(target, amount, attacker, cause = "entityAttack") {
  try {
    if (attacker && isValid(attacker)) {
      return target.applyDamage(giants(target, amount, attacker, cause), { cause, damagingEntity: attacker });
    }
    return target.applyDamage(amount, { cause });
  } catch {
    return false;
  }
}

/** @param {Entity} target @param {number} dirX @param {number} dirZ @param {number} horizontal @param {number} vertical */
export function knock(target, dirX, dirZ, horizontal, vertical) {
  try {
    const l = Math.sqrt(dirX * dirX + dirZ * dirZ) || 1;
    target.applyKnockback({ x: (dirX / l) * horizontal, z: (dirZ / l) * horizontal }, vertical);
  } catch {
    /* some entities refuse knockback */
  }
}

// ---------------------------------------------------------------- effects
/** @param {Dimension} dim @param {string} id @param {Vector3} location @param {Record<string, any>} [vars] */
export function particle(dim, id, location, vars) {
  try {
    if (vars) {
      const m = new MolangVariableMap();
      for (const [k, v] of Object.entries(vars)) {
        if (typeof v === "number") m.setFloat("variable." + k, v);
        else if (v && "red" in v) m.setColorRGB("variable." + k, v);
        else m.setVector3("variable." + k, v);
      }
      dim.spawnParticle(id, location, m);
    } else {
      dim.spawnParticle(id, location);
    }
  } catch {
    /* chunk not loaded */
  }
}

/** @param {Dimension} dim @param {string} id @param {Vector3} location @param {number} [volume] @param {number} [pitch] */
export function sound(dim, id, location, volume = 1, pitch = 1) {
  try {
    dim.playSound(id, location, { volume, pitch });
  } catch {
    /* ignore */
  }
}

/** Camera shake for every player near a point, stronger when closer. */
/** @param {Dimension} dim @param {Vector3} location @param {number} radius @param {number} strength @param {number} [seconds] */
export function quake(dim, location, radius, strength, seconds = 0.5) {
  let players = [];
  try {
    players = dim.getPlayers({ location, maxDistance: radius });
  } catch {
    return;
  }
  for (const p of players) {
    const d = len(sub(p.location, location));
    const k = Math.max(0, 1 - d / radius);
    const intensity = Math.min(4, Math.max(0.05, strength * k));
    try {
      p.runCommand(`camerashake add @s ${intensity.toFixed(2)} ${seconds.toFixed(2)} positional`);
    } catch {
      /* ignore */
    }
  }
}

/** @param {Dimension} dim @param {Vector3} location @param {number} radius @param {string} text */
export function tell(dim, location, radius, text) {
  try {
    for (const p of dim.getPlayers({ location, maxDistance: radius })) p.sendMessage(text);
  } catch {
    /* ignore */
  }
}

/** As much as fits on one line over the hotbar of a phone, between its touch buttons. */
const BAR_WIDTH = 48;
/** Breaks a text that's too wide for that into lines of about the same length, colors and all. @param {string} text @returns {string} */
export function wrap(text) {
  if (text.includes("\n")) return text.split("\n").map(wrap).join("\n");
  const seen = (/** @type {string} */ t) => t.replace(/§./g, "").trim();
  const full = seen(text).length;
  if (full <= BAR_WIDTH) return text;
  let best = -1;
  let cost = Infinity;
  for (let i = text.indexOf(" "); i >= 0; i = text.indexOf(" ", i + 1)) {
    const a = seen(text.slice(0, i));
    const b = seen(text.slice(i));
    // near the middle, but rather after a sentence or before a bracket, and not between a name and what it is
    const c = Math.abs(a.length - b.length) - (/[.!?,;]$/.test(a) || /^[(|-]/.test(b) ? 24 : 0) + (a.endsWith(":") ? 16 : 0)
      + 4 * Math.max(0, Math.max(a.length, b.length) - BAR_WIDTH);
    if (a && b && c < cost) {
      cost = c;
      best = i;
    }
  }
  if (best < 0) return text;
  const first = text.slice(0, best);
  // (the second line starts in the color and style the first one ends in)
  const codes = first.slice(first.lastIndexOf("§r") + 1);
  const color = (codes.match(/§[0-9a-jm-qs-v]/g) ?? []).pop() ?? "";
  const style = [...new Set(codes.match(/§[klo]/g) ?? [])].join("");
  return wrap(first) + "\n" + wrap(color + style + text.slice(best + 1));
}
/** What the game takes for a line of what's written on a thing (letters, its colors with them), and how many lines. */
const LORE = { wide: 50, most: 20 };
/** Lines to write on a thing, broken so that none's too long: the game throws them all out for one that is. @param {string[]} lines @returns {string[]} */
export function lore(lines) {
  /** @type {string[]} */
  const out = [];
  for (const line of lines) {
    let rest = line;
    while (rest.length > LORE.wide) {
      const at = rest.lastIndexOf(" ", LORE.wide);
      const cut = at > 6 ? at : LORE.wide;
      const first = rest.slice(0, cut);
      out.push(first);
      // (it goes on in the color it had)
      const color = first.match(/§[0-9a-gk-u]/g);
      rest = (color ? color[color.length - 1] : "") + rest.slice(cut).trimStart();
    }
    out.push(rest);
  }
  return out.slice(0, LORE.most);
}
/** When each player was last told something there. @type {Map<string, number>} */
const toldAt = new Map();
/** @param {Player} player @param {string} text */
export function actionbar(player, text) {
  try {
    player.onScreenDisplay.setActionBar(wrap(text));
    toldAt.set(player.id, nowTick());
  } catch {
    /* ignore */
  }
}
/** Something that's told over and over, like the seconds that are left of an effect: only if nothing else has been told there just now. @param {Player} player @param {string} text */
export function aside(player, text) {
  const at = toldAt.get(player.id) ?? -99;
  if (nowTick() - at < 40) return;
  actionbar(player, text);
  toldAt.set(player.id, at);
}

// ---------------------------------------------------------------- terrain
const PASS_THROUGH = new Set([
  "minecraft:air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
  "zt:soul_lava",
]);

/** Block types a titan tramples like grass. Filtered to the ones this game version knows. */
let softTypes;
export function softBlockTypes() {
  if (softTypes) return softTypes;
  const ids = [
    "acacia_leaves", "azalea_leaves", "azalea_leaves_flowered", "birch_leaves", "cherry_leaves", "dark_oak_leaves",
    "jungle_leaves", "mangrove_leaves", "oak_leaves", "pale_oak_leaves", "spruce_leaves", "orange_poplar_leaves",
    "red_poplar_leaves", "yellow_poplar_leaves", "acacia_log", "birch_log", "cherry_log", "dark_oak_log",
    "jungle_log", "mangrove_log", "oak_log", "pale_oak_log", "spruce_log", "poplar_log", "mangrove_roots",
    "brown_mushroom_block", "red_mushroom_block", "mushroom_stem", "vine", "bamboo", "cactus", "sweet_berry_bush",
    "snow_layer", "tall_grass", "short_grass", "fern", "large_fern", "deadbush", "azalea", "flowering_azalea",
    "cocoa", "pale_hanging_moss", "glow_lichen",
  ];
  softTypes = [];
  for (const id of ids) {
    try {
      if (BlockTypes.get("minecraft:" + id)) softTypes.push("minecraft:" + id);
    } catch {
      /* unknown on this version */
    }
  }
  return softTypes;
}

/** Plants and other thin things that don't count as ground. */
const THIN = /grass$|fern|flower|tulip|poppy|dandelion|orchid|allium|bluet|daisy|torch|sapling|carpet|snow_layer|rail|button|lever|sign|banner|pressure_plate|bush|petals|wildflowers|leaf_litter/;
const LEAFY = /leaves|_log$|mushroom_block|mushroom_stem|mangrove_roots|vine|bamboo|cactus/;

/**
 * Height of the ground under (x, z), ignoring tree canopies. Scans down from `fromY`.
 * Returns undefined when the column is not loaded.
 */
/** @param {Dimension} dim @param {number} x @param {number} z @param {number} fromY @param {number} [maxDown] @returns {number | undefined} */
export function groundY(dim, x, z, fromY, maxDown = 48) {
  const range = dim.heightRange;
  let y = Math.min(Math.floor(fromY), range.max - 1);
  const bottom = Math.max(range.min, y - maxDown);
  for (; y >= bottom; y--) {
    let b;
    try {
      b = dim.getBlock({ x: Math.floor(x), y, z: Math.floor(z) });
    } catch {
      return undefined;
    }
    if (!b) return undefined;
    const id = b.typeId;
    if (PASS_THROUGH.has(id) || LEAFY.test(id)) continue;
    if (b.isAir || b.isLiquid) continue;
    // ignore thin plants etc.
    if (THIN.test(id)) continue;
    return y + 1;
  }
  return undefined;
}

/**
 * Where something flat has to be drawn to be seen on the floor at a place: over the snow or the carpet there, not under it.
 * @param {Dimension} dim @param {Vector3} at @param {number} [over] how far above that
 * @returns {Vector3}
 */
export function onFloor(dim, at, over = 0.06) {
  let y = at.y;
  try {
    const cell = Math.floor(at.y + 0.01);
    const b = dim.getBlock({ x: Math.floor(at.x), y: cell, z: Math.floor(at.z) });
    if (b?.typeId === "minecraft:snow_layer") y = Math.max(y, cell + (Number(b.permutation.getState("height") ?? 0) + 1) / 8);
    else if (b && /carpet$/.test(b.typeId)) y = Math.max(y, cell + 1 / 16);
  } catch {
    /* as it is */
  }
  return { x: at.x, y: y + over, z: at.z };
}

/** What nobody stands on squarely: half blocks, and what lies about on a floor. */
const NO_FLOOR = /soul_lava$|_slab$|candle$|carpet$|fire$|lantern$|brazier$|cactus|trapdoor|door$|web$|magma|leaves/;

/**
 * May something two blocks tall stand in a cell: a whole block under it, and nothing in its way?
 * @param {Dimension} dim @param {number} x @param {number} y @param {number} z
 */
export function standable(dim, x, y, z) {
  try {
    const under = dim.getBlock({ x, y: y - 1, z });
    if (!under || under.isAir || under.isLiquid || NO_FLOOR.test(under.typeId) || THIN.test(under.typeId)) return false;
    for (let h = 0; h < 2; h++) {
      const b = dim.getBlock({ x, y: y + h, z });
      if (!b || (!b.isAir && !/grass$|fern$|flower|tulip|poppy|dandelion|orchid|allium|bluet|daisy|snow_layer|petals|leaf_litter/.test(b.typeId))) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * A free place to stand, picked at random: between r0 and r1 blocks from a middle, at its height
 * or up to `span` blocks over or under it. Undefined when none turned up.
 * @param {Dimension} dim @param {Vector3} mid @param {number} r0 @param {number} r1
 * @param {{ span?: number, tries?: number, ok?: (at: Vector3) => boolean }} [opts] ok: what else it must be
 * @returns {Vector3 | undefined}
 */
export function freeSpot(dim, mid, r0, r1, opts = {}) {
  const base = Math.floor(mid.y);
  const span = opts.span ?? 0;
  for (let n = opts.tries ?? 40; n > 0; n--) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(rand(r0 * r0, r1 * r1));        // (evenly over the ring, not crowded round its middle)
    const x = Math.floor(mid.x + Math.cos(a) * r);
    const z = Math.floor(mid.z + Math.sin(a) * r);
    for (let k = 0; k <= span * 2; k++) {
      const y = base + (k % 2 ? (k + 1) / 2 : -k / 2);
      if (!standable(dim, x, y, z)) continue;
      const at = { x: x + 0.5, y, z: z + 0.5 };
      if (!opts.ok || opts.ok(at)) return at;
      break;
    }
  }
  return undefined;
}

/** Is there something at a place that stops what flies: a wall, a roof, a tree, but not a flower? @param {Dimension} dim @param {Vector3} at */
export function stops(dim, at) {
  try {
    const b = dim.getBlock({ x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) });
    return !!b && !b.isAir && !b.isLiquid && !THIN.test(b.typeId) && !/fire$|web$|vine|hanging/.test(b.typeId);
  } catch {
    return false;
  }
}

/** Is there a clear line between two points? @param {Dimension} dim @param {Vector3} a @param {Vector3} b */
export function clearLine(dim, a, b) {
  const d = sub(b, a);
  const l = len(d);
  if (l < 0.5) return true;
  try {
    return !dim.getBlockFromRay(a, norm(d), { maxDistance: l - 0.3, includePassableBlocks: false, includeLiquidBlocks: false });
  } catch {
    return false;
  }
}

/** Has a player got something on them: on their hotbar, or in their other hand? @param {Player} p @param {string} item */
export function carries(p, item) {
  try {
    if (p.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Offhand)?.typeId === item) return true;
    const bag = p.getComponent("minecraft:inventory")?.container;
    for (let i = 0; i < 9; i++) if (bag?.getItem(i)?.typeId === item) return true;
  } catch {
    /* not there */
  }
  return false;
}

/** A place before a player's eyes: so far ahead, to their right, and up, as they see it. @param {Player} p @param {number} ahead @param {number} right @param {number} up */
export function beforeEyes(p, ahead, right, up) {
  const head = p.getHeadLocation();
  const f = norm(p.getViewDirection());
  const r = rightOf(p.getRotation().y);
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  return { x: head.x + f.x * ahead + r.x * right + u.x * up, y: head.y + f.y * ahead + r.y * right + u.y * up, z: head.z + f.z * ahead + r.z * right + u.z * up };
}

/**
 * What's shot off something held to one side goes for what's under the crosshair: where it starts, and which way it flies.
 * @param {Player} p @param {Vector3} from where it's held @param {(e: Entity) => boolean} hits what it may hit @param {number} [far]
 */
export function aimFrom(p, from, hits, far = 32) {
  const dim = p.dimension;
  const head = p.getHeadLocation();
  const look = norm(p.getViewDirection());
  let reach = far;
  try {
    const wall = p.getBlockFromViewDirection({ maxDistance: reach, includePassableBlocks: false, includeLiquidBlocks: false });
    if (wall) reach = Math.min(reach, len(sub({ x: wall.block.x + 0.5, y: wall.block.y + 0.5, z: wall.block.z + 0.5 }, head)));
    for (const h of p.getEntitiesFromViewDirection({ maxDistance: reach })) if (hits(h.entity)) reach = Math.min(reach, h.distance + 0.4);
  } catch {
    /* straight ahead, then */
  }
  // (with a wall or a monster right before them, it starts from their eyes)
  let start = from;
  if (reach < 1.7 || !clearLine(dim, head, from)) start = add(head, scale(look, 0.3));
  return { from: start, dir: norm(sub(add(head, scale(look, Math.max(3, reach))), start)) };
}

/** @param {Dimension} dim @param {number} y */
export function inWorld(dim, y) {
  const r = dim.heightRange;
  return y >= r.min && y < r.max;
}

export function nowTick() {
  return world.getAbsoluteTime();
}
