"""Draws and writes soul lava and where it's found (soul_lava.js runs it, nether_gen.js puts it in the
world):

  zt:soul_lava          the block, as deep as it lies (its level: a whole block under more of it, its
                        surface a little lower, five steps of running, and falling); its faces are left out
                        where two of a kind meet, so that an ocean of it costs no more than its surface
  zt:soul_lava_bucket   a bucket of it
  zt:soul_lava_ocean    a biome that takes the place of a part of the Nether Wastes: where those have
                        their lava ocean, it has soul lava (/locate biome zt:soul_lava_ocean)
  zt:nether_heart_...   the marks the world's generator leaves where nether_gen.js is to build something: one for each kind
  zt:soul_magma         what magma is to lava, this is to it (soul_magma.js): on its shores, and in the ground of the Soul Sand Valley

    python3 tools/gen_soul_lava.py
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, particle  # noqa: E402
from gen_dread_art import swirl  # noqa: E402
from gen_fallout_data import register  # noqa: E402
from gen_glowite_data import PICK, block, entry, fade, full, loot, mat, shapeless, state  # noqa: E402
from gen_nuke_data import dump, event, item, load  # noqa: E402
from texlib import Canvas, Painter, lerp  # noqa: E402
from gen_tower_art import out  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)
FRAMES = 16
# its blue, from the crust that forms on it to its heart
CRUST, DEEP, BLUE, HOT, WHITE = (6, 44, 62), (10, 92, 120), (26, 176, 200), (120, 240, 246), (226, 255, 255)
# how high each level stands (pixels); 0 and 7 are whole blocks
HEIGHTS = {1: 14, 2: 12, 3: 10, 4: 7.5, 5: 5, 6: 2.5}


def ramp(t):
    stops = ((0.0, CRUST), (0.22, DEEP), (0.5, BLUE), (0.8, HOT), (1.0, WHITE))
    t = max(0.0, min(1.0, t))
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if t <= b:
            return tuple(int(v) for v in lerp(ca, cb, (t - a) / (b - a))[:3])
    return WHITE


def smooth(t, a, b):
    t = max(0.0, min(1.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def still():
    """Its surface, grained as lava's is: bright flecks adrift on it, and here and there a darker crust. It comes back to where it was."""
    c = Canvas(16, 16 * FRAMES, CLEAR)
    fine, finer, broad, tone = (swirl(16, 16, FRAMES, 16100 + n, waves=w) for n, w in ((1, 4), (9, 5), (15, 2), (19, 1)))
    for f in range(FRAMES):
        for y in range(16):
            for x in range(16):
                a, b, k = fine[f, y, x], finer[f, y, x], broad[f, y, x]
                t = 0.2 + tone[f, y, x] * 0.16 + k * 0.14 + smooth(a, 0.45, 0.85) * 0.34 + smooth(b, 0.62, 0.88) * 0.4
                if k < 0.3 and a < 0.5:
                    t *= 0.6
                c.px(x, f * 16 + y, ramp(t))
    return c


def running():
    """The same grain, drawn out by the way it falls, and moving down."""
    c = Canvas(16, 16 * FRAMES, CLEAR)
    fine, finer, broad = (swirl(16, 16, 1, 16120 + n, waves=w)[0] for n, w in ((1, 4), (7, 5), (3, 2)))
    drawn = [sum(np.roll(n, k, axis=0) for k in range(4)) / 4 for n in (fine, finer)]
    drawn = [(n - n.min()) / (n.max() - n.min()) for n in drawn]
    for f in range(FRAMES):
        for y in range(16):
            for x in range(16):
                v = (y - f) % 16
                t = 0.2 + broad[v, x] * 0.24 + smooth(drawn[0][v, x], 0.45, 0.9) * 0.36 + smooth(drawn[1][v, x], 0.6, 0.95) * 0.34
                if broad[v, x] < 0.25:
                    t *= 0.65
                c.px(x, f * 16 + y, ramp(t))
    return c


