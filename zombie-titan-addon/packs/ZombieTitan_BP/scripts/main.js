// Titans add-on: wires game events to the titan, minion and item logic, the Players, Glowite
// and the Glowshroom Biome, the Shroom Fortress, Crabulon and Everest, the nukes and their
// fallout, bunkers, the Dungeon Tower and the Dread Tower, and the staffs their masters leave;
// what's new in the Nether: soul lava, the Obsidian Piglin ships, the Lava Serpent and Magmatizm;
// the Osmatron Trials, Osmatron, and the soul he leaves; Asmodeus, his altar, his brood and his soul; and
// Gilded Netherite, with the extractor its gold comes from.
import { system, world } from "@minecraft/server";
import * as Allies from "./allies.js";
import { onKilled as asmodeusKilled } from "./asmodeus.js";
import * as Altar from "./asmodeus_altar.js";
import * as Brood from "./asmodeus_brood.js";
import * as Bot from "./bot.js";
import * as Chat from "./bot_chat.js";
import * as People from "./bot_people.js";
import * as Sense from "./bot_senses.js";
import * as BotSkills from "./bot_skills.js";
import * as BotUI from "./bot_ui.js";
import * as BotWorld from "./bot_world.js";
import * as Crabulon from "./crabulon.js";
import * as DF from "./darkfists.js";
import { starsTick } from "./devilstars.js";
import * as Doors from "./doors_common.js";
import * as Dread from "./dread.js";
import * as Lich from "./dread_lich.js";
import * as Dreaded from "./dreaded_staff.js";
import * as Powers from "./enchant_powers.js";
import * as Table from "./enchant_table.js";
import { bookOf } from "./enchants.js";
import * as Everest from "./everest.js";
import * as Floor from "./doors_floor1.js";
import * as Items from "./doors_items.js";
import * as Library from "./doors_library.js";
import * as Serpent from "./lava_serpent.js";
import * as Totem from "./lava_totem.js";
import * as Lobby from "./doors_lobby.js";
import * as Seek from "./doors_seek.js";
import * as FallGuard from "./fallguard.js";
import * as Fig from "./figure.js";
import * as Fires from "./fires.js";
import * as Fortress from "./fortress.js";
import * as Gilded from "./gilded.js";
import * as Glow from "./glowshroom.js";
import * as Glowite from "./glowite.js";
import * as Gum from "./gumgum.js";
import * as Magma from "./magmatizm.js";
import { minionTick } from "./minions.js";
import * as Necro from "./necromancer.js";
import * as Nether from "./nether_gen.js";
import * as Nukes from "./nukes.js";
import * as Obsidian from "./obsidian.js";
import { onKilled as osmatronKilled } from "./osmatron.js";
import * as Trials from "./osmatron_trials.js";
import * as Pepper from "./pepper.js";
import * as Radiation from "./radiation.js";
import * as Serum from "./serum.js";
import * as Shelter from "./shelter.js";
import * as Shroom from "./shroom.js";
import * as Sling from "./slingshot.js";
import * as Soul from "./soul_lava.js";
import * as SoulMagma from "./soul_magma.js";
import * as SoulMagmatizm from "./soul_magmatizm.js";
import * as SoulOfBlight from "./soul_of_blight.js";
import * as SoulOfFire from "./soul_of_fire.js";
import * as SoulOfMisery from "./soul_of_misery.js";
import * as SoulOfSoulFire from "./soul_of_soul_fire.js";
import * as Staff from "./staff.js";
import * as Stun from "./stun.js";
import * as Titan from "./titan.js";
import * as Tower from "./tower.js";
import * as Golem from "./ultima_golem.js";
import * as Necrotitan from "./necromancer_titan.js";
import * as Folk from "./villagers.js";
import * as FolkUI from "./villager_ui.js";
import "./villager_jobs.js";
import "./villager_builder.js";
import "./villager_guard.js";
import "./villager_golem.js";
import "./villager_miner.js";
import { onAiReply as villagerReply } from "./villager_speech.js";
import { onWeather } from "./villager_village.js";
import { trouble } from "./util.js";

