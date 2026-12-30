"""Writes the data of Osmatron and what goes with him (gen_osmatron_blocks.py makes the blocks and the key that call
him, gen_osmatron_art.py draws and models him, gen_osmatron_anims.py moves him; osmatron_trials.js builds his
arena, osmatron.js runs him, soul_of_blight.js is what he leaves):

  zt:osmatron          the boss of the Osmatron Trials: 100,000 health, three phases, ten attacks
  zt:osmatron_corpse   the same, going to pieces
  zt:osma_rocket, zt:osma_laser, zt:blight_glob, zt:blight_pool
                       what he shoots, and what that leaves on the ground
  zt:blight_rocket, zt:blight_beam
                       the same, out of a player's hand
  zt:soul_of_blight    what he leaves

What he's doing (zt:anim), which phase he's in (zt:phase) and how he goes (zt:go) are each told to the game in two ways: by
a property, and by an event that gives him a variant of some kind (gen_nuke_data.py: acting, told).

    python3 tools/gen_osmatron_data.py      (after the other three)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, particle  # noqa: E402
from gen_fallout_data import register, several  # noqa: E402
from gen_golem_data import client, is_prop, one, spared, still  # noqa: E402
from gen_necrotitan_data import fading, lit, number  # noqa: E402
from gen_nuke_data import acting, bool_prop, dump, event, int_prop, load, told  # noqa: E402
from gen_omegafish_data import EFFECT_IMMUNITY, IMMUNE_CAUSES, is_family  # noqa: E402
from gen_osmatron_anims import INITIALIZE, PRE  # noqa: E402
from gen_osmatron_art import HALOS  # noqa: E402
from gen_soul_lava import fireproof  # noqa: E402
from gen_tower_anims import keys  # noqa: E402
from gen_tower_art import out  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
FORMAT = "1.21.90"
HP = 100000


# =============================================================================
# What the game has to know of him
# =============================================================================
FAMILY = ["osmatron", "titan", "zt_ally", "monster", "mob"]


def boss():
    dark_fists = {"test": "has_equipment", "subject": "other", "domain": "hand", "value": "zt:dark_fists"}
    fists = [is_family("player"), dark_fists]
    down, hot = is_prop("zt:down"), is_prop("zt:hot")
    triggers = [spared(is_prop("zt:birth")), spared({"test": "is_family", "subject": "self", "value": "warded"}), spared(is_family("zt_ally"))]
    triggers += [{"cause": c, "deals_damage": "no"} for c in IMMUNE_CAUSES]
    triggers += [
        {"on_damage": {"filters": {"all_of": [down] + fists}}, "damage_multiplier": 20.0},
        {"on_damage": {"filters": {"all_of": fists}}, "damage_multiplier": 5.0},
        {"on_damage": {"filters": down}, "damage_multiplier": 4.0},
        {"on_damage": {"filters": hot}, "damage_multiplier": 2.5},
    ]
    acts, act_events = acting(16)
    phases, phase_events = acting(3, "zt:phase", "minecraft:variant")
    goes, go_events = acting(4, "zt:go", "minecraft:skin_id")
    turn = number(-180.0, 180.0, 0.0)
    dump(BP, "entities/osmatron.json", {"format_version": FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:osmatron", "is_spawnable": True, "is_summonable": True, "spawn_category": "monster", "properties": {
            # what he's doing (gen_osmatron_anims.py: ACTS), which phase he's in, and how he goes (0 stands, 1 walks, 2 and 3 turn right and left)
            "zt:anim": int_prop(0, 15), "zt:phase": int_prop(0, 2), "zt:go": int_prop(0, 3),
            "zt:moving": bool_prop(), "zt:enraged": bool_prop(), "zt:birth": bool_prop(), "zt:grow": number(0.0, 1.0, 1.0),
            # how far his upper half's turned to the right of the rest of him, how far down his guns and his cannon point, and how far in his guns do
            "zt:turn": turn, "zt:aim": number(-90.0, 90.0, 0.0), "zt:beam": number(-90.0, 90.0, 0.0), "zt:toe": number(-90.0, 90.0, 0.0),
            # how far out his front claws strike, and how far round
            "zt:far_r": number(0.0, 64.0, 24.0), "zt:swing_r": turn, "zt:far_l": number(0.0, 64.0, 24.0), "zt:swing_l": turn,
            # stunned, or overheated: when it all hurts him more
            "zt:down": bool_prop(), "zt:hot": bool_prop()}},
        "component_groups": {
            "zt:small": {"minecraft:collision_box": {"width": 1.2, "height": 2.6}},
            # nothing hurts him as he comes, or while he changes
            "zt:warded": {"minecraft:type_family": {"family": FAMILY + ["warded"]}},
            **acts, **phases, **goes,
        },
        "components": {
            "minecraft:type_family": {"family": FAMILY},
            "minecraft:health": {"value": HP, "max": HP},
            "minecraft:boss": {"name": "Osmatron", "should_darken_sky": True, "hud_range": 100},
            "minecraft:collision_box": {"width": 24.0, "height": 34.0},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:movement": {"value": 0.0},
            "minecraft:movement.basic": {},
            "minecraft:persistent": {},
            "minecraft:nameable": {"allow_name_tag_renaming": False, "always_show": False},
            "minecraft:breathable": {"breathes_air": True, "breathes_water": True, "total_supply": 15, "suffocate_time": 0},
            "minecraft:ambient_sound_interval": {"value": 9.0, "range": 9.0, "event_name": "ambient"},
            "minecraft:mob_effect_immunity": {"mob_effects": EFFECT_IMMUNITY},
            "minecraft:damage_sensor": {"triggers": triggers},
        },
        "events": {
            # (however he comes, he drops out of the sky: the screens know that from the start, before his script says anything)
            "minecraft:entity_spawned": {"add": {"component_groups": ["zt:act_13"]}, "set_property": {"zt:anim": 13}},
            "zt:start_birth": {"add": {"component_groups": ["zt:small"]}},
            "zt:end_birth": {"remove": {"component_groups": ["zt:small"]}},
            "zt:ward": {"add": {"component_groups": ["zt:warded"]}},
            "zt:unward": {"remove": {"component_groups": ["zt:warded"]}},
            **act_events, **phase_events, **go_events,
        },
    }})
    dump(BP, "entities/osmatron_corpse.json", still("zt:osmatron_corpse", ["zt_ally", "inanimate"], 0.5, {
        "minecraft:health": {"value": 1, "max": 1}, "minecraft:persistent": {}, "minecraft:nameable": {"allow_name_tag_renaming": False}}))


def shots():
    pitch, yaw = number(-90.0, 90.0, 0.0), number(-180.0, 180.0, 0.0)
    for name in ("osma_rocket", "blight_rocket"):
        dump(BP, "entities/%s.json" % name, fading(still("zt:" + name, [name, "inanimate"], 0.5, None, {"zt:pitch": pitch, "zt:yaw": yaw}), 20))
    for name in ("osma_laser", "blight_beam"):
        # how far down it points, how thick it is (in tenths), and how far it reaches
        dump(BP, "entities/%s.json" % name, fading(still("zt:" + name, [name, "inanimate"], 0.5, None, {
            "zt:pitch": pitch, "zt:thick": int_prop(0, 40), "zt:reach": number(0.0, 160.0, 16.0)}), 20))
    dump(BP, "entities/blight_glob.json", fading(still("zt:blight_glob", ["blight_glob", "inanimate"], 1.0), 12))
    # (how much of it is still there)
    dump(BP, "entities/blight_pool.json", fading(still("zt:blight_pool", ["blight_pool", "inanimate"], 0.5, None, {"zt:left": number(0.0, 1.0, 1.0)}), 30))


# =============================================================================
# How they look
# =============================================================================
def clients():
    A, skin, small = "animation.zt.osmatron.", "textures/entity/osmatron/", "animation.zt."
    known = [a[len(A):] for a in load(RP, "animations/osmatron.animation.json")["animations"] if a.startswith(A)]
    him = lit(client("zt:osmatron", "geometry.zt.osmatron", {n: skin + "osmatron_%d" % k for k, n in enumerate(("default", "fire", "blight"))}, "controller.render.zt.osmatron",
                     {**{n: A + n for n in known if n != "death"}, "main": "controller.animation.zt.osmatron"}, ["alive", "aim", "main"], "16.0", "zt_osmatron_egg"))
    # v.act: what he's doing; v.phase: which phase he's in; v.go: how he goes; and the rest without the jumps
    him["minecraft:client_entity"]["description"]["scripts"].update({
        "initialize": INITIALIZE, "pre_animation": [*told("zt:anim", "act"), *told("zt:phase", "phase", "q.variant"), *told("zt:go", "go", "q.skin_id"), *PRE]})
    dump(RP, "entity/osmatron.entity.json", him)
    dump(RP, "entity/osmatron_corpse.entity.json", lit(client(
        "zt:osmatron_corpse", "geometry.zt.osmatron", {"default": skin + "osmatron_2", "burnt": skin + "osmatron_3"}, "controller.render.zt.osmatron_corpse",
        {"death": A + "death"}, ["death"], "16.0")))
    for name, look, scale in (("osma_rocket", "osma_rocket", "16.0"), ("blight_rocket", "osma_rocket", "2.6")):
        dump(RP, "entity/%s.entity.json" % name, lit(client("zt:" + name, "geometry.zt." + look, {"default": skin + look}, "controller.render.zt.osma_rocket",
                                                            {"fly": small + "osma_rocket.fly"}, ["fly"], scale)))
    dump(RP, "entity/osma_laser.entity.json", client("zt:osma_laser", "geometry.zt.osma_laser", {"default": skin + "osma_laser"}, "controller.render.zt.osma_plain",
                                                     {"shine": small + "osma_laser.shine"}, ["shine"], "16.0", material="entity_beam_additive"))
    dump(RP, "entity/blight_beam.entity.json", client("zt:blight_beam", "geometry.zt.light_beam", {"default": skin + "blight_beam"}, "controller.render.zt.osma_plain",
                                                      {"shine": small + "light_beam.shine"}, ["shine"], "4.0", material="entity_beam_additive"))
    dump(RP, "entity/blight_glob.entity.json", client("zt:blight_glob", "geometry.zt.blight_glob", {"default": skin + "blight_glob"}, "controller.render.zt.osma_plain",
                                                      {"tumble": small + "blight_glob.tumble"}, ["tumble"], "16.0"))
    pool = client("zt:blight_pool", "geometry.zt.blight_pool", {"default": skin + "blight_pool"}, "controller.render.zt.osma_plain", {"lie": small + "blight_pool.lie"}, ["lie"], "16.0")
    # (a pool whose size doesn't come through is a whole one)
    pool["minecraft:client_entity"]["description"]["scripts"].update({
        "initialize": ["v.left = 1.0;", "v.told = 0.0;"], "pre_animation": ["v.told = q.property('zt:left');", "v.left = v.told > 0.01 ? v.told : v.left;"]})
    dump(RP, "entity/blight_pool.entity.json", pool)

    plain = {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]}
    shone = [{"*": "Material.default"}] + [{b: "Material.halo"} for b in sorted(HALOS)]
    dump(RP, "render_controllers/osmatron.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {
        "controller.render.zt.osmatron": {
            **plain, "arrays": {"textures": {"Array.skins": ["Texture.default", "Texture.fire", "Texture.blight"]}}, "materials": shone, "textures": ["Array.skins[v.phase]"],
            # (he isn't there before he's up in the sky)
            "part_visibility": [{"*": "v.act != 13 || q.life_time > 0.25"}] + [{b: "v.act == 4 || v.act == 12"} for b in ("flashR", "flashL")] + [{"glare": "v.act == 6 || v.act == 12"}]},
        "controller.render.zt.osmatron_corpse": {
            **plain, "arrays": {"textures": {"Array.skins": ["Texture.default", "Texture.burnt"]}}, "textures": ["Array.skins[q.life_time > 10.0]"],
            "part_visibility": [{"*": True}] + [{b: False} for b in sorted(HALOS)]},
        "controller.render.zt.osma_rocket": {**plain, "materials": [{"*": "Material.default"}, {"flame": "Material.halo"}]},
        "controller.render.zt.osma_plain": plain,
    }})


def green_beam():
    """The beam of light out of a player's hand (gen_magmatizm_art.py: beam) in the colors of the blight."""
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(os.path.join(RP, "textures", "entity", "zt_light_beam.png")).convert("RGBA")).astype(float)
    k = (a[..., :3].max(axis=2) / 255)[..., None]
    dark, mid, light = (np.array(c, float) for c in ((20, 58, 4), (120, 206, 30), (244, 255, 210)))
    a[..., :3] = np.where(k < 0.6, dark + (mid - dark) * k / 0.6, mid + (light - mid) * (k - 0.6) / 0.4)
    Image.fromarray(a.round().clip(0, 255).astype("uint8")).save(out("textures", "entity", "osmatron", "blight_beam.png"))


