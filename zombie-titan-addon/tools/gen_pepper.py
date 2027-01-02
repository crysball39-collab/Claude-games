"""The Ghost Pepper: the brown plant that grows on the soul sand of Soul Sand Valleys with blue peppers on it, the peppers
themselves, and the flames of whoever's eaten one (pepper.js: for 30 seconds everybody they hit catches fire).

  zt:ghost_pepper_plant   a thorny brown bush, three blue peppers hanging in it; broken, it leaves one or two
  zt:ghost_pepper         gives back one hunger, and makes whoever eats it Spicy
  the patches             a few plants together, in about one chunk in four of a Soul Sand Valley

    python3 tools/gen_pepper.py
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, particle  # noqa: E402
from gen_fallout_data import register  # noqa: E402
from gen_glowite_data import block, box, cube, entry, fade, geo, loot, mat  # noqa: E402
from gen_nuke_data import dump, item, name_key  # noqa: E402
from gen_tower_art import out  # noqa: E402
from texlib import Canvas, lerp  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)

PLANT, PEPPER = "zt:ghost_pepper_plant", "zt:ghost_pepper"
# a pepper's blues, from its folds to where the light falls on it
BLUES = ((14, 26, 92), (26, 62, 168), (44, 112, 226), (96, 180, 255), (204, 242, 255))
# the plant's browns: stems (dark, mid, light), leaves (their underside, mid, light, their dry edges)
BROWNS = {"d": (42, 25, 17), "s": (76, 47, 29), "h": (118, 78, 46), "b": (70, 39, 24), "l": (110, 64, 34), "L": (150, 94, 50), "o": (190, 132, 76), "t": (214, 176, 126)}


# =============================================================================
# The plant
# =============================================================================
# (d s h: stems; b l L o: leaves; t: thorns)
BUSH = (
    ".......Lo.......",
    "..oL...sl..oL...",
    "..lLl..s..lLlo..",
    "...bls.ss.sbl...",
    ".o...ss.s.s.....",
    "oLl...shssd..Lo.",
    ".lLb.t.shd..lLl.",
    "..bss..shd.ssb..",
    "....ss.shdss.t..",
    ".t..dssshds.....",
    ".oL...dshd...Lo.",
    ".lLl...shd..lLl.",
    "..blss.shd.ssb..",
    "..t.dssshdss.t..",
    "......dshds.....",
    ".....dsshhds....",
)


def bush():
    c = Canvas(16, 16, CLEAR)
    for y, row in enumerate(BUSH):
        for x, ch in enumerate(row):
            if ch == ".":
                continue
            # (a little of its own in every pixel, and darker toward the ground)
            k = ((x * 7 + y * 13 + x * y) % 5 - 2) * 0.035 - max(0, y - 10) * 0.03
            c.px(x, y, tuple(max(0, min(255, int(v * (1 + k)))) for v in BROWNS[ch]))
    return c


def skin():
    """A pepper's, all round: twelve pixels about (three to a side), and as high as it's long, from its shoulders to its tip; its stem."""
    c = Canvas(16, 16, CLEAR)
    # each side's rows, from the top: the light's on its left shoulder, and runs down it
    sides = (("343", "453", "342", "332", "232", "343", "454", "454"), ("332", "342", "332", "232", "221", "332", "343", "343"),
             ("232", "332", "322", "221", "211", "232", "332", "343"), ("223", "233", "243", "233", "123", "233", "334", "344"))
    for k, rows in enumerate(sides):
        for y, row in enumerate(rows):
            for x, ch in enumerate(row):
                c.px(k * 3 + x, y, BLUES[int(ch) - 1])
    # above and below it (as seen from there)
    for y in range(3):
        for x in range(3):
            c.px(x, 9 + y, BLUES[3 if x + y < 2 else 2])
            c.px(4 + x, 9 + y, BLUES[1 if x + y < 3 else 0])
    # its stem, the cap that holds it, and the twig it's on
    for y in range(3):
        for x in range(4):
            c.px(8 + x, 9 + y, BROWNS[("hsls", "lbsl", "sllb")[y][x]])
    return c


def pepper(x, top, z, turn, size=1.0):
    """One of them, hanging from (x, top, z) by its stem, from a twig that comes out of the middle of the bush: its cap, its shoulders, and it's drawn in to its tip, a little crooked."""
    def part(ox, oz, w, high, y0, rows, cap=False, deep=None):
        uv = {}
        d = deep or w
        for k, f in enumerate(("north", "west", "south", "east")):
            uv[f] = ([8, 9], [min(w, 4), 1]) if cap else ([k * 3 + (3 - min(w, 3)) / 2, rows[0]], [min(w, 3), rows[1]])
        uv["up"] = ([8, 9], [3, 3]) if cap else ([0, 9], [min(w, 3), min(w, 3)])
        uv["down"] = ([8, 9], [3, 3]) if cap else ([4, 9], [min(w, 3), min(w, 3)])
        s = size
        c = cube((x + (ox - w / 2) * s, top - (y0 + high) * s, z + (oz - d / 2) * s), (w * s, high * s, d * s), uv=uv)
        for face in c["uv"].values():
            face["material_instance"] = "fruit"
        c["rotation"] = [0, turn, 0]
        c["pivot"] = [round(x, 3), round(top, 3), round(z, 3)]
        return c
    far = math.hypot(x, z) / size
    return [part(0, 0, 0.8, 1.2, 0, None, True), part(0, far / 2, 0.8, 0.8, -0.4, None, True, far),
            part(0, 0, 2.2, 0.6, 1.0, None, True), part(0, 0, 3.0, 2.2, 1.5, (0, 3)), part(0.15, 0.1, 2.4, 1.8, 3.7, (3, 2)),
            part(0.45, 0.2, 1.6, 1.4, 5.5, (5, 2)), part(0.85, 0.3, 0.8, 1.0, 6.9, (7, 1))]


