"""Draws the Dread Tower and what lives in it (gen_dread.py builds the tower, gen_dread_data.py
writes the data, gen_dread_anims.py animates):

  blocks      its black-green bricks in three states of decay, the Dread Light (green fire under
              glass, always turning), the lantern and the brazier with their green flames, the rune
              in each of its ten floors, and the rust-eaten iron of its gates
  mobs        the Dread Zombie and the Dread Skeleton, overgrown and half eaten away (their armor is
              real armor, worn over these); the Dread Knight, in black plate of its own; and the
              Dread Lich: a crowned skull, ribs with a green fire burning in them, a torn emerald
              robe that ends in mist where legs would be, and a great black staff with a green orb.
              In his second phase the fire has got into everything he wears
  the rest    the orb he shoots, his flames, the spikes of light his surges throw up, his boss bar

    python3 tools/gen_dread_art.py
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from geobuild import Geo, geometry_file  # noqa: E402
from gen_tower_art import (BONE_FACE, CLEAR, DEAD_FACE, SIGNS, SKULL, dead_geometry, face, halo_skin,  # noqa: E402
                           orb_skin, out, soul_bar, tatter)
from texlib import Canvas, Painter, fbm, lerp, to_image, value_noise  # noqa: E402

# the Dread Lich's green, from its depths to its heart
DEEP, GREEN, HOT, WHITE = (8, 66, 34), (38, 196, 88), (146, 255, 158), (228, 255, 226)
STONE_D, STONE_M, STONE_L = (25, 31, 30), (44, 54, 49), (72, 86, 76)
MORTAR = (13, 18, 17)
MOSS_D, MOSS_M, MOSS_L = (30, 44, 20), (56, 78, 32), (92, 116, 50)
RUST_D, RUST_M, RUST_L = (44, 26, 18), (84, 50, 30), (132, 82, 46)


# =============================================================================
# Bricks
# =============================================================================
# each course: where its joints fall (the pattern repeats every 16 pixels)
COURSES = ((0, (3, 11)), (4, (7, 15)), (8, (1, 10)), (12, (5, 13)))


def bricks(seed):
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, seed)
    rng = np.random.default_rng(seed)
    p.material(0, 0, 16, 16, STONE_D, STONE_M, STONE_L, contrast=0.9, grain=0.16)
    for top, joints in COURSES:
        for k, x0 in enumerate(joints):
            x1 = joints[(k + 1) % len(joints)]
            w = (x1 - x0) % 16
            shade = 0.86 + rng.random() * 0.3                    # no two bricks quite the same
            for i in range(1, w):
                x = (x0 + i) % 16
                for y in range(top, top + 3):
                    c.a[y, x, :3] *= shade
                c.blend_px(x, top, (116, 136, 120), 0.32)          # light along its upper edge
                c.blend_px(x, top + 2, MORTAR, 0.4)
            c.blend_px((x0 + 1) % 16, top + 1, (92, 108, 98), 0.2)
        c.rect(0, top + 3, 16, 1, MORTAR)
        for x in joints:
            c.rect(x, top, 1, 3, MORTAR)
    return c, p, rng


def crack(c, points):
    """A crack through points (x, y): black, its lower lip catching the light."""
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        n = max(abs(x1 - x0), abs(y1 - y0), 1)
        for i in range(n + 1):
            x, y = round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n)
            c.px(x, y, (5, 7, 7))
            c.blend_px(x + 1, y + 1, (86, 100, 90), 0.3)


def cracked_bricks():
    c, p, rng = bricks(9611)
    crack(c, ((2, 0), (4, 3), (3, 5), (6, 8), (5, 11), (8, 15)))
    crack(c, ((15, 3), (12, 5), (13, 8), (10, 9), (6, 8)))
    crack(c, ((13, 8), (14, 12), (12, 15)))
    for x, y in ((4, 3), (5, 4), (12, 5), (6, 9), (7, 9), (13, 12), (9, 0), (10, 1)):       # chips gone from it
        c.px(x, y, (6, 8, 8))
        c.blend_px(x, y + 1, (86, 100, 90), 0.25)
    return c


def rotten_bricks():
    """Eaten away, and what's eating it: moss, mould, and something green running down."""
    c, p, rng = bricks(9621)
    crack(c, ((1, 1), (3, 4), (2, 7), (4, 9)))
    crack(c, ((12, 0), (11, 3), (13, 6), (12, 9)))
    for x, y, w, h in ((10, 9, 3, 2), (11, 11, 2, 1), (4, 1, 2, 2), (5, 3, 1, 1), (0, 13, 2, 2)):          # holes
        c.rect(x, y, w, h, (4, 6, 6))
        c.rect(x, y + h, w, 1, (52, 62, 55))
    field = value_noise(16, 16, 3.4, 9623) * 0.7 + rng.random((16, 16)) * 0.3
    for y in range(16):
        for x in range(16):
            n = field[y, x] + (0.12 if y % 4 == 3 else 0)                  # moss keeps to the joints
            if n > 0.66:
                c.px(x, y, MOSS_L if n > 0.86 else MOSS_M if n > 0.75 else MOSS_D)
    for x, y0, n in ((7, 3, 4), (14, 7, 5), (3, 11, 3)):                    # it drips
        for i in range(n):
            c.blend_px(x, y0 + i, (44, 156, 72) if i == n - 1 else (26, 104, 50), 0.85)
    for x, y in ((6, 13), (13, 2), (9, 7)):                                # a few pale spots of mould
        c.px(x, y, (146, 168, 120))
    return c


# =============================================================================
# The light: fire under glass, one frame flowing into the next
# =============================================================================
FRAMES = 16


def swirl(w, h, frames, seed, waves=3):
    """Noise that tiles both ways and comes back round to where it started: frames x h x w, 0 to 1."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w]
    out = np.zeros((frames, h, w))
    for f in range(frames):
        t = 2 * math.pi * f / frames
        v = np.zeros((h, w))
        r = np.random.default_rng(seed)
        for _ in range(12):
            kx, ky = int(r.integers(-waves, waves + 1)), int(r.integers(-waves, waves + 1))
            if kx == ky == 0:
                kx = 1
            a, ph, w_t = r.random() + 0.4, r.random() * 2 * math.pi, int(r.integers(-2, 3))
            v += a * np.sin(2 * math.pi * (kx * xx / w + ky * yy / h) + ph + w_t * t)
        out[f] = v
    lo, hi = out.min(), out.max()
    return (out - lo) / (hi - lo)


def dread_light():
    c = Canvas(16, 16 * FRAMES, CLEAR)
    n = swirl(16, 16, FRAMES, 9633, waves=1)
    k = swirl(16, 16, FRAMES, 9637, waves=2)
    for f in range(FRAMES):
        for y in range(16):
            for x in range(16):
                # ribbons of light winding through the deep green, a slow glow behind them
                a, b = n[f, y, x], k[f, y, x]
                ribbon = max(max(0.0, 1 - abs(a - 0.5) * 9), 0.8 * max(0.0, 1 - abs(b - 0.55) * 8))
                t = min(1.0, 0.16 + a * 0.34 + ribbon * 0.72)
                col = lerp(DEEP, GREEN, min(1, t * 1.7)) if t < 0.6 else lerp(GREEN, HOT, (t - 0.6) / 0.28) if t < 0.88 else lerp(HOT, WHITE, (t - 0.88) / 0.12)
                c.px(x, f * 16 + y, tuple(int(k) for k in col[:3]))
    return c


def fire(width=16, height=16, frames=FRAMES, seed=9641):
    """A green flame, in a strip of frames that loops: columns of heat that lick upward and tear off."""
    c = Canvas(width, height * frames, CLEAR)
    n = swirl(width, height, frames, seed)
    m = swirl(width, height, frames, seed + 7)
    for f in range(frames):
        shift = int(round(f * height / frames)) * 2                    # it rises twice its height each time round
        for y in range(height):
            for x in range(width):
                u = abs(x + 0.5 - width / 2) / (width / 2)             # 0 in the middle, 1 at the edges
                up = 1 - (y + 0.5) / height                            # 0 at the foot, 1 at the top
                v = n[f, (y + shift) % height, x] * 0.65 + m[f, (y + shift) % height, (x + 3) % width] * 0.35
                heat = 1.22 - up * 1.12 - u ** 2.2 * (0.55 + up * 0.9) + (v - 0.5) * 1.35
                if heat < 0.24:
                    continue
                col = WHITE if heat > 1.06 else HOT if heat > 0.8 else GREEN if heat > 0.48 else (20, 128, 58)
                c.px(x, f * height + y, col)
    return c


def lantern():
    """Black iron round a green flame: iron at the top left, the panes at the top right, the chain below."""
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9651)
    p.material(0, 0, 8, 8, (17, 19, 21), (32, 36, 38), (62, 70, 70), contrast=1.0, grain=0.2)
    c.rect(0, 0, 8, 1, (78, 88, 86))
    c.rect(0, 7, 8, 1, (12, 14, 15))
    for y in range(8):                                                 # the panes: 8 to 16 across, 0 to 8 down
        for x in range(8):
            d = math.hypot((x + 0.5 - 4) / 3.2, (y + 0.5 - 4.6) / 4.0)
            col = WHITE if d < 0.36 else HOT if d < 0.68 else GREEN if d < 1.02 else (18, 112, 52)
            c.px(8 + x, y, col)
    for y in range(8, 16):                                             # the chain: 0 to 3 across
        a = (y - 8) % 4
        for x in range(3):
            if (a in (0, 1) and x in (0, 2)) or (a in (2, 3) and x == 1):
                c.px(x, y, (74, 82, 82) if a in (0, 2) else (34, 38, 40))
    return c


def brazier():
    """The iron it's made of (left, and the rim along the top), and the coals (right, below)."""
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9661)
    p.material(0, 0, 16, 16, (16, 18, 20), (31, 35, 36), (58, 66, 64), contrast=1.0, grain=0.2)
    c.rect(0, 0, 16, 1, (86, 98, 92))
    c.rect(0, 1, 16, 1, (22, 25, 26))
    for x, y in ((2, 5), (6, 8), (4, 12), (1, 10), (7, 3)):            # rust
        c.px(x, y, RUST_M)
        c.px(x + 1, y, RUST_D)
    p2 = np.random.default_rng(9663)
    for y in range(8, 16):
        for x in range(8, 16):
            r = p2.random()
            c.px(x, y, WHITE if r > 0.93 else HOT if r > 0.76 else GREEN if r > 0.5 else (16, 60, 34) if r > 0.24 else (10, 16, 14))
    return c