# =============================================================================
# What he leaves
# =============================================================================
def items():
    # (so a tap reaches the scripts on a phone too)
    fireproof("zt:soul_of_blight", {
        "minecraft:use_modifiers": {"use_duration": 0.3, "movement_modifier": 1.0}, "minecraft:hand_equipped": False, "minecraft:rarity": "epic",
        "minecraft:cooldown": {"category": "zt_soul_of_blight", "duration": 0.25, "type": "use"}}, 1, "equipment")
    # the player's arms as it shoots, launches, burns and crushes (they see their own hand give a little)
    held = lambda much, up=0: ["v.is_first_person ? 0 : (%d + q.target_x_rotation) * %.2f" % (-88 - up, much), "v.is_first_person ? 0 : %.1f" % (-6 * much), 0]  # noqa: E731
    left = ["v.is_first_person ? 0 : (-80 + q.target_x_rotation)", "v.is_first_person ? 0 : 24", 0]
    nil = [0, 0, 0]
    kicks = [(0.0, nil)] + [(0.1 + n * 0.3 + d, v) for n in range(5) for d, v in ((0.02, nil), (0.06, [0, 0.4, 1.8]), (0.22, [0, 0, 0.2]))]
    P = "animation.zt.soul_of_blight."
    dump(RP, "animations/soul_of_blight.animation.json", {"format_version": "1.10.0", "animations": {
        P + "guns": {"animation_length": 2.7, "bones": {
            "rightArm": {"rotation": {"0.0": held(0), "0.1": held(1), "2.5": held(1), "2.7": held(0)},
                         "position": ["math.sin(q.anim_time * 5400) * 0.22", "math.cos(q.anim_time * 4700) * 0.2", "math.abs(math.sin(q.anim_time * 3600)) * 0.7"]},
            "leftArm": {"rotation": {"0.0": nil, "0.1": left, "2.5": left, "2.7": nil}}}},
        P + "rockets": {"animation_length": 1.9, "bones": {"rightArm": {"rotation": {"0.0": held(0), "0.1": held(1, 34), "1.7": held(1, 34), "1.9": held(0)}, "position": keys(*kicks, (1.9, nil))}}},
        P + "ray": {"animation_length": 3.6, "bones": {
            "rightArm": {"rotation": {"0.0": held(0), "0.15": held(1), "3.4": held(1), "3.6": held(0)}, "position": ["math.sin(q.anim_time * 2900) * 0.12", "math.sin(q.anim_time * 2300) * 0.12", 0.5]},
            "leftArm": {"rotation": {"0.0": nil, "0.15": left, "3.4": left, "3.6": nil}}}},
        # (an open hand up, and down with them all)
        P + "crush": {"animation_length": 1.7, "bones": {
            "rightArm": {"rotation": {"0.0": held(0), "0.25": held(1), "1.0": held(1, 62), "1.15": held(1, -34), "1.45": held(1, -34), "1.7": held(0)},
                         "position": keys((0.0, nil), (0.25, nil), (1.0, [0, 1.2, 0]), (1.15, [0, -1.4, 0.6]), (1.45, [0, -1.4, 0.4]), (1.7, nil))}}},
    }})


