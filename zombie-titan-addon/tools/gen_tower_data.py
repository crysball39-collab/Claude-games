"""Writes the data of the Dungeon Tower's blocks and of what lives in it (gen_tower.py builds the
tower itself, gen_tower_art.py draws, gen_tower_anims.py animates; tower.js and necromancer.js run it):

  zt:dungeon_rune      in the middle of each floor: which floor it is, and whether its fight is
                       still to come, going on or won. Nothing breaks it until it's won
  zt:dungeon_gate      the iron before each stair: gone once its floor is won
  zt:armored_zombie, zt:armored_skeleton
                       the undead of the tower, in real armor: five tiers of it (leather, chain,
                       iron, diamond, netherite), one to a floor
  zt:necromancer       the miniboss at the top: 150 health

    python3 tools/gen_tower_data.py      (after gen_fallout_data.py)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import EFFECT_IMMUNITY, billboard, particle  # noqa: E402
from gen_fallout_data import BOW_ATTACK, drop, rare_drop, register, several, walker  # noqa: E402
from gen_glowite_data import PICK, block, bs, client_mob, cube, fade, geo, loot, mat, state  # noqa: E402
from gen_nuke_data import (ENTITY_FORMAT, UNHURT, bool_prop, drifting, dump, event, int_prop,  # noqa: E402
                           is_family)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")

RUNE, GATE = "zt:dungeon_rune", "zt:dungeon_gate"
FLOORS, PHASES = 5, 3
TIERS = 5


# =============================================================================
# The blocks
# =============================================================================
def blocks():
    unbreakable = {"minecraft:destructible_by_mining": False, "minecraft:destructible_by_explosion": False}
    floor, phase = bs("zt:floor"), bs("zt:phase")

    def skin(top):
        return {"*": mat("zt_dungeon_rune_side"), "up": mat(top)}
    perms = [{"condition": "%s == %d && %s == %d" % (floor, f, phase, ph),
              "components": {"minecraft:material_instances": skin("zt_dungeon_rune_%d_%d" % (f, ph)),
                             "minecraft:light_emission": (9, 12, 5)[ph]}}
             for f in range(FLOORS) for ph in range(PHASES)]
    # (won, it's a stone like any other: a pickaxe takes it out, and it's worth nothing)
    perms.append({"condition": "%s == 2" % phase, "components": {
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 8}, "minecraft:destructible_by_explosion": {"explosion_resistance": 6}}})
    block(RUNE, {
        "minecraft:geometry": "minecraft:geometry.full_block",
        "minecraft:material_instances": skin("zt_dungeon_rune_0_0"),
        **unbreakable,
        "minecraft:light_emission": 9,
        "minecraft:map_color": "#2f5fd0",
        "minecraft:tags": [PICK],
        "minecraft:loot": loot("dungeon_rune", []),
    }, states={"zt:floor": state(FLOORS), "zt:phase": state(PHASES)}, permutations=perms, category="none")

    # nine bars, and two layers of crossbars through them: the same from every side, so the
    # tower can be turned any way
    at = (-6.333, -1, 4.333)
    rods = [cube((x, 0, z), (2, 16, 2)) for x in at for z in at]
    cross = [cube((-8, y, z + 0.25), (16, 1.5, 1.5)) for y in (3.25, 11.25) for z in at]
    cross += [cube((x + 0.4, y + 0.2, -8), (1.2, 1.1, 16)) for y in (3.25, 11.25) for x in at]
    dump(RP, "models/blocks/dungeon.geo.json", {"format_version": "1.21.0", "minecraft:geometry": [
        geo("geometry.zt.dungeon_gate", [("gate", rods + cross)])]})
    block(GATE, {
        "minecraft:geometry": "geometry.zt.dungeon_gate",
        "minecraft:material_instances": {"*": mat("zt_dungeon_gate")},
        "minecraft:collision_box": True,
        "minecraft:selection_box": True,
        **unbreakable,
        "minecraft:light_emission": 5,
        "minecraft:light_dampening": 0,
        "minecraft:map_color": "#1b1d26",
        "minecraft:loot": loot("dungeon_gate", []),
    }, category="none")


# =============================================================================
# The armored undead
# =============================================================================
MATERIAL = ("leather", "chainmail", "iron", "diamond", "netherite")
# what a zombie carries, and how good a skeleton's bow is, by tier: (item, weight, {enchantment: level})
BLADES = (
    [("stone_sword", 3, {}), ("stone_axe", 1, {})],
    [("stone_sword", 1, {}), ("iron_sword", 2, {}), ("iron_axe", 1, {})],
    [("iron_sword", 3, {}), ("iron_axe", 1, {}), ("iron_sword", 1, {"sharpness": 1})],
    [("iron_sword", 1, {"sharpness": 2}), ("diamond_sword", 2, {}), ("diamond_axe", 1, {})],
    [("diamond_sword", 2, {"sharpness": 1}), ("netherite_sword", 2, {}), ("netherite_axe", 1, {})],
)
BOWS = ({}, {}, {"power": 1}, {"power": 2}, {"power": 3})
LEGS = (0.3, 0.35, 0.4, 0.5, 0.6)              # the chance of leggings, and of boots (a helmet and a chestplate always)
DROPS = (0.06, 0.05, 0.05, 0.02, 0.01)         # the chance it leaves a piece of what it wears
SLOTS = ("slot.weapon.mainhand", "slot.armor.head", "slot.armor.chest", "slot.armor.legs", "slot.armor.feet")
# how likely each tier is, for one that comes of a spawn egg or a command
ANY = (28, 28, 24, 14, 6)


def one(name, weight=1, enchants=None):
    e = {"type": "item", "name": "minecraft:" + name, "weight": weight}
    if enchants:
        e["functions"] = [{"function": "specific_enchants", "enchants": [{"id": k, "level": v} for k, v in enchants.items()]}]
    return e


def gear(kind):
    """A table of what each tier wears and carries."""
    for t, stuff in enumerate(MATERIAL):
        pools = [{"rolls": 1, "entries": [one("%s_%s" % (stuff, piece))]} for piece in ("helmet", "chestplate")]
        pools += [{"rolls": 1, "conditions": [{"condition": "random_chance", "chance": LEGS[t]}],
                   "entries": [one("%s_%s" % (stuff, piece))]} for piece in ("leggings", "boots")]
        pools.append({"rolls": 1, "entries": [one(*b) for b in BLADES[t]] if kind == "zombie" else [one("bow", 1, BOWS[t])]})
        dump(BP, "loot_tables/equipment/zt_armored_%s_%d.json" % (kind, t + 1), {"pools": pools})


def armored(kind):
    ident = "zt:armored_" + kind
    zombie = kind == "zombie"
    ours = {"test": "is_family", "subject": "other", "value": "dungeon"}
    c = walker(24 if zombie else 20, [kind, "armored", "dungeon", "undead"], "loot_tables/entities/armored_%s.json" % kind,
               0.24 if zombie else 0.25, 8)
    c.update({
        "minecraft:experience_reward": {"on_death": "query.last_hit_by_player ? 6 + (query.equipment_count * Math.Random(1,3)) : 0"},
        "minecraft:breathable": {"breathes_air": True, "breathes_water": True, "total_supply": 15, "suffocate_time": 0},
        # (they never turn on each other, nor on the Necromancer: a stray arrow does nothing)
        "minecraft:behavior.hurt_by_target": {"priority": 1, "entity_types": [{"filters": {**ours, "operator": "!="}, "max_dist": 64}]},
        "minecraft:damage_sensor": {"triggers": [{"on_damage": {"filters": ours}, "deals_damage": "no"}]},
        "minecraft:equip_item": {},
    })
    if zombie:
        c.update({
            "minecraft:attack": {"damage": 3},
            "minecraft:behavior.melee_box_attack": {"priority": 3, "speed_multiplier": 1.05, "track_target": True},
        })
    else:
        c.update({"minecraft:shooter": {"def": "minecraft:arrow", "sound": "bow"}, "minecraft:behavior.ranged_attack": BOW_ATTACK})
    names = ["zt:tier_%d" % (t + 1) for t in range(TIERS)]
    groups = {n: {
        "minecraft:variant": {"value": t + 1},
        "minecraft:equipment": {"table": "loot_tables/equipment/zt_armored_%s_%d.json" % (kind, t + 1),
                                "slot_drop_chance": [{"slot": s, "drop_chance": DROPS[t]} for s in SLOTS]},
    } for t, n in enumerate(names)}
    groups["zt:bound"] = {"minecraft:persistent": {}}
    # (called up by the Necromancer: worth nothing, or he could be farmed)
    groups["zt:summoned"] = {"minecraft:loot": {"table": "loot_tables/entities/dungeon_nothing.json"},
                             "minecraft:experience_reward": {"on_death": 0}}
    events = {n: {"remove": {"component_groups": [m for m in names if m != n]}, "add": {"component_groups": [n]}} for n in names}
    events["zt:bind"] = {"add": {"component_groups": ["zt:bound"]}}
    events["zt:summon"] = {"add": {"component_groups": ["zt:summoned"]}}
    events["minecraft:entity_spawned"] = {"randomize": [{"weight": w, "add": {"component_groups": [n]}} for n, w in zip(names, ANY)]}
    dump(BP, "entities/armored_%s.json" % kind, {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": ident, "is_spawnable": True, "is_summonable": True, "spawn_category": "monster"},
        "component_groups": groups, "components": c, "events": events}})
    gear(kind)


def undead():
    armored("zombie")
    armored("skeleton")
    dump(BP, "loot_tables/entities/armored_zombie.json", {"pools": [
        drop("minecraft:rotten_flesh", 0, 2), rare_drop("minecraft:iron_ingot", 0.08)]})
    dump(BP, "loot_tables/entities/armored_skeleton.json", {"pools": [
        drop("minecraft:bone", 0, 2), drop("minecraft:arrow", 0, 3)]})
    dump(BP, "loot_tables/entities/dungeon_nothing.json", {"pools": []})
    dump(RP, "entity/armored_zombie.entity.json", client_mob(
        "zt:armored_zombie", "zt_armored_zombie", "geometry.zt.armored_zombie", ("#4a5e64", "#4a96ff"),
        {"zombie_attack_bare_hand": "animation.zombie.attack_bare_hand"},
        [{"zombie_attack_bare_hand": "controller.animation.zombie.attack_bare_hand"}]))
    dump(RP, "entity/armored_skeleton.entity.json", client_mob(
        "zt:armored_skeleton", "zt_armored_skeleton", "geometry.zt.armored_skeleton", ("#9a9aa2", "#4a96ff"),
        {"skeleton_attack": "animation.skeleton.attack"},
        [{"skeleton_attack": "controller.animation.skeleton.attack"}]))


# =============================================================================
# The Necromancer
# =============================================================================
def necromancer():
    ours = {"test": "is_family", "subject": "other", "value": "dungeon"}
    triggers = [{"on_damage": {"filters": {"test": "bool_property", "domain": "zt:ward", "value": True}}, "deals_damage": "no"},
                {"on_damage": {"filters": ours}, "deals_damage": "no"}]
    triggers += [{"cause": c, "deals_damage": "no"} for c in ("fall", "suffocation", "drowning", "fly_into_wall", "contact", "freezing")]
    c = walker(150, ["necromancer", "dungeon", "undead", "boss"], "loot_tables/entities/dungeon_nothing.json", 0.25, 0, 2.3, 0.7)
    for gone in ("minecraft:despawn", "minecraft:conditional_bandwidth_optimization", "minecraft:behavior.random_look_around",
                 "minecraft:experience_reward"):
        del c[gone]
    c.update({
        "minecraft:boss": {"name": "Necromancer", "should_darken_sky": False, "hud_range": 40},
        "minecraft:persistent": {},
        "minecraft:nameable": {"allow_name_tag_renaming": False, "always_show": False},
        "minecraft:fire_immune": {},
        "minecraft:knockback_resistance": {"value": 0.6},
        "minecraft:follow_range": {"value": 40, "max": 40},
        "minecraft:breathable": {"breathes_air": True, "breathes_water": True, "total_supply": 15, "suffocate_time": 0},
        "minecraft:mob_effect_immunity": {"mob_effects": [e for e in EFFECT_IMMUNITY if e not in ("slowness", "weakness")]},
        "minecraft:damage_sensor": {"triggers": triggers},
        "minecraft:behavior.hurt_by_target": {"priority": 1, "entity_types": [{"filters": {**ours, "operator": "!="}, "max_dist": 64}]},
        # he keeps his distance; what he does from there is necromancer.js's business
        "minecraft:behavior.avoid_mob_type": {"priority": 3, "entity_types": [
            {"filters": {"any_of": [is_family("player"), is_family("irongolem")]}, "max_dist": 6, "walk_speed_multiplier": 1.0,
             "sprint_speed_multiplier": 1.3, "sprint_distance": 4}]},
        "minecraft:behavior.move_towards_target": {"priority": 5, "within_radius": 12},
        "minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.7},
        "minecraft:behavior.look_at_target": {"priority": 6, "look_distance": 40, "probability": 1.0},
    })
    dump(BP, "entities/necromancer.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:necromancer", "is_spawnable": True, "is_summonable": True, "spawn_category": "monster",
                        "properties": {
                            "zt:anim": int_prop(0, 7),
                            # nothing hurts him as he rises, or while he's between one place and another
                            "zt:ward": bool_prop(),
                        }},
        # as he casts, he stands still and looks his foe in the eye
        "component_groups": {"zt:casting": {"minecraft:movement": {"value": 0.0},
                                            "minecraft:behavior.look_at_target": {"priority": 0, "look_distance": 40, "probability": 1.0}}},
        "components": c,
        "events": {"zt:cast": {"add": {"component_groups": ["zt:casting"]}}, "zt:rest": {"remove": {"component_groups": ["zt:casting"]}}},
    }})
    dump(BP, "entities/necromancer_corpse.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:necromancer_corpse", "is_spawnable": False, "is_summonable": True},
        **drifting(["inanimate"], 8, (0.5, 0.5))}})
    dump(BP, "entities/blue_orb.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:blue_orb", "is_spawnable": False, "is_summonable": True},
        **drifting(["blue_orb", "inanimate"], 6, (0.4, 0.4))}})

    p = "animation.zt.necromancer."
    looks = {
        "materials": {"default": "entity_emissive_alpha", "halo": "entity_beam_additive"},
        "textures": {"default": "textures/entity/zt_necromancer"},
        "geometry": {"default": "geometry.zt.necromancer"},
        "render_controllers": ["controller.render.zt.necromancer"],
    }
    dump(RP, "entity/necromancer.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:necromancer", **looks,
        "spawn_egg": {"base_color": "#14111f", "overlay_color": "#4a96ff"},
        "scripts": {"animate": ["idle", "look", "main", "orb"]},
        "animations": {**{n: p + n for n in ("idle", "cast", "summon", "vanish", "appear", "laugh")},
                       "look": "animation.common.look_at_target",
                       "main": "controller.animation.zt.necromancer.main", "orb": "controller.animation.zt.necromancer.orb"},
        "particle_effects": {"sparks": "zt:orb_sparks"},
    }}})
    dump(RP, "entity/necromancer_corpse.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:necromancer_corpse", **looks, "scripts": {"animate": ["death"]}, "animations": {"death": p + "death"},
    }}})
    dump(RP, "entity/blue_orb.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:blue_orb",
        "materials": looks["materials"],
        "textures": {"default": "textures/entity/zt_blue_orb"},
        "geometry": {"default": "geometry.zt.blue_orb"},
        "scripts": {"animate": ["controller"]},
        "animations": {"spin": "animation.zt.blue_orb.spin", "controller": "controller.animation.zt.blue_orb"},
        "particle_effects": {"trail": "zt:orb_trail"},
        "render_controllers": looks["render_controllers"],
    }}})
    # the orb's halo is light: it's drawn over what's behind it
    dump(RP, "render_controllers/tower.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {
        "controller.render.zt.necromancer": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}, {"halo": "Material.halo"}], "textures": ["Texture.default"]},
    }})


# =============================================================================
# Particles
# =============================================================================
def souls():
    """(gen_dread_data.py turns them green)"""
    P = {}
    age = "v.particle_age / v.particle_lifetime"
    hot, blue, gone = [0.75, 0.9, 1.0, 1.0], [0.15, 0.45, 1.0, 0.9], [0.05, 0.15, 0.7, 0.0]
    # the circle his dead climb out of (variable.size: its radius)
    P["summon_circle"] = particle("zt:summon_circle", "particles_blend", {
        "minecraft:emitter_rate_instant": {"num_particles": 1},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.7},
        "minecraft:particle_initial_spin": {"rotation": 0, "rotation_rate": 70},
        "minecraft:particle_appearance_billboard": {
            "size": ["v.size * math.min(1, v.particle_age * 5)", "v.size * math.min(1, v.particle_age * 5)"],
            "facing_camera_mode": "emitter_transform_xz",
            "uv": {"texture_width": 128, "texture_height": 128, "uv": [0, 0], "uv_size": [128, 128]}},
        "minecraft:particle_appearance_tinting": {"color": {"gradient": {
            "0.0": [0.6, 0.85, 1.0, 1.0], "0.35": [0.25, 0.55, 1.0, 1.0], "0.8": [0.2, 0.45, 1.0, 0.85], "1.0": [0.1, 0.25, 0.9, 0.0]},
            "interpolant": age}},
    }, texture="textures/particle/zt_summon_circle")
    # souls streaming up out of it
    P["soul_rise"] = particle("zt:soul_rise", "particles_add", {
        "minecraft:emitter_rate_steady": {"spawn_rate": 46, "max_particles": 60},
        "minecraft:emitter_lifetime_once": {"active_time": 0.9},
        "minecraft:emitter_shape_disc": {"radius": 0.8, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.7 + v.particle_random_1 * 0.7"},
        "minecraft:particle_initial_speed": "1.4 + v.particle_random_2 * 2.2",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 0.6},
        "minecraft:particle_appearance_billboard": billboard("0.22 * (1 - %s) + 0.04" % age),
        "minecraft:particle_appearance_tinting": fade(hot, gone),
    })
    # a burst: an orb breaking, the Necromancer gone from where he stood, a dead man let go
    P["soul_burst"] = particle("zt:soul_burst", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 34},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 0.35, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.35 + v.particle_random_1 * 0.45"},
        "minecraft:particle_initial_speed": "2.5 + v.particle_random_2 * 5",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 2.6},
        "minecraft:particle_appearance_billboard": billboard("0.3 * (1 - %s)" % age),
        "minecraft:particle_appearance_tinting": fade(hot, gone),
    })
    # what trails behind an orb in flight
    P["orb_trail"] = particle("zt:orb_trail", "particles_add", {
        "minecraft:emitter_rate_steady": {"spawn_rate": 40, "max_particles": 60},
        "minecraft:emitter_lifetime_looping": {"active_time": 1},
        "minecraft:emitter_shape_sphere": {"offset": [0, 0.15, 0], "radius": 0.18, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.3 + v.particle_random_1 * 0.35"},
        "minecraft:particle_initial_speed": 0.4,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": billboard("0.24 * (1 - %s)" % age),
        "minecraft:particle_appearance_tinting": fade(blue, gone),
    })
    # and what flies from the one on his staff
    P["orb_sparks"] = particle("zt:orb_sparks", "particles_add", {
        "minecraft:emitter_rate_steady": {"spawn_rate": 9, "max_particles": 20},
        "minecraft:emitter_lifetime_looping": {"active_time": 1},
        "minecraft:emitter_shape_sphere": {"radius": 0.14, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.5 + v.particle_random_1 * 0.6"},
        "minecraft:particle_initial_speed": "0.3 + v.particle_random_2 * 0.5",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.5, 0], "linear_drag_coefficient": 0.8},
        "minecraft:particle_appearance_billboard": billboard("0.07 + v.particle_random_3 * 0.05"),
        "minecraft:particle_appearance_tinting": fade(hot, gone),
    })
    # a gate's bars, falling to dust and light
    P["gate_dust"] = particle("zt:gate_dust", "particles_blend", {
        "minecraft:emitter_rate_instant": {"num_particles": 22},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_box": {"half_dimensions": [0.45, 0.45, 0.45], "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.5 + v.particle_random_1 * 0.7"},
        "minecraft:particle_initial_speed": "0.4 + v.particle_random_2",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -3.5, 0], "linear_drag_coefficient": 0.8},
        "minecraft:particle_appearance_billboard": billboard("0.07 + v.particle_random_3 * 0.08"),
        "minecraft:particle_appearance_tinting": {"color": {"gradient": {
            "0.0": [0.45, 0.65, 1.0, 1.0], "0.3": [0.2, 0.22, 0.3, 1.0], "1.0": [0.1, 0.11, 0.16, 0.0]}, "interpolant": age}},
    })
    # over the chest a floor leaves: light, climbing
    P["floor_won"] = particle("zt:floor_won", "particles_add", {
        "minecraft:emitter_rate_steady": {"spawn_rate": 34, "max_particles": 120},
        "minecraft:emitter_lifetime_once": {"active_time": 2.6},
        "minecraft:emitter_shape_disc": {"radius": 0.75, "surface_only": True, "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "1.0 + v.particle_random_1 * 0.8"},
        "minecraft:particle_initial_speed": "1.0 + v.particle_random_2 * 1.4",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 0.3},
        "minecraft:particle_appearance_billboard": billboard("0.1 + v.particle_random_3 * 0.08"),
        "minecraft:particle_appearance_tinting": fade([0.95, 0.95, 0.75, 1.0], [0.3, 0.6, 1.0, 0.0]),
    })
    return P


def particles():
    for name, p in souls().items():
        dump(RP, "particles/%s.particle.json" % name, p)


# =============================================================================
# Sounds, textures and names
# =============================================================================
EVOKER, WITCH = "sounds/mob/evocation_illager/", "sounds/mob/witch/"
SOUNDS = {
    # his voice: an evoker's and a witch's, brought down into a grave
    "zt.necromancer.ambient": event(several(EVOKER + "idle", (1, 2, 3), 1.0, 0.55), "hostile", 6.0, 28.0),
    "zt.necromancer.hurt": event(several(EVOKER + "hurt", (1, 2), 1.0, 0.6), "hostile", 6.0, 24.0),
    "zt.necromancer.death": event(several(EVOKER + "death", (1, 2), 1.0, 0.45), "hostile", 16.0, 64.0),
    "zt.necromancer.laugh": event([{"name": WITCH + "celebrate", "volume": 1.0, "pitch": 0.5}] + several(WITCH + "ambient", (1, 4), 1.0, 0.45),
                                  "hostile", 12.0, 48.0),
    "zt.necromancer.shoot": event([{"name": "sounds/mob/wither/shoot", "volume": 0.6, "pitch": 1.45}] + several(EVOKER + "cast", (1, 2), 1.0, 0.8),
                                  "hostile", 8.0, 32.0),
    "zt.necromancer.summon": event([{"name": EVOKER + "prepare_summon", "volume": 1.0, "pitch": 0.65}], "hostile", 10.0, 40.0),
    "zt.necromancer.vanish": event([{"name": "sounds/mob/endermen/portal", "volume": 0.8, "pitch": 0.7},
                                    {"name": "sounds/mob/endermen/portal2", "volume": 0.8, "pitch": 0.7}], "hostile", 6.0, 28.0),
    "zt.blue_orb.burst": event(several("sounds/block/conduit/attack", (1, 2, 3), 0.9, 1.25), "hostile", 6.0, 28.0),
    # the tower's own
    "zt.dungeon.wake": event([{"name": "sounds/block/beacon/activate", "volume": 1.0, "pitch": 0.55}], "block", 8.0, 32.0),
    "zt.dungeon.rise": event(several("sounds/particle/soulspeed", (1, 2, 3, 4), 1.0, 0.7), "hostile", 6.0, 24.0),
    "zt.dungeon.gate": event(several("sounds/dig/chain", (1, 2, 3, 4), 1.0, 0.6), "block", 6.0, 28.0),
    "zt.dungeon.gate_open": event([{"name": "sounds/block/trial_spawner/open_shutter", "volume": 1.0, "pitch": 0.7}], "block", 8.0, 32.0),
    "zt.dungeon.cleared": event([{"name": "sounds/block/beacon/power1", "volume": 1.0, "pitch": 1.25}], "block", 8.0, 32.0),
    "zt.dungeon.sleep": event([{"name": "sounds/block/beacon/deactivate", "volume": 1.0, "pitch": 0.6}], "block", 8.0, 32.0),
}
BLOCK_TEXTURES = ["zt_dungeon_rune_%d_%d" % (f, ph) for f in range(FLOORS) for ph in range(PHASES)] + ["zt_dungeon_rune_side", "zt_dungeon_gate"]
BLOCK_SOUNDS = {RUNE: "deepslate_bricks", GATE: "chain"}
ENTITY_SOUNDS = {
    "zt:armored_zombie": {"volume": 1.0, "pitch": [0.6, 0.75], "events": {
        "ambient": "mob.zombie.say", "hurt": "mob.zombie.hurt", "death": "mob.zombie.death",
        "step": {"sound": "step.chain", "volume": 0.25, "pitch": 0.8}}},
    "zt:armored_skeleton": {"volume": 1.0, "pitch": [0.65, 0.8], "events": {
        "ambient": "mob.skeleton.say", "hurt": {"sound": "mob.skeleton.hurt", "volume": 0.7}, "death": "mob.skeleton.death",
        "step": {"sound": "step.chain", "volume": 0.25, "pitch": 1.0}}},
    "zt:necromancer": {"volume": 1.0, "pitch": [0.95, 1.05], "events": {
        "ambient": "zt.necromancer.ambient", "hurt": "zt.necromancer.hurt", "death": {"sound": "", "volume": 0.0}}},
}
NAMES = {
    "entity.zt:armored_zombie.name": "Armored Zombie",
    "entity.zt:armored_skeleton.name": "Armored Skeleton",
    "entity.zt:necromancer.name": "Necromancer",
    "entity.zt:necromancer_corpse.name": "Necromancer",
    "entity.zt:blue_orb.name": "Blue Orb",
    "item.spawn_egg.entity.zt:armored_zombie.name": "Spawn Armored Zombie",
    "item.spawn_egg.entity.zt:armored_skeleton.name": "Spawn Armored Skeleton",
    "item.spawn_egg.entity.zt:necromancer.name": "Spawn Necromancer",
    "tile.zt:dungeon_rune.name": "Dungeon Rune",
    "tile.zt:dungeon_gate.name": "Dungeon Gate",
}


def main():
    blocks()
    undead()
    necromancer()
    particles()
    register("tower", [], BLOCK_TEXTURES, BLOCK_SOUNDS, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("dungeon tower data written")


if __name__ == "__main__":
    main()
