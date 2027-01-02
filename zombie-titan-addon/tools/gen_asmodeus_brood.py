"""Draws, models and moves those who fight for Asmodeus (gen_asmodeus_data.py writes their data, asmodeus_brood.js
runs them). Like him, they're known from another game's mod, and all made anew here:

  zt:trite       a brain no bigger than a cat, on eight thin legs, with green eyes: they come in crowds
  zt:astaroth    a grey brain in an iron bowl on four blades, blue-eyed, a gun over its back like a scorpion's tail
  zt:grell       a mouth that flies: a round body with nothing in front but teeth, the brain on top, three feelers under it
  zt:grigori     a small red one, with four tusks: he sends them after whoever thinks they can fly over him

They're modelled about eight units to the block, and drawn bigger for it (SIZES): so there are some 32 pixels to a block of them.

    python3 tools/gen_asmodeus_brood.py            --look: draws them into $LOOK
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from gen_asmodeus_art import CLEAR, GUNMETAL, HORN, IVORY, RP, blade, horn, iron, mirrored, save, spine  # noqa: E402
from gen_golem_art import egg  # noqa: E402
from gen_magmatizm_art import lay, noise, tones  # noqa: E402
from gen_osmatron_art import S, Model, folds, grain, waves  # noqa: E402
from gen_tower_art import out  # noqa: E402
from geobuild import geometry_file  # noqa: E402

A = "animation.zt."
GREY = ((30, 27, 22), (72, 66, 52), (118, 109, 86), (162, 151, 122), (206, 196, 164))
SAND = ((36, 28, 18), (86, 70, 46), (136, 114, 78), (182, 158, 112), (222, 200, 154))
CLAY = ((44, 26, 20), (100, 64, 46), (150, 102, 74), (196, 144, 106), (232, 190, 152))
RED = ((44, 6, 8), (98, 14, 18), (156, 30, 30), (204, 56, 48), (240, 108, 88))
PINK = ((60, 8, 18), (118, 20, 36), (176, 42, 56), (214, 78, 84), (244, 136, 128))
SMALL, FINE = waves(131, 2.6), waves(132, 1.7)
GREEN = ((232, 255, 206, 3), (116, 255, 92, 5), (34, 178, 40, 10), (12, 66, 20, 80))
BLUE = ((236, 246, 255, 3), (110, 170, 255, 5), (40, 72, 226, 10), (14, 20, 92, 80))
FAINT = 1                                                   # (which of his phases' lights the iron's drawn with)


def folded(stops, of=SMALL, off=0.0, seed=301, dark=1.0):
    """A small brain's folds, each half the other's image."""
    def how(f, phase):
        f = mirrored(f)
        d, lit = folds(f, off, of)
        n = noise(f.x + off, f.y, f.z, 4, seed)
        t = np.clip((d - 0.03) / 0.6, 0, 1) ** 0.8
        col = tones(np.clip(t * 0.82 + (n - 0.5) * 0.5 + 0.04 + grain(f, seed + 2) * 0.1, 0, 1), stops)
        side = {"top": 1.12, "bottom": 0.55, "back": 0.88}.get(f.side, 1.0)
        col[..., :3] *= (side * dark * (1 + 0.4 * lit))[..., None]
        lay(col, d < 0.1, (*(int(v * 0.55) for v in stops[0]), 255))
        col[..., 3] = 255
        return col
    return how


def hide(stops, seed=311, light=0.0):
    """Skin without folds: blotched, darker below."""
    def how(f, phase):
        f = mirrored(f)
        n = 0.55 * noise(f.x, f.y, f.z, 2.8, seed) + 0.3 * noise(f.x, f.y, f.z, 0.9, seed + 1) + 0.15 * (grain(f, seed) + 0.5)
        col = tones(np.clip((n - 0.5) * 1.3 + 0.55 + light, 0, 1), stops)
        col[..., :3] *= {"top": 1.1, "bottom": 0.6, "back": 0.9}.get(f.side, 1.0)
        col[..., 3] = 255
        return col
    return how


def old_iron(f, phase):
    col = iron(f, FAINT, much=0.7, seed=321)
    if f.side in ("front", "back", "left", "right") and f.w > 8:
        a = f.i % 8
        lay(col[..., :3], (a == 4) & (f.j == 2), (150, 144, 136))
    return col


def knife(start, long):
    def how(f, phase):
        return blade(f, FAINT, start, long)
    return how


def glare(light, at, slant=0.3, size=(1.0, 0.6)):
    """An eye: alight all over, whitest in its middle."""
    def how(f, phase):
        x, y = np.abs(f.x) - at[0], f.y - at[1]
        r = np.hypot(x / size[0], (y - x * slant) / size[1])
        col = tones(np.clip(r, 0, 1), light)
        lay(col, r > 1.12, (30, 25, 18, 255))
        return col
    return how


def lamp(light):
    def how(f, phase):
        cx, cy = (f.i + 0.5) / f.w - 0.5, (f.j + 0.5) / f.h - 0.5
        return tones(np.clip(np.hypot(cx, cy) * 1.5, 0, 1), light)
    return how


def teeth(up, wide=1.0, stops=IVORY):
    def how(f, phase):
        a = f.x if f.side in ("front", "back") else f.z
        k = (a + 60) % wide
        t = f.j / f.h if up else 1 - (f.j + 1) / f.h
        col = tones(np.clip(1.0 - t * 0.5 + (noise(f.x, f.y, f.z, 0.6, 331) - 0.5) * 0.5, 0, 1), stops)
        col[..., 3] = 255
        col[np.abs(k - wide / 2) > wide * 0.44 * (1.15 - t)] = CLEAR
        if f.flat:
            col[...] = CLEAR
        return col
    return how


def maw(deep=((10, 2, 3), (52, 8, 10), (92, 18, 18))):
    def how(f, phase):
        return tones(noise(f.x, f.y, f.z, 1.3, 333), deep)
    return how


# =============================================================================
def pair(m, origin, size, how, part, rotation=None, pivot=None):
    """At its left as it's written, and its image at its right."""
    (x, y, z), (w, h, d) = origin, size
    r = {"rotation": (rotation[0], -rotation[1], -rotation[2]), "pivot": (-pivot[0], pivot[1], pivot[2])} if rotation else {}
    l_ = {"rotation": rotation, "pivot": pivot} if rotation else {}
    return [m.box((-x - w, y, z), size, how, part, **r), m.box((x, y, z), size, how, part, mirror=True, **l_)]


