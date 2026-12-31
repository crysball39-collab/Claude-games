// What a player's screen makes of one of the pack's mobs, going by the pack's own files: the state its animation
// controller comes to, its texture, and which of its parts are drawn. What a mob's doing reaches the screen by two ways
// (a property of its own; and its variant, mark variant and skin id, which its events set), and either can be cut off here. The
// screen's variables (v.act...) are worked out before anything else, and stay from one look to the next, as in the game.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { componentNow, system } from "@minecraft/server";

const root = process.env.ZT_ROOT ?? "../..";
const files = new Map();
const file = (rel) => {
  if (!files.has(rel)) files.set(rel, JSON.parse(readFileSync(join(root, "packs/ZombieTitan_RP", rel), "utf8")));
  return files.get(rel);
};
const math = {
  floor: Math.floor, max: Math.max, min: Math.min, mod: (a, b) => a % b, abs: Math.abs, lerp: (a, b, k) => a + (b - a) * k,
  pow: Math.pow, sin: (a) => Math.sin((a * Math.PI) / 180), cos: (a) => Math.cos((a * Math.PI) / 180),
  min_angle: (a) => ((((a + 180) % 360) + 360) % 360) - 180,
};
/** How long a screen takes from one frame to the next (seconds). */
const FRAME = 0.02;
/** A line that the game makes nothing of. */
class Spoiled extends Error {}

/**
 * What becomes of the ways: properties: "none": the game knows nothing of them, and says 0 for each; "zero": and says 0 for the whole
 * line with one in it; "skip": and leaves such a line out. variants: "none": they don't come through
 * @typedef {{ properties?: "none" | "zero" | "skip", variants?: "none" }} Ways
 */
/** Works out a line of Molang about a mob. @param {any} line @param {any} e @param {Ways} ways @param {Record<string, any>} v its variables */
function molang(line, e, ways, v) {
  if (typeof line === "boolean" || typeof line === "number") return line;
  const js = line.replace(/\bq(?:uery)?\.property\('([^']+)'\)/g, "P('$1')").replace(/\bq(?:uery)?\.mark_variant\b/g, "M()").replace(/\bq(?:uery)?\.variant\b/g, "V()").replace(/\bq(?:uery)?\.skin_id\b/g, "K()").replace(/\bq(?:uery)?\.life_time\b/g, "L()")
    .replace(/\bq(?:uery)?\.delta_time\b/g, String(FRAME)).replace(/\bv(?:ariable)?\.(\w+)/g, "S('$1')").replace(/\bTexture\.(\w+)/g, "'$1'");
  if (/\b[qv]\w*\./.test(js)) throw new Error("not known here: " + line);
  const P = (id) => {
    if (!(id in e.props)) throw new Error(`${e.typeId} has no property ${id}`);
    if (!ways.properties) return Number(e.props[id]);
    if (ways.properties !== "none") throw new Spoiled();
    return 0;
  };
  const S = (name) => {
    if (!(name in v)) throw new Error(`${e.typeId}: v.${name} isn't set before it's asked for`);
    return v[name];
  };
  const variant = (id) => () => (ways.variants === "none" ? 0 : componentNow(e, id)?.value ?? 0);
  const life = () => (system.currentTick - (e.spawnTick ?? 0)) / 20;
  return new Function("P", "V", "M", "K", "L", "S", "math", `return (${js});`)(
    P, variant("minecraft:variant"), variant("minecraft:mark_variant"), variant("minecraft:skin_id"), life, S, math);
}
/** The same, for what's asked and not set: nothing, if the line's spoiled. */
function asked(line, e, ways, v) {
  try {
    return molang(line, e, ways, v);
  } catch (err) {
    if (err instanceof Spoiled) return 0;
    throw err;
  }
}

/** The variables on each screen. @type {WeakMap<any, Record<string, Record<string, any>>>} */
const screens = new WeakMap();
/** A frame's lines, before anything's moved. @param {any} e @param {Ways} ways */
function variables(e, ways) {
  const scripts = file(`entity/${e.typeId.replace("zt:", "")}.entity.json`)["minecraft:client_entity"].description.scripts ?? {};
  const all = screens.get(e) ?? {};
  screens.set(e, all);
  const key = JSON.stringify(ways);
  const first = !all[key];
  const v = (all[key] ??= {});
  for (const line of [...(first ? scripts.initialize ?? [] : []), ...(scripts.pre_animation ?? [])]) {
    const m = /^v(?:ariable)?\.(\w+) = (.+);$/.exec(line);
    if (!m) throw new Error("not known here: " + line);
    try {
      v[m[1]] = molang(m[2], e, ways, v);
    } catch (err) {
      if (!(err instanceof Spoiled)) throw err;
      if (ways.properties === "zero") v[m[1]] = 0;
    }
  }
  return v;
}

/**
 * @param {any} e @param {string} name its files' name @param {Ways} [ways] @param {string} [skin] whose render controller it has, if not one of its own
 * @returns {{ act: string, texture: string, hidden: string[] }}
 */
export function screen(e, name, ways = {}, skin = name) {
  const v = variables(e, ways);
  const c = file(`animation_controllers/${name}.animation_controllers.json`).animation_controllers[`controller.animation.zt.${name}`];
  let act = c.initial_state;
  for (let i = 0; i < 6; i++) {
    const next = (c.states[act].transitions ?? []).find((t) => asked(Object.values(t)[0], e, ways, v));
    if (!next) break;
    act = Object.keys(next)[0];
  }
  const r = file(`render_controllers/${skin}.render_controllers.json`).render_controllers[`controller.render.zt.${skin}`];
  const one = /^(Array\.\w+)\[(.+)\]$/.exec(r.textures[0]);
  const texture = one ? r.arrays.textures[one[1]][Math.floor(Number(asked(one[2], e, ways, v)))].replace("Texture.", "")
    : r.textures[0].includes("?") ? asked(r.textures[0], e, ways, v) : r.textures[0].replace("Texture.", "");
  const drawn = {};
  for (const p of r.part_visibility ?? []) for (const [part, line] of Object.entries(p)) drawn[part] = !!asked(line, e, ways, v);
  return { act, texture, hidden: Object.keys(drawn).filter((p) => !drawn[p]) };
}
/** Whether both ways, and each by itself (whatever the game does about a property it doesn't know), show the same thing: that, or what they show instead. */
export function shown(e, name, what, skin = name) {
  /** @type {Ways[]} */
  const cases = [{}, { variants: "none" }, { properties: "none" }, { properties: "zero" }, { properties: "skip" }];
  const all = cases.map((ways) => what(screen(e, name, ways, skin)));
  return all.every((a) => a === all[0]) ? all[0] : all.join(" / ");
}
