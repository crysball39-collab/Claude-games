/* =============================================================================
   The ARMORY. Spend the coins you earn clearing waves to upgrade your guns
   from 1 star up to 3. On the left, your soldier stands on a pedestal holding
   whichever gun you have picked; drag across them to turn them around. On
   the right: the six guns with their stars, the picked gun's stats (with what
   the next star adds shown in green), and the UPGRADE button.
   ========================================================================== */
import * as THREE from 'three';
import { el, clamp, seeded, rand } from './util.js';
import { textCanvas, PixelLabel } from './pixelfont.js';
import { ICONS, spriteCanvas } from './pixelart.js';
import { SkinAtlas, atlasBox, tiledBox } from './voxel.js';
import { shade } from './textures.js';
import { WEAPONS, MAX_STARS, UPGRADE_COST, PERKS, STAT_ROWS, weaponAt, makeViewmodels } from './weapons.js';
import { accounts } from './accounts.js';
import { sound } from './audio.js';
import { uiScale } from './hud.js';
import { pixelButton } from './ui.js';

/* ------------------------------ the soldier --------------------------------- */

function px(ctx, r, x, y, c) {
  if (x < 0 || y < 0 || x >= r.w || y >= r.h) return;
  ctx.fillStyle = c; ctx.fillRect(r.x + x, r.y + y, 1, 1);
}
function box(ctx, r, x, y, w, h, c) {
  ctx.fillStyle = c;
  ctx.fillRect(r.x + Math.max(0, x), r.y + Math.max(0, y), Math.min(w, r.w - x), Math.min(h, r.h - y));
}
function noise(ctx, r, base, amt, rnd) {
  for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) px(ctx, r, i, j, shade(base, (rnd() - 0.5) * 2 * amt));
}
function camo(ctx, r, rnd) {
  noise(ctx, r, '#5b6b3a', 0.05, rnd);
  const cols = ['#3e4a26', '#7d7a48', '#4a3a26'];
  for (let k = 0; k < Math.max(2, (r.w * r.h) / 14); k++) {
    const x = (rnd() * r.w) | 0, y = (rnd() * r.h) | 0, c = cols[(rnd() * 3) | 0];
    box(ctx, r, x, y, 1 + ((rnd() * 2) | 0), 1 + ((rnd() * 2) | 0), c);
  }
}

let SOLDIER = null;

