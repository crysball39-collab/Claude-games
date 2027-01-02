"""Draws and writes the Nether Reinforced Enchantment Table and what goes with it (enchant_table.js runs
them, enchants.js says what each enchant is, enchant_powers.js does what they do):

  zt:nether_enchanting_table       the table: obsidian held in netherite, a crimson cloth, a rune circle that glows
  zt:nether_book                   the open book that hangs over it (a mob nothing can touch)
  zt:enchanted_book_<enchant>_<n>  the books, one for each level of each enchant
  particles and sounds             soul fire, lightning and its sparks, lava setting, runes

    python3 tools/gen_enchants.py           write everything
    python3 tools/gen_enchants.py --look D  and draw how it looks into the folder D
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, particle  # noqa: E402
from gen_dread_art import swirl  # noqa: E402
from gen_dread_data import flames  # noqa: E402
from gen_fallout_data import register, several  # noqa: E402
from gen_glowite_data import PICK, block, box, cube, entry, fade, geo, loot, mat, shaped  # noqa: E402
from gen_nuke_data import ENTITY_FORMAT, UNHURT, bool_prop, dump, event, item  # noqa: E402
from gen_tower_art import out  # noqa: E402
from geobuild import Geo, geometry_file  # noqa: E402
from texlib import Canvas, Painter, lerp  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)
ROMAN = ("", "I", "II", "III", "IV")
# each enchant's name and its highest level, as in enchants.js (tools/sim/enchants.mjs sees that they agree)
ENCHANTS = {
    "soul_aspect": ("Soul Aspect", 2), "electrical": ("Electrical", 2), "elite_protection": ("Elite Protection", 4),
    "elite_fire_protection": ("Elite Fire Protection", 4), "elite_blast_protection": ("Elite Blast Protection", 4),
    "elite_projectile_protection": ("Elite Projectile Protection", 4), "lava_walker": ("Lava Walker", 2), "agile": ("Agile", 3),
    # the Slingshot's own (slingshot.js)
    "force": ("Force", 3), "ricochet": ("Ricochet", 4), "shatter": ("Shatter", 1)}

# what the table's made of
OBSIDIAN = ((8, 6, 14), (20, 14, 32), (46, 34, 66))
STEEL = ((44, 38, 40), (74, 66, 68), (112, 102, 102))
CLOTH = ((70, 8, 20), (118, 18, 30), (164, 38, 40))
GOLD, OLD_GOLD = (242, 186, 74), (168, 108, 34)
SOUL, SOUL_HOT, SOUL_DIM = (56, 214, 226), (206, 255, 255), (18, 110, 132)
EMBER, EMBER_HOT = (255, 122, 26), (255, 222, 130)


# =============================================================================
# The table
# =============================================================================
def steel_plate(c, p, x, y, w, h):
    """A netherite plate, its edge catching the light at the top and on the left."""
    p.material(x, y, w, h, *STEEL, contrast=0.9, grain=0.25)
    for i in range(w):
        c.blend_px(x + i, y, (150, 138, 136), 0.55)
        c.blend_px(x + i, y + h - 1, (24, 20, 22), 0.6)
    for j in range(h):
        c.blend_px(x, y + j, (138, 126, 124), 0.35)
        c.blend_px(x + w - 1, y + j, (28, 24, 26), 0.45)


def table_side():
    """One side of it, as high as a block: the caps on its corners, the top with the cloth over its edge, the
    body with three runes, and the foot (the block's twelve pixels high, and the caps stand on that)."""
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 17011)
    p.material(0, 0, 16, 16, *OBSIDIAN, contrast=1.3, grain=0.3)
    # the caps
    for x in (0, 13):
        steel_plate(c, p, x, 1, 3, 3)
        c.px(x + 1, 2, EMBER)
    # the top's edge
    steel_plate(c, p, 0, 4, 16, 3)
    # the cloth hangs over it, to a point
    for y, half in ((4, 5), (5, 5), (6, 4), (7, 3), (8, 2), (9, 1)):
        for x in range(8 - half, 8 + half):
            c.px(x, y, lerp(CLOTH[1], CLOTH[2] if (x + y) % 3 else CLOTH[0], 0.45))
        for x in (8 - half, 7 + half):
            c.px(x, y, GOLD if y % 2 else OLD_GOLD)
    c.px(7, 9, GOLD)
    c.px(8, 9, GOLD)
    c.px(7, 5, SOUL)
    c.px(8, 5, SOUL)
    c.px(7, 6, SOUL_DIM)
    c.px(8, 6, SOUL_DIM)
    # the corners' posts, and the foot
    steel_plate(c, p, 0, 7, 3, 6)
    steel_plate(c, p, 13, 7, 3, 6)
    steel_plate(c, p, 0, 13, 16, 3)
    for x in (1, 14):
        c.px(x, 9, (28, 22, 24))
        c.px(x, 14, (150, 138, 136))
    # runes in the stone, and what it weeps
    for x, y, hot in ((4, 8, 1), (4, 9, 0), (5, 10, 1), (4, 11, 0), (11, 8, 1), (10, 9, 0), (11, 10, 1), (11, 11, 0), (7, 11, 1), (8, 11, 0), (7, 12, 0)):
        c.px(x, y, SOUL if hot else SOUL_DIM)
    for x in (4, 7, 8, 11):
        c.px(x, 14, OLD_GOLD)
    return c


