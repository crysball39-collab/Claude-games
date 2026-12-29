"""Writes the data of what lives in the fallout, and of what keeps it out (gen_fallout_art.py
draws the art; radiation.js and shelter.js run it):

  Radioactive Skeleton   its bow looses arrows that pierce a Hazmat suit (High radiation)
  Radioactive Creeper    blows up and leaves High radiation for ten blocks round
  Nuclear bunker         Metal (walls), Tiling (floors and ceilings) and Blast Doors, plain and
                         reinforced: no nuke turns them to ash, and a room closed in by them
                         keeps radiation out (shelter.js works out whether one is)

    python3 tools/gen_fallout_data.py      (after gen_nuke_data.py)
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, particle, pickaxe_pool, with_instance  # noqa: E402
from gen_glowite_data import (DOOR_FORMAT, PICK, block, box, bs, client_mob, cube, fade, full, geo,  # noqa: E402
                              loot, mat, rotations, shaped, state)
from gen_nuke_data import (ENTITY_FORMAT, SMOKE, drifting, dump, event, int_prop, is_family, item,  # noqa: E402
                           load)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")


# =============================================================================
# The mobs
# =============================================================================
def drop(name, lo, hi):
    return {"rolls": 1, "entries": [{"type": "item", "name": name, "weight": 1, "functions": [
        {"function": "set_count", "count": {"min": lo, "max": hi}},
        {"function": "looting_enchant", "count": {"min": 0, "max": 1}}]}]}


def rare_drop(name, chance):
    return {"rolls": 1, "conditions": [{"condition": "killed_by_player"},
                                       {"condition": "random_chance_with_looting", "chance": chance, "looting_multiplier": 0.02}],
            "entries": [{"type": "item", "name": name, "weight": 1}]}


def walker(health, families, table, speed, xp, height=1.9, width=0.6):
    """What every walking monster here has: it chases players (and golems and villagers), and
    neither the sun nor fire harms the ones that glow."""
    return {
        "minecraft:type_family": {"family": families + ["monster", "mob"]},
        "minecraft:health": {"value": health, "max": health},
        "minecraft:movement": {"value": speed},
        "minecraft:collision_box": {"width": width, "height": height},
        "minecraft:physics": {},
        "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
        "minecraft:movement.basic": {},
        "minecraft:jump.static": {},
        "minecraft:can_climb": {},
        "minecraft:nameable": {},
        "minecraft:follow_range": {"value": 35, "max": 35},
        "minecraft:navigation.walk": {"can_path_over_water": True, "can_pass_doors": True, "avoid_water": True},
        "minecraft:despawn": {"despawn_from_distance": {}},
        "minecraft:experience_reward": {"on_death": "query.last_hit_by_player ? %d : 0" % xp},
        "minecraft:loot": {"table": table},
        "minecraft:conditional_bandwidth_optimization": {},
        "minecraft:behavior.float": {"priority": 0},
        "minecraft:behavior.hurt_by_target": {"priority": 1},
        "minecraft:behavior.nearest_attackable_target": {
            "priority": 2, "must_see": True, "reselect_targets": True, "within_radius": 25, "entity_types": [
                {"filters": {"any_of": [is_family("player"), is_family("irongolem"), is_family("snowgolem")]}, "max_dist": 35},
                {"filters": {"any_of": [is_family("villager"), is_family("wandering_trader")]}, "max_dist": 35}]},
        "minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 1.0},
        "minecraft:behavior.look_at_player": {"priority": 8, "look_distance": 8},
        "minecraft:behavior.random_look_around": {"priority": 9},
    }


def bow_shot(ident, families, power=1.6):
    """What a bow looses: the script swaps it, as it's fired, for the arrow it flies itself."""
    return {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": ident, "is_spawnable": False, "is_summonable": True},
        "components": {
            "minecraft:type_family": {"family": ["projectile"] + list(families)},
            "minecraft:collision_box": {"width": 0.25, "height": 0.25},
            "minecraft:physics": {},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": True},
            "minecraft:projectile": {
                "on_hit": {"remove_on_hit": {}}, "power": power, "gravity": 0.0, "inertia": 1.0, "liquid_inertia": 1.0,
                "anchor": 1, "offset": [0, -0.1, 0], "uncertainty_base": 3, "uncertainty_multiplier": 1,
            },
        },
        "events": {},
    }}