/** Paints the soldier's skin once: camo uniform, vest, gloves, boots, a friendly face. */
function soldierSkin() {
  if (SOLDIER) return SOLDIER;
  const rnd = seeded(301);
  const atlas = new SkinAtlas(128, 128);
  const SKIN = '#e0ac7e';
  const parts = {
    head: atlas.part(0.5, 0.5, 0.5, (ctx, r, f) => {
      noise(ctx, r, SKIN, 0.04, rnd);
      if (f === 'ny') { noise(ctx, r, shade(SKIN, -0.15), 0.03, rnd); return; }
      if (f === 'py') { noise(ctx, r, '#3a2a1c', 0.08, rnd); return; }
      box(ctx, r, 0, 0, r.w, 2, '#3a2a1c');
      if (f === 'pz') {
        box(ctx, r, 1, 3, 2, 2, '#f4f4f0'); box(ctx, r, 5, 3, 2, 2, '#f4f4f0');
        px(ctx, r, 2, 4, '#1c2a3a'); px(ctx, r, 5, 4, '#1c2a3a');
        box(ctx, r, 1, 2, 2, 1, '#5a3a22'); box(ctx, r, 5, 2, 2, 1, '#5a3a22');
        px(ctx, r, 3, 5, shade(SKIN, -0.18)); px(ctx, r, 4, 5, shade(SKIN, -0.18));
        box(ctx, r, 2, 6, 4, 1, '#9a5a48');
        px(ctx, r, 0, 5, '#3e4a26'); px(ctx, r, 7, 5, '#3e4a26'); px(ctx, r, 0, 4, '#3e4a26'); px(ctx, r, 7, 4, '#3e4a26');
      } else if (f === 'nz') {
        box(ctx, r, 0, 0, r.w, 4, '#3a2a1c');
      } else {
        box(ctx, r, 0, 0, r.w, 3, '#3a2a1c');
        px(ctx, r, f === 'px' ? 4 : 3, 4, shade(SKIN, -0.2));
      }
    }),
    torso: atlas.part(0.52, 0.7, 0.28, (ctx, r, f) => {
      camo(ctx, r, rnd);
      if (f === 'py') { noise(ctx, r, '#3b4428', 0.05, rnd); return; }
      if (f === 'pz' || f === 'nz') {
        box(ctx, r, 1, 1, r.w - 2, r.h - 3, '#3b4428');
        box(ctx, r, 1, 0, 2, 2, '#262b1a'); box(ctx, r, r.w - 3, 0, 2, 2, '#262b1a');
        if (f === 'pz') {
          for (const x of [1, 5]) { box(ctx, r, x, 6, 2, 3, '#2f3620'); box(ctx, r, x, 6, 2, 1, '#4a5532'); }
          box(ctx, r, 3, 2, 2, 2, '#2f3620');
          px(ctx, r, 2, 2, '#c9b458');
        }
      }
      box(ctx, r, 0, r.h - 2, r.w, 1, '#2a2418');
      if (f === 'pz') px(ctx, r, (r.w / 2) | 0, r.h - 2, '#c9b458');
    }),
    arm: atlas.part(0.24, 0.7, 0.24, (ctx, r, f) => {
      camo(ctx, r, rnd);
      if (f === 'ny') { noise(ctx, r, '#2b2d2a', 0.05, rnd); return; }
      if (f === 'py') return;
      box(ctx, r, 0, r.h - 5, r.w, 1, '#7d7a48');
      box(ctx, r, 0, r.h - 3, r.w, 3, '#2b2d2a');
    }),
    leg: atlas.part(0.25, 0.75, 0.25, (ctx, r, f) => {
      camo(ctx, r, rnd);
      if (f === 'ny') { noise(ctx, r, '#24201c', 0.05, rnd); return; }
      if (f === 'py') return;
      if (f === 'pz') box(ctx, r, 0, 5, r.w, 2, '#3b4428');
      box(ctx, r, 0, r.h - 3, r.w, 3, '#24201c');
      box(ctx, r, 0, r.h - 3, r.w, 1, '#3a332c');
    }),
  };
  const geo = {};
  for (const [k, p] of Object.entries(parts)) geo[k] = atlasBox(atlas, p);
  SOLDIER = { atlas, geo };
  return SOLDIER;
}

function limb(geo, mat, x, y, z, oy) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const m = new THREE.Mesh(geo, mat);
  m.position.y = oy;
  g.add(m);
  return g;
}

/** A blocky soldier standing on +z: root > body > arms, head (with helmet); legs on root. */
function buildSoldier(T) {
  const S = soldierSkin();
  const mat = new THREE.MeshLambertMaterial({ map: S.atlas.texture() });
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const legL = limb(S.geo.leg, mat, 0.13, 0.75, 0, -0.375);
  const legR = limb(S.geo.leg, mat, -0.13, 0.75, 0, -0.375);
  root.add(legL, legR);
  const torso = new THREE.Mesh(S.geo.torso, mat);
  torso.position.y = 1.1;
  body.add(torso);
  const armL = limb(S.geo.arm, mat, 0.38, 1.4, 0, -0.31);
  const armR = limb(S.geo.arm, mat, -0.38, 1.4, 0, -0.31);
  body.add(armL, armR);
  const head = limb(S.geo.head, mat, 0, 1.45, 0, 0.25);
  const helmetMat = new THREE.MeshLambertMaterial({ color: 0x5d6b34, map: T.noise });
  const strapMat = new THREE.MeshLambertMaterial({ color: 0x2a2418 });
  const dome = new THREE.Mesh(tiledBox(0.58, 0.2, 0.58, 0.1), helmetMat);
  dome.position.y = 0.5;
  const brim = new THREE.Mesh(tiledBox(0.64, 0.06, 0.64, 0.1), helmetMat);
  brim.position.y = 0.4;
  const band = new THREE.Mesh(tiledBox(0.59, 0.04, 0.59, 0.1), strapMat);
  band.position.y = 0.45;
  head.add(dome, brim, band);
  body.add(head);
  return { root, body, legL, legR, armL, armR, head, mat };
}