def magma_block():
    """Plates of crust, near black, with what's under them showing between: it swells and sinks, not everywhere at once."""
    rnd = np.random.default_rng(16141)
    # (each plate's middle; the tile meets itself on every side)
    mid = [(2.5, 2.0), (8.5, 1.0), (13.5, 4.0), (5.0, 6.5), (10.5, 7.5), (1.0, 10.0), (7.0, 12.0), (13.0, 12.5)]
    tone = [0.55, 0.2, 0.75, 0.35, 0.9, 0.3, 0.65, 0.1]
    lag = [0.0, 1.9, 3.4, 5.1, 0.9, 2.6, 4.4, 5.8]
    grain = rnd.random((16, 16))
    c = Canvas(16, 16 * FRAMES, CLEAR)
    for y in range(16):
        for x in range(16):
            far = []
            for n, (mx, my) in enumerate(mid):
                dx, dy = min(abs(x - mx), 16 - abs(x - mx)), min(abs(y - my), 16 - abs(y - my))
                far.append((math.hypot(dx, dy * 1.12), n))
            far.sort()
            (d1, own), (d2, next_) = far[0], far[1]
            gap = d2 - d1 + (grain[y, x] - 0.5) * 0.7
            mx, my = mid[own]
            up = (mx - x if abs(mx - x) < 8 else 0) + (my - y if abs(my - y) < 8 else 0)
            for f in range(FRAMES):
                swell = 0.5 + 0.5 * math.sin(2 * math.pi * f / FRAMES + (lag[own] + lag[next_]) / 2)
                heat = 1 - smooth(gap, 0.25, 1.9 + swell * 0.7)
                if heat > 0.12:
                    c.px(x, f * 16 + y, ramp(0.16 + heat * (0.5 + swell * 0.3)))
                else:
                    k = 0.28 + tone[own] * 0.3 + grain[y, x] * 0.32 + max(-0.2, min(0.24, up * 0.06))
                    c.px(x, f * 16 + y, tuple(int(v) for v in lerp((8, 22, 32), (34, 74, 88), k)[:3]))
    return c


BUCKET = (
    "................",
    "................",
    "....dddddddd....",
    "..ddLLLLLLLLdd..",
    ".dLbbhhwhhbbbLd.",
    ".dbbhhwwhbbccbd.",
    ".dLcbbhhbbccbLd.",
    ".dsLLccccccLLsd.",
    ".dmssLLLLLLssgd.",
    "..dmmsssssmggd..",
    "..dmmmsssmmggd..",
    "..dmmmsssmmggd..",
    "...dmmsssmggd...",
    "...dmmsssmggd...",
    "....ddmmmgdd....",
    "......dddd......",
)
INK = {"d": (44, 44, 48), "L": (228, 228, 232), "s": (206, 206, 212), "m": (160, 160, 168), "g": (108, 108, 116), "b": BLUE, "h": HOT, "w": WHITE, "c": DEEP}


def bucket():
    c = Canvas(16, 16, CLEAR)
    for y, row in enumerate(BUCKET):
        for x, k in enumerate(row):
            if k != ".":
                c.px(x, y, INK[k])
    return c


def heart():
    """Netherrack with something blue alight in it."""
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 16131)
    p.material(0, 0, 16, 16, (62, 22, 24), (104, 38, 38), (140, 60, 56), contrast=1.0, grain=0.2)
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - 7.5, y - 7.5)
            if d < 5.2:
                c.blend_px(x, y, ramp(1.05 - d / 5.4), max(0.0, 1 - d / 5.4))
    return c


def art():
    still().save(out("textures", "blocks", "zt_soul_lava.png"))
    running().save(out("textures", "blocks", "zt_soul_lava_flow.png"))
    heart().save(out("textures", "blocks", "zt_nether_heart.png"))
    magma_block().save(out("textures", "blocks", "zt_soul_magma.png"))
    bucket().save(out("textures", "items", "zt_soul_lava_bucket.png"))


# =============================================================================
# The block
# =============================================================================
SIDES = ("north", "south", "east", "west")


