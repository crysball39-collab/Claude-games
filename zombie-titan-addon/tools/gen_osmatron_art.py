"""Draws and models Osmatron (gen_osmatron_anims.py moves him, gen_osmatron_data.py writes his data,
osmatron.js runs him) and what goes with him:

  zt:osmatron        a titan of two halves. Below: a black armoured hull on six black legs, each of them one
                     long claw. Above, held by prongs and turning like a turret: a giant red brain with a
                     monster's face, a minigun at each side of it, a rocket pod at each corner behind
                     and a laser on top. There are three skins of him, one for each phase: what glows in
                     the brain's furrows is embers, then fire, then the blight itself; and one more, burnt out
  zt:osma_rocket     one of his rockets
  zt:osma_laser      his laser's beam (sixteen blocks of it, drawn out to its length)
  zt:blight_glob, zt:blight_pool   what he rains, and what's left of it on the ground
  the Soul of Blight and his spawn egg (their icons), and his boss bar

He's modelled a unit to the block, and drawn sixteen times that. His folds and his armour are painted by
where each pixel of him is, so that they run on from one box to the next and round his edges.

    python3 tools/gen_osmatron_art.py            --look: draws him into $LOOK
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from gen_golem_art import egg  # noqa: E402
from gen_hotel_art import BAR_H, BAR_W, FRAME_H, FRAME_W, HX0, HY0, K, bar_back  # noqa: E402
from gen_magmatizm_art import lay, noise, tones  # noqa: E402
from gen_tower_art import out  # noqa: E402
from geobuild import Geo, geometry_file  # noqa: E402
import legs  # noqa: E402
from texlib import Canvas, box_faces, fbm, to_image  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)
S = 4                                   # texture pixels to a unit

# what glows, from its heart to where it's nearly out (low alpha: it's lit by itself), in each phase; the last: burnt out
GLOWS = (
    ((255, 214, 170, 4), (255, 84, 44, 6), (206, 26, 18, 14), (104, 10, 14, 80)),
    ((255, 240, 176, 3), (255, 150, 40, 5), (240, 74, 16, 10), (142, 24, 12, 70)),
    ((246, 255, 196, 2), (198, 255, 74, 4), (118, 206, 28, 8), (54, 92, 18, 60)),
    ((58, 44, 48, 255), (44, 32, 38, 255), (32, 22, 28, 255), (22, 14, 18, 255)),
)
BLACK = ((8, 7, 11), (19, 17, 25), (35, 32, 45), (56, 52, 70))
STEEL = ((24, 23, 29), (52, 50, 60), (86, 83, 96), (128, 124, 138))
FLESH = ((58, 6, 13), (112, 15, 22), (166, 30, 32), (206, 52, 46), (234, 92, 74))
BRASS = ((74, 44, 12), (138, 92, 28), (196, 146, 54), (242, 206, 116))
IVORY = ((116, 98, 72), (184, 166, 128), (232, 220, 184))


# =============================================================================
# A model that's painted by where it is
# =============================================================================
class Face:
    """One side of a box: where each of its pixels is, and where on that side."""

    def __init__(self, side, size, origin, rw, rh):
        (ox, oy, oz), (w, h, d) = origin, size
        self.side, self.w, self.h = side, rw, rh
        self.j, self.i = np.mgrid[0:rh, 0:rw]
        a, b = (self.i + 0.5) / S, (self.j + 0.5) / S
        full = np.ones(a.shape)
        self.x, self.y, self.z = {
            "front": (ox + a, oy + h - b, oz * full), "back": (ox + w - a, oy + h - b, (oz + d) * full),
            "right": (ox * full, oy + h - b, oz + d - a), "left": ((ox + w) * full, oy + h - b, oz + a),
            "top": (ox + a, (oy + h) * full, oz + d - b), "bottom": (ox + a, oy * full, oz + d - b)}[side]
        self.flat = side in ("top", "bottom")


class Model:
    """Boxes, each with the way it's to be painted. Those of one name share their part of the texture, which is
    painted as the first of them lies. The texture's laid out at the end, the tallest parts first. gap: so much room
    is left between them there, and filled with the colours next to it: so that none shows in another's edges."""

    def __init__(self, ident, *bounds, wide=128, gap=0):
        self.g = Geo(ident, wide, None, *bounds)
        self.g.gap = gap
        self.parts = {}                                     # name: (size, origin, how)
        self.cubes = []
        self.done = False

    def box(self, origin, size, how, name=None, mirror=False, **k):
        name = name or "b%d" % len(self.parts)
        assert all(float(q).is_integer() for q in size), ("the game rounds a box's size down when it looks for its place in the texture", name, size)
        if name in self.parts:
            assert self.parts[name][0] == tuple(size), name
        else:
            self.parts[name] = (tuple(size), origin, how)
        c = {"origin": origin, "size": size, "part": name, "mirror": mirror, **k}
        self.cubes.append(c)
        return c

    def pack(self):
        if self.done:
            return self
        self.done = True
        for name, (size, _, _) in sorted(self.parts.items(), key=lambda p: (-(p[1][0][1] + p[1][0][2]), -(p[1][0][0] + p[1][0][2]))):
            self.g.part(name, *size)
        for c in self.cubes:
            made = self.g.cube(c.pop("part"), c.pop("origin"), mirror=c.pop("mirror"), **{k: c.pop(k) for k in ("rotation", "pivot", "inflate") if k in c})
            c.clear()
            c.update(made)
        return self

    def draw(self, *look):
        self.pack()
        c = Canvas(self.g.tw * S, self.g.th * S, CLEAR)
        taken = np.zeros(c.a.shape[:2], bool)
        for name, (size, origin, how) in self.parts.items():
            (u, v), _ = self.g.parts[name]
            for side, rect in box_faces(u, v, *size).items():
                rx, ry, rw, rh = (int(round(q * S)) for q in rect)
                if rw > 0 and rh > 0:
                    c.a[ry:ry + rh, rx:rx + rw] = how(Face(side, size, origin, rw, rh), *look)
                    taken[ry:ry + rh, rx:rx + rw] = True
        if self.g.gap:
            for _ in range(2 * S):
                for way, axis in ((1, 1), (-1, 1), (1, 0), (-1, 0)):
                    near, there = np.roll(c.a, way, axis), np.roll(taken, way, axis)
                    new = there & ~taken & (near[..., 3] > 0)
                    c.a[new] = near[new]
                    taken |= new
        return c


# =============================================================================
# What he's made of
# =============================================================================
def grain(f, seed):
    return np.random.default_rng(seed + f.w * 31 + f.h).random(f.x.shape) - 0.5


def bevel(col, f, much=1.0):
    """The light on a box's upper edges and the dark along its lower ones, as on worn metal."""
    rgb = col[..., :3]
    ends = (f.i == 0) | (f.i == f.w - 1)
    up, low = f.j == 0, f.j == f.h - 1
    if f.side == "bottom":
        rgb *= 0.6
        return col
    if f.flat:
        rgb[up | low | ends] += np.array((30, 28, 36)) * much
        return col
    rgb[up] += np.array((44, 42, 54)) * much
    rgb[ends & ~up] += np.array((16, 15, 20)) * much
    if f.h > 3:
        rgb[(f.j == 1)] += np.array((14, 13, 18)) * much
        rgb[low] *= 0.5
    return col


