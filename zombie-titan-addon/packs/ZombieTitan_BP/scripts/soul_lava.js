// Soul lava: what soul fire is to fire. Twice as hot as lava, and Fire Resistance alone won't keep it
// out. It lies about the Nether in pools and lakes, and now and then a whole ocean of it
// (nether_gen.js); a bucket takes it up, and pours it out again.
//
// The game has no liquids but its own two, so this is a block that a body falls through, and
// everything else a liquid does is done here: it runs (only from where something changed: an ocean
// costs nothing to keep), it sets hard where water touches it, whatever's in it sinks slowly, swims
// up while it jumps, and burns; what's dropped in it is gone, unless fire can't hurt that.
import { BlockPermutation, BlockVolume, ItemStack, system, world } from "@minecraft/server";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Block} Block */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

export const BLOCK = "zt:soul_lava";
export const BUCKET = "zt:soul_lava_bucket";
/**
 * How each block of it lies: DEEP, with more of it above (or as the world laid it down), a whole
 * block; TOP, with nothing above, a little lower, as lava is; 2 to 6, running, lower with each step
 * from where it comes; FALLING. The first two are sources, that a bucket can take up.
 */
export const LEVEL = "zt:level";
export const DEEP = 0;
export const TOP = 1;
const FIRST = 2;
const LAST = 6;
export const FALLING = 7;

export const CFG = {
  // what it does every half second (lava: 4), and to somebody with Fire Resistance; how long it burns on (seconds)
  burn: 8, through: 1, every: 10, fire: 15,
  // ticks for each step it runs, and how many blocks are looked at in one tick, at most
  pace: 10, perTick: 24, waiting: 600,
  // how far about each player other creatures and dropped things are looked after
  about: 20,
};

const FOG = "zt_soul_lava";
/** Fire can't hurt these, whatever its color. */
const FIREPROOF = new Set(["minecraft:blaze", "minecraft:ghast", "minecraft:happy_ghast", "minecraft:magma_cube", "minecraft:strider", "minecraft:wither",
  "minecraft:wither_skeleton", "minecraft:zombie_pigman", "minecraft:zoglin", "minecraft:ender_dragon", "minecraft:ender_crystal", "minecraft:warden",
  "minecraft:vex", "minecraft:xp_orb", "minecraft:lightning_bolt", "minecraft:area_effect_cloud", "minecraft:fireball", "minecraft:small_fireball",
  "minecraft:wither_skull", "minecraft:wither_skull_dangerous", "minecraft:arrow", "minecraft:thrown_trident", "minecraft:ender_pearl"]);
/** Things that come out of any fire as they went in: netherite, and every item of this pack that's made to (tools/validate.py sees to it that none's missing). */
const KEEPS = /netherite|ancient_debris|^zt:((obsidian|glowite)_(sword|pickaxe|axe|shovel|hoe|helmet|chestplate|leggings|boots|ingot)|raw_glowite|everest|necromancer_staff|dreaded_staff|(soul_)?lava_totem|soul_of_(soul_)?fire|osmatron_trial_key|asmodeus_key|soul_of_(blight|misery)|lava_serpent_head|blackstone_patch|magma_goop|soul_lava_bucket)$/;
/** What it runs into and burns away. */
const TINDER = /^minecraft:(fire|soul_fire|.*_roots|nether_sprouts|.*_fungus|nether_wart|short_grass|tall_grass|fern|large_fern|deadbush|snow_layer|vine|web|.*torch|.*_vines|.*_carpet|redstone_wire|.*rail|.*_mushroom|.*_sapling|leaf_litter|wildflowers|dandelion|poppy|light_block.*)$/;
const WATER = /^minecraft:(flowing_)?water$/;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** @type {Map<number, BlockPermutation>} */
const perms = new Map();
/** It, as it lies at a level. @param {number} level */
export function lava(level) {
  let p = perms.get(level);
  if (!p) perms.set(level, p = BlockPermutation.resolve(BLOCK, { [LEVEL]: level }));
  return p;
}

/** @param {Dimension} dim @param {number} x @param {number} y @param {number} z @returns {Block | undefined} */
function blockAt(dim, x, y, z) {
  try {
    return dim.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
  } catch {
    return undefined;
  }
}
/** @param {Block | undefined} b */
const isSoul = (b) => b?.typeId === BLOCK;
/** @param {Block} b @returns {number} */
const levelOf = (b) => /** @type {number} */ (b.permutation.getState(/** @type {any} */ (LEVEL))) ?? DEEP;
/** Lava of either kind at a place. @param {Dimension} dim @param {number} x @param {number} y @param {number} z */
export function lavaAt(dim, x, y, z) {
  const id = blockAt(dim, x, y, z)?.typeId;
  return id === BLOCK || id === "minecraft:lava" || id === "minecraft:flowing_lava";
}
/** Is there soul lava there? @param {Dimension} dim @param {number} x @param {number} y @param {number} z */
export const soulAt = (dim, x, y, z) => isSoul(blockAt(dim, x, y, z));

