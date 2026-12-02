/* =============================================================================
   Animation, all of it procedural.

   Walking and running are not keyframes: each foot follows a path over the
   ground and a two bone solver bends the leg to put it there, so the feet
   stay where they are planted at any speed and in any direction. On top of
   that go the ways of carrying things, the reflexes (cowering, hands up,
   doubling over), and the attack clips, which are short keyframed overrides
   of a handful of channels.

   The output is the forty channel pose from rig.js.
   ========================================================================== */
import { CH, CHANNELS, legIK, HIP_HEIGHT } from './rig.js';
import { SWINGS } from './swings.js';
import { clamp, clamp01, lerp, smooth, damp, TAU } from '../core/util.js';

const WALK = { stride: 0.82, stance: 0.62, lift: 0.085, bob: 0.02, lean: 0.035, arm: 0.36, elbow: 0.2, drop: 0.022, twist: 0.07, pitch: 1 };
const RUN = { stride: 1.1, stance: 0.38, lift: 0.27, bob: 0.05, lean: 0.25, arm: 0.95, elbow: 1.45, drop: 0.075, twist: 0.12, pitch: 0.5 };
const ANKLE = 0.08;

/* ------------------------------ attack clips ------------------------------ */

const GUARD = {
  shL: 0.62, shLOut: 0.24, shLIn: 0.34, elL: 2.0, shR: 0.56, shROut: 0.26, shRIn: 0.3, elR: 2.02,
  spineTwist: 0, waistTwist: 0, spineBend: 0.08, rootZ: 0, rootY: 0,
};
/** Where the right hand goes to put a weapon away or take it out: the hip, across to the other hip, over the shoulder. */
const REACH = {
  hip: { shR: -0.68, shROut: 0.03, shRIn: 0.3, elR: 1.22 },
  cross: { shR: 0.57, shROut: -0.2, shRIn: 0.83, elR: 0.08 },
  back: { shR: 2.75, shROut: 0.12, shRIn: -0.63, elR: 2.45 },
};
/**
 * Reloading. The gun comes in to the chest; the left hand strips the empty
 * magazine, fetches a full one from the belt, seats it and works the action.
 * Each key: when (0..1), the right arm, the left arm.
 */
const RA_P = [0.03, 0.21, 0.63, 1.75], RA_R = [-0.54, 0.03, 0.41, 1.98];
const LA = {
  pouch: [-0.54, -0.01, 0.44, 1.3], magP: [0.17, 0.2, 0.89, 1.33], slideA: [0.33, 0.35, 0.88, 1.69], slideB: [0.17, 0.24, 1.01, 1.89],
  magR: [0.59, 0.24, 0.99, 0.52], boltA: [0.43, 0.33, 1.12, 1.22], boltB: [0.3, 0.22, 1.22, 1.42],
};
export const RELOAD = {
  pistol: {
    right: RA_P, magOut: 0.13, grab: 0.33, magIn: 0.57, rackA: 0.7, rackB: 0.8, tilt: 0.55, roll: 0.5,
    left: [[0, LA.magP], [0.1, LA.magP], [0.17, LA.magP], [0.33, LA.pouch], [0.4, LA.pouch], [0.57, LA.magP], [0.62, LA.magP], [0.7, LA.slideA], [0.8, LA.slideB], [0.86, LA.slideA], [1, LA.magP]],
  },
  rifle: {
    right: RA_R, magOut: 0.15, grab: 0.34, magIn: 0.56, rackA: 0.68, rackB: 0.78, tilt: 0.3, roll: 0.35,
    left: [[0, LA.magR], [0.1, LA.magR], [0.18, LA.magR], [0.34, LA.pouch], [0.4, LA.pouch], [0.56, LA.magR], [0.61, LA.magR], [0.68, LA.boltA], [0.78, LA.boltB], [0.84, LA.boltA], [1, LA.magR]],
  },
  /*
   * A muzzle-loader: the gun stood up in front of you, muzzle high; a cartridge
   * from the pouch, bitten open, the powder and the ball poured down the
   * barrel; the ramrod drawn, run down it three times, put back; the pan
   * primed and the lock cocked.
   */
  /*
   * A bow: the right hand goes back over the shoulder to the quiver, draws an
   * arrow, and brings it round to the string; the bow arm comes down a little
   * and the bow is turned flat while it is put on.
   */
  nock: {
    nock: true, right: [2.55, 0.18, -0.55, 2.2], tilt: -0.35, roll: 0.55,
    grab: 0.44, magIn: 0.86, magOut: 9, rackA: 9, rackB: 9,
    left: [[0, [1.05, 0.1, 0.2, 0.3]], [1, [1.05, 0.1, 0.2, 0.3]]],
  },
  /*
   * A crossbow: the nose down to the ground, the string hauled back on to the
   * latch, then a bolt from the belt laid in the groove.
   */
  span: {
    span: true, right: RA_R, tilt: -0.95, roll: 0.15,
    cock: 0.48, grab: 0.58, magIn: 0.84, magOut: 9, rackA: 9, rackB: 9,
    left: [[0, LA.magR], [0.12, LA.magR], [0.42, LA.boltB], [0.52, LA.boltB], [0.6, LA.pouch], [0.68, LA.pouch], [0.84, LA.magR], [1, LA.magR]],
  },
  /*
   * A bolt worked after a shot: the left hand off the stock to the bolt, back and forward, and back to the stock; the
   * gun kept up where it was pointing.
   */
  bolt: {
    cycle: true, right: null, tilt: 0.06, roll: 0.12, rackA: 0.25, rackB: 0.75, magOut: 9, grab: 9, magIn: 9,
    left: [[0, LA.magR], [0.2, LA.boltA], [0.42, LA.boltB], [0.62, LA.boltA], [0.8, LA.magR], [1, LA.magR]],
  },
  /* A pump: the forend back and forward, the left hand on it the whole way (it follows the forend: Human._fore). */
  pump: { cycle: true, pump: true, right: null, left: null, tilt: 0, roll: 0, rackA: 0.08, rackB: 0.92, magOut: 9, grab: 9, magIn: 9 },
  /*
   * Shells one at a time into a tube magazine: the gun turned over a little, a shell from the belt, thumbed into the
   * loading port under the receiver; again and again (the hands stay at it between shells).
   */
  tube: {
    tube: true, right: RA_R, tilt: 0.35, roll: 0.75, grab: 0.4, magIn: 0.78, magOut: 9, rackA: 9, rackB: 9,
    left: [[0, LA.magR], [0.12, LA.magR], [0.32, LA.pouch], [0.44, LA.pouch], [0.72, LA.magR], [0.82, LA.magR], [1, LA.magR]],
  },
  muzzle: {
    muzzle: true, right: [0.32, 0.22, 0.42, 1.5], tilt: 1.3, roll: 0.1,
    grab: 0.12, bite: 0.22, pour: 0.32, rodOut: 0.38, rodIn: 0.76, magIn: 0.72, rams: [0.48, 0.58, 0.68], rackA: 0.86, rackB: 0.92, magOut: 9,
    left: [[0, LA.magR], [0.06, LA.pouch], [0.14, LA.pouch], [0.22, [1.05, 0.12, 0.95, 2.15]], [0.27, [1.55, 0.22, 0.62, 0.95]], [0.33, [1.55, 0.22, 0.62, 0.95]],
      [0.38, [0.62, 0.26, 0.82, 0.72]], [0.44, [1.78, 0.2, 0.55, 0.48]], [0.48, [1.38, 0.2, 0.66, 1.0]], [0.53, [1.78, 0.2, 0.55, 0.48]], [0.58, [1.38, 0.2, 0.66, 1.0]],
      [0.63, [1.78, 0.2, 0.55, 0.48]], [0.68, [1.38, 0.2, 0.66, 1.0]], [0.76, [0.62, 0.26, 0.82, 0.72]], [0.84, [0.32, 0.06, 1.18, 1.5]], [0.92, [0.36, 0.06, 1.24, 1.36]], [1, LA.magR]],
  },
  /*
   * A rocket launcher: the tube stood up in front, mouth high; the left hand goes back to the bag for the next rocket,
   * brings it up to the mouth, feeds its tail in and pushes it home, and comes back down to the tube.
   */
  rocket: {
    muzzle: true, rocket: true, right: [0.32, 0.22, 0.42, 1.5], tilt: 1.3, roll: 0.1, grab: 0.2, magIn: 0.7, magOut: 9, rackA: 9, rackB: 9,
    left: [[0, LA.magR], [0.1, LA.pouch], [0.26, LA.pouch], [0.42, [1.55, 0.22, 0.62, 0.95]], [0.56, [1.78, 0.2, 0.55, 0.48]], [0.7, [1.78, 0.2, 0.55, 0.48]],
      [0.84, [0.62, 0.26, 0.82, 0.72]], [1, LA.magR]],
  },
};
const k = (t, o) => ({ t, o });
/** How a blade is carried when nothing is happening. */
const CARRY = SWINGS.rest[0][1];
const swing = (name) => [k(0, CARRY), ...SWINGS[name].map(([t, o]) => k(t, o)), k(1, CARRY)];

/**
 * Each clip: how long it lasts, when during it the blow can land (as a
 * fraction), which part does the hitting, how far the attacker steps in,
 * and keyframes for the channels it takes over.
 */
