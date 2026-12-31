"""Draws and models Soul Magmatizm (gen_soul_magmatizm_anims.py moves him, gen_soul_magmatizm_data.py writes
his data, soul_magmatizm.js runs him), and what goes with him. He's Magmatizm (gen_magmatizm_art.py) with
soul fire in him: the same broken pot, fired darker, his cracks and his eye burning blue, and

  a crown             five splinters that float over his rim, the longest in the middle (he throws them up
                      into the dark to have them rain down)
  flames              blue ones, along his rim
  wailing faces       cut into the clay on either side of his eye, as soul sand has them

  zt:soul_magma_shard, zt:soul_mini_shard, zt:soul_laser_bullet, zt:soul_light_beam   Magmatizm's, in his colours
  zt:soul_geyser      a column of soul lava, out of the ground
  the Soul Lava Totem and the Soul of Soul Fire (their icons), and his boss bar

    python3 tools/gen_soul_magmatizm_art.py       --look: draws him into $LOOK
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from gen_hotel_art import BAR_H, BAR_W, HX0, HY0, K, bar_back  # noqa: E402
from gen_magmatizm_art import (CLEAR, CY, INK, SOOT, Model, S, beam, black, boss as plain_boss, bullet, crust, cut, flying, halo, lay, mini, noise, sherd, tones,  # noqa: E402
                               white)
from gen_tower_art import out  # noqa: E402
from geobuild import geometry_file  # noqa: E402
from texlib import Canvas, to_image  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
SIZE = 1.2                              # how much bigger he is than the other (soul_magmatizm.js knows as well)

# soul fire, from where it's nearly out to its white heart (as DIM, EMBER, HOT and WHITE_HOT are of magma); and his clay
HEAT = ((8, 52, 90), (14, 124, 176), (54, 208, 236), (212, 255, 255))
CLAY = ((9, 9, 14), (31, 28, 38), (60, 54, 66), (106, 98, 112), (168, 162, 178))


# =============================================================================
# His colours
# =============================================================================
def cool(how, col):
    """What a painter of Magmatizm's makes, in the colours of soul fire: where it glows by how hot it is there, where it doesn't by how light the clay is."""
    if getattr(how, "blue", False) or how is black:
        return col
    col = np.asarray(col, float).copy()
    if how in (white, halo):
        return col[..., [2, 1, 0, 3]]                       # (light: what was warm of it is cold)
    glows = col[..., 3] < 128
    t = np.interp(col[..., 1], (30, 44, 98, 172, 238), (0, 0, 1 / 3, 2 / 3, 1))
    clay = tones(np.interp(col[..., 0], (9, 40, 82, 130, 202), (0, 0.25, 0.5, 0.75, 1)), CLAY)
    col[..., :3] = np.where(glows[..., None], tones(t, HEAT)[..., :3], clay[..., :3])
    return col


def cold(how, col):
    """The same for what's nothing but light."""
    return np.asarray(col, float)[..., [2, 1, 0, 3]]


def blue(how):
    """A painter that has its colours already."""
    how.blue = True
    return how


# =============================================================================
# What the other hasn't
# =============================================================================
# faces: where the middle of each is, how big, and which way it leans
FACES = ((-18.2, 33.0, 1.0, 0.16), (18.6, 32.0, 1.05, -0.14), (-15.6, 14.6, 0.85, -0.2), (17.2, 15.4, 0.9, 0.18))


def wail(x, y):
    """Faces, their mouths open: 2 in an eye or a mouth, 1 at its edge, 0 elsewhere."""
    d = np.full(x.shape, 9.0)
    for fx, fy, big, lean in FACES:
        u = ((x - fx) * math.cos(lean) + (y - fy) * math.sin(lean)) / big
        v = ((y - fy) * math.cos(lean) - (x - fx) * math.sin(lean)) / big
        for ex, ey, rx, ry in ((-1.6, 1.5, 0.95, 1.05), (1.6, 1.5, 0.95, 1.05), (0, -1.9, 1.25, 1.9)):
            d = np.minimum(d, np.hypot((u - ex) / rx, (v - ey) / ry))
    return np.where(d < 1.0, 2, np.where(d < 1.6, 1, 0))


def faced(side, x, y, z):
    """The big sherd, with faces on the front of it."""
    col = sherd(side, x, y, z)
    if side == "front":
        # (the pot's own carving gives way to them)
        near = np.minimum.reduce([np.hypot((x - fx) / (4.6 * big), (y - fy) / (5.4 * big)) for fx, fy, big, _ in FACES])
        plain = crust(x, y, z, 160, heat=-0.3, cell=10.5, cracked=False, dark=np.full(x.shape, 0.72))
        lay_at = near < 1
        col[lay_at] = plain[lay_at]
        cut(col, wail(x, y), x, y, z, 48)
    return col


