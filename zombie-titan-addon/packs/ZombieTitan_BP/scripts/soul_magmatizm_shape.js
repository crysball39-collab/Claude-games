// Made by tools/gen_soul_magmatizm_anims.py from the way Soul Magmatizm moves: when things happen in what only he does (ticks
// from its start), and where his shards are then. Don't change it here.

/** When his point comes down, when each lot of geysers is seen to come, how long after that it's there, and when he's done. */
export const GEYSERS = {slam: 14, marks: [16, 32, 48], wait: 20, end: 80};
/** When the five fly off him, where each is then from the middle of his eye (ahead, up, to his right), and which way round they go (1: from ahead of him to his right). */
export const WHEEL = {leave: 20, at: [[-3.8, 0.0, -3.25], [-4.26, 0.0, 2.61], [1.17, 0.0, 4.86], [4.99, 0.0, 0.39], [1.91, 0.0, -4.62]], way: -1};
/** When he throws his crown, and when the first of it's seen to come down. */
export const RAIN = {up: 14, first: 26};
/** When his eye's shut, when the souls come, when it opens, and when he's done. */
export const GAZE = {shut: 9, gather: 12, open: 52, end: 78};
/** A geyser: when it's up, when it falls, and when it's gone. */
export const COLUMN = {up: 3, falls: 16, gone: 22};
