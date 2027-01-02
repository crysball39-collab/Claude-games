"""Writes the data of Asmodeus and what goes with him (gen_asmodeus_blocks.py makes the altar's keyhole, the key and the
arena's blocks; gen_asmodeus_audio.py his theme and the yell; asmodeus_altar.js runs all that; gen_asmodeus_art.py draws and models
him, gen_asmodeus_anims.py moves him, gen_asmodeus_brood.py does both for his brood, gen_asmodeus_ui.py draws the icons; asmodeus.js
runs him, asmodeus_brood.js them, and soul_of_misery.js what he leaves):

  zt:asmodeus           the Demonic Mastermind: 250,000 health, three phases
  zt:asmodeus_corpse    the same, going to pieces
  zt:trite, zt:astaroth, zt:grell, zt:grigori
                        his brood: what bites, what shields and heals him, what rains acid, and what goes after those who fly
  zt:chaos_orb, zt:chaos_ray
                        what he spits, and the light that breaks out of it
  zt:soul_of_misery     what he leaves

What he's doing (zt:anim), how he looks (zt:look: his phase, and three more when he has his shield) and how he goes (zt:go) are each
told to the game in two ways: by a property, and by an event that gives him a variant of some kind (gen_nuke_data.py: acting, told).

    python3 tools/gen_asmodeus_data.py      (after the others)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_asmodeus_anims import INITIALIZE, PRE  # noqa: E402
from gen_asmodeus_art import HALOS  # noqa: E402
from gen_asmodeus_brood import SIZES  # noqa: E402
from gen_crab_data import billboard, particle  # noqa: E402
from gen_fallout_data import register, several  # noqa: E402
from gen_golem_data import client, is_prop, one, spared, still  # noqa: E402
from gen_necrotitan_data import fading, lit, number  # noqa: E402
from gen_nuke_data import acting, bool_prop, dump, event, int_prop, load, told  # noqa: E402
from gen_omegafish_data import EFFECT_IMMUNITY, IMMUNE_CAUSES, is_family  # noqa: E402
from gen_soul_lava import fireproof  # noqa: E402
from gen_tower_anims import keys  # noqa: E402
from gen_tower_art import out  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
FORMAT = "1.21.90"
HP = 250000


# =============================================================================
# What the game has to know of him
# =============================================================================
FAMILY = ["asmodeus", "titan", "zt_ally", "monster", "mob"]


def boss():
    dark_fists = {"test": "has_equipment", "subject": "other", "domain": "hand", "value": "zt:dark_fists"}
    fists = [is_family("player"), dark_fists]
    down = is_prop("zt:down")
    triggers = [spared(is_prop("zt:birth")), spared({"test": "is_family", "subject": "self", "value": "warded"}), spared(is_family("zt_ally"))]
    triggers += [{"cause": c, "deals_damage": "no"} for c in IMMUNE_CAUSES]
    triggers += [
        {"on_damage": {"filters": {"all_of": [down] + fists}}, "damage_multiplier": 20.0},
        {"on_damage": {"filters": {"all_of": fists}}, "damage_multiplier": 5.0},
        {"on_damage": {"filters": down}, "damage_multiplier": 4.0},
    ]
    acts, act_events = acting(16)
    looks, look_events = acting(6, "zt:look", "minecraft:variant")
    goes, go_events = acting(4, "zt:go", "minecraft:skin_id")
    turn = number(-180.0, 180.0, 0.0)
    dump(BP, "entities/asmodeus.json", {"format_version": FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:asmodeus", "is_spawnable": True, "is_summonable": True, "spawn_category": "monster", "properties": {
            # what he's doing (gen_asmodeus_anims.py: ACTS); which phase he's in, and three more when he has his shield; how he goes (0 stands, 2 and 3 turn right and left)
            "zt:anim": int_prop(0, 15), "zt:look": int_prop(0, 5), "zt:go": int_prop(0, 3),
            "zt:moving": bool_prop(), "zt:enraged": bool_prop(), "zt:birth": bool_prop(), "zt:grow": number(0.0, 1.0, 1.0),
            # how far his gun's arm is turned to the right, and how far down it points
            "zt:turn": turn, "zt:aim": number(-90.0, 90.0, 0.0),
            # how far out his front blades strike, and how far round
            "zt:far_r": number(0.0, 64.0, 25.0), "zt:swing_r": turn, "zt:far_l": number(0.0, 64.0, 25.0), "zt:swing_l": turn,
            # stunned: when it all hurts him more
            "zt:down": bool_prop()}},
        "component_groups": {
            "zt:small": {"minecraft:collision_box": {"width": 1.2, "height": 2.6}},
            # nothing hurts him as he comes, while he changes, or while an Astaroth keeps his shield up
            "zt:warded": {"minecraft:type_family": {"family": FAMILY + ["warded"]}},
            **acts, **looks, **goes,
        },
        "components": {
            "minecraft:type_family": {"family": FAMILY},
            "minecraft:health": {"value": HP, "max": HP},
            "minecraft:boss": {"name": "Asmodeus", "should_darken_sky": True, "hud_range": 110},
            "minecraft:collision_box": {"width": 26.0, "height": 46.0},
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
            # (however he comes, he climbs up out of the ground: the screens know that from the start, before his script says anything)
            "minecraft:entity_spawned": {"add": {"component_groups": ["zt:act_13"]}, "set_property": {"zt:anim": 13}},
            "zt:start_birth": {"add": {"component_groups": ["zt:small"]}},
            "zt:end_birth": {"remove": {"component_groups": ["zt:small"]}},
            "zt:ward": {"add": {"component_groups": ["zt:warded"]}},
            "zt:unward": {"remove": {"component_groups": ["zt:warded"]}},
            **act_events, **look_events, **go_events,
        },
    }})
    dump(BP, "entities/asmodeus_corpse.json", still("zt:asmodeus_corpse", ["zt_ally", "inanimate"], 0.5, {
        "minecraft:health": {"value": 1, "max": 1}, "minecraft:persistent": {}, "minecraft:nameable": {"allow_name_tag_renaming": False}}))
    # what he spits, and the light that breaks out of it: how far down it points, how thick it is (in tenths), and how far it reaches
    dump(BP, "entities/chaos_orb.json", fading(still("zt:chaos_orb", ["chaos_orb", "zt_ally", "inanimate"], 1.0), 24))
    dump(BP, "entities/chaos_ray.json", fading(still("zt:chaos_ray", ["chaos_ray", "inanimate"], 0.5, None, {
        "zt:pitch": number(-90.0, 90.0, 0.0), "zt:thick": int_prop(0, 40), "zt:reach": number(0.0, 160.0, 16.0)}), 24))


# =============================================================================
# His brood
# =============================================================================
def mob(name, health, box, more, xp, immune=()):
    """One of them. It's on the titans' side, as their own minions are; and what comes with him (zt:his) doesn't go away by itself."""
    triggers = [spared(is_family("zt_ally"))] + [{"cause": c, "deals_damage": "no"} for c in ("fall", "wither", *immune)]
    dump(BP, "entities/%s.json" % name, {"format_version": FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:" + name, "is_spawnable": True, "is_summonable": True, "spawn_category": "monster"},
        "component_groups": {"zt:his": {"minecraft:persistent": {}}},
        "components": {
            "minecraft:type_family": {"family": [name, "asmodeus_brood", "zt_ally", "monster", "mob"]},
            "minecraft:health": {"value": health, "max": health},
            "minecraft:collision_box": {"width": box[0], "height": box[1]},
            "minecraft:physics": {},
            "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
            "minecraft:nameable": {},
            "minecraft:breathable": {"breathes_air": True, "breathes_water": True, "total_supply": 15, "suffocate_time": 0},
            "minecraft:despawn": {"despawn_from_distance": {}},
            "minecraft:experience_reward": {"on_death": "query.last_hit_by_player ? %d : 0" % xp},
            "minecraft:loot": {"table": "loot_tables/entities/%s.json" % name},
            "minecraft:conditional_bandwidth_optimization": {},
            "minecraft:mob_effect_immunity": {"mob_effects": ["wither"]},
            "minecraft:damage_sensor": {"triggers": triggers},
            **more,
        },
        "events": {"zt:his": {"add": {"component_groups": ["zt:his"]}}},
    }})


