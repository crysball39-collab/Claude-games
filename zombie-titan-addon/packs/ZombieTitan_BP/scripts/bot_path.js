// How a Player finds its way: an A* search over the blocks around it. Besides walking (straight
// and on the diagonal), jumping up a block, dropping down (three blocks, or further into water),
// swimming, climbing ladders and going through doors, it can jump over a gap, tunnel through
// blocks it can mine, dig a staircase down, bridge over a gap and pillar up, when it has blocks to
// place. It keeps away from lava and never digs into a block that holds lava back.
//
// It has to be quick: a phone runs scripts slowly, and a search that takes too long in one tick
// makes the whole game stutter. So the blocks round the start are kept as numbers in one flat
// piece of memory that every search uses in turn, and all the searches together get only a few
// milliseconds of each tick (BUDGET); what isn't done goes on in the next.
import { system } from "@minecraft/server";
import * as D from "./bot_data.js";
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {import("@minecraft/server").Vector3} Vector3 */

/**
 * @typedef {{x: number, y: number, z: number, how: string, mine?: number[][], place?: number[], door?: number[], len?: number}} Step
 * how: walk, up, down, swim, climb, leap, pillar, bridge, dig. mine: blocks to break first (top to
 * bottom); place: a block to put down (bridge: under the next step; pillar: where it stood);
 * door: a door to open on the way; len: how far a straight walk to it is (in `way`).
 */
/**
 * @typedef {{path: Step[], way: Step[], complete: boolean, expanded: number, lost?: boolean, last?: boolean}} Route
 * path: every block of the way; way: the same with the blocks between straight walks left out.
 * lost: the search was dropped (someone else needed the work space): look again.
 */

/** What all the searches together may do in one tick: blocks looked at, and milliseconds. */
export const BUDGET = { nodes: 420, ms: 5 };

// ---------------------------------------------------------------- the work space
// A cube of 128 blocks about the start; a block's place in it is y * 128 * 128 + z * 128 + x.
const SIDE = 128;
const HALF = 64;
const DZ = 128;
const DY = 128 * 128;
const MAX_NODES = 60000;
/** the kind of block at each place (a number in the search's own list of kinds; 0: not looked at yet) */
let cells;
/** may it be mined: 0 not worked out, 1 no, 2 yes, 3 yes but water floods in, 4 yes with loose blocks above */
let verdicts;
/** the cost of the best way there so far, in sixteenths of a block (0: none yet) */
let costs;
// the ways so far: where, from which, how, at what cost
let nodeCell;
let nodePrev;
let nodeHow;
let nodeCost;
/** the layers the last search touched (only those need clearing) */
let lowest = SIDE;
let highest = -1;
/** the search using it now, and when it last did anything */
let owner;
let ownerAt = 0;

/** @param {object} who */
function takeSpace(who) {
  const now = system.currentTick;
  // (one that was dropped half way, its Player busy with something else, doesn't hold others up)
  if (owner && owner !== who && now - ownerAt < 4 && now >= ownerAt) return false;
  owner = who;
  ownerAt = now;
  if (!cells) {
    cells = new Uint8Array(SIDE * SIDE * SIDE);
    verdicts = new Uint8Array(SIDE * SIDE * SIDE);
    costs = new Uint16Array(SIDE * SIDE * SIDE);
    nodeCell = new Int32Array(MAX_NODES);
    nodePrev = new Int32Array(MAX_NODES);
    nodeHow = new Uint8Array(MAX_NODES);
    nodeCost = new Int32Array(MAX_NODES);
  } else if (highest >= lowest) {
    cells.fill(0, lowest * DY, (highest + 1) * DY);
    verdicts.fill(0, lowest * DY, (highest + 1) * DY);
    costs.fill(0, lowest * DY, (highest + 1) * DY);
  }
  lowest = SIDE;
  highest = -1;
  return true;
}

let budgetTick = -1;
let budgetLeft = 0;
let budgetStart = 0;
/** (a search run to the end at once isn't held to the tick's budget) */
let rush = 0;
/** Is there time left this tick for a few more blocks? @param {number} n */
function mayGoOn(n) {
  if (rush) return true;
  if (system.currentTick !== budgetTick) {
    budgetTick = system.currentTick;
    budgetLeft = BUDGET.nodes;
    budgetStart = Date.now();
  }
  budgetLeft -= n;
  return budgetLeft > 0 && Date.now() - budgetStart < BUDGET.ms;
}

