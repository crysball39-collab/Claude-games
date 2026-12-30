"""Everything the Lava Serpent and the Soul Lava Serpent are made of but their mind (lava_serpent.js):
their model, their skins, their animations, their data, and what they drop.

  zt:lava_serpent       a snake of the lava oceans, twenty-two blocks from its fangs to the blade of its
                        tail: magma, plated with patches of blackstone. 50 health. Out of lava it's stone
  zt:soul_lava_serpent  the one that lives in soul lava: bigger (twenty-five blocks), of soul soil and
                        blue fire, its spines and its horns bone. 100 health, and it hits harder
  zt:lava_serpent_corpse, zt:soul_lava_serpent_corpse  the same, dying
  what they leave       Blackstone Patches, Magma Goop, and once in a while a head

It's a chain of bones: b1 in the middle, where the entity itself is; the neck and the head before it,
the body and the tail behind, each hung from the one nearer the middle. Rotation conventions: +X
lowers the front of a segment (so it lowers the head, and lifts the tail). It's modelled at mob size
and drawn SCALE times that (or what KINDS has for it); the numbers lava_serpent.js needs (where its
mouth is as it breathes fire, how far its tail reaches) are printed with --look, from the same poses.

    python3 tools/gen_serpent.py            --look: draws it into $LOOK
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, particle  # noqa: E402
from gen_dread_art import swirl  # noqa: E402
from gen_fallout_data import register, several  # noqa: E402
from gen_glowite_data import fade, shaped, shapeless  # noqa: E402
from gen_nuke_data import ENTITY_FORMAT, acting, drifting, dump, event, float_prop, int_prop, told  # noqa: E402
from gen_soul_lava import fireproof  # noqa: E402
from gen_tower_anims import keys  # noqa: E402
from gen_tower_art import out  # noqa: E402
from geobuild import Geo, geometry_file  # noqa: E402
from texlib import Canvas, Painter, fbm, lerp  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)
S = 2                                   # texture pixels to a unit
SCALE = 2.2                             # how much bigger than its model it's drawn
# the two of them: how much bigger than its model each is drawn (lava_serpent.js: size), its health, and its egg
KINDS = {
    "lava_serpent": {"name": "Lava Serpent", "scale": SCALE, "hp": 50, "egg": ("#2b2430", "#ff8a24")},
    "soul_lava_serpent": {"name": "Soul Lava Serpent", "scale": 2.5, "hp": 100, "egg": ("#4a382d", "#4fe6ee")},
}
AX = 7                                  # how high the middle of its body runs over the entity's feet

# from the middle out: (bone, width, height, length)
NECK = [("n1", 12, 11, 9), ("n2", 11, 10, 9), ("n3", 10, 9, 9), ("n4", 10, 9, 8)]
BODY = [("b1", 13, 12, 9), ("b2", 14, 12, 9), ("b3", 14, 12, 9), ("b4", 13, 12, 9), ("b5", 13, 11, 9), ("b6", 12, 10, 9)]
TAIL = [("t1", 10, 9, 8), ("t2", 9, 8, 8), ("t3", 8, 7, 8), ("t4", 7, 6, 8), ("t5", 5, 5, 8)]
BEHIND = [n for n, *_ in BODY[1:] + TAIL] + ["tip"]
FRONT = [n for n, *_ in NECK] + ["head"]
# where each has a patch of blackstone down its side: right, left, both or none
PATCHES = {"n1": "rl", "n2": "l", "n3": "r", "n4": "l", "b1": "r", "b2": "rl", "b3": "l", "b4": "r", "b5": "rl", "b6": "l", "t1": "r", "t2": "l", "t3": "r", "t4": "", "t5": ""}

# magma, from the cold of it to the heart (low alpha: it glows)
WHITE_HOT, HOT, EMBER, DIM = (255, 236, 150, 4), (255, 170, 52, 6), (238, 96, 20, 16), (158, 44, 14, 70)
ROCK = ((38, 14, 12), (72, 25, 17), (112, 42, 22))
STONE = ((25, 21, 27), (44, 39, 48), (72, 66, 78))


# =============================================================================
# The model
# =============================================================================
def serpent_geo():
    g = Geo("geometry.zt.lava_serpent", 128, None, 24, 12, (0, 2, 0))
    chain = {n: (w, h, d) for n, w, h, d in NECK + BODY + TAIL}
    for n, (w, h, d) in chain.items():
        g.part("shell_%dx%dx%d" % (w, h, d - 1), w, h, d - 1)
        g.part("core_%dx%dx%d" % (w - 3, h - 3, d + 1), w - 3, h - 3, d + 1)
        g.part("plate_%dx%d" % (w - 4, d - 3), w - 4, 2, d - 3)
        g.part("patch_%dx%d" % (h - 4, d - 4), 2, h - 4, d - 4)
    for n, size in {"spine": (2, 6, 5), "spine_s": (2, 4, 4), "skull": (12, 7, 10), "snout": (9, 5, 8), "brow": (13, 3, 7), "nose": (6, 2, 6),
                    "jaw": (9, 3, 15), "horn": (3, 3, 9), "horn_tip": (2, 2, 7), "fang": (1, 4, 1), "tooth": (1, 2, 1), "eye": (1, 3, 4),
                    "throat": (7, 4, 1), "chin": (5, 2, 7), "blade": (12, 2, 11), "blade_s": (2, 2, 7), "tail_core": (3, 3, 9)}.items():
        g.part(n, *size)
    g.bone("root")

    def segment(n, z0, parent, pivot_z):
        w, h, d = chain[n]
        top = AX + h / 2
        c = [g.cube("shell_%dx%dx%d" % (w, h, d - 1), (-w / 2, AX - h / 2, z0 + 0.5)),
             g.cube("core_%dx%dx%d" % (w - 3, h - 3, d + 1), (-(w - 3) / 2, AX - (h - 3) / 2, z0 - 0.5)),
             g.cube("plate_%dx%d" % (w - 4, d - 3), (-(w - 4) / 2, top - 1, z0 + 1.5))]
        for side in PATCHES[n]:
            x = w / 2 - 1 if side == "l" else -w / 2 - 1
            c.append(g.cube("patch_%dx%d" % (h - 4, d - 4), (x, AX - (h - 4) / 2 + (1 if side == "l" else -0.5), z0 + 2), mirror=side == "r"))
        big = w >= 11
        sh = 6 if big else 4
        # (the spines lean back)
        c.append(g.cube("spine" if big else "spine_s", (-1, top + 0.2, z0 + d / 2 - 2.5), rotation=(-24, 0, 0), pivot=(0, top + 0.5, z0 + d / 2)))
        g.bone(n, parent, (0, AX, pivot_z), cubes=c)
        return sh

    z = 0
    for i, (n, w, h, d) in enumerate(BODY + TAIL):
        segment(n, z, "root" if i == 0 else (BODY + TAIL)[i - 1][0], z if i else 4.5)
        z += d
    end = z
    g.bone("tip", "t5", (0, AX, end), cubes=[
        g.cube("tail_core", (-1.5, AX - 1.5, end - 0.5)),
        g.cube("blade", (-6, AX - 1, end + 4)),
        g.cube("blade_s", (-7.5, AX - 1, end + 2.5), rotation=(0, -34, 0), pivot=(-5, AX, end + 5)),
        g.cube("blade_s", (5.5, AX - 1, end + 2.5), rotation=(0, 34, 0), pivot=(5, AX, end + 5)),
        g.cube("spine_s", (-1, AX + 0.6, end + 5), rotation=(-24, 0, 0), pivot=(0, AX + 1, end + 7))])
    z = 0
    for i, (n, w, h, d) in enumerate(NECK):
        segment(n, z - d, "b1" if i == 0 else NECK[i - 1][0], z)
        z -= d
    # the head
    g.bone("head", NECK[-1][0], (0, AX, z), cubes=[
        g.cube("skull", (-6, AX - 2.5, z - 9)),
        g.cube("snout", (-4.5, AX - 1.8, z - 16.5)),
        g.cube("nose", (-3, AX + 2.4, z - 15.6)),
        g.cube("brow", (-6.5, AX + 3, z - 8.6), rotation=(9, 0, 0), pivot=(0, AX + 4, z - 5)),
        g.cube("throat", (-3.5, AX - 2.8, z - 9.4)),
        g.cube("spine_s", (-1, AX + 5, z - 5), rotation=(-30, 0, 0), pivot=(0, AX + 5, z - 3)),
        g.cube("fang", (-4.2, AX - 5, z - 16)), g.cube("fang", (3.2, AX - 5, z - 16)),
        *[g.cube("tooth", (sx * 3.9 - 0.5, AX - 3.4, z - 13.2 + k * 2.4)) for sx in (-1, 1) for k in range(2)]])
    g.bone("eyes", "head", (0, AX + 2, z - 7), cubes=[g.cube("eye", (-6.4, AX + 0.4, z - 8.2)), g.cube("eye", (5.4, AX + 0.4, z - 8.2))])
    for side, sgn in (("r", -1), ("l", 1)):
        x = sgn * 4.6
        g.bone("horn_" + side, "head", (x, AX + 4, z - 1.5), rotation=(26, sgn * 17, 0), cubes=[
            g.cube("horn", (x - 1.5, AX + 2.6, z - 2)), g.cube("horn_tip", (x - 1, AX + 3.2, z + 6), rotation=(-20, 0, 0), pivot=(x, AX + 4, z + 6.5))])
    g.bone("jaw", "head", (0, AX - 2.4, z - 1.5), cubes=[
        g.cube("jaw", (-4.5, AX - 5, z - 15.5)), g.cube("chin", (-2.5, AX - 6.4, z - 13)),
        g.cube("tooth", (-3.9, AX - 3.2, z - 14.9)), g.cube("tooth", (2.9, AX - 3.2, z - 14.9))])
    return g


# =============================================================================
# Its skins
# =============================================================================
class Skin:
    def __init__(self, g, seed):
        self.g, self.c = g, Canvas(g.tw * S, g.th * S, CLEAR)
        self.p = Painter(self.c, seed)
        self.rng = np.random.default_rng(seed)
        # one field of veins runs over all of it
        a, b = fbm(self.c.w, self.c.h, seed + 5, cell=13, octaves=3), fbm(self.c.w, self.c.h, seed + 9, cell=6, octaves=2)
        self.vein = np.clip(1 - np.abs(a - 0.5) * 13, 0, 1) * 0.75 + np.clip(1 - np.abs(b - 0.5) * 11, 0, 1) * 0.5
        self.flow = a

    def rock(self, x, y, w, h, heat=0.0):
        """Crust, with the magma under it showing where it's cracked."""
        self.p.material(x, y, w, h, *ROCK, contrast=1.5, grain=0.22)
        for yy in range(int(y), int(y + h)):
            for xx in range(int(x), int(x + w)):
                v = self.vein[yy, xx] + heat
                if v > 1.02:
                    self.c.px(xx, yy, HOT)
                elif v > 0.8:
                    self.c.px(xx, yy, EMBER)
                elif v > 0.62:
                    self.c.px(xx, yy, DIM)

    def magma(self, x, y, w, h):
        for yy in range(int(y), int(y + h)):
            for xx in range(int(x), int(x + w)):
                t = (self.flow[yy, xx] - 0.32) * 2.4 + (self.rng.random() - 0.5) * 0.25
                self.c.px(xx, yy, WHITE_HOT if t > 0.92 else HOT if t > 0.5 else EMBER if t > 0.12 else DIM)

    def blackstone(self, x, y, w, h, edge=True):
        """A patch of it: dark, flecked, its rim worn lighter, a little of the heat round it."""
        x, y, w, h = int(x), int(y), int(w), int(h)
        self.p.material(x, y, w, h, *STONE, contrast=1.7, grain=0.3)
        for _ in range(max(1, w * h // 26)):
            i, j = int(self.rng.integers(0, w)), int(self.rng.integers(0, h))
            self.c.px(x + i, y + j, (92, 86, 98))
            if i + 1 < w:
                self.c.px(x + i + 1, y + j, (22, 18, 24))
        if edge and w > 3 and h > 3:
            for i in range(w):
                self.c.blend_px(x + i, y, (108, 100, 114), 0.5)
                self.c.blend_px(x + i, y + h - 1, (14, 11, 15), 0.6)
            for j in range(h):
                self.c.blend_px(x, y + j, (84, 78, 90), 0.35)
                self.c.blend_px(x + w - 1, y + j, (14, 11, 15), 0.45)
            if w > 5 and w * h > 60 and self.rng.random() < 0.6:
                # a crack across it
                i = int(self.rng.integers(2, w - 2))
                for j in range(h):
                    if self.rng.random() < 0.85:
                        self.c.px(x + min(w - 1, max(0, i)), y + j, DIM if self.rng.random() < 0.6 else EMBER)
                    i += int(self.rng.integers(-1, 2))

    def paint(self):
        g, c = self.g, self.c
        for name in g.parts:
            f = g.faces(name, S)
            kind = name.split("_")[0]
            for side, (x, y, w, h) in f.items():
                if kind == "shell":
                    self.rock(x, y, w, h, 0.16 if side == "bottom" else 0)
                    if side == "bottom":
                        # the scutes of its belly
                        for k in range(0, int(h), 4):
                            c.rect(x + 2, y + k, w - 4, 1, EMBER)
                            c.rect(x + 4, y + k + 1, w - 8, 1, DIM)
                    self.p.shade_edges(x, y, w, h, 0.22, 2) if side in ("right", "left") else None
                elif kind in ("core", "throat", "tail"):
                    self.magma(x, y, w, h)
                elif kind in ("plate", "patch", "spine", "brow", "horn", "blade", "nose", "chin"):
                    self.blackstone(x, y, w, h)
                elif kind in ("skull", "snout"):
                    self.rock(x, y, w, h, 0.05)
                    if side == "top":
                        self.blackstone(x + 3, y + 2, w - 6, h - 4)
                elif kind == "jaw":
                    self.rock(x, y, w, h, 0.05)
                    if side == "top":
                        self.magma(x + 2, y + 2, w - 4, h - 4)                # its tongue of fire
                elif kind in ("fang", "tooth"):
                    c.rect(x, y, w, h, (226, 214, 190))
                    if side not in ("top", "bottom"):
                        c.rect(x, y, w, max(1, h // 4), (150, 96, 60))
                elif kind == "eye":
                    c.rect(x, y, w, h, HOT)
                    if side in ("right", "left"):
                        c.rect(x + 1, y + 1, w - 2, h - 2, WHITE_HOT)
                        c.rect(x + w / 2 - 1, y, 2, h, (24, 8, 6))
                    elif side == "front":
                        c.rect(x, y, w, h, WHITE_HOT)
        # nostrils, and the glow along its lips
        x, y, w, h = g.faces("snout", S)["front"]
        for i in (3, w - 5):
            c.rect(x + i, y + 2, 2, 2, HOT)
        c.rect(x + 1, y + h - 1, w - 2, 1, EMBER)
        return c


def soul(c):
    """The same in soul lava: what glows, glows blue."""
    o = Canvas(c.w, c.h, CLEAR)
    o.a = c.a.copy()
    glow = (o.a[..., 3] > 0) & (o.a[..., 3] < 100)
    # (by how bright it is: 0 the dimmest vein, 1 its white-hot heart)
    t = np.clip((o.a[..., :3].sum(axis=2) - 210) / 430, 0, 1)
    tones = np.array(((10, 70, 98), (18, 132, 168), (70, 214, 232), (208, 255, 255)), dtype=float)
    k = t * (len(tones) - 1)
    i = np.clip(k.astype(int), 0, len(tones) - 2)
    mix = tones[i] + (tones[i + 1] - tones[i]) * (k - i)[..., None]
    o.a[glow, :3] = mix[glow]
    crust = ~glow & (o.a[..., 3] > 0) & (o.a[..., 0] > o.a[..., 2] * 1.25)
    r = o.a[crust]
    o.a[crust, 0], o.a[crust, 1], o.a[crust, 2] = 14 + r[:, 0] * 0.72, 10 + r[:, 0] * 0.55, 10 + r[:, 0] * 0.44
    return o


BONE = ((112, 100, 84), (176, 163, 138), (226, 217, 196))


def soul_skin(g, plain, seed):
    """The Soul Lava Serpent's: a crust of soul soil over blue fire, and its spines, its horns and its tail's blade are bone."""
    c = soul(plain)
    p = Painter(c, seed)
    rng = np.random.default_rng(seed)
    for name in g.parts:
        if name.split("_")[0] not in ("spine", "horn", "blade"):
            continue
        for side, (x, y, w, h) in g.faces(name, S).items():
            p.material(x, y, w, h, *BONE, contrast=1.35, grain=0.2)
            # (it's stained where it comes out of the hide, and cracked here and there)
            if side not in ("top", "bottom"):
                for i in range(int(w)):
                    for j in range(max(1, int(h) // 3)):
                        c.blend_px(int(x) + i, int(y + h) - 1 - j, (70, 52, 42), 0.75 - 0.6 * j / max(1, h // 3))
            for _ in range(int(w * h) // 40):
                c.blend_px(int(x) + int(rng.integers(0, w)), int(y) + int(rng.integers(0, h)), (70, 60, 50), 0.6)
    return c


def petrified(c, seed):
    """The same turned to stone: grey, its fires out, their cracks gone dark."""
    o = Canvas(c.w, c.h, CLEAR)
    n = fbm(c.w, c.h, seed, cell=7, octaves=3)
    grain = np.random.default_rng(seed).random((c.h, c.w))
    shown = c.a[..., 3] > 0
    glow = shown & (c.a[..., 3] < 100)
    light = c.a[..., :3].sum(axis=2) / 765
    v = 96 + (n - 0.5) * 60 + (light - 0.18) * 120 + (grain - 0.5) * 18
    v = np.where(glow, 58 + (n - 0.5) * 30 + (grain - 0.5) * 10, v)
    for k, m in enumerate((1.0, 0.99, 1.0)):
        o.a[..., k] = np.clip(v * m, 26, 172)
    o.a[..., 3] = np.where(shown, 255, 0)
    return o


# =============================================================================
# How it moves
# =============================================================================
STILL = [0, 0, 0]
# zt:bend: how far each segment behind is turned from the one before it, in degrees, as it swims round
# to its right; its neck and head look into the turn
BEND_AHEAD, BEND_BEHIND = 0.7, -1.0
BREATH = {"ticks": 76, "from": 20, "to": 62}
WHIP = {"ticks": 42, "at": 23}


def chain_keys(frames):
    """{bone: {time: [x, y, z]}} from [(time, {bone: x or [x, y, z]})]: a bone not named rests."""
    bones = sorted({b for _, pose in frames for b in pose})
    full = lambda v: v if isinstance(v, list) else [v, 0, 0]
    return {b: {"rotation": keys(*[(t, full(pose.get(b, 0))) for t, pose in frames])} for b in bones}


def anims():
    A = {}
    pre = "animation.zt.lava_serpent."
    bend = "v.bend"
    aim = "v.aim"
    # a wave runs down it as it swims, wider toward the tail; it turns by bending
    order = list(reversed(FRONT)) + ["b1"] + BEHIND
    swim = {"root": {"position": [0, "math.sin(q.life_time * 95) * 0.9", 0]}}
    for i, n in enumerate(order):
        back = i - len(FRONT)
        lag = i * 34
        side = 2.0 if back <= 0 else min(13, 3.4 + back * 0.95)
        up = 1.6 if back <= 0 else 3.6
        # (the front bends into a turn, and what's behind trails out of it)
        share = BEND_AHEAD if back < 0 else 0 if back == 0 else BEND_BEHIND
        swim[n] = {"rotation": ["math.sin(q.life_time * 120 - %d) * %.1f" % (lag, up),
                                "math.sin(q.life_time * 170 - %d) * %.1f + %s * %s" % (lag, side, bend, share), 0]}
    swim["jaw"] = {"rotation": ["4 + math.max(0, math.sin(q.life_time * 60)) * 6", 0, 0]}
    swim["eyes"] = {"scale": [1, "math.mod(q.life_time, 5.2) < 0.12 ? 0.1 : 1", 1]}
    A[pre + "swim"] = {"loop": True, "bones": swim}
    # up out of the lava, its head level over a bent neck, drawn back; and then the fire
    up = {"n1": -40, "n2": -34, "n3": -10, "n4": 6, "head": 76}
    drawn = {"n1": -52, "n2": -38, "n3": -2, "n4": 16, "head": 72}
    forth = {"n1": -32, "n2": -30, "n3": -12, "n4": -2, "head": 72}
    b = chain_keys([(0, {}), (0.55, up), (0.85, drawn), (1.0, forth), (3.0, forth), (3.35, up), (3.8, {})])
    b["root"] = {"position": keys((0, STILL), (0.55, [0, 5, 0]), (3.2, [0, 5, 0]), (3.8, STILL))}
    # (its head goes where it's aimed, and sways a little)
    b["head"] = {"rotation": {t: {**k, "post": [k["post"][0] if t in ("0.00", "3.80") else "%s - %s" % (k["post"][0], aim),
                                                0 if t in ("0.00", "0.55", "0.85", "3.35", "3.80") else "math.sin(q.anim_time * 420) * 5", 0]}
                              for t, k in b["head"]["rotation"].items()}}
    b["jaw"] = {"rotation": keys((0, STILL), (0.55, [6, 0, 0]), (0.85, [14, 0, 0]), (1.0, [36, 0, 0]), (3.0, [34, 0, 0]), (3.35, [4, 0, 0]), (3.8, STILL))}
    A[pre + "breath"] = {"animation_length": 3.8, "bones": b}
    # its tail comes up out of the lava, over and forward, and lashes down behind it
    curl = {"b4": 6, "b5": 14, "b6": 20, "t1": 26, "t2": 27, "t3": 28, "t4": 28, "t5": 26, "tip": 20}
    tense = {"b4": 8, "b5": 18, "b6": 25, "t1": 30, "t2": 30, "t3": 30, "t4": 32, "t5": 32, "tip": 26}
    lash = {"b4": 5, "b5": 16, "b6": 8, "t1": -2, "t2": 8, "t3": 26, "t4": 40, "t5": 44, "tip": 34}
    flat = {"b4": 3, "b5": 6, "b6": -3, "t1": -4, "t2": -2, "t3": -1, "t4": 0, "t5": 1, "tip": 0}
    w = chain_keys([(0, {}), (0.62, curl), (0.95, tense), (1.07, lash), (1.15, flat), (1.5, flat), (2.1, {})])
    # (where it comes down is as high as whoever it's meant for)
    w["b6"] = {"rotation": {t: {**k, "post": ["%s + %s" % (k["post"][0], aim) if t in ("1.15", "1.50") else k["post"][0], 0, 0]} for t, k in w["b6"]["rotation"].items()}}
    w["root"] = {"position": keys((0, STILL), (0.62, [0, 2, 0]), (0.95, [0, 3, -4]), (1.15, [0, 1, 3]), (1.5, [0, 1, 2]), (2.1, STILL))}
    w["jaw"] = {"rotation": keys((0, STILL), (0.62, [18, 0, 0]), (1.15, [24, 0, 0]), (2.1, STILL))}
    A[pre + "whip"] = {"animation_length": 2.1, "bones": w}
    # it's seen somebody: up, and it hisses
    h = chain_keys([(0, {}), (0.4, up), (0.6, drawn), (1.1, {**up, "head": 70}), (1.5, {})])
    h["root"] = {"position": keys((0, STILL), (0.4, [0, 6, 0]), (1.1, [0, 5, 0]), (1.5, STILL))}
    h["jaw"] = {"rotation": keys((0, STILL), (0.4, [8, 0, 0]), (0.6, [38, 0, 0]), (1.1, [34, 0, 0]), (1.5, STILL))}
    A[pre + "hiss"] = {"animation_length": 1.5, "bones": h}
    # turned to stone as it reared up: this is how it stands
    s = {n: {"rotation": [v, k * 6, 0]} for (n, v), k in zip(up.items(), (1, 1, -1, -1, -1))}
    for i, n in enumerate(BEHIND):
        s[n] = {"rotation": [0, 17 * math.sin(i * 0.72 + 0.5), 0]}
    s["head"]["rotation"][0] = 60
    s["jaw"] = {"rotation": [30, 0, 0]}
    A[pre + "stone"] = {"loop": True, "bones": s}
    # up as far as it goes, and down again, for good
    d = chain_keys([(0, {}), (0.5, {**up, "n1": -58, "head": 30}), (0.9, {**up, "n1": -64, "head": 10}), (1.5, {"n1": -30, "n2": -14, "n4": 12, "head": 26}), (2.6, {"n1": 10, "n2": 12, "n3": 8, "head": 18})])
    d["root"] = {"position": keys((0, STILL), (0.6, [0, 9, 0]), (1.1, [0, 8, 0]), (2.0, [0, -8, 0]), (3.0, [0, -34, 0])),
                 "rotation": keys((0, STILL), (0.9, [0, 0, 10]), (1.8, [0, 0, -34]), (3.0, [0, 0, -52]))}
    d["jaw"] = {"rotation": keys((0, STILL), (0.4, [40, 0, 0]), (1.4, [36, 0, 0]), (2.6, [10, 0, 0]))}
    for i, n in enumerate(BEHIND):
        d.setdefault(n, {})["rotation"] = ["math.sin(q.anim_time * 420 - %d) * %.1f * math.max(0, 1 - q.anim_time / 2.4)" % (i * 40, 4 + i * 0.8),
                                           "math.sin(q.anim_time * 300 - %d) * %.1f * math.max(0, 1 - q.anim_time / 2.6)" % (i * 40, 6 + i), 0]
    A[pre + "death"] = {"animation_length": 3.0, "loop": "hold_on_last_frame", "bones": d}
    dump(RP, "animations/lava_serpent.animation.json", {"format_version": "1.10.0", "animations": A})
    states = {"swim": {"animations": ["swim"], "transitions": [{"stone": "v.look == 1"}, *({n: "v.act == %d" % (k + 1)} for k, n in enumerate(ACTS))], "blend_transition": 0.2}}
    for k, n in enumerate(ACTS):
        states[n] = {"animations": ["swim", n], "transitions": [{"stone": "v.look == 1"}, {"swim": "v.act != %d" % (k + 1)}], "blend_transition": 0.15}
    states["stone"] = {"animations": ["stone"], "transitions": [{"swim": "v.look != 1"}], "blend_transition": 0.25}
    dump(RP, "animation_controllers/lava_serpent.animation_controllers.json", {"format_version": "1.10.0", "animation_controllers": {
        "controller.animation.zt.lava_serpent": {"initial_state": "swim", "states": states}}})
    return A


# zt:anim: 0, or one of these and one. Its mark variant says the same; and zt:look (0: alive, 1: stone) is its variant too
ACTS = ("breath", "whip", "hiss")
# what a screen makes of all that, before it moves anything: v.act, v.look, v.bend, v.aim
SKIN = {"initialize": ["v.look = 0.0;"], "pre_animation": told("zt:look", "look", "q.variant")}
KNOWS = {"initialize": [*SKIN["initialize"], "v.act = 0.0;", "v.bend = 0.0;", "v.aim = 0.0;"],
         "pre_animation": [*SKIN["pre_animation"], *told("zt:anim", "act"), "v.bend = q.property('zt:bend');", "v.aim = q.property('zt:aim');"]}


# =============================================================================
# What the game has to know of it
# =============================================================================
PICKAXES = ["minecraft:%s_pickaxe" % m for m in ("wooden", "stone", "iron", "golden", "diamond", "netherite")] + ["zt:glowite_pickaxe"]


FAMILIES = ["lava_serpent", "lava_born", "wither", "monster", "mob"]


def entities():
    for ident, kind in KINDS.items():
        serpent(ident, kind)
    dump(RP, "render_controllers/lava_serpent.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {
        "controller.render.zt.lava_serpent": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["v.look == 1 ? Texture.stone : Texture.default"]},
    }})


def serpent(ident, kind):
    k = kind["scale"] / SCALE
    box = lambda w, h, y: {"width": round(w * k, 2), "height": round(h * k, 2), "pivot": [0, round(y * k, 2), 0]}  # noqa: E731
    stony = {"test": "is_family", "subject": "self", "value": "stone"}
    triggers = [
        # (turned to stone, only a pickaxe does anything to it)
        {"on_damage": {"filters": {"all_of": [stony, {"any_of": [
            {"test": "has_equipment", "subject": "other", "domain": "hand", "value": p} for p in PICKAXES]}]}}, "deals_damage": "yes"},
        {"on_damage": {"filters": stony}, "deals_damage": "no"},
        {"on_damage": {"filters": {"test": "is_family", "subject": "other", "value": "lava_born"}}, "deals_damage": "no"},
    ]
    triggers += [{"cause": c, "deals_damage": "no"} for c in ("fire", "fire_tick", "lava", "magma", "campfire", "soul_campfire", "suffocation", "drowning",
                                                             "fall", "fly_into_wall", "contact")]
    groups, events = acting(len(ACTS) + 1)
    dump(BP, "entities/%s.json" % ident, {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:" + ident, "is_spawnable": True, "is_summonable": True, "spawn_category": "monster", "properties": {
            "zt:anim": int_prop(0, len(ACTS)),
            # its skin: its own, or stone
            "zt:look": int_prop(0, 1),
            # how far it bends at each joint as it turns, and how far up or down it's aiming (degrees)
            "zt:bend": float_prop(-20, 20),
            "zt:aim": float_prop(-60, 60),
        }},
        "component_groups": {
            "zt:molten": {"minecraft:physics": {"has_gravity": False, "has_collision": True}, "minecraft:despawn": {"despawn_from_distance": {}},
                          "minecraft:type_family": {"family": FAMILIES}, "minecraft:variant": {"value": 0}},
            # (a statue: nothing's enemy, and it stays where it's left)
            "zt:petrified": {"minecraft:physics": {"has_gravity": True, "has_collision": True}, "minecraft:persistent": {},
                             "minecraft:type_family": {"family": ["lava_serpent", "lava_born", "stone", "inanimate"]}, "minecraft:variant": {"value": 1}},
            # where a blow or an arrow finds it: along its back, or up its neck and head as well
            "zt:low": {"minecraft:custom_hit_test": {"hitboxes": [box(4.4, 3.2, 1.5)]}},
            "zt:reared": {"minecraft:custom_hit_test": {"hitboxes": [box(5.2, 6.4, 3.1)]}},
            **groups,
        },
        "components": {
            # (family wither: what piglins and piglin brutes go for of their own accord)
            "minecraft:type_family": {"family": FAMILIES},
            "minecraft:health": {"value": kind["hp"], "max": kind["hp"]},
            "minecraft:collision_box": {"width": round(2.6 * k, 2), "height": round(2.4 * k, 2)},
            "minecraft:physics": {"has_gravity": False, "has_collision": True},
            "minecraft:movement": {"value": 0.0},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": True},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:fire_immune": {},
            "minecraft:breathable": {"breathes_air": True, "breathes_lava": True, "breathes_water": True, "breathes_solids": True, "total_supply": 15, "suffocate_time": 0},
            "minecraft:nameable": {},
            "minecraft:follow_range": {"value": 32, "max": 32},
            "minecraft:loot": {"table": "loot_tables/entities/dungeon_nothing.json"},
            "minecraft:damage_sensor": {"triggers": triggers},
        },
        "events": {
            "minecraft:entity_spawned": {"add": {"component_groups": ["zt:molten", "zt:low"]}},
            "zt:rear": {"remove": {"component_groups": ["zt:low"]}, "add": {"component_groups": ["zt:reared"]}},
            "zt:sink": {"remove": {"component_groups": ["zt:reared"]}, "add": {"component_groups": ["zt:low"]}},
            "zt:petrify": {"remove": {"component_groups": ["zt:molten"]}, "add": {"component_groups": ["zt:petrified"]}},
            "zt:melt": {"remove": {"component_groups": ["zt:petrified"]}, "add": {"component_groups": ["zt:molten"]}},
            **events,
        },
    }})
    dump(BP, "entities/%s_corpse.json" % ident, {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": "zt:%s_corpse" % ident, "is_spawnable": False, "is_summonable": True, "properties": {"zt:look": int_prop(0, 1)}},
        **drifting(["inanimate"], 6, (0.5, 0.5))}})
    looks = {"materials": {"default": "entity_emissive_alpha"}, "textures": {"default": "textures/entity/zt_" + ident, "stone": "textures/entity/zt_%s_stone" % ident},
             "geometry": {"default": "geometry.zt.lava_serpent"}}
    p = "animation.zt.lava_serpent."
    dump(RP, "entity/%s.entity.json" % ident, {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:" + ident, **looks,
        "spawn_egg": {"base_color": kind["egg"][0], "overlay_color": kind["egg"][1]},
        "scripts": {"scale": str(kind["scale"]), **KNOWS, "animate": ["main"]},
        "animations": {**{n: p + n for n in ("swim", *ACTS, "stone")}, "main": "controller.animation.zt.lava_serpent"},
        "render_controllers": ["controller.render.zt.lava_serpent"],
    }}})
    dump(RP, "entity/%s_corpse.entity.json" % ident, {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:%s_corpse" % ident, **looks,
        "scripts": {"scale": str(kind["scale"]), **SKIN, "animate": ["death"]}, "animations": {"death": p + "death"},
        "render_controllers": ["controller.render.zt.lava_serpent"],
    }}})