/**
 * @template T
 * @param {(ev: T) => void} fn
 * @returns {(ev: T) => void}
 */
function safe(fn) {
  return (ev) => {
    try {
      fn(ev);
    } catch (err) {
      trouble("an event", err);
    }
  };
}

world.afterEvents.entitySpawn.subscribe(
  safe(({ entity, cause }) => {
    if (Stun.onShot(entity)) return;
    const type = entity.typeId;
    if (Titan.isTitan(type)) Titan.onTitanSpawned(entity, cause);
    else if (type === Bot.TYPE) Bot.onSpawn(entity, cause);
    else if (type === Shroom.ARROW) Shroom.onArrowSpawned(entity);
    else if (type === Radiation.SHOT) Radiation.onShot(entity);
    else if (type === Allies.SHOT) Allies.onShot(entity);
    else if (type === Necro.TYPE) Necro.onSpawn(entity, cause);
    else if (type === Lich.TYPE) Lich.onSpawn(entity, cause);
    else if (Serpent.isSerpent(type)) Serpent.onSpawn(entity, cause);
    else if (Magma.KINDS.has(type)) Magma.onSpawn(entity, cause);
    else if (type === "minecraft:item") Totem.onItem(entity);
    else if (type === "minecraft:villager_v2") Folk.onSpawn(entity);
    else if (type === "minecraft:eye_of_ender_signal") BotWorld.onEyeThrown(entity);
  }),
);

