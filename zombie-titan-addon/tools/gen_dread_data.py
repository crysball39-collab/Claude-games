"""Writes the data of the Dread Tower's blocks and of what lives in it (gen_dread.py builds the
tower itself, gen_dread_art.py draws, gen_dread_anims.py animates; tower.js and dread_lich.js run it):

  what it's built of   Dread Bricks, cracked and rotten; the Dread Light that runs in its walls,
                       lanterns and braziers of green fire, green glass, cloth and carpet
  zt:dread_rune        in the middle of each of its ten floors: which one it is, and whether its
                       fight is still to come, going on or won. Nothing breaks it until it's won
  zt:dread_gate        the iron before each stair: gone once its floor is won
  zt:dread_zombie, zt:dread_skeleton, zt:dread_knight
                       the undead of the tower in real armor, nine tiers of it: from a chain helmet
                       to netherite, enchanted. A knight is half as big again, and hits as hard
  zt:dread_lich        the boss at the top: 500 health, no legs, and two phases

    python3 tools/gen_dread_data.py      (after gen_tower_data.py: it borrows from it)
"""
import copy
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import EFFECT_IMMUNITY, billboard, particle, with_instance  # noqa: E402
from gen_fallout_data import BOW_ATTACK, drop, rare_drop, register, several, walker  # noqa: E402
from gen_glowite_data import PICK, block, box, bs, client_mob, cube, fade, full, geo, loot, mat, state  # noqa: E402
from gen_nuke_data import (ENTITY_FORMAT, bool_prop, drifting, dump, event, int_prop, is_family,  # noqa: E402
                           load)
from gen_tower_data import SLOTS, one, souls  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")

RUNE, GATE = "zt:dread_rune", "zt:dread_gate"
FLOORS, PHASES = 10, 3
HP = 500


# =============================================================================
# The blocks
# =============================================================================
def own(ident):
    """It drops itself."""
    return [{"rolls": 1, "entries": [{"type": "item", "name": ident, "weight": 1}]}]


def mined(ident, seconds, resistance=6, pick=True):
    c = {"minecraft:destructible_by_mining": {"seconds_to_destroy": seconds},
         "minecraft:destructible_by_explosion": {"explosion_resistance": resistance},
         "minecraft:loot": loot(ident.split(":")[1], own(ident))}
    if pick:
        c["minecraft:tags"] = [PICK]
    return c


def turned(c, degrees):
    c["rotation"], c["pivot"] = [0, degrees, 0], [0, 0, 0]
    return c


def models():
    """The lantern and the brazier. (Both look the same from every side: the tower can be turned any way.)"""
    pane, iron = ((8, 0), (8, 8)), ((0, 0), (8, 8))
    around = ("north", "south", "east", "west")
    lamp = [cube((-2.5, 1, -2.5), (5, 7, 5), around, {f: pane for f in around})]
    lamp += [cube((x, 1, z), (1, 7, 1), around, {f: ((0, 0), (1, 7)) for f in around}) for x in (-3, 2) for z in (-3, 2)]
    every = around + ("up", "down")
    for origin, size in (((-3.5, 0, -3.5), (7, 1, 7)), ((-3.5, 8, -3.5), (7, 1, 7)), ((-1.5, 9, -1.5), (3, 1.5, 3))):
        lamp.append(cube(origin, size, every, {f: ((0, 0), (8, 8 if f in ("up", "down") else 1)) for f in every}))
    link = {f: ((0, 8), (3, 5.5)) for f in around}
    lamp += [turned(cube((-1.5, 10.5, 0), (3, 5.5, 0), ("north", "south"), link), a) for a in (45, -45)]

    rim = {f: ((0, 0), (14, 4)) for f in around}
    bowl = [cube((x, 0, z), (2, 5, 2), every, {f: ((2, 3), (2, 5)) for f in every}) for x in (-6, 4) for z in (-6, 4)]
    bowl.append(cube((-6, 4, -6), (12, 2, 12), every, {f: ((1, 2), (12, 2)) if f in around else ((1, 2), (12, 12)) for f in every}))
    for origin, size in (((-7, 6, -7), (14, 4, 2)), ((-7, 6, 5), (14, 4, 2)), ((-7, 6, -5), (2, 4, 10)), ((5, 6, -5), (2, 4, 10))):
        bowl.append(cube(origin, size, every, {**rim, "up": ((0, 0), (14, 1)), "down": ((0, 2), (14, 2))}))
    bowl.append(cube((-5, 6, -5), (10, 2.6, 10), ("up",), {"up": ((8, 8), (8, 8))}))
    whole = {f: ((0, 0), (16, 16)) for f in around}
    fire = [with_instance(turned(cube((-6.5, 8, 0), (13, 14, 0), ("north", "south"), whole), a), "fire") for a in (45, -45)]
    dump(RP, "models/blocks/dread.geo.json", {"format_version": "1.21.0", "minecraft:geometry": [
        geo("geometry.zt.dread_lantern", [("lamp", lamp)]),
        geo("geometry.zt.dread_brazier", [("bowl", bowl), ("fire", fire)]),
        geo("geometry.zt.dread_carpet", [("carpet", [cube((-8, 0, -8), (16, 1, 16), every)])])]})


