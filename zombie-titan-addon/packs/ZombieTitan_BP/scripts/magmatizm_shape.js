// Made by tools/gen_magmatizm_anims.py from the way Magmatizm moves: when things happen in what he does (ticks from its
// start), and where he and his shards are then. Don't change it here.

/** How high the middle of his eye is (blocks). */
export const EYE = 3.188;
/** How far before that the front of it is. */
export const PUPIL = 1.15;
/** Where each of his five shards is from the middle of his eye as he's about to throw it (ahead, up, to his right). */
export const SHARDS = [[0.75, 5.0, 0.0], [0.75, 1.54, -4.75], [0.75, -4.05, -2.94], [0.75, -4.05, 2.94], [0.75, 1.54, 4.75]];
/** And where the point of each is while the light goes round. */
export const TIPS = [[3.12, 2.57, -0.42], [3.12, 0.39, -2.57], [3.12, -2.33, -1.17], [3.12, -1.83, 1.85], [3.12, 1.2, 2.31]];
/** Where the light gathers, and his beam starts. */
export const DOT = [3.12, 0.0, 0.0];
/** From the middle of a shard to its point. */
export const SHARD_TIP = 1.38;
/** When his eye shoots. */
export const BULLETS = {shots: [[14, 17, 20], [30, 33, 36], [46, 49, 52]], end: 62};
/** When each shard leaves him. */
export const IMPALE = {leave: [16, 22, 28, 34, 40]};
/** His beam: when the shards are in their places, when the light's at which of them, when it's so fast that it's one with them all, and from when to when the beam's there. */
export const BEAM = {star: 14, begin: 20, bounces: [[20, 0], [28, 2], [35, 4], [41, 1], [46, 3], [51, 0], [55, 2], [59, 4], [62, 1], [65, 3], [68, 0], [70, 2], [72, 4], [74, 1], [76, 3], [78, 0], [79, 2], [80, 4], [81, 1], [82, 3], [83, 0], [84, 2], [85, 4], [86, 1], [87, 3], [88, 0]], joined: 88, fire: 106, stop: 186, end: 202};
/** When the small ones come. */
export const SUMMON = {call: 24, end: 46};
/** How he comes: up, his shards after him, his eye open, his roar. */
export const RISE = {up: 72, shards: [58, 63, 68, 73, 78], open: 92, roar: 98, end: 124};
export const ROAR = {at: 10, end: 40};
/** His end: his shards fall, he cracks, his eye shuts, he bursts. */
export const DEATH = {shards: [22, 29, 36, 43, 50], split: 56, shut: 66, burst: 88, gone: 94};