// the Players: deaths (theirs, and what they kill), hurts, the dragon
world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity, damageSource: source }) => {
    const damageSource = Sling.asShot(deadEntity, source);
    const type = deadEntity.typeId;
    if (type === Bot.TYPE) Bot.onDeath(deadEntity, damageSource);
    else if (type === "minecraft:player") People.personDied(/** @type {any} */ (deadEntity));
    if (damageSource.damagingEntity?.typeId === Bot.TYPE) Bot.onKill(damageSource.damagingEntity, deadEntity);
    if (type === "minecraft:ender_dragon") {
      BotWorld.remember("dragon", "minecraft:the_end", { x: 0, y: 64, z: 0 }, { dead: true }, 300);
      Bot.onDragonDied();
    }
    // (what radiation killed may rise again)
    Radiation.onDeath(deadEntity, damageSource);
    Table.onKilled(deadEntity, damageSource);
    osmatronKilled(deadEntity, damageSource.damagingEntity);
    asmodeusKilled(deadEntity, damageSource.damagingEntity);
    Folk.onDie(deadEntity, damageSource);
  }),
);
world.afterEvents.entityHurt.subscribe(
  safe(({ hurtEntity, damage, damageSource: source }) => {
    const damageSource = Sling.asShot(hurtEntity, source);
    Bot.onHurt(hurtEntity, damageSource, damage);
    Radiation.onHurt(hurtEntity, damageSource);
    Golem.onAnyHurt(hurtEntity, damageSource.damagingEntity);
    Powers.onHurt(hurtEntity, damage, damageSource);
    Gilded.onHurt(hurtEntity, damageSource);
    Pepper.onHurt(hurtEntity, damageSource);
    SoulMagmatizm.onAnyHurt(hurtEntity, damageSource);
    Folk.onHurt(hurtEntity, damageSource, damage);
    if (hurtEntity.typeId === Bot.TYPE) Powers.onWearerHurt(hurtEntity, damage, damageSource);
  }),
);
// the Necromancer Titan's orbs, and the obelisks that shield him
world.afterEvents.entityHurt.subscribe(
  safe(({ hurtEntity, damageSource }) => Necrotitan.onHurt(hurtEntity, damageSource.damagingEntity)),
  { entityTypes: [Necrotitan.ORB, Necrotitan.OBELISK] },
);
world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity }) => Necrotitan.onObeliskDied(deadEntity)),
  { entityTypes: [Necrotitan.OBELISK] },
);
// an Obsidian Piglin ship sails on with one less
world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity }) => Nether.onCrewDied(deadEntity)),
  { entityTypes: ["minecraft:piglin", "minecraft:piglin_brute"] },
);
// the Lava Serpent, and the Soul Lava Serpent
world.afterEvents.entityHurt.subscribe(
  safe(({ hurtEntity, damageSource }) => Serpent.onHurt(hurtEntity, damageSource.damagingEntity)),
  { entityTypes: [Serpent.TYPE, Serpent.SOUL] },
);
world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity, damageSource }) => Serpent.onDied(deadEntity, damageSource)),
  { entityTypes: [Serpent.TYPE, Serpent.SOUL] },
);
// Magmatizm, and Soul Magmatizm
world.afterEvents.entityHurt.subscribe(
  safe(({ hurtEntity, damageSource }) => Magma.onHurt(hurtEntity, damageSource.damagingEntity)),
  { entityTypes: [...Magma.KINDS.keys()] },
);
world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity, damageSource }) => Magma.onDied(deadEntity, damageSource)),
  { entityTypes: [...Magma.KINDS.keys()] },
);
// Asmodeus's brood
world.afterEvents.entityHurt.subscribe(
  safe(({ hurtEntity, damageSource }) => Brood.onHurt(hurtEntity, damageSource.damagingEntity)),
  { entityTypes: [Brood.GRELL, Brood.GRIGORI] },
);
world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity }) => Brood.onDied(deadEntity)),
  { entityTypes: [Brood.TRITE, Brood.ASTAROTH, Brood.GRELL, Brood.GRIGORI] },
);
// (the Ultima Iron Golem holds nothing against the dead)
world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity }) => Golem.forgive(deadEntity.id)),
  { entityTypes: ["minecraft:player", Bot.TYPE] },
);
world.afterEvents.dataDrivenEntityTrigger.subscribe(
  safe(({ entity, eventId }) => {
    if (eventId === "zt:shield_block") Bot.onShieldBlock(entity);
  }),
  { entityTypes: [Bot.TYPE] },
);
// the villagers: one of the game's own events has gone off for one of them, somebody taps one, the weather turns
world.afterEvents.dataDrivenEntityTrigger.subscribe(safe(({ entity, eventId }) => Folk.onEvent(entity, eventId)), { entityTypes: ["minecraft:villager_v2"] });
world.beforeEvents.playerInteractWithEntity.subscribe(
  safe((ev) => {
    if (ev.target.typeId === "minecraft:villager_v2" && Folk.onTap(ev.player, ev.target)) ev.cancel = true;
  }),
);
world.afterEvents.weatherChange.subscribe(
  safe(({ dimension, newWeather }) => {
    if (String(dimension) === "minecraft:overworld" || /** @type {any} */ (dimension)?.id === "minecraft:overworld") onWeather(newWeather);
  }),
);
// what Players and villagers hear: blocks broken and placed, doors and chests, explosions
world.afterEvents.playerPlaceBlock.subscribe(
  safe(({ block, dimension, player }) => {
    BotSkills.playerPlaced.add(BotSkills.placedKey(dimension, block.location));
    Shelter.changed(dimension.id, block.location);
    Sense.soundAt(Bot.live(), dimension, block.location, "place");
    Folk.onSound(dimension, block.location, "place", player);
    if (block.typeId === Soul.BLOCK) Soul.placed(player, block);
    else Soul.disturbed(dimension, block.location);
    Trials.onPlaced(block, player);
    Altar.onPlaced(block, player);
    Gilded.onPlaced(block);
    People.sawWork(player, block.typeId, block.location, "place");
  }),
);
world.afterEvents.playerInteractWithBlock.subscribe(
  safe(({ block, beforeItemStack }) => {
    Glowite.onInteract(block);
    if (beforeItemStack?.typeId === "minecraft:water_bucket") Soul.watered(block.dimension, block.location);
    const id = block.typeId;
    if (/door|gate|chest|barrel/.test(id)) Sense.soundAt(Bot.live(), block.dimension, block.location, /chest|barrel/.test(id) ? "chest" : "door");
    if (/door|gate|bell/.test(id)) Folk.onSound(block.dimension, block.location, id === "minecraft:bell" ? "bell" : "door");
  }),
);
world.afterEvents.explosion.subscribe(
  safe((ev) => {
    Radiation.onExplosion(ev.dimension, ev.source);
    const gone = ev.getImpactedBlocks();
    for (const b of gone) Shelter.changed(ev.dimension.id, b.location);
    const at = gone[0]?.location ?? ev.source?.location;
    if (at) {
      Sense.soundAt(Bot.live(), ev.dimension, at, "explosion");
      Folk.onSound(ev.dimension, at, "boom");
      Soul.blasted(ev.dimension, at, () => gone.map((b) => b.location));
    }
  }),
);
// (what blew up is still there to be asked where it stood)
world.beforeEvents.explosion.subscribe(safe((ev) => Radiation.onExplosion(ev.dimension, ev.source)));

