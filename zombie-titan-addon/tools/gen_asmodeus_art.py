"""Draws and models Asmodeus (gen_asmodeus_anims.py moves him, gen_asmodeus_data.py writes his data,
asmodeus.js runs him) and what goes with him. He's known from another game's mod, so he's to be known again
here; but he's all modelled and painted anew:

  zt:asmodeus        a brain as big as a house, the colour of clay, with a demon's face grown into the front of it,
                     in an iron bowl on four legs, each of them a blade. Lobes of the brain have grown over his hips.
                     Under the bowl, on an arm of its own, hangs the Devil Gatling. There are three skins of him,
                     one for each phase: what shows in his furrows is next to nothing, then the green fire of his
                     arena, then he burns; and one more, burnt out
  hellshield         what's round him in his second phase: a ball of light (drawn by adding it to what's behind)

He's modelled a unit to the block, and drawn sixteen times that. Everything's painted by where each pixel of it
is, and the two halves of him are each other's mirror image: so there's a face in his folds wherever one looks.

    python3 tools/gen_asmodeus_art.py            --look: draws him into $LOOK
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from gen_magmatizm_art import lay, noise, tones  # noqa: E402
from gen_osmatron_art import S, Model, bevel, folds, grain, waves  # noqa: E402
from gen_tower_art import out  # noqa: E402
from geobuild import geometry_file  # noqa: E402
from legs import reach  # noqa: E402
from texlib import to_image  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)

# what glows, from its heart to where it's nearly out (low alpha: it's lit by itself), in each phase; the last: burnt out
GLOWS = (
    ((255, 206, 170, 4), (255, 70, 44, 6), (196, 22, 18, 14), (92, 12, 12, 80)),
    ((238, 255, 206, 2), (150, 255, 96, 4), (52, 206, 44, 8), (20, 92, 26, 60)),
    ((255, 250, 206, 2), (255, 196, 64, 4), (255, 110, 18, 7), (150, 34, 10, 60)),
    ((58, 48, 44, 255), (44, 36, 34, 255), (32, 26, 25, 255), (22, 17, 17, 255)),
)
MIND = ((30, 19, 14), (76, 48, 33), (126, 82, 54), (178, 120, 80), (228, 172, 126))
SKIN = ((40, 23, 17), (98, 60, 41), (150, 99, 67), (198, 141, 98), (240, 192, 148))
IRON = ((17, 16, 17), (39, 37, 38), (66, 63, 62), (104, 99, 96))
RUST = (104, 62, 36)
HORN = ((9, 8, 10), (22, 20, 23), (42, 39, 43), (74, 69, 74))
IVORY = ((112, 92, 66), (180, 158, 120), (228, 212, 176))
GUNMETAL = ((13, 13, 16), (31, 31, 36), (56, 56, 63), (96, 96, 106))
GYRI = waves(97, 5.0)
WRINKLES = waves(92, 2.7)


# =============================================================================
# What he's made of
# =============================================================================
def mirrored(f):
    """The left half of him is the right one's image."""
    f.sx, f.x = np.where(f.x < 0, -1, 1), np.abs(f.x)
    return f


def mind(f, phase, dark=1.0, off=0.0):
    """The folds of his brain: clay-coloured, wet along their backs, dark between."""
    f = mirrored(f)
    d, lit = folds(f, off, GYRI)
    n = noise(f.x + off, f.y, f.z, 8, 201)
    t = np.clip((d - 0.06) / 1.05, 0, 1) ** 0.8
    col = tones(np.clip(t * 0.84 + (n - 0.5) * 0.46 + 0.02 + grain(f, 203) * 0.07, 0, 1), MIND)
    side = {"top": 1.1, "bottom": 0.5, "back": 0.84}.get(f.side, 1.0)
    col[..., :3] *= (side * dark * (1 + 0.55 * lit))[..., None]
    wet = (d > 0.6) & (d < 1.35) & (lit > 0.12) & (noise(f.x + off, f.y, f.z, 1.5, 205) > 0.62)
    col[..., :3][wet] = col[..., :3][wet] * 0.4 + np.array((255, 214, 178)) * 0.6
    # (blood in places)
    sore = np.clip(noise(f.x + off, f.y, f.z, 6.5, 207) * 2.4 - 1.42, 0, 0.5)[..., None]
    col[..., :3] = col[..., :3] * (1 - sore) + col[..., :3] * np.array((1.12, 0.56, 0.5)) * sore
    col[..., 3] = 255
    lay(col, d < 0.15, (22, 13, 11, 255) if phase < 3 else (13, 10, 10, 255))
    if phase == 3:
        col[..., :3] = col[..., :3] * 0.3 + col[..., :3].mean(axis=-1, keepdims=True) * 0.24
        return col
    deep = noise(f.x + off, f.y, f.z, 6, 209)
    glow, has = GLOWS[phase], deep > (0.8, 0.44, 0.3)[phase]
    lay(col, (d < 0.32) & has, glow[3])
    lay(col, (d < 0.2) & has, glow[2])
    lay(col, (d < 0.12) & (deep > (2, 0.52, 0.4)[phase]), glow[1])
    lay(col, (d < 0.06) & (deep > (2, 0.66, 0.55)[phase]), glow[0])
    return col


