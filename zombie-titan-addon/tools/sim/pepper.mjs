// Ghost Peppers (pepper.js): the plant and where it grows, what it leaves, and the 30 seconds in which everybody that whoever's
// eaten one strikes catches fire.
//   node tools/sim/run.mjs pepper          ZT_TRACE=1
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ItemStack, Player, log, runTicks, sim, system, world } from "@minecraft/server";

const warnings = [];
console.warn = (...a) => {
  warnings.push(a.join(" "));
  if (process.env.ZT_TRACE) process.stderr.write("WARN " + a.join(" ") + "\n");
};
sim.oneHand = true;
sim.terrain = (_, x, y, z) => (y < 64 ? "minecraft:stone" : "minecraft:air");
await import("./scripts/main.js");
const Pepper = await import("./scripts/pepper.js");
const U = await import("./scripts/util.js");
const over = world.getDimension("overworld");
const root = process.env.ZT_ROOT ?? "../..";
const pack = (rel) => JSON.parse(readFileSync(join(root, "packs", rel), "utf8"));
let failures = 0;
function check(cond, msg) {
  if (cond) console.log("  ok   " + msg);
  else {
    failures++;
    console.log("  FAIL " + msg);
  }
}
const trace = (...a) => process.env.ZT_TRACE && console.log("    ..", ...a);
system.afterEvents.scriptEventReceive.fire({ id: "zt:natural_spawns", message: "off", sourceEntity: undefined });
runTicks(1);
const NOW = () => system.currentTick;
const plain = (t) => t.replace(/§./g, "").replace(/\s+/g, " ");
const said = () => plain(log.messages.join(" "));

console.log("== the plant");
const block = pack("ZombieTitan_BP/blocks/ghost_pepper_plant.json")["minecraft:block"].components;
{
  const on = block["minecraft:placement_filter"].conditions[0];
  check(on.allowed_faces.join() === "up" && on.block_filter.join() === "minecraft:soul_sand,minecraft:soul_soil", "it stands on soul sand, and on soul soil if somebody puts it there");
  check(block["minecraft:collision_box"] === false && block["minecraft:destructible_by_mining"].seconds_to_destroy === 0, "one walks through it, and it's broken at a touch");
  const table = pack("ZombieTitan_BP/" + block["minecraft:loot"]);
  const e = table.pools[0].entries[0];
  const many = e.functions?.find((f) => /set_count/.test(f.function))?.count;
  check(table.pools.length === 1 && table.pools[0].rolls === 1 && e.name === Pepper.ITEM && many.min === 1 && many.max === 2, "broken, it leaves one or two Ghost Peppers");
  const model = pack("ZombieTitan_RP/models/blocks/ghost_pepper_plant.geo.json")["minecraft:geometry"][0];
  check(model.bones.find((b) => b.name === "peppers").cubes.length > 9, "there are peppers on it");
  const names = readFileSync(join(root, "packs/ZombieTitan_RP/texts/en_US.lang"), "utf8");
  check(names.includes("tile.zt:ghost_pepper_plant.name=Ghost Pepper Plant") && names.includes("item.zt:ghost_pepper.name=Ghost Pepper"), "it and they have their names");
  const terrain = pack("ZombieTitan_RP/textures/terrain_texture.json").texture_data;
  check(Object.values(block["minecraft:material_instances"]).every((m) => existsSync(join(root, "packs/ZombieTitan_RP", terrain[m.texture].textures + ".png"))), "and their pictures");
}

console.log("== where it grows");
{
  const rule = pack("ZombieTitan_BP/feature_rules/nether_valley_ghost_peppers.json")["minecraft:feature_rules"];
  const patch = pack("ZombieTitan_BP/features/ghost_pepper_patch_feature.json")["minecraft:scatter_feature"];
  const one = pack("ZombieTitan_BP/features/ghost_pepper_plant_feature.json")["minecraft:single_block_feature"];
  check(rule.conditions["minecraft:biome_filter"].length === 1 && rule.conditions["minecraft:biome_filter"][0].value === "soulsand_valley", "only in Soul Sand Valleys");
  check(rule.description.places_feature === patch.description.identifier && patch.places_feature === one.description.identifier && one.places_block === Pepper.PLANT, "a patch, and in it plants");
  check(one.may_attach_to.bottom.join() === "minecraft:soul_sand" && one.may_replace.join() === "minecraft:air", "each on soul sand, in the air over it");
  // the game's own way of doing it, in a valley made up for it: hills of soul sand and soul soil, a shelf over some of it, lava below 32
  const wave = (x, z, s) => Math.sin(x / s) * Math.cos(z / (s * 1.3));
  const floor = (x, z) => Math.floor(44 + 11 * wave(x, z, 19) + 4 * wave(z + 40, x, 7));
  const shelf = (x, z) => (wave(x + 90, z, 31) > 0.35 ? Math.floor(74 + 5 * wave(x, z, 12)) : undefined);
  const soil = (x, z) => wave(x - 20, z + 9, 11) > 0.1;
  const spot = (d, lo = d.extent?.[0], hi = d.extent?.[1]) => U.randInt(lo, hi);
  const N = 24;
  const per = [];
  let wrong = 0;
  for (let cx = 0; cx < N; cx++) {
    for (let cz = 0; cz < N; cz++) {
      const there = new Set();
      const d = rule.distribution;
      for (let i = 0; i < d.iterations; i++) {
        const at = { x: cx * 16 + spot(d.x), y: spot(d.y), z: cz * 16 + spot(d.z) };
        for (let k = 0; k < patch.iterations; k++) {
          const q = { x: at.x + spot(patch.x), y: at.y + spot(patch.y), z: at.z + spot(patch.z) };
          if (soil(q.x, q.z)) continue;
          if (q.y !== floor(q.x, q.z) + 1 && q.y !== (shelf(q.x, q.z) ?? -99) + 1) continue;
          // (up to there it's lava, and that isn't air)
          if (q.y < 32) wrong++;
          else there.add([q.x, q.y, q.z].join());
        }
      }
      per.push(there.size);
    }
  }
  const some = per.filter((n) => n > 0);
  const each = some.reduce((a, b) => a + b, 0) / some.length;
  trace("plants in a chunk", per.slice(0, 60).join(" "));
  check(some.length / per.length > 0.15 && some.length / per.length < 0.5, `${Math.round((100 * some.length) / per.length)}% of a valley's chunks have some`);
  check(each > 1.8 && each < 7, `${each.toFixed(1)} together, on the average, and never more than ${Math.max(...per)}`);
  trace("spots in the lava that come to nothing", wrong);
}

