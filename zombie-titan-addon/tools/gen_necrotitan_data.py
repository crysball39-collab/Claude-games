"""Writes the Necromancer Titan's behaviour and client files: the titan and what he comes to at the end, his orbs,
his beam, the hands he calls up, the obelisks that shield him, and his acolytes (in the four Java minion ranks);
with their effects, sounds and names.

150,000 HP: the mightiest of them all, and the Necromancer of the towers grown a hundred times over. What
undoes him: his obelisks (while any stands, nothing hurts him; when the last one falls, he does too), and his
orb, which burns white while he gathers himself for his worst (hit it, and it bursts in his face). Down, he
takes five times the damage: necromancer_titan.js.

    python3 tools/gen_necrotitan_data.py      (after gen_golem_data.py: it adds to the same files)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, fade, particle  # noqa: E402
from gen_fallout_data import register, several  # noqa: E402
from gen_golem_data import RANKS, client, is_prop, one, prop_int, spared, still  # noqa: E402
from gen_nuke_data import dump, event, load  # noqa: E402
from gen_omegafish_data import EFFECT_IMMUNITY, IMMUNE_CAUSES, is_family, prop_bool  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
FORMAT = "1.21.90"
HP = 150000
OBELISK_HP = 300


def number(lo, hi, default):
    return {"type": "float", "range": [lo, hi], "default": default, "client_sync": True}


def fading(entity, seconds):
    """Gone by itself after a while, in case nothing's left that would take it away."""
    e = entity["minecraft:entity"]
    e.setdefault("component_groups", {})["zt:fade"] = {"minecraft:instant_despawn": {}}
    e["components"]["minecraft:timer"] = {"looping": False, "time": seconds, "time_down_event": {"event": "zt:fade"}}
    e["events"]["zt:fade"] = {"add": {"component_groups": ["zt:fade"]}}
    return entity


# =============================================================================
# The titan, and what's his
# =============================================================================
def titan():
    dark_fists = {"test": "has_equipment", "subject": "other", "domain": "hand", "value": "zt:dark_fists"}
    fists = [is_family("player"), dark_fists]
    down = is_prop("zt:stunned")
    triggers = [spared(is_prop("zt:birth"))]
    triggers += [{"cause": c, "deals_damage": "no"} for c in IMMUNE_CAUSES]
    triggers += [
        spared(is_family("zt_ally")),
        # (the dead he raises, whichever of the towers they'd have belonged to)
        spared(is_family("dungeon")),
        # while an obelisk stands, nothing gets through to him
        spared(is_prop("zt:ward")),
        {"on_damage": {"filters": {"all_of": [down] + fists}}, "damage_multiplier": 20.0},
        {"on_damage": {"filters": {"all_of": fists}}, "damage_multiplier": 5.0},
        {"on_damage": {"filters": down}, "damage_multiplier": 5.0},
    ]
    return {"format_version": FORMAT, "minecraft:entity": {
        "description": {
            "identifier": "zt:necromancer_titan", "is_spawnable": True, "is_summonable": True, "spawn_category": "monster",
            "properties": {
                "zt:anim": prop_int(0, 15),
                "zt:moving": prop_bool(),
                "zt:enraged": prop_bool(),
                "zt:birth": prop_bool(False),
                "zt:grow": number(0.0, 1.0, 1.0),
                # the cage of signs round him while his obelisks stand; and whether he's down
                "zt:ward": prop_bool(),
                "zt:stunned": prop_bool(False),
            },
        },
        "component_groups": {"zt:small": {"minecraft:collision_box": {"width": 1.2, "height": 2.6}}},
        "components": {
            "minecraft:type_family": {"family": ["necromancer_titan", "titan", "zt_ally", "undead", "monster", "mob"]},
            "minecraft:health": {"value": HP, "max": HP},
            "minecraft:boss": {"name": "Necromancer Titan", "should_darken_sky": True, "hud_range": 100},
            "minecraft:collision_box": {"width": 16.0, "height": 49.0},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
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
            "zt:start_birth": {"add": {"component_groups": ["zt:small"]}},
            "zt:end_birth": {"remove": {"component_groups": ["zt:small"]}},
        },
    }}