def prey(far):
    """Whom those that walk go for: players, and failing them villagers and golems."""
    any_of = lambda *names: {"any_of": [is_family(n) for n in names]}  # noqa: E731
    return {
        "minecraft:behavior.hurt_by_target": {"priority": 1, "entity_types": [{"filters": {"test": "is_family", "subject": "other", "operator": "!=", "value": "zt_ally"}}]},
        "minecraft:behavior.nearest_attackable_target": {"priority": 2, "must_see": False, "reselect_targets": True, "within_radius": far, "entity_types": [
            {"filters": any_of("player", "undead_ally"), "max_dist": far}, {"filters": any_of("villager", "wandering_trader", "irongolem", "snowgolem"), "max_dist": min(far, 32)}]},
        "minecraft:follow_range": {"value": far, "max": far},
    }


def brood():
    wander = {"minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.8}, "minecraft:behavior.look_at_player": {"priority": 8, "look_distance": 8},
              "minecraft:behavior.random_look_around": {"priority": 9}}
    walks = {"minecraft:movement.basic": {}, "minecraft:jump.static": {}, "minecraft:behavior.float": {"priority": 0}}
    mob("trite", 20, (1.3, 0.8), {
        **prey(40), **wander, **walks, "minecraft:movement": {"value": 0.32}, "minecraft:can_climb": {}, "minecraft:navigation.climb": {"can_path_over_water": True},
        "minecraft:attack": {"damage": 6, "effect_name": "wither", "effect_duration": 3},
        "minecraft:behavior.leap_at_target": {"priority": 4, "yd": 0.4, "must_be_on_ground": True}, "minecraft:behavior.melee_box_attack": {"priority": 5, "speed_multiplier": 1.1, "track_target": True},
    }, 5)
    mob("astaroth", 300, (2.4, 3.4), {
        **prey(64), **wander, **walks, "minecraft:movement": {"value": 0.24}, "minecraft:navigation.walk": {"can_path_over_water": True, "avoid_damage_blocks": True},
        "minecraft:variable_max_auto_step": {"base_value": 1.0625, "jump_prevented_value": 0.5625}, "minecraft:knockback_resistance": {"value": 0.7}, "minecraft:fire_immune": {},
        "minecraft:attack": {"damage": 12}, "minecraft:behavior.melee_box_attack": {"priority": 5, "speed_multiplier": 1.0, "track_target": True},
    }, 40)
    # (these two float where their script steers them: asmodeus_brood.js)
    floats = {"minecraft:physics": {"has_gravity": False}, "minecraft:movement": {"value": 0.0}, "minecraft:movement.basic": {}}
    mob("grell", 60, (1.2, 2.0), floats, 12, ("magic",))
    mob("grigori", 30, (0.9, 0.8), floats, 8)
    some = lambda item, lo, hi: {"rolls": 1, "entries": [{"type": "item", "name": item, "weight": 1, "functions": [  # noqa: E731
        {"function": "set_count", "count": {"min": lo, "max": hi}}, {"function": "looting_enchant", "count": {"min": 0, "max": 1}}]}]}
    for name, pools in {"trite": [some("minecraft:string", 0, 2)], "astaroth": [some("minecraft:obsidian", 1, 3), some("minecraft:diamond", 0, 2)], "grell": [some("minecraft:slime_ball", 0, 3)],
                        "grigori": [some("minecraft:phantom_membrane", 0, 1)]}.items():
        dump(BP, "loot_tables/entities/%s.json" % name, {"pools": pools})