console.log("== the pepper");
const food = pack("ZombieTitan_BP/items/ghost_pepper.json")["minecraft:item"].components;
check(food["minecraft:food"].nutrition === 2 && food["minecraft:food"].can_always_eat === true, "it gives back one hunger (a drumstick), and can be eaten by whoever's full");
const joins = (at) => {
  const who = new Player(over, { ...at });
  over.entities.push(who);
  return who;
};
const p = joins({ x: 0.5, y: 64, z: 0.5 });
const eat = (who, id = Pepper.ITEM) => world.afterEvents.itemCompleteUse.fire({ source: who, itemStack: new ItemStack(id, 1), useDuration: 0 });
const mob = (type, at = { x: 0.5, y: 64, z: 2 }) => over.spawnEntity(type, at);
/** One strikes the other: does it burn? */
function strike(by, e, cause = "entityAttack") {
  e.onFire = 0;
  e.applyDamage(1, { cause, damagingEntity: by });
  const burns = (e.onFire ?? 0) > 0;
  runTicks(11);
  return burns;
}
{
  const z = mob("minecraft:zombie");
  z.getComponent("minecraft:health").setCurrentValue(20);
  check(!strike(p, z), "before it, a blow sets nobody on fire");
  log.messages.length = 0;
  log.particles.length = 0;
  const t0 = NOW();
  eat(p);
  check(Pepper.spicy(p) === 600, `they eat one, and they're Spicy for ${Pepper.spicy(p) / 20} seconds`);
  check(/Spicy! Whoever you hit catches fire \(30 seconds\)/.test(said()) && log.particles.includes("zt:spicy_bite"), `it says so: ${said()}`);
  log.particles.length = 0;
  check(strike(p, z) && log.particles.includes("zt:spicy_hit"), "now whoever they strike catches fire");
  z.onFire = 0;
  z.getComponent("minecraft:health").setCurrentValue(20);
  check(!strike(p, z, "projectile"), "not whoever they shoot: it's like Fire Aspect");
  const q = joins({ x: 3.5, y: 64, z: 0.5 });
  check(!strike(q, z), "nor whoever somebody else strikes");
  check(strike(p, q), "another player burns as well (where they can be hurt at all)");
  check(!strike(p, p), "they can't set themselves on fire");
  const blaze = mob("minecraft:blaze", { x: 2.5, y: 64, z: 2 });
  check(!strike(p, blaze), "nor a blaze");
  log.messages.length = 0;
  runTicks(60);
  check(/Spicy \d+ s/.test(said()), `the seconds are counted down (${said()})`);
  // (but not over something else that's just been said)
  log.messages.length = 0;
  for (let i = 0; i < 5; i++) {
    U.actionbar(p, "something else");
    runTicks(20);
  }
  check(!/Spicy/.test(said()), "and don't talk over anything else that's told there");
  check(log.particles.filter((id) => id === "zt:spicy_breath").length > 8, "and there's fire on their breath");
  while (NOW() - t0 < 585) runTicks(1);
  check(Pepper.spicy(p) > 0 && strike(p, z), "it lasts to the end");
  log.messages.length = 0;
  runTicks(5);
  check(NOW() - t0 >= 600 && !Pepper.spicy(p) && /cooled down/.test(said()), "and then it's over");
  check(!strike(p, z), "and nobody catches fire any more");
  // once more, and from the start
  eat(p);
  runTicks(300);
  eat(p);
  check(Pepper.spicy(p) === 600, "another one starts the 30 seconds over");
  eat(p, "minecraft:milk_bucket");
  check(!Pepper.spicy(p) && !strike(p, z), "milk puts it out");
  eat(p);
  world.afterEvents.entityDie.fire({ deadEntity: p, damageSource: { cause: "fall" } });
  check(!Pepper.spicy(p), "so does dying");
  eat(q);
  world.afterEvents.playerLeave.fire({ playerId: q.id, playerName: q.name });
  check(!Pepper.spicy(q), "and leaving");
  // one of the AI Players
  const bot = over.spawnEntity("zt:player", { x: 6.5, y: 64, z: 0.5 });
  Pepper.onEat(bot);
  const other = mob("minecraft:zombie", { x: 6.5, y: 64, z: 2 });
  other.getComponent("minecraft:health").setCurrentValue(20);
  check(Pepper.spicy(bot) > 0 && strike(bot, other), "an AI Player's blows do it too");
  p.onFire = 0;
  check(!strike(bot, p), "but never to a player");
}
check(!warnings.length, `nothing went wrong in the scripts (${[...new Set(warnings)].slice(0, 3).join(" | ")})`);
console.log(failures ? `${failures} FAILED` : "all well");
process.exit(failures ? 1 : 0);