def corpse():
    return still("zt:necromancer_titan_corpse", ["zt_ally", "inanimate"], 0.5, {
        "minecraft:health": {"value": 1, "max": 1}, "minecraft:persistent": {}, "minecraft:nameable": {"allow_name_tag_renaming": False}})


def orb():
    """One he has shot, or the one on his staff, burning white (zt:hot): a blow from any of us bursts it, whatever it does."""
    e = still("zt:titan_orb", ["titan_orb", "zt_ally", "monster"], 5.0, {
        "minecraft:health": {"value": 1000, "max": 1000},
        "minecraft:damage_sensor": {"triggers": [spared(is_family("zt_ally")), spared(is_family("dungeon"))]
                                    + [{"cause": c, "deals_damage": "no"} for c in IMMUNE_CAUSES]},
    }, {"zt:size": prop_int(1, 60, 10), "zt:hot": prop_bool()})
    e["minecraft:entity"]["component_groups"] = {"zt:core": {"minecraft:collision_box": {"width": 8.0, "height": 8.0}}}
    e["minecraft:entity"]["events"]["zt:kindle"] = {"add": {"component_groups": ["zt:core"]}}
    return fading(e, 20)


def beam():
    return fading(still("zt:soul_beam", ["soul_beam", "inanimate"], 0.5, None, {
        # how far down it points, how thick it is (in tenths), and how far it reaches
        "zt:pitch": number(-90.0, 90.0, 0.0), "zt:thick": prop_int(0, 40, 0), "zt:reach": number(1.0, 160.0, 16.0)}), 20)


def hand():
    return fading(still("zt:grave_hand", ["grave_hand", "inanimate"], 1.0), 8)


def obelisk():
    e = still("zt:soul_obelisk", ["soul_obelisk", "zt_ally", "monster"], 4.0, {
        "minecraft:collision_box": {"width": 5.0, "height": 17.0},
        "minecraft:health": {"value": OBELISK_HP, "max": OBELISK_HP},
        "minecraft:persistent": {},
        "minecraft:nameable": {"allow_name_tag_renaming": False, "always_show": False},
        "minecraft:damage_sensor": {"triggers": [spared(is_family("zt_ally")), spared(is_family("dungeon"))]
                                    + [{"cause": c, "deals_damage": "no"} for c in IMMUNE_CAUSES if c not in ("entity_explosion", "block_explosion", "lightning")]},
    }, {"zt:cracked": prop_bool()})
    return e


