// What the builders build, block by block and in that order: two kinds of houses, the barracks, lamps, and the village's wall
// with its gatehouse and its back gate. A plan's drawn with its front to the north, its door in the front, the ground's own
// top block as y 0; then it's turned the way it's to stand. Nothing here touches the world: villager_builder.js does.
import * as V from "./villager_data.js";
import { LOW, letter, number, ring, turn } from "./villager_land.js";

/** @typedef {import("./villager_data.js").Palette} Palette */
/** One block to lay (id), or to clear away (no id). soft: left out if there's something in the way; inner: laid from inside; and: another that's laid with it
 * @typedef {{x: number, y: number, z: number, id?: string, states?: Record<string, any>, soft?: boolean, inner?: boolean, and?: {x: number, y: number, z: number, id: string, states?: Record<string, any>}}} Step */
/** Which way things point, as they're drawn: 0 north (the front), 1 east, 2 south, 3 west. */
const CARD = ["north", "east", "south", "west"];
const N = 0;
const E = 1;
const S = 2;
const W = 3;
const mc = (/** @type {string} */ s) => "minecraft:" + s;

/**
 * How a block lies, as it's drawn, in the game's words once the plan's been turned.
 * climb: which way stairs go up (up: upside down); door: which way out is; head: where a bed's pillow is; face: which way
 * it looks; axis: how a log lies; join: which sides a fence or a pane's joined to
 * @param {Record<string, any> | undefined} s @param {number} r @returns {Record<string, any> | undefined}
 */
function states(s, r) {
  if (!s) return undefined;
  const d = (/** @type {number} */ n) => (n + r) & 3;
  /** @type {Record<string, any>} */
  const o = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === "climb") {
      o.weirdo_direction = [3, 0, 2, 1][d(v)];
      o.upside_down_bit = !!s.up;
    } else if (k === "up") continue;
    else if (k === "door") {
      o["minecraft:cardinal_direction"] = CARD[d(v + 2)];
      o.open_bit = false;
      o.door_hinge_bit = false;
    } else if (k === "gate") {
      o["minecraft:cardinal_direction"] = CARD[d(v)];
      o.open_bit = false;
      o.in_wall_bit = false;
    } else if (k === "head") {
      o.direction = [2, 3, 0, 1][d(v)];
      o.occupied_bit = false;
    } else if (k === "face") o["minecraft:cardinal_direction"] = CARD[d(v)];
    else if (k === "rail") o.rail_direction = d(v) & 1;
    else if (k === "axis") o.pillar_axis = v === "y" || !(r & 1) ? v : v === "x" ? "z" : "x";
    else if (k === "join") {
      for (const c of CARD) o["minecraft:connection_" + c] = false;
      for (const j of v) o["minecraft:connection_" + CARD[d(j)]] = true;
    } else o[k] = v;
  }
  return o;
}

/** A plan being drawn. */
class Draft {
  /** @param {Palette} p what it's made of */
  constructor(p) {
    this.p = p;
    /** @type {Step[]} */
    this.steps = [];
    /** what comes now is put in from inside */
    this.inner = false;
  }
  /** @param {number} x @param {number} y @param {number} z @param {string} [id] @param {Record<string, any>} [s] @param {boolean} [soft] */
  one(x, y, z, id, s, soft) {
    this.steps.push({ x, y, z, id, states: s, soft, inner: this.inner });
    return this;
  }
  /** Two halves that are laid at once: a bed, a door. @param {number[]} a @param {number[]} b @param {string} id @param {Record<string, any>} s @param {string} bit */
  pair(a, b, id, s, bit) {
    this.steps.push({ x: a[0], y: a[1], z: a[2], id, states: { ...s, [bit]: false }, inner: this.inner, and: { x: b[0], y: b[1], z: b[2], id, states: { ...s, [bit]: true } } });
    return this;
  }
  /** @param {number} x @param {number} z where its foot is @param {number} dir where its pillow is */
  bed(x, z, dir) {
    const [hx, hz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir];
    return this.pair([x, 1, z], [x + hx, 1, z + hz], this.p.bed, { head: dir }, "head_piece_bit");
  }
  /** @param {number} x @param {number} z @param {number} out */
  door(x, z, out) {
    return this.pair([x, 1, z], [x, 2, z], this.p.door, { door: out }, "upper_block_bit");
  }
}

