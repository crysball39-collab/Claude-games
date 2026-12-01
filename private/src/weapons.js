/* =============================================================================
   Every gun in the game, their blocky first-person models and everything
   they do. You carry one gun per slot - the loadout - and pick which one sits
   in each slot in the Armory:

     PRIMARY   SMG (fast auto), SHOTGUN (8 pellets), ASSAULT RIFLE (shop, 300)
     BACKUP    VOXELGUN - a cube-shooting pistol with endless ammo
     MELEE     COMBAT KNIFE - quick slashes, and you run faster with it out
               BATTLE SHOVEL - heavy chops that hit two zombies (shop, 200, level 2)
     SPECIAL   FLAMETHROWER - a short cone of fire that sets zombies alight
     SNIPER    SNIPER - scope in; each shot goes through up to 3 zombies
     HEAVY     FLARE GUN - lobs a flare that explodes and keeps burning

   Every gun has a rarity: COMMON, UNCOMMON, RARE, LEGENDARY, MYTHICAL or
   TRANSCENDENT. The starting guns are all Common.
   ========================================================================== */
import * as THREE from 'three';
import { rand, clamp, lerp } from './util.js';
import { tiledBox } from './voxel.js';
import { settings } from './settings.js';
import { canvasTexture } from './textures.js';

/** The six loadout slots, in weapon-bar order (keys 1-6). */
export const SLOTS = ['PRIMARY', 'BACKUP', 'MELEE', 'SPECIAL', 'SNIPER', 'HEAVY'];

export const SLOT_COLORS = {
  PRIMARY: '#f08a24', BACKUP: '#3fd0e0', MELEE: '#c7d0da', SPECIAL: '#f2705f', SNIPER: '#8ae86a', HEAVY: '#c89af0',
};

/** Rarities, from the most common to the rarest. */
export const RARITIES = ['COMMON', 'UNCOMMON', 'RARE', 'LEGENDARY', 'MYTHICAL', 'TRANSCENDENT'];
export const RARITY_COLORS = {
  COMMON: '#c7d0da', UNCOMMON: '#6ee05a', RARE: '#4fa8ff', LEGENDARY: '#ffb020', MYTHICAL: '#ff4f7a', TRANSCENDENT: '#7ff8ff',
};

export const GUNS = {
  smg: {
    id: 'smg', name: 'SMG', slot: 'PRIMARY', rarity: 'COMMON', kind: 'hitscan', damage: 14, interval: 0.078,
    mag: 32, reserve: 160, reserveMax: 320, reload: 1.6, spread: 0.014, spreadMax: 0.05, bloom: 0.0035,
    range: 70, head: 2, kick: 0.03, recoil: 0.0055, speed: 1, tracer: 0xffd070, tracerChance: 0.45,
    flash: 0xffc060, sound: 'smg', ammoGive: 64,
  },
  shotgun: {
    id: 'shotgun', name: 'SHOTGUN', slot: 'PRIMARY', rarity: 'COMMON', kind: 'hitscan', pellets: 8, damage: 11, interval: 0.8,
    mag: 6, reserve: 36, reserveMax: 72, reload: 2.0, spread: 0.075, spreadMax: 0.075, bloom: 0,
    range: 34, falloff: [8, 30, 0.35], head: 1.5, kick: 0.2, recoil: 0.04, speed: 1, tracer: 0xffd070,
    tracerChance: 0.35, flash: 0xffc060, sound: 'shotgun', ammoGive: 12,
  },
  assault: {
    id: 'assault', name: 'ASSAULT RIFLE', slot: 'PRIMARY', rarity: 'UNCOMMON', kind: 'hitscan', damage: 22, interval: 0.1,
    mag: 30, reserve: 150, reserveMax: 300, reload: 1.9, spread: 0.01, spreadMax: 0.045, bloom: 0.004,
    range: 90, head: 2, kick: 0.04, recoil: 0.0075, speed: 0.97, tracer: 0xffe090, tracerChance: 0.55,
    flash: 0xffc060, sound: 'rifle', ammoGive: 60,
  },
  voxelgun: {
    id: 'voxelgun', name: 'VOXELGUN', slot: 'BACKUP', rarity: 'COMMON', kind: 'hitscan', damage: 30, interval: 0.25,
    mag: 12, reserve: Infinity, reload: 1.15, spread: 0.006, spreadMax: 0.022, bloom: 0.006,
    range: 60, head: 2.5, kick: 0.07, recoil: 0.012, speed: 1.05, tracer: 0x3ff0ff, tracerChance: 1,
    flash: 0x3ff0ff, sound: 'voxelgun', voxel: true,
  },
  knife: {
    id: 'knife', name: 'COMBAT KNIFE', slot: 'MELEE', rarity: 'COMMON', kind: 'melee', damage: 55, interval: 0.42,
    range: 2.5, cos: Math.cos(0.75), speed: 1.15, windup: 0.07, cleave: 1,
  },
  shovel: {
    id: 'shovel', name: 'BATTLE SHOVEL', slot: 'MELEE', rarity: 'UNCOMMON', unlockLevel: 2, kind: 'melee',
    damage: 80, interval: 0.62, range: 2.9, cos: Math.cos(0.9), speed: 1.05, windup: 0.17, cleave: 2,
  },
  flamethrower: {
    id: 'flamethrower', name: 'FLAMETHROWER', slot: 'SPECIAL', rarity: 'COMMON', kind: 'flame', dps: 42, burn: 3.2,
    burnDps: 14, range: 7.5, cos: Math.cos(0.3), mag: 100, reserve: 100, reserveMax: 300, use: 18,
    reload: 2.2, speed: 0.95, ammoGive: 50,
  },
  sniper: {
    id: 'sniper', name: 'SNIPER', slot: 'SNIPER', rarity: 'COMMON', kind: 'hitscan', damage: 170, interval: 1.15,
    mag: 5, reserve: 20, reserveMax: 40, reload: 2.4, spread: 0.05, spreadMax: 0.05, bloom: 0,
    aimSpread: 0, range: 160, head: 2, pierce: 3, kick: 0.16, recoil: 0.035, speed: 0.92, scope: true,
    tracer: 0xfff2c0, tracerChance: 1, flash: 0xffd080, sound: 'sniper', ammoGive: 6,
  },
  flaregun: {
    id: 'flaregun', name: 'FLARE GUN', slot: 'HEAVY', rarity: 'COMMON', kind: 'flare', damage: 120, radius: 4.5,
    interval: 0.6, mag: 1, reserve: 6, reserveMax: 16, reload: 1.3, speed: 0.95, velocity: 30,
    gravity: 9, kick: 0.14, recoil: 0.03, spread: 0, spreadMax: 0, bloom: 0,
    flash: 0xff4a6a, sound: 'flaregun', ammoGive: 3,
  },
};
export const GUN_IDS = Object.keys(GUNS);

/** Every new player owns these; the rest are bought in the Gun Shop. */
export const STARTER_GUNS = ['smg', 'shotgun', 'voxelgun', 'knife', 'flamethrower', 'sniper', 'flaregun'];
/** Shop guns with an unlockLevel can only be bought from that level on, in the order they unlock. */
export const LEVEL_GUNS = Object.keys(GUNS).filter((id) => GUNS[id].unlockLevel).sort((a, b) => GUNS[a].unlockLevel - GUNS[b].unlockLevel);
export const DEFAULT_LOADOUT = {
  PRIMARY: 'smg', BACKUP: 'voxelgun', MELEE: 'knife', SPECIAL: 'flamethrower', SNIPER: 'sniper', HEAVY: 'flaregun',
};
/** What the Gun Shop sells, and for how many coins. */
export const SHOP = [{ id: 'assault', price: 300 }, { id: 'shovel', price: 200 }];