def shapes():
    """Each height it stands at: a box, whose sides come from the running texture, from its lower edge up."""
    out_ = []
    for level, h in HEIGHTS.items():
        uv = {f: {"uv": [0, 16 - h], "uv_size": [16, h], **({"material_instance": "side"} if level > 1 else {})} for f in SIDES}
        uv.update({"up": {"uv": [0, 0], "uv_size": [16, 16]}, "down": {"uv": [0, 0], "uv_size": [16, 16]}})
        out_.append({"description": {"identifier": "geometry.zt.soul_lava_%d" % level, "texture_width": 16, "texture_height": 16,
                                     "visible_bounds_width": 2, "visible_bounds_height": 2, "visible_bounds_offset": [0, 0.5, 0]},
                     "bones": [{"name": "lava", "pivot": [0, 0, 0], "cubes": [{"origin": [-8, 0, -8], "size": [16, h, 16], "uv": uv}]}]})
    dump(RP, "models/blocks/soul_lava.geo.json", {"format_version": "1.12.0", "minecraft:geometry": out_})
    # what can't be seen isn't drawn: a side against the same level of it, its foot and its top against any of it
    part = lambda f: {"bone": "lava", "cube": 0, "face": f}
    rules = [{"condition": "same_block_permutation", "cull_against_full_and_opaque": True, "direction": f, "geometry_part": part(f)} for f in SIDES]
    rules += [{"condition": "same_block", "cull_against_full_and_opaque": True, "direction": f, "geometry_part": part(f)} for f in ("up", "down")]
    dump(RP, "block_culling/soul_lava.json", {"format_version": "1.21.80", "minecraft:block_culling_rules": {
        "description": {"identifier": "zt:culling.soul_lava"}, "rules": rules}})


# The marks: where a pool's to be, a piece of a sea, a ship. (The first is what 1.16.0 left for all of them. It told them
# apart by how high they lay; but the game sets a structure down a block lower than it's told to, and a ship's was taken for a sea's.)
MARKS = ["zt:nether_heart", "zt:nether_heart_spring", "zt:nether_heart_sea", "zt:nether_heart_ship"]


def lava_block():
    glow = {"ambient_occlusion": 0, "face_dimming": False}
    tile, flow = "zt_soul_lava", "zt_soul_lava_flow"

    def skin(running_):
        m = {"*": {"texture": tile, "render_method": "opaque", **glow}}
        if running_:
            m["side"] = {"texture": flow, "render_method": "opaque", **glow}
        return m
    falling = {"*": {"texture": tile, "render_method": "opaque", **glow}, **{f: {"texture": flow, "render_method": "opaque", **glow} for f in SIDES}}
    perms = []
    for level, h in HEIGHTS.items():
        perms.append({"condition": "q.block_state('zt:level') == %d" % level, "components": {
            "minecraft:geometry": {"identifier": "geometry.zt.soul_lava_%d" % level, "culling": "zt:culling.soul_lava"},
            "minecraft:material_instances": skin(level > 1),
            "minecraft:selection_box": {"origin": [-8, 0, -8], "size": [16, h, 16]}}})
    perms.append({"condition": "q.block_state('zt:level') == 7", "components": {"minecraft:material_instances": falling}})
    block("zt:soul_lava", {
        "minecraft:geometry": {"identifier": "minecraft:geometry.full_block"},
        "minecraft:material_instances": skin(False),
        # a body falls through it, as far as the game knows; what it does to one is soul_lava.js's business
        "minecraft:collision_box": False,
        "minecraft:selection_box": True,
        "minecraft:light_emission": 15,
        "minecraft:light_dampening": 1,
        "minecraft:destructible_by_mining": False,
        "minecraft:destructible_by_explosion": False,
        "minecraft:replaceable": {},
        "minecraft:movable": {"movement_type": "popped"},
        "minecraft:map_color": "#1cb4cc",
        "minecraft:loot": loot("soul_lava", []),
        "zt:soul_lava": {},
    }, states={"zt:level": {"values": {"min": 0, "max": 7}}}, permutations=perms, category="none")
    for ident in MARKS:
        block(ident, {
            **full("zt_nether_heart"),
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 0.6},
            "minecraft:destructible_by_explosion": {"explosion_resistance": 0.4},
            "minecraft:map_color": "#702c2c",
            "minecraft:loot": loot("nether_heart", [{"rolls": 1, "entries": [{"type": "item", "name": "minecraft:netherrack", "weight": 1}]}]),
        }, category="none")


