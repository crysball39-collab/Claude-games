"""Writes the data of Magmatizm and what goes with him (gen_magmatizm_art.py draws and models him,
gen_magmatizm_anims.py moves him; lava_totem.js calls him up, magmatizm.js runs him, soul_of_fire.js
is what he leaves):

  zt:magmatizm         the boss of the Nether's lava oceans: 750 health. He floats, and nothing stands in
                       his way: magmatizm.js puts him where he goes
  zt:magmatizm_corpse  the same, going to pieces
  zt:magma_shard       one of his five shards, thrown. Hit one that's stuck and he feels it
  zt:laser_bullet, zt:light_beam   what he shoots
  zt:mini_shard        the small ones he calls up: 14 health. They walk, on lava too
  zt:lava_totem        what calls him (thrown into a lava ocean of the Nether): a Lava Serpent's
                       Head, three Blackstone Patches, five Netherite Ingots
  zt:soul_of_fire      what he leaves

    python3 tools/gen_magmatizm_data.py      (after gen_soul_lava.py and gen_serpent.py)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import EFFECT_IMMUNITY, billboard, particle  # noqa: E402
from gen_fallout_data import drop, register, several, walker  # noqa: E402
from gen_glowite_data import fade, shaped  # noqa: E402
from gen_magmatizm_art import KIND, SCALE  # noqa: E402
from gen_nuke_data import ENTITY_FORMAT, acting, bool_prop, drifting, dump, event, float_prop, int_prop, is_family, told  # noqa: E402
from gen_golem_data import still  # noqa: E402
from gen_necrotitan_data import fading  # noqa: E402
from gen_soul_lava import fireproof  # noqa: E402
from gen_staff import swords  # noqa: E402
from gen_tower_anims import keys  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
HP = 750
FIVE = range(5)
BEAM_SCALE = 4                          # (gen_magmatizm_anims.py stretches the beam by zt:reach / 4)
# what's at home in lava feels none of this
HARMLESS = ("fire", "fire_tick", "lava", "magma", "campfire", "soul_campfire", "fall", "suffocation", "drowning", "fly_into_wall", "contact")


def entity(ident, body):
    dump(BP, "entities/%s.json" % ident.split(":")[1], {"format_version": ENTITY_FORMAT, "minecraft:entity": body})


# =============================================================================
# What the game has to know of them
# =============================================================================
FAMILY = ["magmatizm", "lava_born", "boss", "monster", "mob"]


def boss():
    unhurt = [{"on_damage": {"filters": {"test": "is_family", "subject": "self", "value": "warded"}}, "deals_damage": "no"},
              # (the lava's own don't hurt each other)
              {"on_damage": {"filters": is_family("lava_born")}, "deals_damage": "no"}]
    unhurt += [{"cause": c, "deals_damage": "no"} for c in HARMLESS]
    # (what he's doing, and which of his shards are away, told the other way as well)
    acts, act_events = acting(7)
    aways, away_events = acting(32, "zt:away", "minecraft:variant")
    entity("zt:magmatizm", {
        "description": {"identifier": "zt:magmatizm", "is_spawnable": True, "is_summonable": True, "spawn_category": "monster", "properties": {
            # what he's doing (gen_magmatizm_anims.py: ACTS), how far down he looks (degrees), and which of his shards are away (a bit each)
            "zt:anim": int_prop(0, 6), "zt:aim": float_prop(-60, 60), "zt:shards": int_prop(0, 31)}},
        "component_groups": {
            # nothing hurts him as he comes
            "zt:warded": {"minecraft:type_family": {"family": FAMILY + ["warded"]}},
            **acts, **aways,
        },
        "components": {
            "minecraft:type_family": {"family": FAMILY},
            "minecraft:health": {"value": HP, "max": HP},
            "minecraft:collision_box": {"width": 4.6, "height": 6.2},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:movement": {"value": 0.0},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:breathable": {"breathes_air": True, "breathes_lava": True, "breathes_water": True, "breathes_solids": True, "total_supply": 15, "suffocate_time": 0},
            "minecraft:mob_effect_immunity": {"mob_effects": [e for e in EFFECT_IMMUNITY if e != "weakness"]},
            "minecraft:boss": {"name": "Magmatizm", "should_darken_sky": False, "hud_range": 72},
            "minecraft:persistent": {},
            "minecraft:nameable": {"allow_name_tag_renaming": False, "always_show": False},
            "minecraft:follow_range": {"value": 64, "max": 64},
            "minecraft:loot": {"table": "loot_tables/entities/dungeon_nothing.json"},
            "minecraft:damage_sensor": {"triggers": unhurt},
        },
        "events": {
            "zt:ward": {"add": {"component_groups": ["zt:warded"]}},
            "zt:unward": {"remove": {"component_groups": ["zt:warded"]}},
            **act_events, **away_events,
        },
    })
    entity("zt:magmatizm_corpse", {"description": {"identifier": "zt:magmatizm_corpse", "is_spawnable": False, "is_summonable": True},
                                   **drifting(["inanimate"], 8, (0.5, 0.5))})


def thrown():
    pitch = {"type": "float", "range": [-90.0, 90.0], "default": 0.0, "client_sync": True}
    # (it's hit as anything else is: the health is only there for that)
    d = fading(still("zt:magma_shard", ["magma_shard", "lava_born", "inanimate"], 1.5, {"minecraft:health": {"value": 100, "max": 100}},
                     {"zt:kind": int_prop(0, 1), "zt:pitch": pitch, "zt:shake": bool_prop()}), 20)
    dump(BP, "entities/magma_shard.json", d)
    dump(BP, "entities/light_beam.json", fading(still("zt:light_beam", ["light_beam", "inanimate"], 0.5, None, {
        # how far down it points, how thick it is (in tenths), and how far it reaches
        "zt:pitch": pitch, "zt:thick": int_prop(0, 40), "zt:reach": {"type": "float", "range": [0.0, 96.0], "default": 1.0, "client_sync": True}}), 20))
    entity("zt:laser_bullet", {"description": {"identifier": "zt:laser_bullet", "is_spawnable": False, "is_summonable": True, "properties": {
        "zt:yaw": int_prop(-180, 180), "zt:pitch": int_prop(-90, 90)}}, **drifting(["laser_bullet", "inanimate"], 6, (0.3, 0.3))})


def mini():
    c = walker(14, ["mini_shard", "lava_born"], "loot_tables/entities/mini_shard.json", 0.29, 4, 1.5, 0.9)
    # (what stands on lava doesn't swim in it)
    del c["minecraft:behavior.float"]
    c.update({
        **swords(4),
        "minecraft:fire_immune": {},
        "minecraft:follow_range": {"value": 40, "max": 40},
        # over lava as over land, as a strider goes
        "minecraft:navigation.walk": {"can_path_over_lava": True, "can_walk_in_lava": True, "can_sink": False, "avoid_water": True},
        "minecraft:lava_movement": {"value": 0.29},
        "minecraft:behavior.rise_to_liquid_level": {"priority": 0, "liquid_y_offset": 0.25, "rise_delta": 0.01, "sink_delta": 0.01},
        "minecraft:breathable": {"breathes_air": True, "breathes_lava": True, "total_supply": 15, "suffocate_time": 0},
        "minecraft:damage_sensor": {"triggers": [{"on_damage": {"filters": is_family("lava_born")}, "deals_damage": "no"}]
                                    + [{"cause": k, "deals_damage": "no"} for k in HARMLESS if k != "drowning"]},
    })
    entity("zt:mini_shard", {"description": {"identifier": "zt:mini_shard", "is_spawnable": True, "is_summonable": True, "spawn_category": "monster"}, "components": c, "events": {}})
    dump(BP, "loot_tables/entities/mini_shard.json", {"pools": [drop("zt:magma_goop", 0, 1)]})


# =============================================================================
# How they look
# =============================================================================
def clients():
    A = "animation.zt.magmatizm."

    def client(ident, model, scale, animations, animate, controller, **more):
        dump(RP, "entity/%s.entity.json" % ident.split(":")[1], {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
            "identifier": ident, "materials": {"default": "entity_emissive_alpha", "halo": "entity_beam_additive"},
            "textures": {"default": "textures/entity/zt_" + model}, "geometry": {"default": "geometry.zt." + model},
            **more, "scripts": {"scale": "%.1f" % scale, **more.get("scripts", {}), "animate": animate},
            "animations": animations, "render_controllers": [controller]}}})
    still_ = "(v.act == 2 || v.act == 3)"
    client("zt:magmatizm", "magmatizm", SCALE, {**{n: A + n for n in ("float", "look", "dark", "bullets", "impale", "beam", "summon", "rise", "roar")},
                                                "main": "controller.animation.zt.magmatizm"}, ["main"], "controller.render.zt.magmatizm",
           spawn_egg={"base_color": "#3a1610", "overlay_color": "#ff9a24"},
           scripts={
               "initialize": ["v.ring = 0.0;", "v.calm = 1.0;", "v.aim = 0.0;", "v.act = 0.0;", "v.away = 0.0;"],
               # v.act: what he's doing; v.away: which of his shards are away from him; v.calm: 1, or 0 while the script has to know where his shards are; v.ring: how far round
               # they've gone (it runs back to nothing then); v.aim: how far down he looks, without the jumps
               "pre_animation": [
                   *told("zt:anim", "act"), *told("zt:shards", "away", "q.variant"),
                   "v.calm = math.lerp(v.calm, %s ? 0.0 : 1.0, math.min(1.0, q.delta_time * 7.0));" % still_,
                   "v.ring = %s ? v.ring * (1.0 - math.min(1.0, q.delta_time * 8.0)) : math.min_angle(v.ring + q.delta_time * (v.act == 6 ? 260.0 : 30.0));" % still_,
                   "v.aim = math.lerp(v.aim, q.property('zt:aim'), math.min(1.0, q.delta_time * 9.0));"]})
    client("zt:magmatizm_corpse", "magmatizm", SCALE, {"death": A + "death"}, ["death"], "controller.render.zt.magmatizm_corpse")
    client("zt:magma_shard", "magma_shard", SCALE, {"fly": "animation.zt.magma_shard.fly"}, ["fly"], "controller.render.zt.magma_shard")
    client("zt:laser_bullet", "laser_bullet", 1.15, {"fly": "animation.zt.laser_bullet.fly"}, ["fly"], "controller.render.zt.magma_light")
    client("zt:light_beam", "light_beam", BEAM_SCALE, {"shine": "animation.zt.light_beam.shine"}, ["shine"], "controller.render.zt.light_beam")
    M = "animation.zt.mini_shard."
    client("zt:mini_shard", "mini_shard", 1.0, {"idle": M + "idle", "attack": M + "attack", "rise": M + "rise", "main": "controller.animation.zt.mini_shard"},
           ["idle", "main"], "controller.render.zt.magma_plain", spawn_egg={"base_color": "#4a1c12", "overlay_color": "#ffc04a"})

    plain = {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]}
    halos = ["spark_halo", "dot_halo"] + ["%s%d" % (n, i) for n in ("line_halo", "spoke_halo") for i in FIVE]
    light = ["spark", "dot"] + ["%s%d" % (n, i) for n in ("line", "spoke") for i in FIVE] + halos
    shone = [{"*": "Material.default"}] + [{b: "Material.halo"} for b in halos]
    dump(RP, "render_controllers/magmatizm.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {
        "controller.render.zt.magmatizm": {**plain, "materials": shone, "part_visibility": [{"*": True}] + [{b: "v.act == 3"} for b in light]
                                           + [{"shard%d" % i: "math.mod(math.floor(v.away / %d), 2) < 0.5" % 2 ** i} for i in FIVE]},
        "controller.render.zt.magmatizm_corpse": {**plain, "part_visibility": [{"*": True}] + [{b: False} for b in light]},
        "controller.render.zt.magma_shard": {**plain, "part_visibility": [{"*": True}] + [{"kind%d" % k: "q.property('zt:kind') == %d" % k} for k in (0, 1)]},
        "controller.render.zt.magma_light": {**plain, "materials": [{"*": "Material.default"}, {"halo": "Material.halo"}]},
        "controller.render.zt.light_beam": {**plain, "materials": [{"*": "Material.halo"}]},
        "controller.render.zt.magma_plain": plain,
    }})
    dump(RP, "animation_controllers/mini_shard.animation_controllers.json", {"format_version": "1.10.0", "animation_controllers": {
        "controller.animation.zt.mini_shard": {"initial_state": "rise", "states": {
            "rise": {"animations": ["rise"], "transitions": [{"about": "q.all_animations_finished"}], "blend_transition": 0.1},
            "about": {"animations": [{"attack": "v.attack_time > 0"}]}}}}})


# =============================================================================
# What calls him up, and what he leaves
# =============================================================================
def items():
    # (so a tap reaches the scripts on a phone too)
    tap = {"minecraft:use_modifiers": {"use_duration": 0.3, "movement_modifier": 1.0}, "minecraft:hand_equipped": False}
    fireproof("zt:lava_totem", {**tap, "minecraft:rarity": "epic"}, 1)
    fireproof("zt:soul_of_fire", {**tap, "minecraft:rarity": "epic", "minecraft:cooldown": {"category": "zt_soul_of_fire", "duration": 0.25, "type": "use"}}, 1, "equipment")
    dump(BP, "recipes/lava_totem.json", shaped("zt:lava_totem", ["NHN", "NBN", "BNB"], {
        "H": {"item": "zt:lava_serpent_head"}, "N": {"item": "minecraft:netherite_ingot"}, "B": {"item": "zt:blackstone_patch"}}, "zt:lava_totem", 1, "zt:lava_serpent_head"))
    # the player's arm as the Soul of Fire shoots, and as it burns its beam (they see their own hand give a little)
    held = lambda much: ["v.is_first_person ? 0 : (-88 + q.target_x_rotation) * %.2f" % much, "v.is_first_person ? 0 : %.1f" % (-6 * much), 0]  # noqa: E731
    kick = [(0.0, [0, 0, 0])]
    for k in range(3):
        kick += [(k * 0.5 + n * 0.15 + d, v) for n in range(3) for d, v in ((0.02, [0, 0, 0]), (0.05, [0, 0.3, 1.4]), (0.13, [0, 0, 0.2]))]
    dump(RP, "animations/soul_of_fire.animation.json", {"format_version": "1.10.0", "animations": {
        "animation.zt.soul_of_fire.shoot": {"animation_length": 1.6, "bones": {"rightArm": {
            "rotation": {"0.0": held(0), "0.08": held(1), "1.4": held(1), "1.6": held(0)}, "position": keys(*kick, (1.6, [0, 0, 0]))}}},
        "animation.zt.soul_of_fire.beam": {"animation_length": 4.2, "bones": {
            "rightArm": {"rotation": {"0.0": held(0), "0.15": held(1), "4.0": held(1), "4.2": held(0)}, "position": ["math.sin(q.anim_time * 2900) * 0.12", "math.sin(q.anim_time * 2300) * 0.12", 0.5]},
            "leftArm": {"rotation": {"0.0": [0, 0, 0], "0.15": ["v.is_first_person ? 0 : (-80 + q.target_x_rotation)", "v.is_first_person ? 0 : 24", 0],
                                     "4.0": ["v.is_first_person ? 0 : (-80 + q.target_x_rotation)", "v.is_first_person ? 0 : 24", 0], "4.2": [0, 0, 0]}}}},
    }})


# =============================================================================
# Effects
# =============================================================================
def particles():
    age = "v.particle_age / v.particle_lifetime"
    once = {"minecraft:emitter_lifetime_once": {"active_time": 0.05}}
    glow = lambda *stops: {"color": {"gradient": dict(zip(("0.0", "0.35", "1.0"), stops)), "interpolant": age}}  # noqa: E731
    heat = glow([1.0, 0.95, 0.65, 1.0], [1.0, 0.55, 0.12, 1.0], [0.5, 0.06, 0.0, 0.0])
    P = {}
    # magma flung out of a break: where a shard strikes, where a small one comes up, as he goes to pieces (variable.size)
    P["magma_burst"] = particle("zt:magma_burst", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": "math.round(14 + v.size * 8)"}, **once,
        "minecraft:emitter_shape_sphere": {"radius": "0.25 * v.size", "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.5 + v.particle_random_1 * 0.7"},
        "minecraft:particle_initial_speed": "(2.5 + v.particle_random_2 * 5) * (0.6 + v.size * 0.4)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -9.0, 0], "linear_drag_coefficient": 0.8},
        "minecraft:particle_appearance_billboard": billboard("(0.12 + v.particle_random_3 * 0.2) * (0.7 + v.size * 0.3) * (1 - %s * 0.6)" % age),
        "minecraft:particle_appearance_tinting": heat})
    # and bits of fired clay with it
    P["clay_chips"] = particle("zt:clay_chips", "particles_alpha", {
        "minecraft:emitter_rate_instant": {"num_particles": "math.round(8 + v.size * 8)"}, **once,
        "minecraft:emitter_shape_sphere": {"radius": "0.3 * v.size", "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.6 + v.particle_random_1 * 0.8"},
        "minecraft:particle_initial_speed": "(2 + v.particle_random_2 * 4) * (0.6 + v.size * 0.4)",
        "minecraft:particle_initial_spin": {"rotation": "v.particle_random_3 * 360", "rotation_rate": "(v.particle_random_4 - 0.5) * 900"},
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -13.0, 0], "linear_drag_coefficient": 0.5},
        "minecraft:particle_appearance_billboard": billboard("0.07 + v.particle_random_3 * 0.12 * (0.6 + v.size * 0.4)", 16),
        "minecraft:particle_appearance_tinting": glow([0.62, 0.32, 0.2, 1.0], [0.4, 0.18, 0.12, 1.0], [0.2, 0.1, 0.08, 0.9])}, "textures/particle/zt_clay_chip")
    # the Nether shaking: what comes off its ceiling, its walls and its floor (variable.dir: away from it; variable.wide: over how much of it)
    P["nether_rubble"] = particle("zt:nether_rubble", "particles_alpha", {
        "minecraft:emitter_rate_instant": {"num_particles": 16}, **once,
        "minecraft:emitter_shape_sphere": {"radius": "v.wide", "direction": ["v.dir.x + (v.particle_random_1 - 0.5) * 0.7", "v.dir.y + (v.particle_random_2 - 0.5) * 0.7", "v.dir.z + (v.particle_random_3 - 0.5) * 0.7"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "1.3 + v.particle_random_1 * 1.4"},
        "minecraft:particle_initial_speed": "0.6 + v.particle_random_2 * 2.2",
        "minecraft:particle_initial_spin": {"rotation": "v.particle_random_3 * 360", "rotation_rate": "(v.particle_random_4 - 0.5) * 500"},
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -7.5, 0], "linear_drag_coefficient": 0.35},
        "minecraft:particle_motion_collision": {"collision_drag": 4.0, "coefficient_of_restitution": 0.25, "collision_radius": 0.08},
        "minecraft:particle_appearance_billboard": billboard("0.06 + v.particle_random_3 * 0.2", 16),
        "minecraft:particle_appearance_tinting": glow([0.52, 0.18, 0.17, 1.0], [0.42, 0.13, 0.13, 1.0], [0.3, 0.1, 0.1, 0.0])}, "textures/particle/zt_clay_chip")
    # the ground opening where a small one's about to come up (variable.size: how wide)
    P["magma_circle"] = particle("zt:magma_circle", "particles_blend", {
        "minecraft:emitter_rate_instant": {"num_particles": 1}, **once, "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.3}, "minecraft:particle_initial_spin": {"rotation": 0, "rotation_rate": -90},
        "minecraft:particle_appearance_billboard": {"size": ["v.size * math.min(1, v.particle_age * 4)"] * 2, "facing_camera_mode": "emitter_transform_xz",
                                                    "uv": {"texture_width": 128, "texture_height": 128, "uv": [0, 0], "uv_size": [128, 128]}},
        "minecraft:particle_appearance_tinting": glow([1.0, 0.9, 0.5, 1.0], [1.0, 0.5, 0.1, 1.0], [0.8, 0.12, 0.0, 0.0])}, "textures/particle/zt_summon_circle")
    # the light, as it glances off a shard (variable.size), and what it draws in as it gathers
    P["light_ping"] = particle("zt:light_ping", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 7}, **once, "minecraft:emitter_shape_sphere": {"radius": 0.05, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.18 + v.particle_random_1 * 0.22"}, "minecraft:particle_initial_speed": "v.particle_random_2 * 5",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 3.0},
        "minecraft:particle_appearance_billboard": billboard("(0.18 + v.particle_random_3 * 0.4) * v.size * (1 - %s)" % age, 16),
        "minecraft:particle_appearance_tinting": fade([1.0, 1.0, 0.95, 1.0], [1.0, 0.85, 0.55, 0.0])}, "textures/particle/zt_spark")
    P["light_gather"] = particle("zt:light_gather", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 16}, **once, "minecraft:emitter_shape_sphere": {"radius": "v.size", "surface_only": True, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.5}, "minecraft:particle_initial_speed": "v.size * 1.8", "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": billboard("(0.1 + v.particle_random_3 * 0.16) * math.min(1, v.particle_age * 8)"),
        "minecraft:particle_appearance_tinting": fade([1.0, 0.75, 0.4, 0.2], [1.0, 1.0, 0.95, 1.0])})
    # where the beam comes down
    P["light_burn"] = particle("zt:light_burn", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 12}, **once, "minecraft:emitter_shape_sphere": {"radius": 0.3, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.25 + v.particle_random_1 * 0.45"}, "minecraft:particle_initial_speed": "2 + v.particle_random_2 * 5",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 3.0, 0], "linear_drag_coefficient": 2.0},
        "minecraft:particle_appearance_billboard": billboard("(0.12 + v.particle_random_3 * 0.3) * (1 - %s * 0.7)" % age),
        "minecraft:particle_appearance_tinting": glow([1.0, 1.0, 0.9, 1.0], [1.0, 0.7, 0.3, 0.9], [0.9, 0.2, 0.0, 0.0])})
    # a bullet of his, where it hits
    P["laser_pop"] = particle("zt:laser_pop", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 16}, **once, "minecraft:emitter_shape_sphere": {"radius": 0.1, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.2 + v.particle_random_1 * 0.3"}, "minecraft:particle_initial_speed": "3 + v.particle_random_2 * 5",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 4.0},
        "minecraft:particle_appearance_billboard": billboard("(0.1 + v.particle_random_3 * 0.18) * (1 - %s)" % age, 16),
        "minecraft:particle_appearance_tinting": glow([1.0, 0.85, 1.0, 1.0], [0.75, 0.3, 1.0, 1.0], [0.3, 0.05, 0.7, 0.0])}, "textures/particle/zt_spark")
    # what rises off him, off his shards, and off the Soul of Fire
    P["embers"] = particle("zt:embers", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 4}, **once, "minecraft:emitter_shape_sphere": {"radius": 0.3, "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.7 + v.particle_random_1 * 0.9"}, "minecraft:particle_initial_speed": "0.3 + v.particle_random_2 * 0.7",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(v.particle_age * 300) * 0.8", 0.5, "math.cos(v.particle_age * 260) * 0.8"], "linear_drag_coefficient": 0.6},
        "minecraft:particle_appearance_billboard": billboard("(0.04 + v.particle_random_3 * 0.07) * (1 - %s)" % age),
        "minecraft:particle_appearance_tinting": heat})
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


def chip():
    """A bit of broken stone, to be tinted."""
    from gen_tower_art import out
    from texlib import Canvas
    c = Canvas(16, 16, (0, 0, 0, 0))
    rows = ("....####", "..######", ".#######", "########", "#######.", "######..", ".####...", "..##....")
    for y, row in enumerate(rows):
        for x, k in enumerate(row):
            if k == "#":
                v = 255 if x + y < 7 else 205 if x + y < 11 else 150
                for a in range(4):
                    c.px(x * 2 + a % 2, y * 2 + a // 2, (v, v, v, 255))
    c.save(out("textures", "particle", "zt_clay_chip.png"))


# =============================================================================
# Sounds and names
# =============================================================================
def one(name, volume=1.0, pitch=1.0):
    return {"name": "sounds/" + name, "volume": volume, "pitch": pitch}


POT, MOB = "sounds/block/decorated_pot/", "sounds/mob/"
FAR = ("hostile", 16.0, 80.0)
NEAR = ("hostile", 8.0, 40.0)
SOUNDS = {
    # the Nether shakes
    "zt.magma.wake": event([one("block/respawn_anchor/deplete1", 1.0, 0.45), one("block/respawn_anchor/deplete2", 1.0, 0.45)], *FAR),
    "zt.magma.rumble": event([one("mob/warden/dig", 1.0, 0.55), one("mob/warden/emerge", 1.0, 0.5)], *FAR),
    "zt.magma.rubble": event(several("sounds/block/dripstone/break", (1, 2, 3, 4, 5), 1.0, 0.55), "hostile", 6.0, 28.0),
    "zt.magma.refuse": event([one("random/fizz", 0.8, 0.6)], *NEAR),
    # him
    "zt.magma.rise": event([one("liquid/lava", 1.0, 0.45), one("liquid/lavapop", 1.0, 0.4)], *FAR),
    "zt.magma.roar": event(several(MOB + "warden/roar_", (1, 2, 3), 1.0, 0.6), *FAR),
    "zt.magma.idle": event(several(MOB + "magmacube/big", (1, 2, 3, 4), 0.9, 0.42) + several(POT + "step", (1, 2, 3), 1.0, 0.5), *NEAR),
    "zt.magma.hurt": event(several(POT + "break", (1, 2, 3, 4), 1.0, 0.62), "hostile", 10.0, 44.0),
    "zt.magma.crack": event(several(POT + "shatter", (1, 2, 3, 4, 5), 1.0, 0.5), "hostile", 12.0, 56.0),
    "zt.magma.death": event([one("mob/wither/death", 1.0, 0.65)], *FAR),
    "zt.magma.burst": event(several("sounds/random/explode", (1, 2, 3, 4), 1.0, 0.7), *FAR),
    # Laser Bullets
    "zt.magma.charge": event(several("sounds/block/respawn_anchor/charge", (1, 2, 3), 0.9, 1.3), "hostile", 10.0, 48.0),
    "zt.magma.laser": event([one("mob/breeze/shoot", 0.9, 1.8), one("block/beacon/power1", 0.5, 2.0)], "hostile", 10.0, 48.0),
    "zt.magma.laser_hit": event(several(MOB + "breeze/deflect", (1, 2, 3), 0.7, 1.5), "hostile", 5.0, 24.0),
    # Shard Impale
    "zt.magma.throw": event(several("sounds/item/trident/throw", (1, 2), 1.0, 0.55), "hostile", 12.0, 56.0),
    "zt.magma.impale": event(several("sounds/item/trident/ground_impact", (1, 2, 3, 4), 1.0, 0.6), "hostile", 10.0, 44.0),
    "zt.magma.pull": event(several("sounds/item/trident/return", (1, 2, 3), 0.9, 0.7), "hostile", 8.0, 36.0),
    "zt.magma.join": event(several(POT + "insert", (1, 2, 3, 4), 1.0, 0.6), *NEAR),
    # Reflecting Beam (the ping goes up with each bounce: magmatizm.js)
    "zt.magma.ping": event([one("note/bell", 0.9, 1.0)], "hostile", 10.0, 48.0),
    "zt.magma.joined": event([one("block/beacon/activate", 1.0, 1.5)], "hostile", 12.0, 56.0),
    "zt.magma.gather": event(several(MOB + "warden/sonic_charge", (1, 2, 3, 4), 0.9, 1.25), "hostile", 12.0, 56.0),
    "zt.magma.beam": event(several(MOB + "warden/sonic_boom", (1, 2, 3, 4), 1.0, 1.3), *FAR),
    "zt.magma.beaming": event([one("mob/guardian/attack_loop", 1.0, 0.65)], "hostile", 12.0, 56.0),
    # Summon Minions
    "zt.magma.summon": event([one("mob/evocation_illager/prepare_summon", 1.0, 0.6)], "hostile", 12.0, 56.0),
    "zt.mini_shard.rise": event(several(MOB + "magmacube/jump", (1, 2, 3, 4), 1.0, 0.8), *NEAR),
    "zt.mini_shard.idle": event(several(MOB + "magmacube/small", (1, 2, 3, 4, 5), 0.7, 1.3), "hostile", 5.0, 20.0),
    "zt.mini_shard.hurt": event(several(POT + "break", (1, 2, 3, 4), 0.8, 1.25), "hostile", 6.0, 24.0),
    "zt.mini_shard.death": event(several(POT + "shatter", (1, 2, 3, 4, 5), 0.9, 1.15), "hostile", 8.0, 32.0),
    "zt.mini_shard.step": event(several(POT + "step", (1, 2, 3, 4, 5), 0.5, 1.2), "hostile", 4.0, 16.0),
    # the Soul of Fire
    "zt.soul_of_fire.switch": event([one("fire/ignite", 0.5, 1.4)], "player", 3.0, 12.0),
    "zt.soul_of_fire.ready": event([one("block/respawn_anchor/set_spawn1", 0.4, 1.5)], "player", 3.0, 12.0),
}
ENTITY_SOUNDS = {
    "zt:magmatizm": {"volume": 1.0, "pitch": [0.92, 1.08], "events": {"ambient": "zt.magma.idle", "hurt": "zt.magma.hurt", "death": {"sound": "", "volume": 0.0}}},
    "zt:mini_shard": {"volume": 1.0, "pitch": [0.9, 1.12], "events": {"ambient": "zt.mini_shard.idle", "hurt": "zt.mini_shard.hurt", "death": "zt.mini_shard.death",
                                                                      "step": {"sound": "zt.mini_shard.step", "volume": 0.4}}},
}
NAMES = {
    "entity.zt:magmatizm.name": "Magmatizm",
    "entity.zt:magmatizm_corpse.name": "Magmatizm",
    "entity.zt:magma_shard.name": "Magmatizm's Shard",
    "entity.zt:laser_bullet.name": "Laser Bullet",
    "entity.zt:light_beam.name": "Beam of Light",
    "entity.zt:mini_shard.name": "Mini Shard",
    "item.spawn_egg.entity.zt:magmatizm.name": "Spawn Magmatizm",
    "item.spawn_egg.entity.zt:mini_shard.name": "Spawn Mini Shard",
    "item.zt:lava_totem.name": "Lava Totem",
    "item.zt:soul_of_fire.name": "Soul of Fire",
}


def main():
    boss()
    thrown()
    mini()
    clients()
    items()
    chip()
    particles()
    register("magmatizm", ["zt_lava_totem", "zt_soul_of_fire"], [], {}, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("magmatizm: data written (his shards' kinds: %s)" % (KIND,))


if __name__ == "__main__":
    main()