// =============================================================================
// running
// =============================================================================
/** Where it may have to move, and when. @type {Map<string, { dim: Dimension, x: number, y: number, z: number, at: number }>} */
const waiting = new Map();
/** For tests. */
export const pending = () => waiting.size;

/** @param {Dimension} dim @param {number} x @param {number} y @param {number} z @param {number} [after] */
function wake(dim, x, y, z, after = CFG.pace) {
  const key = `${dim.id}|${x},${y},${z}`;
  if (waiting.has(key) || waiting.size >= CFG.waiting) return;
  waiting.set(key, { dim, x, y, z, at: system.currentTick + after });
}
/** @param {Dimension} dim @param {number} x @param {number} y @param {number} z @param {number} [after] */
function wakeAround(dim, x, y, z, after) {
  for (const [dx, dz] of SIDES) if (soulAt(dim, x + dx, y, z + dz)) wake(dim, x + dx, y, z + dz, after);
  for (const dy of [1, -1]) if (soulAt(dim, x, y + dy, z)) wake(dim, x, y + dy, z, after);
}
/** Something changed at a place: whatever soul lava is next to it may have somewhere to go. @param {Dimension} dim @param {Vector3} at @param {number} [after] */
export function disturbed(dim, at, after) {
  const x = Math.floor(at.x);
  const y = Math.floor(at.y);
  const z = Math.floor(at.z);
  if (soulAt(dim, x, y, z)) wake(dim, x, y, z, after);
  wakeAround(dim, x, y, z, after);
}
/** Many places at once (an explosion). @param {Dimension} dim @param {Vector3} center @param {() => Vector3[]} places */
export function blasted(dim, center, places) {
  try {
    const r = 7;
    const [lo, hi] = [dim.heightRange.min, dim.heightRange.max - 1];
    const box = new BlockVolume({ x: Math.floor(center.x) - r, y: Math.max(lo, Math.floor(center.y) - r), z: Math.floor(center.z) - r },
      { x: Math.floor(center.x) + r, y: Math.min(hi, Math.floor(center.y) + r), z: Math.floor(center.z) + r });
    if (!dim.containsBlock(box, { includeTypes: [BLOCK] }, true)) return;
    for (const p of places().slice(0, 250)) wakeAround(dim, p.x, p.y, p.z);
  } catch {
    /* not loaded */
  }
}

/** Can it run in there? @param {Block | undefined} b */
const open = (b) => !!b && (b.isAir || TINDER.test(b.typeId));

/** @param {Block} b @param {number} level */
function put(b, level) {
  try {
    b.setPermutation(lava(level));
  } catch {
    /* not loaded */
  }
}

/** One block of it looks about, and moves on if it can. @param {Dimension} dim @param {number} x @param {number} y @param {number} z */
function settle(dim, x, y, z) {
  const b = blockAt(dim, x, y, z);
  if (!b || !isSoul(b)) return;
  const level = levelOf(b);
  const above = blockAt(dim, x, y + 1, z);
  const below = blockAt(dim, x, y - 1, z);
  const sides = SIDES.map(([dx, dz]) => blockAt(dim, x + dx, y, z + dz));
  // where water touches it, it sets
  if ([above, below, ...sides].some((n) => n && WATER.test(n.typeId))) {
    try {
      b.setType(level <= TOP ? "minecraft:crying_obsidian" : "minecraft:blackstone");
    } catch {
      return;
    }
    U.sound(dim, "random.fizz", b.center(), 0.6, 1);
    U.particle(dim, "zt:soul_ember", b.center());
    wakeAround(dim, x, y, z);
    return;
  }
  let now = level;
  if (level <= TOP) now = isSoul(above) ? DEEP : TOP;
  else if (isSoul(above)) now = FALLING;
  else {
    // it lies as far down as whatever feeds it has left to give, and goes when nothing does
    now = 99;
    for (const n of sides) {
      if (!n || !isSoul(n)) continue;
      const l = levelOf(n);
      const from = l <= TOP || l === FALLING ? FIRST : l + 1;
      if (from <= LAST) now = Math.min(now, from);
    }
    if (now > LAST) {
      try {
        b.setType("minecraft:air");
      } catch {
        return;
      }
      wakeAround(dim, x, y, z);
      return;
    }
  }
  if (now !== level) {
    put(b, now);
    wakeAround(dim, x, y, z);
  }
  if (open(below)) {
    put(/** @type {Block} */ (below), FALLING);
    wake(dim, x, y - 1, z);
    return;
  }
  // (what runs down onto more of it goes no farther; what stands does)
  if (now > TOP && isSoul(below)) return;
  const next = now <= TOP || now === FALLING ? FIRST : now + 1;
  if (next > LAST) return;
  for (const n of sides) {
    if (!n) continue;
    const l = isSoul(n) ? levelOf(n) : undefined;
    if (l === undefined ? !open(n) : l < FIRST || l === FALLING || l <= next) continue;
    put(n, next);
    wake(dim, n.x, n.y, n.z);
  }
}

