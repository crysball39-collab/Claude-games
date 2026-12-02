/* =============================================================================
   Crime scene tape.

   Round a body the police have come to, an officer walks a ring of stakes
   into the ground, one at a time, and the yellow tape is run from each to the
   next as they go, until it comes back round to the first. Anything driven
   through it, or you walking through it, snaps it. It comes down a few
   minutes later, or as soon as there is nothing inside it any more.
   ========================================================================== */
import { groundHeight } from './city.js';
import { rand, TAU } from '../core/util.js';

const STAKES = 8, LIFE = 240, TAPE_Y = 0.9;
const STAKE = 0x2b2c2f, TAPE = 0xf2c419, STRIPE = 0x141414;

export class Scenes {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.stats = { scenes: 0, stakes: 0, snapped: 0 };
  }

  /** A ring of stakes round (x, z), each pulled in from any wall it would be in; nothing put up yet. */
  plan(x, z, r = 3.4) {
    const g = this.g, pts = [], a0 = rand(TAU);
    for (let i = 0; i < STAKES; i++) {
      const a = a0 + i / STAKES * TAU + rand(-0.1, 0.1), rr = r * rand(0.92, 1.08);
      let px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
      for (let k = 0; k < 6 && !g.city.isClear(px, pz, 0.15); k++) { px = x + (px - x) * 0.82; pz = z + (pz - z) * 0.82; }
      pts.push({ x: px, z: pz, idx: -1 });
    }
    const sc = { x, z, r, pts, segs: new Array(STAKES).fill(null), next: 0, done: false, t: 0, by: null, victim: null };
    this.list.push(sc);
    this.stats.scenes++;
    return sc;
  }

  /** The next stake in (i), and the tape run to it from the one before; the last closes the ring. */
  stake(sc, i) {
    const B = this.g.boxes, p = sc.pts[i];
    if (p.idx >= 0) return;
    p.idx = B.alloc(); B.colorHex(p.idx, STAKE);
    const y = groundHeight(p.x, p.z);
    B.set(p.idx, p.x, y + 0.5, p.z, 0, 0, 0, 1, 0.035, 1.0, 0.035);
    this.stats.stakes++;
    if (i > 0) this._tape(sc, i - 1, i);
    sc.next = i + 1;
    if (sc.next >= STAKES) { this._tape(sc, STAKES - 1, 0); sc.done = true; }
    this.g.audio?.at('tie', p.x, y + 0.9, p.z, 0.3);
  }

  /** A length of tape from stake a to stake b (two boxes: the yellow, and the black lettering along it). */
  _tape(sc, a, b) {
    const B = this.g.boxes, p = sc.pts[a], q = sc.pts[b];
    const dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz);
    if (L < 0.05) return;
    const yaw = Math.atan2(dx, dz), qy = Math.sin(yaw / 2), qw = Math.cos(yaw / 2);
    const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, y = Math.max(groundHeight(p.x, p.z), groundHeight(q.x, q.z)) + TAPE_Y;
    const t = B.alloc(), s = B.alloc();
    B.colorHex(t, TAPE); B.colorHex(s, STRIPE);
    // (sagging a little in the middle)
    B.set(t, mx, y - 0.03, mz, 0, qy, 0, qw, 0.006, 0.07, L);
    B.set(s, mx, y - 0.03, mz, 0, qy, 0, qw, 0.007, 0.018, L * 0.9);
    sc.segs[a] = { a, b, t, s, ax: p.x, az: p.z, bx: q.x, bz: q.z };
  }

  /** One length of tape snapped: whatever went through it. */
  _snap(sc, k) {
    const seg = sc.segs[k];
    if (!seg) return;
    const B = this.g.boxes;
    B.release(seg.t); B.release(seg.s);
    sc.segs[k] = null;
    this.stats.snapped++;
    this.g.audio?.at('snap', (seg.ax + seg.bx) / 2, TAPE_Y, (seg.az + seg.bz) / 2, 0.25);
  }

  /** All of it taken down. */
  remove(sc) {
    const k = this.list.indexOf(sc);
    if (k < 0) return;
    this.list.splice(k, 1);
    const B = this.g.boxes;
    for (let i = 0; i < sc.segs.length; i++) if (sc.segs[i]) { B.release(sc.segs[i].t); B.release(sc.segs[i].s); sc.segs[i] = null; }
    for (const p of sc.pts) if (p.idx >= 0) { B.release(p.idx); p.idx = -1; }
  }

  clear() { for (const sc of this.list.slice()) this.remove(sc); }

  update(dt) {
    if (!this.list.length) return;
    const g = this.g, p = g.player, T = g.traffic;
    for (const sc of this.list.slice()) {
      sc.t += dt;
      // a few minutes, or nothing left in it to keep people away from
      const v = sc.victim;
      if (sc.t > LIFE || (v && v.removed)) { this.remove(sc); continue; }
      for (let k = 0; k < sc.segs.length; k++) {
        const seg = sc.segs[k];
        if (!seg) continue;
        // a car through it
        if (T) for (const c of T.cars) {
          if (Math.hypot(c.vx, c.vz) < 0.5 || Math.hypot(c.x - sc.x, c.z - sc.z) > sc.r + 4) continue;
          if (near(seg, c.x, c.z) < c.hw + 0.2) { this._snap(sc, k); break; }
        }
        // you, walking through it
        if (sc.segs[k] && p && !p.car && p.speed > 0.3 && near(seg, p.x, p.z) < 0.22) this._snap(sc, k);
      }
    }
  }
}

/** How far a point is from a length of tape. */
function near(seg, x, z) {
  const dx = seg.bx - seg.ax, dz = seg.bz - seg.az, L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - seg.ax) * dx + (z - seg.az) * dz) / L2));
  return Math.hypot(seg.ax + dx * t - x, seg.az + dz * t - z);
}
