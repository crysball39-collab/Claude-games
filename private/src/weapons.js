/* =============================================================================
   Every gun in the game, their blocky first-person models and everything
   they do. You carry one gun per slot - the loadout - and pick which one sits
   in each slot in the Armory:

     PRIMARY   SMG (fast auto) and SHOTGUN (8 pellets) to start with; in the
               shop ASSAULT RIFLE, COMBAT RIFLE, AK-47 and SWAT RIFLE
     BACKUP    VOXELGUN (cube-shooting, endless ammo) and REVOLVER (6 big
               shots) to start with; in the shop FAST DEATH, a rapid pistol
     MELEE     COMBAT KNIFE to start with; in the shop BATTLE SHOVEL (hits
               two zombies) and PICKAXE
     SPECIAL   FLAMETHROWER - a short cone of fire that sets zombies alight
     SNIPER    SNIPER (scope, goes through zombies); in the shop HUNGER BOW -
               hold fire to draw it, let go to shoot; it never reloads
     HEAVY     FLARE GUN (a burning flare); in the shop HYDRA - each shot is a
               burst of three fireballs for one round

   Shop guns may also need a level before they can be bought. The Pickaxe
   and Fast Death change material as they are upgraded: iron or steel, then
   gold at 2 stars, then diamond at 3.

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
  combat: {
    id: 'combat', name: 'COMBAT RIFLE', slot: 'PRIMARY', rarity: 'UNCOMMON', unlockLevel: 2, kind: 'hitscan', damage: 25,
    interval: 0.11, mag: 30, reserve: 150, reserveMax: 300, reload: 1.9, spread: 0.008, spreadMax: 0.04, bloom: 0.0035,
    range: 100, head: 2, kick: 0.035, recoil: 0.0065, speed: 0.98, tracer: 0xffe090, tracerChance: 0.5,
    flash: 0xffc060, sound: 'rifle', ammoGive: 60,
  },
  ak: {
    id: 'ak', name: 'AK-47', slot: 'PRIMARY', rarity: 'RARE', unlockLevel: 3, kind: 'hitscan', damage: 32,
    interval: 0.11, mag: 30, reserve: 150, reserveMax: 300, reload: 2.1, spread: 0.012, spreadMax: 0.055, bloom: 0.005,
    range: 90, head: 2, kick: 0.05, recoil: 0.0095, speed: 0.96, tracer: 0xffd070, tracerChance: 0.55,
    flash: 0xffb050, sound: 'ak', ammoGive: 60,
  },
  swat: {
    id: 'swat', name: 'SWAT RIFLE', slot: 'PRIMARY', rarity: 'RARE', unlockLevel: 3, kind: 'hitscan', damage: 28,
    interval: 0.085, mag: 32, reserve: 160, reserveMax: 320, reload: 1.8, spread: 0.007, spreadMax: 0.035, bloom: 0.003,
    range: 100, head: 2, kick: 0.03, recoil: 0.006, speed: 1, tracer: 0xc0e0ff, tracerChance: 0.35,
    flash: 0x9fd0ff, flashScale: 0.6, sound: 'swat', ammoGive: 64,
  },
  voxelgun: {
    id: 'voxelgun', name: 'VOXELGUN', slot: 'BACKUP', rarity: 'COMMON', kind: 'hitscan', damage: 30, interval: 0.25,
    mag: 12, reserve: Infinity, reload: 1.15, spread: 0.006, spreadMax: 0.022, bloom: 0.006,
    range: 60, head: 2.5, kick: 0.07, recoil: 0.012, speed: 1.05, tracer: 0x3ff0ff, tracerChance: 1,
    flash: 0x3ff0ff, sound: 'voxelgun', voxel: true,
  },
  revolver: {
    id: 'revolver', name: 'REVOLVER', slot: 'BACKUP', rarity: 'COMMON', kind: 'hitscan', damage: 45, interval: 0.42,
    mag: 6, reserve: Infinity, reload: 1.8, spread: 0.004, spreadMax: 0.02, bloom: 0.008, range: 70, head: 2.5,
    kick: 0.11, recoil: 0.02, speed: 1.05, tracer: 0xffe0a0, tracerChance: 0.8, flash: 0xffc060, sound: 'revolver',
  },
  fastdeath: {
    id: 'fastdeath', name: 'FAST DEATH', slot: 'BACKUP', rarity: 'RARE', unlockLevel: 4, kind: 'hitscan', damage: 16,
    interval: 0.06, mag: 44, reserve: 176, reserveMax: 352, reload: 1.5, spread: 0.012, spreadMax: 0.045, bloom: 0.003,
    range: 60, head: 2, kick: 0.03, recoil: 0.004, speed: 1.05, tracer: 0xffd070, tracerChance: 0.4,
    flash: 0xffc060, sound: 'pistol', ammoGive: 88, tiers: true,
  },
  knife: {
    id: 'knife', name: 'COMBAT KNIFE', slot: 'MELEE', rarity: 'COMMON', kind: 'melee', damage: 55, interval: 0.42,
    range: 2.5, cos: Math.cos(0.75), speed: 1.15, windup: 0.07, cleave: 1,
  },
  shovel: {
    id: 'shovel', name: 'BATTLE SHOVEL', slot: 'MELEE', rarity: 'UNCOMMON', unlockLevel: 2, kind: 'melee',
    damage: 80, interval: 0.62, range: 2.9, cos: Math.cos(0.9), speed: 1.05, windup: 0.17, cleave: 2,
  },
  pickaxe: {
    id: 'pickaxe', name: 'PICKAXE', slot: 'MELEE', rarity: 'UNCOMMON', unlockLevel: 2, kind: 'melee', damage: 70,
    interval: 0.5, range: 2.7, cos: Math.cos(0.8), speed: 1.1, windup: 0.13, cleave: 1, tiers: true,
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
  bow: {
    id: 'bow', name: 'HUNGER BOW', slot: 'SNIPER', rarity: 'UNCOMMON', unlockLevel: 2, kind: 'bow', damage: 150,
    minDamage: 35, charge: 0.9, interval: 0.35, arrowSpeed: 70, minSpeed: 25, gravity: 9, head: 2, pierce: 1,
    speed: 1, sound: 'bow',
  },
  flaregun: {
    id: 'flaregun', name: 'FLARE GUN', slot: 'HEAVY', rarity: 'COMMON', kind: 'flare', damage: 120, radius: 4.5,
    interval: 0.6, mag: 1, reserve: 6, reserveMax: 16, reload: 1.3, speed: 0.95, velocity: 30,
    gravity: 9, kick: 0.14, recoil: 0.03, spread: 0, spreadMax: 0, bloom: 0,
    flash: 0xff4a6a, sound: 'flaregun', ammoGive: 3,
  },
  hydra: {
    id: 'hydra', name: 'HYDRA', slot: 'HEAVY', rarity: 'RARE', unlockLevel: 5, kind: 'burst', burst: 3, burstGap: 0.09,
    damage: 55, radius: 2.5, interval: 1.0, mag: 6, reserve: 18, reserveMax: 36, reload: 2.2, velocity: 32,
    gravity: 1.5, speed: 0.92, kick: 0.08, recoil: 0.015, spread: 0.035, spreadMax: 0.035, bloom: 0,
    flash: 0xff7030, sound: 'fireball', ammoGive: 6,
  },
};
export const GUN_IDS = Object.keys(GUNS);

/** Every new player owns these; the rest are bought in the Gun Shop. */
export const STARTER_GUNS = ['smg', 'shotgun', 'voxelgun', 'revolver', 'knife', 'flamethrower', 'sniper', 'flaregun'];
/** Shop guns with an unlockLevel can only be bought from that level on, in the order they unlock. */
export const LEVEL_GUNS = Object.keys(GUNS).filter((id) => GUNS[id].unlockLevel).sort((a, b) => GUNS[a].unlockLevel - GUNS[b].unlockLevel);
export const DEFAULT_LOADOUT = {
  PRIMARY: 'smg', BACKUP: 'voxelgun', MELEE: 'knife', SPECIAL: 'flamethrower', SNIPER: 'sniper', HEAVY: 'flaregun',
};
/** What the Gun Shop sells, and for how many coins (the level each needs is its unlockLevel). */
export const SHOP = [
  { id: 'assault', price: 300 }, { id: 'combat', price: 320 }, { id: 'ak', price: 400 }, { id: 'swat', price: 450 },
  { id: 'fastdeath', price: 400 }, { id: 'shovel', price: 200 }, { id: 'pickaxe', price: 300 }, { id: 'bow', price: 200 },
  { id: 'hydra', price: 350 },
].sort((a, b) => GUN_IDS.indexOf(a.id) - GUN_IDS.indexOf(b.id));