# =============================================================================
# What it drops
# =============================================================================
INK = {".": None, "k": (20, 16, 21), "d": (34, 29, 37), "m": (52, 47, 57), "l": (78, 72, 85), "w": (108, 101, 115),
       "R": (96, 26, 12), "r": (172, 50, 14), "o": (240, 118, 26), "y": (255, 188, 64), "Y": (255, 240, 170), "b": (226, 214, 190)}
PATCH = (
    "................",
    "......kkkk......",
    "....kkwllmkk....",
    "...kwllmmldmk...",
    "..kwlmmdmmmmdk..",
    "..klmmoomdlmdk..",
    ".kwlmrooormmmdk.",
    ".klmmdrrmoomddk.",
    ".klmldmmmrommdk.",
    ".kmmmmlmdmrddkk.",
    ".kdmmdmmmmdmdk..",
    "..kdmmmldmmddk..",
    "..kkdmmmmddkk...",
    "....kkddddk.....",
    "......kkkk......",
    "................",
)
GOOP = (
    "................",
    "................",
    ".......rr.......",
    ".....rrooRr.....",
    "....royYyooR....",
    "...royYYyoorR...",
    "..rooyYyoodorR..",
    "..royyyoookoor..",
    ".rooyoooodkooR..",
    ".rooooooooooorR.",
    ".rRkRooooyoooooR",
    ".Rooooooyyoorrr.",
    "..RroooooorR.R..",
    "...RroRrooR..r..",
    "....R.R.rr..rR..",
    ".........R......",
)
HEAD = (
    "................",
    ".kk.........kk..",
    ".kmk.......kmk..",
    ".kmmk.kkk.kmmk..",
    "..kmmkwllkmmk...",
    "..kdmlllmmldk...",
    ".krkmmllmmmkrk..",
    ".kyYkdmmmdkYyk..",
    ".kryykrrrkyyrk..",
    "..kRrrrrrrrRk...",
    "..kRoRrrrRoRk...",
    "...kbRRRRRbk....",
    "...kbYoyoYbk....",
    "...k.boyob.k....",
    "....kRrrrRk.....",
    ".....kkkkk......",
)