# =============================================================================
# The runes and the gates
# =============================================================================
# what's cut into each floor's rune: a gate, a web, a skull, an axe, the Necromancer's orb, a
# withered tree, a flask, a book, a helm, the Lich's crown
GLYPHS = (
    ("..XXX..", ".X.X.X.", "X..X..X", "XXXXXXX", "X..X..X", "XXXXXXX", "X..X..X"),
    ("X..X..X", ".XXXXX.", ".X.X.X.", "XXXXXXX", ".X.X.X.", ".XXXXX.", "X..X..X"),
    (".XXXXX.", "XXXXXXX", "X..X..X", "XXXXXXX", ".XX.XX.", "..XXX..", "..X.X.."),
    ("XX.X.XX", "XXXXXXX", "XXXXXXX", "XX.X.XX", "...X...", "...X...", "...X..."),
    ("...X...", ".X...X.", "..XXX..", "X.XXX.X", "..XXX..", ".X...X.", "...X..."),
    ("X..X..X", ".X.X.X.", "..XXX..", "X..X..X", ".XXXXX.", "...X...", "..XXX.."),
    ("..XXX..", "...X...", "..X.X..", ".X...X.", "XXXXXXX", "XXXXXXX", ".XXXXX."),
    (".XX.XX.", "X..X..X", "X..X..X", "X..X..X", "X..X..X", "XXX.XXX", "...X..."),
    (".XXXXX.", "XXXXXXX", "X.....X", "XX.X.XX", "XX.X.XX", ".X.X.X.", "...X..."),
    ("X..X..X", "XX.X.XX", "XXXXXXX", "XXXXXXX", ".XXXXX.", ".......", "XXXXXXX"),
)
# waiting, fighting, won: the light in the cut, and at its hottest
LIGHTS = ((GREEN, HOT), ((232, 48, 36), (255, 196, 116)), ((52, 68, 58), (84, 102, 88)))


def rune(floor, phase):
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9701 + floor)
    p.material(0, 0, 16, 16, STONE_D, STONE_M, STONE_L, contrast=0.7, grain=0.12)
    c.rect(0, 0, 16, 1, STONE_L)
    c.rect(0, 0, 1, 16, STONE_L)
    c.rect(0, 15, 16, 1, MORTAR)
    c.rect(15, 0, 1, 16, MORTAR)
    light, hot = LIGHTS[phase]
    for y in range(16):
        for x in range(16):
            # (an eight-sided ring, not a round one: it isn't the other tower's)
            ax, ay = abs(x - 7.5), abs(y - 7.5)
            d = max(ax, ay, (ax + ay) * 0.72)
            if 6.0 < d <= 7.0:
                c.px(x, y, light)
            elif 5.2 < d <= 6.0:
                c.blend_px(x, y, light, 0.2 if phase < 2 else 0.1)
    rng = np.random.default_rng(9721 + floor)
    for x, y in ((1, 1), (14, 1), (1, 14), (14, 14)):
        c.px(x, y, hot)
    for y, row in enumerate(GLYPHS[floor]):
        for x, ch in enumerate(row):
            if ch == "X":
                c.px(4 + x + (x > 3), 4 + y + (y > 3), hot if phase < 2 and (x + y) % 3 == 0 else light)
                if x == 3:
                    c.px(8, 4 + y + (y > 3), light)
                if y == 3:
                    c.px(4 + x + (x > 3), 8, light)
    if phase == 1:
        for y in range(16):
            for x in range(16):
                c.blend_px(x, y, (255, 70, 30), max(0.0, 0.26 - math.hypot(x - 7.5, y - 7.5) * 0.02))
    for _ in range(7):                                                 # moss has got into it
        x, y = int(rng.integers(0, 16)), int(rng.integers(0, 16))
        if min(x, y, 15 - x, 15 - y) < 2:
            c.px(x, y, MOSS_M if rng.random() < 0.6 else MOSS_L)
    return c


def rune_side():
    c, p, rng = bricks(9731)
    for x0, y0, w, h in ((3, 3, 10, 1), (3, 12, 10, 1), (3, 3, 1, 10), (12, 3, 1, 10)):
        c.rect(x0, y0, w, h, (11, 15, 14))
    for x, y in ((5, 5), (10, 5), (5, 10), (10, 10), (7, 7), (8, 8)):
        c.px(x, y, (30, 118, 58))
    return c


def gate():
    """Iron eaten by rust, a green light still in it."""
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9741)
    p.material(0, 0, 16, 16, RUST_D, RUST_M, RUST_L, contrast=1.1, grain=0.24)
    p.blotches(0, 0, 16, 16, (30, 34, 34), threshold=0.5, soft=0.1)
    for x in range(0, 16, 2):
        for y in range(16):
            c.blend_px(x, y, (156, 112, 70) if x % 4 == 0 else (20, 16, 14), 0.4)
    for x, y in ((1, 2), (4, 7), (7, 12), (10, 3), (13, 9), (2, 14), (8, 5), (12, 14)):
        c.px(x, y, HOT)
        c.px(x, (y + 1) % 16, GREEN)
    return c


def glass():
    """Leaded glass, emerald, a pane or two of it cracked."""
    c = Canvas(16, 16, CLEAR)
    rng = np.random.default_rng(9671)
    for y in range(16):
        for x in range(16):
            lead = (x + y) % 8 == 7 or (x - y) % 8 == 0
            if lead:
                c.px(x, y, (22, 30, 27, 255))
            else:
                n = rng.random()
                c.px(x, y, (*((24, 150, 74) if n < 0.4 else (34, 178, 88) if n < 0.85 else (92, 224, 128)), 168))
    for x, y in ((3, 2), (4, 3), (4, 4), (11, 10), (12, 11), (12, 12), (13, 13)):
        c.px(x, y, (178, 255, 198, 214))
    return c


