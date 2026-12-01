/* =============================================================================
   The player: first-person movement, jumping, collision with the map (you
   can hop onto crates and sandbags), health, armor and the camera. Armor
   starts full and takes the damage first; once it is gone, health takes it.
   ========================================================================== */
import * as THREE from 'three';
import { clamp, rand } from './util.js';
import { settings } from './settings.js';

const GRAVITY = 19;
const JUMP_V = 6.6;
export const RUN = 5.4;
const RADIUS = 0.35;
const EYE = 1.62;

export class Player {
  constructor(map, sound) {
    this.map = map;
    this.sound = sound;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.push = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.radius = RADIUS;
    this.reset(map.playerSpawn);
  }

  reset(spawn) {
    this.pos.set(spawn.x, 0, spawn.z);
    this.vel.set(0, 0, 0);
    this.push.set(0, 0, 0);
    this.yaw = spawn.yaw || 0;
    this.pitch = 0;
    this.maxHealth = 100;
    this.health = 100;
    this.maxArmor = 100;
    this.armor = 100;
    this.dead = false;
    this.deadT = 0;
    this.onGround = true;
    this.bobPhase = 0;
    this.bobAmt = 0;
    this.landDip = 0;
    this.hurtT = 0;
    this.hurtDir = 0;
    this.slowT = 0;
    this.slimeT = 0;
    this.godMode = false;
    this.moving = 0;
  }

  get eyeY() { return this.pos.y + EYE; }

  forward(out) { return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }

  /** Applies a frame of look input (pixels) with the current sensitivity. */
  look(dx, dy, touch, mult = 1) {
    const base = touch ? 0.0046 : 0.0022;
    const k = base * settings.sensitivity * mult;
    this.yaw -= dx * k;
    this.pitch -= dy * k * (settings.invertY ? -1 : 1);
    this.pitch = clamp(this.pitch, -1.45, 1.45);
    // never let a bad number take the camera down with it
    if (!Number.isFinite(this.yaw)) this.yaw = 0;
    if (!Number.isFinite(this.pitch)) this.pitch = 0;
  }

  update(dt, input, speedMul = 1) {
    if (this.dead) { this.deadT += dt; return; }
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.slowT = Math.max(0, this.slowT - dt);
    this.slimeT = Math.max(0, this.slimeT - dt);

    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const fx = -sy, fz = -cy, rx = cy, rz = -sy;
    const mx = input.move.x, my = input.move.y;
    const speed = RUN * speedMul * (this.slowT > 0 ? 0.55 : 1);
    const wx = (fx * my + rx * mx) * speed, wz = (fz * my + rz * mx) * speed;
    const accel = this.onGround ? 42 : 12;
    const step = accel * dt;
    this.vel.x += clamp(wx - this.vel.x, -step, step);
    this.vel.z += clamp(wz - this.vel.z, -step, step);

    if (this.onGround && (input.edges.has('jump') || input.jumpHeld)) {
      this.vel.y = JUMP_V;
      this.onGround = false;
    }
    this.vel.y -= GRAVITY * dt;

    const prevY = this.pos.y;
    this.pos.x += (this.vel.x + this.push.x) * dt;
    this.pos.z += (this.vel.z + this.push.z) * dt;
    this.pos.y += this.vel.y * dt;
    this.push.multiplyScalar(Math.max(0, 1 - dt * 6));

    const wasGround = this.onGround;
    this._collide(prevY);
    if (!wasGround && this.onGround) {
      this.landDip = 0.12;
      this.sound.land();
    }

    const h = Math.hypot(this.vel.x, this.vel.z);
    this.moving = this.onGround ? clamp(h / RUN, 0, 1) : 0;
    if (this.moving > 0.1) {
      const before = Math.floor(this.bobPhase / Math.PI);
      this.bobPhase += dt * h * 1.9;
      if (Math.floor(this.bobPhase / Math.PI) !== before) this.sound.step();
    }
    this.bobAmt += ((this.moving > 0.1 ? 1 : 0) - this.bobAmt) * Math.min(1, dt * 8);
    this.landDip = Math.max(0, this.landDip - dt * 0.6);
    this.sound.setListener(this.pos.x, this.pos.z, this.yaw);
  }