world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity, damageSource }) => Titan.onTitanDied(deadEntity, damageSource)),
  { entityTypes: Titan.TITAN_IDS },
);

world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity, damageSource }) => Crabulon.onDied(deadEntity, damageSource)),
  { entityTypes: [Crabulon.BOSS] },
);

world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity, damageSource }) => {
    Tower.onBossDied(deadEntity.id);
    if (deadEntity.typeId === Lich.TYPE) Lich.onDied(deadEntity, damageSource);
    else Necro.onDied(deadEntity, damageSource);
  }),
  { entityTypes: [Necro.TYPE, Lich.TYPE] },
);

world.afterEvents.entityHurt.subscribe(
  safe(({ hurtEntity, damageSource }) => Titan.onTitanHurt(hurtEntity, damageSource.damagingEntity)),
  { entityTypes: Titan.TITAN_IDS },
);

world.afterEvents.entityHurt.subscribe(
  safe(({ hurtEntity, damage, damageSource: source }) => {
    const p = /** @type {import("@minecraft/server").Player} */ (hurtEntity);
    const damageSource = Sling.asShot(p, source);
    if (damageSource.cause === "fall") FallGuard.onFall(p, damage);
    const back = Glowite.onPlayerHurt(p, damage, damageSource);
    Powers.onWearerHurt(p, damage - back, damageSource);
  }),
  { entityTypes: ["minecraft:player"] },
);

world.afterEvents.entityDie.subscribe(
  safe(({ deadEntity }) => {
    const p = /** @type {import("@minecraft/server").Player} */ (deadEntity);
    Gum.onDeath(p);
    Doors.onPlayerDeath(p);
    Shroom.forget(p.id);
    Radiation.onPlayerDeath(p.id);
    Staff.onPlayerDeath(p.id);
    Dreaded.onPlayerDeath(p.id);
    SoulOfFire.onPlayerDeath(p.id);
    SoulOfSoulFire.onPlayerDeath(p.id);
    SoulOfBlight.onPlayerDeath(p.id);
    SoulOfMisery.onPlayerDeath(p.id);
    Sling.onPlayerDeath(p.id);
    Pepper.cool(p.id, true);
    Fires.putOut(p.id);
    Powers.forget(p.id);
  }),
  { entityTypes: ["minecraft:player"] },
);

world.afterEvents.entityHitEntity.subscribe(
  safe(({ damagingEntity, hitEntity }) => {
    if (hitEntity.typeId === "minecraft:player") SoulOfMisery.onStruck(hitEntity, damagingEntity);
    if (Titan.isTitan(hitEntity.typeId) && damagingEntity.typeId === "minecraft:player") {
      Titan.onPlayerHitTitan(/** @type {import("@minecraft/server").Player} */ (damagingEntity), hitEntity);
    } else if (hitEntity.typeId === Golem.FIST) Golem.onFistStruck(hitEntity, damagingEntity);
    else if (hitEntity.typeId === Necrotitan.ORB) Necrotitan.onOrbStruck(hitEntity, damagingEntity);
    else if (Serpent.isSerpent(hitEntity.typeId)) Serpent.onStruck(hitEntity, damagingEntity);
    else if (Magma.isShard(hitEntity.typeId)) Magma.onShardStruck(hitEntity, damagingEntity);
    else if (damagingEntity.typeId === Golem.MINION) Golem.onMinionHit(hitEntity);
  }),
);

