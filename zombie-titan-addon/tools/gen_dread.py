"""Builds the Dread Tower: the structure template the world generator places in the snow, and the
files that tell it where (tower.js runs what goes on inside; gen_dread_art.py draws its blocks):

  structures/zt/dread_tower.mcstructure       every block of it
  worldgen/structures, structure_sets, template_pools
                                              one in every 24 x 24 chunks or so, in the snowy
                                              biomes only: /locate structure zt:dread_tower

What the Dungeon Tower might be after a thousand years of rot, and twice as high. The way in is
through a skull's mouth. Nine round rooms stand one over the other, nineteen blocks across and eight
apart, a stair winding half round inside the wall from each to the next, shut by a gate
(zt:dread_gate) until that floor's cleared; the fifth is the Necromancer's. Over them, in a chamber
open to the sky, waits the Dread Lich, and over that, held in claws of bone, floats a great green
orb. The walls are black brick, eaten through in places, overgrown, and split by cracks that green
light leaks from; dead roots as thick as trees have wound themselves up round all of it.

In the middle of each floor lies its rune (zt:dread_rune), eight blocks over the last one: that's
all tower.js needs to know. See towerkit.py for what a tower may be made of.

    python3 tools/gen_dread.py
"""
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
import towerkit  # noqa: E402
from towerkit import AIR, B, BP, Plan, apart, candles, columns, pillar, slab, tag, turn, write  # noqa: E402

IDENT = "zt:dread_tower"
RUNE, GATE = "zt:dread_rune", "zt:dread_gate"

# ---- the plan (distances from the tower's middle, in blocks) --------------------------------
ROOM, INNER, HOLLOW, WALL = 9.5, 10.5, 12.5, 13.55    # a room, the wall round it, the stair, the outer wall
BASE, EDGE = 14.6, 15.55                              # the plinth, the ledges, and what juts out further
CHAMBER, CHAMBER_WALL, RIM = 14.5, 15.6, 16.6         # the top floor's room, its wall, and the ledge under it
STEP = 8                                              # from floor to floor
FLOORS = 10
TOP = STEP * (FLOORS - 1)                             # the top floor's floor
EAVES = TOP + 11                                      # the top of its wall (what's left of it)
ORB_Y, ORB_R = EAVES + 17, 3.7                        # the orb
C = 19                                                # the middle, in the template
COURT = 7                                             # the yard in front of the door
SIZE = (2 * C + 1, ORB_Y + 9, 2 * C + 1 + COURT)
# where the stair up from each floor starts (degrees: 0 east, 90 south, the door's side); it
# comes out half way round
STAIRS = (180, 90, 0, 270, 180, 90, 0, 270, 180)
BOSS_FLOORS = (4, 9)                                  # the Necromancer's, the Lich's

LANTERN = B("zt:dread_lantern")
BRAZIER = B("zt:dread_brazier")
LIGHT = B("zt:dread_light")
SOUL = B("soul_lantern", hanging=True)
GLASS, CLOTH, CARPET = B("zt:dread_glass"), B("zt:dread_cloth"), B("zt:dread_carpet")

BRICK, CRACKED, ROTTEN = B("zt:dread_bricks"), B("zt:cracked_dread_bricks"), B("zt:rotten_dread_bricks")
MOSSY, COBBLE, BLACK = B("mossy_cobblestone"), B("cobbled_deepslate"), B("blackstone")
TRIM = B("polished_blackstone")
CARVED = B("chiseled_polished_blackstone")
DARK = ((B("polished_blackstone_bricks"), 60), (B("cracked_polished_blackstone_bricks"), 26), (BLACK, 14))
WEB = B("web")
ROOTS = B("mangrove_roots")
BONE = "bone_block"
WOOD = B("dark_oak_wood", pillar_axis="y")


def stair_height(a, start):
    return towerkit.stair_height(a, start, STEP)


def stone(p, y):
    """A block of the walls at a height: the nearer the ground, the more overgrown."""
    low = 1 - y / TOP
    return p.mix((BRICK, 60), (CRACKED, 18), (ROTTEN, 7 + 13 * low), (MOSSY, 1 + 9 * low * low), (COBBLE, 4), (BLACK, 6), (B("moss_block"), 3 * low * low))


def ledge(p, top=True):
    return slab(p.rng.choice(("polished_blackstone_brick", "cobbled_deepslate", "mossy_cobblestone")), top=top)


# ---- the shaft --------------------------------------------------------------------------------
BUTTRESSES = tuple(22.5 + 45 * i for i in range(8))
BROKEN = {3: 0.42, 6: 0.62}                           # two of the buttresses have come down, to this much of their height


def shaft(p):
    """The outside of the tower and the thick wall, solid (the stairs are cut into it after)."""
    for y in range(0, TOP + 1):
        for dx, dz, d, a in columns(ROOM, WALL):
            p.put(dx, y, dz, COBBLE if INNER < d <= HOLLOW else stone(p, y))
    # the plinth, and flagstones sinking into the ground round it
    for dx, dz, d, a in columns(WALL, 18.4):
        if d <= EDGE:
            p.put(dx, 0, dz, p.mix(*DARK))
        elif p.rng.random() < 0.5 - (d - EDGE) * 0.12:
            p.put(dx, 0, dz, p.mix((COBBLE, 3), (MOSSY, 3), (B("coarse_dirt"), 2)))
        if d <= BASE:
            for y in (1, 2, 3):
                p.put(dx, y, dz, p.mix((MOSSY, 3), *DARK))
            if p.rng.random() < 0.7:
                p.put(dx, 4, dz, ledge(p, False))
    # buttresses, wide at the foot, dying into the wall half way up the third floor
    for k, at in enumerate(BUTTRESSES):
        whole = BROKEN.get(k, 1.0)
        for dx, dz, d, a in columns(WALL, 18.6):
            t = (a - at + 180) % 360 - 180
            if abs(math.radians(t) * d) > 1.45 or abs(t) > 20:
                continue
            high = (27 - (d - WALL) * 4.9) * whole - (float(p.rng.random()) * 2.4 if whole < 1 else 0)
            for y in range(0, int(high) + 1):
                p.put(dx, y, dz, stone(p, y) if y < int(high) else p.mix((CARVED, 1), (TRIM, 2), (MOSSY, 2)))
            if whole == 1 and high % 1 > 0.5:
                p.put(dx, int(high) + 1, dz, slab("polished_blackstone_brick"))
    # ledges level with each floor, half fallen away; what's left of the pilasters between them
    for dx, dz, d, a in columns(WALL, BASE):
        for f in range(1, FLOORS - 1):
            if p.rng.random() < 0.66 and p.get(dx, f * STEP, dz) is None:
                p.put(dx, f * STEP, dz, ledge(p))
        k = min(range(8), key=lambda i: apart(a, BUTTRESSES[i]))
        if math.radians(apart(a, BUTTRESSES[k])) * d <= 0.95:
            gone = [(int(p.rng.integers(28, TOP - 8)), int(p.rng.integers(2, 6))) for _ in range(3)]
            for y in range(20, TOP - 3):
                if p.get(dx, y, dz) is None and not any(g <= y < g + n for g, n in gone):
                    p.put(dx, y, dz, p.mix((pillar("polished_basalt"), 6), (pillar("basalt"), 2)) if y % STEP else CARVED)
    # corbels under the chamber: three steps out, teeth between them
    for dx, dz, d, a in columns(WALL, RIM):
        tooth = int(a / 7.5) % 2 == 0
        if d <= BASE:
            low = TOP - (6 if tooth else 4)
        elif d <= CHAMBER_WALL:
            low = TOP - (4 if tooth else 2)
        else:
            low = TOP - (2 if tooth else 1)
        for y in range(low, TOP):
            p.put(dx, y, dz, p.mix(*DARK))
        if d <= CHAMBER_WALL or p.rng.random() < 0.8:
            p.put(dx, TOP, dz, p.mix(*DARK))


