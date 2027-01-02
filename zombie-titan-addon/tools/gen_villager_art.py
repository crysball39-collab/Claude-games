"""The Smart Villagers' looks: what the game's own villagers need to be seen at work, and the pictures of their things.

Their skin and clothes are the game's own (its textures are named, never copied). What's added is a body that besides its crossed
arms has two free ones, that hold tools and do the work; a villager has it for as long as it's Smart.
What the three new jobs wear is drawn here, each over the clothes of where they live:

  guard    a leather chestplate with its pads and bracers, and a red headband knotted behind
  builder  a yellow hard hat, blue overalls, and a belt with a hammer and a pouch
  miner    an iron cap with a burning candle on it, a pack and a bedroll, and a sooty face

What they do (zt:act) and how they hold themselves (zt:pose) each have an animation, which fade into one another.

    python3 tools/gen_villager_art.py            LOOK=folder python3 tools/gen_villager_art.py --look
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_art import outlined, paint, shade_mask, supersample  # noqa: E402
from gen_nuke_data import dump  # noqa: E402
from gen_tower_art import out  # noqa: E402
from geobuild import Geo, geometry_file  # noqa: E402
from texlib import Canvas, Painter, lerp  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)

LEATHER = ((66, 38, 21), (104, 64, 35), (143, 93, 54))
STRAP = (46, 27, 16)
IRON = ((92, 94, 102), (140, 143, 152), (196, 199, 207))
BRASS = (214, 170, 70)
RED = ((120, 20, 24), (176, 36, 36), (216, 72, 58))
YELLOW = ((178, 124, 14), (232, 176, 34), (255, 218, 92))
DENIM = ((36, 54, 84), (54, 80, 120), (84, 114, 158))
CANVAS = ((78, 68, 46), (116, 102, 70), (150, 134, 96))
WOOD = ((92, 62, 34), (134, 94, 54), (172, 128, 80))
SOOT = (40, 30, 26)
FLAME = (255, 214, 110, 10)        # (a low alpha glows, with entity_emissive_alpha)
FLAME_CORE = (255, 246, 208, 4)


# =============================================================================
# The body: as the game's own villager, its skin's layout and all
# =============================================================================
def cube(origin, size, uv, inflate=0.0, mirror=False):
    c = {"origin": list(origin), "size": list(size), "uv": uv if isinstance(uv, dict) else list(uv)}
    if inflate:
        c["inflate"] = inflate
    if mirror:
        c["mirror"] = True
    return c


def hand(x):
    """A hand at the end of a free arm. The game's skin has none: it's drawn with the skin of its cheeks, which no clothes cover."""
    sides = {"north": (0, 14), "south": (4, 14), "east": (16, 14), "west": (20, 14)}
    uv = {k: {"uv": list(v), "uv_size": [4, 4]} for k, v in sides.items()}
    uv["up"] = {"uv": [4, 14], "uv_size": [4, 4]}
    uv["down"] = {"uv": [0, 14], "uv_size": [4, 4]}
    return cube((x, 12, -2), (4, 4, 4), uv)


def skeleton():
    """The bones every one of them has (their gear's the same, so that it moves along)."""
    return [
        ("root", None, (0, 0, 0)), ("waist", "root", (0, 11, 0)), ("body", "waist", (0, 24, 0)), ("head", "body", (0, 24, 0)), ("arms", "body", (0, 22, 0)),
        ("rightArm", "body", (-5, 22, 0)), ("leftArm", "body", (5, 22, 0)), ("leg0", "root", (-2, 12, 0)), ("leg1", "root", (2, 12, 0)),
    ]


def body_geometry():
    cubes = {
        "head": [cube((-4, 24, -4), (8, 10, 8), (0, 0))],
        "body": [cube((-4, 12, -3), (8, 12, 6), (16, 20)), cube((-4, 6, -3), (8, 18, 6), (0, 38), 0.5)],
        "arms": [cube((-4, 16, -2), (8, 4, 4), (40, 38)), cube((-8, 16, -2), (4, 8, 4), (44, 22)), cube((4, 16, -2), (4, 8, 4), (44, 22), mirror=True)],
        "rightArm": [cube((-8, 16, -2), (4, 8, 4), (44, 22)), hand(-8)],
        "leftArm": [cube((4, 16, -2), (4, 8, 4), (44, 22), mirror=True), hand(4)],
        "leg0": [cube((-4, 0, -2), (4, 12, 4), (0, 22))],
        "leg1": [cube((0, 0, -2), (4, 12, 4), (0, 22), mirror=True)],
    }
    bones = []
    for name, parent, pivot in skeleton():
        b = {"name": name, "pivot": list(pivot)}
        if parent:
            b["parent"] = parent
        if name in cubes:
            b["cubes"] = cubes[name]
        bones.append(b)
    bones += [
        {"name": "helmet", "parent": "head", "pivot": [0, 24, 0], "cubes": [cube((-4, 24, -4), (8, 10, 8), (32, 0), 0.5)]},
        {"name": "brim", "parent": "head", "pivot": [0, 24, 0], "rotation": [-90, 0, 0], "cubes": [cube((-8, 16, -6), (16, 16, 1), (30, 47), 0.1)]},
        {"name": "nose", "parent": "head", "pivot": [0, 26, 0], "cubes": [cube((-1, 23, -6), (2, 4, 2), (24, 0))]},
        {"name": "rightItem", "parent": "rightArm", "pivot": [-6, 15, 1]},
        {"name": "leftItem", "parent": "leftArm", "pivot": [6, 15, 1]},
    ]
    return {"description": {"identifier": "geometry.zt.villager", "texture_width": 64, "texture_height": 64,
                            "visible_bounds_width": 3, "visible_bounds_height": 3.5, "visible_bounds_offset": [0, 1.5, 0]}, "bones": bones}


# =============================================================================
# What the new jobs wear: each a model of its own over the body, on the same bones
# =============================================================================
def gear(ident, parts, cubes):
    """parts: name -> size; cubes: bone -> [(part, origin, inflate, rotation)]."""
    g = Geo(ident, 64, None, 3, 3.5, (0, 1.5, 0))
    for name, size in parts.items():
        g.part(name, *size)
    for name, parent, pivot in skeleton():
        g.bone(name, parent, pivot, cubes=[
            g.cube(c[0], c[1], inflate=c[2] if len(c) > 2 else 0.0, rotation=c[3] if len(c) > 3 else None, pivot=c[4] if len(c) > 4 else None,
                   mirror=len(c) > 5) for c in cubes.get(name, [])])
    return g


def guard_gear():
    return gear("geometry.zt.villager_guard", {
        "band": (8, 2, 8), "knot": (3, 2, 1), "tail": (1, 6, 1), "plate": (8, 11, 6), "flaps": (8, 5, 6), "belt": (8, 2, 6),
        "pad": (4, 4, 4), "brace": (4, 3, 4), "buckle": (2, 2, 1),
    }, {
        "head": [("band", (-4, 30, -4), 0.35), ("knot", (-1.5, 30, 4.2), 0.05),
                 ("tail", (-1.6, 24.8, 4.4), 0.0, (14, 0, -10), (-1, 31, 4.6)), ("tail", (0.6, 25.2, 4.4), 0.0, (20, 0, 12), (1, 31, 4.6))],
        "body": [("plate", (-4, 13.2, -3), 0.8), ("flaps", (-4, 8, -3), 0.72), ("belt", (-4, 12, -3), 0.95), ("buckle", (-1, 12, -4.3), 0.05)],
        "rightArm": [("pad", (-8, 20.1, -2), 0.5), ("brace", (-8, 15.4, -2), 0.3)],
        "leftArm": [("pad", (4, 20.1, -2), 0.5, None, None, True), ("brace", (4, 15.4, -2), 0.3, None, None, True)],
    })


def builder_gear():
    return gear("geometry.zt.villager_builder", {
        "hat": (8, 4, 8), "brim": (10, 1, 12), "ridge": (2, 1, 8), "pencil": (1, 1, 6), "bib": (8, 12, 6), "belt": (8, 2, 6),
        "handle": (1, 6, 1), "hammer": (2, 2, 4), "pouch": (2, 3, 3), "glove": (4, 2, 4),
    }, {
        "head": [("hat", (-4, 31.2, -4), 0.55), ("brim", (-5, 30.1, -7.2), 0.0), ("ridge", (-1, 35.4, -4), 0.2), ("pencil", (4.15, 29, -4.4), -0.15, (8, 0, 0), (4.6, 29.5, -1.5))],
        "body": [("bib", (-4, 12, -3), 0.66), ("belt", (-4, 11.6, -3), 0.9), ("handle", (4.9, 7.2, -0.6), 0.0, (12, 0, 0), (5.4, 13, 0)),
                 ("hammer", (4.4, 12.4, -2.2), 0.0, (12, 0, 0), (5.4, 13, 0)), ("pouch", (-6.7, 9.6, -1.5), 0.1)],
        "rightArm": [("glove", (-8, 12, -2), 0.25)],
        "leftArm": [("glove", (4, 12, -2), 0.25, None, None, True)],
    })


def miner_gear():
    return gear("geometry.zt.villager_miner", {
        "helm": (8, 4, 8), "rim": (10, 1, 10), "holder": (3, 2, 2), "candle": (1, 2, 1), "flame": (1, 2, 1), "face": (8, 10, 8),
        "braces": (8, 12, 6), "belt": (8, 2, 6), "pack": (6, 8, 3), "roll": (8, 2, 2), "glove": (4, 2, 4), "flask": (2, 3, 2),
    }, {
        "head": [("helm", (-4, 31.2, -4), 0.55), ("rim", (-5, 30.3, -5), -0.1), ("holder", (-1.5, 31.6, -6.4), 0.0), ("candle", (-0.5, 33.6, -5.9), 0.0),
                 ("flame", (-0.5, 35.5, -5.9), -0.1), ("face", (-4, 24, -4), 0.04)],
        "body": [("braces", (-4, 12, -3), 0.62), ("belt", (-4, 11.6, -3), 0.85), ("pack", (-3, 12.6, 3.7), 0.0), ("roll", (-4, 20.7, 3.9), 0.1), ("flask", (-6.5, 9, -1), 0.0)],
        "rightArm": [("glove", (-8, 12, -2), 0.25)],
        "leftArm": [("glove", (4, 12, -2), 0.25, None, None, True)],
    })


# ---- their cloth, leather and iron
def noisy(c, rng, x, y, tones, k=0.0):
    """One pixel of a stuff: its middle tone, here and there darker or lighter."""
    v = rng.random() + k
    c.px(x, y, lerp(tones[1], tones[0], 0.6) if v < 0.2 else lerp(tones[1], tones[2], 0.55) if v > 0.84 else lerp(tones[1], tones[0], 0.18 * rng.random()))


def stuff(tones, shade=True):
    def fn(c, p, rect, side, rng, s):
        x, y, w, h = rect
        for j in range(h):
            for i in range(w):
                noisy(c, rng, x + i, y + j, tones, (0.3 if j == 0 else -0.3 if j == h - 1 else 0.0) if shade and side not in ("top", "bottom") else 0.0)
        if shade and side == "bottom":
            for j in range(h):
                for i in range(w):
                    c.blend_px(x + i, y + j, (0, 0, 0), 0.25)
    return fn


def banded(tones, edge, rivet=None):
    """A band of a stuff with a darker edge above and below, and rivets in it."""
    base = stuff(tones, False)

    def fn(c, p, rect, side, rng, s):
        x, y, w, h = rect
        base(c, p, rect, side, rng, s)
        if side in ("top", "bottom"):
            return
        for i in range(w):
            c.px(x + i, y + h - 1, lerp(tones[0], edge, 0.6))
            if rivet and i % 3 == 1:
                c.px(x + i, y, rivet)
    return fn


def guard_texture(g):
    def plate(c, p, rect, side, rng, s):
        x, y, w, h = rect
        stuff(LEATHER)(c, p, rect, side, rng, s)
        if side in ("front", "back"):
            # laced down the middle, straps over the shoulders, an edge stitched all round
            for j in range(h):
                c.px(x + w // 2 - 1, y + j, lerp(LEATHER[0], STRAP, 0.5))
                if j % 2 == 0 and side == "front":
                    c.px(x + w // 2, y + j, (196, 160, 112))
            for i in (1, w - 2):
                for j in range(4):
                    c.px(x + i, y + j, STRAP)
                c.px(x + i, y + 3, IRON[2])
            for j in (5, 8):
                for i in range(w):
                    if i != w // 2 - 1:
                        c.blend_px(x + i, y + j, STRAP, 0.55)
            # (the neck's left open)
            if side == "front":
                for i in (w // 2 - 1, w // 2):
                    c.px(x + i, y, CLEAR)
        elif side in ("left", "right"):
            for j in range(3):
                for i in range(1, w - 1):
                    c.px(x + i, y + j, CLEAR)          # (the armhole)
            for i in range(w):
                c.blend_px(x + i, y + 5, STRAP, 0.55)
        elif side == "top":
            for j in range(1, h - 1):
                for i in range(2, w - 2):
                    c.px(x + i, y + j, CLEAR)

    def flaps(c, p, rect, side, rng, s):
        x, y, w, h = rect
        if side in ("top", "bottom"):
            return
        stuff(LEATHER)(c, p, rect, side, rng, s)
        for i in range(w):
            n = (i + (1 if side in ("front", "back") else 0)) % 3
            for j in range(h):
                if n == 0 and j > 0:
                    c.blend_px(x + i, y + j, STRAP, 0.75)
            c.px(x + i, y + h - 1, IRON[1] if n == 1 else CLEAR if n == 0 else LEATHER[0])

    def knot(c, p, rect, side, rng, s):
        stuff(RED)(c, p, rect, side, rng, s)
        x, y, w, h = rect
        if side == "back" and w > 2:
            c.px(x + 1, y, RED[0])
            c.px(x + 1, y + 1, RED[0])

    def tail(c, p, rect, side, rng, s):
        stuff(RED)(c, p, rect, side, rng, s)
        x, y, w, h = rect
        if h > 3:
            c.px(x, y + h - 1, RED[0])

    def band(c, p, rect, side, rng, s):
        stuff(RED, False)(c, p, rect, side, rng, s)
        x, y, w, h = rect
        if side not in ("top", "bottom"):
            for i in range(w):
                c.px(x + i, y + 1, RED[0] if (i * 7 + len(side)) % 5 == 0 else lerp(RED[0], RED[1], 0.55))
        elif side == "top":
            # (nothing over its crown)
            for j in range(h):
                for i in range(w):
                    c.px(x + i, y + j, CLEAR)
    return paint(g, 1, {"plate": plate, "flaps": flaps, "band": band, "knot": knot, "tail": tail, "belt": banded((STRAP, (62, 38, 22), (84, 54, 32)), STRAP, IRON[1]),
                        "buckle": stuff(IRON), "pad": banded(LEATHER, STRAP, IRON[2]), "brace": banded(LEATHER, STRAP)}, 7311)


def builder_texture(g):
    def hat(c, p, rect, side, rng, s):
        x, y, w, h = rect
        for j in range(h):
            for i in range(w):
                t = YELLOW[2] if j == 0 or (side == "top" and (i + j) % 7 == 0) else YELLOW[0] if j == h - 1 and side != "top" else YELLOW[1]
                c.px(x + i, y + j, t)
        if side == "bottom":
            for j in range(h):
                for i in range(w):
                    c.px(x + i, y + j, CLEAR)
        if side == "front":
            for i in (3, 4):
                c.px(x + i, y + 2, (244, 244, 236))

    def brim(c, p, rect, side, rng, s):
        x, y, w, h = rect
        for j in range(h):
            for i in range(w):
                c.px(x + i, y + j, YELLOW[1] if side == "top" else YELLOW[0])
        if side == "top":
            for i in range(1, w - 1):
                c.px(x + i, y, YELLOW[2])
            # (rounded, and short behind: the front's the brim)
            for i in (0, w - 1):
                for j in (0, h - 1):
                    c.px(x + i, y + j, CLEAR)

    def bib(c, p, rect, side, rng, s):
        x, y, w, h = rect
        if side in ("top", "bottom"):
            return
        body = stuff(DENIM)
        if side == "front":
            body(c, p, (x + 1, y + 4, w - 2, h - 4), side, rng, s)
            for i in (1, w - 2):
                for j in range(4):
                    c.px(x + i, y + j, DENIM[0])
                c.px(x + i, y + 4, BRASS)
            for i in range(2, w - 2):
                c.px(x + i, y + 6, DENIM[0])
                c.px(x + i, y + 9, DENIM[2])
            for j in (7, 8, 9):
                c.px(x + 2, y + j, DENIM[0])
                c.px(x + w - 3, y + j, DENIM[0])
        elif side == "back":
            for j in range(h):
                for i in range(w):
                    if abs(i - j * 0.5) < 0.8 or abs((w - 1 - i) - j * 0.5) < 0.8 or j > 7:
                        noisy(c, rng, x + i, y + j, DENIM)
        else:
            body(c, p, (x, y + 7, w, h - 7), side, rng, s)

    def belt(c, p, rect, side, rng, s):
        banded(LEATHER, STRAP)(c, p, rect, side, rng, s)
        x, y, w, h = rect
        if side == "front":
            for i in (3, 4):
                c.px(x + i, y, BRASS)
                c.px(x + i, y + 1, lerp(BRASS, (0, 0, 0), 0.25))

    def pencil(c, p, rect, side, rng, s):
        x, y, w, h = rect
        for j in range(h):
            for i in range(w):
                c.px(x + i, y + j, (222, 92, 46))
        if side in ("top", "bottom", "left", "right") and max(w, h) > 2:
            along = [(x, y + k) for k in range(h)] if h > w else [(x + k, y) for k in range(w)]
            c.px(*along[0], (40, 34, 34))
            c.px(*along[1], (232, 196, 146))
    return paint(g, 1, {"hat": hat, "ridge": stuff((YELLOW[1], YELLOW[2], (255, 236, 150)), False), "brim": brim, "pencil": pencil, "bib": bib, "belt": belt,
                        "handle": stuff(WOOD), "hammer": stuff(IRON), "pouch": stuff(LEATHER), "glove": banded(LEATHER, STRAP)}, 7322)


def miner_texture(g):
    def helm(c, p, rect, side, rng, s):
        x, y, w, h = rect
        if side == "bottom":
            return
        stuff(IRON)(c, p, rect, side, rng, s)
        if side != "top":
            for i in range(w):
                c.px(x + i, y + h - 1, LEATHER[0] if i % 4 else LEATHER[2])
                if i % 4 == 1:
                    c.px(x + i, y + 1, IRON[2])
        else:
            for j in range(h):
                c.px(x + w // 2 - 1, y + j, IRON[0])

    def rim(c, p, rect, side, rng, s):
        x, y, w, h = rect
        if side == "bottom":
            for j in range(h):
                for i in range(w):
                    c.px(x + i, y + j, IRON[0])
            return
        stuff((IRON[0], lerp(IRON[0], IRON[1], 0.6), IRON[1]), False)(c, p, rect, side, rng, s)

    def face(c, p, rect, side, rng, s):
        x, y, w, h = rect
        if side in ("top", "bottom"):
            return
        # soot: on its cheeks, its forehead and round its ears
        spots = {"front": ((0, 7), (1, 7), (1, 8), (6, 5), (7, 8), (6, 8), (7, 9), (2, 6)), "left": ((2, 6), (3, 6), (3, 7), (5, 8), (6, 8)), "right": ((1, 8), (2, 8), (5, 6), (4, 7)),
                 "back": ((2, 5), (3, 5), (5, 7), (6, 7), (5, 8))}[side]
        for i, j in spots:
            c.px(x + i, y + j, lerp(SOOT, (116, 84, 64), 0.25 + 0.5 * rng.random()))

    def braces(c, p, rect, side, rng, s):
        x, y, w, h = rect
        if side in ("front", "back"):
            for j in range(h):
                for i in ((1, 2, w - 3, w - 2) if side == "front" else (1 + j // 4, 2 + j // 4, w - 3 - j // 4, w - 2 - j // 4)):
                    c.px(x + i, y + j, LEATHER[1] if i % 2 else LEATHER[0])
            if side == "front":
                for i in (1, w - 2):
                    c.px(x + i, y + 7, BRASS)
        elif side == "top":
            for j in range(h):
                for i in (1, 2, w - 3, w - 2):
                    c.px(x + i, y + j, LEATHER[1])

    def pack(c, p, rect, side, rng, s):
        stuff(CANVAS)(c, p, rect, side, rng, s)
        x, y, w, h = rect
        if side == "back":
            for i in range(w):
                c.px(x + i, y + 3, CANVAS[0])
            for i in (1, w - 2):
                for j in range(h):
                    c.px(x + i, y + j, LEATHER[0])
                c.px(x + i, y + 4, BRASS)

    def roll(c, p, rect, side, rng, s):
        x, y, w, h = rect
        stuff(((96, 40, 36), (140, 62, 52), (172, 92, 74)))(c, p, rect, side, rng, s)
        if w > 4:
            for j in range(h):
                for i in (1, w - 2):
                    c.px(x + i, y + j, LEATHER[0])

    def glowing(c, p, rect, side, rng, s):
        x, y, w, h = rect
        for j in range(h):
            for i in range(w):
                c.px(x + i, y + j, FLAME_CORE if j == h - 1 else FLAME)

    def candle(c, p, rect, side, rng, s):
        x, y, w, h = rect
        for j in range(h):
            for i in range(w):
                c.px(x + i, y + j, (240, 232, 206) if j == 0 else (214, 200, 166))
    return paint(g, 1, {"helm": helm, "rim": rim, "holder": stuff((LEATHER[0], BRASS, (240, 206, 120)), False), "candle": candle, "flame": glowing, "face": face, "braces": braces,
                        "belt": banded(LEATHER, STRAP, BRASS), "pack": pack, "roll": roll, "glove": banded(CANVAS, CANVAS[0]), "flask": stuff(((48, 74, 62), (70, 104, 88), (104, 140, 120)))}, 7333)


# =============================================================================
# How they move
# =============================================================================
LT = "q.life_time"
# What a villager can be seen doing (zt:act): villager_body.js has the same list
ACTS = ("none", "hold", "table", "hammer", "sweep", "carry", "fish", "aim", "eat", "think", "wave", "cheer", "cry", "point", "talk", "cower", "dig", "read",
        "pray", "mine")
POSES = ("stand", "crouch", "sleep", "sit", "ride")


def wave(amount, speed, base=0.0, turn="sin", phase=0):
    return "%s + math.%s(%s * %s + %s) * %s" % (base, turn, LT, speed, phase, amount)


def beat(period, up, down, share=0.6):
    """A blow that's drawn back slowly and comes down fast, over and over: an arm's angle."""
    p = "(math.mod(%s, %s) / %s)" % (LT, period, period)
    return "%s < %s ? %s + %s / %s * %s : %s + (%s - %s) / %s * %s" % (p, share, down, p, share, up - down, up, p, share, round(1 - share, 3), down - up)


def anim(bones, **extra):
    a = {"loop": True, "bones": bones}
    a.update(extra)
    return a


def animations():
    A = {}
    A["look"] = anim({"head": {"rotation": ["v.look_x", "v.look_y", 0]}})
    # arms crossed, each hand in the other sleeve, as the game's own stand
    A["crossed"] = anim({"arms": {"position": [0, -1, -1], "rotation": [-42.97, 0, 0]}})
    A["idle"] = anim({"rightArm": {"rotation": [0, 0, "(math.cos(%s * 92.0) * 1.8) + 2.4" % LT]}, "leftArm": {"rotation": [0, 0, "-((math.cos(%s * 92.0) * 1.8) + 2.4)" % LT]}})
    A["walk"] = anim({
        "leg0": {"rotation": ["v.stride", 0, 0]}, "leg1": {"rotation": ["-v.stride", 0, 0]},
        "rightArm": {"rotation": ["-v.stride * 0.55", 0, 0]}, "leftArm": {"rotation": ["v.stride * 0.55", 0, 0]},
        "body": {"position": [0, "math.abs(v.stride) * 0.012", 0]},
    })
    # speaking: its head nods and its nose wags with it
    A["say"] = anim({"head": {"rotation": [wave(3.5, 560), wave(2.5, 210), wave(2.0, 160)]}, "nose": {"rotation": [wave(7, 780), 0, 0]}})
    # how it feels shows in how it holds itself: 1 happy, 2 sad, 3 afraid, 4 angry
    A["happy"] = anim({"head": {"rotation": [-4, 0, wave(5, 120)]}, "body": {"position": [0, "math.abs(math.sin(%s * 120.0)) * 0.25" % LT, 0]}})
    A["sad"] = anim({"head": {"rotation": [13, 0, wave(2, 50)]}, "waist": {"rotation": [6, 0, 0]}})
    A["afraid"] = anim({"head": {"rotation": [2, wave(1.2, 1500), 0]}, "waist": {"rotation": [7, wave(1.0, 1800), 0]}})
    A["angry"] = anim({"head": {"rotation": [6, 0, 0]}, "waist": {"rotation": [4, 0, 0]}})
    # one blow, hand or step (zt:swing counts them): over 0.3 s, as a player's
    p = "v.swing_p"
    eased = "math.sin((1.0 - math.pow(1.0 - %s, 4.0)) * 180.0)" % p
    A["swing"] = anim({
        "body": {"rotation": [0, "math.sin(math.sqrt(%s) * 360.0) * 8.0" % p, 0]},
        "rightArm": {"rotation": ["-(%s * 1.2 + math.sin(%s * 180.0)) * 38.0" % (eased, p), "-%s * 20.0" % eased, "%s * 8.0" % eased]},
        "leftArm": {"rotation": ["-(%s * 1.2 + math.sin(%s * 180.0)) * 8.0" % (eased, p), 0, 0]},
    })

    # ---- what it's doing
    act = {n: {} for n in ACTS}
    act["hold"] = {"rightArm": {"rotation": ["q.is_item_equipped(0) ? -18.0 : 0.0", 0, 0]}}
    act["table"] = {"rightArm": {"rotation": [wave(13, 620, -52), -14, 0]}, "leftArm": {"rotation": [wave(11, 620, -46, "cos"), 14, 0]},
                    "head": {"rotation": [18, 0, 0]}, "waist": {"rotation": [6, 0, 0]}}
    act["hammer"] = {"rightArm": {"rotation": [beat(0.85, -158, -48), -10, 0]}, "leftArm": {"rotation": [-44, 20, 0]}, "head": {"rotation": [20, 0, 0]},
                     "waist": {"rotation": [beat(0.85, -3, 10), 0, 0]}}
    act["sweep"] = {"rightArm": {"rotation": [-52, wave(34, 320, -6), 0]}, "leftArm": {"rotation": [-46, wave(34, 320, 26), 0]}, "head": {"rotation": [20, 0, 0]},
                    "waist": {"rotation": [12, wave(14, 320), 0]}}
    act["carry"] = {"rightArm": {"rotation": [-62, -14, 0]}, "leftArm": {"rotation": [-62, 14, 0]}, "waist": {"rotation": [-4, 0, 0]}}
    act["fish"] = {"rightArm": {"rotation": [wave(2, 70, -58), -6, 0]}, "leftArm": {"rotation": [-28, 24, 0]}, "head": {"rotation": [8, 0, 0]}}
    act["aim"] = {"rightArm": {"rotation": ["v.look_x - 88.0", "v.look_y - 16.0", 0]}, "leftArm": {"rotation": ["v.look_x - 84.0", "v.look_y + 34.0", 0]}}
    act["eat"] = {"rightArm": {"rotation": [wave(9, 720, -66), -22.5, -5.6]}, "head": {"rotation": [wave(4, 720), 0, 0]}}
    act["think"] = {"rightArm": {"rotation": [-112, -38, 12]}, "leftArm": {"rotation": [-34, 34, 0]}, "head": {"rotation": [wave(3, 40, -9), wave(8, 25), 7]}}
    act["wave"] = {"rightArm": {"rotation": [-162, 0, wave(22, 720, -10)]}}
    act["cheer"] = {"rightArm": {"rotation": [wave(10, 700, -168), 0, -20]}, "leftArm": {"rotation": [wave(10, 700, -168, "cos"), 0, 20]}, "head": {"rotation": [-14, 0, 0]},
                    "root": {"position": [0, "math.abs(math.sin(%s * 420.0)) * 2.2" % LT, 0]}}
    act["cry"] = {"rightArm": {"rotation": [-116, -34, 0]}, "leftArm": {"rotation": [-116, 34, 0]}, "head": {"rotation": [wave(2, 900, 24), 0, 0]}, "waist": {"rotation": [13, 0, 0]}}
    act["point"] = {"rightArm": {"rotation": ["v.look_x - 86.0", "v.look_y", 0]}}
    act["talk"] = {"rightArm": {"rotation": [wave(16, 210, -34), wave(12, 130, -8), 0]}, "leftArm": {"rotation": [wave(13, 170, -28, "cos"), wave(10, 150, 8), 0]}}
    act["cower"] = {"rightArm": {"rotation": [-146, -24, 0]}, "leftArm": {"rotation": [-146, 24, 0]}, "head": {"rotation": [24, 0, 0]}, "waist": {"rotation": [38, wave(1.5, 1600), 0], "position": [0, -1.5, 1]},
                    "leg0": {"position": [0, 0, 1.5]}, "leg1": {"position": [0, 0, 1.5]}}
    act["dig"] = {"rightArm": {"rotation": [wave(16, 480, -72), -8, 0]}, "leftArm": {"rotation": [wave(12, 480, -66, "cos"), 8, 0]}, "waist": {"rotation": [42, 0, 0], "position": [0, -0.5, 1]},
                  "head": {"rotation": [-10, 0, 0]}}
    act["read"] = {"rightArm": {"rotation": [-66, -20, 0]}, "leftArm": {"rotation": [-60, 24, 0]}, "head": {"rotation": [wave(3, 60, 26), 0, 0]}}
    act["pray"] = {"rightArm": {"rotation": [-78, -32, 0]}, "leftArm": {"rotation": [-78, 32, 0]}, "head": {"rotation": [wave(4, 60, 18), 0, 0]}}
    act["mine"] = {"rightArm": {"rotation": [beat(0.5, -128, -34, 0.55), -8, 0]}, "leftArm": {"rotation": [beat(0.5, -88, -30, 0.55), 22, 0]}, "waist": {"rotation": [beat(0.5, -2, 10, 0.55), 0, 0]}}
    for n in ACTS:
        A["act." + n] = anim(act[n])

    # ---- how it holds itself
    A["pose.crouch"] = anim({"waist": {"rotation": [30, 0, 0], "position": [0, -2.2, 0.5]}, "head": {"rotation": [-22, 0, 0]},
                             "leg0": {"position": [0, 0, 2.5]}, "leg1": {"position": [0, 0, 2.5]}})
    A["pose.sleep"] = anim({"root": {"rotation": [-90, 0, 0], "position": [0, 4, -16]}, "rightArm": {"rotation": [0, 0, 6]}, "leftArm": {"rotation": [0, 0, -6]},
                            "body": {"position": [0, "math.sin(%s * 70.0) * 0.18" % LT, 0]}})
    A["pose.sit"] = anim({"root": {"position": [0, -9.5, 0]}, "leg0": {"rotation": [-82, 8, 0]}, "leg1": {"rotation": [-82, -8, 0]}})
    # up on a golem's shoulders: legs astride its neck, its hands on its head
    A["pose.ride"] = anim({"root": {"position": [0, -10, 0]}, "leg0": {"rotation": [-74, 26, 0]}, "leg1": {"rotation": [-74, -26, 0]}})
    # a child's bones hang on its body, all of them
    A["pose.sleep_child"] = anim({"body": {"rotation": [-90, 0, 0], "position": [0, 1, -3]}})
    A["pose.sit_child"] = anim({"body": {"position": [0, -2.5, 0]}, "leg0": {"rotation": [-82, 8, 0]}, "leg1": {"rotation": [-82, -8, 0]}})
    return {"format_version": "1.8.0", "animations": {"animation.zt.villager." + k: v for k, v in A.items()}}


def controllers():
    """What it does and how it holds itself: from any one straight to any other, each fading into the next."""
    def states(names, var, prefix, blend, skip):
        s = {}
        for i, n in enumerate(names):
            st = {"transitions": [{m: "v.%s == %d" % (var, j)} for j, m in enumerate(names) if j != i], "blend_transition": blend}
            if n not in skip:
                st["animations"] = [prefix + n]
            s[n] = st
        return {"initial_state": names[0], "states": s}
    poses = states(POSES, "pose", "pose_", 0.2, ("stand",))
    for n in ("sleep", "sit"):
        poses["states"][n]["animations"] = [{"pose_" + n: "!q.is_baby"}, {"pose_%s_child" % n: "q.is_baby"}]
    return {"format_version": "1.10.0", "animation_controllers": {
        "controller.animation.zt.villager.act": states(ACTS, "act", "act_", 0.18, ("none",)),
        "controller.animation.zt.villager.pose": poses,
    }}


# =============================================================================
# The recruiting board: what the barracks have instead of a table to work at
# =============================================================================
def board_side():
    c = Canvas(16, 16, CLEAR)
    rng = np.random.default_rng(7341)
    for y in range(16):
        for x in range(16):
            edge = x in (0, 15) or y in (0, 15)
            noisy(c, rng, x, y, (WOOD[0], WOOD[0], WOOD[1]) if edge else WOOD, 0.1 if y % 5 == 1 else -0.1 if y % 5 == 0 else 0)
    for y in (5, 10):
        for x in range(1, 15):
            c.px(x, y, WOOD[0])
    return c


def board_front():
    c = board_side()
    paper, ink = ((206, 190, 148), (232, 218, 180), (246, 238, 210)), (74, 52, 40)
    rng = np.random.default_rng(7342)
    for y in range(2, 14):
        for x in range(3, 13):
            noisy(c, rng, x, y, paper)
    for (x, y) in ((3, 13), (12, 13), (12, 12)):
        c.px(x, y, WOOD[1])
    # a helmet over two lines to sign on, and a red seal
    for x, y in ((6, 4), (7, 3), (8, 3), (9, 4), (6, 5), (7, 4), (8, 4), (9, 5), (6, 6), (9, 6), (7, 6), (8, 7)):
        c.px(x, y, IRON[0])
    for y, x1 in ((9, 11), (11, 9)):
        for x in range(4, x1):
            c.px(x, y, ink if x % 3 else lerp(ink, paper[1], 0.45))
    for x, y in ((10, 11), (11, 11), (10, 12), (11, 12)):
        c.px(x, y, RED[1])
    c.px(10, 11, RED[2])
    for x in (4, 11):
        c.px(x, 2, IRON[2])
    return c


def board_top():
    c = Canvas(16, 16, CLEAR)
    rng = np.random.default_rng(7343)
    for y in range(16):
        for x in range(16):
            noisy(c, rng, x, y, (WOOD[0], WOOD[1], WOOD[2]), -0.15 if y % 4 == 0 else 0.0)
    return c


def board_geometry():
    """Two posts, and the board between them; a shelf under it with a quill and a pot of ink."""
    def full(origin, size, mat_, top="top"):
        faces = {}
        for side in ("north", "south", "east", "west", "up", "down"):
            w, h = (size[0], size[1]) if side in ("north", "south") else (size[2], size[1]) if side in ("east", "west") else (size[0], size[2])
            faces[side] = {"uv": [0, 0], "uv_size": [w, h], "material_instance": mat_ if side not in ("up", "down") else top}
        return {"origin": origin, "size": size, "uv": faces}
    panel = full([-7, 4, -1], [14, 12, 2], "side")
    panel["uv"]["north"] = {"uv": [1, 2], "uv_size": [14, 12], "material_instance": "front"}
    return {"description": {"identifier": "geometry.zt.recruiting_board", "texture_width": 16, "texture_height": 16, "visible_bounds_width": 2, "visible_bounds_height": 2, "visible_bounds_offset": [0, 0.5, 0]},
            "bones": [{"name": "board", "pivot": [0, 0, 0], "cubes": [full([-8, 0, -1.5], [2, 16, 3], "side"), full([6, 0, -1.5], [2, 16, 3], "side"), panel,
                                                                      full([-6, 3, -4], [12, 1, 5], "side"), full([3, 4, -3.5], [2, 2, 2], "ink", "ink")]}]}


# =============================================================================
# The guards' bolts
# =============================================================================
def bolt_geometry():
    """A short, thick shaft with an iron head and two vanes."""
    g = Geo("geometry.zt.bolt", 32, None, 1, 1, (0, 0.1, 0))
    g.part("shaft", 1, 1, 8)
    g.part("head", 2, 2, 2)
    g.part("tip", 1, 1, 1)
    g.part("vane", 0, 3, 3)
    g.part("vane_flat", 3, 0, 3)
    g.bone("root", pivot=(0, 2, 0))
    g.bone("arrow", "root", pivot=(0, 2, 0), cubes=[
        g.cube("shaft", (-0.5, 1.5, -4)), g.cube("head", (-1, 1, -6)), g.cube("tip", (-0.5, 1.5, -7)), g.cube("vane", (0, 0.5, 2)), g.cube("vane_flat", (-1.5, 2, 2)),
    ])
    return g


def bolt_texture(g):
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 4417)
    for part, tones in (("shaft", ((88, 64, 38), (118, 88, 54), (146, 112, 70))), ("head", ((118, 122, 130), (166, 170, 178), (214, 218, 224))), ("tip", ((150, 154, 162), (196, 200, 206), (232, 234, 238)))):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w >= 1 and h >= 1:
                p.material(x, y, w, h, *tones, contrast=0.7)
    for part in ("vane", "vane_flat"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w >= 1 and h >= 1:
                c.rect(x, y, w, h, (206, 204, 198))
                for k in range(0, int(w), 2):
                    c.rect(x + k, y, 1, h, (166, 60, 52) if k < 2 else (232, 230, 224))
    return c


def ink():
    c = Canvas(16, 16, (38, 34, 48, 255))
    for x in range(16):
        for y in range(16):
            if (x * 5 + y * 3) % 7 == 0:
                c.px(x, y, (64, 58, 80))
    return c


# =============================================================================
# Icons
# =============================================================================
def settings_icon():
    """A villager's face, and a cog of emerald turning over its shoulder."""
    c = Canvas(16, 16, CLEAR)
    skin, dark, lips = ((189, 139, 114), (172, 120, 96), (205, 158, 132)), (64, 44, 34), (128, 74, 64)
    for y in range(1, 13):
        for x in range(1, 10):
            c.px(x, y, skin[0] if (x * 3 + y) % 5 else skin[1] if y > 7 else skin[2])
    for x in range(2, 9):
        c.px(x, 5, dark)
    for x, col in ((2, (250, 250, 250)), (3, (24, 150, 24)), (7, (24, 150, 24)), (8, (250, 250, 250))):
        c.px(x, 6, col)
    for y in range(6, 11):
        for x in (5,):
            c.px(x, y, (154, 104, 82))
            c.px(x + 0, y, (166, 114, 90) if y < 9 else (142, 92, 72))
    for x in (3, 4, 6, 7):
        c.px(x, 11, lips)
    for x in range(1, 10):
        c.px(x, 13, (94, 64, 44))
        c.px(x, 14, (74, 48, 34))
    G = ((10, 104, 48), (24, 176, 84), (118, 240, 158))

    def cog(x, y):
        dx, dy = x - 11.2, y - 10.8
        r = np.hypot(dx, dy)
        a = np.degrees(np.arctan2(dy, dx))
        return 1.3 < r < 3.3 or (r < 4.7 and abs((a + 22.5) % 45 - 22.5) * r * 0.0175 < 0.8 and r >= 1.3)
    mask = supersample(cog)
    for y, x in zip(*np.nonzero(mask)):
        c.px(x, y, G[2] if x + y < 20 and (x + y) % 3 else G[1] if x + y < 24 else G[0])
    outlined(c, mask, (6, 46, 24))
    return c


def main():
    geos = [guard_gear(), builder_gear(), miner_gear()]
    with open(out("models", "entity", "zt_villager.geo.json"), "w") as f:
        data = geometry_file(*geos)
        data["minecraft:geometry"].insert(0, body_geometry())
        json.dump(data, f, indent="\t")
        f.write("\n")
    for name, g, tex in zip(("guard", "builder", "miner"), geos, (guard_texture, builder_texture, miner_texture)):
        tex(g).save(out("textures", "entity", "zt_villager", name + ".png"))
    dump(RP, "animations/zt_villager.animation.json", animations())
    dump(RP, "animation_controllers/zt_villager.animation_controllers.json", controllers())
    dump(RP, "models/blocks/zt_recruiting_board.geo.json", {"format_version": "1.12.0", "minecraft:geometry": [board_geometry()]})
    for name, tex in (("side", board_side), ("front", board_front), ("top", board_top), ("ink", ink)):
        tex().save(out("textures", "blocks", "zt_recruiting_board_%s.png" % name))
    bolt = bolt_geometry()
    with open(out("models", "entity", "zt_bolt.geo.json"), "w") as f:
        json.dump(geometry_file(bolt), f, indent="\t")
        f.write("\n")
    bolt_texture(bolt).save(out("textures", "entity", "zt_villager", "bolt.png"))
    settings_icon().save(out("textures", "items", "zt_villager_settings.png"))
    print("villager art written")


if __name__ == "__main__":
    main()