# =============================================================================
# How they look
# =============================================================================
def clients():
    A, skin = "animation.zt.asmodeus.", "textures/entity/asmodeus/"
    known = [a[len(A):] for a in load(RP, "animations/asmodeus.animation.json")["animations"] if a.startswith(A)]
    him = lit(client("zt:asmodeus", "geometry.zt.asmodeus", {n: skin + "asmodeus_%d" % k for k, n in enumerate(("default", "second", "third"))} | {"shield": skin + "hellshield"}, "controller.render.zt.asmodeus",
                     {**{n: A + n for n in known if n != "death"}, "main": "controller.animation.zt.asmodeus"}, ["alive", "aim", "shielded", "main"], "16.0", "zt_asmodeus_egg"))
    d = him["minecraft:client_entity"]["description"]
    d["geometry"]["shield"] = "geometry.zt.hellshield"
    d["render_controllers"].append("controller.render.zt.hellshield")
    # v.act: what he's doing; v.look: how he looks; v.go: how he goes; and the rest without the jumps
    d["scripts"].update({"initialize": INITIALIZE, "pre_animation": [*told("zt:anim", "act"), *told("zt:look", "look", "q.variant"), *told("zt:go", "go", "q.skin_id"), *PRE]})
    dump(RP, "entity/asmodeus.entity.json", him)
    dump(RP, "entity/asmodeus_corpse.entity.json", lit(client(
        "zt:asmodeus_corpse", "geometry.zt.asmodeus", {"default": skin + "asmodeus_2", "burnt": skin + "asmodeus_3"}, "controller.render.zt.asmodeus_corpse", {"death": A + "death"}, ["death"], "16.0")))
    for name, size in SIZES.items():
        dump(RP, "entity/%s.entity.json" % name, client("zt:" + name, "geometry.zt." + name, {"default": skin + name}, "controller.render.zt.asmodeus_plain", {"move": "animation.zt.%s.move" % name}, ["move"],
                                                        size, "zt_%s_egg" % name))
    dump(RP, "entity/chaos_orb.entity.json", lit(client("zt:chaos_orb", "geometry.zt.blue_orb", {"default": skin + "chaos_orb"}, "controller.render.zt.chaos_orb", {"spin": "animation.zt.blue_orb.spin"}, ["spin"], "14.0")))
    dump(RP, "entity/chaos_ray.entity.json", client("zt:chaos_ray", "geometry.zt.light_beam", {"default": skin + "chaos_ray"}, "controller.render.zt.asmodeus_plain", {"shine": "animation.zt.light_beam.shine"}, ["shine"], "4.0",
                                                    material="entity_beam_additive"))
    plain = {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]}
    dump(RP, "render_controllers/asmodeus.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {
        "controller.render.zt.asmodeus": {
            **plain, "arrays": {"textures": {"Array.skins": ["Texture.default", "Texture.second", "Texture.third"]}}, "textures": ["Array.skins[v.phase]"],
            "materials": [{"*": "Material.default"}] + [{b: "Material.halo"} for b in sorted(HALOS)],
            # (he isn't there before he's down in the ground)
            "part_visibility": [{"*": "v.act != 13 || q.life_time > 0.25"}, {"flash": "v.act == 1"}, {"glow": "v.act == 7"}]},
        "controller.render.zt.hellshield": {"geometry": "Geometry.shield", "materials": [{"*": "Material.halo"}], "textures": ["Texture.shield"], "part_visibility": [{"*": "v.shield > 0.02"}]},
        "controller.render.zt.asmodeus_corpse": {
            **plain, "arrays": {"textures": {"Array.skins": ["Texture.default", "Texture.burnt"]}}, "textures": ["Array.skins[q.life_time > 9.5]"],
            "part_visibility": [{"*": True}] + [{b: False} for b in sorted(HALOS)]},
        "controller.render.zt.chaos_orb": {**plain, "materials": [{"*": "Material.default"}, {"halo": "Material.halo"}]},
        "controller.render.zt.asmodeus_plain": plain,
    }})


def toned(source, name, stops):
    """A picture the pack has already, in other colors: by how light each dot of it is."""
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(os.path.join(RP, "textures", "entity", source + ".png")).convert("RGBA")).astype(float)
    k = a[..., :3] @ [0.3, 0.59, 0.11] / 255
    for c in range(3):
        a[..., c] = np.interp(k, [s[0] for s in stops], [s[1][c] for s in stops])
    Image.fromarray(a.round().clip(0, 255).astype("uint8")).save(out("textures", "entity", "asmodeus", name + ".png"))


def star():
    """A Devilstar: five points of iron, white-hot in its middle, and the glow about it."""
    import numpy as np
    from PIL import Image
    n = 32
    y, x = np.mgrid[0:n, 0:n] - (n - 1) / 2
    r, a = np.hypot(x, y), np.arctan2(x, -y)
    # (how far out its edge is at that angle: straight from a point to the notch beside it)
    half = np.pi / 5
    t = np.abs((a + half) % (2 * half) - half)
    tip, notch = 13.6, 5.4
    edge = tip * notch * np.sin(half) / (tip * np.sin(t) + notch * np.sin(half - t))
    k = np.clip(r / edge, 0, 1)
    side = np.where(((a + 2 * np.pi) % (2 * half)) < half, 1.0, 0.72)          # (each point's two faces)
    stops = [0, 0.3, 0.55, 0.85, 1]
    px = np.zeros((n, n, 4))
    for c, ramp in enumerate(((255, 255, 255, 236, 140), (250, 214, 132, 62, 18), (214, 110, 40, 20, 10))):
        px[..., c] = np.interp(k, stops, ramp) * np.where(k > 0.3, side, 1)
    px[..., 3] = 255
    glow = np.clip(1 - (r - edge) / 5.0, 0, 1) ** 2 * np.clip((15.6 - r) / 3, 0, 1)
    far = r > edge
    px[far] = np.stack([np.full(far.sum(), 255.0), np.full(far.sum(), 84.0), np.full(far.sum(), 24.0), glow[far] * 170], axis=1)
    Image.fromarray(px.round().clip(0, 255).astype("uint8")).save(out("textures", "particle", "zt_devilstar.png"))