/** The default six, in slot order. */
export const WEAPONS = SLOTS.map((slot) => GUNS[DEFAULT_LOADOUT[slot]]);

/* -------------------------------- upgrades ---------------------------------- */

// Every gun starts at 1 star and can be upgraded in the Armory up to 3.
export const MAX_STARS = 3;
export const UPGRADE_COST = { 2: 150, 3: 400 };

// What each star changes, on top of the 1-star stats above.
export const UPGRADES = {
  smg: { 2: { damage: 18, mag: 40 }, 3: { damage: 23, mag: 48, interval: 0.066 } },
  shotgun: { 2: { damage: 14, mag: 8 }, 3: { damage: 17, mag: 10, interval: 0.65 } },
  assault: { 2: { damage: 28, mag: 36 }, 3: { damage: 34, mag: 40, interval: 0.09 } },
  voxelgun: { 2: { damage: 39, mag: 16 }, 3: { damage: 50, mag: 20, interval: 0.2 } },
  knife: { 2: { damage: 75 }, 3: { damage: 100, range: 3.1, interval: 0.34 } },
  shovel: { 2: { damage: 105 }, 3: { damage: 135, cleave: 3, interval: 0.54 } },
  flamethrower: { 2: { dps: 56, burnDps: 19 }, 3: { dps: 72, burnDps: 25, range: 9.5 } },
  sniper: { 2: { damage: 225, mag: 6 }, 3: { damage: 290, mag: 7, pierce: 4, interval: 0.9 } },
  flaregun: { 2: { damage: 160, radius: 5.3 }, 3: { damage: 210, radius: 6.2, mag: 2 } },
};

// One line per star for the Armory: what the next star gives you.
export const PERKS = {
  smg: { 2: '+30% DMG, 40 ROUND MAG', 3: '+65% DMG, 48 ROUNDS, FASTER' },
  shotgun: { 2: '+27% DMG, 8 SHELLS', 3: '+55% DMG, 10 SHELLS, FASTER' },
  assault: { 2: '+27% DMG, 36 ROUND MAG', 3: '+55% DMG, 40 ROUNDS, FASTER' },
  voxelgun: { 2: '+30% DMG, 16 ROUND MAG', 3: '+65% DMG, 20 ROUNDS, FASTER' },
  knife: { 2: '+35% DMG', 3: '+80% DMG, REACH, FASTER' },
  shovel: { 2: '+30% DMG', 3: '+70% DMG, HITS 3, FASTER' },
  flamethrower: { 2: 'HOTTER FLAMES, LONGER BURN', 3: 'HOTTEST FLAMES, MORE RANGE' },
  sniper: { 2: '+30% DMG, 6 ROUND MAG', 3: '+70% DMG, HITS 4, FASTER' },
  flaregun: { 2: '+33% DMG, BIGGER BLAST', 3: '+75%, HUGE BLAST, 2 FLARES' },
};

// The three bars the Armory shows for each gun: [label, read the value]
export const STAT_ROWS = {
  smg: [['DAMAGE', (w) => w.damage], ['FIRE RATE', (w) => 1 / w.interval], ['MAGAZINE', (w) => w.mag]],
  shotgun: [['DAMAGE', (w) => w.damage * w.pellets], ['FIRE RATE', (w) => 1 / w.interval], ['SHELLS', (w) => w.mag]],
  assault: [['DAMAGE', (w) => w.damage], ['FIRE RATE', (w) => 1 / w.interval], ['MAGAZINE', (w) => w.mag]],
  voxelgun: [['DAMAGE', (w) => w.damage], ['FIRE RATE', (w) => 1 / w.interval], ['MAGAZINE', (w) => w.mag]],
  knife: [['DAMAGE', (w) => w.damage], ['SPEED', (w) => 1 / w.interval], ['REACH', (w) => w.range]],
  shovel: [['DAMAGE', (w) => w.damage], ['SPEED', (w) => 1 / w.interval], ['HITS', (w) => w.cleave]],
  flamethrower: [['DAMAGE', (w) => w.dps], ['BURN', (w) => w.burnDps], ['RANGE', (w) => w.range]],
  sniper: [['DAMAGE', (w) => w.damage], ['FIRE RATE', (w) => 1 / w.interval], ['MAGAZINE', (w) => w.mag]],
  flaregun: [['DAMAGE', (w) => w.damage], ['BLAST', (w) => w.radius], ['MAGAZINE', (w) => w.mag]],
};

/** A gun's stats at a number of stars. */
export function weaponAt(w, stars = 1) {
  const d = { ...w, stars: Math.max(1, Math.min(MAX_STARS, stars | 0 || 1)) };
  for (let s = 2; s <= d.stars; s++) Object.assign(d, UPGRADES[w.id][s]);
  return d;
}

/** The six guns a player carries, in slot order, at their upgraded stats. */
export function loadoutDefs(loadout = DEFAULT_LOADOUT, stars = {}) {
  return SLOTS.map((slot) => {
    const g = GUNS[loadout[slot]] && GUNS[loadout[slot]].slot === slot ? GUNS[loadout[slot]] : GUNS[DEFAULT_LOADOUT[slot]];
    return weaponAt(g, stars[g.id] || 1);
  });
}

const REST = new THREE.Vector3(0.21, -0.215, -0.58);

/* ------------------------------ viewmodels ---------------------------------- */

/**
 * Builds the six gun models. With withArms, each comes with the gloved hands
 * and camo sleeves seen in first person; without, just the gun (the Armory
 * puts those in its soldier's hands). Each model records where its hands go.
 */