def metal(f, seed, stops=BLACK, light=0.0, much=1.0):
    n = 0.5 * noise(f.x, f.y, f.z, 6, seed) + 0.32 * noise(f.x, f.y, f.z, 2.1, seed + 1) + 0.18 * (grain(f, seed) + 0.5)
    col = tones((n - 0.5) * 1.5 + 0.44 + light + (0.12 if f.side == "top" else 0), stops)
    return bevel(col, f, much)


def seams(f, col, across, up, offset=0.0):
    """Plates of armour: a dark line where two meet, a light one on the lip under it, and bolts at their corners."""
    a = f.x if f.side in ("front", "back", "top", "bottom") else f.z
    b = f.z if f.flat else f.y
    row = np.floor((b + 300) / up)
    a = a + offset + np.where(row % 2 == 0, across / 2, 0)
    da, db = (a + 300) % across, (b + 300) % up
    t = 1 / S
    col[..., :3][(da < t) | (db < t)] *= 0.34
    lip = ((da >= t) & (da < 2 * t)) | ((db >= up - t))
    col[..., :3][lip] += (17, 16, 22)
    bolt = (np.abs(da - 3.5 * t) < t * 0.6) & (np.abs(db - 3.5 * t) < t * 0.6)
    col[..., :3][bolt] = (86, 82, 100)
    return col


def shine(f, col, where, glow, seed=5, deep=1.0):
    """What's under his armour, where it shows."""
    t = noise(f.x, f.y, f.z, 2.6, seed) * 0.75 + grain(f, seed) * 0.12 + 0.25 * deep
    lay(col, where, tones(np.clip(1.15 - t, 0, 1), glow)[where])
    return col


# ---------------------------------------------------------------- the brain
def waves(seed, long):
    """What a labyrinth of folds is made of: a dozen waves of about that length, each its own way."""
    rng, made = np.random.default_rng(seed), []
    for _ in range(12):
        d = rng.normal(size=3)
        made.append((d / np.linalg.norm(d) * 2 * math.pi / (long * rng.uniform(0.88, 1.15)), rng.uniform(0, 2 * math.pi)))
    return made


WAVES = waves(4, 5.3)
LIGHT = np.array((-0.42, 0.78, -0.46))


def folds(f, sx=0.0, of=WAVES):
    """The labyrinth of a brain's folds: how far each place is from the nearest furrow, and how it's lit there."""
    x, total, grad = f.x + sx, 0, [0, 0, 0]
    for k, phase in of:
        a = k[0] * x + k[1] * f.y + k[2] * f.z + phase
        s = np.sin(a)
        total = total + np.cos(a)
        for n in range(3):
            grad[n] = grad[n] - s * k[n]
    # (how steep it is along this side of him; and no less than so much, or the furrows gape where it runs into him)
    into = {"front": 2, "back": 2, "left": 0, "right": 0}.get(f.side, 1)
    under = np.abs(grad[into])
    grad[into] = np.zeros(f.x.shape)
    steep = np.sqrt(sum(g * g for g in grad) + 0.3 * under ** 2 + 0.6)
    d = np.abs(total) / steep
    lit = -np.sign(total) * sum(g * l for g, l in zip(grad, LIGHT)) / steep
    return d, lit * np.clip(1 - d / 1.2, 0, 1)


def flesh(f, phase, sx=0.0, cleft=True):
    """Folded, red and wet. The furrows are dark in his first phase, but for some embers; and glow more in each."""
    d, lit = folds(f, sx)
    n = noise(f.x + sx, f.y, f.z, 7, 21)
    t = np.clip((d - 0.16) / 0.85, 0, 1)
    col = tones(np.clip(t * 0.9 + (n - 0.5) * 0.36 + grain(f, 23) * 0.07, 0, 1), FLESH)
    side = {"top": 1.1, "bottom": 0.5, "back": 0.86}.get(f.side, 1.0)
    # (darker where it goes down into the armour, and under its bulges)
    col[..., :3] *= (side * (1 + 0.5 * lit) * np.clip(0.62 + (f.y - 18.5) * 0.09, 0.55, 1.0))[..., None]
    wet = (d > 0.62) & (d < 1.3) & (lit > 0.1) & (noise(f.x + sx, f.y, f.z, 1.6, 25) > 0.6)
    col[..., :3][wet] = col[..., :3][wet] * 0.35 + np.array((255, 188, 168)) * 0.65
    vein = np.abs(noise(f.x + sx, f.y, f.z, 5.5, 27) - 0.5) < 0.016
    col[..., :3][vein & (d > 0.5)] *= (0.72, 0.4, 0.62)
    col[..., 3] = 255
    furrow = d < 0.24
    lay(col, furrow, (34, 4, 10, 255) if phase < 3 else (16, 8, 10, 255))
    if phase == 3:
        col[..., :3] = col[..., :3] * 0.42 + col[..., :3].mean(axis=-1, keepdims=True) * 0.2
        return col
    if cleft:
        # (into the cleft between its halves)
        col[..., :3] *= np.clip(0.5 + (np.abs(f.x) - 0.5) * 0.5, 0.5, 1.0)[..., None]
    # what's in it shows more in each phase
    deep = noise(f.x + sx, f.y, f.z, 6, 29)
    glow = GLOWS[phase]
    has = deep > (0.7, 0.47, 0.22)[phase]
    lay(col, (d < 0.36) & has, glow[3])
    lay(col, (d < 0.24) & has, glow[2])
    lay(col, (d < 0.15) & (deep > (0.76, 0.54, 0.34)[phase]), glow[1])
    lay(col, (d < 0.08) & (deep > (2, 0.66, 0.5)[phase]), glow[0])
    return col


def stem(f, phase):
    """The small brain at the back, in fine folds from side to side."""
    b = f.z if f.flat else f.y
    d = np.abs((b * 1.35 + 0.35 * np.sin(f.x * 1.3) + 50) % 1 - 0.5) * 2
    col = tones(np.clip(d * 0.9 + (noise(f.x, f.y, f.z, 4, 31) - 0.5) * 0.4, 0, 1), FLESH[:4])
    col[..., :3] *= 0.8 if phase < 3 else 0.4
    return col


def cleft(f, phase):
    col = tones(noise(f.x, f.y, f.z, 3, 33), ((24, 3, 8), (58, 7, 14)))
    if phase in (1, 2):
        lay(col, noise(f.x, f.y, f.z, 4, 35) > (0, 0.62, 0.5)[phase], GLOWS[phase][3])
    return col