# ---- the rooms ---------------------------------------------------------------------------------
# what each floor is laid with, and what its walls are made of (more than the tower's own stone)
FLOORING = (
    ((COBBLE, 40), (B("dirt_with_roots"), 18), (MOSSY, 22), (B("deepslate_tiles"), 20)),                             # the Rotten Gate
    ((BRICK, 40), (B("soul_soil"), 26), (COBBLE, 24), (CRACKED, 10)),                                                # the Webbed Hall
    ((B("soul_soil"), 34), (COBBLE, 30), (pillar(BONE, "x"), 9), (pillar(BONE, "z"), 9), (BRICK, 18)),               # the Ossuary
    ((B("waxed_oxidized_cut_copper"), 34), (B("waxed_weathered_copper"), 16), (BRICK, 34), (BLACK, 16)),             # the Rusted Armory
    ((B("deepslate_tiles"), 62), (B("cracked_deepslate_tiles"), 28), (COBBLE, 10)),                                  # the Necromancer's Sanctum
    ((B("podzol"), 30), (B("moss_block"), 26), (B("dirt_with_roots"), 24), (B("coarse_dirt"), 20)),                  # the Withered Garden
    ((B("mud_bricks"), 40), (B("packed_mud"), 24), (B("green_terracotta"), 18), (ROTTEN, 18)),                       # the Plague Ward
    ((B("dark_oak_planks"), 56), (CRACKED, 14), (ROTTEN, 14), (B("mangrove_planks"), 16)),                           # the Forbidden Library
    ((TRIM, 44), (BLACK, 20), (BRICK, 26), (CRACKED, 10)),                                                           # the Hall of the Dread Knights
)
RING = (MOSSY, COBBLE, pillar(BONE), B("waxed_oxidized_copper"), TRIM, pillar("stripped_pale_oak_wood"), B("dark_prismarine"), B("dark_prismarine"), B("dark_prismarine"))


def floor_block(p, f, dx, dz, d):
    """What a room's floor is made of: a border round the rune, a ring half way to the wall, and lines between."""
    if max(abs(dx), abs(dz)) == 1:
        return CARVED if f != 5 else MOSSY
    rot = p.rng.random()
    if 5.6 < d <= 6.6 and rot < 0.8:
        return RING[f]
    if (dx == 0 or dz == 0) and d < 5.6 and rot < 0.7 and f in (3, 4, 7, 8):
        return B("crying_obsidian") if f == 4 else RING[f]
    if f == 4 and abs(abs(dx) - abs(dz)) < 0.5 and d < 5.6:
        return TRIM
    return p.mix(*FLOORING[f])


def rooms(p):
    for f in range(FLOORS - 1):
        y0 = f * STEP
        for dx, dz, d, a in columns(-1, ROOM):
            p.put(dx, y0, dz, floor_block(p, f, dx, dz, d))
            for y in range(y0 + 1, y0 + STEP):
                p.put(dx, y, dz, AIR)
        walls(p, f)
        veins(p, f)
        p.put(0, y0, 0, B(RUNE, **{"zt:floor": f, "zt:phase": 0}))


def walls(p, f):
    y0 = f * STEP
    for dx, dz, d, a in columns(ROOM, INNER):
        bay = int(a / 9) % 5
        for h in range(1, STEP):
            b = stone(p, y0)
            if h == 7:
                b = p.mix((TRIM, 3), (BLACK, 1))
            elif f == 1 and p.rng.random() < 0.05:
                b = B("white_wool")                       # (something's been spinning here)
            elif f == 2 and h in (2, 3, 5) and bay in (1, 2, 3):
                b = pillar(BONE) if p.rng.random() < 0.82 else CRACKED      # niches packed with bones
            elif f == 3 and h in (3, 4):
                b = p.mix((B("waxed_oxidized_cut_copper"), 5), (B("waxed_weathered_copper"), 2), (CRACKED, 2))
            elif f == 4:
                b = p.mix((B("deepslate_bricks"), 60), (B("cracked_deepslate_bricks"), 25), (CRACKED, 15)) if h != 4 else p.mix((B("chiseled_deepslate"), 3), (TRIM, 1))
            elif f == 5:
                b = p.mix((MOSSY, 30), (B("moss_block"), 14), (ROTTEN, 30), (ROOTS, 10), (B("muddy_mangrove_roots", pillar_axis="y"), 16))
            elif f == 6:
                b = p.mix((B("mud_bricks"), 60), (B("packed_mud"), 14), (ROTTEN, 26)) if bay else B("green_terracotta")
            elif f == 7 and h <= 5:
                b = p.mix((B("bookshelf"), 72), (B("dark_oak_planks"), 14), (ROTTEN, 14)) if h != 3 and bay else B("dark_oak_planks")
            elif f == 8:
                b = TRIM if h == 1 else B("dark_prismarine") if h == 6 else p.mix((B("polished_blackstone_bricks"), 60), (B("cracked_polished_blackstone_bricks"), 25), (CRACKED, 15))
            p.put(dx, y0 + h, dz, b)


# how many cracks the green light has found its way through, floor by floor: more, the nearer to him
VEINS = (1, 1, 2, 2, 0, 3, 3, 4, 5)


def veins(p, f):
    rng = p.rng
    corners_ = [45, 135, 225, 315]
    rng.shuffle(corners_)
    for k in range(VEINS[f]):
        a = corners_[k % 4] + (-13 if k % 2 else 13) + float(rng.normal(0, 3))
        for h in range(int(rng.integers(1, 3)), int(rng.integers(5, 8))):
            a += float(rng.normal(0, 4))
            dx, dz = round(math.cos(math.radians(a)) * 10), round(math.sin(math.radians(a)) * 10)
            if ROOM < math.hypot(dx, dz) <= INNER and rng.random() < 0.88:
                p.put(dx, f * STEP + h, dz, LIGHT)


def rubble(p, f, n):
    """What's come down from the walls, lying at the foot of them."""
    rng = p.rng
    for _ in range(n):
        a, r = rng.random() * 360, 7.6 + rng.random() * 1.7
        dx, dz = round(math.cos(math.radians(a)) * r), round(math.sin(math.radians(a)) * r)
        if min(apart(a, at) for at in (0, 90, 180, 270)) < 26 or not p.is_air(dx, f * STEP + 1, dz):
            continue
        p.put(dx, f * STEP + 1, dz, p.mix((slab("cobbled_deepslate"), 4), (slab("mossy_cobblestone"), 3), (CRACKED, 2), (ROTTEN, 2), (MOSSY, 1)))


