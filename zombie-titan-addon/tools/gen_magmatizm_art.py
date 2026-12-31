"""Draws and models Magmatizm (gen_magmatizm_anims.py moves him, gen_magmatizm_data.py writes his
data, magmatizm.js runs him) and what goes with him:

  zt:magmatizm        a giant piece of a broken pot, made of magma: two crusts of fired clay with fire
                      between them, broken again into four, the pot's carving running on over the cracks;
                      in the middle one great orange eye with a snake's black pupil; and five smaller
                      shards about him, that he fights with. Also here, shown only as he needs them: the
                      light that bounces from shard to shard, the lines it leaves, and the point they meet in
  zt:magma_shard      one of the five, on its way through the air
  zt:mini_shard       the small ones he calls up: a sherd that hops on its point, an eye of its own
  zt:laser_bullet     what his eye shoots
  zt:light_beam       the beam (sixteen blocks of it, drawn out to its length)
  the Lava Totem and the Soul of Fire (their icons), and his boss bar

He's painted by where each pixel of him is, not box by box, so that his cracks and his carving run
on from one box to the next and round his edges. He's modelled at half the size he's drawn (SCALE).

    python3 tools/gen_magmatizm_art.py            --look: draws him into $LOOK
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from gen_hotel_art import BAR_H, BAR_W, FRAME_H, FRAME_W, HX0, HY0, K, bar_back  # noqa: E402
from gen_tower_art import out  # noqa: E402
from geobuild import Geo, geometry_file  # noqa: E402
from texlib import Canvas, fbm, to_image  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)
S = 2                                   # texture pixels to a unit
SCALE = 2.0                             # how much bigger than his model he's drawn
CY = 25.5                               # how high the middle of his eye is (units)
RING = 40                               # how far from it the shards go round
TIP = 11                                # how far from its middle a shard's point is

# magma, from its white heart to where it's nearly out (low alpha: it glows)
WHITE_HOT, HOT, EMBER, DIM = (255, 238, 158, 4), (255, 172, 48, 6), (240, 98, 18, 16), (160, 44, 14, 70)
CLAY = ((40, 17, 14), (82, 34, 22), (130, 62, 36))
INSIDE = ((26, 12, 12), (54, 23, 17), (92, 42, 26))
SOOT = (20, 9, 9, 255)

# the sherd, as someone in front of him sees it: a cell is three units. M: the most of him; C: the corner
# broken off his rim; L: a chip off his side; T: his point
SHERD = (
    "..MMMMMM...CCCC.",
    "..MMMMMMM.CCCCCC",
    ".MMMMMMMMMCCCCCC",
    ".MMMMMMMMMMCCCCC",
    "LMMMMMMMMMMMCCCC",
    "LLMMMMMMMMMMMMCC",
    "LLLMMMMMMMMMMMM.",
    ".LLMMMMMMMMMMMMM",
    ".LLMMMMMMMMMMMMM",
    "..LMMMMMMMMMMMMM",
    "..MMMMMMMMMMMMM.",
    "...MMMMMMMMMMMM.",
    "...MMMMMMMMMM...",
    ".....TTTTTTT....",
    ".....TTTTT......",
    ".......TT.......",
)
CELL = 3
BENDS = ((0, 4, 15), (5, 10, 0), (11, 15, -15))     # its columns in three, each turned back a little: the round of the pot
PIECES = {"M": "main", "C": "corner", "L": "chip", "T": "point"}
# the smaller shards, points up: a cell is two units
SHARDS = (
    ("...#...", "...#...", "..##...", "..###..", "..###..", ".####..", ".#####.", ".#####.", "######.", "######.", ".###..."),
    ("....#..", "...##..", "...##..", "..###..", "..####.", ".#####.", ".#####.", "#######", ".######", ".####..", "...##.."),
)
KIND = (0, 1, 0, 1, 0)                  # which of the two each of the five is


# =============================================================================
# Fields to paint by
# =============================================================================
_grids = {}


def grid(seed, *tail):
    key = (seed, *tail)
    if key not in _grids:
        _grids[key] = np.random.default_rng(seed).random((32, 32, 32, *tail))
    return _grids[key]


def noise(x, y, z, cell, seed):
    """Smooth noise, 0 to 1, at places in space."""
    g = grid(seed)
    q = [np.asarray(v, float) / cell + 500 for v in (x, y, z)]
    i = [np.floor(v).astype(int) for v in q]
    f = [v - k for v, k in zip(q, i)]
    f = [t * t * (3 - 2 * t) for t in f]
    total = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[0] if a else 1 - f[0]) * (f[1] if b else 1 - f[1]) * (f[2] if c else 1 - f[2])
                total = total + w * g[(i[0] + a) & 31, (i[1] + b) & 31, (i[2] + c) & 31]
    return total


def plates(x, y, z, cell, seed):
    """How a crust breaks as it cools: how far each place is from the nearest crack, and a number for the plate it's on."""
    g, tone = grid(seed, 3), grid(seed + 1)
    q = [np.asarray(v, float) / cell + 500 for v in (x, y, z)]
    i = [np.floor(v).astype(int) for v in q]
    f1 = np.full(q[0].shape, 9.0)
    f2, which = f1.copy(), np.zeros(q[0].shape)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                k = [i[0] + a, i[1] + b, i[2] + c]
                j = g[k[0] & 31, k[1] & 31, k[2] & 31]
                d = np.sqrt(sum((k[n] + j[..., n] - q[n]) ** 2 for n in range(3)))
                nearer = d < f1
                f2 = np.where(nearer, f1, np.minimum(f2, d))
                which = np.where(nearer, tone[k[0] & 31, k[1] & 31, k[2] & 31], which)
                f1 = np.minimum(f1, d)
    return f2 - f1, which