# ---------------------------------------------------------------- the hull
def armour(f, phase):
    col = seams(f, metal(f, 41), 4, 3, 1.0)
    if f.side in ("left", "right"):
        # vents over each hip, and the line of light round him
        vent = (np.abs(f.y - 13.8) < 1.0) & (np.abs((f.z + 40) % 1.0 - 0.5) < 0.26) & (np.abs(np.abs(f.z - 0.5) - 3.6) < 1.1)
        shine(f, col, vent, GLOWS[phase])
    if f.side == "back":
        shine(f, col, (np.abs(f.y - 16.2) < 0.3) & (np.abs(f.x) > 5.4) & (np.abs(f.x) < 7.4), GLOWS[phase])
    return col


def belly(f, phase):
    col = seams(f, metal(f, 43, light=-0.1), 3, 2)
    if f.side == "bottom":
        r = np.hypot(f.x, f.z * 0.86)
        shine(f, col, (np.abs(r - 5.4) < 0.28) & (np.abs(np.degrees(np.arctan2(f.x, f.z)) % 30 - 15) < 11), GLOWS[phase])
    return col


def heart(f, phase):
    """What burns in the middle of his underside."""
    r = np.hypot(f.x / 3.0, f.z / 4.0)
    col = tones(np.clip(r * 0.95 + (noise(f.x, f.y, f.z, 1.7, 45) - 0.5) * 0.5, 0, 1), GLOWS[phase])
    if not f.flat:
        col = metal(f, 47, STEEL)
        shine(f, col, np.abs((f.x + f.z + 40) % 1.5 - 0.75) < 0.4, GLOWS[phase])
    return col


def collar(f, phase):
    """The ring the brain sits in: light runs round it."""
    col = metal(f, 51, light=0.06)
    if not f.flat:
        a = f.x if f.side in ("front", "back") else f.z
        shine(f, col, (np.abs(f.y - 19.4) < 0.26) & (np.abs((a + 60) % 3 - 1.5) < 1.22), GLOWS[phase], deep=0.6)
        bolt = (np.abs((a + 60) % 3 - 0.02) < 0.14) & (np.abs(f.y - 19.9) < 0.14)
        col[..., :3][bolt] = (110, 106, 126)
    else:
        r = np.abs((np.maximum(np.abs(f.x) / 10.5, np.abs(f.z) / 10.0) - 0.94)) * 10
        col[..., :3][r < 0.16] *= 0.4
    return col


def prow(f, phase):
    """The plate at his front: three slashes of a claw, alight."""
    col = metal(f, 53, light=0.05)
    if f.side == "front":
        for k in (-1, 0, 1):
            u = f.x - k * 2.1 - (f.y - 14.5) * 0.34
            long = 1.9 if k == 0 else 1.45
            shine(f, col, (np.abs(u) < 0.42 * np.sqrt(np.clip(1 - ((f.y - 14.5) / long) ** 2, 0, 1))), GLOWS[phase], deep=0.4)
    return col


def tail(f, phase):
    col = seams(f, metal(f, 55), 5, 2.5)
    if f.side == "back":
        # what drives him: two rows of vents
        shine(f, col, (np.abs((f.y + 40) % 2 - 1) < 0.42) & (np.abs(f.x) < 3.6) & (np.abs((f.x + 40) % 1.5 - 0.75) < 0.55), GLOWS[phase], deep=0.7)
    return col


def plate(f, phase):
    return metal(f, 57, light=0.1)


def prong(f, phase):
    """The claws that hold the brain: black, worn bright toward their points."""
    col = metal(f, 59, light=0.04 + 0.0)
    k = np.clip((f.y - 21) / 7.5, 0, 1)[..., None]
    col[..., :3] = col[..., :3] * (1 - 0.35 * k) + np.array((128, 122, 146)) * 0.35 * k
    return col


# ---------------------------------------------------------------- a leg (they're all painted as the one at his right that points straight out: x runs down along it)
def chitin(f, phase, start, joints=()):
    """Black, polished, in bands."""
    u = np.abs(f.x)
    n = 0.6 * noise(f.x, f.y, f.z, 4, 61) + 0.4 * noise(f.x, f.y, f.z, 1.5, 62)
    col = tones((n - 0.5) * 1.1 + 0.36, BLACK)
    band = (u - start) % 2.6
    col[..., :3][band < 1 / S] *= 0.3
    col[..., :3][(band >= 1 / S) & (band < 2 / S)] += (24, 23, 30)
    bevel(col, f, 0.9)
    if f.side == "top":
        # the light on its back
        col[..., :3] += (np.clip(1 - np.abs(f.z + 0.35) / 0.45, 0, 1) * 48)[..., None] * np.array((0.94, 0.9, 1.12))
    for at in joints:
        shine(f, col, np.abs(u - at) < 0.3, GLOWS[phase], deep=0.5)
    return col


def talon(f, phase, start, long):
    """Its claw: black, sharpened bright."""
    u = np.clip((np.abs(f.x) - start) / long, 0, 1)
    col = chitin(f, 3, start)
    edge = {"bottom": 1.0, "top": 0.2}.get(f.side, 0.5) * u
    col[..., :3] = col[..., :3] * (1 - 0.5 * edge[..., None]) + np.array((168, 162, 188)) * 0.5 * edge[..., None]
    return col


def saw(f, phase):
    """The teeth down the inside of it."""
    u = (np.abs(f.x) + 40) % 2.0
    col = metal(f, 65, light=0.16)
    if not f.flat:
        up = f.j / max(1, f.h - 1)
        col[up > 1.02 - np.abs(u - 1.3) * 1.0] = CLEAR
    return col


# ---------------------------------------------------------------- his face
def socket(f, phase):
    col = metal(f, 71, light=-0.12)
    return col


def eye(f, phase):
    """Slanted, alight, a slit down it."""
    s = np.where(f.x < 0, -1, 1)
    x, y = np.abs(f.x) - EYE[0], f.y - EYE[1]
    glow = ((255, 250, 196, 2), (255, 206, 66, 4), (255, 132, 20, 6), (150, 40, 10, 60)) if phase < 2 else GLOWS[phase]
    r = np.hypot(x / 3.1, y / 2.2)
    col = tones(np.clip(r * 1.02, 0, 1), glow)
    if f.side == "front":
        lay(col, np.abs(x + 0.2) < 0.42 * (1 - (y / 2.0) ** 2) + 0.06, (22, 4, 4, 255) if phase < 3 else (10, 8, 8, 255))
        lay(col, np.hypot(x - 1.2, y - 0.7) < 0.36, (255, 255, 240, 2) if phase < 3 else glow[0])
    return col + 0 * s[..., None]


def brow(f, phase):
    col = metal(f, 73, light=0.14)
    if f.side == "front":
        lay(col, (np.abs((np.abs(f.x) + 40) % 2.2 - 1.1) < 0.14) & (f.j > 1), (96, 92, 110, 255))
    return col