def braziers(p, f):
    """Green fire by the pillars (three of the four of them still burn)."""
    out_ = int(p.rng.integers(0, 4))
    for k, (sx, sz) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        x, z = (7 * sx, 5 * sz) if (k + f) % 2 else (5 * sx, 7 * sz)
        if f == 4:
            p.put(x, f * STEP + 1, z, TRIM)
            p.put(x, f * STEP + 2, z, B("soul_lantern", hanging=False))
        elif k != out_ or f == 8:
            p.put(x, f * STEP + 1, z, BRAZIER)
        else:
            p.put(x, f * STEP + 1, z, slab("blackstone"))


# ---- the stairs in the wall --------------------------------------------------------------------
def stairs(p):
    """Cuts each stair out of the wall: a slope of slabs and blocks two wide, four high, lit by green
    lanterns, with a window every thirty degrees: some still glazed, some not."""
    for f, start in enumerate(STAIRS):
        y0 = f * STEP
        for dx, dz, d, a in columns(INNER, HOLLOW):
            h = stair_height(a, start)
            if h is None:
                continue
            feet = y0 + 1 + int(h)                  # the first cell above the full blocks
            for y in range(y0 + (0 if f else 1), feet):
                p.put(dx, y, dz, p.mix((COBBLE, 5), (MOSSY, 4), (CRACKED, 1)) if y == feet - 1 else stone(p, y))
            for y in range(feet, feet + 4 + (1 if h % 1 else 0)):
                p.put(dx, y, dz, AIR)
            if h % 1:
                p.put(dx, feet, dz, slab(p.rng.choice(("cobbled_deepslate", "mossy_cobblestone"))))
        # the ways in and out of the room: three wide, three high
        for at, up, block in ((start, 0, B(GATE)), (start + 180, STEP, B(AIR))):
            ux, uz = round(math.cos(math.radians(at))), round(math.sin(math.radians(at)))
            if y0 + up >= TOP:
                continue
            for s in (-1, 0, 1):
                for h in range(1, 4):
                    p.put(ux * 10 - uz * s, y0 + up + h, uz * 10 + ux * s, block)
            for s in (-2, 2):
                for h in range(1, 4):
                    p.put(ux * 10 - uz * s, y0 + up + h, uz * 10 + ux * s, p.mix((TRIM, 3), (BLACK, 1)))
            for s in range(-2, 3):
                p.put(ux * 10 - uz * s, y0 + up + 4, uz * 10 + ux * s, CARVED if s == 0 else TRIM)
        # lanterns and windows
        for t in range(15, 181, 30):
            a = math.radians(start + t)
            h = stair_height(start + t, start)
            feet = y0 + 1 + int(h)
            lx, lz = round(math.cos(a) * 11.5), round(math.sin(a) * 11.5)
            top = feet + 3 + (1 if h % 1 else 0)
            if top < TOP and p.is_air(lx, top, lz):
                p.put(lx, top, lz, SOUL if f == 3 else LANTERN)
            wx, wz = round(math.cos(a) * 13), round(math.sin(a) * 13)
            kind = p.rng.random()
            for y in (feet + 1, feet + 2):
                if y < TOP - 3 and p.get(wx, y, wz):
                    p.put(wx, y, wz, GLASS if kind < 0.5 else ROOTS if kind < 0.68 and y == feet + 2 else AIR)


# ---- rot ----------------------------------------------------------------------------------------
DOOR = 90


def rot(p):
    """What time has done to it: holes through the outer wall into the stairs, cracks with the green
    light behind them, moss hanging from the ledges, and the roots."""
    rng = p.rng
    # holes, between one ledge and the next (so nobody walks round a gate along a ledge)
    spots = []
    while len(spots) < 24:
        a, f, h, r = rng.random() * 360, int(rng.integers(0, FLOORS - 1)), 4.2 + rng.random() * 0.9, 1.4 + rng.random() * 0.8
        if (f < 2 and apart(a, DOOR) < 34) or any(g == f and apart(a, b) < 24 for b, g in spots):
            continue
        spots.append((a, f))
        cx, cy, cz = math.cos(math.radians(a)) * 13, f * STEP + h, math.sin(math.radians(a)) * 13
        for dx, dz, d, _ in columns(HOLLOW, WALL):
            for y in range(f * STEP + 2, f * STEP + 8):
                e = math.hypot((dx - cx), (y - cy) * 0.92, (dz - cz)) + rng.random() * 0.5
                if e <= r and p.get(dx, y, dz):
                    p.put(dx, y, dz, AIR)
                elif e <= r + 0.9 and p.get(dx, y, dz) in (BRICK, CRACKED, COBBLE, BLACK):
                    p.put(dx, y, dz, p.mix((ROTTEN, 3), (MOSSY, 2), (CRACKED, 2)))
        # behind it: the stair, or if there's none there, roots in the rubble
        for dx, dz, d, _ in columns(INNER + 1, HOLLOW):
            for y in range(f * STEP + 2, f * STEP + 8):
                if p.get(dx, y, dz) == COBBLE and math.hypot(dx - cx, y - cy, dz - cz) <= r + 0.7:
                    p.put(dx, y, dz, p.mix((ROOTS, 3), (WEB, 1), (B("muddy_mangrove_roots", pillar_axis="y"), 2), (MOSSY, 2)))
    # great bites out of it, on the side of each floor where there's no stair behind the wall
    for f, r, lean in ((1, 3.6, 14), (2, 4.6, -4), (3, 4.2, 8), (4, 5.0, 2), (5, 4.4, -10), (6, 5.4, 4), (7, 4.8, -4)):
        mid = STAIRS[f] + 315 + lean
        cy = f * STEP + 4.3
        for dx, dz, d, a in columns(INNER + 0.9, EDGE):
            along = math.radians((a - mid + 180) % 360 - 180) * 13
            if abs(along) > r + 2:
                continue
            for y in range(f * STEP + 1, f * STEP + STEP):
                e = math.hypot(along, (y - cy) * 1.2, max(0.0, WALL - d) * 1.15) + (float(rng.random()) - 0.5) * 1.1
                b = p.get(dx, y, dz)
                if b is None or p.is_air(dx, y, dz):
                    continue
                if e <= r and d > 11.5:
                    p.put(dx, y, dz, AIR)
                elif e <= r + 1.3 and d <= WALL:
                    p.put(dx, y, dz, p.mix((ROTTEN, 30), (ROOTS, 14), (B("muddy_mangrove_roots", pillar_axis="y"), 14), (MOSSY, 14), (CRACKED, 12), (LIGHT, 9), (B("moss_block"), 7)))
    # cracks down from the chamber, the light leaking out of them
    for at, y1 in ((206, 30), (318, 40), (26, 22), (142, 46)):
        a = at
        for y in range(TOP - 7, y1, -1):
            a += float(rng.normal(0, 2.3))
            a += (at - a) * 0.08
            for off in ((0,) if rng.random() < 0.72 else (0, 4.2)):
                x, z = math.cos(math.radians(a + off)) * 13.05, math.sin(math.radians(a + off)) * 13.05
                dx, dz = round(x), round(z)
                if HOLLOW < math.hypot(dx, dz) <= WALL and p.get(dx, y, dz) and not p.is_air(dx, y, dz) and rng.random() < 0.9:
                    p.put(dx, y, dz, LIGHT if rng.random() < 0.62 else GLASS)
    roots(p)
    # moss hanging from the ledges, under whole blocks only (or it wouldn't stay)
    for dx, dz, d, a in columns(WALL, EDGE):
        for f in range(1, FLOORS):
            y = f * STEP if f < FLOORS - 1 else TOP - 2
            if rng.random() < 0.3 and p.get(dx, y - 1, dz) is None and not (f < 2 and apart(a, DOOR) < 34):
                if d <= BASE and f < FLOORS - 1:
                    p.put(dx, y, dz, p.mix((MOSSY, 3), (ROTTEN, 2), (B("moss_block"), 1)))
                if p.get(dx, y, dz) and not p.get(dx, y, dz)[0].endswith("_slab") and not p.is_air(dx, y, dz):
                    hang(p, dx, y - 1, dz, int(rng.integers(1, 5)))


