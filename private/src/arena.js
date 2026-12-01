/* =============================================================================
   ARENA mode: survive waves of zombies on the Military map. Each early wave
   brings in new types, so by wave 5 you have met all eight; after that the
   waves get bigger, tougher and faster, with a Double Head Tank every fifth.
   Kills can drop ammo boxes and health packs. Clearing a wave pays coins and
   gives back some health and armor.
   ========================================================================== */
import * as THREE from 'three';
import { rand, pick, chance } from './util.js';
import { accounts, LEVEL_COINS } from './accounts.js';
import { canvasTexture } from './textures.js';
import { quality } from './settings.js';
import { TYPES } from './zombies.js';
import { GUNS, LEVEL_GUNS } from './weapons.js';

function waveList(n) {
  const L = [];
  const add = (t, c) => { for (let i = 0; i < c; i++) L.push(t); };
  if (n === 1) { add('normal', 6); add('crawler', 2); }
  else if (n === 2) { add('normal', 6); add('crawler', 2); add('headless', 3); add('headlessCrawler', 2); }
  else if (n === 3) { add('normal', 6); add('headless', 3); add('spider', 3); add('pigeon', 3); add('crawler', 2); }
  else if (n === 4) { add('normal', 7); add('slug', 2); add('spider', 3); add('pigeon', 3); add('headlessCrawler', 3); add('headless', 3); }
  else {
    const total = 12 + n * 3;
    const w = {
      normal: 30, headless: 14, crawler: 10, headlessCrawler: 10,
      spider: 10 + n, pigeon: 8 + n * 0.6, slug: 5 + n * 0.6,
    };
    const sum = Object.values(w).reduce((a, b) => a + b, 0);
    for (let i = 0; i < total; i++) {
      let r = Math.random() * sum;
      for (const [k, v] of Object.entries(w)) { r -= v; if (r <= 0) { L.push(k); break; } }
    }
  }
  for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; }
  // the big one shows up partway through
  const tanks = n >= 5 ? (n % 5 === 0 ? Math.floor(n / 5) : (n > 6 && chance(0.35) ? 1 : 0)) : 0;
  for (let i = 0; i < tanks; i++) L.splice(Math.floor(L.length * (0.35 + 0.2 * i)), 0, 'tank');
  return L;
}

export class Arena {
  constructor({ scene, zombies, player, weapons, hud, sound, map, effects }) {
    Object.assign(this, { scene, zombies, player, weapons, hud, sound, map, effects });
    zombies.onKill = (z, info) => this._onKill(z, info);
    this.pickups = [];
    this.best = accounts.best();
    this._makePickupAssets();
    this.running = false;
  }