/**
 * What it is to some of them to be hit by something that was shot.
 * @param {import("@minecraft/server").Entity} hit @param {import("@minecraft/server").Entity | undefined} by @param {import("@minecraft/server").Vector3} at @param {string} type what it was
 */
function shotAt(hit, by, at, type) {
  const id = hit.typeId;
  if (id === "minecraft:player") SoulOfMisery.onStruck(/** @type {import("@minecraft/server").Player} */ (hit), by);
  else if (id === Golem.FIST) Golem.onFistStruck(hit, by);
  else if (id === Necrotitan.ORB) Necrotitan.onOrbStruck(hit, by);
  else if (Magma.isShard(id)) Magma.onShardStruck(hit, by);
  else if (Titan.isTitan(id) && by?.typeId === "minecraft:player") Titan.onTitanShot(hit, /** @type {import("@minecraft/server").Player} */ (by), at, type);
}
Sling.onStruck(shotAt);

/**
 * @param {import("@minecraft/server").ProjectileHitBlockAfterEvent | import("@minecraft/server").ProjectileHitEntityAfterEvent} ev
 * @param {import("@minecraft/server").Entity} [hit]
 */
function projectileHit(ev, hit) {
  // projectiles that remove themselves on impact may already be gone; their type id still reads
  let type;
  try {
    type = ev.projectile.typeId;
  } catch {
    return;
  }
  if (type === Serum.SERUM) Serum.onSerumHit(ev.dimension, ev.location, hit, ev.source);
  else if (type === Shroom.ARROW) Shroom.onArrowHit(ev.dimension, ev.location);
  else if (type === Radiation.SHOT) Radiation.onShotHit(ev.dimension, ev.location, hit);
  else if (type === Allies.SHOT) Allies.onShotHit(ev.dimension, ev.location, hit, ev.source);
  else if (Sling.isShot(type)) {
    // (it tells whom it's hit by itself, whether the game does or not)
    Sling.onShotHit(ev, hit);
    return;
  } else Titan.onProjectileHit(ev.projectile, ev.dimension, ev.location);
  if (hit) shotAt(hit, ev.source, ev.location, type);
}
world.afterEvents.projectileHitBlock.subscribe(safe((ev) => projectileHit(ev)));
world.afterEvents.projectileHitEntity.subscribe(
  safe((ev) => {
    let hit;
    try {
      hit = ev.getEntityHit()?.entity;
    } catch {
      hit = undefined;
    }
    projectileHit(ev, hit);
  }),
);

// the Doors items open a form or switch something on: one use per tap, though both use events fire
const doorsUsedAt = new Map();
const HOTEL_ITEMS = new Set(["zt:lighter", "zt:flashlight", "zt:crucifix", "zt:skeleton_key", "zt:herb_of_viridis", "zt:room_key",
  "zt:electrical_key", "zt:breaker_switch"]);