def tones(t, stops):
    """Colours along a scale of them, 0 to 1."""
    c = np.array([(*s, 255) if len(s) == 3 else s for s in stops], float)
    k = np.clip(t, 0, 1) * (len(c) - 1)
    i = np.clip(np.floor(k).astype(int), 0, len(c) - 2)
    return c[i] + (c[i + 1] - c[i]) * (k - i)[..., None]


def lay(col, where, c):
    col[where] = c


def crust(x, y, z, seed, clay=CLAY, heat=0.0, cell=8.5, dark=None, cracked=True):
    """Fired clay, with the magma under it showing where it's cracked."""
    rng = np.random.default_rng(seed + x.size)
    n = 0.6 * noise(x, y, z, 9, seed) + 0.4 * noise(x, y, z, 3.6, seed + 1) + (rng.random(x.shape) - 0.5) * 0.17
    gap, plate = plates(x, y, z, cell, seed + 2)
    col = tones((n - 0.5) * 1.7 + 0.5, clay)
    col[..., :3] *= (0.86 + 0.28 * plate)[..., None]
    if dark is not None:
        col[..., :3] *= dark[..., None]
    if not cracked:
        return col
    # (some cracks gape, some are shut)
    wide = 0.02 + 0.2 * np.clip(noise(x, y, z, 13, seed + 3) - 0.3 + heat, 0, 1)
    lay(col, gap < wide + 0.07, SOOT)
    lay(col, gap < wide, DIM)
    lay(col, gap < wide * 0.72, EMBER)
    lay(col, gap < wide * 0.36, HOT)
    return col


def magma(x, y, z, seed, heat=0.0):
    t = noise(x, y, z, 5, seed) * 0.7 + noise(x, y, z, 2.2, seed + 1) * 0.3 + heat
    return tones((t - 0.22) * 1.7, (DIM, EMBER, HOT, WHITE_HOT))


def where(g, part, origin):
    """Every pixel of a box and where it is: (side, the texture's rows and columns, x, y, z)."""
    (ox, oy, oz), (_, (w, h, d)) = origin, g.parts[part]
    for side, rect in g.faces(part, S).items():
        rx, ry, rw, rh = (int(round(v)) for v in rect)
        if rw <= 0 or rh <= 0:
            continue
        j, i = np.mgrid[0:rh, 0:rw]
        a, b = (i + 0.5) / S, (j + 0.5) / S
        full = np.ones(a.shape)
        x, y, z = {"front": (ox + a, oy + h - b, oz * full), "back": (ox + w - a, oy + h - b, (oz + d) * full),
                   "right": (ox * full, oy + h - b, oz + d - a), "left": ((ox + w) * full, oy + h - b, oz + a),
                   "top": (ox + a, (oy + h) * full, oz + d - b), "bottom": (ox + a, oy * full, oz + d - b)}[side]
        yield side, (slice(ry, ry + rh), slice(rx, rx + rw)), x, y, z


# =============================================================================
# The pot's carving
# =============================================================================
def carving(x, y):
    """What's cut into the front of the pot: 2 in a cut, 1 at its lip, 0 elsewhere."""
    r = np.hypot(x / 1.12, y - CY)
    a = np.degrees(np.arctan2(y - CY, x / 1.12)) % 30
    tri = np.abs((x + 300) % 7 - 3.5) * (4.2 / 3.5) + 40.9
    d = np.minimum.reduce([
        np.abs(y - 46.6), np.abs(y - 39.2), np.where((y > 39.2) & (y < 46.6), np.abs(y - tri) * 0.72, 9),        # the band under its rim
        np.where(y < 37.6, np.abs(r - 14.4), 9),                                                                  # a ring round the eye,
        np.where((r > 15.6) & (r < 18.8) & (y < 37.6) & (y > 11), np.abs(a - 15) * r * 0.0175, 9),                # and its rays
        np.where(y < 10.5, np.abs(y - 8.4 - 1.1 * np.sin(x * 0.9)) * 0.8, 9),                                     # waves, where it narrows
        np.where(y < 6, np.abs(y - 4.6 - 1.1 * np.sin(x * 0.9)) * 0.8, 9)])
    return np.where(d < 0.5, 2, np.where(d < 1.0, 1, 0))