BOW_ATTACK = {"priority": 3, "attack_interval": {"min": 1.5, "max": 2.5}, "attack_range": {"min": 0.0, "max": 16.0}}


def skeleton():
    c = walker(24, ["skeleton", "radioactive", "undead"], "loot_tables/entities/radioactive_skeleton.json", 0.25, 8)
    c.update({
        "minecraft:fire_immune": {},
        "minecraft:breathable": {"breathes_air": True, "breathes_water": True, "total_supply": 15, "suffocate_time": 0},
        "minecraft:shooter": {"def": "zt:radioactive_shot"},
        "minecraft:equipment": {"table": "loot_tables/entities/radioactive_skeleton_gear.json"},
        "minecraft:behavior.ranged_attack": BOW_ATTACK,
    })
    dump(BP, "entities/radioactive_skeleton.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:radioactive_skeleton", "is_spawnable": True, "is_summonable": True, "spawn_category": "monster"},
        "components": c, "events": {}}})
    dump(BP, "entities/radioactive_shot.json", bow_shot("zt:radioactive_shot", ["radioactive"]))
    dump(BP, "entities/radioactive_arrow.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:radioactive_arrow", "is_spawnable": False, "is_summonable": True, "properties": {
            "zt:yaw": int_prop(-180, 180), "zt:pitch": int_prop(-90, 90)}},
        **drifting(["radioactive_arrow", "inanimate"], 6, (0.3, 0.3))}})
    dump(BP, "loot_tables/entities/radioactive_skeleton.json", {"pools": [
        drop("minecraft:bone", 0, 2), drop("minecraft:arrow", 0, 2), rare_drop("minecraft:glowstone_dust", 0.12)]})
    dump(BP, "loot_tables/entities/radioactive_skeleton_gear.json", {"pools": [
        {"rolls": 1, "entries": [{"type": "item", "name": "minecraft:bow", "weight": 1}]}]})


def creeper():
    """Vanilla's creeper, but tougher; radiation.js hears it blow up."""
    def explode(power):
        return {"minecraft:explode": {"causes_fire": False, "fuse_lit": True, "power": power,
                                      "destroy_affected_by_griefing": True, "fuse_length": 1.5}}

    forced = {"minecraft:on_target_escape": {}, "minecraft:target_nearby_sensor": {}}
    charged = {"test": "has_component", "value": "minecraft:is_charged"}
    plain = {"test": "has_component", "operator": "!=", "value": "minecraft:is_charged"}

    def add(*groups):
        return {"component_groups": list(groups)}
    c = walker(24, ["creeper", "radioactive"], "loot_tables/entities/radioactive_creeper.json", 0.22, 8, 1.8)
    c.update({
        "minecraft:attack": {"damage": 3},
        "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0},
        "minecraft:hurt_on_condition": {"damage_conditions": [{"filters": {"test": "in_lava", "subject": "self"},
                                                               "cause": "lava", "damage_per_tick": 4}]},
        "minecraft:damage_sensor": {"triggers": [
            {"cause": "lightning", "on_damage": {"event": "minecraft:become_charged"}, "deals_damage": "no"}]},
        "minecraft:behavior.swell": {"priority": 2, "start_distance": 2.5, "stop_distance": 6},
        "minecraft:behavior.avoid_mob_type": {"priority": 3, "entity_types": [
            {"filters": {"any_of": [is_family("ocelot"), is_family("cat")]}, "max_dist": 6, "sprint_speed_multiplier": 1.2}]},
        "minecraft:behavior.melee_attack": {"priority": 4, "speed_multiplier": 1.25, "reach_multiplier": 0},
        "minecraft:target_nearby_sensor": {
            "inside_range": 2.5, "outside_range": 6, "must_see": True,
            "on_inside_range": {"event": "minecraft:start_exploding", "target": "self"},
            "on_outside_range": {"event": "minecraft:stop_exploding", "target": "self"},
            "on_vision_lost_inside_range": {"event": "minecraft:stop_exploding", "target": "self"}},
        "minecraft:on_target_escape": {"event": "minecraft:stop_exploding", "target": "self"},
        # flint and steel lights it, as it does any creeper
        "minecraft:interact": {"interactions": [{
            "on_interact": {"filters": {"all_of": [
                is_family("player"),
                {"test": "has_equipment", "subject": "other", "domain": "hand", "value": "flint_and_steel"},
                {"test": "has_component", "operator": "!=", "value": "minecraft:explode"}]},
                "event": "minecraft:start_exploding_forced", "target": "self"},
            "hurt_item": 1, "swing": True, "play_sounds": "ignite", "interact_text": "action.interact.creeper"}]},
    })
    dump(BP, "entities/radioactive_creeper.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:radioactive_creeper", "is_spawnable": True, "is_summonable": True, "spawn_category": "monster"},
        "component_groups": {
            "minecraft:charged_creeper": {"minecraft:is_charged": {}},
            "minecraft:exploding": explode(3), "minecraft:charged_exploding": explode(6),
            "minecraft:forced_exploding": {**explode(3), **forced}, "minecraft:forced_charged_exploding": {**explode(6), **forced},
        },
        "components": c,
        "events": {
            "minecraft:become_charged": {"add": add("minecraft:charged_creeper"), "remove": add("minecraft:exploding")},
            "minecraft:start_exploding": {"sequence": [{"filters": plain, "add": add("minecraft:exploding")},
                                                       {"filters": charged, "add": add("minecraft:charged_exploding")}]},
            "minecraft:start_exploding_forced": {"sequence": [{"filters": plain, "add": add("minecraft:forced_exploding")},
                                                              {"filters": charged, "add": add("minecraft:forced_charged_exploding")}]},
            "minecraft:stop_exploding": {"remove": add("minecraft:exploding", "minecraft:charged_exploding")},
        }}})
    dump(BP, "loot_tables/entities/radioactive_creeper.json", {"pools": [
        drop("minecraft:gunpowder", 0, 2), rare_drop("minecraft:glowstone_dust", 0.12)]})