/** @param {number} tick */
function flowTick(tick) {
  if (!waiting.size) return;
  let n = 0;
  for (const [key, w] of waiting) {
    if (w.at > tick) continue;
    waiting.delete(key);
    settle(w.dim, w.x, w.y, w.z);
    if (++n >= CFG.perTick) return;
  }
}

// =============================================================================
// the bucket
// =============================================================================
/** When each player last filled a bucket (the same tap can be told twice). @type {Map<string, number>} */
const filled = new Map();

/** Puts something in a player's hand in place of one of what's there. @param {Player} p @param {string} item */
function swap(p, item) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  const slot = p.selectedSlotIndex;
  const held = inv.getItem(slot);
  const stack = new ItemStack(item, 1);
  if (held && held.amount > 1) {
    held.amount -= 1;
    inv.setItem(slot, held);
    const over = inv.addItem(stack);
    if (over) p.dimension.spawnItem(over, p.location);
  } else {
    inv.setItem(slot, stack);
  }
}

/** A tap on soul lava with an empty bucket. @param {Player} p @param {Block} b @returns {boolean} */
export function fill(p, b) {
  try {
    if (!isSoul(b) || levelOf(b) > TOP) return false;
    const now = system.currentTick;
    if (now - (filled.get(p.id) ?? -99) < 5) return false;
    const held = p.getComponent("minecraft:equippable")?.getEquipment(/** @type {any} */ ("Mainhand"));
    if (held?.typeId !== "minecraft:bucket") return false;
    filled.set(p.id, now);
    const { dimension: dim, location: at } = b;
    b.setType("minecraft:air");
    U.sound(dim, "bucket.fill_lava", b.center(), 1, 0.9);
    if (U.isVulnerablePlayer(p)) swap(p, BUCKET);
    else {
      const inv = p.getComponent("minecraft:inventory")?.container;
      let has = false;
      for (let i = 0; inv && i < inv.size && !has; i++) has = inv.getItem(i)?.typeId === BUCKET;
      if (!has) inv?.addItem(new ItemStack(BUCKET, 1));
    }
    wakeAround(dim, at.x, at.y, at.z, 2);
    return true;
  } catch {
    return false;
  }
}

/** Somebody used an empty bucket on nothing in particular: perhaps on soul lava, seen past something. @param {Player} p */
export function bucketUsed(p) {
  try {
    const hit = p.getBlockFromViewDirection({ maxDistance: 6, includePassableBlocks: true, includeLiquidBlocks: true });
    if (hit && isSoul(hit.block)) fill(p, hit.block);
  } catch {
    /* nothing there */
  }
}

/** Soul lava set down by a player: out of the bucket, which stays. @param {Player} p @param {Block} b */
export function placed(p, b) {
  const { dimension: dim } = b;
  const at = { ...b.location };
  poured.add(dim.id);
  U.sound(dim, "bucket.empty_lava", b.center(), 1, 0.9);
  wake(dim, at.x, at.y, at.z, 4);
  wakeAround(dim, at.x, at.y, at.z, 4);
  if (!U.isVulnerablePlayer(p)) return;
  system.run(() => {
    try {
      const inv = p.getComponent("minecraft:inventory")?.container;
      const held = inv?.getItem(p.selectedSlotIndex);
      if (!held || held.typeId === BUCKET) inv?.setItem(p.selectedSlotIndex, new ItemStack("minecraft:bucket", 1));
      else {
        const over = inv?.addItem(new ItemStack("minecraft:bucket", 1));
        if (over) dim.spawnItem(over, p.location);
      }
    } catch {
      /* gone */
    }
  });
}

