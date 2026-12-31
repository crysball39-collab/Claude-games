"""Writes the data of Soul Magmatizm and what goes with him (gen_soul_magmatizm_art.py draws and models him,
gen_soul_magmatizm_anims.py moves what the other hasn't; lava_totem.js calls him up, magmatizm.js runs him,
soul_magmatizm.js knows what sets him apart, soul_of_soul_fire.js is what he leaves):

  zt:soul_magmatizm    the boss of the Nether's soul lava: 1500 health, twice Magmatizm's
  zt:soul_magmatizm_corpse, zt:soul_magma_shard, zt:soul_laser_bullet, zt:soul_light_beam   as the other's
  zt:soul_mini_shard   the small ones he calls up: 28 health, and what they hit burns with soul fire
  zt:soul_geyser       a column of soul lava, out of the ground
  zt:soul_lava_totem   what calls him (thrown into a lake or an ocean of soul lava): a Lava Totem and a
                       Bucket of Soul Lava
  zt:soul_of_soul_fire what he leaves

Whatever he has of Magmatizm's is made out of the other's files, so that what's set right in the one is in
the other.

    python3 tools/gen_soul_magmatizm_data.py      (after gen_magmatizm_data.py)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, particle  # noqa: E402
from gen_fallout_data import drop, register, several  # noqa: E402
from gen_glowite_data import fade  # noqa: E402
from gen_magmatizm_art import SCALE  # noqa: E402
from gen_magmatizm_data import BP, FAR, MOB, NEAR, POT, RP, entity, one  # noqa: E402
from gen_nuke_data import acting, drifting, dump, event, int_prop, load  # noqa: E402
from gen_soul_lava import fireproof  # noqa: E402
from gen_soul_magmatizm_anims import A, ACTS, MINE, OTHER  # noqa: E402
from gen_soul_magmatizm_art import SIZE  # noqa: E402

HP = 1500


def another(name, new, change):
    """One of the other's entities, as his."""
    d = load(BP, "entities/%s.json" % name)
    e = d["minecraft:entity"]
    e["description"]["identifier"] = "zt:" + new
    change(e, e["components"])
    dump(BP, "entities/%s.json" % new, d)


# =============================================================================
# What the game has to know of them
# =============================================================================
def entities():
    def boss(e, c):
        # (he does four things more)
        old, _ = acting(7)
        acts, events = acting(len(ACTS) + 1)
        e["description"]["properties"]["zt:anim"] = int_prop(0, len(ACTS))
        e["component_groups"] = {**{k: v for k, v in e["component_groups"].items() if k not in old}, **acts}
        e["events"] = {**{k: v for k, v in e["events"].items() if k not in old}, **events}
        c["minecraft:health"] = {"value": HP, "max": HP}
        c["minecraft:collision_box"] = {"width": round(4.6 * SIZE, 1), "height": round(6.2 * SIZE, 1)}
        c["minecraft:boss"]["name"] = "Soul Magmatizm"

    def shard(e, c):
        c["minecraft:collision_box"] = {"width": round(1.5 * SIZE, 1), "height": round(1.5 * SIZE, 1)}
        c["minecraft:type_family"]["family"] = ["soul_magma_shard", "magma_shard", "lava_born", "inanimate"]

    def small(e, c):
        c["minecraft:health"] = {"value": 28, "max": 28}
        c["minecraft:attack"] = {"damage": 7}
        c["minecraft:movement"] = c["minecraft:lava_movement"] = {"value": 0.32}
        c["minecraft:type_family"]["family"] = ["soul_mini_shard", "mini_shard", "lava_born", "monster", "mob"]
        c["minecraft:collision_box"] = {"width": 1.0, "height": 1.7}
        c["minecraft:experience_reward"] = {"on_death": "query.last_hit_by_player ? 8 : 0"}
        c["minecraft:loot"] = {"table": "loot_tables/entities/soul_mini_shard.json"}
    same = lambda e, c: None  # noqa: E731
    another("magmatizm", "soul_magmatizm", boss)
    another("magmatizm_corpse", "soul_magmatizm_corpse", same)
    another("magma_shard", "soul_magma_shard", shard)
    another("light_beam", "soul_light_beam", same)
    another("laser_bullet", "soul_laser_bullet", same)
    another("mini_shard", "soul_mini_shard", small)
    entity("zt:soul_geyser", {"description": {"identifier": "zt:soul_geyser", "is_spawnable": False, "is_summonable": True}, **drifting(["soul_geyser", "inanimate"], 2, (0.5, 0.5))})
    dump(BP, "loot_tables/entities/soul_mini_shard.json", {"pools": [drop("zt:magma_goop", 0, 2)]})