def trite():
    m = Model("geometry.zt.trite", 4, 3, (0, 1, 0), wide=48, gap=1)
    g, box = m.g, m.box
    brain, skin = folded(SAND, FINE), hide(SAND, light=-0.1)
    g.bone("root")
    g.bone("body", "root", (0, 5, 0), cubes=[
        box((-3, 4, -3), (6, 4, 7), brain), box((-2, 4, -4), (4, 4, 9), brain), box((-4, 5, -2), (8, 2, 5), brain), box((-2, 8, -2), (4, 1, 5), brain), box((-2, 3, -2), (4, 1, 5), skin)])
    g.bone("head", "body", (0, 5, -4), cubes=[
        box((-2, 3, -5), (4, 2, 2), skin), *pair(m, (0.6, 5.2, -4.4), (2, 2, 1), glare(GREEN, (1.6, 6.2), 0.25, (0.95, 0.8)), "eye"), box((-2, 2, -5.2), (4, 1, 0), teeth(True)), *pair(m, (1.0, 1.6, -5.4), (1, 2, 1), spine, "fang")])
    long = 6
    for n, yaw in enumerate((-52, -18, 18, 52)):
        for side, s in (("R", -1), ("L", 1)):
            hip = (s * 2.6, 5.6, -1.6 + n * 1.5)
            name = "leg%d%s" % (n + 1, side)
            g.bone(name, "body", hip, rotation=(0, -s * yaw, 0))
            x = hip[0] if s > 0 else hip[0] - long
            g.bone("up" + name, name, hip, rotation=(0, 0, -s * 40), cubes=[box((x, hip[1] - 0.5, hip[2] - 0.5), (long, 1, 1), hide(SAND, 313), "thigh", mirror=s > 0)])
            knee = (hip[0] + s * long, hip[1], hip[2])
            x = knee[0] - 0.4 if s > 0 else knee[0] - 11 + 0.4
            g.bone("low" + name, "up" + name, knee, rotation=(0, 0, s * 103), cubes=[box((x, knee[1] - 0.5, knee[2] - 0.5), (11, 1, 1), hide(SAND, 315, 0.08), "shin", mirror=s > 0, inflate=-0.12)])
    return m.pack()