def shard_carving(x, y, kind):
    """What each shard has of the pot's carving: a stretch of the band, askew, as the break took it."""
    lean = math.radians(-24 if kind else 17)
    u, v = x * math.cos(lean) + y * math.sin(lean), y * math.cos(lean) - x * math.sin(lean)
    tri = np.abs((u + 300) % 5 - 2.5) * 1.3 - 6.2
    d = np.minimum.reduce([np.abs(v + 1.4), np.abs(v + 7.4), np.where((v > -7.4) & (v < -1.4), np.abs(v - tri) * 0.66, 9),
                           np.where(np.abs(u) < 1.3, np.abs(v - 1.6) + 0.1, 9)])
    return np.where(d < 0.42, 2, np.where(d < 0.9, 1, 0))


def cut(col, how, x, y, z, seed):
    """Cuts it into the clay: the fire shows at the bottom of it."""
    lay(col, how == 1, SOOT)
    deep = noise(x, y, z, 6, seed)
    lay(col, how == 2, EMBER)
    lay(col, (how == 2) & (deep > 0.46), HOT)
    lay(col, (how == 2) & (deep > 0.7), WHITE_HOT)


# =============================================================================
# The model
# =============================================================================
def boxes(rows, cell, letters="#", cut_at=()):
    """A drawing made of cells as few boxes: {letter: [(column, row of its foot, columns, rows)]}, none across a cut."""
    made, done = {c: [] for c in letters}, set()
    for c in letters:
        for r, row in enumerate(rows):
            k = 0
            while k < len(row):
                if row[k] != c or (r, k) in done:
                    k += 1
                    continue
                e = k
                while e + 1 < len(row) and row[e + 1] == c and (r, e + 1) not in done and not any(e < b <= e + 1 for b in cut_at):
                    e += 1
                h = 1
                while r + h < len(rows) and h < 6 and all(rows[r + h][m] == c for m in range(k, e + 1)):
                    h += 1
                done |= {(r + a, m) for a in range(h) for m in range(k, e + 1)}
                made[c].append((k, r + h, e - k + 1, h))
                k = e + 1
    return made


class Model:
    """A model, and how each box of it is to be painted."""

    def __init__(self, ident, *bounds):
        self.g = Geo(ident, 128, None, *bounds)
        self.paint = []                                     # (part, origin, how)
        self.n = 0

    def box(self, origin, size, how, **k):
        """A box of its own on the texture."""
        self.n += 1
        name = "b%d" % self.n
        self.g.part(name, *size)
        self.paint.append((name, origin, how))
        return self.g.cube(name, origin, **k)

    def draw(self, tint=None):
        """Paints it (tint: what's to become of what each painter makes: gen_soul_magmatizm_art.py)."""
        c = Canvas(self.g.tw * S, self.g.th * S, CLEAR)
        for part, origin, how in self.paint:
            for side, spot, x, y, z in where(self.g, part, origin):
                c.a[spot] = tint(how, how(side, x, y, z)) if tint else how(side, x, y, z)
        return c


def sherd(side, x, y, z):
    """The two crusts of the big one."""
    if side == "back":
        # the inside of the pot: the marks of the wheel, and the fire showing through
        turned = np.where(np.floor(y / 1.5 + 0.6 * noise(x, y, z, 12, 41)) % 2 == 0, 0.82, 1.06)
        col = crust(x, y, z, 160, INSIDE, 0.12, 9.5, turned)
        r = np.hypot(x, y - CY) + 3 * noise(x, y, z, 5, 43)
        hot = r < 9.5
        col[hot] = magma(x, y, z, 44, 0.12)[hot]
        lay(col, (r >= 9.5) & (r < 10.6), SOOT)
        return col
    if side == "front":
        # (worn darker toward its edges, and sooty round the eye)
        r = np.hypot(x / 1.12, y - CY)
        col = crust(x, y, z, 160, heat=-0.17, cell=10.5, dark=np.clip(1.16 - np.abs(x) * 0.012 - np.clip(14 - r, 0, 6) * 0.07, 0.6, 1.2))
        cut(col, carving(x, y), x, y, z, 47)
        return col
    # where it broke: hotter the nearer the fire between
    col = crust(x, y, z, 160, INSIDE)
    lay(col, np.abs(z) < 1.9, DIM)
    lay(col, np.abs(z) < 1.4, EMBER)
    return col