def client_files():
    dump(RP, "entity/radioactive_skeleton.entity.json", client_mob(
        "zt:radioactive_skeleton", "zt_radioactive_skeleton", "geometry.zt.radioactive_skeleton", ("#8f9a62", "#78ff5a"),
        {"skeleton_attack": "animation.skeleton.attack"},
        [{"skeleton_attack": "controller.animation.skeleton.attack"}]))
    for ident in ("zt:radioactive_shot", "zt:radioactive_arrow"):
        flown = ident == "zt:radioactive_arrow"
        dump(RP, "entity/%s.entity.json" % ident.split(":")[1], {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
            "identifier": ident,
            "materials": {"default": "entity_emissive_alpha"},
            "textures": {"default": "textures/entity/zt_radioactive_arrow"},
            "geometry": {"default": "geometry.zt.radioactive_arrow"},
            "scripts": {"animate": ["controller"]},
            "animations": {"spin": "animation.zt.radioactive_arrow." + ("face" if flown else "still"),
                           "controller": "controller.animation.zt.spore_bullet"},
            "particle_effects": {"trail": "zt:radiation_trail"},
            "render_controllers": ["controller.render.zt.glowite_default"],
        }}})
    # it points the way it flies (the script says which way that is)
    dump(RP, "animations/fallout.animation.json", {"format_version": "1.10.0", "animations": {
        "animation.zt.radioactive_arrow.face": {"loop": True, "bones": {"root": {"rotation": [
            "q.property('zt:pitch')", "(q.property('zt:yaw') - q.body_y_rotation)", 0]}}},
        "animation.zt.radioactive_arrow.still": {"loop": True, "bones": {"root": {"rotation": [0, 0, 0]}}},
    }})
    a = "animation.creeper."
    ca = "controller.animation.creeper."
    dump(RP, "entity/radioactive_creeper.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:radioactive_creeper",
        "materials": {"default": "entity_emissive_alpha", "charged": "charged_creeper"},
        "textures": {"default": "textures/entity/zt_radioactive_creeper", "charged": "textures/entity/creeper/creeper_armor"},
        "geometry": {"default": "geometry.zt.radioactive_creeper", "charged": "geometry.creeper.charged.v1.8"},
        "spawn_egg": {"base_color": "#1b2a16", "overlay_color": "#78ff5a"},
        "scripts": {"pre_animation": [
            "variable.wobble = Math.sin(query.swell_amount * 5730) * query.swell_amount * 0.01 + 1.0;",
            "variable.swelling_scale1 = (Math.pow(Math.clamp(query.swell_amount, 0.0, 1.0), 4.0) * 0.4 + 1.0) * variable.wobble;",
            "variable.swelling_scale2 = (Math.pow(Math.clamp(query.swell_amount, 0.0, 1.0), 4.0) * 0.1 + 1.0) / variable.wobble;",
            "variable.leg_rot = Math.cos(query.modified_distance_moved * 38.17326) * 80.22 * query.modified_move_speed;",
            "variable.flash = Math.mod(Math.Round(query.swell_amount * 10.0), 2.0);",
        ], "animate": ["creeper_head_controller", "creeper_legs_controller", "creeper_swelling_controller"]},
        "animations": {"creeper_head": "animation.common.look_at_target", "creeper_legs": a + "legs", "creeper_swelling": a + "swelling",
                       "creeper_head_controller": ca + "head", "creeper_legs_controller": ca + "legs",
                       "creeper_swelling_controller": ca + "swelling"},
        "render_controllers": ["controller.render.creeper", {"controller.render.creeper_armor": "query.is_powered"}],
    }}})