# =============================================================================
# How they look
# =============================================================================
def clients():
    def as_his(name, new, scale, change=None):
        d = load(RP, "entity/%s.entity.json" % name)
        e = d["minecraft:client_entity"]["description"]
        e["identifier"] = "zt:" + new
        e["textures"] = {"default": "textures/entity/zt_" + new}
        e["scripts"]["scale"] = "%.2f" % scale
        if change:
            change(e)
        dump(RP, "entity/%s.entity.json" % new, d)

    def boss(e):
        e["geometry"] = {"default": "geometry.zt.soul_magmatizm"}
        e["spawn_egg"] = {"base_color": "#17131c", "overlay_color": "#38d0ec"}
        e["animations"].update({n: A + n for n in MINE + ("crown", "crown_rise", "crown_roar")})
        e["animations"]["main"] = "controller.animation.zt.soul_magmatizm"
        # (in the wheel as well the script has to know where his shards are: it's his eighth)
        calm, wheel = "(v.act == 2 || v.act == 3)", ACTS.index("wheel") + 1
        lines = e["scripts"]["pre_animation"]
        assert sum(calm in line for line in lines) == 2
        e["scripts"]["pre_animation"] = [line.replace(calm, "(v.act == 2 || v.act == 3 || v.act == %d)" % wheel) for line in lines]

    def corpse(e):
        e["textures"] = {"default": "textures/entity/zt_soul_magmatizm"}
        e["geometry"] = {"default": "geometry.zt.soul_magmatizm"}
        e["animations"] = {"death": OTHER + "death", "crown": A + "crown_death"}
        e["scripts"]["animate"] = ["death", "crown"]

    def small(e):
        e["spawn_egg"] = {"base_color": "#1f1b26", "overlay_color": "#7ceefa"}
    as_his("magmatizm", "soul_magmatizm", SCALE * SIZE, boss)
    as_his("magmatizm_corpse", "soul_magmatizm_corpse", SCALE * SIZE, corpse)
    as_his("magma_shard", "soul_magma_shard", SCALE * SIZE)
    as_his("laser_bullet", "soul_laser_bullet", 1.4)
    as_his("light_beam", "soul_light_beam", 4.0)
    as_his("mini_shard", "soul_mini_shard", 1.15, small)
    dump(RP, "entity/soul_geyser.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:soul_geyser", "materials": {"default": "entity_emissive_alpha", "halo": "entity_beam_additive"},
        "textures": {"default": "textures/entity/zt_soul_geyser"}, "geometry": {"default": "geometry.zt.soul_geyser"},
        "scripts": {"scale": "1.0", "animate": ["burst"]}, "animations": {"burst": "animation.zt.soul_geyser.burst"},
        "render_controllers": ["controller.render.zt.magma_light"]}}})