def teeth(up):
    def how(f, phase):
        """Fangs, uneven, with gaps between."""
        a = f.x if f.side in ("front", "back") else f.z
        k = (a + 61.25) % 1.75
        which = np.floor((a + 61.25) / 1.75)
        long = 0.62 + 0.38 * ((which * 0.618) % 1)
        t = f.j / f.h if up else 1 - (f.j + 1) / f.h
        col = tones(np.clip(1 - t * 0.9 + (noise(f.x, f.y, f.z, 0.8, 75) - 0.5) * 0.4, 0, 1), IVORY)
        col[np.abs(k - 0.875) > 0.87 * (1 - t / long) + 0.02] = CLEAR
        if f.flat:
            col[...] = CLEAR
        return col
    return how


def throat(f, phase):
    col = tones(noise(f.x, f.y, f.z, 2, 77), ((40, 4, 8), (92, 12, 16)))
    if phase < 3:
        lay(col, noise(f.x, f.y, f.z, 1.8, 78) > 0.5, GLOWS[phase][3])
        lay(col, noise(f.x, f.y, f.z, 1.8, 78) > 0.62, GLOWS[phase][2])
    return col


# ---------------------------------------------------------------- his weapons
def gunmetal(f, phase):
    col = seams(f, metal(f, 81, STEEL, light=-0.16), 3, 5, 0.7)
    if f.side in ("left", "right"):
        shine(f, col, (np.abs(f.y - 30.6) < 0.26) & (f.z > -5) & (f.z < 1.5), GLOWS[phase], deep=0.5)
    return col


def steel(f, phase):
    return metal(f, 83, STEEL, much=0.7)


def barrel(f, phase):
    """Burnt blue and brown toward the muzzle."""
    col = metal(f, 85, STEEL, much=0.5)
    k = np.clip((-f.z - 13) / 5.5, 0, 1)[..., None]
    col[..., :3] = col[..., :3] * (1 - 0.55 * k) + np.array((96, 60, 48)) * 0.55 * k
    col[..., :3][np.abs((f.z + 40) % 3.3) < 0.26] *= 0.45
    if f.side == "front":
        lay(col, (f.i > 0) & (f.i < f.w - 1) & (f.j > 0) & (f.j < f.h - 1), (8, 7, 9, 255))
    return col


def muzzle_ring(f, phase):
    """A plate the barrels go through."""
    col = metal(f, 87, STEEL, light=-0.05, much=0.8)
    if f.side in ("front", "back"):
        cx, cy = f.x - f.x.mean(), f.y - f.y.mean()
        r, a = np.hypot(cx, cy), np.degrees(np.arctan2(cx, cy)) % 60
        lay(col, (np.abs(r - 2.0) < 0.62) & (np.abs(a - 30) < 19), (10, 9, 12, 255))
        lay(col, r < 0.6, (150, 144, 160, 255))
    return col


def belt(f, phase):
    """Rounds, side by side."""
    b = f.z if f.flat else f.y
    k = (b + 40) % 0.75
    col = tones(np.clip(1 - np.abs(k - 0.34) * 2.4 + grain(f, 89) * 0.2, 0, 1), BRASS)
    lay(col, k > 0.62, (20, 15, 12, 255))
    if not f.flat:
        lay(col, (f.i == f.w - 1) & (k <= 0.62), (206, 64, 40, 255))
    return col


def pod(f, phase):
    """Nine tubes, a warhead in each."""
    col = seams(f, metal(f, 91, light=0.1), 3.5, 3.5, 0.0)
    cx, cy = f.x - f.x.mean(), f.y - f.y.mean()
    if f.side in ("front", "back"):
        if f.side == "front":
            u, v = (cx + 30) % 2.2 - 1.1, (cy + 31.9) % 2.2 - 1.1
            u, v = cx - np.clip(np.round(cx / 2.2), -1, 1) * 2.2, cy - np.clip(np.round(cy / 2.2), -1, 1) * 2.2
            r = np.hypot(u, v)
            lay(col, r < 1.02, (104, 100, 116, 255))
            lay(col, r < 0.86, (6, 5, 8, 255))
            lay(col, r < 0.62, (128, 18, 16, 255))
            lay(col, np.hypot(u + 0.12, v - 0.12) < 0.42, (214, 44, 30, 255))
            lay(col, np.hypot(u + 0.2, v - 0.2) < 0.15, (255, 206, 180, 255))
        else:
            shine(f, col, (np.abs(cx) < 2.5) & (np.abs((cy + 30) % 1.5 - 0.75) < 0.36), GLOWS[phase], deep=0.8)
    elif f.side in ("left", "right"):
        # a stripe of warning
        u = (f.z + f.y + 60) % 2.0
        band = np.abs(cy + 1.9) < 0.75
        lay(col, band & (u < 1.0), (170, 28, 22, 255))
        lay(col, band & (u >= 1.0), (16, 14, 18, 255))
    return col


def cannon(f, phase):
    col = seams(f, metal(f, 95, light=0.12), 4, 5)
    if f.side in ("left", "right"):
        shine(f, col, (np.abs(f.y - LENS[1]) < 0.3) & (np.abs((f.z + 40) % 2 - 1) < 0.8), GLOWS[phase], deep=0.4)
    return col


def coil(f, phase):
    return bevel(tones(np.clip(0.5 + (noise(f.x, f.y, f.z, 1.4, 97) - 0.5) * 0.9, 0, 1), BRASS), f, 0.5)


def lens(f, phase):
    """Where the beam comes out."""
    col = metal(f, 99, STEEL, much=0.6)
    if f.side == "front":
        r = np.hypot(f.x, f.y - LENS[1])
        lay(col, r < 2.2, (10, 6, 8, 255))
        inner = r < 1.85
        col[inner] = tones(np.clip(r / 1.85, 0, 1), GLOWS[0] if phase < 2 else GLOWS[phase])[inner]
    return col


def cable(f, phase):
    b = np.where(f.flat, f.z, f.y)
    col = metal(f, 101, light=-0.05, much=0.5)
    col[..., :3][(b + 40) % 0.8 < 0.26] *= 0.45
    return col


# (these are drawn by adding them to what's behind: the darker, the less of it)
def flare(inner, outer):
    def how(f, phase):
        return tones(noise(f.x, f.y, f.z, 1.2, 103), (outer, inner))
    return how


FIRE = flare((255, 196, 96, 255), (190, 96, 30, 255))
RED_LIGHT = flare((255, 120, 90, 255), (150, 26, 18, 255))


# =============================================================================
# Him
# =============================================================================
# his legs: which, where its hip is and where its foot stands (at his right; those at his left are the same, mirrored)
LEGS = (("1", (-8.5, 14.5, -6.5), (-21.5, 0.0, -15.0)), ("2", (-9.5, 14.5, 0.5), (-24.5, 0.0, 1.0)), ("3", (-8.5, 14.5, 7.5), (-20.5, 0.0, 17.5)))
COXA, THIGH = 3.0, 12.0                 # from the hip to where the leg goes up, and from there to the knee
# the claw it comes down on, from the knee to its point: (how far along, how far out from the straight), and how thick it is from there on (across, sideways)
CLAW = ((0.0, 0.0, 4, 4), (6.4, 1.0, 4, 3), (12.0, 1.3, 3, 3), (16.4, 0.5, 3, 2), (19.6, -0.9, 2, 1), (22.0, -2.6, 1, 1), (24.4, -5.2, 1, 1))
TIP = CLAW[-1][:2]
GUN, POD, LASER = (-16.5, 28.5, -1.0), (-12.5, 34.0, 6.0), (0.0, 39.0, 1.0)     # what each turns about
MUZZLE, LENS = (-16.5, 28.5, -19.0), (0.0, 40.5, -14.2)
EYE = (4.9, 26.6, -14.0)