# =============================================================================
# The bunker's blocks (shelter.js knows them by these ids)
# =============================================================================
METAL, TILING, DOOR = "zt:bunker_metal", "zt:bunker_tiling", "zt:blast_door"
R_METAL, R_TILING, R_DOOR = "zt:reinforced_bunker_metal", "zt:reinforced_bunker_tiling", "zt:reinforced_blast_door"
# the door's panel, by how it stands: (origin, size)
PANELS = {"closed": ((-8, 0, 4), (16, 16, 4)), "open_l": ((-8, 0, -8), (4, 16, 16)), "open_r": ((4, 0, -8), (4, 16, 16))}


def wheel(half, face):
    """Half of the wheel on a door (half 0: the lower half of it, at the top of the door's lower
    block; 1: the rest, at the foot of the upper block), on one of a panel's faces: where its
    plane is, which way it stands out, and whether the panel runs along x or z."""
    axis, plane, outward = face
    base = 0 if half else 16
    up = 1 if half else -1
    parts = [((-1, 0), (2, 2)), ((-4, 0), (1, 4)), ((3, 0), (1, 4)), ((-3, 4), (6, 1)), ((-0.5, 2), (1, 2)), ((-3, 0), (2, 0.5)), ((1, 0), (2, 0.5))]
    out = []
    for (a, h), (w, t) in parts:
        y = base + h if up > 0 else base - h - t
        depth = 1.2 if (a, h) == (-1, 0) else 0.8
        lo = plane if outward > 0 else plane - depth
        origin, size = ((a, y, lo), (w, t, depth)) if axis == "x" else ((lo, y, a), (depth, t, w))
        # (it takes its colour from anywhere in its own texture)
        c = cube(origin, size, uv={f: ([4, 4], [4, 4]) for f in ("north", "south", "east", "west", "up", "down")})
        out.append(with_instance(c, "wheel"))
    return out


def door_model():
    full_face = {"north": ([0, 0], [16, 16]), "south": ([16, 0], [-16, 16])}
    edge = {f: ([0, 0], [4, 16]) for f in ("east", "west")}
    edge.update({f: ([0, 5], [16, 4]) for f in ("up", "down")})
    side_face = {"east": ([0, 0], [16, 16]), "west": ([16, 0], [-16, 16])}
    side_edge = {f: ([0, 0], [4, 16]) for f in ("north", "south")}
    side_edge.update({f: ([5, 0], [4, 16]) for f in ("up", "down")})
    faces = {"closed": [("x", 4, -1), ("x", 8, 1)], "open_l": [("z", -4, 1)], "open_r": [("z", 4, -1)]}
    bones = []
    for name, (o, s) in PANELS.items():
        bones.append((name, [cube(o, s, uv={**full_face, **edge} if name == "closed" else {**side_face, **side_edge})]))
        for half in (0, 1):
            bones.append(("%s_wheel_%d" % (name, half), [c for f in faces[name] for c in wheel(half, f)]))
    dump(RP, "models/blocks/bunker.geo.json", {"format_version": "1.21.0", "minecraft:geometry": [geo("geometry.zt.blast_door", bones)]})