# =============================================================================
# What calls him up, and what he leaves
# =============================================================================
def items():
    # (so a tap reaches the scripts on a phone too)
    tap = {"minecraft:use_modifiers": {"use_duration": 0.3, "movement_modifier": 1.0}, "minecraft:hand_equipped": False}
    fireproof("zt:soul_lava_totem", {**tap, "minecraft:rarity": "epic", "minecraft:glint": True}, 1)
    fireproof("zt:soul_of_soul_fire", {**tap, "minecraft:rarity": "epic", "minecraft:cooldown": {"category": "zt_soul_of_soul_fire", "duration": 0.25, "type": "use"}}, 1, "equipment")
    # the bucket's left over, as a cake's are; the two may lie beside each other, or either on top
    key = {"T": {"item": "zt:lava_totem"}, "B": {"item": "zt:soul_lava_bucket"}}
    for name, rows in (("soul_lava_totem", ["TB"]), ("soul_lava_totem_under", ["T", "B"]), ("soul_lava_totem_over", ["B", "T"])):
        dump(BP, "recipes/%s.json" % name, {"format_version": "1.20.10", "minecraft:recipe_shaped": {
            "description": {"identifier": "zt:" + name}, "tags": ["crafting_table"], "group": "zt_soul_lava_totem", "pattern": rows, "key": key,
            "unlock": [{"item": "zt:lava_totem"}, {"item": "zt:soul_lava_bucket"}],
            "result": [{"item": "zt:soul_lava_totem"}, {"item": "minecraft:bucket", "count": 1}]}})


# =============================================================================
# Effects
# =============================================================================
# the other's, in his colours: from what, what it's called, and its colours from first to last
HEAT = ([0.8, 1.0, 1.0, 1.0], [0.16, 0.82, 0.96, 1.0], [0.0, 0.16, 0.42, 0.0])
RECOLOURED = {
    "soul_magma_burst": ("magma_burst", HEAT),
    "soul_magma_embers": ("embers", HEAT),
    "soul_clay_chips": ("clay_chips", ([0.5, 0.46, 0.55, 1.0], [0.3, 0.27, 0.34, 1.0], [0.14, 0.13, 0.17, 0.9])),
    "soul_magma_circle": ("magma_circle", ([0.7, 1.0, 1.0, 1.0], [0.15, 0.75, 0.95, 1.0], [0.0, 0.25, 0.7, 0.0])),
    "soul_light_ping": ("light_ping", ([0.95, 1.0, 1.0, 1.0], [0.5, 0.85, 1.0, 0.0])),
    "soul_light_gather": ("light_gather", ([0.35, 0.8, 1.0, 0.2], [0.95, 1.0, 1.0, 1.0])),
    "soul_light_burn": ("light_burn", ([0.9, 1.0, 1.0, 1.0], [0.3, 0.85, 1.0, 0.9], [0.0, 0.25, 0.9, 0.0])),
    "soul_laser_pop": ("laser_pop", ([0.9, 1.0, 1.0, 1.0], [0.35, 0.85, 1.0, 1.0], [0.05, 0.3, 0.8, 0.0])),
    "soul_lava_surge": ("lava_surge", ([0.6, 1.0, 1.0, 1.0], [0.03, 0.35, 0.8, 0.2])),
}