def between(side, x, y, z):
    """The fire between the crusts: brighter here, nearly out there."""
    return magma(x, y, z, 51, 0.62 * (noise(x, y, z, 9, 53) - 0.52))


def rim(side, x, y, z):
    """What the eye lies in: a ring of the pot's own clay, paler than the rest, notched all round."""
    col = crust(x, y, z, 170, ((96, 44, 28), (152, 80, 48), (202, 120, 76)), cracked=False)
    r = np.hypot(x / 1.12, y - CY)
    a = np.degrees(np.arctan2(y - CY, x / 1.12)) % 18
    if side == "front":
        # (rounded: lit from above, darker toward both its edges)
        col[..., :3] *= np.clip(1.12 - np.abs(r - 10.4) * 0.16 + (y - CY) * 0.016, 0.4, 1.25)[..., None]
        lay(col, (np.abs(a - 9) * r * 0.0175 < 0.45) & (r > 9.6) & (r < 11.4), (52, 22, 16, 255))
    else:
        col[..., :3] *= 0.5
        lay(col, (z > -3.6) & (r > 10), DIM)
    return col


def iris(side, x, y, z):
    """Orange, burning yellow in the middle, streaked out to a dark edge."""
    r = np.hypot(x / 9.2, (y - CY) / 7.9)
    a = np.arctan2(y - CY, x)
    streak = 0.10 * np.sin(a * 17 + 2 * np.sin(a * 5)) + 0.13 * (noise(x, y, 0 * x, 1.6, 61) - 0.5)
    t = np.clip(r + streak * np.clip(r * 1.6, 0, 1), 0, 1.05)
    col = tones(t, ((255, 226, 110, 4), (255, 190, 56, 5), (255, 146, 24, 6), (250, 112, 10, 8), (214, 70, 8, 14), (120, 28, 8, 90)))
    if side == "front":
        lay(col, np.hypot(x + 4.2, y - CY - 4.2) < 1.2, (255, 250, 226, 4))
    return col


def lid(side, x, y, z):
    col = crust(x, y, z, 180, ((46, 19, 15), (88, 38, 25), (134, 66, 40)), heat=-0.3, cell=7)
    # (creased as a lizard's, and lit from under)
    up = np.abs(y - CY)
    if side == "front":
        for k in (3.2, 5.8):
            lay(col, np.abs(up - k - 0.022 * x * x) < 0.36, (30, 12, 11, 255))
    edge = 0.02 * (100 - x * x) * 0.9
    lay(col, up < edge + 1.0, DIM)
    lay(col, up < edge + 0.5, EMBER)
    return col


def black(side, x, y, z):
    return np.broadcast_to(np.array((9, 3, 4, 255), float), (*x.shape, 4)).copy()


def white(side, x, y, z):
    t = noise(x, y, z, 2.5, 71)
    return tones(t, ((255, 244, 206, 3), (255, 255, 246, 2)))


def halo(side, x, y, z):
    """The shine round it. (It's drawn by adding it to what's behind: the darker, the less of it.)"""
    t = noise(x, y, z, 3, 73)
    return tones(t, ((92, 70, 38, 255), (140, 112, 66, 255)))


def small_shard(kind, seed):
    def how(side, x, y, z):
        if side in ("front", "back"):
            edge = 1.08 - np.abs(x) * 0.03
            col = crust(x + 40 * seed, y, z, 190 + kind, dark=edge, heat=0.05, cell=6)
            cut(col, shard_carving(x, y, kind), x, y, z, 81 + seed)
            return col
        col = crust(x + 40 * seed, y, z, 190 + kind, INSIDE, cell=6)
        lay(col, np.abs(z) < 1.4, EMBER)
        return col
    return how


def shard_cubes(m, kind, seed, at=(0, 0, 0)):
    """One of the five, its middle at a place, its point up. (It's painted as if that were nowhere in particular.)"""
    rows = SHARDS[kind]
    cubes = []
    how = small_shard(kind, seed)
    for c, foot, w, h in boxes(rows, 2)["#"]:
        x, y = (c - 3.5) * 2, (len(rows) - foot) * 2 - 11
        for (o, size, paint) in (((x, y, -2), (w * 2, h * 2, 4), how), ((x - 1, y - 1, -1), (w * 2 + 2, h * 2 + 2, 2), between)):
            q = m.box(o, size, paint)
            q["origin"] = [o[0] + at[0], o[1] + at[1], o[2] + at[2]]
            cubes.append(q)
    return cubes