/** @param {import("@minecraft/server").ItemUseAfterEvent | import("@minecraft/server").ItemStartUseAfterEvent} ev @param {boolean} begun they go on using it, till they let go */
function itemUsed({ source, itemStack }, begun) {
  const id = itemStack?.typeId;
  if (id === "zt:player_api") {
    const now = system.currentTick;
    if (now - (doorsUsedAt.get(source.id) ?? -99) < 10) return;
    doorsUsedAt.set(source.id, now);
    BotUI.openApi(source);
  } else if (id === FolkUI.ITEM) {
    const now = system.currentTick;
    if (now - (doorsUsedAt.get(source.id) ?? -99) < 10) return;
    doorsUsedAt.set(source.id, now);
    FolkUI.openSettings(source);
  } else if (id === DF.ITEM) DF.onUse(source);
  else if (id === Obsidian.SWORD) Obsidian.onUse(source);
  else if (id === Everest.ITEM) Everest.onUse(source);
  else if (id === Staff.ITEM) Staff.onUse(source);
  else if (id === Dreaded.ITEM) Dreaded.onUse(source);
  else if (id === SoulOfFire.ITEM) SoulOfFire.onUse(source);
  else if (id === SoulOfSoulFire.ITEM) SoulOfSoulFire.onUse(source);
  else if (id === SoulOfBlight.ITEM) SoulOfBlight.onUse(source);
  else if (id === SoulOfMisery.ITEM) SoulOfMisery.onUse(source);
  else if (id === Sling.ITEM) Sling.onUse(source, begun);
  else if (Totem.isTotem(id)) Totem.onUse(source);
  else if (id === "minecraft:bucket") Soul.bucketUsed(source);
  else if (bookOf(id)) Table.onBookUsed(source, /** @type {string} */ (id));
  else if (id === Radiation.DETECTOR) {
    const now = system.currentTick;
    if (now - (doorsUsedAt.get(source.id) ?? -99) < 10) return;
    doorsUsedAt.set(source.id, now);
    Radiation.onUse(source);
  }
  else if (id && Gum.ABILITY_IDS.includes(id)) Gum.onUse(source, id);
  else if (id === Library.ITEM || id === Seek.ITEM || id === Lobby.ITEM || id === Doors.PAPER || id?.startsWith(Doors.BOOK_PREFIX) ||
    HOTEL_ITEMS.has(id)) {
    const now = system.currentTick;
    if (now - (doorsUsedAt.get(source.id) ?? -99) < 10) return;
    doorsUsedAt.set(source.id, now);
    if (id === Library.ITEM) Library.onUse(source);
    else if (id === Seek.ITEM) Seek.onUse(source);
    else if (id === Lobby.ITEM) Lobby.onUse(source);
    else if (HOTEL_ITEMS.has(id)) Floor.onItemUse(source, id);
    else Library.onItemUse(source, id);
  }
}
world.afterEvents.itemUse.subscribe(safe((ev) => itemUsed(ev, false)));
world.afterEvents.itemStartUse.subscribe(safe((ev) => itemUsed(ev, true)));
// a bow drawn and let go, a trident thrown; a slingshot
world.afterEvents.itemReleaseUse.subscribe(
  safe((ev) => {
    Powers.onLetGo(ev);
    Sling.onLetGo(ev.source);
  }),
);
world.afterEvents.itemStopUse.subscribe(safe(({ source }) => Sling.onLetGo(source)));

// eating the Gum Gum Fruit, or Shroom Berries
world.afterEvents.itemCompleteUse.subscribe(
  safe(({ source, itemStack }) => {
    if (itemStack?.typeId === Gum.FRUIT) Gum.onEat(source);
    else if (itemStack?.typeId === Shroom.BERRIES) Shroom.onEat(source);
    else if (itemStack?.typeId === Pepper.ITEM) Pepper.onEat(source);
    else if (itemStack?.typeId === "minecraft:milk_bucket") Pepper.cool(source.id);
  }),
);

// hoes and bone meal on the Glowshroom Biome's blocks; an anvil, for whoever has one of the Nether's enchanted books; a
// Block Extractor, a smithing table for whoever has something to gild, and the treasure chests of bastions
world.beforeEvents.playerInteractWithBlock.subscribe(safe((ev) => Glow.beforeInteract(ev)));
world.beforeEvents.playerInteractWithBlock.subscribe(safe((ev) => Table.atAnvil(ev)));
world.beforeEvents.playerInteractWithBlock.subscribe(safe((ev) => Table.atTable(ev)));
world.beforeEvents.playerInteractWithBlock.subscribe(safe((ev) => Gilded.atExtractor(ev)));
world.beforeEvents.playerInteractWithBlock.subscribe(safe((ev) => Gilded.atSmithing(ev)));
world.beforeEvents.playerInteractWithBlock.subscribe(safe((ev) => Gilded.atChest(ev)));
world.beforeEvents.playerBreakBlock.subscribe(safe((ev) => Gilded.atBreaking(ev)));