export function makeViewmodels(T, withArms = true) {
  const grain = T.noise;
  const mats = new Map();
  const mat = (color, basic = false) => {
    const key = color + (basic ? 'b' : '');
    if (!mats.has(key)) {
      mats.set(key, basic
        ? new THREE.MeshBasicMaterial({ color })
        : new THREE.MeshLambertMaterial({ color, map: grain }));
    }
    return mats.get(key);
  };
  const sleeveMat = new THREE.MeshLambertMaterial({ map: T.camo });
  const geoCache = new Map();
  const geo = (w, h, d) => {
    const k = `${w},${h},${d}`;
    if (!geoCache.has(k)) geoCache.set(k, tiledBox(w, h, d, 0.1));
    return geoCache.get(k);
  };
  const V = (parent, w, h, d, color, x, y, z, opts = {}) => {
    const m = new THREE.Mesh(geo(w, h, d), opts.material || mat(color, opts.basic));
    m.position.set(x, y, z);
    if (opts.rx) m.rotation.x = opts.rx;
    if (opts.ry) m.rotation.y = opts.ry;
    if (opts.rz) m.rotation.z = opts.rz;
    parent.add(m);
    return m;
  };
  const GLOVE = '#2b2d2a';
  // a sleeve runs from the hand back toward the shoulder, off the bottom of the screen
  const sleeve = (g, hand, dir, len) => {
    const d = new THREE.Vector3(...dir).normalize();
    const c = new THREE.Vector3(...hand).addScaledVector(d, len / 2 + 0.035);
    const m = new THREE.Mesh(geo(0.1, 0.1, len), sleeveMat);
    m.position.copy(c);
    m.lookAt(c.clone().add(d));
    g.add(m);
    const cuff = new THREE.Mesh(geo(0.105, 0.105, 0.03), mat('#3a4220'));
    cuff.position.copy(new THREE.Vector3(...hand).addScaledVector(d, 0.05));
    cuff.lookAt(cuff.position.clone().add(d));
    g.add(cuff);
  };
  const arms = (g, right, left) => {
    g.userData.hands = { right, left };
    if (!withArms) return;
    V(g, 0.075, 0.08, 0.1, GLOVE, right[0], right[1], right[2]);
    sleeve(g, right, [0.35, -0.32, 1], 0.5);
    if (left) {
      V(g, 0.075, 0.07, 0.1, GLOVE, left[0], left[1], left[2]);
      sleeve(g, left, [-0.6, -0.38, 1], 0.6);
    }
  };
  const flashTex = canvasTexture(16, 16, (ctx) => {
    ctx.clearRect(0, 0, 16, 16);
    const pts = [[7, 0], [8, 0], [7, 15], [8, 15], [0, 7], [0, 8], [15, 7], [15, 8]];
    ctx.fillStyle = '#fff6c0';
    for (let i = 2; i < 14; i++) { ctx.fillRect(7, i, 2, 1); ctx.fillRect(i, 7, 1, 2); }
    for (let i = 3; i < 13; i++) { ctx.fillRect(i, i, 1, 1); ctx.fillRect(15 - i, i, 1, 1); }
    ctx.fillStyle = '#ffffff'; ctx.fillRect(5, 5, 6, 6);
    for (const [x, y] of pts) ctx.fillRect(x, y, 1, 1);
  }, { repeat: false, mip: false });
  const flashSprite = (color) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.visible = false;
    return s;
  };

  const models = {};

  { // SMG
    const g = new THREE.Group();
    V(g, 0.08, 0.09, 0.34, '#3c424b', 0, 0.02, -0.12);
    V(g, 0.05, 0.016, 0.26, '#22262c', 0, 0.073, -0.12);
    V(g, 0.062, 0.062, 0.16, '#2a2e34', 0, 0.03, -0.36);
    V(g, 0.036, 0.036, 0.05, '#16181b', 0, 0.03, -0.46);
    const mag = V(g, 0.045, 0.16, 0.06, '#2a2e34', 0, -0.1, -0.17, { rx: 0.12 });
    V(g, 0.05, 0.12, 0.06, '#1c1f24', 0, -0.07, 0.0, { rx: -0.25 });
    V(g, 0.03, 0.03, 0.18, '#2a2e34', 0, 0.0, 0.14);
    V(g, 0.036, 0.08, 0.022, '#1c1f24', 0, -0.02, 0.23);
    V(g, 0.083, 0.014, 0.1, '#f08a24', 0, 0.0, -0.08);
    V(g, 0.02, 0.026, 0.02, '#16181b', 0, 0.09, 0.0);
    V(g, 0.012, 0.035, 0.012, '#16181b', 0, 0.093, -0.24);
    arms(g, [0, -0.07, 0.03], [0, -0.03, -0.33]);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.03, -0.5); g.add(muzzle);
    const fl = flashSprite(0xffd890); fl.position.copy(muzzle.position); g.add(fl);
    models.smg = { g, muzzle, flash: fl, parts: { mag } };
  }
  { // VOXELGUN
    const g = new THREE.Group();
    V(g, 0.08, 0.09, 0.26, '#dfe4ec', 0, 0.03, -0.1);
    V(g, 0.082, 0.016, 0.2, '#3ff0ff', 0, 0.03, -0.1, { basic: true });
    V(g, 0.1, 0.1, 0.1, '#9aa4b2', 0, 0.035, -0.27);
    V(g, 0.045, 0.045, 0.012, '#101418', 0, 0.035, -0.322);
    const core = V(g, 0.06, 0.06, 0.06, '#3ff0ff', 0, 0.11, -0.05, { basic: true });
    V(g, 0.055, 0.13, 0.07, '#8d98a6', 0, -0.075, 0.01, { rx: -0.2 });
    V(g, 0.04, 0.012, 0.07, '#59616d', 0, -0.03, -0.06);
    const orbit = new THREE.Group(); orbit.position.set(0, 0.035, -0.27); g.add(orbit);
    const bits = [];
    for (let i = 0; i < 3; i++) bits.push(V(orbit, 0.02, 0.02, 0.02, '#3ff0ff', 0, 0, 0, { basic: true }));
    arms(g, [0, -0.07, 0.03], null);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.035, -0.34); g.add(muzzle);
    const fl = flashSprite(0x7ff8ff); fl.position.copy(muzzle.position); g.add(fl);
    models.voxelgun = { g, muzzle, flash: fl, parts: { core, orbit, bits } };
  }
  { // COMBAT KNIFE
    const g = new THREE.Group();
    const k = new THREE.Group(); g.add(k);
    V(k, 0.036, 0.036, 0.12, '#1c1c1c', 0, 0, 0);
    for (const z of [-0.035, 0, 0.035]) V(k, 0.04, 0.04, 0.008, '#2e2e2e', 0, 0, z);
    V(k, 0.075, 0.02, 0.022, '#2a2a2a', 0, 0, -0.07);
    V(k, 0.012, 0.042, 0.2, '#c7d0da', 0, 0.004, -0.18);
    V(k, 0.008, 0.012, 0.2, '#eef2f6', 0, -0.02, -0.18);
    V(k, 0.012, 0.026, 0.045, '#c7d0da', 0, 0.012, -0.3);
    V(k, 0.013, 0.01, 0.06, '#8d98a6', 0, 0.026, -0.13);
    k.rotation.set(0.55, 0.25, -0.35);
    arms(g, [0, -0.02, 0.04], null);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, -0.3); g.add(muzzle);
    models.knife = { g, muzzle, flash: null, parts: { blade: k }, rest: [-0.02, 0.05, 0.12] };
  }
  { // BATTLE SHOVEL - a wooden shaft with a D-grip, and a steel blade with a sawtooth edge
    const g = new THREE.Group();
    const k = new THREE.Group(); g.add(k);
    const STEEL = '#8d98a6', DARK = '#2a2a2a';
    V(k, 0.13, 0.034, 0.034, DARK, 0, 0, 0.17);                       // D-grip
    for (const x of [-0.055, 0.055]) V(k, 0.026, 0.03, 0.1, DARK, x, 0, 0.115);
    V(k, 0.12, 0.026, 0.022, '#3a3a3a', 0, 0, 0.066);
    V(k, 0.044, 0.044, 0.6, '#7a4a26', 0, 0, -0.23);                  // shaft
    for (const z of [-0.03, -0.45]) V(k, 0.047, 0.047, 0.014, '#5e3a1e', 0, 0, z);
    V(k, 0.05, 0.05, 0.15, '#2b2d2a', 0, 0, -0.25);                   // grip wrap
    V(k, 0.062, 0.062, 0.1, '#59616d', 0, 0, -0.57);                  // socket
    V(k, 0.22, 0.024, 0.24, STEEL, 0, 0, -0.74);                      // blade
    V(k, 0.06, 0.032, 0.21, '#6a7380', 0, 0.002, -0.72);              // centre ridge
    V(k, 0.15, 0.024, 0.05, STEEL, 0, 0, -0.885);                     // stepped point
    V(k, 0.07, 0.024, 0.04, STEEL, 0, 0, -0.93);
    V(k, 0.016, 0.026, 0.26, '#e3e7ee', -0.112, 0, -0.75);            // sharpened edge
    for (let i = 0; i < 5; i++) V(k, 0.024, 0.026, 0.022, '#c7d0da', 0.12, 0, -0.65 - i * 0.045); // sawtooth
    k.rotation.set(0.72, -0.27, 0.3);
    const at = (x, y, z) => new THREE.Vector3(x, y, z).applyEuler(k.rotation).add(k.position).toArray();
    arms(g, at(0, -0.01, 0.17), at(0, 0, -0.25));
    const muzzle = new THREE.Object3D(); muzzle.position.fromArray(at(0, 0, -0.8)); g.add(muzzle);
    models.shovel = {
      g, muzzle, flash: null, parts: { blade: k }, rest: [0.06, -0.12, 0.02],
      // where the hands go with the shovel lying straight (the Armory poses it itself)
      flatHands: { right: [0, -0.01, 0.17], left: [0, 0, -0.25] },
    };
  }
  { // FLAMETHROWER
    const g = new THREE.Group();
    V(g, 0.09, 0.1, 0.42, '#3a3f47', 0, 0.03, -0.18);
    V(g, 0.092, 0.02, 0.1, '#ffd23f', 0, 0.06, -0.22);
    V(g, 0.13, 0.13, 0.3, '#c8382b', 0, -0.08, -0.2);
    V(g, 0.132, 0.03, 0.3, '#f2705f', 0, -0.03, -0.2);
    for (const z of [-0.29, -0.11]) V(g, 0.15, 0.15, 0.02, '#8e2219', 0, -0.08, z);
    V(g, 0.05, 0.05, 0.22, '#5b636e', 0, 0.04, -0.49);
    V(g, 0.075, 0.075, 0.045, '#22262c', 0, 0.04, -0.61);
    const pilot = V(g, 0.025, 0.025, 0.025, '#4fa8ff', 0, 0.0, -0.625, { basic: true });
    V(g, 0.05, 0.12, 0.06, '#1c1f24', 0, -0.07, 0.03, { rx: -0.2 });
    V(g, 0.04, 0.1, 0.04, '#1c1f24', 0, -0.04, -0.36);
    arms(g, [0, -0.07, 0.04], [0, -0.09, -0.36]);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.04, -0.64); g.add(muzzle);
    models.flamethrower = { g, muzzle, flash: null, parts: { pilot } };
  }
  { // SNIPER
    const g = new THREE.Group();
    V(g, 0.06, 0.1, 0.28, '#556b2f', 0, -0.01, 0.16);
    V(g, 0.062, 0.03, 0.12, '#45572a', 0, 0.05, 0.16);
    V(g, 0.07, 0.08, 0.3, '#2c3238', 0, 0.02, -0.12);
    V(g, 0.03, 0.03, 0.55, '#1c2024', 0, 0.035, -0.53);
    V(g, 0.05, 0.046, 0.06, '#16181b', 0, 0.035, -0.82);
    V(g, 0.05, 0.05, 0.28, '#16181b', 0, 0.11, -0.12);
    V(g, 0.072, 0.072, 0.06, '#16181b', 0, 0.11, -0.28);
    V(g, 0.066, 0.066, 0.05, '#16181b', 0, 0.11, 0.04);
    V(g, 0.05, 0.05, 0.004, '#5fd0ff', 0, 0.11, -0.312, { basic: true });
    for (const z of [-0.2, -0.03]) V(g, 0.02, 0.04, 0.02, '#16181b', 0, 0.07, z);
    const bolt = new THREE.Group(); bolt.position.set(0.04, 0.03, 0.0); g.add(bolt);
    V(bolt, 0.06, 0.014, 0.014, '#59616d', 0.03, 0, 0);
    V(bolt, 0.024, 0.024, 0.024, '#22262c', 0.065, 0, 0);
    V(g, 0.04, 0.06, 0.08, '#1c2024', 0, -0.05, -0.1);
    V(g, 0.05, 0.1, 0.05, '#45572a', 0, -0.08, 0.05, { rx: -0.25 });
    arms(g, [0, -0.07, 0.05], [0, -0.02, -0.36]);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.035, -0.86); g.add(muzzle);
    const fl = flashSprite(0xffe0a0); fl.position.copy(muzzle.position); g.add(fl);
    models.sniper = { g, muzzle, flash: fl, parts: { bolt } };
  }
  { // FLARE GUN
    const g = new THREE.Group();
    V(g, 0.075, 0.09, 0.2, '#f07c1e', 0, 0.03, -0.07);
    const barrel = new THREE.Group(); barrel.position.set(0, 0.0, -0.16); g.add(barrel);
    V(barrel, 0.11, 0.11, 0.2, '#e06a10', 0, 0.04, -0.1);
    V(barrel, 0.112, 0.02, 0.2, '#ffb867', 0, 0.09, -0.1);
    V(barrel, 0.07, 0.07, 0.01, '#1a0c06', 0, 0.04, -0.2);
    const shell = V(barrel, 0.06, 0.06, 0.012, '#d23a2c', 0, 0.04, -0.193);
    V(g, 0.06, 0.13, 0.07, '#f07c1e', 0, -0.07, 0.02, { rx: -0.2 });
    V(g, 0.03, 0.04, 0.03, '#23272e', 0, 0.09, 0.03);
    V(g, 0.04, 0.012, 0.06, '#b85f12', 0, -0.03, -0.05);
    arms(g, [0, -0.07, 0.03], null);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.04, -0.38); g.add(muzzle);
    const fl = flashSprite(0xff8090); fl.position.copy(muzzle.position); g.add(fl);
    models.flaregun = { g, muzzle, flash: fl, parts: { barrel, shell } };
  }
  { // SHOTGUN - pump action, wooden furniture
    const g = new THREE.Group();
    V(g, 0.08, 0.09, 0.26, '#2c3036', 0, 0.02, -0.08);
    V(g, 0.042, 0.042, 0.5, '#1c2024', 0, 0.05, -0.42);
    V(g, 0.036, 0.036, 0.4, '#2a2e34', 0, 0.0, -0.38);
    const pump = new THREE.Group(); pump.position.set(0, 0, -0.36); g.add(pump);
    V(pump, 0.075, 0.065, 0.17, '#7a4a26', 0, 0, 0);
    for (const z of [-0.05, 0, 0.05]) V(pump, 0.078, 0.068, 0.012, '#5e3a1e', 0, 0, z);
    V(g, 0.062, 0.09, 0.26, '#7a4a26', 0, -0.02, 0.17);
    V(g, 0.066, 0.1, 0.022, '#1c1c1c', 0, -0.02, 0.31);
    V(g, 0.05, 0.11, 0.06, '#6a3e20', 0, -0.07, 0.03, { rx: -0.3 });
    V(g, 0.014, 0.016, 0.014, '#e0e0e0', 0, 0.078, -0.66);
    V(g, 0.02, 0.022, 0.05, '#c8382b', 0.043, 0.03, -0.06);
    V(g, 0.02, 0.022, 0.012, '#d8b040', 0.043, 0.03, -0.03);
    arms(g, [0, -0.07, 0.03], [0, -0.03, -0.36]);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.05, -0.68); g.add(muzzle);
    const fl = flashSprite(0xffd890); fl.position.copy(muzzle.position); fl.scale.setScalar(1.4); g.add(fl);
    models.shotgun = { g, muzzle, flash: fl, parts: { pump } };
  }
  { // ASSAULT RIFLE - olive furniture, curved mag, a sight on the rail
    const g = new THREE.Group();
    V(g, 0.075, 0.1, 0.36, '#2e3238', 0, 0.02, -0.1);
    V(g, 0.072, 0.078, 0.24, '#4f5a2d', 0, 0.025, -0.38);
    for (const z of [-0.46, -0.38, -0.3]) V(g, 0.074, 0.012, 0.03, '#3a4220', 0, 0.065, z);
    V(g, 0.03, 0.03, 0.16, '#1c2024', 0, 0.03, -0.58);
    V(g, 0.046, 0.046, 0.06, '#16181b', 0, 0.03, -0.68);
    V(g, 0.04, 0.02, 0.32, '#16181b', 0, 0.08, -0.14);
    V(g, 0.052, 0.05, 0.08, '#22262c', 0, 0.115, -0.04);
    V(g, 0.012, 0.012, 0.004, '#ff4030', 0, 0.12, -0.082, { basic: true });
    const mag = new THREE.Group(); mag.position.set(0, -0.07, -0.15); g.add(mag);
    V(mag, 0.046, 0.1, 0.07, '#22262c', 0, 0, 0, { rx: 0.15 });
    V(mag, 0.046, 0.08, 0.07, '#22262c', 0, -0.08, 0.025, { rx: 0.38 });
    V(g, 0.05, 0.12, 0.06, '#1c1f24', 0, -0.07, 0.03, { rx: -0.25 });
    V(g, 0.06, 0.08, 0.24, '#4f5a2d', 0, 0.0, 0.2);
    V(g, 0.066, 0.11, 0.03, '#1c1f24', 0, -0.01, 0.33);
    arms(g, [0, -0.07, 0.03], [0, -0.03, -0.36]);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.03, -0.72); g.add(muzzle);
    const fl = flashSprite(0xffd890); fl.position.copy(muzzle.position); g.add(fl);
    models.assault = { g, muzzle, flash: fl, parts: { mag } };
  }
  for (const m of Object.values(models)) m.hands = m.g.userData.hands;
  return models;
}

