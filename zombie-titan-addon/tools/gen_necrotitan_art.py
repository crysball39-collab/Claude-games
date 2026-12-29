"""Draws the Necromancer Titan and what's his: geometry, skins, spawn eggs and his boss bar.

The Necromancer sixteen times over and then some: 49 blocks to the top of his hood, 55 with his horns, and
his staff's orb floats higher still. He has no legs: his robe hangs over the ground, torn at the hem. Under
it he's bones, and between his ribs burns what he has taken from everyone he ever raised. A ring of signs
turns behind his head. His right hand is closed round his staff; his left is free, and grasps. Both turn at
the wrist, so that a staff can lie across a palm whichever way his arm goes.

Also here: the hand that comes up out of the ground (geometry.zt.grave_hand), the obelisks he's shielded by
(geometry.zt.soul_obelisk), his beam (geometry.zt.soul_beam), and his acolytes, small necromancers in the
four ranks every titan's minions have. His orbs are the Necromancer's own (geometry.zt.blue_orb), larger.

Skins use entity_emissive_alpha: pixels with a low alpha glow.

    python3 tools/gen_necrotitan_art.py
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from geobuild import Geo, geometry_file  # noqa: E402
from gen_golem_art import egg  # noqa: E402
from gen_tower_art import GLOW, GLOW_DIM, GLOW_HOT, GLOW_SOFT, ROBE, ROBE_EDGE, SIGNS, STAFF, halo_skin, orb_geometry, orb_skin, orb_texture, soul_bar  # noqa: E402
from preview import bone_rot_matrix  # noqa: E402
from texlib import Canvas, Painter, fbm  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)
BLACK = (6, 5, 10)
BONE = ((104, 98, 84), (160, 153, 131), (212, 205, 182))
BONE_OLD = ((78, 72, 62), (124, 116, 98), (170, 161, 138))
CLOTH = ((22, 20, 36), (36, 32, 54), (56, 50, 80))         # the mantle, a shade lighter than the robe
STOLE = ((20, 23, 44), (30, 36, 66), (46, 54, 92))
TRIM = ((86, 82, 108), (128, 124, 156), (176, 172, 204))
LEATHER = ((34, 26, 22), (54, 42, 34), (80, 64, 50))
STONE = ((15, 15, 22), (28, 28, 38), (46, 47, 62))


def out(*parts):
    p = os.path.join(RP, *parts)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


# =============================================================================
# the Necromancer Titan
# =============================================================================
# his staff: where its axis runs (against his palm), where his fist closes on it, its foot, and its orb's middle. It's
# modeled upright beside his hand; his animations lay it across his palm (gen_necrotitan_anims.py: hold)
STAFF_X, STAFF_Z, GRIP, FOOT, ORB_Y = -11.3, 0.0, 15.0, -4.0, 48.0


def leaning(ux, uz, deg):
    """The rotation that leans something upright toward a direction seen from above."""
    # (turned about X first, then about Z: what's left to lean by the second is measured from where the first one leaves it)
    v = np.array([ux * math.sin(math.radians(deg)), math.cos(math.radians(deg)), uz * math.sin(math.radians(deg))])
    return (-math.degrees(math.asin(max(-1, min(1, v[2])))), 0, math.degrees(math.atan2(v[0], v[1])))


def along(foot, rotation, n):
    """Where something upright, `n` long, ends once it's turned."""
    v = bone_rot_matrix(rotation) @ np.array([0, n, 0, 1])
    return (foot[0] - v[0], foot[1] + v[1], foot[2] + v[2])


