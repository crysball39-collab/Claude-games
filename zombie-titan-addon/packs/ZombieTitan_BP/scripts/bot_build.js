// Building, as a player builds: its first house (a cottage of planks or cobblestone with log
// posts at its corners and a stepped roof, a door, a bed, a chest, a crafting table, a furnace and
// torches, put up block by block from inside; called away halfway, it comes back and finishes
// it), a Nether portal (an obsidian frame set into the ground, lit with flint and steel),
// and the End portal in a stronghold (an eye of ender in each frame).
import { system } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as D from "./bot_data.js";
import * as G from "./bot_gather.js";
import * as Inv from "./bot_inv.js";
import * as S from "./bot_skills.js";
import * as T from "./bot_travel.js";
import * as W from "./bot_world.js";
import { perm } from "./doors_build.js";
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

const m = D.mc;
/** Blocks a hut takes (walls, roof and a few to fill the floor), and the logs for its corner posts. */
export const HUT_BLOCKS = 74;
export const HUT_POSTS = 12;
const mid = (p) => ({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 });
const add = (o, x, y, z) => ({ x: o.x + x, y: o.y + y, z: o.z + z });

/** What it builds with: planks or cobblestone, whichever it has more of. @param {any} bot */
export function wallMaterial(bot) {
  return Inv.count(bot, m("cobblestone")) > Inv.count(bot, "planks") ? m("cobblestone") : "planks";
}

/**
 * Somewhere for a 5 by 5 hut near a point: level ground, little to clear, no water, nobody's
 * build in the way. Its corner (at floor level), or undefined. (It looks at one place a tick.)
 * @param {any} bot @param {Vector3} around @param {number} [most] how far from there it looks
 * @returns {Generator<undefined, Vector3 | undefined>}
 */
export function* hutSite(bot, around, most = 15) {
  const dim = bot.entity.dimension;
  const protect = S.protector(bot);
  let best;
  let bestScore = Infinity;
  for (let r = 0; r <= most; r += 3) {
    // (further off only if there's nothing good nearer)
    if (bestScore < r * 0.4 + 3) break;
    for (let a = 0; a < (r ? 8 : 1); a++) {
      const cx = Math.floor(around.x + Math.cos((a * Math.PI) / 4) * r);
      const cz = Math.floor(around.z + Math.sin((a * Math.PI) / 4) * r);
      let top;
      try {
        top = dim.getTopmostBlock({ x: cx, z: cz });
      } catch {
        continue;
      }
      if (!top || /leaves|log|water|lava/.test(top.typeId)) continue;
      const y = top.location.y + 1;
      let score = r * 0.4;
      let bad = false;
      for (let dx = -1; dx <= 5 && !bad; dx++) {
        for (let dz = -1; dz <= 5 && !bad; dz++) {
          const x = cx - 2 + dx;
          const z = cz - 2 + dz;
          const inside = dx >= 0 && dx <= 4 && dz >= 0 && dz <= 4;
          const below = B.idAt(dim, { x, y: y - 1, z });
          if (/water|lava/.test(below)) bad = true;
          if (inside && !D.isFloor(below)) score += 2;
          for (let dy = 0; dy < (inside ? 5 : 2); dy++) {
            const id = B.idAt(dim, { x, y: y + dy, z });
            if (id === "minecraft:air") continue;
            const k = D.blockInfo(id).kind;
            if (k === "liquid" || k === "lava" || k === "portal") bad = true;
            else if (k !== "air" && k !== "pass") {
              if (protect(x, y + dy, z, id)) bad = true;
              else score += inside ? 1 : 0.5;
            }
          }
          if (score >= bestScore) bad = true;
        }
      }
      if (!bad) {
        bestScore = score;
        best = { x: cx - 2, y, z: cz - 2 };
      }
      yield;
    }
  }
  return bestScore < 30 ? best : undefined;
}