# =============================================================================
# His acolytes
# =============================================================================
def minion():
    def tier(variant, hp, speed, extra=None):
        return {"minecraft:variant": {"value": variant}, "minecraft:health": {"value": hp, "max": hp}, "minecraft:movement": {"value": speed}, **(extra or {})}

    prey = [is_family(f) for f in ("player", "zt_player", "villager", "wandering_trader", "irongolem", "snowgolem", "undead_ally")]
    return {"format_version": FORMAT, "minecraft:entity": {
        "description": {
            "identifier": "zt:necromancer_minion", "is_spawnable": True, "is_summonable": True, "spawn_category": "monster",
            "properties": {"zt:casting": prop_bool()},
        },
        "component_groups": {
            "zt:loyalist": tier(0, 40, 0.23),
            "zt:priest": tier(1, 50, 0.23),
            "zt:zealot": tier(2, 60, 0.32),
            "zt:templar": tier(3, 150, 0.25, {"minecraft:scale": {"value": 1.25}, "minecraft:knockback_resistance": {"value": 0.6}}),
        },
        "components": {
            "minecraft:type_family": {"family": ["necromancer_minion", "zt_ally", "undead", "monster", "mob"]},
            "minecraft:variant": {"value": 0},
            "minecraft:health": {"value": 40, "max": 40},
            "minecraft:movement": {"value": 0.23},
            "minecraft:collision_box": {"width": 0.6, "height": 1.9},
            "minecraft:physics": {},
            "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
            "minecraft:movement.basic": {},
            "minecraft:jump.static": {},
            "minecraft:can_climb": {},
            "minecraft:fire_immune": {},
            "minecraft:nameable": {},
            "minecraft:follow_range": {"value": 40, "max": 40},
            "minecraft:breathable": {"breathes_air": True, "breathes_water": True, "total_supply": 15, "suffocate_time": 0},
            "minecraft:navigation.walk": {"can_path_over_water": True, "can_pass_doors": True, "avoid_water": True, "is_amphibious": True, "avoid_damage_blocks": True},
            "minecraft:despawn": {"despawn_from_distance": {}},
            "minecraft:experience_reward": {"on_death": "query.last_hit_by_player ? 10 : 0"},
            "minecraft:loot": {"table": "loot_tables/entities/necromancer_minion.json"},
            "minecraft:damage_sensor": {"triggers": [
                spared(is_family("zt_ally")),
                spared(is_family("dungeon")),
                {"cause": "fall", "deals_damage": "no"},
                {"cause": "lightning", "deals_damage": "no"},
            ]},
            "minecraft:behavior.float": {"priority": 0},
            "minecraft:behavior.hurt_by_target": {"priority": 1, "entity_types": [{"filters": {"all_of": [
                {**is_family("zt_ally"), "operator": "!="}, {**is_family("dungeon"), "operator": "!="}]}}]},
            "minecraft:behavior.nearest_attackable_target": {
                "priority": 2, "must_see": False, "reselect_targets": True, "within_radius": 32,
                "entity_types": [{"filters": {"any_of": prey[:2]}, "max_dist": 40}, {"filters": {"any_of": prey[2:]}, "max_dist": 32}]},
            # it keeps its distance, as the Necromancer does; its orbs are minions.js's business
            "minecraft:behavior.avoid_mob_type": {"priority": 3, "entity_types": [
                {"filters": {"any_of": [prey[0], prey[1], prey[4]]}, "max_dist": 5, "walk_speed_multiplier": 1.0, "sprint_speed_multiplier": 1.3, "sprint_distance": 3}]},
            "minecraft:behavior.move_towards_target": {"priority": 4, "within_radius": 13},
            "minecraft:behavior.look_at_target": {"priority": 5, "look_distance": 40, "probability": 1.0},
            "minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.8},
            "minecraft:behavior.look_at_player": {"priority": 8, "look_distance": 8},
            "minecraft:behavior.random_look_around": {"priority": 9},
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

    return {"pools": [some("minecraft:bone", 0, 2), some("minecraft:lapis_lazuli", 0, 3), some("minecraft:experience_bottle", 0, 1)]}


# =============================================================================
# What's seen of them
# =============================================================================
ANIMS = ["pose", "drift", "idle", "glide", "sweep", "volley", "beam", "summon", "hands", "slam", "nova", "stun", "drain", "ward", "awaken", "blink", "birth"]
LIT = {"default": "entity_emissive_alpha", "halo": "entity_beam_additive"}


def lit(d, **more):
    """A client file with a second material, for what's nothing but light."""
    d["minecraft:client_entity"]["description"].update({"materials": LIT, **more})
    return d


def clients():
    A = "animation.zt.necromancer_titan."
    skin, small = "textures/entity/necromancer_titan/", "animation.zt."
    dump(RP, "entity/necromancer_titan.entity.json", lit(client(
        "zt:necromancer_titan", "geometry.zt.necromancer_titan", {"default": skin + "titan"}, "controller.render.zt.necromancer_titan",
        {**{n: A + n for n in ANIMS}, "controller": "controller.animation.zt.necromancer_titan.main", "orb": "controller.animation.zt.necromancer_titan.orb"},
        ["controller", "orb"], "1.0 + 15.0 * q.property('zt:grow')", "zt_necromancer_titan_egg"), particle_effects={"sparks": "zt:titan_sparks"}))
    dump(RP, "entity/necromancer_titan_corpse.entity.json", lit(client(
        "zt:necromancer_titan_corpse", "geometry.zt.necromancer_titan", {"default": skin + "titan"}, "controller.render.zt.necromancer_titan_corpse",
        {"death": A + "death"}, ["death"], "16.0")))
    dump(RP, "entity/titan_orb.entity.json", lit(client(
        "zt:titan_orb", "geometry.zt.blue_orb", {"default": "textures/entity/zt_blue_orb", "hot": skin + "orb_hot"}, "controller.render.zt.titan_orb",
        {"spin": small + "titan_orb.spin", "controller": "controller.animation.zt.blue_orb"}, ["controller"], "16.0"), particle_effects={"trail": "zt:titan_trail"}))
    dump(RP, "entity/soul_beam.entity.json", client(
        "zt:soul_beam", "geometry.zt.soul_beam", {"default": skin + "beam"}, "controller.render.zt.iron_fist", {"shine": small + "soul_beam.shine"}, ["shine"], "16.0",
        material="entity_beam_additive"))
    dump(RP, "entity/grave_hand.entity.json", client(
        "zt:grave_hand", "geometry.zt.grave_hand", {"default": skin + "hand"}, "controller.render.zt.iron_fist", {"grasp": small + "grave_hand.grasp"}, ["grasp"], "16.0"))
    dump(RP, "entity/soul_obelisk.entity.json", lit(client(
        "zt:soul_obelisk", "geometry.zt.soul_obelisk", {"whole": skin + "obelisk_0", "cracked": skin + "obelisk_1"}, "controller.render.zt.soul_obelisk",
        {"stand": small + "soul_obelisk.stand"}, ["stand"], "16.0")))
    M = "animation.zt.necromancer_minion."
    dump(RP, "entity/necromancer_minion.entity.json", client(
        "zt:necromancer_minion", "geometry.zt.necromancer_minion", {r: "textures/entity/necromancer_minion/" + r for r in RANKS},
        "controller.render.zt.necromancer_minion", {n: M + n for n in ("look", "hover", "cast")},
        ["look", "hover", {"cast": "q.property('zt:casting')"}], None, "zt_necromancer_minion_egg"))


def render_controllers():
    path = "render_controllers/zt.render_controllers.json"
    data = load(RP, path)
    rc = data["render_controllers"]
    shape = {"geometry": "Geometry.default"}
    glow = [{"*": "Material.default"}, {"halo": "Material.halo"}]
    # (the cage of signs, round him while his obelisks stand, is all light)
    rc["controller.render.zt.necromancer_titan"] = {
        **shape, "materials": glow + [{"ward": "Material.halo"}], "textures": ["Texture.default"],
        "part_visibility": [{"*": True}, {"ward": "q.property('zt:ward')"}]}
    rc["controller.render.zt.necromancer_titan_corpse"] = {
        **shape, "materials": glow + [{"ward": "Material.halo"}], "textures": ["Texture.default"], "part_visibility": [{"*": True}, {"ward": False}]}
    rc["controller.render.zt.titan_orb"] = {
        "arrays": {"textures": {"Array.skins": ["Texture.default", "Texture.hot"]}}, **shape, "materials": glow,
        "textures": ["Array.skins[q.property('zt:hot') ? 1 : 0]"]}
    rc["controller.render.zt.soul_obelisk"] = {
        "arrays": {"textures": {"Array.skins": ["Texture.whole", "Texture.cracked"]}}, **shape, "materials": [{"*": "Material.default"}, {"glow": "Material.halo"}],
        "textures": ["Array.skins[q.property('zt:cracked') ? 1 : 0]"]}
    rc["controller.render.zt.necromancer_minion"] = {
        "arrays": {"textures": {"Array.skins": ["Texture." + r for r in RANKS]}}, **shape, "materials": [{"*": "Material.default"}], "textures": ["Array.skins[q.variant]"],
        "part_visibility": [{"*": True}, {"priest*": "q.variant == 1"}, {"zealot*": "q.variant == 2"}, {"templar*": "q.variant == 3"}]}
    dump(RP, path, data)


# =============================================================================
# Effects: souls, by the hundred
# =============================================================================
def particles():
    age = "v.particle_age / v.particle_lifetime"
    once = {"minecraft:emitter_lifetime_once": {"active_time": 0.05}}
    hot, gone = [0.78, 0.92, 1.0, 1.0], [0.05, 0.15, 0.7, 0.0]
    flame = {"color": {"gradient": {"0.0": [0.9, 0.97, 1.0, 1.0], "0.25": [0.35, 0.68, 1.0, 1.0], "0.7": [0.12, 0.32, 0.95, 0.8], "1.0": [0.05, 0.1, 0.5, 0.0]},
                       "interpolant": age}}
    P = {}
    # what flies from the orb on his staff, and what one of them leaves behind it in the air
    P["titan_sparks"] = particle("zt:titan_sparks", "particles_add", {
        "minecraft:emitter_rate_steady": {"spawn_rate": 12, "max_particles": 26},
        "minecraft:emitter_lifetime_looping": {"active_time": 1},
        "minecraft:emitter_shape_sphere": {"radius": 2.6, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.8 + v.particle_random_1 * 0.8"},
        "minecraft:particle_initial_speed": "1.4 + v.particle_random_2 * 2.2",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 1.6, 0], "linear_drag_coefficient": 0.6},
        "minecraft:particle_appearance_billboard": billboard("(0.4 + v.particle_random_3 * 0.35) * (1 - %s)" % age),
        "minecraft:particle_appearance_tinting": fade(hot, gone),
    })
    P["titan_trail"] = particle("zt:titan_trail", "particles_add", {
        "minecraft:emitter_rate_steady": {"spawn_rate": 34, "max_particles": 44},
        "minecraft:emitter_lifetime_looping": {"active_time": 1},
        "minecraft:emitter_shape_sphere": {"offset": [0, 2.5, 0], "radius": 1.6, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.5 + v.particle_random_1 * 0.5"},
        "minecraft:particle_initial_speed": "0.8 + v.particle_random_2 * 1.4",
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": billboard("1.5 * (1 - %s)" % age),
        "minecraft:particle_appearance_tinting": fade([0.2, 0.5, 1.0, 0.95], gone),
    })
    # one of them bursting, an obelisk coming to pieces (variable.radius: how far it goes)
    P["soul_blast"] = particle("zt:soul_blast", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 64}, **once,
        "minecraft:emitter_shape_sphere": {"radius": 0.8, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.45 + v.particle_random_1 * 0.5"},
        "minecraft:particle_initial_speed": "v.radius * (1.6 + v.particle_random_2 * 2.6)",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 2.8},
        "minecraft:particle_appearance_billboard": billboard("(0.7 + v.radius * 0.1) * (1 - %s)" % age),
        "minecraft:particle_appearance_tinting": fade(hot, gone),
    })
    # his fire, licking up off the ground (variable.radius)
    P["soul_flames"] = particle("zt:soul_flames", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": "math.clamp(v.radius * 7, 10, 60)"}, **once,
        "minecraft:emitter_shape_disc": {"radius": "v.radius", "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.45 + v.particle_random_1 * 0.55"},
        "minecraft:particle_initial_speed": "2.6 + v.particle_random_2 * 4.5",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 0.8},
        "minecraft:particle_appearance_billboard": {
            "size": ["(0.5 + v.particle_random_3 * 0.5) * (1 - %s)" % age, "(0.9 + v.particle_random_3 * 0.8) * (1 - %s * 0.7)" % age],
            "facing_camera_mode": "rotate_y", "uv": {"texture_width": 32, "texture_height": 32, "uv": [0, 0], "uv_size": [32, 32]}},
        "minecraft:particle_appearance_tinting": flame,
    })
    # a staff's length of it, whipped round in the air (variable.dir: which way it's going)
    P["soul_lash"] = particle("zt:soul_lash", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 14}, **once,
        "minecraft:emitter_shape_sphere": {"radius": 2.2, "direction": ["v.dir.x", "v.dir.y", "v.dir.z"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.3 + v.particle_random_1 * 0.4"},
        "minecraft:particle_initial_speed": "14 + v.particle_random_2 * 16",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 2.4},
        "minecraft:particle_appearance_billboard": billboard("(1.0 + v.particle_random_3 * 0.9) * (1 - %s)" % age),
        "minecraft:particle_appearance_tinting": flame,
    })
    # souls drawn in out of the air from all round, to a place (variable.radius: from how far)
    P["soul_gather"] = particle("zt:soul_gather", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 30}, **once,
        "minecraft:emitter_shape_sphere": {"radius": "v.radius", "surface_only": True, "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.9},
        "minecraft:particle_initial_speed": "v.radius * 1.05",
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": billboard("(0.45 + v.particle_random_3 * 0.5) * math.min(1, v.particle_age * 6)"),
        "minecraft:particle_appearance_tinting": fade([0.12, 0.35, 1.0, 0.9], [0.8, 0.95, 1.0, 1.0]),
    })
    # the nova going off: a wall of it, running out
    P["soul_nova"] = particle("zt:soul_nova", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 190}, **once,
        "minecraft:emitter_shape_sphere": {"radius": 3, "surface_only": True, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "1.1 + v.particle_random_1 * 0.6"},
        "minecraft:particle_initial_speed": "44 + v.particle_random_2 * 6",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 0.35},
        "minecraft:particle_appearance_billboard": billboard("3.4 * (1 - %s * 0.8)" % age),
        "minecraft:particle_appearance_tinting": flame,
    })
    # the life going out of someone, to his open hand (variable.dir, variable.len)
    P["soul_draw"] = particle("zt:soul_draw", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 12}, **once,
        "minecraft:emitter_shape_sphere": {"radius": 0.9, "direction": ["v.dir.x", "v.dir.y", "v.dir.z"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 1.0},
        "minecraft:particle_initial_speed": "v.len * (0.85 + v.particle_random_1 * 0.3)",
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": billboard("0.3 + v.particle_random_3 * 0.35 + v.particle_age * 0.4"),
        "minecraft:particle_appearance_tinting": fade([1.0, 0.5, 0.55, 1.0], [0.35, 0.7, 1.0, 0.8]),
    })
    # what ties him to an obelisk of his, or him to one of the dead he's raising (variable.dir, variable.len)
    P["soul_link"] = particle("zt:soul_link", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": "math.min(60, v.len * 1.1)"}, **once,
        "minecraft:emitter_shape_point": {
            "offset": ["v.dir.%s * v.particle_random_1 * v.len + (v.particle_random_%d - 0.5) * 0.5" % (a, k) for a, k in (("x", 2), ("y", 3), ("z", 4))],
            "direction": ["v.dir.x", "v.dir.y", "v.dir.z"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.4 + v.particle_random_2 * 0.35"},
        "minecraft:particle_initial_speed": 9.0,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": billboard("(0.35 + v.particle_random_3 * 0.35) * (1 - %s)" % age),
        "minecraft:particle_appearance_tinting": fade([0.45, 0.78, 1.0, 0.9], gone),
    })
    # a column of light up out of the ground, where something's about to come (variable.radius)
    P["soul_pillar"] = particle("zt:soul_pillar", "particles_add", {
        "minecraft:emitter_rate_steady": {"spawn_rate": 60, "max_particles": 90},
        "minecraft:emitter_lifetime_once": {"active_time": 1.1},
        "minecraft:emitter_shape_disc": {"radius": "v.radius", "plane_normal": "y", "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.7 + v.particle_random_1 * 0.7"},
        "minecraft:particle_initial_speed": "7 + v.particle_random_2 * 13",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 0.5},
        "minecraft:particle_appearance_billboard": billboard("(0.5 + v.radius * 0.07) * (1 - %s) + 0.08" % age),
        "minecraft:particle_appearance_tinting": fade(hot, gone),
    })
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