def lifted(m, much):
    """All of it, so much higher."""
    for b in m.g.bones:
        for q in (b, *b.get("cubes", ())):
            for k in ("pivot", "origin"):
                if k in q and b["name"] != "root":
                    q[k][1] = round(q[k][1] + much, 4)
    return m


def astaroth():
    m = Model("geometry.zt.astaroth", 7, 5, (0, 2, 0), wide=80, gap=1)
    g, box = m.g, m.box
    brain, skin = folded(GREY), hide(GREY, 317)
    g.bone("root")
    g.bone("body", "root", (0, 10, 0))

    def ring(far, top, lean, size, part):
        """Eight plates all round, leaning in at the bottom: the middle of each one's upper edge is `far` out and `top` high.
        (They lean about the axis they stand round, which takes them down as well: reckon with that, or one can look in
        between the bowl and its rim.)"""
        w, h, d = size
        y, z = top + far * math.sin(math.radians(lean)), -far * math.cos(math.radians(lean))        # that edge, before it leans
        return [box((-w / 2, y - h, z - d / 2), size, old_iron, part, rotation=(lean, 45 * k, 0), pivot=(0, top, 0)) for k in range(8)]

    # (each ring of it goes up into the one above, and the uppermost into the rim, which the brain sits in)
    g.bone("bowl", "body", (0, 10, 0), cubes=ring(9.0, 11.9, 0, (9, 1, 2), "edge") + ring(9.5, 11.5, 14, (8, 6, 1), "plate") + ring(8.1, 6.0, 44, (7, 3, 1), "plate_b") + [
        box((-6, 3.5, -3), (12, 1, 6), old_iron, "floor"), box((-3, 3.5, -6), (6, 1, 12), old_iron, "floor_b"), box((-4, 3.4, -4), (8, 1, 8), old_iron, "floor_c"), box((-3, 2.6, -3), (6, 1, 6), old_iron, "boss")])
    g.bone("brain", "body", (0, 11, 0), cubes=[
        box((-9, 11, -6), (18, 5, 13), brain), box((-7, 11, -8), (14, 5, 17), brain), box((-7, 16, -5), (14, 3, 11), brain), box((-5, 16, -6), (10, 3, 13), brain), box((-4, 19, -3), (8, 1, 7), brain)])
    g.bone("face", "brain", (0, 12, -8), cubes=[
        box((-4, 11, -9.4), (8, 6, 2), skin), box((-1, 12.6, -10.4), (2, 3, 2), skin), *pair(m, (1.0, 14.0, -9.9), (3, 2, 1), glare(BLUE, (2.5, 15), 0.25, (1.5, 0.9)), "eye"),
        *pair(m, (0.6, 15.8, -10.9), (4, 1, 2), skin, "brow", rotation=(0, 0, 16), pivot=(1, 16, -10)), box((-2, 11.0, -9.7), (4, 1, 0), teeth(True, 0.75)), *pair(m, (1.8, 10.2, -10.2), (1, 2, 1), spine, "tusk")])
    # ---- over its back: a post, a joint alight, and the gun, curved like a sting
    g.bone("tail", "body", (0, 19, 4), rotation=(-14, 0, 0), cubes=[box((-1.5, 18, 2.5), (3, 7, 3), old_iron), box((-2.5, 18, 1.5), (5, 2, 5), old_iron)])
    g.bone("turret", "tail", (0, 25.5, 4), cubes=[
        box((-2, 24, 2), (4, 3, 4), old_iron), box((-1.5, 24.5, 1.3), (3, 2, 1), lamp(GREEN)), *pair(m, (1.7, 24.5, 2.5), (1, 2, 3), lamp(GREEN), "lamp"), box((-1, 27, 1), (2, 3, 2), horn, rotation=(24, 0, 0), pivot=(0, 27, 2)),
        box((-1, 29.2, -1.8), (2, 2, 4), horn, rotation=(-8, 0, 0), pivot=(0, 30, 0)), box((-0.5, 28.4, -5), (1, 1, 4), horn, rotation=(26, 0, 0), pivot=(0, 29.4, -1.6))])
    g.bone("gun", "turret", (0, 25.5, 2), cubes=[box((-1, 24.5, -4.5), (2, 2, 6), lambda f, p: iron(f, FAINT, stops=GUNMETAL, light=0.05, rust=0.2, seed=325), "tube"), box((-1.5, 24, -5), (3, 3, 1), old_iron)])
    # ---- four legs, each a blade
    for n, z, yaw in (("1", -5.0, 34), ("2", 6.0, -34)):
        for side, s in (("R", -1), ("L", 1)):
            hip = (s * 8.0, 10.0, z)
            name = "leg" + n + side
            at = lambda out_, w, base: base + out_ if s > 0 else base - out_ - w  # noqa: E731,B023
            g.bone(name, "body", hip, rotation=(0, s * yaw, 0), cubes=[box((at(-0.5, 4, hip[0]), 8.5, z - 1.5), (4, 3, 3), old_iron, "joint", mirror=s > 0)])
            up = (hip[0] + s * 3, 10.0, z)
            g.bone("up" + name, name, up, rotation=(0, 0, -s * 34), cubes=[box((at(-1, 8, up[0]), 8.5, z - 1.5), (8, 3, 3), knife(60, 1), "thigh", mirror=s > 0), box((at(1, 5, up[0]), 11, z - 2), (5, 1, 4), folded(GREY, off=9.0), "lobe", mirror=s > 0)])
            knee = (up[0] + s * 7, 10.0, z)
            cubes = [box((at(-2, 4, knee[0]), 8, z - 2), (4, 4, 4), old_iron, "knee", mirror=s > 0)]
            for k, (o, h, long, w, d, bend) in enumerate(((0, 0, 6, 5, 3, 4), (5, 0.4, 5, 4, 3, -2), (9, 0.2, 5, 3, 2, -8), (13, -0.6, 4, 2, 1, -14), (16.2, -1.6, 2, 1, 1, -20))):
                p = (knee[0] + s * o, 10 + h, z)
                cubes.append(box((at(0, long, p[0]), p[1] - w / 2, z - d / 2), (long, w, d), knife(10, 18), "blade%d" % k, rotation=(0, 0, -s * bend), pivot=p, mirror=s > 0))
            for lean in (-20, 20):
                cubes.append(box((at(-1.4, 5, knee[0]), 11.4, z - 0.5 + lean / 20 * 1.2), (5, 1, 1), horn, "horn", rotation=(0, lean, -s * 122), pivot=(knee[0], 11.6, z + lean / 20 * 1.2), mirror=s > 0))
            g.bone("low" + name, "up" + name, knee, rotation=(0, 0, s * 118), cubes=cubes)
    return lifted(m.pack(), 4.2)