def brain(f, phase):
    """(darker down in the bowl, and into the cleft between its halves)"""
    x = np.abs(f.x)
    col = mind(f, phase)
    k = np.clip(0.55 + (f.y - 25) * 0.13, 0.55, 1.0) * np.clip(0.55 + (x - 0.4) * 0.55, 0.55, 1.0)
    dim = col[..., 3] > 100
    col[..., :3] *= np.where(dim, k, 1)[..., None]
    return col


def skin(f, phase, light=0.0):
    """His face: the same flesh, drawn tight, in fine wrinkles."""
    f = mirrored(f)
    d, lit = folds(f, 0.0, WRINKLES)
    n = 0.6 * noise(f.x, f.y, f.z, 3.4, 211) + 0.4 * noise(f.x, f.y, f.z, 1.2, 213)
    col = tones(np.clip(0.5 + light + (n - 0.5) * 0.8 + np.clip(d - 0.3, -0.3, 0.4) * 0.22 + grain(f, 215) * 0.08, 0, 1), SKIN)
    col[..., :3] *= ({"top": 1.14, "bottom": 0.5}.get(f.side, 1.0) * (1 + 0.12 * lit))[..., None]
    if f.side == "front":
        # drawn up in rage: lines across the bridge of his nose and between his brows, from his nose down round his mouth, and out over his cheeks
        x, y = f.x, f.y
        for line, tone in ((np.where((x < 2.2) & (y > 34.6) & (y < 40.4), np.abs((y + x * 0.55 + 40) % 1.25 - 0.62), 9), 0.55),
                           (np.where((y > 40) & (x < 4.5), np.abs(x - 0.9 - (y - 40) * 0.5), 9), 0.55),
                           (np.where((y > 25.5) & (y < 34.4), np.abs(x - 6.2 + ((y - 28.6) / 5.6) ** 2 * 3.4), 9), 0.5),
                           (np.where((x > 6.0) & (y > 24) & (y < 35), np.abs((y - (x - 6) * 0.5 + 40) % 2.0 - 1.0), 9), 0.66)):
            col[..., :3][line < 0.16] *= tone
            col[..., :3][(line >= 0.16) & (line < 0.34)] *= 1.12
    # (under his brows, beside his nose and round his mouth it lies in the dark)
    ex, ey = np.abs(f.x) - EYE[0], f.y - EYE[1]
    k = 1 - 0.42 * np.clip(1.3 - np.hypot(ex / 3.4, ey / 2.0), 0, 1) - 0.3 * np.clip(1.25 - np.hypot(f.x / 7.0, (f.y - MOUTH[1]) / 3.2), 0, 1)
    col[..., :3] *= k[..., None]
    col[..., 3] = 255
    if phase == 3:
        col[..., :3] = col[..., :3] * 0.3 + col[..., :3].mean(axis=-1, keepdims=True) * 0.24
    return col


def cleft(f, phase):
    f = mirrored(f)
    col = tones(noise(f.x, f.y, f.z, 3, 217), ((20, 11, 10), (52, 28, 22)))
    if phase in (1, 2):
        lay(col, noise(f.x, f.y, f.z, 4, 219) > 0.5, GLOWS[phase][3])
    return col


def iron(f, phase, light=0.0, stops=IRON, much=0.8, rust=1.0, seed=221):
    """Old iron: rusty in places, scratched, its edges worn bright."""
    f = mirrored(f)
    n = 0.5 * noise(f.x, f.y, f.z, 5, seed) + 0.32 * noise(f.x, f.y, f.z, 1.8, seed + 1) + 0.18 * (grain(f, seed) + 0.5)
    col = tones((n - 0.5) * 1.35 + 0.42 + light + (0.1 if f.side == "top" else 0), stops)
    r = np.clip((noise(f.x, f.y, f.z, 4.2, seed + 2) - 0.54) * 3.4, 0, 0.62)[..., None] * rust * (0.25 if phase == 3 else 1)
    col[..., :3] = col[..., :3] * (1 - r) + np.array(RUST) * (0.4 + 0.9 * n)[..., None] * r
    scratch = np.abs(((f.x + f.z) * 0.8 + f.y * 1.7 + noise(f.x, f.y, f.z, 3, seed + 3) * 2 + 60) % 5.2 - 2.6) < 0.06
    col[..., :3][scratch & (noise(f.x, f.y, f.z, 1.7, seed + 4) > 0.56)] += 34
    return bevel(col, f, much)


def bowl(f, phase):
    """Riveted plates, with slits in them that his fire shows through."""
    x, y = f.x - f.x.mean(), f.y - f.y.mean()
    col = iron(f, phase)
    if f.side in ("front", "back"):
        a = np.abs(x)
        t = 1 / S
        lay(col[..., :3], (np.abs(a - 5.4) < 0.2) & (np.abs((y + 30) % 1.5 - 0.75) < 0.2), (150, 142, 134))
        lay(col[..., :3], (a < 5.0) & (np.abs((x + 30) % 1.5 - 0.75) < 0.2) & (np.abs(np.abs(y) - (f.h / S / 2 - 0.55)) < 0.2), (150, 142, 134))
        col[..., :3][np.abs(a - 4.75) < t / 2] *= 0.4
        col[..., :3][np.abs(a - 4.5) < t / 2] += 18
        slit = (np.abs((a + 30) % 2.5 - 1.25) < 0.75) & (a < 4.4) & (np.abs(y) < 1.4)
        lay(col, slit, (9, 8, 9, 255))
        if phase < 3:
            lay(col, slit & (np.abs((a + 30) % 2.5 - 1.25) < 0.4) & (np.abs(y) < 1.1), GLOWS[phase][3 if phase == 0 else 2])
    return col


