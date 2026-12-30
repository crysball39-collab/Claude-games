// What a player's screen makes of one of the pack's mobs, going by the pack's own files: the state its animation
// controller comes to, its texture, and which of its parts are drawn. What a mob's doing reaches the screen by two ways
// (a property of its own; and its variant and mark variant, which its events set), and either can be cut off here:
// then the game makes nothing of that one (0).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { componentNow } from "@minecraft/server";

const root = process.env.ZT_ROOT ?? "../..";
const file = (rel) => JSON.parse(readFileSync(join(root, "packs/ZombieTitan_RP", rel), "utf8"));
const math = { floor: Math.floor, max: Math.max, min: Math.min, mod: (a, b) => a % b, abs: Math.abs };

/** Works out a line of Molang about a mob. */
function molang(line, e, ways) {
  if (typeof line === "boolean" || typeof line === "number") return line;
  const js = line.replace(/\bq(?:uery)?\.property\('([^']+)'\)/g, "P('$1')").replace(/\bq(?:uery)?\.mark_variant\b/g, "M").replace(/\bq(?:uery)?\.variant\b/g, "V").replace(/\bTexture\.(\w+)/g, "'$1'");
  if (/\b[qv]\w*\./.test(js)) throw new Error("not known here: " + line);
  const P = (id) => {
    if (!(id in e.props)) throw new Error(`${e.typeId} has no property ${id}`);
    return ways.properties === false ? 0 : Number(e.props[id]);
  };
  const variant = (id) => (ways.variants === false ? 0 : componentNow(e, id)?.value ?? 0);
  return new Function("P", "V", "M", "math", `return (${js});`)(P, variant("minecraft:variant"), variant("minecraft:mark_variant"), math);
}

/**
 * @param {any} e @param {string} name its files' name @param {{ properties?: boolean, variants?: boolean }} [ways] false: that way's cut off
 * @returns {{ act: string, texture: string, hidden: string[] }}
 */
export function screen(e, name, ways = {}) {
  const c = file(`animation_controllers/${name}.animation_controllers.json`).animation_controllers[`controller.animation.zt.${name}`];
  let act = c.initial_state;
  for (let i = 0; i < 6; i++) {
    const next = (c.states[act].transitions ?? []).find((t) => molang(Object.values(t)[0], e, ways));
    if (!next) break;
    act = Object.keys(next)[0];
  }
  const r = file(`render_controllers/${name}.render_controllers.json`).render_controllers[`controller.render.zt.${name}`];
  const texture = r.textures[0].includes("?") ? molang(r.textures[0], e, ways) : r.textures[0].replace("Texture.", "");
  const drawn = {};
  for (const p of r.part_visibility ?? []) for (const [part, line] of Object.entries(p)) drawn[part] = !!molang(line, e, ways);
  return { act, texture, hidden: Object.keys(drawn).filter((p) => !drawn[p]) };
}
/** Whether both ways, and each by itself, show the same thing: that, or what they show instead. */
export function shown(e, name, what) {
  const all = [{}, { variants: false }, { properties: false }].map((ways) => what(screen(e, name, ways)));
  return all.every((a) => a === all[0]) ? all[0] : all.join(" / ");
}
