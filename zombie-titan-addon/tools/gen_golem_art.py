"""Draws the Ultima Iron Golem and its minions: geometry, skins, spawn eggs and its boss bar.

An iron golem sixteen times over (43 blocks tall), armoured in riveted plates: long arms that
reach nearly to the ground and end in fists as big as a house, a heavy brow and the great nose,
vines hanging from its shoulders and poppies growing on the left one. Behind two iron doors in its
chest is its core, a crucible of molten iron: it opens them to mend itself (ultima_golem.js). As
it is worn down it cracks, as iron golems do, and near the end the molten iron shows through.

Its right and left fists are bones of their own, so one can be missing while it flies (the fist in
flight is an entity, geometry.zt.iron_fist, and so is the lump of iron that falls from the sky).
The minions are iron golems in the four ranks every titan's minions have.

Skins use entity_emissive_alpha: pixels with a low alpha glow.

    python3 tools/gen_golem_art.py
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

IRON = ((98, 96, 94), (158, 154, 148), (208, 204, 196))
IRON_LIGHT = ((120, 118, 114), (180, 176, 168), (226, 222, 214))
IRON_DARK = ((58, 58, 60), (98, 97, 98), (142, 140, 138))
GOLD = ((112, 78, 26), (186, 138, 48), (240, 202, 104))
SEAM = (52, 50, 50)
SHINE = (236, 234, 228)
RUST_D, RUST_M, RUST_L = (92, 52, 30), (134, 78, 44), (170, 106, 62)
VINE_D, VINE_M, VINE_L = (30, 58, 22), (52, 92, 34), (86, 134, 54)
POPPY_D, POPPY_M, POPPY_L = (128, 14, 16), (206, 30, 28), (246, 78, 60)
HOT = (255, 226, 140, 4)               # molten iron, glowing (low alpha)
MOLTEN = (255, 150, 44, 8)
EMBER = (222, 74, 20, 30)
COOL = (116, 34, 16, 120)


def out(*parts):
    p = os.path.join(RP, *parts)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


# =============================================================================
# the Ultima Iron Golem
# =============================================================================
def fist_parts(g):
    g.part("fist", 7, 6, 8)
    g.part("knuckle", 1.5, 2.5, 2)
    g.part("thumb", 2, 4, 3)
    g.part("stud", 1, 1, 1)


def fist_cubes(g, x, sgn, top=8.0):
    """A closed fist hanging from a wrist at height `top`, its knuckles forward and down."""
    m = sgn > 0
    cubes = [g.cube("fist", (x - 3.5, top - 6, -4), mirror=m),
             g.cube("thumb", (x - sgn * 3.4 - 1, top - 5, -4.6), rotation=(0, 0, 6 * sgn), pivot=(x - sgn * 3.4, top - 1, -3), mirror=m)]
    for k in range(4):
        cubes.append(g.cube("knuckle", (x - 3.25 + k * 1.75, top - 6.6, -4.7), mirror=m))
        cubes.append(g.cube("stud", (x - 3 + k * 1.75, top - 3.6, -4.5), inflate=-0.15))
    return cubes


def golem_geometry():
    g = Geo("geometry.zt.ultima_golem", 128, None, 44, 48, (0, 21, 0))
    g.part("torso", 20, 13, 11)
    g.part("belly", 11, 6, 7)
    g.part("hip", 14, 4, 8)
    g.part("door", 6.5, 9, 1.5)
    g.part("lintel", 15, 2, 2)
    g.part("back", 14, 10, 2)
    g.part("core", 9, 8, 1)
    g.part("neck", 7, 3, 7)
    g.part("pauldron", 9, 6, 12)
    g.part("crest", 6, 2, 9)
    g.part("upper", 5, 11, 7)
    g.part("elbow", 6, 4, 8)
    g.part("forearm", 6, 10, 7)
    g.part("cuff", 7, 2, 8)
    fist_parts(g)
    g.part("thigh", 6.5, 8, 6)
    g.part("knee", 5, 4, 1.5)
    g.part("shin", 7, 7, 7)
    g.part("foot", 8, 3, 10)
    g.part("head", 9, 10, 9)
    g.part("brow", 10, 2, 1.5)
    g.part("nose", 2.5, 5, 2.5)
    g.part("bolt", 1.5, 3, 3)
    g.part("plate", 9.6, 2, 9.6)
    g.part("eye", 2, 1.4, 0.4)
    g.part("eye_hot", 2, 1.4, 0.4)
    g.part("rivet", 1, 1, 0.6)
    g.part("vine_a", 9, 13, 0)
    g.part("vine_b", 6, 17, 0)
    g.part("vine_c", 10, 9, 0)
    g.part("poppy", 4, 5, 0)

    g.bone("root", pivot=(0, 0, 0))
    g.bone("waist", "root", (0, 16, 0), cubes=[g.cube("hip", (-7, 14, -4)), g.cube("belly", (-5.5, 17, -3.5))])
    torso = [g.cube("torso", (-10, 21.5, -5.5)), g.cube("back", (-7, 23, 5)), g.cube("lintel", (-7.5, 32, -6.6)),
             g.cube("neck", (-3.5, 33.5, -4.5))]
    for x in (-8.6, 7.6):
        for y in (22.4, 32.6):
            torso.append(g.cube("rivet", (x, y, -5.9)))
    g.bone("torso", "waist", (0, 21, 0), cubes=torso)
    # its core, and the doors that shut it in
    g.bone("core", "torso", (0, 27, -5.5), cubes=[g.cube("core", (-4.5, 23.2, -5.8))])
    for name, sgn in (("doorR", -1), ("doorL", 1)):
        x0 = -6.5 if sgn < 0 else 0
        g.bone(name, "torso", (6.5 * sgn, 27, -5.6), cubes=[
            g.cube("door", (x0, 22.8, -7.2), mirror=sgn > 0), g.cube("rivet", (5 * sgn - 0.5, 24, -7.6)), g.cube("rivet", (5 * sgn - 0.5, 29.6, -7.6))])
    g.bone("vines", "torso", (0, 34, 6), cubes=[
        g.cube("vine_c", (-8, 24.6, 7.1)), g.cube("vine_c", (-1, 23.4, 7.2), mirror=True)])
    # the head: a slab of a face, all brow and nose
    g.bone("head", "torso", (0, 35, -2), cubes=[
        g.cube("head", (-4.5, 35, -7)), g.cube("plate", (-4.8, 43.4, -7.3)), g.cube("brow", (-5, 40.6, -8)), g.cube("nose", (-1.25, 36.2, -9.4)),
        g.cube("bolt", (-6, 38, -4)), g.cube("bolt", (4.5, 38, -4), mirror=True)])
    g.bone("eyes", "head", (0, 39.5, -7), cubes=[g.cube("eye", (-3.6, 38.8, -7.25)), g.cube("eye", (1.6, 38.8, -7.25))])
    g.bone("eyes_hot", "head", (0, 39.5, -7), cubes=[g.cube("eye_hot", (-3.6, 38.8, -7.3)), g.cube("eye_hot", (1.6, 38.8, -7.3))])
    for name, sgn in (("right", -1), ("left", 1)):
        x = sgn * 13
        m = sgn > 0
        # (a pauldron like a slab of the wall of a fort, sloping off the shoulder)
        g.bone(name + "Arm", "torso", (sgn * 11, 31.5, 0), cubes=[
            g.cube("upper", (x - 2.5, 21, -3.5), mirror=m),
            g.cube("pauldron", (x - 4.5 + sgn * 0.6, 29.6, -6), rotation=(0, 0, 9 * sgn), pivot=(sgn * 11, 31.5, 0), mirror=m),
            g.cube("crest", (x - 3 + sgn * 0.6, 35.2, -4.5), rotation=(0, 0, 9 * sgn), pivot=(sgn * 11, 31.5, 0), mirror=m)])
        g.bone(name + "Forearm", name + "Arm", (x, 20.5, 0), cubes=[
            g.cube("elbow", (x - 3, 18.6, -4), mirror=m), g.cube("forearm", (x - 3, 9.4, -3.5), mirror=m), g.cube("cuff", (x - 3.5, 8.4, -4), mirror=m)])
        g.bone(name + "Fist", name + "Forearm", (x, 8.6, 0), cubes=fist_cubes(g, x, sgn, 8.6))
        hip = sgn * 4.2
        g.bone(name + "Leg", "root", (hip, 15.5, 0), cubes=[g.cube("thigh", (hip - 3.25, 8.4, -3), mirror=m)])
        g.bone(name + "Shin", name + "Leg", (hip, 9, 0), cubes=[
            g.cube("shin", (hip - 3.5, 2.4, -3.5), mirror=m), g.cube("knee", (hip - 2.5, 7.2, -4.4), mirror=m),
            g.cube("foot", (hip - 4, 0, -5.6), mirror=m)])
    g.bone("vineR", "rightArm", (-13, 30, -6), cubes=[
        g.cube("vine_a", (-17.4, 17.6, -6.1)), g.cube("vine_b", (-17.2, 13.4, 6.1))])
    g.bone("vineL", "leftArm", (13, 30, 6), cubes=[g.cube("vine_b", (10.6, 13.6, -6.1), mirror=True), g.cube("vine_a", (9.6, 17.8, 6.1), mirror=True)])
    # poppies, on the shoulder the birds never sit on
    flowers = []
    for k, (fx, fz, turn) in enumerate(((11.6, -2.6, 20), (14.6, 0.6, -35), (12.8, 3.0, 65), (15.6, -2.8, 80))):
        for a in (0, 90):
            flowers.append(g.cube("poppy", (fx - 2, 36.0 - 0.5 * (fx > 14), fz), rotation=(0, turn + a, 0), pivot=(fx, 36, fz)))
    g.bone("poppies", "leftArm", (13, 36.5, 0), cubes=flowers)
    return g


def rust_and_moss(c, p, rng, x, y, w, h, side, S, rust=0.5, moss=0.4):
    """What the years have done to a plate: rust running down it, moss in its corners."""
    if side in ("top", "bottom") or h < 8:
        return
    for _ in range(int(rng.integers(0, 1 + int(w / (5 * S) * 2 * rust + 1)))):
        xx, yy, n = x + int(rng.integers(0, w)), y + int(rng.integers(0, h * 0.7)), int(rng.integers(S, max(S + 1, h * 0.5)))
        for k in range(n):
            if yy + k < y + h:
                c.blend_px(xx, yy + k, RUST_M if k < n * 0.3 else RUST_D, 0.75 * (1 - k / n) + 0.1)
                if k < n * 0.4 and xx + 1 < x + w:
                    c.blend_px(xx + 1, yy + k, RUST_L, 0.35)
    if rng.random() < moss:
        cx = x if rng.random() < 0.5 else x + w - 1
        for _ in range(int(9 * S)):
            a, b = cx + (1 if cx == x else -1) * abs(int(rng.normal(0, 1.7 * S))), y + h - 1 - abs(int(rng.normal(0, 1.4 * S)))
            if x <= a < x + w and y <= b < y + h:
                c.px(a, b, (VINE_D, VINE_M, VINE_L)[int(rng.integers(0, 3))])


def plate_face(c, p, rng, rect, side, S, tone, seams=(), rivets=True, edge=0.24, brushed=True):
    """A riveted iron plate: brushed metal, a bright upper edge and a dark lower one, seams and rivets."""
    x, y, w, h = (int(round(v)) for v in rect)
    if w < 1 or h < 1:
        return
    p.material(x, y, w, h, *tone, contrast=0.62, grain=0.16)
    if brushed and side not in ("top", "bottom"):
        for yy in range(y, y + h):                                        # the grain of rolled iron
            c.a[yy, x:x + w, :3] *= 1 + 0.05 * math.sin(yy * 2.1 + x) + (0.03 if (yy - y) % 3 == 0 else 0)
        p.vertical_gradient(x, y, w, h, 1.06, 0.86)
    p.shade_edges(x, y, w, h, edge)
    if w > 3 and h > 3:
        c.rect(x, y, w, 1, tuple(min(255, v + 22) for v in tone[2]))
        c.rect(x, y + h - 1, w, 1, tuple(int(v * 0.62) for v in tone[0]))
    for kind, at in seams:
        k = int(round(at * S))
        if kind == "h" and 0 < k < h - 1:
            c.rect(x, y + k, w, 1, SEAM)
            c.rect(x, y + k + 1, w, 1, tuple(min(255, v + 14) for v in tone[2]))
        elif kind == "v" and 0 < k < w - 1:
            c.rect(x + k, y, 1, h, SEAM)
            c.rect(x + k + 1, y, 1, h, tuple(min(255, v + 14) for v in tone[2]))
    if rivets and min(w, h) >= 5 * S:
        for a in (x + S, x + w - 2 * S):
            for b in (y + S, y + h - 2 * S):
                c.rect(a, b, S // 2 + 1, S // 2 + 1, SEAM)
                c.rect(a, b, S // 2, S // 2, SHINE)


def crack(c, rng, x, y, w, h, S, colors, length):
    """One crack across a face: a walk that forks, dark (or molten) down its middle."""
    a, b = x + rng.uniform(0.1, 0.9) * w, y + rng.uniform(0.0, 0.6) * h
    ang = rng.uniform(0.2, math.pi - 0.2)
    paths = [(a, b, ang, length)]
    while paths:
        a, b, ang, n = paths.pop()
        while n > 0:
            for i, col in enumerate(colors):
                spread = len(colors) - 1 - i
                for dx in range(-spread, spread + 1):
                    if x <= a + dx < x + w and y <= b < y + h:
                        c.px(a + dx, b, col)
            a += math.cos(ang)
            b += math.sin(ang)
            ang += rng.normal(0, 0.42)
            n -= 1
            if rng.random() < 0.05 and n > 5 and len(paths) < 3:
                paths.append((a, b, ang + rng.choice((-1, 1)) * rng.uniform(0.6, 1.1), n * 0.6))


def vine_skin(c, g, part, S, seed):
    rng = np.random.default_rng(seed)
    for side in ("front", "back"):
        x, y, w, h = (int(v) for v in g.faces(part, S)[side])
        c.rect(x, y, w, h, CLEAR)
        for _ in range(int(w / S * 0.8)):
            xx, n = x + int(rng.integers(1, w - 1)), int(rng.uniform(0.45, 1.0) * h)
            for k in range(n):
                if rng.random() < 0.28:
                    xx += int(rng.choice((-1, 1)))
                xx = max(x, min(x + w - 1, xx))
                c.px(xx, y + k, VINE_D)
                if k % 3 == 0:                                            # leaves, in pairs down the stem
                    for sgn in (-1, 1):
                        size = 2 if rng.random() < 0.7 else 1
                        for u in range(1, size + 2):
                            for v in range(size):
                                if x <= xx + sgn * u < x + w and y + k + v < y + h and rng.random() < 0.86:
                                    c.px(xx + sgn * u, y + k + v, VINE_L if v == 0 and rng.random() < 0.5 else VINE_M)


def poppy_skin(c, g, S):
    for side in ("front", "back"):
        x, y, w, h = (int(v) for v in g.faces("poppy", S)[side])
        c.rect(x, y, w, h, CLEAR)
        cx = x + w // 2
        c.rect(cx - 1, y + h // 2, 2, h - h // 2, VINE_M)
        c.rect(cx + 1, y + h - 5, 3, 2, VINE_L)
        c.rect(cx - 4, y + h - 8, 3, 2, VINE_L)
        r = w * 0.36
        for yy in range(h):
            for xx in range(w):
                d = math.hypot(xx + 0.5 - w / 2, (yy + 0.5 - h * 0.3) * 1.15)
                if d < r:
                    c.px(x + xx, y + yy, (24, 18, 22) if d < r * 0.26 else POPPY_L if yy < h * 0.24 else POPPY_M if d < r * 0.8 else POPPY_D)


def golem_texture(g, stage):
    """stage 0: whole; 1: cracked; 2: badly cracked; 3: molten iron shows through."""
    S = 4
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9901)
    rng = np.random.default_rng(9902)
    look = {
        "torso": (IRON, (("h", 6.5),)), "belly": (IRON_DARK, (("h", 1.5), ("h", 3), ("h", 4.5))), "hip": (IRON, ()), "door": (IRON_LIGHT, ()),
        "lintel": (IRON_LIGHT, ()), "back": (IRON_LIGHT, (("h", 5), ("v", 7))), "neck": (IRON_DARK, (("h", 1), ("h", 2))),
        "pauldron": (IRON_LIGHT, (("h", 3.2),)), "crest": (GOLD, ()), "upper": (IRON, (("h", 7),)), "elbow": (IRON_DARK, ()), "forearm": (IRON, (("h", 5),)),
        "cuff": (GOLD, ()), "fist": (IRON_LIGHT, (("h", 3),)), "knuckle": (IRON_LIGHT, ()), "thumb": (IRON, ()), "stud": (GOLD, ()),
        "thigh": (IRON, ()), "knee": (IRON_LIGHT, ()), "shin": (IRON, (("h", 3.5),)), "foot": (IRON_LIGHT, ()), "head": (IRON, ()),
        "brow": (IRON_DARK, ()), "nose": (IRON_LIGHT, ()), "bolt": (GOLD, ()), "plate": (IRON_LIGHT, ()), "rivet": (GOLD, ()),
    }
    clean = ("head", "nose", "brow", "plate", "knuckle", "thumb", "door", "knee")   # (it keeps its face and its hands clean)
    for part, (tone, seams) in look.items():
        for side, rect in g.faces(part, S).items():
            plate_face(c, p, rng, rect, side, S, tone, seams if side not in ("top", "bottom") else (), rivets=part not in ("head", "nose"))
            if tone is not GOLD and part not in clean:
                rust_and_moss(c, p, rng, *(int(v) for v in rect), side, S, 0.7 if part in ("shin", "foot", "forearm", "hip") else 0.35,
                              0.75 if part in ("foot", "shin", "torso", "pauldron") else 0.3)
    # the face: deep sockets under the brow, and a seam where a mouth would be
    x, y, w, h = (int(v) for v in g.faces("head", S)["front"])
    for ex in (x + 3, x + w - 13):
        c.rect(ex, y + 17, 10, 8, (26, 24, 26))
    c.rect(x + 6, y + h - 7, w - 12, 1, SEAM)
    # the poppy cut into its breast, half on either door
    x, y, w, h = (int(v) for v in g.faces("door", S)["front"])
    for yy in range(h):
        for xx in range(w):
            # (the right door's outer edge is on the left: the flower's middle is its right edge)
            dx, dy = (w - xx - 0.5), (yy + 0.5 - h * 0.44)
            r, a = math.hypot(dx, dy), math.atan2(dy, dx)
            petal = 10.5 + 2.6 * abs(math.cos(a * 2))
            if r < 3:
                c.px(x + xx, y + yy, (40, 34, 36))
            elif r < petal:
                c.px(x + xx, y + yy, POPPY_L if r > petal - 2 and dy < 0 else POPPY_M if r > 5 else POPPY_D)
            elif r < petal + 1.4:
                c.px(x + xx, y + yy, SEAM)
            elif dx < 1.6 and dy > 0:
                c.px(x + xx, y + yy, VINE_M)
    # behind them, the core: molten iron in a black crucible
    for side, rect in g.faces("core", S).items():
        x, y, w, h = (int(v) for v in rect)
        c.rect(x, y, w, h, (24, 20, 20))
        if side == "front":
            n = fbm(w, h, 9907, cell=9, octaves=3)
            for yy in range(h):
                for xx in range(w):
                    d = max(abs(xx + 0.5 - w / 2) / (w / 2), abs(yy + 0.5 - h / 2) / (h / 2))
                    if d < 0.82:
                        v = n[yy, xx] + 0.26 * (0.7 - d)
                        c.px(x + xx, y + yy, HOT if v > 0.62 else MOLTEN if v > 0.47 else EMBER if v > 0.36 else COOL)
    for side, rect in g.faces("eye", S).items():
        c.rect(*rect, (212, 126, 52, 90))
    for side, (x, y, w, h) in g.faces("eye_hot", S).items():
        c.rect(x, y, w, h, (255, 58, 30, 6))
        if side == "front":
            c.rect(x + w / 2 - 2, y + 1, 4, max(1, h - 2), (255, 220, 170, 3))
    for k, part in enumerate(("vine_a", "vine_b", "vine_c")):
        vine_skin(c, g, part, S, 9910 + k)
    poppy_skin(c, g, S)
    # the cracks: the same ones on every skin, more of them each time
    if stage:
        big = ("torso", "pauldron", "forearm", "upper", "fist", "thigh", "shin", "head", "back", "belly", "foot", "door", "hip")
        rng2 = np.random.default_rng(9931)
        for pass_ in range(stage):
            for part in big:
                for side, rect in g.faces(part, S).items():
                    x, y, w, h = (int(v) for v in rect)
                    if side == "bottom" or min(w, h) < 3 * S or (part == "door" and pass_ == 0):
                        continue
                    if rng2.random() < (0.55, 0.7, 0.85)[pass_]:
                        dark = ((70, 66, 64), (22, 20, 22))
                        hot = (COOL, EMBER, MOLTEN) if stage == 3 else dark
                        crack(c, rng2, x, y, w, h, S, hot, int(max(w, h) * (0.55, 0.75, 0.95)[pass_]))
    return c


# =============================================================================
# the fist in flight, and the iron that falls
# =============================================================================
def fist_geometry():
    """The right fist, wrist behind it, flying knuckles first (north): its middle three units up, in the middle of what can be hit."""
    g = Geo("geometry.zt.iron_fist", 64, None, 14, 14, (0, 3, 0))
    fist_parts(g)
    g.part("cuff", 7, 2, 8)
    g.part("flame", 5, 5, 0)
    # (as it hangs from the arm, then turned so the knuckles lead)
    g.bone("all", pivot=(0, 3, 0))
    g.bone("fist", "all", (0, 3, 0), rotation=(-90, 0, 0), cubes=fist_cubes(g, 0, -1, 6) + [g.cube("cuff", (-3.5, 5.8, -4))])
    g.bone("fire", "all", (0, 3, 5), cubes=[g.cube("flame", (-2.5, 0.5, 5.4)), g.cube("flame", (-2.5, 0.5, 6.4), rotation=(0, 0, 45), pivot=(0, 3, 6.4))])
    return g


def fist_texture(g):
    S = 4
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9901)
    rng = np.random.default_rng(9942)
    for part, tone in (("fist", IRON_LIGHT), ("knuckle", IRON_LIGHT), ("thumb", IRON), ("stud", GOLD), ("cuff", GOLD)):
        for side, rect in g.faces(part, S).items():
            plate_face(c, p, rng, rect, side, S, tone, (("h", 3),) if part == "fist" else ())
    for side in ("front", "back"):
        x, y, w, h = (int(v) for v in g.faces("flame", S)[side])
        for yy in range(h):
            for xx in range(w):
                a = math.atan2(yy + 0.5 - h / 2, xx + 0.5 - w / 2)
                d = math.hypot(xx + 0.5 - w / 2, yy + 0.5 - h / 2) / (w / 2 * (0.78 + 0.2 * math.sin(a * 5)))
                if d < 1:
                    c.px(x + xx, y + yy, HOT if d < 0.4 else MOLTEN if d < 0.72 else EMBER)
    return c


def lump_geometry():
    """A block of iron, three blocks across as it falls (drawn 16 times over: three units)."""
    g = Geo("geometry.zt.iron_lump", 32, None, 5, 5, (0, 1.5, 0))
    g.part("lump", 3, 3, 3)
    g.part("shard", 1.4, 1.4, 1.4)
    g.bone("all", pivot=(0, 1.5, 0), cubes=[
        g.cube("lump", (-1.5, 0, -1.5)), g.cube("shard", (0.7, 2.2, -1.9), rotation=(20, 30, 10), pivot=(1.4, 2.9, -1.2)),
        g.cube("shard", (-2.1, -0.3, 0.4), rotation=(-15, 20, 35), pivot=(-1.4, 0.4, 1.1))])
    return g


def lump_texture(g):
    S = 8
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9951)
    rng = np.random.default_rng(9952)
    for part in ("lump", "shard"):
        for side, rect in g.faces(part, S).items():
            plate_face(c, p, rng, rect, side, S, IRON_LIGHT, (("h", 1), ("h", 2)) if part == "lump" and side not in ("top", "bottom") else (), rivets=False)
            x, y, w, h = (int(v) for v in rect)
            crack(c, rng, x, y, w, h, S, (COOL, EMBER, MOLTEN), int(w * 0.8))
    return c


# =============================================================================
# the minions: iron golems, in the four ranks
# =============================================================================
def minion_geometry():
    """An iron golem (2.7 blocks). The ranks' own pieces are bones the render controller shows or hides."""
    g = Geo("geometry.zt.iron_golem_minion", 128, None, 4, 4, (0, 1.5, 0))
    g.part("body", 18, 12, 11)
    g.part("belly", 10, 6, 7)
    g.part("head", 8, 10, 8)
    g.part("nose", 2, 4, 2)
    g.part("brow", 9, 2, 1)
    g.part("arm", 4, 24, 6)
    g.part("hand", 5, 7, 7)
    g.part("leg", 6, 13, 5)
    g.part("foot", 6.6, 4, 7)
    g.part("shoulder", 6, 4, 8)
    g.part("spike", 1, 4, 1)
    g.part("band", 9, 2, 9)
    g.part("point", 1, 3, 1)
    g.part("bloom", 5, 5, 1)
    g.part("vine", 7, 11, 0)
    g.bone("root", pivot=(0, 0, 0))
    g.bone("body", "root", (0, 16, 0), cubes=[g.cube("body", (-9, 21, -6)), g.cube("belly", (-5, 15.4, -3.5)),
                                             g.cube("vine", (1.5, 20.4, 5.1)), g.cube("vine", (-9.4, 18.8, -6.1))])
    g.bone("head", "body", (0, 32, -2), cubes=[g.cube("head", (-4, 33, -7.5)), g.cube("nose", (-1, 33.4, -9.4)), g.cube("brow", (-4.5, 38, -8.2))])
    for name, sgn in (("rightArm", -1), ("leftArm", 1)):
        x = 11 * sgn
        g.bone(name, "body", (9.6 * sgn, 31, 0), cubes=[g.cube("arm", (x - 2, 9.6, -3), mirror=sgn > 0), g.cube("hand", (x - 2.5, 3.4, -3.5), mirror=sgn > 0)])
        hip = 4.2 * sgn
        g.bone(name.replace("Arm", "Leg"), "root", (hip, 15, 0), cubes=[g.cube("leg", (hip - 3, 3, -2.5), mirror=sgn > 0), g.cube("foot", (hip - 3.3, 0, -4), mirror=sgn > 0)])
    # a priest wears a poppy on its breast and a gold band round its brow
    g.bone("priest", "body", (0, 28, -6), cubes=[g.cube("bloom", (-2.5, 25.4, -6.8))])
    g.bone("priest_head", "head", (0, 41, -3.5), cubes=[g.cube("band", (-4.5, 41, -8))])
    # a zealot has spikes on its shoulders
    spikes = []
    for sgn in (-1, 1):
        for z in (-2.5, 0, 2.5):
            spikes.append(g.cube("spike", (sgn * 10.6 - 0.5, 33, z - 0.5), rotation=(0, 0, 24 * sgn), pivot=(sgn * 10.6, 33, z)))
    g.bone("zealot", "body", (0, 32, 0), cubes=spikes)
    # a templar has shoulder plates and a crown
    crown = [g.cube("band", (-4.5, 41, -8))]
    for k in range(3):
        crown += [g.cube("point", (-4.3 + k * 3.8, 42.6, -7.9)), g.cube("point", (-4.3 + k * 3.8, 42.6, -0.1))]
    g.bone("templar", "body", (0, 32, 0), cubes=[g.cube("shoulder", (sgn * 11.6 - 3, 31, -4), rotation=(0, 0, 10 * sgn), pivot=(sgn * 9, 32, 0), mirror=sgn > 0) for sgn in (-1, 1)])
    g.bone("templar_head", "head", (0, 41, -3.5), cubes=crown)
    return g