def star(radius, turned):
    """Where the five points are as the light goes between them: (x, y) from the middle of his eye."""
    spots = []
    for i in range(5):
        a = math.radians(72 * i)
        inward = math.radians(72 * i + 180 + turned)
        spots.append((math.sin(a) * radius + math.sin(inward) * TIP, math.cos(a) * radius + math.cos(inward) * TIP))
    return spots


STAR = {"radius": 31, "turned": -18, "ahead": 25}            # the ring as it is then: drawn in, each shard pointing at the one after next, out before his eye


def boss():
    m = Model("geometry.zt.magmatizm", 18, 16, (0, 3.2, 0))
    g = m.g
    g.bone("root")
    g.bone("body", "root", (0, CY, 0))
    made = boxes(SHERD, CELL, "MCLT", (5, 11))
    pivots = {"M": (0, CY, 0), "C": (15, 41, 0), "L": (-21, 27, 0), "T": (0, 6, 0)}
    for letter, name in PIECES.items():
        g.bone(name, "body", pivots[letter])
        for n, (a, b, turn) in enumerate(BENDS):
            cubes = []
            for c, foot, w, h in made[letter]:
                if not (a <= c <= b):
                    continue
                x, y = (c - 8) * CELL, (len(SHERD) - foot) * CELL
                cubes.append(m.box((x, y, -3), (w * CELL, h * CELL, 6), sherd))
                cubes.append(m.box((x - 1, y - 1, -1), (w * CELL + 2, h * CELL + 2, 2), between))
            if cubes:
                seam = {0: -9, 1: 0, 2: 9}[n]
                g.bone("%s_%s" % (name, "rml"[n]), name, (seam, CY, -3), rotation=(0, turn, 0) if turn else None, cubes=cubes)
    # his eye, in its ring of clay
    e = CY
    ring = []
    for k in range(-6, 6):                                 # (an oval of it, in rows two units high)
        y = k * 2 + 1
        far = round(13.6 * math.sqrt(1 - (y / 12.4) ** 2))
        near = round(10.4 * math.sqrt(1 - (y / 8.4) ** 2)) if abs(y) < 8.4 else 0
        for x, w in ([(-far, far - near), (near, far - near)] if near else [(-far, 2 * far)]):
            ring.append(((x, e + k * 2, -10), (w, 2, 8)))
    g.bone("socket", "main", (0, e, -3), cubes=[m.box(o, size, rim) for o, size in ring])
    g.bone("eye", "main", (0, e, -4), cubes=[m.box((-10, e - 5, -7), (20, 10, 4), iris), m.box((-8, e - 7, -7.05), (16, 14, 4), iris), m.box((-5, e - 8, -7.1), (10, 16, 4), iris),
                                              m.box((-7, e - 5, -8), (14, 10, 2), iris), m.box((-4, e - 6, -8.05), (8, 12, 2), iris)])
    g.bone("pupil", "eye", (0, e, -8), cubes=[m.box((-0.5, e - 7.5, -8.6), (1, 15, 1), black), m.box((-1, e - 5.5, -8.7), (2, 11, 1), black), m.box((-1.5, e - 3, -8.8), (3, 6, 1), black)])
    # (each lid is hung from its own edge of the ring, arched, and drawn over the eye: past the middle to shut it, so that the
    # two arches meet)
    for name, way in (("lid_up", 1), ("lid_lo", -1)):
        cubes = []
        for x, w, edge in ((-10, 3, 0), (-7, 3, 1), (-4, 8, 2), (4, 3, 1), (7, 3, 0)):
            y = e + edge if way > 0 else e - 9
            cubes.append(m.box((x, y, -9.7 + 0.02 * edge), (w, 9 - edge, 1), lid))
        g.bone(name, "main", (0, e + way * 9, -8), cubes=cubes)
    # the five, each on an arm of its own round the middle of the eye
    g.bone("ring", "root", (0, e, 0))
    for i in range(5):
        g.bone("arm%d" % i, "ring", (0, e, 0), rotation=(0, 0, 72 * i))
        g.bone("shard%d" % i, "arm%d" % i, (0, e + RING, 0), cubes=shard_cubes(m, KIND[i], i, (0, e + RING, 0)))
    # the light: it's all there from the start, and shown only then
    g.bone("light", "ring", (0, e, 0))
    g.bone("spark", "light", (0, e, 0), cubes=[m.box((-2, e - 2, -2), (4, 4, 4), white), m.box((-1, e - 3, -1), (2, 6, 2), white), m.box((-3, e - 1, -1), (6, 2, 2), white)])
    g.bone("spark_halo", "spark", (0, e, 0), cubes=[m.box((-4, e - 4, -4), (8, 8, 8), halo)])
    tips = star(STAR["radius"], STAR["turned"])
    for i in range(5):
        (ax, ay), (bx, by) = tips[i], tips[(i + 2) % 5]
        long = int(round(math.hypot(bx - ax, by - ay)))
        mid = ((ax + bx) / 2, e + (ay + by) / 2)
        lean = math.degrees(math.atan2(bx - ax, by - ay))                                                         # from straight up
        for name, thick in (("line", 1), ("line_halo", 3)):
            g.bone("%s%d" % (name, i), "light", (mid[0], mid[1], 0), rotation=(0, 0, lean),
                   cubes=[m.box((mid[0] - thick / 2, mid[1] - long / 2, -thick / 2), (thick, long, thick), halo if thick > 1 else white)])
        # from the point of each to the middle, hung from the point
        far = math.hypot(ax, ay)
        for name, thick in (("spoke", 1), ("spoke_halo", 3)):
            g.bone("%s%d" % (name, i), "light", (ax, e + ay, 0), rotation=(0, 0, math.degrees(math.atan2(-ax, -ay))),
                   cubes=[m.box((ax - thick / 2, e + ay, -thick / 2), (thick, int(round(far)), thick), halo if thick > 1 else white)])
    g.bone("dot", "light", (0, e, 0), cubes=[m.box((-3, e - 3, -3), (6, 6, 6), white), m.box((-2, e - 4, -2), (4, 8, 4), white), m.box((-4, e - 2, -2), (8, 4, 4), white), m.box((-2, e - 2, -4), (4, 4, 8), white)])
    g.bone("dot_halo", "dot", (0, e, 0), cubes=[m.box((-6, e - 6, -6), (12, 12, 12), halo)])
    return m


