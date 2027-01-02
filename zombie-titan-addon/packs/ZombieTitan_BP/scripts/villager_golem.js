// The smiths and the iron guardian. When something comes for the village and the golem's near, a smith doesn't run: up on
// its shoulders it goes, and while the golem fights, it mends it from up there, a little at a time, out of the village's
// iron. It's the game's own golem: it's only given a seat for as long as there's somebody on it.
import { system } from "@minecraft/server";
import * as B from "./bot_body.js";
import * as U from "./util.js";
import * as Body from "./villager_body.js";
import * as V from "./villager_data.js";
import * as H from "./villager_hands.js";
import { alive, reach } from "./villager_jobs.js";
import * as Life from "./villager_life.js";
import * as L from "./villager_lines.js";
import * as M from "./villager_mind.js";
import * as S from "./villager_speech.js";
import * as Vil from "./villager_village.js";
import { often, onRelease } from "./villagers.js";
/** @typedef {import("@minecraft/server").Entity} Entity */

/** Every so many ticks it mends this much (half hearts): with iron, and with what's left over when there's none. */
const PACE = 80;
const MEND = 4;
const PATCH = 2;
/** How near the golem has to be for somebody to run to it, and how far about it they look for what it's fighting. */
const NEAR = 22;
const ABOUT = 24;

const smith = (/** @type {any} */ v) => !!V.JOBS[v.job]?.smith && !v.child;
/** The golems near somebody that nobody's riding, nearest first. @param {any} v @returns {Entity[]} */
function golems(v) {
  const l = v.entity.location;
  return Vil.about(v.entity.dimension, l).filter((s) => s.type === V.GOLEM && B.flat(s, l) < NEAR && Math.abs(s.y - l.y) < 6 && alive(s.e) && !rider(s.e)).sort((a, b) => B.flat(a, l) - B.flat(b, l)).map((s) => s.e);
}
/** Who's riding a golem, or about to. @param {Entity} g */
function rider(g) {
  for (const w of Vil.people.values()) if (w.mount === g.id && Vil.here(w)) return w;
  return undefined;
}
/** What the golem has to fight, near it. @param {Entity} g */
const foes = (g) => {
  const l = g.location;
  return Vil.about(g.dimension, l).filter((s) => Vil.monster(s) && s.type !== "minecraft:enderman" && B.dist(s, l) < ABOUT && alive(s.e));
};

Life.bold.push((v, d, now) => {
  if (M.doing(v, "ride")) return true;
  if (!smith(v) || d.kind === "giant" || v.pose === 2 || v.mind.t.brave < 0.12 || now - (v.rode ?? -9999) < 300) return false;
  const l = v.entity.location;
  // (not through the middle of them to get there)
  const g = golems(v).find((x) => B.flat(x.location, l) < 5 || B.flat(d.at, l) > 6 || Math.abs(B.wrap(B.yawTo(l, x.location) - B.yawTo(l, d.at))) > 50);
  if (!g) return false;
  M.start(v, "ride", ride(v, g), 96, "riding the iron guardian");
  return true;
});