def sprite(rows):
    c = Canvas(16, 16, CLEAR)
    for y, row in enumerate(rows):
        for x, k in enumerate(row):
            if INK[k]:
                c.px(x, y, INK[k])
    return c


def tongue(cols, seed):
    """A flame in a strip of sixteen frames that loops: columns of heat that lick upward and tear off."""
    c = Canvas(16, 256, CLEAR)
    n, m = swirl(16, 16, 16, seed), swirl(16, 16, 16, seed + 7)
    for f in range(16):
        for y in range(16):
            for x in range(16):
                u = math.hypot((x + 0.5 - 8) / 8, (y + 0.5 - 8.6) / 8)
                v = n[f, (y + f * 2) % 16, x] * 0.65 + m[f, (y + f * 2) % 16, (x + 3) % 16] * 0.35
                heat = 1.25 - u ** 1.7 * 1.25 + (v - 0.5) * 1.2
                if heat < 0.3:
                    continue
                c.px(x, f * 16 + y, cols[0] if heat > 1.06 else cols[1] if heat > 0.8 else cols[2] if heat > 0.52 else cols[3])
    return c


FLAME = ((255, 246, 196), (255, 204, 84), (250, 128, 26), (178, 50, 14))
SOULFLAME = ((226, 255, 255), (120, 240, 246), (26, 176, 200), (10, 92, 120))