/** Round the edge of something w by d, from just right of the door and back to it: [x, z, is it a corner, which wall it's in]. @param {number} w @param {number} d @param {number} door */
function edge(w, d, door) {
  /** @type {Array<[number, number, boolean, number]>} */
  const out = [];
  for (let x = door + 1; x < w; x++) out.push([x, 0, x === w - 1, N]);
  for (let z = 1; z < d; z++) out.push([w - 1, z, z === d - 1, E]);
  for (let x = w - 2; x >= 0; x--) out.push([x, d - 1, x === 0, S]);
  for (let z = d - 2; z >= 0; z--) out.push([0, z, z === 0, W]);
  for (let x = 1; x <= door; x++) out.push([x, 0, false, N]);
  return out;
}

/**
 * A house with a pitched roof: posts at its corners, stone at its foot, boards above, a window in each wall.
 * @param {Draft} q @param {{w: number, d: number, along: boolean, beds: number[][], windows: string[]}} o along: its ridge runs along its front
 */
function house(q, o) {
  const { w, d } = o;
  const p = q.p;
  const H = 3;
  const door = (w - 1) / 2;
  const glass = new Set(o.windows);
  // the floor, and the stone its walls stand on
  for (const [x, z] of edge(w, d, door)) q.one(x, 0, z, p.base);
  for (let z = 1; z < d - 1; z++) for (let x = 1; x < w - 1; x++) q.one(x, 0, z, p.floor);
  // the walls, a row at a time
  for (let y = 1; y <= H; y++) for (const [x, z, corner, side] of edge(w, d, door)) {
    if (x === door && z === 0 && y < 3) continue;
    if (corner) q.one(x, y, z, p.post, /log|stem/.test(p.post) ? { axis: "y" } : undefined);
    else if (y === 2 && glass.has(x + "," + z)) q.one(x, y, z, mc("glass_pane"), { join: side === N || side === S ? [E, W] : [N, S] });
    else q.one(x, y, z, y === 1 ? p.base : p.wall);
  }
  // beams along the top, and one across that the lantern hangs from
  for (const [x, z, , side] of edge(w, d, door)) q.one(x, H + 1, z, p.post, /log|stem/.test(p.post) ? { axis: side === N || side === S ? "x" : "z" } : undefined);
  const cz = (d - 1) / 2;
  for (let x = 1; x < w - 1; x++) q.one(x, H + 1, cz, p.post, /log|stem/.test(p.post) ? { axis: "x" } : undefined);
  // the roof from its eaves up, its gables filled as it goes
  const span = o.along ? d : w;
  const long = o.along ? w : d;
  const put = (/** @type {number} */ s, /** @type {number} */ y, /** @type {number} */ l, /** @type {string} */ id, /** @type {any} */ st) => (o.along ? q.one(l, y, s, id, st) : q.one(s, y, l, id, st));
  for (let i = 0; i < (span + 1) / 2; i++) {
    const y = H + 1 + i;
    if (i > 1) for (const l of [0, long - 1]) for (let s = i; s < span - i; s++) {
      if (y === H + 3 && s === (span - 1) / 2) put(s, y, l, mc("glass_pane"), { join: o.along ? [N, S] : [E, W] });
      else put(s, y, l, p.wall, undefined);
    }
    if (i === 1) for (const l of [0, long - 1]) for (let s = 1; s < span - 1; s++) put(s, y, l, p.wall, undefined);
    for (let l = -1; l <= long; l++) put(i - 1, y, l, p.roof, { climb: o.along ? S : E });
    for (let l = long; l >= -1; l--) put(span - i, y, l, p.roof, { climb: o.along ? N : W });
  }
  const top = H + 1 + (span + 1) / 2;
  for (let l = -1; l <= long; l++) put((span - 1) / 2, top - 1, l, p.wall, undefined);
  for (let l = long; l >= -1; l--) put((span - 1) / 2, top, l, p.top, { "minecraft:vertical_half": "bottom" });
  q.door(door, 0, N);
  // and what's in it
  q.inner = true;
  for (const [x, z, dir] of o.beds) q.bed(x, z, dir);
  q.one(door, H, cz, mc("lantern"), { hanging: true });
}
/** A table with a chair at it, against a side wall. @param {Draft} q @param {number} x @param {number} z */
function table(q, x, z) {
  q.one(x, 1, z, q.p.fence, { join: [] });
  q.one(x, 2, z, mc("wooden_pressure_plate"));
  q.one(x, 1, z - 1, q.p.stairs, { climb: N });
}