def particles():
    for new, (name, stops) in RECOLOURED.items():
        d = load(RP, "particles/%s.particle.json" % name)
        e = d["particle_effect"]
        e["description"]["identifier"] = "zt:" + new
        color = e["components"]["minecraft:particle_appearance_tinting"]["color"]
        assert len(color["gradient"]) == len(stops), new
        color["gradient"] = dict(zip(color["gradient"], stops))
        dump(RP, "particles/%s.particle.json" % new, d)
    age = "v.particle_age / v.particle_lifetime"
    once = {"minecraft:emitter_lifetime_once": {"active_time": 0.05}}
    heat = {"color": {"gradient": dict(zip(("0.0", "0.35", "1.0"), HEAT)), "interpolant": age}}
    P = {}
    # what a geyser flings up as it breaks out of the ground, and lets fall round about
    P["soul_geyser_drops"] = particle("zt:soul_geyser_drops", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 34}, **once,
        "minecraft:emitter_shape_sphere": {"radius": 0.7, "direction": ["(v.particle_random_1 - 0.5) * 0.7", 1, "(v.particle_random_2 - 0.5) * 0.7"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.8 + v.particle_random_1 * 0.8"},
        "minecraft:particle_initial_speed": "5 + v.particle_random_3 * 9",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -15.0, 0], "linear_drag_coefficient": 0.4},
        "minecraft:particle_appearance_billboard": billboard("(0.12 + v.particle_random_3 * 0.22) * (1 - %s * 0.6)" % age),
        "minecraft:particle_appearance_tinting": heat})
    # and what spits out of the ground where one's about to come (variable.wide: over how much of it)
    P["soul_seethe"] = particle("zt:soul_seethe", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 9}, **once,
        "minecraft:emitter_shape_disc": {"radius": "v.wide", "plane_normal": [0, 1, 0], "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.25 + v.particle_random_1 * 0.3"},
        "minecraft:particle_initial_speed": "1.5 + v.particle_random_2 * 2.5",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -9.0, 0]},
        "minecraft:particle_appearance_billboard": billboard("0.05 + v.particle_random_3 * 0.09"),
        "minecraft:particle_appearance_tinting": heat})
    # a soul, drawn away along a line (variable.dir: blocks a second; variable.time: for how many)
    P["drawn_soul"] = particle("zt:drawn_soul", "particles_blend", {
        "minecraft:emitter_rate_instant": {"num_particles": 1}, **once,
        "minecraft:emitter_shape_point": {"direction": ["v.dir.x", "v.dir.y", "v.dir.z"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "v.time"},
        "minecraft:particle_initial_speed": "math.sqrt(v.dir.x * v.dir.x + v.dir.y * v.dir.y + v.dir.z * v.dir.z)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": ["math.sin(v.particle_age * 500 + v.particle_random_1 * 360) * 3", "math.cos(v.particle_age * 430 + v.particle_random_2 * 360) * 3", 0]},
        "minecraft:particle_appearance_billboard": {"size": ["0.16 + v.particle_random_3 * 0.12"] * 2, "facing_camera_mode": "lookat_xyz", "uv": {
            "texture_width": 16, "texture_height": 176, "uv": [0, 0], "uv_size": [16, 16], "flipbook": {
                "base_UV": [0, 0], "size_UV": [16, 16], "step_UV": [0, 16], "frames_per_second": 14, "max_frame": 11, "stretch_to_lifetime": True, "loop": False}}}},
        "textures/particle/soul")
    # his eye, as it opens (variable.size)
    P["soul_glare"] = particle("zt:soul_glare", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 3}, **once, "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.35 + v.particle_random_1 * 0.35"}, "minecraft:particle_initial_speed": 0,
        "minecraft:particle_initial_spin": {"rotation": "v.particle_random_2 * 360", "rotation_rate": "(v.particle_random_3 - 0.5) * 200"},
        "minecraft:particle_appearance_billboard": billboard("v.size * (0.7 + v.particle_random_4 * 0.6) * math.min(1, v.particle_age * 14) * (1 - %s * 0.5)" % age),
        "minecraft:particle_appearance_tinting": fade([0.85, 1.0, 1.0, 1.0], [0.1, 0.5, 0.9, 0.0])})
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