# =============================================================================
# What he leaves
# =============================================================================
def items():
    # (so a tap reaches the scripts on a phone too)
    fireproof("zt:soul_of_misery", {
        "minecraft:use_modifiers": {"use_duration": 0.3, "movement_modifier": 1.0}, "minecraft:hand_equipped": False, "minecraft:rarity": "epic",
        "minecraft:cooldown": {"category": "zt_soul_of_misery", "duration": 0.25, "type": "use"}}, 1, "equipment")
    # the player's arms as the stars fly out of them, and as the shield goes up (the others are the Soul of Blight's own: gen_osmatron_data.py)
    first = lambda third: ["v.is_first_person ? 0 : %s" % t if t else 0 for t in third]  # noqa: E731
    nil = [0, 0, 0]
    P = "animation.zt.soul_of_misery."
    dump(RP, "animations/soul_of_misery.animation.json", {"format_version": "1.10.0", "animations": {
        # thrown wide, with each ring
        P + "stars": {"animation_length": 2.4, "bones": {
            "rightArm": {"rotation": {"0.0": nil, "0.15": first([-20, 0, 70]), "0.3": first([-10, 0, 104]), "0.7": first([-14, 0, 82]), "0.8": first([-10, 0, 108]), "1.2": first([-14, 0, 82]), "1.3": first([-10, 0, 108]),
                                      "1.7": first([-14, 0, 82]), "1.8": first([-10, 0, 108]), "2.1": first([-10, 0, 90]), "2.4": nil},
                         "position": keys((0.0, nil), (0.3, [0, 1.0, 0]), (0.7, [0, 0.2, 0]), (0.8, [0, 1.0, 0]), (1.2, [0, 0.2, 0]), (1.3, [0, 1.0, 0]), (1.7, [0, 0.2, 0]), (1.8, [0, 1.0, 0]), (2.4, nil))},
            "leftArm": {"rotation": {"0.0": nil, "0.15": first([-20, 0, -70]), "0.3": first([-10, 0, -104]), "0.7": first([-14, 0, -82]), "0.8": first([-10, 0, -108]), "1.2": first([-14, 0, -82]), "1.3": first([-10, 0, -108]),
                                     "1.7": first([-14, 0, -82]), "1.8": first([-10, 0, -108]), "2.1": first([-10, 0, -90]), "2.4": nil}}}},
        # crossed before them, and flung up
        P + "shield": {"animation_length": 1.1, "bones": {
            "rightArm": {"rotation": {"0.0": nil, "0.2": first([-84, -34, 0]), "0.45": first([-84, -34, 0]), "0.6": first([-168, 14, 0]), "0.9": first([-164, 14, 0]), "1.1": nil},
                         "position": keys((0.0, nil), (0.2, [0, -0.8, 0]), (0.45, [0, -0.8, 0]), (0.6, [0, 1.6, 0]), (0.9, [0, 1.2, 0]), (1.1, nil))},
            "leftArm": {"rotation": {"0.0": nil, "0.2": first([-84, 34, 0]), "0.45": first([-84, 34, 0]), "0.6": first([-168, -14, 0]), "0.9": first([-164, -14, 0]), "1.1": nil}}}},
    }})