/** The barracks: stone, a flat roof with battlements, a board by the door, seven beds. @param {Draft} q */
function barracks(q) {
  const p = q.p;
  const w = 13;
  const d = 9;
  const door = 6;
  const log = /log|stem/.test(p.rampartPost) ? { axis: "y" } : undefined;
  const bars = new Set(["3,0", "9,0", "0,3", "0,6", "12,3", "12,6", "2,8", "6,8", "10,8"]);
  for (const [x, z] of edge(w, d, door)) q.one(x, 0, z, p.rampart);
  for (let z = 1; z < d - 1; z++) for (let x = 1; x < w - 1; x++) q.one(x, 0, z, p.floor);
  for (let y = 1; y <= 4; y++) for (const [x, z, corner, side] of edge(w, d, door)) {
    if (x === door && z === 0 && y < 3) continue;
    if (corner) q.one(x, y, z, p.rampartPost, log);
    else if (y === 3 && bars.has(x + "," + z)) q.one(x, y, z, mc("iron_bars"), { join: side === N || side === S ? [E, W] : [N, S] });
    else q.one(x, y, z, p.rampart);
  }
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const rim = x === 0 || z === 0 || x === w - 1 || z === d - 1;
    const corner = (x === 0 || x === w - 1) && (z === 0 || z === d - 1);
    q.one(x, 5, z, corner ? p.rampartPost : rim ? p.rampart : p.floor, corner ? log : undefined);
  }
  for (const [x, z, corner] of edge(w, d, door)) {
    if (corner) {
      q.one(x, 6, z, p.rampartPost, log);
      q.one(x, 7, z, mc("torch"), { torch_facing_direction: "top" });
    } else if ((x + z) % 2 === 0) q.one(x, 6, z, p.cap);
  }
  q.inner = true;
  for (const x of [1, 3, 5, 7, 9, 11]) q.bed(x, 6, S);
  q.bed(2, 3, W);
  table(q, 10, 3);
  q.one(10, 1, 4, p.stairs, { climb: S });
  q.one(11, 1, 1, mc("chest"), { face: W });
  for (const x of [3, 9]) q.one(x, 4, 4, mc("lantern"), { hanging: true });
  q.inner = false;
  q.door(door, 0, N);
  q.one(4, 1, -1, V.BOARD, { face: N });
  q.one(8, 1, -1, p.fence, { join: [] }, true);
  q.one(8, 2, -1, mc("lantern"), { hanging: false }, true);
  // two straw men to practise on
  for (const x of [1, 11]) {
    q.one(x, 1, -4, p.fence, { join: [] }, true);
    q.one(x, 2, -4, mc("hay_block"), { axis: "y" }, true);
    q.one(x, 3, -4, mc("carved_pumpkin"), { face: N }, true);
  }
}

