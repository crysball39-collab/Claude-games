// Made by tools/gen_osmatron_anims.py from the way Osmatron moves: when things happen in what he does (ticks from its
// start, at his first phase's pace), and where the parts of him are. Don't change it here.

/** What his right gun goes up and down about, when his upper half looks straight ahead: blocks ahead, up, to his right (the left one's mirrored). */
export const GUN = [1.0, 28.5, 16.5];
/** From there to the ends of its barrels. */
export const MUZZLE = 18.0;
/** The middle of the mouths of his right pod. */
export const POD = [-6.0, 37.5, 12.5];
/** How far out of it a rocket's first seen. */
export const TUBE = 5.0;
/** What his cannon goes up and down about: ahead, up. */
export const LENS = [-1.0, 40.5];
/** From there to its lens. */
export const LENS_OUT = 15.2;
/** The top of his brain: ahead, up. */
export const BRAIN = [0, 34];
/** His mouth: ahead, up. */
export const MOUTH = [15, 19];
/** The hip of his right front leg: ahead, to his right. */
export const HIP = [6.5, 8.5];
/** Where his six claws stand: ahead, to his right. */
export const FEET = [[15.0, 21.5], [15.0, -21.5], [-1.0, 24.5], [-1.0, -24.5], [-17.5, 20.5], [-17.5, -20.5]];
/** How he walks: ticks a round, and how far he comes in half of one. */
export const WALK = {cycle: 36, stride: 5.4};
/** How he turns on the spot: ticks a round, and degrees in half of one. */
export const TURN = {cycle: 24, step: 18.0};
/** His claw comes down on these ticks (one, two or three of them, by his phase); it's made up its mind where so many before; how his body's moved then; how far from its hip it reaches, and how far round (degrees to its own side). */
export const IMPALE = {hits: [32, 58, 84], lock: 18, rest: 22, body: [0, -1.5, -2.5], near: 12.5, far: 35.5, inner: -35, outer: 100};
/** When his leg starts to mow, for how long, how far it reaches, and how far round it is tick by tick (degrees to its own side of straight ahead). */
export const SWEEP = {starts: [30, 66, 102], long: 12, rest: 24, reach: 37.5, from: 118, to: -38, body: [0, -5, 0], path: [118.0, 114.9, 106.4, 93.6, 77.6, 59.3, 40.0, 20.7, 2.4, -13.6, -26.4, -34.9, -38.0]};
/** When he comes down. */
export const QUAKE = {hits: [28, 54, 80], rest: 24};
/** From when to when his guns fire. */
export const GUNS = {fire: 22, stop: 94, end: 112, spin: 36};
/** When the first rocket goes, how long after it each of the next. */
export const ROCKETS = {first: 18, every: 4, most: 12, tilt: -52, rest: 18};
/** When his cannon starts to gather light, and from when to when the beam's there. */
export const LASER = {charge: 6, fire: 34, stop: 98, end: 114};
/** When he's made up his mind which way, when he starts to run, and how fast (blocks a tick). */
export const RAM = {lock: 10, go: 40, speed: 1.1, cycle: 14, end: 100};
/** Down, and up again. */
export const STUN = {down: 9, up: 176, end: 200};
/** When he spits. */
export const RAIN = {first: 24, every: 5, most: 11, rest: 20};
/** When he marks them, lifts them, throws them down. */
export const CRUSH = {mark: 8, lift: 44, slam: 68, end: 90};
export const ROAR = {at: 16, end: 62};
/** Everything at once: from when to when, how many times round, and till when he has to cool down. */
export const STORM = {deploy: 20, fire: 66, stop: 170, turns: 3, hot: 176, cool: 266, end: 284};
/** When he can be seen, lands, roars. */
export const ARRIVE = {seen: 10, land: 36, roar: 66, end: 112, from: 118};
/** When it bursts out of him. */
export const SHIFT = {burst: 42, end: 84};
/** His end. */
export const DEATH = {legs: [16, 34, 52, 70], down: 84, swell: 110, burst: 200, still: 236, end: 345};