def blocks():
    models()
    glow = {"face_dimming": False, "ambient_occlusion": 0}
    for name, seconds, color in (("dread_bricks", 2.4, "#23292a"), ("cracked_dread_bricks", 2.0, "#23292a"), ("rotten_dread_bricks", 1.6, "#2f3a26")):
        block("zt:" + name, {**full("zt_" + name), **mined("zt:" + name, seconds, 9), "minecraft:map_color": color}, category="construction")
    block("zt:dread_light", {
        "minecraft:geometry": "minecraft:geometry.full_block", "minecraft:material_instances": {"*": mat("zt_dread_light", "opaque", **glow)},
        "minecraft:light_emission": 15, "minecraft:map_color": "#34d862", **mined("zt:dread_light", 0.8, 1.5)}, category="construction")
    lantern = box((-3.5, 0, -3.5), (7, 16, 7))
    block("zt:dread_lantern", {
        "minecraft:geometry": "geometry.zt.dread_lantern", "minecraft:material_instances": {"*": mat("zt_dread_lantern", "alpha_test", **glow)},
        "minecraft:collision_box": lantern, "minecraft:selection_box": lantern, "minecraft:light_emission": 15, "minecraft:light_dampening": 0,
        "minecraft:map_color": "#34d862", **mined("zt:dread_lantern", 1.2, 3.5)}, category="construction")
    bowl = box((-7, 0, -7), (14, 10, 14))
    block("zt:dread_brazier", {
        "minecraft:geometry": "geometry.zt.dread_brazier",
        "minecraft:material_instances": {"*": mat("zt_dread_brazier"), "fire": mat("zt_dread_fire", "alpha_test", **glow)},
        "minecraft:collision_box": bowl, "minecraft:selection_box": bowl, "minecraft:light_emission": 15, "minecraft:light_dampening": 0,
        "minecraft:map_color": "#34d862", **mined("zt:dread_brazier", 1.6, 3.5)}, category="construction")
    block("zt:dread_glass", {
        **full("zt_dread_glass", "blend"), "minecraft:light_dampening": 0, "minecraft:map_color": "#1f8f4a",
        **mined("zt:dread_glass", 0.4, 0.4, False)}, category="construction")
    block("zt:dread_cloth", {**full("zt_dread_cloth"), "minecraft:map_color": "#12552f", **mined("zt:dread_cloth", 0.8, 0.8, False)}, category="construction")
    mat_box = box((-8, 0, -8), (16, 1, 16))
    block("zt:dread_carpet", {
        "minecraft:geometry": "geometry.zt.dread_carpet", "minecraft:material_instances": {"*": mat("zt_dread_cloth")},
        "minecraft:collision_box": mat_box, "minecraft:selection_box": mat_box, "minecraft:light_dampening": 0, "minecraft:map_color": "#12552f",
        **mined("zt:dread_carpet", 0.1, 0.1, False)}, category="construction")

    unbreakable = {"minecraft:destructible_by_mining": False, "minecraft:destructible_by_explosion": False}
    floor, phase = bs("zt:floor"), bs("zt:phase")

    def skin(top):
        return {"*": mat("zt_dread_rune_side"), "up": mat(top)}
    perms = [{"condition": "%s == %d && %s == %d" % (floor, f, phase, ph),
              "components": {"minecraft:material_instances": skin("zt_dread_rune_%d_%d" % (f, ph)), "minecraft:light_emission": (9, 12, 5)[ph]}}
             for f in range(FLOORS) for ph in range(PHASES)]
    # (won, it's a stone like any other: a pickaxe takes it out, and it's worth nothing)
    perms.append({"condition": "%s == 2" % phase, "components": {
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 8}, "minecraft:destructible_by_explosion": {"explosion_resistance": 6}}})
    block(RUNE, {
        "minecraft:geometry": "minecraft:geometry.full_block", "minecraft:material_instances": skin("zt_dread_rune_0_0"), **unbreakable,
        "minecraft:light_emission": 9, "minecraft:map_color": "#26c458", "minecraft:tags": [PICK], "minecraft:loot": loot("dread_rune", []),
    }, states={"zt:floor": state(FLOORS), "zt:phase": state(PHASES)}, permutations=perms, category="none")
    # (the bars are the Dungeon Tower's, rusted through)
    block(GATE, {
        "minecraft:geometry": "geometry.zt.dungeon_gate", "minecraft:material_instances": {"*": mat("zt_dread_gate")},
        "minecraft:collision_box": True, "minecraft:selection_box": True, **unbreakable, "minecraft:light_emission": 5, "minecraft:light_dampening": 0,
        "minecraft:map_color": "#3a2a20", "minecraft:loot": loot("dread_gate", []),
    }, category="none")