def hang(p, dx, y, dz, n):
    """Pale moss hanging down from a block, n long at most."""
    for k in range(n):
        last = k == n - 1 or p.get(dx, y - k - 1, dz) not in (None, B(AIR))
        p.put(dx, y - k, dz, B("pale_hanging_moss", tip=last))
        if last:
            return


def roots(p):
    """Three dead roots, thick as trees at the foot, wound up round the tower to the chamber."""
    rng = p.rng
    for a0, round_, y1, way in ((8, 300, TOP + 5, 1), (140, 250, TOP - 2, 1), (262, 330, TOP + 9, 1)):
        n = 900
        for i in range(n + 1):
            t = i / n
            y = t * y1 - 1
            a = math.radians(a0 + way * round_ * t + 9 * math.sin(t * 17))
            out = 3.6 * max(0.0, 1 - t / 0.07) ** 1.6
            wall = WALL if y < TOP - 6 else WALL + min(3.2, (y - TOP + 6) * 0.8)       # (out round the chamber)
            thick = 1.55 - 0.85 * t
            r = wall + 0.55 + thick * 0.35 + out + 0.35 * math.sin(t * 41)
            cx, cz = math.cos(a) * r, math.sin(a) * r
            if abs(cx) <= 7 and cz > 0 and y < 17:                     # (not over the door)
                continue
            for dx in range(int(cx - thick) - 1, int(cx + thick) + 2):
                for dz in range(int(cz - thick) - 1, int(cz + thick) + 2):
                    for yy in range(int(y - thick), int(y + thick) + 2):
                        e = math.hypot(dx - cx, yy - y, dz - cz)
                        d = math.hypot(dx, dz)
                        if e > thick or yy < 0 or d <= (WALL if yy < TOP - 6 else CHAMBER_WALL) or p.get(dx, yy, dz) not in (None, B(AIR)):
                            continue
                        p.put(dx, yy, dz, WOOD if e < thick * 0.62 else p.mix((WOOD, 12), (ROOTS, 4), (B("muddy_mangrove_roots", pillar_axis="y"), 3), (B("moss_block"), 2 if yy > y else 0)))
            # rootlets, feeling their way along the wall
            if i % 45 == 20 and 0.05 < t < 0.95:
                b, yb, side = a, y, 1 if rng.random() < 0.5 else -1
                for _ in range(int(rng.integers(3, 8))):
                    b += side * 0.075
                    yb += rng.random() * 1.3 - 0.2
                    dx, dz = round(math.cos(b) * (wall + 0.6)), round(math.sin(b) * (wall + 0.6))
                    if math.hypot(dx, dz) > (WALL if yb < TOP - 6 else CHAMBER_WALL) and p.get(dx, int(yb), dz) is None and not (abs(dx) <= 7 and dz > 0 and yb < 17):
                        p.put(dx, int(yb), dz, p.mix((WOOD, 2), (ROOTS, 3)))


# ---- what stands in the rooms --------------------------------------------------------------------
class Side:
    """A stretch of a room's wall, seen from the middle: `along` it (0 its middle), how far `out`
    from it (0 against the wall), and height over the floor."""

    def __init__(self, p, f, angle):
        self.p, self.y0 = p, f * STEP
        self.ux, self.uz = round(math.cos(math.radians(angle))), round(math.sin(math.radians(angle)))

    def at(self, along, out):
        return self.ux * (9 - out) - self.uz * along, self.uz * (9 - out) + self.ux * along

    def put(self, along, out, h, block):
        x, z = self.at(along, out)
        if math.hypot(x, z) <= ROOM:
            self.p.put(x, self.y0 + h, z, block)

    def fill(self, a0, a1, o0, o1, h0, h1, block):
        for a in range(a0, a1 + 1):
            for o in range(o0, o1 + 1):
                for h in range(h0, h1 + 1):
                    self.put(a, o, h, block() if callable(block) else block)

    @property
    def axis(self):
        """The pillar axis that runs along the wall."""
        return "z" if self.ux else "x"

    @property
    def across(self):
        return "x" if self.ux else "z"


def way_in(f):
    """The side a floor is come in by: the door, or where the stair up to it comes out."""
    return DOOR if f == 0 else (STAIRS[f - 1] + 180) % 360


def free_sides(f):
    """The two sides of a room without a doorway: where its furniture goes."""
    return [a for a in (0, 90, 180, 270) if a not in (way_in(f), STAIRS[f])]


def lamp(f):
    return SOUL if f == 4 else LANTERN


def ceiling(p, f, chance, *kinds):
    """What hangs from a room's ceiling: webs, roots, moss."""
    y = f * STEP + 7
    for dx, dz, d, a in columns(1.5, ROOM):
        if p.is_air(dx, y, dz) and p.rng.random() < chance * (0.5 + d / ROOM):
            k = p.mix(*kinds)
            if k == "moss":
                hang(p, dx, y, dz, int(p.rng.integers(1, 4)))
            else:
                p.put(dx, y, dz, k)


def corners(p, f, chance):
    """Webs in the angles between the wall and the floor, or the ceiling."""
    for dx, dz, d, a in columns(8.6, ROOM):
        for h in (1, 6):
            if p.is_air(dx, f * STEP + h, dz) and p.rng.random() < chance and min(apart(a, at) for at in (0, 90, 180, 270)) > 16:
                p.put(dx, f * STEP + h, dz, WEB)


def tree(p, x, y, z, h, wood, tips=None):
    """A dead tree: a trunk, and bare branches."""
    for k in range(h):
        p.put(x, y + k, z, B(wood, pillar_axis="y"))
    for (ux, uz), k in zip(((1, 0), (-1, 0), (0, 1), (0, -1)), (h - 1, h - 2, h - 3, h - 1)):
        if k < 2:
            continue
        for n in (1, 2):
            b = (x + ux * n, y + k + (n == 2), z + uz * n)
            if p.get(*b) in (None, B(AIR)) and math.hypot(b[0], b[2]) < (ROOM if b[1] > 8 else 99):
                p.put(*b, B(wood, pillar_axis="x" if ux else "z"))