# each of the three: which way off the middle it hangs (degrees from north, to the east), how far, from how high, how big
HANG = ((-8, 4.7, 10.2, 0.9), (98, 4.6, 14.0, 1.0), (-100, 4.8, 12.0, 0.95))
TURN = -1


def leaves(turn):
    """One of the two sheets its branches are drawn on, seen from both sides."""
    c = cube((-8, 0, 0), (16, 16, 0), faces=("north", "south"), uv={"north": ([16, 0], [-16, 16]), "south": ([0, 0], [16, 16])})
    c["rotation"] = [0, turn, 0]
    c["pivot"] = [0, 0, 0]
    return c


def plant():
    bush().save(out("textures", "blocks", "zt_ghost_pepper_plant.png"))
    skin().save(out("textures", "blocks", "zt_ghost_pepper_fruit.png"))
    dump(RP, "models/blocks/ghost_pepper_plant.geo.json", {"format_version": "1.21.0", "minecraft:geometry": [geo("geometry.zt.ghost_pepper_plant", [
        ("bush", [leaves(45), leaves(-45)]),
        ("peppers", sum((pepper(far * math.sin(math.radians(a)), top, -far * math.cos(math.radians(a)), TURN * a, size) for a, far, top, size in HANG), []))])]})
    look = dict(face_dimming=False, ambient_occlusion=0)
    block(PLANT, {
        "minecraft:geometry": "geometry.zt.ghost_pepper_plant",
        "minecraft:material_instances": {"*": mat("zt_ghost_pepper_plant", "alpha_test", **look), "fruit": mat("zt_ghost_pepper_fruit", "alpha_test", **look)},
        "minecraft:collision_box": False,
        "minecraft:selection_box": box((-6, 0, -6), (12, 15, 12)),
        "minecraft:light_dampening": 0,
        "minecraft:light_emission": 5,
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 0},
        "minecraft:placement_filter": {"conditions": [{"allowed_faces": ["up"], "block_filter": ["minecraft:soul_sand", "minecraft:soul_soil"]}]},
        "minecraft:map_color": "#6e4022",
        "minecraft:loot": loot("ghost_pepper_plant", [{"rolls": 1, "entries": [entry(PEPPER, 1, 2)]}]),
    })


# =============================================================================
# Where it grows
# =============================================================================
def grows():
    # one plant, where there's air over soul sand
    dump(BP, "features/ghost_pepper_plant_feature.json", {"format_version": "1.21.40", "minecraft:single_block_feature": {
        "description": {"identifier": "zt:ghost_pepper_plant_feature"},
        "places_block": PLANT,
        "enforce_placement_rules": True,
        "enforce_survivability_rules": True,
        "may_attach_to": {"min_sides_must_attach": 1, "auto_rotate": False, "bottom": ["minecraft:soul_sand"]},
        "may_replace": ["minecraft:air"],
    }})
    # a patch of them, round wherever a spot turns out to be near the ground
    dump(BP, "features/ghost_pepper_patch_feature.json", {"format_version": "1.13.0", "minecraft:scatter_feature": {
        "description": {"identifier": "zt:ghost_pepper_patch_feature"},
        "iterations": PATCH[0],
        "x": {"distribution": "uniform", "extent": [-PATCH[1], PATCH[1]]},
        "y": {"distribution": "uniform", "extent": [-PATCH[2], PATCH[2]]},
        "z": {"distribution": "uniform", "extent": [-PATCH[1], PATCH[1]]},
        "places_feature": "zt:ghost_pepper_plant_feature",
    }})
    # (a valley has floors at every height, and nothing tells where: so it's tried at a few heights in every chunk)
    dump(BP, "feature_rules/nether_valley_ghost_peppers.json", {"format_version": "1.13.0", "minecraft:feature_rules": {
        "description": {"identifier": "zt:nether_valley_ghost_peppers", "places_feature": "zt:ghost_pepper_patch_feature"},
        "conditions": {"placement_pass": "surface_pass", "minecraft:biome_filter": [{"test": "has_biome_tag", "operator": "==", "value": "soulsand_valley"}]},
        "distribution": {
            "iterations": TRIES,
            "x": {"distribution": "uniform", "extent": [0, 15]},
            "y": {"distribution": "uniform", "extent": list(HEIGHTS)},
            "z": {"distribution": "uniform", "extent": [0, 15]}},
    }})