# =============================================================================
# The undead: nine tiers, one to a floor (the last but one is for the Lich to call up, and so on)
# =============================================================================
CHAIN, IRON, DIAMOND, NETHERITE, LEATHER = "chainmail", "iron", "diamond", "netherite", "leather"
PIECES = ("helmet", "chestplate", "leggings", "boots")
# what each tier wears: a material and the chance of it, piece by piece; and the Protection on it.
# (On average, chances and all, every tier is better protected than the one before: tools/sim/dread.mjs)
WORN = (
    ((CHAIN, 1), (CHAIN, 1), (LEATHER, 0.4), (LEATHER, 0.4), 0),
    ((CHAIN, 1), (CHAIN, 1), (CHAIN, 0.6), (CHAIN, 0.6), 0),
    ((IRON, 1), (IRON, 1), (CHAIN, 0.8), (CHAIN, 0.8), 0),
    ((IRON, 1), (IRON, 1), (IRON, 0.9), (IRON, 0.9), 0),
    ((IRON, 1), (IRON, 1), (IRON, 1), (IRON, 1), 1),
    ((DIAMOND, 1), (DIAMOND, 1), (IRON, 1), (IRON, 1), 0),
    ((DIAMOND, 1), (DIAMOND, 1), (DIAMOND, 0.85), (DIAMOND, 0.85), 0),
    ((DIAMOND, 1), (DIAMOND, 1), (DIAMOND, 0.85), (DIAMOND, 0.85), 1),
    ((NETHERITE, 1), (NETHERITE, 1), (NETHERITE, 1), (NETHERITE, 1), 1),
)
TIERS = len(WORN)
# a knight's plate is its own; what it's worth is a set of armor under it that nobody sees: a material piece by piece, and the Protection
KNIGHT = ((IRON, IRON), (IRON, IRON), (IRON, IRON, IRON), (IRON, IRON, IRON), (IRON,) * 4, (DIAMOND, DIAMOND, IRON, IRON),
          (DIAMOND, DIAMOND, DIAMOND, IRON), (DIAMOND,) * 4, (DIAMOND,) * 4)
KNIGHT_PROTECTION = (0, 0, 0, 0, 0, 0, 0, 0, 1)
# what a zombie carries, and how good a skeleton's bow is: (item, weight, {enchantment: level})
BLADES = (
    [("stone_sword", 1, {}), ("iron_sword", 2, {})],
    [("iron_sword", 3, {}), ("iron_axe", 1, {})],
    [("iron_sword", 2, {"sharpness": 1}), ("iron_axe", 1, {})],
    [("iron_sword", 2, {"sharpness": 2}), ("iron_axe", 1, {"sharpness": 1})],
    [("diamond_sword", 2, {}), ("iron_sword", 1, {"sharpness": 3}), ("diamond_axe", 1, {})],
    [("diamond_sword", 3, {"sharpness": 1}), ("diamond_axe", 1, {})],
    [("diamond_sword", 3, {"sharpness": 2}), ("diamond_axe", 1, {"sharpness": 1})],
    [("diamond_sword", 2, {"sharpness": 3}), ("netherite_sword", 1, {}), ("diamond_axe", 1, {"sharpness": 2})],
    [("netherite_sword", 3, {"sharpness": 2}), ("netherite_axe", 1, {"sharpness": 1})],
)
BOWS = ({}, {}, {"power": 1}, {"power": 1}, {"power": 2}, {"power": 2}, {"power": 3}, {"power": 3}, {"power": 4})
DROPS = (0.05, 0.05, 0.05, 0.05, 0.04, 0.02, 0.02, 0.015, 0.01)      # the chance it leaves a piece of what it wears
# how likely each tier is, for one that comes of a spawn egg or a command
ANY = (20, 18, 16, 14, 10, 8, 6, 5, 3)


def gear(kind):
    """A table of what each tier wears and carries."""
    for t in range(TIERS):
        pools = []
        if kind == "knight":
            worn = [(m, 1) for m in KNIGHT[t]]
            protection = KNIGHT_PROTECTION[t]
        else:
            *worn, protection = WORN[t]
        enchants = {"protection": protection} if protection else None
        for piece, (material, chance) in zip(PIECES, worn):
            pool = {"rolls": 1, "entries": [one("%s_%s" % (material, piece), 1, enchants)]}
            if chance < 1:
                pool["conditions"] = [{"condition": "random_chance", "chance": chance}]
            pools.append(pool)
        if kind == "zombie":
            pools.append({"rolls": 1, "entries": [one(*b) for b in BLADES[t]]})
        elif kind == "skeleton":
            pools.append({"rolls": 1, "entries": [one("bow", 1, BOWS[t])]})
        dump(BP, "loot_tables/equipment/zt_dread_%s_%d.json" % (kind, t + 1), {"pools": pools})


OURS = {"test": "is_family", "subject": "other", "value": "dungeon"}
# health, speed, what killing one is worth, how tall and how wide
BODY = {"zombie": (24, 0.25, 12, 1.9, 0.6), "skeleton": (20, 0.26, 12, 1.9, 0.6), "knight": (50, 0.21, 30, 2.5, 0.85)}