def bunker():
    group = "minecraft:itemGroup.name."

    def tough(seconds, resistance, tier=None):
        return {"minecraft:destructible_by_mining": {"seconds_to_destroy": seconds},
                "minecraft:destructible_by_explosion": {"explosion_resistance": resistance},
                "minecraft:tags": [PICK] + ([tier] if tier else [])}
    plain = tough(12, 1200, "minecraft:iron_tier_destructible")
    strong = tough(25, 3600, "minecraft:diamond_tier_destructible")
    for ident, tex, hard, color in ((METAL, "zt_bunker_metal", plain, "#707c84"), (TILING, "zt_bunker_tiling", plain, "#b6beb8"),
                                    (R_METAL, "zt_reinforced_bunker_metal", strong, "#3c444e"),
                                    (R_TILING, "zt_reinforced_bunker_tiling", strong, "#50585e")):
        block(ident, {**full(tex), **hard, "minecraft:map_color": color,
                      "minecraft:loot": loot(ident.split(":")[1], pickaxe_pool(ident))}, category="construction")
    door_model()
    opened, hinge, part = bs("zt:open"), bs("zt:hinge_right"), bs("minecraft:multi_block_part")
    pose = {"closed": "%s == 0" % opened, "open_l": "%s == 1 && %s == 0" % (opened, hinge), "open_r": "%s == 1 && %s == 1" % (opened, hinge)}
    vis = dict(pose)
    for name, cond in pose.items():
        for half in (0, 1):
            vis["%s_wheel_%d" % (name, half)] = "%s && %s == %d" % (cond, part, half)
    boxes = {(0, 0): "closed", (0, 1): "closed", (1, 0): "open_l", (1, 1): "open_r"}
    for ident, hard, color in ((DOOR, plain, "#707c84"), (R_DOOR, strong, "#3c444e")):
        short = ident.split(":")[1]

        def skin(end):
            return {"*": mat("zt_%s_%s" % (short, end)), "wheel": mat("zt_blast_door_wheel")}
        perms = rotations()
        for (o, h), name in boxes.items():
            b = box(*PANELS[name])
            perms.append({"condition": "%s == %d && %s == %d" % (opened, o, hinge, h),
                          "components": {"minecraft:collision_box": b, "minecraft:selection_box": b}})
        perms.append({"condition": "%s == 1" % part, "components": {
            "minecraft:material_instances": skin("top"), "minecraft:loot": loot(short + "_top", [])}})
        block(ident, {
            "minecraft:geometry": {"identifier": "geometry.zt.blast_door", "bone_visibility": vis},
            "minecraft:material_instances": skin("bottom"),
            "minecraft:collision_box": box(*PANELS["closed"]),
            "minecraft:selection_box": box(*PANELS["closed"]),
            "minecraft:light_dampening": 0,
            "minecraft:redstone_consumer": {"min_power": 1},
            "minecraft:map_color": color,
            "minecraft:loot": loot(short, pickaxe_pool(ident)),
            "zt:door": {},
            **hard,
        }, states={"zt:open": state(2), "zt:hinge_right": state(2)}, traits={
            "minecraft:placement_direction": {"enabled_states": ["minecraft:cardinal_direction"]},
            "minecraft:multi_block": {"enabled_states": ["minecraft:multi_block_part"], "parts": 2, "direction": "up"},
        }, permutations=perms, category="construction", group=group + "door", fmt=DOOR_FORMAT)
        dump(BP, "items/%s.json" % short, item(ident, {
            "minecraft:icon": "zt_" + short, "minecraft:max_stack_size": 64,
            "minecraft:block_placer": {"block": ident, "replace_block_item": True},
            "minecraft:display_name": {"value": "tile.%s.name" % ident},
        }, "construction", group + "door"))
    # recipes
    iron, stone, obsidian, diamond = ({"item": "minecraft:" + n} for n in ("iron_ingot", "smooth_stone", "obsidian", "diamond"))
    recipes = {
        "bunker_metal": shaped(METAL, ["ISI", "SOS", "ISI"], {"I": iron, "S": stone, "O": obsidian}, METAL, 8),
        "bunker_tiling": shaped(TILING, ["MM", "MM"], {"M": {"item": METAL}}, TILING, 4),
        "bunker_metal_from_tiling": shaped("zt:bunker_metal_from_tiling", ["T"], {"T": {"item": TILING}}, METAL),
        "blast_door": shaped(DOOR, ["MM", "MM", "MM"], {"M": {"item": METAL}}, DOOR, 3),
        "reinforced_bunker_metal": shaped(R_METAL, ["MMM", "MDM", "MMM"], {"M": {"item": METAL}, "D": diamond}, R_METAL, 8),
        "reinforced_bunker_tiling": shaped(R_TILING, ["TTT", "TDT", "TTT"], {"T": {"item": TILING}, "D": diamond}, R_TILING, 8),
        "reinforced_bunker_tiling_from_metal": shaped("zt:reinforced_bunker_tiling_from_metal", ["MM", "MM"], {"M": {"item": R_METAL}}, R_TILING, 4),
        "reinforced_blast_door": shaped(R_DOOR, ["MM", "MM", "MM"], {"M": {"item": R_METAL}}, R_DOOR, 3),
    }
    for name, r in recipes.items():
        dump(BP, "recipes/%s.json" % name, r)