def soul_magma():
    block("zt:soul_magma", {
        **full("zt_soul_magma"),
        "minecraft:light_emission": 6,
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 0.75},
        "minecraft:destructible_by_explosion": {"explosion_resistance": 0.5},
        "minecraft:map_color": "#1d6474",
        "minecraft:tags": [PICK],
        "minecraft:loot": loot("soul_magma", [{"rolls": 1, "conditions": [{"condition": "match_tool", "minecraft:match_tool_filter_any": ["minecraft:is_pickaxe"]}],
                                               "entries": [entry("zt:soul_magma")]}]),
        "zt:soul_magma": {},
    })
    for soil in ("soul_soil", "soul_sand"):
        dump(BP, "recipes/soul_magma_from_%s.json" % soil, shapeless(
            "zt:soul_magma_from_" + soil, [{"item": "minecraft:magma"}, {"item": "minecraft:" + soil}], "zt:soul_magma", unlock="minecraft:magma"))


def fireproof(ident, components, stack=64, category="items"):
    """Writes an item that lava doesn't burn (which takes item format 1.26.30)."""
    d = item(ident, {"minecraft:icon": ident.replace(":", "_"), "minecraft:display_name": {"value": "item.%s.name" % ident}, "minecraft:max_stack_size": stack,
                     "minecraft:fire_resistant": {"value": True}, **components}, category)
    d["format_version"] = "1.26.30"
    dump(BP, "items/%s.json" % ident.split(":")[1], d)


def bucket_item():
    # (hotter than lava, and burns twice as long in a furnace)
    fireproof("zt:soul_lava_bucket", {"minecraft:block_placer": {"block": "zt:soul_lava"}, "minecraft:fuel": {"duration": 2000.0}}, 1)


# =============================================================================
# Where it is
# =============================================================================
MAY_REPLACE = ["minecraft:" + n for n in ("netherrack", "lava", "flowing_lava", "soul_sand", "soul_soil", "basalt", "blackstone", "magma", "gravel", "air",
                                          "nether_gold_ore", "quartz_ore", "ancient_debris")] + ["zt:soul_lava", "zt:soul_magma"]


def tagged(value):
    return {"test": "has_biome_tag", "operator": "==", "value": value}