# =============================================================================
# Sounds and names
# =============================================================================
EVOKER, WITHER, WARDEN, WITCH = ("sounds/mob/%s/" % m for m in ("evocation_illager", "wither", "warden", "witch"))
BOOM = several("sounds/random/explode", (1, 2, 3, 4), 1.0, 0.6)

SOUNDS = {
    # the Necromancer's voice, an octave and more down, with something bigger under it
    "zt.necrotitan.ambient": event(several(EVOKER + "idle", (1, 2, 3, 4), 1.0, 0.32) + several(WITHER + "idle", (1, 2), 0.7, 0.55), "hostile", 16.0, 80.0),
    "zt.necrotitan.hurt": event(several(EVOKER + "hurt", (1, 2), 1.0, 0.34) + several(WITHER + "hurt", (1, 2, 3), 0.8, 0.5), "hostile", 16.0, 96.0),
    "zt.necrotitan.death": event(one(WITHER + "death", 1.0, 0.42), "hostile", 32.0, 240.0),
    "zt.necrotitan.roar": event(one(WITHER + "spawn", 0.9, 0.55) + several(EVOKER + "death", (1, 2), 1.0, 0.28), "hostile", 32.0, 208.0),
    "zt.necrotitan.laugh": event(one(WITCH + "celebrate", 1.0, 0.28) + several(WITCH + "ambient", (1, 4), 1.0, 0.26), "hostile", 32.0, 176.0),
    "zt.necrotitan.glide": event(several("sounds/particle/soulspeed", (1, 2, 3, 4), 1.0, 0.4), "hostile", 12.0, 72.0),
    "zt.necrotitan.sweep": event(several("sounds/mob/breeze/whirl", (1, 2, 3), 1.0, 0.4) + one("sounds/item/trident/riptide_mono3", 0.8, 0.45), "hostile", 24.0, 128.0),
    "zt.necrotitan.shoot": event(one(WITHER + "shoot", 1.0, 0.5) + several(EVOKER + "cast", (1, 2), 1.0, 0.4), "hostile", 24.0, 144.0),
    "zt.necrotitan.burst": event(BOOM + several("sounds/block/respawn_anchor/deplete", (1, 2), 1.0, 0.6), "hostile", 20.0, 128.0),
    "zt.necrotitan.charge": event(several(WARDEN + "sonic_charge", (1, 2, 3, 4), 1.0, 0.5), "hostile", 32.0, 176.0),
    "zt.necrotitan.beam": event(one("sounds/mob/guardian/attack_loop", 1.0, 0.5) + one("sounds/block/beacon/ambient", 1.0, 1.4), "hostile", 24.0, 144.0),
    "zt.necrotitan.summon": event(one(EVOKER + "prepare_summon", 1.0, 0.38) + one(EVOKER + "prepare_wololo", 1.0, 0.38), "hostile", 32.0, 176.0),
    "zt.necrotitan.hand": event(several("sounds/dig/stone", (1, 2, 3, 4), 1.0, 0.4) + several("sounds/mob/skeleton/hurt", (1, 2), 1.0, 0.35), "hostile", 16.0, 96.0),
    "zt.necrotitan.grasp": event(several("sounds/mob/skeleton/hurt", (3, 4), 1.0, 0.3) + one("sounds/mob/skeleton/death", 1.0, 0.35), "hostile", 16.0, 96.0),
    "zt.necrotitan.nova": event(several(WARDEN + "sonic_boom", (1, 2, 3, 4), 1.0, 0.45), "hostile", 48.0, 256.0),
    "zt.necrotitan.drink": event(several("sounds/mob/warden/heartbeat_", (1, 2, 3, 4), 1.0, 0.7), "hostile", 16.0, 96.0),
    "zt.necrotitan.ward": event(one("sounds/block/beacon/power1", 1.0, 0.5) + one("sounds/block/beacon/activate", 1.0, 0.5), "hostile", 32.0, 176.0),
    "zt.necrotitan.blocked": event(several("sounds/block/respawn_anchor/charge", (1, 2, 3), 0.8, 1.5), "hostile", 8.0, 48.0),
    "zt.necrotitan.obelisk": event(several("sounds/dig/stone", (1, 2, 3, 4), 1.0, 0.35) + several("sounds/item/mace/smash_ground", (1, 2, 3, 4), 1.0, 0.5), "hostile", 24.0, 128.0),
    "zt.necrotitan.shatter": event(several("sounds/block/respawn_anchor/deplete", (1, 2), 1.0, 0.5) + several("sounds/random/glass", (1, 2, 3), 1.0, 0.45), "hostile", 32.0, 176.0),
    "zt.necrotitan.fail": event(one("sounds/block/beacon/deactivate", 1.0, 0.35), "hostile", 32.0, 176.0),
    "zt.necrotitan.vanish": event(one("sounds/mob/endermen/portal", 1.0, 0.35), "hostile", 32.0, 176.0),
}
ENTITY_SOUNDS = {
    "zt:necromancer_titan": {"volume": 1.0, "pitch": 1.0, "events": {
        "ambient": "zt.necrotitan.ambient", "hurt": "zt.necrotitan.hurt", "death": "zt.necrotitan.death"}},
    "zt:necromancer_minion": {"volume": 0.8, "pitch": [1.25, 1.45], "events": {
        "ambient": "zt.necromancer.ambient", "hurt": "zt.necromancer.hurt", "death": "zt.necromancer.death"}},
    "zt:soul_obelisk": {"volume": 1.0, "pitch": [0.9, 1.1], "events": {"hurt": "zt.necrotitan.blocked", "death": {"sound": "", "volume": 0.0}}},
    "zt:titan_orb": {"volume": 1.0, "pitch": 1.0, "events": {"hurt": {"sound": "", "volume": 0.0}, "death": {"sound": "", "volume": 0.0}}},
}
NAMES = {
    "entity.zt:necromancer_titan.name": "Necromancer Titan",
    "entity.zt:necromancer_titan_corpse.name": "Fallen Necromancer Titan",
    "entity.zt:necromancer_minion.name": "Necromancer Minion",
    "entity.zt:titan_orb.name": "Titan's Orb",
    "entity.zt:soul_beam.name": "Soul Beam",
    "entity.zt:grave_hand.name": "Grave Hand",
    "entity.zt:soul_obelisk.name": "Soul Obelisk",
    "item.spawn_egg.entity.zt:necromancer_titan.name": "Spawn Necromancer Titan",
    "item.spawn_egg.entity.zt:necromancer_minion.name": "Spawn Necromancer Minion",
}


def main():
    dump(BP, "entities/necromancer_titan.json", titan())
    dump(BP, "entities/necromancer_titan_corpse.json", corpse())
    dump(BP, "entities/titan_orb.json", orb())
    dump(BP, "entities/soul_beam.json", beam())
    dump(BP, "entities/grave_hand.json", hand())
    dump(BP, "entities/soul_obelisk.json", obelisk())
    dump(BP, "entities/necromancer_minion.json", minion())
    dump(BP, "loot_tables/entities/necromancer_minion.json", minion_loot())
    clients()
    render_controllers()
    particles()
    register("necrotitan", ["zt_necromancer_titan_egg", "zt_necromancer_minion_egg"], [], {}, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("necromancer titan data written")


if __name__ == "__main__":
    main()