# =============================================================================
# Effects
# =============================================================================
def effects():
    age = "v.particle_age / v.particle_lifetime"
    once = {"minecraft:emitter_lifetime_once": {"active_time": 0.05}}
    PUFF = "textures/particle/zt_smoke"
    CHIP = "textures/particle/zt_clay_chip"
    SPARK = "textures/particle/zt_spark"
    P = {}

    def tint(*stops):
        """Its colors over its life: (when, color), or only the colors, evenly spread."""
        if len(stops[0]) != 2:
            stops = [(k / (len(stops) - 1), c) for k, c in enumerate(stops)]
        return {"color": {"gradient": {"%.2f" % t: c for t, c in stops}, "interpolant": age}}

    def puffs(size):
        """A cloud of smoke that turns to nothing (four pictures of it)."""
        return {"size": [size, size], "facing_camera_mode": "lookat_xyz", "uv": {"texture_width": 64, "texture_height": 16, "flipbook": {
            "base_UV": [0, 0], "size_UV": [16, 16], "step_UV": [16, 0], "frames_per_second": 6, "max_frame": 4, "stretch_to_lifetime": True, "loop": False}}}

    def flat(size, px, texture_px=None):
        return {"size": [size, size], "facing_camera_mode": "emitter_transform_xz", "uv": {"texture_width": px, "texture_height": px, "uv": [0, 0], "uv_size": [px, px]}}

    def add(name, material, count, shape, life, speed, motion, look, colors, texture="textures/particle/zt_glow", **more):
        P[name] = particle("zt:" + name, material, {
            "minecraft:emitter_rate_instant": {"num_particles": count}, **once, **shape, "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            **({"minecraft:particle_initial_speed": speed} if speed is not None else {}), **({"minecraft:particle_motion_dynamic": motion} if motion is not None else {}),
            "minecraft:particle_appearance_billboard": look, "minecraft:particle_appearance_tinting": colors, **more}, texture)

    sphere = lambda r, way="outwards", shell=False: {"minecraft:emitter_shape_sphere": {"radius": r, "surface_only": shell, "direction": way}}  # noqa: E731
    disc = lambda r, way, shell=False: {"minecraft:emitter_shape_disc": {"radius": r, "plane_normal": "y", "surface_only": shell, "direction": way}}  # noqa: E731
    point = {"minecraft:emitter_shape_point": {}}
    fall = lambda g, drag=0.5, x=0, z=0: {"linear_acceleration": [x, g, z], "linear_drag_coefficient": drag}  # noqa: E731
    R = ["v.particle_random_%d" % k for k in range(5)]
    HEAT = tint((0, [1.0, 0.95, 0.7, 1.0]), (0.3, [1.0, 0.45, 0.12, 1.0]), (0.7, [0.85, 0.08, 0.05, 0.9]), (1, [0.3, 0.0, 0.02, 0.0]))
    BLIGHT = tint((0, [0.95, 1.0, 0.7, 1.0]), (0.35, [0.62, 0.9, 0.16, 1.0]), (1, [0.16, 0.3, 0.02, 0.0]))
    BURNT = tint((0, [1.0, 0.86, 0.5, 1.0]), (0.12, [1.0, 0.5, 0.14, 1.0]), (0.35, [0.5, 0.16, 0.1, 0.95]), (0.6, [0.2, 0.17, 0.18, 0.8]), (1, [0.12, 0.11, 0.13, 0.0]))
    STONE = tint((0, [0.34, 0.3, 0.36, 0.85]), (1, [0.24, 0.21, 0.26, 0.0]))

    # ---- the pillar of four, and the arena that spreads out from it
    add("osma_pulse", "particles_add", "math.round(8 + v.size * 7)", sphere("0.8 * v.size", [0, 1, 0]), "0.6 + %s * 0.7" % R[1], "1.2 + %s * 2.4" % R[2],
        fall(0.8, 0.6, "math.sin(v.particle_age * 420 + %s * 360) * 5" % R[3], "math.cos(v.particle_age * 420 + %s * 360) * 5" % R[3]),
        billboard("(0.08 + %s * 0.14) * (0.7 + v.size * 0.3) * (1 - %s)" % (R[4], age)), HEAT)
    add("osma_front", "particles_add", "math.clamp(v.radius * 4, 14, 150)", disc("v.radius", [0, 1, 0], True), "0.35 + %s * 0.55" % R[1], "1.5 + %s * 5" % R[2], fall(-2.0, 0.8),
        billboard("(0.35 + %s * 0.55) * (1 - %s * 0.8)" % (R[3], age)), HEAT)
    add("osma_rubble", "particles_alpha", "math.round(10 + v.wide * 3)", {"minecraft:emitter_shape_box": {"half_dimensions": ["v.wide", 1.0, "v.wide"], "direction": "outwards"}},
        "0.8 + %s * 0.9" % R[1], "1 + %s * 3" % R[2], fall(-16.0, 0.2), billboard("0.16 + %s * 0.42" % R[3], 16),
        tint([0.34, 0.27, 0.32, 1.0], [0.24, 0.12, 0.15, 1.0], [0.16, 0.1, 0.12, 0.0]), CHIP,
        **{"minecraft:particle_initial_spin": {"rotation": "%s * 360" % R[4], "rotation_rate": "(%s - 0.5) * 700" % R[1]}})

    # ---- his guns: what they shoot flies as fast as the eye can follow (variable.dir, variable.len: which way and how far; variable.size: how thick)
    add("osma_tracer", "particles_add", 1, {"minecraft:emitter_shape_point": {"direction": ["v.dir.x", "v.dir.y", "v.dir.z"]}}, "math.max(0.05, v.len / 140.0)", 140.0, {},
        {"size": ["1.5 * v.size", "0.11 * v.size"], "facing_camera_mode": "lookat_direction", "direction": {"mode": "derive_from_velocity", "min_speed_threshold": 0.01},
         "uv": {"texture_width": 32, "texture_height": 32, "uv": [0, 0], "uv_size": [32, 32]}}, tint([1.0, 0.95, 0.7, 1.0], [1.0, 0.6, 0.25, 1.0]))
    # (three of them, one after the other)
    P["osma_tracer"]["particle_effect"]["components"].update({"minecraft:emitter_lifetime_once": {"active_time": 0.15}})
    del P["osma_tracer"]["particle_effect"]["components"]["minecraft:emitter_rate_instant"]
    P["osma_tracer"]["particle_effect"]["components"]["minecraft:emitter_rate_steady"] = {"spawn_rate": 20, "max_particles": 3}
    # where they strike (variable.size: how far about it)
    add("osma_hit", "particles_add", 9, disc("v.size", "outwards"), "0.15 + %s * 0.3" % R[1], "2 + %s * 7" % R[2], fall(-14.0, 0.6, 0, 0),
        billboard("(0.1 + %s * 0.2) * (1 - %s)" % (R[3], age), 16), tint([1.0, 1.0, 0.85, 1.0], [1.0, 0.65, 0.2, 1.0], [0.8, 0.2, 0.0, 0.0]), SPARK)
    P["osma_hit"]["particle_effect"]["components"]["minecraft:emitter_shape_disc"]["direction"] = ["(%s - 0.5) * 1.6" % R[1], 1, "(%s - 0.5) * 1.6" % R[4]]
    add("osma_dust", "particles_blend", "math.round(3 + v.size * 2)", disc("v.size * 0.6", [0, 1, 0]), "0.45 + %s * 0.5" % R[1], "0.8 + %s * 2" % R[2], fall(0.6, 1.8),
        puffs("(0.5 + %s * 0.6) * (0.7 + v.size * 0.3) * (0.6 + %s * 0.8)" % (R[3], age)), STONE, PUFF)
    # and what falls out of them (variable.dir: to which side)
    add("osma_shells", "particles_alpha", 2, {"minecraft:emitter_shape_sphere": {"radius": 0.3, "direction": ["v.dir.x + (%s - 0.5) * 0.5" % R[1], 0.7, "v.dir.z + (%s - 0.5) * 0.5" % R[2]]}},
        "1.5 + %s * 0.5" % R[1], "3 + %s * 3" % R[2], fall(-22.0, 0.1), billboard("0.2 + %s * 0.12" % R[3], 16), tint([1.0, 0.84, 0.36, 1.0], [0.82, 0.56, 0.18, 1.0], [0.6, 0.38, 0.1, 0.9]), CHIP,
        **{"minecraft:particle_initial_spin": {"rotation": "%s * 360" % R[4], "rotation_rate": 900}, "minecraft:particle_motion_collision": {"coefficient_of_restitution": 0.35, "collision_drag": 3.0, "collision_radius": 0.1}})

    # ---- his rockets: the smoke they leave, and how they go off (variable.size; variable.radius)
    add("osma_trail", "particles_blend", 3, sphere("0.25 * v.size"), "0.5 + %s * 0.6" % R[1], "0.3 + %s * 0.6" % R[2], fall(0.5, 1.0),
        puffs("(0.55 + %s * 0.35 + %s * 0.8) * v.size" % (R[3], age)), BURNT, PUFF)
    add("osma_blast", "particles_blend", "math.clamp(v.radius * 6, 10, 60)", sphere("v.radius * 0.3"), "0.45 + %s * 0.7" % R[1], "v.radius * (0.8 + %s * 1.6)" % R[2], fall(1.6, 2.4),
        puffs("(0.35 + %s * 0.35 + %s * 0.35) * (0.6 + v.radius * 0.4)" % (R[3], age)), BURNT, PUFF)
    add("osma_sparks", "particles_add", "math.round(10 + v.size * 9)", sphere("0.25 * v.size"), "0.35 + %s * 0.6" % R[1], "(3 + %s * 8) * (0.6 + v.size * 0.35)" % R[2], fall(-12.0, 0.6),
        billboard("(0.08 + %s * 0.16) * (0.7 + v.size * 0.3) * (1 - %s * 0.8)" % (R[3], age)), HEAT)

    # ---- his cannon: it draws the light in (variable.size), burns where it strikes, and leaves the ground on fire (variable.radius)
    add("osma_gather", "particles_add", 16, sphere("v.size", "inwards", True), 0.45, "v.size * 2.0", {}, billboard("(0.16 + %s * 0.3) * math.min(1, v.particle_age * 8)" % R[3]),
        tint([1.0, 0.12, 0.08, 0.2], [1.0, 0.85, 0.75, 1.0]))
    add("osma_burn", "particles_add", 14, sphere(0.7), "0.25 + %s * 0.45" % R[1], "4 + %s * 9" % R[2], fall(2.0, 2.0), billboard("(0.3 + %s * 0.7) * (1 - %s * 0.7)" % (R[3], age)),
        tint((0, [1.0, 1.0, 0.95, 1.0]), (0.3, [1.0, 0.35, 0.2, 1.0]), (1, [0.6, 0.0, 0.05, 0.0])))
    add("osma_fire", "particles_alpha", "math.clamp(v.radius * 5, 6, 40)", disc("v.radius", [0, 1, 0]), "0.5 + %s * 0.5" % R[1], "0.8 + %s * 1.8" % R[2], fall(0.6, 0.6),
        {"size": ["(0.35 + %s * 0.4) * (1 - %s * 0.5)" % (R[3], age), "(0.5 + %s * 0.6) * (1 - %s * 0.3)" % (R[3], age)], "facing_camera_mode": "rotate_y",
         "uv": {"texture_width": 16, "texture_height": 256, "flipbook": {"base_UV": [0, 0], "size_UV": [16, 16], "step_UV": [0, 16], "frames_per_second": 20, "max_frame": 16, "loop": True}}},
        tint((0, [1.0, 0.75, 0.7, 1.0]), (0.7, [1.0, 0.5, 0.45, 0.95]), (1, [0.7, 0.2, 0.2, 0.0])), "textures/particle/zt_serpent_fire")

    # ---- his claws, scraping over the stone (variable.dir: which way)
    add("osma_drag", "particles_add", 16, {"minecraft:emitter_shape_sphere": {"radius": 1.0, "direction": ["v.dir.x + (%s - 0.5)" % R[1], "0.5 + %s * 0.7" % R[2], "v.dir.z + (%s - 0.5)" % R[4]]}},
        "0.25 + %s * 0.4" % R[1], "6 + %s * 9" % R[2], fall(-18.0, 0.5), billboard("(0.14 + %s * 0.2) * (1 - %s * 0.8)" % (R[3], age)), HEAT)

    # ---- the blight (variable.radius)
    add("blight_splash", "particles_alpha", "math.clamp(v.radius * 9, 12, 60)", disc("v.radius * 0.4", "outwards"), "0.5 + %s * 0.6" % R[1], "v.radius * (1.2 + %s * 1.6)" % R[2], fall(-13.0, 0.6),
        billboard("(0.16 + %s * 0.3) * (0.6 + v.radius * 0.15)" % R[3], 16), tint([0.86, 1.0, 0.42, 1.0], [0.5, 0.78, 0.1, 1.0], [0.24, 0.4, 0.04, 0.0]), CHIP,
        **{"minecraft:particle_initial_spin": {"rotation": "%s * 360" % R[4], "rotation_rate": "(%s - 0.5) * 600" % R[1]}})
    P["blight_splash"]["particle_effect"]["components"]["minecraft:emitter_shape_disc"]["direction"] = ["(%s - 0.5) * 1.8" % R[1], "0.7 + %s * 0.8" % R[2], "(%s - 0.5) * 1.8" % R[4]]
    add("blight_bubbles", "particles_add", "math.clamp(v.radius * 3, 4, 14)", disc("v.radius * 0.9", [0, 1, 0]), "0.7 + %s * 0.9" % R[1], "0.25 + %s * 0.9" % R[2], fall(0.3, 0.4),
        billboard("(0.08 + %s * 0.16) * math.min(1, v.particle_age * 6)" % R[3]), BLIGHT)
    add("blight_drip", "particles_blend", 4, sphere("0.5 * v.size"), "0.4 + %s * 0.4" % R[1], "0.2 + %s * 0.5" % R[2], fall(-5.0, 0.4), billboard("(0.2 + %s * 0.25) * v.size * (1 - %s * 0.6)" % (R[3], age)), BLIGHT)

    # what rises off the Soul of Blight in somebody's hand
    add("blight_mote", "particles_add", 4, sphere(0.25, [0, 1, 0]), "0.7 + %s * 0.9" % R[1], "0.2 + %s * 0.6" % R[2],
        {"linear_acceleration": ["math.sin(v.particle_age * 300) * 0.8", 0.4, "math.cos(v.particle_age * 260) * 0.8"], "linear_drag_coefficient": 0.6},
        billboard("(0.04 + %s * 0.07) * (1 - %s)" % (R[3], age)), BLIGHT)

    # ---- his mind (variable.radius; variable.life: how long the circle's there before it takes hold)
    add("mind_circle", "particles_blend", 1, point, "v.life", None, None, flat("v.radius * 1.12 * math.min(1, v.particle_age * 6)", 128),
        tint((0, [1.0, 0.2, 0.25, 0.4]), (0.2, [1.0, 0.16, 0.24, 1.0]), (0.8, [1.0, 0.05, 0.12, 1.0]), (1, [1.0, 0.7, 0.7, 0.9])), "textures/particle/zt_summon_circle",
        **{"minecraft:particle_initial_spin": {"rotation": 0, "rotation_rate": 80}})
    add("mind_lift", "particles_add", "math.clamp(v.radius * 5, 10, 48)", disc("v.radius", [0, 1, 0]), "0.7 + %s * 0.6" % R[1], "3 + %s * 7" % R[2], fall(0, 0.3),
        {"size": ["0.07 + %s * 0.08" % R[3], "(0.4 + %s * 0.7) * (1 - %s * 0.5)" % (R[3], age)], "facing_camera_mode": "rotate_y", "uv": {"texture_width": 32, "texture_height": 32, "uv": [0, 0], "uv_size": [32, 32]}},
        tint([1.0, 0.75, 0.75, 0.9], [1.0, 0.12, 0.22, 0.8], [0.5, 0.0, 0.12, 0.0]))

    # ---- a ring of red light that runs out from him (variable.radius), and what bursts out of him with it
    add("osma_nova", "particles_add", 1, {"minecraft:emitter_shape_point": {"offset": [0, 0.2, 0]}}, 0.9, None, None, flat("v.radius * 1.08 * math.sqrt(%s)" % age, 64),
        tint((0, [1.0, 0.8, 0.7, 1.0]), (0.4, [1.0, 0.2, 0.15, 1.0]), (1, [0.7, 0.0, 0.05, 0.0])), "textures/particle/zt_ring")
    add("osma_wave", "particles_add", 150, sphere(4, "outwards", True), "0.8 + %s * 0.5" % R[1], "38 + %s * 10" % R[2], fall(0, 0.6), billboard("2.6 * (1 - %s * 0.8)" % age), HEAT)

    # ---- overheated, and dazed
    add("osma_steam", "particles_blend", 6, sphere("1.2 * v.size", [0, 1, 0]), "0.8 + %s * 0.8" % R[1], "5 + %s * 7" % R[2], fall(1.5, 0.8),
        puffs("(0.9 + %s * 1.2 + %s * 1.6) * v.size" % (R[3], age)), tint([1.0, 1.0, 1.0, 0.85], [0.9, 0.9, 0.92, 0.0]), PUFF)
    add("osma_daze", "particles_add", 9, disc("v.radius", [0, 1, 0], True), "0.5 + %s * 0.4" % R[1], "0.2 + %s * 0.8" % R[2], {}, billboard("(0.45 + %s * 0.45) * (1 - %s)" % (R[3], age), 16),
        tint([1.0, 1.0, 0.8, 1.0], [1.0, 0.85, 0.25, 0.2]), SPARK)

    # ---- as he comes down out of the sky, and as he goes to pieces
    add("osma_fall", "particles_blend", 16, disc(11, [0, 1, 0]), "0.7 + %s * 0.6" % R[1], "16 + %s * 26" % R[2], fall(0, 0.9), puffs("2.2 + %s * 2.4 + %s * 2" % (R[3], age)), BURNT, PUFF)
    add("osma_gore", "particles_alpha", 90, sphere(5), "1.2 + %s * 1.2" % R[1], "9 + %s * 22" % R[2], fall(-20.0, 0.25), billboard("0.3 + %s * 0.8" % R[3], 16),
        tint((0, [0.95, 0.24, 0.2, 1.0]), (0.6, [0.62, 0.06, 0.1, 1.0]), (1, [0.4, 0.03, 0.08, 0.0])), CHIP,
        **{"minecraft:particle_initial_spin": {"rotation": "%s * 360" % R[4], "rotation_rate": "(%s - 0.5) * 900" % R[1]}})
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)
    return P