def world():
    for name, where, mark, y, one_in in (("nether_spring", "nether", "zt:nether_heart_spring", 6, 5),
                                         ("nether_soul_sea", "zt_soul_sea", "zt:nether_heart_sea", 7, 1)):
        dump(BP, "features/%s_feature.json" % name, {"format_version": "1.13.0", "minecraft:single_block_feature": {
            "description": {"identifier": "zt:%s_feature" % name},
            "places_block": mark,
            "enforce_placement_rules": False,
            "enforce_survivability_rules": False,
            "may_replace": MAY_REPLACE,
        }})
        dist = {"iterations": 1, "x": 8, "y": y, "z": 8}
        if one_in > 1:
            dist["scatter_chance"] = {"numerator": 1, "denominator": one_in}
        dump(BP, "feature_rules/%s.json" % name, {"format_version": "1.13.0", "minecraft:feature_rules": {
            "description": {"identifier": "zt:" + name, "places_feature": "zt:%s_feature" % name},
            "conditions": {"placement_pass": "underground_pass", "minecraft:biome_filter": [tagged(where)]},
            "distribution": dist,
        }})
    # soul magma lies in the ground about the height of the lava seas, as magma does: less of it in the valleys, and by soul lava's oceans as much
    dump(BP, "features/nether_soul_magma_feature.json", {"format_version": "1.13.0", "minecraft:ore_feature": {
        "description": {"identifier": "zt:nether_soul_magma_feature"},
        "count": 28,
        "replace_rules": [{"places_block": "zt:soul_magma", "may_replace": ["minecraft:netherrack", "minecraft:soul_sand", "minecraft:soul_soil", "minecraft:magma"]}]}})
    for name, where, times, one_in in (("nether_valley_soul_magma", "soulsand_valley", 2, 1), ("nether_sea_soul_magma", "zt_soul_sea", 4, 1)):
        dump(BP, "feature_rules/%s.json" % name, {"format_version": "1.13.0", "minecraft:feature_rules": {
            "description": {"identifier": "zt:" + name, "places_feature": "zt:nether_soul_magma_feature"},
            "conditions": {"placement_pass": "underground_pass", "minecraft:biome_filter": [tagged(where)]},
            "distribution": {"iterations": times, "x": {"distribution": "uniform", "extent": [0, 15]},
                             "y": {"distribution": "uniform", "extent": [27, 36]}, "z": {"distribution": "uniform", "extent": [0, 15]}},
        }})
    dump(BP, "biomes/soul_lava_ocean.json", {"format_version": "1.26.0", "minecraft:biome": {
        "description": {"identifier": "zt:soul_lava_ocean"},
        "components": {
            "minecraft:climate": {"downfall": 0.0, "snow_accumulation": [0.0, 0.125], "temperature": 2.0},
            "minecraft:surface_builder": {"builder": {
                "type": "minecraft:overworld", "sea_floor_depth": 7,
                "sea_floor_material": "minecraft:soul_soil", "foundation_material": "minecraft:netherrack", "mid_material": "minecraft:netherrack",
                "top_material": "minecraft:soul_soil",
                # (nether_gen.js makes this soul lava as soon as anyone comes near: nobody says whether the game takes a pack's block here)
                "sea_material": "minecraft:lava"}},
            "minecraft:replace_biomes": {"replacements": [
                # rare, and wide when it comes
                {"dimension": "minecraft:nether", "targets": ["hell"], "amount": 0.12, "noise_frequency_scale": 15.0}]},
            "minecraft:tags": {"tags": ["nether", "nether_wastes", "spawn_endermen", "spawn_ghast", "spawn_magma_cubes", "spawns_nether_mobs",
                                        "spawns_warm_variant_farm_animals", "zt_soul_sea"]},
        }}})
    dump(RP, "biomes/soul_lava_ocean.client_biome.json", {"format_version": "1.21.120", "minecraft:client_biome": {
        "description": {"identifier": "zt:soul_lava_ocean"},
        "components": {
            "minecraft:fog_appearance": {"fog_identifier": "zt:soul_lava_ocean"},
            "minecraft:ambient_sounds": {
                "addition": {"asset": "ambient.soulsand_valley.additions", "chance": 0.0111},
                "loop": "ambient.soulsand_valley.loop", "mood": "ambient.soulsand_valley.mood"},
            "minecraft:precipitation": {"ash": 0.05},
            "minecraft:biome_music": {"music_definition": "soulsand_valley"},
        }}})

    def fog(name, start, end, color):
        dump(RP, "fogs/%s.json" % name, {"format_version": "1.16.100", "minecraft:fog_settings": {
            "description": {"identifier": "zt:" + name},
            "distance": {k: {"fog_start": start, "fog_end": end, "fog_color": color, "render_distance_type": "fixed"} for k in ("air", "weather")}}})
    fog("soul_lava_ocean", 8.0, 80.0, "#0b2f3a")
    fog("soul_lava", 0.0, 2.4, "#17b7cc")              # with your eyes in it


