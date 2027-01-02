// Made by tools/gen_asmodeus_anims.py from the way Asmodeus moves: when things happen in what he does (ticks from its
// start, at his first phase's pace), and where the parts of him are. Don't change it here.

/** What his gun's arm turns about: blocks ahead, and how high his gun is. */
export const ARM = [-1.0, 10.0];
/** How far before that it goes up and down. */
export const GUN = 2.0;
/** From there to the ends of its barrels. */
export const MUZZLE = 20.0;
/** How high the edge of his bowl is. */
export const CORE = 25.0;
/** How high what he sends out all round him comes out of him. */
export const HEART = 21.0;
/** How high he is. */
export const CROWN = 47.0;
/** His mouth: ahead, up. */
export const MOUTH = [20.0, 27.2];
/** The hip of his right front leg: ahead, to his right. */
export const HIP = [10.0, 10.5];
/** The middle of his shield, and how far it is from there. */
export const SHELL = [20.0, 36.0];
/** Where his four blades stand: ahead, to his right. */
export const FEET = [[20.5, 25.0], [20.5, -25.0], [-21.0, 25.0], [-21.0, -25.0]];
/** How he turns on the spot: ticks a round, and degrees in half of one. */
export const TURN = {cycle: 24, step: 20.0};
/** His gun: from when it fires, for how long at a time and how long not, how many times, and how long it smokes after that. */
export const GATLING = {fire: 20, burst: 10, gap: 6, bursts: 7, cool: 34, spin: 38, body: [0, -2.4, 1.0]};
/** The Devilstar Stream: when the first ring flies, how long after it each of the next, how many. */
export const STREAM = {open: 24, first: 30, every: 10, most: 10, rest: 24};
/** When he crouches, jumps, lands, and how high he gets. */
export const LEAP = {crouch: 18, off: 24, land: 54, end: 80, high: 19};
/** His blade comes down on these ticks (one, two or three of them, by his phase); it's made up its mind where so many before; how his body's moved then; how far from its hip it reaches, and how far round (degrees to its own side). */
export const STAB = {hits: [30, 56, 82], lock: 15, rest: 24, body: [0, -2, -3], near: 12, far: 38, inner: -42, outer: 100};
/** When he drums on the floor. */
export const CALL = {beats: [16, 30], end: 54};
/** When he pushes himself up, and drops on them. */
export const SLAM = {up: 20, hit: 30, off: 42, end: 64};
/** When it begins to gather in his mouth, and when he spits it out. */
export const ORB = {open: 14, spit: 46, end: 68};
/** Down, and up again. */
export const STUN = {down: 10, up: 98, end: 120};
export const ROAR = {at: 16, end: 60};
/** When it bursts out of him. */
export const SHIFT = {burst: 42, end: 88};
/** When each of his blades comes up out of the floor, when he's pulled himself up a bit more, roars; how deep he begins; and how much wider than he stands he holds on. */
export const ARRIVE = {blades: [8, 13, 19, 24], pulls: [56, 84], roar: 112, end: 156, from: -47, hold: 1.26};
/** His end. */
export const DEATH = {legs: [14, 32, 50, 64], down: 78, swell: 100, burst: 190, still: 232, end: 345};