def cloth():
    """What hangs on the walls and lies on the floors: emerald once, moth-eaten since."""
    c = Canvas(16, 16, CLEAR)
    p = Painter(c, 9681)
    p.material(0, 0, 16, 16, (10, 58, 34), (18, 96, 54), (40, 140, 80), contrast=0.7, grain=0.16)
    for y in range(16):
        for x in range(16):
            if (x // 2 + y) % 2 == 0:
                c.blend_px(x, y, (4, 30, 18), 0.26)
    for x, y in ((2, 3), (3, 3), (9, 6), (12, 12), (13, 12), (5, 11), (10, 14), (14, 5)):
        c.px(x, y, (8, 34, 22))
    return c


def blocks():
    def tex(name, c):
        c.save(out("textures", "blocks", "zt_%s.png" % name))
    tex("dread_bricks", bricks(9601)[0])
    tex("cracked_dread_bricks", cracked_bricks())
    tex("rotten_dread_bricks", rotten_bricks())
    tex("dread_light", dread_light())
    tex("dread_fire", fire())
    tex("dread_lantern", lantern())
    tex("dread_brazier", brazier())
    tex("dread_glass", glass())
    tex("dread_cloth", cloth())
    for f in range(len(GLYPHS)):
        for ph in range(3):
            tex("dread_rune_%d_%d" % (f, ph), rune(f, ph))
    tex("dread_rune_side", rune_side())
    tex("dread_gate", gate())


# =============================================================================
# The undead (bones named as vanilla's: its animations drive them, and armor fits them)
# =============================================================================
# the green light in them (low alpha: it glows)
GLOW, GLOW_HOT = (62, 232, 112, 10), (208, 255, 216, 4)
GLOW_SOFT, GLOW_DIM = (30, 160, 74, 60), (20, 104, 52, 120)


def more(g, bone, *cubes):
    """Adds cubes to a bone that's there already."""
    b = next(b for b in g.bones if b["name"] == bone)
    b["cubes"] = list(b.get("cubes", [])) + list(cubes)


def growth(c, g, S, parts, seed, n):
    """Moss, mould and rot, in spots over these parts."""
    rng = np.random.default_rng(seed)
    for _ in range(n):
        f = g.faces(parts[int(rng.integers(0, len(parts)))], S)
        x, y, w, h = f[("front", "right", "left", "back", "top")[int(rng.integers(0, 5))]]
        if w < 3 or h < 3:
            continue
        a, b = x + int(rng.integers(0, w - 1)), y + int(rng.integers(0, h - 1))
        k = rng.random()
        tones = (MOSS_D, MOSS_M, MOSS_L) if k < 0.85 else ((30, 20, 18), (44, 30, 26), (58, 38, 32))
        for i in range(int(rng.integers(2, 9))):                         # (it creeps outward from where it took hold)
            if x <= a < x + w and y <= b < y + h:
                c.px(a, b, tones[min(2, int(rng.integers(0, 3)))] if i else tones[1])
            if rng.random() < 0.5:
                a += int(rng.integers(-1, 2))
            else:
                b += int(rng.integers(-1, 2))


def tabard(c, g, S, seed):
    """The rag at their belts: rotten emerald, the Lich's crown on it."""
    rng = np.random.default_rng(seed)
    p = Painter(c, seed)
    for side, (x, y, w, h) in g.faces("rag", S).items():
        if side in ("top", "bottom") or w < 1:
            continue
        p.material(x, y, w, h, (8, 34, 22), (16, 62, 38), (30, 96, 58), contrast=0.9)
        c.rect(x, y, w, S * 0.5, (62, 52, 32))
        for xx in range(int(x), int(x + w)):
            cut = int(rng.integers(0, int(3.4 * S)))
            c.rect(xx, y + h - cut, 1, cut, CLEAR)
    x, y, w, h = g.faces("rag", S)["front"]
    for j, row in enumerate(("X..X..X", "XX.X.XX", "XXXXXXX")):
        for i, ch in enumerate(row):
            if ch == "X":
                c.px(x + w / 2 - 3.5 + i, y + 2.4 * S * 0.8 + j, GLOW if j < 2 else GLOW_SOFT)


def dread_zombie():
    g = dead_geometry("geometry.zt.dread_zombie", False)
    g.part("tuft", 4, 2, 4)
    g.part("cap", 3, 1, 3)
    g.part("stem", 1, 2, 1)
    g.part("arm_up", 4, 6, 4)
    g.part("arm_bone", 2, 7, 2)
    # one arm's nothing but bone from the elbow; moss and pale mushrooms on that shoulder
    next(b for b in g.bones if b["name"] == "leftArm")["cubes"] = [g.cube("arm_up", (4, 18, -2)), g.cube("arm_bone", (5, 11.4, -1))]
    more(g, "leftArm", g.cube("tuft", (4.2, 23.2, -2.2)), g.cube("stem", (6.6, 25, -1)), g.cube("cap", (5.6, 26.6, -2)))
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9801)
    skin = ((44, 56, 38), (74, 92, 60), (112, 132, 88))
    bone = ((96, 100, 78), (142, 146, 116), (188, 190, 156))
    cloth = ((24, 26, 20), (42, 44, 32), (66, 68, 48))
    for part in ("head", "arm_r", "arm_up"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *skin, contrast=1.0)
            p.shade_edges(x, y, w, h, 0.22)
    for part in ("body", "leg_r", "leg_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *cloth, contrast=1.0)
            p.shade_edges(x, y, w, h, 0.2)
    for side, (x, y, w, h) in g.faces("arm_bone", S).items():
        p.material(x, y, w, h, *bone, contrast=0.9)
        if side not in ("top", "bottom"):
            c.rect(x, y + 3 * S, w, 1, (30, 30, 24))
    # his shirt has rotted off his ribs, a green light behind them
    x, y, w, h = g.faces("body", S)["front"]
    for yy in range(int(1.5 * S), int(8.5 * S)):
        for xx in range(int(1.2 * S), int(6.6 * S)):
            u = math.hypot((xx - 3.9 * S) / (2.9 * S), (yy - 5 * S) / (3.7 * S))
            if u < 1:
                c.px(x + xx, y + yy, bone[1] if (yy // 2) % 2 == 0 else GLOW_DIM if u > 0.7 else GLOW_SOFT)
            elif u < 1.16:
                c.px(x + xx, y + yy, (62, 22, 20))
    c.rect(x + w / 2 - 1, y + 2 * S, 2, 6 * S, bone[2])
    face(c, g.faces("head", S)["front"], DEAD_FACE, {"K": (12, 16, 10), "G": GLOW, "H": GLOW_HOT, "t": (176, 170, 132)})
    # half his face is skull
    fx, fy, fw, fh = g.faces("head", S)["front"]
    for yy in range(16):
        for xx in range(9, 16):
            if DEAD_FACE[yy][xx] == "." and xx > 9 + abs(yy - 8) * 0.35:
                c.px(fx + xx, fy + yy, bone[2] if (xx + yy) % 5 else bone[1])
    x, y, w, h = g.faces("head", S)["left"]
    p.material(x, y, 5, h, *bone, contrast=0.9)
    growth(c, g, S, ("head", "arm_r", "arm_up", "body", "leg_r", "leg_l"), 9803, 44)
    for part, tones in (("tuft", (MOSS_D, MOSS_M, MOSS_L)), ("cap", ((116, 98, 84), (168, 148, 128), (206, 190, 168))), ("stem", bone)):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *tones, contrast=1.0)
    x, y, w, h = g.faces("cap", S)["top"]
    c.px(x + 1, y + 2, GLOW)
    c.px(x + 4, y + 3, GLOW)
    tabard(c, g, S, 9805)
    c.save(out("textures", "entity", "zt_dread_zombie.png"))
    return g


def dread_skeleton():
    g = dead_geometry("geometry.zt.dread_skeleton", True)
    g.part("tuft", 3, 2, 3)
    g.part("root", 1, 7, 1)
    more(g, "rightArm", g.cube("tuft", (-6.8, 23, -1.6)))
    more(g, "leftLeg", g.cube("root", (3, 1, -1.4), rotation=(8, 0, 14), pivot=(3, 1, -1)))
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9811)
    bone = ((78, 86, 66), (122, 130, 100), (170, 176, 140))
    dark = (18, 24, 16)
    for part in ("head", "body", "arm_r", "arm_l", "leg_r", "leg_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *bone, contrast=1.0)
            p.shade_edges(x, y, w, h, 0.24)
    face(c, g.faces("head", S)["front"], BONE_FACE, {"K": dark, "G": GLOW, "H": GLOW_HOT, "t": (196, 198, 166)})
    x, y, w, h = g.faces("head", S)["front"]                             # a crack over one eye
    for dx, dy in ((11, 0), (11, 1), (10, 2), (11, 3), (12, 3)):
        c.px(x + dx, y + dy, dark)
    for side, (x, y, w, h) in g.faces("body", S).items():                # open ribs, two of them gone
        if side in ("top", "bottom"):
            continue
        for j in range(5):
            top = y + (1 + j * 1.9) * S
            if side in ("front", "back"):
                for k, gx in enumerate((x + S, x + w / 2 + S * 0.75)):
                    tall = S * 2.9 if side == "front" and k == 1 and j == 2 else S
                    c.rect(gx, top, w / 2 - 1.75 * S, tall, CLEAR)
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
    growth(c, g, S, ("head", "arm_r", "arm_l", "leg_r", "leg_l", "body"), 9813, 34)
    for part, tones in (("tuft", (MOSS_D, MOSS_M, MOSS_L)), ("root", ((40, 28, 18), (66, 48, 30), (96, 74, 48)))):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w >= 1 and h >= 1:
                p.material(x, y, w, h, *tones, contrast=1.0)
    tabard(c, g, S, 9815)
    c.save(out("textures", "entity", "zt_dread_skeleton.png"))
    return g


PLATE = ((14, 18, 18), (30, 37, 35), (62, 74, 68))
PLATE_EDGE = ((66, 60, 34), (112, 102, 56), (160, 148, 88))              # its edges: gold, long since tarnished
BLADE = ((26, 34, 32), (54, 68, 62), (112, 134, 122))


def knight_geometry():
    """Two and a half blocks tall as the client draws it (gen_dread_data.py scales it up), facing
    north, its greatsword in its right hand."""
    g = Geo("geometry.zt.dread_knight", 128, None, 4, 4, (0, 1.4, 0))
    g.part("helm", 9, 10, 9)
    g.part("ridge", 1, 4, 9)
    g.part("horn", 2, 5, 2)
    g.part("horn_tip", 1, 5, 1)
    g.part("plate", 11, 10, 7)
    g.part("belly", 8, 4, 5)
    g.part("fauld", 11, 4, 7)
    g.part("tabard", 5, 10, 1)
    g.part("cape", 12, 20, 1)
    g.part("pauldron", 6, 4, 8)
    g.part("spike", 1, 4, 1)
    g.part("arm", 4, 12, 4)
    g.part("gaunt", 5, 5, 5)
    g.part("leg", 4, 12, 4)
    g.part("greave", 5, 6, 5)
    g.part("blade", 3, 24, 1)
    g.part("tip", 2, 3, 1)
    g.part("guard", 9, 2, 2)
    g.part("grip", 1, 7, 1)
    g.part("pommel", 2, 2, 2)
    g.bone("root", pivot=(0, 0, 0))
    g.bone("waist", "root", (0, 12, 0))
    g.bone("body", "waist", (0, 24, 0), cubes=[
        g.cube("plate", (-5.5, 14.4, -3.5)), g.cube("belly", (-4, 11, -2.5)), g.cube("fauld", (-5.5, 9.4, -3.5)),
        g.cube("tabard", (-2.5, 2.6, -4), rotation=(-4, 0, 0), pivot=(0, 12, -4))])
    g.bone("cape", "body", (0, 24, 3.6), cubes=[g.cube("cape", (-6, 4.4, 3.6))])
    horns = []
    for sgn in (-1, 1):
        foot = (sgn * 4.4, 30, -1)
        horns.append(g.cube("horn", (foot[0] - 1, 30, -2), rotation=(0, 0, 52 * sgn), pivot=foot))
        tip = (sgn * (4.4 + 4.6 * math.sin(math.radians(52))), 30 + 4.6 * math.cos(math.radians(52)), -1)
        horns.append(g.cube("horn_tip", (tip[0] - 0.5, tip[1] - 0.4, -1.5), rotation=(0, 0, 8 * sgn), pivot=tip))
    g.bone("head", "body", (0, 24, 0), cubes=[g.cube("helm", (-4.5, 23.8, -4.7)), g.cube("ridge", (-0.5, 31, -4.6))] + horns)

    def arm(sgn):
        x = sgn * 6.4
        cubes = [g.cube("arm", (x - 2, 12, -2), mirror=sgn > 0), g.cube("gaunt", (x - 2.5, 10.6, -2.5), mirror=sgn > 0),
                 g.cube("pauldron", (x - 3 + sgn * 0.6, 21, -4), rotation=(0, 0, 8 * sgn), pivot=(x, 23, 0), mirror=sgn > 0)]
        for z in (-2.4, 0, 2.4):
            foot = (x + sgn * 1.4, 24.6, z)
            cubes.append(g.cube("spike", (foot[0] - 0.5, 24.6, z - 0.5), rotation=(0, 0, (30 if z else 22) * sgn), pivot=foot))
        return cubes
    g.bone("rightArm", "body", (-6, 22, 0), cubes=arm(-1))
    g.bone("rightItem", "rightArm", (-6.4, 12, 0))
    ax, ay = -6.4, 13                                                     # (the middle of his fist; gen_dread_anims.py turns the blade across his arm)
    g.bone("sword", "rightItem", (ax, ay, 0), cubes=[
        g.cube("grip", (ax - 0.5, ay - 3.4, -0.5)), g.cube("pommel", (ax - 1, ay - 5, -1), inflate=-0.2), g.cube("guard", (ax - 4.5, ay + 3.4, -1)),
        g.cube("blade", (ax - 1.5, ay + 5.2, -0.5)), g.cube("tip", (ax - 1, ay + 29, -0.5))])
    g.bone("leftArm", "body", (6, 22, 0), cubes=arm(1))
    g.bone("leftItem", "leftArm", (6.4, 12, 0))
    for name, sgn in (("rightLeg", -1), ("leftLeg", 1)):
        g.bone(name, "root", (2.4 * sgn, 12, 0), cubes=[
            g.cube("leg", (2.4 * sgn - 2, 0, -2), mirror=sgn > 0), g.cube("greave", (2.4 * sgn - 2.5, -0.1, -2.6), mirror=sgn > 0)])
    return g


def knight_texture(g):
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9821)
    rng = np.random.default_rng(9822)
    for part in ("helm", "ridge", "plate", "fauld", "pauldron", "gaunt", "greave"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *PLATE, contrast=0.9)
            p.shade_edges(x, y, w, h, 0.26)
            if side not in ("top", "bottom") and h > 4:
                c.rect(x, y, w, 1, PLATE_EDGE[1])                        # a worn edge of gold, above and below
                c.rect(x, y + h - 1, w, 1, PLATE_EDGE[0])
    for part in ("arm", "leg", "belly"):                                 # mail, between the plates
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, (18, 22, 22), (36, 42, 40), (60, 68, 64), contrast=0.8)
            for yy in range(int(y), int(y + h), 2):
                for xx in range(int(x) + (yy // 2) % 2, int(x + w), 2):
                    c.px(xx, yy, (14, 17, 17))
    # rust, and moss in the joints
    for _ in range(90):
        f = g.faces(("helm", "plate", "fauld", "pauldron", "gaunt", "greave")[int(rng.integers(0, 6))], S)
        x, y, w, h = f[("front", "right", "left", "back", "top")[int(rng.integers(0, 5))]]
        a, b = x + int(rng.integers(0, w)), y + int(rng.integers(0, h))
        k = rng.random()
        c.px(a, b, RUST_M if k < 0.45 else RUST_D if k < 0.7 else MOSS_M)
        if k < 0.3 and b + 1 < y + h:
            c.px(a, b + 1, RUST_D)
    # the visor: a slit across, a slit down, green fire behind
    x, y, w, h = g.faces("helm", S)["front"]
    cx = x + w / 2
    c.rect(x + 2, y + 7, w - 4, 4, (5, 8, 7))
    c.rect(cx - 1, y + 10, 2, 9, (5, 8, 7))
    for sgn in (-1, 1):
        for i, (dx, dy, tone) in enumerate(((2, 8, GLOW), (3, 8, GLOW_HOT), (4, 8, GLOW), (5, 9, GLOW), (3, 9, GLOW), (4, 9, GLOW_HOT), (6, 9, GLOW_SOFT))):
            c.px(cx + (dx - 1 if sgn > 0 else -dx), y + dy, tone)
    c.rect(x + 1, y + 6, w - 2, 1, PLATE_EDGE[2])
    for k in range(3):                                                    # breaths, cut in its cheeks
        for sgn in (-1, 1):
            c.rect(cx + (3 if sgn > 0 else -5), y + 13 + k * 2, 2, 1, (5, 8, 7))
    # on its breast, the Lich's crown, burning in the steel
    x, y, w, h = g.faces("plate", S)["front"]
    cx = x + w / 2
    for j, row in enumerate(("X...XX...X", "XX..XX..XX", "XXX.XX.XXX", "XXXXXXXXXX", ".XXXXXXXX.", "..........", "XXXXXXXXXX")):
        for i, ch in enumerate(row):
            if ch == "X":
                c.px(cx - 5 + i, y + 5 + j, GLOW_HOT if j == 3 and i % 3 == 1 else GLOW if j < 4 else GLOW_SOFT)
    for part in ("horn", "horn_tip", "spike"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w >= 1 and h >= 1:
                p.material(x, y, w, h, (92, 92, 70), (142, 140, 108), (190, 188, 152), contrast=0.9)
                if part == "horn" and side not in ("top", "bottom"):
                    p.vertical_gradient(x, y, w, h, 1.0, 0.45)
    for side, (x, y, w, h) in g.faces("tabard", S).items():
        p.material(x, y, w, h, (8, 34, 22), (16, 62, 38), (30, 96, 58), contrast=0.9)
        if side in ("front", "back"):
            c.rect(x, y, 1, h, PLATE_EDGE[1])
            c.rect(x + w - 1, y, 1, h, PLATE_EDGE[1])
            tatter(c, x, y, w, h, 3 * S, rng)
    for side, (x, y, w, h) in g.faces("cape", S).items():
        p.material(x, y, w, h, (7, 28, 19), (13, 50, 32), (24, 80, 50), contrast=1.0)
        if side in ("front", "back"):
            emerald_folds(c, x, y, w, h, rng, 4)
            for _ in range(5):                                            # moth-eaten
                a, b = x + int(rng.integers(2, w - 3)), y + int(rng.integers(h // 3, h - 6))
                c.rect(a, b, int(rng.integers(1, 4)), int(rng.integers(1, 4)), CLEAR)
            tatter(c, x, y, w, h, 7 * S, rng)
    for part in ("blade", "tip"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *BLADE, contrast=0.8)
            if side in ("front", "back") and part == "blade":
                c.rect(x, y, 1, h, (150, 172, 158))
                c.rect(x + w - 1, y, 1, h, (150, 172, 158))
                for yy in range(int(h)):                                  # signs burning down the fuller, and a chipped edge
                    sign = SIGNS[(yy // 7) % len(SIGNS)]
                    if yy % 7 < 5 and yy > 3:
                        for i in (1, 2):
                            if sign[yy % 7][i] == "X":
                                c.px(x + 1 + i, y + yy, GLOW_HOT if yy % 3 == 0 else GLOW)
                    if rng.random() < 0.12:
                        c.px(x if rng.random() < 0.5 else x + w - 1, y + yy, CLEAR)
    for part in ("guard", "pommel"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *PLATE_EDGE, contrast=0.8)
    for side, (x, y, w, h) in g.faces("grip", S).items():
        p.material(x, y, w, h, (28, 20, 16), (48, 36, 26), (74, 58, 42), contrast=0.8)
    c.save(out("textures", "entity", "zt_dread_knight.png"))
    return c


def emerald_folds(c, x, y, w, h, rng, step=3):
    """Cloth hanging in folds: darker lines running down it, light beside them."""
    xx = x + int(rng.integers(1, step + 1))
    while xx < x + w - 1:
        for yy in range(int(y), int(y + h)):
            c.blend_px(xx, yy, (3, 14, 9), 0.5)
            c.blend_px(xx + 1, yy, (70, 170, 108), 0.16)
        xx += step + int(rng.integers(0, step + 1))


# =============================================================================
# The Dread Lich
# =============================================================================
STAFF_X, STAFF_Z = -10.5, -3.4                         # his staff's axis
GRIP_Y, CLAWS_Y, ORB_Y = 23, 50, 59.5                  # where he holds it, where its claws spring, the orb's middle


def big_staff(g, ax, az, base, claws, orb_y, wide=True):
    """The Dreaded Staff, upright on an axis: a black shaft as thick as a wrist, a skull set on it,
    and four hooked claws round the orb. (Its parts: shaft, foot, knot, brow, claw, hook, thorn.)"""
    cubes = [g.cube("shaft", (ax - 1, base, az - 1)), g.cube("foot", (ax - 1.5, base - 1.4, az - 1.5)),
             g.cube("brow", (ax - 2.5, claws - 5.4, az - 2.5))]
    for y in (base + 9, base + 19, base + 32):
        cubes.append(g.cube("knot", (ax - 1.5, y, az - 1.5), inflate=0.1))
    # the claws open round the orb, and hook in over it
    spread, length = 36, 9
    r1, y1 = 1.6 + length * math.sin(math.radians(spread)), claws + length * math.cos(math.radians(spread))
    for ux, uz in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        def lean(a):
            """Leaning out by an angle (a negative one: in)."""
            return (-a * uz, 0, a * ux)
        px, pz = ax + 1.6 * ux, az + 1.6 * uz
        cubes.append(g.cube("claw", (px - 1, claws - 0.6, pz - 1), rotation=lean(spread), pivot=(px, claws, pz)))
        qx, qz = ax + r1 * ux, az + r1 * uz
        cubes.append(g.cube("hook", (qx - 0.5, y1 - 0.8, qz - 0.5), rotation=lean(-24), pivot=(qx, y1, qz)))
        # a thorn stands out from the back of each
        tx, tz, ty = ax + (r1 + 1.6) / 2 * ux, az + (r1 + 1.6) / 2 * uz, (claws + y1) / 2
        cubes.append(g.cube("thorn", (tx - 0.5, ty, tz - 0.5), rotation=lean(78), pivot=(tx, ty, tz)))
    return cubes


def staff_parts(g, shaft):
    g.part("shaft", 2, shaft, 2)
    g.part("foot", 3, 2, 3)
    g.part("knot", 3, 2, 3)
    g.part("brow", 5, 5, 5)
    g.part("claw", 2, 9, 2)
    g.part("hook", 1, 7, 1)
    g.part("thorn", 1, 3, 1)
    g.part("orb", 7, 7, 7)
    g.part("halo", 11, 11, 11)
    g.part("mote", 1, 1, 1)


def lich_geometry():
    """Three and a half blocks tall, facing north, the last of his robe a hand over the floor (the
    animations lift him another half a block). There's nothing of him below the hips: the robe
    narrows to a tail of mist, in four lengths that trail one behind the other."""
    g = Geo("geometry.zt.dread_lich", 128, None, 9, 8, (0, 2.6, 0))
    g.part("hips", 10, 5, 7)
    g.part("skirt", 14, 8, 11)
    g.part("skirt2", 12, 8, 9)
    g.part("tail1", 9, 7, 7)
    g.part("tail2", 6, 7, 5)
    g.part("tail3", 3, 6, 3)
    g.part("strip", 4, 13, 1)
    g.part("mist", 13, 9, 13)
    g.part("spine", 3, 5, 3)
    g.part("sash", 9, 3, 6)
    g.part("ribs", 11, 10, 6)
    g.part("soul", 7, 7, 3)
    g.part("soul_glow", 11, 11, 8)
    g.part("coat", 13, 14, 8)
    g.part("stole", 3, 17, 1)
    g.part("mantle", 19, 3, 11)
    g.part("mantle_low", 17, 4, 9)
    g.part("guard", 7, 6, 7)
    g.part("spike", 2, 6, 2)
    g.part("spike_tip", 1, 5, 1)
    g.part("collar", 15, 9, 1)
    g.part("wing", 1, 9, 7)
    g.part("cape_hi", 18, 15, 1)
    g.part("cape_lo", 18, 16, 1)
    g.part("skull", 9, 8, 9)
    g.part("jaw", 7, 3, 6)
    g.part("veil", 10, 13, 1)
    g.part("band", 10, 2, 10)
    g.part("prong", 2, 5, 1)
    g.part("prong_tip", 1, 4, 1)
    g.part("gem", 2, 2, 1)
    g.part("sleeve", 6, 9, 6)
    g.part("bell", 8, 9, 8)
    g.part("fore", 2, 6, 2)
    g.part("hand", 4, 3, 3)
    g.part("finger", 1, 4, 1)
    staff_parts(g, 49)

    g.bone("all", pivot=(0, 0, 0))
    g.bone("root", "all", (0, 0, 0))
    g.bone("robe", "root", (0, 29, 0))
    # ---- what hangs from his hips: each length on the end of the last
    strips = []
    for x, z, back in ((-6.4, -5, 0), (2.6, -5, 0), (-6.8, 4.4, 1), (3, 4.4, 1)):
        strips.append(g.cube("strip", (x, 12.4, z), rotation=(6 if back else -6, 0, 0), pivot=(x + 2, 25, z)))
    g.bone("skirt", "robe", (0, 27, 0), cubes=[g.cube("hips", (-5, 24.6, -3.5)), g.cube("skirt", (-7, 18.6, -5.5))])
    g.bone("strips", "skirt", (0, 25, 0), cubes=strips)
    g.bone("skirt2", "skirt", (0, 20, 0), cubes=[g.cube("skirt2", (-6, 12.8, -4.2))])
    g.bone("tail1", "skirt2", (0, 14, 0.5), cubes=[g.cube("tail1", (-4.5, 8, -2.6))])
    g.bone("tail2", "tail1", (0, 9, 1.2), cubes=[g.cube("tail2", (-3, 3, -0.9))])
    g.bone("tail3", "tail2", (0, 4, 2), cubes=[g.cube("tail3", (-1.5, -1.4, 0.8))])
    g.bone("mist", "skirt2", (0, 8, 0), cubes=[g.cube("mist", (-6.5, 1, -5.5))])
    # ---- the open ribs, the fire in them, and what he wears over them
    g.bone("body", "robe", (0, 29, 0), cubes=[
        g.cube("spine", (-1.5, 28.4, -0.4)), g.cube("sash", (-4.5, 27, -3)), g.cube("ribs", (-5.5, 32.6, -3)),
        g.cube("coat", (-6.5, 29.4, -4), inflate=0.1),
        g.cube("stole", (-7, 26.4, -4.9), rotation=(-3, 0, 0), pivot=(-4, 43, -4.4)),
        g.cube("stole", (4, 26.4, -4.9), rotation=(-3, 0, 0), pivot=(4, 43, -4.4), mirror=True)])
    g.bone("soul", "body", (0, 37.4, -0.6), cubes=[g.cube("soul", (-3.5, 33.8, -2.3))])
    g.bone("soul_glow", "soul", (0, 37.4, -0.6), cubes=[g.cube("soul_glow", (-5.5, 31.8, -5))])
    mantle = [g.cube("mantle", (-9.5, 41, -5.5)), g.cube("mantle_low", (-8.5, 37.4, -4.5))]
    for sgn in (-1, 1):
        # on each shoulder a skull, and black thorns behind it
        mantle.append(g.cube("guard", (sgn * 10 - 3.5, 41.4, -4), rotation=(0, -14 * sgn, 12 * sgn), pivot=(sgn * 9, 42, 0), mirror=sgn > 0))
        for z, out_, k in ((0.5, 24, 1.0), (3.6, 40, 0.9), (-3.4, 52, 0.8)):
            foot = (sgn * 9.4, 45.4 if z > -1 else 44, z)
            mantle.append(g.cube("spike", (foot[0] - 1, foot[1], z - 1), rotation=(0, 0, out_ * sgn), pivot=foot))
            a = math.radians(out_)
            tip = (foot[0] + sgn * 5.6 * math.sin(a), foot[1] + 5.6 * math.cos(a), z)
            mantle.append(g.cube("spike_tip", (tip[0] - 0.5, tip[1] - 0.4, z - 0.5), rotation=(0, 0, (out_ - 26) * sgn), pivot=tip))
    g.bone("mantle", "body", (0, 42, 0), cubes=mantle)
    g.bone("collar", "body", (0, 43, 3.5), cubes=[
        g.cube("collar", (-7.5, 42.6, 3.8), rotation=(-20, 0, 0), pivot=(0, 43, 4)),
        g.cube("wing", (-8, 42.6, -2.6), rotation=(0, 0, 16), pivot=(-7.5, 43, 0)),
        g.cube("wing", (7, 42.6, -2.6), rotation=(0, 0, -16), pivot=(7.5, 43, 0), mirror=True)])
    g.bone("cape", "body", (0, 43, 4.6), cubes=[g.cube("cape_hi", (-9, 28.4, 4.6))])
    g.bone("cape_lo", "cape", (0, 28.8, 5), cubes=[g.cube("cape_lo", (-9, 13, 4.6))])
    # ---- his head and his crown
    prongs = []
    #              x     z    turn  lean  tall
    for x, z, turn, lean, tall in ((0, -5, 0, 0, 1), (-3.6, -5, 0, -9, 0), (3.6, -5, 0, 9, 0), (-5, -1.6, 90, 0, 0), (5, -1.6, 90, 0, 0),
                                   (-5, 2.6, 90, 0, 0), (5, 2.6, 90, 0, 0), (-3, 5, 0, -6, 0), (3, 5, 0, 6, 0)):
        side = turn == 90
        rot = (0, 90, 0) if side else (0, 0, lean)
        # (those at the sides are the same ones, turned to face outward)
        px, pz = (x, z) if not side else (x, z)
        prongs.append(g.cube("prong", (px - 1, 53.6 + (1.6 if tall else 0), pz - 0.5), rotation=rot, pivot=(px, 53.6, pz)))
        a = math.radians(lean)
        h = 53.6 + (1.6 if tall else 0) + 4.8
        prongs.append(g.cube("prong_tip", (px + math.sin(a) * 4.8 - 0.5, h, pz - 0.5), rotation=rot, pivot=(px + math.sin(a) * 4.8, h, pz)))
        if tall:
            prongs.append(g.cube("prong", (px - 1, 52, pz - 0.5), pivot=(px, 53.6, pz)))
    g.bone("head", "body", (0, 44, 0), cubes=[g.cube("skull", (-4.5, 45.4, -5)), g.cube("veil", (-5, 38.8, 4), rotation=(5, 0, 0), pivot=(0, 52, 4.4))])
    g.bone("crown", "head", (0, 52, 0), cubes=[g.cube("band", (-5, 51.8, -5.4), inflate=0.12), g.cube("gem", (-1, 51.9, -6))] + prongs)
    g.bone("jaw", "head", (0, 46.6, -0.5), cubes=[g.cube("jaw", (-3.5, 43, -4.6))])

    # ---- his arms: the right holds the staff
    def arm(sgn):
        x = sgn * 10.4
        m = sgn > 0
        return [g.cube("sleeve", (x - 3, 33.4, -3), mirror=m), g.cube("bell", (x - 4, 26, -4), mirror=m), g.cube("fore", (x - 1, 24.4, -1)),
                g.cube("hand", (x - 2, 21.8, -1.5), mirror=m)]
    grip = [g.cube("finger", (STAFF_X - 2.1 + k * 1.35, 21.2 + (k % 2) * 0.5, -4.2), rotation=(64, 0, 0), pivot=(STAFF_X, 22.6, -1.6)) for k in range(4)]
    g.bone("rightArm", "body", (-9.4, 41.4, 0), cubes=arm(-1) + grip)
    g.bone("staff", "rightArm", (STAFF_X, GRIP_Y, 0), cubes=big_staff(g, STAFF_X, STAFF_Z, 1.4, CLAWS_Y, ORB_Y))
    o = (STAFF_X, ORB_Y, STAFF_Z)
    orb_bone = g.bone("orb", "staff", o, cubes=[g.cube("orb", (o[0] - 3.5, o[1] - 3.5, o[2] - 3.5))])
    orb_bone["locators"] = {"orb": list(o)}
    g.bone("halo", "orb", o, cubes=[g.cube("halo", (o[0] - 5.5, o[1] - 5.5, o[2] - 5.5))])
    g.bone("motes", "staff", o, cubes=[g.cube("mote", (o[0] + 6.6, o[1], o[2])), g.cube("mote", (o[0] - 7.4, o[1] - 2, o[2] - 2)),
                                      g.cube("mote", (o[0] - 0.5, o[1] + 4.6, o[2] + 5)), g.cube("mote", (o[0] + 1, o[1] - 4, o[2] - 6))])
    claws = []
    for k in range(4):                                                    # long nails, on the hand he beckons with
        x = 10.4 - 1.9 + k * 1.25
        claws.append(g.cube("finger", (x - 0.5, 18.6, -1.4 + (k % 2) * 0.4), rotation=(8, 0, (k - 1.5) * -5), pivot=(x, 22, -1)))
    claws.append(g.cube("finger", (7.8, 19.6, -2.2), rotation=(20, 0, 24), pivot=(8.4, 23, -1.5)))
    g.bone("leftArm", "body", (9.4, 41.4, 0), cubes=arm(1) + claws)
    g.bone("eyes", "head", (0, 49, -5), cubes=[])
    next(b for b in g.bones if b["name"] == "eyes")["locators"] = {"eyes": [0, 49.4, -5.6]}
    next(b for b in g.bones if b["name"] == "tail3")["locators"] = {"tail": [0, 1, 2]}
    return g


ROBE = ((5, 26, 17), (11, 52, 33), (24, 92, 58))
ROBE_DARK = ((4, 16, 12), (8, 32, 22), (16, 56, 37))
GOLD = ((62, 54, 26), (118, 104, 50), (184, 166, 92))
IRON = ((9, 11, 12), (23, 27, 28), (54, 62, 60))
BONES = ((92, 92, 70), (150, 148, 114), (208, 206, 166))
LICH_SKULL = (
    "001111111111111100", "011222222222222110", "122233332233332221", "1KK222332233222KK1", "1KKKK22333322KKKK1", "1KKKKKK2112KKKKKK1",
    "1KKGGGKK11KKGGGKK1", "1KKGHHGK11KGHHGKK1", "12KKGGKK22KKGGKK21", "122KKKK2KK2KKKK221", "0122222KKKK2222210", "00123322KK22332100",
    "001122322223221100", "000KtKtKtKtKtKt000", "000KtKtKtKtKtKt000", "000KKKKKKKKKKKK000")


def lich_texture(g, rage=False):
    """His skin; raging (his second phase), the green fire has got into the cloth, the bone and the
    iron, and burns out of them."""
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9901)
    rng = np.random.default_rng(9902)
    robe, dark = (ROBE, ROBE_DARK)

    def sides(part):
        return [(k, r) for k, r in g.faces(part, S).items() if r[2] >= 1 and r[3] >= 1]

    def cloth(part, tone, step=3):
        for side, (x, y, w, h) in sides(part):
            p.material(x, y, w, h, *tone, contrast=1.0)
            if side not in ("top", "bottom") and h > 4:
                emerald_folds(c, x, y, w, h, rng, step)
            p.shade_edges(x, y, w, h, 0.2)

    def trim(x, y, w, row, tall=2):
        """A band of tarnished gold across a face."""
        c.rect(x, y + row, w, tall, GOLD[1])
        c.rect(x, y + row, w, 1, GOLD[2])
        for xx in range(int(x) + 1, int(x + w), 4):
            c.px(xx, y + row + tall - 1, GOLD[0])

    for part in ("hips", "skirt", "coat", "sleeve", "bell", "mantle_low", "veil"):
        cloth(part, robe)
    for part in ("skirt2", "tail1", "tail2", "tail3", "strip", "cape_hi", "cape_lo"):
        cloth(part, dark, 4)
    cloth("mantle", ((8, 38, 25), (16, 70, 45), (34, 116, 74)))
    cloth("collar", ((6, 20, 16), (12, 38, 27), (22, 66, 44)))
    cloth("wing", ((6, 20, 16), (12, 38, 27), (22, 66, 44)))

    # ---- the skirts: a gold hem, signs over it, torn below; and from there down he's mist
    for side, (x, y, w, h) in sides("skirt"):
        if side in ("top", "bottom"):
            if side == "bottom":
                c.rect(x, y, w, h, CLEAR)
            continue
        trim(x, y, w, 9)
        for k in range(int(w) // 7):
            sign = SIGNS[(k + (side == "back")) % len(SIGNS)]
            for j, row in enumerate(sign):
                for i, ch in enumerate(row):
                    if ch == "X" and 7 * k + 1 + i < w:
                        c.px(x + 7 * k + 1 + i, y + 3 + j, GLOW if (i + j) % 3 else GLOW_HOT)
        tatter(c, x, y, w, h, 2.2 * S, rng)
    fade_from = {"skirt2": 1.15, "tail1": 0.72, "tail2": 0.3, "tail3": -0.25}
    for part, start in fade_from.items():
        for side, (x, y, w, h) in sides(part):
            if side in ("top", "bottom"):
                if side == "bottom":
                    c.rect(x, y, w, h, CLEAR)
                continue
            for yy in range(int(h)):
                t = (yy / h - start) * 1.0 if part == "skirt2" else (yy / h) * 0.55 - start * 0.55 + 0.2
                for xx in range(int(w)):
                    n = rng.random()
                    if n < t * 0.55:
                        c.px(x + xx, y + yy, CLEAR)
                    elif n < t * 1.25:
                        c.px(x + xx, y + yy, GLOW_SOFT if rng.random() < 0.6 else GLOW_DIM if rng.random() < 0.7 else GLOW)
            tatter(c, x, y, w, h, (2.6 if part == "skirt2" else 3.4) * S, rng)
    for side, (x, y, w, h) in sides("strip"):
        if side in ("front", "back"):
            c.rect(x, y, 1, h, GOLD[0])
            c.rect(x + w - 1, y, 1, h, GOLD[0])
            for yy in range(int(h * 0.55), int(h)):
                for xx in range(int(w)):
                    if rng.random() < (yy / h - 0.55) * 0.9:
                        c.px(x + xx, y + yy, GLOW_DIM if rng.random() < 0.6 else GLOW_SOFT)
            tatter(c, x, y, w, h, 5 * S, rng)
    for side, (x, y, w, h) in sides("mist"):                              # (drawn as light: black adds nothing)
        for yy in range(int(h)):
            for xx in range(int(w)):
                d = math.hypot((xx + 0.5) / w - 0.5, (yy + 0.5) / h - 0.5) * 2
                t = max(0.0, 1 - d) ** 1.3 * (0.62 if not rage else 1.0)
                c.px(x + xx, y + yy, (8 * t, 74 * t, 32 * t, 255 * min(1.0, t * 1.5)))

    # ---- the coat, open from throat to belt over his ribs
    for side in ("front", "back"):
        x, y, w, h = g.faces("coat", S)[side]
        if side == "front":
            for yy in range(int(h)):
                half = 3.2 * S + 2.3 * S * math.sin(math.pi * min(1.0, (yy + 2) / (h * 0.94))) ** 0.8
                for xx in range(int(w)):
                    u = abs(xx + 0.5 - w / 2)
                    if u < half and yy < h - 2 * S:
                        c.px(x + xx, y + yy, CLEAR)
                    elif u < half + 1.6 and yy < h - 2 * S + 1:
                        c.px(x + xx, y + yy, GOLD[2] if u < half + 0.8 else GOLD[1])
    for side, (x, y, w, h) in sides("sash"):
        p.material(x, y, w, h, *GOLD, contrast=0.7)
        if side not in ("top", "bottom"):
            c.rect(x, y + h - 2, w, 1, GOLD[0])
    x, y, w, h = g.faces("sash", S)["front"]                             # on its buckle a skull with green eyes
    for j, row in enumerate((".XXXX.", "XXXXXX", "XoXXoX", "XXXXXX", ".X.X.X")):
        for i, ch in enumerate(row):
            if ch != ".":
                c.px(x + w / 2 - 3 + i, y + j, GLOW_HOT if ch == "o" else BONES[2])
    for side, (x, y, w, h) in sides("stole"):
        p.material(x, y, w, h, (12, 44, 30), (20, 74, 48), (34, 108, 70), contrast=0.7)
    x, y, w, h = g.faces("stole", S)["front"]
    c.rect(x, y, 1, h, GOLD[1])
    c.rect(x + w - 1, y, 1, h, GOLD[1])
    for k in range(5):
        for j, row in enumerate(SIGNS[k]):
            for i in range(4):
                if row[i] == "X" and 4 + k * 6 + j < h - 1:
                    c.px(x + 1 + i, y + 4 + k * 6 + j, GLOW_HOT if (i + j) % 3 == 0 else GLOW)

    # ---- bone: his spine, his ribs (you can see the fire between them), hands, the skulls he wears
    for part in ("spine", "ribs", "fore", "hand", "finger", "guard", "skull", "jaw"):
        for side, (x, y, w, h) in sides(part):
            p.material(x, y, w, h, *BONES, contrast=1.0)
            p.shade_edges(x, y, w, h, 0.24)
    for side, (x, y, w, h) in sides("ribs"):
        if side in ("top", "bottom"):
            continue
        for j in range(5):
            top = y + (1.2 + j * 1.8) * S
            if side == "front":
                for a, b in ((x + 1, x + w / 2 - 1), (x + w / 2 + 1, x + w - 1)):
                    c.rect(a, top, b - a, S + 0.6, CLEAR)
            elif side == "back":
                c.rect(x + 1, top, w / 2 - 2.5, S, CLEAR)
                c.rect(x + w / 2 + 1.5, top, w / 2 - 2.5, S, CLEAR)
            else:
                c.rect(x + 1, top, w - 2, S, CLEAR)
    for side, (x, y, w, h) in sides("soul"):                             # the fire
        for yy in range(int(h)):
            for xx in range(int(w)):
                u = abs(xx + 0.5 - w / 2) / (w / 2)
                v = 1 - (yy + 0.5) / h
                heat = 1.42 - u * 0.7 - abs(v - 0.45) * 1.1 + (rng.random() - 0.5) * 0.3
                c.px(x + xx, y + yy, GLOW_HOT if heat > 1.0 else GLOW if heat > 0.5 else GLOW_SOFT)
    halo_skin(c, g, "soul_glow", S, light=(18, 150, 64) if not rage else (40, 220, 104))
    for side in ("front", "right", "left"):                              # the skull on each shoulder
        x, y, w, h = g.faces("guard", S)[side]
        if side == "front":
            for sgn in (-1, 1):
                cx = x + w / 2 + sgn * 3
                c.rect(cx - 2, y + 4, 4, 4, (10, 14, 10))
                c.rect(cx - 1, y + 5, 2, 2, GLOW)
                c.px(cx - 1 if sgn < 0 else cx, y + 6, GLOW_HOT)
            c.rect(x + w / 2 - 1, y + 8, 2, 2, (10, 14, 10))
            for k in range(int(w)):
                if k % 2:
                    c.rect(x + k, y + 10, 1, 2, (10, 14, 10))
        else:
            for k in range(3):
                c.px(x + 3 + k * 3, y + 3 + k, (60, 60, 44))
    fx, fy, fw, fh = g.faces("skull", S)["front"]
    tone = {"0": (46, 46, 34), "1": BONES[0], "2": BONES[1], "3": BONES[2], "K": (7, 10, 8), "t": (214, 212, 178), "G": GLOW, "H": GLOW_HOT}
    for j, row in enumerate(LICH_SKULL):
        for i, ch in enumerate(row):
            c.px(fx + i, fy + j, tone[ch])
    if rage:                                                             # the fire fills his eyes and runs over
        for sgn in (0, 1):
            for dx, dy in ((3, 5), (4, 5), (5, 5), (2, 6), (6, 6), (2, 7), (4, 9), (3, 9), (4, 4), (3, 4), (2, 4)):
                i = dx if not sgn else 17 - dx
                c.px(fx + i, fy + dy, GLOW)
            for dx, dy in ((4, 6), (5, 6), (3, 7), (4, 7), (5, 7), (4, 8)):
                c.px(fx + (dx if not sgn else 17 - dx), fy + dy, GLOW_HOT)
    for side in ("right", "left"):                                       # his temples, cracked; no ears, only holes
        x, y, w, h = g.faces("skull", S)[side]
        c.rect(x + w / 2 - 1, y + 9, 2, 2, (20, 22, 16))
        a, b = x + (w - 5 if side == "right" else 4), y + 1
        for k in range(7):
            c.px(a, b + k, (44, 44, 32) if not rage else GLOW)
            a += int(rng.integers(-1, 2))
    x, y, w, h = g.faces("jaw", S)["front"]
    for k in range(int(w)):
        c.px(x + k, y, BONES[2] if k % 2 else tone["K"])
        c.px(x + k, y + 1, BONES[2] if k % 2 else tone["K"])
        c.px(x + k, y + h - 1, BONES[0])

    # ---- the mantle's edge, the collar's, the cape's: gold; on his back the crown, over an orb
    for side, (x, y, w, h) in sides("mantle"):
        if side not in ("top", "bottom"):
            trim(x, y, w, h - 2)
            for xx in range(int(x) + 3, int(x + w) - 2, 6):
                c.px(xx, y + 1, GLOW)
                c.px(xx + 1, y + 1, GLOW_SOFT)
        elif side == "top":
            c.rect(x, y, w, 1, GOLD[1])
            c.rect(x, y + h - 1, w, 1, GOLD[1])
    for side, (x, y, w, h) in sides("mantle_low"):
        if side not in ("top", "bottom"):
            tatter(c, x, y, w, h, 1.6 * S, rng)
    for part in ("collar", "wing"):
        for side, (x, y, w, h) in sides(part):
            if side in ("top", "bottom"):
                continue
            broad = w > 4
            for xx in range(int(w)):                                      # cut into points along the top
                k = abs((xx + 0.5) % (5 * S) - 2.5 * S) / (2.5 * S)
                cut = int(k * 3.2 * S) if broad else 0
                c.rect(x + xx, y, 1, cut, CLEAR)
                if broad and cut < h:
                    c.rect(x + xx, y + cut, 1, 2, GOLD[2] if k < 0.8 else GOLD[1])
                    c.px(x + xx, y + cut + 4, GLOW_SOFT if xx % 3 else GLOW)
    for part in ("cape_hi", "cape_lo"):
        for side in ("front", "back"):
            x, y, w, h = g.faces(part, S)[side]
            c.rect(x, y, 2, h, GOLD[1])
            c.rect(x, y, 1, h, GOLD[0])
            c.rect(x + w - 2, y, 2, h, GOLD[1])
            c.rect(x + w - 1, y, 1, h, GOLD[0])
            if part == "cape_hi" and side == "back":
                cx = x + w / 2
                for j, row in enumerate(("X....X....X", "XX..XXX..XX", "XXX.XXX.XXX", "XXXXXXXXXXX", "XXoXXoXXoXX", "XXXXXXXXXXX", "...........", "XXXXXXXXXXX")):
                    for i, ch in enumerate(row):
                        if ch != ".":
                            c.px(cx - 5.5 + i, y + 5 + j, GLOW_HOT if ch == "o" else GLOW)
                for yy in range(int(h)):
                    for xx in range(int(w)):
                        d = math.hypot(x + xx + 0.5 - cx, yy + 0.5 - 21)
                        if d < 2.4:
                            c.px(x + xx, y + yy, GLOW_HOT)
                        elif 4 < d < 5.2:
                            c.px(x + xx, y + yy, GLOW)
                        elif 6.4 < d < 7.4 and int(math.degrees(math.atan2(yy + 0.5 - 21, x + xx + 0.5 - cx)) / 22.5) % 2:
                            c.px(x + xx, y + yy, GLOW_SOFT)
            if part == "cape_lo":
                for _ in range(7):
                    a, b = x + int(rng.integers(3, w - 5)), y + int(rng.integers(2, h - 6))
                    c.rect(a, b, int(rng.integers(1, 4)), int(rng.integers(2, 5)), CLEAR)
                for yy in range(int(h * 0.6), int(h)):
                    for xx in range(2, int(w) - 2):
                        if rng.random() < (yy / h - 0.6) * 0.5:
                            c.px(x + xx, y + yy, GLOW_DIM)
                tatter(c, x, y, w, h, 7 * S, rng)
    for part in ("bell", "veil"):
        for side, (x, y, w, h) in sides(part):
            if side == "bottom":
                c.rect(x, y, w, h, (3, 8, 6))
            elif side != "top":
                if part == "bell":
                    trim(x, y, w, h - 4 * S)
                    c.rect(x, y + h - 4 * S - 2, w, 1, GLOW_SOFT)
                tatter(c, x, y, w, h, (2.4 if part == "bell" else 5) * S, rng)

    # ---- black iron: his crown, the thorns on his shoulders
    for part in ("band", "prong", "prong_tip", "spike", "spike_tip"):
        for side, (x, y, w, h) in sides(part):
            p.material(x, y, w, h, *IRON, contrast=1.0)
            if side not in ("top", "bottom"):
                c.rect(x, y, 1, h, (76, 88, 84))
                if part in ("spike_tip", "prong_tip"):                    # each comes to a point, and the point is hot
                    c.rect(x, y, w, 2, GLOW if rage else (118, 134, 126))
                    if rage:
                        c.rect(x, y + 2, w, 2, GLOW_SOFT)
    for side, (x, y, w, h) in sides("band"):
        if side in ("top", "bottom"):
            c.rect(x + S, y + S, w - 2 * S, h - 2 * S, CLEAR if side == "bottom" else (6, 9, 8))
            continue
        c.rect(x, y, w, 1, GOLD[1])
        c.rect(x, y + h - 1, w, 1, GOLD[0])
        for xx in range(int(x) + 2, int(x + w) - 1, 4):
            c.px(xx, y + 1, GLOW)
            c.px(xx, y + 2, GLOW_SOFT)
    for side, (x, y, w, h) in sides("gem"):
        c.rect(x, y, w, h, GLOW)
        if side == "front":
            c.rect(x + 1, y + 1, 2, 2, GLOW_HOT)
    big_staff_skin(c, p, g, S)
    if rage:
        burn(c, g, S)
    return c


def big_staff_skin(c, p, g, S):
    for part in ("shaft", "foot", "knot", "claw", "hook", "thorn"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w >= 1 and h >= 1:
                p.material(x, y, w, h, *IRON, contrast=1.0)
                if side not in ("top", "bottom"):
                    c.rect(x, y, 1, h, (70, 82, 78))
    for side, (x, y, w, h) in g.faces("shaft", S).items():
        if side not in ("top", "bottom"):                                # gnarled, and a thread of light winds up it
            turn_ = {"front": 0, "left": 6, "back": 12, "right": 18}[side]
            for yy in range(int(h)):
                k = (yy + turn_) % 24
                if k < 4:
                    c.px(x + k % int(w), y + yy, GLOW if k in (1, 2) else GLOW_SOFT)
                if (yy * 7 + turn_) % 11 == 0:
                    c.rect(x, y + yy, w, 1, (12, 15, 15))
    for side, (x, y, w, h) in g.faces("knot", S).items():
        if side not in ("top", "bottom"):
            c.rect(x, y, w, 1, GOLD[1])
            c.rect(x, y + h - 1, w, 1, GOLD[0])
            c.rect(x + 2, y + 1, w - 4, h - 2, GLOW)
    # the skull that holds the claws up
    for side, (x, y, w, h) in g.faces("brow", S).items():
        p.material(x, y, w, h, (24, 28, 27), (46, 54, 50), (84, 96, 88), contrast=1.0)
        p.shade_edges(x, y, w, h, 0.24)
        if side not in ("top", "bottom"):
            for ex in (1, 6):
                c.rect(x + ex, y + 3, 3, 3, (5, 8, 7))
                c.rect(x + ex + (1 if ex == 1 else 0), y + 4, 2, 2, GLOW)
                c.px(x + ex + 1, y + 4, GLOW_HOT)
            c.rect(x + w / 2 - 1, y + 6, 2, 1, (5, 8, 7))
            for k in range(1, int(w) - 1, 2):
                c.rect(x + k, y + 8, 1, 2, (5, 8, 7))
    for part in ("hook", "thorn"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if side not in ("top", "bottom"):
                c.rect(x, y, w, 2, (132, 150, 140))
    orb_skin(c, g, "orb", S, cold=(12, 138, 58), hot=(120, 255, 150), heart=(236, 255, 232))
    halo_skin(c, g, "halo", S, light=(20, 176, 78))
    for side, (x, y, w, h) in g.faces("mote", S).items():
        c.rect(x, y, w, h, GLOW_HOT)


def burn(c, g, S):
    """His second phase: fire eating at the foot of everything he wears, and cracks of it in the bone and the iron."""
    rng = np.random.default_rng(9911)
    n = fbm(c.w, c.h, 9913, cell=4, octaves=3)
    for part in ("skirt", "skirt2", "tail1", "cape_hi", "cape_lo", "bell", "sleeve", "coat", "mantle_low", "strip", "collar", "wing", "veil"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if side in ("top", "bottom"):
                continue
            for yy in range(int(h)):
                for xx in range(int(w)):
                    px_, py_ = int(x) + xx, int(y) + yy
                    if c.a[py_, px_, 3] < 5:
                        continue
                    v = n[py_, px_] + (yy / h - 0.75) * (0.5 if part in ("skirt", "skirt2", "tail1", "cape_lo", "bell", "strip") else 0.22)
                    # embers along the edge of what's burnt
                    if 0.58 < v < 0.63:
                        c.px(px_, py_, GLOW)
                    elif 0.63 <= v < 0.66:
                        c.px(px_, py_, GLOW_HOT)
                    elif v >= 0.66:
                        c.px(px_, py_, (6, 16, 10) if rng.random() < 0.7 else GLOW_DIM)
    for part in ("ribs", "guard", "hand", "band", "spike", "prong", "shaft", "claw", "fore", "spine"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            for yy in range(int(h)):
                for xx in range(int(w)):
                    px_, py_ = int(x) + xx, int(y) + yy
                    if c.a[py_, px_, 3] > 200 and abs(n[py_, px_] - 0.5) < 0.022:
                        c.px(px_, py_, GLOW)


def dread_orb():
    """The orb he shoots."""
    g = Geo("geometry.zt.dread_orb", 64, None, 3, 3, (0, 0.4, 0))
    g.part("orb", 7, 7, 7)
    g.part("halo", 11, 11, 11)
    g.part("mote", 1, 1, 1)
    g.part("flame", 5, 5, 1)
    g.bone("all", pivot=(0, 3.5, 0))
    g.bone("orb", "all", (0, 3.5, 0), cubes=[g.cube("orb", (-3.5, 0, -3.5))])
    g.bone("halo", "all", (0, 3.5, 0), cubes=[g.cube("halo", (-5.5, -2, -5.5))])
    g.bone("motes", "all", (0, 3.5, 0), cubes=[g.cube("mote", (5, 3, -0.5)), g.cube("mote", (-6, 4, -0.5)), g.cube("mote", (-0.5, 1.6, 5.2)), g.cube("mote", (-0.5, 5, -6))])
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    orb_skin(c, g, "orb", S, cold=(12, 138, 58), hot=(120, 255, 150), heart=(236, 255, 232))
    halo_skin(c, g, "halo", S, light=(20, 176, 78))
    for side, (x, y, w, h) in g.faces("mote", S).items():
        c.rect(x, y, w, h, GLOW_HOT)
    c.save(out("textures", "entity", "zt_dread_orb.png"))
    return g


# =============================================================================
# Fire and light, and his boss bar
# =============================================================================
def spike():
    """What a surge throws up: a splinter of light, jagged, white at its heart (32 x 64, its foot at the bottom)."""
    w, h = 32, 64
    c = Canvas(w, h, CLEAR)
    rng = np.random.default_rng(9931)
    shards = ((16, 62, 7.0, 0.0), (9, 34, 4.2, -0.14), (24, 40, 4.6, 0.15), (5, 18, 2.6, -0.3), (28, 20, 2.6, 0.3))
    for x0, tall, wide, lean in shards[::-1]:
        for i in range(tall * 2):
            t = i / (tall * 2)
            y = h - 1 - i / 2
            half = wide * (1 - t) ** 0.8 * (0.86 + 0.28 * ((i // 7) % 2)) + 0.3
            cx = x0 + lean * i / 2 + math.sin(i * 0.5) * 0.35
            for x in range(int(cx - half - 2), int(cx + half + 3)):
                u = abs(x + 0.5 - cx) / half
                if u > 1.25 or not (0 <= x < w and 0 <= y < h):
                    continue
                col = WHITE if u < 0.3 else HOT if u < 0.62 else GREEN if u < 0.96 else (18, 120, 54)
                if u > 0.96 and rng.random() < 0.4:
                    continue
                c.px(x, int(y), col)
    return c


def scar():
    """What it leaves on the floor: a crack, burning (64 x 64, white: the particle tints it)."""
    n = 64
    arr = np.zeros((n, n, 4))
    arr[..., :3] = 255
    rng = np.random.default_rng(9941)
    yy, xx = np.mgrid[0:n, 0:n]
    d = np.hypot(xx + 0.5 - n / 2, yy + 0.5 - n / 2) / (n / 2)
    a = 0.34 * np.clip(1 - d, 0, 1) ** 1.4
    for k in range(9):
        t = k * 2 * math.pi / 9 + rng.random() * 0.5
        x, y = n / 2, n / 2
        for i in range(26):
            t += rng.normal(0, 0.22)
            x, y = x + math.cos(t), y + math.sin(t)
            if not (1 <= x < n - 1 and 1 <= y < n - 1):
                break
            a = np.maximum(a, np.clip(1.5 - np.hypot(xx + 0.5 - x, yy + 0.5 - y) / (1.5 - i * 0.03), 0, 1) * (1 - i / 30))
    arr[..., 3] = a * 255
    return to_image(arr)


# his skull, crowned
CROWNED = ("     c     ", " c   c   c ", "cc  ccc  cc", "cccccgccccc") + SKULL


def lich_bar():
    soul_bar("dread_lich", 9951, back=(6, 18, 12), fire=((10, 104, 46), (112, 246, 142)), crest=(222, 255, 224),
             iron=((13, 17, 16), (58, 70, 64)), edge=(6, 9, 8), line=(34, 150, 72), claw=(86, 100, 92), grip=(52, 64, 58),
             orb=((16, 150, 64), (228, 255, 228)), bone=(208, 206, 166), eye=(120, 255, 150), black=(9, 14, 11), skull=CROWNED, half=True)


def lights():
    fire().save(out("textures", "particle", "zt_dread_flame.png"))
    spike().save(out("textures", "particle", "zt_dread_spike.png"))
    scar().save(out("textures", "particle", "zt_dread_scar.png"))
    lich_bar()


def main():
    blocks()
    lights()
    lg = lich_geometry()
    lich_texture(lg).save(out("textures", "entity", "zt_dread_lich.png"))
    lich_texture(lg, True).save(out("textures", "entity", "zt_dread_lich_rage.png"))
    kg = knight_geometry()
    knight_texture(kg)
    geos = [dread_zombie(), dread_skeleton(), kg, lg, dread_orb()]
    with open(out("models", "entity", "dread.geo.json"), "w") as f:
        json.dump(geometry_file(*geos), f, indent="\t")
        f.write("\n")
    print("dread tower art written")


if __name__ == "__main__":
    main()