# =============================================================================
# Sounds and names
# =============================================================================
WARDEN, BLOCK = "sounds/mob/warden/", "sounds/block/"
ALL = ("hostile", 40.0, 240.0)                  # heard all over his arena
WIDE = ("hostile", 24.0, 144.0)
NEAR = ("hostile", 12.0, 64.0)
THREE, FOUR, FIVE = (1, 2, 3), (1, 2, 3, 4), (1, 2, 3, 4, 5)
SOUNDS = {
    # the pillar of four, and the arena it makes
    "zt.osmatron.hum": event(one(BLOCK + "beacon/ambient", 1.0, 0.45), *NEAR),
    "zt.osmatron.locked": event(one(BLOCK + "vault/insert_fail", 0.9, 0.8), "block", 6.0, 24.0),
    "zt.osmatron.key": event(one(BLOCK + "vault/insert", 1.0, 0.6) + one(BLOCK + "vault/activate", 1.0, 0.6), "block", 16.0, 64.0),
    "zt.osmatron.open": event(one(BLOCK + "vault/open_shutter", 1.0, 0.4), *WIDE),
    "zt.osmatron.spread": event(one("sounds/tile/piston/out", 1.0, 0.5) + one("sounds/tile/piston/in", 1.0, 0.45) + several(BLOCK + "grindstone/grindstone", THREE, 0.8, 0.45), *WIDE),
    "zt.osmatron.rise": event(one(BLOCK + "trial_spawner/close_shutter", 1.0, 0.45) + several("sounds/random/smithing_table", THREE, 1.0, 0.45), *WIDE),
    "zt.osmatron.crumble": event(several(BLOCK + "heavy_core/break", FOUR, 1.0, 0.45) + several("sounds/random/explode", (1, 2), 0.7, 0.55), *WIDE),
    "zt.osmatron.far": event(one("sounds/mob/enderdragon/growl1", 1.0, 0.4) + one("sounds/mob/enderdragon/growl3", 1.0, 0.4), *ALL),
    # himself
    "zt.osmatron.ambient": event(several("sounds/mob/guardian/elder_idle", FOUR, 0.9, 0.4) + several(WARDEN + "heartbeat_", FOUR, 1.0, 0.6), *WIDE),
    "zt.osmatron.hurt": event(several("sounds/mob/guardian/elder_hit", FOUR, 0.9, 0.5) + several(WARDEN + "hurt_", FOUR, 0.9, 0.55), "hostile", 16.0, 96.0),
    "zt.osmatron.death": event(one("sounds/mob/guardian/elder_death", 1.0, 0.4) + one("sounds/mob/wither/death", 1.0, 0.5), *ALL),
    "zt.osmatron.roar": event(several(WARDEN + "roar_", THREE, 1.0, 0.5) + several("sounds/mob/enderdragon/growl", (2, 4), 1.0, 0.5), *ALL),
    "zt.osmatron.step": event(several("sounds/mob/creaking/step", FIVE, 1.0, 0.45) + several(WARDEN + "step_", FOUR, 1.0, 0.55), *WIDE),
    "zt.osmatron.fall": event(one("sounds/mob/ghast/fireball4", 1.0, 0.4), *ALL),
    "zt.osmatron.land": event(one("sounds/item/mace/smash_ground_heavy", 1.0, 0.45) + several("sounds/random/explode", (3, 4), 1.0, 0.45), *ALL),
    "zt.osmatron.shift": event(several(WARDEN + "sonic_charge", FOUR, 1.0, 0.45), *ALL),
    "zt.osmatron.burst": event(several(WARDEN + "sonic_boom", FOUR, 1.0, 0.5), *ALL),
    # his claws, and his weight
    "zt.osmatron.claw": event(several("sounds/item/trident/ground_impact", FOUR, 1.0, 0.45) + several("sounds/mob/creaking/attack", FOUR, 1.0, 0.45), *WIDE),
    "zt.osmatron.sweep": event(several("sounds/item/mace/smash_air", THREE, 1.0, 0.45) + several("sounds/mob/breeze/whirl", THREE, 1.0, 0.45), *WIDE),
    "zt.osmatron.slam": event(several("sounds/item/mace/smash_ground", FOUR, 1.0, 0.45), *WIDE),
    "zt.osmatron.crash": event(one("sounds/random/anvil_land", 0.9, 0.4) + several("sounds/mob/irongolem/crack", (1, 2), 1.0, 0.4), *ALL),
    "zt.osmatron.stun": event(several("sounds/mob/ravager/stun", THREE, 1.0, 0.5), *WIDE),
    # his guns
    "zt.osmatron.spin": event(one("sounds/minecart/base", 0.9, 1.7), *WIDE),
    "zt.osmatron.gun": event(one("sounds/fireworks/blast1", 0.9, 1.35) + one("sounds/fireworks/blast1", 0.9, 1.5) + one("sounds/fireworks/largeBlast1", 0.8, 1.5), *WIDE),
    "zt.osmatron.impact": event(several("sounds/dig/stone", FOUR, 0.9, 1.3) + several("sounds/mob/breeze/deflect", THREE, 0.6, 1.6), "hostile", 6.0, 32.0),
    # his rockets
    "zt.osmatron.rocket": event(one("sounds/fireworks/launch1", 1.0, 0.6) + one("sounds/mob/ghast/fireball4", 0.7, 0.8), *WIDE),
    "zt.osmatron.blast": event(several("sounds/random/explode", FOUR, 1.0, 0.8), *WIDE),
    # his cannon
    "zt.osmatron.charge": event(several(WARDEN + "sonic_charge", FOUR, 1.0, 0.8), *WIDE),
    "zt.osmatron.laser": event(several(WARDEN + "sonic_boom", FOUR, 1.0, 0.85), *ALL),
    "zt.osmatron.beaming": event(one("sounds/mob/guardian/attack_loop", 1.0, 0.45), *WIDE),
    "zt.osmatron.sizzle": event(one("sounds/random/fizz", 0.7, 0.7), "hostile", 6.0, 32.0),
    # the blight
    "zt.osmatron.spit": event(several("sounds/mob/slime/attack", (1, 2), 1.0, 0.45) + several("sounds/mob/slime/big", FOUR, 1.0, 0.5), *WIDE),
    "zt.osmatron.splash": event(several("sounds/mob/slime/big", FOUR, 1.0, 0.7) + several(BLOCK + "sculk/charge", FIVE, 0.9, 0.7), "hostile", 10.0, 56.0),
    # his mind
    "zt.osmatron.mind": event(one("sounds/mob/guardian/curse", 0.9, 0.6), *WIDE),
    "zt.osmatron.lift": event(several(BLOCK + "conduit/attack", THREE, 1.0, 0.55), *WIDE),
    "zt.osmatron.crush": event(several("sounds/item/mace/smash_ground", FOUR, 1.0, 0.7) + several(WARDEN + "attack_impact_", (1, 2), 1.0, 0.6), *WIDE),
    # everything at once, and what it does to him
    "zt.osmatron.alarm": event(one(BLOCK + "bell/bell_use01", 1.0, 0.5), *ALL),
    "zt.osmatron.steam": event(one("sounds/random/fizz", 1.0, 0.45), *WIDE),
    # the Soul of Blight
    "zt.soul_of_blight.switch": event(several("sounds/mob/slime/small", FIVE, 0.5, 0.8), "player", 3.0, 12.0),
    "zt.soul_of_blight.ready": event(one(BLOCK + "respawn_anchor/set_spawn1", 0.4, 1.1), "player", 3.0, 12.0),
    "zt.soul_of_blight.gun": event(one("sounds/fireworks/blast1", 0.45, 1.8) + one("sounds/fireworks/blast1", 0.45, 2.0), "player", 6.0, 40.0),
    "zt.soul_of_blight.rocket": event(one("sounds/fireworks/launch1", 0.8, 1.1), "player", 6.0, 40.0),
    "zt.soul_of_blight.blast": event(several("sounds/random/explode", FOUR, 0.7, 1.3), "player", 8.0, 56.0),
    "zt.soul_of_blight.ray": event(several(WARDEN + "sonic_boom", FOUR, 0.7, 1.4), "player", 8.0, 48.0),
    "zt.soul_of_blight.beaming": event(one("sounds/mob/guardian/attack_loop", 0.7, 0.85), "player", 6.0, 32.0),
    "zt.soul_of_blight.lift": event(several(BLOCK + "conduit/attack", THREE, 0.8, 0.9), "player", 8.0, 40.0),
    "zt.soul_of_blight.crush": event(several("sounds/item/mace/smash_ground", FOUR, 0.9, 1.0), "player", 8.0, 48.0),
}
ENTITY_SOUNDS = {"zt:osmatron": {"volume": 1.0, "pitch": [0.94, 1.06], "events": {
    "ambient": "zt.osmatron.ambient", "hurt": "zt.osmatron.hurt", "death": {"sound": "", "volume": 0.0}}}}
NAMES = {
    "entity.zt:osmatron.name": "Osmatron",
    "entity.zt:osmatron_corpse.name": "Fallen Osmatron",
    "entity.zt:osma_rocket.name": "Osmatron's Rocket",
    "entity.zt:osma_laser.name": "Death Laser",
    "entity.zt:blight_glob.name": "Blight",
    "entity.zt:blight_pool.name": "Pool of Blight",
    "entity.zt:blight_rocket.name": "Blight Rocket",
    "entity.zt:blight_beam.name": "Blight Ray",
    "item.spawn_egg.entity.zt:osmatron.name": "Spawn Osmatron",
    "item.zt:soul_of_blight.name": "Soul of Blight",
}


def main():
    boss()
    shots()
    clients()
    green_beam()
    items()
    n = len(effects())
    register("osmatron", ["zt_osmatron_egg", "zt_soul_of_blight"], [], {}, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("osmatron: data written (%d effects, %d sounds)" % (n, len(SOUNDS)))


if __name__ == "__main__":
    main()
