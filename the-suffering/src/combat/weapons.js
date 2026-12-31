/* =============================================================================
   Weapons.

   Fists, a knife, a machete, an M1911 and an AK-47. The three you swing each
   have four different attacks, and none of them has a hit box: for as long
   as a swing is in the part of its arc that can land, the knuckles, the toe
   or a row of points along the blade are followed through the air from where
   they were last frame to where they are now, and whatever body part one of
   those paths passes through is what got hit, where it got hit, and in which
   direction.

   The two guns trace a line from the muzzle to whatever is under the
   crosshair. A rifle round keeps going out of the far side.
   ========================================================================== */
import { Body, Island, Joint, BALL, rayBody } from '../physics/world.js';
import { CLIPS, MOVES, RELOAD } from '../human/anim.js';
import { ST } from '../human/human.js';
import { P } from '../human/rig.js';
import { groundHeight, KERB } from '../world/city.js';
import { rgb } from '../render/boxes.js';
import { cellUV } from '../render/quads.js';
import { DECAL, ATLAS_COLS, ATLAS_ROWS } from '../render/textures.js';
import { clamp, clamp01, lerp, smooth, rand, chance, wrapAngle, TAU } from '../core/util.js';
import { ARROW_KINDS, lob } from './arrows.js';

const STEEL = 0xc3c8cc, DARK = 0x26282c, WOOD = 0x7a4a26, GRIP = 0x3a2a1c, VEST = 0x121316, MAG = 0x15161a, YELLOW = 0xd8b614;
const BLACK = 0x1c1d20, BLACK2 = 0x2a2c30, FDE = 0x8a7553;   // anodised black, the furniture, and flat dark earth
const IRON = 0x3a3c40, WALNUT = 0x5e3a1e, OAK = 0x80542c, BRASS = 0xb08a3a, MATCH = 0x4a3a2a, EMBER = 0xff7a20;   // black powder: iron, walnut, oak, brass, slow match
const POLY = 0x232427, SLIDE = 0x2e3034;                           // a polymer frame and a matte steel slide
const GREEN = 0x4f5a3a, GREEN2 = 0x434d31, SCOPE = 0x131416, LENS = 0x2f5f8f;   // a sniper's green stock, its scope, the glass
const BLUED = 0x1d1f23, RECV = 0x2c2f34, SHELL_RED = 0xb3302a;    // a shotgun's blued barrel, its receiver, a red shell
const OLIVE = 0x4d5233, OLIVE2 = 0x383d26, FUSE = 0x6c6e70;        // a grenade's olive body, the grooves in it, its fuse
const TUBE = 0x2a2c27, WOODR = 0x8a5a2b, WARHEAD = 0x56603a, WARHEAD2 = 0x454c2e;   // a rocket launcher, its wooden guards, the rocket
const tilt = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];