/** The blocks of a hut in the order it puts them up: where, and whether it's a corner post. */
const HUT = (() => {
  /** @type {Array<[number, number, number, boolean]>} */
  const out = [];
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x <= 4; x++) {
      for (let z = 0; z <= 4; z++) {
        const edge = x === 0 || x === 4 || z === 0 || z === 4;
        if (!edge || (x === 2 && z === 0 && y <= 1)) continue;
        out.push([x, y, z, (x === 0 || x === 4) && (z === 0 || z === 4)]);
      }
    }
  }
  // the top of the roof before the rest of it (it stands inside)
  for (let x = 1; x <= 3; x++) for (let z = 1; z <= 3; z++) out.push([x, 4, z, false]);
  for (let x = 0; x <= 4; x++) for (let z = 0; z <= 4; z++) out.push([x, 3, z, false]);
  return out;
})();

/** How much of the house at a spot is up (0 to 1). @param {any} bot @param {{dim: string, o: Vector3}} site */
export function standing(bot, site) {
  const dim = bot.entity.dimension;
  if (dim.id !== site.dim) return 0;
  return HUT.filter(([x, y, z]) => D.isFloor(B.idAt(dim, add(site.o, x, y, z)))).length / HUT.length;
}

/**
 * Its first house: get the furniture and the blocks together, find a spot, clear it, and build
 * from inside: walls three high with log posts and a door, a stepped roof, then a bed, a chest, a
 * crafting table, a furnace and torches. The bed becomes where it respawns. It remembers the spot
 * until it's done, and goes on with what's there when it comes back to it.
 * Or a house like it for someone else (who), near where they asked for it (around), which it
 * remembers in `keep`; where that is, once it's done.
 * @param {any} bot @param {{who?: string, around?: Vector3, keep?: any}} [opt]
 * @returns {Generator<undefined, false | {dim: string, pos: Vector3, bed: Vector3, door: Vector3}>}
 */