def grell():
    m = Model("geometry.zt.grell", 4, 5, (0, 1.4, 0), wide=64, gap=1)
    g, box = m.g, m.box
    skin = hide(CLAY, 341)
    g.bone("root")
    g.bone("body", "root", (0, 14, 0), cubes=[
        box((-5, 13, -4), (10, 6, 9), skin), box((-6, 14, -3), (12, 4, 7), skin), box((-5, 14, 4), (10, 4, 2), skin), box((-4, 9, -2), (8, 4, 7), skin), box((-3, 10, -4.6), (6, 7, 2), maw())])
    g.bone("brain", "body", (0, 19, 0), cubes=[box((-4, 19, -4), (8, 2, 8), folded(RED, FINE)), box((-5, 18.4, -3), (10, 2, 6), folded(RED, FINE)), box((-3, 20.6, -2), (6, 1, 5), folded(RED, FINE))])
    # (nothing but mouth in front: two jaws of it, with two rows of teeth each)
    g.bone("upper", "body", (0, 16, 0), cubes=[
        box((-5, 15.5, -7), (10, 3, 4), skin), *pair(m, (3.6, 13, -6.4), (2, 4, 4), skin, "cheek"), box((-4, 13.6, -6.8), (8, 2, 0), teeth(True, 1.0), "row"), box((-4, 13.9, -6.1), (8, 2, 0), teeth(True, 0.8), "row_b"), box((-4, 15.0, -6.9), (8, 1, 3), folded(PINK, FINE), "gum")])
    g.bone("jaw", "body", (0, 12, 0), rotation=(10, 0, 0), cubes=[
        box((-5, 8.5, -7), (10, 3, 6), skin), box((-4, 11.3, -6.8), (8, 2, 0), teeth(False, 1.0), "row_c"), box((-4, 11, -6.1), (8, 2, 0), teeth(False, 0.8), "row_d"), box((-4, 11, -6.9), (8, 1, 3), folded(PINK, FINE), "gum")])
    for n, (x, z) in enumerate(((-2.6, 0.5), (0, 2.6), (2.6, 0.5))):
        a, b, c = "feeler%d" % n, "feeler%db" % n, "feeler%dc" % n
        g.bone(a, "body", (x, 9, z), cubes=[box((x - 1, 5, z - 1), (2, 5, 2), hide(RED, 343), "feeler")])
        g.bone(b, a, (x, 5, z), cubes=[box((x - 0.5, 1, z - 0.5), (1, 4, 1), hide(RED, 345), "feeler_b")])
        g.bone(c, b, (x, 1, z), cubes=[box((x - 1, -1, z - 1), (2, 2, 2), lamp(((255, 190, 160, 5), (255, 78, 50, 8), (190, 24, 20, 20), (110, 14, 14, 120))), "bulb")])
    return m.pack()