def star(f, phase):
    """The sign on the front of it: the star of his arena, alight."""
    x, y = f.x.copy(), f.y - STAR[1]
    col = iron(f, phase, light=0.12)
    if f.side == "front":
        r, a = np.hypot(x, y), np.arctan2(x, -y)
        lay(col, np.abs(r - 3.0) < 0.17, GLOWS[phase][1 if phase else 2])
        for k in range(5):
            a0, a1 = (2 * math.pi * k / 5 + math.pi * 0, 2 * math.pi * (k + 2) / 5)
            p, q = np.array((math.sin(a0), -math.cos(a0))) * 2.95, np.array((math.sin(a1), -math.cos(a1))) * 2.95
            v = q - p
            u = np.clip(((x - p[0]) * v[0] + (y - p[1]) * v[1]) / (v @ v), 0, 1)
            lay(col, np.hypot(x - p[0] - v[0] * u, y - p[1] - v[1] * u) < 0.17, GLOWS[phase][1 if phase else 2])
    return col


def rim(f, phase):
    x, y = f.x - f.x.mean(), f.y - f.y.mean()
    col = iron(f, phase, light=0.1)
    if f.side == "front":
        lay(col[..., :3], (np.abs((x + 30) % 2 - 1) < 0.2) & (np.abs(y) < 0.2), (158, 150, 142))
    return col


def joint(f, phase):
    """Where his legs come out of the bowl: rings, and red light between them."""
    u = np.abs(f.x) if f.side not in ("left", "right") else np.zeros(f.x.shape)
    col = iron(f, phase, light=-0.05, stops=HORN, rust=0.4)
    k = (u + 40) % 1.25
    if f.side not in ("left", "right"):
        gap = k < 0.5
        lay(col, gap, GLOWS[phase][2])
        lay(col, np.abs(k - 0.25) < 0.13, GLOWS[phase][1])
    return col


def plate(f, phase, light=0.0):
    return iron(f, phase, light=0.06 + light)


def blade(f, phase, start, long):
    """His legs' armour: long plates, their edges ground bright down to the point."""
    u = np.clip((np.abs(f.x) - start) / long, 0, 1)
    z, y = f.z.copy(), f.y.copy()
    col = iron(f, phase, light=0.02, seed=231)
    # two bright lines along each side of it, as on something that has been ground
    a = z if f.flat else y
    lo, hi = a.min() - 0.125, a.max() + 0.125
    e = np.minimum(a - lo, hi - a) / max(0.01, hi - lo)
    lay(col[..., :3], (np.abs(e - 0.17) < 0.032) & (noise(f.x, y, z, 1.4, 233) > 0.3), np.array((118, 113, 107)))
    col[..., :3][(np.abs(e - 0.245) < 0.04)] *= 0.6
    # and darker, polished, toward its point
    k = np.clip((u - 0.55) / 0.45, 0, 1)[..., None]
    col[..., :3] = col[..., :3] * (1 - 0.6 * k) + np.array((26, 24, 28)) * 0.6 * k
    tip = np.clip((u - 0.86) / 0.14, 0, 1)[..., None]
    col[..., :3] += tip * np.array((58, 54, 60))
    return col


def horn(f, phase):
    f = mirrored(f)
    n = noise(f.x, f.y, f.z, 2.2, 241) * 0.7 + (grain(f, 243) + 0.5) * 0.3
    col = tones((n - 0.5) * 1.1 + 0.42, HORN)
    a = f.x if f.side in ("front", "back", "top", "bottom") else f.z
    col[..., :3][(a * 1.0 + f.y + 60) % 1.0 < 0.2] *= 0.72
    return bevel(col, f, 0.8)


def spine(f, phase):
    f = mirrored(f)
    col = tones(np.clip(0.55 + (noise(f.x, f.y, f.z, 1.6, 245) - 0.5) * 1.1 + (0.2 if f.side == "top" else 0), 0, 1), IVORY)
    if f.side == "bottom":
        col[..., :3] *= 0.6
    if phase == 3:
        col[..., :3] *= 0.4
    col[..., 3] = 255
    return col


# ---------------------------------------------------------------- his face
def socket(f, phase):
    col = skin(f, phase, -0.34)
    return col


def eye(f, phase):
    """Slanted, red, and alight."""
    x, y = np.abs(f.x) - EYE[0], f.y - EYE[1]
    y = y - x * 0.22
    glow = ((255, 236, 196, 2), (255, 96, 48, 4), (232, 26, 18, 6), (92, 8, 10, 60)) if phase == 0 else GLOWS[phase]
    r = np.hypot(x / 2.4, y / 1.1)
    col = tones(np.clip(r * 1.05, 0, 1), glow)
    if f.side == "front":
        lay(col, r > 1.0, (24, 13, 11, 255))
        lay(col, np.abs(x + 0.3) < 0.3 * (1 - (y / 1.15) ** 2), (30, 3, 4, 255) if phase < 3 else (10, 8, 8, 255))
        if phase < 3:
            lay(col, np.hypot(x - 0.7, y - 0.35) < 0.24, (255, 255, 246, 2))
    return col


