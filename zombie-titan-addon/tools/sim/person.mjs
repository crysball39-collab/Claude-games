// A simulated person for the tests: walks about as people do (round trees, up and down hills), picks up what's thrown to it, talks to Players.
import { ItemStack, blockId, log, runTicks, sim, system, world } from "@minecraft/server";
export const SPEED = { sneak: 0.0655, walk: 0.2158, sprint: 0.2806, hop: 0.356 };
const passable = (id) => id === "minecraft:air" || /short_grass|tall_grass|fern|sapling|torch|flower|dandelion|poppy|bush|snow_layer|carpet|sign|deadbush|water|vine/.test(id);
export function person(dim, at, name = "Steve") {
  const p = dim.spawnEntity("minecraft:player", { ...at });
  p.name = name;
  p.got = new Map();
  p.pickup = true;
  p.route = [];
  p.speedNow = 0;
  let ground = true;
  let hopT = 0;
  Object.defineProperty(p, "isOnGround", { get: () => ground, configurable: true });
  const floorAt = (x, z, y0) => {
    for (const dy of [0, 1, -1, -2, -3]) {
      const y = y0 + dy;
      const under = blockId(dim, x, y - 1, z);
      if (passable(under) || /leaves|cactus|lava|berry|magma/.test(under)) continue;
      if (!passable(blockId(dim, x, y, z)) || !passable(blockId(dim, x, y + 1, z))) continue;
      if (/water|lava|berry/.test(blockId(dim, x, y, z))) continue;
      return y;
    }
    return undefined;
  };
  p.floorAt = floorAt;
  /** A way over the ground to near a place (A* over columns). */
  p.wayTo = (tx, tz, max = 12000) => {
    const s = { x: Math.floor(p.location.x), y: Math.round(p.location.y), z: Math.floor(p.location.z), g: 0, prev: undefined };
    const key = (n) => n.x + "," + n.z + "," + n.y;
    const h = (n) => Math.hypot(n.x - tx, n.z - tz);
    const open = [s];
    s.f = h(s);
    const seen = new Map([[key(s), s]]);
    let best = s;
    let n = 0;
    while (open.length && n++ < max) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
      const c = open.splice(bi, 1)[0];
      if (c.done) continue;
      c.done = true;
      if (h(c) < h(best)) best = c;
      if (h(c) < 1.5) break;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        if (dx && dz && (floorAt(c.x + dx, c.z, c.y) !== c.y || floorAt(c.x, c.z + dz, c.y) !== c.y)) continue;
        const y = floorAt(c.x + dx, c.z + dz, c.y);
        if (y === undefined || (dx && dz && y !== c.y)) continue;
        const q = { x: c.x + dx, y, z: c.z + dz, g: c.g + Math.hypot(dx, dz) + (y > c.y ? 0.6 : 0), prev: c };
        q.f = q.g + h(q) * 1.1;
        const k = key(q);
        const o = seen.get(k);
        if (o && o.g <= q.g) continue;
        seen.set(k, q);
        open.push(q);
      }
    }
    const out = [];
    for (let c = best; c; c = c.prev) out.push({ x: c.x + 0.5, y: c.y, z: c.z + 0.5 });
    return out.reverse();
  };
  p.go = (tx, tz, how = "walk") => {
    p.route = p.wayTo(tx, tz);
    p.how = how;
    return p.route.length;
  };
  p.stopHere = () => { p.route = []; };
  /** a tick of the person */
  p.step = () => {
    if (p.dead) return;
    const l = p.location;
    p.isSneaking = p.how === "sneak" && p.route.length > 0;
    p.isSprinting = (p.how === "sprint" || p.how === "hop") && p.route.length > 0;
    let left = p.route.length ? SPEED[p.how] : 0;
    p.speedNow = left;
    let x = l.x, z = l.z, base = p.baseY ?? l.y;
    while (left > 0 && p.route.length) {
      const q = p.route[0];
      const d = Math.hypot(q.x - x, q.z - z);
      if (d <= left) {
        x = q.x; z = q.z; base = q.y; left -= d;
        p.route.shift();
      } else {
        x += ((q.x - x) / d) * left; z += ((q.z - z) / d) * left; left = 0;
        const nx = q.x - x, nz = q.z - z;
        p.rotation = { x: 0, y: (Math.atan2(-nx, nz) * 180) / Math.PI };
        // (up onto a step as it's reached)
        if (q.y > base && Math.hypot(nx, nz) < 0.8) base = q.y;
      }
    }
    // standing still they fall if there's no ground under them (fell: how often it was dug away)
    if (!p.route.length && Math.abs(base - Math.round(base)) < 0.01) {
      const at = `${x},${Math.round(base)},${z}`;
      if ([[-0.29, -0.29], [0.29, -0.29], [-0.29, 0.29], [0.29, 0.29]].every(([dx, dz]) => passable(blockId(dim, Math.floor(x + dx), Math.round(base) - 1, Math.floor(z + dz))))) {
        base = Math.round(base) - 1;
        if (p.stood === at) p.fell = (p.fell ?? 0) + 1;
      } else p.stood = at;
    }
    p.baseY = base;
    let y = base;
    if (p.how === "hop" && p.route.length) {
      hopT = (hopT + 1) % 12;
      y += 1.25 * 4 * (hopT / 12) * (1 - hopT / 12);
      ground = hopT === 0;
    } else { ground = true; hopT = 0; }
    p.location = { x, y, z };
    // what's thrown to it
    if (p.pickup && system.currentTick % 4 === 0) {
      for (const e of [...dim.entities]) {
        if (!e.valid || e.typeId !== "minecraft:item") continue;
        if (Math.hypot(e.location.x - x, e.location.z - z) > 1.6 || Math.abs(e.location.y - y) > 1.8) continue;
        const it = e.getComponent("minecraft:item")?.itemStack;
        if (!it) continue;
        e.lies = (e.lies ?? 0) + 1;
        if (e.lies < 6) continue;
        p.got.set(it.typeId, (p.got.get(it.typeId) ?? 0) + it.amount);
        p.getComponent("minecraft:inventory").container.addItem?.(it);
        e.remove();
      }
    }
  };
  p.has = (re) => [...p.got].filter(([id]) => (typeof re === "string" ? id === "minecraft:" + re : re.test(id))).reduce((s, [, n]) => s + n, 0);
  p.chop = (id = /_log$/, r = 4) => {
    // breaks a block of a kind beside it, as a person would
    const l = p.location;
    let best, bd = r;
    for (let dx = -r; dx <= r; dx++) for (let dy = -1; dy <= 3; dy++) for (let dz = -r; dz <= r; dz++) {
      const q = { x: Math.floor(l.x) + dx, y: Math.floor(l.y) + dy, z: Math.floor(l.z) + dz };
      const b = blockId(dim, q.x, q.y, q.z);
      const d = Math.hypot(dx, dy, dz);
      if (id.test(b) && d < bd) { best = { q, b }; bd = d; }
    }
    if (!best) return undefined;
    const block = dim.getBlock(best.q);
    const perm = block.permutation;
    block.setType("minecraft:air");
    world.afterEvents.playerBreakBlock.fire({ player: p, block, brokenBlockPermutation: perm, dimension: dim });
    return best;
  };
  return p;
}
export const chat = (from, name) => log.messages.slice(from).filter((x) => typeof x === "string" && x.startsWith(`<${name}>`)).map((x) => x.replace(/^<[^>]*> /, ""));