# his crown: where each splinter stands, how long it is, and how far it leans (degrees)
CROWN = ((-19.5, 49.5, 11, -15), (-10.5, 51.5, 15, -8), (1.5, 50.5, 21, 1), (13, 52, 15, 8), (21.5, 49.5, 11, 16))


def spike(mid, foot, long):
    """A splinter of the pot: clay, and a vein of soul fire up the middle of it."""
    @blue
    def how(side, x, y, z):
        col = cool(None, crust(x + 7, y, z, 205, heat=0.0, cell=5, dark=1.12 - np.clip((y - foot) / long, 0, 1) * 0.3))
        far = np.abs(x - mid) if side in ("front", "back") else np.abs(z)
        up = np.clip((y - foot) / long, 0, 1)
        hot = 0.35 + 0.65 * np.sin(up * math.pi) + 0.4 * (noise(x, y, z, 2.4, 207) - 0.5)
        lay(col, far < 0.35 + 0.75 * hot, (10, 74, 116, 60))
        lay(col, far < 0.15 + 0.5 * hot, (40, 190, 226, 8))
        lay(col, (far < 0.5 * hot) & (hot > 0.75), (206, 255, 255, 3))
        return col
    return how


def crown(m):
    for i, (x, y, long, lean) in enumerate(CROWN):
        how = spike(x, y, long)
        cubes, at = [], y
        for w, d, share in ((2, 1, 0.12), (4, 2, 0.2), (5, 3, 0.26), (3, 2, 0.22), (1, 1, 0.2)):
            h = max(1, round(long * share))
            cubes.append(m.box((x - w / 2, at, -d / 2), (w, h, d), how))
            at += h
        m.g.bone("crown%d" % i, "body", (x, y, 0), rotation=(0, 0, lean), cubes=cubes)


# the flames along his rim: where each stands, and how high it burns
FLAMES = ((-16, 46, 10), (-11.5, 46.5, 13), (-6.5, 46, 11), (-1, 45, 9), (5, 42, 10), (10, 45.5, 12), (15.5, 46, 14), (20.5, 44.5, 10), (-22, 38, 8), (23.5, 36.5, 9))


def flame(foot, high):
    @blue
    def how(side, x, y, z):
        t = np.clip((y - foot) / high, 0, 1) + 0.5 * (noise(x, y, z, 2.0, 211) - 0.5)
        return tones(1 - t, ((10, 70, 128, 40), (16, 130, 190, 14), (60, 214, 240, 6), (222, 255, 255, 3)))
    return how


def flames(m):
    for i, (x, y, high) in enumerate(FLAMES):
        how = flame(y, high)
        cubes, at, aside = [], y, 0.0
        for n, (w, d, share) in enumerate(((4, 3, 0.36), (3, 2, 0.28), (2, 2, 0.2), (1, 1, 0.16))):
            h = max(1, round(high * share))
            cubes.append(m.box((x - w / 2 + aside, at, -d / 2 + 0.5), (w, h, d), how))
            at += h
            aside += (0.5, -1.0, 0.5, 0)[n] * (1 if i % 2 else -1)
        m.g.bone("flame%d" % i, "body", (x, y, 0.5), cubes=cubes)


def boss():
    m = plain_boss()
    m.g.ident = "geometry.zt.soul_magmatizm"
    m.g.bounds = (18, 17, [0, 3.6, 0])
    m.paint = [(part, origin, faced if how is sherd else how) for part, origin, how in m.paint]
    crown(m)
    flames(m)
    return m


# a column of soul lava: how high, and how wide (units: a sixteenth of a block)
GEYSER = {"high": 92, "wide": 22}