def dread(kind):
    ident = "zt:dread_" + kind
    health, speed, xp, height, width = BODY[kind]
    c = walker(health, ["skeleton" if kind == "skeleton" else "zombie", "armored", "dread", "dungeon", "undead"],
               "loot_tables/entities/dread_%s.json" % kind, speed, xp, height, width)
    c.update({
        "minecraft:experience_reward": {"on_death": "query.last_hit_by_player ? %d + (query.equipment_count * Math.Random(1,3)) : 0" % xp},
        "minecraft:breathable": {"breathes_air": True, "breathes_water": True, "total_supply": 15, "suffocate_time": 0},
        # (they never turn on each other, nor on the Necromancer or the Lich: a stray arrow does nothing)
        "minecraft:behavior.hurt_by_target": {"priority": 1, "entity_types": [{"filters": {**OURS, "operator": "!="}, "max_dist": 64}]},
        "minecraft:damage_sensor": {"triggers": [{"on_damage": {"filters": OURS}, "deals_damage": "no"}]},
        "minecraft:equip_item": {},
    })
    blow = {"priority": 3, "speed_multiplier": 1.05, "track_target": True}
    if kind == "zombie":
        c.update({"minecraft:attack": {"damage": 4}, "minecraft:behavior.melee_box_attack": blow})
    elif kind == "skeleton":
        c.update({"minecraft:shooter": {"def": "minecraft:arrow", "sound": "bow"}, "minecraft:behavior.ranged_attack": BOW_ATTACK})
    else:
        c.update({"minecraft:attack": {"damage": 11}, "minecraft:behavior.melee_box_attack": {**blow, "cooldown_time": 1.4},
                  "minecraft:knockback_resistance": {"value": 0.75}, "minecraft:fire_immune": {}})
        del c["minecraft:equip_item"]
    names = ["zt:tier_%d" % (t + 1) for t in range(TIERS)]
    groups = {n: {
        "minecraft:variant": {"value": t + 1},
        "minecraft:equipment": {"table": "loot_tables/equipment/zt_dread_%s_%d.json" % (kind, t + 1),
                                "slot_drop_chance": [{"slot": s, "drop_chance": 0.0 if kind == "knight" else DROPS[t]} for s in SLOTS]},
    } for t, n in enumerate(names)}
    groups["zt:bound"] = {"minecraft:persistent": {}}
    # (called up by the Lich: worth nothing, or he could be farmed)
    groups["zt:summoned"] = {"minecraft:loot": {"table": "loot_tables/entities/dungeon_nothing.json"}, "minecraft:experience_reward": {"on_death": 0}}
    events = {n: {"remove": {"component_groups": [m for m in names if m != n]}, "add": {"component_groups": [n]}} for n in names}
    events["zt:bind"] = {"add": {"component_groups": ["zt:bound"]}}
    events["zt:summon"] = {"add": {"component_groups": ["zt:summoned"]}}
    events["minecraft:entity_spawned"] = {"randomize": [{"weight": w, "add": {"component_groups": [n]}} for n, w in zip(names, ANY)]}
    dump(BP, "entities/dread_%s.json" % kind, {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": ident, "is_spawnable": True, "is_summonable": True, "spawn_category": "monster"},
        "component_groups": groups, "components": c, "events": events}})
    gear(kind)


KNIGHT_SCALE = 1.25


def undead():
    for kind in BODY:
        dread(kind)
    dump(BP, "loot_tables/entities/dread_zombie.json", {"pools": [drop("minecraft:rotten_flesh", 0, 2), rare_drop("minecraft:emerald", 0.08)]})
    dump(BP, "loot_tables/entities/dread_skeleton.json", {"pools": [drop("minecraft:bone", 0, 2), drop("minecraft:arrow", 0, 4)]})
    dump(BP, "loot_tables/entities/dread_knight.json", {"pools": [drop("minecraft:iron_ingot", 1, 3), rare_drop("minecraft:diamond", 0.15)]})
    dump(RP, "entity/dread_zombie.entity.json", client_mob(
        "zt:dread_zombie", "zt_dread_zombie", "geometry.zt.dread_zombie", ("#3c4a34", "#3ee870"),
        {"zombie_attack_bare_hand": "animation.zombie.attack_bare_hand"},
        [{"zombie_attack_bare_hand": "controller.animation.zombie.attack_bare_hand"}]))
    dump(RP, "entity/dread_skeleton.entity.json", client_mob(
        "zt:dread_skeleton", "zt_dread_skeleton", "geometry.zt.dread_skeleton", ("#8d8f74", "#3ee870"),
        {"skeleton_attack": "animation.skeleton.attack"},
        [{"skeleton_attack": "controller.animation.skeleton.attack"}]))
    dump(RP, "entity/dread_knight.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:dread_knight",
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"default": "textures/entity/zt_dread_knight"},
        "geometry": {"default": "geometry.zt.dread_knight"},
        "spawn_egg": {"base_color": "#1b2021", "overlay_color": "#3ee870"},
        "scripts": {"scale": str(KNIGHT_SCALE), "animate": ["move", "look"]},
        "animations": {"move": "animation.zt.dread_knight.move", "look": "animation.common.look_at_target"},
        "render_controllers": ["controller.render.zt.glowite_default"],
    }}})