def table_top():
    """The cloth between the corners' caps, trimmed with gold, and the rune circle sewn into it."""
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 17021)
    p.material(0, 0, 16, 16, *CLOTH, contrast=0.8, grain=0.25)
    for i in range(16):
        for x, y in ((i, 0), (i, 15), (0, i), (15, i)):
            c.px(x, y, lerp(STEEL[1], STEEL[2], 0.4 if (x + y) % 2 else 0.9))
    for i in range(3, 13):
        for x, y in ((i, 1), (i, 14), (1, i), (14, i)):
            c.px(x, y, GOLD if i % 3 else OLD_GOLD)
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - 7.5, y - 7.5)
            if d < 5.6:
                c.px(x, y, lerp((26, 6, 20), (54, 8, 26), (d / 5.6) ** 2))
            if abs(d - 5.1) < 0.52:
                a = math.degrees(math.atan2(y - 7.5, x - 7.5)) % 45
                c.px(x, y, SOUL_HOT if a < 12 else SOUL)
    # the sign in its middle
    for y, row in enumerate(("..##..", ".#..#.", "#.++.#", "#.++.#", ".#..#.", "..##..")):
        for x, ch in enumerate(row):
            if ch != ".":
                c.px(5 + x, 5 + y, SOUL_HOT if ch == "+" else SOUL_DIM)
    # the caps, an ember in each
    for x in (0, 13):
        for y in (0, 13):
            steel_plate(c, p, x, y, 3, 3)
            c.px(x + 1, y + 1, EMBER_HOT)
    return c


def table_bottom():
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 17031)
    p.material(0, 0, 16, 16, *OBSIDIAN, contrast=1.3, grain=0.3)
    for x in (0, 13):
        for y in (0, 13):
            steel_plate(c, p, x, y, 3, 3)
    return c


TABLE = [cube((-8, 0, -8), (16, 3, 16)), cube((-7, 3, -7), (14, 6, 14)), cube((-8, 9, -8), (16, 3, 16))] + [
    c for x in (-8, 5) for z in (-8, 5) for c in (cube((x, 3, z), (3, 6, 3), ("north", "south", "east", "west")), cube((x, 12, z), (3, 1.5, 3)))]
# (which texture each face takes is said face by face: a model of its own needn't go by the names of the sides)
for c in TABLE:
    for face, name in (("up", "top"), ("down", "bottom")):
        if face in c["uv"]:
            c["uv"][face]["material_instance"] = name


def table():
    for name, c in (("side", table_side()), ("top", table_top()), ("bottom", table_bottom())):
        c.save(out("textures", "blocks", "zt_nether_table_%s.png" % name))
    dump(RP, "models/blocks/nether_enchanting_table.geo.json", {"format_version": "1.21.0", "minecraft:geometry": [geo("geometry.zt.nether_enchanting_table", [("table", TABLE)])]})
    solid = box((-8, 0, -8), (16, 12, 16))
    block("zt:nether_enchanting_table", {
        "minecraft:geometry": "geometry.zt.nether_enchanting_table",
        "minecraft:material_instances": {"*": mat("zt_nether_table_side"), "top": mat("zt_nether_table_top"), "bottom": mat("zt_nether_table_bottom")},
        "minecraft:collision_box": solid,
        "minecraft:selection_box": solid,
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 5},
        "minecraft:destructible_by_explosion": {"explosion_resistance": 1200},
        "minecraft:light_emission": 9,
        "minecraft:light_dampening": 0,
        "minecraft:map_color": "#6e1220",
        "minecraft:tags": [PICK],
        "minecraft:loot": loot("nether_enchanting_table", [{"rolls": 1, "entries": [entry("zt:nether_enchanting_table")]}]),
        # (enchant_table.js: a tap opens it, and it looks after its book)
        "minecraft:tick": {"interval_range": [10, 10], "looping": True},
        "zt:nether_table": {},
    }, category="items")
    dump(BP, "recipes/nether_enchanting_table.json", shaped("zt:nether_enchanting_table", ["NBN", "CTC", "CCC"], {
        "N": {"item": "minecraft:netherite_ingot"}, "B": {"item": "minecraft:blaze_rod"}, "C": {"item": "minecraft:crying_obsidian"},
        "T": {"item": "minecraft:enchanting_table"}}, "zt:nether_enchanting_table", 1, "minecraft:netherite_ingot"))


# =============================================================================
# The book over it
# =============================================================================
S = 2                                   # texture pixels to a unit
LEAVES = (("leaf1", 1.0), ("leaf2", 4.6), ("leaf3", 5.0))
READ, ROUND = 14.0, 8.0                 # how far up each half stands when it's open (degrees); how long before the same leaves turn again (seconds)