def furnish(p):
    rng = p.rng
    # four pillars in every room, cracked and in places broken off, a lantern hung before each
    for f in range(FLOORS - 1):
        y0 = f * STEP
        whole = f in BOSS_FLOORS or f == 8
        for sx in (-1, 1):
            for sz in (-1, 1):
                gap = 9 if whole or rng.random() < 0.55 else int(rng.integers(3, 5))
                for h in range(1, STEP):
                    if h in (gap, gap + 1):
                        continue
                    p.put(6 * sx, y0 + h, 6 * sz, CARVED if h in (1, 6) else TRIM if h == 7 else p.mix((pillar("polished_basalt"), 5), (pillar("basalt"), 2)))
                if gap < 9:
                    p.put(6 * sx, y0 + 1, 5 * sz, p.mix((slab("blackstone"), 1), (slab("cobbled_deepslate"), 1)))
                p.put(5 * sx, y0 + 7, 5 * sz, TRIM)
                p.put(5 * sx, y0 + 6, 5 * sz, lamp(f))
        # a lantern by each way in and out
        for at in (STAIRS[f], way_in(f)):
            ux, uz = round(math.cos(math.radians(at))), round(math.sin(math.radians(at)))
            for s in (-3, 3):
                p.put(ux * 8 - uz * s, y0 + 7, uz * 8 + ux * s, TRIM)
                p.put(ux * 8 - uz * s, y0 + 6, uz * 8 + ux * s, lamp(f))
        braziers(p, f)
    plank, beam = B("dark_oak_planks"), lambda axis: pillar("dark_oak_log", axis)

    # ---- 1, the Rotten Gate: bunks fallen in on themselves, a table on two legs, roots through the floor
    bunks, stores = free_sides(0)
    s = Side(p, 0, bunks)
    for a in (-3, 0, 3):
        s.put(a, 0, 1, plank)
        s.put(a, 1, 1, plank if a else slab("dark_oak"))
        s.put(a, 0, 2, CARPET)
        for h in range(1, 5 if a < 3 else 3):
            s.put(a - 1, 0, h, beam("y"))
    s.fill(-4, -1, 0, 1, 5, 5, lambda: slab("dark_oak") if rng.random() < 0.8 else AIR)
    s.put(2, 1, 1, slab("dark_oak"))
    s.put(1, 2, 1, plank)
    s.put(-4, 1, 1, pillar("hay_block"))
    s = Side(p, 0, stores)
    s.fill(-1, 1, 1, 1, 1, 1, slab("dark_oak", top=True))
    s.put(-1, 1, 2, candles(2, "green"))
    s.put(2, 1, 1, slab("dark_oak"))
    s.put(-3, 1, 1, pillar("hay_block", s.axis))
    s.put(-3, 0, 1, pillar("hay_block"))
    s.put(-3, 0, 2, pillar("hay_block", s.across))
    s.put(4, 0, 1, B("crafting_table"))
    s.put(3, 0, 1, B("smithing_table"))
    s.put(3, 0, 2, WEB)
    for x, z in ((-4, 1), (4, -3), (2, 5)):
        p.put(x, 1, z, B("mangrove_roots") if x > 0 else slab("mossy_cobblestone"))
    ceiling(p, 0, 0.16, (B("hanging_roots"), 4), ("moss", 3), (WEB, 2))
    corners(p, 0, 0.3)

    # ---- 2, the Webbed Hall: webs from wall to wall, and what's been wrapped up in them
    for angle in free_sides(1):
        s = Side(p, 1, angle)
        for a, h0 in ((-3, 3), (1, 4)):
            s.fill(a, a, 1, 1, h0, h0 + 2, B("white_wool"))
            s.put(a, 1, h0 + 3, WEB)
            s.put(a, 1, h0 - 1, WEB)
            s.put(a, 1, h0 + 1, pillar(BONE))
        for a, o, h in ((-4, 0, 1), (-2, 0, 5), (-1, 0, 6), (0, 0, 6), (2, 1, 6), (3, 0, 4), (3, 0, 1), (4, 0, 2), (-1, 1, 1), (2, 0, 1)):
            s.put(a, o, h, WEB)
        s.put(3, 1, 1, pillar(BONE, s.axis))
        s.put(4, 1, 1, candles(3, "white"))
    ceiling(p, 1, 0.34, (WEB, 7), ("moss", 1))
    corners(p, 1, 0.6)

    # ---- 3, the Ossuary: heaps and shelves of bones, a tomb broken open
    for k, angle in enumerate(free_sides(2)):
        s = Side(p, 2, angle)
        for a in (-3, 3):
            for o in (0, 1, 2):
                s.put(a, o, 1, B("polished_blackstone") if o != 1 else CARVED)
                if (a < 0) == (k == 0) or o == 0:
                    s.put(a, o, 2, slab("polished_blackstone"))
        s.put(3 if k == 0 else -3, 1, 1, pillar(BONE, s.across))
        for a, o, h in ((-1, 0, 1), (0, 0, 1), (1, 0, 1), (0, 0, 2), (0, 1, 1), (-1, 0, 2)):
            s.put(a, o, h, pillar(BONE, ("x", "y", "z")[(a + o + h) % 3]))
        s.put(1, 0, 2, candles(4, "black"))
        s.put(-1, 0, 3, candles(2, "green"))
        s.put(1, 1, 1, slab("blackstone"))
        s.put(4, 0, 1, WEB)
        s.put(-4, 0, 6, WEB)
    ceiling(p, 2, 0.1, (WEB, 2), ("moss", 3), (B("hanging_roots"), 3))
    corners(p, 2, 0.35)

    # ---- 4, the Rusted Armory: racks and forges gone green
    for k, angle in enumerate(free_sides(3)):
        s = Side(p, 3, angle)
        s.fill(-3, 3, 0, 0, 1, 1, lambda: B("waxed_oxidized_copper") if rng.random() < 0.7 else B("waxed_weathered_copper"))
        s.put(-3, 0, 2, B("raw_iron_block"))
        s.put(-2, 0, 2, B("raw_copper_block") if k else B("coal_block"))
        s.put(-3, 0, 3, B("waxed_oxidized_copper"))
        s.put(0, 0, 2, candles(3, "green"))
        s.put(2, 0, 2, B("smithing_table"))
        s.put(3, 0, 2, B("waxed_oxidized_copper_grate"))
        s.put(3, 0, 3, B("waxed_oxidized_copper_grate"))
        s.put(0, 1, 1, B("damaged_anvil", **{"minecraft:cardinal_direction": "east" if s.ux == 0 else "south"}))
        s.put(-4, 1, 1, slab("cobbled_deepslate"))
        s.put(4, 1, 1, B("coal_block"))
        s.put(3, 2, 1, slab("blackstone"))
        s.put(-2, 0, 5, WEB)
    ceiling(p, 3, 0.12, (WEB, 3), ("moss", 2))
    corners(p, 3, 0.3)

    # ---- 5, the Necromancer's Sanctum: he's brought his blue lights with him, and his books
    for angle in free_sides(4):
        s = Side(p, 4, angle)
        s.fill(-3, 3, 0, 0, 1, 1, lambda: B("bookshelf"))
        s.fill(-3, -3, 0, 0, 2, 4, B("bookshelf"))
        s.fill(3, 3, 0, 0, 2, 3, B("bookshelf"))
        s.put(-1, 0, 2, candles(3, "blue"))
        s.put(1, 0, 2, candles(4, "light_blue"))
        s.put(0, 0, 2, B("amethyst_block"))
        s.put(3, 0, 4, candles(2, "purple"))
        s.put(-4, 0, 1, pillar(BONE))
        s.put(4, 0, 1, B("crying_obsidian"))
    for x, z in ((3, 3), (3, -3), (-3, 3), (-3, -3)):
        p.put(x, 4 * STEP + 1, z, candles(4, "blue"))
    corners(p, 4, 0.2)

    # ---- 6, the Withered Garden: beds of moss, a dead tree in each, mushrooms where it's damp
    for k, angle in enumerate(free_sides(5)):
        s = Side(p, 5, angle)
        s.fill(-3, 3, 0, 1, 1, 1, lambda: p.mix((B("moss_block"), 3), (B("dirt_with_roots"), 2), (B("podzol"), 2)))
        s.fill(-3, 3, 2, 2, 1, 1, lambda: slab(rng.choice(("mossy_cobblestone", "cobbled_deepslate"))))
        x, z = s.at(-1 if k else 1, 0)
        tree(p, x, 5 * STEP + 2, z, 5, "stripped_pale_oak_wood")
        for a, o, b in ((-3, 0, B("brown_mushroom")), (3, 0, B("deadbush")), (-2, 1, B("moss_carpet")), (2, 1, B("brown_mushroom")), (0, 1, B("deadbush")), (3, 1, B("moss_carpet"))):
            x, z = s.at(a, o)
            if p.is_air(x, 5 * STEP + 2, z):
                if b != B("moss_carpet"):
                    s.put(a, o, 1, B("podzol"))
                s.put(a, o, 2, b)
    for x, z in ((-4, 3), (4, -2), (-2, -5), (3, 4)):
        p.put(x, 5 * STEP + 1, z, B("moss_carpet"))
    ceiling(p, 5, 0.34, ("moss", 5), (B("hanging_roots"), 5))
    corners(p, 5, 0.08)

    # ---- 7, the Plague Ward: pallets, and vats of something that's still moving
    for k, angle in enumerate(free_sides(6)):
        s = Side(p, 6, angle)
        for a in (-3, 0, 3):
            if (a == 0) == (k == 0):
                for o in (0, 1, 2):                      # a vat: slime behind glass
                    pass
                s.fill(a, a, 0, 0, 1, 1, B("waxed_oxidized_copper"))
                s.fill(a, a, 0, 0, 2, 3, B("slime"))
                s.put(a, 0, 4, B("waxed_oxidized_copper"))
                s.put(a - 1, 0, 1, slab("mud_brick"))
            else:
                s.put(a, 0, 1, pillar("hay_block", s.across))
                s.put(a, 1, 1, pillar("hay_block", s.across))
                s.put(a, 0, 2, B("white_carpet"))
                s.put(a, 1, 2, CARPET)
        s.put(1 if k else 2, 0, 1, B("cartography_table") if k else B("melon_block"))
        s.put(-4, 1, 1, candles(3, "green"))
        s.put(4, 1, 1, candles(2, "lime"))
    ceiling(p, 6, 0.12, (WEB, 2), ("moss", 3))
    corners(p, 6, 0.3)

    # ---- 8, the Forbidden Library: shelves to the ceiling, half of them down
    for k, angle in enumerate(free_sides(7)):
        s = Side(p, 7, angle)
        for a in (-3, 3):
            s.fill(a, a, 0, 1, 1, 5 if a < 0 else 2, lambda: B("bookshelf") if rng.random() < 0.85 else plank)
            s.put(a, 0, 6 if a < 0 else 3, slab("dark_oak"))
        s.put(2, 2, 1, B("bookshelf"))
        s.put(1, 2, 1, slab("dark_oak"))
        s.fill(-1, 1, 1, 1, 1, 1, slab("dark_oak", top=True))
        s.put(-1, 1, 2, candles(4, "green"))
        s.put(1, 1, 2, candles(2, "black"))
        s.put(0, 0, 1, B("bookshelf"))
        s.put(0, 0, 2, B("emerald_block") if k else B("crying_obsidian"))
        s.put(4, 0, 1, WEB)
        s.put(-2, 0, 6, WEB)
    ceiling(p, 7, 0.14, (WEB, 4), ("moss", 2))
    corners(p, 7, 0.4)

    # ---- 9, the Hall of the Dread Knights: a carpet from the stairs, stone knights along the walls
    for angle in free_sides(8):
        s = Side(p, 8, angle)
        for a in (-3, 0, 3):
            s.put(a, 0, 1, CARVED)
            s.fill(a, a, 0, 0, 2, 3, B("polished_deepslate"))
            s.put(a, 0, 4, B("chiseled_deepslate"))
            s.put(a, 0, 5, slab("polished_blackstone"))
            s.put(a, 1, 1, slab("polished_blackstone"))
        for a in (-2, -1, 1, 2):
            s.fill(a, a, 0, 0, 5, 6, CLOTH if abs(a) == 1 else AIR)
            s.put(a, 0, 1, candles(4 if abs(a) == 1 else 2, "green"))
    ux, uz = round(math.cos(math.radians(way_in(8)))), round(math.sin(math.radians(way_in(8))))
    for k in range(2, 10):
        for s in (-1, 0, 1):
            x, z = ux * k - uz * s, uz * k + ux * s
            if p.is_air(x, 8 * STEP + 1, z) and rng.random() < 0.86:
                p.put(x, 8 * STEP + 1, z, CARPET)
    corners(p, 8, 0.12)
    for f, n in enumerate((16, 8, 12, 10, 0, 6, 10, 8, 4)):
        rubble(p, f, n)


