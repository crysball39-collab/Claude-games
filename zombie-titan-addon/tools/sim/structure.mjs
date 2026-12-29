// A world generator's template as the game sets it down, for the tests of the towers (tower.mjs,
// dread.mjs): reads the file, places it turned any of the four ways round, and finds out whether
// every block in it is one the game has, where in it someone can walk, and how light it is.
import { readFileSync } from "node:fs";
import { blockId, blockPerm, setBlock } from "@minecraft/server";

/** Reads little-endian NBT. @param {Buffer} b */
function nbt(b) {
  let at = 0;
  const read = { 1: () => b.readInt8((at += 1) - 1), 2: () => b.readInt16LE((at += 2) - 2), 3: () => b.readInt32LE((at += 4) - 4),
    4: () => Number(b.readBigInt64LE((at += 8) - 8)), 5: () => b.readFloatLE((at += 4) - 4), 6: () => b.readDoubleLE((at += 8) - 8) };
  const text = () => {
    const n = b.readUInt16LE((at += 2) - 2);
    return b.toString("utf8", at, (at += n));
  };
  const value = (tag) => {
    if (read[tag]) return read[tag]();
    if (tag === 8) return text();
    if (tag === 9) {
      const kind = read[1]();
      const n = read[3]();
      return Array.from({ length: n }, () => value(kind));
    }
    const out = {};
    for (let t; (t = read[1]()) !== 0;) {
      const name = text();
      out[name] = value(t);
    }
    return out;
  };
  const tag = read[1]();
  text();
  return value(tag);
}

const TURN = [([x, z]) => [x, z], ([x, z]) => [-z, x], ([x, z]) => [-x, -z], ([x, z]) => [z, -x]];
/** What there's nothing of to bump into (what hangs, lies or grows: a carpet is as good as nothing). */
const THIN = /:(air|soul_fire|fire|web|vine|deadbush|hanging_roots|pale_hanging_moss|brown_mushroom|red_mushroom|snow_layer)$|candle$|carpet$|:(soul_)?lantern$/;
/** What lets light by. */
const CLEAR = /glass$|gate$|lantern$|brazier$|grate$|:(mangrove_roots|slime)$/;
/** What gives light, of the game's own. */
const GLOW = { "minecraft:soul_lantern": 10, "minecraft:lantern": 15, "minecraft:sea_lantern": 15, "minecraft:soul_fire": 10, "minecraft:crying_obsidian": 10 };

export class Structure {
  /**
   * @param {any} dim @param {string} root the project's folder @param {string} name the template's (in structures/zt)
   * @param {{ mid: number, gate: string }} o mid: where its middle is in the template, from the west and from the north
   */
  constructor(dim, root, name, { mid, gate }) {
    this.dim = dim;
    this.gate = gate;
    this.mid = mid;
    const t = nbt(readFileSync(`${root}/packs/ZombieTitan_BP/structures/zt/${name}.mcstructure`));
    this.size = t.size;
    this.palette = t.structure.palette.default.block_palette;
    this.cells = t.structure.block_indices[0];
    this.root = root;
    /** The light of the pack's own blocks. @type {Record<string, number>} */
    this.glow = { ...GLOW };
  }

  /** Blocks (or states of blocks) in it that a version of the game doesn't have. @param {string} version @returns {string[]} */
  unknown(version) {
    const V = JSON.parse(readFileSync(`${this.root}/tools/sim/vanilla-blocks.json`, "utf8")).versions;
    const has = V["1.26.50"].blocks;
    const gone = new Set((V[version].removed ?? []).map((n) => (n.includes(":") ? n : "minecraft:" + n)));
    const bad = [];
    for (const { name, states } of this.palette) {
      if (!name.startsWith("minecraft:")) continue;
      const known = has[name];
      if (!known || gone.has(name)) bad.push(name);
      else for (const s of Object.keys(states)) if (!known.includes(s)) bad.push(`${name}[${s}]`);
    }
    return bad;
  }

  /** What lies open to the sky, a block to a column (what's thin aside). @returns {{ id: string, x: number, y: number, z: number }[]} x, z from its middle */
  open() {
    const [W, H, L] = this.size;
    const out = [];
    for (let x = 0; x < W; x++) {
      for (let z = 0; z < L; z++) {
        for (let y = H - 1; y >= 0; y--) {
          const c = this.cells[(x * H + y) * L + z];
          const id = c < 0 ? undefined : this.palette[c].name;
          if (!id || THIN.test(id)) continue;
          out.push({ id, x: x - this.mid, y, z: z - this.mid });
          break;
        }
      }
    }
    return out;
  }