export function* buildHome(bot, opt = {}) {
  if (!bot.world.build || bot.entity.dimension.id !== "minecraft:overworld") return false;
  const dim = bot.entity.dimension;
  const task = opt.who ? "building a house for " + opt.who : "building a house";
  const keep = opt.keep ?? bot.known;
  G.doing(bot, task);
  let site = keep.site;
  if (site && !opt.who && (site.dim !== dim.id || B.flat(site.o, bot.entity.location) > 160)) site = keep.site = undefined;
  const mat = site?.mat ?? wallMaterial(bot);
  const test = mat === "planks" ? (id) => D.GROUPS.planks.includes(id) : (id) => id === mat;
  // furniture first (it takes wood too)
  // (not what it had already put in before it was called away)
  const inside = new Set(site ? [[2, 0, 0], ...[1, 2, 3].flatMap((x) => [1, 2, 3].map((z) => [x, 0, z]))].map(([x, y, z]) => D.bare(B.idAt(dim, add(site.o, x, y, z)))) : []);
  for (const [id, n] of /** @type {Array<[string, number]>} */ ([[m("wooden_door"), 1], [m("bed"), 1], [m("chest"), 1], [m("crafting_table"), 1],
    [m("furnace"), 1], [m("torch"), 3]])) {
    // a bed if it can get one soon (no sheep about: the house first, the bed when it finds some)
    const bed = id === m("bed");
    if (inside.has(D.bare(id)) || (bed && Inv.has(bot, (x) => /bed$/.test(x)))) continue;
    // (someone's waiting for theirs: a bed only if there are sheep right here, a furnace if it has the stone)
    if (opt.who && bed && Inv.count(bot, m("white_wool")) < 3 && !G.findPrey(bot, [m("sheep")], 20)) continue;
    if (opt.who && id === m("furnace") && !Inv.has(bot, id) && Inv.count(bot, "stone_tool") < 8 + (mat === m("cobblestone") ? HUT_BLOCKS : 0)) continue;
    const soon = bed || id === m("torch") ? { deadline: system.currentTick + (opt.who ? 1200 : 2400) } : undefined;
    if (Inv.count(bot, id) < n && !(yield* G.obtain(bot, id, n, soon))) {
      if (id === m("torch") || bed) continue;
      return false;
    }
  }
  // what's still to go up
  const missing = (o, post) => HUT.filter(([x, y, z, p]) => p === post && !D.isFloor(B.idAt(dim, add(o, x, y, z)))).length;
  const blocks = site ? missing(site.o, false) + 2 : HUT_BLOCKS;
  if (!(yield* G.obtain(bot, mat, blocks))) return false;
  const posts = site ? missing(site.o, true) : HUT_POSTS;
  if (posts && Inv.count(bot, "log") < posts) yield* G.obtain(bot, "log", posts, { deadline: system.currentTick + 2400 });
  if (G.underground(bot)) yield* G.toSurface(bot);
  const by = site?.o ?? opt.around;
  if (by && B.flat(bot.entity.location, by) > 24 && !(yield* T.travel(bot, by, { r: 6 }))) return false;
  if (!site) {
    let o = yield* hutSite(bot, opt.around ?? bot.entity.location, opt.around ? 30 : 15);
    // (rough country: a bit further off, and a good look round there)
    for (let k = 0; !o && !opt.who && k < 5 && !bot.abort; k++) {
      G.doing(bot, "looking for a good spot for its house");
      yield* G.explore(bot, { far: 32 });
      if (G.underground(bot)) yield* G.toSurface(bot);
      o = yield* hutSite(bot, bot.entity.location, 24);
    }
    if (!o) return false;
    site = keep.site = { dim: dim.id, o, mat };
  }
  const o = site.o;
  G.doing(bot, task);
  const centre = add(o, 2, 0, 2);
  if (!(yield* S.goTo(bot, { ...centre, r: 0.4 }, { tries: 3 }))) {
    // no way in: somewhere else, if it hadn't started
    if ((site.fails = (site.fails ?? 0) + 1) > 2) keep.site = undefined;
    return false;
  }
  const isWall = (x, z) => x === 0 || x === 4 || z === 0 || z === 4;
  const isDoor = (x, y, z) => x === 2 && z === 0 && y <= 1;
  const built = new Set(HUT.map(([x, y, z]) => `${x},${y},${z}`));
  // clear the inside, the doorway and the step in front of it; flowers and grass where walls go
  for (let y = 4; y >= 0; y--) {
    for (let x = 0; x <= 4; x++) {
      for (let z = -1; z <= 4; z++) {
        if (z === -1 && (x !== 2 || y > 1)) continue;
        const p = add(o, x, y, z);
        const id = B.idAt(dim, p);
        const k = D.blockInfo(id).kind;
        if (k === "air" || (k === "door" && isDoor(x, y, z))) continue;
        // (its own furniture and walls from before stay)
        if (bot.placed.has(S.placedKey(dim, p)) && (built.has(`${x},${y},${z}`) || y === 0)) continue;
        const mustClear = !isWall(x, z) || isDoor(x, y, z) || z === -1 || k === "pass" || k === "climb";
        if (y >= 3 && k !== "pass") continue;
        if (mustClear && !(yield* S.mineBlock(bot, p, { noCollect: true }))) return false;
      }
    }
  }
  yield* S.collect(bot, centre, 4, 40);
  if (!(yield* S.goTo(bot, { ...centre, r: 0.4 }, { tries: 2 }))) return false;
  // a floor where the ground has holes
  for (let x = 1; x <= 3; x++) {
    for (let z = 1; z <= 3; z++) {
      const p = add(o, x, -1, z);
      if (!D.isFloor(B.idAt(dim, p))) yield* S.placeBlock(bot, p, test);
    }
  }
  // walls, bottom up, then the roof
  const isLog = (id) => D.GROUPS.log.includes(id);
  let level = 0;
  // (a second round for the ones someone was standing in the way of)
  for (const [x, y, z, post] of [...HUT, ...HUT]) {
    const p = add(o, x, y, z);
    if (D.isFloor(B.idAt(dim, p))) continue;
    if (y !== level) {
      // keep standing in the middle
      level = y;
      if (B.flat(bot.entity.location, { x: centre.x + 0.5, z: centre.z + 0.5 }) > 0.6) yield* S.goTo(bot, { ...centre, r: 0.3 }, { tries: 1 });
    }
    if (post && Inv.has(bot, isLog) && (yield* S.placeBlock(bot, p, isLog))) continue;
    // out of blocks: more of them, and back to it (it knows where it was)
    if (!(yield* S.placeBlock(bot, p, test)) && !Inv.has(bot, test)) return false;
  }
  // the door, facing out
  if (D.blockInfo(B.idAt(dim, add(o, 2, 0, 0))).kind !== "door") yield* S.placeBlock(bot, add(o, 2, 0, 0), m("wooden_door"), { yaw: 180 });
  // inside: the bed along the left wall, the chest, crafting table and furnace at the back
  const bed = add(o, 1, 0, 2);
  yield* S.placeBlock(bot, bed, (id) => id === m("bed") || /_bed$/.test(id), { yaw: 0 });
  const chest = add(o, 3, 0, 3);
  yield* S.placeBlock(bot, chest, m("chest"), { yaw: 180 });
  const table = add(o, 3, 0, 2);
  yield* S.placeBlock(bot, table, m("crafting_table"));
  const furnace = add(o, 2, 0, 3);
  yield* S.placeBlock(bot, furnace, m("furnace"), { yaw: 180 });
  yield* S.placeBlock(bot, add(o, 1, 0, 1), m("torch"));
  // torches either side of the door, outside
  for (const tx of [1, 3]) {
    const p = add(o, tx, 0, -1);
    if (D.isFloor(B.idAt(dim, { ...p, y: p.y - 1 })) && B.blockAt(dim, p)?.isAir) yield* S.placeBlock(bot, p, m("torch"));
  }
  keep.site = undefined;
  const house = { dim: dim.id, pos: centre, bed, door: add(o, 2, 0, 0) };
  // (someone else's: out of it, and it's theirs)
  if (opt.who) {
    yield* S.goTo(bot, { ...add(o, 2, 0, -3), r: 1.5 }, { tries: 2 });
    return house;
  }
  bot.home = { dim: dim.id, pos: centre, corner: o, door: add(o, 2, 0, 0), bed, chests: [chest], stash: {},
    stations: { crafting_table: table, furnace } };
  if (B.idAt(dim, bed).includes("bed")) bot.spawn = { dim: dim.id, pos: bed };
  bot.events.push({ kind: "built_home", at: system.currentTick });
  return house;
}