def items():
    fireproof("zt:blackstone_patch", {})
    # (it smelts six things, and coal eight)
    fireproof("zt:magma_goop", {"minecraft:fuel": {"duration": 60.0}})
    fireproof("zt:lava_serpent_head", {"minecraft:rarity": "rare"}, 16)
    it = lambda ident: {"item": ident}
    for name, recipe in {
        "blackstone_from_patches": shaped("zt:blackstone_from_patches", ["##", "##"], {"#": it("zt:blackstone_patch")}, "minecraft:blackstone"),
        "magma_from_goop": shaped("zt:magma_from_goop", ["##", "##"], {"#": it("zt:magma_goop")}, "minecraft:magma"),
        "lava_bucket_from_goop": shapeless("zt:lava_bucket_from_goop", [it("minecraft:bucket")] + [it("zt:magma_goop")] * 3, "minecraft:lava_bucket", 1, "zt:magma_goop"),
    }.items():
        dump(BP, "recipes/%s.json" % name, recipe)


def particles():
    age = "v.particle_age / v.particle_lifetime"
    for name, tex in (("serpent_fire", "zt_serpent_fire"), ("serpent_soulfire", "zt_serpent_soulfire")):
        # its breath (variable.dir: which way; every couple of ticks lava_serpent.js breathes some more out)
        dump(RP, "particles/%s.particle.json" % name, particle("zt:" + name, "particles_alpha", {
            "minecraft:emitter_rate_instant": {"num_particles": 5},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_sphere": {"radius": 0.22, "direction": [
                "v.dir.x + (v.particle_random_1 - 0.5) * 0.36", "v.dir.y + (v.particle_random_2 - 0.5) * 0.3", "v.dir.z + (v.particle_random_3 - 0.5) * 0.36"]},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "0.75 + v.particle_random_4 * 0.35"},
            "minecraft:particle_initial_speed": "13 + v.particle_random_3 * 5",
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 1.6, 0], "linear_drag_coefficient": 0.7},
            "minecraft:particle_motion_collision": {"collision_drag": 6.0, "coefficient_of_restitution": 0.1, "collision_radius": 0.1},
            "minecraft:particle_appearance_billboard": {
                "size": ["0.2 + %s * (0.85 + v.particle_random_4 * 0.5)" % age] * 2, "facing_camera_mode": "lookat_xyz",
                "uv": {"texture_width": 16, "texture_height": 256, "uv": [0, 0], "uv_size": [16, 16], "flipbook": {
                    "base_UV": [0, 0], "size_UV": [16, 16], "step_UV": [0, 16], "frames_per_second": 24, "max_frame": 16, "stretch_to_lifetime": True}}},
            "minecraft:particle_appearance_tinting": {"color": {"gradient": {"0.0": [1, 1, 1, 1], "0.6": [1, 1, 1, 0.95], "1.0": [0.5, 0.4, 0.4, 0.0]}, "interpolant": age}},
        }, texture="textures/particle/" + tex))
    # lava thrown up where it comes out, or its tail comes down (variable.size: how much)
    dump(RP, "particles/lava_surge.particle.json", particle("zt:lava_surge", "particles_add", {
        "minecraft:emitter_rate_instant": {"num_particles": "math.round(14 + v.size * 12)"},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_disc": {"radius": "0.5 * v.size", "plane_normal": "y", "direction": ["v.particle_random_1 * 2 - 1", 2.0, "v.particle_random_2 * 2 - 1"]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.7 + v.particle_random_3 * 0.8"},
        "minecraft:particle_initial_speed": "(3 + v.particle_random_4 * 4) * (0.6 + v.size * 0.4)",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -11.0, 0]},
        "minecraft:particle_appearance_billboard": billboard("(0.14 + v.particle_random_3 * 0.18) * (1 - %s * 0.6)" % age),
        "minecraft:particle_appearance_tinting": fade([1.0, 0.85, 0.4, 1.0], [0.8, 0.15, 0.02, 0.2]),
    }))
    # stone dust: it petrifies, or something's knocked off it
    dump(RP, "particles/stone_dust.particle.json", particle("zt:stone_dust", "particles_alpha", {
        "minecraft:emitter_rate_instant": {"num_particles": 22},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_box": {"half_dimensions": [1.4, 1.1, 1.4], "surface_only": True, "direction": "outwards"},
        "minecraft:particle_lifetime_expression": {"max_lifetime": "0.7 + v.particle_random_1 * 0.9"},
        "minecraft:particle_initial_speed": "0.5 + v.particle_random_2 * 1.1",
        "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -1.2, 0], "linear_drag_coefficient": 1.2},
        "minecraft:particle_appearance_billboard": billboard("(0.16 + v.particle_random_3 * 0.2) * (1 - %s * 0.4)" % age),
        "minecraft:particle_appearance_tinting": fade([0.62, 0.6, 0.6, 0.9], [0.3, 0.29, 0.3, 0.0]),
    }))


