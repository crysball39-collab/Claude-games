// A staff in a player's hands that can do more than one thing:
//   Crouch -> switch between its abilities (it remembers which, for each player)
//   Use    -> cast the chosen one
// What they are, and what they do, each staff says for itself: the Necromancer's (staff.js) and the
// Dreaded one (dreaded_staff.js).
import { EquipmentSlot, system } from "@minecraft/server";
import * as U from "./util.js";

/** @typedef {import("@minecraft/server").Player} Player */

/**
 * name: what it's called; lore: what's written on the staff about it; rest: ticks before it can be cast again; anim:
 * the player's; tells: whether it says how long it has still to rest, and when it's ready
 * (one that's soon ready doesn't); cast: does it (false: it couldn't, and it isn't used up)
 * @typedef {{ name: string, lore: string, rest: () => number, anim: string, tells?: boolean, cast: (p: Player, now: number) => boolean }} Ability
 */
/**
 * item: the staff's id, and what it's called as it speaks (title); key: the player's dynamic property for the ability chosen;
 * dark, light: its two colors; spark: what comes off its orb, which is so far ahead, right and up of the player's eyes (tip)
 * @typedef {{ item: string, title: string, key: string, dark: string, light: string, cooldown: string, sounds: { change: string, ready: string },
 *   spark: string, tip: [number, number, number], abilities: Ability[] }} Make
 */
/** mode: the ability chosen; ready: when each has rested; resting: which of them are still to say so @typedef {{ mode: number, wasSneaking: boolean, wasHolding: boolean, ready: number[], resting: Set<number>, lastUse: number }} State */

/** Shorter rests than this aren't worth a word (ticks). */
const SOON = 20;
/** @param {number} ticks */
const seconds = (ticks) => Math.ceil(ticks / 20) + "s";

export class Wand {
  /** @param {Make} make */
  constructor(make) {
    this.make = make;
    /** @type {Map<string, State>} */
    this.players = new Map();
  }

  /** @param {Player} p @returns {State} */
  state(p) {
    let s = this.players.get(p.id);
    if (!s) {
      let mode = 0;
      try {
        mode = Number(p.getDynamicProperty(this.make.key) ?? 0);
      } catch {
        mode = 0;
      }
      if (!this.make.abilities[mode]) mode = 0;
      s = { mode, wasSneaking: false, wasHolding: false, ready: this.make.abilities.map(() => 0), resting: new Set(), lastUse: -99 };
      this.players.set(p.id, s);
    }
    return s;
  }

  /** @param {Player} p */
  holds(p) {
    try {
      return p.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId === this.make.item;
    } catch {
      return false;
    }
  }

  /** @param {Player} p @param {string} text */
  say(p, text) {
    U.actionbar(p, `${this.make.dark}§l${this.make.title} §r§8» ${text}`);
  }

  /** The chosen ability, and how long it still needs if that's worth saying. @param {State} s @param {number} now */
  chosen(s, now) {
    const left = s.ready[s.mode] - now;
    return this.make.light + this.make.abilities[s.mode].name + (left > SOON ? ` §7(ready in ${seconds(left)})` : "");
  }

  /** Where the orb is, as whoever holds the staff sees it. @param {Player} p */
  tip(p) {
    return U.beforeEyes(p, ...this.make.tip);
  }

  /** @param {Player} p @param {number} tick */
  tick(p, tick) {
    const { sounds, light, spark, key, abilities } = this.make;
    const holding = this.holds(p);
    if (!holding && !this.players.has(p.id)) return;
    const s = this.state(p);
    const sneaking = p.isSneaking;
    // crouching switches ability (only on the moment they start crouching)
    if (holding && sneaking && !s.wasSneaking) {
      s.mode = (s.mode + 1) % abilities.length;
      try {
        p.setDynamicProperty(key, s.mode);
      } catch {
        /* ignore */
      }
      U.sound(p.dimension, sounds.change, p.location, 1, 1 - s.mode * 0.12);
      this.say(p, this.chosen(s, tick));
    }
    s.wasSneaking = sneaking;
    if (holding && !s.wasHolding) this.equipped(p, s, tick);
    s.wasHolding = holding;
    for (const k of s.resting) {
      if (tick < s.ready[k]) continue;
      s.resting.delete(k);
      if (!holding) continue;
      U.sound(p.dimension, sounds.ready, p.location);
      this.say(p, `${light}${abilities[k].name} §aready!`);
    }
    if (holding && tick % 20 === 0) U.particle(p.dimension, spark, this.tip(p));
  }

  /** @param {Player} p @param {State} s @param {number} tick */
  equipped(p, s, tick) {
    this.say(p, this.chosen(s, tick) + " §7(crouch to switch, use to cast)");
    // describe the abilities on the staff itself, once
    try {
      const slot = p.getComponent("minecraft:equippable")?.getEquipmentSlot(EquipmentSlot.Mainhand);
      const it = slot?.getItem();
      if (slot && it && it.typeId === this.make.item && it.getLore().length === 0) {
        const { dark, light, abilities } = this.make;
        // (what it does goes under its name, if there's no room for it beside it)
        it.setLore(U.lore([`${dark}Crouch§7: switch ability`, `${dark}Use§7: cast it`,
          ...abilities.flatMap((a) => (`${light}${a.name} §7- ${a.lore}`.length > 50 ? [light + a.name, "§7 " + a.lore] : [`${light}${a.name} §7- ${a.lore}`]))]));
        slot.setItem(it);
      }
    } catch {
      /* ignore */
    }
  }

  /** Use / right click / long press with the staff. @param {Player} p @returns {boolean} whether it cast anything */
  use(p) {
    if (!this.holds(p)) return false;
    const { light, abilities, cooldown } = this.make;
    const s = this.state(p);
    const now = system.currentTick;
    // (one press can bring both the use and the start-of-use events, a tick or so apart)
    if (now - s.lastUse < 4) return false;
    s.lastUse = now;
    const k = s.mode;
    const a = abilities[k];
    if (now < s.ready[k]) {
      if (a.tells) this.say(p, `${light}${a.name} §7recharging... §f${seconds(s.ready[k] - now)}`);
      return false;
    }
    if (!a.cast(p, now)) return false;
    s.ready[k] = now + a.rest();
    if (a.tells) s.resting.add(k);
    try {
      p.startItemCooldown(cooldown, SOON);
    } catch {
      /* ignore */
    }
    try {
      p.playAnimation(a.anim, { blendOutTime: 0.1 });
    } catch {
      /* ignore */
    }
    return true;
  }

  /** @param {string} id */
  forget(id) {
    this.players.delete(id);
  }
}