RANKS = {
    # iron, trim, eyes, cracks
    "loyalist": (IRON, IRON_DARK, (206, 60, 40, 40), None),
    "priest": (((150, 146, 136), (202, 196, 184), (240, 236, 226)), GOLD, (255, 214, 96, 14), None),
    "zealot": (((86, 58, 48), (138, 100, 82), (190, 150, 126)), RUST_L and ((92, 40, 24), (150, 66, 36), (204, 106, 58)), (255, 120, 30, 8), (COOL, EMBER, MOLTEN)),
    "templar": (((34, 34, 42), (62, 62, 74), (104, 104, 120)), GOLD, (120, 200, 255, 8), None),
}


def minion_texture(g, rank):
    S = 2
    tone, trim, eye, cracks = RANKS[rank]
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9961)
    rng = np.random.default_rng(9962)
    for part in ("body", "belly", "head", "nose", "arm", "leg", "hand", "foot", "brow", "shoulder", "spike", "band", "point"):
        t = trim if part in ("band", "point", "shoulder", "spike", "brow") else tone
        for side, rect in g.faces(part, S).items():
            x, y, w, h = (int(v) for v in rect)
            if w < 1 or h < 1:
                continue
            plate_face(c, p, rng, rect, side, S, t, (("h", 6),) if part == "body" and side not in ("top", "bottom") else (), rivets=part in ("body", "hand"))
            if rank in ("loyalist", "zealot") and t is tone:
                rust_and_moss(c, p, rng, x, y, w, h, side, S, 0.5, 0.35)
            if cracks and part in ("body", "arm", "leg", "head") and side not in ("top", "bottom"):
                crack(c, rng, x, y, w, h, S, cracks, int(max(w, h) * 0.8))
    if rank == "templar":                                                 # gold runs round its hands and feet
        for part in ("hand", "foot"):
            for side, (x, y, w, h) in g.faces(part, S).items():
                if side not in ("top", "bottom"):
                    c.rect(x, y, w, 2, GOLD[2])
                    c.rect(x, y + 2, w, 1, GOLD[0])
    x, y, w, h = (int(v) for v in g.faces("head", S)["front"])
    for ex in (x + 2, x + w - 6):
        c.rect(ex, y + 9, 4, 4, (24, 22, 24))
        c.rect(ex + 1, y + 10, 2, 2, eye)
    c.rect(x + 3, y + h - 3, w - 6, 1, SEAM)
    for side, rect in g.faces("bloom", S).items():
        c.rect(*rect, POPPY_D)
    x, y, w, h = (int(v) for v in g.faces("bloom", S)["front"])
    for yy in range(h):
        for xx in range(w):
            dx, dy = xx + 0.5 - w / 2, yy + 0.5 - h / 2
            r, a = math.hypot(dx, dy), math.atan2(dy, dx)
            c.px(x + xx, y + yy, (30, 22, 26) if r < 1.3 else POPPY_L if r < 3 + abs(math.cos(a * 2)) * 1.6 else GOLD[1])
    vine_skin(c, g, "vine", S, 9970)
    if rank in ("priest", "templar"):
        for side in ("front", "back"):
            c.rect(*g.faces("vine", S)[side], CLEAR)
    return c


