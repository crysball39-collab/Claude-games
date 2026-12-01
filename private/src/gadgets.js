/* =============================================================================
   Gadgets: one in each of the two gadget slots, used with its own button and
   then recharging for a while.

     THROWABLE  GRENADE - bounces along, then explodes (straight away if it
                hits a zombie)
     TOOL       MEDKIT  - heals 50 health on the spot

   Both are Common. Like the guns, each starts at 1 star and can be upgraded
   in the Armory's GADGETS tab up to 3. In game they sit on their own buttons
   (keys G and H on a computer).
   ========================================================================== */
import * as THREE from 'three';
import { rand } from './util.js';
import { MAX_STARS } from './weapons.js';

/** The two gadget slots, in button order. */
export const GADGET_SLOTS = ['THROWABLE', 'TOOL'];
export const GADGET_SLOT_COLORS = { THROWABLE: '#ff9a3a', TOOL: '#5fd0a0' };
/** The key that uses each slot's gadget on a computer. */
export const GADGET_KEYS = ['G', 'H'];

export const GADGETS = {
  grenade: {
    id: 'grenade', name: 'GRENADE', slot: 'THROWABLE', rarity: 'COMMON', cooldown: 10,
    damage: 140, radius: 4.5, fuse: 1.6, velocity: 15,
  },
  medkit: {
    id: 'medkit', name: 'MEDKIT', slot: 'TOOL', rarity: 'COMMON', cooldown: 25, heal: 50,
  },
};
export const GADGET_IDS = Object.keys(GADGETS);
export const DEFAULT_GADGETS = { THROWABLE: 'grenade', TOOL: 'medkit' };

/* ------------------------------- upgrades ---------------------------------- */

// Same as the guns: 1 star to start, up to 3, for the same coins (UPGRADE_COST).
// What each star changes, on top of the 1-star stats above.
export const GADGET_UPGRADES = {
  grenade: { 2: { damage: 175, radius: 5 }, 3: { damage: 220, radius: 5.6, cooldown: 8 } },
  medkit: { 2: { heal: 65, cooldown: 22 }, 3: { heal: 80, cooldown: 18 } },
};

// One line per star for the Armory: what the next star gives you.
export const GADGET_PERKS = {
  grenade: { 2: '+25% DMG, BIGGER BLAST', 3: '+57% DMG, HUGE BLAST, FASTER' },
  medkit: { 2: 'HEALS 65, 22S RECHARGE', 3: 'HEALS 80, 18S RECHARGE' },
};

/**
 * The rows the Armory shows for each gadget: [label, read the value, read the
 * bar]. A recharge is better when it is shorter, so its bar shows the speed.
 */
export const GADGET_STATS = {
  grenade: [['DAMAGE', (g) => g.damage], ['BLAST', (g) => g.radius], ['RECHARGE', (g) => g.cooldown, (g) => 1 / g.cooldown]],
  medkit: [['HEAL', (g) => g.heal], ['RECHARGE', (g) => g.cooldown, (g) => 1 / g.cooldown]],
};

/** A gadget's stats at a number of stars. */
export function gadgetAt(g, stars = 1) {
  const d = { ...g, stars: Math.max(1, Math.min(MAX_STARS, stars | 0 || 1)) };
  for (let s = 2; s <= d.stars; s++) Object.assign(d, GADGET_UPGRADES[g.id][s]);
  return d;
}

/**
 * The gadgets a player carries, in slot order, at their upgraded stats.
 * Missing or wrong entries fall back to the defaults at 1 star.
 */
export function gadgetDefs(loadout = DEFAULT_GADGETS, stars = {}) {
  return GADGET_SLOTS.map((slot) => {
    let g = GADGETS[loadout[slot]];
    if (!g || g.slot !== slot) g = GADGETS[DEFAULT_GADGETS[slot]];
    return gadgetAt(g, stars[g.id] || 1);
  });
}

/* ------------------------------- the models ---------------------------------- */