# =============================================================================
# Particles
# =============================================================================
def particles():
    P = {}
    # what a Radioactive Creeper leaves: green mist hanging in the air (variable.radius: how far)
    P["radiation_cloud"] = particle("zt:radiation_cloud", "particles_blend", {
        "minecraft:emitter_rate_instant": {"num_particles": 26},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": "v.radius", "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "2.6 + v.particle_random_1 * 1.6"},
        "minecraft:particle_initial_speed": 0.15,
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.05, 0], "linear_drag_coefficient": 0.6},
        "minecraft:particle_appearance_billboard": billboard("1.1 + v.particle_random_2 * 0.9 + v.particle_age * 0.35"),
        "minecraft:particle_appearance_tinting": {"color": {"gradient": {
            "0.0": [0.4, 0.9, 0.25, 0.0], "0.25": [0.4, 0.92, 0.25, 0.34], "0.7": [0.3, 0.75, 0.2, 0.26], "1.0": [0.2, 0.6, 0.15, 0.0]},
            "interpolant": "v.particle_age / v.particle_lifetime"}},
    }, texture=SMOKE)
    # the burst of it as it blows
    P["radiation_burst"] = particle("zt:radiation_burst", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 110},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 0.6, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.8 + v.particle_random_1 * 0.8"},
        "minecraft:particle_initial_speed": "9 + v.particle_random_2 * 12",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 1.3},
        "minecraft:particle_appearance_billboard": billboard("0.42 * (1 - v.particle_age / v.particle_lifetime)"),
        "minecraft:particle_appearance_tinting": fade([0.75, 1.0, 0.45, 1.0], [0.15, 0.85, 0.1, 0.0]),
    })
    # where a bunker leaks: motes streaming through the hole (for whoever holds a detector)
    P["radiation_leak"] = particle("zt:radiation_leak", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 14},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_box": {"half_dimensions": [0.45, 0.45, 0.45], "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.6 + v.particle_random_1 * 0.6"},
        "minecraft:particle_initial_speed": "0.5 + v.particle_random_2",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 1.0},
        "minecraft:particle_appearance_billboard": billboard("0.12 + v.particle_random_3 * 0.1"),
        "minecraft:particle_appearance_tinting": fade([1.0, 0.95, 0.3, 1.0], [0.4, 1.0, 0.2, 0.0]),
    })
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


# =============================================================================
# Sounds, textures and names
# =============================================================================
def several(path, numbers, volume, pitch):
    return [{"name": "%s%d" % (path, n), "volume": volume, "pitch": pitch} for n in numbers]


SOUNDS = {
    # heavy steel, swinging and slamming to
    "zt.blast_door.open": event(several("sounds/block/iron_door/open", (1, 2, 3), 1.0, 0.55), "block", 4.0, 24.0),
    "zt.blast_door.close": event(several("sounds/block/iron_door/close", (1, 2, 3), 1.0, 0.5), "block", 4.0, 24.0),
    "zt.blast_door.bolt": event([{"name": "sounds/random/anvil_land", "volume": 0.35, "pitch": 0.55}], "block", 4.0, 20.0),
    "zt.radioactive.shoot": event([{"name": "sounds/random/bow", "volume": 1.0, "pitch": 0.75}], "hostile", 6.0, 24.0),
    "zt.radioactive.pierce": event([{"name": "sounds/random/fizz", "volume": 0.7, "pitch": 1.5}], "player", 4.0, 16.0),
    "zt.radioactive.burst": event([{"name": "sounds/random/fizz", "volume": 1.0, "pitch": 0.5}], "hostile", 12.0, 48.0),
}
ITEM_ICONS = ["zt_blast_door", "zt_reinforced_blast_door"]
BLOCK_TEXTURES = ["zt_bunker_metal", "zt_bunker_tiling", "zt_reinforced_bunker_metal", "zt_reinforced_bunker_tiling",
                  "zt_blast_door_bottom", "zt_blast_door_top", "zt_reinforced_blast_door_bottom", "zt_reinforced_blast_door_top",
                  "zt_blast_door_wheel"]