/** Water was poured somewhere: soul lava near it will want to look. @param {Dimension} dim @param {Vector3} at */
export function watered(dim, at) {
  for (const after of [6, 30, 60]) {
    system.runTimeout(() => {
      try {
        const r = 5;
        const box = new BlockVolume({ x: Math.floor(at.x) - r, y: Math.max(dim.heightRange.min, Math.floor(at.y) - r), z: Math.floor(at.z) - r },
          { x: Math.floor(at.x) + r, y: Math.min(dim.heightRange.max - 1, Math.floor(at.y) + 2), z: Math.floor(at.z) + r });
        for (const l of dim.getBlocks(box, { includeTypes: [BLOCK] }, true).getBlockLocationIterator()) wake(dim, l.x, l.y, l.z, 1);
      } catch {
        /* not loaded */
      }
    }, after);
  }
}

// =============================================================================
// being in it
// =============================================================================
/** Who may be in it as long as they like (soul_of_fire.js). @type {(p: Player) => boolean} */
let atHome = () => false;
/** @param {typeof atHome} fn */
export function setAtHome(fn) {
  atHome = fn;
}

/** The dimensions soul lava has been poured in, besides the Nether where it lies about. @type {Set<string>} */
const poured = new Set(["minecraft:nether"]);
/** What each player is to it: in it since when, their eyes in it, some of it near them. @type {Map<string, { since: number, sunk: boolean, near: boolean, up: boolean, told: boolean }>} */
const known = new Map();

/** @param {Player} p */
function about(p) {
  let s = known.get(p.id);
  if (!s) known.set(p.id, s = { since: -1, sunk: false, near: false, up: false, told: false });
  return s;
}
/** Whether lava, of either kind, and what it heats leave a player alone (the Soul of Fire sees to that). @param {Player} p */
export const unburnt = (p) => atHome(p);
/** Whether a player's in soul lava. @param {Player} p */
export const inIt = (p) => (known.get(p.id)?.since ?? -1) >= 0;

/** Is a body in it, at its feet or its middle? @param {Dimension} dim @param {Vector3} l @param {number} [mid] */
export function touching(dim, l, mid = 0.9) {
  return soulAt(dim, l.x, l.y + 0.05, l.z) || soulAt(dim, l.x, l.y + mid, l.z);
}

/** @param {Entity} e @param {string} id @param {number} ticks @param {number} amplifier */
function effect(e, id, ticks, amplifier) {
  try {
    e.addEffect(id, ticks, { amplifier, showParticles: false });
  } catch {
    /* ignore */
  }
}

/** @param {Entity} e @param {boolean} [resists] */
function scald(e, resists = false) {
  if (resists) U.hurt(e, CFG.through, undefined, "none");
  else {
    U.hurt(e, CFG.burn, undefined, "lava");
    try {
      e.setOnFire(CFG.fire, true);
    } catch {
      /* it doesn't burn */
    }
  }
}

/** @param {Player} p @param {number} tick */
function playerTick(p, tick) {
  const s = about(p);
  const dim = p.dimension;
  const l = p.location;
  const mode = p.getGameMode();
  const inside = mode !== "Spectator" && touching(dim, l);
  const sunk = inside && soulAt(dim, l.x, p.getHeadLocation().y, l.z);
  if (sunk !== s.sunk) {
    s.sunk = sunk;
    try {
      p.runCommand(sunk ? `fog @s push zt:soul_lava ${FOG}` : `fog @s remove ${FOG}`);
    } catch {
      /* ignore */
    }
  }
  if (!inside) {
    if (s.since >= 0) {
      s.since = -1;
      if (s.up) p.removeEffect("levitation");
      s.up = false;
    }
    return;
  }
  if (s.since < 0) {
    s.since = tick;
    U.sound(dim, "zt.soul_lava.splash", l, 1, U.rand(0.9, 1.1));
    U.particle(dim, "zt:soul_lava_burst", { x: l.x, y: Math.floor(l.y) + 1, z: l.z });
  }
  // it's thick: whatever falls in slows down, sinks, and swims up while it jumps
  if (mode !== "Creative" || !p.isFlying) {
    if (tick - s.since < 4) {
      try {
        p.applyKnockback({ x: 0, z: 0 }, 0);
      } catch {
        /* ignore */
      }
    }
    if (p.isJumping) {
      if (!s.up || tick % 4 === 0) effect(p, "levitation", 8, 2);
      s.up = true;
    } else if (s.up) {
      p.removeEffect("levitation");
      s.up = false;
    }
    if (tick % 4 === 0) {
      effect(p, "slow_falling", 12, 0);
      effect(p, "slowness", 12, 1);
    }
  }
  // (the game takes a block without a word about air for a solid one; nobody in it for long is to choke on that)
  if (tick % 20 === 0) effect(p, "water_breathing", 60, 0);
  if ((tick - s.since) % CFG.every || mode === "Creative" || atHome(p)) return;
  const resists = !!p.getEffect("fire_resistance");
  scald(p, resists);
  if (!s.told || tick - s.since === CFG.every * 4) {
    s.told = true;
    U.actionbar(p, resists ? "§bSoul lava gets through even Fire Resistance" : "§bSoul lava! §7Twice as hot as lava");
  }
}