/** The pithead: a roof on posts over the way down into the mine, a bit of rail for the cart, and a chest for what's come up. The hole isn't in it (nor is the ground there): that's for the miners. @param {Draft} q */
function minehead(q) {
  const p = q.p;
  const lies = (/** @type {string} */ a) => (/log|stem/.test(p.post) ? { axis: a } : undefined);
  for (const z of [0, 1]) for (const x of [2, 3, 4]) q.one(x, 0, z, p.path);
  // the posts and what lies across them, and a fence, so that nobody falls in
  for (let y = 1; y <= 3; y++) for (const z of [1, 6]) for (const x of [1, 5]) q.one(x, y, z, p.post, lies("y"));
  for (const z of [1, 6]) for (let x = 1; x <= 5; x++) q.one(x, 4, z, p.post, lies("x"));
  for (const x of [1, 5]) for (let z = 2; z <= 5; z++) q.one(x, 4, z, p.post, lies("z"));
  for (const x of [1, 5]) for (let z = 2; z <= 5; z++) q.one(x, 1, z, p.fence, { join: [N, S] });
  for (const x of [2, 3, 4]) q.one(x, 1, 6, p.fence, { join: [E, W] });
  // the roof
  for (let i = 0; i < 3; i++) {
    for (let z = 0; z <= 7; z++) q.one(i, 4 + i, z, p.roof, { climb: E });
    for (let z = 7; z >= 0; z--) q.one(6 - i, 4 + i, z, p.roof, { climb: W });
    if (i === 0) for (const z of [1, 6]) for (const x of [2, 3, 4]) q.one(x, 5, z, p.wall);
  }
  for (let z = 0; z <= 7; z++) q.one(3, 6, z, p.wall);
  for (let z = 7; z >= 0; z--) q.one(3, 7, z, p.top, { "minecraft:vertical_half": "bottom" });
  for (const z of [1, 6]) q.one(3, 3, z, mc("lantern"), { hanging: true });
  q.one(0, 1, 3, mc("chest"), { face: W });
  q.one(0, 1, 5, mc("cobblestone"), undefined, true);
  q.one(0, 1, 6, mc("cobblestone"), undefined, true);
  for (const z of [2, 3, 4]) q.one(6, 1, z, mc("rail"), { rail: N }, true);
}

/** What there is to build: how big it is, where its door is, its name, how many beds are in it, and how it's drawn. @type {Record<string, {w: number, d: number, door: number, tall: number, name: string, beds: number, draw: (q: Draft) => void}>} */
export const KINDS = {
  cottage: {
    w: 7, d: 7, door: 3, tall: 9, name: "a cottage", beds: 2, draw: (q) => {
      house(q, { w: 7, d: 7, along: false, beds: [[1, 4, S], [5, 4, S]], windows: ["1,0", "5,0", "0,2", "6,2", "3,6"] });
      table(q, 1, 2);
      q.one(3, 1, 5, mc("chest"), { face: N });
    },
  },
  house: {
    w: 9, d: 7, door: 4, tall: 9, name: "a family house", beds: 3, draw: (q) => {
      house(q, { w: 9, d: 7, along: true, beds: [[1, 4, S], [3, 4, S], [7, 4, S]], windows: ["2,0", "6,0", "0,3", "8,3", "2,6", "6,6"] });
      table(q, 7, 2);
      q.one(5, 1, 5, mc("bookshelf"));
      q.one(5, 2, 5, mc("bookshelf"));
      q.inner = false;
      for (const x of [3, 5]) q.one(x, 3, -1, mc("lantern"), { hanging: true });
    },
  },
  barracks: { w: 13, d: 9, door: 6, tall: 7, name: "the barracks", beds: 7, draw: barracks },
  minehead: { w: 7, d: 8, door: 3, tall: 7, name: "the mine", beds: 0, draw: minehead },
};

/** A plan as it's to stand in the world. @param {{kind: string, x: number, y: number, z: number, r: number}} at @param {Palette} p @returns {Step[]} */
export function stand(at, p) {
  const q = new Draft(p);
  KINDS[at.kind].draw(q);
  return placed(q.steps, at);
}
/** @param {Step[]} steps @param {{x: number, y: number, z: number, r: number}} at @returns {Step[]} */
function placed(steps, at) {
  const go = (/** @type {any} */ s) => {
    const [x, z] = turn(at.r, s.x, s.z);
    return { x: at.x + x, y: at.y + s.y, z: at.z + z, id: s.id, states: states(s.states, at.r) };
  };
  return steps.map((s) => ({ ...go(s), soft: s.soft, inner: s.inner, and: s.and && go(s.and) }));
}
/** Where a house's beds are (their feet) once it stands. @param {{kind: string, x: number, y: number, z: number, r: number}} at @param {Palette} p @returns {Array<[number, number, number]>} */
export const bedsOf = (at, p) => stand(at, p).filter((s) => s.id === p.bed).map((s) => [s.x, s.y, s.z]);
/** A place in a plan as it lies in the world. @param {{x: number, y: number, z: number, r: number}} at @param {number} x @param {number} y @param {number} z */
export function spot(at, x, y, z) {
  const [dx, dz] = turn(at.r, x, z);
  return { x: at.x + dx, y: at.y + y, z: at.z + dz };
}
/** Just before its door. @param {{kind: string, x: number, y: number, z: number, r: number}} at */
export function doorstep(at) {
  const [x, z] = turn(at.r, KINDS[at.kind].door, -1);
  return { x: at.x + x, y: at.y, z: at.z + z };
}