# =============================================================================
# Effects
# =============================================================================
def effects():
    age = "v.particle_age / v.particle_lifetime"
    once = {"minecraft:emitter_lifetime_once": {"active_time": 0.05}}
    PUFF, CHIP, SPARK = ("textures/particle/zt_" + n for n in ("smoke", "clay_chip", "spark"))
    FLAME = "textures/blocks/zt_hellfire"
    P = {}

    def tint(*stops):
        """Its colors over its life: (when, color), or only the colors, evenly spread."""
        if len(stops[0]) != 2:
            stops = [(k / (len(stops) - 1), c) for k, c in enumerate(stops)]
        return {"color": {"gradient": {"%.2f" % t: c for t, c in stops}, "interpolant": age}}

    def flames(wide, high, facing="rotate_y"):
        """The green fire, in motion."""
        return {"size": [wide, high], "facing_camera_mode": facing, "uv": {"texture_width": 16, "texture_height": 256, "flipbook": {
            "base_UV": [0, 0], "size_UV": [16, 16], "step_UV": [0, 16], "frames_per_second": 16, "max_frame": 16, "loop": True}}}

    def puffs(size):
        """A cloud of smoke that turns to nothing (four pictures of it)."""
        return {"size": [size, size], "facing_camera_mode": "lookat_xyz", "uv": {"texture_width": 64, "texture_height": 16, "flipbook": {
            "base_UV": [0, 0], "size_UV": [16, 16], "step_UV": [16, 0], "frames_per_second": 6, "max_frame": 4, "stretch_to_lifetime": True, "loop": False}}}

    def flat(size, px):
        return {"size": [size, size], "facing_camera_mode": "emitter_transform_xz", "uv": {"texture_width": px, "texture_height": px, "uv": [0, 0], "uv_size": [px, px]}}

    def add(name, material, count, shape, life, speed, motion, look, colors, texture="textures/particle/zt_glow", **more):
        P[name] = particle("zt:" + name, material, {
            "minecraft:emitter_rate_instant": {"num_particles": count}, **once, **shape, "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            **({"minecraft:particle_initial_speed": speed} if speed is not None else {}), **({"minecraft:particle_motion_dynamic": motion} if motion is not None else {}),
            "minecraft:particle_appearance_billboard": look, "minecraft:particle_appearance_tinting": colors, **more}, texture)

    sphere = lambda r, way="outwards", shell=False: {"minecraft:emitter_shape_sphere": {"radius": r, "surface_only": shell, "direction": way}}  # noqa: E731
    disc = lambda r, way, shell=False: {"minecraft:emitter_shape_disc": {"radius": r, "plane_normal": "y", "surface_only": shell, "direction": way}}  # noqa: E731
    fall = lambda g, drag=0.5, x=0, z=0: {"linear_acceleration": [x, g, z], "linear_drag_coefficient": drag}  # noqa: E731
    R = ["v.particle_random_%d" % k for k in range(5)]
    HELL = tint((0, [0.95, 1.0, 0.8, 1.0]), (0.3, [0.5, 1.0, 0.3, 1.0]), (0.7, [0.16, 0.7, 0.12, 0.9]), (1, [0.02, 0.3, 0.04, 0.0]))
    LIT = tint((0, [1.0, 1.0, 1.0, 1.0]), (0.7, [0.85, 1.0, 0.8, 0.95]), (1, [0.4, 0.8, 0.3, 0.0]))
    # what's hot of his: his stars, his orb
    EMBER = tint((0, [1.0, 0.96, 0.74, 1.0]), (0.3, [1.0, 0.5, 0.14, 1.0]), (0.7, [0.86, 0.14, 0.05, 0.9]), (1, [0.3, 0.02, 0.02, 0.0]))
    VIOLET = tint((0, [0.96, 0.86, 1.0, 1.0]), (0.35, [0.68, 0.36, 1.0, 1.0]), (1, [0.2, 0.04, 0.42, 0.0]))
    # comes up fast, and goes out at the end
    burn = "math.min(1, v.particle_age * 9) * (1 - math.pow(%s, 3))" % age

    # ---- his altar (variable.size): light that turns about its keyhole; and where a block of it's missing
    add("hell_pulse", "particles_add", "math.round(8 + v.size * 7)", sphere("0.8 * v.size", [0, 1, 0]), "0.6 + %s * 0.7" % R[1], "1.2 + %s * 2.4" % R[2],
        fall(0.8, 0.6, "math.sin(v.particle_age * 420 + %s * 360) * 5" % R[3], "math.cos(v.particle_age * 420 + %s * 360) * 5" % R[3]),
        billboard("(0.08 + %s * 0.14) * (0.7 + v.size * 0.3) * (1 - %s)" % (R[4], age)), HELL)
    add("hell_hint", "particles_alpha", 1, {"minecraft:emitter_shape_point": {"offset": [0, 0, 0]}}, 5.0, None, None,
        flames("0.34 + 0.05 * math.sin(v.particle_age * 400)", "0.42 + 0.06 * math.sin(v.particle_age * 400)"), LIT, FLAME)
    # from its posts to the keyhole (variable.dir, variable.len: which way, and how far)
    add("hell_line", "particles_add", 7, {"minecraft:emitter_shape_sphere": {"radius": 0.12, "direction": ["v.dir.x", "v.dir.y", "v.dir.z"]}}, "0.3 + %s * 0.15" % R[1], "v.len * (1.6 + %s)" % R[2], {},
        billboard("(0.09 + %s * 0.1) * (1 - %s * 0.5)" % (R[3], age)), HELL)

    # ---- the arena as it spreads (variable.radius) and rises (variable.wide), and the fire in its middle (variable.high, variable.wide)
    add("hell_front", "particles_alpha", "math.clamp(v.radius * 3.4, 12, 130)", disc("v.radius", [0, 1, 0], True), "0.35 + %s * 0.45" % R[1], "0.6 + %s * 2" % R[2], {},
        flames("(0.5 + %s * 0.4) * %s" % (R[3], burn), "(0.8 + %s * 0.9) * %s" % (R[3], burn)), LIT, FLAME)
    add("hell_rubble", "particles_alpha", "math.round(8 + v.wide * 3)", {"minecraft:emitter_shape_box": {"half_dimensions": ["v.wide", 1.0, "v.wide"], "direction": "outwards"}},
        "0.8 + %s * 0.9" % R[1], "1 + %s * 3" % R[2], fall(-16.0, 0.2), billboard("0.16 + %s * 0.42" % R[3], 16),
        tint([0.26, 0.23, 0.27, 1.0], [0.17, 0.14, 0.18, 1.0], [0.1, 0.08, 0.1, 0.0]), CHIP,
        **{"minecraft:particle_initial_spin": {"rotation": "%s * 360" % R[4], "rotation_rate": "(%s - 0.5) * 700" % R[1]}})
    add("hell_column", "particles_alpha", "math.round(6 + v.wide * 1.5)", disc("v.wide", [0, 1, 0]), "0.9 + %s * 0.7" % R[1], "v.high * (0.45 + %s * 0.5)" % R[2], fall(0, 0.3),
        flames("(1.1 + v.wide * 0.32) * (0.7 + %s * 0.6) * %s" % (R[3], burn), "(2.0 + v.wide * 0.55) * (0.7 + %s * 0.6) * %s" % (R[3], burn)), LIT, FLAME)

    # ---- a Devilstar: where it is just then it says itself, as devilstars.js does (variable.dir: which way; variable.speed: blocks a second; variable.life;
    # variable.high: how far it comes down first, over so many blocks: variable.bend; variable.size)
    gone = "(v.speed * v.particle_age)"
    add("devilstar", "particles_blend", 1, {"minecraft:emitter_shape_point": {}}, "v.life", None, None, billboard("v.size * math.min(1, v.particle_age * 12)", 32), {"color": [1, 1, 1, 1]}, "textures/particle/zt_devilstar",
        **{"minecraft:particle_motion_parametric": {
            "relative_position": ["v.dir.x * " + gone, "v.dir.y * %s - v.high * (1 - math.pow(math.max(0, 1 - %s / v.bend), 2))" % (gone, gone), "v.dir.z * " + gone],
            "rotation": "v.particle_age * 760 + v.particle_random_1 * 360"}})
    # where one strikes, and what flies off it
    add("star_burst", "particles_add", "math.round(8 + v.size * 7)", sphere("0.2 * v.size"), "0.25 + %s * 0.4" % R[1], "(2.5 + %s * 6) * (0.6 + v.size * 0.4)" % R[2], fall(-9.0, 0.8),
        billboard("(0.08 + %s * 0.15) * (0.7 + v.size * 0.3) * (1 - %s * 0.8)" % (R[3], age), 16), EMBER, SPARK)

    # ---- his shield: what an Astaroth sends him (variable.dir, variable.len), and how it goes to pieces (variable.radius)
    add("hell_feed", "particles_add", 12, {"minecraft:emitter_shape_sphere": {"radius": 0.5, "direction": ["v.dir.x", "v.dir.y", "v.dir.z"]}}, "0.7 + %s * 0.12" % R[1], "v.len * 1.3", {},
        billboard("(0.3 + %s * 0.35) * (1 - %s * 0.4)" % (R[3], age)), HELL)
    add("shield_burst", "particles_add", 150, sphere("v.radius", "outwards", True), "0.9 + %s * 0.8" % R[1], "6 + %s * 14" % R[2], fall(-9.0, 0.3), billboard("(0.7 + %s * 1.3) * (1 - %s * 0.7)" % (R[3], age), 16), HELL, CHIP,
        **{"minecraft:particle_initial_spin": {"rotation": "%s * 360" % R[4], "rotation_rate": "(%s - 0.5) * 800" % R[1]}})
    # what hits it glances off
    add("shield_glance", "particles_add", 10, sphere(0.3), "0.25 + %s * 0.3" % R[1], "2 + %s * 4" % R[2], fall(-4.0, 1.0), billboard("(0.1 + %s * 0.16) * (1 - %s * 0.7)" % (R[3], age), 16), HELL, CHIP)

    # ---- what breaks out of him (variable.radius), and what gathers in him (variable.size)
    add("hell_nova", "particles_add", 1, {"minecraft:emitter_shape_point": {"offset": [0, 0.2, 0]}}, 0.9, None, None, flat("v.radius * 1.08 * math.sqrt(%s)" % age, 64),
        tint((0, [0.9, 1.0, 0.75, 1.0]), (0.4, [0.4, 1.0, 0.25, 1.0]), (1, [0.02, 0.5, 0.05, 0.0])), "textures/particle/zt_ring")
    add("hell_wave", "particles_add", 150, sphere(5, "outwards", True), "0.8 + %s * 0.5" % R[1], "38 + %s * 10" % R[2], fall(0, 0.6), billboard("2.8 * (1 - %s * 0.8)" % age), HELL)
    add("hell_blast", "particles_blend", "math.clamp(v.radius * 6, 10, 70)", sphere("v.radius * 0.3"), "0.5 + %s * 0.7" % R[1], "v.radius * (0.8 + %s * 1.6)" % R[2], fall(1.6, 2.4),
        puffs("(0.35 + %s * 0.35 + %s * 0.35) * (0.6 + v.radius * 0.4)" % (R[3], age)),
        tint((0, [0.95, 1.0, 0.7, 1.0]), (0.12, [0.5, 1.0, 0.3, 1.0]), (0.35, [0.16, 0.46, 0.14, 0.95]), (0.6, [0.15, 0.18, 0.15, 0.8]), (1, [0.1, 0.11, 0.1, 0.0])), PUFF)
    add("hell_gather", "particles_add", 16, sphere("v.size", "inwards", True), 0.45, "v.size * 2.0", {}, billboard("(0.16 + %s * 0.3) * (0.7 + v.size * 0.05) * math.min(1, v.particle_age * 8)" % R[3]), HELL)
    # a hole in the floor that something crawls out of
    add("hell_hole", "particles_alpha", 14, disc("v.radius", [0, 1, 0]), "0.6 + %s * 0.6" % R[1], "0.8 + %s * 2.4" % R[2], {},
        flames("(0.4 + %s * 0.4) * %s" % (R[3], burn), "(0.7 + %s * 0.8) * %s" % (R[3], burn)), LIT, FLAME)

    # ---- the Chaos Orb: what gathers in his mouth (variable.size), what it leaves behind it, and how it goes off (variable.radius)
    add("chaos_gather", "particles_add", 14, sphere("v.size", "inwards", True), 0.45, "v.size * 2.0", {}, billboard("(0.2 + %s * 0.35) * math.min(1, v.particle_age * 8)" % R[3]), EMBER)
    add("chaos_trail", "particles_add", 5, sphere("0.9 * v.size"), "0.4 + %s * 0.5" % R[1], "0.4 + %s * 1.2" % R[2], fall(0.6, 1.0), billboard("(0.35 + %s * 0.5) * v.size * (1 - %s)" % (R[3], age)), EMBER)
    add("chaos_blast", "particles_blend", "math.clamp(v.radius * 7, 12, 70)", sphere("v.radius * 0.3"), "0.45 + %s * 0.7" % R[1], "v.radius * (0.9 + %s * 1.8)" % R[2], fall(1.2, 2.4),
        puffs("(0.35 + %s * 0.35 + %s * 0.35) * (0.6 + v.radius * 0.4)" % (R[3], age)),
        tint((0, [1.0, 0.94, 0.7, 1.0]), (0.15, [1.0, 0.5, 0.15, 1.0]), (0.4, [0.62, 0.1, 0.06, 0.95]), (0.65, [0.22, 0.08, 0.1, 0.8]), (1, [0.1, 0.06, 0.08, 0.0])), PUFF)

    # ---- a Grell's acid on its way
    add("grell_acid", "particles_blend", 3, sphere(0.14), "0.25 + %s * 0.2" % R[1], "0.2 + %s * 0.4" % R[2], fall(-3.0, 0.4), billboard("(0.26 + %s * 0.2) * (1 - %s * 0.7)" % (R[3], age)),
        tint((0, [0.95, 1.0, 0.6, 1.0]), (0.4, [0.62, 0.92, 0.14, 1.0]), (1, [0.18, 0.34, 0.02, 0.0])))

    # ---- the Soul of Misery in somebody's hand, and the shield it puts round them (variable.radius)
    add("misery_mote", "particles_add", 4, sphere(0.25, [0, 1, 0]), "0.7 + %s * 0.9" % R[1], "0.2 + %s * 0.6" % R[2],
        {"linear_acceleration": ["math.sin(v.particle_age * 300) * 0.8", 0.4, "math.cos(v.particle_age * 260) * 0.8"], "linear_drag_coefficient": 0.6}, billboard("(0.04 + %s * 0.07) * (1 - %s)" % (R[3], age)), VIOLET)
    add("misery_shell", "particles_add", 16, sphere("v.radius", "outwards", True), "0.35 + %s * 0.3" % R[1], 0.15, {}, billboard("(0.07 + %s * 0.09) * (1 - %s)" % (R[3], age), 16), HELL, CHIP)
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
    # his theme, and the yell that calls him up (gen_asmodeus_audio.py)
    "zt.music.asmodeus": {"category": "music", "sounds": [{"name": "sounds/zt/asmodeus_theme", "stream": True, "volume": 0.9}]},
    "zt.asmodeus.shout": event(one("sounds/zt/asmodeus_shout", 1.0, 1.0), *ALL),
    # his altar, and the arena it makes
    "zt.asmodeus.hum": event(one(BLOCK + "beacon/ambient", 1.0, 0.55), *NEAR),
    "zt.asmodeus.locked": event(one(BLOCK + "vault/insert_fail", 0.9, 0.7), "block", 6.0, 24.0),
    "zt.asmodeus.key": event(one(BLOCK + "vault/insert", 1.0, 0.5) + one(BLOCK + "vault/activate", 1.0, 0.5), "block", 16.0, 64.0),
    "zt.asmodeus.open": event(one(BLOCK + "vault/open_shutter", 1.0, 0.35) + one("sounds/mob/ghast/fireball4", 1.0, 0.4), *WIDE),
    "zt.asmodeus.fire": event(one("sounds/fire/fire", 1.0, 0.55), *WIDE),
    "zt.asmodeus.spread": event(one("sounds/tile/piston/out", 1.0, 0.45) + one("sounds/fire/ignite", 1.0, 0.5) + several(BLOCK + "grindstone/grindstone", THREE, 0.8, 0.4), *WIDE),
    "zt.asmodeus.rise": event(one(BLOCK + "trial_spawner/close_shutter", 1.0, 0.4) + several("sounds/random/smithing_table", THREE, 1.0, 0.4), *WIDE),
    "zt.asmodeus.far": event(one("sounds/mob/enderdragon/growl1", 1.0, 0.35) + one("sounds/mob/enderdragon/growl3", 1.0, 0.35), *ALL),
    # himself
    "zt.asmodeus.ambient": event(several("sounds/mob/wither/idle", FOUR, 0.9, 0.45) + several(WARDEN + "heartbeat_", FOUR, 1.0, 0.5) + several("sounds/mob/ravager/idle", FOUR, 0.9, 0.4), *WIDE),
    "zt.asmodeus.hurt": event(several("sounds/mob/wither/hurt", FOUR, 0.8, 0.45) + several("sounds/mob/ravager/hurt", FOUR, 0.9, 0.45), "hostile", 16.0, 96.0),
    "zt.asmodeus.death": event(one("sounds/mob/wither/death", 1.0, 0.4) + one("sounds/mob/enderdragon/end", 0.9, 0.7), *ALL),
    "zt.asmodeus.roar": event(several("sounds/mob/ravager/roar", FOUR, 1.0, 0.45) + several(WARDEN + "roar_", THREE, 1.0, 0.42) + several("sounds/mob/enderdragon/growl", (2, 4), 1.0, 0.42), *ALL),
    "zt.asmodeus.step": event(several("sounds/item/trident/ground_impact", FOUR, 0.8, 0.5) + several("sounds/mob/creaking/step", FIVE, 1.0, 0.4), *WIDE),
    "zt.asmodeus.land": event(one("sounds/item/mace/smash_ground_heavy", 1.0, 0.4) + several("sounds/random/explode", (3, 4), 1.0, 0.4), *ALL),
    "zt.asmodeus.leap": event(several("sounds/item/mace/smash_air", THREE, 1.0, 0.4) + several("sounds/mob/breeze/whirl", THREE, 1.0, 0.4), *ALL),
    "zt.asmodeus.shift": event(several(WARDEN + "sonic_charge", FOUR, 1.0, 0.4), *ALL),
    "zt.asmodeus.burst": event(several(WARDEN + "sonic_boom", FOUR, 1.0, 0.45), *ALL),
    "zt.asmodeus.stun": event(several("sounds/mob/ravager/stun", THREE, 1.0, 0.42), *WIDE),
    # his blades, and the weight of him
    "zt.asmodeus.blade": event(several("sounds/item/trident/ground_impact", FOUR, 1.0, 0.4) + several("sounds/item/spear/attackhit", THREE, 1.0, 0.45), *WIDE),
    "zt.asmodeus.slam": event(several("sounds/item/mace/smash_ground", FOUR, 1.0, 0.4), *WIDE),
    "zt.asmodeus.drum": event(several("sounds/item/mace/smash_ground", FOUR, 1.0, 0.55) + one("sounds/mob/warden/dig", 0.8, 0.9), *WIDE),
    # his gun, and his stars
    "zt.asmodeus.spin": event(one("sounds/minecart/base", 0.9, 1.4), *WIDE),
    "zt.asmodeus.gun": event(one("sounds/fireworks/largeBlast1", 0.9, 1.2) + one("sounds/fireworks/blast1", 1.0, 1.1) + one("sounds/mob/wither/shoot", 0.6, 1.6), *WIDE),
    "zt.asmodeus.impact": event(several("sounds/dig/stone", FOUR, 0.9, 1.1) + several("sounds/mob/breeze/deflect", THREE, 0.6, 1.3), "hostile", 6.0, 32.0),
    "zt.asmodeus.stars": event(several("sounds/item/trident/riptide_mono", THREE, 0.9, 0.7) + one("sounds/mob/wither/shoot", 0.9, 0.7), *ALL),
    "zt.asmodeus.star": event(several("sounds/item/trident/throw", (1, 2), 0.9, 0.9), "hostile", 8.0, 48.0),
    "zt.asmodeus.star_hit": event(several("sounds/item/trident/pierce", THREE, 0.8, 1.1), "hostile", 6.0, 32.0),
    # his shield, and how he puts himself together again
    "zt.asmodeus.shield": event(one(BLOCK + "beacon/activate", 1.0, 0.5) + one(BLOCK + "conduit/activate", 1.0, 0.45), *ALL),
    "zt.asmodeus.glance": event(several("sounds/mob/breeze/deflect", THREE, 1.0, 0.7), "hostile", 8.0, 40.0),
    "zt.asmodeus.shatter": event(several("sounds/random/glass", THREE, 1.0, 0.35) + one(BLOCK + "beacon/deactivate", 1.0, 0.5), *ALL),
    "zt.asmodeus.rebuild": event(several("sounds/random/smithing_table", THREE, 1.0, 0.5) + one(BLOCK + "beacon/power1", 0.9, 0.6), *WIDE),
    # the Chaos Orb
    "zt.asmodeus.gather": event(several(WARDEN + "sonic_charge", FOUR, 1.0, 0.6), *WIDE),
    "zt.asmodeus.spit": event(one("sounds/mob/ghast/fireball4", 1.0, 0.45) + several("sounds/mob/ghast/scream", FIVE, 0.7, 0.4), *WIDE),
    "zt.asmodeus.orb": event(one("sounds/mob/guardian/attack_loop", 0.9, 0.6), "hostile", 10.0, 56.0),
    "zt.asmodeus.ray": event(several(WARDEN + "sonic_boom", FOUR, 0.8, 1.2), "hostile", 12.0, 64.0),
    "zt.asmodeus.orb_burst": event(several("sounds/random/explode", FOUR, 1.0, 0.65), *WIDE),
    # his brood
    "zt.trite.ambient": event(several("sounds/mob/spider/say", FOUR, 0.7, 1.5), "hostile", 4.0, 20.0),
    "zt.trite.hurt": event(several("sounds/mob/silverfish/hit", THREE, 0.8, 0.8), "hostile", 4.0, 20.0),
    "zt.trite.death": event(one("sounds/mob/spider/death", 0.8, 1.4), "hostile", 4.0, 24.0),
    "zt.trite.rise": event(one("sounds/mob/warden/dig", 0.7, 1.4) + several("sounds/dig/gravel", FOUR, 1.0, 0.7), "hostile", 6.0, 32.0),
    "zt.astaroth.ambient": event(several("sounds/mob/ravager/idle", FIVE, 0.9, 0.7), "hostile", 8.0, 40.0),
    "zt.astaroth.hurt": event(several("sounds/mob/ravager/hurt", FOUR, 0.9, 0.75), "hostile", 8.0, 40.0),
    "zt.astaroth.death": event(several("sounds/mob/ravager/death", THREE, 1.0, 0.65), "hostile", 12.0, 64.0),
    "zt.astaroth.step": event(several("sounds/mob/creaking/step", FIVE, 0.7, 0.8), "hostile", 6.0, 28.0),
    "zt.grell.ambient": event(several("sounds/mob/ghastling/ambient", FIVE, 0.9, 0.5), "hostile", 6.0, 32.0),
    "zt.grell.hurt": event(several("sounds/mob/ghastling/hurt", FIVE, 0.9, 0.5), "hostile", 6.0, 32.0),
    "zt.grell.death": event(one("sounds/mob/ghastling/death", 1.0, 0.5), "hostile", 6.0, 36.0),
    "zt.grell.spit": event(several("sounds/mob/slime/attack", (1, 2), 0.9, 0.7), "hostile", 6.0, 36.0),
    "zt.grell.splash": event(several("sounds/mob/slime/big", FOUR, 0.9, 1.0), "hostile", 6.0, 36.0),
    "zt.grigori.ambient": event(several("sounds/mob/phantom/idle", FIVE, 0.8, 1.5), "hostile", 6.0, 32.0),
    "zt.grigori.hurt": event(several("sounds/mob/phantom/hurt", THREE, 0.8, 1.5), "hostile", 6.0, 28.0),
    "zt.grigori.death": event(several("sounds/mob/phantom/death", THREE, 0.9, 1.5), "hostile", 6.0, 32.0),
    "zt.grigori.bite": event(several("sounds/mob/phantom/bite", (1, 2), 0.9, 1.4), "hostile", 6.0, 28.0),
    # the Soul of Misery
    "zt.soul_of_misery.switch": event(several(BLOCK + "sculk/charge", FIVE, 0.6, 0.8), "player", 3.0, 12.0),
    "zt.soul_of_misery.ready": event(one(BLOCK + "respawn_anchor/set_spawn2", 0.4, 1.0), "player", 3.0, 12.0),
    "zt.soul_of_misery.gun": event(one("sounds/fireworks/blast1", 0.45, 1.6) + one("sounds/fireworks/largeBlast1", 0.4, 1.8), "player", 6.0, 40.0),
    "zt.soul_of_misery.stars": event(several("sounds/item/trident/riptide_mono", THREE, 0.7, 1.1), "player", 8.0, 48.0),
    "zt.soul_of_misery.shield": event(one(BLOCK + "beacon/activate", 0.8, 0.8), "player", 8.0, 40.0),
    "zt.soul_of_misery.glance": event(several("sounds/mob/breeze/deflect", THREE, 0.7, 1.1), "player", 6.0, 28.0),
    "zt.soul_of_misery.over": event(one(BLOCK + "beacon/deactivate", 0.7, 0.9), "player", 6.0, 32.0),
}
QUIET = {"sound": "", "volume": 0.0}
ENTITY_SOUNDS = {
    "zt:asmodeus": {"volume": 1.0, "pitch": [0.94, 1.06], "events": {"ambient": "zt.asmodeus.ambient", "hurt": "zt.asmodeus.hurt", "death": QUIET}},
    "zt:trite": {"volume": 1.0, "pitch": [0.9, 1.15], "events": {"ambient": "zt.trite.ambient", "hurt": "zt.trite.hurt", "death": "zt.trite.death"}},
    "zt:astaroth": {"volume": 1.0, "pitch": [0.9, 1.1], "events": {"ambient": "zt.astaroth.ambient", "hurt": "zt.astaroth.hurt", "death": "zt.astaroth.death", "step": "zt.astaroth.step"}},
    "zt:grell": {"volume": 1.0, "pitch": [0.9, 1.1], "events": {"ambient": "zt.grell.ambient", "hurt": "zt.grell.hurt", "death": "zt.grell.death"}},
    "zt:grigori": {"volume": 1.0, "pitch": [0.9, 1.1], "events": {"ambient": "zt.grigori.ambient", "hurt": "zt.grigori.hurt", "death": "zt.grigori.death"}},
}
NAMES = {
    "entity.zt:asmodeus.name": "Asmodeus",
    "entity.zt:asmodeus_corpse.name": "Fallen Asmodeus",
    "entity.zt:chaos_orb.name": "Chaos Orb",
    "entity.zt:chaos_ray.name": "Chaos Ray",
    **{"entity.zt:%s.name" % n: n.capitalize() for n in SIZES},
    **{"item.spawn_egg.entity.zt:%s.name" % n: "Spawn " + n.capitalize() for n in ("asmodeus", *SIZES)},
    "item.zt:soul_of_misery.name": "Soul of Misery",
}


def main():
    boss()
    brood()
    clients()
    # the Chaos Orb and its light: the Necromancer Titan's orb and the beam of light, in the colors of embers
    hot = [(0, (0, 0, 0)), (0.1, (78, 12, 8)), (0.25, (206, 46, 16)), (0.45, (250, 112, 30)), (0.7, (255, 186, 84)), (1, (255, 250, 220))]
    toned("zt_blue_orb", "chaos_orb", hot)
    toned("zt_light_beam", "chaos_ray", hot)
    star()
    items()
    n = len(effects())
    register("asmodeus", ["zt_asmodeus_egg", "zt_soul_of_misery", *("zt_%s_egg" % n for n in SIZES)], [], {}, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("asmodeus: data written (%d effects, %d sounds)" % (n, len(SOUNDS)))


if __name__ == "__main__":
    main()