def geyser():
    """What shoots up out of the ground: a white core, a torn blue skin turning round it, its shine, and what's flung aside at its foot."""
    m = Model("geometry.zt.soul_geyser", 5, 9, (0, 3.5, 0))
    g = m.g
    high, wide = GEYSER["high"], GEYSER["wide"]

    def streaks(x, y, z, seed):
        """(it all goes upward: long and thin)"""
        a = np.arctan2(z, x) * wide / 2
        return 0.65 * noise(a, y * 0.16, a * 0 + seed, 2.6, seed) + 0.35 * noise(a, y * 0.3, a * 0, 1.3, seed + 1)

    @blue
    def core(side, x, y, z):
        return tones(streaks(x, y, z, 221) * 1.3 - 0.1, ((44, 200, 232, 6), (150, 246, 250, 4), (238, 255, 255, 2)))

    @blue
    def skin(side, x, y, z):
        t = streaks(x, y, z, 225)
        col = tones(t * 1.5 - 0.25, ((8, 66, 104, 60), (14, 124, 172, 20), (40, 190, 224, 8)))
        # (torn: the more so the higher)
        torn = t < 0.36 + 0.22 * np.clip(y / high, 0, 1)
        col[torn] = CLEAR
        if side in ("top", "bottom"):
            col[:] = CLEAR
        return col

    @blue
    def shine(side, x, y, z):
        if side in ("top", "bottom"):
            return np.zeros((*x.shape, 4))
        k = np.clip(1 - y / (high * 1.05), 0.12, 1)[..., None]
        return np.concatenate([np.array((22, 92, 124), float) * k * (0.7 + 0.6 * noise(x, y, z, 5, 229)[..., None]), np.full((*x.shape, 1), 255.0)], -1)
    g.bone("all", pivot=(0, 0, 0))
    a, b = wide - 10, wide
    g.bone("core", "all", (0, 0, 0), cubes=[m.box((-a / 2, 0, -a / 2), (a, high, a), core), m.box((-a / 2 + 2, high, -a / 2 + 2), (a - 4, 6, a - 4), core)])
    g.bone("skin", "all", (0, 0, 0), cubes=[m.box((-b / 2, 0, -b / 2), (b, high - 14, b), skin)])
    g.bone("halo", "all", (0, 0, 0), cubes=[m.box((-b / 2 - 3, 0, -b / 2 - 3), (b + 6, high - 6, b + 6), shine)])
    for i in range(8):
        # (the splash at its foot)
        how = flame(0, 14)
        g.bone("splash%d" % i, "all", (0, 0, 0), rotation=(0, 45 * i, 0), cubes=[
            m.box((-3, 0, -b / 2 - 4), (6, 6, 3), how, rotation=(28, 0, 0), pivot=(0, 0, -b / 2 - 2)), m.box((-1.5, 5.5, -b / 2 - 4), (3, 6, 2), how, rotation=(28, 0, 0), pivot=(0, 0, -b / 2 - 2))])
    return m


ICE = (((198, 244, 255, 3), (246, 255, 255, 2)), ((44, 178, 255, 5), (96, 224, 255, 4)), ((8, 74, 122, 255), (20, 122, 178, 255)))


# =============================================================================
# What's shown in the hand and on the screen
# =============================================================================
BLUES = {"r": (10, 52, 92), "R": (16, 108, 160), "o": (38, 184, 222), "O": (96, 230, 246), "y": (178, 250, 255), "Y": (240, 255, 255), "p": (8, 40, 74), "b": (8, 6, 14)}
# Magmatizm's totem dipped in soul lava: it's run down it, and burns on its shoulders
TOTEM = (
    ".o..........o...",
    ".Oo.k....k.oO...",
    ".oRkKk..kKkRo...",
    "...kgKkkKgk.....",
    "...kKgggggKk....",
    "...kyOkgkOyk....",
    "...kKooKooKk....",
    ".r..kRYyYRk..r..",
    ".kRkkkRYRkkkRk..",
    ".kOnkKkOkKknOk..",
    "..kRkoYyYokRk...",
    "...rkNyYyNkr....",
    "....knOyOnk.....",
    "....kKoOoKk.....",
    ".....kRoRk......",
    "......kRk.......",
)
# the Soul of Fire's flame, crowned, and its eye wide open
SOUL = (
    "...r...r...r....",
    "...R...o...R....",
    "..rRr.roO.rRr...",
    "..RoR.RoOroOR...",
    "..RoOrRoyOoOR...",
    ".rRoOooOyOoOoRr.",
    ".RoOOOyyyyOOOoR.",
    ".RoOyyYbbYyyOoR.",
    "rRoOyYYbbYYyOoRr",
    "rRoOyYYbbYYyOoRr",
    ".RoOyYYbbYYyOoR.",
    ".RoOOyYbbYyOOoR.",
    ".rRoOOyyyyOOoRr.",
    "..rRooOOOOooRr..",
    "...rRRooooRRr...",
    ".....rRRRRr.....",
)


def sprite(rows):
    c = Canvas(16, 16, CLEAR)
    for y, row in enumerate(rows):
        for x, k in enumerate(row):
            rgb = BLUES.get(k) or INK[k]
            if rgb:
                c.px(x, y, rgb)
    return c


def recolour(name, how):
    """A picture of Magmatizm's, in his colours."""
    a = np.asarray(Image.open(os.path.join(RP, "textures", "ui", "zt", "magmatizm_bar_%s.png" % name)).convert("RGBA"), float).copy()
    seen = a[..., 3] > 0
    a[seen] = how(a[seen])
    return a


