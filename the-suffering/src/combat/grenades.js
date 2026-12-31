/* =============================================================================
   Grenades, live.

   An F1 out of somebody's hand is a body like any other thrown thing: it flies,
   strikes the ground or a wall, bounces, rolls, and lies there with its fuse
   burning (three to four seconds from the moment the lever flew off it).
   Anyone who sees it come down near them runs from it. Then it bursts: a
   blast (Traffic.blast, a small one) and its ribbed iron body in pieces flying
   out every way, each one stopped by whatever is in its way and striking
   whoever it reaches the way a round does (Weapons._bullet), weaker the
   further it has gone. Somebody else's grenade (a player's on the server) is
   here only to be seen: it flies and bursts, and hurts nobody here.
   ========================================================================== */
import { Body, Island } from '../physics/world.js';
import { WEAPONS } from './weapons.js';
import { groundHeight } from '../world/city.js';
import { rand, TAU } from '../core/util.js';

const FRAGS = 120, REACH = 24, BLAST = 0.7;
/** A piece of its body, as far as Weapons._bullet is concerned. */
const FRAG = { id: 'f1', power: 1, hp: 18, impulse: 3, frag: true };
const LEVER = [0.012, 0.05, 0.004], LEVER_COL = [0.42, 0.43, 0.44];
const _wn = [0, 1, 0];