def book_geometry():
    """Open, its spine along the middle, its pages up; whoever reads it stands in front of it. Closed, it stands on its spine."""
    g = Geo("geometry.zt.nether_book", 64, None, 2, 2, (0, 0.5, 0))
    g.part("cover", 7, 1, 10)
    g.part("pages", 6, 1, 9)
    g.part("pages2", 6, 1, 9)
    g.part("leaf", 6, 0, 9)
    g.part("spine", 2, 1, 10)
    mid = (0, 4, 0)
    g.bone("book", None, mid)
    g.bone("lean", "book", mid)
    g.bone("spine", "lean", mid, cubes=[g.cube("spine", (-1, 3, -5))])
    # each half turns on its edge of the spine
    g.bone("near", "lean", (-0.6, 3.8, 0), cubes=[g.cube("cover", (-7.6, 3, -5)), g.cube("pages", (-6.7, 4, -4.5))])
    g.bone("far", "lean", (0.6, 3.8, 0), cubes=[g.cube("cover", (0.6, 3, -5), mirror=True), g.cube("pages2", (0.7, 4, -4.5))])
    for name, _ in LEAVES:
        g.bone(name, "lean", (0, 4.6, 0), cubes=[g.cube("leaf", (0.3, 4.6, -4.5))])
    return g


def book_texture(g):
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 17041)
    lit = lambda col, a=8: (*col, a)  # noqa: E731  (low alpha: it glows)
    # black leather, netherite on its corners, a circle that glows on each side
    for part in ("cover", "spine"):
        for name, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, (28, 12, 18), (52, 18, 26), (86, 32, 38), contrast=0.9, grain=0.2)
            p.shade_edges(x, y, w, h, 0.3, 1)
    f = g.faces("cover", S)
    for face in ("top", "bottom"):
        x, y, w, h = (int(v) for v in f[face])
        for cx in (x, x + w - 3):
            for cy in (y, y + h - 3):
                steel_plate(c, p, cx, cy, 3, 3)
        for i in range(h):
            for k in range(w):
                d = math.hypot(k + 0.5 - w / 2, i + 0.5 - h / 2)
                if abs(d - 4.4) < 0.55:
                    c.px(x + k, y + i, lit(SOUL))
                elif d < 1.5:
                    c.px(x + k, y + i, lit(SOUL_HOT))
    x, y, w, h = (int(v) for v in g.faces("spine", S)["bottom"])
    for i in (3, 4, h - 5, h - 4):
        for k in range(w):
            c.px(x + k, y + i, GOLD if i in (3, h - 4) else OLD_GOLD)
    # the pages: old paper, written over in runes
    for part in ("pages", "pages2", "leaf"):
        for name, (x, y, w, h) in g.faces(part, S).items():
            if w <= 0 or h <= 0:
                continue
            p.material(x, y, w, h, (168, 142, 112), (206, 182, 146), (232, 214, 180), contrast=0.6, grain=0.15)
            if name in ("top", "bottom"):
                write(c, int(x), int(y), int(w), int(h), 17050 + len(part) + (part == "pages2") + (name == "top") * 40, lit, part == "pages2")
            else:
                for i in range(int(h)):
                    for k in range(int(w)):
                        if i % 2:
                            c.blend_px(x + k, y + i, (128, 104, 80), 0.5)
    return c


def write(c, x, y, w, h, seed, lit, circle):
    """Lines of small words across a page, now and then one that glows; on one page a circle's drawn above them."""
    import numpy as np
    rng = np.random.default_rng(seed)
    first = 2
    if circle:
        first = 10
        for i in range(9):
            for k in range(w):
                d = math.hypot(k + 0.5 - w / 2, i + 0.5 - 5)
                if abs(d - 3.1) < 0.55 or d < 0.8:
                    c.px(x + k, y + i, lit(SOUL if d > 1 else SOUL_HOT))
    for i in range(first, h - 1, 2):
        k = 1 + int(rng.integers(0, 2))
        while k < w - 1:
            word = int(rng.integers(1, 5))
            ink = lit(SOUL) if rng.random() < 0.13 else (66, 36, 38) if rng.random() < 0.7 else (112, 76, 66)
            for _ in range(min(word, w - 1 - k)):
                c.px(x + k, y + i, ink)
                k += 1
            k += 1


def book_animation():
    """It hangs there and breathes; its halves open, and close once nobody's near; its leaves turn by themselves."""
    opened = lambda rest, up: "%s + (%s) * v.open" % (rest, up)  # noqa: E731
    bones = {
        "book": {"rotation": [0, "v.spin", 0], "position": [0, "math.sin(q.life_time * 95.0) * 0.55 + 0.6 * v.open", 0]},
        "lean": {"rotation": ["34.0 * v.open + math.sin(q.life_time * 70.0 + 40.0) * 2.0", 0, 0]},
        # (closed they stand up; open they lie back, all but a little)
        "near": {"rotation": [0, 0, opened("90.0", "%.1f + math.sin(q.life_time * 95.0) * 1.5" % (READ - 90))]},
        "far": {"rotation": [0, 0, opened("-90.0", "%.1f - math.sin(q.life_time * 95.0) * 1.5" % (90 - READ))]}}
    swing = 92.5 - READ                 # (at rest a leaf's within the pages, out of sight)
    for name, at in LEAVES:
        turn = {t: [0, 0, opened("-90.0", "%.1f" % v)] for t, v in (
            ("0.0", swing), ("%.2f" % at, swing), ("%.2f" % (at + 0.3), 30.0), ("%.2f" % (at + 0.7), -swing), ("%.2f" % (at + 0.72), swing), ("%.1f" % ROUND, swing))}
        bones[name] = {"rotation": turn}
    return {"loop": True, "animation_length": ROUND, "bones": bones}