def bar():
    """His boss bar: Magmatizm's, with soul fire in it, and flames along the top of its frame."""
    bar_back("soul_magmatizm", (6, 20, 30))
    hot = lambda a: np.concatenate([tones(np.interp(a[:, 1], (26, 82, 156, 228), (0.05, 0.4, 0.72, 1)), HEAT)[:, :3], a[:, 3:]], 1)  # noqa: E731
    to_image(recolour("fill", hot)).save(out("textures", "ui", "zt", "soul_magmatizm_bar_fill.png"))

    def framed(a):
        # (what's bright and red in it is fire, or his eye)
        fire = (a[:, 0] > 150) & (a[:, 0] - a[:, 2] > 90)
        clay = tones(np.interp(a[:, 0], (9, 40, 82, 130, 202), (0, 0.25, 0.5, 0.75, 1)), CLAY)
        heat = tones(np.interp(a[:, 1], (40, 98, 172, 230), (0.1, 0.4, 0.7, 1)), HEAT)
        return np.concatenate([np.where(fire[:, None], heat[:, :3], clay[:, :3]), a[:, 3:]], 1)
    fr = recolour("frame", framed)
    h, w = fr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    ux, uy = (xx + 0.5) / K, (yy + 0.5) / K
    # flames behind it, either side of his eye
    mid = HX0 + BAR_W / 2
    foot = HY0 - 2.5
    lick = 2.2 + 1.7 * np.abs(np.sin(ux * 0.83 + 0.6)) + 1.2 * np.sin(ux * 2.1) + 0.7 * np.sin(ux * 5.3)
    lick *= np.clip((np.abs(ux - mid) - 9) / 10, 0, 1) * np.clip((BAR_W / 2 - np.abs(ux - mid)) / 14, 0, 1)
    burns = (uy < foot) & (uy > foot - lick) & (fr[..., 3] == 0)
    t = np.clip((foot - uy) / np.maximum(lick, 0.1), 0, 1)
    fr[burns] = tones(1 - t, ((10, 70, 128, 255), (24, 156, 206, 255), (120, 238, 250, 255)))[burns]
    to_image(fr).save(out("textures", "ui", "zt", "soul_magmatizm_bar_frame.png"))


# =============================================================================
def models():
    """name -> (its model, what becomes of its colours, whether its shape is his alone)"""
    return {"soul_magmatizm": (boss(), cool, True), "soul_magma_shard": (flying(), cool, False), "soul_mini_shard": (mini(), cool, False),
            "soul_laser_bullet": (bullet(ICE), None, False), "soul_light_beam": (beam(), cold, False), "soul_geyser": (geyser(), None, True)}


LIGHT = {"light", "spark", "spark_halo", "dot", "dot_halo", *("%s%d" % (n, i) for n in ("line", "line_halo", "spoke", "spoke_halo") for i in range(5))}
LOOKS = (("front", "soul_magmatizm", "soul_magmatizm", 0, 0), ("side", "soul_magmatizm", "soul_magmatizm", -40, 10), ("back", "soul_magmatizm", "soul_magmatizm", 150, 10),
         ("mini", "mini_shard", "soul_mini_shard", -28, 8), ("shard", "magma_shard", "soul_magma_shard", -60, 20), ("geyser", "soul_geyser", "soul_geyser", -30, 14))


def draw(job):
    from preview import render
    name, model, skin, yaw, pitch = job
    hidden = LIGHT if model == "soul_magmatizm" else {"kind1"} if model == "magma_shard" else {"halo"} if model == "soul_geyser" else set()
    render(os.path.join(RP, "models/entity/%s.geo.json" % model), os.path.join(RP, "textures/entity/zt_%s.png" % skin),
           os.path.join(os.environ.get("LOOK", "/tmp"), "soulmagma_%s.png" % name), {}, yaw=yaw, pitch=pitch, size=620, hidden=hidden)


def main():
    for name, (m, tint, own) in models().items():
        m.draw(tint).save(out("textures", "entity", "zt_%s.png" % name))
        if own:
            with open(out("models", "entity", "%s.geo.json" % name), "w") as f:
                json.dump(geometry_file(m.g), f, indent="\t")
                f.write("\n")
        print("%s: %d boxes, %d x %d" % (name, m.n, m.g.tw * S, m.g.th * S))
    sprite(TOTEM).save(out("textures", "items", "zt_soul_lava_totem.png"))
    sprite(SOUL).save(out("textures", "items", "zt_soul_of_soul_fire.png"))
    bar()
    if "--look" in sys.argv:
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(3) as pool:
            list(pool.map(draw, LOOKS))


if __name__ == "__main__":
    main()