def reach(hip, foot):
    """How a leg at his right has to bend to stand there."""
    return legs.reach(hip, foot, COXA, THIGH, TIP)


def leg(m, name, hip, foot, left):
    """One of the six: a joint, a thigh that rises to the knee, and from there down one long claw, bent in at its end."""
    g = m.g
    hx, hy, hz = hip
    s = -1 if left else 1
    side = "L" if left else "R"

    def at(o, y, z, size, how, part, turn=None, about=None):
        """A box by how far out from the hip it begins, how high over it, and how far back; turned about a point."""
        more = {}
        if turn is not None:
            more = {"rotation": (0, 0, s * turn), "pivot": (s * (hx - about[0]), hy + about[1], hz)}
        x = hx - o - size[0]
        return m.box((x if not left else -(x + size[0]), hy + y, hz + z), size, how, part, mirror=left, **more)

    def of(fn, *a):
        # (painted as if its hip were at nothing)
        def how(f, phase):
            f.x, f.y, f.z = f.x - hx, f.y - hy, f.z - hz
            return fn(f, phase, *a)
        return how
    yaw, lift, bend = reach(hip, foot)
    hipb, thigh, shin = "hip%s%s" % (name, side), "thigh%s%s" % (name, side), "shin%s%s" % (name, side)
    g.bone(hipb, "body", (s * hx, hy, hz), rotation=(0, s * yaw, 0), cubes=[
        at(-1.5, -2.5, -2.5, (6, 5, 5), of(chitin, 0.4, (3.4,)), "coxa")])
    t = COXA
    g.bone(thigh, hipb, (s * (hx - t), hy, hz), rotation=(0, 0, s * lift), cubes=[
        at(t - 1, -2, -2, (7, 4, 4), of(chitin, t), "thigh_a"),
        at(t + 6, -1.5, -1.5, (6, 3, 3), of(chitin, t + 6), "thigh_b"),
        at(t + 1, 1.5, -2.5, (9, 1, 5), of(chitin, t + 1), "thigh_plate"),
        # (two thorns on its back, and the spur over the knee)
        at(t + 3, 2.2, -0.5, (4, 1, 1), of(talon, t, 9), "thorn", 38, (t + 3, 2.2)),
        at(t + 7, 2.2, -0.5, (4, 1, 1), of(talon, t, 9), "thorn", 38, (t + 7, 2.2)),
        at(t + 11, 0.2, -1, (6, 2, 2), of(talon, t + 9, 10), "spur_a", 14, (t + 11, 1.2)),
        at(t + 16, 1.4, -0.5, (4, 1, 1), of(talon, t + 9, 10), "spur_b", 24, (t + 16, 1.9))])
    k = t + THIGH
    cubes = [at(k - 2.5, -2.5, -2.5, (5, 5, 5), of(chitin, k - 2, (k - 0.2,)), "knee")]
    for n, ((a0, u0, w, d), (a1, u1, _, _)) in enumerate(zip(CLAW, CLAW[1:])):
        long = math.ceil(math.hypot(a1 - a0, u1 - u0)) + (1 if n < 5 else 0)
        paint = of(chitin, k + a0) if n < 2 else of(talon, k + 10, 14)
        turn = math.degrees(math.atan2(u1 - u0, a1 - a0))
        cubes.append(at(k + a0, u0 - w / 2, -d / 2, (long, w, d), paint, "claw%d" % n, turn, (k + a0, u0)))
        if n == 1:
            cubes.append(at(k + a0 - 5, u0 - w / 2 - 1.6, -0.5, (12, 2, 1), of(saw), "saw", turn, (k + a0, u0)))
            cubes.append(at(k + a0 - 4, u0 + w / 2 - 0.5, -1, (8, 1, 2), of(chitin, k + 2), "shin_plate", turn, (k + a0, u0)))
    g.bone(shin, thigh, (s * (hx - k), hy, hz), rotation=(0, 0, s * bend), cubes=cubes)


# half of the brain, box by box: (x from the middle, y, z, width, height, depth)
LOBE = ((0.5, 22, -9, 11, 11, 18), (0.5, 22, -12, 8, 11, 24), (11.5, 24, -7, 1, 7, 14), (0.5, 33, -9, 8, 2, 18), (0.5, 35, -7, 5, 1, 13), (0.5, 19, -9, 9, 3, 18),
        (1.0, 23.5, -13, 7, 8, 1), (1.0, 24, 12, 7, 7, 1), (8.5, 23, -11, 2, 9, 2), (8.5, 23, 9, 2, 9, 2), (8.5, 33, -7, 2, 1, 14))