/** A lamp by the path. @param {{x: number, y: number, z: number}} at @param {Palette} p @returns {Step[]} */
export const lamp = (at, p) => [
  { x: at.x, y: at.y + 1, z: at.z, id: p.fence, states: states({ join: [] }, 0) }, { x: at.x, y: at.y + 2, z: at.z, id: p.fence, states: states({ join: [] }, 0) },
  { x: at.x, y: at.y + 3, z: at.z, id: mc("lantern"), states: { hanging: false } },
];

// ---------------------------------------------------------------- the wall
/** The gatehouse: an arch between two towers, three gates in it. Its front's outside. @param {Draft} q */
function gatehouse(q) {
  const p = q.p;
  for (const z of [-2, -1, 0, 1, 2]) for (const x of [-1, 0, 1]) q.one(x, 0, z, p.path);
  const log = /log|stem/.test(p.rampartPost) ? { axis: "y" } : undefined;
  for (let y = 1; y <= 6; y++) for (const z of [0, 1]) for (const x of [-3, -2, 2, 3]) q.one(x, y, z, Math.abs(x) === 3 && z === 0 ? p.rampartPost : p.rampart, Math.abs(x) === 3 && z === 0 ? log : undefined);
  for (const z of [0, 1]) for (const x of [-1, 1]) q.one(x, 3, z, p.stairs, { climb: x < 0 ? W : E, up: true });
  for (const y of [4, 5]) for (const z of [0, 1]) for (const x of [-1, 0, 1]) q.one(x, y, z, p.rampart);
  for (const z of [0, 1]) q.one(0, 6, z, p.cap);
  for (const x of [-3, 3]) q.one(x, 7, 0, mc("torch"), { torch_facing_direction: "top" });
  for (const x of [-2, 2]) q.one(x, 7, 1, p.cap);
  for (const x of [-3, 3]) {
    q.one(x, 1, -2, p.fence, { join: [] }, true);
    q.one(x, 2, -2, mc("lantern"), { hanging: false }, true);
  }
  for (const x of [-1, 0, 1]) q.one(x, 1, 0, p.gate, { gate: N });
}
/** The little gate at the back. @param {Draft} q */
function postern(q) {
  const p = q.p;
  const log = /log|stem/.test(p.rampartPost) ? { axis: "y" } : undefined;
  for (const z of [-1, 0, 1]) q.one(0, 0, z, p.path);
  for (let y = 1; y <= 5; y++) for (const x of [-1, 1]) q.one(x, y, 0, p.rampartPost, log);
  for (const y of [3, 4]) q.one(0, y, 0, p.rampart);
  q.one(0, 5, 0, p.cap);
  for (const x of [-1, 1]) q.one(x, 6, 0, mc("torch"), { torch_facing_direction: "top" });
  q.one(0, 1, 0, p.gate, { gate: N });
}
/** Where a gate of a wall is: its middle, on the wall's line, the way it's turned, and the ground there. @param {any} vil @param {[number, number]} g */
function gateAt(vil, g) {
  const w = vil.wall;
  const [s, k] = g;
  const at = s === 0 ? { x: k, z: w.z0 } : s === 1 ? { x: w.x1, z: k } : s === 2 ? { x: k, z: w.z1 } : { x: w.x0, z: k };
  const i = ring(w).findIndex((c) => c[0] === at.x && c[1] === at.z);
  const h = number(w.g[i] ?? ".");
  return { ...at, y: (h < 0 ? LOW : h) - LOW + vil.y, r: s };
}
/**
 * The wall, as pieces that are each built from one place: the gates first, then a column at a time both ways round from the main gate.
 * @param {any} vil @param {Palette} p @returns {Step[][]}
 */