# =============================================================================
# spawn eggs, and the boss bar
# =============================================================================
def egg(path, base, spots, seed):
    """A 16 by 16 egg, as the game draws them: shaded, spotted, with a dark rim."""
    c = Canvas(16, 16, CLEAR)
    rng = np.random.default_rng(seed)
    for yy in range(16):
        for xx in range(16):
            dy = (yy + 0.5 - 8.6) / 7.2
            half = 5.6 * math.sqrt(max(0.0, 1 - dy * dy)) * (1.0 if dy > 0 else 0.86 + 0.14 * (1 + dy))
            d = abs(xx + 0.5 - 8)
            if d > half or half <= 0:
                continue
            light = 1.12 - 0.34 * ((xx - 4) / 9) - 0.22 * (yy / 15)
            col = tuple(min(255, v * light) for v in base)
            c.px(xx, yy, tuple(v * 0.5 for v in base) if d > half - 1 or yy in (1, 15) else col)
    for k in range(9):
        a, b = 4 + int(rng.integers(0, 8)), 3 + int(rng.integers(0, 11))
        for dx, dy in ((0, 0), (1, 0), (0, 1)) if k % 2 else ((0, 0),):
            if c.get(min(15, a + dx), min(15, b + dy))[3] and c.get(min(15, a + dx), min(15, b + dy))[:3].sum() > sum(base) * 0.62:
                c.px(a + dx, b + dy, spots[k % len(spots)])
    c.save(path)