# a patch: how many spots, how far round, how far up and down; how many patches are tried in a chunk, and from where to where
PATCH = (24, 3, 2)
TRIES, HEIGHTS = 4, (33, 96)


# =============================================================================
# The pepper, and what it does
# =============================================================================
# s: stem; c C: its cap; 1 to 5: its blues; 0: its edge
ICON = (
    "..........hs....",
    ".........hs.....",
    ".........s......",
    "......lLsslb....",
    ".....lLLlllbb...",
    "....01234322b0..",
    "....0235443210..",
    "....0134543210..",
    "....012454321 0.",
    ".....01343321 0.",
    ".....0123432210.",
    "......012332210.",
    "......001233210.",
    ".......0012332 0",
    ".........0012430",
    "...........00100",
)


def icon():
    """Broad at its shoulders and wrinkled, drawn in to a crooked tip."""
    c = Canvas(16, 16, CLEAR)
    edge = (8, 14, 52)
    for y, row in enumerate(ICON):
        for x, ch in enumerate(row):
            if ch == "." or ch == " ":
                if ch == " ":
                    c.px(x, y, BLUES[0])
                continue
            c.px(x, y, edge if ch == "0" else BLUES[int(ch) - 1] if ch.isdigit() else BROWNS[ch])
    return c


def the_pepper():
    icon().save(out("textures", "items", "zt_ghost_pepper.png"))
    dump(BP, "items/ghost_pepper.json", item(PEPPER, {
        "minecraft:icon": "zt_ghost_pepper",
        "minecraft:display_name": name_key(PEPPER),
        "minecraft:max_stack_size": 64,
        # (one whole drumstick; and it can be eaten for what it does by somebody who isn't hungry)
        "minecraft:food": {"nutrition": 2, "saturation_modifier": 0.3, "can_always_eat": True},
        "minecraft:use_animation": "eat",
        "minecraft:use_modifiers": {"use_duration": 1.6, "movement_modifier": 0.35},
        "minecraft:compostable": {"composting_chance": 65},
        "minecraft:rarity": "uncommon",
    }, "items", "minecraft:itemGroup.name.miscFood"))


FRAMES = 6


def flame():
    """A lick of flame, blue at its root, in a strip of pictures: it stretches, leans over and goes out."""
    c = Canvas(12, 12 * FRAMES, CLEAR)
    for f in range(FRAMES):
        t = f / (FRAMES - 1)
        for y in range(12):
            for x in range(12):
                up = 1 - (y + 0.5) / 12
                lean = math.sin(up * 3.4 + f * 1.2) * 1.5 * up
                wide = (1.0 - up) ** 0.65 * (4.6 - 2.4 * t) * (0.55 + 0.9 * min(1, up * 4))
                off = abs(x + 0.5 - 6 - lean)
                if off > wide or up > 1.0 - 0.25 * t * (1 + math.sin(x * 2.1 + f)):
                    continue
                heat = (1 - off / max(0.01, wide)) * (1.15 - up * 0.9) - t * 0.25
                col = (255, 244, 190) if heat > 0.62 else (255, 190, 60) if heat > 0.36 else (255, 112, 24) if heat > 0.12 else (206, 52, 14)
                if up < 0.3 and heat < 0.75:
                    col = lerp((60, 130, 255), col, up / 0.3)
                c.px(x, f * 12 + y, col)
    return c


