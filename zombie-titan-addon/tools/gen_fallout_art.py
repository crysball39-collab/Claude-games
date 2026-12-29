"""Generates the art of what lives in the fallout, and of what keeps it out:

  Radioactive Skeleton   bones gone yellow-green, a glowing core behind its open ribs, a quiver
                         of glowing arrows on its back (and the arrow it shoots)
  Radioactive Creeper    dark, cracked skin with green light in the cracks, the radiation sign
                         burning on its belly, swollen growths
  Nuclear bunker         the Metal (walls) and the Tiling (floors and ceilings), plain and
                         reinforced, and the windowless Blast Doors, with their item icons

Mob skins use entity_emissive_alpha: pixels with a low alpha glow. Block textures are 16 x 16.

    python3 tools/gen_fallout_art.py
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from geobuild import Geo, geometry_file  # noqa: E402
from texlib import Canvas, Painter, fbm  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)

GLOW = (120, 255, 90, 10)            # radioactive green, glowing (low alpha)
GLOW_HOT = (214, 255, 170, 4)
GLOW_SOFT = (70, 200, 60, 70)


def out(*parts):
    p = os.path.join(RP, *parts)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


def crack(c, rng, rect, steps, color, soft=None, down=True):
    """A crooked line of light wandering over a face."""
    x, y, w, h = (int(v) for v in rect)
    if w < 2 or h < 2:
        return
    cx = x + int(rng.integers(0, w))
    cy = y + (0 if down else int(rng.integers(0, h)))
    for _ in range(steps):
        if not (x <= cx < x + w and y <= cy < y + h):
            break
        c.px(cx, cy, color)
        if soft and rng.random() < 0.45:
            sx = cx + (1 if rng.random() < 0.5 else -1)
            if x <= sx < x + w:
                c.px(sx, cy, soft)
        r = rng.random()
        if r < 0.5:
            cy += 1
        elif r < 0.75:
            cx += 1
        else:
            cx -= 1


def boil(c, g, part, S):
    """A swollen growth, glowing brightest in the middle of each side."""
    for side, (x, y, w, h) in g.faces(part, S).items():
        if w >= 1 and h >= 1:
            c.rect(x, y, w, h, (90, 200, 60, 30))
            c.rect(x + w / 4, y + h / 4, max(1, w / 2), max(1, h / 2), GLOW)


# =============================================================================
# The Radioactive Skeleton (bones named as vanilla's, so its animations drive it)
# =============================================================================
def skeleton_geometry():
    g = Geo("geometry.zt.radioactive_skeleton", 64, None, 2, 2.6, (0, 1.2, 0))
    g.part("head", 8, 8, 8)
    g.part("ribs", 8, 12, 4)
    g.part("core", 4, 5, 2)
    g.part("arm", 2, 12, 2)
    g.part("leg", 2, 12, 2)
    g.part("boil", 3, 3, 3)
    g.part("boil_s", 2, 2, 2)
    g.part("quiver", 3, 8, 3)
    g.part("shaft", 1, 3, 1)
    g.bone("waist", pivot=(0, 12, 0))
    g.bone("body", "waist", (0, 24, 0), cubes=[
        g.cube("ribs", (-4, 12, -2)), g.cube("core", (-2, 17, -1)),
        # the quiver, slung across its back, glowing arrows in it
        g.cube("quiver", (0, 14, 2.2), rotation=(0, 0, -28), pivot=(1.5, 18, 3.7)),
        g.cube("shaft", (0.2, 21.5, 2.6), rotation=(0, 0, -28), pivot=(1.5, 18, 3.7)),
        g.cube("shaft", (1.6, 20.5, 3.8), rotation=(0, 0, -28), pivot=(1.5, 18, 3.7)),
        g.cube("boil_s", (-4.6, 19, -1)),
    ])
    g.bone("head", "body", (0, 24, 0), cubes=[g.cube("head", (-4, 24, -4)), g.cube("boil", (1.5, 30.6, 0)),
                                               g.cube("boil_s", (-4.8, 26, 1))])
    g.bone("rightArm", "body", (-5, 22, 0), cubes=[g.cube("arm", (-6, 12, -1))])
    g.bone("rightItem", "rightArm", (-6, 15, 1))
    g.bone("leftArm", "body", (5, 22, 0), cubes=[g.cube("arm", (4, 12, -1), mirror=True), g.cube("boil_s", (4.4, 20.6, -1.2))], mirror=True)
    g.bone("leftItem", "leftArm", (6, 15, 1))
    g.bone("rightLeg", "body", (-2, 12, 0), cubes=[g.cube("leg", (-3, 0, -1))])
    g.bone("leftLeg", "body", (2, 12, 0), cubes=[g.cube("leg", (1, 0, -1), mirror=True)])
    return g


def skeleton_texture(g):
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9101)
    rng = np.random.default_rng(9102)
    bone = ((104, 112, 70), (152, 160, 104), (198, 204, 146))       # bone, gone yellow-green
    dark = (26, 32, 18)
    for part in ("head", "ribs", "arm", "leg"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w < 1 or h < 1:
                continue
            p.material(x, y, w, h, *bone, contrast=0.9)
            p.shade_edges(x, y, w, h, 0.2)
    # the skull: deep sockets with a green light in each, a nose hole, a row of teeth
    fx, fy, fw, fh = g.faces("head", S)["front"]
    for ex in (1, 5):
        c.rect(fx + ex * S, fy + 3 * S, 2 * S, 2 * S, dark)
        c.rect(fx + ex * S + 1, fy + 3 * S + 1, 2 * S - 2, 2 * S - 2, GLOW)
        c.px(fx + ex * S + 1, fy + 3 * S + 1, GLOW_HOT)
    c.rect(fx + 3.5 * S, fy + 5 * S, S, S, dark)
    c.rect(fx + S, fy + 6 * S + 1, 6 * S, S, dark)
    for k in range(6):
        c.px(fx + S + k * S + 1, fy + 6 * S + 1, bone[2])
        c.px(fx + S + k * S + 1, fy + 6 * S + 2, bone[1])
    for side, r in g.faces("head", S).items():
        if side != "bottom":
            for _ in range(2 if side == "front" else 3):
                crack(c, rng, r, 9, GLOW, GLOW_SOFT)
    # the ribs: open between them (the core shines through), a spine and a breastbone
    for side, (x, y, w, h) in g.faces("ribs", S).items():
        if side in ("top", "bottom"):
            continue
        for j in range(5):
            top = y + (1 + j * 1.9) * S
            if side in ("front", "back"):
                for gx in (x + S, x + w / 2 + S * 0.75):
                    c.rect(gx, top, w / 2 - 1.75 * S, S, CLEAR)
            else:
                c.rect(x + S * 0.5, top, w - S, S, CLEAR)
        c.rect(x, y + 10 * S, w, S * 0.5, dark)
    for side in ("front", "back"):
        r = g.faces("ribs", S)[side]
        crack(c, rng, (r[0], r[1] + 8 * S, r[2], 4 * S), 8, GLOW, GLOW_SOFT)
    for side, (x, y, w, h) in g.faces("core", S).items():
        c.rect(x, y, w, h, GLOW)
        if w > 2 and h > 2:
            c.rect(x + 1, y + 1, w - 2, h - 2, GLOW_HOT)
    for part in ("arm", "leg"):
        for side, r in g.faces(part, S).items():
            if side in ("top", "bottom"):
                continue
            crack(c, rng, r, 12, GLOW, None, down=False)
            x, y, w, h = r
            c.rect(x, y + 5.5 * S, w, S * 0.5, dark)               # the elbow, the knee
    boil(c, g, "boil", S)
    boil(c, g, "boil_s", S)
    leather = ((44, 32, 20), (70, 52, 32), (96, 74, 46))
    for side, (x, y, w, h) in g.faces("quiver", S).items():
        p.material(x, y, w, h, *leather, contrast=0.8)
        p.shade_edges(x, y, w, h, 0.25)
        if side not in ("top", "bottom"):
            c.rect(x, y + S, w, S * 0.5, (150, 128, 70))
            c.rect(x, y + h - 2 * S, w, S * 0.5, (150, 128, 70))
    for side, (x, y, w, h) in g.faces("shaft", S).items():
        c.rect(x, y, w, h, GLOW if side not in ("bottom",) else GLOW_SOFT)
        if side not in ("top", "bottom"):
            c.rect(x, y + h - S, w, S, (120, 96, 60))
    return c


# =============================================================================
# The arrow it shoots: a dark shaft, a glowing head and glowing fletching (points north, -Z)
# =============================================================================
def arrow_geometry():
    g = Geo("geometry.zt.radioactive_arrow", 32, None, 1.5, 1.5, (0, 0.1, 0))
    g.part("shaft", 1, 1, 12)
    g.part("head", 2, 2, 3)
    g.part("tip", 1, 1, 2)
    g.part("vane", 0, 3, 4)
    g.part("vane_flat", 3, 0, 4)
    g.bone("root", pivot=(0, 2, 0))
    g.bone("arrow", "root", pivot=(0, 2, 0), cubes=[
        g.cube("shaft", (-0.5, 1.5, -6)), g.cube("head", (-1, 1, -9)), g.cube("tip", (-0.5, 1.5, -11)),
        g.cube("vane", (0, 0.5, 3)), g.cube("vane_flat", (-1.5, 2, 3)),
    ])
    return g


def arrow_texture(g):
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9111)
    for side, (x, y, w, h) in g.faces("shaft", S).items():
        if w >= 1 and h >= 1:
            p.material(x, y, w, h, (46, 38, 24), (70, 58, 36), (98, 84, 52), contrast=0.8)
    for part in ("head", "tip"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w >= 1 and h >= 1:
                c.rect(x, y, w, h, GLOW)
                c.rect(x, y, max(1, w / 2), max(1, h / 2), GLOW_HOT)
    # (the vanes are flat: both their sides are drawn)
    for part in ("vane", "vane_flat"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w >= 1 and h >= 1:
                c.rect(x, y, w, h, GLOW_SOFT)
                for k in range(0, int(w), 2):
                    c.rect(x + k, y, 1, h, GLOW)
    return c


# =============================================================================
# The Radioactive Creeper (vanilla's shape and bone names: its walk and its swelling fit)
# =============================================================================
def creeper_geometry():
    g = Geo("geometry.zt.radioactive_creeper", 64, None, 1.6, 2, (0, 0.8, 0))
    g.part("head", 8, 8, 8)
    g.part("body", 8, 12, 4)
    g.part("leg", 4, 6, 4)
    g.part("boil", 3, 3, 3)
    g.part("boil_s", 2, 2, 2)
    g.bone("body", cubes=[g.cube("body", (-4, 6, -2)), g.cube("boil", (1.4, 13, 1)), g.cube("boil_s", (-4.9, 9, -1)),
                          g.cube("boil_s", (2.9, 7.4, -2.6))])
    g.bone("head", "body", (0, 18, 0), cubes=[g.cube("head", (-4, 18, -4)), g.cube("boil", (-4.6, 24.6, 0.4)),
                                               g.cube("boil_s", (2.6, 23, -4.7)), g.cube("boil_s", (3, 19, 2))])
    for k, (px, ox, pz, oz) in enumerate(((-2, -4, 4, 2), (2, 0, 4, 2), (-2, -4, -4, -6), (2, 0, -4, -6))):
        g.bone("leg%d" % k, "body", (px, 6, pz), cubes=[g.cube("leg", (ox, 0, oz))])
    return g


def sign(c, cx, cy, r, color, hot):
    """The radiation sign, burning: three blades round a dot."""
    for y in range(int(cy - r) - 1, int(cy + r) + 2):
        for x in range(int(cx - r) - 1, int(cx + r) + 2):
            dx, dy = x + 0.5 - cx, y + 0.5 - cy
            d = math.hypot(dx, dy) / r
            if d > 1:
                continue
            a = (math.degrees(math.atan2(dy, dx)) - 90 + 360 + 30) % 120      # (one blade points down)
            if d < 0.2:
                c.px(x, y, hot)
            elif d > 0.32 and a < 60:
                c.px(x, y, color)


def creeper_texture(g):
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9121)
    rng = np.random.default_rng(9122)
    skin = ((16, 24, 14), (34, 48, 26), (62, 82, 42))           # nearly black, dead green
    field = fbm(c.w, c.h, 9123, cell=5, octaves=3)
    for part in ("head", "body", "leg"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w < 1 or h < 1:
                continue
            p.material(x, y, w, h, *skin, contrast=1.1)
            # plates: cracks of light where the noise crosses a line
            for yy in range(int(y), int(y + h)):
                for xx in range(int(x), int(x + w)):
                    d = abs(field[yy, xx] - 0.5)
                    if d < 0.012:
                        c.px(xx, yy, GLOW)
                    elif d < 0.026:
                        c.px(xx, yy, GLOW_SOFT)
            p.shade_edges(x, y, w, h, 0.22)
    # its face: a creeper's, burning
    fx, fy, fw, fh = g.faces("head", S)["front"]
    p.material(fx, fy, fw, fh, *skin, contrast=1.0)
    p.shade_edges(fx, fy, fw, fh, 0.22)

    def cell(u, v, w, h, col):
        c.rect(fx + u * S, fy + v * S, w * S, h * S, col)
    for u, v, w, h in ((1, 2, 2, 2), (5, 2, 2, 2), (3, 4, 2, 3), (2, 5, 1, 3), (5, 5, 1, 3)):
        cell(u, v, w, h, GLOW)
    for u, v in ((1.5, 2.5), (5.5, 2.5), (3.5, 4.5), (3.5, 5.5)):
        cell(u, v, 1, 1, GLOW_HOT)
    # the radiation sign on its belly
    bx, by, bw, bh = g.faces("body", S)["front"]
    p.material(bx, by, bw, bh, *skin, contrast=1.0)
    p.shade_edges(bx, by, bw, bh, 0.22)
    sign(c, bx + bw / 2, by + 5 * S, 3.4 * S, GLOW, GLOW_HOT)
    for _ in range(3):
        crack(c, rng, (bx, by + 8 * S, bw, 4 * S), 8, GLOW, GLOW_SOFT)
    # its feet: glowing claws
    for side in ("front", "right", "left", "back"):
        x, y, w, h = g.faces("leg", S)[side]
        if side == "front":
            for k in range(3):
                c.rect(x + 1 + k * 3, y + h - 2, 1, 2, GLOW)
    boil(c, g, "boil", S)
    boil(c, g, "boil_s", S)
    return c


def mobs():
    sg, ag, cg = skeleton_geometry(), arrow_geometry(), creeper_geometry()
    skeleton_texture(sg).save(out("textures", "entity", "zt_radioactive_skeleton.png"))
    arrow_texture(ag).save(out("textures", "entity", "zt_radioactive_arrow.png"))
    creeper_texture(cg).save(out("textures", "entity", "zt_radioactive_creeper.png"))
    with open(out("models", "entity", "radioactive.geo.json"), "w") as f:
        json.dump(geometry_file(sg, ag, cg), f, indent="\t")
        f.write("\n")


# =============================================================================
# The bunker's blocks
# =============================================================================
STEEL_D, STEEL_M, STEEL_L = (74, 84, 92), (112, 124, 132), (152, 164, 170)
GUN_D, GUN_M, GUN_L = (38, 44, 52), (60, 68, 78), (92, 102, 114)
TILE_D, TILE_M, TILE_L = (150, 158, 152), (182, 190, 184), (208, 214, 208)
SLATE_D, SLATE_M, SLATE_L = (58, 64, 70), (80, 88, 94), (106, 114, 120)
GROUT = (58, 62, 62)
YELLOW, YELLOW_D, BLACK = (230, 184, 36), (178, 136, 20), (26, 26, 28)


def bevel(c, x, y, w, h, lit, dim):
    """A raised plate: light along its top and left edges, dark along its bottom and right."""
    c.rect(x, y, w, 1, lit)
    c.rect(x, y, 1, h, lit)
    c.rect(x, y + h - 1, w, 1, dim)
    c.rect(x + w - 1, y, 1, h, dim)


def rivet(c, x, y, lit, dim, big=False):
    n = 2 if big else 1
    c.rect(x, y, n, n, lit)
    if big:
        c.px(x + 1, y + 1, dim)
        c.px(x, y + 2, dim)
        c.px(x + 1, y + 2, dim)
    else:
        c.px(x, y + 1, dim)


def hazard(c, x, y, w, h, shift=0):
    """Yellow and black stripes, slanting."""
    for yy in range(int(y), int(y + h)):
        for xx in range(int(x), int(x + w)):
            c.px(xx, yy, YELLOW if ((xx + yy + shift) // 2) % 2 == 0 else BLACK)


def bunker_metal(reinforced):
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9201 + reinforced)
    d, m, l = (GUN_D, GUN_M, GUN_L) if reinforced else (STEEL_D, STEEL_M, STEEL_L)
    p.material(0, 0, 16, 16, d, m, l, contrast=0.55, grain=0.1)
    if not reinforced:
        # two plates, one over the other, riveted along their seams
        for y, h in ((0, 8), (8, 8)):
            bevel(c, 0, y, 16, h, l, d)
            c.rect(0, y + h - 1, 16, 1, (48, 56, 62))
            for x in (2, 13):
                rivet(c, x, y + 2, (196, 206, 210), (62, 70, 76))
                rivet(c, x, y + 5, (196, 206, 210), (62, 70, 76))
        c.rect(5, 3, 6, 1, d)              # a pressed groove in each plate
        c.rect(5, 4, 6, 1, l)
        c.rect(5, 11, 6, 1, d)
        c.rect(5, 12, 6, 1, l)
        return c
    # reinforced: a thick frame, braces crossing between bolts, yellow marks in the corners
    c.rect(0, 0, 16, 16, GUN_D)
    p.material(2, 2, 12, 12, GUN_D, (50, 57, 66), GUN_M, contrast=0.5, grain=0.1)
    for k in range(12):
        for x in (2 + k, 13 - k):
            c.px(x, 2 + k, GUN_L)
            if x + 1 < 14:
                c.px(x + 1, 2 + k, GUN_M)
            if 3 + k < 14:
                c.px(x, 3 + k, (30, 34, 40))
    p.material(0, 0, 16, 2, GUN_M, GUN_L, (112, 122, 134), contrast=0.5)
    p.material(0, 14, 16, 2, GUN_D, GUN_M, GUN_L, contrast=0.5)
    p.material(0, 0, 2, 16, GUN_M, GUN_L, (112, 122, 134), contrast=0.5)
    p.material(14, 0, 2, 16, GUN_D, GUN_M, GUN_L, contrast=0.5)
    c.rect(0, 15, 16, 1, (24, 27, 32))
    c.rect(15, 0, 1, 16, (24, 27, 32))
    p.material(6, 6, 4, 4, GUN_M, GUN_L, (120, 130, 142), contrast=0.5)
    bevel(c, 6, 6, 4, 4, (140, 150, 160), (30, 34, 40))
    c.rect(7, 7, 2, 2, (30, 34, 40))
    for x, y in ((0, 0), (13, 0), (0, 13), (13, 13)):
        c.rect(x, y, 3, 3, YELLOW)
        c.rect(x, y + 2, 3, 1, YELLOW_D)
        c.px(x + 1, y + 1, BLACK)
    return c


def bunker_tiling(reinforced):
    c = Canvas(16, 16, GROUT + (255,))
    p = Painter(c, 9211 + reinforced)
    d, m, l = (SLATE_D, SLATE_M, SLATE_L) if reinforced else (TILE_D, TILE_M, TILE_L)
    if reinforced:
        p.material(0, 0, 16, 16, GUN_M, GUN_L, (120, 130, 142), contrast=0.5)      # steel between the tiles
    for x in (0, 8):
        for y in (0, 8):
            ox, oy = x + (1 if reinforced else 0), y + (1 if reinforced else 0)
            s = 6 if reinforced else 7
            p.material(ox, oy, s, s, d, m, l, contrast=0.6, grain=0.08)
            bevel(c, ox, oy, s, s, l, d)
    if reinforced:
        # a bolt where four tiles meet (at the block's middle, and at its corners)
        c.rect(7, 7, 2, 2, (176, 186, 194))
        c.px(8, 8, (40, 46, 52))
        for x, y in ((0, 0), (15, 0), (0, 15), (15, 15)):
            c.px(x, y, YELLOW)
        c.rect(0, 7, 1, 2, YELLOW_D)
        c.rect(15, 7, 1, 2, YELLOW_D)
    else:
        c.px(3, 11, d)                    # a chip or two
        c.px(11, 4, d)
        c.px(12, 4, m)
    return c


def blast_door(top, reinforced):
    """Half of a Blast Door: solid steel, ribbed, striped along its foot and its head. No window."""
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9221 + 2 * reinforced + top)
    d, m, l = (GUN_D, GUN_M, GUN_L) if reinforced else (STEEL_D, STEEL_M, STEEL_L)
    p.material(0, 0, 16, 16, d, m, l, contrast=0.5, grain=0.1)
    dark = (24, 27, 32) if reinforced else (48, 56, 62)
    c.rect(0, 0, 1, 16, l)
    c.rect(15, 0, 1, 16, dark)
    if top:
        c.rect(0, 0, 16, 1, l)
        hazard(c, 1, 1, 14, 3)
        c.rect(1, 4, 14, 1, dark)
        ribs = (6, 9, 12)
    else:
        c.rect(0, 15, 16, 1, dark)
        hazard(c, 1, 12, 14, 3, 1)
        c.rect(1, 11, 14, 1, l)
        ribs = (2, 5, 8)
    for y in ribs:
        c.rect(2, y, 12, 1, l)
        c.rect(2, y + 1, 12, 1, dark)
    for x in (1, 14):
        for y in ((6, 9, 12) if top else (2, 5, 8)):
            c.px(x, y, (200, 210, 216))
    if reinforced:
        # braces from corner to corner
        for k in range(16):
            y = k if top else 15 - k
            for x in (k, 15 - k):
                if 1 <= x <= 14 and (4 < y if top else y < 11):
                    c.px(x, y, (126, 136, 148))
                    c.px(x, min(15, y + 1), (30, 34, 40))
    return c


def wheel():
    """The metal of the door's wheel."""
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9231)
    p.material(0, 0, 16, 16, (120, 30, 26), (172, 46, 38), (208, 78, 62), contrast=0.7)
    return c