def book():
    g = book_geometry()
    book_texture(g).save(out("textures", "entity", "zt_nether_book.png"))
    dump(RP, "models/entity/nether_book.geo.json", geometry_file(g))
    dump(RP, "animations/nether_book.animation.json", {"format_version": "1.10.0", "animations": {"animation.zt.nether_book.hang": book_animation()}})
    dump(BP, "entities/nether_book.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        # zt:shut: nobody's near (if a game doesn't know it, the book just stays open)
        "description": {"identifier": "zt:nether_book", "is_spawnable": False, "is_summonable": True, "properties": {"zt:shut": bool_prop()}},
        "components": {
            "minecraft:type_family": {"family": ["zt_nether_book", "inanimate"]},
            # (next to nothing, so that a tap goes past it to the table)
            "minecraft:collision_box": {"width": 0.01, "height": 0.01},
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:damage_sensor": UNHURT,
            "minecraft:fire_immune": {},
            "minecraft:persistent": {},
        }}})
    dump(RP, "entity/nether_book.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:nether_book", "materials": {"default": "entity_emissive_alpha"}, "textures": {"default": "textures/entity/zt_nether_book"},
        "geometry": {"default": "geometry.zt.nether_book"},
        "scripts": {
            "scale": "0.9",
            "initialize": ["v.open = 1.0;", "v.want = 1.0;", "v.spin = 0.0;"],
            # v.open: how far it is; v.spin: closed, it turns; open, it's come round to face whoever's there
            "pre_animation": [
                "v.want = q.property('zt:shut') ? 0.0 : 1.0;",
                "v.open = math.lerp(v.open, v.want, math.min(1.0, q.delta_time * 5.0));",
                "v.spin = v.want > 0.5 ? v.spin * (1.0 - math.min(1.0, q.delta_time * 6.0)) : math.min_angle(v.spin + q.delta_time * 28.0);"],
            "animate": ["hang"]},
        "animations": {"hang": "animation.zt.nether_book.hang"}, "render_controllers": ["controller.render.zt.nether_book"]}}})
    dump(RP, "render_controllers/nether_book.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {
        "controller.render.zt.nether_book": {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]}}})


# =============================================================================
# The enchanted books
# =============================================================================
# what's on each one's cover, seven pixels by seven: # its color, + lighter, - darker, w white, and others of its own
SIGNS = {
    "soul_aspect": ("...+...", "..+#...", ".-##+..", ".##+#-.", "-#+w+#.", "-#www#.", ".-#w#-."),
    "electrical": ("....+#.", "...+#..", "..+#...", ".+w+++.", "...w#..", "..w#...", "..#...."),
    "elite_protection": ("##+++##", "#+++#-#", "#++##-#", "#++##-#", ".#+#-#.", "..###..", "...#..."),
    "elite_fire_protection": ("##+++##", "#..f.-#", "#.ff.-#", "#.fhf-#", ".#fh#..", "..###..", "...#..."),
    "elite_blast_protection": ("##+++##", "#f.h.f#", "#.fhf.#", "#hhwhh#", ".#fhf#.", "..#h#..", "...#..."),
    "elite_projectile_protection": ("##+++##", "#..a..#", "#..a..#", "#a.a.a#", ".#aaa#.", "..#a#..", "...#..."),
    "lava_walker": (".+##...", ".+##...", ".+##...", ".+###+.", ".#####-", "lhlllhl", "llhlll."),
    "agile": (".w.##+.", "ww.##+.", "www##+.", ".ww##+.", "..w###+", "...####", "...----"),
    "force": ("...+...", "..+#+..", ".+#-#+.", "+#-+-#+", "..+#+..", ".+#-#+.", "+#-.-#+"),
    "ricochet": (".....ww", ".....ww", "#...#..", ".#.#...", "..+....", "-------", "-.-.-.-"),
    "shatter": ("#..+..#", ".#...#.", "...w...", "+.www.+", "...w...", ".#...#.", "#..+..#"),
}
# each one's leather, and its sign: its color, lighter, darker
LOOKS = {
    "soul_aspect": ((16, 58, 72), (58, 206, 224), (164, 250, 252), (20, 122, 148)),
    "electrical": ((38, 32, 88), (250, 206, 52), (255, 242, 148), (204, 132, 24)),
    "elite_protection": ((92, 18, 30), (238, 180, 70), (255, 232, 152), (164, 104, 34)),
    "elite_fire_protection": ((92, 18, 30), (238, 180, 70), (255, 232, 152), (112, 34, 30)),
    "elite_blast_protection": ((92, 18, 30), (238, 180, 70), (255, 232, 152), (112, 34, 30)),
    "elite_projectile_protection": ((92, 18, 30), (238, 180, 70), (255, 232, 152), (112, 34, 30)),
    "lava_walker": ((52, 30, 30), (150, 118, 160), (200, 170, 208), (92, 66, 104)),
    "agile": ((22, 74, 40), (120, 214, 88), (206, 250, 150), (54, 136, 52)),
    "force": ((74, 46, 24), (240, 88, 54), (255, 190, 140), (150, 40, 24)),
    "ricochet": ((74, 46, 24), (98, 204, 240), (214, 248, 255), (176, 132, 78)),
    "shatter": ((74, 46, 24), (200, 126, 252), (238, 206, 255), (120, 64, 172)),
}
OTHERS = {"w": (240, 255, 255), "f": (255, 128, 30), "h": (255, 236, 140), "a": (236, 236, 240), "l": (255, 106, 20)}