def grigori():
    m = Model("geometry.zt.grigori", 3, 3, (0, 1, 0), wide=48, gap=1)
    g, box = m.g, m.box
    skin = hide(PINK, 351)
    g.bone("root")
    g.bone("body", "root", (0, 5, 0), cubes=[box((-3, 2, -3), (6, 6, 6), skin), box((-4, 3, -2), (8, 4, 4), skin), box((-2, 3, 2), (4, 4, 2), skin), box((-2, 1.4, -2), (4, 7, 4), skin, inflate=0.05)])
    g.bone("upper", "body", (0, 5, 0), cubes=[box((-3, 5.4, -4), (6, 2, 2), skin), *pair(m, (0.4, 4, -4.2), (1, 2, 1), spine, "fang"), box((-2, 3, -3.3), (4, 3, 0), maw())])
    g.bone("jaw", "body", (0, 3, 0), rotation=(8, 0, 0), cubes=[box((-3, 1.4, -4), (6, 2, 3), skin), *pair(m, (1.7, 2.8, -4.3), (1, 2, 1), spine, "tusk")])
    for side, s in (("R", -1), ("L", 1)):
        g.bone("wing" + side, "body", (s * 3, 5.5, 1), cubes=[box((3 if s > 0 else -8, 4.0, 1), (5, 4, 0), wing, "wing", mirror=s > 0)])
    return m.pack()