/** Off it again, and its seat away. @param {any} v @param {Entity | undefined} g */
function down(v, g) {
  v.mount = undefined;
  v.rides = false;
  v.hemmed = 0;
  v.rode = system.currentTick;
  let at;
  try {
    if (g?.isValid) {
      at = g.location;
      const seat = /** @type {any} */ (g.getComponent("minecraft:rideable"));
      seat?.ejectRider(v.entity);
      g.triggerEvent("zt:carry_nobody");
    }
  } catch {
    /* there's nothing left to climb down from */
  }
  if (!Vil.here(v)) return;
  if (v.pose === 4) Body.setPose(v, "stand");
  Body.setAct(v, "none");
  if (!at) return;
  // down beside it, where there's room
  const spot = Life.spotNear(v, at, 1.4, 2.6);
  if (spot) {
    try {
      v.entity.teleport({ x: spot.x + 0.5, y: spot.y, z: spot.z + 0.5 });
    } catch {
      /* it gets down by itself */
    }
  }
}
/** Its face to what the golem's fighting, as far as its neck turns. @param {any} v @param {Entity} g @param {import("@minecraft/server").Vector3} p */
function face(v, g, p) {
  const l = g.location;
  const yaw = Math.max(-75, Math.min(75, Math.round(B.wrap(B.yawTo(l, p) - g.getRotation().y))));
  if (Math.abs((v.props["zt:look_y"] ?? 0) - yaw) > 4) B.prop(v, "zt:look_y", yaw);
  const pitch = Math.max(-40, Math.min(60, Math.round((Math.atan2(l.y + 3.4 - p.y - 1, B.flat(l, p) || 1) * 180) / Math.PI)));
  if (Math.abs((v.props["zt:look_x"] ?? 0) - pitch) > 4) B.prop(v, "zt:look_x", pitch);
}
/** Up on the golem, and there as long as there's a fight. @param {any} v @param {Entity} g @returns {Generator<number | undefined, any>} */
function* ride(v, g) {
  Body.stand(v);
  v.mount = g.id;
  let up = false;
  let mended = 0;
  try {
    Body.hold(v, "minecraft:iron_ingot");
    if (!(yield* reach(v, g, Body.SPEED.run))) return false;
    Body.swing(v);
    for (let k = 0; k < 4 && !up; k++) {
      g.triggerEvent("zt:carry_smith");
      // (the seat's there from the next tick)
      yield 2;
      if (!alive(g)) return false;
      up = !!(/** @type {any} */ (g.getComponent("minecraft:rideable"))?.addRider(v.entity));
      if (!up) yield 6;
    }
    if (!up) return false;
    Body.stop(v);
    v.rides = true;
    Body.setPose(v, "ride");
    S.say(v, L.line(v, "ride"), { prio: 7, sound: "yes" });
    U.sound(g.dimension, "mob.irongolem.walk", g.location, 1, 0.8);
    let quiet = 0;
    let next = system.currentTick + PACE;
    for (let t = 0; t < 1200; t++) {
      yield 5;
      const now = system.currentTick;
      if (!alive(g)) break;
      // (shaken off, or it's in the water now)
      if (!/** @type {any} */ (v.entity.getComponent("minecraft:riding"))?.entityRidingOn) break;
      const all = foes(g);
      const l = g.location;
      const s = all.sort((a, b) => B.dist(a, l) - B.dist(b, l))[0];
      if (s) {
        quiet = 0;
        face(v, g, s.e.location);
        if (v.danger) v.danger.t = now;
      } else if (++quiet > 34) break;
      if (H.whole(g) > 0.995) {
        Body.setAct(v, "none");
        next = Math.max(next, now + 20);
        continue;
      }
      Body.setAct(v, "hammer");
      if (now < next) continue;
      next = now + PACE;
      const iron = Vil.take(v.vil, "iron", 0.15);
      H.heal(g, iron ? MEND : PATCH);
      mended += iron ? MEND : PATCH;
      Body.swing(v);
      U.sound(g.dimension, "mob.irongolem.repair", l, 0.7, 1.1);
      U.particle(g.dimension, "minecraft:critical_hit_emitter", { x: l.x, y: l.y + 2.3, z: l.z });
      if (Math.random() < 0.08) S.remark(v, "ride", {}, { chance: 0.6, prio: 4, quiet: true });
    }
  } finally {
    down(v, g);
  }
  v.danger = undefined;
  const k = v.mind.k;
  k.rode = (k.rode ?? 0) + 1;
  M.changed(v);
  M.feel(v, "pride", 0.6, "I rode the iron guardian");
  M.remember(v, "rode", { w: v.mind.n, at: v.entity.location, v: 0.7 });
  for (const w of Vil.people.values()) if (w !== v && w.awake && Vil.here(w) && M.seesNow(w, v.id)) M.remember(w, "rode", { w: v.mind.n, at: v.entity.location, v: 0.6 });
  if (mended) k.mended = (k.mended ?? 0) + 1;
  yield 20;
  S.say(v, M.pick(["Phew! Did you see that?", "Down I get. Well fought, big fellow.", "My legs are like jelly.", "And not a scratch on him. Well. Hardly."]), { prio: 3, sound: "yes" });
  yield 40;
  return true;
}
// (if the world was closed in the middle of it, or they're to be as the game makes them, it comes down)
onRelease.push((v) => {
  if (v.mount || v.pose === 4) down(v, mounted(v));
});
/** @param {any} v @returns {Entity | undefined} */
function mounted(v) {
  try {
    const g = /** @type {any} */ (v.entity.getComponent("minecraft:riding"))?.entityRidingOn;
    return g?.typeId === V.GOLEM ? g : undefined;
  } catch {
    return undefined;
  }
}
often.person.push((v) => {
  if (v.mount || !v.rides) return;
  const g = mounted(v);
  if (g) down(v, g);
});