// where the right hand holds each gun (soldier space) and how big the gun is
const HOLD = {
  smg: { hand: [-0.13, 1.2, 0.3], scale: 1.25 },
  voxelgun: { hand: [-0.1, 1.26, 0.4], scale: 1.35, pistol: true },
  knife: { hand: [-0.18, 1.08, 0.34], scale: 1.35, knife: true },
  flamethrower: { hand: [-0.12, 1.14, 0.28], scale: 1.15 },
  sniper: { hand: [-0.12, 1.22, 0.24], scale: 1.05 },
  flaregun: { hand: [-0.1, 1.26, 0.4], scale: 1.35, pistol: true },
};

const DOWN = new THREE.Vector3(0, -1, 0);
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _size = new THREE.Vector2();

/** Points an arm (hanging along -y from its shoulder) at a target, stretching it a little to reach. */
function aimArm(arm, target) {
  _v.copy(target).sub(arm.position);
  const dist = _v.length();
  _v.normalize();
  arm.quaternion.setFromUnitVectors(DOWN, _v);
  arm.scale.set(1, clamp(dist / 0.64, 0.75, 1.25), 1);
}

/* ---------------------------------- armory ---------------------------------- */

export class Armory {
  constructor({ ui, textures }) {
    this.ui = ui;
    this.T = textures;
    this.S = uiScale();
    this.sel = 0;
    this.time = 0;
    this.spin = 0;
    this.pop = 0;
    this.hop = 0;
    this.built = false;
    this._buildScreen();
  }

  open() {
    if (!this.built) this._buildScene();
    this.refresh();
    this.setGun(this.sel, false);
    this.ui.show('armory');
  }

  /* ------------------------------- the 3D side ------------------------------ */