def boss():
    m = Model("geometry.zt.osmatron", 68, 156, (0, 64, 0))
    g, box = m.g, m.box
    g.bone("root")
    g.bone("body", "root", (0, 14.5, 0))
    # ---- the lower half: black
    hull = [box((-9, 12, -10), (18, 7, 20), armour), box((-7, 10, -8), (14, 2, 16), belly), box((-3, 9, -4), (6, 1, 8), heart),
            box((-10.5, 18.4, -10), (21, 2, 20), collar), box((-6, 12, -13), (12, 5, 3), prow), box((-3.5, 10.5, -12), (7, 2, 4), plate),
            box((-6, 12, 10), (12, 5, 4), tail), box((-3.5, 12.5, 14), (7, 4, 3), tail), box((-1.5, 13.5, 17), (3, 2, 4), plate), box((-0.5, 14, 20.5), (1, 1, 5), plate)]
    for s in (-1, 1):
        hull.append(box((-8 if s < 0 else 6, 11.4, -11.6), (2, 6, 2), plate, "cheek", mirror=s > 0))
        for n, (z, w) in enumerate(((-8.5, 4), (-1.5, 4), (5.5, 4))):
            hull.append(box((-11.5 if s < 0 else 8.5, 16.8, z), (3, 2, w), plate, "fairing", mirror=s > 0))
    g.bone("hull", "body", (0, 14.5, 0), cubes=hull)
    # ---- the upper half, that turns on it
    g.bone("top", "body", (0, 19, 0))
    held = []
    for s in (-1, 1):
        # the prongs that hold the brain, and the cables into it
        for n, (x, z, lean, tilt) in enumerate(((10.2, -10.4, 15, 14), (10.2, 10.6, 15, -14), (4.6, 12.6, 5, -13))):
            x *= s
            turn = {"rotation": (tilt, 0, s * lean), "pivot": (x, 19, z)}
            held += [box((x - 1, 18.5, z - 1), (2, 5, 2), prong, "prong_a%d" % n, mirror=s > 0, **turn), box((x - 0.5, 23.4, z - 0.5), (1, 5, 1), prong, "prong_b%d" % n, mirror=s > 0, **turn)]
        for z, lean in ((-4.5, 0), (7, 8)):
            held.append(box((s * 10.6 - 0.5, 18.6, z), (1, 7, 1), cable, "cable", mirror=s > 0, rotation=(lean, 0, s * 13), pivot=(s * 10.6, 18.6, z)))
        # what feeds his guns: a belt up from the collar
        held += [box((s * 12.6 - 1, 18.8, 1.2), (2, 8, 2), belt, "belt", mirror=s > 0, rotation=(0, 0, s * -20), pivot=(s * 12.6, 19, 2.2)),
                 box((s * 11.4 - 1.5, 17.8, 0.6), (3, 3, 3), plate, "belt_box", mirror=s > 0)]
    g.bone("mounts", "top", (0, 19, 0), cubes=held)
    g.bone("brain", "top", (0, 20, 0))
    g.bone("cleft", "brain", (0, 20, 0), cubes=[box((-0.5, 20, -11.6), (1, 15, 23), cleft)])
    # what his cannon and his pods stand on (on his brain: so when that goes, they go)
    g.bone("seat", "top", (0, 36, 0.5), cubes=[box((-3.5, 35.6, -2.5), (7, 1, 6), steel), box((-2, 36.4, -1), (4, 2, 3), steel)])
    for side, s in (("R", -1), ("L", 1)):
        g.bone("seat" + side, "top", (s * 11.5, 33, 6), cubes=[box((-13.5 if s < 0 else 9.5, 31.5, 4), (4, 3, 4), steel, "pod_mount", mirror=s > 0)])
    for side, s in (("R", -1), ("L", 1)):
        cubes = [box((-x - w if s < 0 else x, y, z), (w, h, d), flesh) for x, y, z, w, h, d in LOBE]
        cubes.append(box((-8 if s < 0 else 1, 18.8, 8.9), (7, 5, 5), stem))
        g.bone("lobe" + side, "brain", (s * 0.5, 20, 0), cubes=cubes)
    # ---- his face
    ex, ey, ez = EYE
    for side, s in (("R", -1), ("L", 1)):
        x = s * ex
        g.bone("eye" + side, "lobe" + side, (x, ey, ez), cubes=[box((x - 3, ey - 2, ez), (6, 4, 1), eye)])
        g.bone("brow" + side, "lobe" + side, (x, ey + 1.9, ez), rotation=(0, 0, s * -17), cubes=[
            box((x - 4.5, ey + 1.3, ez - 1.2), (9, 2, 2), brow), box((x - 3, ey + 3.2, ez - 0.6), (7 if s > 0 else 7, 1, 1), brow)])
        g.bone("bag" + side, "lobe" + side, (x, ey - 2, ez), rotation=(0, 0, s * 9), cubes=[box((x - 3.5, ey - 3.0, ez - 0.7), (7, 1, 1), brow)])
    g.bone("maw", "brain", (0, 21, -10), cubes=[
        box((-7, 21, -14.6), (14, 2, 4), socket), box((-7, 18, -14.4), (14, 3, 1), teeth(True)), box((-7.1, 18, -13.6), (1, 3, 4), teeth(True), "fang_side"),
        box((6.1, 18, -13.6), (1, 3, 4), teeth(True), "fang_side", mirror=True), box((-6, 18.6, -11.6), (12, 3, 2), throat)])
    g.bone("jaw", "brain", (0, 18.4, -9.6), cubes=[
        box((-7.5, 15.4, -15.2), (15, 2, 5), socket), box((-7, 17.3, -14.8), (14, 3, 1), teeth(False)), box((-7.2, 17.3, -14), (1, 3, 4), teeth(False), "tusk_side"),
        box((6.2, 17.3, -14), (1, 3, 4), teeth(False), "tusk_side", mirror=True), box((-9, 15, -14.6), (2, 4, 4), plate, "jowl"), box((7, 15, -14.6), (2, 4, 4), plate, "jowl", mirror=True)])
    # ---- his weapons
    for side, s in (("R", -1), ("L", 1)):
        left = s > 0
        gx, gy, gz = GUN[0] * -s, GUN[1], GUN[2]

        def put(x, y, z, w, h, d, how, part):
            # (as it lies at his right: x from the gun's own line)
            return box((gx + x if not left else gx - x - w, gy + y, z), (w, h, d), how, part, mirror=left)
        g.bone("gun" + side, "top", (gx, gy, gz), cubes=[
            put(-3, -3, -6, 6, 6, 9, gunmetal, "gun_body"), put(-2, -2, 3, 4, 4, 2, steel, "gun_motor"), put(-2.5, -2.5, -8, 5, 5, 2, steel, "gun_neck"),
            box((-14 if not left else 11, 26.5, -2.5), (3, 4, 4), steel, "gun_mount", mirror=left), put(-0.5, 3, -5, 1, 1, 7, plate, "gun_rail"), put(-3.8, -1, -4, 1, 2, 5, plate, "gun_cheek")])
        rounds = []
        for k in range(6):
            a = math.radians(60 * k + 30)
            x, y = math.sin(a) * 2.0, math.cos(a) * 2.0
            rounds.append(box((gx + x - 1, gy + y - 1, -19), (2, 2, 11), barrel, "barrel", inflate=-0.06))
        g.bone("barrels" + side, "gun" + side, (gx, gy, -10), cubes=rounds + [
            box((gx - 3, gy - 3, -17.6), (6, 6, 1), muzzle_ring, "ring"), box((gx - 3, gy - 3, -11.6), (6, 6, 1), muzzle_ring, "ring")])
        g.bone("flash" + side, "gun" + side, (gx, gy, -19), cubes=[
            box((gx - 1.5, gy - 1.5, -26), (3, 3, 7), FIRE, "flash_a"), box((gx - 4, gy - 0.5, -22.4), (8, 1, 3), FIRE, "flash_b"), box((gx - 0.5, gy - 4, -22.4), (1, 8, 3), FIRE, "flash_c")])
        px, py, pz = POD[0] * -s, POD[1], POD[2]
        g.bone("pod" + side, "top", (px, py, pz), cubes=[
            box((px - 3.5, py, pz - 5), (7, 7, 9), pod, "pod"), box((px - 4, py + 6.2, pz - 4), (8, 1, 3), plate, "pod_lip"), box((px - 4, py + 6.2, pz + 1), (8, 1, 2), plate, "pod_lip2"),
            box((px - 2.5, py - 1, pz - 2), (5, 1, 4), steel, "pod_foot")])
    lx, ly, lz = LASER
    c = LENS[1]
    g.bone("laser", "top", (lx, ly, lz), cubes=[
        box((-2.5, c - 2.5, -4), (5, 5, 9), cannon), box((-1.5, c - 1.5, -12), (3, 3, 8), steel), box((-2, c - 2, -5.8), (4, 4, 1), coil, "coil"), box((-2, c - 2, -8), (4, 4, 1), coil, "coil"),
        box((-2, c - 2, -10.2), (4, 4, 1), coil, "coil"), box((-2.5, c - 2.5, -14), (5, 5, 2), lens), box((-2, c - 2, 5), (4, 4, 2), steel), box((-3.4, c - 1.5, -2), (1, 3, 5), plate, "laser_cheek"),
        box((2.4, c - 1.5, -2), (1, 3, 5), plate, "laser_cheek", mirror=True), box((-0.5, c + 2.4, -3), (1, 1, 7), plate)])
    g.bone("glare", "laser", (0, c, -14), cubes=[
        box((-2, c - 2, -15.6), (4, 4, 2), RED_LIGHT), box((-4, c - 0.5, -15), (8, 1, 1), RED_LIGHT), box((-0.5, c - 4, -15), (1, 8, 1), RED_LIGHT)])
    # ---- and his legs
    for left in (False, True):
        for name, hip, foot in LEGS:
            leg(m, name, hip, foot, left)
    return m.pack()