MID = 6                                 # from a flying shard's feet to its middle: it's hit there (magmatizm.js: MID, in blocks)


def flying():
    """One of the five by itself, its point ahead. (Both kinds; the entity shows one.)"""
    m = Model("geometry.zt.magma_shard", 8, 8, (0, 0, 0))
    up = (0, MID, 0)
    m.g.bone("all", pivot=up)
    # (its point up in its own drawing: laid forward)
    for kind in (0, 1):
        m.g.bone("kind%d" % kind, "all", up, rotation=(90, 0, 0), cubes=shard_cubes(m, kind, kind, up))
    return m


MINI = ("..###..#", ".######.", "########", "########", "#######.", ".######.", "..#####.", "..###...", "...#....")


def mini():
    """A sherd up to somebody's chest, that hops on its point: an eye in it, and two splinters for hands."""
    m = Model("geometry.zt.mini_shard", 3, 3, (0, 1, 0))
    g = m.g
    e = 13.0

    def clay(side, x, y, z):
        if side in ("front", "back"):
            col = crust(x + 9, y, z, 230, INSIDE if side == "back" else CLAY, 0.08, 5.5)
            if side == "front":
                d = np.minimum.reduce([np.abs(np.hypot(x, y - e) - 6.1), np.where(y > 18.6, np.abs(y - 20.6), 9)])
                cut(col, np.where(d < 0.42, 2, np.where(d < 0.85, 1, 0)), x, y, z, 91)
            return col
        col = crust(x + 9, y, z, 230, INSIDE, cell=5.5)
        lay(col, np.abs(z) < 1.0, EMBER)
        return col

    def eye(side, x, y, z):
        r = np.hypot(x / 3.4, (y - e) / 3.0)
        return tones(np.clip(r + 0.2 * (noise(x, y, z, 1.3, 93) - 0.5), 0, 1), ((255, 214, 90, 4), (255, 160, 34, 6), (246, 106, 12, 9), (150, 40, 8, 60)))

    def lidded(side, x, y, z):
        col = crust(x, y, z, 240, ((34, 14, 12), (70, 29, 20), (112, 52, 31)), cell=5)
        lay(col, np.abs(y - e) < 0.6, EMBER)
        return col
    g.bone("root")
    g.bone("body", "root", (0, 2, 0))
    cubes = []
    for c, foot, w, h in boxes(MINI, 2)["#"]:
        x, y = (c - 4) * 2, (len(MINI) - foot) * 2 + 2
        cubes += [m.box((x, y, -1.5), (w * 2, h * 2, 3), clay), m.box((x - 1, y - 1, -0.5), (w * 2 + 2, h * 2 + 2, 1), between)]
    g.bone("sherd", "body", (0, 2, 0), cubes=cubes)
    g.bone("eye", "sherd", (0, e, -2), cubes=[m.box((-4, e - 2, -2.6), (8, 4, 2), eye), m.box((-3, e - 3, -2.7), (6, 6, 2), eye)])
    g.bone("pupil", "eye", (0, e, -3), cubes=[m.box((-0.5, e - 3, -3), (1, 6, 1), black), m.box((-1, e - 1, -3.05), (2, 2, 1), black)])
    g.bone("lid_up", "sherd", (0, e + 3.5, -2.8), cubes=[m.box((-4, e, -3.6), (8, 3.5, 1), lidded)])
    for side, sgn in (("r", -1), ("l", 1)):
        x = sgn * 11
        g.bone("hand_" + side, "body", (x, 12, 0), rotation=(0, 0, sgn * -8), cubes=[
            m.box((x - 1.5, 8, -1), (3, 5, 2), clay), m.box((x - 1, 13, -1), (2, 3, 2), clay), m.box((x - 0.5, 5, -0.5), (1, 3, 1), between), m.box((x - 0.5, 16, -0.5), (1, 2, 1), between)])
    return m