# ---- the Dread Lich's chamber ---------------------------------------------------------------------
def slot(a):
    """Whether the last stair comes up through the chamber's floor at an angle."""
    h = stair_height(a, STAIRS[-1])
    return h is not None and h + 1 + 4 > STEP


CLAWS = tuple(22.5 + 45 * i for i in range(8))
SNAPPED = {2: 0.63, 5: 0.8}                           # two of the claws have broken off this far up


def chamber(p):
    rng = p.rng
    for dx, dz, d, a in columns(-1, CHAMBER):
        stairwell = INNER < d <= HOLLOW and slot(a)
        if not stairwell:
            m, n = max(abs(dx), abs(dz)), abs(dx) + abs(dz)
            star = m == 5 or n == 7                          # a square, and another set on its corner
            if m == 1:
                b = CARVED
            elif (abs(dx), abs(dz)) in ((7, 0), (0, 7), (5, 5)):
                b = LIGHT
            elif star and d < 7.6:
                b = B("dark_prismarine")
            elif 8.6 < d <= 9.5:
                b = p.mix((TRIM, 5), (CRACKED, 1))
            elif 13.4 < d:
                b = p.mix((TRIM, 3), (MOSSY, 1))
            else:
                b = p.mix((BRICK, 46), (CRACKED, 22), (B("deepslate_tiles"), 16), (ROTTEN, 8), (MOSSY, 8))
            p.put(dx, TOP, dz, b)
        for y in range(TOP + 1, SIZE[1]):
            if y < EAVES + 3 or d < 9:
                p.put(dx, y, dz, AIR)
        # a low wall along the open side of the stairs
        if ROOM < d <= INNER and slot(a) and turn(a, STAIRS[-1]) < 163 and rng.random() < 0.8:
            p.put(dx, TOP + 1, dz, slab("polished_blackstone_brick") if int(a / 6) % 2 else p.mix(*DARK))
    p.put(0, TOP, 0, B(RUNE, **{"zt:floor": FLOORS - 1, "zt:phase": 0}))

    # its wall, higher here and lower there, and tall pointed windows, their glass mostly gone
    def high(a):
        """How high the wall still stands at an angle."""
        w = math.sin(math.radians(a * 3 + 40)) + math.sin(math.radians(a * 5 + 130)) * 0.7 + math.sin(math.radians(a * 11)) * 0.35
        near = min(apart(a, c) for c in CLAWS)
        return EAVES - 1 - max(0.0, w) * 3.4 * min(1.0, near / 9)
    for dx, dz, d, a in columns(CHAMBER, CHAMBER_WALL):
        top = int(high(a) + rng.random())
        for y in range(TOP, top):
            p.put(dx, y, dz, p.mix(*DARK) if y in (TOP, TOP + 1) else stone(p, y))
        off = min(apart(a, 45 * i) for i in range(8))
        across = math.radians(off) * d
        if across <= 1.6:
            for y in range(TOP + 3, TOP + (9 if across > 0.7 else 10)):
                if y < top:
                    p.put(dx, y, dz, GLASS if rng.random() < 0.5 else AIR)
        elif across <= 2.6 and top > TOP + 3:
            p.put(dx, TOP + 2, dz, TRIM)
    # the ledge outside it, and what's left of a parapet
    for dx, dz, d, a in columns(CHAMBER_WALL, RIM):
        if int(a / 8) % 2 == 0 and rng.random() < 0.7 and p.get(dx, TOP, dz):
            p.put(dx, TOP + 1, dz, p.mix(*DARK))
            if rng.random() < 0.5:
                p.put(dx, TOP + 2, dz, slab("polished_blackstone_brick"))
    # pillars round the middle: four whole, four stumps; braziers between them
    for k, (sx, sz) in enumerate(((8, 3), (3, 8), (-3, 8), (-8, 3), (-8, -3), (-3, -8), (3, -8), (8, -3))):
        n = (8, 3, 7, 8, 8, 7, 2, 8)[k]
        for h in range(1, n + 1):
            p.put(sx, TOP + h, sz, CARVED if h in (1, 8) else p.mix((pillar("polished_basalt"), 5), (pillar("basalt"), 2)))
        if n == 8:
            inx, inz = (int(math.copysign(1, sx)), 0) if abs(sx) > abs(sz) else (0, int(math.copysign(1, sz)))
            p.put(sx - inx, TOP + 8, sz - inz, slab("polished_blackstone_brick", top=False))
            p.put(sx, TOP + 9, sz, slab("polished_blackstone"))
        elif n < 7:
            p.put(sx + int(math.copysign(1, sx)), TOP + 1, sz, slab("blackstone"))
    for a in (45, 135, 225, 315, 0, 90, 180, 270):
        r = 13.0
        dx, dz = round(math.cos(math.radians(a)) * r), round(math.sin(math.radians(a)) * r)
        if a == 180 or not p.is_air(dx, TOP + 1, dz):
            continue
        p.put(dx, TOP + 1, dz, CARVED)
        p.put(dx, TOP + 2, dz, BRAZIER)
    for dx, dz in ((6, 6), (6, -6), (-6, 6), (-6, -6)):
        p.put(dx, TOP + 1, dz, BRAZIER)
    throne(p)
    # bones about the walls
    for dx, dz, axis in ((9, 9, "x"), (10, 8, "y"), (-9, 9, "z"), (-8, 10, "y"), (-9, -9, "x"), (1, 12, "x"), (-2, 13, "z")):
        if p.is_air(dx, TOP + 1, dz) and p.get(dx, TOP, dz) and not p.is_air(dx, TOP, dz):
            p.put(dx, TOP + 1, dz, pillar(BONE, axis))


