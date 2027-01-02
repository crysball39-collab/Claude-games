// What's been chosen with the Villager Settings item: whether the villagers are Smart or the game's own way, whether
// they speak their minds (and who finds the words: they themselves, or a real AI through the Player AI Bridge), and
// whether they may build and dig. Kept with the world.
import { world } from "@minecraft/server";

const KEY = "zt:villagers";
/**
 * smart: Smart, or Vanilla; speech: 0 they keep quiet, 1 in their own words, 2 a real AI finds them; chat: what they say is in the chat
 * too; build: builders and miners change the world; fast: and quickly
 * @typedef {{smart: boolean, speech: number, chat: boolean, build: boolean, fast: boolean}} Settings
 */
/** @type {Settings} */
const DEFAULTS = { smart: true, speech: 1, chat: false, build: true, fast: false };
/** @type {Settings | undefined} */
let chosen;

/** @returns {Settings} */
export function settings() {
  if (!chosen) {
    chosen = { ...DEFAULTS };
    try {
      const raw = world.getDynamicProperty(KEY);
      if (raw) Object.assign(chosen, JSON.parse(String(raw)));
    } catch {
      /* as they come, then */
    }
  }
  return chosen;
}
/** @param {Partial<Settings>} what */
export function choose(what) {
  const s = Object.assign(settings(), what);
  try {
    world.setDynamicProperty(KEY, JSON.stringify(s));
  } catch {
    /* for as long as the world's open, then */
  }
  return s;
}