/** Box lists: x, y, z, width, height, length, colour, [rotation], [is blade], [is the magazine]. Barrel or blade toward +Z. */
export const WEAPONS = {
  fists: { id: 'fists', name: 'Fists', label: 'PUNCH', hold: 'guard', moves: MOVES.fists, melee: true },
  knife: {
    id: 'knife', name: 'Knife', label: 'SLASH', hold: 'blade', moves: MOVES.knife, melee: true, blade: [0.07, 0.19, 4], mass: 0.4, half: [0.02, 0.022, 0.16], centre: 0.07,
    boxes: [[0, 0, 0.145, 0.005, 0.03, 0.17, STEEL, null, 1], [0, -0.004, 0.225, 0.005, 0.018, 0.04, STEEL, null, 1], [0, 0, 0.055, 0.014, 0.052, 0.012, DARK], [0, 0, 0, 0.024, 0.03, 0.1, 0x18191b]],
  },
  machete: {
    id: 'machete', name: 'Machete', label: 'CHOP', hold: 'blade', moves: MOVES.machete, melee: true, blade: [0.1, 0.5, 6], mass: 0.9, half: [0.02, 0.04, 0.32], centre: 0.22, chops: true,
    boxes: [[0, 0.004, 0.3, 0.005, 0.056, 0.44, STEEL, null, 1], [0, 0.012, 0.5, 0.005, 0.074, 0.13, STEEL, null, 1], [0, 0, 0.07, 0.016, 0.06, 0.014, DARK], [0, 0, 0, 0.028, 0.034, 0.13, GRIP]],
  },
  /* an arming sword: a metre of sharpened steel; it slices, it thrusts deep, and a cleaving blow takes a limb off */
  sword: {
    id: 'sword', name: 'Sword', label: 'SLASH', hold: 'blade', moves: MOVES.sword, melee: true, blade: [0.12, 0.78, 7], mass: 1.2, half: [0.02, 0.1, 0.5], centre: 0.38, chops: true, long: true,
    boxes: [[0, 0, 0.5, 0.004, 0.044, 0.78, STEEL, null, 1], [0, 0, 0.915, 0.004, 0.024, 0.05, STEEL, null, 1], [0.0025, 0, 0.42, 0.001, 0.012, 0.6, 0x9aa0a6, null, 1],
      [0, 0, 0.09, 0.016, 0.2, 0.018, 0x8c7a55], [0, 0, 0, 0.026, 0.028, 0.15, 0x3a2414], [0, 0, -0.085, 0.034, 0.034, 0.03, 0x8c7a55]],
  },
  /* a gooseneck crowbar: a bar of black steel with a hooked claw; nothing sharp about it, and it does not need to be */
  crowbar: {
    id: 'crowbar', name: 'Crowbar', label: 'SWING', hold: 'blade', moves: MOVES.crowbar, melee: true, blunt: true, smash: true, blade: [0.1, 0.52, 5], mass: 1.6, half: [0.02, 0.06, 0.36], centre: 0.27, hitSound: 'bar',
    boxes: [[0, 0, 0.28, 0.022, 0.022, 0.62, 0x2b2d31], [0, 0.028, 0.6, 0.022, 0.06, 0.03, 0x2b2d31, tilt(-0.6)], [0, 0.064, 0.585, 0.022, 0.05, 0.022, 0x2b2d31, tilt(-1.3)],
      [0, 0.084, 0.555, 0.024, 0.016, 0.02, 0x6a6c70], [0, -0.006, -0.055, 0.022, 0.014, 0.04, 0x6a6c70]],
  },
  m1911: {
    id: 'm1911', name: 'M1911', label: 'FIRE', hold: 'pistol', gun: true, mag: 7, auto: false, gap: 0.17, power: 1.0, hp: 32, impulse: 20, spread: 0.01, kick: 0.03,
    reload: 1.5, loud: 158, mass: 1.1, half: [0.018, 0.07, 0.11], centre: 0.04, grip: [0, -0.055, -0.02], muzzle: [0, 0.022, 0.17], sound: 'pistol',
    boxes: [[0, 0.022, 0.06, 0.028, 0.032, 0.21, DARK], [0, 0, 0.04, 0.026, 0.02, 0.13, 0x3c3f44], [0, -0.062, -0.02, 0.028, 0.11, 0.046, GRIP, tilt(0.22)], [0, -0.026, 0.03, 0.008, 0.03, 0.05, DARK], [0, 0.04, -0.03, 0.01, 0.01, 0.012, 0x101010], [0, -0.121, -0.033, 0.024, 0.014, 0.042, MAG, tilt(0.22), 0, 1]],
    slide: 0, magSize: [0.011, 0.05, 0.017],
  },
  /* 9 mm, fifteen in the magazine: lighter than the .45, quicker to shoot again, a polymer frame */
  glock: {
    id: 'glock', name: 'Glock-19', label: 'FIRE', hold: 'pistol', gun: true, mag: 15, auto: false, gap: 0.12, power: 0.92, hp: 29, impulse: 17, spread: 0.011, kick: 0.025,
    reload: 1.4, loud: 156, mass: 0.85, half: [0.016, 0.066, 0.1], centre: 0.035, grip: [0, -0.052, -0.02], muzzle: [0, 0.025, 0.155], sound: 'glock',
    boxes: [[0, 0.025, 0.056, 0.025, 0.03, 0.186, SLIDE], [0, 0.003, 0.05, 0.024, 0.02, 0.14, POLY], [0, -0.058, -0.02, 0.027, 0.104, 0.046, POLY, tilt(0.3)],
      [0, -0.024, 0.035, 0.008, 0.028, 0.046, POLY], [0, 0.043, -0.03, 0.013, 0.008, 0.01, 0x111214], [0, 0.043, 0.138, 0.004, 0.008, 0.006, 0x111214],
      [0, 0.03, 0.02, 0.026, 0.004, 0.03, 0x1a1b1e], [0, -0.115, -0.036, 0.023, 0.016, 0.04, MAG, tilt(0.3), 0, 1]],
    slide: 0, magSize: [0.011, 0.055, 0.017],
  },
  ak47: {
    id: 'ak47', name: 'AK-47', label: 'FIRE', hold: 'rifle', gun: true, mag: 30, auto: true, gap: 0.1, power: 1.4, hp: 44, impulse: 26, spread: 0.016, kick: 0.019, pierce: true,
    reload: 2.3, loud: 162, mass: 3.6, half: [0.03, 0.11, 0.45], centre: 0.12, grip: [0, -0.07, -0.06], muzzle: [0, 0.012, 0.6], sound: 'rifle',
    boxes: [[0, 0, 0, 0.046, 0.07, 0.3, DARK], [0, 0.012, 0.38, 0.02, 0.02, 0.44, 0x1b1c1f], [0, 0.042, 0.27, 0.026, 0.026, 0.2, 0x303236], [0, 0.004, 0.25, 0.052, 0.05, 0.2, WOOD],
      [0, -0.02, -0.28, 0.04, 0.085, 0.27, WOOD, tilt(0.1)], [0, -0.085, -0.06, 0.035, 0.1, 0.042, WOOD, tilt(0.3)], [0, -0.095, 0.085, 0.03, 0.13, 0.06, 0x202124, tilt(-0.32), 0, 1],
      [0, -0.19, 0.135, 0.03, 0.08, 0.056, 0x202124, tilt(-0.62), 0, 1], [0, 0.045, 0.56, 0.01, 0.04, 0.012, DARK], [0, 0.05, 0.05, 0.02, 0.02, 0.03, DARK]],
    slide: 9, magSize: [0.014, 0.09, 0.028], rifle: true,
  },
  /* 5.56: lighter and faster than the AK's round, flatter, with less kick; it tumbles and breaks up in a body */
  m4a1: {
    id: 'm4a1', name: 'M4A1', label: 'FIRE', hold: 'rifle', gun: true, mag: 30, auto: true, gap: 0.075, power: 1.3, hp: 40, impulse: 22, spread: 0.011, kick: 0.013, pierce: true,
    reload: 2.1, loud: 160, mass: 3.0, half: [0.03, 0.1, 0.42], centre: 0.1, grip: [0, -0.07, -0.07], muzzle: [0, 0.01, 0.56], sound: 'carbine', rifle: true,
    boxes: [[0, 0.01, 0, 0.044, 0.05, 0.26, BLACK], [0, -0.034, -0.02, 0.04, 0.042, 0.2, BLACK2], [0, 0.042, 0.04, 0.022, 0.012, 0.34, BLACK], [0, 0.07, -0.03, 0.03, 0.04, 0.07, BLACK],
      [0, 0.008, 0.25, 0.052, 0.052, 0.2, BLACK2], [0, 0.01, 0.42, 0.018, 0.018, 0.2, BLACK], [0, 0.01, 0.535, 0.024, 0.024, 0.04, BLACK], [0, 0.046, 0.33, 0.012, 0.05, 0.016, BLACK],
      [0, 0.004, -0.2, 0.027, 0.027, 0.17, BLACK], [0, 0.034, -0.12, 0.03, 0.012, 0.03, BLACK], [0, -0.012, -0.3, 0.038, 0.078, 0.12, BLACK2, tilt(0.04)],
      [0, -0.076, -0.072, 0.03, 0.09, 0.04, BLACK, tilt(0.35)], [0, -0.057, -0.005, 0.008, 0.012, 0.07, BLACK], [0, -0.105, 0.058, 0.026, 0.13, 0.062, MAG, tilt(-0.16), 0, 1]],
    slide: 9, magSize: [0.013, 0.085, 0.031],
  },
  /* the civilian rifle: the same round, one shot to a pull of the trigger, a longer barrel and a fixed stock */
  ar15: {
    id: 'ar15', name: 'AR-15', label: 'FIRE', hold: 'rifle', gun: true, mag: 30, auto: false, gap: 0.09, power: 1.35, hp: 41, impulse: 22, spread: 0.009, kick: 0.015, pierce: true,
    reload: 2.2, loud: 161, mass: 3.4, half: [0.03, 0.1, 0.5], centre: 0.12, grip: [0, -0.07, -0.07], muzzle: [0, 0.01, 0.64], sound: 'carbine', rifle: true,
    boxes: [[0, 0.01, 0, 0.044, 0.05, 0.26, BLACK], [0, -0.034, -0.02, 0.04, 0.042, 0.2, BLACK2], [0, 0.06, -0.02, 0.02, 0.034, 0.16, BLACK], [0, 0.058, -0.095, 0.03, 0.04, 0.02, BLACK],
      [0, 0.008, 0.27, 0.056, 0.056, 0.25, FDE], [0, 0.01, 0.49, 0.017, 0.017, 0.24, BLACK], [0, 0.01, 0.62, 0.023, 0.023, 0.04, BLACK], [0, 0.05, 0.43, 0.012, 0.064, 0.016, BLACK],
      [0, -0.02, -0.29, 0.042, 0.09, 0.25, FDE, tilt(0.06)], [0, 0.034, -0.12, 0.03, 0.012, 0.03, BLACK],
      [0, -0.076, -0.072, 0.03, 0.09, 0.04, FDE, tilt(0.35)], [0, -0.057, -0.005, 0.008, 0.012, 0.07, BLACK], [0, -0.105, 0.058, 0.026, 0.13, 0.062, MAG, tilt(-0.16), 0, 1]],
    slide: 9, magSize: [0.013, 0.085, 0.031],
  },
  /*
   * a bolt-action sniper rifle: a heavy barrel, a green thumbhole stock, a six-power scope, ten rounds of 7.62 in a box;
   * the bolt is worked after every shot. AIM looks through the scope. Its rounds go through soft armour and through
   * people, and a S.W.A.T. plate stops one only some of the time
   */
  l96a1: {
    id: 'l96a1', name: 'L96A1', tag: 'L96A1', label: 'FIRE', hold: 'rifle', gun: true, mag: 10, auto: false, gap: 0.25, power: 3.1, hp: 96, impulse: 46, spread: 0.022, kick: 0.085,
    pierce: true, rifle: true, sniper: true, scope: 6, action: 'bolt', cycle: 0.95, slideTravel: 0.085,
    reload: 3.2, loud: 172, mass: 6.8, half: [0.035, 0.09, 0.68], centre: 0.2, fore: [0, -0.03, 0.27], grip: [0, -0.075, -0.1], muzzle: [0, 0.015, 0.905], sound: 'sniper',
    boxes: [[0, 0.012, 0, 0.04, 0.045, 0.26, BLACK], [0, -0.012, 0.28, 0.05, 0.05, 0.34, GREEN], [0, -0.035, -0.3, 0.045, 0.11, 0.3, GREEN, tilt(0.05)],
      [0, -0.08, -0.1, 0.035, 0.08, 0.05, GREEN, tilt(0.35)], [0, -0.045, -0.46, 0.047, 0.125, 0.022, BLACK], [0, 0.03, -0.27, 0.038, 0.03, 0.15, GREEN2],
      [0, 0.015, 0.62, 0.02, 0.02, 0.5, BLACK], [0, 0.015, 0.885, 0.028, 0.028, 0.05, BLACK],
      [0, 0.085, 0, 0.034, 0.034, 0.34, SCOPE], [0, 0.085, 0.19, 0.05, 0.05, 0.07, SCOPE], [0, 0.085, -0.18, 0.044, 0.044, 0.06, SCOPE],
      [0, 0.112, 0.01, 0.018, 0.022, 0.018, SCOPE], [0.022, 0.085, 0.01, 0.022, 0.018, 0.018, SCOPE], [0, 0.05, -0.07, 0.024, 0.03, 0.02, BLACK], [0, 0.05, 0.07, 0.024, 0.03, 0.02, BLACK],
      [0, 0.085, 0.226, 0.04, 0.04, 0.003, LENS], [0, -0.05, -0.04, 0.008, 0.012, 0.06, BLACK], [0.015, -0.045, 0.33, 0.008, 0.008, 0.2, BLACK], [-0.015, -0.045, 0.33, 0.008, 0.008, 0.2, BLACK],
      [0.034, 0.02, -0.055, 0.032, 0.012, 0.012, STEEL], [0, -0.062, 0.02, 0.03, 0.07, 0.08, MAG, null, 0, 1]],
    slide: 19, magSize: [0.015, 0.035, 0.04],
  },
  /*
   * The F1: a fragmentation grenade, a ribbed olive egg with the fuse in its top, the lever down its side and the
   * pin's ring. FIRE held pulls the pin and draws the arm back (the longer, the harder it goes); let go and it is
   * thrown, the lever flying off it; three to four seconds later it bursts. Three to a pick up.
   */
  f1: {
    id: 'f1', name: 'F1 grenade', tag: 'F1', label: 'THROW', hold: 'none', grenade: true, mag: 3, mass: 0.6, half: [0.028, 0.045, 0.028], centre: 0,
    boxes: [[0, 0, 0, 0.05, 0.068, 0.05, OLIVE], [0, 0, 0, 0.056, 0.05, 0.044, OLIVE], [0, 0, 0, 0.044, 0.05, 0.056, OLIVE],
      [0, 0.012, 0, 0.0575, 0.004, 0.0575, OLIVE2], [0, -0.012, 0, 0.0575, 0.004, 0.0575, OLIVE2], [0, 0, 0, 0.004, 0.064, 0.0585, OLIVE2], [0, 0, 0, 0.0585, 0.064, 0.004, OLIVE2],
      [0, -0.036, 0, 0.026, 0.006, 0.026, OLIVE2], [0, 0.042, 0, 0.022, 0.022, 0.022, FUSE], [0, 0.056, 0, 0.014, 0.008, 0.014, FUSE],
      [0.014, 0.03, 0, 0.004, 0.052, 0.012, FUSE], [-0.016, 0.048, 0, 0.003, 0.02, 0.02, STEEL]],
  },
  /*
   * The RPG-7: a shoulder-fired tube with wooden guards round its middle, a pistol grip, an optical sight on its
   * left and a flared exhaust at the back; the rocket's warhead sits in its mouth. FIRE sends the rocket off (a blast
   * of flame and smoke out of the back, and anyone close behind it is caught by it); it flies, faster and faster,
   * trailing smoke, and bursts on the first thing it meets, worst of all on a car it hits square. One at a time;
   * RELOAD stands the tube up and feeds the next one into the front.
   */
  rpg7: {
    id: 'rpg7', name: 'RPG-7', tag: 'RPG-7', label: 'FIRE', hold: 'rifle', reloadKind: 'rocket', gun: true, rocket: true, mag: 1, auto: false, gap: 0.8,
    power: 1, hp: 0, impulse: 0, spread: 0.008, kick: 0.11, reload: 3.6, loud: 178, mass: 8, half: [0.05, 0.08, 0.72], centre: 0.14,
    fore: [0, -0.035, 0.25], grip: [0, -0.078, 0.07], muzzle: [0, 0, 0.47], back: [0, 0, -0.6], sound: 'rpg',
    boxes: [[0, 0, -0.02, 0.042, 0.042, 0.96, TUBE], [0, 0, 0.15, 0.064, 0.064, 0.2, WOODR], [0, 0, -0.12, 0.064, 0.064, 0.2, WOODR],
      [0, 0, -0.5, 0.075, 0.075, 0.08, TUBE], [0, 0, -0.56, 0.095, 0.095, 0.05, TUBE],
      [0, -0.068, 0.07, 0.026, 0.09, 0.034, TUBE, tilt(0.18)], [0, -0.034, 0.11, 0.008, 0.02, 0.045, TUBE], [0, -0.062, -0.06, 0.026, 0.08, 0.034, TUBE, tilt(0.18)],
      [0.038, 0.035, 0, 0.024, 0.045, 0.13, SCOPE], [0.038, 0.035, 0.07, 0.03, 0.03, 0.02, LENS], [0, 0.03, 0.4, 0.006, 0.016, 0.006, TUBE],
      [0, 0, 0.53, 0.05, 0.05, 0.14, WARHEAD2, null, 0, 1], [0, 0, 0.67, 0.085, 0.085, 0.16, WARHEAD, null, 0, 1], [0, 0, 0.785, 0.06, 0.06, 0.07, WARHEAD, null, 0, 1], [0, 0, 0.835, 0.022, 0.022, 0.05, STEEL, null, 0, 1]],
    magSize: [0.0425, 0.0425, 0.26], magColor: WARHEAD,
  },
  /*
   * a pump-action twelve-gauge: nine pellets of buckshot to a shell, in a cone; the forend pumped back and forward after
   * every shot, the empty hull out of the side; six shells, loaded one at a time into the tube under the barrel
   */
  mossberg: {
    id: 'mossberg', name: 'Mossberg 500', tag: 'Mossberg', label: 'FIRE', hold: 'rifle', reloadKind: 'tube', gun: true, mag: 6, auto: false, gap: 0.2,
    power: 0.62, pellets: 9, pelletSpread: 0.035, hp: 15, impulse: 11, spread: 0.012, kick: 0.1, shot: true, action: 'pump', cycle: 0.5, slideTravel: 0.06, pump: true,
    reload: 0.55, loud: 166, mass: 3.4, half: [0.03, 0.07, 0.52], centre: 0.12, fore: [0, -0.012, 0.07], grip: [0, -0.06, -0.08], muzzle: [0, 0.025, 0.63], sound: 'shotgun',
    boxes: [[0, 0.01, -0.03, 0.042, 0.06, 0.16, RECV], [0, 0.025, 0.33, 0.022, 0.022, 0.58, BLUED], [0, -0.005, 0.27, 0.02, 0.02, 0.46, BLUED],
      [0, -0.03, -0.24, 0.04, 0.085, 0.3, POLY, tilt(0.12)], [0, -0.04, -0.08, 0.035, 0.06, 0.08, POLY, tilt(0.3)], [0, -0.05, -0.395, 0.042, 0.1, 0.02, 0x101113],
      [0, 0.04, 0.6, 0.004, 0.006, 0.004, 0xd8d8d0], [0, -0.03, -0.01, 0.008, 0.014, 0.05, RECV], [0, -0.005, 0.51, 0.026, 0.026, 0.02, BLUED],
      [0.0215, 0.02, -0.02, 0.002, 0.018, 0.05, 0x0c0c0d], [0, 0.042, -0.08, 0.01, 0.006, 0.014, 0x8a8c90],
      [0, -0.005, 0.1, 0.044, 0.044, 0.13, POLY], [0, -0.005, 0.1, 0.046, 0.012, 0.11, 0x18191b]],
    slide: 11, magSize: [0.0105, 0.033, 0.0105],
  },
  /* ---- black powder: one shot, then a long drill with powder, ball and ramrod ---- */
  /* a flintlock musket: a .75 lead ball, soft and slow and heavy, that breaks what it hits; a flash in the pan, then the shot */
  musket: {
    id: 'musket', name: 'Musket', label: 'FIRE', hold: 'rifle', reloadKind: 'muzzle', gun: true, lock: 'flint', delay: 0.13, misfire: 0.08,
    mag: 1, auto: false, gap: 0.6, power: 1.75, hp: 36, impulse: 34, spread: 0.014, kick: 0.075, ball: true, smoke: 1.7,
    reload: 8, loud: 166, mass: 4.6, half: [0.035, 0.08, 0.78], centre: 0.29, fore: [0, -0.04, 0.12], grip: [0, -0.03, -0.07], muzzle: [0, 0.03, 1.06], lockAt: [-0.032, 0.048, 0.085], sound: 'musket',
    boxes: [[0, 0.03, 0.55, 0.026, 0.026, 1.02, IRON], [0, 0.006, 0.42, 0.04, 0.034, 0.8, WALNUT], [0, -0.012, -0.06, 0.034, 0.05, 0.2, WALNUT], [0, -0.043, -0.27, 0.042, 0.085, 0.36, WALNUT, tilt(-0.14)],
      [0, -0.076, -0.4, 0.044, 0.12, 0.16, WALNUT, tilt(-0.14)], [0, -0.079, -0.483, 0.046, 0.124, 0.012, BRASS, tilt(-0.14)], [-0.024, 0.026, 0.06, 0.006, 0.03, 0.12, 0x4a4c50], [-0.03, 0.058, 0.03, 0.006, 0.032, 0.014, 0x2a2c30, tilt(-0.3)],
      [-0.028, 0.046, 0.085, 0.008, 0.02, 0.018, 0x4a4c50], [0, -0.035, 0.02, 0.008, 0.012, 0.075, BRASS], [0, -0.03, 0.03, 0.004, 0.018, 0.004, 0x2a2c30],
      [0, 0.022, 0.5, 0.044, 0.05, 0.018, BRASS], [0, 0.022, 0.78, 0.042, 0.046, 0.018, BRASS], [0, 0.046, 1.0, 0.004, 0.008, 0.008, BRASS],
      [0, -0.012, 0.62, 0.008, 0.008, 0.82, 0x9aa0a6, null, 0, 1]],
    slide: -1, magSize: [0.006, 0.006, 0.42],
  },
  /* a matchlock: the slow match in the serpentine is lit all the time, and smoulders; pull the lever and it dips into the pan */
  arquebus: {
    id: 'arquebus', name: 'Arquebus', label: 'FIRE', hold: 'rifle', reloadKind: 'muzzle', gun: true, lock: 'match', delay: 0.3, misfire: 0.12,
    mag: 1, auto: false, gap: 0.7, power: 1.5, hp: 32, impulse: 30, spread: 0.02, kick: 0.07, ball: true, smoke: 1.5,
    reload: 9, loud: 163, mass: 4.2, half: [0.035, 0.09, 0.66], centre: 0.28, fore: [0, -0.04, 0.12], grip: [0, -0.035, -0.07], muzzle: [0, 0.03, 0.94], lockAt: [-0.03, 0.05, 0.09], matchAt: [-0.03, 0.09, 0.105], sound: 'musket',
    boxes: [[0, 0.03, 0.5, 0.03, 0.03, 0.88, 0x2e3033], [0, 0.008, 0.38, 0.042, 0.036, 0.7, OAK], [0, -0.016, -0.07, 0.036, 0.054, 0.18, OAK], [0, -0.072, -0.245, 0.04, 0.09, 0.28, OAK, tilt(-0.42)],
      [-0.026, 0.028, 0.07, 0.006, 0.032, 0.12, 0x5a5c60], [-0.03, 0.06, 0.08, 0.006, 0.05, 0.012, 0x6a6c70, tilt(-0.5)], [-0.03, 0.085, 0.1, 0.01, 0.012, 0.03, MATCH],
      [-0.03, 0.09, 0.115, 0.009, 0.009, 0.009, EMBER], [0, -0.05, 0.0, 0.008, 0.07, 0.012, 0x6a6c70, tilt(0.45)], [0, 0.03, 0.935, 0.036, 0.036, 0.02, 0x2e3033],
      [0, 0.05, 0.9, 0.004, 0.01, 0.008, 0x2e3033], [0, -0.012, 0.52, 0.008, 0.008, 0.74, 0x7a5a30, null, 0, 1]],
    slide: -1, magSize: [0.006, 0.006, 0.38],
  },
  /* a flintlock blunderbuss: a short brass barrel that flares at the mouth, loaded with a handful of shot that spreads */
  blunderbuss: {
    id: 'blunderbuss', name: 'Blunderbuss', label: 'FIRE', hold: 'rifle', reloadKind: 'muzzle', gun: true, lock: 'flint', delay: 0.12, misfire: 0.07,
    mag: 1, auto: false, gap: 0.6, power: 0.48, pellets: 14, pelletSpread: 0.07, hp: 10, impulse: 8, spread: 0.01, kick: 0.11, shot: true, smoke: 2.1,
    reload: 7, loud: 168, mass: 3.4, half: [0.04, 0.08, 0.46], centre: 0.16, fore: [0, -0.04, 0.11], grip: [0, -0.03, -0.07], muzzle: [0, 0.03, 0.64], lockAt: [-0.032, 0.048, 0.08], sound: 'blunderbuss',
    boxes: [[0, 0.03, 0.3, 0.036, 0.036, 0.52, BRASS], [0, 0.03, 0.57, 0.05, 0.05, 0.05, BRASS], [0, 0.03, 0.61, 0.066, 0.066, 0.04, BRASS], [0, 0.03, 0.636, 0.074, 0.074, 0.012, BRASS],
      [0, 0.004, 0.2, 0.046, 0.04, 0.36, WALNUT], [0, -0.012, -0.06, 0.036, 0.05, 0.17, WALNUT], [0, -0.046, -0.225, 0.046, 0.1, 0.3, WALNUT, tilt(-0.2)], [0, -0.076, -0.372, 0.048, 0.112, 0.012, BRASS, tilt(-0.2)],
      [-0.026, 0.026, 0.06, 0.006, 0.03, 0.11, 0x4a4c50], [-0.032, 0.058, 0.03, 0.006, 0.032, 0.014, 0x2a2c30, tilt(-0.3)], [-0.03, 0.046, 0.08, 0.008, 0.02, 0.018, 0x4a4c50],
      [0, -0.036, 0.02, 0.008, 0.012, 0.07, BRASS], [0, -0.012, 0.3, 0.008, 0.008, 0.4, 0x9aa0a6, null, 0, 1]],
    slide: -1, magSize: [0.006, 0.006, 0.3],
  },
  /* burning fuel thrown seven metres: a fuel canister under the wand, a pilot light at the nozzle */
  flamethrower: {
    id: 'flamethrower', name: 'Flamethrower', tag: 'Flamer', label: 'BURN', hold: 'rifle', gun: true, flame: true, mag: 100, auto: true, gap: 0.1, power: 0, hp: 0, impulse: 0, spread: 0, kick: 0.002,
    reload: 2.6, loud: 118, mass: 7.5, half: [0.05, 0.12, 0.44], centre: 0.12, grip: [0, -0.08, -0.04], muzzle: [0, 0.015, 0.66], sound: 'flame', range: 7,
    boxes: [[0, 0, 0, 0.062, 0.085, 0.3, 0x3d4134], [0, 0.015, 0.38, 0.036, 0.036, 0.46, 0x585c52], [0, 0.015, 0.62, 0.052, 0.052, 0.07, 0x2a2b2d],
      [0, 0.048, 0.57, 0.03, 0.02, 0.09, 0x9a9a92], [0, -0.07, 0.24, 0.03, 0.1, 0.04, 0x1d1e20, tilt(0.15)], [0, -0.08, -0.04, 0.03, 0.11, 0.046, 0x1d1e20, tilt(0.25)],
      [0, -0.01, -0.25, 0.046, 0.08, 0.18, 0x3d4134], [0, -0.05, 0.06, 0.02, 0.02, 0.13, 0x111214],
      [0, -0.105, 0.12, 0.09, 0.09, 0.22, 0xb33a26, null, 0, 1], [0, -0.105, 0.24, 0.04, 0.04, 0.025, 0x1d1e20, null, 0, 1]],
    slide: -1, magSize: [0.045, 0.045, 0.12],
  },
  /* liquid nitrogen thrown six metres as a freezing mist: it frosts whoever it reaches, part by part, and puts fire out */
  frostthrower: {
    id: 'frostthrower', name: 'Frost thrower', tag: 'Froster', label: 'FREEZE', hold: 'rifle', gun: true, frost: true, mag: 100, auto: true, gap: 0.1, power: 0, hp: 0, impulse: 0, spread: 0, kick: 0.002,
    reload: 2.6, loud: 104, mass: 7.2, half: [0.05, 0.12, 0.44], centre: 0.12, grip: [0, -0.08, -0.04], muzzle: [0, 0.015, 0.69], sound: 'frost', range: 6,
    boxes: [[0, 0, 0, 0.062, 0.085, 0.3, 0xd9dee2], [0, 0.015, 0.38, 0.036, 0.036, 0.46, 0x9ba7ae], [0, 0.015, 0.62, 0.052, 0.052, 0.07, 0x2a2b2d], [0, 0.015, 0.664, 0.058, 0.058, 0.02, 0xd4f1ff],
      [0, 0.048, 0.57, 0.03, 0.02, 0.09, 0x6fb6dc], [0, -0.07, 0.24, 0.03, 0.1, 0.04, 0x1d1e20, tilt(0.15)], [0, -0.08, -0.04, 0.03, 0.11, 0.046, 0x1d1e20, tilt(0.25)],
      [0, -0.01, -0.25, 0.046, 0.08, 0.18, 0xd9dee2], [0, -0.05, 0.06, 0.02, 0.02, 0.13, 0x111214],
      [0, -0.105, 0.12, 0.09, 0.09, 0.22, 0x2f86bf, null, 0, 1], [0, -0.105, 0.06, 0.094, 0.094, 0.014, 0xeaf6ff, null, 0, 1], [0, -0.105, 0.18, 0.094, 0.094, 0.014, 0xeaf6ff, null, 0, 1], [0, -0.105, 0.24, 0.04, 0.04, 0.025, 0x1d1e20, null, 0, 1]],
    slide: -1, magSize: [0.045, 0.045, 0.12],
  },
  /* ---- the string: an arrow, or a bolt, that you can watch go ---- */
  /*
   * A recurve bow. Hold the trigger to draw it (the longer, the harder it
   * throws), let go to loose; the next arrow comes from the quiver on the
   * back. Held in the left hand: the grip is its own origin.
   */
  bow: {
    id: 'bow', name: 'Bow', label: 'DRAW', hold: 'bow', gun: true, arrow: 'arrow', reloadKind: 'nock', quiver: true, mag: 1, auto: true, gap: 0.2, power: 2.2, hp: 0, impulse: 0, spread: 0.006, kick: 0.004,
    speed: 64, drawT: 0.85, reload: 0.85, loud: 64, mass: 1.1, half: [0.03, 0.62, 0.08], centre: 0, grip: [0, 0, 0], muzzle: [0.013, 0.024, 0.1], sound: 'bow',
    boxes: [[0, 0, 0, 0.032, 0.42, 0.046, 0x5b3a22], [0, 0.01, 0.006, 0.036, 0.11, 0.05, 0x2a1d14], [0.013, 0.03, 0.012, 0.008, 0.012, 0.04, 0x2a1d14],
      [0, 0.33, -0.04, 0.03, 0.272, 0.013, 0x26271f, tilt(-0.298)], [0, 0.53, -0.115, 0.027, 0.157, 0.011, 0x26271f, tilt(-0.464)], [0, 0.63, -0.14, 0.024, 0.063, 0.01, 0x26271f, tilt(0.32)],
      [0, -0.33, -0.04, 0.03, 0.272, 0.013, 0x26271f, tilt(0.298)], [0, -0.53, -0.115, 0.027, 0.157, 0.011, 0x26271f, tilt(0.464)], [0, -0.63, -0.14, 0.024, 0.063, 0.01, 0x26271f, tilt(-0.32)]],
    string: { up: [0, 0.645, -0.14], down: [0, -0.645, -0.14], rest: -0.14, pull: 0.55, y: 0.02 },
    slide: -1, magSize: [0.004, 0.37, 0.004],
  },
  /* a crossbow: a bolt on a trigger, flat and fast, and then the string hauled back to the latch by hand */
  crossbow: {
    id: 'crossbow', name: 'Crossbow', label: 'FIRE', hold: 'rifle', gun: true, arrow: 'bolt', reloadKind: 'span', mag: 1, auto: false, gap: 0.4, power: 2.8, hp: 0, impulse: 0, spread: 0.003, kick: 0.012,
    speed: 96, reload: 3.4, loud: 82, mass: 3.3, half: [0.3, 0.06, 0.38], centre: 0.09, grip: [0, -0.07, -0.06], fore: [0, -0.035, 0.2], muzzle: [0, 0.04, 0.46], sound: 'crossbow',
    boxes: [[0, -0.02, -0.28, 0.04, 0.1, 0.22, WALNUT, tilt(-0.1)], [0, 0, 0.1, 0.046, 0.05, 0.62, WALNUT], [0, 0.027, 0.17, 0.018, 0.006, 0.5, 0x2a2c30],
      [0, -0.075, -0.06, 0.03, 0.1, 0.042, GRIP, tilt(0.3)], [0, -0.04, 0.0, 0.006, 0.022, 0.05, DARK], [0, 0.038, 0.0, 0.032, 0.016, 0.03, 0x15161a],
      [0.17, 0.03, 0.39, 0.3, 0.026, 0.034, 0x2a2c30, [0, -0.06, 0, 0.998]], [-0.17, 0.03, 0.39, 0.3, 0.026, 0.034, 0x2a2c30, [0, 0.06, 0, 0.998]], [0, 0.03, 0.405, 0.06, 0.05, 0.05, 0x15161a],
      [0, -0.01, 0.47, 0.12, 0.012, 0.012, 0x3a3c40], [0.06, -0.035, 0.47, 0.012, 0.06, 0.012, 0x3a3c40], [-0.06, -0.035, 0.47, 0.012, 0.06, 0.012, 0x3a3c40], [0, 0.062, 0.05, 0.006, 0.03, 0.01, 0x15161a]],
    string: { left: [0.32, 0.032, 0.36], right: [-0.32, 0.032, 0.36], rest: 0.37, latch: 0.012, y: 0.038 },
    slide: -1, magSize: [0.006, 0.006, 0.19],
  },
  /* two barbed probes on seven metres of wire: no wound to speak of, and five seconds in which no muscle answers */
  taser: {
    id: 'taser', name: 'Taser', label: 'TASE', hold: 'pistol', gun: true, taser: true, mag: 2, auto: false, gap: 0.7, power: 0, hp: 0, impulse: 0, spread: 0.008, kick: 0.006,
    reload: 1.5, loud: 92, mass: 0.45, half: [0.02, 0.06, 0.1], centre: 0.03, grip: [0, -0.05, -0.02], muzzle: [0, 0.02, 0.135], sound: 'tasershot', range: 7.5, cycle: 5,
    boxes: [[0, 0.02, 0.03, 0.036, 0.052, 0.16, YELLOW], [0, -0.056, -0.02, 0.03, 0.105, 0.046, 0x1d1e22, tilt(0.2)], [0, -0.018, 0.03, 0.008, 0.028, 0.05, 0x1d1e22],
      [0, 0.05, 0, 0.012, 0.012, 0.03, 0x17181b], [0, 0.02, 0.118, 0.032, 0.046, 0.03, 0x17181b, tilt(0), 0, 1]],
    slide: -1, magSize: [0.015, 0.022, 0.015],
  },
  /* not weapons, but picked up, carried and dropped like them */
  cuffs: {
    id: 'cuffs', name: 'Handcuffs', tag: 'Cuffs', label: 'CUFF', hold: 'none', tool: true, cuffs: true, mass: 0.35, half: [0.085, 0.014, 0.04], centre: 0,
    boxes: [[0.045, 0, 0, 0.07, 0.016, 0.075, STEEL], [-0.045, 0, 0, 0.07, 0.016, 0.075, STEEL], [0, 0, 0, 0.03, 0.008, 0.014, 0x8d9197], [0.045, 0, 0, 0.04, 0.02, 0.045, 0x26282c], [-0.045, 0, 0, 0.04, 0.02, 0.045, 0x26282c]],
  },
  /* one dose of poison, in a syringe: a jab into somebody, and it goes to work over the next minute or two */
  syringe: {
    id: 'syringe', name: 'Poison syringe', tag: 'Syringe', label: 'INJECT', hold: 'none', tool: true, syringe: true, mass: 0.05, half: [0.01, 0.01, 0.08], centre: 0, mag: 1,
    boxes: [[0, 0, 0, 0.018, 0.018, 0.075, 0xd9e2e6], [0, 0, 0.005, 0.012, 0.012, 0.06, 0x9ac93c], [0, 0, -0.05, 0.008, 0.008, 0.035, 0xeceff1], [0, 0, -0.07, 0.026, 0.006, 0.006, 0xeceff1],
      [0, 0, 0.045, 0.006, 0.006, 0.014, 0xc8cdd0], [0, 0, 0.07, 0.0022, 0.0022, 0.04, 0xb8bec4]],
  },
  /* a coil of rope: TIE one end to something, then the other end to something else */
  rope: {
    id: 'rope', name: 'Rope', tag: 'Rope', label: 'TIE', hold: 'none', tool: true, rope: true, mass: 0.8, half: [0.08, 0.03, 0.08], centre: 0,
    boxes: [[0.0680, -0.012, 0.0000, 0.026, 0.024, 0.058, 0xa88a5c, [0, -0.00000, 0, 1.00000]], [0.0481, -0.012, 0.0481, 0.026, 0.024, 0.058, 0xa88a5c, [0, -0.38268, 0, 0.92388]], [0.0000, -0.012, 0.0680, 0.026, 0.024, 0.058, 0xa88a5c, [0, -0.70711, 0, 0.70711]], [-0.0481, -0.012, 0.0481, 0.026, 0.024, 0.058, 0xa88a5c, [0, -0.92388, 0, 0.38268]], [-0.0680, -0.012, 0.0000, 0.026, 0.024, 0.058, 0xa88a5c, [0, -1.00000, 0, 0.00000]], [-0.0481, -0.012, -0.0481, 0.026, 0.024, 0.058, 0xa88a5c, [0, -0.92388, 0, -0.38268]], [-0.0000, -0.012, -0.0680, 0.026, 0.024, 0.058, 0xa88a5c, [0, -0.70711, 0, -0.70711]], [0.0481, -0.012, -0.0481, 0.026, 0.024, 0.058, 0xa88a5c, [0, -0.38268, 0, -0.92388]], [0.0517, 0.012, 0.0214, 0.026, 0.024, 0.048, 0x9a7e52, [0, -0.19509, 0, 0.98079]], [0.0214, 0.012, 0.0517, 0.026, 0.024, 0.048, 0x9a7e52, [0, -0.55557, 0, 0.83147]], [-0.0214, 0.012, 0.0517, 0.026, 0.024, 0.048, 0x9a7e52, [0, -0.83147, 0, 0.55557]], [-0.0517, 0.012, 0.0214, 0.026, 0.024, 0.048, 0x9a7e52, [0, -0.98079, 0, 0.19509]], [-0.0517, 0.012, -0.0214, 0.026, 0.024, 0.048, 0x9a7e52, [0, -0.98079, 0, -0.19509]], [-0.0214, 0.012, -0.0517, 0.026, 0.024, 0.048, 0x9a7e52, [0, -0.83147, 0, -0.55557]], [0.0214, 0.012, -0.0517, 0.026, 0.024, 0.048, 0x9a7e52, [0, -0.55557, 0, -0.83147]], [0.0517, 0.012, -0.0214, 0.026, 0.024, 0.048, 0x9a7e52, [0, -0.19509, 0, -0.98079]], [0.06, -0.03, 0.06, 0.02, 0.02, 0.09, 0xa88a5c, [0, 0.38268, 0, 0.92388]]],
  },
  /* a reel of extension cord: WIRE one thing, then another; whatever a running generator is wired to has power */
  wire: {
    id: 'wire', name: 'Wire', tag: 'Wire', label: 'WIRE', hold: 'none', tool: true, rope: true, wire: true, mass: 0.6, half: [0.075, 0.03, 0.075], centre: 0,
    boxes: [[0.0620, -0.012, 0.0000, 0.018, 0.018, 0.052, 0xd36a1f, [0, -0.00000, 0, 1.00000]], [0.0438, -0.012, 0.0438, 0.018, 0.018, 0.052, 0xd36a1f, [0, -0.38268, 0, 0.92388]], [0.0000, -0.012, 0.0620, 0.018, 0.018, 0.052, 0xd36a1f, [0, -0.70711, 0, 0.70711]], [-0.0438, -0.012, 0.0438, 0.018, 0.018, 0.052, 0xd36a1f, [0, -0.92388, 0, 0.38268]], [-0.0620, -0.012, 0.0000, 0.018, 0.018, 0.052, 0xd36a1f, [0, -1.00000, 0, 0.00000]], [-0.0438, -0.012, -0.0438, 0.018, 0.018, 0.052, 0xd36a1f, [0, -0.92388, 0, -0.38268]], [-0.0000, -0.012, -0.0620, 0.018, 0.018, 0.052, 0xd36a1f, [0, -0.70711, 0, -0.70711]], [0.0438, -0.012, -0.0438, 0.018, 0.018, 0.052, 0xd36a1f, [0, -0.38268, 0, -0.92388]], [0.0480, 0.012, 0.0199, 0.018, 0.018, 0.044, 0xc25e18, [0, -0.19509, 0, 0.98079]], [0.0199, 0.012, 0.0480, 0.018, 0.018, 0.044, 0xc25e18, [0, -0.55557, 0, 0.83147]], [-0.0199, 0.012, 0.0480, 0.018, 0.018, 0.044, 0xc25e18, [0, -0.83147, 0, 0.55557]], [-0.0480, 0.012, 0.0199, 0.018, 0.018, 0.044, 0xc25e18, [0, -0.98079, 0, 0.19509]], [-0.0480, 0.012, -0.0199, 0.018, 0.018, 0.044, 0xc25e18, [0, -0.98079, 0, -0.19509]], [-0.0199, 0.012, -0.0480, 0.018, 0.018, 0.044, 0xc25e18, [0, -0.83147, 0, -0.55557]], [0.0199, 0.012, -0.0480, 0.018, 0.018, 0.044, 0xc25e18, [0, -0.55557, 0, -0.83147]], [0.0480, 0.012, -0.0199, 0.018, 0.018, 0.044, 0xc25e18, [0, -0.19509, 0, -0.98079]], [0, 0, 0, 0.05, 0.03, 0.05, 0x24262a], [0.07, 0, 0.05, 0.03, 0.02, 0.026, 0x1c1d20], [0.083, 0, 0.05, 0.006, 0.004, 0.016, 0xc9b061]],
  },
  /* an officer's fingerprint scanner: a glass plate, a screen, a body; it reads prints off skin */
  scanner: {
    id: 'scanner', name: 'Fingerprint scanner', tag: 'Scanner', label: 'SCAN', hold: 'none', tool: true, scanner: true, mass: 0.3, half: [0.036, 0.013, 0.07], centre: 0,
    boxes: [[0, 0, 0, 0.072, 0.024, 0.136, 0x1e2024], [0, 0.0125, 0.025, 0.052, 0.003, 0.058, 0x2f6f9c], [0, 0.0125, -0.04, 0.034, 0.003, 0.024, 0x9aa3ab], [0, -0.004, 0.072, 0.05, 0.012, 0.012, 0x15171a]],
  },
  /* a flashlight: held up and pointed where you look; FIRE turns it on and off (see Torches for its light) */
  flashlight: {
    id: 'flashlight', name: 'Flashlight', tag: 'Flashlight', label: 'LIGHT', hold: 'pistol', tool: true, torch: true, mass: 0.4,
    half: [0.024, 0.024, 0.12], centre: 0, grip: [0, -0.012, -0.045], muzzle: [0, 0, 0.126],
    boxes: [[0, 0, -0.035, 0.032, 0.032, 0.17, 0x17181b], [0, 0, 0.082, 0.047, 0.047, 0.07, 0x26282d], [0, 0, 0.12, 0.04, 0.04, 0.006, 0xfff3d2], [0, 0.019, -0.005, 0.012, 0.007, 0.022, 0x8a8e94]],
  },
  helmet: {
    id: 'helmet', name: 'Light helmet', wear: 'helmet', mass: 1.2, half: [0.125, 0.085, 0.14], centre: 0,
    boxes: [[0, 0.03, 0, 0.24, 0.1, 0.26, VEST], [0, -0.04, -0.115, 0.24, 0.09, 0.03, VEST], [0.11, -0.03, -0.02, 0.022, 0.08, 0.19, VEST], [-0.11, -0.03, -0.02, 0.022, 0.08, 0.19, VEST], [0, 0, 0.14, 0.2, 0.02, 0.04, 0x1c1e22]],
  },
  vest: {
    id: 'vest', name: 'Light vest', wear: 'vest', mass: 2.4, half: [0.2, 0.06, 0.25], centre: 0,
    boxes: [[0, 0, 0.08, 0.38, 0.1, 0.3, VEST], [0, 0, -0.15, 0.31, 0.09, 0.16, VEST], [0.13, 0.03, 0.2, 0.07, 0.05, 0.1, 0x1c1e22], [-0.13, 0.03, 0.2, 0.07, 0.05, 0.1, 0x1c1e22]],
  },
  /* olive drab, long enough to come down over the hips */
  vestM: {
    id: 'vestM', name: 'Medium vest', wear: 'vest', armour: 'medium', mass: 4.2, half: [0.21, 0.065, 0.3], centre: 0,
    boxes: [[0, 0, 0.06, 0.4, 0.11, 0.34, 0x3d4232], [0, 0, -0.2, 0.36, 0.1, 0.17, 0x3d4232], [0.13, 0.035, 0.24, 0.08, 0.05, 0.1, 0x31352a], [-0.13, 0.035, 0.24, 0.08, 0.05, 0.1, 0x31352a],
      [0, 0.057, 0.12, 0.3, 0.008, 0.014, 0x55513f], [0, 0.057, 0.06, 0.3, 0.008, 0.014, 0x55513f], [0, 0.057, 0, 0.3, 0.008, 0.014, 0x55513f], [0, 0.03, -0.13, 0.41, 0.06, 0.03, 0x55513f]],
  },
  /* a black plate carrier: heavy, with the plates in it */
  vestS: {
    id: 'vestS', name: 'S.W.A.T. vest', wear: 'vest', armour: 'swat', mass: 9.5, half: [0.22, 0.08, 0.3], centre: 0,
    boxes: [[0, 0, 0.04, 0.4, 0.12, 0.36, 0x15171a], [0, 0.07, 0.06, 0.26, 0.03, 0.27, 0x22252a], [-0.08, 0.075, -0.17, 0.065, 0.045, 0.11, 0x22252a], [0, 0.075, -0.17, 0.065, 0.045, 0.11, 0x22252a],
      [0.08, 0.075, -0.17, 0.065, 0.045, 0.11, 0x22252a], [0, 0, -0.22, 0.34, 0.1, 0.14, 0x15171a], [0.06, 0.087, 0.15, 0.1, 0.006, 0.03, 0xe9e9e4]],
  },
  helmetM: {
    id: 'helmetM', name: 'Medium helmet', wear: 'helmet', armour: 'medium', mass: 1.5, half: [0.13, 0.09, 0.145], centre: 0,
    boxes: [[0, 0.03, 0, 0.25, 0.1, 0.27, 0x3d4232], [0, -0.04, -0.12, 0.25, 0.1, 0.03, 0x3d4232], [0.115, -0.04, -0.016, 0.026, 0.1, 0.22, 0x3d4232], [-0.115, -0.04, -0.016, 0.026, 0.1, 0.22, 0x3d4232],
      [0, 0, 0.135, 0.23, 0.03, 0.05, 0x3d4232], [0, -0.005, 0, 0.26, 0.018, 0.278, 0x31352a]],
  },
  helmetS: {
    id: 'helmetS', name: 'S.W.A.T. helmet', wear: 'helmet', armour: 'swat', mass: 2.3, half: [0.13, 0.09, 0.15], centre: 0,
    boxes: [[0, 0.035, 0, 0.25, 0.1, 0.27, 0x15171a], [0, -0.035, -0.12, 0.25, 0.1, 0.03, 0x15171a], [0.115, -0.03, -0.02, 0.024, 0.08, 0.2, 0x15171a], [-0.115, -0.03, -0.02, 0.024, 0.08, 0.2, 0x15171a],
      [0.13, -0.06, -0.006, 0.034, 0.06, 0.074, 0x2a2c30], [-0.13, -0.06, -0.006, 0.034, 0.06, 0.074, 0x2a2c30], [0, -0.05, 0.145, 0.236, 0.16, 0.01, 0x8fa6b8], [0, 0.04, 0.14, 0.064, 0.036, 0.022, 0x22252a]],
  },
  /* guards for the arms, the legs and the neck: a pair of sleeves, a pair of long pads, a collar */
  armsL: {
    id: 'armsL', name: 'Light arm guards', tag: 'Arm guards', wear: 'arms', armour: 'light', mass: 1.0, half: [0.13, 0.05, 0.17], centre: 0,
    boxes: [[0.065, 0, 0.07, 0.11, 0.09, 0.2, VEST], [-0.065, 0, 0.07, 0.11, 0.09, 0.2, VEST], [0.065, 0, -0.1, 0.1, 0.085, 0.14, VEST], [-0.065, 0, -0.1, 0.1, 0.085, 0.14, VEST],
      [0.065, 0.047, 0.07, 0.112, 0.008, 0.016, 0x3a3d42], [-0.065, 0.047, 0.07, 0.112, 0.008, 0.016, 0x3a3d42]],
  },
  armsM: {
    id: 'armsM', name: 'Medium arm guards', tag: 'Arm guards', wear: 'arms', armour: 'medium', mass: 1.9, half: [0.14, 0.06, 0.19], centre: 0,
    boxes: [[0.068, 0, 0.08, 0.12, 0.1, 0.22, 0x3d4232], [-0.068, 0, 0.08, 0.12, 0.1, 0.22, 0x3d4232], [0.068, 0, -0.11, 0.11, 0.095, 0.15, 0x3d4232], [-0.068, 0, -0.11, 0.11, 0.095, 0.15, 0x3d4232],
      [0.068, 0.055, -0.02, 0.1, 0.02, 0.06, 0x31352a], [-0.068, 0.055, -0.02, 0.1, 0.02, 0.06, 0x31352a], [0.068, 0.052, 0.08, 0.122, 0.008, 0.016, 0x55513f], [-0.068, 0.052, 0.08, 0.122, 0.008, 0.016, 0x55513f]],
  },
  legsL: {
    id: 'legsL', name: 'Light leg guards', tag: 'Leg guards', wear: 'legs', armour: 'light', mass: 1.6, half: [0.16, 0.05, 0.26], centre: 0,
    boxes: [[0.08, 0, 0.1, 0.14, 0.09, 0.3, VEST], [-0.08, 0, 0.1, 0.14, 0.09, 0.3, VEST], [0.08, 0, -0.15, 0.12, 0.085, 0.2, VEST], [-0.08, 0, -0.15, 0.12, 0.085, 0.2, VEST],
      [0.08, 0.04, -0.03, 0.12, 0.03, 0.06, 0x1c1e22], [-0.08, 0.04, -0.03, 0.12, 0.03, 0.06, 0x1c1e22]],
  },
  legsM: {
    id: 'legsM', name: 'Medium leg guards', tag: 'Leg guards', wear: 'legs', armour: 'medium', mass: 2.9, half: [0.17, 0.06, 0.28], centre: 0,
    boxes: [[0.085, 0, 0.11, 0.15, 0.1, 0.32, 0x3d4232], [-0.085, 0, 0.11, 0.15, 0.1, 0.32, 0x3d4232], [0.085, 0, -0.16, 0.13, 0.095, 0.22, 0x3d4232], [-0.085, 0, -0.16, 0.13, 0.095, 0.22, 0x3d4232],
      [0.085, 0.05, -0.03, 0.13, 0.04, 0.08, 0x31352a], [-0.085, 0.05, -0.03, 0.13, 0.04, 0.08, 0x31352a], [0.085, 0.052, 0.11, 0.152, 0.008, 0.018, 0x55513f], [-0.085, 0.052, 0.11, 0.152, 0.008, 0.018, 0x55513f]],
  },
  neckL: {
    id: 'neckL', name: 'Light neck guard', tag: 'Neck guard', wear: 'neck', armour: 'light', mass: 0.4, half: [0.1, 0.04, 0.1], centre: 0,
    boxes: [[0, 0, 0.075, 0.2, 0.07, 0.03, VEST], [0, 0, -0.075, 0.2, 0.07, 0.03, VEST], [0.085, 0, 0, 0.03, 0.07, 0.12, VEST], [-0.085, 0, 0, 0.03, 0.07, 0.12, VEST]],
  },
  neckM: {
    id: 'neckM', name: 'Medium neck guard', tag: 'Neck guard', wear: 'neck', armour: 'medium', mass: 0.8, half: [0.11, 0.05, 0.11], centre: 0,
    boxes: [[0, 0, 0.08, 0.22, 0.09, 0.035, 0x3d4232], [0, 0, -0.08, 0.22, 0.09, 0.035, 0x3d4232], [0.09, 0, 0, 0.035, 0.09, 0.13, 0x3d4232], [-0.09, 0, 0, 0.035, 0.09, 0.13, 0x3d4232],
      [0, 0.01, 0.1, 0.15, 0.08, 0.02, 0x31352a]],
  },
};