def wing(f, phase):
    """A bat's: skin between thin bones, ragged at its end."""
    x, y = np.abs(f.x) - 3, f.y - 4
    col = hide(RED, 353, -0.15)(f, phase)
    rib = np.minimum(np.minimum(np.abs(y - 3.6 + x * 0.05), np.abs(y - 3.4 + x * 0.42)), np.abs(y - 3.2 + x * 0.9))
    col[..., :3][rib < 0.2] = (62, 10, 14)
    low = 3.2 - x * 0.9 + np.abs(np.sin(x * 2.2)) * 0.5 - 0.4
    col[(y < low - 0.3) | f.flat] = CLEAR
    return col


# =============================================================================
# how they move
# =============================================================================
GO, FAST = "q.modified_distance_moved", "math.min(1.0, q.modified_move_speed * 2.5)"


def anims():
    out_ = {}
    # ---- a crowd of thin legs, two and two by turns; it draws them up when it jumps
    b = {"body": {"position": [0, "math.sin(q.life_time * 230) * 0.15 + math.abs(math.sin(%s * 110)) * 0.35 * %s" % (GO, FAST), 0], "rotation": ["q.is_on_ground ? 0 : -14", 0, 0],
                  "scale": ["1.0 + math.sin(q.life_time * 330) * 0.02"] * 3}}
    for n in range(4):
        for side, s in (("R", 1), ("L", -1)):
            late = 90 * n + (180 if s < 0 else 0)
            name = "leg%d%s" % (n + 1, side)
            b[name] = {"rotation": [0, "math.sin(%s * 170 + %d) * 26 * %s" % (GO, late, FAST), 0]}
            b["up" + name] = {"rotation": [0, 0, "%d * (math.max(0, math.cos(%s * 170 + %d)) * 24 * %s + (q.is_on_ground ? 0 : 22) + math.sin(q.life_time * 90 + %d) * 1.5)" % (s, GO, late, FAST, late)]}
            b["low" + name] = {"rotation": [0, 0, "%d * (q.is_on_ground ? 0 : 34)" % s]}
    out_[A + "trite.move"] = {"loop": True, "bones": b}
    # ---- four blades, crosswise
    b = {"body": {"position": [0, "math.sin(q.life_time * 95) * 0.3 + math.abs(math.sin(%s * 62)) * 0.8 * %s" % (GO, FAST), 0], "rotation": [0, 0, "math.sin(%s * 62) * 2.5 * %s" % (GO, FAST)]},
         "brain": {"scale": ["1.0 + math.sin(q.life_time * 200) * 0.012", "1.0 + math.sin(q.life_time * 200) * 0.02", "1.0 + math.sin(q.life_time * 200) * 0.012"]},
         "tail": {"rotation": ["math.sin(q.life_time * 70) * 5", 0, "math.sin(q.life_time * 47) * 4"]}, "turret": {"rotation": ["math.clamp(q.target_x_rotation, -40, 40) + 14", "q.target_y_rotation", 0]}}
    for n in "12":
        for side, s in (("R", 1), ("L", -1)):
            late = 0 if (n == "1") == (s > 0) else 180
            name = "leg" + n + side
            b[name] = {"rotation": [0, "math.sin(%s * 62 + %d) * 17 * %s" % (GO, late, FAST), 0]}
            b["up" + name] = {"rotation": [0, 0, "%d * (math.max(0, math.cos(%s * 62 + %d)) * 20 * %s + math.sin(q.life_time * 95) * 1.2)" % (s, GO, late, FAST)]}
            b["low" + name] = {"rotation": [0, 0, "%d * math.sin(q.life_time * 95) * -1.6" % s]}
    out_[A + "astaroth.move"] = {"loop": True, "bones": b}
    # ---- it hangs in the air, and its mouth's never shut for long
    b = {"root": {"position": [0, "math.sin(q.life_time * 110) * 1.1", 0]}, "body": {"rotation": ["math.sin(q.life_time * 80) * 3 + 9 * %s" % FAST, 0, "math.sin(q.life_time * 63) * 3"]},
         "jaw": {"rotation": ["8 + math.sin(q.life_time * 210) * 9", 0, 0]}, "upper": {"rotation": ["-4 - math.sin(q.life_time * 210) * 5", 0, 0]},
         "brain": {"scale": ["1.0 + math.sin(q.life_time * 260) * 0.03"] * 3}}
    for n in range(3):
        for k, (part, much) in enumerate((("", 7), ("b", 14), ("c", 16))):
            b["feeler%d%s" % (n, part)] = {"rotation": ["math.sin(q.life_time * 120 + %d) * %d + 12 * %s" % (n * 110 - k * 55, much, FAST), 0, "math.sin(q.life_time * 97 + %d) * %d" % (n * 70 - k * 60, much)]}
    out_[A + "grell.move"] = {"loop": True, "bones": b}
    out_[A + "grigori.move"] = {"loop": True, "bones": {
        "root": {"position": [0, "math.sin(q.life_time * 420) * 0.7", 0]}, "body": {"rotation": ["14 * %s" % FAST, 0, "math.sin(q.life_time * 170) * 8"]},
        "jaw": {"rotation": ["10 + math.sin(q.life_time * 500) * 14", 0, 0]}, "upper": {"rotation": ["-6 - math.sin(q.life_time * 500) * 6", 0, 0]},
        "wingR": {"rotation": [0, 0, "math.sin(q.life_time * 1500) * 38"]}, "wingL": {"rotation": [0, 0, "-math.sin(q.life_time * 1500) * 38"]}}}
    return out_