# =============================================================================
# The Dread Lich
# =============================================================================
def lich():
    triggers = [{"on_damage": {"filters": {"test": "bool_property", "domain": "zt:ward", "value": True}}, "deals_damage": "no"},
                {"on_damage": {"filters": OURS}, "deals_damage": "no"}]
    triggers += [{"cause": c, "deals_damage": "no"} for c in ("fall", "suffocation", "drowning", "fly_into_wall", "contact", "freezing", "magma")]
    c = walker(HP, ["dread_lich", "dungeon", "undead", "boss"], "loot_tables/entities/dungeon_nothing.json", 0.27, 0, 3.2, 0.9)
    for gone in ("minecraft:despawn", "minecraft:conditional_bandwidth_optimization", "minecraft:behavior.random_look_around",
                 "minecraft:experience_reward"):
        del c[gone]
    c.update({
        "minecraft:boss": {"name": "Dread Lich", "should_darken_sky": False, "hud_range": 48},
        "minecraft:persistent": {},
        "minecraft:nameable": {"allow_name_tag_renaming": False, "always_show": False},
        "minecraft:fire_immune": {},
        "minecraft:knockback_resistance": {"value": 0.9},
        "minecraft:follow_range": {"value": 48, "max": 48},
        "minecraft:breathable": {"breathes_air": True, "breathes_water": True, "total_supply": 15, "suffocate_time": 0},
        "minecraft:mob_effect_immunity": {"mob_effects": [e for e in EFFECT_IMMUNITY if e != "weakness"]},
        "minecraft:damage_sensor": {"triggers": triggers},
        "minecraft:behavior.hurt_by_target": {"priority": 1, "entity_types": [{"filters": {**OURS, "operator": "!="}, "max_dist": 64}]},
        # he keeps a staff's length between them; what he does from there is dread_lich.js's business
        "minecraft:behavior.avoid_mob_type": {"priority": 3, "entity_types": [
            {"filters": {"any_of": [is_family("player"), is_family("irongolem")]}, "max_dist": 5, "walk_speed_multiplier": 1.0,
             "sprint_speed_multiplier": 1.2, "sprint_distance": 3}]},
        "minecraft:behavior.move_towards_target": {"priority": 5, "within_radius": 9},
        "minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.7},
        "minecraft:behavior.look_at_target": {"priority": 6, "look_distance": 48, "probability": 1.0},
    })
    dump(BP, "entities/dread_lich.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:dread_lich", "is_spawnable": True, "is_summonable": True, "spawn_category": "monster",
                        "properties": {
                            "zt:anim": int_prop(0, 8),
                            # nothing hurts him as he rises, between one place and another, and as his second phase begins
                            "zt:ward": bool_prop(),
                            "zt:phase": int_prop(0, 1),
                        }},
        # as he casts, he hangs where he is and looks his foe in the eye
        "component_groups": {"zt:casting": {"minecraft:movement": {"value": 0.0},
                                            "minecraft:behavior.look_at_target": {"priority": 0, "look_distance": 48, "probability": 1.0}}},
        "components": c,
        "events": {"zt:cast": {"add": {"component_groups": ["zt:casting"]}}, "zt:rest": {"remove": {"component_groups": ["zt:casting"]}}},
    }})
    dump(BP, "entities/dread_lich_corpse.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:dread_lich_corpse", "is_spawnable": False, "is_summonable": True},
        **drifting(["inanimate"], 10, (0.5, 0.5))}})
    dump(BP, "entities/dread_orb.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:dread_orb", "is_spawnable": False, "is_summonable": True, "properties": {"zt:big": bool_prop()}},
        **drifting(["dread_orb", "inanimate"], 6, (0.4, 0.4))}})

    p = "animation.zt.dread_lich."
    looks = {
        "materials": {"default": "entity_emissive_alpha", "halo": "entity_beam_additive"},
        "geometry": {"default": "geometry.zt.dread_lich"},
    }
    calm, burning = "textures/entity/zt_dread_lich", "textures/entity/zt_dread_lich_rage"
    dump(RP, "entity/dread_lich.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:dread_lich", **looks,
        "textures": {"default": calm, "rage": burning},
        "spawn_egg": {"base_color": "#0c3a20", "overlay_color": "#7dff9a"},
        "scripts": {"animate": ["idle", "look", "main", "phase", "orb"]},
        "animations": {**{n: p + n for n in ("idle", "rage", "shoot", "summon", "slam", "spin", "vanish", "appear", "laugh", "roar")},
                       "look": "animation.common.look_at_target",
                       **{n: "controller.animation.zt.dread_lich." + n for n in ("main", "phase", "orb")}},
        "particle_effects": {"sparks": "zt:dread_sparks", "mist": "zt:dread_mist", "embers": "zt:dread_embers"},
        "render_controllers": ["controller.render.zt.dread_lich"],
    }}})
    dump(RP, "entity/dread_lich_corpse.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:dread_lich_corpse", **looks, "textures": {"default": burning}, "scripts": {"animate": ["death"]},
        "animations": {"death": p + "death"}, "render_controllers": ["controller.render.zt.dread_lich_corpse"],
    }}})
    dump(RP, "entity/dread_orb.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:dread_orb",
        "materials": looks["materials"],
        "textures": {"default": "textures/entity/zt_dread_orb"},
        "geometry": {"default": "geometry.zt.dread_orb"},
        "scripts": {"animate": ["controller"]},
        "animations": {"spin": "animation.zt.dread_orb.spin", "controller": "controller.animation.zt.dread_orb"},
        "particle_effects": {"trail": "zt:dread_trail"},
        "render_controllers": ["controller.render.zt.necromancer"],
    }}})
    # what's light about him (the orb's halo, the mist under him, the glow of the fire in his ribs) is drawn over what's behind it
    light = [{"*": "Material.default"}] + [{b: "Material.halo"} for b in ("halo", "mist", "soul_glow")]
    dump(RP, "render_controllers/dread.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {
        "controller.render.zt.dread_lich": {
            "arrays": {"textures": {"Array.skins": ["Texture.default", "Texture.rage"]}},
            "geometry": "Geometry.default", "materials": light, "textures": ["Array.skins[q.property('zt:phase')]"]},
        "controller.render.zt.dread_lich_corpse": {"geometry": "Geometry.default", "materials": light, "textures": ["Texture.default"]},
    }})