def nose(f, phase):
    x, y = np.abs(f.x), f.y.copy()
    col = skin(f, phase, -0.05)
    if f.side == "front":
        lay(col, np.hypot((x - 0.95) / 0.62, (y - NOSE[1] - 0.8) / 0.55) < 1, (20, 9, 9, 255))
        col[..., :3][np.abs((y - x * 0.4 + 60) % 0.9 - 0.45) < 0.12] *= 0.72
    return col


def teeth(up):
    def how(f, phase):
        """Broad and uneven, worn, with gaps between."""
        a = f.x if f.side in ("front", "back") else f.z
        k = (a + 60.0) % 1.5
        which = np.floor((a + 60.0) / 1.5)
        long = 0.72 + 0.28 * ((np.abs(which - 39.5) * 0.618) % 1)
        t = f.j / f.h if up else 1 - (f.j + 1) / f.h
        col = tones(np.clip(1.02 - t * 0.55 + (noise(f.x, f.y, f.z, 0.8, 251) - 0.5) * 0.5 - np.abs(k - 0.75) * 0.5, 0, 1), IVORY)
        col[..., 3] = 255
        near = np.abs(k - 0.75)
        col[(near > 0.66 - np.clip((t - long * 0.72) / 0.5, 0, 1)) | (t > long)] = CLEAR
        blood = (t < 0.22) & (col[..., 3] > 0)
        col[..., :3][blood] = col[..., :3][blood] * 0.5 + np.array((120, 22, 18)) * 0.5
        if phase == 3:
            col[..., :3] *= 0.45
        if f.flat:
            col[...] = CLEAR
        return col
    return how


def gums(f, phase):
    col = tones(noise(f.x, f.y, f.z, 1.6, 253), ((74, 14, 14), (142, 34, 28), (176, 58, 44)))
    if phase == 3:
        col[..., :3] *= 0.35
    return col


def throat(f, phase):
    col = tones(noise(f.x, f.y, f.z, 2, 255), ((16, 5, 6), (54, 10, 11)))
    if phase in (1, 2):
        lay(col, noise(f.x, f.y, f.z, 1.8, 257) > 0.44, GLOWS[phase][3])
        lay(col, noise(f.x, f.y, f.z, 1.8, 257) > 0.58, GLOWS[phase][2])
    return col


# ---------------------------------------------------------------- his gun
def gun(f, phase):
    col = iron(f, phase, light=0.0, stops=GUNMETAL, rust=0.35, seed=261)
    if not f.flat:
        a = f.z if f.side in ("left", "right") else f.x
        col[..., :3][(a + 60) % 3.0 < 0.26] *= 0.4
    return col


def barrel(f, phase):
    col = iron(f, phase, light=0.1, stops=GUNMETAL, much=0.5, rust=0.2, seed=263)
    col[..., :3][np.abs((f.z + 40) % 3.3) < 0.26] *= 0.45
    if f.side == "front":
        lay(col, (f.i > 0) & (f.i < f.w - 1) & (f.j > 0) & (f.j < f.h - 1), (6, 5, 7, 255))
    return col


def ring(f, phase):
    """A plate the barrels go through."""
    x, y = f.x.copy(), f.y.copy()
    col = iron(f, phase, light=0.06, stops=GUNMETAL, much=0.7, rust=0.2, seed=265)
    if f.side in ("front", "back"):
        cx, cy = x, y - y.mean()
        r, a = np.hypot(cx, cy), np.degrees(np.arctan2(cx, cy)) % 60
        lay(col, (np.abs(r - 1.9) < 0.58) & (np.abs(a - 30) < 18), (8, 8, 10, 255))
        lay(col, r < 0.5, (150, 148, 160, 255))
    return col


def belt(f, phase):
    """Rounds, side by side: each with a bit of his fire in it."""
    b = f.z if f.flat else f.y
    k = (b + 40) % 0.75
    col = tones(np.clip(1 - np.abs(k - 0.34) * 2.4 + grain(f, 267) * 0.2, 0, 1), ((70, 46, 16), (134, 94, 34), (196, 150, 62)))
    lay(col, k > 0.62, (16, 13, 12, 255))
    if not f.flat and phase < 3:
        lay(col, (f.i == f.w - 1) & (k <= 0.62), (96, 226, 70, 20))
    return col


# (these are drawn by adding them to what's behind: the darker, the less of it)
def flare(inner, outer):
    def how(f, phase):
        return tones(noise(f.x, f.y, f.z, 1.2, 103), (outer, inner))
    return how


FIRE = flare((190, 255, 140, 255), (52, 150, 40, 255))
EMBER = flare((255, 196, 110, 255), (184, 60, 20, 255))