/* --------------------------------- system ------------------------------------ */

const _o = new THREE.Vector3();
const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _d = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Vector3();
const UP = { x: 0, y: 1, z: 0 };

export class Weapons {
  constructor({ scene, viewScene, camera, viewCamera, effects, sound, map, zombies, player, hud, textures }) {
    Object.assign(this, { scene, viewScene, camera, viewCamera, effects, sound, map, zombies, player, hud });
    this.models = makeViewmodels(textures);
    this.holder = new THREE.Group();
    viewScene.add(this.holder);
    for (const id of GUN_IDS) {
      const m = this.models[id];
      m.g.visible = false;
      this.holder.add(m.g);
    }
    this.viewLight = new THREE.PointLight(0xffc060, 0, 3, 1.5);
    this.viewLight.position.set(0.25, -0.1, -0.9);
    viewScene.add(this.viewLight);

    this.flareGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    this.flareMat = new THREE.MeshBasicMaterial({ color: 0xff6a80 });
    this.reset();
  }

  /**
   * loadout: { SLOT: gunId } and stars: { gunId: 1..3 }, both from the
   * player's account. Missing entries fall back to the starting guns at 1 star.
   */
  reset(loadout = DEFAULT_LOADOUT, stars = {}) {
    this.defs = loadoutDefs(loadout, stars);
    this.state = this.defs.map((w) => ({ mag: w.mag ?? Infinity, reserve: w.reserve ?? Infinity }));
    for (const f of this.flares || []) this.scene.remove(f.mesh);
    for (const b of this.burning || []) this.scene.remove(b.mesh);
    this.flares = [];
    this.burning = [];
    this.index = 0;
    this.lastIndex = 1;
    this.pending = -1;
    this.switchT = 0;
    this.reloadT = -1;
    this.fireCd = 0;
    this.bloom = 0;
    this.kick = 0;
    this.recoilDebt = 0;
    this.scoped = false;
    this.aimToggle = false;
    this.swingT = 1;
    this.swingDir = 1;
    this.meleePending = -1;
    this.flameAcc = 0;
    this.flameTick = 0;
    this.flaming = false;
    this.boltT = 1;
    this.sway = { x: 0, y: 0 };
    this.fovNow = settings.fov;
    this.flashT = 0;
    this.time = 0;
    this.nextFlareId = 1;
    this.pumpT = 1;
    this.lowerT = 0;
    this.lowerDur = 1;
    for (const id of GUN_IDS) this.models[id].g.visible = false;
    this.models[this.defs[0].id].g.visible = true;
    this.sound.flameStop();
    if (this.hud.setLoadout) this.hud.setLoadout(this.defs);
    this.hud.selectWeapon(0);
  }