# =============================================================================
# Particles
# =============================================================================
def greener(x):
    """The Necromancer's blue, turned to the Lich's green."""
    if isinstance(x, dict):
        return {k: greener(v) for k, v in x.items()}
    if isinstance(x, list):
        if len(x) == 4 and all(isinstance(v, (int, float)) for v in x) and x[2] > x[1]:
            return [x[0], x[2], x[1], x[3]]
        return [greener(v) for v in x]
    return x


# the Necromancer's particle -> the Lich's
GREEN = {"summon_circle": "dread_circle", "soul_rise": "dread_rise", "soul_burst": "dread_burst", "orb_trail": "dread_trail",
         "orb_sparks": "dread_sparks", "gate_dust": "dread_gate_dust", "floor_won": "dread_won"}


def flames(width, height):
    """A tongue of green fire, its frames run through as it burns."""
    return {"size": [width, height], "facing_camera_mode": "lookat_y",
            "uv": {"texture_width": 16, "texture_height": 256, "uv": [0, 0], "uv_size": [16, 16], "flipbook": {
                "base_UV": [0, 0], "size_UV": [16, 16], "step_UV": [0, 16], "frames_per_second": 30, "max_frame": 16, "stretch_to_lifetime": True}}}


def particles():
    P = {}
    for name, p in souls().items():
        q = greener(copy.deepcopy(p))
        q["particle_effect"]["description"]["identifier"] = "zt:" + GREEN[name]
        P[GREEN[name]] = q
    age = "v.particle_age / v.particle_lifetime"
    # comes up fast, and goes out at the end
    burn = "math.min(1, v.particle_age * 9) * (1 - math.pow(%s, 3))" % age
    flame = "textures/particle/zt_dread_flame"
    # the ring his staff draws (variable.size: its radius): dread_lich.js lights it again every few ticks
    P["dread_ring"] = particle("zt:dread_ring", "particles_alpha", {
        "minecraft:emitter_rate_instant": {"num_particles": "math.round(v.size * 5)"},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"offset": [0, 0.5, 0], "radius": "v.size", "surface_only": True, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.35 + v.particle_random_1 * 0.35"},
        "minecraft:particle_initial_speed": "0.2 + v.particle_random_2 * 0.8",
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": flames("(0.34 + v.particle_random_3 * 0.2) * %s" % burn, "(0.62 + v.particle_random_3 * 0.4) * %s" % burn),
    }, texture=flame)
    # green fire on somebody (variable.size: half their height; variable.wide: their radius)
    P["dread_burn"] = particle("zt:dread_burn", "particles_alpha", {
        "minecraft:emitter_rate_instant": {"num_particles": 5},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_box": {"half_dimensions": ["v.wide", "v.size", "v.wide"], "surface_only": True, "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.3 + v.particle_random_1 * 0.3"},
        "minecraft:particle_initial_speed": "0.4 + v.particle_random_2 * 0.8",
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": flames("(0.14 + v.particle_random_3 * 0.1) * %s" % burn, "(0.26 + v.particle_random_3 * 0.18) * %s" % burn),
    }, texture=flame)
    # what a surge throws up out of the floor as it runs (variable.size: how big): splinters of light
    up = "math.min(1, v.particle_age * 14) * math.clamp((1 - %s) * 2.6, 0, 1)" % age
    tall = "(0.6 + v.particle_random_3 * 0.5) * v.size * %s" % up
    P["dread_spike"] = particle("zt:dread_spike", "particles_alpha", {
        "minecraft:emitter_rate_instant": {"num_particles": 4},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.45 + v.particle_random_4 * 0.25"},
        # (each stands where it came up, and grows from the floor)
        "minecraft:particle_motion_parametric": {"relative_position": [
            "(v.particle_random_1 - 0.5) * 1.7 * v.size", tall, "(v.particle_random_2 - 0.5) * 1.7 * v.size"]},
        "minecraft:particle_appearance_billboard": {
            "size": ["(0.34 + v.particle_random_3 * 0.2) * v.size", tall], "facing_camera_mode": "lookat_y",
            "uv": {"texture_width": 32, "texture_height": 64, "uv": [0, 0], "uv_size": [32, 64]}},
    }, texture="textures/particle/zt_dread_spike")
    # and the crack it leaves (variable.size: its radius)
    P["dread_scar"] = particle("zt:dread_scar", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 1},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.8},
        "minecraft:particle_initial_spin": {"rotation": "v.particle_random_1 * 360", "rotation_rate": 0},
        "minecraft:particle_appearance_billboard": {
            "size": ["v.size * math.min(1, v.particle_age * 10)", "v.size * math.min(1, v.particle_age * 10)"], "facing_camera_mode": "emitter_transform_xz",
            "uv": {"texture_width": 64, "texture_height": 64, "uv": [0, 0], "uv_size": [64, 64]}},
        "minecraft:particle_appearance_tinting": {"color": {"gradient": {
            "0.0": [0.8, 1.0, 0.8, 1.0], "0.2": [0.25, 1.0, 0.45, 1.0], "1.0": [0.0, 0.5, 0.15, 0.0]}, "interpolant": age}},
    }, texture="textures/particle/zt_dread_scar")
    # the ring of a blow running out over the floor (variable.size: how far)
    P["dread_wave"] = particle("zt:dread_wave", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 1},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.7},
        "minecraft:particle_appearance_billboard": {
            "size": ["v.size * %s" % age, "v.size * %s" % age], "facing_camera_mode": "emitter_transform_xz",
            "uv": {"texture_width": 64, "texture_height": 64, "uv": [0, 0], "uv_size": [64, 64]}},
        "minecraft:particle_appearance_tinting": fade([0.7, 1.0, 0.75, 1.0], [0.1, 0.9, 0.3, 0.0]),
    }, texture="textures/particle/zt_shock_ring")
    # the mist that falls from the end of his robe, and in his second phase the sparks that rise from it
    P["dread_mist"] = particle("zt:dread_mist", "particles_add", {
        "minecraft:emitter_rate_steady": {"spawn_rate": 9, "max_particles": 16},
        "minecraft:emitter_lifetime_looping": {"active_time": 1},
        "minecraft:emitter_shape_sphere": {"radius": 0.35, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.8 + v.particle_random_1 * 0.6"},
        "minecraft:particle_initial_speed": "0.2 + v.particle_random_2 * 0.4",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -0.5, 0], "linear_drag_coefficient": 0.6},
        "minecraft:particle_appearance_billboard": billboard("0.25 + v.particle_random_3 * 0.2 + v.particle_age * 0.25"),
        "minecraft:particle_appearance_tinting": {"color": {"gradient": {
            "0.0": [0.1, 0.8, 0.35, 0.0], "0.25": [0.1, 0.75, 0.32, 0.34], "1.0": [0.02, 0.4, 0.14, 0.0]}, "interpolant": age}},
    })
    P["dread_embers"] = particle("zt:dread_embers", "particles_add", {
        "minecraft:emitter_rate_steady": {"spawn_rate": 14, "max_particles": 26},
        "minecraft:emitter_lifetime_looping": {"active_time": 1},
        "minecraft:emitter_shape_sphere": {"offset": [0, 0.8, 0], "radius": 0.7, "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.8 + v.particle_random_1 * 0.9"},
        "minecraft:particle_initial_speed": "0.8 + v.particle_random_2 * 1.4",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.8, 0], "linear_drag_coefficient": 0.7},
        "minecraft:particle_appearance_billboard": billboard("(0.05 + v.particle_random_3 * 0.05) * (1 - %s)" % age),
        "minecraft:particle_appearance_tinting": fade([0.85, 1.0, 0.8, 1.0], [0.1, 0.9, 0.3, 0.0]),
    })
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


