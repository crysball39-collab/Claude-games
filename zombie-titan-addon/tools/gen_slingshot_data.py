"""The Slingshot's data: the item and its recipe (a stick, a string and a piece of leather: it's put together in the
inventory's own 2 x 2 grid), how it's held, what flies from it, particles, sounds and names.

What it does is in slingshot.js, and the resin that sticks in stuck.js. Its model, pictures and moves: gen_slingshot_art.py;
the two sounds of its own: gen_slingshot_audio.py.

    python3 tools/gen_slingshot_data.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, particle  # noqa: E402
from gen_fallout_data import register, several  # noqa: E402
from gen_glowite_data import shapeless  # noqa: E402
from gen_nuke_data import ENTITY_FORMAT, dump, event, item, name_key  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")

SLING = "zt:slingshot"
LASTS = 250                       # shots
# What it shoots: how fast that falls (blocks a tick, each tick). How fast it flies, and how hard it hits: slingshot.js
SHOTS = {"copper": 0.04, "iron": 0.05, "gold": 0.06, "amethyst": 0.04, "resin": 0.05}
CALLED = {"copper": "Copper Nugget", "iron": "Iron Nugget", "gold": "Gold Nugget", "amethyst": "Amethyst Shard", "resin": "Resin"}
TRAIL = {"amethyst": "zt:sling_sparkle", "resin": "zt:sling_resin"}


def the_item():
    dump(BP, "items/slingshot.json", item(SLING, {
        "minecraft:icon": "zt_slingshot",
        "minecraft:display_name": name_key(SLING),
        "minecraft:max_stack_size": 1,
        "minecraft:hand_equipped": True,
        "minecraft:can_destroy_in_creative": False,
        "minecraft:durability": {"max_durability": LASTS},
        "minecraft:repairable": {"repair_items": [
            {"items": ["minecraft:leather"], "repair_amount": "query.max_durability * 0.34"},
            {"items": [SLING], "repair_amount": "context.other->query.remaining_durability + 0.05 * context.other->query.max_durability"}]},
        # (of the game's own enchantments, Unbreaking and Mending go on it. Its own ones: enchants.js)
        "minecraft:enchantable": {"slot": "flintsteel", "value": 10},
        # (it's drawn as long as it's used, and that's as long as they like: an hour)
        "minecraft:use_modifiers": {"use_duration": 3600.0, "movement_modifier": 0.8},
        "minecraft:interact_button": "Shoot",
        "minecraft:fuel": {"duration": 10.0},
    }, "equipment"))
    dump(BP, "recipes/slingshot.json", shapeless(SLING, [{"item": "minecraft:" + n} for n in ("stick", "string", "leather")], SLING))
    # drawn: as long as it's used, for a player who holds on (as the game's own bow reckons it); for one who only tapped, the
    # script lets a rest of that length run, which it can read (slingshot.js)
    used = "q.main_hand_item_use_duration > 0.0 ? math.clamp((q.main_hand_item_max_duration - (q.main_hand_item_use_duration - q.frame_alpha + 1.0)) / 12.0, 0.0, 1.0) : 0.0"
    left = "q.cooldown_time_remaining('zt_sling_pull')"
    dump(RP, "attachables/slingshot.json", {"format_version": "1.10.0", "minecraft:attachable": {"description": {
        "identifier": SLING,
        "materials": {"default": "entity_alphatest", "enchanted": "entity_alphatest_glint"},
        "textures": {"default": "textures/entity/zt_slingshot", "enchanted": "textures/misc/enchanted_item_glint"},
        "geometry": {"default": "geometry.zt.slingshot"},
        "animations": {"wield": "controller.animation.zt.slingshot.wield", **{n: "animation.zt.slingshot." + n for n in ("first_person", "first_person_draw", "third_person", "pull")}},
        "scripts": {
            "initialize": ["v.pull = 0.0;"],
            "pre_animation": ["v.used = %s;" % used, "v.tapped = %s > 0.0 ? math.clamp(1.0 - %s / 0.6, 0.0, 1.0) : 0.0;" % (left, left), "v.pull = math.max(v.used, v.tapped);"],
            "animate": ["wield", "pull"]},
        "render_controllers": ["controller.render.item_default"],
    }}})


def shots():
    for name, falls in SHOTS.items():
        ident = "zt:sling_" + name
        dump(BP, "entities/sling_%s.json" % name, {"format_version": ENTITY_FORMAT, "minecraft:entity": {
            "description": {"identifier": ident, "is_spawnable": False, "is_summonable": True},
            "components": {
                "minecraft:type_family": {"family": ["projectile", "sling_shot"]},
                "minecraft:collision_box": {"width": 0.2, "height": 0.2},
                "minecraft:physics": {},
                "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": True},
                # (whom it hits, and how hard, is up to slingshot.js)
                "minecraft:projectile": {"on_hit": {"remove_on_hit": {}}, "power": 1.6, "gravity": falls, "inertia": 0.99, "liquid_inertia": 0.7,
                                         "anchor": 1, "offset": [0, -0.1, 0]},
                "minecraft:conditional_bandwidth_optimization": {"default_values": {"max_optimized_distance": 80.0, "max_dropped_ticks": 7, "use_motion_prediction_hints": True}},
            },
            "events": {},
        }})
        splinter = name == "amethyst"
        dump(RP, "entity/sling_%s.entity.json" % name, {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
            "identifier": ident,
            "materials": {"default": "entity_alphatest"},
            "textures": {"default": "textures/entity/zt_sling_" + name},
            "geometry": {"default": "geometry.zt.sling_" + ("splinter" if splinter else "nugget")},
            "scripts": {"animate": ["controller"]},
            "animations": {"spin": "animation.zt.sling_shot." + ("point" if splinter else "tumble"), "controller": "controller.animation.zt.spore_bullet"},
            "particle_effects": {"trail": TRAIL.get(name, "zt:sling_trail")},
            "render_controllers": ["controller.render.zt.glowite_default"],
        }}})
    dump(RP, "animations/sling_shot.animation.json", {"format_version": "1.10.0", "animations": {
        # point first, and it turns about its length; the others tumble
        "animation.zt.sling_shot.point": {"loop": True, "bones": {"shot": {"rotation": ["-q.target_x_rotation", "-q.target_y_rotation", "q.life_time * 800"]}}},
        "animation.zt.sling_shot.tumble": {"loop": True, "bones": {"shot": {"rotation": ["q.life_time * 900", "q.life_time * 520", 0]}}},
    }})


def effects():
    age = "v.particle_age / v.particle_lifetime"
    once = {"minecraft:emitter_lifetime_once": {"active_time": 0.05}}
    R = ["v.particle_random_%d" % k for k in range(5)]
    CHIPS, DROP, BLOB = ("textures/particle/zt_" + n for n in ("chips", "resin_drop", "resin_blob"))
    hued = {"color": ["v.color.r", "v.color.g", "v.color.b", "1 - math.pow(%s, 3)" % age]}
    plain = {"color": [1, 1, 1, "1 - math.pow(%s, 4)" % age]}
    spin = {"minecraft:particle_initial_spin": {"rotation": "%s * 360" % R[4], "rotation_rate": "(%s - 0.5) * 900" % R[1]}}

    def chip(size):
        """One of the four chips."""
        return {"size": [size, size], "facing_camera_mode": "lookat_xyz",
                "uv": {"texture_width": 32, "texture_height": 8, "uv": ["math.floor(%s * 3.99) * 8" % R[3], 0], "uv_size": [8, 8]}}

    def drop(size):
        return {"size": [size, "(%s) * 2" % size], "facing_camera_mode": "rotate_y", "uv": {"texture_width": 8, "texture_height": 16, "uv": [0, 0], "uv_size": [8, 16]}}

    def behind(rate, life, look, colors, texture="textures/particle/zt_glow", material="particles_blend", falls=0.0):
        """What a shot leaves behind it as it flies."""
        return (material, {
            "minecraft:emitter_rate_steady": {"spawn_rate": rate, "max_particles": 60}, "minecraft:emitter_lifetime_looping": {"active_time": 1},
            "minecraft:emitter_shape_sphere": {"offset": [0, 0.1, 0], "radius": 0.04, "direction": "outwards"}, "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_initial_speed": 0.15, "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, falls, 0]},
            "minecraft:particle_appearance_billboard": look, "minecraft:particle_appearance_tinting": colors}, texture)

    def burst(count, shape, life, speed, falls, look, colors, texture=CHIPS, material="particles_alpha", **more):
        return (material, {
            "minecraft:emitter_rate_instant": {"num_particles": count}, **once, **shape, "minecraft:particle_lifetime_expression": {"max_lifetime": life},
            "minecraft:particle_initial_speed": speed, "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, falls, 0], "linear_drag_coefficient": 0.6},
            "minecraft:particle_appearance_billboard": look, "minecraft:particle_appearance_tinting": colors, **more}, texture)

    ball = lambda r, way="outwards": {"minecraft:emitter_shape_sphere": {"radius": r, "direction": way}}  # noqa: E731
    # all about somebody (variable.size: half as tall as they are, variable.wide: half as wide)
    body = lambda way: {"minecraft:emitter_shape_box": {"half_dimensions": ["v.wide", "v.size", "v.wide"], "surface_only": True, "direction": way}}  # noqa: E731
    P = {
        # ---- what flies: a faint streak, glints of amethyst, or drops of resin
        "sling_trail": behind(34, "0.14 + %s * 0.12" % R[1], billboard("0.07 * (1 - %s)" % age), {"color": [0.95, 0.95, 0.95, "0.34 * (1 - %s)" % age]}),
        "sling_sparkle": behind(30, "0.22 + %s * 0.25" % R[1], billboard("(0.05 + %s * 0.07) * (1 - %s)" % (R[2], age)),
                                {"color": {"gradient": {"0.0": [0.98, 0.88, 1.0, 1.0], "1.0": [0.5, 0.2, 0.9, 0.0]}, "interpolant": age}}, material="particles_add"),
        "sling_resin": behind(22, "0.35 + %s * 0.3" % R[1], drop("0.035 + %s * 0.03" % R[2]), plain, DROP, "particles_alpha", -7.0),
        # ---- it hits something: chips of it (variable.color, variable.size)
        "sling_hit": burst("math.round(5 + v.size * 5)", ball("0.06"), "0.3 + %s * 0.35" % R[1], "(1.2 + %s * 3) * (0.6 + v.size * 0.4)" % R[2], -12.0,
                           chip("(0.04 + %s * 0.06) * (0.7 + v.size * 0.3)" % R[0]), hued, **spin),
        # ---- resin takes hold of somebody: gobs of it over them, and drops thrown off
        "resin_gob": burst("math.round(7 + v.size * 5)", body([0, -1, 0]), "0.9 + %s * 0.9" % R[1], "0.05 + %s * 0.16" % R[2], -0.25,
                           {"size": ["(0.1 + %s * 0.13) * math.min(1, v.particle_age * 12)" % R[3]] * 2, "facing_camera_mode": "lookat_xyz",
                            "uv": {"texture_width": 16, "texture_height": 16, "uv": [0, 0], "uv_size": [16, 16]}}, plain, BLOB),
        "resin_splash": burst(12, ball("0.15"), "0.4 + %s * 0.4" % R[1], "1.5 + %s * 2.6" % R[2], -14.0, drop("0.05 + %s * 0.05" % R[3]), plain, DROP),
        # ---- and it drips off them as long as they're stuck in it, into a puddle at their feet (variable.wide, too)
        "resin_drip": burst("math.round(2 + v.size * 2)", body([0, -1, 0]), "0.7 + %s * 0.5" % R[1], "0.1 + %s * 0.3" % R[2], -7.0, drop("(0.05 + %s * 0.04) * math.min(1, v.particle_age * 7)" % R[3]), plain, DROP,
                            **{"minecraft:particle_motion_collision": {"collision_radius": 0.03, "collision_drag": 10.0, "coefficient_of_restitution": 0.0}}),
        "resin_puddle": ("particles_alpha", {
            "minecraft:emitter_rate_instant": {"num_particles": 1}, **once, "minecraft:emitter_shape_point": {"offset": [0, 0.03, 0]}, "minecraft:particle_lifetime_expression": {"max_lifetime": 0.62},
            "minecraft:particle_appearance_billboard": {"size": ["v.wide * 1.5 + 0.12", "v.wide * 1.5 + 0.12"], "facing_camera_mode": "emitter_transform_xz",
                                                        "uv": {"texture_width": 16, "texture_height": 16, "uv": [0, 0], "uv_size": [16, 16]}}}, BLOB),
        # ---- one of the five pieces a shot breaks into: it says itself where it is (variable.dir: which way, variable.speed: blocks a second, variable.life,
        # variable.drop: how far it falls in its first second, variable.color)
        "sling_shard": ("particles_alpha", {
            "minecraft:emitter_rate_instant": {"num_particles": 1}, **once, "minecraft:emitter_shape_point": {}, "minecraft:particle_lifetime_expression": {"max_lifetime": "v.life"},
            "minecraft:particle_motion_parametric": {
                "relative_position": ["v.dir.x * v.speed * v.particle_age", "v.dir.y * v.speed * v.particle_age - v.drop * v.particle_age * v.particle_age", "v.dir.z * v.speed * v.particle_age"],
                "rotation": "v.particle_age * 900 + %s * 360" % R[1]},
            "minecraft:particle_appearance_billboard": chip("0.085 + %s * 0.03" % R[2]),
            "minecraft:particle_appearance_tinting": {"color": ["v.color.r", "v.color.g", "v.color.b", 1]}}, CHIPS),
    }
    for name, (material, components, texture) in P.items():
        dump(RP, "particles/%s.particle.json" % name, particle("zt:" + name, material, components, texture))


OWN = lambda name, n, volume=1.0: [{"name": "sounds/zt/%s_%d" % (name, k), "volume": volume} for k in range(1, n + 1)]  # noqa: E731
SOUNDS = {
    "zt.slingshot.draw": event([{"name": "sounds/crossbow/loading_start", "volume": 0.5, "pitch": 1.5}], "player", 2.0, 12.0),
    "zt.slingshot.ready": event([{"name": "sounds/crossbow/loading_end", "volume": 0.3, "pitch": 1.7}], "player", 2.0, 8.0),
    "zt.slingshot.shoot": event(several("sounds/crossbow/shoot", (1, 2, 3), 0.8, 1.45), "player", 4.0, 24.0),
    "zt.slingshot.switch": event([{"name": "sounds/random/pop", "volume": 0.4, "pitch": 1.5}], "player", 2.0, 8.0),
    "zt.slingshot.hit": event(several("sounds/random/bowhit", (1, 2, 3, 4), 0.7, 1.4), "player", 4.0, 24.0),
    "zt.slingshot.ricochet": event(OWN("sling_ricochet", 3, 0.8), "player", 4.0, 32.0),
    "zt.slingshot.shatter": event(OWN("sling_shatter", 2, 0.9), "player", 4.0, 32.0),
    "zt.resin.stick": event(several("sounds/block/resin/place", (1, 2, 3, 4), 1.0, 0.7), "player", 4.0, 24.0),
    "zt.resin.struggle": event(several("sounds/block/resin/step", (1, 2, 3, 4, 5), 0.8, 0.9), "player", 4.0, 16.0),
    "zt.resin.free": event(several("sounds/block/resin/break", (1, 2, 3, 4, 5), 1.0, 1.1), "player", 4.0, 24.0),
}
NAMES = {"item.%s.name" % SLING: "Slingshot", **{"entity.zt:sling_%s.name" % n: called for n, called in CALLED.items()}}


def main():
    the_item()
    shots()
    effects()
    register("slingshot", ["zt_slingshot"], [], {}, SOUNDS, {}, NAMES)
    print("slingshot data written")


if __name__ == "__main__":
    main()