/** Turns three perpendicular unit vectors (where a thing's own X, Y and Z end up) into a rotation. */
function basis(ex, ey, ez) {
  const m00 = ex[0], m10 = ex[1], m20 = ex[2], m01 = ey[0], m11 = ey[1], m21 = ey[2], m02 = ez[0], m12 = ez[1], m22 = ez[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) { const k = Math.sqrt(tr + 1) * 2; return [(m21 - m12) / k, (m02 - m20) / k, (m10 - m01) / k, 0.25 * k]; }
  if (m00 > m11 && m00 > m22) { const k = Math.sqrt(1 + m00 - m11 - m22) * 2; return [0.25 * k, (m01 + m10) / k, (m02 + m20) / k, (m21 - m12) / k]; }
  if (m11 > m22) { const k = Math.sqrt(1 + m11 - m00 - m22) * 2; return [(m01 + m10) / k, 0.25 * k, (m12 + m21) / k, (m02 - m20) / k]; }
  const k = Math.sqrt(1 + m22 - m00 - m11) * 2; return [(m02 + m20) / k, (m12 + m21) / k, 0.25 * k, (m10 - m01) / k];
}
const H = Math.SQRT1_2;
const slant = (a) => { const d = [Math.sin(a), -Math.cos(a), 0]; return basis([0, 0, 1], [d[1], -d[0], 0], d); };
const slantUp = (a) => { const d = [Math.sin(a), Math.cos(a), 0]; return basis([0, 0, -1], [-d[1], d[0], 0], d); };
/** A bow's length (its own Y) slanted across the back, its face (its own Z) turned out from the body. */
const slung = (a) => basis([-Math.cos(a), Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, -1]);
/**
 * Where each weapon rides when it is not in the hand: which part of the body,
 * where on it (metres, for someone of average size), which way it lies, and
 * how the right hand gets there. +X is the wearer's left.
 */
export const MOUNT = {
  m1911: { part: P.PELVIS, pos: [-0.192, 0.035, 0.03], q: [H, 0, 0, H], reach: 'hip', dur: 0.46, word: 'holster' },       // muzzle down on the right hip
  glock: { part: P.CHEST, pos: [0.15, -0.09, 0.0], q: [0, 1, 0, 0], reach: 'cross', dur: 0.5, word: 'shoulder holster' },   // under the left arm, muzzle back
  knife: { part: P.PELVIS, pos: [0.186, 0.03, 0.02], q: [H, 0, 0, H], reach: 'cross', dur: 0.52, word: 'sheath' },        // blade down on the left hip
  machete: { part: P.CHEST, pos: [-0.11, 0.12, -0.135], q: slant(0.5), reach: 'back', dur: 0.66, word: 'back' },          // across the back, handle at the right shoulder
  ak47: { part: P.CHEST, pos: [0.02, -0.02, -0.15], q: slantUp(0.62), reach: 'back', dur: 0.7, word: 'back' },            // slung, muzzle over the left shoulder
  m4a1: { part: P.CHEST, pos: [0.02, -0.02, -0.15], q: slantUp(0.62), reach: 'back', dur: 0.7, word: 'back' },
  ar15: { part: P.CHEST, pos: [0.02, -0.03, -0.15], q: slantUp(0.6), reach: 'back', dur: 0.72, word: 'back' },
  taser: { part: P.PELVIS, pos: [0.125, 0.035, 0.112], q: [H, 0, 0, H], reach: 'cross', dur: 0.5, word: 'holster' },      // cross-draw, front of the left hip
  cuffs: { part: P.PELVIS, pos: [0.05, 0.03, -0.118], q: [H, 0, 0, H], reach: 'hip', dur: 0.4, word: 'belt' },
  scanner: { part: P.PELVIS, pos: [-0.118, 0.03, 0.112], q: [H, 0, 0, H], reach: 'hip', dur: 0.4, word: 'belt' },              // front of the right hip
  flashlight: { part: P.PELVIS, pos: [0.118, 0.03, 0.11], q: [H, 0, 0, H], reach: 'hip', dur: 0.4, word: 'belt' },            // front of the left hip
  f1: { part: P.PELVIS, pos: [0.13, 0.05, 0.05], q: [0, 0, 0, 1], reach: 'hip', dur: 0.35, word: 'belt' },                       // hung on the belt, at the left
  rpg7: { part: P.CHEST, pos: [0.0, -0.02, -0.18], q: slantUp(0.6), reach: 'back', dur: 0.9, word: 'back' },                    // slung across the back
  syringe: { part: P.PELVIS, pos: [-0.17, 0.06, 0.08], q: [H, 0, 0, H], reach: 'hip', dur: 0.35, word: 'pocket' },            // in a pocket
  rope: { part: P.PELVIS, pos: [0.16, 0.0, -0.11], q: [H, 0, 0, H], reach: 'hip', dur: 0.4, word: 'belt' },                  // a coil hung on the belt
  wire: { part: P.PELVIS, pos: [-0.16, 0.0, -0.11], q: [H, 0, 0, H], reach: 'hip', dur: 0.4, word: 'belt' },
  flamethrower: { part: P.CHEST, pos: [-0.01, -0.03, -0.17], q: slantUp(0.6), reach: 'back', dur: 0.8, word: 'back' },
  frostthrower: { part: P.CHEST, pos: [-0.01, -0.03, -0.17], q: slantUp(0.6), reach: 'back', dur: 0.8, word: 'back' },
  bow: { part: P.CHEST, pos: [0.03, 0.02, -0.17], q: slung(0.55), reach: 'back', dur: 0.75, word: 'back' },                    // across the back, the string outward
  crossbow: { part: P.CHEST, pos: [0.02, -0.03, -0.17], q: slantUp(0.62), reach: 'back', dur: 0.8, word: 'back' },
  musket: { part: P.CHEST, pos: [0.02, -0.04, -0.15], q: slantUp(0.66), reach: 'back', dur: 0.8, word: 'back' },            // slung, the long barrel up over the left shoulder
  arquebus: { part: P.CHEST, pos: [0.02, -0.04, -0.15], q: slantUp(0.64), reach: 'back', dur: 0.8, word: 'back' },
  blunderbuss: { part: P.CHEST, pos: [0.02, -0.03, -0.15], q: slantUp(0.58), reach: 'back', dur: 0.72, word: 'back' },
  sword: { part: P.PELVIS, pos: [0.2, 0.02, 0.0], q: [0.866, 0, 0, 0.5], reach: 'cross', dur: 0.6, word: 'scabbard' },        // on the left hip, point down and back
  crowbar: { part: P.PELVIS, pos: [-0.15, 0.02, -0.12], q: [H, 0, 0, H], reach: 'hip', dur: 0.48, word: 'belt' },              // hooked through the belt at the back
  l96a1: { part: P.CHEST, pos: [0.02, -0.04, -0.16], q: slantUp(0.64), reach: 'back', dur: 0.85, word: 'back' },             // slung, the scope outward
  mossberg: { part: P.CHEST, pos: [0.02, -0.03, -0.15], q: slantUp(0.6), reach: 'back', dur: 0.72, word: 'back' },
};

const _a = [0, 0, 0], _b = [0, 0, 0], _c = [0, 0, 0], _hit = [0, 0, 0, 0, 0, 0, 0], _n = [0, 0, 0];
/**
 * A bow's quiver, worn on the back by whoever has the bow: its boxes in the
 * chest's own space (x, y, z, w, h, l, colour, turn), slung so the arrows
 * come over the right shoulder.
 */
const QUIVER = (() => {
  const az = 0.38, ax = -0.22, sz = Math.sin(az / 2), cz = Math.cos(az / 2), sx = Math.sin(ax / 2), cx = Math.cos(ax / 2);
  const q = [cz * sx, sz * sx, sz * cx, cz * cx];            // about X (away from the back), then about Z (the top toward the right)
  const at = [-0.1, 0.04, -0.15];
  const W = 0x9a7448, R = 0xc63a26, F = 0xece6d6, L = 0x4b2f1c, D = 0x2a1a10;
  const parts = [[0, 0, 0, 0.085, 0.48, 0.085, L], [0, 0.24, 0, 0.094, 0.022, 0.094, D], [0, -0.24, 0, 0.094, 0.026, 0.094, D], [0, 0.02, 0.045, 0.024, 0.4, 0.006, D],
    [0.022, 0.275, 0.018, 0.008, 0.06, 0.008, W], [-0.02, 0.275, 0.022, 0.008, 0.06, 0.008, W], [0.018, 0.275, -0.022, 0.008, 0.06, 0.008, W], [-0.022, 0.275, -0.016, 0.008, 0.06, 0.008, W],
    [0.022, 0.33, 0.018, 0.002, 0.075, 0.03, R], [-0.02, 0.33, 0.022, 0.03, 0.075, 0.002, F], [0.018, 0.33, -0.022, 0.002, 0.075, 0.03, F], [-0.022, 0.33, -0.016, 0.03, 0.075, 0.002, R]];
  return parts.map((b) => { const r = rotv(q, b[0], b[1], b[2], [0, 0, 0]); return [at[0] + r[0], at[1] + r[1], at[2] + r[2], b[3], b[4], b[5], b[6], q]; });
})();

const NONE = [];
/** How soft the handcuffs' link is while the wrists are still apart (XPBD compliance). */
const CUFF_SLACK = 4e-4;

export class Weapons {
  constructor(game) {
    this.game = game;
    this.items = [];
    this.inventory = [];               // what the player is carrying besides their hands
    this.current = -1;                 // index into inventory, or -1 for fists
    this.combo = 0; this.lastAttack = -9; this.choice = -1;
    this.near = null;                  // a weapon on the ground within reach
    this.tracers = [];
    this.casings = [];
    this.cool = 0; this.heat = 0;
    this.lastMove = '';
    this.assist = null;
    this.lastItem = null;              // what the player last had out, for DRAW
    this.stats = { exits: 0, through: 0, voxHits: 0, chops: 0 };
  }

  /** Seconds left of the player's reload. */
  get reloading() { const r = this.game.player.reload; return r ? r.dur - r.t : 0; }

  get equipped() { return this.current >= 0 ? this.inventory[this.current] : null; }
  get def() { const e = this.equipped; return e ? e.def : WEAPONS.fists; }

  /* -------------------------------- objects ------------------------------- */

  /** Makes a weapon and drops it at a point. */
  spawn(type, x, y, z) {
    const def = WEAPONS[type];
    if (!def || type === 'fists') return null;
    if (this.items.length >= 24) {
      const old = this.items.find((i) => !i.holder && !this.inventory.includes(i) && !i.mirror);
      if (old) this.remove(old);
    }
    const item = this._make(type);
    item.px = x; item.py = y; item.pz = z;
    this._toGround(item, x, y, z, rand(-3, 3), [rand(-1, 1), 1, rand(-1, 1)]);
    return item;
  }

  _make(type) {
    const g = this.game, def = WEAPONS[type];
    const item = { type, def, body: null, island: null, prop: null, holder: null, ammo: def.mag || 0, bloody: 0, inst: def.boxes.map(() => g.boxes.alloc()),
      px: 0, py: 0, pz: 0, q: [0, 0, 0, 1], cool: 0, magOut: false, slide: 0, spots: [] };
    // the flat faces blood can land on: every box of the model that sits square to it
    if (!def.wear) {
      item.skin = [];
      for (const b of def.boxes) if (!b[7] && (def.gun ? b[5] > 0.1 : b[8])) item.skin.push(new Surface(item, b));
      item.reach2 = (def.half[2] * 2 + 0.2) ** 2;
    }
    this._paint(item);
    // what moves on a bow or a crossbow: the string, the arrow (or bolt) on it, and a bow's quiver of arrows
    if (def.string) { item.str = [g.boxes.alloc(), g.boxes.alloc()]; for (const i of item.str) g.boxes.colorHex(i, def.hold === 'bow' ? 0xe9e3cf : 0x2b2b2b); item.draw = 0; item.cocked = true; }
    if (def.arrow) { const K = ARROW_KINDS[def.arrow]; item.nocked = K.boxes.map((b) => { const i = g.boxes.alloc(); g.boxes.colorHex(i, b[6]); return i; }); }
    if (def.quiver) item.quiv = QUIVER.map((b) => { const i = g.boxes.alloc(); g.boxes.colorHex(i, b[6]); return i; });
    this.items.push(item);
    return item;
  }
  /** The boxes an item has besides its model. */
  _extra(item) { return [...(item.str || NONE), ...(item.nocked || NONE), ...(item.quiv || NONE)]; }

  /** Puts a weapon straight on to somebody: in its holster, or in the hand. */
  give(human, type, inHand = false) {
    if (!WEAPONS[type] || type === 'fists' || WEAPONS[type].wear) return null;
    if (human.cuffed) return null;
    const item = this._make(type);
    item.holder = human;
    if (human.isPlayer) {
      this.inventory.push(item);
      if (inHand) { this.current = this.inventory.length - 1; this._sync(); } else this.game.ui?.weaponsChanged();
    } else {
      (human.kit || (human.kit = [])).push(item);
      if (inHand) human.weapon = item;
    }
    return item;
  }

  /** Everything this person has on them. */
  kit(human) { return human.isPlayer ? this.inventory : human.kit || NONE; }

  _paint(item) {
    const g = this.game, red = rgb(0x6e0808);
    item.def.boxes.forEach((b, i) => {
      const c = rgb(b[6]);
      const k = b[8] ? item.bloody * 0.85 : 0;
      g.boxes.color(item.inst[i], lerp(c[0], red[0], k), lerp(c[1], red[1], k), lerp(c[2], red[2], k));
    });
  }

  _toGround(item, x, y, z, yaw = 0, vel = null) {
    const g = this.game, d = item.def;
    const body = new Body({ hx: d.half[0], hy: d.half[1], hz: d.half[2], mass: d.mass, x, y, z, shape: 1, kind: 'weapon', friction: 0.8, angDamp: 1.2, bounce: 0.15, inertiaFloor: 0.004 });
    body.qy = Math.sin(yaw / 2); body.qw = Math.cos(yaw / 2);
    // lying on its side is how a dropped thing ends up
    if (vel) { body.vx = vel[0]; body.vy = vel[1]; body.vz = vel[2]; body.wx = rand(-5, 5); body.wz = rand(-5, 5); body.wy = rand(-3, 3); }
    const island = new Island(null); island.add(body);
    g.world.addIsland(island);
    item.body = body; item.island = island; item.holder = null;
    item.prop = { kind: 'weapon', body, island, item };
    body.owner = item.prop;
    g.props.push(item.prop);
    // on somebody else's server, what we drop is theirs to keep
    if (g.mirror && !item.mirror) g.mp?.shared?.handOff('item', item);
  }

  _offGround(item) {
    const g = this.game;
    if (!item.body) return;
    const i = g.props.indexOf(item.prop);
    if (i >= 0) g.props.splice(i, 1);
    g.world.removeIsland(item.island);
    g.gore.clearBody(item.body);
    item.body = null; item.island = null; item.prop = null;
  }

  /** A person is gone for good: so is what they were carrying. */
  forget(human) {
    if (human.isPlayer) return;
    for (const it of (human.kit || NONE).slice()) this.remove(it);
    human.kit = null; human.weapon = null;
    if (human.cuffed) { const c = human.cuffed; this.game.world.removeJoint(c.joint); c.item.wornBy = null; human.cuffed = null; this.remove(c.item); }
    human.cuffing = null;
    for (const it of this.items) if (it.wire && it.wire.target === human) this._dropWire(it);
    if (human.reload && human.reload.magIdx >= 0) this.game.boxes.release(human.reload.magIdx);
    human.reload = null; human.swap = null;
  }

  remove(item) {
    this._offGround(item);
    this._dropWire(item);
    if (item.wornBy && item.wornBy.cuffed && item.wornBy.cuffed.item === item) { const t = item.wornBy; this.game.world.removeJoint(t.cuffed.joint); t.cuffed = null; t.pose.cuffed = 0; item.wornBy = null; }
    if (item.skin) for (const f of item.skin) this.game.gore.clearBody(f);
    const who = item.holder;
    if (who && !who.isPlayer) { const k = who.kit ? who.kit.indexOf(item) : -1; if (k >= 0) who.kit.splice(k, 1); if (who.weapon === item) who.weapon = null; if (who.reload && who.reload.item === item) this._cancelReload(who); if (who.swap && who.swap.to === item) who.swap = null; }
    for (const i of item.inst) this.game.boxes.release(i);
    for (const i of this._extra(item)) this.game.boxes.release(i);
    const k = this.items.indexOf(item);
    if (k >= 0) this.items.splice(k, 1);
    const n = this.inventory.indexOf(item);
    if (n >= 0) { this.inventory.splice(n, 1); if (this.current >= this.inventory.length) this.current = this.inventory.length - 1; this._sync(); }
  }
  onPropRemoved(prop) { if (prop.kind === 'weapon' && prop.item && this.items.includes(prop.item)) { prop.item.body = null; prop.item.island = null; prop.item.prop = null; this.remove(prop.item); } }

  /* ------------------------------- carrying ------------------------------- */

  pickUp(item = this.near) {
    const g = this.game, p = g.player;
    if (!item) {
      // nothing to pick up, but somebody in cuffs within reach: take them off
      if (this.nearCuffed && !p.cuffed) { this.uncuff(this.nearCuffed, null); g.ui?.toast('Cuffs off'); return true; }
      if (g.things && g.things.near && !p.cuffed) return g.things.use();
      if (g.traffic && g.traffic.near && !p.cuffed) return g.traffic.enter(p, g.traffic.near);
      if (g.air && g.air.near && !p.cuffed) return g.air.board(p, g.air.near);
      return false;
    }
    if (item.holder === p || p.cuffed) return false;
    // one lying in the host's city: ours now, and gone from theirs
    if (item.mirror && (item.def.wear || (p.h.armOk(-1) && this.inventory.length < 4))) g.mp?.shared?.picked(item);
    if (item.def.wear) {
      const slot = item.def.wear, kind = item.def.armour || 'light';
      const on = this._worn(p, slot);
      if (p.state !== ST.ANIM) return false;
      // already wearing one: the old one comes off and is left where the new one was
      if (on) {
        const id = on.def.item, x = item.body.px, y = item.body.py + 0.1, z = item.body.pz;
        this._takeOff(p, slot);
        this.remove(item);
        this.spawn(id, x, y, z);
      } else this.remove(item);
      this._putOn(p, slot, kind);
      g.audio?.play('pickup', 0.5);
      g.ui?.toast(item.def.name + ' on' + (on ? ', ' + on.def.name.toLowerCase() + ' off' : ''));
      g.ui?.weaponsChanged();
      return true;
    }
    if (!p.h.armOk(-1)) return false;
    if (this.inventory.length >= 4) { g.ui?.toast('You are carrying all you can. Drop something first.'); return false; }
    // off the ground, or off somebody who is in no state to object
    const from = item.holder;
    if (from) { const k = from.kit ? from.kit.indexOf(item) : -1; if (k >= 0) from.kit.splice(k, 1); if (from.weapon === item) from.weapon = null; g.police?.touched(from, p); }
    // off one of the host's people, shown here: the host takes it off them too
    if (from && from.remote && from.remote.npc != null) g.mp?._emit?.('nk', from.remote.npc.toString(36), item.type);
    this._offGround(item);
    this.inventory.push(item);
    this.current = this.inventory.length - 1;
    this._sync();
    g.audio?.play('pickup', 0.5);
    g.ui?.toast(item.def.name + (item.def.gun ? ` - ${item.ammo} rounds` : '') + (from ? ', taken from ' + (from.look.first || 'them') : ''));
    return true;
  }

  /** Somebody who is not you (a bot) picks something up: into their pockets, or on to them if it is worn. */
  takeFor(h, item) {
    const g = this.game;
    if (!item || !item.body || item.holder || h.cuffed || h.isPlayer || item.mirror) return false;
    if (item.def.wear) {
      const slot = item.def.wear, kind = item.def.armour || 'light', on = this._worn(h, slot);
      if (on) { const id = on.def.item, x = item.body.px, y = item.body.py + 0.1, z = item.body.pz; this._takeOff(h, slot); this.remove(item); this.spawn(id, x, y, z); } else this.remove(item);
      this._putOn(h, slot, kind);
      g.audio?.at('pickup', h.x, h.y + 1, h.z, 0.5);
      return true;
    }
    const kit = h.kit || (h.kit = []);
    if (kit.length >= 4 || !h.h.armOk(-1)) return false;
    this._offGround(item);
    item.holder = h;
    kit.push(item);
    g.audio?.at('pickup', h.x, h.y + 1, h.z, 0.5);
    return true;
  }

  /**
   * Whether this person can use a gun from where they sit: an ordinary seat in a car (not a helicopter's, not the
   * wheel of something with a gun of its own, not a step, a bench or a hatch), awake, with a hand for it.
   */
  seatGun(h) {
    const car = h.car;
    if (!car || car.heli || h.cuffed || !h.h.alive || !h.h.conscious || !h.h.armOk(-1)) return false;
    if (car.seatKind && car.seatKind[h.seat]) return false;
    return !(car.turretCfg && h.seat === 0);
  }

  /** GUN, in a car: the gun out (the last one held, or the first one carried), or away again. */
  carGun() {
    const g = this.game, p = g.player;
    if (!this.seatGun(p)) return false;
    if (this.current >= 0) { this.lastItem = this.equipped; this.select(-1); return true; }
    // (not a rocket launcher: its back blast would fill the car)
    const ok = (it) => it && it.def.gun && !it.def.flame && !it.def.frost && it.def.hold !== 'bow' && !it.def.taser && !it.def.rocket;
    const it = ok(this.lastItem) && this.inventory.includes(this.lastItem) ? this.lastItem : this.inventory.find(ok);
    if (!it) { g.ui?.toast(this.inventory.some((x) => x.def.rocket) ? 'Not the RPG-7 in here: the back blast would fill the car.' : 'No gun to fire out of the window.', 2); return false; }
    this.select(this.inventory.indexOf(it));
    // the window beside the seat goes down
    if (p.car.lowerWindow) p.car.lowerWindow(p.car.windowFor(p.seat));
    return true;
  }