def throne(p):
    """The Lich's: a high seat of black stone and bone to the west, facing the stairs across the room."""
    for dz in range(-3, 4):
        for dx in (-13, -12, -11, -10):
            if math.hypot(dx, dz) <= CHAMBER and p.get(dx, TOP, dz) and not p.is_air(dx, TOP, dz):
                p.put(dx, TOP + 1, dz, slab("polished_blackstone_brick") if dx == -10 or abs(dz) == 3 else B("polished_blackstone_bricks"))
    for h in range(2, 9):
        for dz in (-2, -1, 0, 1, 2):
            top = 8 - abs(dz) * 2
            if h <= top:
                p.put(-13, TOP + h, dz, LIGHT if (h, dz) == (6, 0) else pillar(BONE) if abs(dz) == 2 or h == top else B("polished_blackstone"))
    p.put(-13, TOP + 9, 0, slab("polished_blackstone"))
    p.put(-12, TOP + 2, 0, slab("polished_blackstone"))
    for dz in (-1, 1):
        p.put(-12, TOP + 2, dz, B("dark_prismarine"))
        p.put(-12, TOP + 3, dz, slab("dark_prismarine"))
        p.put(-13, TOP + 1, dz * 4, CARVED)
        p.put(-13, TOP + 2, dz * 4, BRAZIER)


def crown(p):
    """Over it all: claws of bone, closing on the orb. And between their feet what's left of a dome."""
    rng = p.rng
    for dx, dz, d, a in columns(9.5, CHAMBER_WALL):
        rise = 5.6 * (1 - (d / CHAMBER_WALL) ** 2) ** 0.8
        whole = math.sin(math.radians(a * 2 + 70)) * 1.6 + math.sin(math.radians(a * 5)) * 0.9 + rng.random() * 0.8
        if d < 13.8 - whole:
            continue
        y = EAVES + int(rise)
        for yy in (y - 1, y):
            if yy >= EAVES - 1 and rng.random() < 0.92:
                p.put(dx, yy, dz, p.mix((BRICK, 40), (CRACKED, 30), (ROTTEN, 15), (BLACK, 15)))
    for k, at in enumerate(CLAWS):
        ends = SNAPPED.get(k, 1.0)
        a = math.radians(at)
        for i in range(401):
            s = i / 400
            if s > ends:
                break
            y = TOP + 1 + s * (ORB_Y + 5 - TOP)
            r = 15.7 + 2.0 * math.sin(math.pi * min(1, s * 1.25)) - 11.6 * s ** 3.0
            thick = 1.5 - 0.85 * s
            cx, cz = math.cos(a) * r, math.sin(a) * r
            joint = abs((s * 7) % 1 - 0.5) > 0.42                # a knuckle every so often
            for dx in range(int(cx - 2) - 1, int(cx + 2) + 2):
                for dz in range(int(cz - 2) - 1, int(cz + 2) + 2):
                    for yy in range(int(y) - 1, int(y) + 2):
                        e = math.hypot(dx - cx, yy - y, dz - cz)
                        if e <= thick + (0.35 if joint else 0) and math.hypot(dx, dz) > (CHAMBER if yy < EAVES else 0):
                            p.put(dx, yy, dz, p.mix((BLACK, 3), (TRIM, 2)) if joint else pillar(BONE))
    n = int(ORB_R) + 1
    for dx in range(-n, n + 1):
        for dy in range(-n, n + 1):
            for dz in range(-n, n + 1):
                if math.hypot(dx, dy, dz) <= ORB_R:
                    p.put(dx, ORB_Y + dy, dz, LIGHT)