RAVAGER, STRIDER = "sounds/mob/ravager/", "sounds/mob/strider/"
SOUNDS = {
    "zt.serpent.ambient": event(several(STRIDER + "idle", (1, 2, 3), 0.9, 0.4) + [{"name": "sounds/liquid/lava", "volume": 1.0, "pitch": 0.6}], "hostile", 8.0, 32.0),
    "zt.serpent.hiss": event([{"name": "sounds/mob/spider/say4", "volume": 1.0, "pitch": 0.35}, {"name": "sounds/mob/ravager/roar2", "volume": 0.9, "pitch": 1.25}], "hostile", 10.0, 48.0),
    "zt.serpent.hurt": event(several(RAVAGER + "hurt", (1, 2, 3, 4), 0.9, 1.25), "hostile", 8.0, 32.0),
    "zt.serpent.death": event(several(RAVAGER + "death", (1, 2, 3), 1.0, 0.9), "hostile", 16.0, 64.0),
    "zt.serpent.inhale": event(several("sounds/mob/breeze/inhale", (1, 2), 1.0, 0.7), "hostile", 8.0, 36.0),
    "zt.serpent.fire": event([{"name": "sounds/mob/ghast/fireball4", "volume": 0.9, "pitch": 0.6}, {"name": "sounds/fire/ignite", "volume": 1.0, "pitch": 0.55}], "hostile", 10.0, 48.0),
    "zt.serpent.burning": event([{"name": "sounds/fire/fire", "volume": 1.0, "pitch": 0.8}], "hostile", 8.0, 36.0),
    "zt.serpent.splash": event([{"name": "sounds/liquid/splash", "volume": 1.0, "pitch": 0.42}, {"name": "sounds/liquid/splash2", "volume": 1.0, "pitch": 0.4}], "hostile", 8.0, 36.0),
    "zt.serpent.whip": event(several("sounds/mob/breeze/whirl", (1, 2, 3), 1.0, 1.3), "hostile", 10.0, 40.0),
    "zt.serpent.slam": event([{"name": "sounds/item/mace/smash_ground_heavy", "volume": 1.0, "pitch": 1.0}], "hostile", 12.0, 48.0),
    "zt.serpent.stone": event([{"name": "sounds/random/fizz", "volume": 0.9, "pitch": 0.6}], "hostile", 8.0, 36.0),
}
ENTITY_SOUNDS = {"zt:" + ident: {"volume": 1.0, "pitch": pitch, "events": {
    "ambient": "zt.serpent.ambient", "hurt": "zt.serpent.hurt", "death": {"sound": "", "volume": 0.0}}}
    for ident, pitch in (("lava_serpent", [0.9, 1.1]), ("soul_lava_serpent", [0.72, 0.88]))}