# =============================================================================
# Sounds, textures and names
# =============================================================================
EVOKER, WITCH, WITHER = "sounds/mob/evocation_illager/", "sounds/mob/witch/", "sounds/mob/wither/"
SOUNDS = {
    # his voice: a wither's and an evoker's, brought down as far as they'll go
    "zt.lich.ambient": event(several(WITHER + "idle", (1, 2, 3, 4), 0.7, 0.55) + several(EVOKER + "idle", (1, 3), 1.0, 0.4), "hostile", 8.0, 36.0),
    "zt.lich.hurt": event(several("sounds/mob/stray/hurt", (1, 2, 3, 4), 1.0, 0.5), "hostile", 6.0, 28.0),
    "zt.lich.death": event([{"name": WITHER + "death", "volume": 1.0, "pitch": 0.6}], "hostile", 24.0, 96.0),
    "zt.lich.laugh": event([{"name": WITCH + "celebrate", "volume": 1.0, "pitch": 0.36}], "hostile", 16.0, 64.0),
    "zt.lich.roar": event(several("sounds/mob/warden/roar_", (1, 2, 3), 1.0, 0.8), "hostile", 20.0, 80.0),
    "zt.lich.shoot": event([{"name": WITHER + "shoot", "volume": 0.6, "pitch": 1.05}], "hostile", 8.0, 40.0),
    "zt.lich.summon": event([{"name": EVOKER + "prepare_summon", "volume": 1.0, "pitch": 0.45}], "hostile", 12.0, 48.0),
    "zt.lich.vanish": event([{"name": "sounds/mob/endermen/portal", "volume": 0.9, "pitch": 0.5},
                             {"name": "sounds/mob/endermen/portal2", "volume": 0.9, "pitch": 0.5}], "hostile", 8.0, 36.0),
    "zt.lich.lift": event(several("sounds/mob/breeze/inhale", (1, 2), 1.0, 0.6), "hostile", 8.0, 40.0),
    "zt.lich.slam": event([{"name": "sounds/item/mace/smash_ground_heavy", "volume": 1.0, "pitch": 0.75}], "hostile", 16.0, 64.0),
    "zt.lich.surge": event([{"name": EVOKER + "fangs", "volume": 0.8, "pitch": 0.65}], "hostile", 6.0, 28.0),
    "zt.lich.whirl": event(several("sounds/mob/breeze/whirl", (1, 2, 3, 4, 5), 1.0, 0.7), "hostile", 8.0, 36.0),
    "zt.dread_orb.burst": event(several("sounds/block/conduit/attack", (1, 2, 3), 1.0, 0.85), "hostile", 6.0, 32.0),
    "zt.dread.fire": event([{"name": "sounds/fire/ignite", "volume": 1.0, "pitch": 0.7}], "hostile", 6.0, 24.0),
}
FULL = ("dread_bricks", "cracked_dread_bricks", "rotten_dread_bricks", "dread_light", "dread_fire", "dread_lantern", "dread_brazier", "dread_glass",
        "dread_cloth", "dread_rune_side", "dread_gate")