  _collide(prevY) {
    const r = this.radius;
    let floor = 0;
    const p = this.pos;
    for (let pass = 0; pass < 2; pass++) {
      for (const c of this.map.colliders) {
        const cx = clamp(p.x, c.minX, c.maxX), cz = clamp(p.z, c.minZ, c.maxZ);
        const dx = p.x - cx, dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        // above it: it is a floor, not a wall
        if (prevY >= c.top - 0.06 || p.y >= c.top - 0.02) { floor = Math.max(floor, c.top); continue; }
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          p.x += (dx / d) * (r - d);
          p.z += (dz / d) * (r - d);
        } else {
          // centre inside the box: leave by the nearest side
          const l = p.x - c.minX, rr = c.maxX - p.x, b = p.z - c.minZ, f = c.maxZ - p.z;
          const m = Math.min(l, rr, b, f);
          if (m === l) p.x = c.minX - r; else if (m === rr) p.x = c.maxX + r;
          else if (m === b) p.z = c.minZ - r; else p.z = c.maxZ + r;
        }
      }
    }
    // the arena is a square; somewhere else (the secret) can give its own box
    const b = this.map.box;
    if (b) {
      p.x = clamp(p.x, b.minX + r, b.maxX - r);
      p.z = clamp(p.z, b.minZ + r, b.maxZ - r);
    } else {
      const lim = this.map.bounds - r;
      p.x = clamp(p.x, -lim, lim);
      p.z = clamp(p.z, -lim, lim);
    }
    if (p.y <= floor) {
      p.y = floor;
      if (this.vel.y < 0) this.vel.y = 0;
      this.onGround = true;
    } else {
      this.onGround = p.y - floor < 0.03 && this.vel.y <= 0;
      if (this.onGround) p.y = floor;
    }
  }

  damage(amount, from) {
    if (this.dead || this.godMode) return 0;
    // armor soaks up what it can
    const soak = Math.min(this.armor, amount);
    if (soak > 0) {
      this.armor -= soak;
      if (this.armor <= 0) { this.armor = 0; this.sound.armorBreak(); } else this.sound.armorHit();
    }
    const left = amount - soak;
    this.health = Math.max(0, this.health - left);
    this.hurtT = left > 0 ? 0.45 : 0.25;
    if (from) {
      const a = Math.atan2(from.x - this.pos.x, from.z - this.pos.z);
      this.hurtDir = a;
    }
    if (left > 0) this.sound.hurt();
    if (this.health <= 0) { this.dead = true; this.deadT = 0; }
    return amount;
  }

  heal(n) {
    const before = this.health;
    this.health = Math.min(this.maxHealth, this.health + n);
    return this.health - before;
  }

  addArmor(n) {
    const before = this.armor;
    this.armor = Math.min(this.maxArmor, this.armor + n);
    return this.armor - before;
  }

  knock(fromX, fromZ, power) {
    const dx = this.pos.x - fromX, dz = this.pos.z - fromZ;
    const l = Math.hypot(dx, dz) || 1;
    this.push.x += (dx / l) * power;
    this.push.z += (dz / l) * power;
    if (this.onGround) { this.vel.y = Math.max(this.vel.y, 2.5); this.onGround = false; }
  }

  /** Places the camera at the eyes, with bob, landing dip, shake and the death fall. */
  applyCamera(camera, shake, t) {
    const bobY = Math.sin(this.bobPhase * 2) * 0.045 * this.bobAmt;
    const bobX = Math.cos(this.bobPhase) * 0.03 * this.bobAmt;
    let y = this.pos.y + EYE + bobY - this.landDip;
    let roll = 0, pitch = this.pitch;
    if (this.dead) {
      const k = Math.min(1, this.deadT / 0.9);
      const e = k * k * (3 - 2 * k);
      y = this.pos.y + EYE * (1 - e) + 0.25 * e;
      roll = e * 1.2;
      pitch = this.pitch * (1 - e) + 0.3 * e;
    }
    const sx = shake ? rand(-1, 1) * shake * 0.08 : 0;
    const sy = shake ? rand(-1, 1) * shake * 0.08 : 0;
    const rgt = { x: Math.cos(this.yaw), z: -Math.sin(this.yaw) };
    camera.position.set(this.pos.x + rgt.x * (bobX + sx), y + sy, this.pos.z + rgt.z * (bobX + sx));
    camera.rotation.set(pitch + (shake ? rand(-1, 1) * shake * 0.01 : 0), this.yaw, roll, 'YXZ');
    camera.updateMatrixWorld();
  }
}