NAMES = {
    **{key % ident: said % k["name"] for ident, k in KINDS.items() for key, said in (
        ("entity.zt:%s.name", "%s"), ("entity.zt:%s_corpse.name", "%s"), ("item.spawn_egg.entity.zt:%s.name", "Spawn %s"))},
    "item.zt:blackstone_patch.name": "Blackstone Patch",
    "item.zt:magma_goop.name": "Magma Goop",
    "item.zt:lava_serpent_head.name": "Lava Serpent Head",
}


# =============================================================================
# Where its mouth is, and its tail
# =============================================================================
def places(A):
    """From the poses themselves: its mouth (blocks ahead of it, up, and to its right) as it breathes, level and aimed; and the line its tail comes down on."""
    from preview import bone_rot_matrix, pose_from_anims, sc, to_preview, tr
    geo = serpent_geo().json()
    bones = {b["name"].lower(): b for b in geo["bones"]}

    def at(point, bone, pose):
        def m(name):
            b = bones[name]
            piv = to_preview(b["pivot"])
            p = pose.get(name, {"rot": [0, 0, 0], "pos": [0, 0, 0], "scale": [1, 1, 1]})
            bind = b.get("rotation", [0, 0, 0])
            own = tr(to_preview(p["pos"])) @ tr(piv) @ bone_rot_matrix([bind[i] + p["rot"][i] for i in range(3)]) @ sc(p["scale"]) @ tr(-piv)
            return (m(b["parent"].lower()) if "parent" in b else np.eye(4)) @ own
        v = m(bone) @ np.append(to_preview(point), 1)
        ref = to_preview([0, 0, -1])
        k = SCALE / 16
        ahead = float(np.dot(v[:3], ref)) * k
        # (to its right is -X in the model, which the preview mirrors)
        return round(ahead, 2), round(float(v[1]) * k, 2), round(float(v[0]) * k, 2)

    def ctx(aim, bend=0):
        return {"v.aim": aim, "v.bend": bend, "life_time": 0, "anim_time": 0}
    out_ = {}
    z = -sum(d for *_, d in NECK)
    for aim in (0, 30, -30):
        pose = pose_from_anims([(A["animation.zt.lava_serpent.breath"], 1.5)], ctx(aim))
        out_["mouth %+d" % aim] = at([0, AX - 2.5, z - 16], "head", pose)
    end = sum(d for *_, d in BODY + TAIL)
    for aim in (0, 30):
        pose = pose_from_anims([(A["animation.zt.lava_serpent.whip"], 1.15)], ctx(aim))
        out_["tail %+d" % aim] = [at([0, AX, end + 15], "tip", pose), at([0, AX, sum(d for *_, d in BODY[:5])], "b6", pose)]
    pose = pose_from_anims([(A["animation.zt.lava_serpent.swim"], 0)], ctx(0, 10))
    out_["turning right: head"] = at([0, AX, z - 16], "head", pose)
    out_["turning right: tail"] = at([0, AX, end + 15], "tip", pose)
    return out_