def book_icon(name):
    """A stout book, its sign on its cover, netherite on its corners."""
    leather, main, light, dark = LOOKS[name]
    c = Canvas(16, 16, CLEAR)
    edge = tuple(int(v * 0.32) for v in leather)
    # the back cover and the pages, below and to the right
    c.rect(2, 13, 13, 2, edge)
    c.rect(14, 2, 1, 13, edge)
    c.rect(3, 13, 11, 1, (226, 212, 182))
    c.rect(13, 3, 1, 11, (206, 188, 154))
    for i in range(4, 13, 2):
        c.px(i, 13, (188, 168, 134))
        c.px(13, i, (174, 152, 120))
    # the front one, its spine on the left
    c.rect(1, 0, 13, 13, edge)
    for y in range(1, 12):
        for x in range(2, 13):
            t = 0.5 + (0.22 if y == 1 else 0) + (0.12 if (x * 5 + y * 3) % 7 == 0 else 0) - (0.2 if y == 11 or x == 12 else 0)
            c.px(x, y, lerp((0, 0, 0), leather, 1.0) if abs(t - 0.5) < 0.01 else tuple(min(255, int(v * (0.5 + t))) for v in leather))
    for y in range(1, 12):
        c.px(2, y, tuple(int(v * 0.62) for v in leather))
        c.px(3, y, tuple(min(255, int(v * 1.35)) for v in leather))
    c.px(1, 0, CLEAR)
    c.px(13, 0, edge)
    for x, y in ((12, 1), (11, 1), (12, 2), (12, 11), (11, 11), (12, 10)):
        c.px(x, y, (146, 134, 134) if (x, y) in ((12, 1), (12, 11)) else (92, 82, 84))
    for y, row in enumerate(SIGNS[name]):
        for x, ch in enumerate(row):
            if ch != ".":
                c.px(4 + x, 3 + y, {"#": main, "+": light, "-": dark}.get(ch) or OTHERS[ch])
    return c


def books():
    for name in ENCHANTS:
        book_icon(name).save(out("textures", "items", "zt_book_%s.png" % name))
    # (so that a tap reaches the script on a phone too)
    tap = {"minecraft:use_modifiers": {"use_duration": 0.3, "movement_modifier": 1.0}, "minecraft:hand_equipped": False}
    for name, (_, top) in ENCHANTS.items():
        for n in range(1, top + 1):
            ident = "zt:enchanted_book_%s_%d" % (name, n)
            dump(BP, "items/enchanted_book_%s_%d.json" % (name, n), item(ident, {
                "minecraft:icon": "zt_book_" + name, "minecraft:display_name": {"value": "item.%s.name" % ident}, "minecraft:max_stack_size": 1,
                "minecraft:glint": True, "minecraft:rarity": "rare" if n < top else "epic", **tap}, "items", "minecraft:itemGroup.name.enchantedBook"))


# =============================================================================
# Effects
# =============================================================================
def soul_flame(width=16, height=16, frames=16, seed=17101):
    """A blue flame, in a strip of frames that loops: as soul fire burns, its heart pale and its tips dark."""
    c = Canvas(width, height * frames, CLEAR)
    n, m = swirl(width, height, frames, seed), swirl(width, height, frames, seed + 7)
    for f in range(frames):
        shift = int(round(f * height / frames)) * 2
        for y in range(height):
            for x in range(width):
                u = abs(x + 0.5 - width / 2) / (width / 2)
                up = 1 - (y + 0.5) / height
                v = n[f, (y + shift) % height, x] * 0.65 + m[f, (y + shift) % height, (x + 3) % width] * 0.35
                heat = 1.22 - up * 1.12 - u ** 2.2 * (0.55 + up * 0.9) + (v - 0.5) * 1.35
                if heat >= 0.24:
                    c.px(x, f * height + y, (226, 255, 255) if heat > 1.06 else (120, 240, 246) if heat > 0.8 else (30, 172, 206) if heat > 0.48 else (12, 84, 126))
    return c


BOLTS, LONG, HIGH = 4, 64, 16


def bolts():
    """Lightning, four of them one below the other: each a jagged line from the middle of its left edge to the middle of its right."""
    import numpy as np
    rng = np.random.default_rng(17111)
    c = Canvas(LONG, HIGH * BOLTS, CLEAR)
    for b in range(BOLTS):
        xs = [0] + sorted(int(v) for v in rng.choice(np.arange(6, LONG - 5, 5), 6, replace=False)) + [LONG - 1]
        ys = [HIGH / 2] + [HIGH / 2 + float(v) for v in rng.uniform(-5, 5, 6)] + [HIGH / 2]
        path = np.interp(np.arange(LONG), xs, ys)
        twig = int(rng.integers(12, LONG - 24))
        lean = float(rng.choice((-1, 1)))
        for x in range(LONG):
            for y in range(HIGH):
                d = abs(y + 0.5 - path[x])
                if twig <= x < twig + 11:
                    d = min(d, abs(y + 0.5 - (path[twig] + lean * (x - twig) * 0.62)) * 1.5 + 0.35)
                light = max(0.0, 1 - d / 3.4) ** 1.6
                if light > 0.03:
                    col = lerp((255, 190, 40), (255, 255, 236), min(1.0, light * 1.5))
                    c.px(x, b * HIGH + y, (*(int(v) for v in col[:3]), int(255 * min(1, light * 1.25))))
    return c