def cells(a, b, size):
    """How far each place is from the nearest edge of a honeycomb."""
    q, r = size, size * math.sqrt(3)
    best = np.full(a.shape, 99.0)
    second = best.copy()
    for ox, oy in ((0, 0), (q / 2, r / 2)):
        u, v = (a + ox + 60 * q) % q - q / 2, (b + oy + 60 * r) % r - r / 2
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                d = np.hypot(u - i * q, v - j * r)
                second = np.where(d < best, best, np.minimum(second, d))
                best = np.minimum(best, d)
    return second - best


def shield(f, phase):
    """The Hellshield: cells of green light, bright along their edges."""
    a, b = f.x - f.x.mean(), f.y - f.y.mean()
    edge = cells(a, b, SQUARE / 6)
    n = noise(f.x, f.y, f.z, 6, 271)
    glow = 0.05 + 0.10 * n + 0.5 * np.clip(1 - edge / 0.42, 0, 1) + 0.16 * np.clip(1 - edge / 1.3, 0, 1)
    col = np.zeros((*a.shape, 4))
    col[..., :3] = np.array((84, 255, 70)) * glow[..., None]
    col[..., 3] = 255
    return col


def corner(way):
    def how(f, phase):
        """And the three-sided pieces between its squares: those below stand on their point (what's black isn't seen)."""
        a, b = f.x - f.x.mean(), (f.y - f.y.mean()) * way
        col = shield(f, phase)
        s = SQUARE / math.sqrt(3) / 2 + 0.1                 # (from its middle to each of its sides)
        inside = np.maximum(b, np.maximum(-b / 2 + a * math.sqrt(3) / 2, -b / 2 - a * math.sqrt(3) / 2)) < s
        col[..., :3][~inside] = 0
        return col
    return how


# =============================================================================
# Him
# =============================================================================
PIVOT = (0, 21, 0)                      # what his body turns about
RIM = 25.0                              # how high the edge of his bowl is
# his legs: which, where its hip is and where its foot stands (at his right; those at his left are the same, mirrored)
LEGS = (("1", (-10.5, 21.0, -10.0), (-25.0, 0.0, -20.5)), ("2", (-10.5, 21.0, 10.5), (-25.0, 0.0, 21.0)))
COXA, THIGH = 5.0, 11.0                 # from the hip to where the leg goes up, and from there to the knee
# the blade he stands on, from the knee to its point: (how far along, how far out from the straight), and how thick it is from there on (across, sideways)
CLAW = ((0.0, 0.0, 8, 6), (6.0, 1.4, 8, 6), (12.0, 2.3, 7, 5), (17.0, 2.4, 5, 4), (21.5, 1.6, 4, 3), (25.0, 0.2, 3, 2), (28.0, -1.7, 2, 1), (30.2, -3.7, 1, 1))
TIP = CLAW[-1][:2]
ARM, GUN = (0.0, 13.5, 1.0), (0.0, 10.0, -1.0)      # what his gun's arm hangs from, and what the gun turns about
MUZZLE = (0.0, 10.0, -21.0)
EYE, NOSE, MOUTH, STAR = (3.8, 37.0, -16.0), (0.0, 33.0, -19.0), (0.0, 28.6, -17.0), (0.0, 25.0, -16.0)
GLOW = (0.0, 27.2, -20.0)


def bends(hip, foot):
    return reach(hip, foot, COXA, THIGH, TIP)