/** The Pickaxe and Fast Death look iron (steel), gold, then diamond: 0, 1, 2 by stars. */
export const tierOf = (stars) => Math.max(0, Math.min(2, (stars | 0) - 1));
/** The icon to show for a gun at a number of stars. */
export function iconKey(id, stars = 1) {
  return GUNS[id] && GUNS[id].tiers ? id + ['', '_gold', '_diamond'][tierOf(stars)] : id;
}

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
  combat: { 2: { damage: 31, mag: 35 }, 3: { damage: 38, mag: 40, interval: 0.1 } },
  ak: { 2: { damage: 40, mag: 35 }, 3: { damage: 48, mag: 40, interval: 0.1 } },
  swat: { 2: { damage: 35, mag: 36 }, 3: { damage: 42, mag: 40, interval: 0.078 } },
  revolver: { 2: { damage: 58 }, 3: { damage: 72, interval: 0.36, reload: 1.4 } },
  fastdeath: { 2: { damage: 20 }, 3: { damage: 25, interval: 0.055 } },
  pickaxe: { 2: { damage: 95, interval: 0.45 }, 3: { damage: 125, interval: 0.4, cleave: 2 } },
  bow: { 2: { damage: 190, charge: 0.8 }, 3: { damage: 240, charge: 0.65, pierce: 2 } },
  hydra: { 2: { damage: 70, radius: 2.8 }, 3: { damage: 90, radius: 3.2, interval: 0.85 } },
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
  combat: { 2: '+24% DMG, 35 ROUND MAG', 3: '+52% DMG, 40 ROUNDS, FASTER' },
  ak: { 2: '+25% DMG, 35 ROUND MAG', 3: '+50% DMG, 40 ROUNDS, FASTER' },
  swat: { 2: '+25% DMG, 36 ROUND MAG', 3: '+50% DMG, 40 ROUNDS, FASTER' },
  revolver: { 2: '+29% DMG', 3: '+60% DMG, FASTER, QUICK RELOAD' },
  fastdeath: { 2: 'GOLD: +25% DMG', 3: 'DIAMOND: +56% DMG, FASTER' },
  pickaxe: { 2: 'GOLD: +36% DMG, FASTER', 3: 'DIAMOND: +79% DMG, HITS 2' },
  bow: { 2: '+27% DMG, QUICKER DRAW', 3: '+60% DMG, QUICK DRAW, HITS 2' },
  hydra: { 2: '+27% DMG, BIGGER BLAST', 3: '+64% DMG, HUGE BLAST, FASTER' },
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
  combat: [['DAMAGE', (w) => w.damage], ['FIRE RATE', (w) => 1 / w.interval], ['MAGAZINE', (w) => w.mag]],
  ak: [['DAMAGE', (w) => w.damage], ['FIRE RATE', (w) => 1 / w.interval], ['MAGAZINE', (w) => w.mag]],
  swat: [['DAMAGE', (w) => w.damage], ['FIRE RATE', (w) => 1 / w.interval], ['MAGAZINE', (w) => w.mag]],
  revolver: [['DAMAGE', (w) => w.damage], ['FIRE RATE', (w) => 1 / w.interval], ['MAGAZINE', (w) => w.mag]],
  fastdeath: [['DAMAGE', (w) => w.damage], ['FIRE RATE', (w) => 1 / w.interval], ['MAGAZINE', (w) => w.mag]],
  pickaxe: [['DAMAGE', (w) => w.damage], ['SPEED', (w) => 1 / w.interval], ['HITS', (w) => w.cleave]],
  // [label, value shown, what the bar measures] - a shorter draw is better, so the bar shows its speed
  bow: [['DAMAGE', (w) => w.damage], ['DRAW TIME', (w) => w.charge, (w) => 1 / w.charge], ['HITS', (w) => w.pierce]],
  hydra: [['DAMAGE', (w) => w.damage * w.burst], ['BLAST', (w) => w.radius], ['FIRE RATE', (w) => 1 / w.interval]],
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
  { // COMBAT RIFLE - black, a carry-handle sight, a ribbed handguard and a straight mag
    const g = new THREE.Group();
    const B = '#23272e', D = '#16181b', M = '#3a4049';
    V(g, 0.07, 0.1, 0.34, B, 0, 0.02, -0.1);
    V(g, 0.03, 0.05, 0.22, D, 0, 0.1, -0.08);
    for (const z of [0.02, -0.18]) V(g, 0.03, 0.03, 0.03, D, 0, 0.07, z);
    V(g, 0.074, 0.08, 0.26, M, 0, 0.02, -0.4);
    for (const z of [-0.48, -0.42, -0.36, -0.3]) V(g, 0.077, 0.014, 0.02, D, 0, 0.055, z);
    V(g, 0.028, 0.028, 0.2, D, 0, 0.03, -0.62);
    V(g, 0.012, 0.06, 0.012, D, 0, 0.08, -0.56);
    V(g, 0.04, 0.04, 0.04, D, 0, 0.03, -0.73);
    const mag = new THREE.Group(); mag.position.set(0, -0.08, -0.14); g.add(mag);
    V(mag, 0.044, 0.15, 0.06, D, 0, 0, 0);
    V(g, 0.05, 0.12, 0.06, D, 0, -0.07, 0.03, { rx: -0.25 });
    V(g, 0.055, 0.08, 0.22, B, 0, 0.0, 0.2);
    V(g, 0.06, 0.1, 0.03, D, 0, -0.01, 0.31);
    arms(g, [0, -0.07, 0.03], [0, -0.03, -0.38]);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.03, -0.76); g.add(muzzle);
    const fl = flashSprite(0xffd890); fl.position.copy(muzzle.position); g.add(fl);
    models.combat = { g, muzzle, flash: fl, parts: { mag } };
  }
  { // AK-47 - wooden stock and handguard, a steel receiver, a curved mag
    const g = new THREE.Group();
    const W = '#8a4f22', Wd = '#6a3a18', S = '#3a3f47', D = '#1c1f24';
    V(g, 0.07, 0.09, 0.3, S, 0, 0.02, -0.1);
    V(g, 0.072, 0.02, 0.28, '#4a515c', 0, 0.07, -0.1);
    V(g, 0.07, 0.07, 0.2, W, 0, 0.0, -0.36);
    V(g, 0.05, 0.035, 0.18, Wd, 0, 0.065, -0.35);
    V(g, 0.026, 0.026, 0.24, D, 0, 0.02, -0.56);
    V(g, 0.022, 0.022, 0.2, S, 0, 0.065, -0.52);
    V(g, 0.014, 0.05, 0.014, D, 0, 0.07, -0.64);
    V(g, 0.036, 0.036, 0.04, D, 0, 0.02, -0.69);
    const mag = new THREE.Group(); mag.position.set(0, -0.07, -0.16); g.add(mag);
    V(mag, 0.046, 0.1, 0.065, D, 0, 0, 0, { rx: 0.2 });
    V(mag, 0.046, 0.09, 0.065, D, 0, -0.08, 0.035, { rx: 0.5 });
    V(g, 0.05, 0.11, 0.06, Wd, 0, -0.07, 0.03, { rx: -0.3 });
    V(g, 0.06, 0.08, 0.26, W, 0, -0.02, 0.2, { rx: 0.08 });
    V(g, 0.064, 0.1, 0.024, Wd, 0, -0.04, 0.33);
    arms(g, [0, -0.07, 0.03], [0, -0.03, -0.36]);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, -0.72); g.add(muzzle);
    const fl = flashSprite(0xffc070); fl.position.copy(muzzle.position); fl.scale.setScalar(1.2); g.add(fl);
    models.ak = { g, muzzle, flash: fl, parts: { mag } };
  }
  { // SWAT RIFLE - a black bullpup with a navy stripe, a red-dot sight and a long suppressor
    const g = new THREE.Group();
    const K = '#1a1d22', N = '#24324a', Nl = '#3f5f8a';
    V(g, 0.075, 0.11, 0.5, K, 0, 0.0, -0.06);
    V(g, 0.077, 0.02, 0.4, N, 0, 0.035, -0.05);
    V(g, 0.078, 0.008, 0.36, Nl, 0, 0.047, -0.05);
    V(g, 0.05, 0.05, 0.1, K, 0, 0.1, -0.12);
    V(g, 0.03, 0.03, 0.004, '#ff3020', 0, 0.105, -0.172, { basic: true });
    V(g, 0.03, 0.03, 0.12, K, 0, 0.02, -0.37);
    V(g, 0.05, 0.05, 0.22, '#2a2e34', 0, 0.02, -0.53);
    const mag = new THREE.Group(); mag.position.set(0, -0.09, 0.08); g.add(mag);
    V(mag, 0.044, 0.13, 0.06, K, 0, 0, 0, { rx: 0.1 });
    V(g, 0.05, 0.12, 0.06, K, 0, -0.08, -0.12, { rx: -0.2 });
    V(g, 0.04, 0.03, 0.08, K, 0, -0.05, -0.2);
    V(g, 0.066, 0.12, 0.03, K, 0, -0.01, 0.2);
    arms(g, [0, -0.08, -0.1], [0, -0.03, -0.32]);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, -0.65); g.add(muzzle);
    const fl = flashSprite(0xc0e0ff); fl.position.copy(muzzle.position); fl.scale.setScalar(0.6); g.add(fl);
    models.swat = { g, muzzle, flash: fl, parts: { mag }, rest: [0, 0, 0.05] };
  }
  { // REVOLVER - a steel frame, a wooden grip and a six-shot cylinder
    const g = new THREE.Group();
    const S = '#8d98a6', Sd = '#59616d', W = '#7a4a26';
    V(g, 0.06, 0.08, 0.14, Sd, 0, 0.03, -0.06);
    const cyl = new THREE.Group(); cyl.position.set(0, 0.03, -0.09); g.add(cyl);
    V(cyl, 0.075, 0.075, 0.09, S, 0, 0, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      V(cyl, 0.014, 0.014, 0.004, '#16181b', Math.cos(a) * 0.022, Math.sin(a) * 0.022, -0.047);
    }
    V(g, 0.034, 0.034, 0.24, S, 0, 0.045, -0.26);
    V(g, 0.036, 0.016, 0.24, Sd, 0, 0.068, -0.26);
    V(g, 0.012, 0.02, 0.012, '#16181b', 0, 0.08, -0.37);
    const hammer = V(g, 0.02, 0.03, 0.03, '#16181b', 0, 0.085, 0.02);
    V(g, 0.05, 0.13, 0.065, W, 0, -0.07, 0.03, { rx: -0.35 });
    V(g, 0.04, 0.03, 0.05, Sd, 0, -0.025, -0.04);
    arms(g, [0, -0.07, 0.03], null);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.045, -0.39); g.add(muzzle);
    const fl = flashSprite(0xffd890); fl.position.copy(muzzle.position); g.add(fl);
    models.revolver = { g, muzzle, flash: fl, parts: { cyl, hammer } };
  }
  // the guns that change material as they are upgraded: [mesh, [iron/steel, gold, diamond]]
  const tiered = (m, skin) => {
    m.skin = skin;
    m.setTier = (t) => { for (const [mesh, cols] of skin) mesh.material = mat(cols[t]); };
    return m;
  };
  { // FAST DEATH - a compact rapid-fire pistol with a long magazine: steel, then gold, then diamond
    const g = new THREE.Group();
    const skin = [];
    const slide = new THREE.Group(); slide.position.set(0, 0.045, -0.1); g.add(slide);
    skin.push([V(slide, 0.062, 0.05, 0.25, '#2a2e34', 0, 0, 0), ['#2a2e34', '#e0a81a', '#2fc8d8']]);
    skin.push([V(slide, 0.064, 0.012, 0.2, '#4a515c', 0, 0.026, 0), ['#4a515c', '#ffe27a', '#b8fbff']]);
    for (const z of [0.06, 0.08, 0.1]) skin.push([V(slide, 0.066, 0.03, 0.008, '#16181b', 0, 0, z), ['#16181b', '#a87812', '#1a8a98']]);
    V(slide, 0.016, 0.02, 0.016, '#111111', 0, 0.035, -0.11);
    V(g, 0.058, 0.045, 0.24, '#1c1f24', 0, 0.0, -0.1);
    skin.push([V(g, 0.052, 0.13, 0.065, '#23272e', 0, -0.07, 0.02, { rx: -0.25 }), ['#23272e', '#c98b12', '#24a8b8']]);
    const mag = V(g, 0.044, 0.12, 0.05, '#16181b', 0, -0.18, 0.05, { rx: -0.25 });
    V(g, 0.04, 0.03, 0.05, '#1c1f24', 0, -0.035, -0.06);
    arms(g, [0, -0.07, 0.03], null);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.045, -0.24); g.add(muzzle);
    const fl = flashSprite(0xffd890); fl.position.copy(muzzle.position); g.add(fl);
    models.fastdeath = tiered({ g, muzzle, flash: fl, parts: { slide, mag } }, skin);
  }
  { // PICKAXE - a wooden handle and a blocky head: iron, then gold, then diamond
    const g = new THREE.Group();
    const k = new THREE.Group(); g.add(k);
    const skin = [];
    const C = ['#b8c0cc', '#ffd23f', '#4ff0e8'], Cd = ['#8d98a6', '#d99a12', '#1fb8c8'], Cl = ['#e3e7ee', '#fff4b0', '#c4ffff'];
    V(k, 0.04, 0.04, 0.56, '#7a4a26', 0, 0, -0.16);
    for (const z of [0.0, -0.3]) V(k, 0.043, 0.043, 0.014, '#5e3a1e', 0, 0, z);
    skin.push([V(k, 0.065, 0.075, 0.075, C[0], 0, 0, -0.46), C]);
    for (const sy of [1, -1]) {
      skin.push([V(k, 0.05, 0.16, 0.052, C[0], 0, sy * 0.115, -0.46), C]);
      skin.push([V(k, 0.046, 0.06, 0.05, Cd[0], 0, sy * 0.215, -0.44), Cd]);
      skin.push([V(k, 0.03, 0.04, 0.04, Cl[0], 0, sy * 0.265, -0.42), Cl]);
    }
    skin.push([V(k, 0.068, 0.02, 0.078, Cl[0], 0, 0.04, -0.46), Cl]);
    // upright in the hand, the head across the top so its shape shows
    k.rotation.set(0.85, -0.3, 0.3 + Math.PI / 2);
    const at = (x, y, z) => new THREE.Vector3(x, y, z).applyEuler(k.rotation).add(k.position).toArray();
    arms(g, at(0, -0.01, 0.08), null);
    const muzzle = new THREE.Object3D(); muzzle.position.fromArray(at(0, 0, -0.46)); g.add(muzzle);
    models.pickaxe = tiered({
      g, muzzle, flash: null, parts: { blade: k }, rest: [0.04, -0.06, 0.02],
      flatHands: { right: [0, -0.01, 0.08], left: null },
    }, skin);
  }
  { // HUNGER BOW - a wooden recurve bow; hold fire to draw the string back, let go to shoot
    const g = new THREE.Group();
    const bow = new THREE.Group(); g.add(bow);
    const W = '#8a5a2b', Wd = '#6a4420', Wl = '#b07a40';
    V(bow, 0.045, 0.13, 0.055, '#3a2a1c', 0, 0, 0);
    for (const sy of [1, -1]) {
      V(bow, 0.05, 0.12, 0.042, W, 0, sy * 0.12, -0.012);
      V(bow, 0.046, 0.1, 0.036, W, 0, sy * 0.22, -0.035);
      V(bow, 0.042, 0.08, 0.032, Wl, 0, sy * 0.3, -0.06);
      V(bow, 0.04, 0.04, 0.04, Wd, 0, sy * 0.35, -0.045);
    }
    // the string: two halves from the tips to where the arrow sits
    const strMat = mat('#e8e2cc', true);
    const strGeo = new THREE.BoxGeometry(0.008, 1, 0.008);
    const top = new THREE.Mesh(strGeo, strMat), bot = new THREE.Mesh(strGeo, strMat);
    g.add(top, bot);
    const arrow = new THREE.Group(); g.add(arrow);
    V(arrow, 0.013, 0.013, 0.62, '#c9a46a', 0, 0, -0.26);
    V(arrow, 0.032, 0.032, 0.05, '#8d98a6', 0, 0, -0.58);
    V(arrow, 0.016, 0.016, 0.03, '#c7d0da', 0, 0, -0.62);
    V(arrow, 0.004, 0.034, 0.07, '#d23a2c', 0, 0.016, 0.02);
    V(arrow, 0.034, 0.004, 0.07, '#d23a2c', 0.016, 0, 0.02);
    const pull = new THREE.Group(); g.add(pull);
    g.userData.hands = { right: [0, 0, 0], left: [0, 0, 0.07] };
    if (withArms) {
      V(g, 0.075, 0.08, 0.1, GLOVE, 0.0, -0.005, 0.005);
      sleeve(g, [0, -0.005, 0.005], [-0.6, -0.38, 1], 0.6);
      V(pull, 0.075, 0.07, 0.1, GLOVE, 0.02, 0, 0.04);
      sleeve(pull, [0.02, 0, 0.04], [0.35, -0.32, 1], 0.5);
    }
    const TIP = 0.37, REST_Z = 0.035, PULL = 0.22;
    const draw = (k) => {
      const nz = REST_Z + k * PULL;
      for (const [m, sy] of [[top, 1], [bot, -1]]) {
        const ty = sy * TIP, tz = -0.03, dz = nz - tz, len = Math.hypot(ty, dz);
        m.position.set(0, ty / 2, (tz + nz) / 2);
        m.scale.y = len;
        m.rotation.set(-Math.atan2(dz, ty), 0, 0);
      }
      arrow.position.z = nz - REST_Z;
      pull.position.z = nz - REST_Z;
    };
    draw(0);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, -0.6); g.add(muzzle);
    // held out to the left and tilted, with the arrow pointing at the crosshair
    g.rotation.z = 0.45;
    models.bow = { g, muzzle, flash: null, parts: { bow, arrow, pull, draw }, rest: [-0.33, 0.055, -0.12] };
  }
  { // HYDRA - a bronze launcher with crimson scale plates and three serpent heads that spit fireballs
    const g = new THREE.Group();
    const BR = '#9a6a2a', BRd = '#6e4a1c', RED = '#8e2219', REDl = '#c8382b', GRN = '#4f6b2a', GRNd = '#3a5220', GOLD = '#ffd23f';
    V(g, 0.12, 0.13, 0.36, BR, 0, 0.0, -0.08);
    V(g, 0.124, 0.03, 0.32, BRd, 0, -0.05, -0.08);
    for (const z of [-0.2, -0.12, -0.04, 0.04]) V(g, 0.13, 0.02, 0.05, RED, 0, 0.07, z);
    V(g, 0.1, 0.06, 0.1, REDl, 0, 0.1, -0.08);
    V(g, 0.06, 0.13, 0.07, BRd, 0, -0.1, 0.04, { rx: -0.2 });
    V(g, 0.07, 0.07, 0.16, BR, 0, -0.04, 0.2);
    V(g, 0.05, 0.05, 0.08, RED, 0, -0.03, 0.31);
    const heads = [];
    for (const [x, y] of [[-0.075, 0.05], [0.075, 0.05], [0, -0.02]]) {
      const h = new THREE.Group(); h.position.set(x, y, -0.3); g.add(h);
      V(h, 0.05, 0.05, 0.12, GRN, 0, 0, 0.02);
      V(h, 0.07, 0.06, 0.09, GRN, 0, 0.01, -0.08);
      V(h, 0.074, 0.02, 0.09, GRNd, 0, 0.035, -0.08);
      V(h, 0.06, 0.02, 0.06, GRNd, 0, -0.03, -0.1);
      for (const sx of [-1, 1]) {
        V(h, 0.012, 0.012, 0.012, '#ffb020', sx * 0.03, 0.025, -0.11, { basic: true });
        V(h, 0.012, 0.03, 0.012, GOLD, sx * 0.022, 0.06, -0.05);
      }
      const mouth = V(h, 0.04, 0.014, 0.012, '#ff7030', 0, -0.012, -0.126, { basic: true });
      heads.push({ g: h, mouth, kick: 0 });
    }
    arms(g, [0, -0.08, 0.04], [0, -0.07, -0.2]);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.03, -0.44); g.add(muzzle);
    const fl = flashSprite(0xff9040); fl.position.copy(muzzle.position); fl.scale.setScalar(1.3); g.add(fl);
    models.hydra = { g, muzzle, flash: fl, parts: { heads } };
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
    this.fireGeo = new THREE.BoxGeometry(0.17, 0.17, 0.17);
    this.fireMat = new THREE.MeshBasicMaterial({ color: 0xffa040 });
    // a flying arrow, pointing along +z so lookAt() aims it
    this.arrowProto = new THREE.Group();
    const am = (c) => new THREE.MeshLambertMaterial({ color: c });
    for (const [w, h, d, c, z] of [[0.025, 0.025, 0.7, '#c9a46a', 0], [0.05, 0.05, 0.07, '#8d98a6', 0.37], [0.006, 0.06, 0.1, '#d23a2c', -0.3]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), am(c));
      m.position.z = z;
      this.arrowProto.add(m);
    }
    const fl2 = this.arrowProto.children[2].clone();
    fl2.rotation.z = Math.PI / 2;
    this.arrowProto.add(fl2);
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
    for (const f of this.fireballs || []) this.scene.remove(f.mesh);
    for (const a of this.arrows || []) this.scene.remove(a.mesh);
    this.flares = [];
    this.burning = [];
    this.fireballs = [];
    this.arrows = [];
    this.burstLeft = 0;
    this.burstT = 0;
    this.drawT = 0;
    this.nockT = 1;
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
    // the Pickaxe and Fast Death show the material their stars give them
    for (const d of this.defs) if (this.models[d.id].setTier) this.models[d.id].setTier(tierOf(d.stars));
    this.models.bow.parts.draw(0);
    this.hud.charge && this.hud.charge(-1);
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
    this.burstLeft = 0;
    this.drawT = 0;
    if (this.hud.charge) this.hud.charge(-1);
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
    if (w.kind === 'melee' || w.kind === 'bow' || this.reloading || this.pending >= 0) return;
    if (s.mag >= w.mag || s.reserve <= 0) return;
    this.burstLeft = 0;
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
    // throwing a gadget or dying lets the bowstring down without a shot
    if (this.drawT > 0 && (p.dead || this.lowerT > 0)) this.cancelDraw();
    if (w.kind === 'flame') this._flame(dt, firing);
    else if (this.flaming) { this.flaming = false; this.sound.flameStop(); }
    if (w.kind === 'bow') this._bow(dt, firing);
    else if (firing && w.kind !== 'flame') this._tryFire();
    // the rest of a Hydra burst
    if (this.burstLeft > 0) {
      this.burstT -= dt;
      while (this.burstLeft > 0 && this.burstT <= 0) {
        const bw = this.burstDef;
        this._fireFireball(bw, bw.burst - this.burstLeft);
        this.burstLeft--;
        this.burstT += bw.burstGap;
      }
    }
    if (this.meleePending >= 0) {
      this.meleePending -= dt;
      if (this.meleePending < 0) this._meleeHit();
    }

    // an empty mag reloads by itself (once a burst has finished)
    if (!this.reloading && this.pending < 0 && w.kind !== 'melee' && this.burstLeft <= 0 && this.st.mag <= 0 && this.st.reserve > 0 && this.fireCd <= 0) {
      this.startReload();
    }

    this._updateFlares(dt);
    this._updateFireballs(dt);
    this._updateArrows(dt);
    this._updateBurning(dt);
    this._animate(dt, look);
    this._fov(dt);
    this.hud.ammo(w, this.st);
  }

  _fov(dt) {
    // zoomFov: a slow cinematic zoom asked for by a cutscene
    const target = this.zoomFov || (this.scoped ? 20 : settings.fov);
    this.fovNow += (target - this.fovNow) * Math.min(1, dt * (this.zoomFov ? 2.5 : 14));
    if (Math.abs(this.camera.fov - this.fovNow) > 0.01) {
      this.camera.fov = this.fovNow;
      this.camera.updateProjectionMatrix();
      this.onFov && this.onFov();
    }
    const scopeShown = this.scoped && this.fovNow < 32;
    this.hud.scope(scopeShown);
    this.holder.visible = !scopeShown && !this.hidden;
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
      if (w.id === 'knife') this.sound.knifeSwing(); else this.sound.shovelSwing();
      return;
    }
    if (s.mag <= 0) {
      if (s.reserve > 0) this.startReload();
      else { this.sound.empty(); this.fireCd = 0.3; this.hud.toast('NO AMMO - FIND AMMO BOXES'); }
      return;
    }
    s.mag -= 1;
    this.fireCd = w.interval;
    if (w.kind === 'burst') {
      // one round, three fireballs: the first now, the others a moment apart
      this.burstDef = w;
      this.burstLeft = w.burst - 1;
      this.burstT = w.burstGap;
      this._fireFireball(w, 0);
      return;
    }
    if (w.kind === 'hitscan') this._hitscan(w);
    else if (w.kind === 'flare') this._fireFlare(w);
    this.sound.shot(w.sound);
    this.kick += w.kick || 0;
    const r = (w.recoil || 0) * (this.scoped ? 0.6 : 1);
    this.player.pitch += r;
    this.recoilDebt += r;
    if (w.bloom) this.bloom = Math.min(w.spreadMax - w.spread, this.bloom + w.bloom);
    const m = this.models[w.id];
    if (m.flash) { m.flash.visible = true; m.flash.material.rotation = rand(0, Math.PI); const s2 = rand(0.12, 0.18) * (w.flashScale || 1); m.flash.scale.set(s2, s2, 1); }
    this.flashT = 0.05;
    if (w.id === 'revolver') this.cylT = 0;
    if (w.id === 'fastdeath') this.slideT = 0;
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

  /** Tells whoever listens (the secret codepad) where a shot hit the world; one id per shot. */
  _worldHit(wh, w, id) {
    if (this.onWorldHit && wh) this.onWorldHit(wh, w, id);
  }

  _hitscan(w) {
    this._basis();
    const p = this.player;
    const shotId = 's' + (this.shotSeq = (this.shotSeq || 0) + 1);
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
      if (!stopped && wh) this._worldHit(wh, w, shotId);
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
    const heavy = w.id !== 'knife';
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
      if (wh) this._worldHit(wh, w, 'm' + (this.shotSeq = (this.shotSeq || 0) + 1));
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
      // a burst of flame counts as one shot every third of a second
      if (wh && wh.t < w.range) this._worldHit(wh, w, 'fl' + Math.floor(this.time * 3));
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
      id: this.nextFlareId++, mesh, pos: start, w,
      vel: new THREE.Vector3().copy(_f).multiplyScalar(w.velocity).add(new THREE.Vector3(p.vel.x * 0.4, 1.2, p.vel.z * 0.4)),
      life: 5,
    });
  }

  _updateFlares(dt) {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      const w = f.w;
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
          if (wh) { this._worldHit(wh, w, 'f' + f.id); hit = { x: wh.x + wh.nx * 0.05, y: wh.y + wh.ny * 0.05, z: wh.z + wh.nz * 0.05, ny: wh.ny }; break; }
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

  /* ------------------------------ Hydra fireballs ---------------------------- */

  _fireFireball(w, k) {
    this._basis();
    const start = this._muzzleWorld(new THREE.Vector3());
    // the three heads: left, right, then the low middle one
    const side = [-1, 1, 0][k % 3], lift = k % 3 === 2 ? -0.05 : 0.02;
    start.addScaledVector(_r, side * 0.07).addScaledVector(_u, lift);
    const dir = _f.clone()
      .addScaledVector(_r, side * 0.012 + rand(-1, 1) * w.spread * 0.4)
      .addScaledVector(_u, rand(-1, 1) * w.spread * 0.4).normalize();
    const mesh = new THREE.Mesh(this.fireGeo, this.fireMat);
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.fireballs.push({ id: this.nextFlareId++, mesh, pos: start, vel: dir.multiplyScalar(w.velocity), life: 2.5, w });
    this.sound.shot('fireball');
    this.kick += w.kick || 0;
    const r = (w.recoil || 0) / 2;
    this.player.pitch += r;
    this.recoilDebt += r;
    const head = this.models.hydra.parts.heads[k % 3];
    if (head) head.kick = 1;
    this.flashT = 0.06;
    this.viewLight.color.setHex(w.flash);
    this.viewLight.intensity = 3;
    this.effects.lights.flash(start, w.flash, 6, 0.08, 9);
  }

  _updateFireballs(dt) {
    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const f = this.fireballs[i], w = f.w;
      f.life -= dt;
      let hit = null;
      for (let k = 0; k < 2 && !hit; k++) {
        const h = dt / 2;
        _o.copy(f.pos);
        f.vel.y -= w.gravity * h;
        f.pos.addScaledVector(f.vel, h);
        _d.copy(f.pos).sub(_o);
        const len = _d.length();
        if (len > 1e-6) {
          _d.divideScalar(len);
          const wh = this.map.raycast(_o, _d, len);
          if (wh) { this._worldHit(wh, w, 'b' + f.id); hit = { x: wh.x + wh.nx * 0.1, y: wh.y + wh.ny * 0.1, z: wh.z + wh.nz * 0.1 }; break; }
        }
        if (this.zombies.touching(f.pos, 0.15)) hit = { x: f.pos.x, y: f.pos.y, z: f.pos.z };
      }
      f.mesh.position.copy(f.pos);
      f.mesh.rotation.x += dt * 10; f.mesh.rotation.y += dt * 13;
      f.mesh.scale.setScalar(0.85 + Math.random() * 0.3);
      if (Math.random() < dt * 40 * this.effects.density) this.effects.flame(f.pos, rand(-0.4, 0.4), rand(0.2, 1), rand(-0.4, 0.4), 0.22, 0.32);
      this.effects.lights.sustain('fb' + f.id, f.pos, 0xff7a30, 6, 9);
      if (hit || f.life <= 0) {
        this._fireExplode(hit || f.pos, w);
        this.scene.remove(f.mesh);
        this.fireballs.splice(i, 1);
      }
    }
  }

  _fireExplode(p, w) {
    const at = { x: p.x, y: Math.max(0.15, p.y), z: p.z };
    for (let i = 0; i < 22 * this.effects.density; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9, sp = rand(1.5, 4.5) * w.radius / 2.5;
      this.effects.flame(at, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 1, Math.sin(a) * Math.cos(e) * sp, rand(0.2, 0.36), rand(0.3, 0.5));
    }
    this.effects.lights.flash(at, 0xff8030, 12, 0.25, 12);
    this.effects.shake(0.12);
    this.sound.explosion(at, 0.45);
    const before = this.zombies.alive;
    const n = this.zombies.blast(at, w.radius, w.damage, { explosive: true, burn: 2.5, burnDps: 12, weapon: 'hydra' });
    const kills = before - this.zombies.alive;
    if (n) this.hud.hit(false, kills > 0);
    if (kills > 0) this.sound.kill();
    if (at.y < 1.2) this.effects.decal({ x: at.x, y: 0.018, z: at.z }, UP, 1.4, 0x141010, 10, 0.75);
    const pl = this.player;
    const d = Math.hypot(pl.pos.x - at.x, pl.pos.y + 0.9 - at.y, pl.pos.z - at.z);
    if (d < 1.5) pl.damage(6 * (1 - d / 1.5) + 2, at);
  }

  /* ------------------------------- the Hunger Bow ----------------------------- */

  /** Lets the bowstring down without shooting (pausing, a gadget, dying). */
  cancelDraw() {
    this.drawT = 0;
    if (this.hud.charge) this.hud.charge(-1);
  }

  /** Holding fire draws the bow; letting go shoots, harder the further it was drawn. */
  _bow(dt, held) {
    const w = this.def;
    this.nockT = Math.min(1, this.nockT + dt / 0.25);
    if (held && this.fireCd <= 0 && !this.reloading) {
      if (this.drawT === 0) this.sound.bowDraw();
      this.drawT = Math.min(1, this.drawT + dt / w.charge);
    } else if (!held && this.drawT > 0) {
      if (this.drawT >= 0.12) this._fireArrow(w, this.drawT);
      this.drawT = 0;
      this.fireCd = w.interval;
    }
    this.hud.charge(this.drawT > 0 ? this.drawT : -1);
  }

  _fireArrow(w, k) {
    this._basis();
    const start = new THREE.Vector3().copy(_o).addScaledVector(_f, 0.6).addScaledVector(_u, -0.06);
    const wobble = (1 - k) * 0.03;
    const dir = _f.clone().addScaledVector(_r, rand(-1, 1) * wobble).addScaledVector(_u, rand(-1, 1) * wobble).normalize();
    const speed = lerp(w.minSpeed, w.arrowSpeed, k);
    const mesh = this.arrowProto.clone();
    mesh.position.copy(start);
    mesh.lookAt(_p.copy(start).add(dir));
    this.scene.add(mesh);
    this.arrows.push({
      mesh, pos: start, vel: dir.multiplyScalar(speed), life: 4, w, stuck: false,
      dmg: lerp(w.minDamage, w.damage, k * k), pierce: w.pierce, hit: new Set(),
    });
    // only a few can stay stuck around the map
    const stuck = this.arrows.filter((a) => a.stuck);
    if (stuck.length > 12) { this.scene.remove(stuck[0].mesh); this.arrows.splice(this.arrows.indexOf(stuck[0]), 1); }
    this.sound.shot('bow');
    this.kick += 0.05;
    this.nockT = 0;
    this.hud.charge(-1);
  }

  _updateArrows(dt) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i], w = a.w;
      a.life -= dt;
      if (a.stuck) {
        if (a.life <= 0) { this.scene.remove(a.mesh); this.arrows.splice(i, 1); }
        continue;
      }
      let done = false;
      for (let k = 0; k < 2 && !done; k++) {
        const h = dt / 2;
        _o.copy(a.pos);
        a.vel.y -= w.gravity * h;
        _d.copy(a.vel).multiplyScalar(h);
        const len = _d.length();
        if (len < 1e-6) continue;
        _d.divideScalar(len);
        const wh = this.map.raycast(_o, _d, len);
        const maxT = wh ? wh.t : len;
        for (const zh of this.zombies.raycast(_o, _d, maxT)) {
          if (a.hit.has(zh.z)) continue;
          a.hit.add(zh.z);
          const killed = this.zombies.damage(zh.z, a.dmg * (zh.head ? w.head : 1), {
            head: zh.head, index: zh.index, dir: { x: _d.x, z: _d.z }, weapon: 'bow', point: zh.point,
            normal: { x: -_d.x * 0.5, y: 0.5, z: -_d.z * 0.5 },
          });
          this.hud.hit(zh.head, killed);
          this.sound.hit(zh.head);
          if (killed) this.sound.kill();
          this.sound.arrowHit(zh.point);
          if (--a.pierce <= 0) { done = true; break; }
        }
        if (done) { this.scene.remove(a.mesh); this.arrows.splice(i, 1); break; }
        if (wh) {
          // stuck in the ground or a wall for a while
          a.pos.set(wh.x - _d.x * 0.25, wh.y - _d.y * 0.25, wh.z - _d.z * 0.25);
          a.stuck = true;
          a.life = 4;
          this._worldHit(wh, w, 'a' + (this.shotSeq = (this.shotSeq || 0) + 1));
          this.sound.arrowHit(wh);
          if (!(wh.ny > 0.5 && wh.y < 0.05)) this.effects.sparks(wh, { x: wh.nx, y: wh.ny, z: wh.nz });
          done = true;
        } else a.pos.addScaledVector(_d, len);
      }
      if (this.arrows[i] === a) {
        a.mesh.position.copy(a.pos);
        if (!a.stuck) a.mesh.lookAt(_p.copy(a.pos).add(a.vel));
        if (a.life <= 0 && !a.stuck) { this.scene.remove(a.mesh); this.arrows.splice(i, 1); }
      }
    }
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
      const drop = t > 0.15 && t < 0.65 ? Math.sin((t - 0.15) / 0.5 * Math.PI) * 0.25 : 0;
      if (w.id === 'combat') m.parts.mag.position.y = -0.08 - drop;
      if (w.id === 'ak') m.parts.mag.position.y = -0.07 - drop;
      if (w.id === 'swat') m.parts.mag.position.y = -0.09 - drop;
      if (w.id === 'fastdeath') m.parts.mag.position.y = -0.18 - drop;
      if (w.id === 'revolver') {
        // the cylinder swings out, spins, and swings back in
        const out = t < 0.15 ? t / 0.15 : t > 0.85 ? (1 - t) / 0.15 : 1;
        m.parts.cyl.position.x = out * 0.07;
        m.parts.cyl.rotation.z = t * Math.PI * 6;
      }
      if (w.id === 'shotgun') m.parts.pump.position.z = -0.36 + (Math.sin(t * Math.PI * 6) > 0.6 ? 0.06 : 0);
      if (w.id === 'flaregun') {
        const open = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
        m.parts.barrel.rotation.x = -open * 0.6;
        m.parts.shell.visible = t > 0.45;
      }
    } else {
      if (w.id === 'smg') m.parts.mag.position.y = -0.1;
      if (w.id === 'assault') m.parts.mag.position.y = -0.07;
      if (w.id === 'combat') m.parts.mag.position.y = -0.08;
      if (w.id === 'ak') m.parts.mag.position.y = -0.07;
      if (w.id === 'swat') m.parts.mag.position.y = -0.09;
      if (w.id === 'fastdeath') m.parts.mag.position.y = -0.18;
      if (w.id === 'revolver') {
        // a sixth of a turn after each shot
        this.cylT = Math.min(1, (this.cylT ?? 1) + dt / 0.12);
        m.parts.cyl.position.x = 0;
        const turns = 6 - this.st.mag;
        m.parts.cyl.rotation.z = (turns - 1 + this.cylT) * Math.PI / 3;
        m.parts.hammer.rotation.x = this.cylT < 1 ? -0.6 * (1 - this.cylT) : 0;
      }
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
    if (w.id === 'fastdeath') {
      // the slide snaps back after every shot
      this.slideT = Math.min(1, (this.slideT ?? 1) + dt / 0.05);
      m.parts.slide.position.z = -0.1 + Math.sin(this.slideT * Math.PI) * 0.04;
    }
    if (w.id === 'bow') {
      // drawn back while fire is held; a fresh arrow comes up after each shot
      const k = this.drawT;
      m.parts.draw(k);
      m.parts.arrow.visible = this.nockT > 0.6;
      m.parts.arrow.position.y = this.nockT < 1 ? -(1 - this.nockT) * 0.1 : 0;
      x -= k * 0.02;
      z += k * 0.04;
      if (k >= 1) { x += (Math.random() - 0.5) * 0.003; y += (Math.random() - 0.5) * 0.003; }
    }
    if (w.id === 'hydra') {
      for (const h of m.parts.heads) {
        h.kick = Math.max(0, h.kick - dt * 6);
        h.g.position.z = -0.3 + h.kick * 0.05;
        h.mouth.scale.setScalar(1 + h.kick * 1.5);
      }
    }
    if (w.id === 'shovel' || w.id === 'pickaxe') {
      // wind up, chop down and across, then come back up
      this.swingT = Math.min(1, this.swingT + dt / (w.id === 'pickaxe' ? 0.4 : 0.5));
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
