"""Writes the Ultima Iron Golem's behaviour and client files: the titan, the corpse that goes over like a
tower, the fist it fires and the iron it throws, and its golems (in the four Java minion ranks); with
their effects, sounds and names.

Java Titans mod (0.45) Iron Golem Titan: "Friendly unless attacked", and able to clear whole armies of
titans on its own. 100,000 HP here. It's friendly here too, till a player strikes it, one of its golems,
or a villager or golem near it: ultima_golem.js keeps the list of its foes, and tags them zt_golem_foe,
which is what its golems go by.

    python3 tools/gen_golem_data.py      (after gen_dread_staff.py: it adds to the same files)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, fade, particle  # noqa: E402
from gen_fallout_data import register, several  # noqa: E402
from gen_nuke_data import dump, event, load  # noqa: E402
from gen_omegafish_data import EFFECT_IMMUNITY, IMMUNE_CAUSES, is_family, prop_bool  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
FORMAT = "1.21.90"
HP = 100000
FOE = "zt_golem_foe"
RANKS = ("loyalist", "priest", "zealot", "templar")


def prop_int(lo, hi, default=0):
    return {"type": "int", "range": [lo, hi], "default": default, "client_sync": True}


def is_prop(name, value=True):
    return {"test": "bool_property", "domain": name, "value": value}


def spared(filters):
    return {"on_damage": {"filters": filters}, "deals_damage": "no"}


# =============================================================================
# The titan, and what's left of it
# =============================================================================
def golem():
    dark_fists = {"test": "has_equipment", "subject": "other", "domain": "hand", "value": "zt:dark_fists"}
    fists = [is_family("player"), dark_fists]
    bare = is_prop("zt:open")
    triggers = [spared(is_prop("zt:birth"))]
    triggers += [{"cause": c, "deals_damage": "no"} for c in IMMUNE_CAUSES]
    triggers += [
        spared(is_family("zt_golem")),
        # with the doors of its chest open, whatever hits it hits its core
        {"on_damage": {"filters": {"all_of": [bare] + fists}}, "damage_multiplier": 20.0},
        {"on_damage": {"filters": {"all_of": fists}}, "damage_multiplier": 5.0},
        {"on_damage": {"filters": bare}, "damage_multiplier": 4.0},
    ]
    return {"format_version": FORMAT, "minecraft:entity": {
        "description": {
            "identifier": "zt:ultima_iron_golem", "is_spawnable": True, "is_summonable": True, "spawn_category": "creature",
            "properties": {
                "zt:anim": prop_int(0, 15),
                "zt:moving": prop_bool(),
                "zt:enraged": prop_bool(),
                "zt:birth": prop_bool(False),
                "zt:grow": {"type": "float", "range": [0.0, 1.0], "default": 1.0, "client_sync": True},
                # the doors of its chest; which fists are away (1 the right, 2 the left, 3 both); how cracked it is; and
                # whether it's after somebody (its eyes turn red)
                "zt:open": prop_bool(),
                "zt:fists": prop_int(0, 3),
                "zt:cracks": prop_int(0, 3),
                "zt:angry": prop_bool(),
            },
        },
        "component_groups": {"zt:small": {"minecraft:collision_box": {"width": 1.4, "height": 2.7}}},
        "components": {
            # (no zt_ally: the other titans' blows, and their minions', are meant for it. And an iron golem: zombies and
            # everything else that hates iron golems hates it as well)
            "minecraft:type_family": {"family": ["ultima_iron_golem", "titan", "zt_golem", "irongolem", "mob"]},
            "minecraft:health": {"value": HP, "max": HP},
            "minecraft:boss": {"name": "Ultima Iron Golem", "should_darken_sky": False, "hud_range": 100},
            "minecraft:collision_box": {"width": 14.0, "height": 43.0},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:movement": {"value": 0.0},
            "minecraft:movement.basic": {},
            "minecraft:persistent": {},
            "minecraft:nameable": {"allow_name_tag_renaming": False, "always_show": False},
            "minecraft:breathable": {"breathes_air": True, "breathes_water": True, "total_supply": 15, "suffocate_time": 0},
            "minecraft:ambient_sound_interval": {"value": 10.0, "range": 10.0, "event_name": "ambient"},
            "minecraft:mob_effect_immunity": {"mob_effects": EFFECT_IMMUNITY},
            "minecraft:damage_sensor": {"triggers": triggers},
        },
        "events": {
            "zt:start_birth": {"add": {"component_groups": ["zt:small"]}},
            "zt:end_birth": {"remove": {"component_groups": ["zt:small"]}},
        },
    }}


def still(ident, families, size, extra=None, properties=None):
    """Something with no mind of its own, that the scripts put where it belongs."""
    c = {
        "minecraft:type_family": {"family": families},
        "minecraft:collision_box": {"width": size, "height": size},
        "minecraft:physics": {"has_gravity": False, "has_collision": False},
        "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
        "minecraft:knockback_resistance": {"value": 1.0},
        "minecraft:fire_immune": {},
        "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
    }
    c.update(extra or {})
    d = {"identifier": ident, "is_spawnable": False, "is_summonable": True}
    if properties:
        d["properties"] = properties
    return {"format_version": FORMAT, "minecraft:entity": {"description": d, "components": c, "events": {}}}


def corpse():
    return still("zt:ultima_iron_golem_corpse", ["zt_ally", "zt_golem", "inanimate"], 0.5, {
        "minecraft:health": {"value": 1, "max": 1}, "minecraft:persistent": {}, "minecraft:nameable": {"allow_name_tag_renaming": False}})


def fist():
    """It's hit as anything else is (the health is only there for that): nothing hurts it, but it's knocked back where it came from."""
    return still("zt:iron_fist", ["zt_golem", "inanimate"], 6.0, {"minecraft:health": {"value": 100, "max": 100}}, {
        "zt:home": prop_bool(), "zt:held": prop_bool(),
        "zt:pitch": {"type": "int", "range": [-90, 90], "default": 0, "client_sync": True}})


# =============================================================================
# Its golems
# =============================================================================
def minion():
    def tier(variant, hp, speed, damage, extra=None):
        g = {"minecraft:variant": {"value": variant}, "minecraft:health": {"value": hp, "max": hp},
             "minecraft:movement": {"value": speed}, "minecraft:attack": {"damage": {"range_min": damage[0], "range_max": damage[1]}}}
        g.update(extra or {})
        return g

    other = {"test": "is_family", "subject": "other", "operator": "!=", "value": "zt_golem"}
    foe = {"test": "has_tag", "subject": "other", "value": FOE}
    return {"format_version": FORMAT, "minecraft:entity": {
        "description": {
            "identifier": "zt:iron_golem_minion", "is_spawnable": True, "is_summonable": True, "spawn_category": "creature",
            "properties": {"zt:casting": prop_bool()},
        },
        "component_groups": {
            "zt:loyalist": tier(0, 100, 0.25, (7, 18)),
            "zt:priest": tier(1, 120, 0.25, (5, 12)),
            "zt:zealot": tier(2, 100, 0.36, (9, 21)),
            "zt:templar": tier(3, 250, 0.27, (12, 26), {"minecraft:scale": {"value": 1.2}}),
        },
        "components": {
            "minecraft:type_family": {"family": ["iron_golem_minion", "zt_golem", "irongolem", "mob"]},
            "minecraft:variant": {"value": 0},
            "minecraft:health": {"value": 100, "max": 100},
            "minecraft:movement": {"value": 0.25},
            "minecraft:attack": {"damage": {"range_min": 7, "range_max": 18}},
            "minecraft:collision_box": {"width": 1.4, "height": 2.9},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:physics": {},
            "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
            "minecraft:movement.basic": {},
            "minecraft:jump.static": {},
            "minecraft:nameable": {},
            "minecraft:navigation.walk": {"can_path_over_water": False, "avoid_water": True, "avoid_damage_blocks": True},
            "minecraft:despawn": {"despawn_from_distance": {}},
            "minecraft:experience_reward": {"on_death": "query.last_hit_by_player ? 5 : 0"},
            "minecraft:loot": {"table": "loot_tables/entities/iron_golem_minion.json"},
            "minecraft:damage_sensor": {"triggers": [
                spared(is_family("zt_golem")),
                {"cause": "fall", "deals_damage": "no"},
                {"cause": "drowning", "deals_damage": "no"},
                {"cause": "lightning", "deals_damage": "no"},
            ]},
            "minecraft:behavior.float": {"priority": 0},
            "minecraft:behavior.hurt_by_target": {"priority": 1, "entity_types": [{"filters": other}]},
            "minecraft:behavior.nearest_attackable_target": {
                "priority": 2, "must_see": False, "reselect_targets": True, "within_radius": 32,
                "entity_types": [
                    # (whoever its titan has marked, wherever they hide; and like any iron golem, everything it sees that hunts villagers, but creepers)
                    {"filters": {"all_of": [{"any_of": [is_family("player"), is_family("zt_player")]}, foe]}, "max_dist": 40, "must_see": False},
                    {"filters": {"all_of": [is_family("monster"), other,
                                            {"test": "is_family", "subject": "other", "operator": "!=", "value": "creeper"},
                                            {"test": "is_family", "subject": "other", "operator": "!=", "value": "titan"}]}, "max_dist": 24, "must_see": True},
                ],
            },
            "minecraft:behavior.melee_attack": {"priority": 3, "speed_multiplier": 1.2, "track_target": True},
            "minecraft:behavior.random_stroll": {"priority": 6, "speed_multiplier": 0.6, "xz_dist": 16},
            "minecraft:behavior.look_at_player": {"priority": 7, "look_distance": 8},
            "minecraft:behavior.random_look_around": {"priority": 7},
        },
        "events": {
            "minecraft:entity_spawned": {"randomize": [
                {"weight": w, "add": {"component_groups": ["zt:" + r]}} for r, w in zip(RANKS, (60, 20, 15, 5))]},
            **{"zt:as_" + r: {"add": {"component_groups": ["zt:" + r]}} for r in RANKS},
        },
    }}


def minion_loot():
    def some(name, lo, hi):
        return {"rolls": 1, "entries": [{"type": "item", "name": name, "weight": 1,
                                         "functions": [{"function": "set_count", "count": {"min": lo, "max": hi}}]}]}

    return {"pools": [some("minecraft:iron_ingot", 1, 3), some("minecraft:poppy", 0, 1)]}


# =============================================================================
# What's seen of them
# =============================================================================
ANIMS = ["pose", "idle", "walk", "uppercut", "hammer", "stomp", "rocket", "rocket_both", "magnet", "hail", "repair", "stun", "cyclone", "call",
         "awaken", "birth", "leap"]
SKINS = {"skin_%d" % i: "textures/entity/ultima_golem/golem_%d" % i for i in range(4)}


def client(ident, geometry, textures, controller, animations, animate, scale=None, egg=None, material="entity_emissive_alpha"):
    d = {
        "identifier": ident,
        "materials": {"default": material},
        "textures": textures,
        "geometry": {"default": geometry},
        "scripts": {"animate": animate},
        "animations": animations,
        "render_controllers": [controller],
    }
    if scale:
        d["scripts"] = {"scale": scale, "should_update_bones_and_effects_offscreen": "1.0", "should_update_effects_offscreen": "1.0", **d["scripts"]}
    if egg:
        d["spawn_egg"] = {"texture": egg}
    return {"format_version": "1.10.0", "minecraft:client_entity": {"description": d}}


def clients():
    A = "animation.zt.ultima_golem."
    dump(RP, "entity/ultima_iron_golem.entity.json", client(
        "zt:ultima_iron_golem", "geometry.zt.ultima_golem", SKINS, "controller.render.zt.ultima_golem",
        {**{n: A + n for n in ANIMS}, "controller": "controller.animation.zt.ultima_golem.main"}, ["controller"],
        "1.0 + 15.0 * q.property('zt:grow')", "zt_ultima_iron_golem_egg"))
    dump(RP, "entity/ultima_iron_golem_corpse.entity.json", client(
        "zt:ultima_iron_golem_corpse", "geometry.zt.ultima_golem", SKINS, "controller.render.zt.ultima_golem_corpse",
        {"death": A + "death"}, ["death"], "16.0"))
    dump(RP, "entity/iron_fist.entity.json", client(
        "zt:iron_fist", "geometry.zt.iron_fist", {"default": "textures/entity/ultima_golem/fist"}, "controller.render.zt.iron_fist",
        {"fly": "animation.zt.iron_fist.fly"}, ["fly"], "16.0"))
    dump(RP, "entity/iron_lump.entity.json", client(
        "zt:iron_lump", "geometry.zt.iron_lump", {"default": "textures/entity/ultima_golem/lump"}, "controller.render.zt.iron_fist",
        {"tumble": "animation.zt.iron_lump.tumble"}, ["tumble"], "16.0"))
    M = "animation.zt.iron_golem_minion."
    dump(RP, "entity/iron_golem_minion.entity.json", client(
        "zt:iron_golem_minion", "geometry.zt.iron_golem_minion", {r: "textures/entity/iron_golem_minion/" + r for r in RANKS},
        "controller.render.zt.iron_golem_minion", {n: M + n for n in ("look", "walk", "strike", "cast")},
        ["look", "walk", {"strike": "!q.property('zt:casting')"}, {"cast": "q.property('zt:casting')"}], None, "zt_iron_golem_minion_egg"))


def render_controllers():
    path = "render_controllers/zt.render_controllers.json"
    data = load(RP, path)
    rc = data["render_controllers"]
    skins = {"textures": {"Array.skins": ["Texture.skin_%d" % i for i in range(4)]}}
    plain = {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}]}
    red = "q.property('zt:angry') || q.property('zt:enraged')"
    # (its arms end at the wrist while a fist is away)
    rc["controller.render.zt.ultima_golem"] = {
        "arrays": skins, **plain, "textures": ["Array.skins[math.clamp(q.property('zt:cracks'), 0, 3)]"],
        "part_visibility": [{"*": True}, {"rightFist": "math.mod(q.property('zt:fists'), 2) < 0.5"}, {"leftFist": "q.property('zt:fists') < 1.5"},
                            {"eyes": "!(%s)" % red}, {"eyes_hot": red}]}
    # dead, its fire goes out, as it comes down
    rc["controller.render.zt.ultima_golem_corpse"] = {
        "arrays": skins, **plain, "textures": ["Array.skins[q.life_time < 5.5 ? 3 : 2]"],
        "part_visibility": [{"*": True}, {"eyes": "q.life_time < 2.5"}, {"eyes_hot": False}]}
    rc["controller.render.zt.iron_fist"] = {**plain, "textures": ["Texture.default"]}
    rc["controller.render.zt.iron_golem_minion"] = {
        "arrays": {"textures": {"Array.skins": ["Texture." + r for r in RANKS]}}, **plain, "textures": ["Array.skins[q.variant]"],
        "part_visibility": [{"*": True}, {"priest*": "q.variant == 1"}, {"zealot*": "q.variant == 2"}, {"templar*": "q.variant == 3"}]}
    dump(RP, path, data)


# =============================================================================
# Effects
# =============================================================================
def particles():
    age = "v.particle_age / v.particle_lifetime"
    once = {"minecraft:emitter_lifetime_once": {"active_time": 0.05}}
    P = {}
    # a ring on the ground where something heavy is about to come down (variable.radius)
    P["target_ring"] = particle("zt:target_ring", "particles_blend", {
        "minecraft:emitter_rate_instant": {"num_particles": 1}, **once,
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.35},
        "minecraft:particle_appearance_billboard": {
            "size": ["v.radius * (1.25 - 0.25 * math.min(1, v.particle_age * 5))", "v.radius * (1.25 - 0.25 * math.min(1, v.particle_age * 5))"],
            "facing_camera_mode": "emitter_transform_xz", "uv": {"texture_width": 64, "texture_height": 64, "uv": [0, 0], "uv_size": [64, 64]}},
        "minecraft:particle_appearance_tinting": {"color": {"gradient": {
            "0.0": [1, 0.62, 0.2, 0.2], "0.2": [1, 0.55, 0.16, 0.9], "0.9": [1, 0.18, 0.08, 1.0], "1.0": [1, 0.18, 0.08, 0.0]}, "interpolant": age}},
    }, texture="textures/particle/zt_warning_ring")
    # filings drawn in to it from all round (variable.radius: from how far)
    P["magnet"] = particle("zt:magnet", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 34}, **once,
        "minecraft:emitter_shape_disc": {"offset": [0, "v.emitter_random_1 * 3", 0], "radius": "v.radius", "surface_only": False, "plane_normal": "y",
                                         "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.45 + v.particle_random_1 * 0.35"},
        "minecraft:particle_initial_speed": "v.radius * 0.7",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 6, 0]},
        "minecraft:particle_appearance_billboard": billboard("(0.1 + v.particle_random_3 * 0.16) * math.min(1, v.particle_age * 8)", 16),
        "minecraft:particle_appearance_tinting": fade([0.75, 0.86, 1.0, 1.0], [0.35, 0.55, 1.0, 0.0]),
    }, texture="textures/particle/zt_spark")
    # the wind of it whirling round (variable.radius)
    turn = "v.particle_random_1 * 360 - v.particle_age * 700"
    out = "v.radius * (0.35 + v.particle_random_2 * 0.65)"
    P["cyclone"] = particle("zt:cyclone", "particles_blend", {
        "minecraft:emitter_rate_instant": {"num_particles": 44}, **once,
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.5 + v.particle_random_3 * 0.3"},
        "minecraft:particle_motion_parametric": {"relative_position": [
            "math.cos(%s) * %s" % (turn, out), "0.5 + v.particle_random_4 * 24 + v.particle_age * 3", "math.sin(%s) * %s" % (turn, out)]},
        "minecraft:particle_appearance_billboard": {
            "size": ["1.1 + v.particle_random_3 * 1.2", "1.1 + v.particle_random_3 * 1.2"], "facing_camera_mode": "lookat_xyz",
            "uv": {"texture_width": 64, "texture_height": 16, "flipbook": {
                "base_UV": [0, 0], "size_UV": [16, 16], "step_UV": [16, 0], "frames_per_second": 6, "max_frame": 4, "stretch_to_lifetime": True,
                "loop": False}}},
        "minecraft:particle_appearance_tinting": {"color": {"gradient": {
            "0.0": [0.75, 0.74, 0.7, 0.0], "0.2": [0.72, 0.7, 0.66, 0.6], "1.0": [0.6, 0.58, 0.54, 0.0]}, "interpolant": age}},
    }, texture="textures/particle/zt_smoke")
    # broken iron
    P["iron_chips"] = particle("zt:iron_chips", "particles_alpha", {
        "minecraft:emitter_rate_instant": {"num_particles": 26}, **once,
        "minecraft:emitter_shape_sphere": {"radius": 1.2, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.8 + v.particle_random_1 * 0.9"},
        "minecraft:particle_initial_speed": "4 + v.particle_random_2 * 7",
        "minecraft:particle_initial_spin": {"rotation": "v.particle_random_3 * 360", "rotation_rate": "(v.particle_random_4 - 0.5) * 900"},
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 0.7, "linear_acceleration": [0, -16, 0]},
        "minecraft:particle_motion_collision": {"collision_radius": 0.1, "coefficient_of_restitution": 0.3, "collision_drag": 5},
        "minecraft:particle_appearance_billboard": billboard("0.14 + v.particle_random_3 * 0.22", 16),
        "minecraft:particle_appearance_tinting": {"color": ["0.62 + v.particle_random_1 * 0.25", "0.6 + v.particle_random_1 * 0.25",
                                                            "0.58 + v.particle_random_1 * 0.24", 1.0]},
        "minecraft:particle_appearance_lighting": {},
    }, texture="textures/particle/zt_spark")
    # what a flying fist leaves behind it: fire, that turns to smoke
    P["fist_trail"] = particle("zt:fist_trail", "particles_blend", {
        "minecraft:emitter_rate_instant": {"num_particles": 5}, **once,
        "minecraft:emitter_shape_sphere": {"radius": 1.6, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.5 + v.particle_random_1 * 0.6"},
        "minecraft:particle_initial_speed": "0.4 + v.particle_random_2",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 1.2, 0], "linear_drag_coefficient": 1.0},
        "minecraft:particle_appearance_billboard": {
            "size": ["0.9 + v.particle_random_3 * 0.8 + v.particle_age", "0.9 + v.particle_random_3 * 0.8 + v.particle_age"],
            "facing_camera_mode": "lookat_xyz", "uv": {"texture_width": 64, "texture_height": 16, "flipbook": {
                "base_UV": [0, 0], "size_UV": [16, 16], "step_UV": [16, 0], "frames_per_second": 6, "max_frame": 4, "stretch_to_lifetime": True,
                "loop": False}}},
        "minecraft:particle_appearance_tinting": {"color": {"gradient": {
            "0.0": [1.0, 0.72, 0.28, 0.9], "0.25": [1.0, 0.42, 0.12, 0.8], "0.5": [0.4, 0.38, 0.36, 0.55], "1.0": [0.3, 0.3, 0.3, 0.0]},
            "interpolant": age}},
    }, texture="textures/particle/zt_smoke")
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


# =============================================================================
# Sounds and names
# =============================================================================
G, MACE, SPAWNER = "sounds/mob/irongolem/", "sounds/item/mace/", "sounds/block/trial_spawner/"


def one(name, volume=1.0, pitch=1.0):
    return [{"name": name, "volume": volume, "pitch": pitch}]


SOUNDS = {
    # iron and more iron: an iron golem's own sounds, anvils and chains, as low as they'll go
    "zt.golem.ambient": event(several(G + "crack", (1, 2), 0.7, 0.35) + several("sounds/dig/chain", (1, 2, 3), 0.8, 0.35), "neutral", 16.0, 72.0),
    "zt.golem.hurt": event(several(G + "hit", (1, 2, 3, 4), 1.0, 0.45), "neutral", 16.0, 96.0),
    "zt.golem.death": event(one(G + "death", 1.0, 0.35), "neutral", 32.0, 224.0),
    "zt.golem.roar": event(several("sounds/mob/ravager/roar", (1, 2, 3, 4), 1.0, 0.42) + one(G + "death", 1.0, 0.45), "neutral", 32.0, 192.0),
    "zt.golem.angry": event(one("sounds/mob/warden/roar_1", 0.7, 0.7), "neutral", 16.0, 64.0),
    "zt.golem.step": event(several(G + "walk", (1, 2, 3, 4), 1.0, 0.35) + several("sounds/mob/warden/step_", (1, 2, 3, 4), 1.0, 0.45), "neutral", 16.0, 112.0),
    "zt.golem.creak": event(one("sounds/block/creaking_heart/break", 0.8, 0.4) + several(G + "crack", (1, 2), 0.9, 0.42), "neutral", 16.0, 80.0),
    "zt.golem.clang": event(one("sounds/random/anvil_land", 0.8, 0.55) + one("sounds/random/anvil_land", 0.8, 0.45), "neutral", 24.0, 144.0),
    "zt.golem.throw": event(one(G + "throw", 1.0, 0.45), "neutral", 20.0, 112.0),
    "zt.golem.dig": event(several("sounds/dig/stone", (1, 2, 3, 4), 1.0, 0.45) + several(MACE + "smash_ground", (1, 2, 3, 4), 1.0, 0.6), "neutral", 24.0, 128.0),
    "zt.golem.door": event(one("sounds/random/anvil_break", 0.9, 0.5) + one("sounds/block/vault/open_shutter", 1.0, 0.45), "neutral", 24.0, 144.0),
    "zt.golem.clap": event(several("sounds/ambient/weather/thunder", (1, 2, 3), 1.0, 0.75), "neutral", 32.0, 224.0),
    "zt.golem.magnet": event(several("sounds/block/conduit/attack", (1, 2, 3), 1.0, 0.45), "neutral", 20.0, 112.0),
    "zt.golem.whirl": event(several("sounds/mob/breeze/whirl", (1, 2, 3, 4, 5), 1.0, 0.45), "neutral", 20.0, 112.0),
    "zt.golem.lump": event(one("sounds/random/anvil_land", 0.7, 0.8) + several("sounds/random/explode", (1, 2, 3, 4), 0.6, 0.9), "neutral", 12.0, 72.0),
    "zt.golem.rocket": event(one("sounds/fireworks/launch1", 1.0, 0.4) + several("sounds/random/explode", (1, 2), 0.9, 0.7), "neutral", 24.0, 144.0),
    "zt.golem.mend": event(one(G + "repair", 0.9, 0.6), "neutral", 16.0, 80.0),
    "zt.golem.crack": event(several(G + "crack", (1, 2), 1.0, 0.4) + several(G + "crack", (1, 2), 1.0, 0.5), "neutral", 20.0, 112.0),
}
ENTITY_SOUNDS = {
    "zt:ultima_iron_golem": {"volume": 1.0, "pitch": 1.0, "events": {
        "ambient": "zt.golem.ambient", "hurt": "zt.golem.hurt", "death": "zt.golem.death"}},
    "zt:iron_golem_minion": {"volume": 1.0, "pitch": [0.8, 1.0], "events": {
        "hurt": "mob.irongolem.hit", "death": "mob.irongolem.death", "attack": "mob.irongolem.throw",
        "step": {"sound": "mob.irongolem.walk", "volume": 0.7, "pitch": 1.0}}},
}
NAMES = {
    "entity.zt:ultima_iron_golem.name": "Ultima Iron Golem",
    "entity.zt:ultima_iron_golem_corpse.name": "Fallen Ultima Iron Golem",
    "entity.zt:iron_golem_minion.name": "Iron Golem Minion",
    "entity.zt:iron_fist.name": "Rocket Fist",
    "entity.zt:iron_lump.name": "Falling Iron",
    "item.spawn_egg.entity.zt:ultima_iron_golem.name": "Spawn Ultima Iron Golem",
    "item.spawn_egg.entity.zt:iron_golem_minion.name": "Spawn Iron Golem Minion",
}


def main():
    dump(BP, "entities/ultima_iron_golem.json", golem())
    dump(BP, "entities/ultima_iron_golem_corpse.json", corpse())
    dump(BP, "entities/iron_fist.json", fist())
    dump(BP, "entities/iron_lump.json", still("zt:iron_lump", ["zt_golem", "inanimate"], 0.5))
    dump(BP, "entities/iron_golem_minion.json", minion())
    dump(BP, "loot_tables/entities/iron_golem_minion.json", minion_loot())
    clients()
    render_controllers()
    particles()
    register("golem", ["zt_ultima_iron_golem_egg", "zt_iron_golem_minion_egg"], [], {}, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("golem data written")


if __name__ == "__main__":
    main()