# =============================================================================
# Sounds and names (whatever else is heard of him is Magmatizm's, deeper)
# =============================================================================
VALLEY = "sounds/ambient/nether/soulsand_valley/"
SOUNDS = {
    "zt.soulmagma.idle": event(several(MOB + "magmacube/big", (1, 2, 3, 4), 0.8, 0.36) + several(VALLEY + "whisper", (1, 2, 3, 4), 1.0, 0.7), *NEAR),
    # Soul Geysers
    "zt.soulmagma.slam": event([one("item/mace/smash_ground_heavy", 1.0, 0.6)], *FAR),
    "zt.soulmagma.seethe": event([one("liquid/lavapop", 1.0, 0.5), one("liquid/lava", 0.8, 0.8)], *NEAR),
    "zt.soulmagma.geyser": event(several("sounds/item/trident/riptide_mono", (1, 2, 3), 1.0, 0.65), "hostile", 10.0, 44.0),
    # Wheel of Shards
    "zt.soulmagma.whirl": event(several(MOB + "breeze/whirl", (1, 2, 3, 4, 5), 1.0, 0.65), "hostile", 14.0, 56.0),
    # Soul Rain
    "zt.soulmagma.crown": event(several("sounds/item/trident/throw", (1, 2), 1.0, 0.42), *FAR),
    "zt.soulmagma.falling": event(several(MOB + "phantom/swoop", (1, 2, 3, 4), 0.8, 1.1), "hostile", 8.0, 32.0),
    "zt.soulmagma.land": event(several("sounds/item/trident/ground_impact", (1, 2, 3, 4), 1.0, 0.75), "hostile", 8.0, 36.0),
    # Soul Gaze
    "zt.soulmagma.souls": event(several(VALLEY + "voices", (1, 2, 3, 4, 5), 1.0, 0.8), *FAR),
    "zt.soulmagma.heart": event(several(MOB + "warden/heartbeat_", (1, 2, 3, 4), 1.0, 0.8), "hostile", 16.0, 64.0),
    "zt.soulmagma.gaze": event([one("mob/guardian/curse", 1.0, 0.7)], *FAR),
    "zt.soulmagma.wail": event(several("sounds/block/sculk_shrieker/shriek", (1, 2, 3, 4, 5), 0.9, 0.7), *FAR),
    # the Soul of Soul Fire
    "zt.soul_of_soul_fire.switch": event([one("fire/ignite", 0.5, 0.9)], "player", 3.0, 12.0),
    "zt.soul_of_soul_fire.ready": event([one("block/respawn_anchor/set_spawn2", 0.4, 1.3)], "player", 3.0, 12.0),
}
ENTITY_SOUNDS = {
    "zt:soul_magmatizm": {"volume": 1.0, "pitch": [0.78, 0.92], "events": {"ambient": "zt.soulmagma.idle", "hurt": "zt.magma.hurt", "death": {"sound": "", "volume": 0.0}}},
    "zt:soul_mini_shard": {"volume": 1.0, "pitch": [0.76, 0.96], "events": {"ambient": "zt.mini_shard.idle", "hurt": "zt.mini_shard.hurt", "death": "zt.mini_shard.death",
                                                                           "step": {"sound": "zt.mini_shard.step", "volume": 0.45}}},
}
NAMES = {
    "entity.zt:soul_magmatizm.name": "Soul Magmatizm",
    "entity.zt:soul_magmatizm_corpse.name": "Soul Magmatizm",
    "entity.zt:soul_magma_shard.name": "Soul Magmatizm's Shard",
    "entity.zt:soul_laser_bullet.name": "Soul Laser Bullet",
    "entity.zt:soul_light_beam.name": "Beam of Soul Light",
    "entity.zt:soul_mini_shard.name": "Soul Mini Shard",
    "entity.zt:soul_geyser.name": "Soul Geyser",
    "item.spawn_egg.entity.zt:soul_magmatizm.name": "Spawn Soul Magmatizm",
    "item.spawn_egg.entity.zt:soul_mini_shard.name": "Spawn Soul Mini Shard",
    "item.zt:soul_lava_totem.name": "Soul Lava Totem",
    "item.zt:soul_of_soul_fire.name": "Soul of Soul Fire",
}


def main():
    entities()
    clients()
    items()
    particles()
    register("soul magmatizm", ["zt_soul_lava_totem", "zt_soul_of_soul_fire"], [], {}, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("soul magmatizm: data written")


if __name__ == "__main__":
    main()