def door_icon(reinforced):
    c = Canvas(16, 16, CLEAR)
    d, m, l = (GUN_D, GUN_M, GUN_L) if reinforced else (STEEL_D, STEEL_M, STEEL_L)
    c.rect(4, 0, 9, 16, BLACK)
    c.rect(5, 1, 7, 14, m)
    c.rect(5, 1, 1, 14, l)
    c.rect(11, 1, 1, 14, d)
    hazard(c, 5, 1, 7, 2)
    hazard(c, 5, 13, 7, 2)
    for y in (4, 11):
        c.rect(6, y, 5, 1, l)
    for x, y in ((7, 6), (8, 6), (9, 6), (6, 7), (10, 7), (6, 8), (10, 8), (7, 9), (8, 9), (9, 9)):
        c.px(x, y, (190, 52, 42))
    c.px(8, 7, (226, 100, 80))
    c.px(8, 8, (140, 36, 30))
    if reinforced:
        for x, y in ((5, 4), (11, 4), (5, 11), (11, 11)):
            c.px(x, y, YELLOW)
    return c


def bunker():
    for r in (False, True):
        pre = "zt_reinforced_" if r else "zt_"
        bunker_metal(r).save(out("textures", "blocks", pre + "bunker_metal.png"))
        bunker_tiling(r).save(out("textures", "blocks", pre + "bunker_tiling.png"))
        for top in (False, True):
            blast_door(top, r).save(out("textures", "blocks", pre + "blast_door_%s.png" % ("top" if top else "bottom")))
        door_icon(r).save(out("textures", "items", pre + "blast_door.png"))
    wheel().save(out("textures", "blocks", "zt_blast_door_wheel.png"))


def main():
    mobs()
    bunker()
    print("fallout art written")


if __name__ == "__main__":
    main()