/** Everything else that's in it, near a player. @param {Player} p @param {Set<string>} seen */
function othersTick(p, seen) {
  const dim = p.dimension;
  let n = 0;
  for (const e of dim.getEntities({ location: p.location, maxDistance: CFG.about, excludeTypes: ["minecraft:player"] })) {
    if (seen.has(e.id) || FIREPROOF.has(e.typeId)) continue;
    seen.add(e.id);
    try {
      const l = e.location;
      if (!touching(dim, l, 0.3)) continue;
      if (++n > 24) return;
      if (e.typeId === "minecraft:item") {
        const id = e.getComponent("minecraft:item")?.itemStack.typeId ?? "";
        if (KEEPS.test(id)) {
          // (it comes back up)
          e.clearVelocity();
          e.applyImpulse({ x: 0, y: 0.12, z: 0 });
          continue;
        }
        e.remove();
        U.sound(dim, "random.fizz", l, 0.4, U.rand(1.6, 2));
        U.particle(dim, "zt:soul_ember", l);
        continue;
      }
      if (e.matches({ families: ["inanimate"] }) || e.matches({ families: ["lava_born"] })) continue;
      const v = e.getVelocity();
      e.applyImpulse({ x: -v.x * 0.5, y: -v.y * 0.6, z: -v.z * 0.5 });
      scald(e, !!e.getEffect("fire_resistance"));
    } catch {
      /* gone, or it can't be hurt */
    }
  }
}

/** Is there some near a player? @param {Player} p */
function look(p) {
  const dim = p.dimension;
  if (!poured.has(dim.id)) return false;
  const l = p.location;
  const { min, max } = dim.heightRange;
  try {
    return dim.containsBlock(new BlockVolume({ x: Math.floor(l.x) - 16, y: Math.max(min, Math.floor(l.y) - 12), z: Math.floor(l.z) - 16 },
      { x: Math.floor(l.x) + 16, y: Math.max(min, Math.min(max - 1, Math.floor(l.y) + 8)), z: Math.floor(l.z) + 16 }), { includeTypes: [BLOCK] }, true);
  } catch {
    return false;
  }
}

/** It spits, and mutters, here and there about a player. @param {Player} p */
function mutter(p) {
  const l = p.location;
  const dim = p.dimension;
  const x = Math.floor(l.x + U.rand(-13, 13));
  const z = Math.floor(l.z + U.rand(-13, 13));
  for (let y = Math.floor(l.y) + 4; y > l.y - 9; y--) {
    const b = blockAt(dim, x, y, z);
    if (!b) return;
    if (b.isAir) continue;
    if (!isSoul(b) || levelOf(b) === FALLING) return;
    const at = { x: x + 0.5, y: y + 0.9, z: z + 0.5 };
    U.particle(dim, "zt:soul_lava_pop", at);
    if (U.chance(0.25)) U.sound(dim, U.chance(0.4) ? "zt.soul_lava.idle" : "zt.soul_lava.pop", at, 0.5, U.rand(0.7, 1));
    return;
  }
}

/** @param {number} tick */
export function soulTick(tick) {
  flowTick(tick);
  const players = world.getAllPlayers();
  /** @type {Set<string> | undefined} */
  let seen;
  for (const p of players) {
    try {
      if (!U.isValid(p)) continue;
      playerTick(p, tick);
      const s = about(p);
      if (tick % 40 === 7) s.near = look(p);
      if (!s.near) continue;
      if (tick % CFG.every === 3) othersTick(p, seen ??= new Set());
      if (tick % 6 === 1) mutter(p);
    } catch {
      /* between worlds */
    }
  }
}

/** @param {string} id */
export function forgetPlayer(id) {
  known.delete(id);
  filled.delete(id);
}

system.beforeEvents.startup.subscribe((ev) => {
  ev.blockComponentRegistry.registerCustomComponent("zt:soul_lava", {
    onPlayerInteract(e) {
      if (e.player) fill(e.player, e.block);
    },
  });
});