export function rampart(vil, p) {
  const w = vil.wall;
  const cells = ring(w);
  const g = cells.map((_, i) => number(w.g[i] ?? "."));
  const o = cells.map((_, i) => number(w.o?.[i] ?? "."));
  const n = cells.length;
  /** @type {Step[][]} */
  const out = [];
  const main = gateAt(vil, w.main);
  const back = gateAt(vil, w.back);
  for (const [draw, at] of /** @type {Array<[(q: Draft) => void, any]>} */ ([[gatehouse, main], [postern, back]])) {
    const q = new Draft(p);
    draw(q);
    const all = placed(q.steps, at);
    for (let i = 0; i < all.length; i += 6) out.push(all.slice(i, i + 6));
  }
  const start = cells.findIndex(([x, z]) => x === main.x && z === main.z);
  const near = (/** @type {number} */ i, /** @type {any} */ at, /** @type {number} */ r) => Math.abs(cells[i][0] - at.x) + Math.abs(cells[i][1] - at.z) <= r;
  const log = /log|stem/.test(p.rampartPost) ? { pillar_axis: "y" } : undefined;
  const one = (/** @type {number} */ i) => {
    if (g[i] < 0 || near(i, main, 3) || near(i, back, 1)) return;
    const [x, z, side, k] = cells[i];
    const corner = (x === w.x0 || x === w.x1) && (z === w.z0 || z === w.z1);
    let top = g[i];
    for (let d = -2; d <= 2; d++) top = Math.max(top, g[(i + d + n) % n]);
    top += 3;
    for (let d = -1; d <= 1; d++) top = Math.max(top, o[(i + d + n) % n] + 2);
    // (no posts crowded together by a corner or by the gatehouse)
    const edge = side % 2 ? Math.min(z - w.z0, w.z1 - z) : Math.min(x - w.x0, w.x1 - x);
    const post = corner || (k % 9 === 0 && edge > 4 && !near(i, main, 7));
    const y = (/** @type {number} */ h) => h - LOW + vil.y;
    /** @type {Step[]} */
    const steps = [];
    for (let h = g[i] + 1; h <= top; h++) steps.push({ x, y: y(h), z, id: post ? p.rampartPost : p.rampart, states: post ? log : undefined });
    if (post) {
      steps.push({ x, y: y(top + 1), z, id: p.rampartPost, states: log });
      steps.push({ x, y: y(top + 2), z, id: mc("torch"), states: { torch_facing_direction: "top" } });
    } else if (k % 2 === 0) steps.push({ x, y: y(top + 1), z, id: p.cap });
    out.push(steps);
  };
  for (let d = 1; d <= n / 2; d++) {
    one((start + d) % n);
    if (d < n - d) one((start - d + n) % n);
  }
  return out;
}
/** The gates as guards know them: the blocks that open, and where two can stand, one each side, within (posts) and without (front). @param {any} vil */
export function gates(vil) {
  const main = gateAt(vil, vil.wall.main);
  const back = gateAt(vil, vil.wall.back);
  const spot = (/** @type {any} */ at, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    const [a, b] = turn(at.r, x, z);
    return { x: at.x + a, y: at.y + y, z: at.z + b };
  };
  return {
    main: { bars: [-1, 0, 1].map((x) => spot(main, x, 1, 0)), posts: [spot(main, -2, 1, 3), spot(main, 2, 1, 3)], front: [spot(main, -2, 1, -2), spot(main, 2, 1, -2)], out: spot(main, 0, 1, -4), into: spot(main, 0, 1, 4), at: spot(main, 0, 1, 0) },
    back: { bars: [spot(back, 0, 1, 0)], posts: [spot(back, 0, 1, 2)], out: spot(back, 0, 1, -3), into: spot(back, 0, 1, 3), at: spot(back, 0, 1, 0) },
  };
}
export { letter };