// ---------------------------------------------------------------- what a kind of block is to a body
const OPEN = 1;       // it passes through
const WATER = 2;
const LAVA = 4;
const CLIMB = 8;
const FLOOR = 16;     // it stands on it
const DOOR = 32;      // closed, and it can open it
const LOOSE = 64;     // falls when what's under it goes
const ROOM = OPEN | WATER | CLIMB;

const WALK = 1;
const UP = 2;
const DOWN = 3;
const SWIM = 4;
const CLIMBS = 5;
const PILLAR = 6;
const BRIDGE = 7;
const DIG = 8;
const DIG_DOWN = 9;
const STAIR = 10;     // down a block, breaking its way
const CUT = 11;       // break what's in the way, then drop
const LEAP = 12;
const HOW = ["", "walk", "up", "down", "swim", "climb", "pillar", "bridge", "dig", "dig", "down", "down", "leap"];
/** (or'ed into how it got there: the danger of the lava beside it is already counted) */
const HOT = 64;

const SIDES = [1, -1, DZ, -DZ];
/** diagonals, as pairs of SIDES */
const DIAG_A = [0, 0, 1, 1];
const DIAG_B = [2, 3, 2, 3];

/**
 * Search for a way from start to the goal.
 * @param {Dimension} dim
 * @param {Vector3} start its feet block
 * @param {{x?: number, y?: number, z?: number, r?: number, test?: (x: number, y: number, z: number) => boolean}} goal
 *   reach within r of (x, y, z); leave out y for "any height"; or a test (with x, z, r, and y if
 *   that's known, saying roughly where the places that pass it are, if they're far)
 * @param {{mine?: (id: string) => number, blocks?: number, maxNodes?: number, protect?: (x: number, y: number, z: number, id: string) => boolean,
 *   maxDrop?: number, digDown?: boolean, avoidWater?: boolean, weight?: number, price?: number, portal?: boolean, blocked?: Set<string>, noLeap?: boolean,
 *   shun?: {x: number, y: number, z: number, r: number}[], ground?: (id: string) => number}} o
 *   mine: ticks to break a block with its tools (Infinity: it can't); blocks: blocks it can place;
 *   weight: how much to trust the straight-line distance (above 1 is faster, a little less direct);
 *   portal: it may step into a portal (it means to go through); blocked: "x,y,z" of blocks it found it
 *   couldn't walk through though it took them for open; shun: what it goes well round if it can; ground: what
 *   walking on a kind of block (or through it) costs besides, in sixteenths of a block: villagers keep to the path
 * @returns {Generator<undefined, Route>}
 */
export function* search(dim, start, goal, o = {}) {
  const me = {};
  while (!takeSpace(me)) yield;
  try {
    return yield* run(me, dim, start, goal, o);
  } finally {
    if (owner === me) owner = undefined;
  }
}