const mats = new Map();
function mat(color, basic = false) {
  const key = color + (basic ? 'b' : '');
  if (!mats.has(key)) mats.set(key, basic ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color }));
  return mats.get(key);
}
const geos = new Map();
function box(parent, w, h, d, color, x, y, z, basic = false) {
  const k = `${w},${h},${d}`;
  if (!geos.has(k)) geos.set(k, new THREE.BoxGeometry(w, h, d));
  const m = new THREE.Mesh(geos.get(k), mat(color, basic));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/** A blocky olive grenade, about 15cm tall, with a red light that blinks while the fuse burns. */
export function grenadeModel() {
  const g = new THREE.Group();
  box(g, 0.12, 0.15, 0.12, '#4f5a2d', 0, 0, 0);
  box(g, 0.1, 0.17, 0.1, '#4f5a2d', 0, 0, 0);
  for (const y of [-0.035, 0.035]) box(g, 0.126, 0.012, 0.126, '#3a4220', 0, y, 0);
  box(g, 0.012, 0.15, 0.126, '#3a4220', 0, 0, 0);
  box(g, 0.06, 0.04, 0.06, '#59616d', 0, 0.1, 0);
  box(g, 0.05, 0.016, 0.03, '#8d98a6', 0.03, 0.124, 0);
  box(g, 0.018, 0.11, 0.03, '#8d98a6', 0.062, 0.07, 0);
  box(g, 0.036, 0.036, 0.008, '#ffd23f', -0.045, 0.118, 0);
  const blink = box(g, 0.02, 0.02, 0.02, '#ff3020', 0, 0.126, 0, true);
  blink.name = 'blink';
  return g;
}

/** A white medkit with a green cross on both faces and a handle on top. */
export function medkitModel() {
  const g = new THREE.Group();
  box(g, 0.34, 0.24, 0.12, '#eef0ea', 0, 0, 0);
  box(g, 0.342, 0.02, 0.122, '#c9ccc4', 0, -0.11, 0);
  box(g, 0.05, 0.15, 0.124, '#2fae4a', 0, 0, 0);
  box(g, 0.15, 0.05, 0.124, '#2fae4a', 0, 0, 0);
  for (const x of [-0.172, 0.172]) box(g, 0.01, 0.04, 0.05, '#a8aca2', x, 0.02, 0);
  box(g, 0.14, 0.022, 0.03, '#3a4049', 0, 0.165, 0);
  for (const x of [-0.06, 0.06]) box(g, 0.022, 0.05, 0.03, '#3a4049', x, 0.14, 0);
  return g;
}

/**
 * The gadget models for the Armory, shaped like the gun viewmodels:
 * { g, hands: { right, left }, parts }.
 */
export function makeGadgetModels() {
  const grenade = grenadeModel();
  const medkit = medkitModel();
  return {
    grenade: { g: grenade, hands: { right: [0, -0.02, 0], left: null }, parts: {}, flash: null },
    medkit: { g: medkit, hands: { right: [0.17, 0, 0], left: [-0.17, 0, 0] }, parts: {}, flash: null },
  };
}

/* ------------------------------- in the game --------------------------------- */

const GRAVITY = 17;
const RADIUS = 0.08;
const UP = { x: 0, y: 1, z: 0 };
const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();

export class Gadgets {
  constructor({ scene, camera, effects, sound, map, zombies, player, hud, weapons }) {
    Object.assign(this, { scene, camera, effects, sound, map, zombies, player, hud, weapons });
    this.proto = grenadeModel();
    this.live = [];
    this.reset();
  }

  /**
   * loadout: { THROWABLE: id, TOOL: id } and stars: { gadgetId: 1..3 }, both
   * from the player's account. Everything starts ready.
   */
  reset(loadout = DEFAULT_GADGETS, stars = {}) {
    this.defs = gadgetDefs(loadout, stars);
    this.cd = this.defs.map(() => 0);
    for (const g of this.live) this.scene.remove(g.mesh);
    this.live = [];
    this.time = 0;
    if (this.hud.setGadgets) this.hud.setGadgets(this.defs);
    this._show();
  }

  update(dt, input) {
    this.time += dt;
    for (let i = 0; i < this.cd.length; i++) {
      if (this.cd[i] <= 0) continue;
      this.cd[i] = Math.max(0, this.cd[i] - dt);
      if (this.cd[i] === 0) { this.hud.gadgetReady(i); this.sound.ui('key'); }
    }
    if (!this.player.dead) {
      for (let i = 0; i < this.defs.length; i++) if (input.edges.has('gadget' + i)) this.use(i);
    }
    this._updateGrenades(dt);
    this._show();
  }

  _show() {
    this.defs.forEach((d, i) => this.hud.gadgetCooldown(i, this.cd[i], d.cooldown));
  }

  /** Uses the gadget in slot i, if it has recharged. Returns true if it was used. */
  use(i) {
    const d = this.defs[i];
    if (!d || this.player.dead) return false;
    if (this.cd[i] > 0) {
      this.sound.empty();
      this.hud.toast(d.name + ' READY IN ' + Math.ceil(this.cd[i]));
      return false;
    }
    const ok = d.id === 'grenade' ? this._throw(d) : d.id === 'medkit' ? this._heal(d) : false;
    if (ok) this.cd[i] = d.cooldown;
    return ok;
  }

  /* ------------------------------- the grenade ------------------------------- */

  _throw(d) {
    const cam = this.camera, pl = this.player;
    cam.getWorldDirection(_f);
    _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
    _u.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const pos = cam.position.clone().addScaledVector(_f, 0.45).addScaledVector(_r, 0.16).addScaledVector(_u, -0.1);
    // right up against a wall: start it on this side of the wall
    _d.copy(pos).sub(cam.position);
    const len = _d.length();
    const wh = this.map.raycast(cam.position, _d.divideScalar(len), len + RADIUS);
    if (wh) pos.copy(cam.position).addScaledVector(_d, Math.max(0, wh.t - RADIUS * 1.5));
    const vel = _f.clone().multiplyScalar(d.velocity).add(new THREE.Vector3(pl.vel.x * 0.5, 3, pl.vel.z * 0.5));
    const mesh = this.proto.clone();
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.live.push({
      d, mesh, pos, vel, fuse: d.fuse, blink: mesh.getObjectByName('blink'),
      spin: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)),
    });
    this.weapons.lower(0.4);
    this.sound.throwGrenade();
    return true;
  }

  _updateGrenades(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const g = this.live[i];
      g.fuse -= dt;
      let boom = g.fuse <= 0;
      const steps = 3;
      for (let k = 0; k < steps && !boom; k++) {
        const h = dt / steps;
        g.vel.y -= GRAVITY * h;
        _o.copy(g.pos);
        _d.copy(g.vel).multiplyScalar(h);
        const len = _d.length();
        if (len > 1e-6) {
          _d.divideScalar(len);
          const wh = this.map.raycast(_o, _d, len + RADIUS);
          if (wh) {
            // bounce off and lose most of the speed; along the ground it slows to a stop
            g.pos.set(wh.x + wh.nx * RADIUS, wh.y + wh.ny * RADIUS, wh.z + wh.nz * RADIUS);
            const vn = g.vel.x * wh.nx + g.vel.y * wh.ny + g.vel.z * wh.nz;
            if (vn < 0) {
              g.vel.x -= 1.45 * vn * wh.nx;
              g.vel.y -= 1.45 * vn * wh.ny;
              g.vel.z -= 1.45 * vn * wh.nz;
              if (vn < -1.5) this.sound.bounce(g.pos);
            }
            if (wh.ny > 0.5) {
              g.vel.x *= 0.72; g.vel.z *= 0.72;
              if (g.vel.y < 1) g.vel.y = 0;
              g.spin.multiplyScalar(0.6);
            }
          } else g.pos.addScaledVector(_d, len);
        }
        if (this.zombies.touching(g.pos, 0.1)) boom = true;
      }
      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.y += g.spin.y * dt;
      g.mesh.rotation.z += g.spin.z * dt;
      // the light blinks faster as the fuse runs down
      if (g.blink) g.blink.visible = Math.sin(this.time * (10 + (1 - g.fuse / g.d.fuse) * 30)) > 0;
      if (boom || g.pos.y < -2) {
        this._explode(g);
        this.scene.remove(g.mesh);
        this.live.splice(i, 1);
      }
    }
  }

  _explode(g) {
    const d = g.d;
    const at = { x: g.pos.x, y: Math.max(0.2, g.pos.y), z: g.pos.z };
    this.effects.explosion(at, d.radius);
    this.sound.explosion(at, 1.1);
    const before = this.zombies.alive;
    const hit = this.zombies.blast(at, d.radius, d.damage, { explosive: true, weapon: 'grenade' });
    const kills = before - this.zombies.alive;
    if (hit) { this.hud.hit(false, kills > 0); this.sound.hit(false); }
    if (kills > 0) this.sound.kill();
    if (at.y < 1.5) this.effects.decal({ x: at.x, y: 0.018, z: at.z }, UP, 2.4, 0x141010, 14, 0.85);
    // too close and it hurts you as well
    const pl = this.player;
    const dist = Math.hypot(pl.pos.x - at.x, pl.pos.y + 0.9 - at.y, pl.pos.z - at.z);
    const r = d.radius * 0.6;
    if (dist < r) pl.damage(32 * (1 - dist / r) + 4, at);
  }

  /* ------------------------------- the medkit -------------------------------- */

  _heal(d) {
    const pl = this.player;
    if (pl.health >= pl.maxHealth) {
      this.sound.ui('bad');
      this.hud.toast('HEALTH IS FULL');
      return false;
    }
    const got = pl.heal(d.heal);
    this.hud.toast('+' + Math.round(got) + ' HEALTH');
    this.hud.healFlash();
    this.sound.heal();
    this.weapons.lower(0.5);
    // green sparkles in front of you
    this.camera.getWorldDirection(_f);
    const p = this.camera.position.clone().addScaledVector(_f, 0.9);
    p.y -= 0.35;
    this.effects.burst(p, { count: 18, colors: [0x60ff80, 0xffffff, 0xa6f27e], additive: true, speed: 1.6, up: 1, gravity: -1.5, size: 0.05, life: 0.7 });
    return true;
  }

  /** Clears grenades in flight (quitting, a new game). */
  clear() {
    for (const g of this.live) this.scene.remove(g.mesh);
    this.live = [];
  }
}