SIZES = {"trite": "1.3", "astaroth": "1.6", "grell": "1.5", "grigori": "1.6"}    # (how much bigger than sixteen units to the block)
BROOD = {"trite": trite, "astaroth": astaroth, "grell": grell, "grigori": grigori}
LOOKS = tuple((n, yaw, pitch) for n in BROOD for yaw, pitch in ((-32, 16), (0, 4)))


def draw(job):
    from preview import pose_from_anims, render
    name, yaw, pitch = job
    d = os.environ.get("LOOK", "/tmp")
    still = {"q.is_on_ground": 1}
    pose = pose_from_anims([(anims()[A + name + ".move"], 0.6)], still)
    with open(os.path.join(RP, "models/entity/asmodeus_brood.geo.json")) as f:
        g = json.load(f)
    g["minecraft:geometry"] = [q for q in g["minecraft:geometry"] if q["description"]["identifier"] == "geometry.zt." + name]
    with open(os.path.join(d, name + ".geo.json"), "w") as f:
        json.dump(g, f)
    render(os.path.join(d, name + ".geo.json"), os.path.join(RP, "textures/entity/asmodeus/%s.png" % name), os.path.join(d, "brood_%s_%s.png" % (name, "front" if yaw == 0 else "quarter")), pose, yaw=yaw, pitch=pitch, size=600)


def main():
    geos = []
    for name, made in BROOD.items():
        m = made()
        save(m.draw(0), name)
        geos.append(m.g)
        print("%s: %d boxes, %d x %d" % (name, sum(len(b.get("cubes", ())) for b in m.g.bones), m.g.tw * S, m.g.th * S))
    with open(out("models", "entity", "asmodeus_brood.geo.json"), "w") as f:
        json.dump(geometry_file(*geos), f, indent="\t")
        f.write("\n")
    with open(out("animations", "asmodeus_brood.animation.json"), "w") as f:
        json.dump({"format_version": "1.8.0", "animations": anims()}, f, indent="\t")
        f.write("\n")
    for name, base, spots, seed in (("trite", (136, 114, 78), ((60, 220, 70), (86, 70, 46), (222, 200, 154)), 361), ("astaroth", (74, 72, 70), ((110, 170, 255), (162, 151, 122), (30, 28, 30)), 363),
                                    ("grell", (160, 110, 80), ((176, 30, 30), (232, 222, 190), (60, 10, 12)), 365), ("grigori", (176, 42, 56), ((232, 222, 190), (90, 12, 20), (244, 136, 128)), 367)):
        egg(out("textures", "items", "zt_%s_egg.png" % name), base, spots, seed)
    if "--look" in sys.argv:
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(4) as pool:
            list(pool.map(draw, LOOKS))


if __name__ == "__main__":
    main()