// one leaf block in 100,000 drops a Gum Gum Fruit
world.afterEvents.playerBreakBlock.subscribe(
  safe(({ player, block, brokenBlockPermutation, itemStackBeforeBreak }) => {
    if (brokenBlockPermutation.type.id === Glowite.ORE) Glowite.onOreBroken(player, block.location, itemStackBeforeBreak);
    Gum.onBlockBroken(player, brokenBlockPermutation.type.id, block.location);
    const dim = player.dimension;
    BotSkills.playerPlaced.delete(BotSkills.placedKey(dim, block.location));
    Shelter.changed(dim.id, block.location);
    Soul.disturbed(dim, block.location);
    Sense.soundAt(Bot.live(), dim, block.location, "break", player);
    People.sawWork(player, brokenBlockPermutation.type.id, block.location, "break");
    Folk.onBroken(dim, block.location, brokenBlockPermutation.type.id, player);
  }),
);

world.afterEvents.playerSpawn.subscribe(
  safe(({ player, initialSpawn }) => {
    Gum.onSpawn(player);
    Altar.onSpawn(player);
    Doors.onPlayerSpawn(player, initialSpawn);
    Crabulon.restore(player);
    // (once the Players about have loaded in too)
    if (initialSpawn) system.runTimeout(() => safe(() => player.isValid && People.personJoined(player))(undefined), 120);
  }),
);

// the Library's books, its solution paper and door 51's padlock; the Hotel's closets, beds,
// drawers, keys, locked doors, Jeff's shop and door 100's lever, breaker box and switches; the
// nuke and missile silos
world.afterEvents.playerInteractWithEntity.subscribe(
  safe(({ player, target }) => {
    if (!target.typeId.startsWith("zt:")) return;
    if (target.typeId === Bot.TYPE) {
      BotUI.openMenu(player, target);
      return;
    }
    if (Nukes.onInteract(player, target)) return;
    if (Library.onInteract(player, target)) return;
    Floor.onInteract(player, target);
  }),
);

world.afterEvents.playerLeave.subscribe(
  safe(({ playerId }) => {
    DF.forgetPlayer(playerId);
    Obsidian.forgetPlayer(playerId);
    Gum.forgetPlayer(playerId);
    Doors.onPlayerLeave(playerId);
    Items.forget(playerId);
    Fig.forgetPlayer(playerId);
    Shroom.forget(playerId);
    Glow.forgetPlayer(playerId);
    Fortress.forgetPlayer(playerId);
    Everest.forgetPlayer(playerId);
    Nukes.forgetPlayer(playerId);
    Radiation.forgetPlayer(playerId);
    Tower.forgetPlayer(playerId);
    Staff.forgetPlayer(playerId);
    Dreaded.forgetPlayer(playerId);
    Fires.putOut(playerId);
    Powers.forget(playerId);
    Table.forget(playerId);
    SoulMagma.forget(playerId);
    Gilded.forget(playerId);
    Soul.forgetPlayer(playerId);
    SoulOfFire.forgetPlayer(playerId);
    SoulOfSoulFire.forgetPlayer(playerId);
    SoulOfBlight.forgetPlayer(playerId);
    SoulOfMisery.forgetPlayer(playerId);
    Sling.forget(playerId);
    Pepper.cool(playerId, true);
    Trials.forget(playerId);
    Altar.forget(playerId);
    Totem.forgetPlayer(playerId);
    doorsUsedAt.delete(playerId);
  }),
);