SPARKS = (("..#.....", ".##.....", ".#......", ".####...", "...##...", "..##....", ".##.....", ".#......"),
          (".....##.", "....##..", "..###...", ".##.....", "..###...", "....##..", "...##...", "...#...."),
          ("#.......", "##......", ".##..##.", "..####..", "...##...", "........", "........", "........"),
          ("........", "...#....", "...##...", "#..###..", "####.##.", ".##...##", "........", "........"))


def sparks():
    """Four little zigzags side by side, each with a glow about it."""
    c = Canvas(64, 16, CLEAR)
    for n, rows in enumerate(SPARKS):
        on = {(x, y) for y, row in enumerate(rows) for x, ch in enumerate(row) if ch == "#"}
        for y in range(16):
            for x in range(16):
                d = min(math.hypot((x + 0.5) / 2 - (a + 0.5), (y + 0.5) / 2 - (b + 0.5)) for a, b in on)
                if d < 1.25:
                    c.px(n * 16 + x, y, (255, 255, 255, 255 if d < 0.6 else int(150 * (1.25 - d) / 0.65)))
    return c


RUNES = (("#.#.#", "#.#.#", "###.#", "..#.#", "..#.."), ("..#..", ".#.#.", "#.#.#", "..#..", "..#.."), ("####.", "#....", "#.##.", "#..#.", "####."), ("#...#", ".#.#.", "..#..", "..#..", ".###."),
         (".###.", "#...#", "..#..", "#...#", ".###."), ("##.##", "#...#", "..#..", "#...#", "##.##"), ("..#..", ".###.", "#.#.#", "..#..", ".#.#."), ("###..", "..#..", "..###", "#...#", "#####"))


def rune_sheet():
    """Eight signs in a row, white: the particle gives them their color."""
    c = Canvas(64, 8, CLEAR)
    for n, rows in enumerate(RUNES):
        for y, row in enumerate(rows):
            for x, ch in enumerate(row):
                if ch == "#":
                    c.px(n * 8 + 1 + x, 1 + y, (255, 255, 255, 255))
    return c


def one_of(many, width, height, w, h, across=True):
    """Any one of the pictures on a sheet."""
    n = "math.floor(v.particle_random_3 * %.2f) * %d" % (many - 0.01, w if across else h)
    return {"texture_width": width, "texture_height": height, "uv": [n, 0] if across else [0, n], "uv_size": [w, h]}