BLOCK_TEXTURES = ["zt_" + n for n in FULL] + ["zt_dread_rune_%d_%d" % (f, ph) for f in range(FLOORS) for ph in range(PHASES)]
BLOCK_SOUNDS = {
    "zt:dread_bricks": "deepslate_bricks", "zt:cracked_dread_bricks": "deepslate_bricks", "zt:rotten_dread_bricks": "mud_bricks",
    "zt:dread_light": "froglight", "zt:dread_lantern": "lantern", "zt:dread_brazier": "metal", "zt:dread_glass": "glass",
    "zt:dread_cloth": "cloth", "zt:dread_carpet": "cloth", RUNE: "deepslate_bricks", GATE: "chain",
}
ENTITY_SOUNDS = {
    "zt:dread_zombie": {"volume": 1.0, "pitch": [0.5, 0.65], "events": {
        "ambient": "mob.zombie.say", "hurt": "mob.zombie.hurt", "death": "mob.zombie.death",
        "step": {"sound": "step.chain", "volume": 0.25, "pitch": 0.75}}},
    "zt:dread_skeleton": {"volume": 1.0, "pitch": [0.5, 0.65], "events": {
        "ambient": "mob.stray.ambient", "hurt": {"sound": "mob.stray.hurt", "volume": 0.7}, "death": "mob.stray.death",
        "step": {"sound": "step.chain", "volume": 0.25, "pitch": 0.95}}},
    "zt:dread_knight": {"volume": 1.0, "pitch": [0.4, 0.5], "events": {
        "ambient": "mob.zombie.say", "hurt": {"sound": "mob.irongolem.hit", "volume": 0.8, "pitch": 0.8}, "death": "mob.zombie.death",
        "step": {"sound": "mob.irongolem.walk", "volume": 0.5, "pitch": 0.9}}},
    "zt:dread_lich": {"volume": 1.0, "pitch": [0.95, 1.05], "events": {
        "ambient": "zt.lich.ambient", "hurt": "zt.lich.hurt", "death": {"sound": "", "volume": 0.0}}},
}
NAMES = {
    **{"entity.zt:dread_%s.name" % k: "Dread " + k.capitalize() for k in BODY},
    "entity.zt:dread_lich.name": "The Dread Lich",
    "entity.zt:dread_lich_corpse.name": "The Dread Lich",
    "entity.zt:dread_orb.name": "Dread Orb",
    **{"item.spawn_egg.entity.zt:dread_%s.name" % k: "Spawn Dread " + k.capitalize() for k in (*BODY, "lich")},
    "tile.zt:dread_bricks.name": "Dread Bricks",
    "tile.zt:cracked_dread_bricks.name": "Cracked Dread Bricks",
    "tile.zt:rotten_dread_bricks.name": "Rotten Dread Bricks",
    "tile.zt:dread_light.name": "Dread Light",
    "tile.zt:dread_lantern.name": "Dread Lantern",
    "tile.zt:dread_brazier.name": "Dread Brazier",
    "tile.zt:dread_glass.name": "Dread Glass",
    "tile.zt:dread_cloth.name": "Dread Cloth",
    "tile.zt:dread_carpet.name": "Dread Carpet",
    "tile.zt:dread_rune.name": "Dread Rune",
    "tile.zt:dread_gate.name": "Dread Gate",
}


def flipbooks():
    """The light in the walls and the fires move. (gen_floor1_data.py starts the list afresh.)"""
    path = "textures/flipbook_textures.json"
    ours = ("zt_dread_light", "zt_dread_fire")
    flips = [f for f in load(RP, path) if f["atlas_tile"] not in ours]
    for tile, ticks in zip(ours, (3, 2)):
        flips.append({"flipbook_texture": "textures/blocks/" + tile, "atlas_tile": tile, "ticks_per_frame": ticks, "frames": list(range(16))})
    dump(RP, path, flips)


def main():
    blocks()
    undead()
    lich()
    particles()
    register("dread", [], BLOCK_TEXTURES, BLOCK_SOUNDS, SOUNDS, ENTITY_SOUNDS, NAMES)
    flipbooks()
    print("dread tower data written")


if __name__ == "__main__":
    main()