def titan_geometry():
    g = Geo("geometry.zt.necromancer_titan", 128, None, 64, 68, (0, 30, 0))
    g.part("hem", 24, 8, 19)
    g.part("orb", 7, 7, 7)
    g.part("skirt", 19, 8, 14)
    g.part("halo", 10, 10, 10)
    g.part("waist", 14, 7, 10.5)
    g.part("mantle", 25, 4.4, 14)
    g.part("skull", 8, 7.4, 8)
    g.part("chest", 14, 13, 8.5)
    g.part("cape_low", 21, 4, 11.5)
    g.part("hood", 11.6, 11.6, 10.6)
    g.part("shade", 10.4, 10.4, 5)
    g.part("bell", 9.0, 8.6, 9.0)
    g.part("belt", 15, 2.6, 12)
    g.part("ring", 31, 31, 0)
    g.part("cape", 24, 17, 1)
    g.part("train", 24, 17, 1)
    g.part("sleeve", 6.4, 10.5, 6.4)
    g.part("inside", 8.4, 0.6, 8.4)
    g.part("wrist", 2.8, 3.6, 2.6)
    g.part("hand", 2.6, 4.6, 4.8)
    g.part("trophy", 4.4, 4.2, 4.6)
    g.part("peak", 8, 4.6, 7)
    g.part("tail", 4.4, 3.6, 7)
    g.part("shaft", 1.6, 24, 1.6)
    g.part("rib", 5.6, 1.1, 1.1)
    g.part("heart", 9, 10, 0.4)
    g.part("sternum", 1.6, 10.4, 1.2)
    g.part("stole", 3.6, 25, 0.6)
    g.part("lining", 1, 9.4, 3)
    g.part("lining_top", 9.6, 1, 3)
    g.part("jaw", 6, 2.4, 5)
    g.part("horn_a", 2.6, 6.4, 2.6)
    g.part("horn_b", 2.0, 6.4, 2.0)
    g.part("horn_c", 1.2, 6.0, 1.2)
    g.part("spike", 2, 8.6, 2)
    g.part("point", 1.2, 5.6, 1.2)
    g.part("claw", 1.4, 7, 1.4)
    g.part("claw_tip", 1.0, 5, 1.0)
    g.part("knot", 3.2, 3, 3.2)
    g.part("band", 2.6, 1.4, 2.6)
    g.part("ferrule", 1.0, 4, 1.0)
    g.part("under", 3.3, 1.1, 1.05)
    g.part("over", 1.1, 3.2, 1.05)
    g.part("thumb", 3.4, 1.1, 1.2)
    g.part("finger", 1.1, 4.0, 1.05)
    g.part("nail", 0.8, 3.2, 0.8)
    g.part("buckle", 3.6, 3.8, 1.4)
    g.part("chain", 0.5, 4.4, 0.5)
    g.part("charm", 2.2, 2.4, 2.2)
    g.part("mote", 1.2, 1.2, 1.2)
    g.part("ward", 18, 28, 0)

    g.bone("root", pivot=(0, 0, 0))
    # (seen only while his obelisks stand: a cage of signs, eight walls of it)
    walls = []
    for k in range(8):
        for y in (1, 29):
            walls.append(g.cube("ward", (-9, y, -21.7), rotation=(0, k * 45, 0), pivot=(0, y, 0)))
    g.bone("ward", pivot=(0, 0, 0), cubes=walls)
    g.bone("robe", "root", (0, 22, 0))
    g.bone("hem", "robe", (0, 10, 0), cubes=[g.cube("hem", (-12, 2, -9.5))])
    g.bone("skirt", "robe", (0, 17, 0), cubes=[g.cube("skirt", (-9.5, 9.2, -7)), g.cube("waist", (-7, 16, -5.25))])
    body = [g.cube("belt", (-7.5, 21.4, -6)), g.cube("chest", (-7, 22.8, -4.25)), g.cube("buckle", (-1.8, 20.6, -7.2)),
            g.cube("sternum", (-0.8, 24, -5.7))]
    # his ribs, open in front: each pair a little lower toward the breastbone
    for k in range(4):
        y = 25.0 + k * 2.5
        for sgn in (-1, 1):
            body.append(g.cube("rib", (0.4 if sgn > 0 else -6, y, -5.6), rotation=(0, -9 * sgn, 11 * sgn), pivot=(0.6 * sgn, y + 0.5, -5.2), mirror=sgn > 0))
    g.bone("body", "robe", (0, 21, 0), cubes=body)
    g.bone("heart", "body", (0, 29.2, -4.4), cubes=[g.cube("heart", (-4.5, 24.2, -4.7))])
    # two bands of cloth with his signs on them hang from his shoulders to his hem
    for name, sgn in (("stoleR", -1), ("stoleL", 1)):
        x = 6.7 * sgn
        g.bone(name, "body", (x, 35.4, -6.4), cubes=[g.cube("stole", (x - 1.8, 10.4, -7.0), rotation=(-8, 0, 0), pivot=(x, 35.4, -6.4), mirror=sgn > 0)])
    # skulls on chains at his belt
    for name, sgn in (("charmR", -1), ("charmL", 1)):
        x = 8.2 * sgn
        g.bone(name, "body", (x, 21.6, -3.4), cubes=[g.cube("chain", (x - 0.25, 17.2, -3.65)), g.cube("charm", (x - 1.1, 14.9, -4.5))])
    mantle = [g.cube("mantle", (-12.5, 34.2, -7)), g.cube("cape_low", (-10.5, 31, -5.75))]
    for sgn in (-1, 1):
        # a skull either side of his hood, and bones that stand out behind his shoulders
        mantle.append(g.cube("trophy", (sgn * 8.2 - 2.2, 38.4, -6.8), rotation=(0, 0, -5 * sgn), pivot=(sgn * 8.2, 38.4, -4.5), mirror=sgn > 0))
        for x, z, lean, back in ((8.4, 3.2, 30, 12), (10.6, 4.2, 52, 8), (11.2, 1.0, 76, 0)):
            foot = (sgn * x, 37.4, z)
            turn = (back, 0, lean * sgn)
            mantle += [g.cube("spike", (foot[0] - 1, 37.4, z - 1), rotation=turn, pivot=foot),
                       g.cube("point", (foot[0] - 0.6, 45.4, z - 0.6), rotation=turn, pivot=foot)]
    g.bone("mantle", "body", (0, 35.5, 0), cubes=mantle)
    g.bone("ring", "body", (0, 42, 9.4), cubes=[g.cube("ring", (-15.5, 26.5, 9.4))])
    g.bone("cape", "mantle", (0, 37.6, 6.6), cubes=[g.cube("cape", (-12, 20.6, 7.1))])
    g.bone("train", "cape", (0, 20.8, 7.6), cubes=[g.cube("train", (-12, 3.8, 7.1))])
    head = [g.cube("skull", (-4, 39.6, -6.6)), g.cube("shade", (-5.2, 38, -2.6)), g.cube("hood", (-5.8, 37.6, -7.4)),
            g.cube("lining", (-5.7, 38.2, -7.2)), g.cube("lining", (4.7, 38.2, -7.2)), g.cube("lining_top", (-4.8, 48.0, -7.2)),
            g.cube("peak", (-4, 47.6, -4.4), rotation=(-14, 0, 0), pivot=(0, 48, 0)),
            g.cube("tail", (-2.2, 47.6, 1.8), rotation=(-36, 0, 0), pivot=(0, 48.2, 2.2))]
    # horns, out of the sides of the hood, round and up
    for sgn in (-1, 1):
        foot = (sgn * 5.2, 45.0, -2.2)
        for part, w, n, by in (("horn_a", 2.6, 6.4, 68), ("horn_b", 2.0, 6.4, 30), ("horn_c", 1.2, 6.0, -6)):
            head.append(g.cube(part, (foot[0] - w / 2, foot[1] - 0.5, foot[2] - w / 2), rotation=(0, 0, by * sgn), pivot=foot, mirror=sgn > 0))
            foot = along(foot, (0, 0, by * sgn), n - 1.1)
    g.bone("head", "body", (0, 38, 0), cubes=head)
    g.bone("jaw", "head", (0, 40.6, -2.4), cubes=[g.cube("jaw", (-3, 37.5, -6.5))])
    for name, sgn in (("right", -1), ("left", 1)):
        x = 13.5 * sgn
        m = sgn > 0
        g.bone(name + "Arm", "body", (10.8 * sgn, 35.4, 0), cubes=[g.cube("sleeve", (x - 3.2, 25.4, -3.2), mirror=m)])
        g.bone(name + "Forearm", name + "Arm", (x, 25.8, 0), cubes=[g.cube("bell", (x - 4.5, 18.6, -4.5), mirror=m), g.cube("inside", (x - 4.2, 20.6, -4.2))])
        g.bone(name + "Hand", name + "Forearm", (x, 18, 0), cubes=[g.cube("wrist", (x - 1.4, 16.8, -1.3)), g.cube("hand", (x - 1.3, 12.8, -2.4), mirror=m)])
    # his right fist, closed: the fingers go under the staff and up over it, and the thumb lies across
    fist = [g.cube("thumb", (-13.0, 16.0, -2.4))]
    for k in range(4):
        z = -2.3 + k * 1.2
        fist += [g.cube("under", (-13.2, 12.9, z)), g.cube("over", (-10.3, 12.9, z))]
    g.bone("rightFingers", "rightHand", (-12.2, 13, 0), cubes=fist)
    # the fingers of his free hand: they close toward his palm (turning about Z)
    fingers, nails = [], []
    for k in range(4):
        z, fan = -1.8 + k * 1.2, (k - 1.5) * 9
        turn, foot = (fan, 0, 8), (13.2, 13.2, z)
        fingers.append(g.cube("finger", (12.65, 9.2, z - 0.52), rotation=turn, pivot=foot))
        joint = along(foot, turn, -3.8)
        nails.append(g.cube("nail", (joint[0] - 0.4, joint[1] - 3.0, joint[2] - 0.4), rotation=(fan * 0.8, 0, 26), pivot=joint))
    g.bone("leftFingers", "leftHand", (13.2, 13.2, 0), cubes=fingers)
    g.bone("leftNails", "leftFingers", (12.7, 9.5, 0), cubes=nails)
    foot, turn = (12.8, 16.0, -2.0), (-46, 0, 16)
    joint = along(foot, turn, -3.6)
    g.bone("leftThumb", "leftHand", foot, cubes=[
        g.cube("finger", (12.25, 12.0, -2.52), rotation=turn, pivot=foot), g.cube("nail", (joint[0] - 0.4, joint[1] - 2.8, joint[2] - 0.4), rotation=(-22, 0, 24), pivot=joint)])
    # the staff, and what it holds up
    ax, az = STAFF_X, STAFF_Z
    top = 41.5
    staff = [g.cube("shaft", (ax - 0.8, FOOT, az - 0.8)), g.cube("shaft", (ax - 0.8, FOOT + 24, az - 0.8)), g.cube("ferrule", (ax - 0.5, FOOT - 3.6, az - 0.5)),
             g.cube("band", (ax - 1.3, FOOT - 0.4, az - 1.3)), g.cube("band", (ax - 1.3, 21, az - 1.3)), g.cube("band", (ax - 1.3, 31, az - 1.3)),
             g.cube("knot", (ax - 1.6, top - 2.4, az - 1.6))]
    for turn in (45, 135, 225, 315):
        # four claws spring from the knot, out and in again round the orb
        s, c = math.sin(math.radians(turn)), math.cos(math.radians(turn))
        foot = (ax + s * 1.4, top - 0.4, az + c * 1.4)
        for part, w, n, out_by in (("claw", 1.4, 7, 38), ("claw_tip", 1.0, 5, -22)):
            turned = leaning(s, c, out_by)
            staff.append(g.cube(part, (foot[0] - w / 2, foot[1] - 0.3, foot[2] - w / 2), rotation=turned, pivot=foot))
            foot = along(foot, turned, n - 0.7)
    g.bone("staff", "rightHand", (ax, GRIP, az), cubes=staff)
    orb = g.bone("orb", "staff", (ax, ORB_Y, az), cubes=[g.cube("orb", (ax - 3.5, ORB_Y - 3.5, az - 3.5))])
    orb["locators"] = {"orb": [ax, ORB_Y, az]}
    g.bone("halo", "orb", (ax, ORB_Y, az), cubes=[g.cube("halo", (ax - 5, ORB_Y - 5, az - 5))])
    g.bone("motes", "staff", (ax, ORB_Y, az), cubes=[
        g.cube("mote", (ax + 6.2, ORB_Y - 0.6, az - 0.6)), g.cube("mote", (ax - 7.2, ORB_Y - 2.4, az - 2)), g.cube("mote", (ax - 0.6, ORB_Y + 3.4, az + 5.4)),
        g.cube("mote", (ax + 1.6, ORB_Y - 1.4, az - 7.0))])
    return g