export const CLIPS = {
  /* ---- unarmed ---- */
  jab: {
    label: 'JAB', dur: 0.34, hit: [0.2, 0.55], limb: 'handL', lunge: 0.1, reach: 0.8, power: 0.5, kind: 'blunt',
    keys: [k(0, GUARD), k(0.4, { ...GUARD, shL: 1.78, shLOut: 0.06, shLIn: -0.06, elL: 0.06, spineTwist: -0.3, waistTwist: -0.12, spineBend: 0.12, rootZ: 0.1 }), k(0.56, { ...GUARD, shL: 1.74, shLOut: 0.06, shLIn: -0.06, elL: 0.1, spineTwist: -0.28, waistTwist: -0.12, spineBend: 0.12, rootZ: 0.1 }), k(1, GUARD)],
  },
  cross: {
    label: 'CROSS', dur: 0.44, hit: [0.26, 0.58], limb: 'handR', lunge: 0.16, reach: 0.82, power: 0.95, kind: 'blunt',
    keys: [k(0, GUARD), k(0.2, { ...GUARD, shR: 0.4, elR: 2.1, spineTwist: -0.2 }), k(0.46, { ...GUARD, shR: 1.8, shROut: 0.1, shRIn: -0.22, elR: 0.05, spineTwist: 0.34, waistTwist: 0.14, spineBend: 0.16, rootZ: 0.14 }), k(0.6, { ...GUARD, shR: 1.76, shROut: 0.1, shRIn: -0.22, elR: 0.1, spineTwist: 0.32, waistTwist: 0.14, spineBend: 0.16, rootZ: 0.14 }), k(1, GUARD)],
  },
  uppercut: {
    label: 'UPPERCUT', dur: 0.52, hit: [0.3, 0.6], limb: 'handR', lunge: 0.2, reach: 0.66, power: 1.15, kind: 'blunt', up: true,
    keys: [k(0, GUARD), k(0.26, { ...GUARD, shR: 0.12, shROut: 0.12, shRIn: 0.1, elR: 1.75, spineTwist: -0.3, spineBend: 0.26, rootY: -0.13 }), k(0.5, { ...GUARD, shR: 1.2, shROut: 0.05, shRIn: 0.3, elR: 1.2, spineTwist: 0.38, spineBend: -0.1, rootY: 0.02, rootZ: 0.12 }), k(0.64, { ...GUARD, shR: 1.42, shROut: 0.05, shRIn: 0.3, elR: 1.25, spineTwist: 0.4, spineBend: -0.14, rootY: 0.03, rootZ: 0.12 }), k(1, GUARD)],
  },
  kick: {
    label: 'KICK', dur: 0.62, hit: [0.34, 0.62], limb: 'footR', lunge: 0.12, reach: 1.0, power: 1.25, kind: 'blunt', push: true,
    keys: [
      k(0, { ...GUARD, hipR: 0, kneeR: 0.05, ankleR: 0, hipL: 0, kneeL: 0.05, ankleL: 0, rootPitch: 0 }),
      k(0.3, { ...GUARD, shLOut: 0.7, shROut: 0.7, hipR: 1.3, kneeR: 1.9, ankleR: 0.3, hipL: -0.1, kneeL: 0.12, ankleL: 0, rootPitch: -0.1, rootZ: 0.04 }),
      k(0.48, { ...GUARD, shLOut: 0.9, shROut: 0.9, elL: 1.2, elR: 1.2, hipR: 1.36, kneeR: 0.06, ankleR: 0.2, hipL: -0.22, kneeL: 0.1, ankleL: -0.02, rootPitch: -0.22, spineBend: 0.3, rootZ: 0.12 }),
      k(0.62, { ...GUARD, shLOut: 0.9, shROut: 0.9, elL: 1.2, elR: 1.2, hipR: 1.32, kneeR: 0.1, ankleR: 0.2, hipL: -0.2, kneeL: 0.1, ankleL: -0.02, rootPitch: -0.2, spineBend: 0.3, rootZ: 0.12 }),
      k(0.8, { ...GUARD, hipR: 1.0, kneeR: 1.5, ankleR: 0, hipL: -0.06, kneeL: 0.1, ankleL: 0, rootPitch: -0.06 }),
      k(1, { ...GUARD, hipR: 0, kneeR: 0.05, ankleR: 0, hipL: 0, kneeL: 0.05, ankleL: 0, rootPitch: 0 }),
    ],
  },

  /* ---- special techniques (see combat/powers.js) ---- */
  // a high sweeping kick, fast enough that the air it cuts goes on without it
  tempestKick: {
    label: 'TEMPEST KICK', dur: 0.72, hit: [0.3, 0.6], limb: 'footR', lunge: 0.06, reach: 1.1, power: 1.4, kind: 'blunt', push: true,
    keys: [
      k(0, { ...GUARD, hipR: 0, kneeR: 0.05, ankleR: 0, hipROut: 0, hipL: 0, kneeL: 0.05, rootYaw: 0, rootRoll: 0, spineSide: 0 }),
      k(0.24, { ...GUARD, shLOut: 0.8, shROut: 0.8, hipR: 1.15, kneeR: 1.95, ankleR: 0.3, hipROut: 0.35, hipL: -0.1, kneeL: 0.2, rootYaw: -0.45, spineTwist: -0.25, rootRoll: 0.05, spineSide: 0 }),
      k(0.44, { ...GUARD, shLOut: 1.15, shROut: 0.95, elL: 0.9, elR: 1.1, hipR: 1.8, kneeR: 0.04, ankleR: 0.45, hipROut: 0.65, hipL: -0.2, kneeL: 0.12, rootYaw: 0.55, spineTwist: 0.2, rootRoll: -0.16, spineSide: 0.28, spineBend: 0.05, rootZ: 0.06 }),
      k(0.6, { ...GUARD, shLOut: 1.1, shROut: 0.9, elL: 1.0, elR: 1.1, hipR: 1.55, kneeR: 0.2, ankleR: 0.3, hipROut: 0.75, hipL: -0.15, kneeL: 0.12, rootYaw: 0.95, spineTwist: 0.3, rootRoll: -0.12, spineSide: 0.22, rootZ: 0.04 }),
      k(0.8, { ...GUARD, hipR: 0.8, kneeR: 1.4, ankleR: 0, hipROut: 0.3, hipL: -0.05, kneeL: 0.1, rootYaw: 0.35, rootRoll: 0, spineSide: 0.05 }),
      k(1, { ...GUARD, hipR: 0, kneeR: 0.05, ankleR: 0, hipROut: 0, hipL: 0, kneeL: 0.05, rootYaw: 0, rootRoll: 0, spineSide: 0 }),
    ],
  },
  // wound up the other way, then whipped round: a spinning hook kick
  swirlKick: {
    label: 'SWIRLING KICK', dur: 0.76, hit: [0.36, 0.62], limb: 'footR', lunge: 0.06, reach: 1.1, power: 1.3, kind: 'blunt', push: true,
    keys: [
      k(0, { ...GUARD, hipR: 0, kneeR: 0.05, ankleR: 0, hipROut: 0, hipL: 0, kneeL: 0.05, rootYaw: 0, rootRoll: 0, spineSide: 0 }),
      k(0.28, { ...GUARD, shLOut: 0.9, shROut: 0.6, elL: 1.4, hipR: 0.9, kneeR: 1.7, ankleR: 0.2, hipROut: 0.5, hipL: 0.05, kneeL: 0.3, rootYaw: -1.15, spineTwist: -0.45, rootRoll: 0.1, spineSide: -0.1, rootY: -0.06 }),
      k(0.5, { ...GUARD, shLOut: 1.3, shROut: 1.2, elL: 0.5, elR: 0.6, hipR: 1.35, kneeR: 0.1, ankleR: 0.4, hipROut: 1.05, hipL: -0.15, kneeL: 0.15, rootYaw: 0.7, spineTwist: 0.45, rootRoll: -0.22, spineSide: 0.35, rootZ: 0.05 }),
      k(0.66, { ...GUARD, shLOut: 1.2, shROut: 1.1, elL: 0.7, elR: 0.8, hipR: 1.1, kneeR: 0.3, ankleR: 0.3, hipROut: 1.0, hipL: -0.1, kneeL: 0.15, rootYaw: 1.25, spineTwist: 0.4, rootRoll: -0.15, spineSide: 0.25 }),
      k(0.84, { ...GUARD, hipR: 0.5, kneeR: 1.2, hipROut: 0.4, hipL: 0, kneeL: 0.1, rootYaw: 0.5, rootRoll: 0, spineSide: 0.05 }),
      k(1, { ...GUARD, hipR: 0, kneeR: 0.05, ankleR: 0, hipROut: 0, hipL: 0, kneeL: 0.05, rootYaw: 0, rootRoll: 0, spineSide: 0 }),
    ],
  },
  // one finger, straight, driven in like a round: the right hand, or the left if the right is holding something
  fingerPistol: {
    label: 'FINGER PISTOL', dur: 0.32, hit: [0.24, 0.62], limb: 'fingerR', lunge: 0.28, reach: 0.92, power: 1.0, kind: 'stab',
    keys: [k(0, GUARD), k(0.18, { ...GUARD, shR: 0.45, elR: 2.0, spineTwist: -0.32, rootZ: -0.02 }),
      k(0.42, { ...GUARD, shR: 1.62, shROut: 0.04, shRIn: -0.12, elR: 0.02, wrR: 0.1, spineTwist: 0.42, waistTwist: 0.16, spineBend: 0.12, rootZ: 0.16 }),
      k(0.62, { ...GUARD, shR: 1.6, shROut: 0.04, shRIn: -0.12, elR: 0.05, wrR: 0.1, spineTwist: 0.4, waistTwist: 0.16, spineBend: 0.12, rootZ: 0.16 }), k(1, GUARD)],
  },
  fingerPistolL: {
    label: 'FINGER PISTOL', dur: 0.32, hit: [0.24, 0.62], limb: 'fingerL', lunge: 0.28, reach: 0.92, power: 1.0, kind: 'stab',
    keys: [k(0, GUARD), k(0.18, { ...GUARD, shL: 0.45, elL: 2.0, spineTwist: 0.32, rootZ: -0.02 }),
      k(0.42, { ...GUARD, shL: 1.62, shLOut: 0.04, shLIn: -0.12, elL: 0.02, wrL: 0.1, spineTwist: -0.42, waistTwist: -0.16, spineBend: 0.12, rootZ: 0.16 }),
      k(0.62, { ...GUARD, shL: 1.6, shLOut: 0.04, shLIn: -0.12, elL: 0.05, wrL: 0.1, spineTwist: -0.4, waistTwist: -0.16, spineBend: 0.12, rootZ: 0.16 }), k(1, GUARD)],
  },
  // both hands at once, the fingers straight, into whoever a leap lands on
  doubleFinger: {
    label: 'DOUBLE FINGER PISTOL', dur: 0.5, hit: [0.3, 0.6], lunge: 0, reach: 0.8, power: 1.0, kind: 'stab',
    keys: [k(0, GUARD), k(0.2, { ...GUARD, shL: 0.5, shR: 0.5, elL: 2.0, elR: 2.0, shLIn: 0.1, shRIn: 0.1, spineBend: 0.05, rootZ: -0.03 }),
      k(0.4, { ...GUARD, shL: 1.55, shR: 1.55, shLOut: 0.0, shROut: 0.0, shLIn: 0.22, shRIn: 0.22, elL: 0.03, elR: 0.03, spineBend: 0.2, rootZ: 0.14 }),
      k(0.66, { ...GUARD, shL: 1.5, shR: 1.5, shLOut: 0.0, shROut: 0.0, shLIn: 0.22, shRIn: 0.22, elL: 0.08, elR: 0.08, spineBend: 0.2, rootZ: 0.14 }), k(1, GUARD)],
  },
  // a palm thrust from each hand in turn, a fireball off each
  flameCast: {
    label: "LEO'S FLAME", dur: 1.0, hit: [0, 0], lunge: 0, reach: 1, power: 0, kind: 'blunt',
    keys: [k(0, GUARD),
      k(0.1, { ...GUARD, shR: 1.5, shROut: 0.05, shRIn: 0.05, elR: 0.15, wrR: -0.9, spineTwist: 0.35, rootZ: 0.06 }),
      k(0.25, { ...GUARD, shL: 1.5, shLOut: 0.05, shLIn: 0.05, elL: 0.15, wrL: -0.9, shR: 0.6, elR: 1.9, spineTwist: -0.35, rootZ: 0.06 }),
      k(0.4, { ...GUARD, shR: 1.5, shROut: 0.05, shRIn: 0.05, elR: 0.15, wrR: -0.9, shL: 0.6, elL: 1.9, spineTwist: 0.35, rootZ: 0.06 }),
      k(0.55, { ...GUARD, shL: 1.5, shLOut: 0.05, shLIn: 0.05, elL: 0.15, wrL: -0.9, shR: 0.6, elR: 1.9, spineTwist: -0.35, rootZ: 0.06 }),
      k(0.7, { ...GUARD, shR: 1.5, shROut: 0.05, shRIn: 0.05, elR: 0.15, wrR: -0.9, shL: 0.6, elL: 1.9, spineTwist: 0.35, rootZ: 0.06 }),
      k(0.86, GUARD), k(1, GUARD)],
  },
  // a leopard's leap: crouched, launched, stretched out at full length, and down again
  leap: {
    label: 'LEOPARD LEAP', dur: 0.95, hit: [0, 0], lunge: 0, reach: 1, power: 0, kind: 'blunt',
    keys: [
      k(0, { ...GUARD, hipL: 0, hipR: 0, kneeL: 0.05, kneeR: 0.05, rootY: 0, spineBend: 0.08, rootPitch: 0 }),
      k(0.12, { ...GUARD, shL: -0.4, shR: -0.4, elL: 0.6, elR: 0.6, hipL: 0.9, hipR: 0.9, kneeL: 1.5, kneeR: 1.5, rootY: -0.25, spineBend: 0.45, rootPitch: 0.2 }),
      k(0.35, { ...GUARD, shL: 2.4, shR: 2.4, shLOut: 0.2, shROut: 0.2, elL: 0.25, elR: 0.25, hipL: -0.35, hipR: -0.2, kneeL: 0.9, kneeR: 1.0, rootY: 0, spineBend: -0.1, rootPitch: -0.35 }),
      k(0.75, { ...GUARD, shL: 1.9, shR: 1.9, shLOut: 0.2, shROut: 0.2, elL: 0.4, elR: 0.4, hipL: 0.7, hipR: 0.8, kneeL: 1.1, kneeR: 1.2, rootY: 0, spineBend: 0.2, rootPitch: 0.1 }),
      k(0.9, { ...GUARD, hipL: 0.6, hipR: 0.6, kneeL: 1.0, kneeR: 1.0, rootY: -0.2, spineBend: 0.3, rootPitch: 0.1 }),
      k(1, { ...GUARD, hipL: 0, hipR: 0, kneeL: 0.05, kneeR: 0.05, rootY: 0, spineBend: 0.08, rootPitch: 0 }),
    ],
  },
  /* ---- the Hulk ---- */
  hulkPunch: {
    label: 'HULK PUNCH', dur: 0.72, hit: [0.44, 0.68], limb: 'handR', lunge: 0.35, reach: 0.6, power: 3.0, kind: 'blunt', push: true,
    keys: [
      k(0, GUARD),
      k(0.34, { ...GUARD, shR: 0.15, shROut: 0.55, elR: 2.25, spineTwist: -0.8, waistTwist: -0.32, spineBend: 0.12, rootY: -0.14, rootZ: -0.1 }),
      k(0.52, { ...GUARD, shR: 1.76, shROut: 0.08, shRIn: -0.2, elR: 0.04, spineTwist: 0.62, waistTwist: 0.3, spineBend: 0.3, rootY: -0.08, rootZ: 0.26 }),
      k(0.68, { ...GUARD, shR: 1.72, shROut: 0.08, shRIn: -0.2, elR: 0.08, spineTwist: 0.64, waistTwist: 0.3, spineBend: 0.32, rootY: -0.08, rootZ: 0.28 }),
      k(1, GUARD),
    ],
  },
  hulkSmash: {
    label: 'HULK SMASH', dur: 0.86, hit: [0, 0], lunge: 0, reach: 1, power: 0, kind: 'blunt',
    keys: [
      k(0, { ...GUARD, hipL: 0, hipR: 0, kneeL: 0.05, kneeR: 0.05, ankleL: 0, ankleR: 0, neckBend: 0 }),
      k(0.36, { ...GUARD, shL: 2.95, shR: 2.95, shLOut: 0.15, shROut: 0.15, shLIn: 0.1, shRIn: 0.1, elL: 0.55, elR: 0.55, spineBend: -0.2, rootY: 0.02, hipL: 0, hipR: 0, kneeL: 0.1, kneeR: 0.1, ankleL: 0, ankleR: 0, neckBend: -0.25 }),
      k(0.56, { ...GUARD, shL: 0.7, shR: 0.7, shLOut: 0.05, shROut: 0.05, shLIn: 0.25, shRIn: 0.25, elL: 0.12, elR: 0.12, spineBend: 0.95, rootY: -0.42, rootZ: 0.12, hipL: 1.0, hipR: 1.0, kneeL: 1.4, kneeR: 1.4, ankleL: 0.35, ankleR: 0.35, neckBend: 0.2 }),
      k(0.76, { ...GUARD, shL: 0.72, shR: 0.72, shLOut: 0.05, shROut: 0.05, shLIn: 0.25, shRIn: 0.25, elL: 0.14, elR: 0.14, spineBend: 0.92, rootY: -0.4, rootZ: 0.12, hipL: 0.98, hipR: 0.98, kneeL: 1.36, kneeR: 1.36, ankleL: 0.33, ankleR: 0.33, neckBend: 0.2 }),
      k(1, { ...GUARD, hipL: 0, hipR: 0, kneeL: 0.05, kneeR: 0.05, ankleL: 0, ankleR: 0, neckBend: 0 }),
    ],
  },
  hulkPull: {
    label: 'ROCK', dur: 0.9, hit: [0, 0], lunge: 0, reach: 1, power: 0, kind: 'blunt',
    keys: [
      k(0, { ...GUARD, hipL: 0, hipR: 0, kneeL: 0.05, kneeR: 0.05, ankleL: 0, ankleR: 0 }),
      k(0.32, { ...GUARD, shL: 1.0, shR: 1.0, shLOut: 0.1, shROut: 0.1, shLIn: 0.2, shRIn: 0.2, elL: 0.2, elR: 0.2, spineBend: 0.9, rootY: -0.45, rootZ: 0.1, hipL: 1.05, hipR: 1.05, kneeL: 1.5, kneeR: 1.5, ankleL: 0.4, ankleR: 0.4 }),
      k(0.45, { ...GUARD, shL: 1.1, shR: 1.1, shLOut: 0.12, shROut: 0.12, shLIn: 0.2, shRIn: 0.2, elL: 0.3, elR: 0.3, spineBend: 0.75, rootY: -0.38, rootZ: 0.08, hipL: 0.95, hipR: 0.95, kneeL: 1.35, kneeR: 1.35, ankleL: 0.35, ankleR: 0.35 }),
      k(1, { ...GUARD, shL: 2.8, shR: 2.8, shLOut: 0.3, shROut: 0.3, shLIn: 0, shRIn: 0, elL: 0.75, elR: 0.75, spineBend: -0.08, rootY: 0, hipL: 0, hipR: 0, kneeL: 0.05, kneeR: 0.05, ankleL: 0, ankleR: 0 }),
    ],
  },
  hulkThrow: {
    label: 'THROW', dur: 0.62, hit: [0, 0], lunge: 0.1, reach: 1, power: 0, kind: 'blunt',
    keys: [
      k(0, { ...GUARD, shL: 2.8, shR: 2.8, shLOut: 0.3, shROut: 0.3, shLIn: 0, shRIn: 0, elL: 0.75, elR: 0.75, spineBend: -0.08 }),
      k(0.3, { ...GUARD, shL: 3.15, shR: 3.15, shLOut: 0.25, shROut: 0.25, shLIn: 0, shRIn: 0, elL: 0.9, elR: 0.9, spineBend: -0.35, rootZ: -0.08 }),
      k(0.48, { ...GUARD, shL: 1.55, shR: 1.55, shLOut: 0.15, shROut: 0.15, shLIn: 0.1, shRIn: 0.1, elL: 0.1, elR: 0.1, spineBend: 0.45, rootZ: 0.22 }),
      k(1, GUARD),
    ],
  },

  /*
   * A grenade, overarm: the pin pulled with the other hand, the throwing arm drawn back behind the head with the body
   * turned away (held there while FIRE is), then over, the body turning into it, and let go out in front.
   */
  grenadeThrow: {
    label: 'THROW', dur: 0.9, hit: [0, 0], lunge: 0, reach: 1, power: 0, kind: 'blunt', holdAt: 0.34, release: 0.52, pin: 0.2,
    keys: [
      k(0, GUARD),
      k(0.18, { ...GUARD, shL: 1.25, shLOut: 0.05, shLIn: 0.55, elL: 1.55, shR: 1.0, shROut: 0.1, shRIn: 0.35, elR: 1.9, spineTwist: -0.1 }),
      k(0.3, { ...GUARD, shL: 1.5, shLOut: 0.12, shLIn: 0.05, elL: 0.25, shR: 2.55, shROut: 0.55, shRIn: -0.45, elR: 1.75, spineTwist: -0.6, waistTwist: -0.25, spineBend: -0.15, rootZ: -0.08 }),
      k(0.34, { ...GUARD, shL: 1.5, shLOut: 0.12, shLIn: 0.05, elL: 0.25, shR: 2.6, shROut: 0.55, shRIn: -0.45, elR: 1.8, spineTwist: -0.62, waistTwist: -0.26, spineBend: -0.16, rootZ: -0.08 }),
      k(0.52, { ...GUARD, shL: 0.35, shLOut: 0.1, shLIn: 0.2, elL: 1.2, shR: 1.95, shROut: 0.15, shRIn: 0.1, elR: 0.2, spineTwist: 0.45, waistTwist: 0.2, spineBend: 0.3, rootZ: 0.15 }),
      k(0.7, { ...GUARD, shL: 0.3, shLOut: 0.1, shLIn: 0.2, elL: 1.1, shR: 0.75, shROut: 0.05, shRIn: 0.3, elR: 0.3, spineTwist: 0.5, waistTwist: 0.22, spineBend: 0.38, rootZ: 0.16 }),
      k(1, GUARD),
    ],
  },

  /* ---- knife. These, and the machete's, are solved from hand positions by
     tools/pose-solve.mjs: the carry, the swing, and back to the carry ---- */
  slash: { label: 'SLASH', dur: 0.4, hit: [0.22, 0.62], limb: 'blade', lunge: 0.14, reach: 0.9, power: 1.0, kind: 'cut', keys: swing('slash') },
  backslash: { label: 'BACKHAND', dur: 0.4, hit: [0.22, 0.62], limb: 'blade', lunge: 0.14, reach: 0.9, power: 1.0, kind: 'cut', keys: swing('backslash') },
  stab: { label: 'STAB', dur: 0.42, hit: [0.3, 0.6], limb: 'blade', lunge: 0.22, reach: 1.0, power: 1.15, kind: 'stab', keys: swing('stab') },
  overhand: { label: 'PLUNGE', dur: 0.5, hit: [0.34, 0.68], limb: 'blade', lunge: 0.2, reach: 0.86, power: 1.4, kind: 'stab', reverse: true, down: true, keys: swing('overhand') },

  /* ---- machete ---- */
  chop: { label: 'CHOP', dur: 0.5, hit: [0.3, 0.64], limb: 'blade', lunge: 0.18, reach: 1.12, power: 1.9, kind: 'cut', chop: 1, keys: swing('chop') },
  backhand: { label: 'BACKHAND', dur: 0.5, hit: [0.3, 0.64], limb: 'blade', lunge: 0.18, reach: 1.12, power: 1.8, kind: 'cut', chop: 1, keys: swing('backhand') },
  cleave: { label: 'CLEAVE', dur: 0.6, hit: [0.36, 0.7], limb: 'blade', lunge: 0.2, reach: 1.2, power: 2.3, kind: 'cut', chop: 1.15, down: true, keys: swing('cleave') },
  sweep: { label: 'SWEEP', dur: 0.56, hit: [0.26, 0.66], limb: 'blade', lunge: 0.16, reach: 1.18, power: 2.1, kind: 'cut', chop: 1.25, level: true, keys: swing('sweep') },

  /* ---- sword: the machete's paths with a metre of blade on them, and a thrust from the knife's ---- */
  swordSlash: { label: 'SLASH', dur: 0.5, hit: [0.3, 0.64], limb: 'blade', lunge: 0.22, reach: 1.45, power: 1.75, kind: 'cut', chop: 0.8, keys: swing('chop') },
  swordBack: { label: 'BACKHAND', dur: 0.5, hit: [0.3, 0.64], limb: 'blade', lunge: 0.22, reach: 1.45, power: 1.65, kind: 'cut', chop: 0.8, keys: swing('backhand') },
  thrust: { label: 'THRUST', dur: 0.46, hit: [0.3, 0.6], limb: 'blade', lunge: 0.34, reach: 1.6, power: 1.95, kind: 'stab', keys: swing('stab') },
  swordCleave: { label: 'CLEAVE', dur: 0.62, hit: [0.36, 0.7], limb: 'blade', lunge: 0.22, reach: 1.5, power: 2.5, kind: 'cut', chop: 1.4, down: true, keys: swing('cleave') },

  /* ---- crowbar: the same paths, struck with a steel bar ---- */
  barSwing: { label: 'SWING', dur: 0.52, hit: [0.3, 0.64], limb: 'blade', lunge: 0.18, reach: 1.15, power: 1.7, kind: 'blunt', keys: swing('chop') },
  barBack: { label: 'BACKHAND', dur: 0.52, hit: [0.3, 0.64], limb: 'blade', lunge: 0.18, reach: 1.15, power: 1.6, kind: 'blunt', keys: swing('backhand') },
  barJab: { label: 'JAB', dur: 0.42, hit: [0.3, 0.6], limb: 'blade', lunge: 0.24, reach: 1.15, power: 1.15, kind: 'blunt', push: true, keys: swing('stab') },
  barSmash: { label: 'SMASH', dur: 0.64, hit: [0.36, 0.7], limb: 'blade', lunge: 0.2, reach: 1.2, power: 2.5, kind: 'blunt', down: true, keys: swing('cleave') },
};