def leg(m, name, hip, foot, left):
    """One of the four: rings of light, a thigh that a lobe of him has grown over, a knee with horns, and from there down a blade."""
    g = m.g
    hx, hy, hz = hip
    s = -1 if left else 1
    side = "L" if left else "R"

    def at(o, y, z, size, how, part, turn=None, about=None, lean=0.0):
        """A box by how far out from the hip it begins, how high over it, and how far back; turned about a point."""
        more = {}
        if turn is not None:
            more = {"rotation": (lean, 0, s * turn), "pivot": (s * (hx - about[0]), hy + about[1], hz + (about[2] if len(about) > 2 else 0))}
        x = hx - o - size[0]
        return m.box((x if not left else -(x + size[0]), hy + y, hz + z), size, how, part, mirror=left, **more)

    def of(fn, *a):
        # (painted as if its hip were at nothing)
        def how(f, phase):
            f.x, f.y, f.z = f.x - hx, f.y - hy, f.z - hz
            return fn(f, phase, *a)
        return how

    def horned(o, y, z, up, lean, big=1.0):
        """A horn: three pieces of it, each more upright than the last."""
        made, px, py = [], o, y
        for n, (long, w, more) in enumerate(((5, 3, 0), (4, 2, 22), (5, 1, 44))):
            a = up + more
            made.append(at(px - 0.3, py - w / 2, z - w / 2, (long, w, w), of(horn), "horn%d" % n, a, (px, py, z), lean))
            px, py = px + (long - 0.8) * math.cos(math.radians(a)), py + (long - 0.8) * math.sin(math.radians(a))
        return made
    yaw, lift, bend = bends(hip, foot)
    hipb, thigh, shin = "hip%s%s" % (name, side), "thigh%s%s" % (name, side), "shin%s%s" % (name, side)
    g.bone(hipb, "body", (s * hx, hy, hz), rotation=(0, s * yaw, 0), cubes=[
        at(-1, -2.5, -2.5, (7, 5, 5), of(joint), "coxa"), at(1.4, -3.5, -3.5, (2, 7, 7), of(plate), "coxa_ring")])
    t = COXA
    g.bone(thigh, hipb, (s * (hx - t), hy, hz), rotation=(0, 0, s * lift), cubes=[
        at(t - 2, -2.5, -2.5, (12, 5, 5), of(plate), "thigh_a"),
        at(t + 1, -3.4, -3, (7, 3, 6), of(blade, 60, 1), "thigh_guard"),
        # (the lobe that has grown over it, and the ribs that hold it there)
        at(t - 4, 1, -4.5, (11, 5, 9), of(mind, 0.92, 7.0), "lobe_a"), at(t - 3, 5.8, -3.5, (8, 2, 7), of(mind, 1.0, 7.0), "lobe_b"),
        at(t + 6.6, 0.6, -3.5, (3, 4, 7), of(mind, 0.86, 7.0), "lobe_c"), at(t - 1.5, -1.5, -5.4, (7, 5, 1), of(mind, 0.8, 7.0), "lobe_d"), at(t - 1.5, -1.5, 4.4, (7, 5, 1), of(mind, 0.8, 7.0), "lobe_d"),
        *(at(t + 1.4 + 2.8 * k, 3.6, z_ * 4.9 - 0.5, (6, 1, 1), of(spine), "rib_a", -118, (t + 1.4 + 2.8 * k, 4.1, z_ * 4.9)) for k in range(3) for z_ in (-1, 1)),
        *(at(t + 6.4, 4.2, k * 2.6 - 0.5, (6, 1, 1), of(spine), "rib_a", -32, (t + 6.4, 4.7)) for k in (-1, 0, 1))])
    k = t + THIGH
    cubes = [at(k - 4, -4, -3.5, (8, 8, 7), of(plate, 0.05), "knee"), at(k - 2.5, 3.2, -4, (5, 2, 8), of(blade, 60, 1), "knee_cap"), at(k - 2, -2, -4.4, (4, 4, 1), of(plate, 0.16), "knee_bolt"), at(k - 2, -2, 3.4, (4, 4, 1), of(plate, 0.16), "knee_bolt")]
    # its horns: a big one that goes up from the knee, and one at each side of it
    # (how far they lean from the shin's own way: it points down, so what goes up on it goes back along it)
    cubes += horned(k - 1.6, 2.8, 0.0, 126, 0) + horned(k + 0.8, 2.6, -3.0, 108, -16) + horned(k + 0.8, 2.6, 3.0, 108, 16)
    for n, ((a0, u0, w, d), (a1, u1, _, _)) in enumerate(zip(CLAW, CLAW[1:])):
        long = math.ceil(math.hypot(a1 - a0, u1 - u0)) + (1 if n < 6 else 0)
        turn = math.degrees(math.atan2(u1 - u0, a1 - a0))
        cubes.append(at(k + a0, u0 - w / 2, -d / 2, (long, w, d), of(blade, k + 2, 27), "claw%d" % n, turn, (k + a0, u0)))
        if n in (1, 2):
            # (a second plate over its outer side)
            cubes.append(at(k + a0 - 1.5, u0 + w / 2 - 0.6, -d / 2 + 1, (long + 1, 1, d - 2), of(blade, k + 2, 27), "guard%d" % n, turn + 3, (k + a0, u0)))
    g.bone(shin, thigh, (s * (hx - k), hy, hz), rotation=(0, 0, s * bend), cubes=cubes)


# half of the brain, box by box: (x from the middle, y, z, width, height, depth); and what's in its cleft
LOBE = ((0.5, 24, -11, 15, 14, 23), (0.5, 24, -14, 11, 14, 29), (15.5, 27, -8, 1, 9, 17), (0.5, 38, -9, 13, 4, 19), (0.5, 38, -12, 9, 4, 25),
        (0.5, 42, -7, 10, 3, 15), (0.5, 42, -10, 6, 3, 20), (0.5, 45, -5, 6, 2, 11), (1.0, 26, 14, 9, 9, 2))
CLEFT = ((24, -13.5, 13, 28), (37, -11.5, 4, 24), (41, -9.5, 3, 19), (44, -4.5, 2, 10))
OCTAGON = math.tan(math.radians(22.5))


def around_him(box, high, far, tilt, size, how, part, first=0.0, times=8):
    """A plate so far out from his middle at the front, leaned back so far under him, and again all round him."""
    w, h, d = size
    return [box((-w / 2, high - h / 2, -far), size, how, part, rotation=(tilt, first + 360 * k / times, 0), pivot=(0, high, 0)) for k in range(times)]