def golem_bar():
    """The boss bar: molten iron in a riveted trough, a poppy over it, vines at the ends."""
    bar_back("golem", (18, 14, 14))
    n = fbm(BAR_W * K, BAR_H * K, 9981, cell=10, octaves=3)
    arr = np.zeros((BAR_H * K, BAR_W * K, 4))
    for yy in range(BAR_H * K):
        k = yy / (BAR_H * K - 1)
        for xx in range(BAR_W * K):
            v = n[yy, xx] + 0.22 * (1 - abs(k - 0.4) * 2)
            a, b, t = ((150, 40, 14), (240, 116, 30), min(1, v / 0.55)) if v < 0.55 else ((240, 116, 30), (255, 224, 130), min(1, (v - 0.55) / 0.3))
            arr[yy, xx] = [*(a[i] + (b[i] - a[i]) * t for i in range(3)), 255]
    arr[:K, :, :3] = np.minimum(255, arr[:K, :, :3] * 1.18 + 20)
    arr[-K:, :, :3] *= 0.62
    to_image(arr).save(out("textures", "ui", "zt", "golem_bar_fill.png"))
    c = Canvas(FRAME_W * K, FRAME_H * K, CLEAR)
    p = Painter(c, 9982)
    rng = np.random.default_rng(9983)
    x0, y0, w, h = HX0 * K, HY0 * K, BAR_W * K, BAR_H * K
    t = 3 * K                                                             # how thick the trough's wall is
    for x, y, ww, hh in ((x0 - t, y0 - t, w + 2 * t, t), (x0 - t, y0 + h, w + 2 * t, t), (x0 - t, y0, t, h), (x0 + w, y0, t, h)):
        p.material(x, y, ww, hh, *IRON, contrast=0.6)
    c.rect(x0 - t, y0 - t, w + 2 * t, 1, SHINE)
    c.rect(x0 - t, y0 + h + t - 1, w + 2 * t, 1, SEAM)
    c.rect(x0 - 1, y0 - 1, w + 2, 1, SEAM)
    c.rect(x0 - 1, y0 + h, w + 2, 1, SHINE)
    for xx in range(int(x0), int(x0 + w), 13 * K):
        for yy in (y0 - t + K, y0 + h + K):
            c.rect(xx + 5 * K, yy, K, K, SHINE)
            c.rect(xx + 5 * K, yy + K - 1, K, 1, SEAM)
    for sgn, ex in ((-1, x0 - t - 4 * K), (1, x0 + w + t - 2 * K)):       # fists at the ends
        fy = y0 - t - K
        fh = h + 2 * t + 2 * K
        p.material(ex, fy, 6 * K, fh, *IRON_LIGHT, contrast=0.6)
        p.shade_edges(ex, fy, 6 * K, fh, 0.4)
        for k in range(1, 4):
            c.rect(ex, fy + k * fh / 4, 6 * K, 1, SEAM)
        c.rect(ex if sgn > 0 else ex + 5 * K, fy, K, fh, GOLD[1])
    for xx in range(int(x0), int(x0 + w)):                                # vines along the foot of it
        if rng.random() < 0.12:
            for k in range(int(rng.integers(2, 4 * K))):
                c.px(xx + int(rng.integers(-1, 2)), y0 + h + t - 2 + k, (VINE_D, VINE_M, VINE_L)[int(rng.integers(0, 3))])
    cx, cy, r = c.w / 2, y0 - t - 2 * K, 6.2 * K                          # and a poppy, in the middle of the top
    for yy in range(c.h):
        for xx in range(c.w):
            dx, dy = xx + 0.5 - cx, yy + 0.5 - cy
            d, a = math.hypot(dx, dy), math.atan2(dy, dx)
            petal = r * (0.8 + 0.2 * abs(math.cos(a * 2)))
            if d < petal:
                c.px(xx, yy, (26, 20, 24) if d < r * 0.24 else POPPY_D if d > petal - 1.4 else POPPY_L if dy < -d * 0.4 else POPPY_M)
    c.save(out("textures", "ui", "zt", "golem_bar_frame.png"))


def main():
    g, f, lump, m = golem_geometry(), fist_geometry(), lump_geometry(), minion_geometry()
    for stage in range(4):
        golem_texture(g, stage).save(out("textures", "entity", "ultima_golem", "golem_%d.png" % stage))
    fist_texture(f).save(out("textures", "entity", "ultima_golem", "fist.png"))
    lump_texture(lump).save(out("textures", "entity", "ultima_golem", "lump.png"))
    for rank in RANKS:
        minion_texture(m, rank).save(out("textures", "entity", "iron_golem_minion", rank + ".png"))
    with open(out("models", "entity", "ultima_golem.geo.json"), "w") as fh:
        json.dump(geometry_file(g, f, lump, m), fh, indent="\t")
        fh.write("\n")
    egg(out("textures", "items", "zt_ultima_iron_golem_egg.png"), (190, 186, 178), ((206, 30, 28), (255, 160, 50), (86, 134, 54)), 9991)
    egg(out("textures", "items", "zt_iron_golem_minion_egg.png"), (166, 162, 156), ((92, 90, 90), (86, 134, 54)), 9992)
    golem_bar()
    print("golem art written (skin %d by %d)" % (g.tw * 4, g.th * 4))


if __name__ == "__main__":
    main()