def particles():
    flame().save(out("textures", "particle", "zt_spice_flame.png"))
    tex = "textures/particle/zt_spice_flame"
    once = {"minecraft:emitter_lifetime_once": {"active_time": 0.05}}

    def licks(size):
        return {"size": [size, size], "facing_camera_mode": "lookat_xyz", "uv": {"texture_width": 12, "texture_height": 12 * FRAMES, "flipbook": {
            "base_UV": [0, 0], "size_UV": [12, 12], "step_UV": [0, 12], "frames_per_second": 8, "max_frame": FRAMES, "stretch_to_lifetime": True, "loop": False}}}

    lit = fade([1.0, 1.0, 1.0, 1.0], [1.0, 0.8, 0.7, 0.35])
    R = ["", "v.particle_random_1", "v.particle_random_2", "v.particle_random_3", "v.particle_random_4"]
    P = {
        # eaten: it goes up in flames round their head
        "spicy_bite": particle("zt:spicy_bite", "particles_alpha", {
            "minecraft:emitter_rate_instant": {"num_particles": 22}, **once,
            "minecraft:emitter_shape_sphere": {"radius": 0.3, "direction": "outwards"},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "0.4 + %s * 0.5" % R[1]},
            "minecraft:particle_initial_speed": "1.0 + %s * 2.2" % R[2],
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 2.6, 0], "linear_drag_coefficient": 3.2},
            "minecraft:particle_appearance_billboard": licks("0.07 + %s * 0.08" % R[3]),
            "minecraft:particle_appearance_tinting": lit}, tex),
        # their breath, the way they're looking (v.dir)
        "spicy_breath": particle("zt:spicy_breath", "particles_alpha", {
            "minecraft:emitter_rate_instant": {"num_particles": 4}, **once,
            "minecraft:emitter_shape_point": {"direction": ["v.dir.x + (%s - 0.5) * 0.5" % R[1], "v.dir.y + (%s - 0.5) * 0.3" % R[2], "v.dir.z + (%s - 0.5) * 0.5" % R[3]]},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "0.25 + %s * 0.3" % R[4]},
            "minecraft:particle_initial_speed": "1.6 + %s * 1.6" % R[2],
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 1.8, 0], "linear_drag_coefficient": 2.4},
            "minecraft:particle_appearance_billboard": licks("0.035 + %s * 0.045" % R[3]),
            "minecraft:particle_appearance_tinting": lit}, tex),
        # whoever they hit (v.size: how big that is)
        "spicy_hit": particle("zt:spicy_hit", "particles_alpha", {
            "minecraft:emitter_rate_instant": {"num_particles": 16}, **once,
            "minecraft:emitter_shape_sphere": {"radius": "0.35 * v.size", "direction": "outwards"},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "0.3 + %s * 0.4" % R[1]},
            "minecraft:particle_initial_speed": "(1.4 + %s * 2.6) * v.size" % R[2],
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 3.0, 0], "linear_drag_coefficient": 3.6},
            "minecraft:particle_appearance_billboard": licks("(0.08 + %s * 0.1) * v.size" % R[3]),
            "minecraft:particle_appearance_tinting": lit}, tex),
        # it's over: a breath of steam
        "spicy_end": particle("zt:spicy_end", "particles_blend", {
            "minecraft:emitter_rate_instant": {"num_particles": 7}, **once,
            "minecraft:emitter_shape_sphere": {"radius": 0.15, "direction": "outwards"},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "0.7 + %s * 0.6" % R[1]},
            "minecraft:particle_initial_speed": "0.3 + %s * 0.6" % R[2],
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.7, 0], "linear_drag_coefficient": 1.6},
            "minecraft:particle_appearance_billboard": billboard("0.08 + %s * 0.08 + v.particle_age * 0.12" % R[3], 32),
            "minecraft:particle_appearance_tinting": fade([0.95, 0.97, 1.0, 0.55], [0.9, 0.94, 1.0, 0.0])}),
    }
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


SOUNDS = {
    "zt.pepper.eat": {"category": "player", "max_distance": 16.0, "sounds": [{"name": "sounds/random/fizz", "volume": 0.5, "pitch": 0.8}]},
    "zt.pepper.ablaze": {"category": "player", "max_distance": 20.0, "sounds": [{"name": "sounds/mob/ghast/fireball4", "volume": 0.45, "pitch": 1.25}]},
    "zt.pepper.hit": {"category": "player", "max_distance": 20.0, "sounds": [{"name": "sounds/fire/ignite", "volume": 0.7, "pitch": 1.2}]},
    "zt.pepper.cool": {"category": "player", "max_distance": 12.0, "sounds": [{"name": "sounds/random/fizz", "volume": 0.35, "pitch": 1.5}]},
}
NAMES = {
    "tile.%s.name" % PLANT: "Ghost Pepper Plant",
    "item.%s.name" % PEPPER: "Ghost Pepper",
}


def main():
    plant()
    grows()
    the_pepper()
    particles()
    register("pepper", ["zt_ghost_pepper"], ["zt_ghost_pepper_plant", "zt_ghost_pepper_fruit"], {PLANT: "roots"}, SOUNDS, {}, NAMES)
    print("ghost pepper written")


if __name__ == "__main__":
    main()