  _buildScene() {
    const T = this.T;
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1020);
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
    this.camera.position.set(0, 1.5, 4.9);
    this.camera.lookAt(0, 1.12, 0);
    scene.add(new THREE.HemisphereLight(0xa8b8e8, 0x2a2a20, 1.25));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.1);
    key.position.set(-2.5, 4, 3.5);
    scene.add(key);
    const rim = new THREE.PointLight(0xffb060, 16, 9, 1.4);
    rim.position.set(1.8, 2.8, -1.4);
    scene.add(rim);
    const lam = (map, extra = {}) => new THREE.MeshLambertMaterial({ map, ...extra });

    // the room: a grate floor, a block wall, a weapons rack, crates, a sign
    const floor = new THREE.Mesh(tiledBox(16, 0.2, 10, 1), lam(T.grate));
    floor.position.set(0, -0.1, -1);
    const wall = new THREE.Mesh(tiledBox(16, 7, 0.4, 2), lam(T.concrete));
    wall.position.set(0, 3.4, -3.2);
    scene.add(floor, wall);
    const crateMats = [lam(T.crateAmmo), lam(T.crateAmmo), lam(T.crateTop), lam(T.crateTop), lam(T.crateAmmo), lam(T.crateAmmo)];
    const crateMats2 = [lam(T.crateStar), lam(T.crateStar), lam(T.crateTop), lam(T.crateTop), lam(T.crateStar), lam(T.crateStar)];
    for (const [x, y, z, m] of [[-2.8, 0.5, -2.2, crateMats], [-2.8, 1.5, -2.2, crateMats2], [-1.8, 0.5, -2.4, crateMats2], [2.9, 0.5, -2.0, crateMats]]) {
      const c = new THREE.Mesh(tiledBox(1, 1, 1, 1), m);
      c.position.set(x, y, z);
      scene.add(c);
    }
    const rackMat = lam(T.wood);
    for (const y of [1.3, 2.3]) {
      const shelf = new THREE.Mesh(tiledBox(3.2, 0.12, 0.35, 0.5), rackMat);
      shelf.position.set(2.1, y, -2.85);
      scene.add(shelf);
    }
    const dark = new THREE.MeshLambertMaterial({ color: 0x23272e });
    for (let i = 0; i < 5; i++) {
      const gun = new THREE.Mesh(tiledBox(0.12, 0.85, 0.08, 0.1), dark);
      gun.position.set(1.0 + i * 0.55, 1.78, -2.88);
      gun.rotation.z = 0.12;
      scene.add(gun);
    }

    // the pedestal
    const ped = new THREE.Mesh(tiledBox(1.8, 0.3, 1.8, 0.6), [lam(T.hazard), lam(T.hazard), lam(T.metal), lam(T.metal), lam(T.hazard), lam(T.hazard)]);
    ped.position.y = 0.15;
    scene.add(ped);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({
      map: T.glow, color: 0xffd9a0, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.31;
    scene.add(glow);

    // the soldier and the six guns he can hold
    this.soldier = buildSoldier(T);
    this.soldier.root.position.y = 0.3;
    scene.add(this.soldier.root);
    this.guns = makeViewmodels(T, false);
    this.gunMats = {};
    for (const w of WEAPONS) {
      const m = this.guns[w.id];
      m.g.visible = false;
      if (m.flash) m.flash.visible = false;
      if (w.id === 'knife') m.parts.blade.rotation.set(0, 0, 0);
      this.soldier.body.add(m.g);
      const mats = new Set();
      m.g.traverse((o) => { if (o.isMesh && o.material.emissive) mats.add(o.material); });
      this.gunMats[w.id] = [...mats];
    }

    // gold confetti for upgrades
    this.sparks = [];
    const sg = new THREE.BoxGeometry(0.06, 0.06, 0.06);
    const sm = [new THREE.MeshBasicMaterial({ color: 0xffd23f }), new THREE.MeshBasicMaterial({ color: 0xfff4b0 }), new THREE.MeshBasicMaterial({ color: 0xe0a81a })];
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(sg, sm[i % 3]);
      m.visible = false;
      scene.add(m);
      this.sparks.push({ m, v: new THREE.Vector3(), life: 0 });
    }
    this.built = true;
  }

  /** Puts gun i in the soldier's hands and poses the arms to hold it. */
  setGun(i, animate = true) {
    if (!this.built) return;
    const w = WEAPONS[i];
    for (const x of WEAPONS) this.guns[x.id].g.visible = x.id === w.id;
    const m = this.guns[w.id];
    const hold = HOLD[w.id];
    const g = m.g;
    g.rotation.set(hold.knife ? -0.7 : 0, Math.PI, 0);
    g.scale.setScalar(hold.scale);
    g.updateMatrix();
    _q.setFromEuler(g.rotation);
    const hand = new THREE.Vector3(...hold.hand);
    const right = new THREE.Vector3(...m.hands.right).multiplyScalar(hold.scale).applyQuaternion(_q);
    g.position.copy(hand).sub(right);
    aimArm(this.soldier.armR, hand);
    if (m.hands.left) {
      const left = new THREE.Vector3(...m.hands.left).multiplyScalar(hold.scale).applyQuaternion(_q).add(g.position);
      aimArm(this.soldier.armL, left);
    } else if (hold.pistol) {
      aimArm(this.soldier.armL, hand.clone().add(new THREE.Vector3(0.08, -0.07, -0.02)));
    } else {
      // the free hand hangs at his side
      this.soldier.armL.quaternion.setFromUnitVectors(DOWN, _v.set(0.12, -1, 0.15).normalize());
      this.soldier.armL.scale.set(1, 1, 1);
    }
    if (animate) this.pop = 1;
  }

  celebrate() {
    if (!this.built) return;
    const m = this.guns[WEAPONS[this.sel].id];
    const at = new THREE.Vector3();
    m.g.getWorldPosition(at);
    for (const s of this.sparks) {
      s.m.position.copy(at).add(_v.set(rand(-0.2, 0.2), rand(-0.1, 0.2), rand(-0.2, 0.2)));
      s.v.set(rand(-2.2, 2.2), rand(2, 4.5), rand(-1.5, 2.2));
      s.life = rand(0.8, 1.4);
      s.m.visible = true;
    }
    this.hop = 1;
    this.flash = 1;
  }

  update(dt) {
    if (!this.built) return;
    this.time += dt;
    const t = this.time, s = this.soldier;
    // he turns gently from side to side; dragging adds to it
    s.root.rotation.y = 0.55 + this.spin + Math.sin(t * 0.45) * 0.28;
    s.body.position.y = Math.sin(t * 2.1) * 0.012;
    s.head.rotation.y = Math.sin(t * 0.7) * 0.18;
    s.head.rotation.x = Math.sin(t * 0.9) * 0.04;
    this.hop = Math.max(0, this.hop - dt * 1.8);
    s.root.position.y = 0.3 + Math.sin(this.hop * Math.PI) * 0.35;
    this.pop = Math.max(0, this.pop - dt * 4);
    const m = this.guns[WEAPONS[this.sel].id];
    const base = HOLD[WEAPONS[this.sel].id].scale;
    m.g.scale.setScalar(base * (1 + Math.sin(this.pop * Math.PI) * 0.18));
    if (m.parts.core) { m.parts.core.rotation.set(t * 1.3, t * 2.1, 0); }
    if (m.parts.bits) m.parts.bits.forEach((b, i) => { const a = t * 3 + (i * Math.PI * 2) / 3; b.position.set(Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0); });
    this.flash = Math.max(0, (this.flash || 0) - dt * 2.5);
    for (const mat of this.gunMats[WEAPONS[this.sel].id]) {
      mat.emissive.setRGB(1, 0.85, 0.3);
      mat.emissiveIntensity = this.flash * 0.9;
    }
    for (const sp of this.sparks) {
      if (!sp.m.visible) continue;
      sp.life -= dt;
      if (sp.life <= 0) { sp.m.visible = false; continue; }
      sp.v.y -= 7 * dt;
      sp.m.position.addScaledVector(sp.v, dt);
      sp.m.rotation.x += dt * 8; sp.m.rotation.y += dt * 6;
      sp.m.scale.setScalar(Math.min(1, sp.life * 2));
    }
  }

  render(renderer) {
    if (!this.built) return;
    renderer.getSize(_size);
    const W = _size.x, H = _size.y;
    // the soldier stands in the middle of the space the panel leaves free
    const panelW = this.panel.offsetWidth || W * 0.5;
    const free = Math.max(W * 0.3, W - panelW - 16);
    const cx = free / 2;
    this.camera.aspect = W / H;
    this.camera.setViewOffset(W, H, W / 2 - cx, 0, W, H);
    this.camera.updateProjectionMatrix();
    renderer.render(this.scene, this.camera);
  }

  /* --------------------------------- the panel ------------------------------ */

  _buildScreen() {
    const S = this.S, ui = this.ui;
    const scr = el('div', 'screen screen-armory', ui.root);
    ui.screens.armory = scr;

    // drag across the soldier to turn him
    const spinZone = el('div', 'arm-spin', scr);
    let drag = -1, lastX = 0;
    spinZone.addEventListener('pointerdown', (e) => { drag = e.pointerId; lastX = e.clientX; spinZone.setPointerCapture(e.pointerId); });
    spinZone.addEventListener('pointermove', (e) => { if (e.pointerId === drag) { this.spin += (e.clientX - lastX) * 0.012; lastX = e.clientX; } });
    const stop = (e) => { if (e.pointerId === drag) drag = -1; };
    spinZone.addEventListener('pointerup', stop);
    spinZone.addEventListener('pointercancel', stop);

    const back = pixelButton('BACK', { icon: 'back', variant: 'grey', scale: S, onClick: () => ui.emit('armory-back') });
    back.classList.add('arm-back');
    scr.appendChild(back);

    const panel = this.panel = el('div', 'arm-panel', scr);
    const top = el('div', 'arm-top', panel);
    top.appendChild(textCanvas('ARMORY', { scale: S + 1, color: '#ffd23f', shade: '#e09a1a' }));
    const coins = el('div', 'arm-coins', top);
    coins.appendChild(spriteCanvas(ICONS.coin, S));
    this.coinLabel = new PixelLabel('0', { scale: S, color: '#ffd23f' });
    coins.appendChild(this.coinLabel.canvas);

    const grid = el('div', 'arm-guns', panel);
    this.gunBtns = WEAPONS.map((w, i) => {
      const b = el('button', 'arm-gun', grid);
      b.setAttribute('aria-label', w.name);
      const icon = spriteCanvas(ICONS[w.id], S >= 3 ? 2 : 1);
      icon.classList.add('arm-gun-icon');
      if (S < 3) { icon.style.width = icon.width * 1.5 + 'px'; icon.style.height = icon.height * 1.5 + 'px'; }
      b.appendChild(icon);
      const row = el('div', 'arm-mini', b);
      const stars = [0, 1, 2].map(() => {
        const on = spriteCanvas(ICONS.star, 1), off = spriteCanvas(ICONS.starOff, 1);
        row.appendChild(on); row.appendChild(off);
        return { on, off };
      });
      b.addEventListener('click', (e) => { e.preventDefault(); sound.unlock(); this.select(i); });
      return { b, stars };
    });

    const head = el('div', 'arm-head', panel);
    this.nameLabel = new PixelLabel(' ', { scale: S, color: '#ffffff' });
    head.appendChild(this.nameLabel.canvas);
    const bigStars = el('div', 'arm-stars', head);
    this.bigStars = [0, 1, 2].map(() => {
      const on = spriteCanvas(ICONS.star, S), off = spriteCanvas(ICONS.starOff, S);
      bigStars.appendChild(on); bigStars.appendChild(off);
      return { on, off };
    });

    const stats = el('div', 'arm-stats', panel);
    const small = Math.max(2, S - 1);
    this.statRows = [0, 1, 2].map(() => {
      const row = el('div', 'arm-stat', stats);
      const label = new PixelLabel(' ', { scale: small, color: '#b8c0cc' });
      label.canvas.classList.add('arm-stat-label');
      row.appendChild(label.canvas);
      const bar = el('div', 'arm-bar', row);
      const fill = el('div', 'arm-fill', bar);
      const gain = el('div', 'arm-gain', bar);
      const value = new PixelLabel(' ', { scale: small, color: '#ffffff' });
      value.canvas.classList.add('arm-stat-value');
      row.appendChild(value.canvas);
      return { label, fill, gain, value };
    });

    // what the next star gives: a star, then the perk
    const perkRow = el('div', 'arm-perk-row', panel);
    this.perkStar = spriteCanvas(ICONS.star, 2);
    perkRow.appendChild(this.perkStar);
    this.perkLabel = new PixelLabel(' ', { scale: small, color: '#9fe870' });
    this.perkLabel.canvas.classList.add('arm-perk');
    perkRow.appendChild(this.perkLabel.canvas);

    this.upBtn = el('button', 'pbtn pbtn-green arm-up', panel);
    this.upBtn.addEventListener('click', (e) => { e.preventDefault(); sound.unlock(); this.upgrade(); });
    this.msg = new PixelLabel(' ', { scale: small, color: '#dfe6ee' });
    this.msg.canvas.classList.add('arm-msg');
    panel.appendChild(this.msg.canvas);
  }

  select(i) {
    if (i === this.sel) return;
    this.sel = i;
    sound.ui('click');
    sound.swap();
    this.msg.set(' ');
    this.setGun(i);
    this.refresh();
  }

  upgrade() {
    const w = WEAPONS[this.sel];
    const now = accounts.stars()[w.id] || 1;
    if (now >= MAX_STARS) { sound.ui('bad'); this.msg.set('ALREADY FULLY UPGRADED', '#ffd23f'); return; }
    const res = accounts.upgrade(w.id, UPGRADE_COST[now + 1], MAX_STARS);
    if (!res.ok) {
      sound.ui('bad');
      this.msg.set(res.error, '#ff6050');
      this.upBtn.classList.remove('shake');
      void this.upBtn.offsetWidth;
      this.upBtn.classList.add('shake');
      return;
    }
    sound.fanfare();
    this.msg.set(w.name + ' IS NOW ' + res.stars + ' STARS!', '#7dff6a');
    this.celebrate();
    this.refresh();
    this.ui.setUser(accounts.current());
  }

  refresh() {
    const S = this.S;
    const coins = accounts.coins(), stars = accounts.stars();
    this.coinLabel.set(String(coins));
    WEAPONS.forEach((w, i) => {
      const n = stars[w.id] || 1;
      const b = this.gunBtns[i];
      b.b.classList.toggle('on', i === this.sel);
      b.stars.forEach((s, k) => { s.on.style.display = k < n ? '' : 'none'; s.off.style.display = k < n ? 'none' : ''; });
    });
    const w = WEAPONS[this.sel];
    const n = stars[w.id] || 1;
    this.nameLabel.set(w.name + ' - ' + w.slot);
    this.bigStars.forEach((s, k) => { s.on.style.display = k < n ? '' : 'none'; s.off.style.display = k < n ? 'none' : ''; });
    const cur = weaponAt(w, n), next = weaponAt(w, Math.min(MAX_STARS, n + 1)), top = weaponAt(w, MAX_STARS);
    STAT_ROWS[w.id].forEach(([label, get], k) => {
      const r = this.statRows[k];
      const a = get(cur), b = get(next), m = get(top);
      r.label.set(label);
      r.fill.style.width = (100 * a / m).toFixed(1) + '%';
      r.gain.style.left = (100 * a / m).toFixed(1) + '%';
      r.gain.style.width = (100 * (b - a) / m).toFixed(1) + '%';
      r.value.set(formatStat(label, a));
    });
    if (n < MAX_STARS) {
      const cost = UPGRADE_COST[n + 1];
      this.perkLabel.set(PERKS[w.id][n + 1]);
      this.perkStar.style.display = '';
      this.upBtn.innerHTML = '';
      this.upBtn.appendChild(textCanvas('UPGRADE', { scale: S, color: '#ffffff' }));
      this.upBtn.appendChild(spriteCanvas(ICONS.coin, S));
      this.upBtn.appendChild(textCanvas(String(cost), { scale: S, color: '#ffffff' }));
      this.upBtn.classList.toggle('poor', coins < cost);
      this.upBtn.classList.remove('maxed');
    } else {
      this.perkLabel.set('FULLY UPGRADED!');
      this.perkStar.style.display = 'none';
      this.upBtn.innerHTML = '';
      this.upBtn.appendChild(textCanvas('MAXED', { scale: S, color: '#ffffff' }));
      this.upBtn.classList.remove('poor');
      this.upBtn.classList.add('maxed');
    }
  }
}

function formatStat(label, v) {
  if (label === 'FIRE RATE' || label === 'SPEED') return v.toFixed(1) + '/S';
  if (label === 'REACH' || label === 'RANGE' || label === 'BLAST') return v.toFixed(1) + 'M';
  return String(Math.round(v));
}