def boss():
    m = Model("geometry.zt.asmodeus", 74, 150, (0, 62, 0), wide=144, gap=1)
    g, box = m.g, m.box
    g.bone("root")
    g.bone("body", "root", PIVOT)

    def pair(origin, size, how, part, **k):
        """At his right, and its image at his left."""
        (x, y, z), (w, h, d) = origin, size
        turn = k.pop("rotation", None)
        pivot = k.pop("pivot", None)
        r = dict(k, rotation=(turn[0], -turn[1], -turn[2]), pivot=(-pivot[0], pivot[1], pivot[2])) if turn else k
        l_ = dict(k, rotation=turn, pivot=pivot) if turn else k
        return [box((-x - w, y, z), size, how, part, **r), box((x, y, z), size, how, part, mirror=True, **l_)]
    # ---- the bowl: two rings of plates, one leaning in under the other, a floor and an edge
    hull = around_him(box, RIM, 16.0, 12, (13, 7, 2), bowl, "bowl_a") + around_him(box, RIM, 15.6, 37, (12, 7, 2), bowl, "bowl_b") + around_him(box, RIM + 0.6, 17.0, 0, (15, 2, 3), rim, "rim")
    hull += [box((-8, 12.6, -8), (16, 2, 16), plate, "floor"), box((-8, 12.7, -8), (16, 2, 16), plate, "floor", rotation=(0, 45, 0), pivot=(0, 13, 0)),
             box((-4, RIM - 4, -16.2), (8, 8, 1), star, "star", rotation=(35, 0, 0), pivot=(0, RIM, 0))]
    g.bone("hull", "body", PIVOT, cubes=hull)
    # ---- the brain
    g.bone("brain", "body", (0, RIM, 0))
    g.bone("cleft", "brain", (0, RIM, 0), cubes=[box((-0.5, y - 0.5, z), (1, h, d), cleft) for y, z, h, d in CLEFT])
    for side, s in (("R", -1), ("L", 1)):
        cubes = [box((-x - w if s < 0 else x, y, z), (w, h, d), brain, "lobe%d" % n, mirror=s > 0) for n, (x, y, z, w, h, d) in enumerate(LOBE)]
        g.bone("lobe" + side, "brain", (s * 0.5, RIM, 0), cubes=cubes)
    # ---- his face, grown into the front of it
    ex, ey, ez = EYE
    face = [box((-7, 31, -16), (14, 10, 3), socket), box((-5, 40, -16), (10, 3, 5), skin), box((-1.5, 35, -18), (3, 6, 3), skin, "bridge"),
            box((-2.5, 32.6, -19), (5, 3, 4), nose), box((-6, 31.4, -18), (12, 2, 5), skin, "lip")]
    face += pair((5.5, 31.4, -17.2), (4, 4, 4), skin, "cheek") + pair((7.4, 34, -15.6), (3, 7, 4), skin, "temple") + pair((5.6, 26.4, -16.6), (3, 6, 4), skin, "jowl")
    g.bone("face", "brain", (0, 33, -13), cubes=face)
    for side, s in (("R", -1), ("L", 1)):
        x = s * ex
        g.bone("eye" + side, "face", (x, ey, ez), cubes=[box((x - 2.5, ey - 1.5, ez - 0.3), (5, 3, 1), eye, "eye", mirror=s > 0)])
        g.bone("brow" + side, "face", (x, ey + 2.2, ez), rotation=(0, 0, s * -16), cubes=[
            box((x - 4, ey + 0.9, ez - 2.8), (8, 2, 4), skin, "brow", mirror=s > 0), box((x - 3, ey + 2.6, ez - 1.8), (6, 2, 3), skin, "brow_b", mirror=s > 0)])
    g.bone("maw", "face", (0, 31.6, -13), cubes=[
        box((-5.5, 28.9, -17.6), (11, 2, 0), teeth(True), "teeth_up"), box((-5.5, 30.6, -17.5), (11, 1, 4), gums, "gum"), box((-5.5, 24.6, -14.6), (11, 7, 1), throat, "throat"),
        *pair((4.4, 27.6, -18), (1, 4, 1), spine, "fang"), *pair((1.4, 28.4, -17.9), (1, 3, 1), spine, "fang_b")])
    g.bone("jaw", "face", (0, 27.4, -12.6), cubes=[
        box((-6, 22.8, -18.2), (12, 2, 6), skin, "jaw"), box((-4.5, 21.8, -17.6), (9, 1, 5), skin, "chin"), box((-5.5, 24.7, -17.8), (11, 2, 0), teeth(False), "teeth_low"),
        box((-5.5, 24.3, -17.6), (11, 1, 4), gums, "gum"), *pair((3.2, 24.4, -18.1), (1, 4, 1), spine, "tusk")])
    # (what gathers in his mouth before he spits it)
    mx, my, mz = GLOW
    g.bone("glow", "face", GLOW, cubes=[box((-2, my - 2, mz - 2), (4, 4, 4), EMBER, "glow_a"), box((-5, my - 0.5, mz - 0.5), (10, 1, 1), EMBER, "glow_b"), box((-0.5, my - 5, mz - 0.5), (1, 10, 1), EMBER, "glow_c")])
    # ---- the Devil Gatling, on its arm
    ax, ay, az = ARM
    gx, gy, gz = GUN
    g.bone("arm", "body", ARM, cubes=[box((-2.5, gy - 0.4, az - 2.5), (5, 4, 5), joint, "arm_joint"), box((-3.5, 12, az - 3.5), (7, 2, 7), plate, "arm_ring")])
    g.bone("gun", "arm", GUN, cubes=[
        box((-3, gy - 3, gz - 4), (6, 6, 8), gun, "gun_body"), box((-2, gy - 2, gz + 4), (4, 4, 3), gun, "gun_back"), box((-3.5, gy - 1.5, gz - 3), (7, 3, 5), plate, "gun_cheek"),
        box((-2.5, gy - 2.5, gz - 7), (5, 5, 3), gun, "gun_neck"), box((-0.5, gy + 2.6, gz - 6), (1, 1, 9), plate, "gun_rail"),
        *pair((3.0, gy - 0.8, gz - 0.6), (1, 6, 2), belt, "belt", rotation=(0, 0, -8), pivot=(3.6, gy, gz))])
    tubes = []
    for n in range(6):
        a = math.radians(60 * n + 30)
        tubes.append(box((math.sin(a) * 1.95 - 1, gy + math.cos(a) * 1.95 - 1, MUZZLE[2]), (2, 2, 13), barrel, "barrel", inflate=-0.08))
    g.bone("barrels", "gun", (0, gy, gz - 8), cubes=tubes + [box((-3, gy - 3, z), (6, 6, 1), ring, "ring") for z in (-19.8, -14.4, -9)])
    mz = MUZZLE[2]
    g.bone("flash", "gun", (0, gy, mz), cubes=[
        box((-1.5, gy - 1.5, mz - 7), (3, 3, 7), FIRE, "flash_a"), box((-4, gy - 0.5, mz - 3.6), (8, 1, 3), FIRE, "flash_b"), box((-0.5, gy - 4, mz - 3.6), (1, 8, 3), FIRE, "flash_c")])
    # ---- and his legs
    for left in (False, True):
        for name, hip, foot in LEGS:
            leg(m, name, hip, foot, left)
    return m.pack()


