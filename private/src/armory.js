/* =============================================================================
   The ARMORY, in three tabs:
     AVAILABLE GUNS  every gun you own, with its slot type, rarity and stars.
                     EQUIP puts it in its loadout slot; UPGRADE spends coins
                     on the next star (1 star up to 3).
     GUN SHOP        guns you can buy with coins. Some only unlock for buying
                     at a level, and show a lock until you reach it.
     GADGETS         the grenade (Throwable slot) and the medkit (Tool slot),
                     upgraded with stars just like the guns.
   Every card has a stripe in its rarity's colour. On the left, your soldier
   stands on a pedestal holding whichever gun or gadget you have picked; drag
   across him to turn him around.
   ========================================================================== */
import * as THREE from 'three';
import { el, clamp, seeded, rand } from './util.js';
import { textCanvas, PixelLabel } from './pixelfont.js';
import { ICONS, spriteCanvas } from './pixelart.js';
import { SkinAtlas, atlasBox, tiledBox } from './voxel.js';
import { shade } from './textures.js';
import {
  GUNS, GUN_IDS, SHOP, SLOT_COLORS, RARITY_COLORS, MAX_STARS, UPGRADE_COST, PERKS, STAT_ROWS, weaponAt, makeViewmodels, tierOf, iconKey,
} from './weapons.js';
import { GADGETS, GADGET_IDS, GADGET_SLOT_COLORS, GADGET_STATS, GADGET_PERKS, gadgetAt, makeGadgetModels } from './gadgets.js';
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
  shotgun: { hand: [-0.13, 1.2, 0.26], scale: 1.05 },
  assault: { hand: [-0.12, 1.18, 0.32], scale: 1.18 },
  voxelgun: { hand: [-0.1, 1.26, 0.4], scale: 1.35, pistol: true },
  knife: { hand: [-0.18, 1.08, 0.34], scale: 1.35, knife: true },
  shovel: { hand: [-0.22, 0.98, 0.32], scale: 1.15, rot: [1.97, -0.82, 0] },
  pickaxe: { hand: [-0.22, 1.0, 0.32], scale: 1.3, rot: [1.97, -0.82, 0] },
  combat: { hand: [-0.12, 1.18, 0.32], scale: 1.15 },
  ak: { hand: [-0.12, 1.18, 0.32], scale: 1.15 },
  swat: { hand: [-0.12, 1.16, 0.22], scale: 1.15 },
  revolver: { hand: [-0.1, 1.26, 0.4], scale: 1.4, pistol: true },
  fastdeath: { hand: [-0.1, 1.26, 0.4], scale: 1.4, pistol: true },
  bow: { hand: [-0.14, 1.2, 0.38], scale: 1.3, rot: [0, Math.PI, 0.3] },
  hydra: { hand: [-0.12, 1.12, 0.26], scale: 1.1 },
  grenade: { hand: [-0.13, 1.24, 0.38], scale: 1.7, pistol: true },
  medkit: { hand: [-0.2, 1.12, 0.36], scale: 1.25 },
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
    this.selId = 'smg';
    this.tab = 'owned';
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
    this.setGun(this.selId, false);
    this.ui.show('armory');
    this._scrollToSel();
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

    // the soldier and every gun he can hold
    this.soldier = buildSoldier(T);
    this.soldier.root.position.y = 0.3;
    scene.add(this.soldier.root);
    this.guns = makeViewmodels(T, false);
    for (const [id, m] of Object.entries(makeGadgetModels())) {
      // its own materials, so the upgrade glow never touches the grenades in the game
      m.g.traverse((o) => { if (o.isMesh) o.material = o.material.clone(); });
      this.guns[id] = m;
    }
    this.gunMats = {};
    for (const id of Object.keys(this.guns)) {
      const m = this.guns[id];
      m.g.visible = false;
      if (m.flash) m.flash.visible = false;
      if (id === 'knife') m.parts.blade.rotation.set(0, 0, 0);
      if (m.flatHands) { m.parts.blade.rotation.set(0, 0, 0); m.hands = m.flatHands; }
      this.soldier.body.add(m.g);
      this.gunMats[id] = glowMats(m);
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

  /** The Pickaxe and Fast Death in the soldier's hands show the material their stars give them. */
  _tier(id) {
    const m = this.built && this.guns[id];
    if (!m || !m.setTier) return;
    m.setTier(tierOf(accounts.owned().has(id) ? (accounts.stars()[id] || 1) : 1));
    this.gunMats[id] = glowMats(m);
  }

  /** Puts a gun in the soldier's hands and poses his arms to hold it. */
  setGun(id, animate = true) {
    if (!this.built) return;
    for (const x of Object.keys(this.guns)) this.guns[x].g.visible = x === id;
    this._tier(id);
    const m = this.guns[id];
    const hold = HOLD[id];
    const g = m.g;
    if (hold.rot) g.rotation.set(...hold.rot);
    else g.rotation.set(hold.knife ? -0.7 : 0, Math.PI, 0);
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
    const m = this.guns[this.selId];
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
    const m = this.guns[this.selId];
    const base = HOLD[this.selId].scale;
    m.g.scale.setScalar(base * (1 + Math.sin(this.pop * Math.PI) * 0.18));
    if (m.parts.core) { m.parts.core.rotation.set(t * 1.3, t * 2.1, 0); }
    if (m.parts.bits) m.parts.bits.forEach((b, i) => { const a = t * 3 + (i * Math.PI * 2) / 3; b.position.set(Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0); });
    this.flash = Math.max(0, (this.flash || 0) - dt * 2.5);
    for (const mat of this.gunMats[this.selId]) {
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

    const small = Math.max(2, S - 1);
    const tabs = el('div', 'arm-tabs', panel);
    const tab = (label, short, id) => {
      const b = el('button', 'pbtn pbtn-small arm-tab', tabs);
      b.type = 'button';
      b.dataset.tab = id;
      b.setAttribute('aria-label', label);
      const long = textCanvas(label, { scale: small, color: '#ffffff' });
      b.appendChild(long);
      if (short !== label) {
        // narrow screens show the short name instead
        long.classList.add('tab-long');
        const sh = textCanvas(short, { scale: small, color: '#ffffff' });
        sh.classList.add('tab-short');
        b.appendChild(sh);
      }
      b.addEventListener('click', (e) => { e.preventDefault(); sound.unlock(); this.setTab(id); });
      return b;
    };
    this.tabs = {
      owned: tab('AVAILABLE GUNS', 'GUNS', 'owned'),
      shop: tab('GUN SHOP', 'SHOP', 'shop'),
      gadgets: tab('GADGETS', 'GADGETS', 'gadgets'),
    };
    // on short phone screens the title row is hidden; the coins sit next to BACK instead
    const floatCoins = el('div', 'arm-coins arm-coins-float', scr);
    floatCoins.appendChild(spriteCanvas(ICONS.coin, 2));
    this.coinLabel2 = new PixelLabel('0', { scale: 2, color: '#ffd23f' });
    floatCoins.appendChild(this.coinLabel2.canvas);

    this.grid = el('div', 'arm-guns', panel);

    const head = el('div', 'arm-head', panel);
    const name = el('div', 'arm-name', head);
    this.nameLabel = new PixelLabel(' ', { scale: S, color: '#ffffff' });
    name.appendChild(this.nameLabel.canvas);
    const tagS = S >= 3 ? 2 : 1;
    const tags = el('div', 'arm-tags', name);
    this.slotLabel = new PixelLabel(' ', { scale: tagS, color: '#f08a24' });
    this.slotLabel.canvas.classList.add('arm-slot');
    tags.appendChild(this.slotLabel.canvas);
    this.rarityLabel = new PixelLabel(' ', { scale: tagS, color: '#c7d0da' });
    this.rarityLabel.canvas.classList.add('arm-rarity');
    tags.appendChild(this.rarityLabel.canvas);
    const bigStars = this.bigStarsEl = el('div', 'arm-stars', head);
    this.bigStars = [0, 1, 2].map(() => {
      const on = spriteCanvas(ICONS.star, S), off = spriteCanvas(ICONS.starOff, S);
      bigStars.appendChild(on); bigStars.appendChild(off);
      return { on, off };
    });

    const stats = el('div', 'arm-stats', panel);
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
      return { row, label, bar, fill, gain, value };
    });

    const perkRow = el('div', 'arm-perk-row', panel);
    this.perkStar = spriteCanvas(ICONS.star, 2);
    perkRow.appendChild(this.perkStar);
    this.perkLabel = new PixelLabel(' ', { scale: small, color: '#9fe870' });
    this.perkLabel.canvas.classList.add('arm-perk');
    perkRow.appendChild(this.perkLabel.canvas);

    const buttons = el('div', 'arm-buttons', panel);
    this.equipBtn = el('button', 'pbtn pbtn-steel arm-equip', buttons);
    this.equipBtn.addEventListener('click', (e) => { e.preventDefault(); sound.unlock(); this.equip(); });
    this.upBtn = el('button', 'pbtn pbtn-green arm-up', buttons);
    this.upBtn.addEventListener('click', (e) => {
      e.preventDefault();
      sound.unlock();
      if (this.tab === 'shop') this.buy(); else this.upgrade();
    });
  }

  /** Scrolls the cards (a swipeable row, or a grid with a lot of guns) just enough to show the picked one. */
  _scrollToSel() {
    const g = this.grid, card = g.querySelector('.arm-gun.on');
    if (!card) return;
    if (g.scrollWidth > g.clientWidth) {
      const x = card.offsetLeft - g.offsetLeft;
      if (x < g.scrollLeft) g.scrollLeft = x;
      else if (x + card.offsetWidth > g.scrollLeft + g.clientWidth) g.scrollLeft = x + card.offsetWidth - g.clientWidth;
    }
    if (g.scrollHeight > g.clientHeight) {
      const y = card.offsetTop - g.offsetTop;
      if (y < g.scrollTop) g.scrollTop = y;
      else if (y + card.offsetHeight > g.scrollTop + g.clientHeight) g.scrollTop = y + card.offsetHeight - g.clientHeight;
    }
  }

  /** The picked item's name in its rarity colour; long names a size smaller on big screens. */
  _setName(text, color) {
    const sc = text.length > 9 ? Math.max(2, this.S - 1) : this.S;
    if (this.nameLabel.opts.scale !== sc) { this.nameLabel.opts = { ...this.nameLabel.opts, scale: sc }; this.nameLabel.text = null; }
    this.nameLabel.set(text, color);
  }

  /** Shows a message in the perk line for a moment, then puts the perk back. */
  _say(text, color = '#dfe6ee') {
    clearTimeout(this._sayTimer);
    this._saying = !!text;
    if (!text) return;
    this.perkStar.style.display = 'none';
    this.perkLabel.set(text, color);
    this._sayTimer = setTimeout(() => { this._saying = false; this.refresh(); }, 2600);
  }

  /** What the current tab lists: the guns you own, the shop, or the gadgets. */
  _list() {
    if (this.tab === 'gadgets') return GADGET_IDS.slice();
    if (this.tab === 'shop') return SHOP.map((item) => item.id);
    const owned = accounts.owned();
    return GUN_IDS.filter((id) => owned.has(id));
  }

  setTab(tab) {
    if (tab === this.tab) return;
    this.tab = tab;
    sound.ui('click');
    this._say(null);
    const list = this._list();
    if (!list.includes(this.selId)) { this.selId = list[0]; this.setGun(this.selId); }
    this.refresh();
  }

  select(id) {
    if (id === this.selId) return;
    this.selId = id;
    sound.ui('click');
    sound.swap();
    this._say(null);
    this.setGun(id);
    this.refresh();
  }

  _fail(text, btn = this.upBtn) {
    sound.ui('bad');
    this._say(text, '#ff6050');
    btn.classList.remove('shake');
    void btn.offsetWidth;
    btn.classList.add('shake');
  }

  equip() {
    if (this.tab === 'gadgets') {
      const d = GADGETS[this.selId];
      if (accounts.gadgets()[d.slot] === d.id) { this._say(d.name + ' IS ALREADY EQUIPPED', '#ffd23f'); return; }
      const res = accounts.equipGadget(d.id);
      if (!res.ok) { this._fail(res.error, this.equipBtn); return; }
      sound.ui('ok');
      this._say(d.name + ' IS YOUR ' + d.slot + ' NOW', '#7dff6a');
      this.hop = 1;
      this.refresh();
      return;
    }
    const g = GUNS[this.selId];
    if (this.tab !== 'owned') return;
    if (accounts.loadout()[g.slot] === g.id) { this._say(g.name + ' IS ALREADY EQUIPPED', '#ffd23f'); return; }
    const res = accounts.equip(g.id);
    if (!res.ok) { this._fail(res.error, this.equipBtn); return; }
    sound.ui('ok');
    this._say(g.name + ' IS YOUR ' + g.slot + ' NOW', '#7dff6a');
    this.hop = 1;
    this.refresh();
  }

  buy() {
    const id = this.selId, g = GUNS[id];
    const item = SHOP.find((x) => x.id === id);
    if (!item) return;
    const res = accounts.buy(id, item.price);
    if (!res.ok) { this._fail(res.error); return; }
    sound.fanfare();
    this.celebrate();
    this._say(g.name + ' BOUGHT AND EQUIPPED!', '#7dff6a');
    this.tab = 'owned';
    this.refresh();
    this.ui.setUser(accounts.current());
  }

  upgrade() {
    if (this.tab === 'shop') return;
    const g = this.tab === 'gadgets' ? GADGETS[this.selId] : GUNS[this.selId];
    const now = accounts.stars()[g.id] || 1;
    if (now >= MAX_STARS) { sound.ui('bad'); this._say('ALREADY FULLY UPGRADED', '#ffd23f'); return; }
    const res = accounts.upgrade(g.id, UPGRADE_COST[now + 1], MAX_STARS);
    if (!res.ok) { this._fail(res.error); return; }
    sound.fanfare();
    this._say(g.name + ' IS NOW ' + res.stars + ' STARS!', '#7dff6a');
    this.celebrate();
    this.refresh();
    this.ui.setUser(accounts.current());
  }

  refresh() {
    const S = this.S;
    const coins = accounts.coins(), stars = accounts.stars(), owned = accounts.owned(), loadout = accounts.loadout();
    const gload = accounts.gadgets(), level = accounts.level().level;
    this.coinLabel.set(String(coins));
    this.coinLabel2.set(String(coins));
    for (const [id, b] of Object.entries(this.tabs)) {
      b.classList.toggle('pbtn-orange', id === this.tab);
      b.classList.toggle('pbtn-steel', id !== this.tab);
    }
    const shop = this.tab === 'shop', gad = this.tab === 'gadgets';
    // a shop gun you have not reached the level for yet
    const lockedInShop = (id) => shop && !owned.has(id) && (GUNS[id].unlockLevel || 0) > level;

    // the cards: each with a stripe in its rarity's colour
    const list = this._list();
    if (!list.includes(this.selId)) { this.selId = list[0]; this.setGun(this.selId, false); }
    // on short phones the cards are one row you swipe: keep where it was swiped (or scrolled) to
    const scrolled = this.grid.scrollLeft, scrolledY = this.grid.scrollTop;
    this.grid.innerHTML = '';
    const tagScale = S >= 3 ? 2 : 1;
    for (const id of list) {
      const g = gad ? GADGETS[id] : GUNS[id];
      const locked = lockedInShop(id);
      const b = el('button', 'arm-gun', this.grid);
      b.type = 'button';
      b.dataset.gun = id;
      b.dataset.rarity = g.rarity;
      b.style.setProperty('--rar', RARITY_COLORS[g.rarity]);
      b.setAttribute('aria-label', g.name + ', ' + g.rarity.toLowerCase() + (locked ? ', locked' : ''));
      b.classList.toggle('on', id === this.selId);
      b.classList.toggle('locked', locked);
      b.classList.toggle('equipped', gad ? gload[g.slot] === id : !shop && loadout[g.slot] === id);
      const icon = spriteCanvas(ICONS[iconKey(id, owned.has(id) ? (stars[id] || 1) : 1)], S >= 3 ? 2 : 1);
      icon.classList.add('arm-gun-icon');
      // every icon fits the same box, so the cards line up
      const fit = Math.min(S >= 3 ? 1 : 1.5, (S >= 3 ? 34 : 26) / icon.height, (S >= 3 ? 84 : 64) / icon.width);
      icon.style.width = icon.width * fit + 'px';
      icon.style.height = icon.height * fit + 'px';
      b.appendChild(icon);
      const tag = textCanvas(g.slot, { scale: tagScale, color: (gad ? GADGET_SLOT_COLORS : SLOT_COLORS)[g.slot], shadow: null });
      tag.classList.add('arm-tag');
      b.appendChild(tag);
      const row = el('div', 'arm-mini', b);
      if (shop) {
        const item = SHOP.find((x) => x.id === id);
        if (owned.has(id)) row.appendChild(textCanvas('OWNED', { scale: tagScale, color: '#7dff6a', shadow: null }));
        else if (locked) {
          row.appendChild(textCanvas('LV ' + g.unlockLevel, { scale: tagScale, color: '#ffd23f', shadow: null }));
          const lock = spriteCanvas(ICONS.lock, 1);
          lock.classList.add('arm-lock');
          b.appendChild(lock);
        } else {
          row.appendChild(spriteCanvas(ICONS.coin, 1));
          row.appendChild(textCanvas(String(item.price), { scale: tagScale, color: '#ffd23f', shadow: null }));
        }
      } else {
        const n = stars[id] || 1;
        for (let k = 0; k < MAX_STARS; k++) row.appendChild(spriteCanvas(k < n ? ICONS.star : ICONS.starOff, 1));
      }
      b.addEventListener('click', (e) => { e.preventDefault(); sound.unlock(); this.select(id); });
    }
    this.grid.scrollLeft = scrolled;
    this.grid.scrollTop = scrolledY;
    this._scrollToSel();
    this._tier(this.selId);

    // smaller button text when the window is not very tall, so both buttons fit
    const bs = innerHeight < 700 ? Math.max(2, S - 1) : S;
    const btn = (b, parts) => {
      b.innerHTML = '';
      for (const [kind, v] of parts) {
        if (kind === 'coin') b.appendChild(spriteCanvas(ICONS.coin, bs));
        else if (kind === 'lock') b.appendChild(spriteCanvas(ICONS.lock, Math.max(1, bs - 1)));
        else b.appendChild(textCanvas(v, { scale: bs, color: '#ffffff' }));
      }
    };
    this.upBtn.classList.remove('poor', 'maxed', 'locked');
    this.equipBtn.style.display = '';
    this.statRows.forEach((r) => { r.row.style.display = ''; });

    // the picked gun or gadget: name, slot, rarity, stars and what the next star adds
    const id = this.selId;
    const g = gad ? GADGETS[id] : GUNS[id];
    const have = gad || owned.has(id);
    const locked = lockedInShop(id);
    const n = have ? (stars[id] || 1) : 1;
    this._setName(g.name, RARITY_COLORS[g.rarity]);
    this.slotLabel.set(g.slot, (gad ? GADGET_SLOT_COLORS : SLOT_COLORS)[g.slot]);
    this.rarityLabel.set(g.rarity, RARITY_COLORS[g.rarity]);
    this.bigStars.forEach((st, k) => { st.on.style.display = k < n ? '' : 'none'; st.off.style.display = k < n ? 'none' : ''; });
    const at = (k) => (gad ? gadgetAt(g, k) : weaponAt(g, k));
    const cur = at(n), next = at(Math.min(MAX_STARS, n + 1)), max = at(MAX_STARS);
    const showGain = !shop && n < MAX_STARS;
    const rows = gad ? GADGET_STATS[id] : STAT_ROWS[id];
    this.statRows.forEach((r, k) => {
      if (!rows[k]) { r.row.style.display = 'none'; return; }
      // [label, the value shown, what the bar measures (when better is smaller)]
      const [label, get, bar = get] = rows[k];
      const a = bar(cur), b = showGain ? bar(next) : a, m = bar(max);
      r.label.set(label);
      r.fill.style.width = (100 * a / m).toFixed(1) + '%';
      r.gain.style.left = (100 * a / m).toFixed(1) + '%';
      r.gain.style.width = (100 * (b - a) / m).toFixed(1) + '%';
      r.value.set(formatStat(label, get(cur)));
    });

    if (shop) {
      const item = SHOP.find((x) => x.id === id);
      this.equipBtn.style.display = 'none';
      if (!this._saying) {
        this.perkStar.style.display = 'none';
        if (have) this.perkLabel.set('YOU OWN THIS GUN');
        else if (locked) this.perkLabel.set('REACH LEVEL ' + g.unlockLevel + ' TO UNLOCK', '#ffd23f');
        else this.perkLabel.set('BUY IT TO USE AS YOUR ' + g.slot);
      }
      if (have) { btn(this.upBtn, [['t', 'OWNED']]); this.upBtn.classList.add('maxed'); }
      else if (locked) { btn(this.upBtn, [['lock'], ['t', 'LOCKED']]); this.upBtn.classList.add('locked'); }
      else {
        btn(this.upBtn, [['t', 'BUY'], ['coin'], ['t', String(item.price)]]);
        this.upBtn.classList.toggle('poor', coins < item.price);
      }
      return;
    }
    const equipped = gad ? gload[g.slot] === id : loadout[g.slot] === id;
    btn(this.equipBtn, [['t', equipped ? 'EQUIPPED' : 'EQUIP']]);
    this.equipBtn.classList.toggle('done', equipped);
    if (n < MAX_STARS) {
      const cost = UPGRADE_COST[n + 1];
      if (!this._saying) {
        this.perkStar.style.display = '';
        this.perkLabel.set((gad ? GADGET_PERKS : PERKS)[id][n + 1]);
      }
      btn(this.upBtn, [['t', 'UPGRADE'], ['coin'], ['t', String(cost)]]);
      this.upBtn.classList.toggle('poor', coins < cost);
    } else {
      if (!this._saying) {
        this.perkStar.style.display = 'none';
        this.perkLabel.set('FULLY UPGRADED!');
      }
      btn(this.upBtn, [['t', 'MAXED']]);
      this.upBtn.classList.add('maxed');
    }
  }
}

/** The materials of a model that glow gold when it is upgraded. */
function glowMats(m) {
  const mats = new Set();
  m.g.traverse((o) => { if (o.isMesh && o.material.emissive) mats.add(o.material); });
  return [...mats];
}

function formatStat(label, v) {
  if (label === 'DRAW TIME') return +v.toFixed(2) + ' SEC';
  if (label === 'FIRE RATE' || label === 'SPEED') return v.toFixed(1) + '/S';
  if (label === 'REACH' || label === 'RANGE' || label === 'BLAST') return v.toFixed(1) + 'M';
  if (label === 'RECHARGE') return Math.round(v) + ' SEC';
  return String(Math.round(v));
}