/** The four attacks each way of fighting has, in combo order. */
export const MOVES = {
  fists: ['jab', 'cross', 'uppercut', 'kick'],
  knife: ['slash', 'backslash', 'stab', 'overhand'],
  machete: ['chop', 'backhand', 'cleave', 'sweep'],
  sword: ['swordSlash', 'swordBack', 'thrust', 'swordCleave'],
  crowbar: ['barSwing', 'barBack', 'barJab', 'barSmash'],
};

// keyframes are written with channel names; turn them into indices once
for (const name in CLIPS) {
  const c = CLIPS[name];
  const set = new Set();
  for (const key of c.keys) for (const n in key.o) set.add(n);
  c.channels = [...set].map((n) => CH[n]);
  c.names = [...set];
  for (const key of c.keys) key.v = c.names.map((n) => key.o[n] ?? 0);
}

const _leg = [0, 0, 0];

export class Animator {
  constructor() {
    this.ch = new Float32Array(CHANNELS);
    this.t = Math.random() * 10;
    this.phase = Math.random();
    this.run = 0; this.moving = 0; this.crouch = 0; this.air = 0; this.land = 0;
    this.w = { guard: 0, blade: 0, pistol: 0, rifle: 0, bow: 0, cower: 0, handsUp: 0, hurt: 0, talk: 0, stagger: 0, writhe: 0, crawl: 0, brace: 0, phone: 0, kneel: 0, cuffed: 0, cuffing: 0, call: 0, scan: 0, sit: 0, drive: 0, slump: 0, hang: 0, rope: 0, gunner: 0, ads: 0, lift: 0, brute: 0 };
    this.action = null;
    this.flinch = 0; this.flX = 0; this.flZ = 0;
    this.aim = 0; this.lookYaw = 0; this.lookPitch = 0;
    this.recoil = 0;
    this.reachW = 0; this.reloadW = 0;
    this.limp = 0; this.limpSide = 1;
    this.lowAim = 0;
  }