  /** Drops the gun out of the way for a moment (throwing a grenade, using the medkit). */
  lower(dur = 0.4) {
    this.lowerT = this.lowerDur = dur;
    this.scoped = false;
    this.aimToggle = false;
    if (this.flaming) { this.flaming = false; this.sound.flameStop(); }
  }

  get def() { return this.defs[this.index]; }
  get st() { return this.state[this.index]; }
  get speedMul() { return this.def.speed * (this.scoped ? 0.7 : 1); }
  get reloading() { return this.reloadT >= 0; }

  select(i) {
    if (i < 0 || i >= SLOTS.length || i === this.index || this.pending >= 0) return;
    this.pending = i;
    this.switchT = 0;
    this.reloadT = -1;
    this.scoped = false;
    this.aimToggle = false;
    this.sound.flameStop();
    this.flaming = false;
    this.sound.swap();
    this.hud.selectWeapon(i);
  }

  giveAmmo() {
    this.defs.forEach((w, i) => {
      if (!w.ammoGive) return;
      const s = this.state[i];
      s.reserve = Math.min(w.reserveMax, s.reserve + w.ammoGive);
    });
  }

  startReload() {
    const w = this.def, s = this.st;
    if (w.kind === 'melee' || this.reloading || this.pending >= 0) return;
    if (s.mag >= w.mag || s.reserve <= 0) return;
    this.reloadT = 0;
    this.scoped = false;
    this.aimToggle = false;
    this.sound.flameStop();
    this.flaming = false;
    this.sound.reload(w.id);
  }

  _finishReload() {
    const w = this.def, s = this.st;
    const need = w.mag - s.mag;
    const take = Math.min(need, s.reserve);
    s.mag += take;
    if (s.reserve !== Infinity) s.reserve -= take;
    this.reloadT = -1;
  }

  /* --------------------------------- update -------------------------------- */

  update(dt, input, look) {
    this.time += dt;
    const p = this.player;
    this.fireCd -= dt;
    this.flashT -= dt;
    this.bloom = Math.max(0, this.bloom - dt * 0.09);
    this.kick *= Math.exp(-dt * 14);
    const rec = Math.min(this.recoilDebt, dt * 0.06 + this.recoilDebt * dt * 7);
    p.pitch -= rec;
    this.recoilDebt -= rec;

    if (!p.dead) {
      const E = input.edges;
      for (let i = 0; i < SLOTS.length; i++) if (E.has('slot' + i)) this.select(i);
      if (E.has('next')) this.select((this.index + 1) % SLOTS.length);
      if (E.has('prev')) this.select((this.index + SLOTS.length - 1) % SLOTS.length);
      if (E.has('last')) this.select(this.lastIndex);
      if (E.has('reload')) this.startReload();
      if (this.def.scope && !this.reloading && this.pending < 0) {
        if (E.has('aim')) this.aimToggle = !this.aimToggle;
        this.scoped = this.aimToggle || (!input.touch && input.aimHeld);
      } else this.scoped = false;
    }

    // switching: lower, swap, raise
    if (this.pending >= 0) {
      this.switchT += dt;
      if (this.switchT >= 0.14 && this.models[this.defs[this.index].id].g.visible) {
        this.models[this.defs[this.index].id].g.visible = false;
        this.lastIndex = this.index;
        this.index = this.pending;
        this.models[this.defs[this.index].id].g.visible = true;
      }
      if (this.switchT >= 0.34) { this.pending = -1; this.switchT = 0; this.fireCd = Math.max(this.fireCd, 0.05); }
    }

    if (this.reloading) {
      this.reloadT += dt;
      this.hud.reload(this.reloadT / this.def.reload);
      if (this.reloadT >= this.def.reload) { this._finishReload(); this.hud.reload(-1); }
    } else this.hud.reload(-1);

    const w = this.def;
    this.lowerT = Math.max(0, this.lowerT - dt);
    const firing = input.fireHeld && !p.dead && this.pending < 0 && this.lowerT <= 0;
    if (w.kind === 'flame') this._flame(dt, firing);
    else if (this.flaming) { this.flaming = false; this.sound.flameStop(); }
    if (firing && w.kind !== 'flame') this._tryFire();
    if (this.meleePending >= 0) {
      this.meleePending -= dt;
      if (this.meleePending < 0) this._meleeHit();
    }

    // an empty mag reloads by itself
    if (!this.reloading && this.pending < 0 && w.kind !== 'melee' && this.st.mag <= 0 && this.st.reserve > 0 && this.fireCd <= 0) {
      this.startReload();
    }

    this._updateFlares(dt);
    this._updateBurning(dt);
    this._animate(dt, look);
    this._fov(dt);
    this.hud.ammo(w, this.st);
  }