# =============================================================================
# Particles, sounds and names
# =============================================================================
def particles():
    age = "v.particle_age / v.particle_lifetime"
    P = {}
    # a bubble of it bursts: a few drops leap up and fall back
    P["soul_lava_pop"] = particle("zt:soul_lava_pop", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 4},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 0.25, "direction": ["v.particle_random_1 - 0.5", 1.4, "v.particle_random_2 - 0.5"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.6 + v.particle_random_3 * 0.5"},
        "minecraft:particle_initial_speed": "2.2 + v.particle_random_4 * 2.2",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -9.0, 0]},
        "minecraft:particle_appearance_billboard": billboard("(0.09 + v.particle_random_3 * 0.08) * (1 - %s * 0.6)" % age),
        "minecraft:particle_appearance_tinting": fade([0.75, 1.0, 1.0, 1.0], [0.05, 0.6, 0.8, 0.2]),
    })
    # somebody falls in
    P["soul_lava_burst"] = particle("zt:soul_lava_burst", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 26},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": 0.5, "plane_normal": "y", "direction": ["v.particle_random_1 * 2 - 1", 1.8, "v.particle_random_2 * 2 - 1"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.6 + v.particle_random_3 * 0.7"},
        "minecraft:particle_initial_speed": "2.8 + v.particle_random_4 * 3",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -9.5, 0]},
        "minecraft:particle_appearance_billboard": billboard("(0.12 + v.particle_random_3 * 0.12) * (1 - %s * 0.6)" % age),
        "minecraft:particle_appearance_tinting": fade([0.8, 1.0, 1.0, 1.0], [0.05, 0.55, 0.8, 0.2]),
    })
    # something burns up in it
    P["soul_ember"] = particle("zt:soul_ember", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 9},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_sphere": {"radius": 0.35, "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.5 + v.particle_random_1 * 0.8"},
        "minecraft:particle_initial_speed": "0.8 + v.particle_random_2 * 1.4",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 1.2, 0], "linear_drag_coefficient": 1.4},
        "minecraft:particle_appearance_billboard": billboard("(0.06 + v.particle_random_3 * 0.06) * (1 - %s)" % age),
        "minecraft:particle_appearance_tinting": fade([0.7, 1.0, 1.0, 1.0], [0.1, 0.6, 0.9, 0.0]),
    })
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


SOUNDS = {
    "zt.soul_lava.pop": event([{"name": "sounds/liquid/lavapop", "volume": 0.5, "pitch": 1.2}], "block", 3.0, 16.0),
    "zt.soul_lava.idle": event([{"name": "sounds/liquid/lava", "volume": 0.45, "pitch": 0.75}], "block", 4.0, 18.0),
    "zt.soul_lava.splash": event([{"name": "sounds/liquid/splash", "volume": 0.9, "pitch": 0.55},
                                  {"name": "sounds/liquid/splash2", "volume": 0.9, "pitch": 0.5}], "block", 6.0, 24.0),
}
NAMES = {
    "tile.zt:soul_lava.name": "Soul Lava",
    "tile.zt:soul_magma.name": "Soul Magma Block",
    **{"tile.%s.name" % m: "Heart of the Nether" for m in MARKS},
    "item.zt:soul_lava_bucket.name": "Soul Lava Bucket",
    "biome.zt:soul_lava_ocean.name": "Soul Lava Ocean",
}


def flipbooks():
    path = "textures/flipbook_textures.json"
    ours = ("zt_soul_lava", "zt_soul_lava_flow", "zt_soul_magma")
    flips = [f for f in load(RP, path) if f["atlas_tile"] not in ours]
    for tile, ticks in zip(ours, (3, 2, 5)):
        flips.append({"flipbook_texture": "textures/blocks/" + tile, "atlas_tile": tile, "ticks_per_frame": ticks, "frames": list(range(FRAMES))})
    dump(RP, path, flips)


def main():
    art()
    shapes()
    lava_block()
    soul_magma()
    bucket_item()
    world()
    particles()
    register("soul_lava", ["zt_soul_lava_bucket"], ["zt_soul_lava", "zt_soul_lava_flow", "zt_nether_heart", "zt_soul_magma"],
             {"zt:soul_magma": "stone", **{m: "netherrack" for m in MARKS}}, SOUNDS, {}, NAMES)
    flipbooks()
    print("soul lava drawn and written")


if __name__ == "__main__":
    main()