  /** A flashlight on, or off (`on` says which; otherwise the other way to how it is). */
  torch(it, on = null) {
    if (!it || !it.def.torch) return false;
    const want = on == null ? !it.on : !!on;
    if (want === !!it.on) return false;
    it.on = want;
    const h = it.holder, g = this.game;
    if (h) g.audio?.at('click', h.x, h.y + 1.3, h.z, 0.35);
    if (h && h.isPlayer) g.ui?.toast(want ? 'Flashlight on' : 'Flashlight off', 1.2);
    return true;
  }

  /** The car a muzzle is inside, if it is fired from inside one (the round goes out through the far side of it). */
  _carAround(h, m) {
    const car = h && h.car;
    if (!car || car.heli || !car.toLocal) return null;
    car.toLocal(m[0], m[1], m[2], _a);
    return Math.abs(_a[0]) < car.hw - 0.02 && Math.abs(_a[2]) < car.hl - 0.05 && _a[1] > 0.3 && _a[1] < car.cy + car.hy ? car : null;
  }

  select(i) {
    const p = this.game.player;
    if (p.cuffed) return;
    if (i < -1 || i >= this.inventory.length || i === this.current) return;
    if (p.anim.busy || p.swap || p.state !== ST.ANIM) return;
    this.current = i; this.combo = 0;
    if (i >= 0) this.lastItem = this.inventory[i];
    this._swapTo(p, i >= 0 ? this.inventory[i] : null);
    this.game.ui?.weaponsChanged();
  }

  /** Puts away what is in the hand, or takes out what was last in it. */
  holster() {
    if (this.current >= 0) { this.lastItem = this.equipped; this.select(-1); return; }
    if (!this.inventory.length) return;
    const i = this.inventory.indexOf(this.lastItem);
    this.select(i >= 0 ? i : this.inventory.length - 1);
  }

  /** Takes off the vest, or the helmet, and leaves it at the player's feet. */
  shedVest() { this._shed('vest'); }
  shedHelmet() { this._shed('helmet'); }
  /** What somebody wears in a slot ('vest', 'helmet', 'arms', 'legs', 'neck'), and putting it on or taking it off. */
  _worn(h, slot) { return slot === 'helmet' ? h.helmet : slot === 'vest' ? h.vest : h.guards[slot] || null; }
  _putOn(h, slot, kind) { if (slot === 'helmet') h.wearHelmet(kind); else if (slot === 'vest') h.wearVest(kind); else h.wearGuard(slot, kind); }
  _takeOff(h, slot) { if (slot === 'helmet') h.removeHelmet(); else if (slot === 'vest') h.removeVest(); else h.removeGuard(slot); }
  _shed(what) {
    const p = this.game.player;
    if (p.state !== ST.ANIM || p.cuffed) return;
    const on = this._worn(p, what);
    if (!on) return;
    const id = on.def.item, name = on.def.name;
    this._takeOff(p, what);
    this.spawn(id, p.x + Math.sin(p.yaw) * 0.5, p.y + (what === 'helmet' ? 1.5 : what === 'neck' ? 1.4 : what === 'legs' ? 0.6 : 1.0), p.z + Math.cos(p.yaw) * 0.5);
    this.game.ui?.toast(name + ' off');
    this.game.ui?.weaponsChanged();
  }

  /* ---- handcuffs ---- */

  /** Can this person be handcuffed as they are? Down, out cold, locked rigid by a taser, or given up. */
  cuffable(t) {
    if (!t || t.removed || t.cuffed || !t.h.alive || t.car || t.puppet) return false;
    for (const i of [P.FARM_L, P.FARM_R, P.HAND_L, P.HAND_R]) if (t.gone[i] || !t.attached[i]) return false;
    if (t.state !== ST.ANIM || t.tased > 0 || !t.h.conscious) return true;
    return t.pose.handsUp > 0.5 || t.pose.cower > 0.5;
  }

  /**
   * Starts putting handcuffs on somebody: it takes a moment, and they have to
   * stay within reach for it. `force` is for someone who is standing still and
   * letting it happen.
   */
  cuff(by, target, force = false) {
    const item = this.kit(by).find((i) => i.def.cuffs);
    if (!item || by.cuffing || by.cuffed || by.state !== ST.ANIM || by.swap || by.reload) return false;
    if (!(force ? target && !target.cuffed && target.h.alive && !target.removed : this.cuffable(target))) return false;
    if (Math.hypot(target.x - by.x, target.z - by.z) > 2.0) return false;
    // someone on the ground has to be turned over and their arms brought round first
    by.cuffing = { target, item, t: 0, dur: target.state !== ST.ANIM ? 2.4 : 1.5, low: target.state !== ST.ANIM };
    return true;
  }

  _applyCuffs(by, t, item) {
    const g = this.game;
    // off the belt, or out of the hand
    if (by.isPlayer) { const i = this.inventory.indexOf(item); if (i >= 0) this.inventory.splice(i, 1); if (this.current >= this.inventory.length || this.inventory[this.current] !== this.equipped) this.current = -1; this._sync(); }
    else { const k = by.kit ? by.kit.indexOf(item) : -1; if (k >= 0) by.kit.splice(k, 1); if (by.weapon === item) by.weapon = null; }
    // whatever they were carrying is taken off them
    this.dropFrom(t, true);
    item.holder = null; item.wornBy = t;
    const s = t.scale, a = t.bodies[P.FARM_L], b = t.bodies[P.FARM_R];
    // the link joins the inner faces of the two wrists, so that they lie side by side and not through each other
    // While the wrists are still apart the link only draws them together, gently: a body in the way
    // stays in the way (a hard joint would pull a wrist through it). Once they meet, it holds.
    const joint = new Joint(a, b, { la: [-(a.hx + 0.012 * s), -0.115 * s, 0], lb: [b.hx + 0.012 * s, -0.115 * s, 0], type: BALL, swing: Math.PI, twist: Math.PI, damp: 0.4, name: 'cuffs', compliance: CUFF_SLACK });
    g.world.addJoint(joint);
    t.cuffed = { item, by, joint, t: g.time };
    t.pose.cuffed = 1;
    g.police?.touched(t, by);
    if (t.isPlayer && by.officer) g.police?.busted(by);
    g.audio?.at('cuff', t.x, t.y + 1, t.z, 0.8);
    t.mind?.note('felt', 'cuffed', `was handcuffed by ${t.mind.name(by)}`, 0.9, { by });
    t.mind?.stir('fear', 20); t.mind?.stir('anger', 14);
    t.mind?.ask('cuffed', 60, null, rand(0.6, 1.6));
    g.minds?.witness({ kind: 'cuff', actor: by, victim: t, x: t.x, y: t.y + 1, z: t.z });
    if (by.officer && by.brain && by.brain.arrested) by.brain.arrested(t);
    if (t.isPlayer) { g.ui?.toast('You have been handcuffed.', 3.5); g.ui?.weaponsChanged(); }
    else if (by.isPlayer) g.ui?.toast('Handcuffed');
  }

  /** Takes the cuffs off somebody. They go to `to`, or on to the ground. */
  uncuff(t, to = null) {
    const c = t.cuffed, g = this.game;
    if (!c) return;
    g.world.removeJoint(c.joint);
    t.cuffed = null; t.custody = null; t.pose.cuffed = 0;
    const item = c.item;
    item.wornBy = null;
    g.audio?.at('cuff', t.x, t.y + 1, t.z, 0.5);
    if (to && to.isPlayer && this.inventory.length < 4) { item.holder = to; this.inventory.push(item); }
    else if (to && !to.isPlayer) { item.holder = to; (to.kit || (to.kit = [])).push(item); }
    else { const h = t.bodies[P.PELVIS]; this._toGround(item, h.px, h.py + 0.1, h.pz, 0, [rand(-0.5, 0.5), 0.8, rand(-0.5, 0.5)]); }
    if (t.isPlayer || (to && to.isPlayer)) g.ui?.weaponsChanged();
  }