/**
 * A house with no bed in it yet: get one (wool from sheep), take it home and put it by the wall.
 * @param {any} bot
 */
export function* bedAtHome(bot) {
  const h = bot.home;
  if (!h || !bot.world.build) return false;
  if (!Inv.has(bot, (id) => /bed$/.test(id)) && !(yield* G.obtain(bot, m("bed"), 1))) return false;
  G.doing(bot, "putting a bed in its house");
  if (bot.entity.dimension.id !== h.dim) return false;
  if (!(yield* S.goTo(bot, { ...h.pos, r: 1.5 }, { tries: 3 }))) return false;
  const dim = bot.entity.dimension;
  // where it planned the bed, or any free spot by the wall inside
  const spots = [h.bed, ...[[1, 1], [1, 3], [3, 1], [2, 2]].map(([x, z]) => add(h.corner, x, 0, z))];
  for (const p of spots) {
    if (!D.isPassable(B.idAt(dim, p)) || !D.isPassable(B.idAt(dim, { ...p, z: p.z + 1 }))) continue;
    if (yield* S.placeBlock(bot, p, (id) => id === m("bed") || /_bed$/.test(id), { yaw: 0 })) {
      h.bed = p;
      if (B.idAt(dim, p).includes("bed")) bot.spawn = { dim: dim.id, pos: p };
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- the Nether portal
/**
 * A place for a portal near home: four blocks wide in a line, five high, set one block into
 * level ground, with room to walk up to it from either side.
 * @param {any} bot @param {Vector3} around
 */
export function portalSite(bot, around) {
  const dim = bot.entity.dimension;
  const protect = S.protector(bot);
  for (let r = 3; r <= 16; r += 2) {
    for (let a = 0; a < 12; a++) {
      const x0 = Math.floor(around.x + Math.cos((a * Math.PI) / 6) * r);
      const z0 = Math.floor(around.z + Math.sin((a * Math.PI) / 6) * r);
      let top;
      try {
        top = dim.getTopmostBlock({ x: x0, z: z0 });
      } catch {
        continue;
      }
      if (!top) continue;
      const y = top.location.y + 1;
      let ok = true;
      for (let dx = -1; dx <= 4 && ok; dx++) {
        for (let dz = -1; dz <= 1 && ok; dz++) {
          const ground = B.idAt(dim, { x: x0 + dx, y: y - 1, z: z0 + dz });
          if (!D.isFloor(ground) || (dz === 0 && dx >= 1 && dx <= 2 && protect(x0 + dx, y - 1, z0, ground))) ok = false;
          for (let dy = 0; dy <= (dz === 0 ? 3 : 2) && ok; dy++) {
            const k = D.blockInfo(B.idAt(dim, { x: x0 + dx, y: y + dy, z: z0 + dz })).kind;
            if (k !== "air" && k !== "pass") ok = false;
          }
        }
      }
      if (ok) return { x: x0, y, z: z0 };
    }
  }
  return undefined;
}

/**
 * Build a Nether portal and light it: ten obsidian (the corners left out), the bottom set
 * into the ground so it walks straight in, flint and steel to the inside.
 * @param {any} bot @param {Vector3} [around] near where (by its home, if it isn't told)
 */
export function* buildPortal(bot, around) {
  const dim = bot.entity.dimension;
  if (dim.id !== "minecraft:overworld" || !bot.world.build) return false;
  if (!(yield* G.obtain(bot, m("obsidian"), 10))) return false;
  if (!(yield* G.obtain(bot, m("flint_and_steel"), 1))) return false;
  G.doing(bot, "building a Nether portal");
  const near = around ?? (bot.home && bot.home.dim === dim.id ? bot.home.pos : bot.entity.location);
  if (G.underground(bot)) yield* G.toSurface(bot);
  if (B.flat(bot.entity.location, near) > 24 && !(yield* T.travel(bot, near, { r: 6 })) && around) return false;
  const o = portalSite(bot, near) ?? portalSite(bot, bot.entity.location);
  if (!o) {
    yield* G.explore(bot, { far: 24 });
    return false;
  }
  const stand = { x: o.x + 1, y: o.y, z: o.z + 2 };
  if (!(yield* S.goTo(bot, { ...stand, r: 1.2 }, { tries: 3 }))) return false;
  const ob = (id) => id === m("obsidian");
  // the bottom, in the ground
  for (const x of [1, 2]) {
    const p = add(o, x, -1, 0);
    if (B.idAt(dim, p) !== m("obsidian")) {
      if (!(yield* S.mineBlock(bot, p, { noCollect: true }))) return false;
      if (!(yield* S.placeBlock(bot, p, ob))) return false;
    }
  }
  // the sides, bottom up, and the top
  for (const [x, y] of [[0, 0], [3, 0], [0, 1], [3, 1], [0, 2], [3, 2], [1, 3], [2, 3]]) {
    const p = add(o, x, y, 0);
    if (B.idAt(dim, p) === m("obsidian")) continue;
    if (!(yield* S.placeBlock(bot, p, ob))) return false;
  }
  // light it
  if (!Inv.hold(bot, m("flint_and_steel"))) return false;
  B.lookAt(bot, mid(add(o, 1, 0, 0)), 20, 4);
  yield* S.wait(8);
  B.swing(bot);
  const pm = perm({ id: "minecraft:portal", states: { portal_axis: "x" } });
  if (!pm) return false;
  try {
    dim.playSound("fire.ignite", mid(add(o, 1, 0, 0)), { volume: 1, pitch: 1 });
    for (const x of [1, 2]) for (let y = 0; y <= 2; y++) dim.setBlockPermutation(add(o, x, y, 0), pm);
    dim.playSound("portal.trigger", mid(add(o, 1, 1, 0)), { volume: 0.6, pitch: 1 });
  } catch {
    return false;
  }
  if (Inv.wearHeld(bot, 1) === "broke") S.onToolBroke(bot, m("flint_and_steel"));
  const at = add(o, 1, 0, 0);
  bot.known.portal = { dim: dim.id, pos: at };
  W.remember("portal", dim.id, at, { by: bot.name }, 8);
  bot.events.push({ kind: "built_portal", at: system.currentTick });
  return true;
}

// ---------------------------------------------------------------- the End portal
/** The frame blocks of a portal room near a point, and the hole in their middle. @param {any} dim @param {Vector3} near */
export function endFrame(dim, near) {
  const frames = S.findBlocks(dim, near, [m("end_portal_frame")], 12, 6);
  if (frames.length < 4) return undefined;
  const y = frames[0].y;
  const ring = frames.filter((f) => f.y === y);
  const xs = ring.map((f) => f.x);
  const zs = ring.map((f) => f.z);
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y };
  const centre = { x: (box.x0 + box.x1) / 2, y, z: (box.z0 + box.z1) / 2 };
  return { frames: ring, box, centre };
}
/** @param {any} dim @param {Vector3} p */
function hasEye(dim, p) {
  try {
    return !!dim.getBlock(p)?.permutation.getState("end_portal_eye_bit");
  } catch {
    return false;
  }
}
/** How many eyes the frame still needs. @param {any} dim @param {Vector3} near */
export function eyesNeeded(dim, near) {
  const f = endFrame(dim, near);
  if (!f) return 12;
  return f.frames.filter((p) => !hasEye(dim, p)).length + Math.max(0, 12 - f.frames.length);
}
/** Is the portal open? @param {any} dim @param {Vector3} near */
export function endPortalOpen(dim, near) {
  return S.findBlocks(dim, near, [m("end_portal")], 8, 3).length > 0;
}

/**
 * Put an eye of ender in each empty frame; with all twelve in, the portal opens.
 * @param {any} bot @param {Vector3} near
 */
export function* lightEndPortal(bot, near) {
  const dim = bot.entity.dimension;
  const f = endFrame(dim, near);
  if (!f) return false;
  if (endPortalOpen(dim, f.centre)) return true;
  G.doing(bot, "putting eyes of ender in the portal");
  for (const p of f.frames) {
    if (hasEye(dim, p)) continue;
    if (!Inv.has(bot, m("ender_eye"))) return false;
    if (B.dist(B.eye(bot), mid(p)) > 4.2) {
      // stand on the room floor beside the frame, outside the ring
      const out = { x: Math.sign(p.x - f.centre.x), z: Math.sign(p.z - f.centre.z) };
      const ok = yield* S.goTo(bot, { x: p.x + out.x, y: p.y, z: p.z + out.z, r: 2 }, { tries: 2, maxNodes: 1500, digAny: true });
      if (!ok) return false;
    }
    Inv.hold(bot, m("ender_eye"));
    B.lookAt(bot, mid(p), 12, 4);
    yield* S.wait(6);
    B.swing(bot);
    try {
      const b = dim.getBlock(p);
      b.setPermutation(b.permutation.withState("end_portal_eye_bit", true));
      dim.playSound("block.end_portal_frame.fill", mid(p), { volume: 1, pitch: 1 });
    } catch {
      return false;
    }
    Inv.take(bot, m("ender_eye"), 1);
  }
  if (f.frames.length < 12 || f.frames.some((p) => !hasEye(dim, p))) return false;
  const pm = perm({ id: "minecraft:end_portal" });
  if (!pm) return false;
  try {
    for (let x = f.box.x0 + 1; x < f.box.x1; x++) for (let z = f.box.z0 + 1; z < f.box.z1; z++) dim.setBlockPermutation({ x, y: f.box.y, z }, pm);
    dim.playSound("block.end_portal.spawn", f.centre, { volume: 1, pitch: 1 });
  } catch {
    return false;
  }
  W.remember("stronghold", dim.id, f.centre, { room: f.centre, open: true }, 64);
  bot.events.push({ kind: "end_portal", at: system.currentTick });
  return true;
}