LOOKS = (("swim", "", [("swim", 0.7)], -40, 28), ("breath", "", [("swim", 1.5), ("breath", 1.5)], -50, 8), ("whip_up", "", [("swim", 0.9), ("whip", 0.95)], -78, 8),
         ("whip_down", "", [("swim", 1.1), ("whip", 1.15)], -60, 14), ("turn", "", [("swim", 0.4)], -20, 60), ("stone", "_stone", [("stone", 0)], -46, 18),
         ("face", "", [("breath", 1.5)], -22, 2), ("death", "", [("death", 1.6)], -60, 10),
         ("soul_swim", "", [("swim", 0.7)], -40, 28), ("soul_breath", "", [("swim", 1.5), ("breath", 1.5)], -50, 8), ("soul_face", "", [("breath", 1.5)], -22, 2),
         ("soul_stone", "_stone", [("stone", 0)], -46, 18))


def draw(job):
    from preview import pose_from_anims, render
    name, skin, frames, yaw, pitch = job
    A = json.load(open(os.path.join(RP, "animations/lava_serpent.animation.json")))["animations"]
    ctx = {"v.aim": 0, "v.bend": 11 if name == "turn" else 0, "life_time": frames[0][1], "anim_time": frames[-1][1]}
    pose = pose_from_anims([(A["animation.zt.lava_serpent." + a], t) for a, t in frames], ctx)
    render(os.path.join(RP, "models/entity/lava_serpent.geo.json"), os.path.join(RP, "textures/entity/zt_%slava_serpent%s.png" % ("soul_" if "soul" in name else "", skin)),
           os.path.join(os.environ.get("LOOK", "/tmp"), "serpent_%s.png" % name), pose, yaw=yaw, pitch=pitch, size=620)