def cloth_face(c, p, rng, rect, side, S, tone, step=2.6, folds=True, edge=0.16):
    """Cloth: dark, hanging in folds that widen as they fall."""
    x, y, w, h = (int(round(v)) for v in rect)
    if w < 1 or h < 1:
        return
    p.material(x, y, w, h, *tone, contrast=0.85)
    if folds and side not in ("top", "bottom") and h > 2 * S:
        at = x + rng.uniform(0.4, step) * S
        while at < x + w - S * 0.5:
            wide = rng.uniform(0.25, 0.6) * S
            drift = rng.uniform(-0.05, 0.05)
            for yy in range(h):
                k = yy / h
                xx = at + drift * yy
                half = wide * (0.55 + 0.6 * k)
                for u in range(int(-half) - 1, int(half) + 2):
                    q = int(xx + u)
                    if not x <= q < x + w:
                        continue
                    f = u / max(half, 0.5)
                    if -1 <= f < 0:
                        c.blend_px(q, y + yy, (4, 3, 8), 0.55 * (1 + f) + 0.12)
                    elif 0 <= f <= 1:
                        c.blend_px(q, y + yy, tuple(min(255, v * 1.5 + 10) for v in tone[2]), 0.3 * (1 - f))
            at += rng.uniform(0.7, 1.3) * step * S
        p.vertical_gradient(x, y, w, h, 1.12, 0.78)
    p.shade_edges(x, y, w, h, edge)


def torn(c, x, y, w, h, deep, rng, thread=None):
    """A torn hem: rags hang from it, some longer than others."""
    x, y, w, h = int(x), int(y), int(w), int(h)
    xx = x
    while xx < x + w:
        rag = int(rng.integers(4, 11))
        base = rng.uniform(0.1, 0.75) * deep
        for u in range(rag):
            if xx + u >= x + w:
                break
            # (each rag a tongue: longest in its middle)
            k = abs((u + 0.5) / rag - 0.5) * 2
            cut = int(min(h, base + deep * 0.45 * k ** 1.6 + rng.uniform(0, 1.2)))
            if cut:
                c.rect(xx + u, y + h - cut, 1, cut, CLEAR)
            if thread and cut < h - 2:
                c.px(xx + u, y + h - cut - 1, thread)
        xx += rag


def bone_face(c, p, rng, rect, side, S, tone=BONE, cracks=0.5, tip=None):
    x, y, w, h = (int(round(v)) for v in rect)
    if w < 1 or h < 1:
        return
    p.material(x, y, w, h, *tone, contrast=0.9)
    if w > 2 and h > 2:
        p.shade_edges(x, y, w, h, 0.24)
    if tip and side not in ("top", "bottom"):
        p.vertical_gradient(x, y, w, h, *tip)
    if rng.random() < cracks and h > 2 * S and side not in ("top", "bottom"):
        a, b = x + rng.uniform(0.2, 0.8) * w, y + rng.uniform(0, 0.5) * h
        for _ in range(int(h * rng.uniform(0.3, 0.7))):
            if x <= a < x + w and y <= b < y + h:
                c.blend_px(int(a), int(b), (44, 38, 32), 0.75)
            a += rng.uniform(-0.8, 0.8)
            b += 1


def gone(c, rect):
    """Nothing there at all, to the last pixel (a face's edges lie anywhere on one)."""
    x, y, w, h = rect
    x0, y0 = math.floor(x + 1e-6), math.floor(y + 1e-6)
    c.rect(x0, y0, math.ceil(x + w - 1e-6) - x0, math.ceil(y + h - 1e-6) - y0, CLEAR)


def sign(c, x, y, k, size, hot=GLOW_HOT, soft=GLOW):
    """One of his signs, each of its five by five squares `size` pixels wide."""
    for j, row in enumerate(SIGNS[k % len(SIGNS)]):
        for i, ch in enumerate(row):
            if ch == "X":
                c.rect(x + i * size, y + j * size, size, size, hot if (i + j) % 3 == 0 else soft)


def skull_face(c, rect, eyes=True, teeth=True, tone=BONE):
    """A skull's front, on any size of face: brows, deep eyes with fire in them, a nose, and teeth."""
    x, y, w, h = (int(v) for v in rect)
    dark = (9, 8, 14)
    ew, eh = w * 0.27, h * 0.3
    for sgn in (-1, 1):
        cx, cy = x + w / 2 + sgn * w * 0.225, y + h * 0.47
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                u, v = (xx + 0.5 - cx) / (ew / 2), (yy + 0.5 - cy) / (eh / 2)
                v += 0.45 * u * sgn * (1 if v < 0 else 0)                       # (the brows slant: he's never pleased)
                d = max(abs(u) ** 1.6 + abs(v) ** 1.6, 0) ** (1 / 1.6)
                if d < 1:
                    c.px(xx, yy, dark)
                elif d < 1.3 and v < 0:
                    c.blend_px(xx, yy, tone[2], 0.7)
                if eyes and math.hypot(xx + 0.5 - cx, yy + 0.5 - cy - eh * 0.08) < ew * 0.24:
                    c.px(xx, yy, GLOW_HOT if math.hypot(xx + 0.5 - cx, yy + 0.5 - cy - eh * 0.08) < ew * 0.12 else GLOW)
    nw = max(1, w * 0.14)
    for yy in range(int(y + h * 0.6), int(y + h * 0.76)):
        k = (yy - (y + h * 0.6)) / (h * 0.16)
        half = nw * (0.35 + 0.65 * k)
        for xx in range(int(x + w / 2 - half), int(x + w / 2 + half + 1)):
            c.px(xx, yy, dark)
    if teeth:
        ty = int(y + h * 0.86)
        for xx in range(int(x + w * 0.16), int(x + w * 0.84)):
            gap = (xx - x) % max(2, int(w * 0.095)) == 0
            for yy in range(ty, y + h):
                c.px(xx, yy, dark if gap else tone[2] if yy < y + h - 1 else tone[1])
        c.rect(int(x + w * 0.16), ty - 1, int(w * 0.68), 1, tone[0])
    # (his cheeks fall in)
    for sgn in (0, 1):
        for yy in range(int(y + h * 0.72), int(y + h * 0.9)):
            xx = x + (0 if sgn == 0 else w - 1)
            for u in range(int(w * 0.12)):
                c.blend_px(xx + (u if sgn == 0 else -u), yy, (36, 32, 30), 0.55)