  _fov(dt) {
    const target = this.scoped ? 20 : settings.fov;
    this.fovNow += (target - this.fovNow) * Math.min(1, dt * 14);
    if (Math.abs(this.camera.fov - this.fovNow) > 0.01) {
      this.camera.fov = this.fovNow;
      this.camera.updateProjectionMatrix();
      this.onFov && this.onFov();
    }
    const scopeShown = this.scoped && this.fovNow < 32;
    this.hud.scope(scopeShown);
    this.holder.visible = !scopeShown;
  }

  /** Sensitivity multiplier while scoped in. */
  get lookMul() { return this.scoped ? 0.32 : 1; }

  /* --------------------------------- firing -------------------------------- */

  _tryFire() {
    const w = this.def, s = this.st;
    if (this.reloading || this.fireCd > 0) return;
    if (w.kind === 'melee') {
      this.fireCd = w.interval;
      this.swingT = 0;
      this.swingDir *= -1;
      this.meleePending = w.windup || 0.07;
      if (w.id === 'shovel') this.sound.shovelSwing(); else this.sound.knifeSwing();
      return;
    }
    if (s.mag <= 0) {
      if (s.reserve > 0) this.startReload();
      else { this.sound.empty(); this.fireCd = 0.3; this.hud.toast('NO AMMO - FIND AMMO BOXES'); }
      return;
    }
    s.mag -= 1;
    this.fireCd = w.interval;
    if (w.kind === 'hitscan') this._hitscan(w);
    else if (w.kind === 'flare') this._fireFlare(w);
    this.sound.shot(w.sound);
    this.kick += w.kick || 0;
    const r = (w.recoil || 0) * (this.scoped ? 0.6 : 1);
    this.player.pitch += r;
    this.recoilDebt += r;
    if (w.bloom) this.bloom = Math.min(w.spreadMax - w.spread, this.bloom + w.bloom);
    const m = this.models[w.id];
    if (m.flash) { m.flash.visible = true; m.flash.material.rotation = rand(0, Math.PI); const s2 = rand(0.12, 0.18); m.flash.scale.set(s2, s2, 1); }
    this.flashT = 0.05;
    this.viewLight.color.setHex(w.flash || 0xffc060);
    this.viewLight.intensity = 3;
    this._muzzleWorld(_p);
    this.effects.lights.flash(_p, w.flash || 0xffc060, w.id === 'sniper' ? 10 : 5, 0.07, 9);
    if (w.id === 'sniper') this.boltT = 0;
  }

  _basis() {
    this.camera.getWorldDirection(_f);
    _r.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    _u.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    _o.copy(this.camera.position);
  }

  _muzzleWorld(out) {
    this._basis();
    return out.copy(_o).addScaledVector(_f, 0.75).addScaledVector(_r, 0.17).addScaledVector(_u, -0.13);
  }

  _hitscan(w) {
    this._basis();
    const p = this.player;
    const pellets = w.pellets || 1;
    let spread = this.scoped ? (w.aimSpread ?? w.spread) : w.spread + this.bloom;
    if (pellets === 1) {
      if (!p.onGround) spread *= 1.6;
      spread *= 1 + p.moving * 0.4;
    }
    const fwd = _e.copy(_f);
    let anyHit = false, anyHead = false, anyKill = false;
    this._muzzleWorld(_p);
    const muzzle = _p.clone();
    this._basis();
    for (let k = 0; k < pellets; k++) {
      const a = Math.random() * Math.PI * 2, rr = (pellets > 1 ? 0.35 + 0.65 * Math.sqrt(Math.random()) : Math.sqrt(Math.random())) * spread;
      _d.copy(fwd).addScaledVector(_r, Math.cos(a) * rr).addScaledVector(_u, Math.sin(a) * rr).normalize();
      const wh = this.map.raycast(_o, _d, w.range);
      const maxT = wh ? wh.t : w.range;
      const hits = this.zombies.raycast(_o, _d, maxT);
      let pierce = w.pierce || 1, dmg = w.damage, endT = maxT, stopped = false;
      for (const h of hits) {
        let fall = 1;
        if (w.falloff) {
          const [near, far, min] = w.falloff;
          fall = clamp(1 - (h.t - near) / (far - near) * (1 - min), min, 1);
        }
        const killed = this.zombies.damage(h.z, dmg * fall * (h.head ? w.head : 1), {
          head: h.head, index: h.index, dir: { x: _d.x, z: _d.z }, weapon: w.id, point: h.point,
          normal: { x: -_d.x * 0.5, y: 0.5, z: -_d.z * 0.5 }, silent: pellets > 1 && k % 2 === 1,
        });
        anyHit = true;
        if (h.head) anyHead = true;
        if (killed) anyKill = true;
        if (w.voxel) this.effects.voxelBurst(h.point, { x: -_d.x, y: 0.3, z: -_d.z });
        endT = h.t;
        dmg *= 0.7;
        if (--pierce <= 0) { stopped = true; break; }
      }
      const end = new THREE.Vector3().copy(_o).addScaledVector(_d, stopped ? endT : maxT);
      if (Math.random() < (w.tracerChance ?? 0.5)) {
        this.effects.tracer(muzzle, end, w.tracer || 0xffd070, w.voxel ? 0.045 : w.id === 'sniper' ? 0.03 : 0.02, w.id === 'sniper' ? 0.12 : 0.06);
      }
      if (w.voxel) {
        for (let i = 1; i < 6; i++) {
          const q = i / 6;
          this.effects.burst({ x: muzzle.x + (end.x - muzzle.x) * q, y: muzzle.y + (end.y - muzzle.y) * q, z: muzzle.z + (end.z - muzzle.z) * q }, {
            count: 1, noScale: true, colors: [0x3ff0ff, 0xc4ffff], additive: true, speed: 0.3, gravity: 0, size: 0.07, life: 0.18,
          });
        }
      }
      if (!stopped && wh && (pellets === 1 || k < 4)) {
        const n = { x: wh.nx, y: wh.ny, z: wh.nz };
        if (wh.ny > 0.5 && wh.y < 0.05) this.effects.dirt(wh, n);
        else this.effects.sparks(wh, n);
        this.effects.decal(wh, n, w.id === 'sniper' ? 0.2 : 0.13, 0x161616, 12, 0.9);
        if (w.voxel) this.effects.voxelBurst(wh, n);
      }
    }
    if (anyHit) {
      this.hud.hit(anyHead, anyKill);
      this.sound.hit(anyHead);
      if (anyKill) this.sound.kill();
    }
    if (pellets > 1) this.pumpT = 0;
  }