# =============================================================================
# What he shoots
# =============================================================================
def rocket():
    """Seven blocks long, its nose ahead."""
    m = Model("geometry.zt.osma_rocket", 6, 6, (0, 0, 0), wide=64)

    def shell(f, phase):
        col = metal(f, 111, STEEL, light=0.12, much=0.8)
        if not f.side == "front":
            lay(col, np.abs(f.z + 1.4) < 0.5, (178, 30, 24, 255))
            lay(col, np.abs(f.z - 2.4) < 0.26, (226, 214, 196, 255))
        return col

    def nose(f, phase):
        return bevel(tones(np.clip(0.55 + (noise(f.x, f.y, f.z, 1.2, 113) - 0.5), 0, 1), ((120, 16, 14), (206, 38, 28), (255, 120, 84))), f, 0.6)
    m.g.bone("all", pivot=(0, 0, 0))
    m.g.bone("rocket", "all", (0, 0, 0), cubes=[
        m.box((-1, -1, -3), (2, 2, 7), shell), m.box((-0.5, -0.5, -4), (1, 1, 1), nose), m.box((-1, -1, -3.4), (2, 2, 1), nose, inflate=-0.12),
        m.box((-2.5, -0.5, 2), (5, 1, 2), nose), m.box((-0.5, -2.5, 2), (1, 5, 2), nose)])
    m.g.bone("flame", "all", (0, 0, 4), cubes=[m.box((-1, -1, 4), (2, 2, 3), FIRE), m.box((-0.5, -0.5, 6), (1, 1, 4), FIRE)])
    return m.pack()


def laser_beam():
    """A block thick and sixteen long, from its foot forward: it's drawn out to its length."""
    m = Model("geometry.zt.osma_laser", 190, 190, (0, 0, 0), wide=64)
    for name, w, inner, outer in (("beam", 1, (255, 255, 246, 255), (255, 232, 214, 255)), ("mid", 2, (255, 112, 74, 255), (220, 50, 34, 255)), ("wide", 4, (128, 18, 12, 255), (78, 8, 6, 255))):
        m.g.bone(name, "all" if name != "all" else None, (0, 0, 0), cubes=[m.box((-w / 2, -w / 2, -16), (w, w, 16), flare(inner, outer))])
    m.g.bones.insert(0, {"name": "all", "pivot": [0.0, 0.0, 0.0]})
    return m.pack()


BLIGHT = ((250, 255, 206, 3), (202, 250, 88, 5), (122, 190, 34, 10), (52, 88, 16, 90), (24, 38, 12, 255))


def ooze(f, phase, sour=0.0):
    t = noise(f.x, f.y, f.z, 2.2, 121) * 0.7 + noise(f.x, f.y, f.z, 0.9, 122) * 0.3
    return tones(np.clip(t * 1.5 - 0.3 + sour, 0, 1), BLIGHT)


def glob():
    m = Model("geometry.zt.blight_glob", 6, 6, (0, 0, 0), wide=64)
    m.g.bone("all", pivot=(0, 2, 0), cubes=[m.box((-2, 0, -1), (4, 4, 2), ooze), m.box((-1, 0, -2), (2, 4, 4), ooze), m.box((-2, 1, -2), (4, 2, 4), ooze), m.box((-1.5, 0.5, -1.5), (3, 3, 3), ooze, inflate=0.3)])
    return m.pack()


def pool():
    """What a glob leaves: a puddle with a ragged edge."""
    m = Model("geometry.zt.blight_pool", 9, 3, (0, 0, 0), wide=64)

    def puddle(f, phase):
        a = np.arctan2(f.x, f.z)
        r = np.hypot(f.x, f.z) / (6.0 + 0.7 * np.sin(a * 3 + 1) + 0.5 * np.sin(a * 7 + 2) + 0.3 * np.sin(a * 13))
        col = ooze(f, phase, 0.12)
        ring = np.abs(np.hypot(f.x - 2.2, f.z + 1.4) - 1.1) < 0.2
        lay(col, ring | (np.abs(np.hypot(f.x + 2.6, f.z - 2) - 0.8) < 0.2), BLIGHT[0])
        lay(col, r > 0.86, BLIGHT[3])
        lay(col, r > 1, CLEAR)
        if not f.flat:
            col[...] = CLEAR
        return col
    m.g.bone("all", pivot=(0, 0, 0), cubes=[m.box((-7, 0, -7), (14, 0, 14), puddle)])
    return m.pack()


# =============================================================================
# What's shown in the hand and on the screen
# =============================================================================
INK = {".": None, "k": (18, 26, 8), "d": (44, 66, 14), "g": (86, 132, 24), "G": (146, 206, 40), "y": (206, 250, 92), "Y": (246, 255, 206), "r": (92, 10, 20), "R": (176, 26, 34), "p": (238, 92, 80), "b": (10, 8, 12)}
# a flame of blight, and in the heart of it a brain
SOUL = (
    ".......g........",
    ".......Gg...g...",
    "...g..gGG..gG...",
    "...Gg.GyGg.GG...",
    "..gGGgGyyGGyGg..",
    "..GyyGyYyyGyyG..",
    ".gGyYyRrRyYyyGg.",
    ".GyYRpRrRpRYyyG.",
    ".GyRpRprRRpRYyG.",
    ".GyRRpRrpRRpYyG.",
    ".gGyRpRrRpRYyGg.",
    "..GyYRRrRRYyyG..",
    "..gGyYYYYYYyGg..",
    "...gGGyyyyGGg...",
    ".....ggGGgg.....",
    "................",
)


def sprite(rows):
    c = Canvas(16, 16, CLEAR)
    for y, row in enumerate(rows):
        for x, k in enumerate(row):
            if INK[k]:
                c.px(x, y, INK[k])
    return c