def look():
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(3) as pool:
        list(pool.map(draw, LOOKS))


def main():
    g = serpent_geo()
    skin = Skin(g, 16201).paint()
    skin.save(out("textures", "entity", "zt_lava_serpent.png"))
    petrified(skin, 16211).save(out("textures", "entity", "zt_lava_serpent_stone.png"))
    blue = soul_skin(g, Skin(g, 17201).paint(), 17203)
    blue.save(out("textures", "entity", "zt_soul_lava_serpent.png"))
    petrified(blue, 17211).save(out("textures", "entity", "zt_soul_lava_serpent_stone.png"))
    with open(out("models", "entity", "lava_serpent.geo.json"), "w") as f:
        json.dump(geometry_file(g), f, indent="\t")
        f.write("\n")
    for name, rows in (("blackstone_patch", PATCH), ("magma_goop", GOOP), ("lava_serpent_head", HEAD)):
        sprite(rows).save(out("textures", "items", "zt_%s.png" % name))
    tongue(FLAME, 16221).save(out("textures", "particle", "zt_serpent_fire.png"))
    tongue(SOULFLAME, 16221).save(out("textures", "particle", "zt_serpent_soulfire.png"))
    A = anims()
    entities()
    items()
    particles()
    register("serpent", ["zt_blackstone_patch", "zt_magma_goop", "zt_lava_serpent_head"], [], {}, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("lava serpents drawn and written (%d x %d)" % (g.tw * S, g.th * S))
    if "--look" in sys.argv:
        for k, v in places(A).items():
            print("  %-10s %s" % (k, v))
        look()


if __name__ == "__main__":
    main()