  /** The player, with cuffs in hand, uses them on whoever is in front of them. */
  useCuffs() {
    const g = this.game, p = g.player;
    if (p.cuffing || p.cuffed) return false;
    let t = null, best = 1.8;
    for (const o of g.humans) {
      if (o === p || o.removed) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d < best && Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - g.camYaw)) < 1.3) { best = d; t = o; }
    }
    if (!t) { g.ui?.toast('Nobody within reach.'); return false; }
    if (t.cuffed) { this.uncuff(t, p); g.ui?.toast('Cuffs off'); return true; }
    if (!this.cuffable(t)) { g.ui?.toast('They have to be down, or to have given up.'); return false; }
    return this.cuff(p, t);
  }

  /** The player, syringe in hand, jabs it into whoever is within reach in front of them. */
  useSyringe() {
    const g = this.game, p = g.player, it = this.equipped;
    if (!it || !it.def.syringe || p.weapon !== it || p.swap) return false;
    if (it.ammo <= 0) { g.ui?.toast('The syringe is empty.'); return false; }
    const t = this._inFront(p, 1.45);
    if (!t) { g.ui?.toast('Nobody within reach.'); return false; }
    this.inject(p, t, it);
    return true;
  }

  /**
   * A needle into somebody: the upper arm or the shoulder nearest the one
   * holding it, a sharp jab, and the dose goes in. Skin is not touched, so no
   * fingerprints are left.
   */
  inject(by, t, it) {
    const g = this.game;
    it.ammo = 0;
    this._paint(it);
    // the jab itself: the stab, without a blade to land
    if (by.anim.play('stab')) { by.anim.action.def = null; by.lunge = 0; }
    const sideL = Math.sin(t.yaw) * (by.z - t.z) - Math.cos(t.yaw) * (by.x - t.x) < 0;
    const part = t.attached[sideL ? P.UARM_L : P.UARM_R] ? (sideL ? P.UARM_L : P.UARM_R) : P.CHEST;
    const b = t.bodies[part];
    b.toWorld(0, 0.04 * t.scale, 0, _a);
    t.h.inject(100);
    g.audio?.at('stab', _a[0], _a[1], _a[2], 0.25);
    t.mind?.feel(part, 'needle', { pain: 6, bones: [], ko: false }, by, 'syringe');
    t.react?.(4, Math.sin(by.yaw), Math.cos(by.yaw), null);
    g.minds?.witness({ kind: 'attack', actor: by, victim: t, weapon: 'syringe', part, x: _a[0], y: _a[1], z: _a[2], rep: { pain: 6, bones: [] } });
    if (by.isPlayer) { g.ui?.toast('Injected.'); g.ui?.weaponsChanged(); }
  }

  /** A fingerprint scanner in the player's hand: whose prints are on the body in front of them? */
  useScanner() {
    const g = this.game, p = g.player;
    const t = this._inFront(p, 1.8);
    if (!t) { g.ui?.toast('Nobody within reach.'); return false; }
    const mine = t.prints && t.prints.has(p.id);
    g.ui?.toast(mine ? 'Fingerprints on them: yours.' : 'No prints on file.');
    return true;
  }

  /** Whoever is nearest within `reach`, roughly where the player is facing. */
  _inFront(p, reach) {
    const g = this.game;
    let t = null, best = reach;
    for (const o of g.humans) {
      if (o === p || o.removed || o.puppet) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d < best && Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - g.camYaw)) < 1.25) { best = d; t = o; }
    }
    return t;
  }

  /* ---- for anyone: hand to holster and back ---- */

  /** Starts moving `to` into the hand (or the hand's contents away, for null). */
  _swapTo(h, to) {
    if (h.weapon === to && !h.swap) return false;
    const out = h.weapon, m = MOUNT[(out || to).type];
    this._cancelReload(h);
    h.swap = { t: 0, dur: m.dur * (out && to ? 1.25 : 1), to, reach: m.reach, w: 0, done: false };
    return true;
  }
  /** An armed person brings out their weapon: the one named, or the first gun they carry, or anything. */
  draw(h, item = null) {
    const kit = this.kit(h);
    const it = item || kit.find((x) => x.def.gun && !x.def.taser) || kit.find((x) => !x.def.tool);
    if (!it || h.weapon === it || h.swap || h.cuffed || h.cuffing || h.state !== ST.ANIM || !h.h.armOk(-1)) return false;
    return this._swapTo(h, it);
  }
  putAway(h) {
    if (!h.weapon || h.swap || h.state !== ST.ANIM) return false;
    return this._swapTo(h, null);
  }
  cycle(d) {
    const n = this.inventory.length + 1;
    this.select(((this.current + 1 + d + n) % n) - 1);
  }

  /** Lets go of what is in the hand. */
  drop() {
    const item = this.equipped, p = this.game.player;
    if (!item || p.throwing) return;
    this.inventory.splice(this.current, 1);
    this.current = -1;
    this._release(item, p, true);
    this._sync();
  }

  _release(item, human, toss) {
    const hand = human.bodies[P.HAND_R];
    const y = Math.max(groundHeight(hand.px, hand.pz) + 0.25, hand.py);
    const f = toss ? 2.2 : 0.5;
    this._toGround(item, hand.px + Math.sin(human.yaw) * 0.25, y, hand.pz + Math.cos(human.yaw) * 0.25, human.yaw, [Math.sin(human.yaw) * f + human.vx, 1.2, Math.cos(human.yaw) * f + human.vz]);
  }

  /** Whatever this person was holding falls. */
  dropFrom(human, all = false) {
    this._cancelReload(human); human.swap = null;
    if (!human.isPlayer) {
      const kit = human.kit || NONE;
      for (const item of all ? kit.slice() : human.weapon ? [human.weapon] : NONE) {
        const i = kit.indexOf(item); if (i >= 0) kit.splice(i, 1);
        if (human.weapon === item) { human.weapon = null; this._release(item, human, false); }
        else { const b = human.bodies[MOUNT[item.type].part]; this._toGround(item, b.px, b.py, b.pz, human.yaw, [human.vx, 0.5, human.vz]); }
      }
      human.weapon = null;
      return;
    }
    const list = all ? this.inventory.slice() : this.equipped ? [this.equipped] : [];
    for (const item of list) { const i = this.inventory.indexOf(item); if (i >= 0) this.inventory.splice(i, 1); this._release(item, human, false); }
    this.current = Math.min(this.current, this.inventory.length - 1);
    if (!all) this.current = -1;
    this._sync();
  }
  onRespawn(oldP, newP) { this.current = -1; this.lastItem = null; this._sync(); }

  /** The hand holds what is selected, at once: for picking up, dropping, starting again. */
  _sync() {
    const p = this.game.player, e = this.equipped;
    this._cancelReload(p); p.swap = null;
    p.weapon = e;
    if (e) this.lastItem = e;
    if (e) e.holder = p;
    for (const it of this.inventory) if (it !== e) it.holder = p;
    this.game.ui?.weaponsChanged();
  }

  /* -------------------------------- attacking ----------------------------- */

  /** The player asks for an attack. `which` picks a move, or -1 for the next in the combo. */
  attack(which = -1) {
    const g = this.game, p = g.player, def = this.def;
    if (p.state !== ST.ANIM || !p.h.conscious || p.cuffed || p.cuffing) return false;
    if (def.gun) return this.fire();
    if (def.syringe) return this.useSyringe();
    if (def.rope) return which === 3 ? g.ropes?.undo() : g.ropes?.use(def.wire ? 'wire' : 'rope');
    if (def.scanner) return this.useScanner();
    if (def.tool) return this.useCuffs();
    if (p.anim.busy) { if (which >= 0) this.choice = which; else this.queued = true; return false; }
    const usesRight = def.id !== 'fists';
    if (usesRight && !p.h.armOk(-1)) { g.ui?.toast('That arm is useless.'); return false; }
    if (g.time - this.lastAttack > 1.15) this.combo = 0;
    let idx = which >= 0 ? which : this.choice >= 0 ? this.choice : this.combo;
    this.choice = -1; this.queued = false;
    let name = def.moves[idx % 4];
    // a punch needs an arm, a kick needs two legs
    if (def.id === 'fists') {
      const ok = (n) => (CLIPS[n].limb === 'handL' ? p.h.armOk(1) : CLIPS[n].limb === 'handR' ? p.h.armOk(-1) : p.h.legOk(1) && p.h.legOk(-1));
      for (let k = 0; k < 4 && !ok(name); k++) { idx++; name = def.moves[idx % 4]; }
      if (!ok(name)) return false;
    }
    this.combo = (idx + 1) % 4;
    this.lastAttack = g.time;
    this.lastMove = CLIPS[name].label;
    this._swing(p, name, def);
    g.ui?.showMove(this.lastMove, idx % 4);
    return true;
  }

  /** Starts a swing for anyone, turning them a little toward whoever is in front of them. */
  _swing(human, name, def, aimAt = null) {
    const g = this.game, clip = CLIPS[name];
    // who are they trying to hit? the nearest person roughly ahead
    let target = aimAt, best = 9;
    const face = human.isPlayer ? g.camYaw : human.yaw;
    if (!target) {
      for (const o of g.humans) {
        if (o === human || o.removed) continue;
        const dx = o.x - human.x, dz = o.z - human.z, d = Math.hypot(dx, dz);
        if (d > 2.6) continue;
        const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - face));
        if (off > 1.0) continue;
        const score = d + off * 1.2 + (o.h.alive ? 0 : 0.8);
        if (score < best) { best = score; target = o; }
      }
    }
    let low = 0, lunge = clip.lunge;
    if (target) {
      const dx = target.x - human.x, dz = target.z - human.z, d = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      if (human.isPlayer) { g.camYaw += clamp(wrapAngle(yaw - g.camYaw), -0.35, 0.35) * 0.6; human.intent.face = yaw; } else human.intent.face = yaw;
      human.yaw += clamp(wrapAngle(yaw - human.yaw), -0.9, 0.9);
      const c = target.bodies[P.CHEST];
      // someone on the ground has to be reached down to; so does somebody far smaller (the hybrid stands a head taller than anyone)
      low = clamp01((0.85 - (c.py - human.y)) / 0.6);
      const big = human.scale / (target.scale || 1);
      if (big > 1.18) low = Math.max(low, clamp01((big - 1.04) * 1.5));
      // step in far enough for this particular move to connect
      lunge = clamp(d - clip.reach * human.scale * human.reachMul, 0, 0.85);
    }
    human.lowAim = clip.limb === 'footR' ? 0 : low;
    human.lunge = lunge;
    human.h.spend(clip.limb === 'footR' ? 6 : def.blade ? 4.5 : 3.5);
    human.guardT = 5;
    human.anim.play(name);
    const act = human.anim.action;
    act.def = def; act.hits = new Set(); act.prev = null; act.landed = 0;
    g.audio?.at(def.blade ? 'swish' : 'whoosh', human.x, human.y + 1.2, human.z, 0.5);
    g.minds?.witness({ kind: 'swing', actor: human, weapon: def.id, x: human.x, y: human.y + 1.2, z: human.z });
  }

  /** Another player's shot, as it looks and sounds from here: the flash, the bang, and rounds that mark what they meet. */
  ghostShot(h, type, m, dir) {
    const g = this.game, d = WEAPONS[type];
    if (!d || !d.gun || d.taser || d.flame || d.frost || d.arrow) return;
    for (let i = 0, n = d.pellets || 1; i < n; i++) {
      let ex = dir[0], ey = dir[1], ez = dir[2];
      if (d.pelletSpread) { ex += rand(-1, 1) * d.pelletSpread; ey += rand(-1, 1) * d.pelletSpread; ez += rand(-1, 1) * d.pelletSpread; const k = Math.hypot(ex, ey, ez) || 1; ex /= k; ey /= k; ez /= k; }
      this._bullet(h, d, m[0], m[1], m[2], ex, ey, ez, d.power, i ? 1 : 0);
    }
    this._muzzle(m, dir[0], dir[1], dir[2], d);
    g.audio?.at(d.sound, m[0], m[1], m[2], 1);
    g.minds?.noise(m[0], m[1], m[2], d.loud, 'gunshot', h);
  }

  /** Someone who is not the player throws a punch. */
  npcAttack(human, target) {
    if (human.state !== ST.ANIM || human.anim.busy || human.cuffed || human.cuffing) return false;
    const def = WEAPONS.fists;
    const able = def.moves.filter((n) => (CLIPS[n].limb === 'handL' ? human.h.armOk(1) : CLIPS[n].limb === 'handR' ? human.h.armOk(-1) : human.h.legOk(1) && human.h.legOk(-1)));
    if (!able.length) return false;
    this._swing(human, able[(Math.random() * able.length) | 0], def, target);
    return true;
  }

  /** Where the striking surface is right now: writes n points into `out`, returns n. */
  _points(human, act, out) {
    const clip = act.clip, s = human.scale;
    if (clip.limb === 'fingerL' || clip.limb === 'fingerR') {
      // the tip of a straight index finger, and the knuckle behind it
      const b = human.bodies[clip.limb === 'fingerL' ? P.HAND_L : P.HAND_R];
      b.toWorld(0, -0.085 * s, 0.033 * s, _a); out[0] = _a[0]; out[1] = _a[1]; out[2] = _a[2];
      b.toWorld(0, -0.04 * s, 0.033 * s, _a); out[3] = _a[0]; out[4] = _a[1]; out[5] = _a[2];
      return 2;
    }
    if (clip.limb === 'handL' || clip.limb === 'handR') {
      const b = human.bodies[clip.limb === 'handL' ? P.HAND_L : P.HAND_R];
      b.toWorld(0, -0.045 * s, 0, _a); out[0] = _a[0]; out[1] = _a[1]; out[2] = _a[2];
      return 1;
    }
    if (clip.limb === 'footR') {
      const b = human.bodies[P.FOOT_R];
      b.toWorld(0, 0, 0.11 * s, _a); out[0] = _a[0]; out[1] = _a[1]; out[2] = _a[2];
      b.toWorld(0, 0.02 * s, 0, _a); out[3] = _a[0]; out[4] = _a[1]; out[5] = _a[2];
      return 2;
    }
    const b = human.bodies[P.HAND_R], bl = act.def.blade, dir = clip.reverse ? -1 : 1, n = bl[2];
    for (let i = 0; i < n; i++) {
      b.toWorld(0, -0.03 * s, dir * (bl[0] + bl[1] * (i / (n - 1))), _a);
      out[i * 3] = _a[0]; out[i * 3 + 1] = _a[1]; out[i * 3 + 2] = _a[2];
    }
    return n;
  }

  _melee(human, dt) {
    const g = this.game, act = human.anim.action;
    if (!act || !act.def) return;
    const clip = act.clip, def = act.def, u = act.t / clip.dur;
    // A fist or a foot can connect from the moment it starts forward: up close it gets there
    // before it is up to speed, and lands softer for it. (A blade's early part is its wind-up.)
    const start = def.blade ? clip.hit[0] : Math.min(clip.hit[0], 0.05);
    if (u < start || u > clip.hit[1]) { act.prev = null; return; }
    act.soft = u < clip.hit[0] ? 0.4 + 0.6 * clamp01((u - start) / (clip.hit[0] - start)) : 1;
    const pts = this._pts || (this._pts = new Float32Array(24));
    const n = this._points(human, act, pts);
    if (!act.prev) { act.prev = new Float32Array(24); act.prev.set(pts); return; }
    const prev = act.prev;
    const maxHits = def.blade ? 2 : 1;
    if (def.blade && human.weapon && human.weapon.bloody > 0.25 && chance(dt * 26 * human.weapon.bloody)) {
      const k = (n - 1) * 3, vx = (pts[k] - prev[k]) / dt, vy = (pts[k + 1] - prev[k + 1]) / dt, vz = (pts[k + 2] - prev[k + 2]) / dt;
      if (vx * vx + vy * vy + vz * vz > 16) g.gore.castOff(pts[k], pts[k + 1], pts[k + 2], vx, vy, vz, human.weapon.bloody);
    }
    // from the tip inward: the tip travels furthest and arrives first
    for (let k = n - 1; k >= 0 && act.landed < maxHits; k--) {
      const ox = prev[k * 3], oy = prev[k * 3 + 1], oz = prev[k * 3 + 2];
      let dx = pts[k * 3] - ox, dy = pts[k * 3 + 1] - oy, dz = pts[k * 3 + 2] - oz;
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.004) continue;
      dx /= len; dy /= len; dz /= len;
      if (def.blade && !def.blunt && g.ropes && g.ropes.list.length && g.ropes.cutBy(ox, oy, oz, ox + dx * (len + 0.03), oy + dy * (len + 0.03), oz + dz * (len + 0.03)) && human.isPlayer) g.ui?.toast('Cut through the rope.');
      const hit = g.rayPeople(ox, oy, oz, dx, dy, dz, len + 0.03, human, (def.blade || def.pierce ? 0.03 : 0.055) * human.reachMul);
      if (hit && !act.hits.has(hit.human)) {
        act.hits.add(hit.human); act.landed++;
        this._land(human, act, hit, ox + dx * hit.t, oy + dy * hit.t, oz + dz * hit.t, dx, dy, dz, len / dt);
        // A fist, a boot, a point or a chopping edge stops where it lands (a slicing edge goes on through).
        // The clock goes back to the instant of contact, and the limb is put back where it was then.
        if (act.bounce == null && (clip.kind !== 'cut' || clip.chop)) {
          act.t = Math.max(0, act.t - dt * (1 - clamp01(hit.t / (len + 0.03))));
          act.bounce = act.t / clip.dur;
          human.repose();
        }
        continue;
      }
      // crates and cars take the blow too
      if (act.hitThing) continue;
      for (const o of g.props) {
        if (o.vox) {
          const v = o.vox, t = v.ray(ox, oy, oz, dx, dy, dz, len + 0.04);
          if (t < 0) continue;
          act.hitThing = true;
          const wood = v.mat === 'wood';
          // a chopping edge bites wood; a bar smashes it; anything else hardly marks it
          const power = (def.smash ? (wood ? 1.0 : 0.3) : def.chops ? 1.15 : def.blade ? 0.55 : 0.12) * clip.power;
          const lost = v.chop(v.hit.c, power, dx, dy, dz);
          this.stats.chops += lost;
          if (!v.anchored) v.body.applyImpulse(dx * 30 * clip.power, 0, dz * 30 * clip.power, ox + dx * t, oy + dy * t, oz + dz * t);
          g.audio?.at(wood ? (def.blunt ? 'splinter' : def.blade ? 'chop' : 'crate') : def.blade ? 'clang' : 'thud', ox + dx * t, oy + dy * t, oz + dz * t, 0.8);
          if (!wood && def.blade) g.gore.puff('flash', ox + dx * t, oy + dy * t, oz + dz * t, 0.12, 0.05, 1, 0.9, 0.6);
          g.minds?.noise(ox, oy, oz, 70, 'crash', human);
          if (human.isPlayer) g.shake = Math.max(g.shake, 0.35);
          // the blade stops where it bit
          if (act.bounce == null) { act.t = Math.max(0, act.t - dt * 0.5); act.bounce = act.t / clip.dur; human.repose(); }
          break;
        }
        if (o.thing) {
          const t = rayBody(o.body, ox, oy, oz, dx, dy, dz, len + 0.04, _hit, 0.03);
          if (t < 0) continue;
          act.hitThing = true;
          g.things?.hurt(o.thing, clip.power, [_hit[0], _hit[1], _hit[2]], 'blow');
          const J = (clip.limb === 'footR' ? 60 : 30) * clip.power;
          o.body.applyImpulse(dx * J, J * 0.15, dz * J, ox + dx * t, oy + dy * t, oz + dz * t);
          g.audio?.at(o.thing.type === 'generator' ? 'thud' : 'clang', o.body.px, o.body.py, o.body.pz, 0.6);
          break;
        }
        if (o.kind !== 'crate') continue;
        const t = rayBody(o.body, ox, oy, oz, dx, dy, dz, len + 0.04, _hit, 0.03);
        if (t < 0) continue;
        act.hitThing = true;
        const J = (clip.limb === 'footR' ? 110 : def.blade ? 45 : 60) * clip.power;
        o.body.applyImpulse(dx * J, dy * J * 0.4 + J * 0.1, dz * J, ox + dx * t, oy + dy * t, oz + dz * t);
        g.audio?.at(def.blunt ? 'splinter' : 'crate', o.body.px, o.body.py, o.body.pz, 0.7);
        g.minds?.noise(o.body.px, o.body.py, o.body.pz, 68, 'crash', human);
        if (human.isPlayer) g.shake = Math.max(g.shake, 0.4);
        break;
      }
      if (act.hitThing || !g.traffic) continue;
      for (const car of g.traffic.cars) {
        if (Math.hypot(car.x - ox, car.z - oz) > 4) continue;
        const t = car.ray(ox, oy, oz, dx, dy, dz, len + 0.04, _ch);
        if (t < 0) continue;
        act.hitThing = true;
        g.traffic.blow(car, _ch, human, def, clip, ox + dx * t, oy + dy * t, oz + dz * t, dx, dy, dz);
        if (human.isPlayer) g.shake = Math.max(g.shake, 0.4);
        // it stops where it lands
        if (act.bounce == null) { act.t = Math.max(0, act.t - dt * 0.5); act.bounce = act.t / clip.dur; human.repose(); }
        break;
      }
    }
    prev.set(pts);
  }

  _land(attacker, act, hit, px, py, pz, dx, dy, dz, speed) {
    const g = this.game, clip = act.clip, def = act.def, t = hit.human;
    const strength = (attacker.isPlayer ? 1.1 : 0.72) * clamp(0.6 + attacker.h.mobility * 0.4, 0.5, 1) * rand(0.9, 1.1) * attacker.powerMul;
    const power = clip.power * strength * (act.soft || 1);
    // a finger driven in like a round makes a round's hole; a hand with claws on it rakes instead of punching
    const hand = clip.limb === 'handL' || clip.limb === 'handR';
    const kind = def.pierce ? 'bullet' : attacker.claws && hand && def.id === 'fists' ? 'cut' : clip.kind;
    let J = kind === 'blunt' ? (clip.push ? 50 : 8 + clip.power * 18) : kind === 'stab' ? 13 : kind === 'bullet' ? 16 : def.chops ? 30 : 10;
    J *= strength;
    // a blow lands along the way the fist was travelling, biased the way the attacker faces
    const fx = Math.sin(attacker.yaw), fz = Math.cos(attacker.yaw);
    let ix = dx * 0.55 + fx * 0.45, iy = dy * 0.5, iz = dz * 0.55 + fz * 0.45;
    const l = Math.hypot(ix, iy, iz) || 1; ix /= l; iy /= l; iz /= l;
    // skin on skin leaves prints; a boot or a blade does not
    if (clip.limb === 'handL' || clip.limb === 'handR') g.police?.touched(t, attacker);
    const rep = t.hit({
      part: hit.part, type: kind, power, point: [px, py, pz], dir: [ix, iy, iz], normal: hit.ln, impulse: J,
      lift: clip.up ? J * 0.9 : 0, chop: def.chops ? clip.chop || 1 : kind === 'cut' ? 0.3 : 0, attacker, weapon: kind === 'cut' && attacker.claws && def.id === 'fists' ? 'claws' : def.id,
      through: def.pierce ? 0.24 : 0.1, hp: def.pierce ? 32 * power : undefined,
    });
    const snd = def.pierce ? 'stab' : def.hitSound && kind === 'blunt' ? def.hitSound : kind === 'blunt' ? 'punch' : kind === 'stab' ? 'stab' : def.chops ? 'chop' : 'slash';
    g.audio?.at(snd, px, py, pz, clamp01(0.5 + power * 0.3));
    g.minds?.noise(px, py, pz, clip.kind === 'blunt' ? 72 : 66, 'blow', attacker);
    g.minds?.witness({ kind: 'attack', actor: attacker, victim: t, weapon: def.id, part: hit.part, x: px, y: py, z: pz, rep });
    if (def.blade && act.def === def) {
      const item = attacker.weapon;
      if (item) {
        item.bloody = Math.min(1, item.bloody + 0.34); this._paint(item);
        if (rep && !rep.stopped) g.gore.smear(item, 2 + (power > 1.3 ? 2 : 0), true);
      }
    }
    // and on the hand that held it
    if (rep && !rep.stopped && (rep.wound && rep.wound.bleed > 0.5 || clip.kind !== 'blunt') && !attacker.gone[P.HAND_R]) {
      const part = clip.limb === 'handL' || clip.limb === 'fingerL' ? P.HAND_L : clip.limb === 'footR' ? P.FOOT_R : P.HAND_R;
      if (!attacker.gone[part]) g.gore.mark(attacker, part, 'dot', [rand(-0.02, 0.02), rand(-0.04, 0.02), rand(-0.03, 0.03)], [chance(0.5) ? 1 : -1, 0, 0], rand(0.03, 0.06));
      attacker.bloodied = Math.min(1, attacker.bloodied + 0.04);
    }
    if (attacker.isPlayer) { g.shake = Math.max(g.shake, 0.35 + power * 0.25); g.ui?.hitMark(); }
    return rep;
  }

  /* ----------------------------------- guns ------------------------------- */

  reload() {
    const p = this.game.player, e = this.equipped;
    if (!e || !e.def.gun || p.weapon !== e || p.reload || p.swap || e.ammo >= e.def.mag) return;
    const G = this.game.grab;
    if (G && G.hold && G.hold.hands.some((x) => x.side === 0)) { this.game.ui?.toast('Your other hand is full. Let go first.'); return; }
    if (this.reloadFor(p)) this.game.ui?.toast('Reloading');
  }

  /**
   * A bolt worked, or a pump: back (the empty out of the side) and forward again (the next round in). `delay` gives the
   * shot a moment first. Done as a short reload, so that nothing else happens with the gun meanwhile.
   */
  cycleFor(h, e = h.weapon, delay = 0) {
    if (!e || !e.def.action || h.reload || h.swap || h.weapon !== e || h.state !== ST.ANIM || !h.h.armOk(-1) || h.cuffed) return false;
    h.reload = { t: -delay, dur: e.def.cycle * (h.h.armOk(1) ? 1 : 1.6), item: e, kind: e.def.action, cycle: true, out: true, grab: true, seated: true, racked: false, ejected: false, magIdx: -1, rams: 0 };
    return true;
  }

  /** Anyone with a gun in their hand and a spare arm changes the magazine. */
  reloadFor(h) {
    const item = h.weapon;
    if (!item || !item.def.gun || h.reload || h.swap || h.state !== ST.ANIM || !h.h.armOk(-1) || h.cuffed) return false;
    this._dropWire(item);
    h.reload = { t: 0, dur: item.def.reload * (h.h.armOk(1) ? 1 : 1.8), item, kind: item.def.reloadKind || item.def.hold, out: false, grab: false, seated: false, racked: false, magIdx: -1, rams: 0 };
    return true;
  }
  _cancelReload(h) {
    const r = h.reload;
    if (!r) return;
    if (r.magIdx >= 0) this.game.boxes.release(r.magIdx);
    r.item.magOut = false; r.item.slide = 0;
    h.reload = null; h.handFull = 0;
    if (h.reachT[0] && h.reachT[0].load) h.reachT[0] = null;
  }

  /** One frame of whatever a person's hands are in the middle of. */
  _hands(h, dt) {
    const g = this.game, sw = h.swap;
    if (sw) {
      if (h.state !== ST.ANIM || !h.h.conscious) h.swap = null;
      else {
        sw.t += dt;
        const u = sw.t / sw.dur;
        sw.w = smooth(Math.min(u, 1 - u) * 3);
        if (!sw.done && u >= 0.5) {
          sw.done = true;
          h.weapon = sw.to && sw.to.holder === h ? sw.to : null;
          g.audio?.at('pickup', h.x, h.y + 1, h.z, 0.35);
          if (h.isPlayer) { g.ui?.weaponsChanged(); g.ui?.ammoChanged(); }
        }
        if (u >= 1) h.swap = null;
      }
    }
    const c = h.cuffing;
    if (c) {
      const t = c.target;
      if (h.state !== ST.ANIM || !h.h.conscious || t.removed || !t.h.alive || t.cuffed || Math.hypot(t.x - h.x, t.z - h.z) > 2.6 || t.gone[P.HAND_L] || t.gone[P.HAND_R]) h.cuffing = null;
      else {
        // the clock only runs while they are within arm's length
        const near = Math.hypot(t.x - h.x, t.z - h.z) < 1.35;
        if (near) c.t += dt;
        c.low = t.state !== ST.ANIM;
        if (c.low && near) t.handle(h, Math.min(1, c.t / c.dur));
        // on the ground, they go on once the wrists have been brought together behind the back
        if (c.t >= c.dur && (!c.low || t.wristGap() < 0.1 * t.scale || c.t > c.dur + 2)) { h.cuffing = null; this._applyCuffs(h, t, c.item); }
      }
    }
    const r = h.reload;
    if (!r) return;
    const item = r.item, R = RELOAD[r.kind] || RELOAD.pistol;
    if (h.weapon !== item || h.state !== ST.ANIM || !h.h.conscious || !h.h.armOk(-1)) { this._cancelReload(h); return; }
    r.t += dt;
    const u = r.t / r.dur, hand = h.bodies[P.HAND_L];
    if (R.rocket) { this._rocketLoad(h, r, item, R, u, hand); return; }
    if (R.muzzle) { this._muzzleLoad(h, r, item, R, u, hand); return; }
    if (R.cycle) { this._cycle(h, r, item, R, u); return; }
    if (R.tube) { this._tube(h, r, item, R, u, hand); return; }
    if (R.nock) { this._nock(h, r, item, R, u); return; }
    if (R.span) { this._span(h, r, item, R, u); return; }
    if (!r.out && u >= R.magOut) {
      r.out = true; item.magOut = true;
      this._dropMag(h, item);
      g.audio?.at('click', item.px, item.py, item.pz, 0.5);
    }
    if (!r.grab && u >= R.grab) {
      r.grab = true;
      if (h.h.armOk(1)) { h.handFull = 1; r.magIdx = g.boxes.alloc(); g.boxes.colorHex(r.magIdx, MAG); }
    }
    if (!r.seated && u >= R.magIn) {
      r.seated = true; item.magOut = false; item.ammo = item.def.mag; h.handFull = 0;
      if (r.magIdx >= 0) { g.boxes.release(r.magIdx); r.magIdx = -1; }
      g.audio?.at('reload', item.px, item.py, item.pz, 0.7);
      if (h.isPlayer) g.ui?.ammoChanged();
    }
    // the slide comes back with the hand, and goes forward on its own
    item.slide = u > R.rackA && u < R.rackB ? (u - R.rackA) / (R.rackB - R.rackA) : 0;
    if (!r.racked && u >= R.rackB) { r.racked = true; item.cycled = true; g.audio?.at('click', item.px, item.py, item.pz, 0.75); }
    if (r.magIdx >= 0) {
      const sz = item.def.magSize, s = h.scale;
      g.boxes.setOn(r.magIdx, hand.px, hand.py, hand.pz, hand.qx, hand.qy, hand.qz, hand.qw, -0.026 * s, -0.03 * s, 0.02 * s, sz[0] * 2, sz[2] * 2, sz[1] * 2);
    }
    if (u >= 1) { h.reload = null; h.handFull = 0; item.slide = 0; }
  }

  /** A bolt or a pump, worked: the slide back and forward; at the back of the stroke the empty flies out of the port. */
  _cycle(h, r, item, R, u) {
    const g = this.game, d = item.def;
    if (u < 0) return;
    const f = clamp01((u - R.rackA) / (R.rackB - R.rackA));
    item.slide = u > R.rackA && u < R.rackB ? (f < 0.5 ? f * 2 : (1 - f) * 2) : 0;
    if (!r.started) { r.started = true; g.audio?.at(d.action === 'pump' ? 'pump' : 'bolt', item.px, item.py, item.pz, 0.85); }
    if (!r.ejected && u >= (R.rackA + R.rackB) / 2) {
      r.ejected = true;
      const q = item.q, fx = 2 * (q[0] * q[2] + q[3] * q[1]), fz = 1 - 2 * (q[0] * q[0] + q[1] * q[1]), fl = Math.hypot(fx, fz) || 1;
      this._casing(h, [item.px + fx / fl * 0.2, item.py + 0.04, item.pz + fz / fl * 0.2], fx / fl, fz / fl, d.shot ? 'shell' : 'long');
    }
    if (!r.racked && u >= R.rackB) { r.racked = true; item.cycled = true; }
    if (u >= 1) { h.reload = null; item.slide = 0; item.cycled = true; }
  }

  /**
   * Shells into a tube magazine, one at a time: a shell from the belt, thumbed into the loading port under the receiver;
   * again, until the tube is full (or the trigger is pulled); then, if the chamber is empty, the pump.
   */
  _tube(h, r, item, R, u, hand) {
    const g = this.game, bx = g.boxes, s = h.scale;
    if (!r.grab && u >= R.grab) { r.grab = true; if (h.h.armOk(1)) { h.handFull = 1; r.magIdx = bx.alloc(); bx.colorHex(r.magIdx, SHELL_RED); } }
    if (!r.seated && u >= R.magIn) {
      r.seated = true; item.ammo = Math.min(item.def.mag, item.ammo + 1); h.handFull = 0;
      if (r.magIdx >= 0) { bx.release(r.magIdx); r.magIdx = -1; }
      g.audio?.at('shell', item.px, item.py, item.pz, 0.6);
      if (h.isPlayer) g.ui?.ammoChanged();
    }
    if (r.magIdx >= 0) { const sz = item.def.magSize; bx.setOn(r.magIdx, hand.px, hand.py, hand.pz, hand.qx, hand.qy, hand.qz, hand.qw, -0.02 * s, -0.035 * s, 0.02 * s, sz[0] * 2, sz[2] * 2, sz[1] * 2); }
    if (u >= 1) {
      if (item.ammo < item.def.mag && h.weapon === item) { r.t = 0; r.grab = false; r.seated = false; r.shells = (r.shells || 0) + 1; return; }
      h.reload = null; h.handFull = 0;
      if (item.cycled === false) this.cycleFor(h, item, 0.05);
    }
  }

  /**
   * The next rocket into a launcher: the tube stood up in front, a rocket from the bag on the back, its tail fed into
   * the mouth and pushed home (it shows in the mouth from then on), and the tube back up.
   */
  _rocketLoad(h, r, item, R, u, hand) {
    const g = this.game, bx = g.boxes, s = h.scale, d = item.def;
    if (!r.grab && u >= R.grab) { r.grab = true; if (h.h.armOk(1)) { h.handFull = 1; r.magIdx = bx.alloc(); bx.colorHex(r.magIdx, d.magColor || SHELL_RED); } g.audio?.at('pickup', h.x, h.y + 1, h.z, 0.35); }
    if (!r.seated && u >= R.magIn) {
      r.seated = true; item.ammo = d.mag; h.handFull = 0;
      if (r.magIdx >= 0) { bx.release(r.magIdx); r.magIdx = -1; }
      g.audio?.at('click', item.px, item.py, item.pz, 0.7);
      if (h.isPlayer) g.ui?.ammoChanged();
    }
    if (r.magIdx >= 0) { const sz = d.magSize; bx.setOn(r.magIdx, hand.px, hand.py, hand.pz, hand.qx, hand.qy, hand.qz, hand.qw, -0.02 * s, -0.04 * s, 0.03 * s, sz[0] * 2, sz[2] * 2, sz[1] * 2); }
    if (u >= 1) { h.reload = null; h.handFull = 0; }
  }

  /**
   * Loading a muzzle-loader, step by step: a paper cartridge from the pouch,
   * torn open with the teeth, powder and ball poured down the barrel; the
   * ramrod drawn, run home three times and put back; the pan primed, the lock
   * cocked. What is in the left hand is drawn in it.
   */
  _muzzleLoad(h, r, item, R, u, hand) {
    const g = this.game, s = h.scale, bx = g.boxes;
    const at = item.muzzleWorld || [h.x, h.y + 1.5, h.z];
    if (!r.grab && u >= R.grab) {
      r.grab = true;
      if (h.h.armOk(1)) { h.handFull = 1; r.magIdx = bx.alloc(); bx.colorHex(r.magIdx, 0xe8e0cc); }
      g.audio?.at('pickup', h.x, h.y + 1, h.z, 0.3);
    }
    if (!r.bit && u >= R.bite) { r.bit = true; g.audio?.at('tie', h.x, h.y + 1.6, h.z, 0.25); }
    if (!r.poured && u >= R.pour) {
      r.poured = true;
      g.audio?.at('reload', at[0], at[1], at[2], 0.35);
      g.gore.puff('smoke', at[0], at[1] + 0.03, at[2], 0.05, 0.4, 0.3, 0.28, 0.26);   // a little black dust
    }
    // the rod out of its pipes for the ramming, back in after
    const rod = u >= R.rodOut && u < R.rodIn;
    if (rod !== !!item.magOut) { item.magOut = rod; g.audio?.at('click', at[0], at[1], at[2], 0.25); }
    if (r.rams < R.rams.length && u >= R.rams[r.rams]) { r.rams++; g.audio?.at('ram', at[0], at[1], at[2], 0.4); }
    if (!r.seated && u >= R.magIn) {
      r.seated = true; item.ammo = item.def.mag;
      if (h.isPlayer) g.ui?.ammoChanged();
    }
    if (!r.racked && u >= R.rackB) { r.racked = true; g.audio?.at('click', item.px, item.py, item.pz, 0.7); }
    // where the left hand goes, now and then exactly: to the muzzle to pour, up and down above it with the rod, to the lock
    const q = item.q, ax = 2 * (q[0] * q[2] + q[3] * q[1]), ay = 2 * (q[1] * q[2] - q[3] * q[0]), az = 1 - 2 * (q[0] * q[0] + q[1] * q[1]);
    let tw = 0, tx = 0, ty = 0, tz = 0;
    const win = (a, b) => smooth(clamp01((u - a) / 0.05)) * (1 - smooth(clamp01((u - b) / 0.05)));
    if (u > R.pour - 0.1 && u < R.rodIn + 0.05) {
      // the stroke: the rod drawn up out of the barrel and driven down again, the hand at the top of it
      const ph = (u - (R.rams[0] - 0.05)) / (R.rams[1] - R.rams[0]);
      const up = u < R.rodOut ? 0.05 : u > R.rodIn - 0.04 ? 0.06 : 0.1 + 0.3 * (0.5 + 0.5 * Math.cos(TAU * ph));
      tx = at[0] + ax * up; ty = at[1] + ay * up; tz = at[2] + az * up; tw = win(R.pour - 0.1, R.rodIn);
    } else if (item.lockWorld && u > R.rackA - 0.1 && u < 0.99) {
      const L = item.lockWorld; tx = L[0]; ty = L[1] + 0.02; tz = L[2]; tw = win(R.rackA - 0.1, 0.97);
    }
    if (tw > 0.01 && h.h.armOk(1)) h.reachT[0] = { x: tx, y: ty, z: tz, w: tw, rate: 9, load: true };
    else if (h.reachT[0] && h.reachT[0].load) h.reachT[0] = null;
    // what the left hand holds: the cartridge until it is poured, the rod while it is out, down the barrel from the hand
    if (r.magIdx >= 0) {
      if (rod) {
        const L = item.def.magSize[2] * 2 * s;
        h.palmAt(0, _c);
        bx.set(r.magIdx, _c[0] - ax * L * 0.5, _c[1] - ay * L * 0.5, _c[2] - az * L * 0.5, q[0], q[1], q[2], q[3], 0.009 * s, 0.009 * s, L);
      } else if (u < R.pour) bx.setOn(r.magIdx, hand.px, hand.py, hand.pz, hand.qx, hand.qy, hand.qz, hand.qw, -0.02 * s, -0.04 * s, 0.02 * s, 0.014 * s, 0.05 * s, 0.014 * s);
      else bx.hide(r.magIdx);
    }
    if (u >= 1) {
      h.reload = null; h.handFull = 0; item.magOut = false;
      if (h.reachT[0] && h.reachT[0].load) h.reachT[0] = null;
      if (r.magIdx >= 0) { bx.release(r.magIdx); r.magIdx = -1; }
    }
  }

  /** A hand back over the shoulder to the quiver, an arrow out of it, and on to the string. */
  _nock(h, r, item, R, u) {
    const g = this.game, bx = g.boxes, s = h.scale, hand = h.bodies[P.HAND_R];
    if (!r.grab && u >= R.grab) { r.grab = true; r.magIdx = bx.alloc(); bx.colorHex(r.magIdx, 0x9a7448); g.audio?.at('pickup', h.x, h.y + 1.5, h.z, 0.22); }
    if (!r.seated && u >= R.magIn) {
      r.seated = true; item.ammo = item.def.mag;
      if (r.magIdx >= 0) { bx.release(r.magIdx); r.magIdx = -1; }
      g.audio?.at('click', item.px, item.py, item.pz, 0.22);
      if (h.isPlayer) g.ui?.ammoChanged();
    }
    if (r.magIdx >= 0) bx.setOn(r.magIdx, hand.px, hand.py, hand.pz, hand.qx, hand.qy, hand.qz, hand.qw, 0, -0.06 * s, 0.015 * s, 0.008 * s, 0.74, 0.008 * s);
    if (u >= 1) { h.reload = null; h.handFull = 0; }
  }

  /** The crossbow's nose to the ground, the string hauled back on to the latch, a bolt from the belt into the groove. */
  _span(h, r, item, R, u) {
    const g = this.game, bx = g.boxes, s = h.scale, hand = h.bodies[P.HAND_L];
    // the haul: a ratchet of clicks, and the latch catching
    if (!r.racked && u > R.cock - 0.26 && (r.clk = (r.clk || 0) - g.dt) <= 0) { r.clk = 0.085; g.audio?.at('click', item.px, item.py, item.pz, 0.2); }
    if (!r.racked && u >= R.cock) { r.racked = true; item.cocked = true; g.audio?.at('span', item.px, item.py, item.pz, 0.7); }
    if (!r.grab && u >= R.grab) { r.grab = true; if (h.h.armOk(1)) { h.handFull = 1; r.magIdx = bx.alloc(); bx.colorHex(r.magIdx, 0x2b2d30); } }
    if (!r.seated && u >= R.magIn) {
      r.seated = true; item.ammo = item.def.mag; h.handFull = 0;
      if (r.magIdx >= 0) { bx.release(r.magIdx); r.magIdx = -1; }
      g.audio?.at('click', item.px, item.py, item.pz, 0.45);
      if (h.isPlayer) g.ui?.ammoChanged();
    }
    if (r.magIdx >= 0) bx.setOn(r.magIdx, hand.px, hand.py, hand.pz, hand.qx, hand.qy, hand.qz, hand.qw, -0.02 * s, -0.05 * s, 0.02 * s, 0.011 * s, 0.36, 0.011 * s);
    if (u >= 1) { h.reload = null; h.handFull = 0; }
  }

  /** The empty magazine, on its way to the ground. */
  _dropMag(h, item) {
    const g = this.game, sz = item.def.magSize;
    this._trimCasings();
    rotv(item.q, 0, -0.12, 0, _a);
    const b = new Body({ hx: sz[0], hy: sz[1], hz: sz[2], mass: 0.12, x: item.px + _a[0], y: item.py + _a[1], z: item.pz + _a[2], kind: 'casing', friction: 0.7, bounce: 0.2, inertiaFloor: 0.0004, angDamp: 0.6, collides: false });
    b.qx = item.q[0]; b.qy = item.q[1]; b.qz = item.q[2]; b.qw = item.q[3];
    b.vx = h.vx + rand(-0.3, 0.3); b.vz = h.vz + rand(-0.3, 0.3); b.vy = -0.6;
    b.wx = rand(-4, 4); b.wz = rand(-4, 4);
    const island = new Island(null); island.add(b); g.world.addIsland(island);
    const idx = g.boxes.alloc(); g.boxes.colorHex(idx, MAG);
    this.casings.push({ body: b, island, idx, size: [sz[0] * 2, sz[1] * 2, sz[2] * 2] });
  }
  _trimCasings() {
    const g = this.game;
    while (this.casings.length > 44) { const o = this.casings.shift(); g.world.removeIsland(o.island); g.boxes.release(o.idx); }
  }

  /**
   * Somebody other than the player fires at something. `aim` is the point they
   * mean to hit; how near they come depends on range, nerves and how fast
   * they are shooting. Returns true if a round went off.
   */
  npcFire(h, aim, skill = 0.6) {
    const g = this.game, e = h.weapon;
    const down = h.state === ST.RAGDOLL && !!h.downAim && h.downAim.up > 0.3;
    if (!e || !e.def.gun || e.cool > 0 || h.reload || h.swap || h.cuffed || h.cuffing || (h.state !== ST.ANIM && !down) || !h.h.armOk(-1)) return false;
    const d = e.def;
    if (d.flame || d.frost) return false;
    if (d.arrow) {
      if (e.ammo <= 0) { e.cool = 0.4; this.reloadFor(h); return false; }
      e.cool = d.gap * rand(5, 8);
      return this._shoot(h, e, d.hold === 'bow' ? rand(0.8, 1) : 1, aim);
    }
    if (d.taser) {
      const m = e.muzzleWorld || [h.x, h.y + 1.4 * h.scale, h.z];
      let dx = aim[0] - m[0], dy = aim[1] - m[1], dz = aim[2] - m[2];
      const l = Math.hypot(dx, dy, dz) || 1, sp = 0.02 + (1 - skill) * 0.04;
      return this._taser(h, e, dx / l + rand(-sp, sp), dy / l + rand(-sp, sp), dz / l + rand(-sp, sp));
    }
    if (e.ammo <= 0) { g.audio?.at('click', h.x, h.y + 1.4, h.z, 0.5); e.cool = 0.4; this.reloadFor(h); return false; }
    if (d.action && e.cycled === false) { this.cycleFor(h, e); return false; }
    if (d.rocket) { e.cool = d.gap * rand(2.5, 4); return this._rocket(h, e, aim, skill); }
    e.ammo--; e.cool = d.gap * rand(2.2, 4.5);
    if (d.lock) this._pan(h, e);
    const m = e.muzzleWorld || [h.x, h.y + 1.4 * h.scale, h.z];
    let dx = aim[0] - m[0], dy = aim[1] - m[1], dz = aim[2] - m[2];
    let l = Math.hypot(dx, dy, dz) || 1;
    // (from a moving car, the more so the faster it goes)
    const sp = d.spread * 2 + (1 - skill) * 0.075 + (h.speed > 1 ? 0.03 : 0) + clamp01(h.h.pain / 90) * 0.05 + (down ? 0.03 : 0) + (h.car ? clamp01(Math.hypot(h.car.vx, h.car.vz) / 22) * 0.045 : 0);
    dx = dx / l + rand(-sp, sp); dy = dy / l + rand(-sp, sp) * 0.7; dz = dz / l + rand(-sp, sp);
    l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    for (let i = 0, n = d.pellets || 1; i < n; i++) {
      let ex = dx, ey = dy, ez = dz;
      if (d.pelletSpread) { ex += rand(-1, 1) * d.pelletSpread; ey += rand(-1, 1) * d.pelletSpread; ez += rand(-1, 1) * d.pelletSpread; const k = Math.hypot(ex, ey, ez); ex /= k; ey /= k; ez /= k; }
      this._bullet(h, d, m[0], m[1], m[2], ex, ey, ez, d.power, i ? 1 : 0, this._carAround(h, m));
    }
    h.anim.recoil = 1;
    this._muzzle(m, dx, dy, dz, d);
    g.mp?.npcGun?.(h, d.id, m, [dx, dy, dz]);
    if (!d.lock && !d.action) this._casing(h, m, dx, dz);
    if (d.action) { e.cycled = false; if (e.ammo > 0) this.cycleFor(h, e, 0.18); }
    g.audio?.at(d.sound, m[0], m[1], m[2], 1);
    g.minds?.noise(m[0], m[1], m[2], d.loud, 'gunshot', h);
    g.minds?.witness({ kind: 'shot', actor: h, weapon: d.id, x: m[0], y: m[1], z: m[2] });
    return true;
  }

  /**
   * A taser. With its wires already in somebody, the trigger sends another
   * cycle down them; otherwise it fires a cartridge, and if the probes find a
   * person inside seven metres that person stops being in charge of their body.
   */
  _taser(h, e, dx, dy, dz) {
    const g = this.game, d = e.def, m = e.muzzleWorld || [h.x, h.y + 1.4 * h.scale, h.z];
    const w = e.wire;
    if (w && w.hit && w.target && !w.target.removed && w.life > 0) {
      w.zap = d.cycle; w.target.tase(d.cycle, h);
      e.cool = 0.6;
      g.audio?.at('taser', m[0], m[1], m[2], 0.9);
      g.minds?.noise(m[0], m[1], m[2], 80, 'crackle', h);
      return true;
    }
    if (e.ammo <= 0) { g.audio?.at('click', m[0], m[1], m[2], 0.6); e.cool = 0.3; this.reloadFor(h); return false; }
    e.ammo--; e.cool = d.gap;
    this._dropWire(e);
    let far = d.range;
    const wall = g.world.rayWorld(m[0], m[1], m[2], dx, dy, dz, far);
    if (wall >= 0) far = wall;
    // a car's glass and its doors stop the probes (unless the window is already gone)
    if (g.traffic) for (const c of g.traffic.cars) { const t = c.ray(m[0], m[1], m[2], dx, dy, dz, far, _ch); if (t >= 0 && t < far && _ch.glass !== -2) far = t; }
    const ph = g.rayPeople(m[0], m[1], m[2], dx, dy, dz, far, h, 0.04);
    h.anim.recoil = 0.35;
    g.audio?.at('tasershot', m[0], m[1], m[2], 0.9);
    g.gore.puff('smoke', m[0] + dx * 0.1, m[1] + dy * 0.1, m[2] + dz * 0.1, 0.12, 0.3, 0.8, 0.8, 0.75);
    g.minds?.noise(m[0], m[1], m[2], d.loud, 'crackle', h);
    const fx = g.gore.fx;
    if (ph) {
      const t = ph.human;
      // the probes skate off a helmet, and stick in a vest without reaching the skin (a thin one, only sometimes)
      const am = t.gone[ph.part] ? null : t.armourAt(ph.part, ph.lp, ph.ln);
      const stopped = !!am && (am !== 'soft2' || chance(0.5));
      e.wire = { target: t, part: ph.part, lp: ph.lp.slice(), ln: ph.ln.slice(), life: stopped ? 0.5 : 24, zap: stopped ? 0 : d.cycle, hit: !stopped, q: [fx.alloc(), fx.alloc()], spark: 0, buzz: 0 };
      if (!stopped) {
        t.tase(d.cycle, h);
        g.minds?.witness({ kind: 'attack', actor: h, victim: t, weapon: 'taser', part: ph.part, x: t.x, y: t.y + 1.2, z: t.z, rep: null });
        if (h.isPlayer) g.ui?.hitMark();
      }
    } else {
      // a miss: the wires lie where they fell for a moment
      e.wire = { target: null, end: [m[0] + dx * far, m[1] + dy * far - 0.3, m[2] + dz * far], life: 0.6, zap: 0, hit: false, q: [fx.alloc(), fx.alloc()], spark: 0, buzz: 0 };
    }
    return true;
  }
  _dropWire(item) {
    const w = item.wire;
    if (!w) return;
    for (const q of w.q) this.game.gore.fx.release(q);
    item.wire = null;
  }

  /** The wires, drawn from muzzle to probes, and the current kept flowing while the cycle lasts. */
  _wires(it, dt) {
    const g = this.game, w = it.wire, h = it.holder, fx = g.gore.fx, cam = g.camera.position;
    w.life -= dt; w.zap -= dt;
    const t = w.target;
    if (w.life <= 0 || !h || h.weapon !== it || !it.muzzleWorld || (t && (t.removed || t.gone[w.part]))) { this._dropWire(it); return; }
    const m = it.muzzleWorld;
    let ex, ey, ez;
    if (t) { t.bodies[w.part].toWorld(w.lp[0], w.lp[1], w.lp[2], _a); ex = _a[0]; ey = _a[1]; ez = _a[2]; } else { ex = w.end[0]; ey = w.end[1]; ez = w.end[2]; }
    const len = Math.hypot(ex - m[0], ey - m[1], ez - m[2]);
    if (len > it.def.range + 2.5) { this._dropWire(it); return; }
    const live = w.zap > 0 && t;
    for (let k = 0; k < 2; k++) {
      // two wires, a hand's width apart where they land
      const o = (k ? 0.045 : -0.045), q = w.q[k];
      if (q < 0) continue;
      const bx = ex + o * (ez - m[2]) / (len || 1), by = ey + (k ? 0.03 : -0.03), bz = ez - o * (ex - m[0]) / (len || 1);
      const dx = bx - m[0], dy = by - m[1], dz = bz - m[2];
      const vx = cam.x - m[0], vy = cam.y - m[1], vz = cam.z - m[2];
      let sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx;
      const sl = Math.hypot(sx, sy, sz) || 1, wd = 0.004 + 0.0012 * Math.hypot(vx, vy, vz);
      sx = sx / sl * wd; sy = sy / sl * wd; sz = sz / sl * wd;
      fx.corners(q, m[0] - sx, m[1] - sy, m[2] - sz, bx - sx, by - sy, bz - sz, bx + sx, by + sy, bz + sz, m[0] + sx, m[1] + sy, m[2] + sz);
      const uvw = WHITE_UV();
      fx.uvRect(q, uvw[0], uvw[1], uvw[2], uvw[3]);
      const f = live ? 0.75 + 0.25 * Math.sin(g.time * 90 + k) : 0.5;
      fx.tint(q, live ? 0.75 : 0.5, live ? 0.9 : 0.52, live ? 1 : 0.56, f);
    }
    if (live) {
      t.tased = Math.max(t.tased, Math.min(w.zap, 0.3));
      w.spark -= dt; w.buzz -= dt;
      if (w.spark <= 0) { w.spark = 0.07; g.gore.puff('flash', ex + rand(-0.05, 0.05), ey + rand(-0.05, 0.05), ez + rand(-0.05, 0.05), rand(0.05, 0.11), 0.05, 0.7, 0.88, 1); }
      if (w.buzz <= 0) { w.buzz = 0.42; g.audio?.at('taser', ex, ey, ez, 0.85); g.minds?.noise(ex, ey, ez, 78, 'crackle', h); }
    }
  }

  fire() {
    const g = this.game, p = g.player, e = this.equipped;
    if (e && e.def.flame) return this._flame(p, e);
    if (e && e.def.frost) return this._frost(p, e);
    if (e && e.def.hold === 'bow') return this._draw(p, e);
    // shells going in one at a time: the trigger stops the loading, if there is a shell in it to fire
    if (e && p.reload && p.reload.kind === 'tube' && p.reload.item === e && e.ammo > 0) { this._cancelReload(p); if (e.cycled === false) { this.cycleFor(p, e); return false; } }
    if (!e || !e.def.gun || this.cool > 0 || p.reload || p.swap || p.weapon !== e || p.cuffed || p.cuffing) return false;
    if (!p.h.armOk(-1)) return false;
    if (e.def.taser) {
      if (e.cool > 0) return false;
      const a = g.aim, m = e.muzzleWorld || [p.x, p.y + 1.4, p.z];
      // toward whatever the crosshair is on, as with any gun
      let far = 40;
      const wl = g.world.rayWorld(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far); if (wl >= 0) far = wl;
      const hp = g.rayPeople(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far, p, 0.03); if (hp) far = hp.t;
      let dx = a.ox + a.dx * far - m[0], dy = a.oy + a.dy * far - m[1], dz = a.oz + a.dz * far - m[2];
      const l = Math.hypot(dx, dy, dz) || 1;
      if (l < 0.6) { dx = a.dx; dy = a.dy; dz = a.dz; } else { dx /= l; dy /= l; dz /= l; }
      const ok = this._taser(p, e, dx, dy, dz);
      this.cool = e.cool;
      g.ui?.ammoChanged();
      return ok;
    }
    const d = e.def;
    if (e.ammo <= 0) { g.audio?.play('click', 0.6); this.cool = 0.25; this.reload(); return false; }
    // a bolt or a pump that has not been worked since the last shot: the trigger works it
    if (d.action && e.cycled === false) { this.cycleFor(p, e); return false; }
    if (d.lock) {
      // a flint strikes the frizzen (or the match dips into the pan): the priming flashes, and a moment later, the charge
      if (this.lockT) return false;
      this.cool = d.gap;
      this._pan(p, e);
      if (chance(d.misfire)) { g.ui?.toast(d.lock === 'match' ? 'The priming fizzled. Try again.' : 'A flash in the pan. Try again.'); return true; }
      this.lockT = { t: d.delay, e };
      return true;
    }
    if (d.arrow) return this._shoot(p, e, 1);
    if (d.rocket) return this._rocket(p, e);
    return this._discharge(p, e);
  }

  /** The bow drawn back, a frame at a time while the trigger is held; let go and it looses (in update). */
  _draw(p, e) {
    const g = this.game, d = e.def;
    if (p.reload || p.swap || p.weapon !== e || p.cuffed || p.cuffing || !p.h.armOk(-1) || !p.h.armOk(1)) return false;
    if (e.ammo <= 0) { this.reload(); return false; }
    if (this.cool > 0 && !e.draw) return false;
    if (!e.draw) g.audio?.at('draw', p.x, p.y + 1.5, p.z, 0.55);
    // a tired or a hurting arm draws slower
    const k = (0.55 + 0.45 * clamp01(p.h.stamina / 60)) * (p.h.pain > 60 ? 0.7 : 1);
    e.draw = Math.min(1, (e.draw || 0) + g.dt / d.drawT * k);
    this.drawing = e;
    // and holding it at full draw is work
    if (e.draw >= 1) p.h.spend(g.dt * 2.5);
    return true;
  }

  /** The string let go: barely drawn, it is let down again; otherwise the arrow goes. */
  _loose(h, e) {
    const k = e.draw || 0;
    e.draw = 0;
    if (k < 0.2) return false;
    return this._shoot(h, e, k);
  }

  /**
   * An arrow (or a bolt) away, `k` being how far the bow was drawn. It is sent
   * on the arc that brings it down on what the eye is on (the player's), or
   * on `aim` (anybody else's); straight along the line of sight when that
   * is out of its reach.
   */
  _shoot(h, e, k, aim = null) {
    const g = this.game, d = e.def, A = g.arrows;
    if (!A || e.ammo <= 0) return false;
    e.ammo--;
    if (d.hold !== 'bow') e.cocked = false;
    const m = e.muzzleWorld || [h.x, h.y + 1.45 * h.scale, h.z];
    let tx, ty, tz;
    if (aim) { tx = aim[0]; ty = aim[1]; tz = aim[2]; }
    else {
      const a = g.aim;
      let far = 200;
      const w = g.world.rayWorld(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far); if (w >= 0) far = w;
      const ph = g.rayPeople(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far, h, 0.02); if (ph) far = ph.t;
      for (const o of g.props) { if (o.kind === 'weapon') continue; const t = o.vox ? o.vox.ray(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far) : rayBody(o.body, a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far, null); if (t >= 0 && t < far) far = t; }
      tx = a.ox + a.dx * far; ty = a.oy + a.dy * far; tz = a.oz + a.dz * far;
    }
    const v = d.speed * (0.3 + 0.7 * k);
    let sx = tx - m[0], sy = ty - m[1], sz = tz - m[2];
    const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
    let dir = sl > 0.8 ? lob(m[0], m[1], m[2], tx, ty, tz, v) : null;
    if (!dir || dir[0] * sx + dir[1] * sy + dir[2] * sz < 0.94) dir = [sx, sy, sz];
    const sp = h.isPlayer ? d.spread * (h.speed > 2 ? 2.5 : 1) * (h.crouching ? 0.7 : 1) * (1.6 - 0.6 * k) * (g.aiming ? 0.55 : 1) : d.spread * 2.5 + 0.012;
    let dx = dir[0] + rand(-sp, sp), dy = dir[1] + rand(-sp, sp), dz = dir[2] + rand(-sp, sp);
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    A.loose(h, d.arrow, m[0], m[1], m[2], dx * v + (h.vx || 0), dy * v, dz * v + (h.vz || 0), d.power * (0.3 + 0.7 * k), d.id);
    g.mp?.arrowFx(d.arrow, [m[0], m[1], m[2]], [dx * v, dy * v, dz * v], d.id);
    h.anim.recoil = d.hold === 'bow' ? 0.35 : 0.7;
    if (h.isPlayer) {
      this.cool = d.gap;
      g.camPitch += d.kick * rand(0.8, 1.2); g.camYaw += d.kick * rand(-0.4, 0.4);
      g.shake = Math.max(g.shake, d.hold === 'bow' ? 0.15 : 0.35);
      g.audio?.play(d.sound, 1);
      g.ui?.ammoChanged();
    } else g.audio?.at(d.sound, m[0], m[1], m[2], 1);
    g.minds?.noise(m[0], m[1], m[2], d.loud, 'twang', h);
    g.minds?.witness({ kind: 'shot', actor: h, weapon: d.id, x: m[0], y: m[1], z: m[2] });
    // the next arrow out of the quiver at once
    if (d.hold === 'bow' && e.ammo <= 0) this.reloadFor(h);
    return true;
  }

  /**
   * FIRE on a grenade: the arm drawn back and, partway into it, the pin pulled with the other hand. The player's is
   * held there for as long as FIRE is (the longer, the further it will go: Weapons._throws); anybody else's goes
   * straight on over, at `aim` (npcThrow).
   */
  _windup(h, e) {
    const g = this.game;
    if (!e || !e.def.grenade || e.ammo <= 0 || h.throwing || h.swap || h.reload || h.anim.busy || h.cuffed || h.cuffing || h.car || h.state !== ST.ANIM || !h.h.armOk(-1)) return false;
    if (!g.grenades || !h.anim.play('grenadeThrow')) return false;
    const act = h.anim.action;
    if (h.isPlayer) { act.hold = act.clip.dur * act.clip.holdAt; h.yaw += clamp(wrapAngle(g.camYaw - h.yaw), -1.2, 1.2); h.intent.face = g.camYaw; }
    h.throwing = { item: e, k: 0.12, aim: null, pin: false };
    return true;
  }

  /** Somebody other than the player throws the grenade in their hand at `aim` (a point). True once it has begun. */
  npcThrow(h, aim) {
    const e = h.weapon;
    if (!e || !e.def.grenade || !this._windup(h, e)) return false;
    h.throwing.aim = [aim[0], aim[1], aim[2]];
    return true;
  }

  /**
   * Every grenade throw going on, a frame of each: the pin out partway into the wind-up, the player's thrown further
   * the longer it is held back, and away at the moment the arm comes over. Knocked down, out cold or the arm gone
   * useless with the pin out, it falls from the hand, live; put off any other way (a car, a swap), the pin goes back.
   */
  _throws(dt) {
    const g = this.game;
    for (const h of g.humans) {
      const th = h.throwing;
      if (!th) continue;
      const act = h.anim.action, mine = !!act && act.name === 'grenadeThrow';
      if (h.removed || !mine || h.state !== ST.ANIM || !h.h.conscious || !h.h.armOk(-1) || h.weapon !== th.item || h.car || h.swap) {
        h.throwing = null;
        if (mine) h.anim.action = null;
        const hurt = h.removed || h.state !== ST.ANIM || !h.h.conscious || !h.h.armOk(-1);
        if (th.pin && hurt && !h.removed && th.item.ammo > 0) this._toss(h, th, true);
        continue;
      }
      if (act.hold != null) th.k = Math.min(1, th.k + dt / 0.9);
      if (h.isPlayer) h.intent.face = g.camYaw;
      const u = act.t / act.clip.dur;
      if (!th.pin && u >= act.clip.pin) { th.pin = true; g.audio?.at('pin', h.x, h.y + 1.4 * h.scale, h.z, 0.5); }
      if (u >= act.clip.release) { h.throwing = null; this._toss(h, th, false); }
    }
  }

  /**
   * One grenade out of the hand, live: thrown (the player's along the crosshair, a little above it, harder the longer
   * it was held back; anybody else's on the arc that brings it down on what they threw it at), or let fall.
   */
  _toss(h, th, dropped) {
    const g = this.game, e = th.item, G = g.grenades;
    if (!G || e.ammo <= 0) return false;
    e.ammo--;
    const hand = h.bodies[P.HAND_R], x = hand.px, y = hand.py, z = hand.pz;
    let vx, vy, vz;
    if (dropped) { vx = hand.vx * 0.4; vy = Math.min(0, hand.vy) * 0.4; vz = hand.vz * 0.4; }
    else if (th.aim) {
      const a = th.aim, d = Math.max(1.5, Math.hypot(a[0] - x, a[2] - z));
      const v = clamp(Math.sqrt(9.81 * d * 1.15), 5, 19);
      const dir = lob(x, y, z, a[0], a[1], a[2], v) || [(a[0] - x) / d * 0.7, 0.7, (a[2] - z) / d * 0.7];
      vx = dir[0] * v + (h.vx || 0) * 0.5; vy = dir[1] * v; vz = dir[2] * v + (h.vz || 0) * 0.5;
    } else {
      const a = g.aim, v = 5.5 + 13.5 * th.k;
      let dx = a.dx, dy = a.dy + 0.22, dz = a.dz;
      const l = Math.hypot(dx, dy, dz) || 1;
      vx = dx / l * v + (h.vx || 0) * 0.5; vy = dy / l * v; vz = dz / l * v + (h.vz || 0) * 0.5;
    }
    const fuse = rand(3.2, 4.2);
    e.thrownT = g.time;
    const gr = G.live(h, x, y, z, vx, vy, vz, fuse, false);
    gr.body.skipIsland = h.island || null;
    g.mp?.grenadeFx?.([x, y, z], [vx, vy, vz], fuse);
    this.stats.grenades = (this.stats.grenades || 0) + 1;
    if (dropped) { if (h.isPlayer) g.ui?.toast('You let go of it with the pin out!'); }
    else {
      g.audio?.at('whoosh', x, y, z, 0.3);
      g.minds?.witness({ kind: 'shot', actor: h, weapon: e.def.id, x, y, z });
    }
    if (h.isPlayer) g.ui?.ammoChanged();
    if (e.ammo <= 0) this._usedUp(h, e);
    return true;
  }

  /** The last of something thrown: nothing left in the hand (and nothing to put away). */
  _usedUp(h, e) {
    if (h.isPlayer && this.inventory.includes(e)) this.current = -1;
    this.remove(e);
    if (h.isPlayer) this.game.ui?.weaponsChanged();
  }

  /**
   * A rocket away: toward whatever the crosshair is on (the player's), or `aim` (anybody else's), held a touch high for
   * the little it drops on the way. Out of the back of the tube, the back blast (_backblast). Not from a car seat.
   */
  _rocket(h, e, aim = null, skill = 0.6) {
    const g = this.game, d = e.def, A = g.army;
    if (!A || e.ammo <= 0) return false;
    if (h.car) { if (h.isPlayer) { this.cool = 0.6; g.ui?.toast('Not in here: the back blast would fill the car.'); } return false; }
    const m = e.muzzleWorld || [h.x, h.y + 1.45 * h.scale, h.z];
    let tx, ty, tz;
    if (aim) { tx = aim[0]; ty = aim[1]; tz = aim[2]; }
    else {
      const a = g.aim;
      let far = 400;
      const w = g.world.rayWorld(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far); if (w >= 0) far = w;
      const ph = g.rayPeople(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far, h, 0.02); if (ph) far = ph.t;
      for (const o of g.props) { if (o.kind === 'weapon') continue; const t = o.vox ? o.vox.ray(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far) : rayBody(o.body, a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far, null); if (t >= 0 && t < far) far = t; }
      if (g.traffic) for (const c of g.traffic.cars) { const t = c.ray(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far, _ch); if (t >= 0 && t < far) far = t; }
      if (g.air && g.air.list.length) { const ah = g.air.ray(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far, null); if (ah) far = ah.t; }
      tx = a.ox + a.dx * far; ty = a.oy + a.dy * far; tz = a.oz + a.dz * far;
    }
    let dx = tx - m[0], dy = ty - m[1], dz = tz - m[2];
    let l = Math.hypot(dx, dy, dz);
    if (l < 0.7) { const a = g.aim; dx = h.isPlayer ? a.dx : Math.sin(h.yaw); dy = h.isPlayer ? a.dy : 0; dz = h.isPlayer ? a.dz : Math.cos(h.yaw); l = 1; }
    // (it drops a little over a long way: about as much higher)
    const tof = l / 135;
    dy += 0.6 * tof * tof;
    const sp = h.isPlayer ? d.spread * (h.speed > 2 ? 2.4 : 1) * (h.crouching ? 0.7 : 1) * (g.aiming ? 0.55 : 1)
      : d.spread * 2 + (1 - skill) * 0.03 + clamp01(h.h.pain / 90) * 0.04 + (h.speed > 1 ? 0.02 : 0);
    dx = dx / l + rand(-sp, sp); dy = dy / l + rand(-sp, sp); dz = dz / l + rand(-sp, sp);
    l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    e.ammo--;
    // off from where its warhead sat in the mouth of the tube
    const sx = m[0] + dx * 0.36, sy = m[1] + dy * 0.36, sz = m[2] + dz * 0.36;
    A.launch('rocket', h, sx, sy, sz, dx, dy, dz, null, null, null);
    g.mp?.rocketFx?.([sx, sy, sz], [dx, dy, dz]);
    g.gore.puff('flash', sx, sy, sz, 0.5, 0.06, 1, 0.85, 0.55);
    g.gore.puff('smoke', sx, sy, sz, 0.35, 0.9, 0.82, 0.8, 0.76);
    this._backblast(h, e, dx, dy, dz);
    h.anim.recoil = 1;
    this.stats.rockets = (this.stats.rockets || 0) + 1;
    if (h.isPlayer) {
      this.cool = d.gap;
      g.camPitch += d.kick * rand(0.8, 1.2); g.camYaw += d.kick * rand(-0.4, 0.4);
      g.shake = Math.max(g.shake, 1.1);
      g.audio?.play(d.sound, 1);
      g.ui?.ammoChanged();
    } else g.audio?.at(d.sound, m[0], m[1], m[2], 1);
    g.minds?.noise(m[0], m[1], m[2], d.loud, 'gunshot', h);
    g.minds?.witness({ kind: 'shot', actor: h, weapon: d.id, x: m[0], y: m[1], z: m[2] });
    return true;
  }

  /**
   * The back blast: flame and a great cloud of smoke and dust out of the back of the tube, the way the rocket did not
   * go; anybody close behind it, in its cone and with nothing between, is thrown, struck and scalded by it.
   */
  _backblast(h, e, dx, dy, dz) {
    const g = this.game, d = e.def, R = 5;
    rotv(e.q, d.back[0], d.back[1], d.back[2], _a);
    const bx = e.px + _a[0], by = e.py + _a[1], bz = e.pz + _a[2];
    g.gore.puff('flash', bx - dx * 0.35, by - dy * 0.35, bz - dz * 0.35, 0.95, 0.1, 1, 0.75, 0.4);
    for (let i = 0; i < 12; i++) {
      const k = 0.3 + i * 0.32, w = 0.15 + k * 0.18;
      g.gore.puff('smoke', bx - dx * k + rand(-w, w), by - dy * k + rand(-0.1, 0.3), bz - dz * k + rand(-w, w), rand(0.5, 0.85) + k * 0.16, rand(2.4, 3.8), 0.84, 0.82, 0.78);
    }
    // and off the ground under it, dust
    const gy = groundHeight(bx, bz);
    if (by - gy < 1.4) for (let i = 0; i < 4; i++) g.gore.puff('smoke', bx - dx * (1 + i * 0.6) + rand(-0.5, 0.5), gy + 0.2, bz - dz * (1 + i * 0.6) + rand(-0.5, 0.5), rand(0.7, 1.1), rand(2, 3), 0.62, 0.56, 0.48);
    g.lights?.ask('point', bx, by, bz, 0xffa050, 30, 10, 0, -1, 0, 1);
    for (const o of g.humans) {
      if (o === h || o.removed || !o.h.alive) continue;
      const c = o.bodies[P.CHEST], ox = c.px - bx, oy = c.py - by, oz = c.pz - bz, r = Math.hypot(ox, oy, oz);
      if (r > R || r < 0.01) continue;
      // (how nearly straight behind: nothing beyond about fifty degrees off it)
      const behind = -(ox * dx + oy * dy + oz * dz) / r;
      if (behind < 0.62) continue;
      if (g.world.rayWorld(bx, by, bz, ox / r, oy / r, oz / r, r) >= 0) continue;
      const f = (1 - r / R) * Math.min(1, (behind - 0.62) / 0.3);
      if (f < 0.04) continue;
      this.stats.backblast = (this.stats.backblast || 0) + 1;
      const ux = ox / r, uy = oy / r, uz = oz / r;
      if (!o.h.god && !o.puppet) {
        if (f > 0.2 && o.state !== ST.RAGDOLL) o.toRagdoll();
        if (o.state === ST.RAGDOLL) for (const b of o.bodies) { b.vx += ux * f * 9; b.vy += (0.3 + Math.max(0, uy)) * f * 5; b.vz += uz * f * 9; }
      }
      for (const part of [P.CHEST, P.HEAD, P.ABDOMEN]) {
        if (o.gone[part]) continue;
        const b = o.bodies[part];
        o.hit({ part, type: 'blunt', power: f * 2.4 * rand(0.8, 1.2), point: [b.px - ux * 0.1, b.py, b.pz - uz * 0.1], dir: [ux, uy, uz], impulse: 0, attacker: h, weapon: d.id });
        if (!o.puppet && !o.h.god) o.h.burn(part, f * 30 * rand(0.7, 1.2), true);
      }
      o.mind?.note('felt', 'blast', 'was caught by the back blast of a rocket launcher', 1);
      if (o.isPlayer) g.shake = Math.max(g.shake, 1.6);
    }
  }

  /** The priming in the pan going off: a spit of flame and a puff of smoke at the lock. */
  _pan(h, e) {
    const g = this.game, at = e.lockWorld || e.muzzleWorld || [h.x, h.y + 1.4, h.z];
    g.gore.puff('flash', at[0], at[1] + 0.02, at[2], 0.14, 0.06, 1, 0.85, 0.5);
    g.gore.puff('smoke', at[0], at[1] + 0.05, at[2], 0.28, 1.4, 0.86, 0.86, 0.84);
    g.audio?.at(e.def.lock === 'match' ? 'match' : 'flint', at[0], at[1], at[2], 0.8);
  }

  /** The charge goes off: the round (or the shot) toward the crosshair, and everything that comes with it. */
  _discharge(p, e) {
    const g = this.game, d = e.def;
    e.ammo--; this.cool = d.gap; this.heat = Math.min(1, this.heat + (d.auto ? 0.13 : 0.3));
    // from the muzzle toward whatever the crosshair is on
    const a = g.aim;
    let far = 220;
    const w = g.world.rayWorld(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far);
    if (w >= 0) far = w;
    const ph = g.rayPeople(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far, p, 0.02);
    if (ph) far = ph.t;
    for (const o of g.props) { const t = o.vox ? o.vox.ray(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far) : rayBody(o.body, a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far, null); if (t >= 0 && t < far) far = t; }
    // (the crosshair on a car, a tyre say, is where on it the round goes: not your own, that you are shooting out of)
    if (g.traffic) for (const c of g.traffic.cars) {
      if (c === p.car) continue;
      const ex = c.x - a.ox, ez = c.z - a.oz, al = ex * a.dx + ez * a.dz;
      if (al < -3 || al > far + 3 || (ex - a.dx * al) ** 2 + (ez - a.dz * al) ** 2 > 12) continue;
      const t = c.ray(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far, _ch);
      if (t >= 0 && t < far) far = t;
    }
    const tx = a.ox + a.dx * far, ty = a.oy + a.dy * far, tz = a.oz + a.dz * far;
    const m = e.muzzleWorld || [p.x, p.y + 1.4, p.z];
    let dx = tx - m[0], dy = ty - m[1], dz = tz - m[2];
    let l = Math.hypot(dx, dy, dz) || 1;
    // something right in front of the barrel: shoot where the camera looks
    if (l < 0.7) { dx = a.dx; dy = a.dy; dz = a.dz; l = 1; }
    const sp = d.spread * (1 + this.heat * 2.2) * (p.speed > 2 ? 1.8 : 1) * (p.crouching ? 0.6 : 1) * (g.aiming ? 0.5 : 1) * (p.state === ST.RAGDOLL ? 1.6 : 1) * (g.scoped ? 0.04 : 1);
    dx = dx / l + rand(-sp, sp); dy = dy / l + rand(-sp, sp); dz = dz / l + rand(-sp, sp);
    l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    // a handful of shot goes out in a cone; anything else is one round
    const n = d.pellets || 1, ps = d.pelletSpread || 0;
    for (let i = 0; i < n; i++) {
      let ex = dx, ey = dy, ez = dz;
      if (ps) { const r = Math.sqrt(Math.random()) * ps, th = rand(0, 6.283); ex += Math.cos(th) * r * dz; ey += Math.sin(th) * r; ez -= Math.cos(th) * r * dx; const k = Math.hypot(ex, ey, ez); ex /= k; ey /= k; ez /= k; }
      this._bullet(p, d, m[0], m[1], m[2], ex, ey, ez, d.power, i ? 1 : 0, this._carAround(p, m));
    }
    g.mp?.gunFx(d.id, [m[0], m[1], m[2]], [dx, dy, dz]);
    // what the shooter feels and sees
    p.anim.recoil = 1;
    g.camPitch += d.kick * rand(0.8, 1.2); g.camYaw += d.kick * rand(-0.45, 0.45);
    g.shake = Math.max(g.shake, d.lock ? 0.9 : d.auto ? 0.45 : 0.6);
    this._muzzle(m, dx, dy, dz, d);
    if (!d.lock && !d.action) this._casing(p, m, dx, dz);
    if (d.action) { e.cycled = false; if (e.ammo > 0) this.cycleFor(p, e, 0.16); }
    g.audio?.play(d.sound, 1);
    g.minds?.noise(m[0], m[1], m[2], d.loud, 'gunshot', p);
    g.minds?.witness({ kind: 'shot', actor: p, weapon: d.id, x: m[0], y: m[1], z: m[2] });
    g.ui?.ammoChanged();
    return true;
  }

  /** The flash and the smoke at the muzzle: a puff from a modern round; from black powder, a great white cloud. */
  _muzzle(m, dx, dy, dz, d) {
    const g = this.game;
    if (d.smoke) {
      g.gore.puff('flash', m[0] + dx * 0.25, m[1] + dy * 0.25, m[2] + dz * 0.25, 0.95 * d.smoke * 0.6, 0.08, 1, 0.82, 0.5);
      for (let i = 0; i < 9; i++) {
        const k = 0.2 + i * 0.22 * d.smoke;
        g.gore.puff('smoke', m[0] + dx * k + rand(-0.15, 0.15), m[1] + dy * k + rand(-0.1, 0.15), m[2] + dz * k + rand(-0.15, 0.15), rand(0.45, 0.8) * d.smoke, rand(2.6, 4.2), 0.9, 0.9, 0.88);
      }
      if (g.voxels) for (let i = 0; i < 6; i++) g.voxels.chip(m[0], m[1], m[2], dx * rand(4, 9), dy * rand(4, 9) + rand(0, 1), dz * rand(4, 9), WAD, WAD_COL, 0);
      g.lights?.ask('point', m[0], m[1], m[2], 0xffb060, 26, 9, 0, -1, 0, 1);
      return;
    }
    g.gore.puff('flash', m[0] + dx * 0.12, m[1] + dy * 0.12, m[2] + dz * 0.12, d.auto ? 0.5 : 0.36, 0.055, 1, 0.92, 0.7);
    g.gore.puff('smoke', m[0] + dx * 0.2, m[1] + dy * 0.2, m[2] + dz * 0.2, 0.22, 0.7, 0.75, 0.75, 0.75);
  }

  /**
   * One frame of fire from the player's flamethrower, toward whatever is under
   * the crosshair. Fuel goes at ten units a second.
   */
  _flame(p, e) {
    const g = this.game, d = e.def, dt = g.dt;
    if (p.reload || p.swap || p.weapon !== e || p.cuffed || p.cuffing || !p.h.armOk(-1)) return false;
    if (e.ammo <= 0) { if (!this._dry) { this._dry = true; g.audio?.play('click', 0.5); g.ui?.toast('Out of fuel. Reload.'); } return false; }
    this._dry = false;
    e.burnT = (e.burnT || 0) + dt;
    while (e.burnT >= d.gap && e.ammo > 0) { e.burnT -= d.gap; e.ammo--; g.ui?.ammoChanged(); }
    const a = g.aim, m = e.muzzleWorld || [p.x, p.y + 1.3, p.z];
    let far = 9;
    const wl = g.world.rayWorld(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far); if (wl >= 0) far = wl;
    let dx = a.ox + a.dx * far - m[0], dy = a.oy + a.dy * far - m[1], dz = a.oz + a.dz * far - m[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    if (l < 0.6) { dx = a.dx; dy = a.dy; dz = a.dz; } else { dx /= l; dy /= l; dz /= l; }
    // aim a little high: the stream drops
    dy += 0.05;
    g.fire?.spray(p, m[0] + dx * 0.05, m[1] + dy * 0.05, m[2] + dz * 0.05, dx, dy, dz, dt);
    g.audio?.loop('flame' + p.id, 'flame', m[0], m[1], m[2], 1);
    p.anim.recoil = Math.max(p.anim.recoil || 0, 0.15);
    g.shake = Math.max(g.shake, 0.12);
    this._flameT = (this._flameT || 0) - dt;
    if (this._flameT <= 0) {
      this._flameT = 0.5;
      g.minds?.noise(m[0], m[1], m[2], d.loud, 'flame', p);
      g.minds?.witness({ kind: 'shot', actor: p, weapon: d.id, x: m[0], y: m[1], z: m[2] });
    }
    return true;
  }

  /**
   * Somebody other than the player (a bot) works a flamethrower or a frost thrower at a point, one frame of it, as
   * _flame and _frost do for you. Returns true if it is spraying.
   */
  npcSpray(h, aim, dt) {
    const g = this.game, e = h.weapon;
    if (!e || !(e.def.flame || e.def.frost) || h.reload || h.swap || h.cuffed || h.cuffing || h.state !== ST.ANIM || !h.h.armOk(-1)) return false;
    if (e.ammo <= 0) { this.reloadFor(h); return false; }
    const d = e.def, flame = !!d.flame;
    e.burnT = (e.burnT || 0) + dt;
    while (e.burnT >= d.gap && e.ammo > 0) { e.burnT -= d.gap; e.ammo--; }
    const m = e.muzzleWorld || [h.x, h.y + 1.3, h.z];
    let dx = aim[0] - m[0], dy = aim[1] - m[1], dz = aim[2] - m[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy = dy / l + (flame ? 0.05 : 0.02); dz /= l;
    (flame ? g.fire : g.frost)?.spray(h, m[0] + dx * 0.05, m[1] + dy * 0.05, m[2] + dz * 0.05, dx, dy, dz, dt);
    g.audio?.loop((flame ? 'flame' : 'frost') + h.id, flame ? 'flame' : 'frost', m[0], m[1], m[2], 1);
    h.anim.recoil = Math.max(h.anim.recoil || 0, flame ? 0.15 : 0.1);
    e.noiseT = (e.noiseT || 0) - dt;
    if (e.noiseT <= 0) {
      e.noiseT = 0.5;
      g.minds?.noise(m[0], m[1], m[2], d.loud, flame ? 'flame' : 'hiss', h);
      g.minds?.witness({ kind: 'shot', actor: h, weapon: d.id, x: m[0], y: m[1], z: m[2] });
    }
    return true;
  }

  /**
   * One frame of the frost thrower: a freezing mist toward whatever is under
   * the crosshair, ten units of coolant a second.
   */
  _frost(p, e) {
    const g = this.game, d = e.def, dt = g.dt;
    if (p.reload || p.swap || p.weapon !== e || p.cuffed || p.cuffing || !p.h.armOk(-1)) return false;
    if (e.ammo <= 0) { if (!this._dry) { this._dry = true; g.audio?.play('click', 0.5); g.ui?.toast('Out of coolant. Reload.'); } return false; }
    this._dry = false;
    e.burnT = (e.burnT || 0) + dt;
    while (e.burnT >= d.gap && e.ammo > 0) { e.burnT -= d.gap; e.ammo--; g.ui?.ammoChanged(); }
    const a = g.aim, m = e.muzzleWorld || [p.x, p.y + 1.3, p.z];
    let far = 8;
    const wl = g.world.rayWorld(a.ox, a.oy, a.oz, a.dx, a.dy, a.dz, far); if (wl >= 0) far = wl;
    let dx = a.ox + a.dx * far - m[0], dy = a.oy + a.dy * far - m[1], dz = a.oz + a.dz * far - m[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    if (l < 0.6) { dx = a.dx; dy = a.dy; dz = a.dz; } else { dx /= l; dy /= l; dz /= l; }
    dy += 0.02;
    g.frost?.spray(p, m[0] + dx * 0.05, m[1] + dy * 0.05, m[2] + dz * 0.05, dx, dy, dz, dt);
    g.audio?.loop('frost' + p.id, 'frost', m[0], m[1], m[2], 1);
    p.anim.recoil = Math.max(p.anim.recoil || 0, 0.1);
    g.shake = Math.max(g.shake, 0.08);
    this._frostT = (this._frostT || 0) - dt;
    if (this._frostT <= 0) {
      this._frostT = 0.5;
      g.minds?.noise(m[0], m[1], m[2], d.loud, 'hiss', p);
      g.minds?.witness({ kind: 'shot', actor: p, weapon: d.id, x: m[0], y: m[1], z: m[2] });
    }
    return true;
  }

  /** Follows one round until it stops. */
  _bullet(shooter, d, ox, oy, oz, dx, dy, dz, power, depth, inCar = null, range = 240) {
    const g = this.game;
    let far = range, what = 0, prop = null, car = null;
    const wn = this._wn || (this._wn = [0, 1, 0]);
    const w = g.world.rayWorld(ox, oy, oz, dx, dy, dz, far, wn);
    if (w >= 0) { far = w; what = 1; }
    const nx = wn[0], ny = wn[1], nz = wn[2];
    for (const o of g.props) {
      if (o.vox) {
        // something made of cubes: only the cubes that are left are in the way
        const t = o.vox.ray(ox, oy, oz, dx, dy, dz, far);
        if (t >= 0 && t < far) { far = t; what = 2; prop = o; }
        continue;
      }
      const t = rayBody(o.body, ox, oy, oz, dx, dy, dz, far, _hit);
      if (t >= 0 && t < far) { far = t; what = 2; prop = o; _c[0] = _hit[3]; _c[1] = _hit[4]; _c[2] = _hit[5]; _b[0] = _hit[0]; _b[1] = _hit[1]; _b[2] = _hit[2]; }
    }
    // a round already inside a car goes until it comes out of the far side of it
    if (inCar) { const t = inCar.exitT(ox, oy, oz, dx, dy, dz, _cx); if (t > 0 && t < far) { far = t; what = 5; } }
    if (g.traffic) for (const c of g.traffic.cars) {
      if (c === inCar) continue;
      const ex = c.x - ox, ez = c.z - oz, along = ex * dx + ez * dz;
      if (along < -3 || along > far + 3 || (ex - dx * along) ** 2 + (ez - dz * along) ** 2 > 9) continue;
      const t = c.ray(ox, oy, oz, dx, dy, dz, far, _ch);
      if (t >= 0 && t < far) { far = t; what = 3; car = c; _chHit.lp = _ch.lp.slice(); _chHit.ln = _ch.ln.slice(); _chHit.glass = _ch.glass; _chHit.tag = _ch.tag; _chHit.wheel = _ch.wheel; }
    }
    // a helicopter (not the one the shooter is sitting in)
    let air = null;
    if (g.air && g.air.list.length) { const ah = g.air.ray(ox, oy, oz, dx, dy, dz, far, shooter && shooter.car && shooter.car.heli ? shooter.car : null); if (ah) { far = ah.t; what = 6; air = ah.heli; } }
    const ph = g.rayPeople(ox, oy, oz, dx, dy, dz, far, depth === 0 ? shooter : null, 0.012);
    if (ph) { far = ph.t; what = 4; }
    const hx = ox + dx * far, hy = oy + dy * far, hz = oz + dz * far;
    if (g.ropes && g.ropes.list.length) g.ropes.shot(ox, oy, oz, dx, dy, dz, far);
    if (what === 6) {
      g.air.shot(air, power, shooter, hx, hy, hz, !!d.rifle);
      g.minds?.noise(hx, hy, hz, 86, 'impact', shooter);
      if (depth === 0) this.tracers.push({ ax: ox, ay: oy, az: oz, bx: hx, by: hy, bz: hz, t: 0, q: g.gore.fx.alloc() });
      return;
    }
    if (depth === 0) this.tracers.push({ ax: ox, ay: oy, az: oz, bx: hx, by: hy, bz: hz, t: 0, q: g.gore.fx.alloc() });

    if (what === 4) {
      const t = ph.human, limb = ph.part >= P.UARM_L;
      // another player's round, seen from here: it marks, it hurts nobody (whoever it hit has been told by its owner)
      if (shooter.puppet) { g.gore.burst(hx, hy, hz, -dx, 0.4, -dz, 6, 2); g.audio?.at('flesh', hx, hy, hz, 0.6); return; }
      const rep = t.hit({ part: ph.part, type: 'bullet', power, point: [hx, hy, hz], dir: [dx, dy, dz], normal: ph.ln, impulse: d.impulse * power / d.power, through: ph.exit, hp: d.hp * power / d.power, attacker: shooter, weapon: d.id, rifle: !!d.rifle, ball: !!d.ball, shot: !!d.shot, sniper: !!d.sniper });
      g.audio?.at('flesh', hx, hy, hz, 0.8);
      if (depth === 0 && far < 1.5 && shooter.weapon && rep && !rep.stopped) g.gore.smear(shooter.weapon, far < 0.8 ? 2 : 1);
      g.minds?.witness({ kind: 'attack', actor: shooter, victim: t, weapon: d.id, part: ph.part, x: hx, y: hy, z: hz, rep });
      if (shooter.isPlayer) g.ui?.hitMark();
      // out the other side, and on
      const goes = rep ? rep.through : true;
      if (goes && depth < 2 && (d.pierce || limb)) {
        const e = ph.exit + 0.02;
        this._bullet(shooter, d, hx + dx * e, hy + dy * e, hz + dz * e, dx + rand(-0.03, 0.03), dy + rand(-0.03, 0.03), dz + rand(-0.03, 0.03), power * (d.pierce ? 0.62 : 0.4), depth + 1);
      }
      return;
    }
    // (a piece of a grenade that went its whole way and met nothing: it has fallen somewhere, and that is all)
    if (what === 0 && d.frag) return;
    if (what === 1) {
      g.gore.hole(hx, hy, hz, nx, ny, nz, false);
      g.gore.puff('smoke', hx + nx * 0.05, hy + ny * 0.05, hz + nz * 0.05, 0.3, 0.45, 0.8, 0.78, 0.74);
      // (forty pieces of a grenade striking at once are one sound, the burst's)
      if (!d.frag || chance(0.1)) { g.audio?.at(chance(0.3) ? 'ricochet' : 'impact', hx, hy, hz, 0.7); g.minds?.noise(hx, hy, hz, 84, 'impact', shooter); }
    } else if (what === 2 && prop.vox) {
      // cubes: the round takes out what it goes through, and may come out of the far side
      const v = prop.vox, wood = v.mat === 'wood';
      const res = v.shoot(ox, oy, oz, dx, dy, dz, power, far + 6);
      if (!v.anchored) v.body.applyImpulse(dx * 18, dy * 18, dz * 18, hx, hy, hz);
      if (wood) g.gore.puff('smoke', hx - dx * 0.05, hy - dy * 0.05, hz - dz * 0.05, 0.3, 0.45, 0.62, 0.5, 0.36);
      else g.gore.puff('flash', hx - dx * 0.03, hy - dy * 0.03, hz - dz * 0.03, 0.2, 0.06, 1, 0.88, 0.6);
      g.audio?.at(wood ? 'splinter' : res ? 'clang' : 'ricochet', hx, hy, hz, 0.8);
      g.minds?.noise(hx, hy, hz, wood ? 80 : 88, 'impact', shooter);
      this.stats.voxHits++;
      if (res && res.power > 0.08 && depth < 3 && v._tEnd > 0) {
        const e = v._tEnd + 0.02;
        if (!wood) g.gore.puff('flash', ox + dx * v._tEnd, oy + dy * v._tEnd, oz + dz * v._tEnd, 0.16, 0.05, 1, 0.85, 0.5);
        this.stats.through++;
        g.minds?.noise(ox + dx * e, oy + dy * e, oz + dz * e, 74, 'through', shooter);
        this._bullet(shooter, d, ox + dx * e, oy + dy * e, oz + dz * e, dx + rand(-0.02, 0.02), dy + rand(-0.02, 0.02), dz + rand(-0.02, 0.02), res.power, depth + 1);
      }
    } else if (what === 2 && prop.thing) {
      // a lamp or a generator: glass breaks, an engine is wrecked a round at a time
      const t = prop.thing, b = prop.body;
      b.applyImpulse(dx * 10, dy * 10, dz * 10, hx, hy, hz);
      g.things?.hurt(t, power, [_b[0], _b[1], _b[2]], 'shot');
      if (t.type === 'generator') {
        const dcl = g.gore._attach(b, g.gore._onFace(b, [_b[0], _b[1], _b[2]], [_c[0], _c[1], _c[2]], 0.1, 0.1, rand(6.28)), HOLE_UV(), null, -1);
        if (dcl) dcl.stain = true;
      } else this._through(shooter, d, b, ox, oy, oz, dx, dy, dz, far, power, depth, 0.04, 'none');
    } else if (what === 2) {
      const b = prop.body;
      b.applyImpulse(dx * 24, dy * 24, dz * 24, hx, hy, hz);
      g.gore.puff('smoke', hx, hy, hz, 0.28, 0.4, 0.7, 0.6, 0.45);
      const dcl = g.gore._attach(b, g.gore._onFace(b, [_b[0], _b[1], _b[2]], [_c[0], _c[1], _c[2]], 0.12, 0.12, rand(6.28)), HOLE_UV(), null, -1);
      if (dcl) dcl.stain = true;
      g.audio?.at('crate', hx, hy, hz, 0.6);
      // a crate is planks: the round goes on through, and out of the far side in a spray of splinters
      if (prop.wood || prop.kind === 'weapon') this._through(shooter, d, b, ox, oy, oz, dx, dy, dz, far, power, depth, prop.wood ? 0.42 : 0, 'wood');
    } else if (what === 3) {
      // into a car: glass, or a door skin; on into whoever is inside, and out of the far side
      const keep = g.traffic.shot(car, _chHit, shooter, d, power, hx, hy, hz);
      g.minds?.noise(hx, hy, hz, 84, 'impact', shooter);
      if (keep * power > 0.1 && depth < 5) this._bullet(shooter, d, hx + dx * 0.02, hy + dy * 0.02, hz + dz * 0.02, dx + rand(-0.015, 0.015), dy + rand(-0.015, 0.015), dz + rand(-0.015, 0.015), power * keep, depth + 1, car);
    } else if (what === 5) {
      const keep = g.traffic.shotOut(inCar, _cx, hx, hy, hz);
      if (keep * power > 0.1 && depth < 5) this._bullet(shooter, d, hx + dx * 0.03, hy + dy * 0.03, hz + dz * 0.03, dx + rand(-0.02, 0.02), dy + rand(-0.02, 0.02), dz + rand(-0.02, 0.02), power * keep, depth + 1, null);
    }
  }

  /**
   * A round that went into a box (a crate, a car) and comes out of the far
   * side of it, losing `loss` of its power on the way: a torn exit hole there,
   * and on it goes. A weapon's thin box (loss 0) is gone through untouched.
   */
  _through(shooter, d, b, ox, oy, oz, dx, dy, dz, tIn, power, depth, loss, kind) {
    const g = this.game;
    const left = power - loss;
    if (left <= 0.1 || depth >= 3) return;
    // the far side of the box, along the same line
    b.toLocal(ox, oy, oz, _a); b.dirToLocal(dx, dy, dz, _c);
    const h = [b.hx, b.hy, b.hz];
    let tOut = Infinity, axis = 0;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(_c[k]) < 1e-9) continue;
      const t = ((_c[k] > 0 ? h[k] : -h[k]) - _a[k]) / _c[k];
      if (t < tOut) { tOut = t; axis = k; }
    }
    if (!(tOut < tIn + 6) || tOut <= tIn) return;
    if (loss > 0 && kind !== 'none') {
      const lp = [_a[0] + _c[0] * tOut, _a[1] + _c[1] * tOut, _a[2] + _c[2] * tOut], ln = [0, 0, 0];
      ln[axis] = _c[axis] > 0 ? 1 : -1;
      const s = kind === 'wood' ? 0.2 : 0.15;
      const dcl = g.gore._attach(b, g.gore._onFace(b, lp, ln, s, s, rand(6.28)), kind === 'wood' ? EXIT_WOOD_UV() : EXIT_METAL_UV(), null, -1);
      if (dcl) dcl.stain = true;
      const ex = ox + dx * tOut, ey = oy + dy * tOut, ez = oz + dz * tOut;
      if (kind === 'wood') g.gore.puff('smoke', ex + dx * 0.08, ey + dy * 0.08, ez + dz * 0.08, 0.3, 0.5, 0.62, 0.5, 0.36);
      else g.gore.puff('flash', ex, ey, ez, 0.16, 0.05, 1, 0.85, 0.5);
      // splinters, or bright flakes of paint and steel, go on ahead of it
      if (g.voxels) for (let i = 0; i < (kind === 'wood' ? 4 : 2); i++) g.voxels.chip(ex, ey, ez, dx * rand(2, 5), dy * rand(2, 5) + rand(0.3, 1.2), dz * rand(2, 5), kind === 'wood' ? CHIP_WOOD : CHIP_METAL, kind === 'wood' ? CHIP_WOOD_COL : CHIP_METAL_COL, 0);
      this.stats.exits++;
    }
    const e = tOut + 0.03;
    this._bullet(shooter, d, ox + dx * e, oy + dy * e, oz + dz * e, dx + rand(-0.025, 0.025), dy + rand(-0.025, 0.025), dz + rand(-0.025, 0.025), left, depth + 1);
  }

  _casing(p, m, dx, dz, kind = '') {
    const g = this.game;
    this._trimCasings();
    const hz = kind === 'shell' ? 0.033 : kind === 'long' ? 0.026 : 0.014, hr = kind === 'shell' ? 0.0105 : 0.006, back = kind ? 0 : 0.2;
    const b = new Body({ hx: hr, hy: hr, hz, mass: kind === 'shell' ? 0.035 : 0.02, x: m[0] - dx * back, y: m[1] + 0.02, z: m[2] - dz * back, kind: 'casing', friction: 0.6, bounce: 0.3, inertiaFloor: 0.00002, angDamp: 0.4, collides: false });
    // out to the right, up and a little back
    b.vx = -dz * rand(1.6, 2.4) + p.vx; b.vz = dx * rand(1.6, 2.4) + p.vz; b.vy = rand(2, 3);
    b.wx = rand(-30, 30); b.wz = rand(-30, 30);
    const island = new Island(null); island.add(b); g.world.addIsland(island);
    const idx = g.boxes.alloc(); g.boxes.colorHex(idx, kind === 'shell' ? SHELL_RED : 0xc9a13c);
    this.casings.push({ body: b, island, idx, size: kind ? [hr * 2, hr * 2, hz * 2] : null });
  }

  /* ---------------------------------- frame ------------------------------- */

  update(dt) {
    const g = this.game, p = g.player, inp = g.input;
    this.cool = Math.max(0, this.cool - dt);
    this.heat = Math.max(0, this.heat - dt * 1.6);
    for (const it of this.items) if (it.cool > 0) it.cool -= dt;
    // a lock that has been sprung: the pan has flashed, and the charge is catching
    if (this.lockT) {
      const L = this.lockT;
      if (p.weapon !== L.e || (p.state !== ST.ANIM && !(p.state === ST.RAGDOLL && p.downAim)) || p.car || p.reload || p.swap) this.lockT = null;
      else if ((L.t -= dt) <= 0) { this.lockT = null; this._discharge(p, L.e); }
    }
    // the lit match on an arquebus smoulders the whole time it is in somebody's hands
    if ((this.wispT = (this.wispT || 0) - dt) <= 0) {
      this.wispT = 0.14;
      for (const it of this.items) {
        const h = it.holder;
        if (!it.def.matchAt || !it.matchWorld || !h || h.removed || h.weapon !== it || h.state !== ST.ANIM) continue;
        const m = it.matchWorld;
        g.gore.puff('smoke', m[0] + rand(-0.01, 0.01), m[1] + 0.02, m[2] + rand(-0.01, 0.01), rand(0.035, 0.06), rand(1, 1.6), 0.78, 0.78, 0.76);
        if (chance(0.25)) g.gore.puff('flash', m[0], m[1], m[2], 0.025, 0.08, 1, 0.5, 0.15);
      }
    }
    for (const h of g.humans) if (h.swap || h.reload || h.cuffing) this._hands(h, dt);
    // the player's hands
    // down on the ground with a gun up: the trigger still works (and nothing else does until you are up)
    const downShot = p.state === ST.RAGDOLL && !!p.downAim && p.downAim.up > 0.25;
    // the trigger pulled while the gun is still coming up: it goes off as soon as the gun is up
    if (p.state !== ST.RAGDOLL || !p.downAim) this.downQueued = false;
    else if (!downShot && inp.pressed.attack) this.downQueued = true;
    if (g.doctor == null && (p.state === ST.ANIM || downShot) && !p.car) {
      const def = this.def;
      if (p.swap) { this.queued = false; this.choice = -1; }
      else if (def.torch) { if (inp.pressed.attack) this.torch(this.equipped); }
      else if (def.grenade) { if (inp.pressed.attack) this._windup(p, this.equipped); }
      else if (def.gun) {
        const pull = def.auto ? inp.down.attack : inp.pressed.attack || this.downQueued;
        this.downQueued = false;
        if (pull) this.fire();
      }
      else if (inp.pressed.attack) this.attack(-1);
      else if (inp.pressed.alt) this.attack(3);
      else if ((this.queued || this.choice >= 0) && !p.anim.busy) this.attack(-1);
      if (!downShot) {
        if (inp.pressed.reload) this.reload();
        if (inp.pressed.use) this.pickUp();
        if (inp.pressed.drop && !p.cuffed) this.drop();
        if (inp.pressed.holster && !p.cuffed) this.holster();
      }
    } else if (g.doctor == null && p.car && this.seatGun(p) && !p.swap) {
      // in a car seat with a gun out: out of the window with it (the pedals and the wheel are the game's business)
      const def = this.def;
      if (def.gun && !def.flame && !def.frost && def.hold !== 'bow' && p.weapon === this.equipped) {
        const pull = def.auto ? inp.down.attack : inp.pressed.attack;
        if (pull) this.fire();
      }
      if (inp.pressed.reload) this.reload();
    }
    // a drawn bow goes the moment the trigger is let go; anything else that happens lets the string down
    const dr = this.drawing;
    if (dr) {
      if (dr !== this.equipped || p.weapon !== dr || p.state !== ST.ANIM || p.car || p.reload || p.swap || g.doctor != null || !p.h.armOk(-1) || !p.h.armOk(1)) { dr.draw = 0; this.drawing = null; }
      else if (!inp.down.attack) { this.drawing = null; this._loose(p, dr); }
    }
    // a grenade drawn back goes the moment the trigger is let go (Weapons._throws throws it)
    { const act = p.anim.action; if (p.throwing && act && act.name === 'grenadeThrow' && act.hold != null && !inp.down.attack) act.hold = null; }
    this._throws(dt);
    if (!p.anim.action) p.lowAim = 0;
    // every swing in progress, the player's and everybody else's
    for (const h of g.humans) if (h.anim.action && h.state === ST.ANIM) this._melee(h, dt);

    // what is lying within reach?
    let near = null, nd = 1.9;
    if (p.state === ST.ANIM) for (const it of this.items) {
      if (it.body) {
        const d = Math.hypot(it.body.px - p.x, it.body.pz - p.z);
        if (d < nd && Math.abs(it.body.py - p.y) < 1.6) { nd = d; near = it; }
      } else if (it.holder && it.holder !== p && !it.holder.removed && (!it.holder.h.alive || !it.holder.h.conscious) && !it.def.wear) {
        // still on somebody who is past minding
        const d = Math.hypot(it.px - p.x, it.pz - p.z) + 0.3;
        if (d < nd && Math.abs(it.py - p.y) < 1.6) { nd = d; near = it; }
      }
    }
    // or somebody in handcuffs, who could be let out of them
    let nc = null;
    if (!near && p.state === ST.ANIM && !p.cuffed) { let bd = 1.5; for (const o of g.humans) { if (o === p || !o.cuffed || o.removed) continue; const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; nc = o; } } }
    if (near !== this.near || nc !== this.nearCuffed) { this.near = near; this.nearCuffed = nc; g.ui?.nearChanged(); }
  }

  /** The string (back as far as it is drawn), the arrow or bolt on it, and a bow's quiver on its owner's back. */
  _drawExtras(it, show, px, py, pz, qx, qy, qz, qw, h) {
    const bx = this.game.boxes, d = it.def, S = d.string;
    if (it.str) {
      if (!show) { for (const i of it.str) bx.hide(i); for (const i of it.nocked || NONE) bx.hide(i); }
      else {
        const inHand = !!h && h.weapon === it && !it.body && h.state === ST.ANIM;
        let on, K, ox, oy, oz;
        if (d.hold === 'bow') {
          const nz = S.rest - S.pull * (inHand ? it.draw || 0 : 0);
          this._strand(it.str[0], px, py, pz, qx, qy, qz, qw, S.up[0], S.up[1], S.up[2], 0, S.y, nz, true);
          this._strand(it.str[1], px, py, pz, qx, qy, qz, qw, S.down[0], S.down[1], S.down[2], 0, S.y, nz, true);
          // an arrow on the string, its nock in the string's corner
          on = inHand && it.ammo > 0 && !h.reload; K = ARROW_KINDS.arrow; ox = 0.013; oy = S.y + 0.004; oz = nz + 0.372;
        } else {
          const nz = it.cocked ? S.latch : S.rest;
          this._strand(it.str[0], px, py, pz, qx, qy, qz, qw, S.left[0], S.left[1], S.left[2], 0, S.y, nz, false);
          this._strand(it.str[1], px, py, pz, qx, qy, qz, qw, S.right[0], S.right[1], S.right[2], 0, S.y, nz, false);
          on = it.ammo > 0 && it.cocked; K = ARROW_KINDS.bolt; ox = 0; oy = S.y + 0.006; oz = S.latch + 0.18;
        }
        K.boxes.forEach((e, n) => { if (on) bx.setOn(it.nocked[n], px, py, pz, qx, qy, qz, qw, ox + e[0], oy + e[1], oz + e[2], e[3], e[4], e[5]); else bx.hide(it.nocked[n]); });
      }
    }
    if (it.quiv) {
      const ok = !!h && !h.removed && !h.hidden && !h.gone[P.CHEST] && !it.body;
      if (!ok) for (const i of it.quiv) bx.hide(i);
      else {
        const c = h.bodies[P.CHEST], s = h.scale;
        QUIVER.forEach((b, n) => bx.setOn(it.quiv[n], c.px, c.py, c.pz, c.qx, c.qy, c.qz, c.qw, b[0] * s, b[1] * s, b[2] * s, b[3] * s, b[4] * s, b[5] * s, b[7]));
      }
    }
  }

  /** One length of string, from (ax, ay, az) to (cx, cy, cz) in the model's own space: up its length (a bow's), or across it (a crossbow's). */
  _strand(i, px, py, pz, qx, qy, qz, qw, ax, ay, az, cx, cy, cz, upright) {
    const dx = cx - ax, dy = cy - ay, dz = cz - az, len = Math.hypot(dx, dy, dz) || 1e-4;
    if (upright) { const t = Math.atan2(dz, dy); this.game.boxes.setOn(i, px, py, pz, qx, qy, qz, qw, (ax + cx) / 2, (ay + cy) / 2, (az + cz) / 2, 0.0035, len, 0.0035, [Math.sin(t / 2), 0, 0, Math.cos(t / 2)]); }
    else { const f = Math.atan2(-dz, dx); this.game.boxes.setOn(i, px, py, pz, qx, qy, qz, qw, (ax + cx) / 2, (ay + cy) / 2, (az + cz) / 2, len, 0.004, 0.004, [0, Math.sin(f / 2), 0, Math.cos(f / 2)]); }
  }

  /** A bracelet on each wrist and a link of chain between them. */
  _drawCuffs(it) {
    const bx = this.game.boxes, t = it.wornBy, s = t.scale;
    const L = t.bodies[P.FARM_L], R = t.bodies[P.FARM_R];
    if (t.removed || t.gone[P.FARM_L] || t.gone[P.FARM_R]) { for (const i of it.inst) bx.hide(i); it.shown = false; return; }
    it.shown = true;
    const z = 0.1 * s, y = -0.118 * s;
    bx.setOn(it.inst[0], L.px, L.py, L.pz, L.qx, L.qy, L.qz, L.qw, 0, y, 0, z, 0.028 * s, z);
    bx.setOn(it.inst[1], R.px, R.py, R.pz, R.qx, R.qy, R.qz, R.qw, 0, y, 0, z, 0.028 * s, z);
    bx.hide(it.inst[3]); bx.hide(it.inst[4]);
    // the chain: a thin box from one wrist to the other, its long side turned along the line between them
    L.toWorld(0, y, 0, _a); R.toWorld(0, y, 0, _b);
    const dx = _b[0] - _a[0], dy = _b[1] - _a[1], dz = _b[2] - _a[2], len = Math.hypot(dx, dy, dz) || 1e-4;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    // the turn that takes +X to (ux,uy,uz)
    let qx = 0, qy = -uz, qz = uy, qw = 1 + ux;
    const ql = Math.hypot(qy, qz, qw);
    if (ql < 1e-5) { qy = 1; qz = 0; qw = 0; } else { qy /= ql; qz /= ql; qw /= ql; }
    bx.set(it.inst[2], (_a[0] + _b[0]) / 2, (_a[1] + _b[1]) / 2, (_a[2] + _b[2]) / 2, qx, qy, qz, qw, len, 0.012 * s, 0.012 * s);
    it.px = (_a[0] + _b[0]) / 2; it.py = (_a[1] + _b[1]) / 2; it.pz = (_a[2] + _b[2]) / 2;
  }

  /** After physics: put every weapon where it now is. */
  late(dt) {
    const g = this.game, bx = g.boxes, p = g.player;
    for (const it of this.items) {
      const d = it.def, h = it.holder;
      let px = it.px, py = it.py, pz = it.pz, qx = 0, qy = 0, qz = 0, qw = 1, show = true;
      if (it.wire) this._wires(it, dt);
      if (it.wornBy) {
        // the link draws the wrists together gently until they meet, and from then on holds them
        const c = it.wornBy.cuffed;
        if (c && c.joint) c.joint.compliance = it.wornBy.wristGap() > 0.05 * it.wornBy.scale ? CUFF_SLACK : 0;
        this._drawCuffs(it); continue;
      }
      if (it.body) {
        const b = it.body;
        qx = b.qx; qy = b.qy; qz = b.qz; qw = b.qw;
        // the box round a weapon is centred on its middle, the model on its grip
        b.toWorld(0, 0, -d.centre, _a); px = _a[0]; py = _a[1]; pz = _a[2];
        if (b.py < -10) { b.teleport(p.x, 2, p.z); b.vx = b.vy = b.vz = 0; }
      } else if (h && h.hidden) show = false;
      else if (h && !h.removed && h.weapon === it && !h.gone[d.hold === 'bow' ? P.HAND_L : P.HAND_R] && h.attached[d.hold === 'bow' ? P.HAND_L : P.HAND_R]) {
        // in the hand, lying in the curl of the fingers (a bow is held in the left)
        const bowHand = d.hold === 'bow', hand = h.bodies[bowHand ? P.HAND_L : P.HAND_R], s = h.scale;
        if (bowHand && h.state === ST.ANIM) {
          // out at arm's length toward whatever its archer is looking at, canted a little; down and turned while an arrow is fetched
          const yaw = h.isPlayer ? g.camYaw : h.aimYaw ?? h.yaw;
          const rw = h.anim.reloadW, R = RELOAD.nock, low = h.isPlayer ? 0 : h.gunLow || 0;
          const pitch = (h.isPlayer ? g.camPitch : h.aimPitch || 0) * (1 - rw) * (1 - low) + R.tilt * rw - low * 0.7;
          const roll = 0.12 + R.roll * rw + low * 0.3;
          const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2), sx = Math.sin(-pitch / 2), cx = Math.cos(-pitch / 2);
          qx = cy * sx; qy = sy * cx; qz = -sy * sx; qw = cy * cx;
          const sr = Math.sin(roll / 2), cr = Math.cos(roll / 2), ax = qx * cr + qy * sr, ay = qy * cr - qx * sr, az = qz * cr + qw * sr, aw = qw * cr - qz * sr;
          qx = ax; qy = ay; qz = az; qw = aw;
          it.q[0] = qx; it.q[1] = qy; it.q[2] = qz; it.q[3] = qw;
          hand.toWorld(-0.016 * s, -0.03 * s, 0.01, _b);
          rotv(it.q, d.grip[0], d.grip[1], d.grip[2], _a);
          px = _b[0] - _a[0]; py = _b[1] - _a[1]; pz = _b[2] - _a[2];
          // an NPC archer draws while their bow is up at somebody
          if (!h.isPlayer) it.draw = it.ammo > 0 && !h.reload ? clamp01(1 - low * 2) : 0;
          rotv(it.q, d.muzzle[0], d.muzzle[1], d.muzzle[2], _a);
          it.muzzleWorld = [px + _a[0], py + _a[1], pz + _a[2]];
        } else if ((d.gun || d.torch) && (h.state === ST.ANIM || (h.state === ST.RAGDOLL && h.downAim && h.downAim.up > 0.05))) {
          // a gun points where its owner is looking, whatever the wrist is doing (lying on the ground too); so does a flashlight
          const yaw = h.isPlayer ? g.camYaw : h.aimYaw ?? h.yaw;
          // (whatever is being done with it: a magazine changed, a bolt or a pump worked, shells fed into a tube)
          const rw = h.anim.reloadW, R = RELOAD[(h.reload && h.reload.item === it && h.reload.kind) || d.reloadKind || d.hold] || RELOAD.rifle, low = h.isPlayer ? 0 : h.gunLow || 0;
          const pitch = (h.isPlayer ? g.camPitch : h.aimPitch || 0) * (1 - rw) * (1 - low) + h.anim.recoil * 0.12 + R.tilt * rw - low * 0.9;
          const roll = R.roll * rw;
          const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2), sx = Math.sin(-pitch / 2), cx = Math.cos(-pitch / 2);
          qx = cy * sx; qy = sy * cx; qz = -sy * sx; qw = cy * cx;
          if (roll) { const sr = Math.sin(roll / 2), cr = Math.cos(roll / 2); const ax = qx * cr + qy * sr, ay = qy * cr - qx * sr, az = qz * cr + qw * sr, aw = qw * cr - qz * sr; qx = ax; qy = ay; qz = az; qw = aw; }
          it.q[0] = qx; it.q[1] = qy; it.q[2] = qz; it.q[3] = qw;
          // (loading from the muzzle, the hand slides up to hold the barrel, so that the muzzle comes down to where
          // the other hand can get at it)
          const lg = R.muzzle ? rw : 0;
          rotv(it.q, d.grip[0] * (1 - lg), d.grip[1] * (1 - lg), lerp(d.grip[2], d.muzzle[2] - 0.46, lg), _a);
          hand.toWorld(0.016 * s, -0.03 * s, 0.01, _b);
          px = _b[0] - _a[0]; py = _b[1] - _a[1]; pz = _b[2] - _a[2];
          rotv(it.q, d.muzzle[0], d.muzzle[1], d.muzzle[2], _a);
          it.muzzleWorld = [px + _a[0], py + _a[1], pz + _a[2]];
          if (d.lockAt) { rotv(it.q, d.lockAt[0], d.lockAt[1], d.lockAt[2], _a); it.lockWorld = [px + _a[0], py + _a[1], pz + _a[2]]; }
          if (d.matchAt) { rotv(it.q, d.matchAt[0], d.matchAt[1], d.matchAt[2], _a); it.matchWorld = [px + _a[0], py + _a[1], pz + _a[2]]; }
        } else {
          const act = h.anim.action, rev = act && act.clip.reverse;
          hand.toWorld(0.016 * s, -0.03 * s, 0, _a); px = _a[0]; py = _a[1]; pz = _a[2];
          // a reversed grip is the hand's rotation followed by half a turn about its own Y
          if (rev) { qx = -hand.qz; qy = hand.qw; qz = hand.qx; qw = -hand.qy; }
          else { qx = hand.qx; qy = hand.qy; qz = hand.qz; qw = hand.qw; }
          it.q[0] = qx; it.q[1] = qy; it.q[2] = qz; it.q[3] = qw;
        }
      } else if (h && !h.removed && h.weapon !== it && MOUNT[it.type]) {
        // put away: on the hip, in its sheath, across the back
        const m = MOUNT[it.type], b = h.bodies[m.part], s = h.scale;
        if (h.gone[m.part]) show = false;
        else {
          b.toWorld(m.pos[0] * s, m.pos[1] * s, m.pos[2] * s, _a); px = _a[0]; py = _a[1]; pz = _a[2];
          const ax = m.q[0], ay = m.q[1], az = m.q[2], aw = m.q[3];
          qx = b.qw * ax + b.qx * aw + b.qy * az - b.qz * ay;
          qy = b.qw * ay - b.qx * az + b.qy * aw + b.qz * ax;
          qz = b.qw * az + b.qx * ay - b.qy * ax + b.qz * aw;
          qw = b.qw * aw - b.qx * ax - b.qy * ay - b.qz * az;
          it.q[0] = qx; it.q[1] = qy; it.q[2] = qz; it.q[3] = qw;
        }
      } else show = false;
      // (your own gun, when you are looking through its scope, is behind the lens)
      if (show && h === p && g.scoped && p.weapon === it) show = false;
      // (a grenade just thrown: the hand is empty until the next is taken out)
      if (show && d.grenade && it.thrownT != null && g.time - it.thrownT < 0.45) show = false;
      it.px = px; it.py = py; it.pz = pz;
      if (it.body) { it.q[0] = qx; it.q[1] = qy; it.q[2] = qz; it.q[3] = qw; }
      it.shown = show;
      for (let i = 0; i < d.boxes.length; i++) {
        const b = d.boxes[i];
        if (!show || (b[9] && (it.magOut || (d.rocket && it.ammo <= 0)))) { bx.hide(it.inst[i]); continue; }
        // the slide, or the bolt handle, comes back when it is worked
        const back = it.slide && (i === d.slide || (d.pump && i === d.slide + 1)) ? it.slide * (d.slideTravel || 0.034) : 0;
        bx.setOn(it.inst[i], px, py, pz, qx, qy, qz, qw, b[0], b[1], b[2] - back, b[3], b[4], b[5], b[7] || null);
      }
      if (it.str || it.quiv) this._drawExtras(it, show, px, py, pz, qx, qy, qz, qw, h);
    }
    for (const o of this.casings) { const b = o.body, z = o.size; bx.set(o.idx, b.px, b.py, b.pz, b.qx, b.qy, b.qz, b.qw, z ? z[0] : 0.012, z ? z[1] : 0.012, z ? z[2] : 0.028); }
    // tracers: a streak that lasts a blink
    const fx = g.gore.fx, cam = g.camera.position;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.t += dt;
      if (t.t > 0.07 || t.q < 0) { fx.release(t.q); this.tracers.splice(i, 1); continue; }
      const dx = t.bx - t.ax, dy = t.by - t.ay, dz = t.bz - t.az;
      const vx = cam.x - t.ax, vy = cam.y - t.ay, vz = cam.z - t.az;
      let sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx;
      const sl = Math.hypot(sx, sy, sz) || 1, wd = 0.012 + 0.0025 * Math.hypot(vx, vy, vz);
      sx = sx / sl * wd; sy = sy / sl * wd; sz = sz / sl * wd;
      fx.corners(t.q, t.ax - sx, t.ay - sy, t.az - sz, t.bx - sx, t.by - sy, t.bz - sz, t.bx + sx, t.by + sy, t.bz + sz, t.ax + sx, t.ay + sy, t.az + sz);
      const uvw = WHITE_UV();
      fx.uvRect(t.q, uvw[0], uvw[1], uvw[2], uvw[3]);
      fx.tint(t.q, 1, 0.93, 0.7, 0.75 * (1 - t.t / 0.07));
    }
  }
}

