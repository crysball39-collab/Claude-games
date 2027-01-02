// A village for the tests: a bell where two paths cross, eight houses with beds, doors and tables, a field, a pen with
// animals, lawns that want mowing, trees round about, and ore in the ground below. And its people.
import { blockId, runTicks, setBlock, sim, world } from "@minecraft/server";

const V = "minecraft:villager_v2";
/** The same number for the same place, 0 to 1. */
export function chance(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** How high the ground is: level where the village is, hills (of `hills` blocks) beyond. */
export function groundAt(x, z, o = {}) {
  const d = Math.hypot(x, z);
  const flat = o.flat ?? 36;
  if (d < flat || !o.hills) return 63;
  const k = Math.min(1, (d - flat) / 20);
  return 63 + Math.round(k * o.hills * (Math.sin(x / 13) + Math.cos(z / 17)) * 0.5);
}
/**
 * Lay the village out in the Overworld. o.hills: how high the hills round it are; o.top, o.under: what the ground's made of
 * @param {any} ow @param {{hills?: number, flat?: number, trees?: number, top?: string, under?: string, weeds?: number}} [o]
 */
export function village(ow, o = {}) {
  sim.folk = true;
  sim.shapes = true;
  const top = o.top ?? "minecraft:grass_block";
  const under = o.under ?? "minecraft:dirt";
  sim.terrain = (dim, x, y, z) => {
    if (dim !== "minecraft:overworld") return undefined;
    if (y > 75) return "minecraft:air";
    if (y < -58) return "minecraft:bedrock";
    const g = groundAt(x, z, o);
    if (y > g + 1) return "minecraft:air";
    if (y === g + 1) {
      const c = chance(x, 7, z);
      return c < (o.weeds ?? 0.05) ? "minecraft:short_grass" : c > 0.993 ? "minecraft:poppy" : "minecraft:air";
    }
    if (y === g) return top;
    if (y > g - 4) return under;
    const c = chance(x >> 1, y >> 1, z >> 1);
    if (c < 0.012) return y < 0 ? "minecraft:deepslate_iron_ore" : "minecraft:iron_ore";
    if (c < 0.03) return y < 0 ? "minecraft:deepslate_coal_ore" : "minecraft:coal_ore";
    if (c > 0.9965) return y < 0 ? "minecraft:deepslate_emerald_ore" : "minecraft:emerald_ore";
    return y < 0 ? "minecraft:deepslate" : "minecraft:stone";
  };
  const put = (x, y, z, id, states) => setBlock(ow, x, y, z, id, states);
  const clear = (x, z) => blockId(ow, x, 64, z) !== "minecraft:air" && put(x, 64, z, "minecraft:air");
  /** @type {any} */
  const out = { beds: [], doors: [], sites: [], gaps: [], put };
  // the paths, with holes trodden in them
  const path = o.path ?? "minecraft:grass_path";
  for (let k = -32; k <= 32; k++) for (let w = -1; w <= 1; w++) for (const [x, z] of [[k, w], [w, k]]) {
    clear(x, z);
    if (w === 0 && Math.abs(k) % 11 === 9) out.gaps.push([x, 63, z]);
    else put(x, 63, z, path);
  }
  put(0, 64, 0, "minecraft:bell", { attachment: "standing", direction: 0, toggle_bit: false });
  // the houses: [x0, z0, which wall the door's in, how many beds, the table, is it outside]
  const houses = [[5, 4, "west", 2, "lectern"], [-11, 4, "east", 2, "smoker"], [5, -10, "west", 1, "blast_furnace"], [-11, -10, "east", 2, "brewing_stand"],
    [15, 4, "north", 2, "loom"], [-21, 4, "north", 1, undefined], [15, -10, "south", 2, "composter"], [-21, -10, "south", 1, undefined]];
  for (const [x0, z0, side, beds, table] of houses) {
    for (let x = x0; x <= x0 + 6; x++) for (let z = z0; z <= z0 + 6; z++) {
      put(x, 63, z, "minecraft:oak_planks");
      const edge = x === x0 || x === x0 + 6 || z === z0 || z === z0 + 6;
      for (let y = 64; y <= 66; y++) put(x, y, z, edge ? (y === 64 ? "minecraft:cobblestone" : "minecraft:oak_planks") : "minecraft:air");
      put(x, 67, z, "minecraft:oak_planks");
    }
    const [dx, dz, facing] = { west: [x0, z0 + 3, "west"], east: [x0 + 6, z0 + 3, "east"], north: [x0 + 3, z0, "north"], south: [x0 + 3, z0 + 6, "south"] }[side];
    put(dx, 64, dz, "minecraft:wooden_door", { "minecraft:cardinal_direction": facing, open_bit: false, upper_block_bit: false, door_hinge_bit: false });
    put(dx, 65, dz, "minecraft:wooden_door", { "minecraft:cardinal_direction": facing, open_bit: false, upper_block_bit: true, door_hinge_bit: false });
    out.doors.push([dx, 64, dz]);
    // (a path to the door)
    const [sx, sz] = { west: [-1, 0], east: [1, 0], north: [0, -1], south: [0, 1] }[side];
    for (let k = 1, x = dx + sx, z = dz + sz; k < 12 && blockId(ow, x, 63, z) !== path; k++, x += sx, z += sz) {
      clear(x, z);
      put(x, 63, z, path);
    }
    for (let b = 0; b < beds; b++) {
      // in the corners away from the door
      const bx = side === "west" ? x0 + 5 : side === "east" ? x0 + 1 : b ? x0 + 5 : x0 + 1;
      const bz = side === "north" ? z0 + 4 : side === "south" ? z0 + 1 : b ? z0 + 4 : z0 + 1;
      put(bx, 64, bz, "minecraft:bed", { direction: 0, head_piece_bit: false, occupied_bit: false });
      put(bx, 64, bz + 1, "minecraft:bed", { direction: 0, head_piece_bit: true, occupied_bit: false });
      out.beds.push([bx, 64, bz]);
    }
    if (table) {
      const at = [x0 + 3, 64, side === "north" ? z0 + 5 : z0 + 1];
      put(at[0], 64, at[2], "minecraft:" + table);
      out.sites.push([...at, table]);
    }
  }
  // a field with a ditch down the middle, and a composter by it
  for (let x = 24; x <= 32; x++) for (let z = 5; z <= 12; z++) {
    clear(x, z);
    if (x === 28) put(x, 63, z, "minecraft:water");
    else {
      put(x, 63, z, "minecraft:farmland", { moisturized_amount: 7 });
      put(x, 64, z, "minecraft:wheat", { growth: chance(x, 1, z) < 0.3 ? 7 : Math.floor(chance(x, 2, z) * 7) });
    }
  }
  put(26, 64, 3, "minecraft:composter");
  out.sites.push([26, 64, 3, "composter"]);
  // a pen, with its gate to the path
  for (let x = -32; x <= -24; x++) for (let z = 4; z <= 12; z++) {
    clear(x, z);
    if (x === -32 || x === -24 || z === 4 || z === 12) put(x, 64, z, x === -28 && z === 4 ? "minecraft:fence_gate" : "minecraft:oak_fence", x === -28 && z === 4 ? { "minecraft:cardinal_direction": "north", open_bit: false, in_wall_bit: false } : undefined);
  }
  out.pen = { x0: -31, x1: -25, z0: 5, z1: 11, gate: [-28, 64, 4] };
  // trees about it
  for (let n = 0; n < (o.trees ?? 26); n++) {
    const a = chance(n, 3, 1) * 6.283;
    const r = 37 + chance(n, 4, 1) * 22;
    const [x, z] = [Math.round(Math.sin(a) * r), Math.round(Math.cos(a) * r)];
    const g = groundAt(x, z, o);
    if (blockId(ow, x, g, z) !== top) continue;
    for (let y = g + 4; y <= g + 6; y++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (Math.abs(dx) + Math.abs(dz) < (y === g + 6 ? 2 : 4)) put(x + dx, y, z + dz, "minecraft:oak_leaves");
    for (let y = g + 1; y <= g + 5; y++) put(x, y, z, "minecraft:oak_log", { pillar_axis: "y" });
  }
  return out;
}
/** Somebody of the game's own. @param {any} ow @param {number} x @param {number} z @param {string} [job] "farmer", "nitwit" ... @param {{child?: boolean, biome?: number, y?: number}} [o] */
export function person(ow, x, z, job, o = {}) {
  const e = ow.spawnEntity(V, { x: x + 0.5, y: o.y ?? 64, z: z + 0.5 }, { spawnEvent: o.child ? "minecraft:entity_born" : "minecraft:spawn_from_village" });
  if (!o.child) {
    e.triggerEvent("zt:become_nobody");
    if (job === "nitwit") e.triggerEvent("zt:become_nitwit");
    else if (job) e.triggerEvent((/^(builder|guard|miner)$/.test(job) ? "zt:become_" : "minecraft:become_") + (job === "shepherd" ? "sheperd" : job));
  }
  return e;
}
/** Time goes by, by the clock as well. @param {number} n @param {(t: number) => any} [each] */
export function pass(n, each) {
  runTicks(n, (t) => {
    if (++world.timeOfDay >= 24000) {
      world.timeOfDay = 0;
      world.day++;
    }
    return each?.(t);
  });
}
/** From now till an hour of the day. @param {number} time @param {(t: number) => any} [each] */
export const until = (time, each) => pass((time - (world.timeOfDay % 24000) + 24000) % 24000 || 24000, each);