def bar():
    """His boss bar: a black trough gripped by claws, his brain over the middle of it; what fills it glows as he does."""
    bar_back("osmatron", (18, 7, 12))
    n = fbm(BAR_W * K, BAR_H * K, 18001, cell=9, octaves=3)
    m = fbm(BAR_W * K, BAR_H * K, 18002, cell=14, octaves=2)
    fill = np.zeros((BAR_H * K, BAR_W * K, 4))
    yy, xx = np.mgrid[0:BAR_H * K, 0:BAR_W * K]
    v = (n - 0.5) * 1.3 + 0.66 - np.abs(yy / fill.shape[0] - 0.4) * 0.8
    fill[...] = tones(v, ((92, 8, 16), (178, 22, 26), (238, 62, 44), (255, 176, 130)))
    # (the furrows of his brain run through it)
    fill[np.abs(m - 0.5) < 0.012] = (70, 4, 12, 255)
    fill[..., 3] = 255
    to_image(fill).save(out("textures", "ui", "zt", "osmatron_bar_fill.png"))
    fr = np.zeros((FRAME_H * K, FRAME_W * K, 4))
    h, w = fr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    ux, uy = (xx + 0.5) / K, (yy + 0.5) / K
    x0, y0, x1, y1 = HX0, HY0, HX0 + BAR_W, HY0 + BAR_H
    trough = (ux >= x0) & (ux < x1) & (uy >= y0) & (uy < y1)
    body = (ux > x0 - 6) & (ux < x1 + 6) & (uy > y0 - 3) & (uy < y1 + 3) & ~((ux < x0 - 3) & (np.abs(uy - (y0 + y1) / 2) > BAR_H / 2 + 1)) & ~((ux > x1 + 3) & (np.abs(uy - (y0 + y1) / 2) > BAR_H / 2 + 1))
    iron = tones(fbm(w, h, 18003, cell=12, octaves=4), BLACK)
    fr[body & ~trough] = iron[body & ~trough]
    fr[body & ~trough & (uy < y0 - 2)] = (86, 80, 104, 255)
    fr[body & ~trough & (uy > y1 + 2)] = (8, 7, 11, 255)
    # red light along it, plate by plate
    seam = body & ~trough & (np.abs(uy - (y0 - 1.4)) < 0.5) & ((ux - x0) % 13 > 1.6)
    fr[seam] = (232, 44, 28, 255)
    # six claws over it: three from each end, as his legs stand
    for s, x in [(s, x) for s in (-1, 1) for x in ((x0 + x1) / 2 + s * 34, (x0 + x1) / 2 + s * 60, (x0 + x1) / 2 + s * 86)]:
        t = np.clip((uy - (y0 - 8)) / (BAR_H + 15), 0, 1)
        mid = x + s * (6 * np.sin(t * 2.6) - 3)
        on = (np.abs(ux - mid) < 2.5 * (1 - t) ** 0.7 + 0.2) & (uy > y0 - 8) & (uy < y1 + 7)
        fr[on] = (14, 12, 18, 255)
        fr[on & (ux < mid - 0.5)] = (72, 68, 88, 255)
    # his brain, in the middle
    ex, ey = ux - (x0 + x1) / 2, uy - (y0 - 4.5)
    r = np.hypot(ex / 1.42, ey)
    lump = 9.6 + 0.55 * np.sin(np.arctan2(ey, ex) * 9)
    fr[r < lump + 1.1] = (12, 8, 12, 255)
    on = (r < lump) & (ey < 7.2)
    f = 0
    for k, ph in WAVES[:7]:
        f = f + np.cos((k[0] * ex + k[1] * ey) * 0.82 + ph)
    d = np.abs(f)
    red = tones(np.clip(d * 0.42 + 0.12 - ey * 0.02, 0, 1), FLESH)
    red[..., 3] = 255
    fr[on] = red[on]
    fr[on & (np.abs(ex) < 0.7)] = (44, 4, 12, 255)
    for s in (-1, 1):
        u, v2 = ex * s - 5.2, ey - 1.6 + (ex * s - 5.2) * 0.36
        eye_ = (np.abs(u) < 3.1) & (np.abs(v2) < 1.5 * (1 - np.abs(u) / 3.3))
        fr[on & (np.abs(u) < 3.9) & (np.abs(v2) < 2.3 * (1 - np.abs(u) / 4.2))] = (16, 6, 8, 255)
        fr[on & eye_] = (255, 206, 72, 255)
        fr[on & eye_ & (np.abs(u) < 0.5)] = (30, 6, 6, 255)
    fr[on & (np.abs(ey - 5.7) < 1.1) & (np.abs(ex) < 6.4)] = (16, 6, 8, 255)
    fr[on & (np.abs(ex) < 6) & (np.abs(ey - 5.7) < 1.0 - 1.4 * np.abs((ex + 30) % 2 - 1)) ] = (232, 220, 184, 255)
    fr[..., 3] = np.where(fr[..., 3] > 0, 255, 0)
    to_image(fr).save(out("textures", "ui", "zt", "osmatron_bar_frame.png"))


# =============================================================================
SMALL = {"osma_rocket": rocket, "osma_laser": laser_beam, "blight_glob": glob, "blight_pool": pool}
LOOKS = (("front", 0, 4, 0), ("quarter", -38, 14, 0), ("side", -90, 6, 1), ("back", 152, 16, 1), ("above", -30, 58, 2), ("under", -24, -26, 2), ("dead", 30, 10, 3))
HALOS = {"flashR", "flashL", "glare"}


def draw(job):
    from preview import render
    name, yaw, pitch, skin = job
    render(os.path.join(RP, "models/entity/osmatron.geo.json"), os.path.join(RP, "textures/entity/osmatron/osmatron_%d.png" % skin),
           os.path.join(os.environ.get("LOOK", "/tmp"), "osma_%s.png" % name), None, yaw=yaw, pitch=pitch, size=900, hidden=HALOS | {h.lower() for h in HALOS})


def main():
    m = boss()
    for n in range(4):
        m.draw(n).save(out("textures", "entity", "osmatron", "osmatron_%d.png" % n))
    geos = [m.g]
    print("osmatron: %d boxes, %d x %d" % (sum(len(b.get("cubes", ())) for b in m.g.bones), m.g.tw * S, m.g.th * S))
    for name, made in SMALL.items():
        q = made()
        q.draw(0).save(out("textures", "entity", "osmatron", name + ".png"))
        geos.append(q.g)
    with open(out("models", "entity", "osmatron.geo.json"), "w") as f:
        json.dump(geometry_file(*geos), f, indent="\t")
        f.write("\n")
    sprite(SOUL).save(out("textures", "items", "zt_soul_of_blight.png"))
    egg(out("textures", "items", "zt_osmatron_egg.png"), (24, 21, 30), ((206, 38, 34), (255, 120, 70), (112, 12, 20)), 18011)
    bar()
    if "--look" in sys.argv:
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(4) as pool_:
            list(pool_.map(draw, LOOKS))


if __name__ == "__main__":
    main()