/**
 * One flat-sided piece of a weapon, for blood to stick to. It answers the same
 * questions a physics body does about where its own points are in the world,
 * from wherever the weapon was last drawn: in a hand, on a hip, on the ground.
 */
class Surface {
  constructor(item, b) {
    this.item = item;
    this.ox = b[0]; this.oy = b[1]; this.oz = b[2];
    this.hx = b[3] / 2; this.hy = b[4] / 2; this.hz = b[5] / 2;
    this.island = null;
  }
  toWorld(x, y, z, out) {
    const it = this.item;
    rotv(it.q, this.ox + x, this.oy + y, this.oz + z, out);
    out[0] += it.px; out[1] += it.py; out[2] += it.pz;
    return out;
  }
  toLocal(x, y, z, out) {
    const it = this.item, q = it.q;
    _iq[0] = -q[0]; _iq[1] = -q[1]; _iq[2] = -q[2]; _iq[3] = q[3];
    rotv(_iq, x - it.px, y - it.py, z - it.pz, out);
    out[0] -= this.ox; out[1] -= this.oy; out[2] -= this.oz;
    return out;
  }
}
const _iq = [0, 0, 0, 1];

let _hole = null, _white = null;
function HOLE_UV() { return _hole || (_hole = cellUV(DECAL.hole[0], DECAL.hole[1], ATLAS_COLS, ATLAS_ROWS)); }
let _exW = null, _exM = null;
function EXIT_WOOD_UV() { return _exW || (_exW = cellUV(DECAL.exitWood[0], DECAL.exitWood[1], ATLAS_COLS, ATLAS_ROWS)); }
function EXIT_METAL_UV() { return _exM || (_exM = cellUV(DECAL.exitMetal[0], DECAL.exitMetal[1], ATLAS_COLS, ATLAS_ROWS)); }
const CHIP_WOOD = [0.03, 0.012, 0.012], CHIP_METAL = [0.012, 0.004, 0.012];
const WAD = [0.012, 0.012, 0.004], WAD_COL = [0.86, 0.82, 0.72];   // bits of burning paper wadding
const _ch = { lp: [0, 0, 0], ln: [0, 0, 0], xn: [0, 0, 0], tag: '', piece: 0, exit: 0, glass: -1 }, _chHit = { lp: null, ln: null, glass: -1, tag: '' };
const _cx = { lp: [0, 0, 0], ln: [0, 0, 0], tag: '', piece: 0, glass: -1 };
const CHIP_WOOD_COL = [0.62, 0.45, 0.26], CHIP_METAL_COL = [0.78, 0.8, 0.82];
function WHITE_UV() { return _white || (_white = cellUV(DECAL.white[0], DECAL.white[1], ATLAS_COLS, ATLAS_ROWS, 0.03)); }

function rotv(q, x, y, z, out) {
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  out[0] = x + qw * tx + (qy * tz - qz * ty); out[1] = y + qw * ty + (qz * tx - qx * tz); out[2] = z + qw * tz + (qx * ty - qy * tx);
  return out;
}