  _meleeHit() {
    const w = this.defs[2];
    const heavy = w.id === 'shovel';
    this._basis();
    // the nearest zombie takes the full hit; a heavy swing carries on into the next ones
    const near = this.zombies.cone(_o, _f, w.range, w.cos).sort((a, b) => a.dist - b.dist).slice(0, w.cleave || 1);
    if (near.length) {
      let anyKill = false;
      near.forEach(({ z }, i) => {
        const point = { x: z.x, y: z.y + (z.def.flying ? 0 : Math.min(1.3, z.def.height * 0.6)), z: z.z };
        const killed = this.zombies.damage(z, w.damage * (i === 0 ? 1 : 0.8), {
          dir: { x: _f.x, z: _f.z }, weapon: w.id, point, normal: { x: -_f.x, y: 0.4, z: -_f.z },
        });
        if (killed) anyKill = true;
      });
      this.hud.hit(false, anyKill);
      if (heavy) this.sound.shovelHit(near[0].z); else this.sound.knifeHit(near[0].z);
      if (anyKill) this.sound.kill();
      this.effects.shake(heavy ? 0.16 : 0.08);
    } else {
      const wh = this.map.raycast(_o, _f, w.range);
      if (wh && !(wh.ny > 0.5 && wh.y < 0.05)) { this.effects.sparks(wh, { x: wh.nx, y: wh.ny, z: wh.nz }); this.sound.empty(); }
    }
  }

  _flame(dt, firing) {
    const w = this.def, s = this.st;
    const active = firing && !this.reloading && s.mag > 0;
    if (!active) {
      if (this.flaming) { this.flaming = false; this.sound.flameStop(); }
      if (firing && s.mag <= 0 && !this.reloading) {
        if (s.reserve > 0) this.startReload();
        else if (this.fireCd <= 0) { this.sound.empty(); this.fireCd = 0.4; this.hud.toast('NO FUEL - FIND AMMO BOXES'); }
      }
      return;
    }
    if (!this.flaming) { this.flaming = true; this.sound.flameStart(); }
    s.mag = Math.max(0, s.mag - w.use * dt);
    this._basis();
    const nozzle = this._muzzleWorld(_p);
    const wh = this.map.raycast(_o, _f, w.range);
    const range = wh ? wh.t + 0.4 : w.range;
    this.flameAcc += dt * 75 * this.effects.density;
    const pv = this.player.vel;
    while (this.flameAcc >= 1) {
      this.flameAcc -= 1;
      const sp = rand(9, 12.5) * Math.min(1, range / w.range + 0.25);
      _d.copy(_f).addScaledVector(_r, rand(-0.12, 0.12)).addScaledVector(_u, rand(-0.1, 0.12)).normalize();
      this.effects.flame(nozzle, _d.x * sp + pv.x, _d.y * sp + 0.6, _d.z * sp + pv.z, rand(0.28, 0.45), rand(0.45, 0.62));
    }
    if (Math.random() < dt * 8) this.effects.smoke(_e.copy(_o).addScaledVector(_f, Math.min(range, 6)), 0.5, 1.2);
    this.flameTick += dt;
    if (this.flameTick >= 0.1) {
      for (const { z, dist } of this.zombies.cone(_o, _f, range, w.cos)) {
        const fall = dist < 3 ? 1 : 1 - (dist - 3) / (range - 3 + 0.01) * 0.5;
        const killed = this.zombies.damage(z, w.dps * this.flameTick * fall, { burn: w.burn, burnDps: w.burnDps, silent: true, fire: true, weapon: 'flamethrower', dir: { x: _f.x, z: _f.z } });
        this.hud.hit(false, killed);
        if (killed) this.sound.kill();
      }
      if (wh && wh.t < w.range && Math.random() < 0.3) this.effects.decal(wh, { x: wh.nx, y: wh.ny, z: wh.nz }, 0.8, 0x1a1410, 8, 0.6);
      this.flameTick = 0;
    }
    this.effects.lights.sustain('flame', _e.copy(_o).addScaledVector(_f, 2), 0xff8a30, 7 + Math.random() * 2, 9);
    this.viewLight.color.setHex(0xff8a30);
    this.viewLight.intensity = 1.6 + Math.random() * 0.6;
    this.kick = Math.max(this.kick, 0.008 + Math.random() * 0.006);
    if (s.mag <= 0) { this.flaming = false; this.sound.flameStop(); if (s.reserve > 0) this.startReload(); }
  }

  _fireFlare(w) {
    const p = this.player;
    this._basis();
    const start = this._muzzleWorld(new THREE.Vector3());
    const mesh = new THREE.Mesh(this.flareGeo, this.flareMat);
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.flares.push({
      id: this.nextFlareId++, mesh, pos: start,
      vel: new THREE.Vector3().copy(_f).multiplyScalar(w.velocity).add(new THREE.Vector3(p.vel.x * 0.4, 1.2, p.vel.z * 0.4)),
      life: 5,
    });
  }