SHELL = (0.0, 20.0, 0.0), 36.0          # the Hellshield's middle, and how far it is from there
SQUARE = 30                             # how big its squares are: as makes them meet (twice as far, times the tangent of 22.5 degrees)


def hellshield():
    """A ball of eighteen squares and eight corners, all of them alike: it goes round him."""
    m = Model("geometry.zt.hellshield", 80, 150, (0, 62, 0), wide=128)
    (_, c, _), r = SHELL
    w = SQUARE
    m.g.bone("root")
    cubes = []
    for yaw, pitches in ((0, (0, 45, 90, 135, 180, 225, 270, 315)), (90, (0, 45, 135, 180, 225, 315)), (45, (0,)), (135, (0,)), (225, (0,)), (315, (0,))):
        cubes += [m.box((-w / 2, c - w / 2, -r), (w, w, 0), shield, "square", rotation=(p, yaw, 0), pivot=(0, c, 0)) for p in pitches]
    tip = math.degrees(math.asin(1 / math.sqrt(3)))
    for yaw in (45, 135, 225, 315):
        cubes += [m.box((-w / 2, c - w / 2, -r * 1.0556), (w, w, 0), corner(way), "corner%d" % (way > 0), rotation=(way * tip, yaw, 0), pivot=(0, c, 0)) for way in (1, -1)]
    m.g.bone("shield", "root", (0, c, 0), cubes=cubes)
    return m.pack()


# =============================================================================
SMALL = {"hellshield": hellshield}
LOOKS = (("front", 0, 4, 0), ("quarter", -38, 14, 0), ("side", -90, 6, 1), ("back", 152, 16, 1), ("above", -30, 50, 2), ("under", -24, -26, 2), ("dead", 30, 10, 3), ("face", -16, 4, 0), ("face_b", -24, 4, 1), ("face_c", 20, 4, 2))
HALOS = {"flash", "glow"}
LIMBS = {part + n + side for part in ("hip", "thigh", "shin") for n in "12" for side in "rl"} | {"arm", "gun", "barrels"}


def draw(job):
    from preview import render
    name, yaw, pitch, skin_ = job
    render(os.path.join(RP, "models/entity/asmodeus.geo.json"), os.path.join(RP, "textures/entity/asmodeus/asmodeus_%d.png" % skin_),
           os.path.join(os.environ.get("LOOK", "/tmp"), "asmo_%s.png" % name), None, yaw=yaw, pitch=pitch, size=900, hidden=HALOS | LIMBS if name.startswith("face") else HALOS)


def save(canvas, name):
    """(a little coarser in its shades than it was painted, which nobody sees: it's half as big a file)"""
    a = np.asarray(to_image(canvas.a)).copy()
    a[..., :3] = np.minimum(a[..., :3].astype(int) // 6 * 6 + 3, 255)
    a[a[..., 3] == 0] = 0
    Image.fromarray(a).save(out("textures", "entity", "asmodeus", name + ".png"), optimize=True)


def skin_of(n):
    save(boss().draw(n), "asmodeus_%d" % n)


def main():
    from concurrent.futures import ProcessPoolExecutor
    m = boss()
    geos = [m.g]
    for name, made in SMALL.items():
        q = made()
        save(q.draw(0), name)
        geos.append(q.g)
    with open(out("models", "entity", "asmodeus.geo.json"), "w") as f:
        json.dump(geometry_file(*geos), f, indent="\t")
        f.write("\n")
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(skin_of, range(4)))
        print("asmodeus: %d boxes, %d x %d" % (sum(len(b.get("cubes", ())) for b in m.g.bones), m.g.tw * S, m.g.th * S))
        if "--look" in sys.argv:
            list(pool.map(draw, LOOKS))


if __name__ == "__main__":
    main()