def particles():
    soul_flame().save(out("textures", "particle", "zt_soul_flame.png"))
    bolts().save(out("textures", "particle", "zt_bolt.png"))
    sparks().save(out("textures", "particle", "zt_sparks.png"))
    rune_sheet().save(out("textures", "particle", "zt_runes.png"))
    age = "v.particle_age / v.particle_lifetime"
    once = {"minecraft:emitter_lifetime_once": {"active_time": 0.05}}
    # its long side goes the way it flies (so it has to fly, if only just)
    along = {"facing_camera_mode": "lookat_direction", "direction": {"mode": "derive_from_velocity", "min_speed_threshold": 0.01}}
    P = {}
    # soul fire on somebody (variable.size: half their height; variable.wide: their radius)
    burn = "math.min(1, v.particle_age * 9) * (1 - math.pow(%s, 3))" % age
    P["soul_burn"] = particle("zt:soul_burn", "particles_alpha", {
        "minecraft:emitter_rate_instant": {"num_particles": 5}, **once,
        "minecraft:emitter_shape_box": {"half_dimensions": ["v.wide", "v.size", "v.wide"], "surface_only": True, "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.3 + v.particle_random_1 * 0.3"},
        "minecraft:particle_initial_speed": "0.4 + v.particle_random_2 * 0.8",
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": flames("(0.14 + v.particle_random_3 * 0.1) * %s" % burn, "(0.26 + v.particle_random_3 * 0.18) * %s" % burn),
    }, "textures/particle/zt_soul_flame")
    # one length of lightning, its middle here (variable.dir: which way it goes; variable.len: how long it is)
    P["electric_arc"] = particle("zt:electric_arc", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 1}, **once,
        "minecraft:emitter_shape_point": {"direction": ["v.dir.x", "v.dir.y", "v.dir.z"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.18 + v.particle_random_1 * 0.12"},
        "minecraft:particle_initial_speed": 0.05,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": ["v.len * 0.52", 0.2], **along, "uv": one_of(BOLTS, LONG, HIGH * BOLTS, LONG, HIGH, False)},
        "minecraft:particle_appearance_tinting": fade([1.0, 1.0, 1.0, 1.0], [1.0, 0.8, 0.35, 0.0]),
    }, "textures/particle/zt_bolt")
    # where it strikes: sparks fly
    P["electric_burst"] = particle("zt:electric_burst", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 16}, **once,
        "minecraft:emitter_shape_sphere": {"radius": 0.25, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.15 + v.particle_random_1 * 0.3"},
        "minecraft:particle_initial_speed": "3.0 + v.particle_random_2 * 5.0",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -7.0, 0], "linear_drag_coefficient": 3.0},
        "minecraft:particle_appearance_billboard": {"size": ["0.3 * (1.2 - %s)" % age, "0.13 * (1.2 - %s)" % age], **along, "uv": one_of(4, 64, 16, 16, 16)},
        "minecraft:particle_appearance_tinting": fade([1.0, 1.0, 0.75, 1.0], [1.0, 0.62, 0.1, 0.0]),
    }, "textures/particle/zt_sparks")
    P["electric_flash"] = particle("zt:electric_flash", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 1}, **once,
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": {"max_lifetime": 0.16},
        "minecraft:particle_appearance_billboard": billboard("0.5 + %s * 0.7" % age),
        "minecraft:particle_appearance_tinting": fade([1.0, 0.96, 0.7, 0.9], [1.0, 0.75, 0.2, 0.0])})
    # on whoever's stunned (variable.size: half their height; variable.wide: their radius)
    P["stun_sparks"] = particle("zt:stun_sparks", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": "math.min(16, 4 + v.size * 3)"}, **once,
        "minecraft:emitter_shape_box": {"half_dimensions": ["v.wide", "v.size", "v.wide"], "surface_only": True, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.12 + v.particle_random_1 * 0.2"},
        "minecraft:particle_initial_speed": 0.3,
        "minecraft:particle_initial_spin": {"rotation": "math.floor(v.particle_random_2 * 8) * 45"},
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": {"size": ["0.15 + v.particle_random_4 * 0.12"] * 2, "facing_camera_mode": "lookat_xyz", "uv": one_of(4, 64, 16, 16, 16)},
        "minecraft:particle_appearance_tinting": fade([1.0, 1.0, 0.7, 1.0], [1.0, 0.7, 0.15, 0.2]),
    }, "textures/particle/zt_sparks")
    # lava setting: a breath of steam, and the last of its glow
    P["lava_sets"] = particle("zt:lava_sets", "particles_blend", {
        "minecraft:emitter_rate_instant": {"num_particles": 3}, **once,
        "minecraft:emitter_shape_box": {"half_dimensions": [0.9, 0.05, 0.9], "direction": [0, 1, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.5 + v.particle_random_1 * 0.6"},
        "minecraft:particle_initial_speed": "0.5 + v.particle_random_2 * 0.7",
        "minecraft:particle_motion_dynamic": {"linear_drag_coefficient": 0.8},
        "minecraft:particle_appearance_billboard": {"size": ["0.2 + %s * 0.3" % age] * 2, "facing_camera_mode": "lookat_xyz", "uv": {"texture_width": 64, "texture_height": 16, "flipbook": {
            "base_UV": [0, 0], "size_UV": [16, 16], "step_UV": [16, 0], "frames_per_second": 6, "max_frame": 4, "stretch_to_lifetime": True, "loop": False}}},
        "minecraft:particle_appearance_tinting": fade([0.92, 0.86, 0.95, 0.55], [0.35, 0.3, 0.4, 0.0]),
    }, "textures/particle/zt_smoke")
    # signs that come loose about the table and drift in to its book
    seen = "math.clamp(math.min(%s * 5, (1 - %s) * 3), 0, 1)" % (age, age)
    colors = {"color": ["v.particle_random_4 < 0.7 ? 0.35 : 1.0", "v.particle_random_4 < 0.7 ? 0.95 : 0.6", "v.particle_random_4 < 0.7 ? 1.0 : 0.2", seen]}
    P["nether_runes"] = particle("zt:nether_runes", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 3}, **once,
        "minecraft:emitter_shape_disc": {"offset": [0, 0.7, 0], "radius": 1.5, "surface_only": True, "plane_normal": "y", "direction": "inwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "1.1 + v.particle_random_1 * 0.6"},
        "minecraft:particle_initial_speed": "0.8 + v.particle_random_2 * 0.3",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -0.35, 0]},
        "minecraft:particle_appearance_billboard": {"size": ["0.055 + v.particle_random_1 * 0.035"] * 2, "facing_camera_mode": "lookat_xyz", "uv": one_of(8, 64, 8, 8, 8)},
        "minecraft:particle_appearance_tinting": colors}, "textures/particle/zt_runes")
    # and that burst out of it as a thing's enchanted
    P["nether_runes_burst"] = particle("zt:nether_runes_burst", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": 32}, **once,
        "minecraft:emitter_shape_sphere": {"radius": 0.3, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.7 + v.particle_random_1 * 0.8"},
        "minecraft:particle_initial_speed": "1.5 + v.particle_random_2 * 2.5",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.9, 0], "linear_drag_coefficient": 2.2},
        "minecraft:particle_appearance_billboard": {"size": ["0.07 + v.particle_random_1 * 0.05"] * 2, "facing_camera_mode": "lookat_xyz", "uv": one_of(8, 64, 8, 8, 8)},
        "minecraft:particle_appearance_tinting": colors}, "textures/particle/zt_runes")
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