/** @param {object} me @param {Dimension} dim @param {Vector3} start @param {any} goal @param {any} o @returns {Generator<undefined, Route>} */
function* run(me, dim, start, goal, o) {
  const C = cells;
  const V = verdicts;
  const G = costs;
  const NC = nodeCell;
  const NP = nodePrev;
  const NH = nodeHow;
  const NG = nodeCost;
  const sx = Math.floor(start.x);
  const sy = Math.floor(start.y);
  const sz = Math.floor(start.z);
  // where the cube's corner is in the world
  const ox = sx - HALF;
  const oy = sy - HALF;
  const oz = sz - HALF;
  const minY = dim.heightRange.min;
  const maxY = dim.heightRange.max;
  const maxNodes = o.maxNodes ?? 4000;
  const maxDrop = o.maxDrop ?? 3;
  const canPlace = (o.blocks ?? 0) > 0;
  const mineTicks = o.mine;
  const protect = o.protect;
  const W = (o.weight ?? 1.5) * 16;

  // ---- the blocks: each kind it meets gets a number, with what it is and what breaking it costs
  /** @type {Map<string, number>} */
  const kinds = new Map();
  const ids = [""];
  const flags = [0];
  /** cost of breaking one (0: it can't, or there's nothing to break) */
  const breaks = [0];
  /** what walking on one costs besides, or through it */
  const dear = [0, 0];
  const priced = !!o.ground;
  const NOWHERE = 1;     // not loaded, or beyond the world
  ids.push("");
  flags.push(0);
  breaks.push(0);
  const kindNo = (id, open, stuck) => {
    const key = open ? id + "|open" : stuck ? id + "|stuck" : id;
    let k = kinds.get(key);
    if (k !== undefined) return k;
    if (ids.length > 250) return NOWHERE;
    const info = D.blockInfo(id);
    const kind = info.kind;
    let f = 0;
    if (stuck) f = 0;
    else if (kind === "air" || kind === "pass") f = OPEN;
    else if (kind === "liquid") f = WATER;
    else if (kind === "lava") f = LAVA;
    else if (kind === "climb") f = CLIMB;
    else if (kind === "portal") f = o.portal ? OPEN : 0;
    else if (kind === "door") f = open ? OPEN | FLOOR : /iron_/.test(id) ? FLOOR : FLOOR | DOOR;
    else if (kind === "solid") f = FLOOR;
    if (/sand$|gravel$|concrete_powder$/.test(id)) f |= LOOSE;
    let cost = 0;
    if (mineTicks && (stuck || (kind !== "air" && kind !== "pass" && kind !== "liquid" && kind !== "lava" && kind !== "portal"))) {
      const t = mineTicks(id);
      if (Number.isFinite(t) && t <= 600) cost = Math.round(18 + 2.6 * t);
    }
    k = ids.length;
    ids.push(id);
    flags.push(f);
    breaks.push(cost);
    dear.push(o.ground ? o.ground(id) : 0);
    kinds.set(key, k);
    return k;
  };
  const load = (i) => {
    const yy = i >> 14;
    if (yy < lowest) lowest = yy < 0 ? 0 : yy;
    if (yy > highest) highest = yy > SIDE - 1 ? SIDE - 1 : yy;
    const y = yy + oy;
    let k = NOWHERE;
    if (y >= minY && y < maxY && yy >= 0 && yy < SIDE) {
      let b;
      try {
        b = dim.getBlock({ x: (i & 127) + ox, y, z: ((i >> 7) & 127) + oz });
      } catch {
        b = undefined;
      }
      if (b) {
        const id = b.typeId;
        k = kinds.get(id);
        if (k === undefined) k = kindNo(id, false, false);
        if ((flags[k] & DOOR) !== 0) {
          let open = false;
          try {
            open = !!b.permutation.getState("open_bit");
          } catch {
            open = false;
          }
          if (open) k = kindNo(id, true, false);
        }
      }
    } else if (y >= maxY) k = kindNo("minecraft:air", false, false);
    C[i] = k;
    return k;
  };
  const f = (i) => flags[C[i] || load(i)];
  /** What the ground at a place costs besides the walk: what it'd stand on, and what it'd stand in. */
  const toll = (i) => (priced ? dear[C[i] || load(i)] + dear[C[i - DY] || load(i - DY)] : 0);
  // blocks it walked into that it took for open: solid this time (and broken if they're in the way)
  if (o.blocked) {
    for (const key of o.blocked) {
      const [x, y, z] = key.split(",").map(Number);
      const cx = x - ox;
      const cy = y - oy;
      const cz = z - oz;
      if (cx < 0 || cx >= SIDE || cy < 0 || cy >= SIDE || cz < 0 || cz >= SIDE) continue;
      const i = cy * DY + cz * DZ + cx;
      const id = ids[C[i] || load(i)];
      if (id) C[i] = kindNo(id, false, true);
    }
  }

  /** Whether a block may be broken, worked out once: never one that holds lava back. */
  const judge = (i) => {
    const k = C[i] || load(i);
    let v = 1;
    if (breaks[k] > 0) {
      const u = f(i + DY);
      const a = f(i + 1);
      const b = f(i - 1);
      const c = f(i + DZ);
      const d = f(i - DZ);
      const around = u | a | b | c | d;
      if ((around & LAVA) === 0 && !(protect && protect((i & 127) + ox, (i >> 14) + oy, ((i >> 7) & 127) + oz, ids[k]))) {
        // (water next to it floods in: it'd be digging in water, at a crawl. Another way, if any)
        v = (around & WATER) !== 0 ? 3 : (u & LOOSE) !== 0 ? 4 : 2;
      }
    }
    V[i] = v;
    return v;
  };
  /** What it costs to have a block out of the way (0: it's open, -1: it can't). */
  const clear = (i) => {
    const k = C[i] || load(i);
    if ((flags[k] & (ROOM | DOOR)) !== 0) return 0;
    const v = V[i] || judge(i);
    if (v === 1) return -1;
    return breaks[k] + (v === 3 ? 420 : v === 4 ? 50 : 0);
  };

  // ---- the goal
  const gx = goal.x;
  const gy = goal.y;
  const gz = goal.z;
  const test = goal.test;
  const r = goal.r ?? 0.5;
  // a goal that's a test can still say roughly where it is (x, z): the search aims there
  const blind = !!test && gx === undefined && gz === undefined;
  const far = (i) => {
    if (blind) return 0;
    const dx = gx === undefined ? 0 : (i & 127) + ox - gx;
    const dz = gz === undefined ? 0 : ((i >> 7) & 127) + oz - gz;
    if (test) {
      const dy = gy === undefined ? 0 : (i >> 14) + oy - gy;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - (goal.r ?? 0);
      return d > 0 ? d : 0;
    }
    const dy = gy === undefined ? 0 : (i >> 14) + oy - gy;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  };

  // ---- the ways still to try, in order of how good they look (half a block to a bin)
  /** @type {number[][]} */
  const bins = [];
  let bin = 0;
  let waiting = 0;
  let count = 0;
  let cur = -1;
  let curCost = 0;
  /** what it keeps away from (a creeper behind the wall it put up): each step near one costs as much as a long way round */
  const shun = o.shun?.length ? o.shun.map((q) => [Math.floor(q.x) - ox, Math.floor(q.y) - oy, Math.floor(q.z) - oz, q.r * q.r]) : undefined;
  const dread = (i) => {
    const y = Math.floor(i / DY);
    const z = Math.floor((i - y * DY) / DZ);
    const x = i - y * DY - z * DZ;
    for (const q of /** @type {number[][]} */ (shun)) if ((x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2 < q[3]) return 480;
    return 0;
  };
  const consider = (i, cost, how) => {
    const g = curCost + cost + (shun === undefined ? 0 : dread(i));
    const old = G[i];
    if (old !== 0 && old <= g) return;
    if (g > 65000 || count >= MAX_NODES) return;
    G[i] = g;
    const n = count++;
    NC[n] = i;
    NP[n] = cur;
    NH[n] = how;
    NG[n] = g;
    const b = (g + far(i) * W) >> 3;
    const list = bins[b];
    if (list === undefined) bins[b] = [n];
    else list.push(n);
    if (b < bin) bin = b;
    waiting++;
  };

  const first = HALF * DY + HALF * DZ + HALF;
  curCost = 1;
  bin = 1e9;
  load(first);
  consider(first, 0, 0);
  // the best it has found if it can't find the way: near the goal (and with `price` not at any
  // price: after someone it won't dig through a hill to be two blocks nearer)
  const price = o.price ?? 0;
  let closest = 0;
  let closestFar = far(first);
  let found = -1;
  let expanded = 0;
  const wet = o.avoidWater ? 64 : 0;
  const side0 = [0, 0, 0, 0];
  const side1 = [0, 0, 0, 0];

  while (waiting > 0) {
    // the best one waiting
    let list = bins[bin];
    while (list === undefined || list.length === 0) list = bins[++bin];
    const n = list.pop();
    waiting--;
    const i = NC[n];
    const g = NG[n];
    if (G[i] < g) continue;
    const x = i & 127;
    const z = (i >> 7) & 127;
    const y = i >> 14;
    if (test ? test(x + ox, y + oy, z + oz) : far(i) <= r) {
      found = n;
      break;
    }
    const away = far(i) + g * price;
    if (away < closestFar) {
      closestFar = away;
      closest = n;
    }
    // (the edge of the space: as far as this search goes)
    if (x < 4 || x > 123 || z < 4 || z > 123 || y < 14 || y > 122) continue;
    if (++expanded > maxNodes) break;
    if ((expanded & 15) === 0 && !mayGoOn(16)) {
      yield;
      if (owner !== me) return { path: [], way: [], complete: false, expanded, lost: true };
      ownerAt = system.currentTick;
    }
    cur = n;
    curCost = g;
    const here = f(i);
    const under = f(i - DY);
    const inWater = (here & WATER) !== 0;
    const how = NH[n] & 63;
    // what it stands on is there, or it will have put it there itself
    const onFloor = (under & FLOOR) !== 0 || how === PILLAR || how === BRIDGE;
    for (let s = 0; s < 4; s++) {
      side0[s] = f(i + SIDES[s]);
      side1[s] = f(i + SIDES[s] + DY);
    }
    // beside lava: only if there's no better way
    if ((NH[n] & HOT) === 0 && ((side0[0] | side0[1] | side0[2] | side0[3] | under) & LAVA) !== 0) {
      G[i] = 0;
      const prev = NP[n];
      cur = prev;
      consider(i, 128, NH[n] | HOT);
      continue;
    }
    const over = f(i + DY + DY);

    for (let s = 0; s < 4; s++) {
      const d = SIDES[s];
      const t = i + d;
      const a0 = side0[s];
      const a1 = side1[s];
      const b0 = f(t - DY);
      if ((a0 & (ROOM | DOOR)) !== 0 && (a1 & (ROOM | DOOR)) !== 0) {
        const door = (((a0 & ROOM) === 0 && (a0 & DOOR) !== 0) || ((a1 & ROOM) === 0 && (a1 & DOOR) !== 0)) ? 16 : 0;
        if ((b0 & (FLOOR | WATER)) !== 0 || (a0 & (CLIMB | WATER)) !== 0) {
          // across (through a door if there is one); over water it swims, half out of it
          if ((a0 & WATER) !== 0 || ((b0 & FLOOR) === 0 && (b0 & WATER) !== 0 && (a0 & CLIMB) === 0)) consider(t, 34 + wet + door, SWIM);
          else consider(t, 16 + door + toll(t), WALK);
        } else if (door === 0) {
          // off the edge: down to the ground, or into water
          let k = 1;
          let m = t - DY;
          let land = false;
          let deepWater = false;
          let lava = false;
          for (; k <= 13; k++, m -= DY) {
            const c = f(m);
            if ((c & ROOM) === 0) {
              lava = (c & LAVA) !== 0;
              break;
            }
            if ((c & WATER) !== 0) {
              land = true;
              deepWater = true;
              break;
            }
            if ((c & CLIMB) !== 0 || (f(m - DY) & FLOOR) !== 0) {
              land = true;
              break;
            }
          }
          if (land && (k <= maxDrop || deepWater)) consider(m, 20 + 8 * k + (deepWater ? wet : toll(m)), DOWN);
          // or over the gap: a jump (off ground that's there already, not off its own bridge)
          if (!inWater && (under & FLOOR) !== 0 && (over & OPEN) !== 0 && (a0 & OPEN) !== 0 && (a1 & OPEN) !== 0 && !lava && !o.noLeap) {
            const t2 = t + d;
            const c0 = f(t2);
            const c1 = f(t2 + DY);
            if ((f(t + DY + DY) & OPEN) !== 0 && (c1 & OPEN) !== 0) {
              const c2 = f(t2 + DY + DY);
              if ((c0 & OPEN) !== 0) {
                const cb = f(t2 - DY);
                if ((cb & FLOOR) !== 0) {
                  if ((c2 & OPEN) !== 0) consider(t2, 44, LEAP);
                } else if ((cb & OPEN) !== 0 && (f(t2 - DY - DY) & FLOOR) !== 0) {
                  // (a step down it just walks)
                  if (!land || k > 1) consider(t2 - DY, 46, LEAP);
                }
                else if (land && k <= 4 && (c2 & OPEN) !== 0 && (cb & (OPEN | WATER)) !== 0) {
                  // two blocks wide (only where falling in wouldn't hurt)
                  const t3 = t2 + d;
                  if ((f(t3) & OPEN) !== 0 && (f(t3 + DY) & OPEN) !== 0 && (f(t3 + DY + DY) & OPEN) !== 0 && (f(t3 - DY) & FLOOR) !== 0) consider(t3, 72, LEAP);
                }
              } else if ((c0 & FLOOR) !== 0 && (c2 & OPEN) !== 0 && (f(t2 + DY + DY + DY) & OPEN) !== 0) consider(t2 + DY, 62, LEAP);
            }
          }
          // or bridge it
          if (canPlace && onFloor && (b0 & ROOM) !== 0) consider(t, 78, BRIDGE);
        }
      } else if (mineTicks && !inWater) {
        const c1 = clear(t + DY);
        if (c1 >= 0) {
          const c0 = clear(t);
          if (c0 >= 0) {
            // tunnel through
            if ((b0 & FLOOR) !== 0) consider(t, 16 + c0 + c1, DIG);
            else if ((b0 & ROOM) !== 0) {
              // or break what's in the way (leaves at head height, a bush) and drop down past it
              let k = 1;
              let m = t - DY;
              for (; k <= maxDrop; k++, m -= DY) {
                const c = f(m);
                if ((c & ROOM) === 0) {
                  k = 99;
                  break;
                }
                if ((c & WATER) !== 0 || (f(m - DY) & FLOOR) !== 0) break;
              }
              if (k <= maxDrop) consider(m, 16 + 8 * k + c0 + c1, CUT);
            }
          }
        }
      }
      // up a block
      if ((a0 & FLOOR) !== 0) {
        const e1 = a1;
        const e2 = f(t + DY + DY);
        if ((e1 & ROOM) !== 0 && (e2 & ROOM) !== 0 && (over & ROOM) !== 0) consider(t + DY, (inWater ? 40 : 34) + toll(t + DY), UP);
        else if (inWater) {
          if ((e1 & ROOM) !== 0 && (over & ROOM) !== 0 && (e2 & (ROOM | DOOR)) !== 0) consider(t + DY, 44, UP);
        } else if (mineTicks) {
          const c0 = clear(i + DY + DY);
          if (c0 >= 0) {
            const c2 = clear(t + DY + DY);
            const c1 = c2 >= 0 ? clear(t + DY) : -1;
            if (c1 >= 0) consider(t + DY, 32 + c0 + c1 + c2, UP);
          }
        }
      }
      // dig a staircase down
      if (mineTicks && !inWater && (b0 & ROOM) === 0 && (f(t - DY - DY) & FLOOR) !== 0) {
        const c2 = clear(t + DY);
        if (c2 >= 0) {
          const c1 = clear(t);
          const c0 = c1 >= 0 ? clear(t - DY) : -1;
          if (c0 >= 0) consider(t - DY, 22 + c0 + c1 + c2, STAIR);
        }
      }
    }
    // on the diagonal, where neither corner is in the way
    if (!inWater) {
      for (let s = 0; s < 4; s++) {
        const p = DIAG_A[s];
        const q = DIAG_B[s];
        if ((side0[p] & side1[p] & side0[q] & side1[q] & OPEN) === 0) continue;
        const t = i + SIDES[p] + SIDES[q];
        const a0 = f(t);
        if ((f(t + DY) & OPEN) === 0) continue;
        if ((a0 & OPEN) !== 0) {
          const b0 = f(t - DY);
          if ((b0 & FLOOR) !== 0) consider(t, 23 + toll(t), WALK);
          else if ((b0 & OPEN) !== 0 && (f(t - DY - DY) & FLOOR) !== 0) consider(t - DY, 30 + toll(t - DY), DOWN);
        } else if ((a0 & FLOOR) !== 0 && onFloor && (over & OPEN) !== 0 && (f(t + DY + DY) & OPEN) !== 0 &&
          (f(i + SIDES[p] + DY + DY) & f(i + SIDES[q] + DY + DY) & OPEN) !== 0) consider(t + DY, 38 + toll(t + DY), UP);
      }
    }
    // up and down: ladders, water, pillars, digging
    if ((here & (CLIMB | WATER)) !== 0) {
      const above = f(i + DY);
      if ((above & ROOM) !== 0 && (over & ROOM) !== 0) consider(i + DY, 24, inWater ? SWIM : CLIMBS);
      if ((under & (CLIMB | WATER)) !== 0) consider(i - DY, 24, inWater ? SWIM : CLIMBS);
    } else if (canPlace && onFloor) {
      const c = clear(i + DY + DY);
      if (c >= 0) consider(i + DY, 72 + c, PILLAR);
    }
    if (o.digDown && mineTicks && !inWater && (under & ROOM) === 0 && (f(i - DY - DY) & FLOOR) !== 0) {
      const c = clear(i - DY);
      if (c >= 0) consider(i - DY, 48 + c * 2, DIG_DOWN);
    }
  }

  // ---------------------------------------------------------------- the way, from the start
  /** @type {number[]} */
  const chain = [];
  for (let n = found >= 0 ? found : closest; n >= 0; n = NP[n]) chain.push(n);
  chain.reverse();
  const at = (i) => [(i & 127) + ox, (i >> 14) + oy, ((i >> 7) & 127) + oz];
  /** what it will have broken by then */
  const gone = new Set();
  const inTheWay = (list) => {
    const out = [];
    for (const i of list) {
      if (gone.has(i) || (f(i) & (ROOM | DOOR)) !== 0) continue;
      gone.add(i);
      out.push(at(i));
    }
    return out;
  };
  /** @type {Step[]} */
  const path = [];
  for (let k = 1; k < chain.length; k++) {
    const i = NC[chain[k]];
    const p = NC[chain[k - 1]];
    const how = NH[chain[k]] & 63;
    const [x, y, z] = at(i);
    /** @type {Step} */
    const s = { x, y, z, how: HOW[how] };
    let mine;
    if (how === DIG) mine = inTheWay([i + DY, i]);
    else if (how === UP) mine = inTheWay([p + DY + DY, i + DY, i]);
    else if (how === STAIR) mine = inTheWay([i + DY + DY, i + DY, i]);
    else if (how === CUT) {
      const top = (i & (DY - 1)) + (p >> 14) * DY;
      mine = inTheWay([top + DY, top]);
    } else if (how === DIG_DOWN) mine = inTheWay([i]);
    else if (how === PILLAR) mine = inTheWay([p + DY + DY]);
    if (mine && mine.length) s.mine = mine;
    if (how === PILLAR) s.place = at(p);
    else if (how === BRIDGE) s.place = [x, y - 1, z];
    if (how === WALK || how === DIG || how === UP || how === STAIR) {
      const door = (f(i) & (DOOR | ROOM)) === DOOR ? i : (f(i + DY) & (DOOR | ROOM)) === DOOR ? i + DY : -1;
      if (door >= 0) s.door = at(door);
    }
    path.push(s);
  }

  // ---------------------------------------------------------------- the same way, walked straight
  /**
   * Can a body walk straight from the middle of one block to the middle of another on the same
   * level: nothing in its way, and ground under it all along (none dearer than `most`)?
   */
  const straight = (a, b, most) => {
    const base = (a >> 14) * DY;
    let x0 = a & 127;
    let z0 = (a >> 7) & 127;
    let x1 = b & 127;
    let z1 = (b >> 7) & 127;
    const flip = Math.abs(z1 - z0) > Math.abs(x1 - x0);
    if (flip) [x0, z0, x1, z1] = [z0, x0, z1, x1];
    if (x0 > x1) [x0, z0, x1, z1] = [x1, z1, x0, z0];
    const slope = x1 === x0 ? 0 : (z1 - z0) / (x1 - x0);
    const pad = 0.34 * Math.sqrt(1 + slope * slope);
    for (let x = x0; x <= x1; x++) {
      // (where the line is over this row of blocks, give or take the body's width)
      const u = z0 + slope * (Math.max(x0, x - 0.8) - x0);
      const v = z0 + slope * (Math.min(x1, x + 0.8) - x0);
      const lo = Math.floor(Math.min(u, v) - pad + 0.5);
      const hi = Math.floor(Math.max(u, v) + pad + 0.5);
      for (let z = lo; z <= hi; z++) {
        const i = base + (flip ? x * DZ + z : z * DZ + x);
        if ((f(i) & OPEN) === 0 || (f(i + DY) & OPEN) === 0 || (f(i - DY) & FLOOR) === 0) return false;
        if (priced && toll(i) > most) return false;
      }
    }
    return true;
  };
  /** @type {Step[]} */
  const way = [];
  let from = first;
  const plain = (k) => k < path.length && path[k].how === "walk" && !path[k].door && !path[k].mine;
  for (let k = 0; k < path.length; k++) {
    let end = k;
    if (plain(k)) {
      const level = path[k].y;
      let most = priced ? Math.max(toll(from), toll(NC[chain[k + 1]])) : 0;
      for (let j = k + 1; j < path.length && j < k + 24 && plain(j) && path[j].y === level; j++) {
        if (priced) most = Math.max(most, toll(NC[chain[j + 1]]));
        if (straight(from, NC[chain[j + 1]], most)) end = j;
        else if (j - end > 3) break;
      }
    }
    const s = path[end];
    const i = NC[chain[end + 1]];
    way.push({ ...s, len: Math.hypot((i & 127) - (from & 127), ((i >> 7) & 127) - ((from >> 7) & 127)) });
    from = i;
    k = end;
  }
  return { path, way, complete: found >= 0, expanded };
}

/**
 * How far it can run (or walk) straight on from a point: over steps a block high, down drops of up
 * to `drop` blocks, its shoulders clear of what's beside it; nothing to dig, build or swim (with
 * `wet`, water counts as open).
 * Returns the distance it gets and the height of its feet there.
 * @param {Dimension} dim @param {Vector3} a its feet @param {number} ux @param {number} uz a direction (a unit vector)
 * @param {number} far @param {{drop?: number, wet?: boolean}} [o]
 * @returns {{d: number, y: number}}
 */
export function wayAhead(dim, a, ux, uz, far, o = {}) {
  const drop = o.drop ?? 1;
  const kinds = new Map();
  // 1 open, 2 solid, 0 anything else (water, lava, a fence, a door, not loaded)
  const kind = (x, y, z) => {
    const k = ((x & 1023) << 19) | ((z & 1023) << 9) | (y & 511);
    let v = kinds.get(k);
    if (v === undefined) {
      let id;
      try {
        id = dim.getBlock({ x, y, z })?.typeId;
      } catch {
        id = undefined;
      }
      const info = id ? D.blockInfo(id).kind : "";
      v = info === "air" || info === "pass" ? 1 : info === "solid" ? 2 : o.wet && info === "liquid" ? 1 : 0;
      kinds.set(k, v);
    }
    return v;
  };
  let y = Math.floor(a.y + 0.55);
  let reached = 0;
  let px = NaN;
  let pz = NaN;
  let py = NaN;
  for (let k = 0.5; ; k += 0.5) {
    const t = Math.min(k, far);
    let level = -1000;
    for (let side = 0.3; side > -0.4; side -= 0.6) {
      const x = Math.floor(a.x + ux * t - uz * side);
      const z = Math.floor(a.z + uz * t + ux * side);
      if (x === px && z === pz && y === py) continue;
      px = x;
      pz = z;
      py = y;
      let here;
      if (kind(x, y + 1, z) !== 1) return { d: reached, y };
      const f = kind(x, y, z);
      if (f === 2) {
        // up a block: with room over both
        if (kind(x, y + 2, z) !== 1 || kind(Math.floor(a.x + ux * (t - 0.5)), y + 2, Math.floor(a.z + uz * (t - 0.5))) !== 1) return { d: reached, y };
        here = y + 1;
      } else if (f !== 1) return { d: reached, y };
      else {
        let down = 0;
        while (down <= drop && kind(x, y - 1 - down, z) === 1) down++;
        if (down > drop || kind(x, y - 1 - down, z) !== 2) {
          if (!(o.wet && down > drop)) return { d: reached, y };
          down = 0;
        }
        here = y - down;
      }
      if (here > level) level = here;
    }
    if (level > -1000) y = level;
    reached = t;
    if (t >= far) break;
  }
  return { d: reached, y };
}

/**
 * Is there a clear way to run (or walk) straight from one point to another: over steps a block
 * high, down drops of up to `drop` blocks, with nothing to dig, build or swim?
 * @param {Dimension} dim @param {Vector3} a @param {Vector3} b @param {{far?: number, drop?: number}} [o]
 */
export function clearWay(dim, a, b, o = {}) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  if (d > (o.far ?? 20) || Math.abs(b.y - a.y) > 8) return false;
  const w = wayAhead(dim, a, d ? dx / d : 0, d ? dz / d : 0, d, o);
  return w.d >= d && Math.abs(w.y - b.y) <= 1.7;
}

/** Run a search to the end at once (tests, short hops). @template T @param {Generator<undefined, T>} gen @returns {T} */
export function runNow(gen) {
  rush++;
  try {
    for (;;) {
      const r = gen.next();
      if (r.done) return r.value;
    }
  } finally {
    rush--;
  }
}