  _makePickupAssets() {
    const ammoTex = canvasTexture(16, 16, (ctx) => {
      ctx.fillStyle = '#4f5a2d'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#3a4220'; ctx.fillRect(0, 0, 16, 2); ctx.fillRect(0, 14, 16, 2);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(0, 7, 16, 2);
      for (const x of [4, 7, 10]) { ctx.fillStyle = '#c98b2a'; ctx.fillRect(x, 3, 2, 3); ctx.fillStyle = '#e3e7ee'; ctx.fillRect(x, 2, 2, 1); }
    }, { repeat: false, mip: false });
    const medTex = canvasTexture(16, 16, (ctx) => {
      ctx.fillStyle = '#eef0ea'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#c9ccc4'; ctx.fillRect(0, 14, 16, 2);
      ctx.fillStyle = '#2fae4a'; ctx.fillRect(6, 3, 4, 10); ctx.fillRect(3, 6, 10, 4);
    }, { repeat: false, mip: false });
    this.pickGeo = new THREE.BoxGeometry(0.5, 0.36, 0.36);
    this.pickMat = {
      ammo: new THREE.MeshBasicMaterial({ map: ammoTex }),
      health: new THREE.MeshBasicMaterial({ map: medTex }),
    };
    this.glowMat = {
      ammo: new THREE.SpriteMaterial({ map: this.map.textures.glow, color: 0xffd23f, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
      health: new THREE.SpriteMaterial({ map: this.map.textures.glow, color: 0x60ff80, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
    };
  }

  start() {
    this.clearPickups();
    this.wave = 0;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.coinsEarned = 0;
    this.levelsGained = 0;
    const L = accounts.level();
    this.hud.xp(L.level, L.xp, L.need);
    this.queue = [];
    this.spawnT = 0;
    this.breakT = 2.5;
    this.waveTotal = 0;
    this.running = true;
    this.hud.wave(1);
    this.hud.score(0);
    this.hud.left(0);
    this.hud.clearPopups();
    this.hud.banner('ARENA', 'MILITARY BASE - SURVIVE', 2.4);
  }

  stop() { this.running = false; }

  _nextWave() {
    this.wave++;
    this.queue = waveList(this.wave);
    this.waveTotal = this.queue.length;
    this.spawnT = 0.5;
    this.hud.wave(this.wave);
    const fresh = {
      1: 'ZOMBIES AND CRAWLERS', 2: 'HEADLESS INCOMING', 3: 'SPIDERS AND BLACK PIGEONS', 4: 'SLIME SLUGS!',
    }[this.wave];
    const sub = this.queue.includes('tank') ? 'DOUBLE HEAD TANK INCOMING!' : (fresh || 'GET READY');
    this.hud.banner('WAVE ' + this.wave, sub, 2.8);
    this.sound.siren();
  }

  get remaining() { return this.queue.length + this.zombies.alive; }

  update(dt) {
    if (!this.running) return;
    if (this.breakT > 0) {
      this.breakT -= dt;
      if (this.breakT <= 0) this._nextWave();
    } else {
      this.spawnT -= dt;
      const cap = quality().maxZombies;
      if (this.queue.length && this.spawnT <= 0 && this.zombies.alive < cap) {
        this._spawn(this.queue.shift());
        this.spawnT = Math.max(0.45, 1.5 - this.wave * 0.08) * rand(0.7, 1.3);
      }
      if (!this.queue.length && this.zombies.alive === 0) {
        const bonus = 100 * this.wave;
        this.score += bonus;
        this.hud.score(this.score);
        this._xp(bonus);
        // every round you clear pays out coins for the Armory
        const coins = 20 + 5 * this.wave;
        this.coinsEarned += coins;
        accounts.addCoins(coins);
        this.hud.banner('WAVE CLEARED!', '+' + coins + ' COINS  +20 HEALTH  +25 ARMOR', 2.6, '#7dff6a', '#3fbf3a');
        this.sound.fanfare();
        this.player.heal(20);
        this.player.addArmor(25);
        this.weapons.giveAmmo();
        this.breakT = 6;
      }
    }
    this.hud.left(this.remaining);
    this._updatePickups(dt);
  }

  _spawn(type) {
    const n = this.wave;
    const mods = { hpMul: 1 + 0.07 * (n - 1), speedMul: 1 + Math.min(0.25, 0.02 * (n - 1)) };
    if (type === 'pigeon') {
      const a = rand(0, Math.PI * 2);
      this.zombies.spawn(type, Math.cos(a) * 40, Math.sin(a) * 40, mods);
      return;
    }
    const p = this.player.pos;
    const far = this.map.spawnCells.filter((c) => Math.hypot(c.x - p.x, c.z - p.z) > 13);
    const c = pick(far.length ? far : this.map.spawnCells);
    const z = this.zombies.spawn(type, c.x + rand(-0.3, 0.3), c.z + rand(-0.3, 0.3), mods);
    if (type === 'tank') this.hud.toast('THE DOUBLE HEAD TANK HAS RISEN', 2.4);
    return z;
  }

  /** Everything that scores points also earns XP; each level gained pays coins, and some unlock guns to buy. */
  _xp(n) {
    const r = accounts.addXp(n);
    this.hud.xp(r.level, r.xp, r.need);
    if (r.ups > 0) {
      this.levelsGained += r.ups;
      this.coinsEarned += r.ups * LEVEL_COINS;
      const from = r.level - r.ups;
      const unlocked = LEVEL_GUNS.filter((id) => GUNS[id].unlockLevel > from && GUNS[id].unlockLevel <= r.level).map((id) => GUNS[id]);
      this.hud.levelUp(r.level, r.ups * LEVEL_COINS, unlocked);
      this.sound.fanfare();
    }
  }

  _onKill(z, info) {
    if (this.ambientOnly) return;
    if (!this.running) return;
    this.kills++;
    let pts = z.def.points;
    if (info.head) { pts = Math.round(pts * 1.5); this.headshots++; }
    this.score += pts;
    this.hud.score(this.score);
    this._xp(pts);
    if (z.type === 'tank') {
      this._drop('ammo', z.x + 0.6, z.z);
      this._drop('health', z.x - 0.6, z.z);
      this.hud.toast('DOUBLE HEAD TANK DOWN! +' + pts, 2.2);
    } else {
      const r = Math.random();
      if (r < 0.2) this._drop('ammo', z.x, z.z);
      else if (r < 0.29) this._drop('health', z.x, z.z);
    }
  }

  /* -------------------------------- pickups -------------------------------- */

  _drop(kind, x, z) {
    for (const c of this.map.colliders) {
      if (x > c.minX - 0.3 && x < c.maxX + 0.3 && z > c.minZ - 0.3 && z < c.maxZ + 0.3) return;
    }
    const lim = this.map.bounds - 0.6;
    x = Math.max(-lim, Math.min(lim, x)); z = Math.max(-lim, Math.min(lim, z));
    const mesh = new THREE.Mesh(this.pickGeo, this.pickMat[kind]);
    mesh.position.set(x, 0.45, z);
    const glow = new THREE.Sprite(this.glowMat[kind]);
    glow.scale.set(1.4, 1.4, 1);
    glow.position.set(x, 0.4, z);
    this.scene.add(mesh, glow);
    this.pickups.push({ kind, mesh, glow, x, z, life: 25, t: rand(0, 6) });
  }

  _updatePickups(dt) {
    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      k.life -= dt; k.t += dt;
      k.mesh.position.y = 0.45 + Math.sin(k.t * 3) * 0.08;
      k.mesh.rotation.y += dt * 1.8;
      const blink = k.life < 5 && Math.sin(k.life * 18) < 0;
      k.mesh.visible = !blink;
      k.glow.visible = !blink;
      let take = false;
      if (!p.dead && Math.hypot(p.pos.x - k.x, p.pos.z - k.z) < 1.3 && p.pos.y < 1.6) {
        if (k.kind === 'health') {
          if (p.health < p.maxHealth) { const got = p.heal(30); this.hud.toast('+' + Math.round(got) + ' HEALTH'); take = true; }
        } else {
          this.weapons.giveAmmo();
          this.hud.toast('AMMO +');
          take = true;
        }
        if (take) {
          this.sound.pickup(k.kind);
          this.effects.burst({ x: k.x, y: 0.5, z: k.z }, { count: 14, colors: k.kind === 'health' ? [0x60ff80, 0xffffff] : [0xffd23f, 0xffffff], additive: true, speed: 2.5, up: 0.8, gravity: 2, size: 0.07, life: 0.5 });
        }
      }
      if (take || k.life <= 0) {
        this.scene.remove(k.mesh, k.glow);
        this.pickups.splice(i, 1);
      }
    }
  }

  clearPickups() {
    for (const k of this.pickups) this.scene.remove(k.mesh, k.glow);
    this.pickups.length = 0;
  }

  /** Saves this run to the player's account. Returns true if it beat their best score. */
  finish() {
    this.running = false;
    const beat = accounts.record({ score: this.score, wave: this.wave, kills: this.kills });
    this.best = accounts.best();
    return beat;
  }
}

export { TYPES };
