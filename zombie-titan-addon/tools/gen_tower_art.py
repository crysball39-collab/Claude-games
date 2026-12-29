"""Draws the art of the Dungeon Tower and of what lives in it (gen_tower.py builds the tower,
gen_tower_data.py writes the data):

  blocks      the rune in each floor (dark blue as it waits, red as its fight goes on, burnt out
              once it's won) and the iron of the gates
  mobs        the Armored Zombie and the Armored Skeleton, dead men with a blue light in their
              eyes (their armor is real armor, worn over these), and the Necromancer: a skull
              in a black hood, a robe that hangs over nothing, and a black staff with a glowing
              blue orb floating between its claws
  the rest    the blue orb he shoots, his summoning circle, his boss bar

Mob skins use entity_emissive_alpha: pixels with a low alpha glow. The orbs' halos are drawn
with entity_beam_additive (their own bones).

    python3 tools/gen_tower_art.py
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from geobuild import Geo, geometry_file  # noqa: E402
from gen_hotel_art import BAR_H, BAR_W, FRAME_H, FRAME_W, HX0, HY0, K, bar_back  # noqa: E402
from texlib import Canvas, Painter, fbm, to_image  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)

GLOW = (74, 150, 255, 10)              # the Necromancer's blue, glowing (low alpha)
GLOW_HOT = (196, 228, 255, 4)
GLOW_SOFT = (40, 96, 214, 60)
GLOW_DIM = (30, 66, 150, 120)


def out(*parts):
    p = os.path.join(RP, *parts)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


# =============================================================================
# The blocks: a rune in each floor, and the gates
# =============================================================================
STONE_D, STONE_M, STONE_L = (26, 24, 32), (42, 40, 50), (62, 59, 72)

# what's cut into each floor's rune: a sword, a skull, an anvil, an eye, the orb and its rays
GLYPHS = (
    ("...X...", "...X...", "...X...", "...X...", ".XXXXX.", "...X...", "...X..."),
    (".XXXXX.", "XXXXXXX", "X..X..X", "XXXXXXX", ".XX.XX.", "..XXX..", "..X.X.."),
    (".......", "XXXXXX.", ".XXXXXX", "..XXX..", "...X...", "..XXX..", ".XXXXX."),
    (".......", "..XXX..", ".X...X.", "X..X..X", ".X...X.", "..XXX..", "......."),
    ("...X...", ".X...X.", "..XXX..", "X.XXX.X", "..XXX..", ".X...X.", "...X..."),
)
# waiting, fighting, won: the light in the cut, and at its hottest
LIGHTS = (((52, 116, 236), (150, 204, 255)), ((232, 48, 36), (255, 196, 116)), ((58, 72, 92), (92, 112, 134)))


def rune(floor, phase):
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9301 + floor)
    p.material(0, 0, 16, 16, STONE_D, STONE_M, STONE_L, contrast=0.6, grain=0.1)
    c.rect(0, 0, 16, 1, STONE_L)
    c.rect(0, 0, 1, 16, STONE_L)
    c.rect(0, 15, 16, 1, (16, 15, 21))
    c.rect(15, 0, 1, 16, (16, 15, 21))
    light, hot = LIGHTS[phase]
    # a ring, a notch at each corner
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - 7.5, y - 7.5)
            if 6.0 < d <= 7.0:
                c.px(x, y, light)
            elif 5.2 < d <= 6.0 or 7.0 < d <= 7.6:
                c.blend_px(x, y, light, 0.22 if phase < 2 else 0.1)
    for x, y in ((2, 2), (13, 2), (2, 13), (13, 13)):
        c.px(x, y, hot)
    for y, row in enumerate(GLYPHS[floor]):
        for x, ch in enumerate(row):
            if ch == "X":
                c.px(5 + x - 1 + 0, 5 + y - 1, hot if phase < 2 and (x + y) % 3 == 0 else light)
    if phase == 1:                         # burning: light spilling over the stone
        for y in range(16):
            for x in range(16):
                d = math.hypot(x - 7.5, y - 7.5)
                c.blend_px(x, y, (255, 70, 30), max(0.0, 0.26 - d * 0.02))
    return c


def rune_side():
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9311)
    p.material(0, 0, 16, 16, STONE_D, STONE_M, STONE_L, contrast=0.6, grain=0.1)
    c.rect(0, 0, 16, 1, STONE_L)
    c.rect(0, 15, 16, 1, (16, 15, 21))
    for x0, y0, w, h in ((3, 3, 10, 1), (3, 12, 10, 1), (3, 3, 1, 10), (12, 3, 1, 10), (6, 6, 4, 1), (6, 9, 4, 1), (6, 6, 1, 4), (9, 6, 1, 4)):
        c.rect(x0, y0, w, h, (18, 17, 24))
    return c


def gate():
    """Black iron, a blue light worked into it."""
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9321)
    p.material(0, 0, 16, 16, (22, 23, 30), (38, 40, 50), (66, 70, 84), contrast=0.8, grain=0.12)
    for x in range(0, 16, 2):              # each bar catches the light along one edge
        c.rect(x, 0, 1, 16, (70, 74, 90) if x % 4 == 0 else (30, 31, 40))
    for x, y in ((1, 2), (4, 7), (7, 12), (10, 3), (13, 9), (2, 14), (8, 5), (12, 14)):
        c.px(x, y, (86, 160, 255))
        c.px(x, (y + 1) % 16, (48, 100, 220))
    return c


def blocks():
    for f in range(len(GLYPHS)):
        for ph in range(3):
            rune(f, ph).save(out("textures", "blocks", "zt_dungeon_rune_%d_%d.png" % (f, ph)))
    rune_side().save(out("textures", "blocks", "zt_dungeon_rune_side.png"))
    gate().save(out("textures", "blocks", "zt_dungeon_gate.png"))


# =============================================================================
# The armored undead (bones named as vanilla's: its animations drive them, and armor fits them)
# =============================================================================
def dead_geometry(ident, skeleton):
    g = Geo(ident, 64, None, 2, 2.6, (0, 1.2, 0))
    limb = (2, 12, 2) if skeleton else (4, 12, 4)
    g.part("head", 8, 8, 8)
    g.part("body", 8, 12, 4)
    g.part("arm_r", *limb)
    g.part("arm_l", *limb)
    g.part("leg_r", *limb)
    g.part("leg_l", *limb)
    g.part("rag", 8, 5, 4)
    if skeleton:
        g.part("soul", 3, 4, 2)
    lw = limb[0]
    g.bone("waist", pivot=(0, 12, 0))
    torso = [g.cube("body", (-4, 12, -2)), g.cube("rag", (-4, 8.5, -2), inflate=0.26)]
    if skeleton:
        torso.append(g.cube("soul", (-1.5, 17, -1)))
    g.bone("body", "waist", (0, 24, 0), cubes=torso)
    g.bone("head", "body", (0, 24, 0), cubes=[g.cube("head", (-4, 24, -4))])
    g.bone("rightArm", "body", (-5, 22, 0), cubes=[g.cube("arm_r", (-6 if skeleton else -8, 12, -lw / 2))])
    g.bone("rightItem", "rightArm", (-6, 15, 1))
    g.bone("leftArm", "body", (5, 22, 0), cubes=[g.cube("arm_l", (4, 12, -lw / 2))])
    g.bone("leftItem", "leftArm", (6, 15, 1))
    g.bone("rightLeg", "body", (-2 if skeleton else -1.9, 12, 0), cubes=[g.cube("leg_r", (-3 if skeleton else -3.9, 0, -lw / 2))])
    g.bone("leftLeg", "body", (2 if skeleton else 1.9, 12, 0), cubes=[g.cube("leg_l", (1 if skeleton else -0.1, 0, -lw / 2))])
    return g


# a face, 16 x 16: K dark, d shadow, G and H light, t teeth (. leaves the skin)
DEAD_FACE = ("................", "................", "................", "...d........d...",
             "..KKd......dKK..", "..KKKKd..dKKKK..", "..KGGKK..KKGGK..", "..dKHGGKKGGHKd..",
             "...dKKKddKKKd...", ".......KK.......", "......dKKd......", "................",
             "...dKKKKKKKKd...", "...KtKttKttKK...", "...dKKtKKtKKd...", "....dKKKKKKd....")
BONE_FACE = ("................", "................", "...d........d...", "..KKdd....ddKK..",
             "..KKKKd..dKKKK..", "..KKKKK..KKKKK..", "..KGGKK..KKGGK..", "..KKHGGKKGGHKK..",
             "...KKKKddKKKK...", "....dd.KK.dd....", "......KKKK......", "................",
             "..dKdKdKdKdKdd..", "..tKtKtKtKtKtK..", "..KKKKKKKKKKKK..", "..tKtKtKtKtKtK..")


def face(c, rect, rows, tones):
    x, y = int(rect[0]), int(rect[1])
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch == "d":
                c.blend_px(x + i, y + j, tones["K"], 0.55)
            elif ch != ".":
                c.px(x + i, y + j, tones[ch])


def rag(c, g, S, seed):
    """A torn cloth hanging from its belt, his blue star on it."""
    rng = np.random.default_rng(seed)
    p = Painter(c, seed)
    for side, (x, y, w, h) in g.faces("rag", S).items():
        if side in ("top", "bottom") or w < 1:
            continue
        p.material(x, y, w, h, (18, 20, 34), (28, 32, 54), (42, 48, 78), contrast=0.9)
        c.rect(x, y, w, S * 0.5, (74, 62, 44))
        for xx in range(int(x), int(x + w)):
            cut = int(rng.integers(0, int(3.2 * S)))
            c.rect(xx, y + h - cut, 1, cut, CLEAR)
    x, y, w, h = g.faces("rag", S)["front"]
    for dx, dy in ((0, -2), (0, -1), (0, 0), (0, 1), (0, 2), (-1, 0), (1, 0), (-2, 0), (2, 0)):
        c.px(x + w / 2 + dx, y + 2.2 * S + dy, GLOW if dx == 0 or dy == 0 else GLOW_SOFT)


def armored_zombie():
    g = dead_geometry("geometry.zt.armored_zombie", False)
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9401)
    rng = np.random.default_rng(9402)
    skin = ((62, 78, 84), (92, 112, 116), (126, 146, 146))             # drowned grey, no blood in it
    mail = ((44, 48, 58), (68, 74, 86), (100, 108, 122))
    cloth = ((24, 24, 38), (36, 38, 58), (52, 56, 82))
    for part in ("head", "arm_r", "arm_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *skin, contrast=1.0)
            p.shade_edges(x, y, w, h, 0.2)
    for _ in range(26):                                                 # wounds and mould
        x, y, w, h = g.faces(("head", "arm_r", "arm_l")[int(rng.integers(0, 3))], S)[("front", "right", "left", "back")[int(rng.integers(0, 4))]]
        a, b = x + int(rng.integers(0, w - 1)), y + int(rng.integers(0, h - 1))
        c.rect(a, b, 2, 1, (50, 38, 46) if rng.random() < 0.5 else (58, 92, 78))
    face(c, g.faces("head", S)["front"], DEAD_FACE, {"K": (14, 17, 24), "G": GLOW, "H": GLOW_HOT, "t": (176, 170, 146)})
    # a mail shirt, with sleeves, over cloth
    for side, (x, y, w, h) in g.faces("body", S).items():
        p.material(x, y, w, h, *mail, contrast=0.7)
        for yy in range(int(y), int(y + h)):
            for xx in range(int(x), int(x + w)):
                if (xx + (yy % 2)) % 2 == 0 and yy % 2 == 0:
                    c.px(xx, yy, (34, 37, 46))
        p.shade_edges(x, y, w, h, 0.22)
    for part in ("arm_r", "arm_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if side in ("top", "bottom"):
                continue
            p.material(x, y, w, 5 * S, *mail, contrast=0.7)
            for yy in range(int(y), int(y + 5 * S), 2):
                for xx in range(int(x), int(x + w), 2):
                    c.px(xx, yy, (34, 37, 46))
            c.rect(x, y + 5 * S, w, 1, (24, 26, 34))
            c.rect(x, y + 9 * S, w, S, (70, 58, 42))                    # a strap round the wrist
    for part in ("leg_r", "leg_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *cloth, contrast=0.9)
            p.shade_edges(x, y, w, h, 0.18)
            if side not in ("top", "bottom"):
                for k in range(3):                                      # wrappings, up to the knee
                    c.rect(x, y + (7 + k * 1.6) * S, w, S * 0.5, (92, 86, 74))
    rag(c, g, S, 9403)
    c.save(out("textures", "entity", "zt_armored_zombie.png"))
    return g


def armored_skeleton():
    g = dead_geometry("geometry.zt.armored_skeleton", True)
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9411)
    bone = ((104, 104, 112), (148, 148, 152), (190, 190, 190))
    dark = (22, 24, 34)
    for part in ("head", "body", "arm_r", "arm_l", "leg_r", "leg_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *bone, contrast=0.9)
            p.shade_edges(x, y, w, h, 0.2)
    face(c, g.faces("head", S)["front"], BONE_FACE, {"K": dark, "G": GLOW, "H": GLOW_HOT, "t": (206, 206, 204)})
    # open ribs, a blue light between them
    for side, (x, y, w, h) in g.faces("body", S).items():
        if side in ("top", "bottom"):
            continue
        for j in range(5):
            top = y + (1 + j * 1.9) * S
            if side in ("front", "back"):
                for gx in (x + S, x + w / 2 + S * 0.75):
                    c.rect(gx, top, w / 2 - 1.75 * S, S, CLEAR)
            else:
                c.rect(x + S * 0.5, top, w - S, S, CLEAR)
    for side, (x, y, w, h) in g.faces("soul", S).items():
        c.rect(x, y, w, h, GLOW)
        if w > 2 and h > 2:
            c.rect(x + 1, y + 1, w - 2, h - 2, GLOW_HOT)
    for part in ("arm_r", "arm_l", "leg_r", "leg_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if side not in ("top", "bottom"):
                c.rect(x, y + 5.5 * S, w, S * 0.5, dark)
    rag(c, g, S, 9413)
    c.save(out("textures", "entity", "zt_armored_skeleton.png"))
    return g


# =============================================================================
# The Necromancer
# =============================================================================
ORB_OVER = 5.6                         # how far over the foot of its claws a staff's orb floats (its middle)


def staff_cubes(g, ax, az, base, foot, belt):
    """His staff, upright on an axis: the shaft from `base` up to `foot`, where its claws spring, and
    a collar round it at `belt`. (The parts it's made of: shaft, ferrule, collar, claw, claw_tip.)"""
    cubes = [g.cube("shaft", (ax - 0.5, base, az - 0.5)), g.cube("ferrule", (ax - 1, base - 0.6, az - 1)),
             g.cube("collar", (ax - 1, belt, az - 1), inflate=-0.2), g.cube("collar", (ax - 1, foot - 1.8, az - 1), inflate=0.15)]
    # four claws open round the orb and close over it, never touching it
    spread, length, bend = 34, 5, 26
    r1, y1 = 0.8 + length * math.sin(math.radians(spread)), foot + length * math.cos(math.radians(spread))
    for ux, uz in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        def lean(a):
            """Leaning out by an angle (a negative one: in)."""
            return (-a * uz, 0, a * ux)
        px, pz = ax + 0.8 * ux, az + 0.8 * uz
        cubes.append(g.cube("claw", (px - 0.5, foot, pz - 0.5), rotation=lean(spread), pivot=(px, foot, pz)))
        qx, qz = ax + r1 * ux, az + r1 * uz
        cubes.append(g.cube("claw_tip", (qx - 0.5, y1 - 0.2, qz - 0.5), rotation=lean(-bend), pivot=(qx, y1, qz)))
    return cubes


def necromancer_geometry():
    """About 2.2 blocks tall (his staff 2.6), facing north. The robe is all there is of him below
    the chest: it hangs a hand over the floor. The staff is upright when his arm hangs down; the
    animations bend the arm and keep the staff straight."""
    g = Geo("geometry.zt.necromancer", 128, None, 4, 4, (0, 1.6, 0))
    g.part("hem", 14, 6, 11)
    g.part("skirt", 11, 5, 8)
    g.part("waist", 9, 4, 6)
    g.part("belt", 10, 2, 7)
    g.part("chest", 8, 9, 5)
    g.part("stole", 4, 17, 1)
    g.part("mantle", 14, 3, 9)
    g.part("cape_low", 12, 3, 7)
    g.part("spike", 2, 4, 2)
    g.part("point", 1, 3, 1)
    g.part("gem", 2, 2, 1)
    g.part("skull", 7, 6, 7)
    g.part("jaw", 5, 2, 4)
    g.part("shade", 9, 9, 5)
    g.part("hood", 10, 10, 9)
    g.part("lining", 1, 8, 3)
    g.part("lining_top", 8, 1, 3)
    g.part("peak", 7, 4, 6)
    g.part("tail", 4, 3, 6)
    g.part("sleeve", 4, 6, 4)
    g.part("bell", 6, 6, 6)
    g.part("hand", 3, 3, 3)
    g.part("finger", 1, 2, 1)
    g.part("cape", 13, 20, 1)
    g.part("shaft", 1, 32, 1)
    g.part("collar", 2, 2, 2)
    g.part("ferrule", 2, 1, 2)
    g.part("claw", 1, 5, 1)
    g.part("claw_tip", 1, 3, 1)
    g.part("orb", 4, 4, 4)
    g.part("halo", 6, 6, 6)
    g.part("mote", 1, 1, 1)
    g.bone("root", pivot=(0, 0, 0))
    g.bone("robe", "root", (0, 16, 0))
    g.bone("hem", "robe", (0, 7, 0), cubes=[g.cube("hem", (-7, 1.5, -5.5))])
    g.bone("skirt", "robe", (0, 12, 0), cubes=[g.cube("skirt", (-5.5, 7, -4)), g.cube("waist", (-4.5, 11.5, -3))])
    g.bone("body", "robe", (0, 15, 0), cubes=[
        g.cube("belt", (-5, 14, -3.5)), g.cube("chest", (-4, 15.5, -2.5)),
        g.cube("stole", (-2, 4.5, -3.05), rotation=(-5, 0, 0), pivot=(0, 21, -3)),
        g.cube("gem", (-1, 20.4, -4.4)),
    ])
    # bone spikes stand from his shoulders, leaning out: a tall one with a point, and two small
    mantle = [g.cube("mantle", (-7, 22, -4.5)), g.cube("cape_low", (-6, 19.4, -3.5))]
    for sgn in (-1, 1):
        lean, foot = (0, 0, 34 * sgn), (sgn * 6.4, 23.6, 0)
        mantle += [g.cube("spike", (foot[0] - 1, 23.6, -1), rotation=lean, pivot=foot),
                   g.cube("point", (foot[0] - 0.5, 27.2, -0.5), rotation=lean, pivot=foot)]
        for z in (-3, 3):
            foot = (sgn * 5.6, 24.4, z)
            mantle.append(g.cube("point", (foot[0] - 0.5, 24.4, z - 0.5), rotation=(-8 if z > 0 else 8, 0, 20 * sgn), pivot=foot))
    g.bone("mantle", "body", (0, 23, 0), cubes=mantle)
    g.bone("cape", "body", (0, 24, 3), cubes=[g.cube("cape", (-6.5, 4, 3.6))])
    g.bone("head", "body", (0, 25, 0), cubes=[
        g.cube("skull", (-3.5, 26.6, -4.2)), g.cube("shade", (-4.5, 25, -2.2)), g.cube("hood", (-5, 24.6, -4.9)),
        g.cube("lining", (-4.9, 25.2, -4.7)), g.cube("lining", (3.9, 25.2, -4.7)), g.cube("lining_top", (-4, 33.4, -4.7)),
        g.cube("peak", (-3.5, 33.2, -2.4), rotation=(-16, 0, 0), pivot=(0, 33.5, 0)),
        g.cube("tail", (-2, 33.4, 2.2), rotation=(-38, 0, 0), pivot=(0, 34, 2.5)),
    ])
    g.bone("jaw", "head", (0, 27, -1), cubes=[g.cube("jaw", (-2.5, 24.9, -4))])
    # his right hand holds the staff
    g.bone("rightArm", "body", (-5.5, 22.5, 0), cubes=[
        g.cube("sleeve", (-8, 17, -2)), g.cube("bell", (-9, 11.4, -3)), g.cube("hand", (-7.5, 9.4, -1.5)),
        g.cube("finger", (-7.6, 8.2, -1.6)), g.cube("finger", (-6.4, 8, -1.7)), g.cube("finger", (-5.4, 8.4, -1.4))])
    ax, az, foot = -6, -1.9, 33                                          # the staff's axis, and where its claws spring from
    g.bone("staff", "rightArm", (ax, 10.5, 0), cubes=staff_cubes(g, ax, az, 1, foot, 14))
    oy = foot + ORB_OVER                                                 # the orb's middle
    orb_bone = g.bone("orb", "staff", (ax, oy, az), cubes=[g.cube("orb", (ax - 2, oy - 2, az - 2))])
    orb_bone["locators"] = {"orb": [ax, oy, az]}                         # (where its sparks fly from)
    g.bone("halo", "orb", (ax, oy, az), cubes=[g.cube("halo", (ax - 3, oy - 3, az - 3))])
    g.bone("motes", "staff", (ax, oy, az), cubes=[g.cube("mote", (ax + 4.2, oy, az)), g.cube("mote", (ax - 4.8, oy - 1.5, az - 1.5)),
                                                 g.cube("mote", (ax - 0.5, oy + 2.8, az + 3))])
    g.bone("leftArm", "body", (5.5, 22.5, 0), cubes=[
        g.cube("sleeve", (4, 17, -2), mirror=True), g.cube("bell", (3, 11.4, -3), mirror=True), g.cube("hand", (4.5, 9.4, -1.5), mirror=True),
        g.cube("finger", (4.4, 7.7, -1.6)), g.cube("finger", (5.5, 7.4, -1.7)), g.cube("finger", (6.5, 7.8, -1.4))])
    return g


ROBE = ((13, 11, 21), (23, 20, 35), (39, 34, 56))
ROBE_EDGE = ((52, 46, 72), (74, 66, 98), (104, 94, 130))
BONE = ((118, 112, 96), (170, 164, 142), (216, 210, 188))
STAFF = ((10, 10, 14), (22, 22, 29), (46, 46, 58))

# the signs that burn down the front of his robe, five by five
SIGNS = (("..X..", ".X.X.", "X...X", ".X.X.", "..X.."), ("X.X.X", "X.X.X", ".XXX.", "..X..", "..X.."),
         ("XXXXX", "....X", "..XX.", ".X...", "XXXXX"), ("..X..", "XXXXX", "..X..", ".X.X.", "X...X"),
         (".XXX.", "X...X", "X.X.X", "X...X", ".XXX."))


def folds(c, x, y, w, h, S, rng, step=3):
    """Cloth hanging in folds: darker lines running down it."""
    xx = x + int(rng.integers(1, step + 1))
    while xx < x + w - 1:
        for yy in range(int(y), int(y + h)):
            c.blend_px(xx, yy, (6, 5, 11), 0.5)
            c.blend_px(xx + 1, yy, (70, 62, 98), 0.22)
        xx += step + int(rng.integers(0, step + 1))


def tatter(c, x, y, w, h, deep, rng):
    """A torn hem: bites taken out of the foot of a face."""
    cut = deep / 2
    for xx in range(int(x), int(x + w)):
        cut = min(deep, max(0, cut + float(rng.normal(0, deep * 0.35))))
        n = int(cut)
        if n:
            c.rect(xx, y + h - n, 1, n, CLEAR)


def necromancer_texture(g):
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9421)
    rng = np.random.default_rng(9422)

    def cloth(part, tone=ROBE, step=3, edge=True):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w < 1 or h < 1:
                continue
            p.material(x, y, w, h, *tone, contrast=0.9)
            if side not in ("top", "bottom") and h > 4:
                folds(c, x, y, w, h, S, rng, step)
            if edge:
                p.shade_edges(x, y, w, h, 0.2)
    for part in ("hem", "skirt", "waist", "chest", "sleeve", "bell", "cape", "hood", "peak", "tail"):
        cloth(part)
    cloth("mantle", ((24, 22, 38), (38, 34, 56), (58, 52, 82)))
    cloth("cape_low", ((18, 16, 28), (30, 26, 44), (48, 42, 68)))
    # torn at every hem; a band of blue thread runs over the lowest
    for side, (x, y, w, h) in g.faces("hem", S).items():
        if side not in ("top", "bottom"):
            for xx in range(int(x), int(x + w)):
                k = (xx - int(x)) % 8
                c.px(xx, y + 5 + (k if k < 4 else 8 - k) // 2, GLOW_DIM if k % 4 else GLOW)
            tatter(c, x, y, w, h, 2.4 * S, rng)
    for side, (x, y, w, h) in g.faces("bell", S).items():
        if side not in ("top", "bottom"):
            c.rect(x, y + h - 3 * S, w, 1, GLOW_DIM)
            tatter(c, x, y, w, h, 1.6 * S, rng)
        elif side == "bottom":
            c.rect(x, y, w, h, (6, 5, 10))
    x, y, w, h = g.faces("hem", S)["bottom"]
    c.rect(x, y, w, h, CLEAR)                                            # (nothing under it but shadow)
    for side, (x, y, w, h) in g.faces("cape_low", S).items():
        if side not in ("top", "bottom"):
            tatter(c, x, y, w, h, 1.2 * S, rng)
    for side, (x, y, w, h) in g.faces("mantle", S).items():
        if side not in ("top", "bottom"):
            c.rect(x, y, w, 1, ROBE_EDGE[2])
            c.rect(x, y + h - 1, w, 1, ROBE_EDGE[0])
            for xx in range(int(x) + 2, int(x + w) - 1, 5):
                c.px(xx, y + h / 2, GLOW)
        elif side == "top":
            c.rect(x, y, w, 1, ROBE_EDGE[1])
            c.rect(x, y + h - 1, w, 1, ROBE_EDGE[1])
    for side in ("front", "back"):
        x, y, w, h = g.faces("cape", S)[side]
        c.rect(x, y, 1, h, ROBE_EDGE[0])
        c.rect(x + w - 1, y, 1, h, ROBE_EDGE[0])
        # the orb, claws round it, on his back
        cx, cy = x + w / 2, y + 9 * S
        for yy in range(int(cy - 14), int(cy + 14)):
            for xx in range(int(x), int(x + w)):
                d = math.hypot(xx + 0.5 - cx, yy + 0.5 - cy)
                a = math.degrees(math.atan2(yy + 0.5 - cy, xx + 0.5 - cx)) % 90
                if d <= 3:
                    c.px(xx, yy, GLOW_HOT if d < 1.6 else GLOW)
                elif 5.5 < d <= 6.6:
                    c.px(xx, yy, GLOW)
                elif 7.4 < d <= 10.5 and (a < 7 or a > 83):
                    c.px(xx, yy, GLOW_SOFT)
        tatter(c, x, y, w, h, 4 * S, rng)
    # the belt, and a small skull on its buckle
    for side, (x, y, w, h) in g.faces("belt", S).items():
        p.material(x, y, w, h, (34, 26, 22), (54, 42, 34), (80, 64, 50), contrast=0.7)
        if side not in ("top", "bottom"):
            c.rect(x, y, w, 1, (98, 82, 62))
            for xx in range(int(x) + 2, int(x + w), 5):
                c.px(xx, y + h / 2, (150, 150, 166))
    x, y, w, h = g.faces("belt", S)["front"]
    c.rect(x + w / 2 - 2, y, 4, 3, BONE[2])
    c.rect(x + w / 2 - 1, y + 3, 2, 1, BONE[1])
    c.px(x + w / 2 - 2, y + 1, (16, 14, 20))
    c.px(x + w / 2 + 1, y + 1, (16, 14, 20))
    # the stole, signs burning down it
    for side, (x, y, w, h) in g.faces("stole", S).items():
        p.material(x, y, w, h, (20, 22, 40), (30, 34, 60), (44, 50, 84), contrast=0.7)
    x, y, w, h = g.faces("stole", S)["front"]
    c.rect(x, y, 1, h, (116, 124, 164))
    c.rect(x + w - 1, y, 1, h, (116, 124, 164))
    for k, s in enumerate(SIGNS):
        top = y + 7 + k * 6
        for j, row in enumerate(s):
            for i, ch in enumerate(row):
                if ch == "X" and top + j < y + h - 1:
                    c.px(x + 1.5 + i, top + j, GLOW_HOT if (i + j) % 4 == 0 else GLOW)
    for side, (x, y, w, h) in g.faces("gem", S).items():
        c.rect(x, y, w, h, GLOW)
        if side == "front":
            c.rect(x + 1, y + 1, 2, 2, GLOW_HOT)
    # bone: his skull, his hands, the spikes
    for part in ("skull", "jaw", "hand", "finger", "spike", "point"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w >= 1 and h >= 1:
                p.material(x, y, w, h, *BONE, contrast=0.9)
                p.shade_edges(x, y, w, h, 0.22)
                if part == "spike" and side not in ("top", "bottom"):
                    p.vertical_gradient(x, y, w, h, 1.0, 0.5)
                elif part == "point":
                    p.vertical_gradient(x, y, w, h, 1.15, 0.95)
    skull = ("00111111111100", "01122222222110", "11233322333211", "1KK33322333KK1",
             "1KKKK2112KKKK1", "1KGGKK11KKGGK1", "1KKHGGKKGGHKK1", "22KKKKKKKKKK22",
             "022332KK233220", "01222KKKK22210", "001tKtKtKtKt10", "000KtKtKtKtK00")
    x, y, w, h = g.faces("skull", S)["front"]
    tone = {"0": (58, 54, 50), "1": BONE[0], "2": BONE[1], "3": BONE[2], "K": (9, 8, 14), "t": (222, 216, 196), "G": GLOW, "H": GLOW_HOT}
    for j, row in enumerate(skull):
        for i, ch in enumerate(row):
            c.px(x + i, y + j, tone[ch])
    p.vertical_gradient(x, y, w, 4, 0.62, 0.95)                          # the hood's shadow
    x, y, w, h = g.faces("jaw", S)["front"]
    for k in range(int(w)):
        c.px(x + k, y, BONE[2] if k % 2 else tone["K"])
        c.px(x + k, y + h - 1, BONE[0])
    # the hood: black inside, open in front
    for part in ("shade", "lining", "lining_top"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            c.rect(x, y, w, h, (5, 4, 9))
    x, y, w, h = g.faces("hood", S)["front"]
    for yy in range(int(h)):
        for xx in range(int(w)):
            # an opening like a pointed arch
            u = abs(xx + 0.5 - w / 2) / (w / 2 - 2)
            top = 2.2 + 5 * u ** 2.4
            if u <= 1 and yy >= top:
                c.px(x + xx, y + yy, CLEAR)
            elif u <= 1.14 and yy >= top - 1.4:
                c.px(x + xx, y + yy, ROBE_EDGE[1])
    x, y, w, h = g.faces("hood", S)["bottom"]
    c.rect(x + 2 * S, y, w - 4 * S, h, CLEAR)
    staff_skin(c, p, g, S)
    return c


def staff_skin(c, p, g, S):
    """The staff: black, its claws edged with steel, blue light in its joints; and the orb, its halo
    and the motes that circle it."""
    for part in ("shaft", "claw", "claw_tip", "collar", "ferrule"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w >= 1 and h >= 1:
                p.material(x, y, w, h, *STAFF, contrast=0.8)
                if side not in ("top", "bottom"):
                    c.rect(x, y, 1, h, (66, 66, 82))
    for side, (x, y, w, h) in g.faces("shaft", S).items():
        if side not in ("top", "bottom"):                                # a thread of light winds up it
            for yy in range(int(h)):
                if (yy + {"front": 0, "left": 5, "back": 10, "right": 15}[side]) % 20 < 3:
                    c.px(x + yy % 2, y + yy, GLOW_SOFT)
    for side, (x, y, w, h) in g.faces("collar", S).items():
        if side not in ("top", "bottom"):
            c.rect(x + 1, y + 1, w - 2, h - 2, GLOW)
    for side, (x, y, w, h) in g.faces("claw_tip", S).items():
        if side not in ("top", "bottom"):
            c.rect(x, y, w, 2, (128, 134, 156))
    orb_skin(c, g, "orb", S)
    halo_skin(c, g, "halo", S)
    for side, (x, y, w, h) in g.faces("mote", S).items():
        c.rect(x, y, w, h, GLOW_HOT)


def orb_skin(c, g, part, S, cold=(26, 92, 236), hot=(150, 212, 255), heart=(236, 248, 255)):
    """Fire under glass (blue, if not told otherwise): white at its heart, swirling."""
    field = fbm(c.w, c.h, 9431, cell=4, octaves=3)
    for side, (x, y, w, h) in g.faces(part, S).items():
        for yy in range(int(h)):
            for xx in range(int(w)):
                d = math.hypot((xx + 0.5) / w - 0.5, (yy + 0.5) / h - 0.5) * 2
                v = field[int(y) + yy, int(x) + xx] - 0.5
                t = max(0.0, min(1.0, 1 - d * 0.95 + v * 1.5))
                col = tuple(cold[i] + (hot[i] - cold[i]) * t for i in range(3))
                c.px(int(x) + xx, int(y) + yy, (*col, 6) if t < 0.86 else (*heart, 2))


def halo_skin(c, g, part, S, light=(24, 78, 190)):
    """The light round it (drawn additively: black adds nothing)."""
    for side, (x, y, w, h) in g.faces(part, S).items():
        for yy in range(int(h)):
            for xx in range(int(w)):
                d = math.hypot((xx + 0.5) / w - 0.5, (yy + 0.5) / h - 0.5) * 2
                t = max(0.0, 1 - d) ** 1.1
                c.px(int(x) + xx, int(y) + yy, (*(k * t for k in light), 255 * min(1.0, t * 1.4)))


def orb_geometry():
    """The blue orb he shoots."""
    g = Geo("geometry.zt.blue_orb", 32, None, 2, 2, (0, 0.3, 0))
    g.part("orb", 5, 5, 5)
    g.part("halo", 8, 8, 8)
    g.part("mote", 1, 1, 1)
    g.bone("root", pivot=(0, 2.5, 0))
    g.bone("orb", "root", (0, 2.5, 0), cubes=[g.cube("orb", (-2.5, 0, -2.5))])
    g.bone("halo", "root", (0, 2.5, 0), cubes=[g.cube("halo", (-4, -1.5, -4))])
    g.bone("motes", "root", (0, 2.5, 0), cubes=[g.cube("mote", (3.6, 2, -0.5)), g.cube("mote", (-4.6, 3, -0.5)), g.cube("mote", (-0.5, 1.2, 3.8))])
    return g


def orb_texture(g, light=(24, 78, 190), **fire):
    """(the Necromancer Titan's burns white, when it's about to go off: gen_necrotitan_art.py)"""
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    orb_skin(c, g, "orb", S, **fire)
    halo_skin(c, g, "halo", S, light)
    for side, (x, y, w, h) in g.faces("mote", S).items():
        c.rect(x, y, w, h, GLOW_HOT)
    return c


def orb():
    g = orb_geometry()
    orb_texture(g).save(out("textures", "entity", "zt_blue_orb.png"))
    return g


def mobs():
    ng = necromancer_geometry()
    necromancer_texture(ng).save(out("textures", "entity", "zt_necromancer.png"))
    geos = [armored_zombie(), armored_skeleton(), ng, orb()]
    with open(out("models", "entity", "tower.geo.json"), "w") as f:
        json.dump(geometry_file(*geos), f, indent="\t")
        f.write("\n")


# =============================================================================
# His summoning circle, and his boss bar
# =============================================================================
def circle():
    """The circle his dead climb out of (128 x 128, white: the particle gives it its colour)."""
    n = 128
    yy, xx = np.mgrid[0:n, 0:n]
    x, y = xx + 0.5 - n / 2, yy + 0.5 - n / 2
    d, a = np.hypot(x, y), np.degrees(np.arctan2(y, x)) % 360

    def ring(r, w):
        return np.clip(1.4 - np.abs(d - r) / w, 0, 1)
    v = np.maximum.reduce([ring(61, 1.8), ring(52, 1.2), ring(24, 1.4)])
    # a star of seven points between the rings
    for k in range(7):
        t0, t1 = math.radians(k * 360 / 7), math.radians((k + 3) * 360 / 7)
        p0, p1 = np.array((math.cos(t0), math.sin(t0))) * 51, np.array((math.cos(t1), math.sin(t1))) * 51
        e = p1 - p0
        t = np.clip(((x - p0[0]) * e[0] + (y - p0[1]) * e[1]) / (e @ e), 0, 1)
        v = np.maximum(v, np.clip(1.3 - np.hypot(x - p0[0] - e[0] * t, y - p0[1] - e[1] * t), 0, 1) * 0.8)
    # signs in the band between the outer rings
    for k in range(20):
        t = math.radians(k * 18 + 9)
        cx, cy = math.cos(t) * 56.5, math.sin(t) * 56.5
        u, w = (x - cx) * math.cos(t) + (y - cy) * math.sin(t), -(x - cx) * math.sin(t) + (y - cy) * math.cos(t)
        s = SIGNS[k % len(SIGNS)]
        ix, iy = np.floor(w / 1.3 + 2.5).astype(int), np.floor(-u / 1.3 + 2.5).astype(int)
        ok = (ix >= 0) & (ix < 5) & (iy >= 0) & (iy < 5)
        lit = np.array([[ch == "X" for ch in row] for row in s])
        m = np.zeros((n, n), bool)
        m[ok] = lit[iy[ok], ix[ok]]
        v = np.maximum(v, m * 0.95)
    # a faint light over all of it
    v = np.maximum(v, np.where(d < 61, 0.16 + 0.12 * (1 - d / 61), 0))
    arr = np.zeros((n, n, 4))
    arr[..., :3] = 255
    arr[..., 3] = v * 255
    to_image(arr).save(out("textures", "particle", "zt_summon_circle.png"))


SKULL = ("..XXXXXXX..", ".XXXXXXXXX.", "XXXXXXXXXXX", "XX...X...XX", "XX.o.X.o.XX", "XXX.XXX.XXX", ".XXXX.XXXX.", "..XXXXXXX..",
         "..X.X.X.X..", "..XXXXXXX..")


def soul_bar(name, seed, back, fire, crest, iron, edge, line, claw, grip, orb, bone, eye, black, skull=SKULL, half=False):
    """A boss bar: soul fire in a frame of black claws, an orb at each end, a skull over its middle
    (and, if it's to say when half's gone, a notch there; or notches wherever `half` lists)."""
    bar_back(name, back)
    w, h = BAR_W * K, BAR_H * K
    n = fbm(w, h, seed, cell=6, octaves=3)
    arr = np.zeros((h, w, 4))
    c0, c1 = np.array(fire[0]), np.array(fire[1])
    arr[..., :3] = c0 + (c1 - c0) * np.clip((n[..., None] - 0.28) * 1.9, 0, 1)
    arr[:K, :, :3] = arr[:K, :, :3] * 0.4 + np.array(crest) * 0.6
    arr[-K:, :, :3] *= 0.55
    arr[..., 3] = 255
    to_image(arr).save(out("textures", "ui", "zt", name + "_bar_fill.png"))

    W, H = FRAME_W * K, FRAME_H * K
    fr = np.zeros((H, W, 4))
    hx0, hy0, hx1, hy1 = HX0 * K, HY0 * K, (HX0 + BAR_W) * K, (HY0 + BAR_H) * K
    yy, xx = np.mgrid[0:H, 0:W]
    band = (xx >= hx0 - 3 * K) & (xx < hx1 + 3 * K) & (yy >= hy0 - 3 * K) & (yy < hy1 + 3 * K)
    hole = (xx >= hx0) & (xx < hx1) & (yy >= hy0) & (yy < hy1)
    nn = fbm(W, H, seed + 2, cell=5, octaves=3)
    d0, d1 = np.array(iron[0]), np.array(iron[1])
    col = d0 + (d1 - d0) * nn[..., None]
    frame = band & ~hole
    fr[frame, :3] = col[frame]
    fr[frame, 3] = 255
    inner = frame & (xx >= hx0 - K) & (xx < hx1 + K) & (yy >= hy0 - K) & (yy < hy1 + K)
    fr[inner, :3] = line
    outer = band & ~((xx >= hx0 - 2 * K) & (xx < hx1 + 2 * K) & (yy >= hy0 - 2 * K) & (yy < hy1 + 2 * K))
    fr[outer, :3] = edge
    # claws along the frame, biting in over the bar
    for k in range(12):
        cx = hx0 + (k + 0.5) * (hx1 - hx0) / 12
        for up in (True, False):
            base = hy0 - 3 * K if up else hy1 + 3 * K
            t = (yy + 0.5 - base) / K * (1 if up else -1)
            m = (t >= 0) & (t <= 4.6) & (np.abs(xx + 0.5 - cx) <= (1 - t / 4.8) * 1.5 * K)
            fr[m, :3] = np.array(claw)[None, :] * (1 - 0.12 * t[m][:, None])
            fr[m, 3] = 255
    for at in (0.5,) if half is True else half or ():
        m = (np.abs(xx + 0.5 - (hx0 + (hx1 - hx0) * at)) <= 0.8 * K) & (yy >= hy0) & (yy < hy1)
        fr[m, :3] = edge
        fr[m, 3] = 255
    # an orb in claws at each end
    cy = (hy0 + hy1) / 2
    for cx in (hx0 - 5.2 * K, hx1 + 5.2 * K):
        d = np.hypot(xx + 0.5 - cx, yy + 0.5 - cy) / K
        a = np.degrees(np.arctan2(yy + 0.5 - cy, xx + 0.5 - cx)) % 90
        m = (d <= 5.2) & (d > 4.0) & ((a > 12) & (a < 78))
        fr[m, :3] = grip
        fr[m, 3] = 255
        m = d <= 3.1
        t = np.clip(1 - d[m] / 3.1, 0, 1)[:, None]
        fr[m, :3] = np.array(orb[0]) * (1 - t) + np.array(orb[1]) * t
        fr[m, 3] = 255
    # the skull (c: the iron of a crown; g: a stone in it; blank: nothing)
    cx, top = W / 2, hy0 + (1 - len(skull)) * K
    for j, row in enumerate(skull):
        j -= len(skull) - len(SKULL)
        for i, ch in enumerate(row):
            x0, y0 = int(cx + (i - 5.5) * K), int(top + (j + len(skull) - len(SKULL)) * K)
            if y0 < 0 or ch == " ":
                continue
            rgb = {"X": bone, ".": black, "o": eye, "c": claw, "g": eye}[ch]
            if ch == "." and (j in (0, 1, 7, 8, 9) and i in (0, 1, 9, 10) or j == 6 and i in (0, 10)):
                continue
            shade = 1.0 - 0.05 * max(0, j) - (0.12 if i in (0, 1, 9, 10) else 0)
            fr[y0:y0 + K, x0:x0 + K, :3] = np.array(rgb) * (shade if ch == "X" else 1)
            fr[y0:y0 + K, x0:x0 + K, 3] = 255
    to_image(fr).save(out("textures", "ui", "zt", name + "_bar_frame.png"))


def necromancer_bar():
    """The Necromancer's boss bar: blue soul fire."""
    soul_bar("necromancer", 9441, back=(8, 10, 22), fire=((18, 52, 168), (104, 184, 255)), crest=(210, 234, 255),
             iron=((16, 15, 22), (66, 64, 82)), edge=(8, 8, 12), line=(44, 92, 196), claw=(92, 92, 112), grip=(58, 58, 74),
             orb=((30, 92, 226), (226, 243, 255)), bone=(206, 200, 178), eye=(116, 190, 255), black=(12, 11, 18))


def main():
    blocks()
    mobs()
    circle()
    necromancer_bar()
    print("dungeon tower art written")


if __name__ == "__main__":
    main()
