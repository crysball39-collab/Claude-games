// Stuck in resin (the Slingshot's: slingshot.js): for a few seconds somebody can't get away from where they are. They can still
// strike and shoot. It drips off them into a puddle at their feet, and whoever jumps about in it is out of it sooner: each jump
// takes half a second off. Bosses and titans don't stick to anything.
import { system } from "@minecraft/server";
import { still, stunned, tooGreat } from "./stun.js";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */

/** ticks: how long it lasts; jump: what each jump takes off that; apart: jumps nearer each other than this count as one; held: with the
 *  jump button held down, it's one jump this often; hop: how often an AI Player jumps */
export const CFG = { ticks: 80, jump: 10, apart: 3, held: 10, hop: 7 };
const PLAYER = "minecraft:player";
const AI = "zt:player";
const HIGHEST = 255;
const AMBER = { red: 1, green: 0.52, blue: 0.1 };

/** @typedef {{ e: Entity, until: number, whole: number, jumping: boolean, jumped: number, shown: number }} Held */
/** @type {Map<string, Held>} */
const held = new Map();
/** For tests. */
export const stuckOnes = () => held;

/** @param {Entity | undefined} e */
export function stuck(e) {
  return !!e && held.size > 0 && (held.get(e.id)?.until ?? 0) > system.currentTick;
}

/** Its body, as the drops and the gobs are spread over it. @param {Entity} e */
function over(e) {
  const s = U.bodySize(e);
  const l = e.location;
  const half = Math.min(s.h, 4) / 2;
  return { at: { x: l.x, y: l.y + half, z: l.z }, vars: { size: half * 0.8, wide: s.r * 0.95 } };
}

/** It takes hold of somebody. @param {Entity} e @param {number} [ticks] @returns {boolean} false: nothing holds them */
export function stick(e, ticks = CFG.ticks) {
  const now = system.currentTick;
  if (!U.isValid(e) || tooGreat(e)) return false;
  const was = held.get(e.id);
  const until = Math.max(now + ticks, was?.until ?? 0);
  held.set(e.id, { e, until, whole: until - now, jumping: was?.jumping ?? false, jumped: was?.jumped ?? now, shown: -1 });
  try {
    e.addEffect("slowness", until - now, { amplifier: HIGHEST, showParticles: false });
  } catch {
    /* no effect holds it */
  }
  if (e.typeId !== PLAYER) still(e);
  const { at, vars } = over(e);
  U.particle(e.dimension, "zt:resin_gob", at, vars);
  U.particle(e.dimension, "zt:resin_splash", at);
  U.sound(e.dimension, "zt.resin.stick", at, 1, U.rand(0.9, 1.1));
  return true;
}

/** They're out of it. @param {Held} h @param {boolean} sooner than it'd have let go of them by itself */
function free(h, sooner) {
  held.delete(h.e.id);
  if (!U.isValid(h.e)) return;
  // (what slows them is ours, unless they're stunned too)
  if (sooner && !stunned(h.e)) {
    try {
      if ((h.e.getEffect("slowness")?.amplifier ?? 0) >= 200) h.e.removeEffect("slowness");
    } catch {
      /* it wears off */
    }
  }
  const { at } = over(h.e);
  U.particle(h.e.dimension, "zt:sling_hit", at, { color: AMBER, size: 1.6 });
  U.sound(h.e.dimension, "zt.resin.free", at, 1, U.rand(0.9, 1.1));
  if (h.e.typeId === PLAYER) U.actionbar(/** @type {Player} */ (h.e), "§aYou're free!");
}

/** How much of it is left, for whoever's in it. @param {Held} h @param {number} now */
function show(h, now) {
  const n = Math.max(1, Math.ceil(((h.until - now) / h.whole) * 10));
  if (n === h.shown) return;
  h.shown = n;
  U.actionbar(/** @type {Player} */ (h.e), `§6Stuck in resin! §fJump to get free §6${"|".repeat(n)}§8${"|".repeat(10 - n)}`);
}

/** Has it jumped just now? @param {Held} h @param {number} now */
function jumps(h, now) {
  if (h.e.typeId === AI) {
    if (now - h.jumped < CFG.hop) return false;
    try {
      if (h.e.isOnGround) h.e.applyImpulse({ x: 0, y: 0.32, z: 0 });
    } catch {
      /* it struggles without */
    }
    return true;
  }
  if (h.e.typeId !== PLAYER) return false;
  const jumping = /** @type {Player} */ (h.e).isJumping;
  const anew = jumping && !h.jumping;
  h.jumping = jumping;
  return jumping && now - h.jumped >= (anew ? CFG.apart : CFG.held);
}

/** @param {number} tick */
export function stuckTick(tick) {
  if (!held.size) return;
  for (const [id, h] of [...held]) {
    if (!U.isValid(h.e)) {
      held.delete(id);
      continue;
    }
    if (jumps(h, tick)) {
      h.jumped = tick;
      h.until -= CFG.jump;
      const { at } = over(h.e);
      U.particle(h.e.dimension, "zt:resin_splash", at);
      U.sound(h.e.dimension, "zt.resin.struggle", at, 1, U.rand(0.9, 1.15));
      if (tick >= h.until) {
        free(h, true);
        continue;
      }
    } else if (tick >= h.until) {
      free(h, false);
      continue;
    }
    if (h.e.typeId === PLAYER) show(h, tick);
    else if (h.e.typeId !== AI) still(h.e);
    if (tick % 4 === 0) {
      const { at, vars } = over(h.e);
      U.particle(h.e.dimension, "zt:resin_drip", at, vars);
    }
    if (tick % 10 === 0) U.particle(h.e.dimension, "zt:resin_puddle", h.e.location, { wide: over(h.e).vars.wide });
  }
}

/** @param {string} id */
export function release(id) {
  held.delete(id);
}