  /** Starts an attack clip. Returns false if one is already in its swing. */
  play(name) {
    const clip = CLIPS[name];
    if (!clip) return false;
    this.action = { clip, name, t: 0, hitDone: false };
    return true;
  }
  get busy() { return !!this.action && this.action.t < this.action.clip.dur * 0.82; }
  /** Is the current attack in the part of the swing that can land? */
  get striking() {
    const a = this.action;
    if (!a) return false;
    const u = a.t / a.clip.dur;
    return u >= a.clip.hit[0] && u <= a.clip.hit[1];
  }
  kick(dx, dz, amount) { this.flinch = Math.min(1.4, this.flinch + amount); this.flX = dx; this.flZ = dz; }

  /**
   * @param {object} s
   *   speed        ground speed, metres a second, as if the person were full height
   *   mx, mz       which way they are moving relative to the way they face (unit)
   *   crouch       0 or 1
   *   grounded, vy
   *   hold         'none' | 'guard' | 'blade' | 'pistol' | 'rifle' | 'bow'
   *   draw         0..1, how far a bow in the hands is drawn
   *   aimPitch     radians, up positive
   *   lookYaw, lookPitch   where the head wants to turn, relative to the body
   *   pose         { cower, handsUp, hurt, talk, stagger, writhe, crawl, brace, phone, kneel } 0..1 each
   *   limp, limpSide
   */
  update(dt, s) {
    const ch = this.ch;
    ch.fill(0);
    this.t += dt;
    const t = this.t;
    const pose = s.pose || {};
    for (const n in this.w) {
      const target = n === s.hold ? 1 : (pose[n] || 0);
      this.w[n] = damp(this.w[n], target, n === 'cower' || n === 'handsUp' ? 9 : 11, dt);
    }
    const W = this.w;
    this.stoop = damp(this.stoop || 0, s.stoop || 0, 7, dt);
    const crouchT = Math.max(s.crouch || 0, W.cower, W.kneel, this.stoop * 0.85);
    this.crouch = damp(this.crouch, crouchT, 9, dt);
    this.run = damp(this.run, smooth((s.speed - 2.3) / 1.9), 8, dt);
    this.moving = damp(this.moving, s.speed > 0.12 ? 1 : 0, 10, dt);
    this.air = damp(this.air, s.grounded ? 0 : 1, s.grounded ? 16 : 8, dt);
    this.land = Math.max(0, this.land - dt * 4);
    this.flinch = Math.max(0, this.flinch - dt * 4.5);
    this.recoil = Math.max(0, this.recoil - dt * 9);
    this.limp = damp(this.limp, s.limp || 0, 4, dt);
    if (s.limp) this.limpSide = s.limpSide;
    this.lowAim = damp(this.lowAim, s.lowAim || 0, 12, dt);
    this.aim = damp(this.aim, s.aimPitch || 0, 14, dt);
    this.lookYaw = damp(this.lookYaw, clamp(s.lookYaw || 0, -1.25, 1.25), 7, dt);
    this.seatTwist = damp(this.seatTwist || 0, clamp(s.seatTwist || 0, -1.3, 1.3), 8, dt);
    this.lookPitch = damp(this.lookPitch, clamp(s.lookPitch || 0, -0.7, 0.7), 7, dt);

    const g = this.run, m = this.moving, cr = this.crouch;
    const lim = this.limp;
    // slower is shorter steps, not the same steps taken slowly
    const stride = lerp(WALK.stride, RUN.stride, g) * (1 - 0.34 * cr) * (1 - 0.3 * lim) * (0.42 + 0.58 * clamp01(s.speed / 1.4));
    const stance = lerp(WALK.stance, RUN.stance, g);
    if (s.speed > 0.05) this.phase = (this.phase + (s.speed / (stride / stance)) * dt) % 1;
    const ph = this.phase;
    const swing = Math.cos(TAU * ph);
    const mx = s.mx || 0, mz = s.speed > 0.05 ? (s.mz ?? 1) : 1;

    /* ---- the pelvis ---- */
    const liftAmp = lerp(WALK.lift, RUN.lift, g);
    const bob = lerp(WALK.bob, RUN.bob, g) * m;
    const drop = lerp(WALK.drop, RUN.drop, g) * m + cr * 0.37 + this.land * 0.16 + this.lowAim * 0.2;
    let rootY = -drop + bob * Math.cos(2 * TAU * ph + 0.6) - this.stoop * 0.15;
    // an injured leg takes less weight: the hips dip toward it while it is down
    const limpDip = lim * m * Math.max(0, Math.sin(TAU * (ph + (this.limpSide > 0 ? 0 : 0.5)) + 0.6));
    rootY -= limpDip * 0.05;
    ch[CH.rootY] = rootY;
    ch[CH.rootX] = (0.016 * Math.sin(TAU * ph) * m + 0.008 * Math.sin(t * 0.6) * (1 - m));
    const tw = lerp(WALK.twist, RUN.twist, g) * m * mz;
    ch[CH.rootYaw] = -tw * swing;
    ch[CH.rootRoll] = 0.03 * Math.sin(TAU * ph) * m + limpDip * 0.12 * this.limpSide;

    /* ---- the legs ---- */
    const pitchAmt = lerp(WALK.pitch, RUN.pitch, g) * m * Math.max(0, mz);
    for (let side = 1; side >= -1; side -= 2) {
      const p = (ph + (side > 0 ? 0 : 0.5)) % 1;
      let f, lift, pitch;
      if (p < stance) { const u = p / stance; f = 0.5 - u; lift = 0; pitch = lerp(-0.24, 0.42, u * u); }
      else { const u = (p - stance) / (1 - stance); f = -0.5 + smooth(u); lift = Math.sin(Math.PI * u); pitch = lerp(0.42, -0.24, smooth(u)); }
      const reach = f * stride * m * (side === this.limpSide ? 1 - lim * 0.35 : 1);
      const fx = mx * reach, fz = mz * reach - ch[CH.rootZ];
      const down = HIP_HEIGHT + rootY - ANKLE - lift * liftAmp * m - (side > 0 ? 1 : -1) * ch[CH.rootRoll] * 0.1 - ((side > 0 ? s.liftL : s.liftR) || 0);
      // a foot may come in to meet the other, but never past it: legs do not cross
      legIK(_leg, Math.max(-0.028, fx * side) + cr * 0.03, down, fz);
      const hip = side > 0 ? CH.hipL : CH.hipR;
      ch[hip] = _leg[0]; ch[hip + 1] = _leg[1]; ch[hip + 3] = _leg[2];
      ch[hip + 4] = clamp((_leg[2] - _leg[0]) - pitch * pitchAmt, -0.8, 0.5);
      ch[hip + 2] = cr * 0.12;
    }

    /* ---- the trunk and arms ---- */
    const lean = lerp(WALK.lean, RUN.lean, g) * m * mz;
    const breathe = Math.sin(t * 1.5);
    ch[CH.waistBend] = lean * 0.45 + cr * 0.2 + this.lowAim * 0.4;
    ch[CH.spineBend] = lean * 0.55 + cr * 0.16 + 0.012 * breathe + this.lowAim * 0.34;
    ch[CH.spineTwist] = tw * 1.7 * swing;
    ch[CH.neckBend] = -(lean * 0.5 + cr * 0.2 + this.lowAim * 0.2);
    ch[CH.headBend] = -(lean * 0.2 + cr * 0.1);
    const arm = lerp(WALK.arm, RUN.arm, g) * m * (0.4 + 0.6 * Math.abs(mz));
    const elbow = lerp(WALK.elbow, RUN.elbow, g) * m + 0.12 + cr * 0.5;
    ch[CH.shL] = -arm * swing + cr * 0.25; ch[CH.shR] = arm * swing + cr * 0.25;
    ch[CH.shLOut] = 0.07 + 0.05 * g + 0.012 * breathe; ch[CH.shROut] = 0.07 + 0.05 * g + 0.012 * breathe;
    ch[CH.elL] = elbow + Math.max(0, -swing) * 0.28 * m; ch[CH.elR] = elbow + Math.max(0, swing) * 0.28 * m;

    /* ---- off the ground ---- */
    if (this.air > 0.01) {
      const a = this.air, up = clamp01(0.5 + (s.vy || 0) * 0.2);
      this._to(CH.hipL, lerp(0.35, 0.75, up), a); this._to(CH.kneeL, lerp(0.7, 1.25, up), a); this._to(CH.ankleL, -0.35, a);
      this._to(CH.hipR, lerp(0.1, 0.4, up), a); this._to(CH.kneeR, lerp(0.5, 0.9, up), a); this._to(CH.ankleR, -0.35, a);
      this._to(CH.hipLOut, 0.08, a); this._to(CH.hipROut, 0.08, a);
      this._to(CH.shL, lerp(0.2, 0.9, up), a); this._to(CH.shR, lerp(0.2, 0.9, up), a);
      this._to(CH.shLOut, 0.6, a); this._to(CH.shROut, 0.6, a); this._to(CH.elL, 0.7, a); this._to(CH.elR, 0.7, a);
      this._to(CH.rootY, -0.02, a); this._to(CH.spineBend, 0.1, a);
    }

    /* ---- ways of holding things ---- */
    if (W.guard > 0.01) {
      const a = W.guard * (1 - g * 0.6);
      this._to(CH.shL, GUARD.shL, a); this._to(CH.shLOut, GUARD.shLOut, a); this._to(CH.shLIn, GUARD.shLIn, a); this._to(CH.elL, GUARD.elL, a);
      this._to(CH.shR, GUARD.shR, a); this._to(CH.shROut, GUARD.shROut, a); this._to(CH.shRIn, GUARD.shRIn, a); this._to(CH.elR, GUARD.elR, a);
    }
    if (W.blade > 0.01) {
      const a = W.blade * (1 - g * 0.5);
      this._to(CH.shR, CARRY.shR, a); this._to(CH.shROut, CARRY.shROut, a); this._to(CH.shRIn, CARRY.shRIn, a); this._to(CH.elR, CARRY.elR, a);
      this._to(CH.wrR, CARRY.wrR, a); this._to(CH.wrRSide, CARRY.wrRSide, a);
      this._to(CH.shL, 0.5, a * 0.7); this._to(CH.elL, 1.5, a * 0.7); this._to(CH.shLIn, 0.3, a * 0.7);
    }
    const up = this.aim;
    if (W.pistol > 0.01) {
      const a = W.pistol;
      this._to(CH.shR, 1.5 + up * 0.92, a); this._to(CH.shROut, 0.04, a); this._to(CH.shRIn, 0.2, a); this._to(CH.elR, 0.12 + this.recoil * 0.5, a); this._to(CH.wrR, this.recoil * 0.5, a);
      this._to(CH.shL, 1.36 + up * 0.9, a); this._to(CH.shLOut, 0.02, a); this._to(CH.shLIn, 0.52, a); this._to(CH.elL, 0.55, a);
      ch[CH.spineTwist] += 0.12 * a;
    }
    if (W.rifle > 0.01) {
      const a = W.rifle;
      this._to(CH.shR, 0.7 + up * 0.75, a); this._to(CH.shROut, 0.22, a); this._to(CH.shRIn, 0.2, a); this._to(CH.elR, 1.55 - up * 0.2, a);
      this._to(CH.shL, 1.12 + up * 0.85, a); this._to(CH.shLOut, 0.05, a); this._to(CH.shLIn, 0.78, a); this._to(CH.elL, 0.72, a);
      ch[CH.spineTwist] += -0.32 * a; ch[CH.neckTwist] += 0.22 * a; ch[CH.spineBend] += 0.06 * a;
    }
    if (W.bow > 0.01) {
      // side on to the mark: the bow arm out straight at it, the drawing arm up, its elbow coming back as the string does
      // (both hands are then put exactly where the bow and the string are)
      const a = W.bow, dr = clamp01(s.draw || 0);
      this._to(CH.shL, 1.5 + up * 0.92, a); this._to(CH.shLOut, 0.05, a); this._to(CH.shLIn, 0.05, a); this._to(CH.elL, 0.08, a);
      this._to(CH.shR, 1.35 + up * 0.8, a); this._to(CH.shROut, 0.5 + 0.25 * dr, a); this._to(CH.shRIn, 0.3, a); this._to(CH.elR, 0.9 + 1.35 * dr, a);
      // turned well round, waist and chest, so the drawing hand can bring the string to the jaw; the head comes back to the mark
      ch[CH.spineTwist] += -1.0 * a; ch[CH.waistTwist] += -0.35 * a; ch[CH.neckTwist] += 1.15 * a;
    }
    // the Hulk's stance: hunched, the head pushed forward, the arms bowed out from a body too broad to hang them against
    if (W.brute > 0.01) {
      const B = W.brute;
      ch[CH.shLOut] += 0.34 * B; ch[CH.shROut] += 0.34 * B; ch[CH.shL] += 0.14 * B; ch[CH.shR] += 0.14 * B;
      ch[CH.elL] += 0.28 * B; ch[CH.elR] += 0.28 * B;
      ch[CH.spineBend] += 0.12 * B; ch[CH.neckBend] += 0.14 * B; ch[CH.headBend] -= 0.16 * B;
    }
    // something huge held up overhead in both hands (a rock, a car)
    if (W.lift > 0.01) {
      const L = W.lift;
      this._to(CH.shL, 2.8, L); this._to(CH.shR, 2.8, L); this._to(CH.shLOut, 0.3, L); this._to(CH.shROut, 0.3, L);
      this._to(CH.shLIn, 0, L); this._to(CH.shRIn, 0, L); this._to(CH.elL, 0.75, L); this._to(CH.elR, 0.75, L);
      ch[CH.spineBend] -= 0.08 * L;
    }
    // aimed: the rifle up into the cheek and the head down to its sights; a pistol out at the full stretch of both arms
    if (W.ads > 0.01) {
      const ar = W.ads * W.rifle, ap = W.ads * W.pistol;
      if (ar > 0.01) {
        this._to(CH.shR, 0.92 + up * 0.75, ar); this._to(CH.elR, 1.42 - up * 0.2, ar); this._to(CH.shROut, 0.3, ar);
        ch[CH.neckBend] += 0.18 * ar; ch[CH.headSide] += 0.14 * ar; ch[CH.headTwist] += 0.1 * ar; ch[CH.spineBend] += 0.05 * ar;
      }
      if (ap > 0.01) {
        this._to(CH.elR, 0.02, ap); this._to(CH.elL, 0.34, ap); this._to(CH.shLIn, 0.6, ap);
        ch[CH.neckBend] += 0.1 * ap; ch[CH.spineBend] += 0.06 * ap;
      }
    }
    if (W.pistol + W.rifle + W.bow > 0.01) {
      const a = Math.min(1, W.pistol + W.rifle + W.bow);
      ch[CH.spineBend] -= up * 0.2 * a; ch[CH.neckBend] -= up * 0.3 * a; ch[CH.headBend] -= up * 0.2 * a;
      ch[CH.spineBend] -= this.recoil * 0.05 * a;
    }

    /* ---- states of mind ---- */
    if (W.cower > 0.01) {
      const a = W.cower, sh = Math.sin(t * 31) * 0.025;
      this._to(CH.shL, 2.35 + sh, a); this._to(CH.shR, 2.35 - sh, a); this._to(CH.shLOut, 0.35, a); this._to(CH.shROut, 0.35, a);
      this._to(CH.shLIn, 0.3, a); this._to(CH.shRIn, 0.3, a); this._to(CH.elL, 2.15, a); this._to(CH.elR, 2.15, a);
      this._to(CH.spineBend, 0.55, a); this._to(CH.waistBend, 0.4, a); this._to(CH.headBend, 0.42, a); this._to(CH.neckBend, 0.2, a);
    }
    if (W.handsUp > 0.01) {
      const a = W.handsUp, sh = Math.sin(t * 27) * 0.02;
      // upper arms out to the sides, forearms straight up, palms forward
      this._to(CH.shL, 1.48 + sh, a); this._to(CH.shR, 1.48 - sh, a); this._to(CH.shLOut, 0, a); this._to(CH.shROut, 0, a);
      this._to(CH.elL, 1.7, a); this._to(CH.elR, 1.7, a); this._to(CH.shLIn, -1.3, a); this._to(CH.shRIn, -1.3, a);
    }
    if (W.hurt > 0.01) {
      // doubled over, one arm across the belly
      const a = W.hurt;
      ch[CH.spineBend] += 0.34 * a; ch[CH.waistBend] += 0.16 * a; ch[CH.headBend] += 0.16 * a;
      this._to(CH.shR, 0.55, a * 0.85); this._to(CH.shRIn, 0.85, a * 0.85); this._to(CH.elR, 1.75, a * 0.85); this._to(CH.shROut, 0.2, a * 0.85);
    }
    if (W.phone > 0.01) {
      const a = W.phone * (1 - m);
      this._to(CH.shR, 0.75, a); this._to(CH.shRIn, 0.5, a); this._to(CH.elR, 1.95, a); this._to(CH.headBend, 0.42, a); this._to(CH.neckBend, 0.14, a);
    }
    if (W.call > 0.01) {
      // the phone held to the right ear, the head leaning into it
      const a = W.call;
      this._to(CH.shR, 1.43, a); this._to(CH.shROut, 0.34, a); this._to(CH.shRIn, 0.01, a); this._to(CH.elR, 2.45, a); this._to(CH.wrR, 0.25, a);
      ch[CH.headSide] -= 0.12 * a;
    }
    if (W.scan > 0.01) {
      // reaching down to somebody on the ground with the scanner, eyes on its screen
      const a = W.scan;
      this._to(CH.shR, 0.8, a); this._to(CH.shROut, -0.06, a); this._to(CH.shRIn, 0.06, a); this._to(CH.elR, 0.3, a);
      ch[CH.spineBend] += 0.3 * a; ch[CH.headBend] += 0.32 * a;
    }
    if (W.talk > 0.01) {
      const a = W.talk * (1 - Math.max(W.cower, W.handsUp, W.call));
      ch[CH.shR] += (0.35 + 0.25 * Math.sin(t * 5.1)) * a; ch[CH.elR] += (0.9 + 0.3 * Math.sin(t * 6.7)) * a; ch[CH.shROut] += 0.15 * a;
      ch[CH.shL] += (0.12 + 0.12 * Math.sin(t * 4.3 + 1)) * a; ch[CH.elL] += (0.5 + 0.2 * Math.sin(t * 5.9 + 2)) * a;
      ch[CH.headSide] += 0.06 * Math.sin(t * 3.3) * a; ch[CH.headBend] += 0.05 * Math.sin(t * 7.1) * a;
    }
    if (this.stoop > 0.01) {
      // bent at the hips and down through the back, to get a hand to something low; the head stays up to see it
      const a = this.stoop;
      ch[CH.waistBend] += 0.58 * a; ch[CH.spineBend] += 0.46 * a; ch[CH.neckBend] -= 0.22 * a; ch[CH.headBend] -= 0.14 * a;
    }
    if (W.kneel > 0.01) {
      const a = W.kneel;
      ch[CH.spineBend] += 0.3 * a; this._to(CH.shL, 1.0, a); this._to(CH.elL, 0.7, a); this._to(CH.shR, 0.9, a); this._to(CH.elR, 0.8, a);
      ch[CH.headBend] += 0.3 * a;
    }
    if (W.stagger > 0.01) {
      const a = W.stagger, f = t * 9;
      this._to(CH.shL, 0.5 + 0.55 * Math.sin(f), a); this._to(CH.shR, 0.5 + 0.55 * Math.sin(f + 2.1), a);
      this._to(CH.shLOut, 1.0 + 0.35 * Math.sin(f * 0.7 + 1), a); this._to(CH.shROut, 1.0 + 0.35 * Math.sin(f * 0.8 + 3), a);
      this._to(CH.elL, 0.7 + 0.3 * Math.sin(f * 1.3), a); this._to(CH.elR, 0.7 + 0.3 * Math.sin(f * 1.1 + 1), a);
      ch[CH.spineBend] += (s.leanZ || 0) * a; ch[CH.spineSide] += (s.leanX || 0) * a; ch[CH.waistBend] += (s.leanZ || 0) * 0.6 * a;
      ch[CH.headBend] += 0.1 * Math.sin(f * 0.9) * a;
    }
    if (W.brace > 0.01) {
      const a = W.brace;
      this._to(CH.shL, 1.35, a); this._to(CH.shR, 1.35, a); this._to(CH.elL, 0.6, a); this._to(CH.elR, 0.6, a); this._to(CH.shLOut, 0.3, a); this._to(CH.shROut, 0.3, a);
      this._to(CH.hipL, 0.5, a); this._to(CH.kneeL, 0.8, a); this._to(CH.hipR, 0.3, a); this._to(CH.kneeR, 0.6, a); this._to(CH.headBend, -0.25, a);
    }
    if (W.writhe > 0.01) {
      const a = W.writhe, f = t * 2.2;
      this._to(CH.hipL, 0.75 + 0.5 * Math.sin(f), a); this._to(CH.kneeL, 1.25 + 0.5 * Math.sin(f + 0.8), a);
      this._to(CH.hipR, 0.6 + 0.5 * Math.sin(f + 2.4), a); this._to(CH.kneeR, 1.1 + 0.5 * Math.sin(f + 3.1), a);
      this._to(CH.shL, 0.7 + 0.4 * Math.sin(f * 1.3), a); this._to(CH.elL, 1.6 + 0.3 * Math.sin(f * 1.7), a); this._to(CH.shLIn, 0.6, a);
      this._to(CH.shR, 0.6 + 0.4 * Math.sin(f * 1.1 + 2), a); this._to(CH.elR, 1.7 + 0.3 * Math.sin(f * 1.5 + 1), a); this._to(CH.shRIn, 0.7, a);
      this._to(CH.spineBend, 0.3 + 0.2 * Math.sin(f * 0.8), a); this._to(CH.waistBend, 0.2, a); this._to(CH.spineSide, 0.2 * Math.sin(f * 0.6), a);
      this._to(CH.headSide, 0.3 * Math.sin(f * 0.9), a); this._to(CH.headTwist, 0.5 * Math.sin(f * 0.7 + 1), a);
    }
    if (W.crawl > 0.01) {
      // face down, dragging themselves along on their arms
      const a = W.crawl, f = t * 3.2, sl = Math.sin(f), sr = Math.sin(f + Math.PI);
      this._to(CH.shL, 2.4 + 0.55 * sl, a); this._to(CH.elL, 0.9 - 0.7 * sl, a); this._to(CH.shLOut, 0.35, a);
      this._to(CH.shR, 2.4 + 0.55 * sr, a); this._to(CH.elR, 0.9 - 0.7 * sr, a); this._to(CH.shROut, 0.35, a);
      this._to(CH.hipL, 0.25 + 0.25 * sr, a); this._to(CH.kneeL, 0.5 + 0.35 * sr, a); this._to(CH.hipR, 0.25 + 0.25 * sl, a); this._to(CH.kneeR, 0.5 + 0.35 * sl, a);
      this._to(CH.headBend, -0.5, a); this._to(CH.neckBend, -0.3, a); this._to(CH.spineBend, -0.12, a);
      this.crawlPull = Math.max(0, Math.cos(f)) * a;
    } else this.crawlPull = 0;

    /* ---- putting a weapon away, taking one out ---- */
    this.reachW = s.reach ? s.reachW || 0 : 0;
    if (this.reachW > 0.01) {
      const a = this.reachW, r = REACH[s.reach] || REACH.hip;
      this._to(CH.shR, r.shR, a); this._to(CH.shROut, r.shROut, a); this._to(CH.shRIn, r.shRIn, a); this._to(CH.elR, r.elR, a);
      this._to(CH.wrR, 0, a); this._to(CH.wrRSide, 0, a);
      if (s.reach === 'back') { ch[CH.spineBend] += 0.08 * a; ch[CH.headBend] += 0.1 * a; }
      else { ch[CH.headBend] += 0.16 * a; ch[CH.spineTwist] += (s.reach === 'cross' ? 0.12 : -0.1) * a; }
    }

    /* ---- reloading ---- */
    const rl = s.reload;
    this.reloadW = 0;
    if (rl) {
      const R = RELOAD[rl.kind] || RELOAD.pistol, u = clamp01(rl.u);
      // (shell after shell into a tube, the hands stay at it between them: in at the first, out after the last)
      const a = Math.min(rl.first === false ? 1 : smooth(u / 0.1), rl.last === false ? 1 : smooth((1 - u) / 0.14));
      // (a pump is worked with the hand where it is, on the forend, and the gun stays where it points)
      this.reloadW = R.pump ? 0 : a;
      const keys = R.left;
      if (R.right) { this._to(CH.shR, R.right[0], a); this._to(CH.shROut, R.right[1], a); this._to(CH.shRIn, R.right[2], a); this._to(CH.elR, R.right[3], a); this._to(CH.wrR, 0, a); }
      if (keys) {
        let i = 0;
        while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
        const A = keys[i], B = keys[i + 1], f = smooth((u - A[0]) / (B[0] - A[0]));
        this._to(CH.shL, lerp(A[1][0], B[1][0], f), a); this._to(CH.shLOut, lerp(A[1][1], B[1][1], f), a);
        this._to(CH.shLIn, lerp(A[1][2], B[1][2], f), a); this._to(CH.elL, lerp(A[1][3], B[1][3], f), a);
      }
      // eyes down on the work, and the twist of a shooting stance let go (not for a bolt or a pump, worked on the aim)
      if (!R.cycle) {
        ch[CH.headBend] += 0.3 * a; ch[CH.neckBend] += 0.12 * a;
        ch[CH.spineTwist] *= 1 - 0.7 * a; ch[CH.neckTwist] *= 1 - 0.7 * a;
      }
    }

    /* ---- putting handcuffs on somebody: both hands out and down to their wrists ---- */
    if (W.cuffing > 0.01) {
      const a = W.cuffing, wk = Math.sin(t * 13) * 0.07;
      this._to(CH.shR, 0.61 + wk, a); this._to(CH.shROut, 0.13, a); this._to(CH.shRIn, 0.44, a); this._to(CH.elR, 0.17, a);
      this._to(CH.shL, 0.62 - wk, a); this._to(CH.shLOut, 0.09, a); this._to(CH.shLIn, 0.4, a); this._to(CH.elL, 0.16, a);
      ch[CH.spineBend] += 0.22 * a; ch[CH.headBend] += 0.25 * a;
    }
    /* ---- in handcuffs: wrists together at the small of the back, whatever else the arms had in mind ---- */
    if (W.cuffed > 0.01) {
      const a = W.cuffed;
      this._to(CH.shL, -0.71, a); this._to(CH.shLOut, -0.3, a); this._to(CH.shLIn, -0.12, a); this._to(CH.elL, 0.36, a);
      this._to(CH.shR, -0.71, a); this._to(CH.shROut, -0.3, a); this._to(CH.shRIn, -0.12, a); this._to(CH.elR, 0.36, a);
      this._to(CH.wrR, 0, a); this._to(CH.wrRSide, 0, a);
      ch[CH.spineBend] += 0.06 * a;
    }

    /* ---- sitting: in a car seat, hands on the wheel or in the lap, or slumped if out cold ---- */
    if (W.sit > 0.01) {
      const a = W.sit, dr = W.drive * a, sl = W.slump * a;
      ch[CH.rootY] *= 1 - a; ch[CH.rootX] *= 1 - a; ch[CH.rootZ] *= 1 - a; ch[CH.rootRoll] *= 1 - a;
      this._to(CH.rootPitch, -0.14, a);
      this._to(CH.hipL, 1.55, a); this._to(CH.hipR, 1.55, a); this._to(CH.hipLOut, 0.1, a); this._to(CH.hipROut, 0.1, a);
      this._to(CH.hipLTwist, 0, a); this._to(CH.hipRTwist, 0, a);
      this._to(CH.kneeL, 0.72, a); this._to(CH.kneeR, 0.72, a); this._to(CH.ankleL, -0.45, a); this._to(CH.ankleR, -0.45, a);
      this._to(CH.waistBend, 0.05, a); this._to(CH.spineBend, 0.05, a); this._to(CH.waistSide, 0, a); this._to(CH.spineSide, 0, a);
      // hands in the lap (unless they are on a rifle, sitting in a helicopter's door)...
      const lap = a * (1 - W.gunner);
      // (turned in the seat toward where a gun points out of it)
      if (W.gunner > 0.01 && this.seatTwist) { const tw = this.seatTwist * W.gunner * a; ch[CH.spineTwist] += tw * 0.62; ch[CH.waistTwist] += tw * 0.3; ch[CH.neckTwist] -= tw * 0.2; }
      this._to(CH.shL, 0.5, lap); this._to(CH.shR, 0.5, lap); this._to(CH.elL, 1.05, lap); this._to(CH.elR, 1.05, lap);
      this._to(CH.shLOut, 0.06, lap); this._to(CH.shROut, 0.06, lap); this._to(CH.shLIn, 0.14, lap); this._to(CH.shRIn, 0.14, lap);
      // ...or on the wheel, at ten to two
      if (dr > 0.01) {
        this._to(CH.shL, 1.2, dr); this._to(CH.shR, 1.2, dr); this._to(CH.elL, 0.38, dr); this._to(CH.elR, 0.38, dr);
        this._to(CH.shLIn, 0.2, dr); this._to(CH.shRIn, 0.2, dr); this._to(CH.shLOut, 0.04, dr); this._to(CH.shROut, 0.04, dr);
        this._to(CH.wrL, -0.25, dr); this._to(CH.wrR, -0.25, dr);
      }
      // out cold: forward against the belt, the head hanging, the arms gone slack
      if (sl > 0.01) {
        this._to(CH.spineBend, 0.38, sl); this._to(CH.neckBend, 0.42, sl); this._to(CH.headBend, 0.32, sl); this._to(CH.headSide, 0.3, sl);
        this._to(CH.shL, 0.12, sl); this._to(CH.shR, 0.12, sl); this._to(CH.elL, 0.35, sl); this._to(CH.elR, 0.35, sl);
        this._to(CH.shLOut, 0.18, sl); this._to(CH.shROut, 0.18, sl); this._to(CH.shLIn, 0, sl); this._to(CH.shRIn, 0, sl);
      }
    }

    /* ---- standing on a van's step, a hand on its rail: feet together on the board, knees soft for the bumps ---- */
    if (W.hang > 0.01) {
      const a = W.hang;
      ch[CH.rootX] *= 1 - a; ch[CH.rootZ] *= 1 - a;
      this._to(CH.hipL, 0.1, a); this._to(CH.hipR, 0.1, a); this._to(CH.hipLOut, -0.03, a); this._to(CH.hipROut, -0.03, a);
      this._to(CH.kneeL, 0.2, a); this._to(CH.kneeR, 0.2, a); this._to(CH.ankleL, -0.1, a); this._to(CH.ankleR, -0.1, a);
      this._to(CH.shL, 0.2, a); this._to(CH.shR, 0.2, a); this._to(CH.elL, 0.35, a); this._to(CH.elR, 0.35, a);
      this._to(CH.shLOut, 0.14, a); this._to(CH.shROut, 0.14, a);
    }
    /* ---- going down a rope: upright, both hands on it overhead, knees drawn up a little, feet together on it ---- */
    if (W.rope > 0.01) {
      const a = W.rope;
      ch[CH.rootX] *= 1 - a; ch[CH.rootZ] *= 1 - a; ch[CH.rootY] *= 1 - a; ch[CH.rootRoll] *= 1 - a;
      this._to(CH.hipL, 0.55, a); this._to(CH.hipR, 0.42, a); this._to(CH.hipLOut, -0.06, a); this._to(CH.hipROut, -0.06, a);
      this._to(CH.kneeL, 0.8, a); this._to(CH.kneeR, 0.62, a); this._to(CH.ankleL, 0.25, a); this._to(CH.ankleR, 0.2, a);
      this._to(CH.shL, 2.5, a); this._to(CH.shR, 2.3, a); this._to(CH.elL, 0.55, a); this._to(CH.elR, 0.7, a);
      this._to(CH.shLOut, 0, a); this._to(CH.shROut, 0, a); this._to(CH.shLIn, 0.25, a); this._to(CH.shRIn, 0.25, a);
      this._to(CH.spineBend, 0.06, a); this._to(CH.neckBend, -0.2, a);
    }

    /* ---- the head goes where the eyes want ---- */
    ch[CH.headTwist] += this.lookYaw * 0.55; ch[CH.neckTwist] += this.lookYaw * 0.3; ch[CH.spineTwist] += this.lookYaw * 0.12;
    ch[CH.headBend] -= this.lookPitch * 0.6; ch[CH.neckBend] -= this.lookPitch * 0.3;

    /* ---- an attack takes over the channels it names ---- */
    const act = this.action;
    if (act) {
      act.t += dt * (this.speedUp || 1);
      // (a throw drawn back and held there, for as long as it is: Weapons._windup)
      if (act.hold != null && act.t > act.hold) act.t = act.hold;
      const c = act.clip, u = act.t / c.dur;
      if (u >= 1) this.action = null;
      else {
        const keys = c.keys;
        // a blow that has landed goes no further: from that moment the limb comes back the way it went
        const ub = act.bounce;
        const uk = ub != null && u > ub ? Math.max(0.02, ub - (u - ub) * 0.85) : u;
        let i = 0;
        while (i < keys.length - 2 && uk > keys[i + 1].t) i++;
        const a = keys[i], b = keys[i + 1];
        const f = smooth(clamp01((uk - a.t) / (b.t - a.t)));
        const wgt = Math.min(smooth(u / 0.1), smooth((1 - u) / 0.16));
        for (let n = 0; n < c.channels.length; n++) {
          const idx = c.channels[n];
          const v = lerp(a.v[n], b.v[n], f);
          // the pelvis offsets add to the gait; everything else replaces it
          if (idx === CH.rootY || idx === CH.rootZ) ch[idx] += v * wgt;
          else ch[idx] = lerp(ch[idx], v, wgt);
        }
        // reach down for something on the ground, up for something overhead
        if (this.lowAim > 0.02 && c.limb !== 'footR') { ch[CH.shR] -= this.lowAim * 0.5 * wgt; ch[CH.shL] -= this.lowAim * 0.4 * wgt; }
      }
    }

    /* ---- being hit ---- */
    if (this.flinch > 0.01) {
      const a = Math.min(1, this.flinch);
      ch[CH.spineBend] -= this.flZ * 0.42 * a; ch[CH.waistBend] -= this.flZ * 0.22 * a;
      ch[CH.spineSide] += this.flX * 0.36 * a; ch[CH.headBend] -= this.flZ * 0.4 * a; ch[CH.headSide] += this.flX * 0.3 * a;
      ch[CH.rootZ] -= this.flZ * 0.05 * a;
    }
    // the chin stops at the chest, and the back of the head at the shoulders
    const nod = ch[CH.neckBend] + ch[CH.headBend];
    if (nod > 0.68) { const k = 0.68 / nod; ch[CH.neckBend] *= k; ch[CH.headBend] *= k; }
    else if (nod < -0.74) { const k = -0.74 / nod; ch[CH.neckBend] *= k; ch[CH.headBend] *= k; }
    return ch;
  }

  _to(i, v, w) { this.ch[i] += (v - this.ch[i]) * w; }
}