BLOCK_SOUNDS = {METAL: "metal", TILING: "deepslate_bricks", R_METAL: "netherite", R_TILING: "heavy_core", DOOR: "metal", R_DOOR: "netherite"}
ENTITY_SOUNDS = {
    "zt:radioactive_skeleton": {"volume": 1.0, "pitch": [0.6, 0.75], "events": {
        "ambient": "mob.skeleton.say", "hurt": {"sound": "mob.skeleton.hurt", "volume": 0.7}, "death": "mob.skeleton.death",
        "step": {"sound": "mob.skeleton.step", "volume": 0.6, "pitch": 0.8}}},
    "zt:radioactive_creeper": {"volume": 1.0, "pitch": [0.6, 0.8], "events": {
        "hurt": "mob.creeper.say", "death": "mob.creeper.death", "fuse": {"sound": "random.fuse", "volume": 1.0, "pitch": 0.4}}},
}
NAMES = {
    "entity.zt:radioactive_skeleton.name": "Radioactive Skeleton",
    "entity.zt:radioactive_creeper.name": "Radioactive Creeper",
    "entity.zt:radioactive_shot.name": "Radioactive Arrow",
    "entity.zt:radioactive_arrow.name": "Radioactive Arrow",
    "item.spawn_egg.entity.zt:radioactive_skeleton.name": "Spawn Radioactive Skeleton",
    "item.spawn_egg.entity.zt:radioactive_creeper.name": "Spawn Radioactive Creeper",
    "tile.zt:bunker_metal.name": "Nuclear Bunker Metal Block",
    "tile.zt:bunker_tiling.name": "Nuclear Bunker Tiling",
    "tile.zt:reinforced_bunker_metal.name": "Reinforced Nuclear Bunker Metal Block",
    "tile.zt:reinforced_bunker_tiling.name": "Reinforced Nuclear Bunker Tiling",
    "tile.zt:blast_door.name": "Nuclear Blast Door",
    "tile.zt:reinforced_blast_door.name": "Reinforced Nuclear Blast Door",
}


def register(section, icons, textures, block_sounds, sounds, entity_sounds, names):
    """Adds to the lists every pack shares, and a marked section of each language file (rewritten each run)."""
    items = load(RP, "textures/item_texture.json")
    for name in icons:
        items["texture_data"][name] = {"textures": "textures/items/" + name}
    dump(RP, "textures/item_texture.json", items)
    terrain = load(RP, "textures/terrain_texture.json")
    for name in textures:
        terrain["texture_data"][name] = {"textures": "textures/blocks/" + name}
    dump(RP, "textures/terrain_texture.json", terrain)
    blocks = load(RP, "blocks.json")
    for ident, s in block_sounds.items():
        blocks[ident] = {"sound": s}
    dump(RP, "blocks.json", blocks)
    defs = load(RP, "sounds/sound_definitions.json")
    defs["sound_definitions"].update(sounds)
    dump(RP, "sounds/sound_definitions.json", defs)
    ent = load(RP, "sounds.json")
    ent["entity_sounds"]["entities"].update(entity_sounds)
    dump(RP, "sounds.json", ent)
    begin, end = "## %s begin" % section, "## %s end" % section
    for lang in ("en_US", "en_GB"):
        path = os.path.join(RP, "texts", lang + ".lang")
        with open(path, encoding="utf-8") as f:
            lines = f.read().split("\n")
        if begin in lines:
            a, b = lines.index(begin), lines.index(end)
            lines = lines[:a] + lines[b + 1:]
        while lines and lines[-1] == "":
            lines.pop()
        lines += [begin] + ["%s=%s" % kv for kv in names.items()] + [end, ""]
        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(lines))


def main():
    skeleton()
    creeper()
    client_files()
    bunker()
    particles()
    register("fallout", ITEM_ICONS, BLOCK_TEXTURES, BLOCK_SOUNDS, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("fallout data written")


if __name__ == "__main__":
    main()