PURPLE = (((236, 190, 255, 3), (255, 246, 255, 2)), ((178, 70, 255, 5), (214, 120, 255, 4)), ((70, 14, 130, 255), (112, 30, 190, 255)))


def bullet(light=PURPLE):
    """A bolt of light (purple, unless it's said), as long as somebody's arm, flying the way it points."""
    m = Model("geometry.zt.laser_bullet", 2, 2, (0, 0, 0))

    def of(k):
        return lambda side, x, y, z: tones(noise(x, y, z, 2, 97), light[k])
    m.g.bone("all", pivot=(0, 0, 0))
    m.g.bone("bolt", "all", (0, 0, 0), cubes=[m.box((-1, -1, -8), (2, 2, 16), of(0)), m.box((-1.5, -1.5, -5), (3, 3, 10), of(1))])
    m.g.bone("halo", "all", (0, 0, 0), cubes=[m.box((-2.5, -2.5, -9), (5, 5, 18), of(2))])
    return m


def beam():
    """The beam of light: from its foot forward, a block thick and sixteen long, to be drawn out."""
    m = Model("geometry.zt.light_beam", 100, 100, (0, 0, 0))

    def glow(a, b):
        return lambda side, x, y, z: tones(noise(x, y, z, 4, 99), (a, b))
    m.g.bone("all", pivot=(0, 0, 0))
    m.g.bone("beam", "all", (0, 0, 0), cubes=[m.box((-1, -1, -16), (2, 2, 16), glow((255, 250, 232, 255), (255, 255, 255, 255)))])
    m.g.bone("mid", "all", (0, 0, 0), cubes=[m.box((-2, -2, -16), (4, 4, 16), glow((196, 166, 104, 255), (230, 208, 150, 255)))])
    m.g.bone("wide", "all", (0, 0, 0), cubes=[m.box((-3.5, -3.5, -16), (7, 7, 16), glow((96, 62, 26, 255), (134, 92, 44, 255)))])
    return m


# =============================================================================
# What's shown in the hand and on the screen
# =============================================================================
INK = {".": None, "k": (18, 14, 20), "K": (40, 34, 44), "g": (66, 58, 70), "n": (74, 62, 66), "N": (112, 98, 100), "r": (106, 24, 14), "R": (176, 44, 16), "o": (240, 112, 24),
       "O": (255, 164, 44), "y": (255, 214, 96), "Y": (255, 246, 196), "p": (92, 18, 142), "b": (12, 6, 10)}