# ---- the way in ---------------------------------------------------------------------------------
# the skull over the door: # bone, o its eyes, - the dark of its nose (the lowest row five blocks up)
SKULL = ("..#####..", ".#######.", "#########", "#oo###oo#", "#oo#-#oo#", "####-####", ".#######.", ".##.#.##.", ".#..#..#.")


def entrance(p):
    rng = p.rng
    for dz in range(9, 17):                          # the passage
        for dx in range(-2, 3):
            p.put(dx, 0, dz, p.mix((COBBLE, 3), (MOSSY, 2)) if abs(dx) < 2 else p.mix(*DARK))
        for dx in range(-1, 2):
            for y in range(1, 5):
                if dz >= 10:
                    p.put(dx, y, dz, AIR)
    # the skull: two deep, on a backing of brick
    top = 5 + len(SKULL) - 1
    for j, row in enumerate(SKULL):
        y = top - j
        for i, ch in enumerate(row):
            dx = i - 4
            for dz in range(13, 16):
                if math.hypot(dx, dz) > WALL and not (abs(dx) < 2 and y < 5):
                    p.put(dx, y, dz, stone(p, y) if dz < 15 else B(AIR))
            if ch == "#":
                p.put(dx, y, 15, pillar(BONE) if rng.random() < 0.9 else MOSSY)
                if 1 <= j <= 5:
                    p.put(dx, y, 16, pillar(BONE, "x") if j == 2 and abs(dx) > 0 else AIR if j != 5 else pillar(BONE) if abs(dx) == 1 else AIR)
            elif ch == "o":
                p.put(dx, y, 14, LIGHT)
            elif ch == "-":
                p.put(dx, y, 14, B("black_concrete"))
    # its jaw: to either side of the way in, teeth up
    for dx in (-4, -3, -2, 2, 3, 4):
        for dz in (14, 15, 16):
            if math.hypot(dx, dz) > WALL:
                p.put(dx, 1, dz, pillar(BONE) if dz > 14 or abs(dx) > 2 else B("polished_blackstone_bricks"))
        for y in range(2, 5):
            p.put(dx, y, 14, stone(p, y))
            p.put(dx, y, 13, stone(p, y))
        if abs(dx) != 4:
            p.put(dx, 2, 16, slab("polished_blackstone") if abs(dx) == 2 else pillar(BONE))
            p.put(dx, 1, 16, pillar(BONE))
    p.put(0, 5, 12, TRIM)
    p.put(0, 4, 12, LANTERN)
    # the yard: a broken path, two braziers, graves, a dead tree on either side
    for dz in range(17, C + COURT + 1):
        for dx in range(-8, 9):
            for y in range(1, 9):
                if p.get(dx, y, dz) is None:
                    p.put(dx, y, dz, AIR)
            if abs(dx) > 1 and p.get(dx, 0, dz) is None:
                p.put(dx, 0, dz, p.mix((B("coarse_dirt"), 4), (B("podzol"), 3), (B("dirt_with_roots"), 2)))
        for dx in (-1, 0, 1):
            p.put(dx, 0, dz, p.mix((COBBLE, 5), (MOSSY, 4), (B("gravel"), 3), (B("coarse_dirt"), 2)))
    for dx in (-3, 3):
        for y, b in ((0, p.mix(*DARK)), (1, CARVED), (2, B("polished_blackstone")), (3, BRAZIER)):
            p.put(dx, y, 18, b)
    for dx, dz in ((-6, 19), (-4, 21), (-6, 23), (4, 21), (6, 23), (-3, 24), (4, 25)):
        p.put(dx, 0, dz, B("coarse_dirt"))
        p.put(dx, 0, dz + 1, B("soul_soil"))
        p.put(dx, 1, dz, p.mix((MOSSY, 2), (COBBLE, 1), (CRACKED, 1)))
        if rng.random() < 0.75:
            p.put(dx, 2, dz, slab(rng.choice(("mossy_cobblestone", "cobbled_deepslate"))))
    for dx, dz in ((-7, 21), (7, 20)):
        p.put(dx, 0, dz, B("dirt_with_roots"))
        tree(p, dx, 1, dz, 6, "dark_oak_wood")
    # rubble, where the wall came down
    for _ in range(46):
        a, r = rng.random() * 360, 15.6 + rng.random() * 2.6
        dx, dz = round(math.cos(math.radians(a)) * r), round(math.sin(math.radians(a)) * r)
        if apart(a, DOOR) > 26 and p.get(dx, 1, dz) is None:
            p.put(dx, 0, dz, p.mix((COBBLE, 1), (MOSSY, 1), (B("coarse_dirt"), 1)))
            p.put(dx, 1, dz, p.mix((MOSSY, 3), (BRICK, 2), (ROTTEN, 2), (slab("mossy_cobblestone"), 3), (slab("cobbled_deepslate"), 3)))


# nothing grows round a Dread Tower: what the generator would plant a spruce on, once the tower's up
# (any earth open to the sky, the way in and the last floor too), and the dead earth that's there instead
BARREN = {"minecraft:coarse_dirt": B("packed_mud"), "minecraft:podzol": B("soul_soil"), "minecraft:dirt_with_roots": B("gravel"),
          "minecraft:moss_block": MOSSY, "minecraft:muddy_mangrove_roots": ROOTS}
SMALL = re.compile(r":(air|web|deadbush|hanging_roots|pale_hanging_moss|.*_mushroom|.*carpet|.*candle)$")


def barren(p):
    top = {}
    for (x, y, z), (name, _) in p.cells.items():
        if not SMALL.search(name) and y > top.get((x, z), -1):
            top[x, z] = y
    for (x, z), y in top.items():
        name = p.cells[x, y, z][0]
        if name in BARREN:
            p.cells[x, y, z] = BARREN[name]


def build(seed=1366):
    p = Plan(seed, SIZE, C)
    shaft(p)
    rooms(p)
    chamber(p)
    stairs(p)
    furnish(p)
    crown(p)
    entrance(p)
    rot(p)
    barren(p)
    return p


# deep in the foot of the wall, away from the first stair: where the generator starts from
JIGSAW = (9, 0, 7)
# the snowy lands a tower can stand on (no slopes or peaks, no frozen seas, rivers or shores)
SNOW = {"any_of": [tag("ice_plains"), tag("ice"), tag("grove"), {"all_of": [tag("taiga"), tag("cold")]}]}


def main():
    p = build()
    palette = write(p, os.path.join(BP, "structures", "zt", "dread_tower.mcstructure"), JIGSAW)
    towerkit.worldgen(IDENT, [SNOW], 590317264, 24, 9, reach=116)
    print("dread tower written: %d x %d x %d, %d blocks, %d kinds" % (*SIZE, len(p.cells), len(palette)))


if __name__ == "__main__":
    main()