// /scriptevent zt:natural_spawns off|on   - turn natural titan spawns off or on
// /scriptevent zt:nuke list|clear          - where the nukes went off; forget them (and their fallout)
// /scriptevent zt:villagers smart|vanilla  - the villagers think for themselves, or go the game's own way
// (zt:ai_reply and zt:ai_pong come from the Player AI Bridge pack)
system.afterEvents.scriptEventReceive.subscribe(
  safe(({ id, message, sourceEntity }) => {
    if (id === "zt:ai_reply") return villagerReply(message) ? undefined : Chat.onAiReply(message);
    if (id === "zt:ai_pong") {
      Chat.bridge.seen = system.currentTick;
      return;
    }
    if (id === "zt:nuke") {
      Nukes.command(message, sourceEntity?.typeId === "minecraft:player" ? /** @type {import("@minecraft/server").Player} */ (sourceEntity) : undefined);
      return;
    }
    if (id === "zt:villagers") {
      FolkUI.command(message, sourceEntity?.typeId === "minecraft:player" ? /** @type {import("@minecraft/server").Player} */ (sourceEntity) : undefined);
      return;
    }
    if (id !== "zt:natural_spawns") return;
    const on = !/^(off|false|0|no)$/i.test(message.trim());
    Titan.setNaturalSpawns(on);
    const text = on ? "§aNatural titan spawns: ON" : "§cNatural titan spawns: OFF";
    if (sourceEntity && sourceEntity.typeId === "minecraft:player") {
      /** @type {import("@minecraft/server").Player} */ (sourceEntity).sendMessage(text);
    }
    else world.sendMessage(text);
  }),
  { namespaces: ["zt"] },
);

let playersReady = false;
/** @param {number} tick */
function titans(tick) {
  if (tick % 20 === 0) Titan.scanForTitans();
  Titan.titanTick(tick);
  if (tick % 600 === 300) Titan.naturalSpawnTick();
}
/** Whatever has something to do every tick, in the order it's done. @type {Array<[string, (tick: number) => void]>} */
const EACH_TICK = [
  ["Players", Bot.playersTick], ["titans", titans], ["minions", minionTick], ["Dark Fists", DF.darkFistsTick], ["Obsidian", Obsidian.obsidianTick],
  ["Gum-Gum", Gum.gumTick], ["Doors", Doors.doorsTick], ["Lobby", Lobby.lobbyTick], ["Figure", Fig.figureTick], ["Seek", Seek.seekFreeTick],
  ["Glowite", Glowite.furnaceTick], ["Glowshroom", Glow.glowshroomTick], ["Shroom Fortress", Fortress.fortressTick], ["Crabulon", Crabulon.crabulonTick],
  ["Everest", Everest.everestTick], ["Shroom", Shroom.shroomTick], ["nukes", Nukes.nukesTick], ["radiation", Radiation.radiationTick],
  ["towers", Tower.towerTick], ["Necromancer", Necro.necromancerTick], ["Dread Lich", Lich.lichTick], ["Necromancer's Staff", Staff.staffTick],
  ["Dreaded Staff", Dreaded.dreadedTick], ["Dread Tower", Dread.dreadTick], ["fires", Fires.firesTick], ["enchants", Powers.powersTick], ["enchanting table", Table.tableTick], ["Gilded Netherite", Gilded.gildedTick],
  ["soul lava", Soul.soulTick], ["soul magma", SoulMagma.soulMagmaTick], ["Nether", Nether.netherTick],
  ["Lava Serpents", Serpent.serpentTick], ["Lava Totem", Totem.totemTick], ["Magmatizm", Magma.magmatizmTick], ["Soul of Fire", SoulOfFire.soulOfFireTick],
  ["Soul of Soul Fire", SoulOfSoulFire.soulOfSoulFireTick],
  ["Osmatron Trials", Trials.osmatronTrialsTick], ["Soul of Blight", SoulOfBlight.soulOfBlightTick],
  ["Asmodeus's altar", Altar.asmodeusAltarTick], ["Asmodeus's brood", Brood.broodTick], ["Devilstars", starsTick], ["Soul of Misery", SoulOfMisery.soulOfMiseryTick], ["the Slingshot", Sling.slingshotTick], ["Ghost Peppers", Pepper.pepperTick],
  ["villagers", Folk.tick],
];
system.runInterval(() => {
  const tick = system.currentTick;
  if (!playersReady) {
    playersReady = true;
    try {
      Bot.loadRespawns();
      BotWorld.loadPlaced(BotSkills.playerPlaced);
    } catch (err) {
      trouble("Players", err);
    }
  }
  // (each by itself: what goes wrong in one doesn't keep the others from their turn)
  for (const [name, run] of EACH_TICK) {
    try {
      run(tick);
    } catch (err) {
      trouble(name, err);
    }
  }
}, 1);