def titan_texture(g):
    S = 4
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9801)
    rng = np.random.default_rng(9802)

    def cloth(parts, tone=ROBE, **kw):
        for part in parts:
            for side, rect in g.faces(part, S).items():
                cloth_face(c, p, rng, rect, side, S, tone, **kw)
    cloth(("hem", "skirt", "waist", "chest", "sleeve", "bell", "cape", "train"))
    cloth(("hood", "peak", "tail"), step=3.4)
    cloth(("mantle",), CLOTH, step=4)
    cloth(("cape_low",), CLOTH, step=2.2)

    # the robe: open down the front over a darker one, its edges trimmed; signs in the trim at the hem
    for part, half in (("hem", 5.6), ("skirt", 4.4), ("waist", 3.4)):
        x, y, w, h = (int(v) for v in g.faces(part, S)["front"])
        mid, half = x + w / 2, half * S
        for yy in range(h):
            for xx in range(int(mid - half), int(mid + half)):
                d = abs(xx + 0.5 - mid)
                if d > half - 3:
                    c.px(xx, y + yy, TRIM[2] if d > half - 1 else TRIM[1] if d > half - 2 else TRIM[0])
                else:
                    c.blend_px(xx, y + yy, (10, 14, 38), 0.72)
        for k in range(1, int(h / (7 * S)) + 1):
            sign(c, int(mid) - 5, y + k * 7 * S - 5 * S, k + len(part), 2, GLOW_SOFT, GLOW_DIM)
    for side, (x, y, w, h) in g.faces("hem", S).items():
        x, y, w, h = int(x), int(y), int(w), int(h)
        if side in ("top", "bottom"):
            continue
        # two threads of light, and his signs between them
        for yy, col in ((y + 6, GLOW_DIM), (y + 7, GLOW), (y + 20, GLOW_DIM)):
            c.rect(x, yy, w, 1, col)
        for k, xx in enumerate(range(x + 6, x + w - 10, 18)):
            sign(c, xx, y + 9, k + (0 if side in ("front", "back") else 2), 2, GLOW_HOT, GLOW)
        torn(c, x, y, w, h, 2.6 * S, rng)
    x, y, w, h = (int(v) for v in g.faces("skirt", S)["bottom"])
    c.rect(x, y, w, h, BLACK)
    for side, (x, y, w, h) in g.faces("bell", S).items():
        x, y, w, h = int(x), int(y), int(w), int(h)
        if side in ("top", "bottom"):
            continue
        c.rect(x, y + h - 4 * S, w, 1, TRIM[1])
        c.rect(x, y + h - 4 * S + 1, w, 1, TRIM[0])
        for xx in range(x, x + w):
            k = (xx - x) % 12
            c.px(xx, y + h - 3 * S + (k if k < 6 else 12 - k) // 2, GLOW)
        torn(c, x, y, w, h, 1.6 * S, rng)
    for side, (x, y, w, h) in g.faces("cape_low", S).items():
        if side not in ("top", "bottom"):
            torn(c, x, y, w, h, 1.5 * S, rng)
    # the mantle: a border of bone beads along its edges, a stone in every fold
    for side, (x, y, w, h) in g.faces("mantle", S).items():
        x, y, w, h = int(x), int(y), int(w), int(h)
        if side in ("top", "bottom"):
            for k in range(3):
                c.rect(x + k, y + k, w - 2 * k, 1, TRIM[k])
                c.rect(x + k, y + h - 1 - k, w - 2 * k, 1, TRIM[k])
            continue
        c.rect(x, y, w, 2, TRIM[1])
        c.rect(x, y + 2, w, 1, TRIM[0])
        c.rect(x, y + h - 2, w, 1, TRIM[0])
        for xx in range(x + 2, x + w - 2, 5):
            c.rect(xx, y + h - 4, 3, 3, BONE[2])
            c.px(xx + 2, y + h - 2, BONE[0])
        for xx in range(x + 14, x + w - 10, 18):
            c.rect(xx, y + 6, 4, 4, (18, 40, 110))
            c.rect(xx + 1, y + 7, 2, 2, GLOW_HOT)
    # the cape: his sign in the middle of his back, the orb in its claws, and rags at its foot
    x, y, w, h = (int(v) for v in g.faces("cape", S)["back"])
    for side in ("front", "back"):
        for part in ("cape", "train"):
            a, b, u, v = (int(k) for k in g.faces(part, S)[side])
            for k in range(3):
                c.rect(a + k, b, 1, v, TRIM[(2, 1, 0)[k]])
                c.rect(a + u - 1 - k, b, 1, v, TRIM[(2, 1, 0)[k]])
    cx, cy = x + w / 2, y + h * 0.54
    for yy in range(int(cy) - 28, int(cy) + 28):
        for xx in range(x, x + w):
            if not y <= yy < y + h:
                continue
            d = math.hypot(xx + 0.5 - cx, yy + 0.5 - cy)
            a = math.degrees(math.atan2(yy + 0.5 - cy, xx + 0.5 - cx)) % 90
            if d <= 8:
                c.px(xx, yy, GLOW_HOT if d < 4.4 else GLOW)
            elif 13 < d <= 15:
                c.px(xx, yy, GLOW)
            elif 16.5 < d <= 25 and (a < 5 + (25 - d) or a > 85 - (25 - d)):
                c.px(xx, yy, GLOW_SOFT)
            elif 10 < d <= 12 and 40 < a < 50:
                c.px(xx, yy, GLOW_HOT)
    for side in ("front", "back"):
        x, y, w, h = (int(v) for v in g.faces("train", S)[side])
        for k in range(5):
            sign(c, x + 10 + k * 17, y + 6 * S, k + 1, 2, GLOW, GLOW_DIM)
        torn(c, x, y, w, h, 5.5 * S, rng)
    # his belt and its buckle, a skull; the skulls at his sides
    for side, rect in g.faces("belt", S).items():
        x, y, w, h = (int(v) for v in rect)
        p.material(x, y, w, h, *LEATHER, contrast=0.7)
        if side not in ("top", "bottom"):
            c.rect(x, y, w, 1, (112, 94, 72))
            c.rect(x, y + h - 1, w, 1, (22, 16, 14))
            for xx in range(x + 4, x + w - 3, 9):
                c.rect(xx, y + 4, 3, 3, (150, 152, 170))
                c.px(xx + 2, y + 6, (84, 86, 100))
    for part in ("buckle", "charm", "trophy"):
        for side, rect in g.faces(part, S).items():
            bone_face(c, p, rng, rect, side, S, BONE if part != "trophy" else BONE_OLD, 0.3)
        skull_face(c, g.faces(part, S)["front"], tone=BONE if part != "trophy" else BONE_OLD)
    for side, (x, y, w, h) in g.faces("chain", S).items():
        for yy in range(int(h)):
            c.rect(x, y + yy, w, 1, (138, 140, 156) if yy % 4 < 2 else (56, 56, 68))
    # the bands: his signs burn down them
    for side, rect in g.faces("stole", S).items():
        x, y, w, h = (int(v) for v in rect)
        p.material(x, y, max(1, w), max(1, h), *STOLE, contrast=0.7)
        if side in ("front", "back"):
            for k in range(2):
                c.rect(x + k, y, 1, h, TRIM[2 - k])
                c.rect(x + w - 1 - k, y, 1, h, TRIM[2 - k])
            for k in range(7):
                sign(c, x + 2, y + 6 + k * 13, k, 2)
            torn(c, x, y, w, h, 1.8 * S, rng)
    # his chest: hollow, and lit from within by what burns between his ribs
    x, y, w, h = (int(v) for v in g.faces("chest", S)["front"])
    for yy in range(h):
        for xx in range(w):
            u, v = abs(xx + 0.5 - w / 2) / (w / 2), abs(yy + 0.5 - h * 0.5) / (h / 2)
            if u < 0.84 and v < 0.94:
                k = max(0.0, 1 - math.hypot(u, v * 0.8) * 1.15)
                c.px(x + xx, y + yy, (6 + 14 * k, 8 + 34 * k, 16 + 104 * k))
    x, y, w, h = (int(v) for v in g.faces("heart", S)["front"])
    n = fbm(w, h, 9811, cell=7, octaves=3)
    for side, rect in g.faces("heart", S).items():
        c.rect(*(int(math.floor(v)) for v in rect), CLEAR)
    for yy in range(h):
        for xx in range(w):
            u, v = (xx + 0.5 - w / 2) / (w / 2), (yy + 0.5 - h * 0.55) / (h / 2)
            k = 1 - math.hypot(u * (1.0 + 0.35 * max(0, -v)), v) + (n[yy, xx] - 0.5) * 1.1
            if k > 0.62:
                c.px(x + xx, y + yy, GLOW_HOT)
            elif k > 0.36:
                c.px(x + xx, y + yy, GLOW)
            elif k > 0.16:
                c.px(x + xx, y + yy, GLOW_SOFT)
    # bone
    for part in ("skull", "jaw", "hand", "wrist", "finger", "under", "over", "thumb", "rib", "sternum"):
        for side, rect in g.faces(part, S).items():
            bone_face(c, p, rng, rect, side, S, BONE, 0.35)
    for part, tip in (("spike", (0.95, 0.55)), ("point", (1.18, 0.95)), ("horn_a", (0.72, 0.42)), ("horn_b", (0.95, 0.72)), ("horn_c", (1.24, 0.95)), ("nail", (0.95, 0.4))):
        for side, rect in g.faces(part, S).items():
            bone_face(c, p, rng, rect, side, S, BONE, 0.5, tip)
    for part in ("horn_a", "horn_b"):                                      # (horns grow in rings)
        for side, (x, y, w, h) in g.faces(part, S).items():
            if side not in ("top", "bottom"):
                for yy in range(int(y) + 2, int(y + h), 5):
                    c.rect(x, yy, w, 1, (62, 56, 48))
    skull_face(c, g.faces("skull", S)["front"])
    x, y, w, h = (int(v) for v in g.faces("skull", S)["front"])
    p.vertical_gradient(x, y, w, int(h * 0.3), 0.5, 0.92)                    # the hood's shadow
    x, y, w, h = (int(v) for v in g.faces("jaw", S)["front"])
    for xx in range(w):
        gap = xx % 3 == 0
        for yy in range(4):
            c.px(x + xx, y + yy, BLACK if gap else BONE[2])
    # the hood: black inside, an opening like a pointed arch
    for part in ("shade", "lining", "lining_top", "inside"):
        for side, rect in g.faces(part, S).items():
            c.rect(*(int(round(v)) for v in rect), (5, 4, 9))
    x, y, w, h = (int(v) for v in g.faces("hood", S)["front"])
    for yy in range(h):
        for xx in range(w):
            u = abs(xx + 0.5 - w / 2) / (w / 2 - 4)
            top = 5 + 9 * u ** 2.2
            if u <= 1 and yy >= top:
                c.px(x + xx, y + yy, CLEAR)
            elif u <= 1.09 and yy >= top - 3:
                c.px(x + xx, y + yy, TRIM[2] if yy >= top - 1 or u > 1.05 else TRIM[0])
    # (you look up into his robe, his sleeves and his hood: "inside" is the dark there)
    for part in ("hem", "bell", "hood"):
        gone(c, g.faces(part, S)["bottom"])
    # the ring behind his head: two circles, his signs between them, and points of light
    for side in ("front", "back"):
        x, y, w, h = (int(v) for v in g.faces("ring", S)[side])
        mid = w / 2
        for yy in range(h):
            for xx in range(w):
                d = math.hypot(xx + 0.5 - mid, yy + 0.5 - mid)
                a = math.degrees(math.atan2(yy + 0.5 - mid, xx + 0.5 - mid)) % 360
                if 59.4 < d <= 61.4 or 44.6 < d <= 46.2:
                    c.px(x + xx, y + yy, GLOW)
                elif 61.4 < d <= 61.9:
                    c.px(x + xx, y + yy, GLOW_SOFT)
                elif 40 < d <= 44.6 and a % 30 < 4 * (d - 39) / 5:
                    c.px(x + xx, y + yy, GLOW_SOFT)
        for k in range(12):
            t = math.radians(k * 30 + 15)
            bx, by = mid + math.cos(t) * 53, mid + math.sin(t) * 53
            pat = SIGNS[k % len(SIGNS)]
            for yy in range(int(by) - 8, int(by) + 9):
                for xx in range(int(bx) - 8, int(bx) + 9):
                    u, v = xx + 0.5 - bx, yy + 0.5 - by
                    r, q = u * math.cos(t) + v * math.sin(t), -u * math.sin(t) + v * math.cos(t)
                    i, j = int(math.floor(q / 2.2 + 2.5)), int(math.floor(-r / 2.2 + 2.5))
                    if 0 <= i < 5 and 0 <= j < 5 and pat[j][i] == "X":
                        c.px(x + xx, y + yy, GLOW_HOT if (i + j) % 3 == 0 else GLOW)
    # the staff
    for part in ("shaft", "claw", "claw_tip", "knot", "band", "ferrule"):
        for side, rect in g.faces(part, S).items():
            x, y, w, h = (int(round(v)) for v in rect)
            if w < 1 or h < 1:
                continue
            p.material(x, y, w, h, *STAFF, contrast=0.85)
            if side not in ("top", "bottom"):
                c.rect(x, y, 1, h, (78, 78, 98))
                c.rect(x + w - 1, y, 1, h, (8, 8, 12))
    for side, (x, y, w, h) in g.faces("shaft", S).items():
        if side not in ("top", "bottom"):                                # a thread of light winds up it
            k0 = {"front": 0, "left": 8, "back": 16, "right": 24}[side]
            for yy in range(int(h)):
                k = (yy + k0) % 32
                if k < 8:
                    c.px(x + k * (w - 1) / 8, y + yy, GLOW)
                    c.px(x + min(w - 1, k * (w - 1) / 8 + 1), y + yy, GLOW_DIM)
    for side, (x, y, w, h) in g.faces("knot", S).items():
        if side not in ("top", "bottom"):
            c.rect(x + 2, y + 2, w - 4, h - 4, (18, 46, 128))
            c.rect(x + 4, y + 4, w - 8, h - 8, GLOW_HOT)
    for side, (x, y, w, h) in g.faces("band", S).items():
        if side not in ("top", "bottom"):
            c.rect(x, y, w, 1, (150, 152, 176))
            c.rect(x, y + h - 1, w, 1, (50, 50, 64))
    for side, (x, y, w, h) in g.faces("claw_tip", S).items():
        if side not in ("top", "bottom"):
            p.vertical_gradient(x, y, max(1, int(w)), int(h), 4.2, 1.0)
    orb_skin(c, g, "orb", S)
    halo_skin(c, g, "halo", S)
    for side, (x, y, w, h) in g.faces("mote", S).items():
        c.rect(x, y, w, h, GLOW)
        c.rect(x + 1, y + 1, w - 2, h - 2, GLOW_HOT)
    ward_skin(c, g, S)
    return c


def ward_skin(c, g, S):
    """The cage of signs (drawn additively: black adds nothing)."""
    for side in ("front", "back"):
        x, y, w, h = (int(v) for v in g.faces("ward", S)[side])
        n = fbm(w, h, 9815, cell=14, octaves=3)
        for yy in range(h):
            for xx in range(w):
                edge = max(0.0, 1 - min(xx, w - 1 - xx) / 5) + 0.7 * max(0.0, 1 - min(yy, h - 1 - yy) / 4)
                k = 0.10 * n[yy, xx] + 0.55 * min(1, edge)
                if (xx + yy) % 28 == 0 or (xx - yy) % 28 == 0:
                    k += 0.12
                c.px(x + xx, y + yy, (60 * k, 130 * k, 255 * k, 255 * min(1, k * 2)))
        for j in range(3):
            cx, cy = x + w // 2, y + 20 + j * 36
            for yy in range(cy - 15, cy + 16):
                for xx in range(cx - 15, cx + 16):
                    d = math.hypot(xx - cx, yy - cy)
                    if 12.6 < d < 14.4:
                        c.px(xx, yy, (46, 104, 210, 255))
            for v, row in enumerate(SIGNS[j + (side == "back")]):
                for u, ch in enumerate(row):
                    if ch == "X":
                        c.rect(cx - 9 + u * 4, cy - 9 + v * 4, 3, 3, (90, 170, 255, 255))


# =============================================================================
# a hand out of the ground
# =============================================================================
def hand_geometry():
    """The bones of a giant's forearm and hand, 13 blocks up out of the ground (drawn 16 times over). Its fingers
    are bones of their own: they close (gen_necrotitan_anims.py)."""
    g = Geo("geometry.zt.grave_hand", 64, None, 16, 18, (0, 6, 0))
    g.part("long", 1.5, 8, 1.5)
    g.part("wrist", 3.8, 1.6, 2.2)
    g.part("palm", 5.4, 4, 1.8)
    g.part("joint_a", 1.2, 3.2, 1.2)
    g.part("joint_b", 1.05, 2.8, 1.05)
    g.part("joint_c", 0.9, 2.4, 0.9)
    g.bone("arm", pivot=(0, 0, 0), cubes=[
        g.cube("long", (-1.9, -3.4, -0.75), rotation=(0, 0, -4), pivot=(-1.1, 4, 0)), g.cube("long", (0.4, -3.4, -0.75), rotation=(0, 0, 4), pivot=(1.1, 4, 0)),
        g.cube("wrist", (-1.9, 4.4, -1.1))])
    g.bone("palm", "arm", (0, 6, 0), cubes=[g.cube("palm", (-2.7, 5.8, -0.9))])
    for k in range(4):
        x, y = -2.1 + k * 1.4, 9.8 + (0.5, 0.9, 0.7, 0.1)[k]
        g.bone("f%da" % k, "palm", (x, y, 0), rotation=(0, 0, (k - 1.5) * 6), cubes=[g.cube("joint_a", (x - 0.6, y - 0.2, -0.6))])
        g.bone("f%db" % k, "f%da" % k, (x, y + 2.9, 0), cubes=[g.cube("joint_b", (x - 0.52, y + 2.8, -0.52))])
        g.bone("f%dc" % k, "f%db" % k, (x, y + 5.5, 0), cubes=[g.cube("joint_c", (x - 0.45, y + 5.4, -0.45))])
    g.bone("t0", "palm", (2.4, 7, -0.4), rotation=(0, 0, 48), cubes=[g.cube("joint_a", (1.8, 6.8, -1.0))])
    g.bone("t1", "t0", (2.4, 9.8, -0.4), rotation=(0, 0, -16), cubes=[g.cube("joint_b", (1.88, 9.7, -0.92))])
    return g


def hand_texture(g):
    S = 8
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9821)
    rng = np.random.default_rng(9822)
    for part in g.parts:
        for side, rect in g.faces(part, S).items():
            bone_face(c, p, rng, rect, side, S, BONE_OLD, 0.6)
            x, y, w, h = (int(round(v)) for v in rect)
            if part == "long" and side not in ("top", "bottom"):               # (earth still clings to it)
                for _ in range(26):
                    a, b = x + int(rng.integers(0, w)), y + h - 1 - abs(int(rng.normal(0, h * 0.3)))
                    if b >= y:
                        c.blend_px(a, b, (60, 44, 30), 0.8)
            if part.startswith("joint") and side == "front":                    # a thread of what moves it
                for yy in range(y + 2, y + h - 2):
                    if (yy - y) % 7 < 5:
                        c.px(x + w // 2 + (1 if (yy // 3) % 2 else 0), yy, GLOW)
    for side in ("front", "back"):
        x, y, w, h = (int(v) for v in g.faces("palm", S)[side])
        for k in range(1, 4):                                                # the bones of the back of it
            c.rect(x + k * w // 4 - 1, y, 2, int(h * 0.8), (52, 46, 40))
        cx, cy = x + w / 2, y + h * 0.62
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                d = math.hypot(xx + 0.5 - cx, yy + 0.5 - cy)
                if d < 5:
                    c.px(xx, yy, GLOW_HOT if d < 2.4 else GLOW)
    return c


# =============================================================================
# his obelisks
# =============================================================================
def obelisk_geometry():
    """Black stone, fourteen blocks up, cut with his signs, and a stone of blue fire floating over it."""
    g = Geo("geometry.zt.soul_obelisk", 64, None, 14, 22, (0, 9, 0))
    g.part("step", 7.4, 1.4, 7.4)
    g.part("foot", 5.6, 1.8, 5.6)
    g.part("shaft", 4, 6, 4)
    g.part("neck", 3.2, 4.4, 3.2)
    g.part("cap", 4.2, 1, 4.2)
    g.part("tooth", 1.0, 2.6, 1.0)
    g.part("gem", 2.6, 2.6, 2.6)
    g.part("glow", 4.6, 4.6, 4.6)
    g.bone("stone", pivot=(0, 0, 0), cubes=[
        g.cube("step", (-3.7, -0.4, -3.7)), g.cube("foot", (-2.8, 1, -2.8)), g.cube("shaft", (-2, 2.7, -2)), g.cube("neck", (-1.6, 8.6, -1.6)), g.cube("cap", (-2.1, 12.9, -2.1))])
    teeth = []
    for sx in (-1, 1):
        for sz in (-1, 1):
            foot = (sx * 1.6, 13.6, sz * 1.6)
            teeth.append(g.cube("tooth", (foot[0] - 0.5, 13.6, foot[2] - 0.5), rotation=(14 * sz, 0, 14 * sx), pivot=foot))
    g.bone("teeth", "stone", (0, 13.6, 0), cubes=teeth)
    g.bone("gem", "stone", (0, 17.2, 0), cubes=[g.cube("gem", (-1.3, 15.9, -1.3), rotation=(45, 0, 35), pivot=(0, 17.2, 0))])
    g.bone("glow", "gem", (0, 17.2, 0), cubes=[g.cube("glow", (-2.3, 14.9, -2.3))])
    return g


def obelisk_texture(g, cracked):
    S = 8
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9831)
    rng = np.random.default_rng(9832)
    for part in ("step", "foot", "shaft", "neck", "cap", "tooth"):
        for side, rect in g.faces(part, S).items():
            x, y, w, h = (int(round(v)) for v in rect)
            p.material(x, y, w, h, *STONE, contrast=0.9)
            p.shade_edges(x, y, w, h, 0.3)
            if side not in ("top", "bottom"):
                c.rect(x, y, w, 1, (92, 94, 118))
                c.rect(x, y, 1, h, (70, 72, 94))
    for part, n in (("shaft", 2), ("neck", 1)):
        for k, side in enumerate(("front", "left", "back", "right")):
            x, y, w, h = (int(round(v)) for v in g.faces(part, S)[side])
            size = 4 if part == "shaft" else 3
            for j in range(n):
                sign(c, x + w // 2 - int(2.5 * size), y + 2 + j * (5 * size + 3), k + j * 2 + (part == "neck"), size)
            for xx in (x + 2, x + w - 3):
                c.rect(xx, y + 2, 1, h - 4, GLOW_DIM)
    for side, (x, y, w, h) in g.faces("foot", S).items():
        if side not in ("top", "bottom"):
            for xx in range(int(x) + 3, int(x + w) - 3, 8):
                c.rect(xx, y + 5, 4, 4, GLOW)
    orb_skin(c, g, "gem", S)
    halo_skin(c, g, "glow", S)
    if cracked:
        rng = np.random.default_rng(9833)
        for part in ("shaft", "neck", "foot", "step", "cap"):
            for side in ("front", "left", "back", "right"):
                x, y, w, h = (int(round(v)) for v in g.faces(part, S)[side])
                for _ in range(2):
                    a, b, t = x + rng.uniform(0.1, 0.9) * w, y + rng.uniform(0, 0.5) * h, rng.uniform(0.5, 2.6)
                    for _ in range(int(max(w, h) * 0.9)):
                        for u in (-1, 0, 1):
                            if x <= a + u < x + w and y <= b < y + h:
                                c.px(int(a + u), int(b), GLOW_HOT if u == 0 else (4, 4, 8))
                        a += math.cos(t)
                        b += math.sin(t)
                        t += rng.normal(0, 0.45)
    return c


def beam_geometry():
    """His beam, sixteen blocks of it, from its foot forward (its bone is drawn out to its length)."""
    g = Geo("geometry.zt.soul_beam", 64, None, 190, 190, (0, 0, 0))
    g.part("core", 1.6, 1.6, 16)
    g.part("mid", 3, 3, 16)
    g.part("wide", 5, 5, 16)
    g.bone("all", pivot=(0, 0, 0))
    g.bone("beam", "all", (0, 0, 0), cubes=[g.cube("core", (-0.8, -0.8, -16))])
    g.bone("mid", "all", (0, 0, 0), cubes=[g.cube("mid", (-1.5, -1.5, -16))])
    g.bone("wide", "all", (0, 0, 0), cubes=[g.cube("wide", (-2.5, -2.5, -16))])
    return g


def beam_texture(g):
    """(Drawn additively: black adds nothing.)"""
    S = 4
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    n = fbm(c.w, c.h, 9841, cell=6, octaves=3)
    for part, col in (("core", (235, 246, 255)), ("mid", (70, 140, 255)), ("wide", (18, 52, 160))):
        for side, rect in g.faces(part, S).items():
            x, y, w, h = (int(round(v)) for v in rect)
            for yy in range(h):
                for xx in range(w):
                    k = 0.72 + 0.56 * n[min(c.h - 1, y + yy), min(c.w - 1, x + xx)]
                    c.px(x + xx, y + yy, (*(min(255, v * k) for v in col), 255))
    return c


# =============================================================================
# his acolytes
# =============================================================================
def acolyte_geometry():
    """A small necromancer (1.9 blocks). The ranks' own pieces are bones the render controller shows or hides."""
    g = Geo("geometry.zt.necromancer_minion", 64, None, 4, 4, (0, 1.4, 0))
    g.part("skirt", 10, 9, 8)
    g.part("robe", 8, 8, 6)
    g.part("belt", 8.6, 1.6, 6.6)
    g.part("chest", 7, 9, 4.6)
    g.part("mantle", 11, 2.6, 7)
    g.part("skull", 6, 6, 6)
    g.part("hood", 8, 8, 8)
    g.part("tail", 3, 3, 5)
    g.part("shade", 7, 7, 4)
    g.part("arm", 3, 6, 3)
    g.part("cuff", 4.6, 4.6, 4.6)
    g.part("hand", 2.4, 2.4, 2.4)
    g.part("shaft", 1, 22, 1)
    g.part("prong", 0.8, 3.4, 0.8)
    g.part("orb", 3, 3, 3)
    g.part("spike", 1, 4, 1)
    g.part("band", 8.8, 1.6, 8.8)
    g.part("halo", 11, 11, 0)
    g.part("plate", 5, 2.6, 7.6)
    g.part("horn", 1.2, 4, 1.2)
    g.bone("root", pivot=(0, 0, 0))
    g.bone("skirt", "root", (0, 9, 0), cubes=[g.cube("skirt", (-5, 1, -4)), g.cube("robe", (-4, 8, -3))])
    g.bone("body", "root", (0, 14, 0), cubes=[g.cube("belt", (-4.3, 13.6, -3.3)), g.cube("chest", (-3.5, 14.4, -2.3)), g.cube("mantle", (-5.5, 21.2, -3.5))])
    g.bone("head", "body", (0, 23, 0), cubes=[g.cube("skull", (-3, 23.6, -3.8)), g.cube("shade", (-3.5, 23.2, -1.6)), g.cube("hood", (-4, 23, -4.4)),
                                             g.cube("tail", (-1.5, 29, 1.6), rotation=(-34, 0, 0), pivot=(0, 30, 2))])
    for name, sgn in (("rightArm", -1), ("leftArm", 1)):
        x = 5.6 * sgn
        g.bone(name, "body", (4.6 * sgn, 21.8, 0), cubes=[
            g.cube("arm", (x - 1.5, 16.4, -1.5), mirror=sgn > 0), g.cube("cuff", (x - 2.3, 12.4, -2.3), mirror=sgn > 0), g.cube("hand", (x - 1.2, 10.4, -1.2), mirror=sgn > 0)])
    ax, az = -5.6, -1.5
    prongs = []
    for sx, sz in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        foot = (ax + sx * 0.6, 23.6, az + sz * 0.6)
        prongs.append(g.cube("prong", (foot[0] - 0.4, 23.6, foot[2] - 0.4), rotation=(30 * sz, 0, -30 * sx), pivot=foot))
    g.bone("staff", "rightArm", (ax, 11.6, az), cubes=[g.cube("shaft", (ax - 0.5, 2, az - 0.5)), *prongs])
    g.bone("orb", "staff", (ax, 27.6, az), cubes=[g.cube("orb", (ax - 1.5, 26.1, az - 1.5))])
    # a priest: light behind the head. A zealot: spikes at the shoulders. A templar: plates, a crown and horns
    g.bone("priest_head", "head", (0, 28, 4.4), cubes=[g.cube("halo", (-5.5, 22.5, 4.4))])
    spikes = []
    for sgn in (-1, 1):
        for x, lean in ((3.6, 18), (5.0, 48)):
            spikes.append(g.cube("spike", (sgn * x - 0.5, 23.2, 0.4), rotation=(12, 0, lean * sgn), pivot=(sgn * x, 23.2, 0.9)))
    g.bone("zealot", "body", (0, 23, 0), cubes=spikes)
    g.bone("templar", "body", (0, 23, 0), cubes=[
        g.cube("plate", (sgn * 6 - 2.5, 22.4, -3.8), rotation=(0, 0, 14 * sgn), pivot=(sgn * 4, 23, 0), mirror=sgn > 0) for sgn in (-1, 1)])
    crown = [g.cube("band", (-4.4, 28.2, -4.8))]
    for sgn in (-1, 1):
        crown.append(g.cube("horn", (sgn * 4.2 - 0.6, 28.6, -1.2), rotation=(0, 0, 38 * sgn), pivot=(sgn * 4.2, 29, -0.6), mirror=sgn > 0))
    g.bone("templar_head", "head", (0, 29, 0), cubes=crown)
    return g


GOLD = ((112, 78, 26), (186, 138, 48), (240, 202, 104))
RANKS = {
    # robe, mantle, trim, bone, glow, glow hot
    "loyalist": (ROBE, CLOTH, TRIM, BONE, GLOW, GLOW_HOT),
    "priest": (((128, 122, 112), (184, 178, 164), (232, 226, 212)), ((150, 142, 126), (206, 198, 180), (244, 238, 222)), GOLD, BONE, (255, 206, 84, 10), (255, 246, 200, 4)),
    "zealot": (((38, 8, 12), (70, 14, 20), (110, 26, 32)), ((24, 6, 9), (44, 10, 14), (74, 18, 24)), ((120, 50, 40), (176, 84, 62), (222, 134, 100)), BONE_OLD, (255, 74, 40, 10), (255, 206, 150, 4)),
    "templar": (((24, 14, 40), (42, 24, 68), (66, 42, 100)), ((14, 12, 20), (26, 24, 36), (46, 42, 60)), GOLD, BONE, (150, 96, 255, 10), (226, 200, 255, 4)),
}


def acolyte_texture(g, rank):
    S = 4
    robe, mantle, trim, bone, glow, hot = RANKS[rank]
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9851)
    rng = np.random.default_rng(9852)
    for part in ("skirt", "robe", "chest", "arm", "cuff", "hood", "tail"):
        for side, rect in g.faces(part, S).items():
            cloth_face(c, p, rng, rect, side, S, robe, step=2.0)
    for side, rect in g.faces("mantle", S).items():
        cloth_face(c, p, rng, rect, side, S, mantle, step=2.4)
        x, y, w, h = (int(v) for v in rect)
        if side not in ("top", "bottom"):
            c.rect(x, y, w, 1, trim[2])
            c.rect(x, y + h - 2, w, 2, trim[1])
    for side, rect in g.faces("belt", S).items():
        x, y, w, h = (int(round(v)) for v in rect)
        p.material(x, y, w, h, *LEATHER, contrast=0.7)
        if side == "front":
            c.rect(x + w // 2 - 3, y, 6, h, trim[2])
            c.rect(x + w // 2 - 1, y + 2, 2, 2, hot)
    x, y, w, h = (int(v) for v in g.faces("skirt", S)["front"])
    for part in ("skirt", "robe", "chest"):                                # a band of cloth down the front, with a sign or two
        x, y, w, h = (int(v) for v in g.faces(part, S)["front"])
        mid = x + w // 2
        for yy in range(h):
            for xx in range(mid - 7, mid + 7):
                c.blend_px(xx, y + yy, mantle[0], 0.7)
            c.px(mid - 7, y + yy, trim[1])
            c.px(mid + 6, y + yy, trim[1])
        for k in range(max(1, h // 14)):
            sign(c, mid - 5, y + 4 + k * 14, k + len(part), 2, hot, glow)
    for part, deep in (("skirt", 1.8), ("cuff", 0.9)):
        for side, (x, y, w, h) in g.faces(part, S).items():
            x, y, w, h = (int(round(v)) for v in (x, y, w, h))
            if side in ("top", "bottom"):
                c.rect(x, y, w, h, BLACK)
                continue
            c.rect(x, y + h - int(2.6 * S), w, 1, trim[1])
            torn(c, x, y, w, h, deep * S, rng)
    for part in ("skull", "hand", "spike"):
        for side, rect in g.faces(part, S).items():
            bone_face(c, p, rng, rect, side, S, bone, 0.3)
    skull_face(c, g.faces("skull", S)["front"], eyes=False, tone=bone)
    x, y, w, h = (int(v) for v in g.faces("skull", S)["front"])
    for sgn in (-1, 1):
        cx, cy = x + w / 2 + sgn * w * 0.225, y + h * 0.49
        c.rect(cx - 1.5, cy - 1.5, 3, 3, glow)
        c.px(cx - 0.5, cy - 0.5, hot)
    for side, rect in g.faces("shade", S).items():
        c.rect(*(int(round(v)) for v in rect), BLACK)
    x, y, w, h = (int(v) for v in g.faces("hood", S)["front"])
    for yy in range(h):
        for xx in range(w):
            u = abs(xx + 0.5 - w / 2) / (w / 2 - 3)
            top = 4 + 6 * u ** 2.2
            if u <= 1 and yy >= top:
                c.px(x + xx, y + yy, CLEAR)
            elif u <= 1.14 and yy >= top - 2:
                c.px(x + xx, y + yy, trim[1])
    for part, side in (("hood", "bottom"), ("skirt", "bottom"), ("band", "top"), ("band", "bottom")):
        gone(c, g.faces(part, S)[side])
    for part in ("shaft", "prong"):
        for side, rect in g.faces(part, S).items():
            x, y, w, h = (int(round(v)) for v in rect)
            if w and h:
                p.material(x, y, w, h, *STAFF, contrast=0.8)
                if side not in ("top", "bottom"):
                    c.rect(x, y, 1, h, (78, 78, 98))
    orb_skin(c, g, "orb", S, tuple(int(v * 0.55) for v in glow[:3]), glow[:3], hot[:3])
    for part in ("band", "plate"):
        for side, rect in g.faces(part, S).items():
            x, y, w, h = (int(round(v)) for v in rect)
            p.material(x, y, w, h, *(GOLD if part == "band" else mantle), contrast=0.6)
            if side not in ("top", "bottom"):
                c.rect(x, y, w, 1, GOLD[2])
                c.rect(x, y + h - 1, w, 1, GOLD[0])
                if part == "band":
                    for xx in range(x + 3, x + w - 2, 7):
                        c.rect(xx, y + 2, 2, 2, hot)
    for side in ("top", "bottom"):
        gone(c, g.faces("band", S)[side])
    for side, rect in g.faces("horn", S).items():
        bone_face(c, p, rng, rect, side, S, bone, 0.4, (1.1, 0.6))
    for side in ("front", "back"):
        x, y, w, h = (int(v) for v in g.faces("halo", S)[side])
        for yy in range(h):
            for xx in range(w):
                d = math.hypot(xx + 0.5 - w / 2, yy + 0.5 - h / 2)
                a = math.degrees(math.atan2(yy + 0.5 - h / 2, xx + 0.5 - w / 2)) % 30
                c.px(x + xx, y + yy, glow if 17 < d <= 19 else hot if 19 < d <= 21.6 and a < 8 else CLEAR)
    return c


# =============================================================================
# his boss bar
# =============================================================================
CROWN = ("c.........c", "cc.......cc", ".cc.....cc.", "..ccXXXcc..", "..XXXXXXX..", ".XXXXXXXXX.", "XX...X...XX", "XX.o.X.o.XX", "XXX.XXX.XXX", ".XXXX.XXXX.",
         "..XXXXXXX..", "..X.X.X.X..", "..XXXXXXX..")


def bars():
    crown = tuple(r.replace(".", " ") if k < 6 else r for k, r in enumerate(CROWN))
    soul_bar("necrotitan", 9861, back=(6, 8, 20), fire=((10, 34, 150), (70, 160, 255)), crest=(214, 238, 255), iron=((12, 11, 20), (58, 54, 80)),
             edge=(5, 5, 10), line=(70, 128, 240), claw=(188, 180, 156), grip=(60, 56, 84), orb=((20, 80, 230), (232, 246, 255)), bone=(214, 208, 186),
             eye=(120, 200, 255), black=(10, 9, 16), skull=crown, half=(0.25, 0.5, 0.75))


def main():
    g = titan_geometry()
    titan_texture(g).save(out("textures", "entity", "necromancer_titan", "titan.png"))
    h, o, b, m = hand_geometry(), obelisk_geometry(), beam_geometry(), acolyte_geometry()
    hand_texture(h).save(out("textures", "entity", "necromancer_titan", "hand.png"))
    for k in range(2):
        obelisk_texture(o, k).save(out("textures", "entity", "necromancer_titan", "obelisk_%d.png" % k))
    beam_texture(b).save(out("textures", "entity", "necromancer_titan", "beam.png"))
    # (his orb, white-hot: hit it now, and it bursts in his face)
    orb_texture(orb_geometry(), (120, 150, 214), cold=(140, 196, 255), hot=(244, 250, 255), heart=(255, 255, 255)).save(
        out("textures", "entity", "necromancer_titan", "orb_hot.png"))
    for rank in RANKS:
        acolyte_texture(m, rank).save(out("textures", "entity", "necromancer_minion", rank + ".png"))
    for name, geos in (("necromancer_titan", (g, h, o, b)), ("necromancer_minion", (m,))):
        with open(out("models", "entity", name + ".geo.json"), "w") as f:
            json.dump(geometry_file(*geos), f, indent="\t")
            f.write("\n")
    egg(out("textures", "items", "zt_necromancer_titan_egg.png"), (26, 22, 40), ((74, 150, 255), (196, 228, 255), (150, 142, 122)), 9871)
    egg(out("textures", "items", "zt_necromancer_minion_egg.png"), (46, 40, 68), ((196, 190, 168), (74, 150, 255), (20, 18, 32)), 9872)
    bars()
    print("necromancer titan art written")


if __name__ == "__main__":
    main()