  /** Sets one down with its first rune at (x, y, z), turned r quarter turns. @param {number} x0 @param {number} y0 @param {number} z0 @param {number} r */
  place(x0, y0, z0, r) {
    const [, H, L] = this.size;
    const { cells, palette, mid } = this;
    let n = 0;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] < 0) continue;
      const b = palette[cells[i]];
      // (where the world grows one, the jigsaw block turns into plain stone)
      const id = b.name === "minecraft:jigsaw" ? "minecraft:cobbled_deepslate" : b.name;
      const [dx, dz] = TURN[r]([Math.floor(i / (H * L)) - mid, (i % L) - mid]);
      setBlock(this.dim, x0 + dx, y0 + (Math.floor(i / L) % H), z0 + dz, id, id === b.name ? b.states : {});
      n++;
    }
    return { x: x0, y: y0, z: z0, r, n, at: (dx, dy, dz) => { const [x, z] = TURN[r]([dx, dz]); return { x: x0 + x, y: y0 + dy, z: z0 + z }; } };
  }

  /** What a block's body fills, from the floor of its cell up: [from, to], or nothing. @param {Set<number>} open the heights at which the gates are gone */
  body(x, y, z, open) {
    const id = blockId(this.dim, x, y, z);
    if (THIN.test(id) || (id === this.gate && open.has(y))) return undefined;
    if (id.endsWith("_slab")) return blockPerm(x, y, z, this.dim)?.getState("minecraft:vertical_half") === "top" ? [0.5, 1] : [0, 0.5];
    if (id.endsWith("brazier")) return [0, 0.625];
    return [0, 1];
  }

  /** Can a body 1.8 tall be at a height over a column? */
  fits(x, h, z, top, open) {
    for (let y = Math.floor(h); y < top; y++) {
      const b = this.body(x, y, z, open);
      if (b && y + b[1] > h + 1e-6 && y + b[0] < top - 1e-6) return false;
    }
    return true;
  }

  /** Everywhere someone can walk to from a place, stepping up half a block at a time at most (nobody jumps). @returns {Map<string, number[]>} */
  walk(from, open, limit) {
    const seen = new Map();
    const todo = [[from.x, from.y, from.z]];
    seen.set(todo[0].join(), todo[0]);
    while (todo.length) {
      const [x, h, z] = todo.pop();
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const nz = z + dz;
        if (!limit(nx, nz)) continue;
        // the highest place to stand there within a step up or three blocks down
        for (let h2 = h + 0.5; h2 >= h - 3; h2 -= 0.5) {
          const cell = Math.floor(h2 - 0.01);
          const under = this.body(nx, cell, nz, open);
          if (!under || Math.abs(cell + under[1] - h2) > 0.01) continue;
          const top = Math.max(h, h2) + 1.8;
          if (!this.fits(nx, h2, nz, top, open) || !this.fits(x, h, z, top, open)) break;
          const k = [nx, h2, nz].join();
          if (!seen.has(k)) {
            seen.set(k, [nx, h2, nz]);
            todo.push([nx, h2, nz]);
          }
          break;
        }
      }
    }
    return seen;
  }

  /** The light from blocks round one of them, up to so far from its middle. @param {any} t @param {number} far @param {number} high @returns {(x: number, y: number, z: number) => number} */
  light(t, far, high) {
    const w = far * 2 + 1;
    const lit = new Int8Array(w * w * high);
    const clear = new Uint8Array(w * w * high);
    const at = (x, y, z) => ((y - t.y) * w + (z - t.z + far)) * w + (x - t.x + far);
    const kinds = new Map();
    let edge = [];
    for (let y = t.y; y < t.y + high; y++) {
      for (let z = t.z - far; z <= t.z + far; z++) {
        for (let x = t.x - far; x <= t.x + far; x++) {
          const id = blockId(this.dim, x, y, z);
          let k = kinds.get(id);
          if (!k) kinds.set(id, (k = { clear: (THIN.test(id) || CLEAR.test(id)) && id !== "minecraft:sea_lantern", glow: this.glow[id] ?? 0, candle: /candle$/.test(id) }));
          const i = at(x, y, z);
          clear[i] = k.clear ? 1 : 0;
          const p = k.candle ? blockPerm(x, y, z, this.dim) : undefined;
          const n = p?.getState("lit") ? 3 * (Number(p.getState("candles")) + 1) : k.glow;
          if (!n) continue;
          lit[i] = n;
          edge.push(i);
        }
      }
    }
    const steps = [1, -1, w, -w, w * w, -w * w];
    while (edge.length) {
      const next = [];
      for (const i of edge) {
        const n = lit[i] - 1;
        if (n < 1) continue;
        for (const s of steps) {
          const j = i + s;
          if (!clear[j] || lit[j] >= n) continue;
          lit[j] = n;
          next.push(j);
        }
      }
      edge = next;
    }
    return (x, y, z) => lit[at(x, y, z)];
  }
}