  _updateFlares(dt) {
    const w = this.defs[5];
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.life -= dt;
      let hit = null;
      const steps = 2;
      for (let k = 0; k < steps && !hit; k++) {
        const h = dt / steps;
        _o.copy(f.pos);
        f.vel.y -= w.gravity * h;
        f.pos.addScaledVector(f.vel, h);
        _d.copy(f.pos).sub(_o);
        const len = _d.length();
        if (len > 1e-6) {
          _d.divideScalar(len);
          const wh = this.map.raycast(_o, _d, len);
          if (wh) { hit = { x: wh.x + wh.nx * 0.05, y: wh.y + wh.ny * 0.05, z: wh.z + wh.nz * 0.05, ny: wh.ny }; break; }
        }
        if (this.zombies.touching(f.pos, 0.2)) hit = { x: f.pos.x, y: f.pos.y, z: f.pos.z, ny: 0 };
      }
      f.mesh.position.copy(f.pos);
      f.mesh.rotation.x += dt * 12; f.mesh.rotation.y += dt * 9;
      f.age = (f.age || 0) + dt;
      if (f.age > 0.06) {
        this.effects.burst(f.pos, { count: 2, noScale: true, colors: [0xff6a80, 0xffd0d8, 0xff3050], additive: true, speed: 0.8, gravity: -0.5, size: 0.11, life: 0.35 });
        if (Math.random() < 0.5) this.effects.smoke(f.pos, 0.25, 0.9);
      }
      this.effects.lights.sustain('flare' + f.id, f.pos, 0xff4a6a, 9, 12);
      if (hit || f.life <= 0 || f.pos.y < -1) {
        this._explode(hit || f.pos, w);
        this.scene.remove(f.mesh);
        this.flares.splice(i, 1);
      }
    }
  }

  _explode(p, w) {
    const at = { x: p.x, y: Math.max(0.15, p.y), z: p.z };
    this.effects.explosion(at, w.radius);
    this.sound.explosion(at);
    const before = this.zombies.alive;
    this.zombies.blast(at, w.radius, w.damage, { explosive: true, burn: 3.5, burnDps: 16, weapon: 'flaregun' });
    const kills = before - this.zombies.alive;
    if (kills > 0) { this.hud.hit(false, true); this.sound.kill(); }
    if (at.y < 1.5) this.effects.decal({ x: at.x, y: 0.018, z: at.z }, UP, 2.6, 0x141010, 14, 0.85);
    const gy = 0.06;
    const mesh = new THREE.Mesh(this.flareGeo, this.flareMat);
    mesh.position.set(at.x, gy, at.z);
    this.scene.add(mesh);
    this.burning.push({ id: this.nextFlareId++, x: at.x, z: at.z, life: 6, tick: 0, mesh });
    // standing right on top of it stings a little
    const pl = this.player;
    const d = Math.hypot(pl.pos.x - at.x, pl.pos.y + 0.9 - at.y, pl.pos.z - at.z);
    if (d < 2) pl.damage(8 * (1 - d / 2) + 2, at);
  }

  _updateBurning(dt) {
    for (let i = this.burning.length - 1; i >= 0; i--) {
      const b = this.burning[i];
      b.life -= dt;
      const k = Math.min(1, b.life / 1.5);
      const pos = _p.set(b.x, 0.12, b.z);
      if (Math.random() < dt * 30 * this.effects.density) {
        this.effects.flame(pos, rand(-0.4, 0.4), rand(1.5, 2.8), rand(-0.4, 0.4), 0.2 * k + 0.08, 0.5);
      }
      if (Math.random() < dt * 12) this.effects.burst(pos, { count: 1, noScale: true, colors: [0xff6a80, 0xffd0d8], additive: true, speed: 2.5, up: 1, gravity: 6, size: 0.05, life: 0.4 });
      this.effects.lights.sustain('burn' + b.id, _e.set(b.x, 0.6, b.z), 0xff4060, (6 + Math.random() * 2) * k, 10);
      b.mesh.scale.setScalar(0.6 + Math.random() * 0.2);
      b.tick += dt;
      if (b.tick >= 0.3) {
        b.tick = 0;
        for (const z of this.zombies.list) {
          if (!z.alive || z.def.flying) continue;
          if (Math.hypot(z.x - b.x, z.z - b.z) < 1.7 + z.def.radius) {
            this.zombies.damage(z, 9, { burn: 2.5, burnDps: 12, silent: true, fire: true, weapon: 'flaregun' });
          }
        }
      }
      if (b.life <= 0) { this.scene.remove(b.mesh); this.burning.splice(i, 1); }
    }
  }

  /* -------------------------------- animation ------------------------------ */

  _animate(dt, look) {
    const w = this.def;
    const m = this.models[w.id];
    const p = this.player;
    const g = this.holder;
    // sway: the gun lags behind where you look
    const tx = clamp(-look.x * 0.0009, -0.06, 0.06), ty = clamp(look.y * 0.0009, -0.05, 0.05);
    this.sway.x += (tx - this.sway.x) * Math.min(1, dt * 10);
    this.sway.y += (ty - this.sway.y) * Math.min(1, dt * 10);
    const bob = p.bobAmt;
    const off = m.rest || [0, 0, 0];
    let x = REST.x + off[0] + Math.sin(p.bobPhase) * 0.012 * bob + this.sway.x;
    let y = REST.y + off[1] - Math.abs(Math.cos(p.bobPhase)) * 0.014 * bob + this.sway.y - p.landDip * 0.25;
    if (!Number.isFinite(this.kick)) this.kick = 0;
    let z = REST.z + off[2] + this.kick;
    let rx = this.kick * 2.2, ry = 0.055 + this.sway.x * 1.5, rz = this.sway.x * 2;
    y += Math.sin(this.time * 1.6) * 0.004;

    if (this.pending >= 0) {
      const k = this.switchT < 0.14 ? this.switchT / 0.14 : 1 - (this.switchT - 0.14) / 0.2;
      y -= clamp(k, 0, 1) * 0.3;
      rx -= clamp(k, 0, 1) * 0.5;
    }
    if (this.lowerT > 0) {
      const k = Math.sin((1 - this.lowerT / this.lowerDur) * Math.PI);
      y -= k * 0.24;
      rx -= k * 0.45;
    }
    if (this.reloading) {
      const t = this.reloadT / w.reload;
      const dip = Math.sin(Math.min(1, t) * Math.PI);
      y -= dip * 0.12;
      rx -= dip * 0.35;
      rz += dip * 0.45;
      if (w.id === 'smg') m.parts.mag.position.y = -0.1 - (t > 0.15 && t < 0.65 ? Math.sin((t - 0.15) / 0.5 * Math.PI) * 0.25 : 0);
      if (w.id === 'assault') m.parts.mag.position.y = -0.07 - (t > 0.15 && t < 0.65 ? Math.sin((t - 0.15) / 0.5 * Math.PI) * 0.25 : 0);
      if (w.id === 'shotgun') m.parts.pump.position.z = -0.36 + (Math.sin(t * Math.PI * 6) > 0.6 ? 0.06 : 0);
      if (w.id === 'flaregun') {
        const open = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
        m.parts.barrel.rotation.x = -open * 0.6;
        m.parts.shell.visible = t > 0.45;
      }
    } else {
      if (w.id === 'smg') m.parts.mag.position.y = -0.1;
      if (w.id === 'assault') m.parts.mag.position.y = -0.07;
      if (w.id === 'shotgun') {
        // rack the pump after every shot
        this.pumpT = Math.min(1, this.pumpT + dt / (w.interval * 0.9));
        const k = this.pumpT < 0.25 ? 0 : this.pumpT < 0.95 ? Math.sin((this.pumpT - 0.25) / 0.7 * Math.PI) : 0;
        m.parts.pump.position.z = -0.36 + k * 0.1;
        rz += k * 0.06;
      }
      if (w.id === 'flaregun') { m.parts.barrel.rotation.x = 0; m.parts.shell.visible = this.st.mag > 0; }
    }
    if (w.id === 'knife') {
      this.swingT = Math.min(1, this.swingT + dt / 0.3);
      const s = this.swingT < 1 ? Math.sin(this.swingT * Math.PI) : 0;
      const sd = this.swingDir;
      x += -sd * s * 0.12 + 0.02;
      y += s * 0.05;
      z -= s * 0.12;
      ry += sd * s * 0.9;
      rz += sd * s * 0.9;
      rx -= s * 0.4;
    }
    if (w.id === 'shovel') {
      // wind up, chop down and across, then come back up
      this.swingT = Math.min(1, this.swingT + dt / 0.5);
      const t = this.swingT, ease = (v) => v * v * (3 - 2 * v);
      const up = t < 0.25 ? ease(t / 0.25) : t < 0.45 ? 1 - ease((t - 0.25) / 0.2) : 0;
      const chop = t < 0.25 ? 0 : t < 0.45 ? ease((t - 0.25) / 0.2) : 1 - ease((t - 0.45) / 0.55);
      const sd = this.swingDir;
      rx += up * 0.45 - chop * 0.78;
      rz -= up * 0.2 - chop * 0.35 * sd;
      x -= chop * 0.13;
      y += up * 0.05 - chop * 0.05;
      z += up * 0.06 - chop * 0.16;
    }
    if (w.id === 'voxelgun') {
      const P = m.parts;
      P.core.rotation.set(this.time * 1.3, this.time * 2.1, 0);
      const pulse = this.flashT > 0 ? 1.5 : 1;
      P.core.scale.setScalar(pulse);
      P.bits.forEach((b, i) => {
        const a = this.time * 3 + (i * Math.PI * 2) / 3;
        b.position.set(Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0);
        b.rotation.set(a, a * 1.3, 0);
      });
    }
    if (w.id === 'flamethrower') {
      const P = m.parts;
      const f = 0.8 + Math.random() * 0.5;
      P.pilot.scale.set(f, f * 1.3, f);
    }
    if (w.id === 'sniper') {
      this.boltT = Math.min(1, this.boltT + dt / 0.9);
      const b = m.parts.bolt;
      const t = this.boltT;
      if (t > 0.3 && t < 0.85) {
        const k = (t - 0.3) / 0.55;
        const up = Math.min(1, k * 4) * (k < 0.75 ? 1 : (1 - k) * 4);
        const back = Math.sin(k * Math.PI);
        b.rotation.z = up * 1.2;
        b.position.z = back * 0.08;
        rz += up * 0.15;
      } else { b.rotation.z = 0; b.position.z = 0; }
    }
    if (m.flash && this.flashT <= 0) m.flash.visible = false;
    if (this.flashT <= 0 && !this.flaming) this.viewLight.intensity = Math.max(0, this.viewLight.intensity - dt * 40);
    if (p.dead) { y -= Math.min(1, p.deadT * 2) * 0.5; }

    g.position.set(x, y, z);
    g.rotation.set(rx, ry, rz);
  }
}