# a figure of dark metal with a serpent's head on it, its eyes and its mouth alight
TOTEM = (
    "..k........k....",
    "..kKk....kKk....",
    "...kgKkkKgk.....",
    "...kKgggggKk....",
    "...kyOkgkOyk....",
    "...kKooKooKk....",
    "....kRYyYRk.....",
    ".kkkkkRRRkkkkk..",
    ".kNnkKkkkKknNk..",
    "..kkkNoYoNkkk...",
    "....kNOyONk.....",
    "....knNoNnk.....",
    "....kKnNnKk.....",
    ".....kNkNk......",
    ".....kKkKk......",
    "......k.k.......",
)
# a flame that keeps the shape of his eye
SOUL = (
    ".......r........",
    "......rR........",
    "......rRr...r...",
    "...r..RoRr.rR...",
    "...Rr.RooRrRr...",
    "...RRRooOoRRr...",
    "..rRooOOOOooRr..",
    "..RoOOyyyyOOoR..",
    ".rRoOyYbbYyOoRr.",
    ".rRoOyYbbYyOoRr.",
    ".rRoOyYbbYyOoRr.",
    "..RoOOyyyyOOoR..",
    "..rRooOOOOooRr..",
    "...rRRooooRRr...",
    "....rrRRRRrr....",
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
    """His boss bar: a trough in fired clay, broken at both ends, with his eye over the middle; what fills it is magma."""
    bar_back("magmatizm", (26, 9, 8))
    n = fbm(BAR_W * K, BAR_H * K, 16301, cell=9, octaves=3)
    fill = Canvas(BAR_W * K, BAR_H * K, CLEAR)
    for y in range(fill.h):
        for x in range(fill.w):
            t = (n[y, x] - 0.5) * 1.5 + 0.62 - abs(y / fill.h - 0.42) * 0.7
            c = tones(np.array([t]), ((132, 26, 10), (222, 82, 14), (255, 156, 36), (255, 228, 130)))[0]
            fill.px(x, y, (*c[:3], 255))
    fill.save(out("textures", "ui", "zt", "magmatizm_bar_fill.png"))
    fr = np.zeros((FRAME_H * K, FRAME_W * K, 4))
    h, w = fr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    ux, uy = (xx + 0.5) / K, (yy + 0.5) / K                  # in the bar's own units
    x0, y0, x1, y1 = HX0, HY0, HX0 + BAR_W, HY0 + BAR_H
    jag = 1.1 * np.sin(ux * 1.7) + 0.9 * np.sin(ux * 0.63 + 2) + 0.5 * np.sin(ux * 4.1)
    ends = np.minimum(ux - (x0 - 8 + 1.6 * np.sin(uy * 1.9)), (x1 + 8 + 1.6 * np.sin(uy * 1.7 + 1)) - ux)
    clay = (uy > y0 - 3.4 + 0.5 * jag) & (uy < y1 + 3.2 + 0.5 * jag) & (ends > 0)
    trough = (ux >= x0) & (ux < x1) & (uy >= y0) & (uy < y1)
    col = crust(ux * 1.6, uy * 1.6, 0 * ux, 250, cell=9)
    fr[clay & ~trough] = col[clay & ~trough]
    lip = clay & ~trough & (ux >= x0 - 1) & (ux < x1 + 1) & (uy >= y0 - 1) & (uy < y1 + 1)
    fr[lip] = SOOT
    # his eye over the middle
    ex, ey = ux - (x0 + x1) / 2, uy - (y0 - 1.5)
    r = np.hypot(ex / 1.25, ey)
    fr[r < 8.6] = SOOT
    ring = r < 8.0
    fr[ring] = crust(ux * 2, uy * 2, 0 * ux + 9, 251, cell=7)[ring]
    fr[r < 6.1] = SOOT
    eye = r < 5.5
    fr[eye] = tones(r / 5.5, ((255, 226, 110), (255, 178, 50), (252, 118, 14), (170, 46, 8)))[eye]
    fr[(np.abs(ex) < 1.15 * (1 - (ey / 5.4) ** 2)) & eye] = (9, 3, 4, 255)
    fr[..., 3] = np.where(fr[..., 3] > 0, 255, 0)
    to_image(fr).save(out("textures", "ui", "zt", "magmatizm_bar_frame.png"))


# =============================================================================
def models():
    return {"magmatizm": boss(), "magma_shard": flying(), "mini_shard": mini(), "laser_bullet": bullet(), "light_beam": beam()}


LOOKS = (("front", 0, 0, {}), ("side", -48, 12, {}), ("back", 150, 10, {}), ("mini", -28, 8, {}), ("shard", -60, 20, {}))


def draw(job):
    from preview import render
    name, yaw, pitch, pose = job
    model = {"mini": "mini_shard", "shard": "magma_shard"}.get(name, "magmatizm")
    light = {"light", "spark", "spark_halo", "dot", "dot_halo", *("%s%d" % (n, i) for n in ("line", "line_halo", "spoke", "spoke_halo") for i in range(5))}
    hidden = light if model == "magmatizm" else {"kind1"} if model == "magma_shard" else set()
    render(os.path.join(RP, "models/entity/%s.geo.json" % model), os.path.join(RP, "textures/entity/zt_%s.png" % model),
           os.path.join(os.environ.get("LOOK", "/tmp"), "magma_%s.png" % name), pose, yaw=yaw, pitch=pitch, size=620, hidden=hidden)


def main():
    for name, m in models().items():
        m.draw().save(out("textures", "entity", "zt_%s.png" % name))
        with open(out("models", "entity", "%s.geo.json" % name), "w") as f:
            json.dump(geometry_file(m.g), f, indent="\t")
            f.write("\n")
        print("%s: %d boxes, %d x %d" % (name, m.n, m.g.tw * S, m.g.th * S))
    sprite(TOTEM).save(out("textures", "items", "zt_lava_totem.png"))
    sprite(SOUL).save(out("textures", "items", "zt_soul_of_fire.png"))
    bar()
    if "--look" in sys.argv:
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(3) as pool:
            list(pool.map(draw, LOOKS))


if __name__ == "__main__":
    main()
