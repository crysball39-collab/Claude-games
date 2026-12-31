"""Draws and writes the four blocks that call up Osmatron, and the key that wakes them
(osmatron_trials.js runs them):

  zt:osmatronated_block_base     black metal with his claw marks burning in it
  zt:osmate_brick                bricks of a dark red metal
  zt:osmatron_trials_keyhole     a brass lock on every side (zt:key: the key's in it)
  zt:obsidian_brick              obsidian, cut and laid
  zt:osmatron_trial_key          Magmatizm drops it, and so does Soul Magmatizm

Stacked in that order, from the ground up, they make the pillar his arena spreads from; and
the arena's made of them.

    python3 tools/gen_osmatron_blocks.py            --look: a sheet of them, enlarged, into $LOOK
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import pickaxe_pool  # noqa: E402
from gen_fallout_art import bevel  # noqa: E402
from gen_fallout_data import register  # noqa: E402
from gen_glowite_data import PICK, block, bs, full, loot, mat, shaped, state  # noqa: E402
from gen_nuke_data import dump  # noqa: E402
from gen_soul_lava import fireproof  # noqa: E402
from gen_tower_art import out  # noqa: E402
from texlib import Canvas, Painter, lerp  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
CLEAR = (0, 0, 0, 0)
BASE, OSMATE, KEYHOLE, OBSIDIAN = "zt:osmatronated_block_base", "zt:osmate_brick", "zt:osmatron_trials_keyhole", "zt:obsidian_brick"
KEY = "zt:osmatron_trial_key"

METAL = ((15, 14, 18), (30, 28, 35), (50, 47, 57))          # his black metal
SHEEN, GAP = (84, 80, 96), (7, 6, 9)
HOT, RED, DIM, OUT = (255, 170, 104), (255, 52, 30), (176, 18, 20), (84, 10, 16)
MAROON = ((38, 15, 20), (66, 25, 31), (94, 38, 43))
GLASS = ((13, 9, 21), (27, 18, 43), (47, 33, 73))
BRASS = ((92, 58, 18), (168, 116, 38), (226, 178, 78))


def face(under=METAL[0]):
    return Canvas(16, 16, (*under, 255))


def plate(c, p, x, y, w, h, tones=METAL, lit=SHEEN, dim=GAP, contrast=0.6):
    p.material(x, y, w, h, *tones, contrast=contrast, grain=0.1)
    bevel(c, x, y, w, h, lerp(tones[2], lit, 0.55), lerp(tones[0], dim, 0.6))


def bolt(c, x, y):
    c.px(x, y, (128, 124, 142))
    c.px(x + 1, y, METAL[2])
    c.px(x, y + 1, METAL[2])
    c.px(x + 1, y + 1, GAP)


# =============================================================================
# The blocks' faces
# =============================================================================
def base_side():
    c = face()
    p = Painter(c, 18001)
    plate(c, p, 0, 0, 16, 3)
    plate(c, p, 0, 12, 16, 4)
    c.rect(0, 3, 16, 9, GAP)
    p.material(1, 4, 14, 8, METAL[0], (22, 20, 27), METAL[1], contrast=0.6, grain=0.1)
    for x in (0, 14):                                       # a rib down each edge
        plate(c, p, x, 3, 2, 9)
    for x in (1, 13):
        bolt(c, x, 1)
        bolt(c, x, 13)
    # three claw marks, burning
    for k in range(3):
        for y in range(4, 12):
            x = 3.0 + 3.1 * k + (11 - y) * 0.42
            heat = 1 - abs(y - 7.6) / 4.6
            col = lerp(OUT, RED, min(1, heat * 1.5)) if heat < 0.66 else lerp(RED, HOT, (heat - 0.66) * 2.6)
            c.px(x, y, (*(int(v) for v in col), 255))
            if 5 <= y <= 9:
                c.blend_px(x + 1, y, DIM, 0.75)
    c.rect(6, 14, 4, 1, DIM)
    c.rect(7, 14, 2, 1, RED)
    return c


def base_top():
    c = face()
    p = Painter(c, 18011)
    plate(c, p, 0, 0, 16, 16)
    for y in range(16):
        for x in range(16):
            r = math.hypot(x - 7.5, y - 7.5)
            if r < 6.6:
                c.px(x, y, GAP)
            if 4.4 <= r < 5.7:
                c.px(x, y, RED if (x + y) % 5 else HOT)
            elif r < 4.4:
                c.px(x, y, METAL[0] if r > 2.4 else DIM if r > 1.3 else HOT)
    # what runs from it to the next block, on every side
    for a, b in ((0, 3), (13, 16)):
        for k in range(a, b):
            for x, y in ((7, k), (8, k), (k, 7), (k, 8)):
                c.px(x, y, RED)
            for x, y in ((6, k), (9, k), (k, 6), (k, 9)):
                c.px(x, y, OUT)
    for x, y in ((1, 1), (13, 1), (1, 13), (13, 13)):
        bolt(c, x, y)
    return c


def base_bottom():
    c = face()
    p = Painter(c, 18021)
    plate(c, p, 0, 0, 16, 16)
    plate(c, p, 4, 4, 8, 8)
    for x, y in ((1, 1), (13, 1), (1, 13), (13, 13)):
        bolt(c, x, y)
    return c


def bricks(tones, seed, rows, lit, dim, gap, contrast):
    """rows: (y, height, the joints' x)."""
    c = face(gap)
    p = Painter(c, seed)
    for y, h, joints in rows:
        for a, b in zip(joints, joints[1:] + [joints[0] + 16]):
            w = b - a - 1
            for part in ((a, w), (a - 16, w)):              # (one that goes over the edge comes in at the other)
                x0, x1 = max(0, part[0]), min(16, part[0] + part[1])
                if x1 <= x0:
                    continue
                p.material(x0, y, x1 - x0, h - 1, *tones, contrast=contrast, grain=0.14)
                c.rect(x0, y, x1 - x0, 1, lerp(tones[2], lit, 0.5))
                c.rect(x0, y + h - 2, x1 - x0, 1, lerp(tones[0], dim, 0.35))
                if x0 == part[0]:
                    c.rect(x0, y, 1, h - 1, tones[2])
    return c


def osmate_brick():
    c = bricks(MAROON, 18031, ((0, 8, [0, 8]), (8, 8, [4, 12])), (142, 66, 66), (20, 8, 12), (13, 6, 9), 0.75)
    for x, y in ((2, 3), (3, 4), (11, 2), (7, 12), (8, 11), (13, 12)):          # it's still hot, here and there
        c.blend_px(x, y, (196, 44, 34), 0.62)
    return c


def obsidian_brick():
    c = bricks(GLASS, 18041, ((0, 8, [0]), (8, 8, [8])), (104, 82, 146), (8, 5, 14), (6, 4, 11), 0.95)
    for x, y, n in ((3, 4, 3), (10, 5, 2), (2, 12, 2), (12, 13, 3)):            # it shines like glass where it's cut
        for k in range(n):
            c.blend_px(x + k, y - k, (134, 108, 180), 0.6 - 0.12 * k)
    return c


HOLE = ((6, 5), (7, 4), (8, 4), (9, 5), (6, 6), (9, 6), (7, 5), (8, 5), (7, 6), (8, 6), (7, 7), (8, 7), (7, 8), (8, 8), (7, 9), (8, 9), (6, 10), (7, 10), (8, 10), (9, 10))


def keyhole_side(turned):
    c = face()
    p = Painter(c, 18051)
    plate(c, p, 0, 0, 16, 16)
    c.rect(2, 2, 12, 12, GAP)
    p.material(3, 1, 10, 14, *BRASS, contrast=0.6, grain=0.1)
    bevel(c, 3, 1, 10, 14, (255, 224, 136), (74, 44, 14))
    c.rect(4, 2, 8, 1, BRASS[1])
    c.rect(5, 3, 6, 9, (70, 42, 14))                        # what's round the hole is cut in
    p.material(6, 4, 4, 8, BRASS[0], (132, 88, 28), BRASS[1], contrast=0.5)
    for x, y in ((5, 3), (10, 3), (5, 11), (10, 11)):
        c.px(x, y, BRASS[1])
    for x, y in HOLE:
        c.px(x, y, RED if turned else (9, 5, 7))
    if turned:
        for x, y in ((7, 5), (8, 5), (7, 6), (8, 6), (7, 8), (8, 8)):
            c.px(x, y, (255, 226, 170))
        for x, y in ((5, 5), (10, 5), (5, 6), (10, 6), (6, 8), (9, 8), (6, 3), (9, 3), (7, 11), (8, 11)):
            c.blend_px(x, y, (255, 96, 40), 0.55)
    for x, y in ((4, 13), (11, 13), (4, 2), (11, 2)):
        c.px(x, y, (255, 238, 178))
    # a lamp in each corner of the frame
    for x, y in ((1, 1), (14, 1), (1, 14), (14, 14)):
        c.px(x, y, HOT if turned else DIM)
    for y in (5, 7, 9):
        for x in (1, 14):
            c.px(x, y, RED if turned else OUT)
    return c


def keyhole_top(turned):
    c = face()
    p = Painter(c, 18061)
    plate(c, p, 0, 0, 16, 16)
    for y in range(16):
        for x in range(16):
            r = math.hypot(x - 7.5, y - 7.5)
            if 4.2 <= r < 6.2:
                c.px(x, y, BRASS[2] if x + y < 14 else BRASS[1] if x + y < 18 else BRASS[0])
            elif r < 4.2:
                c.px(x, y, GAP if r > 2.8 else ((RED if r > 1.4 else HOT) if turned else (OUT if r > 1.4 else DIM)))
    for x, y in ((1, 1), (13, 1), (1, 13), (13, 13)):
        bolt(c, x, y)
    return c


def icon():
    """The key: a brain for a bow, a brass collar, a black shaft, and claws for its teeth."""
    c = Canvas(16, 16, CLEAR)
    at = {}
    for y in range(10):
        for x in range(10):
            r, a = math.hypot(x - 4.5, y - 4.5), math.atan2(y - 4.5, x - 4.5)
            if 1.5 < r < 4.35:
                fold = math.sin(a * 5 + r * 2.6)
                at[x, y] = (255, 120, 100) if fold > 0.72 and x + y < 11 else (150, 18, 30) if fold < -0.45 else (212, 40, 44)
                if x + y > 12:
                    at[x, y] = lerp(at[x, y], (92, 10, 22), 0.5)
    for t in range(7, 14):                                  # (it runs down to the right)
        lit, mid, dark = ((255, 226, 142), (226, 172, 72), (150, 100, 34)) if t < 9 else ((138, 132, 156), (74, 70, 86), (36, 33, 43))
        at[t + 1, t], at[t, t], at[t, t + 1] = lit, mid, dark
    for x, y in ((11, 11), (13, 13)):
        at[x - 1, y + 1], at[x - 2, y + 1], at[x - 2, y + 2] = (74, 70, 86), (110, 104, 126), (255, 78, 42)
    for (x, y), col in list(at.items()):
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if (x + dx, y + dy) not in at:
                c.px(x + dx, y + dy, (16, 7, 11))
    for (x, y), col in at.items():
        c.px(x, y, (*(int(v) for v in col[:3]), 255))
    return c


FACES = {
    "zt_osmatronated_block_base_side": base_side, "zt_osmatronated_block_base_top": base_top, "zt_osmatronated_block_base_bottom": base_bottom,
    "zt_osmate_brick": osmate_brick, "zt_obsidian_brick": obsidian_brick,
    "zt_osmatron_trials_keyhole_side": lambda: keyhole_side(False), "zt_osmatron_trials_keyhole_side_on": lambda: keyhole_side(True),
    "zt_osmatron_trials_keyhole_top": lambda: keyhole_top(False), "zt_osmatron_trials_keyhole_top_on": lambda: keyhole_top(True),
}


# =============================================================================
# What the game has to know of them
# =============================================================================
def blocks():
    # as hard as obsidian: not even he breaks them
    tough = {"minecraft:destructible_by_mining": {"seconds_to_destroy": 25},
             "minecraft:destructible_by_explosion": {"explosion_resistance": 3600},
             "minecraft:tags": [PICK, "minecraft:diamond_tier_destructible"]}

    def drops(ident):
        return {"minecraft:loot": loot(ident.split(":")[1], pickaxe_pool(ident))}
    whole = "minecraft:geometry.full_block"
    block(BASE, {
        "minecraft:geometry": whole,
        "minecraft:material_instances": {"*": mat("zt_osmatronated_block_base_side"), "up": mat("zt_osmatronated_block_base_top"),
                                         "down": mat("zt_osmatronated_block_base_bottom")},
        **tough, "minecraft:light_emission": 11, "minecraft:map_color": "#5a1418", **drops(BASE)}, category="construction")
    block(OSMATE, {**full("zt_osmate_brick"), **tough, "minecraft:map_color": "#42191f", **drops(OSMATE)}, category="construction")
    block(OBSIDIAN, {**full("zt_obsidian_brick"), **tough, "minecraft:map_color": "#1b122b", **drops(OBSIDIAN)}, category="construction")

    def lock(on):
        side, top = "zt_osmatron_trials_keyhole_side" + on, "zt_osmatron_trials_keyhole_top" + on
        return {"*": mat(side), "up": mat(top), "down": mat(top)}
    block(KEYHOLE, {
        "minecraft:geometry": whole, "minecraft:material_instances": lock(""), **tough,
        "minecraft:light_emission": 4, "minecraft:map_color": "#a87426", "minecraft:tick": {"interval_range": [30, 50], "looping": True},
        "zt:osmatron_keyhole": {}, **drops(KEYHOLE),
    }, states={"zt:key": state(2)}, permutations=[
        {"condition": "%s == 1" % bs("zt:key"), "components": {"minecraft:material_instances": lock("_on"), "minecraft:light_emission": 15}},
    ], category="construction")


def items():
    # (so a tap reaches the scripts on a phone too)
    fireproof(KEY, {"minecraft:use_modifiers": {"use_duration": 0.3, "movement_modifier": 1.0}, "minecraft:hand_equipped": False, "minecraft:rarity": "epic"}, 16)
    game = lambda n: {"item": "minecraft:" + n}  # noqa: E731
    for name, r in {
        "obsidian_brick": shaped(OBSIDIAN, ["OO", "OO"], {"O": game("obsidian")}, OBSIDIAN, 4),
        "osmate_brick": shaped(OSMATE, ["NRN", "RIR", "NRN"], {"N": game("nether_brick"), "R": game("redstone"), "I": game("iron_ingot")}, OSMATE, 4),
        "osmatronated_block_base": shaped(BASE, ["BRB", "RGR", "OOO"], {
            "B": {"item": OSMATE}, "R": game("redstone_block"), "G": {"item": "zt:magma_goop"}, "O": {"item": OBSIDIAN}}, BASE, 1),
        "osmatron_trials_keyhole": shaped(KEYHOLE, ["BGB", "GHG", "BGB"], {"B": {"item": OSMATE}, "G": game("gold_ingot"), "H": game("tripwire_hook")}, KEYHOLE, 1),
    }.items():
        dump(BP, "recipes/%s.json" % name, r)


NAMES = {
    "tile.zt:osmatronated_block_base.name": "Osmatronated Block Base",
    "tile.zt:osmate_brick.name": "Osmate Brick",
    "tile.zt:osmatron_trials_keyhole.name": "Osmatron Trials Keyhole",
    "tile.zt:obsidian_brick.name": "Obsidian Brick",
    "item.zt:osmatron_trial_key.name": "Osmatron Trial Key",
}
BLOCK_SOUNDS = {BASE: "netherite", OSMATE: "nether_brick", KEYHOLE: "heavy_core", OBSIDIAN: "deepslate_bricks"}


def look():
    from PIL import Image
    from texlib import to_image
    names = [*FACES, "key"]
    sheet = Image.new("RGBA", (5 * 208, 2 * 208), (120, 160, 200, 255))
    for n, name in enumerate(names):
        c = icon() if name == "key" else FACES[name]()
        im = to_image(c.a).resize((192, 192), Image.NEAREST)
        sheet.paste(im, (n % 5 * 208 + 8, n // 5 * 208 + 8), im)
    sheet.save(os.path.join(os.environ.get("LOOK", "/tmp"), "osma_blocks.png"))
    # and how they look laid out: four by four of each
    wall = Image.new("RGBA", (4 * 272, 272), (120, 160, 200, 255))
    for n, name in enumerate(("zt_osmatronated_block_base_top", "zt_osmate_brick", "zt_obsidian_brick", "zt_osmatronated_block_base_side")):
        im = to_image(FACES[name]().a).resize((64, 64), Image.NEAREST)
        for k in range(16):
            wall.paste(im, (n * 272 + 8 + k % 4 * 64, 8 + k // 4 * 64))
    wall.save(os.path.join(os.environ.get("LOOK", "/tmp"), "osma_walls.png"))


def main():
    for name, draw in FACES.items():
        draw().save(out("textures", "blocks", name + ".png"))
    icon().save(out("textures", "items", "zt_osmatron_trial_key.png"))
    blocks()
    items()
    register("osmatron_blocks", ["zt_osmatron_trial_key"], list(FACES), BLOCK_SOUNDS, {}, {}, NAMES)
    print("osmatron's blocks: %d faces drawn" % len(FACES))
    if "--look" in sys.argv:
        look()


if __name__ == "__main__":
    main()