SOUNDS = {
    "zt.soul_fire.catch": event(several("sounds/particle/soulspeed", (1, 3, 5), 0.7, 0.8) + [{"name": "sounds/fire/ignite", "volume": 0.8, "pitch": 1.35}], "player", 6.0, 24.0),
    # a clap of thunder, but a small one, and the crackle as it leaps on
    "zt.electric.strike": event(several("sounds/item/trident/thunder", (1, 2), 0.55, 1.75), "player", 8.0, 40.0),
    "zt.electric.leap": event(several("sounds/block/conduit/attack", (1, 2, 3), 0.8, 1.8), "player", 6.0, 28.0),
}
NAMES = {
    "tile.zt:nether_enchanting_table.name": "Nether Reinforced Enchantment Table",
    "entity.zt:nether_book.name": "Enchantment Table's Book",
    **{"item.zt:enchanted_book_%s_%d.name" % (k, n): "Enchanted Book (%s)" % (name + (" " + ROMAN[n] if top > 1 else "")) for k, (name, top) in ENCHANTS.items() for n in range(1, top + 1)},
}


# =============================================================================
# How it looks (for whoever draws it)
# =============================================================================
def look(folder):
    """The table and the book from in front, the book closing, and every picture on one sheet."""
    import json

    from PIL import Image

    import preview
    os.makedirs(folder, exist_ok=True)
    at = lambda *p: os.path.join(folder, *p)  # noqa: E731
    # (the renderer draws boxes that are unwrapped: so the table's are, each onto a sheet of its own)
    side, top, bottom = (c.a for c in (table_side(), table_top(), table_bottom()))
    import numpy as np
    sheet, cubes, row = np.zeros((200, 64, 4)), [], 0
    for q in TABLE:
        w, h, d = (int(math.ceil(v)) for v in q["size"])
        x0, z0 = (int(q["origin"][k]) + 8 for k in (0, 2))
        y1 = 16 - int(math.ceil(q["origin"][1] + q["size"][1]))
        sheet[row:row + d, d:d + w] = top[z0:z0 + d, x0:x0 + w][::-1]
        sheet[row:row + d, d + w:d + 2 * w] = bottom[z0:z0 + d, x0:x0 + w]
        for u, a, n in ((0, z0, d), (d, x0, w), (d + w, z0, d), (2 * d + w, x0, w)):
            sheet[row + d:row + d + h, u:u + n] = side[y1:y1 + h, a:a + n]
        cubes.append({"origin": q["origin"], "size": [w, h, d], "uv": [0, row]})
        row += d + h
    Image.fromarray(sheet.round().astype("uint8"), "RGBA").save(at("table.png"))
    with open(at("table.json"), "w") as f:
        json.dump({"minecraft:geometry": [{"description": {"texture_width": 64, "texture_height": 200}, "bones": [{"name": "t", "pivot": [0, 0, 0], "cubes": cubes}]}]}, f)
    preview.render(at("table.json"), at("table.png"), at("look_table.png"), yaw=-32, pitch=32, size=520)
    g, anim = book_geometry(), {"b": book_animation()}
    geom, tex = os.path.join(RP, "models/entity/nether_book.geo.json"), os.path.join(RP, "textures/entity/zt_nether_book.png")
    for n, (t, wide, yaw, pitch) in enumerate(((0.0, 1.0, 0, 30), (1.35, 1.0, -30, 30), (4.9, 0.55, -30, 25), (0.0, 0.0, -30, 25), (0.0, 1.0, 180, -20))):
        pose = preview.pose_from_anims([(anim["b"], t)], {"v.open": wide, "v.spin": 0.0})
        preview.render(geom, tex, at("look_book%d.png" % n), pose, yaw=yaw, pitch=pitch, size=420)
    sheet = Image.new("RGBA", (1100, 860), (70, 74, 84, 255))
    x = 8
    for name in ENCHANTS:
        sheet.alpha_composite(Image.open(out("textures", "items", "zt_book_%s.png" % name)).convert("RGBA").resize((128, 128), 0), (x, 8))
        x += 134
    for name, y, k in (("zt_bolt", 150, 6), ("zt_sparks", 540, 6), ("zt_runes", 640, 8), ("zt_soul_flame", 0, 0)):
        im = Image.open(out("textures", "particle", name + ".png")).convert("RGBA")
        if name == "zt_soul_flame":
            for f in range(8):
                sheet.alpha_composite(im.crop((0, f * 32, 16, f * 32 + 16)).resize((96, 96), 0), (8 + f * 100, 716))
        else:
            sheet.alpha_composite(im.resize((im.size[0] * k, im.size[1] * k), 0), (8, y))
    for i, n in enumerate(("side", "top", "bottom")):
        sheet.alpha_composite(Image.open(out("textures", "blocks", "zt_nether_table_%s.png" % n)).convert("RGBA").resize((192, 192), 0), (420 + i * 200, 150))
    sheet.save(at("look_sheet.png"))


def main():
    table()
    book()
    books()
    particles()
    register("enchants", ["zt_book_" + n for n in ENCHANTS], ["zt_nether_table_" + n for n in ("side", "top", "bottom")],
             {"zt:nether_enchanting_table": "netherite"}, SOUNDS, {}, NAMES)
    print("the enchantment table and its books written")
    if "--look" in sys.argv:
        look(sys.argv[sys.argv.index("--look") + 1])


if __name__ == "__main__":
    main()