export class Grenades {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.stats = { thrown: 0, bursts: 0, frags: 0, ghosts: 0, landed: 0, walls: 0 };
  }

  /**
   * One out of a hand at (x, y, z), going (vx, vy, vz), with `fuse` seconds to go; `lever`: it has only now left the
   * hand, and the lever flies off it. `ghost`: somebody else's, to be seen here and nothing more.
   */
  live(by, x, y, z, vx, vy, vz, fuse = rand(3.2, 4.2), ghost = false, lever = true) {
    const g = this.g, D = WEAPONS.f1;
    const body = new Body({ hx: 0.028, hy: 0.04, hz: 0.028, mass: 0.6, x, y, z, shape: 1, kind: 'grenade', friction: 0.7, bounce: 0.3, angDamp: 0.9, inertiaFloor: 0.0008 });
    body.vx = vx; body.vy = vy; body.vz = vz;
    body.wx = rand(-9, 9); body.wy = rand(-3, 3); body.wz = rand(-9, 9);
    const island = new Island(null); island.add(body); g.world.addIsland(island);
    // (the lever and the ring are not on it any more)
    const inst = [];
    for (let i = 0; i < D.boxes.length - 2; i++) { const k = g.boxes.alloc(); g.boxes.colorHex(k, D.boxes[i][6]); inst.push(k); }
    const gr = { by, body, island, inst, fuse, t: 0, ghost, lx: x, ly: y, lz: z, vy0: vy, down: false, clinkT: 0, seenT: 0 };
    this.list.push(gr);
    if (ghost) this.stats.ghosts++; else this.stats.thrown++;
    if (lever) {
      g.voxels?.chip(x, y, z, vx * 0.3 + rand(-2, 2), vy * 0.3 + rand(1, 3), vz * 0.3 + rand(-2, 2), LEVER, LEVER_COL, 0);
      g.audio?.at('lever', x, y, z, 0.45);
    }
    return gr;
  }

  update(dt) {
    const g = this.g, D = WEAPONS.f1, bx = g.boxes;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const gr = this.list[i], b = gr.body;
      gr.t += dt; gr.clinkT -= dt;
      // (clear of the hand it left, it can strike its thrower like anybody else)
      if (gr.t > 0.35 && b.skipIsland) b.skipIsland = null;
      // too quick for the solver to be trusted with a wall: if it went through one since the last frame, it met it there
      const ex = b.px - gr.lx, ey = b.py - gr.ly, ez = b.pz - gr.lz, el = Math.hypot(ex, ey, ez);
      if (el > 0.04) {
        const t = g.world.rayWorld(gr.lx, gr.ly, gr.lz, ex / el, ey / el, ez / el, el, _wn);
        if (t >= 0) {
          const k = Math.max(0, t - 0.05), nx = _wn[0], ny = _wn[1], nz = _wn[2];
          b.teleport(gr.lx + ex / el * k + nx * 0.03, gr.ly + ey / el * k + ny * 0.03, gr.lz + ez / el * k + nz * 0.03);
          const vn = b.vx * nx + b.vy * ny + b.vz * nz;
          if (vn < 0) { b.vx -= 1.35 * vn * nx; b.vy -= 1.35 * vn * ny; b.vz -= 1.35 * vn * nz; b.vx *= 0.7; b.vz *= 0.7; }
          this.stats.walls++;
          this._clink(gr, Math.abs(vn));
        }
      }
      // on the ground, it rolls and scrapes to a stop rather than sliding on as if on ice
      if (b.py - groundHeight(b.px, b.pz) < 0.07) { const k = Math.max(0, 1 - 3.5 * dt); b.vx *= k; b.vz *= k; }
      // striking something hard: it goes up, or stops going down, all at once
      const sp = Math.hypot(b.vx, b.vy, b.vz);
      if (gr.vy0 < -1.5 && b.vy > gr.vy0 * 0.4) this._clink(gr, -gr.vy0);
      gr.vy0 = b.vy;
      // come to rest, or near it: whoever can see it knows what it is (the thump of it landing turns heads; and
      // anybody whose eyes come round to it while it lies there sees it then)
      gr.seenT -= dt;
      if (!gr.ghost && gr.t > 0.25 && sp < 2.5 && gr.seenT <= 0) {
        gr.seenT = 0.3;
        if (!gr.down) { gr.down = true; this.stats.landed++; g.minds?.noise(b.px, b.py, b.pz, 62, 'thud', gr.by); }
        g.minds?.witness({ kind: 'grenade', gr, actor: gr.by, by: gr.by, x: b.px, y: b.py + 0.05, z: b.pz });
      }
      gr.lx = b.px; gr.ly = b.py; gr.lz = b.pz;
      if (gr.t >= gr.fuse || b.py < -20) {
        this.list.splice(i, 1);
        if (b.py >= -20) this._burst(gr);
        this._drop(gr);
        continue;
      }
      for (let k = 0; k < gr.inst.length; k++) { const o = D.boxes[k]; bx.setOn(gr.inst[k], b.px, b.py, b.pz, b.qx, b.qy, b.qz, b.qw, o[0], o[1], o[2], o[3], o[4], o[5], o[7] || null); }
    }
  }

  _clink(gr, v) {
    if (gr.clinkT > 0 || v < 1.2) return;
    gr.clinkT = 0.12;
    const b = gr.body;
    this.g.audio?.at('nadehit', b.px, b.py, b.pz, Math.min(0.7, 0.15 + v * 0.06));
  }

  /** It goes off: the blast, and its pieces out every way. */
  _burst(gr) {
    const g = this.g, b = gr.body, x = b.px, y = b.py + 0.06, z = b.pz, t0 = performance.now();
    this.stats.bursts++;
    if (gr.ghost) { g.mp?.shared?._boom?.(x, y, z, BLAST); return; }
    g.traffic?.blast(x, y, z, BLAST, gr.by, null, 'a grenade go off');
    g.traffic?.scorch?.(x, y - 0.06, z, 2);
    const W = g.weapons, by = gr.by || g.player;
    if (!W) return;
    for (let k = 0; k < FRAGS; k++) {
      // (lying on the ground, what goes down goes into it, and most of the rest goes out low)
      const a = rand(TAU), dy = rand(-0.15, 0.6), c = Math.sqrt(1 - dy * dy);
      const power = rand(0.45, 1.25);
      W._bullet(by, FRAG, x + Math.cos(a) * 0.04, y + 0.04, z + Math.sin(a) * 0.04, Math.cos(a) * c, dy, Math.sin(a) * c, power, 1, null, REACH * rand(0.6, 1));
      this.stats.frags++;
    }
    this.stats.ms = +(performance.now() - t0).toFixed(1);
  }

  _drop(gr) {
    const g = this.g;
    g.world.removeIsland(gr.island);
    for (const k of gr.inst) g.boxes.release(k);
    gr.inst.length = 0;
  }

  /** Everything live, gone (a reset). */
  clear() { for (const gr of this.list) this._drop(gr); this.list.length = 0; }

  /** Is anything about to go off within `r` of (x, z)? The nearest, for those who would run from it. */
  near(x, z, r = 10) {
    let best = null, bd = r;
    for (const gr of this.list) { const d = Math.hypot(gr.body.px - x, gr.body.pz - z); if (d < bd) { bd = d; best = gr; } }
    return best;
  }
}
