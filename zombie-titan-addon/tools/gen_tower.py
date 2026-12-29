"""Builds the Dungeon Tower: the structure template the world generator places, and the files that
tell it where (tower.js runs what goes on inside):

  structures/zt/dungeon_tower.mcstructure     every block of it (little-endian NBT, as a
                                              structure block saves it)
  worldgen/structures, structure_sets, template_pools
                                              one tower in every 28 x 28 chunks or so, on dry
                                              land in the Overworld: /locate structure zt:dungeon_tower

A round tower 23 blocks across, like the Necromancer's own staff: black, with a glowing blue orb
floating at its tip. Four round rooms stand one over the other, eight blocks apart, and his
chamber fills the wider top. The wall round the rooms is four blocks thick and hollow: from each
room a stair winds up inside it, half round the tower, to the next; the way in from the room is
shut by a gate (zt:dungeon_gate) until that floor is cleared. In the middle of each floor lies
its rune (zt:dungeon_rune), eight blocks over the last one: that's all tower.js needs to know.

The game turns the tower at random, so nothing in it needs turning by a script, and it uses only
blocks whose look doesn't hang on their neighbours (no fences, bars, walls, stairs or panes) and
that hold no data of their own (no chests: a floor's chest appears when it's cleared).

    python3 tools/gen_tower.py
"""
import json
import math
import os
import struct

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
IDENT = "zt:dungeon_tower"
RUNE, GATE = "zt:dungeon_rune", "zt:dungeon_gate"

# ---- the plan (distances from the tower's middle, in blocks) --------------------------------
ROOM, INNER, HOLLOW, WALL = 7.5, 8.5, 10.5, 11.55     # a room, the wall round it, the stair, the outer wall
BASE, EDGE = 12.6, 13.55                              # the plinth and pilasters, and what juts out furthest
CHAMBER, CHAMBER_WALL = 11.5, 12.6                    # the top floor's room and its wall
STEP = 8                                              # from floor to floor
FLOORS = 5
TOP = STEP * (FLOORS - 1)                             # the top floor's floor
EAVES = TOP + 11                                      # where the roof starts
ROOF = 17                                             # how high it goes
ORB_Y = EAVES + ROOF + 6                              # the middle of the orb
C = 13                                                # the middle, in the template
COURT = 6                                             # the yard in front of the door
SIZE = (2 * C + 1, ORB_Y + 3, 2 * C + 1 + COURT)
# where the stair up from each floor starts (degrees: 0 east, 90 south, the door's side); it
# comes out half way round
STAIRS = (180, 90, 0, 270)
FLAT = 14                                             # its landings (degrees either side of its ends)

VOID = None
AIR = "air"


def B(name, **states):
    """A block and its states (minecraft's unless it says otherwise)."""
    return (name if ":" in name else "minecraft:" + name, tuple(sorted(states.items())))


def slab(kind, top=False):
    return B(kind + "_slab", **{"minecraft:vertical_half": "top" if top else "bottom"})


def pillar(kind, axis="y"):
    old = {"deprecated": 0} if kind in ("bone_block", "hay_block") else {}      # (a state these two still carry)
    return B(kind, pillar_axis=axis, **old)


LANTERN = B("soul_lantern", hanging=True)
LAMP = B("soul_lantern", hanging=False)


class Plan:
    def __init__(self, seed):
        self.cells = {}
        self.rng = np.random.default_rng(seed)

    def put(self, dx, y, dz, block):
        """Sets a block, by where it is from the tower's middle."""
        x, z = dx + C, dz + C
        if 0 <= x < SIZE[0] and 0 <= y < SIZE[1] and 0 <= z < SIZE[2]:
            self.cells[(x, y, z)] = B(AIR) if block == AIR else block

    def get(self, dx, y, dz):
        return self.cells.get((dx + C, y, dz + C))

    def is_air(self, dx, y, dz):
        b = self.get(dx, y, dz)
        return b is not None and b[0] == "minecraft:air"

    def mix(self, *weighted):
        """One of several blocks, by weight: mix((B('a'), 7), (B('b'), 1))"""
        total = sum(w for _, w in weighted)
        r = self.rng.random() * total
        for b, w in weighted:
            r -= w
            if r < 0:
                return b
        return weighted[0][0]


def columns(r0, r1):
    """The columns further than r0 from the middle, and no further than r1: (dx, dz, distance, degrees)."""
    n = int(r1) + 1
    out = []
    for dx in range(-n, n + 1):
        for dz in range(-n, n + 1):
            d = math.hypot(dx, dz)
            if (d > r0 or (r0 < 0)) and d <= r1:
                out.append((dx, dz, d, math.degrees(math.atan2(dz, dx)) % 360))
    return out


def turn(a, b):
    """How far round from b to a (degrees, 0 to 360)."""
    return (a - b) % 360


def apart(a, b):
    t = turn(a, b)
    return min(t, 360 - t)


# ---- stone ----------------------------------------------------------------------------------
BRICKS = ((B("deepslate_bricks"), 74), (B("cracked_deepslate_bricks"), 12), (B("deepslate_tiles"), 7), (B("cobbled_deepslate"), 7))
DARK = ((B("polished_blackstone_bricks"), 74), (B("cracked_polished_blackstone_bricks"), 16), (B("blackstone"), 10))
TILES = ((B("deepslate_tiles"), 80), (B("cracked_deepslate_tiles"), 20))
TRIM = B("polished_blackstone")
CARVED = B("chiseled_polished_blackstone")


def shaft(p):
    """The outside of the tower and the thick wall, solid (the stairs are cut into it after)."""
    for y in range(0, TOP + 1):
        for dx, dz, d, a in columns(ROOM, WALL):
            if d > HOLLOW:
                b = p.mix(*BRICKS)
            elif d > INNER:
                b = B("cobbled_deepslate")
            else:
                b = p.mix(*BRICKS)
            p.put(dx, y, dz, b)
    # the plinth, and flagstones round it
    for dx, dz, d, a in columns(WALL, EDGE):
        p.put(dx, 0, dz, p.mix(*DARK))
        if d <= BASE:
            p.put(dx, 1, dz, p.mix(*DARK))
            p.put(dx, 2, dz, p.mix(*DARK))
            p.put(dx, 3, dz, slab("polished_blackstone_brick"))
    # ledges level with each floor, and pilasters between them
    for dx, dz, d, a in columns(WALL, BASE):
        for f in (1, 2, 3):
            p.put(dx, f * STEP, dz, slab("polished_blackstone_brick", top=True))
        nearest = min(apart(a, 22.5 + 45 * i) for i in range(8))
        if math.radians(nearest) * d <= 0.95:
            for y in range(3, TOP - 3):
                p.put(dx, y, dz, CARVED if y % STEP == 0 else pillar("polished_basalt"))
    # the corbels under the chamber
    for dx, dz, d, a in columns(WALL, EDGE):
        if d <= BASE:
            if int(a / 7.5) % 2 == 0:
                p.put(dx, TOP - 3, dz, slab("polished_blackstone_brick", top=True))
                p.put(dx, TOP - 2, dz, p.mix(*DARK))
            else:
                p.put(dx, TOP - 2, dz, slab("polished_blackstone_brick", top=True))
            p.put(dx, TOP - 1, dz, p.mix(*DARK))
        else:
            p.put(dx, TOP - 1, dz, slab("polished_blackstone_brick", top=True))
            p.put(dx, TOP, dz, p.mix(*DARK))


# ---- the rooms' floors and walls ------------------------------------------------------------
def floor_pattern(p, f, dx, dz, d, a):
    """What a room's floor is made of, by floor: rings round the rune, and lines to the wall."""
    near = max(abs(dx), abs(dz)) == 1
    ring = 4.6 < d <= 5.6
    line = (dx == 0 or dz == 0) and d < 4.6
    if f == 0:
        if near or ring:
            return B("polished_deepslate")
        return p.mix((B("deepslate_tiles"), 60), (B("cracked_deepslate_tiles"), 25), (B("cobbled_deepslate"), 15))
    if f == 1:
        if near:
            return B("chiseled_deepslate")
        if ring:
            return p.mix((B("polished_deepslate"), 70), (B("soul_soil"), 30))
        return p.mix((B("cobbled_deepslate"), 45), (B("soul_soil"), 25), (B("deepslate_tiles"), 30))
    if f == 2:
        if near or line:
            return TRIM
        if ring:
            return B("chiseled_deepslate")
        return p.mix((B("polished_tuff"), 70), (B("tuff_bricks"), 30))
    if near or ring:
        return CARVED if near else TRIM
    return p.mix((B("deepslate_tiles"), 85), (B("cracked_deepslate_tiles"), 15)) if not line else B("crying_obsidian")


def rooms(p):
    for f in range(FLOORS - 1):
        y0 = f * STEP
        for dx, dz, d, a in columns(-1, ROOM):
            p.put(dx, y0, dz, floor_pattern(p, f, dx, dz, d, a))
            for y in range(y0 + 1, y0 + STEP):
                p.put(dx, y, dz, AIR)
        walls(p, f)
        p.put(0, y0, 0, B(RUNE, **{"zt:floor": f, "zt:phase": 0}))
    # the ceiling over the last of them is the chamber's floor (below)


def walls(p, f):
    y0 = f * STEP
    for dx, dz, d, a in columns(ROOM, INNER):
        for y in range(y0 + 1, y0 + STEP):
            h = y - y0
            if h == 7:
                b = B("polished_deepslate")
            elif f == 1 and h in (2, 3, 5) and int(a / 11.25) % 3 == 1:
                b = pillar("bone_block")          # the crypt's niches, full of bones
            elif f == 2:
                b = p.mix((B("tuff_bricks"), 75), (B("polished_tuff"), 15), (B("cobbled_deepslate"), 10)) if h != 4 else B("polished_blackstone")
            elif f == 3 and h <= 5:
                b = B("dark_oak_planks") if h == 3 or int(a / 15) % 3 == 0 else B("bookshelf")
            else:
                b = p.mix(*BRICKS)
            p.put(dx, y, dz, b)


# ---- the stairs in the wall ------------------------------------------------------------------
def stair_height(a, start):
    """How far up a stair has come at an angle, in half blocks (None: not there)."""
    t = turn(a, start)
    if t > 270:
        t -= 360
    if t < -10.5 or t > 190.5:
        return None
    rise = min(1.0, max(0.0, (t - FLAT) / (180 - 2 * FLAT)))
    return int(rise * STEP * 2 + 0.5) / 2


def stairs(p):
    """Cuts each stair out of the wall: a slope of slabs and blocks two wide, four high, lit by
    soul lanterns, with a slit of blue glass looking out every thirty degrees."""
    for f, start in enumerate(STAIRS):
        y0 = f * STEP
        for dx, dz, d, a in columns(INNER, HOLLOW):
            h = stair_height(a, start)
            if h is None:
                continue
            feet = y0 + 1 + int(h)                  # the first cell above the full blocks
            for y in range(y0 + (0 if f else 1), feet):
                p.put(dx, y, dz, B("polished_deepslate") if y == feet - 1 else p.mix(*BRICKS))
            for y in range(feet, feet + 4 + (1 if h % 1 else 0)):
                p.put(dx, y, dz, AIR)
            if h % 1:
                p.put(dx, feet, dz, slab("polished_deepslate"))
        # the ways in and out of the room: three wide, three high
        for at, up, block in ((start, 0, B(GATE)), (start + 180, STEP, B(AIR))):
            ux, uz = round(math.cos(math.radians(at))), round(math.sin(math.radians(at)))
            for s in (-1, 0, 1):
                for h in range(1, 4):
                    x, z = ux * 8 - uz * s, uz * 8 + ux * s
                    if y0 + up < TOP:
                        p.put(x, y0 + up + h, z, block)
            if y0 + up < TOP:
                for s in (-2, 2):
                    for h in range(1, 4):
                        p.put(ux * 8 - uz * s, y0 + up + h, uz * 8 + ux * s, TRIM)
                for s in range(-2, 3):
                    p.put(ux * 8 - uz * s, y0 + up + 4, uz * 8 + ux * s, CARVED if s == 0 else TRIM)
        # lanterns and windows
        for t in range(15, 181, 30):
            a = math.radians(start + t)
            h = stair_height(start + t, start)
            feet = y0 + 1 + int(h)
            lx, lz = round(math.cos(a) * 9.5), round(math.sin(a) * 9.5)
            top = feet + 3 + (1 if h % 1 else 0)
            if top < TOP and p.is_air(lx, top, lz):
                p.put(lx, top, lz, LANTERN)
            wx, wz = round(math.cos(a) * 11), round(math.sin(a) * 11)
            for y in (feet + 1, feet + 2):
                b = p.get(wx, y, wz)
                if b and y < TOP - 1:
                    p.put(wx, y, wz, B("blue_stained_glass"))


# ---- what stands in the rooms ----------------------------------------------------------------
class Side:
    """A stretch of a room's wall, seen from the middle: `along` it (0 its middle), how far `out`
    from it (0 against the wall), and height over the floor."""

    def __init__(self, p, f, angle):
        self.p, self.y0 = p, f * STEP
        self.ux, self.uz = round(math.cos(math.radians(angle))), round(math.sin(math.radians(angle)))

    def put(self, along, out, h, block):
        x = self.ux * (7 - out) - self.uz * along
        z = self.uz * (7 - out) + self.ux * along
        if math.hypot(x, z) <= ROOM:
            self.p.put(x, self.y0 + h, z, block)

    def fill(self, a0, a1, o0, o1, h0, h1, block):
        for a in range(a0, a1 + 1):
            for o in range(o0, o1 + 1):
                for h in range(h0, h1 + 1):
                    self.put(a, o, h, block)

    @property
    def axis(self):
        """The pillar axis that runs along the wall."""
        return "z" if self.ux else "x"


def way_in(f):
    """The side a floor is come in by: the door, or where the stair up to it comes out."""
    return 90 if f == 0 else (STAIRS[f - 1] + 180) % 360


def free_sides(f):
    """The two sides of a room without a doorway: where its furniture goes."""
    return [a for a in (0, 90, 180, 270) if a not in (way_in(f), STAIRS[f])]


def candles(n, color="blue"):
    return B(color + "_candle", candles=n - 1, lit=True)


def furnish(p):
    # four engaged pillars in every room, a lantern hung before each
    for f in range(FLOORS - 1):
        y0 = f * STEP
        for sx in (-1, 1):
            for sz in (-1, 1):
                for h in range(1, STEP):
                    p.put(5 * sx, y0 + h, 5 * sz, CARVED if h in (1, 6) else TRIM if h == 7 else pillar("polished_basalt"))
                p.put(4 * sx, y0 + 7, 4 * sz, TRIM)
                p.put(4 * sx, y0 + 6, 4 * sz, LANTERN)
        # a lantern by each way in and out
        for at in (STAIRS[f], way_in(f)):
            ux, uz = round(math.cos(math.radians(at))), round(math.sin(math.radians(at)))
            for s in (-3, 3):
                p.put(ux * 6 - uz * s, y0 + 7, uz * 6 + ux * s, TRIM)
                p.put(ux * 6 - uz * s, y0 + 6, uz * 6 + ux * s, LANTERN)
    web = B("web")
    oak, plank = lambda axis: pillar("dark_oak_log", axis), B("dark_oak_planks")

    # ---- the guardroom: bunks along one wall, a table and stores along another
    bunks, stores = free_sides(0)
    s = Side(p, 0, bunks)
    for a in (-2, 2):
        s.put(a, 0, 1, plank)
        s.put(a, 1, 1, plank)
        s.put(a, 0, 2, B("gray_carpet"))
        s.put(a, 1, 2, B("gray_carpet"))
    for a in (-1, 1):
        for h in range(1, 5):
            s.put(a, 0, h, oak("y"))
    s.fill(-2, 2, 0, 1, 5, 5, slab("dark_oak"))
    s.put(0, 1, 4, LANTERN)
    s.put(0, 0, 1, pillar("hay_block"))
    s.put(-3, 1, 5, web)
    s.put(4, 1, 1, web)
    s = Side(p, 0, stores)
    s.fill(-1, 1, 1, 1, 1, 1, slab("dark_oak", top=True))
    s.put(-1, 1, 2, candles(3))
    s.put(1, 1, 2, candles(1))
    s.put(-3, 1, 1, pillar("hay_block"))
    s.put(-3, 1, 2, pillar("hay_block", s.axis))
    s.put(3, 1, 1, B("smithing_table"))
    s.put(2, 0, 1, B("crafting_table"))
    s.put(-2, 0, 6, web)
    s.put(0, 0, 1, plank)
    s.put(0, 0, 2, B("light_gray_candle", candles=1, lit=True))

    # ---- the crypt: two tombs on each side, one broken open
    for angle, broken in zip(free_sides(1), (-2, 2)):
        s = Side(p, 1, angle)
        for a in (-2, 2):
            for o in (0, 1, 2):
                s.put(a, o, 1, B("polished_blackstone") if o != 1 else CARVED)
                s.put(a, o, 2, slab("polished_blackstone"))
            if a == broken:
                s.put(a, 1, 1, pillar("bone_block", "x" if s.ux else "z"))
                s.put(a, 1, 2, AIR)
                s.put(a, 2, 2, AIR)
                s.put(0, 2, 1, slab("polished_blackstone"))
        s.put(0, 0, 1, pillar("bone_block"))
        s.put(0, 0, 2, candles(4, "black"))
        s.put(-4, 1, 1, web)
        s.put(3, 1, 5, web)
        s.put(4, 1, 6, web)

    # ---- the armory: forges, ingots and anvils
    for k, angle in enumerate(free_sides(2)):
        s = Side(p, 2, angle)
        s.fill(-2, 2, 0, 0, 1, 1, B("polished_blackstone"))
        s.put(-2, 0, 2, B("raw_iron_block") if k else B("coal_block"))
        s.put(-1, 0, 2, B("coal_block") if k else B("raw_iron_block"))
        s.put(-2, 0, 3, B("coal_block"))
        s.put(1, 0, 2, candles(4))
        s.put(2, 0, 2, B("smithing_table"))
        s.put(0, 1, 1, B("damaged_anvil" if k else "anvil", **{"minecraft:cardinal_direction": "east" if s.ux == 0 else "south"}))
        s.put(-3, 1, 1, B("polished_blackstone"))
        s.put(-3, 1, 2, slab("polished_blackstone"))
        s.put(3, 1, 1, B("coal_block"))
        s.put(3, 2, 1, slab("cobbled_deepslate"))

    # ---- the library: books to the ceiling, a reading table
    for angle in free_sides(3):
        s = Side(p, 3, angle)
        for a in (-2, 2):
            s.fill(a, a, 0, 0, 1, 4, B("bookshelf"))
            s.put(a, 0, 5, slab("dark_oak"))
        s.fill(-1, 1, 1, 1, 1, 1, slab("dark_oak", top=True))
        s.put(-1, 1, 2, candles(2, "purple"))
        s.put(1, 1, 2, candles(4, "blue"))
        s.put(-3, 1, 1, B("bookshelf"))
        s.put(-3, 1, 2, candles(3, "light_blue"))
        s.put(3, 1, 1, B("crying_obsidian"))
        s.put(3, 1, 2, B("amethyst_block"))
        s.put(0, 0, 6, web)


# ---- the Necromancer's chamber ---------------------------------------------------------------
def slot(a):
    """Whether the last stair comes up through the chamber's floor at an angle."""
    h = stair_height(a, STAIRS[-1])
    return h is not None and h + 1 + 4 > STEP


def chamber(p):
    def star(dx, dz):
        """An eight-pointed star round the rune: a square, and another set on its corner."""
        return max(abs(dx), abs(dz)) == 4 or abs(dx) + abs(dz) == 6
    for dx, dz, d, a in columns(-1, CHAMBER):
        stairwell = INNER < d <= HOLLOW and slot(a)
        if not stairwell:
            tip = (abs(dx), abs(dz)) in ((6, 0), (0, 6), (4, 4))
            if max(abs(dx), abs(dz)) == 1:
                b = CARVED
            elif tip:
                b = B("sea_lantern")
            elif star(dx, dz):
                b = B("crying_obsidian")
            elif 6.6 < d <= 7.5:
                b = TRIM
            else:
                b = p.mix(*TILES)
            p.put(dx, TOP, dz, b)
        for y in range(TOP + 1, EAVES + ROOF - 2):
            if not (stairwell and p.get(dx, y, dz) is not None and not p.is_air(dx, y, dz) and y == TOP):
                p.put(dx, y, dz, AIR)
        # a low wall along the open side of the stairs
        if ROOM < d <= INNER and slot(a) and turn(a, STAIRS[-1]) < 165:
            p.put(dx, TOP + 1, dz, slab("polished_blackstone_brick") if int(a / 7) % 2 else B("polished_blackstone_bricks"))
    p.put(0, TOP, 0, B(RUNE, **{"zt:floor": FLOORS - 1, "zt:phase": 0}))
    # its wall, and tall pointed windows of blue glass
    for dx, dz, d, a in columns(CHAMBER, CHAMBER_WALL):
        for y in range(TOP, EAVES):
            p.put(dx, y, dz, p.mix(*DARK) if y in (TOP, TOP + 1, EAVES - 1) else p.mix(*BRICKS))
        off = min(apart(a, 45 * i) for i in range(8))
        across = math.radians(off) * d
        if across <= 1.35:
            for y in range(TOP + 3, TOP + (9 if across > 0.6 else 10)):
                p.put(dx, y, dz, B("light_blue_stained_glass") if across <= 0.6 and y in (TOP + 5, TOP + 7) else B("blue_stained_glass"))
        elif across <= 2.4:
            p.put(dx, TOP + 2, dz, TRIM)
            p.put(dx, TOP + 9, dz, TRIM)
    # pillars, with a lantern on either side
    for sx, sz in ((7, 3), (3, 7), (-3, 7), (-7, 3), (-7, -3), (-3, -7), (3, -7), (7, -3)):
        for y in range(TOP + 1, EAVES + 1):
            h = y - TOP
            p.put(sx, y, sz, CARVED if h in (1, 9) else pillar("polished_basalt"))
        inx, inz = (int(math.copysign(1, sx)), 0) if abs(sx) > abs(sz) else (0, int(math.copysign(1, sz)))
        p.put(sx - inx, TOP + 8, sz - inz, slab("polished_blackstone_brick", top=True))
        p.put(sx - inx, TOP + 7, sz - inz, LANTERN)
        # ribs from each pillar to the wall, under the eaves
        for k in range(1, 5):
            if math.hypot(sx + inx * k, sz + inz * k) <= CHAMBER:
                p.put(sx + inx * k, EAVES - 1, sz + inz * k, slab("polished_blackstone_brick", top=True))
    # the rim the pillars carry
    for dx, dz, d, a in columns(6.9, 8.0):
        p.put(dx, EAVES, dz, TRIM)
    # his throne, facing the stairs across the room, between two bowls of soul fire
    for dx in range(-2, 3):
        for dz in (-11, -10, -9):
            if math.hypot(dx, dz) <= CHAMBER:
                p.put(dx, TOP + 1, dz, slab("polished_blackstone_brick") if dz == -9 or abs(dx) == 2 else B("polished_blackstone_bricks"))
    for h in range(2, 7):
        p.put(0, TOP + h, -11, CARVED if h == 6 else B("polished_blackstone"))
        if h < 6:
            for dx in (-1, 1):
                p.put(dx, TOP + h, -11, B("polished_blackstone_bricks") if h < 5 else slab("polished_blackstone_brick"))
    p.put(0, TOP + 2, -10, slab("polished_blackstone"))
    for dx in (-1, 1):
        p.put(dx, TOP + 2, -10, slab("polished_blackstone_brick", top=True))
    for dx in (-3, 3):
        p.put(dx, TOP + 1, -10, CARVED)
        p.put(dx, TOP + 2, -10, B("soul_sand"))
        p.put(dx, TOP + 3, -10, B("soul_fire", age=0))
    # a ring of low steps round the rune: he stands within it
    for dx, dz, d, a in columns(3.3, 4.3):
        p.put(dx, TOP + 1, dz, slab("polished_blackstone"))
    for dx, dz in ((3, 3), (3, -3), (-3, 3), (-3, -3)):
        p.put(dx, TOP + 1, dz, candles(4, "blue"))
    # books and bones against the west wall
    for dx, dz, h in ((-10, -4, 3), (-10, -5, 2), (-9, -6, 3), (-10, 4, 2), (-10, 5, 3), (-9, 6, 1)):
        if math.hypot(dx, dz) <= CHAMBER:
            for y in range(1, h + 1):
                p.put(dx, TOP + y, dz, B("bookshelf") if dz < 0 else pillar("bone_block"))
    p.put(-9, TOP + 2, 6, candles(3, "black"))


def roof(p):
    # the parapet
    for dx, dz, d, a in columns(CHAMBER_WALL, EDGE):
        p.put(dx, EAVES - 1, dz, slab("polished_blackstone_brick", top=True))
        p.put(dx, EAVES, dz, p.mix(*DARK))
        if int(a / 9) % 2 == 0:
            p.put(dx, EAVES + 1, dz, p.mix(*DARK))
            p.put(dx, EAVES + 2, dz, slab("polished_blackstone_brick"))
    # a steep cone, ribbed
    for i in range(ROOF):
        y = EAVES + i
        r = 1.45 + (CHAMBER_WALL - 1.45) * (1 - i / (ROOF - 1)) ** 1.18
        inner = 1.45 + (CHAMBER_WALL - 1.45) * max(0.0, 1 - (i + 1) / (ROOF - 1)) ** 1.18
        for dx, dz, d, a in columns(-1, r):
            if d <= min(r - 1.35, inner - 0.35) and i < ROOF - 3:
                if d <= CHAMBER and not (6.9 < d <= 8.0 and i == 0) and p.get(dx, y, dz) is None:
                    p.put(dx, y, dz, AIR)
                continue
            rib = min(apart(a, 45 * k) for k in range(8))
            if math.radians(rib) * d <= 0.62 and d > 1.5:
                b = TRIM
            elif i in (5, 10):
                b = B("polished_deepslate")
            else:
                b = p.mix(*TILES)
            p.put(dx, y, dz, b)
    # like the head of a staff: claws round a floating orb
    tip = EAVES + ROOF
    for y in (tip, tip + 1):
        for dx, dz, d, a in columns(-1, 1.1):
            p.put(dx, y, dz, p.mix(*DARK))
    p.put(0, tip + 2, 0, CARVED)
    for ux, uz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        for r, y in ((1, tip + 2), (2, tip + 2), (3, tip + 3), (3, tip + 4), (3, tip + 5), (3, tip + 6)):
            p.put(ux * r, y, uz * r, B("polished_blackstone"))
        p.put(ux * 3, tip + 7, uz * 3, slab("polished_blackstone"))
        p.put(ux * 2, tip + 1, uz * 2, slab("polished_blackstone", top=True))
    for dx in range(-2, 3):
        for dy in range(-2, 3):
            for dz in range(-2, 3):
                d = math.hypot(dx, dy, dz)
                if d <= 1.2:
                    p.put(dx, ORB_Y + dy, dz, B("sea_lantern"))
                elif d <= 2.05:
                    p.put(dx, ORB_Y + dy, dz, B("light_blue_stained_glass") if d <= 1.5 else B("blue_stained_glass"))


# ---- the way in ------------------------------------------------------------------------------
def entrance(p):
    for dz in range(7, C + COURT + 1):
        inside = dz <= 13
        for dx in range(-2, 3):
            if inside:
                p.put(dx, 0, dz, B("polished_deepslate") if abs(dx) < 2 else p.mix(*DARK))
        for dx in range(-1, 2):
            for y in range(1, 5):
                if inside and dz >= 8:
                    p.put(dx, y, dz, AIR)
        if 8 <= dz <= 13:
            p.put(0, 5, dz, AIR)
            if dz >= 12:                            # the porch stands out from the wall
                for y in range(1, 6):
                    for dx in (-2, 2):
                        p.put(dx, y, dz, CARVED if y in (1, 5) else pillar("polished_basalt"))
                for dx in (-1, 1):
                    p.put(dx, 5, dz, TRIM)
                for dx in range(-2, 3):
                    p.put(dx, 6, dz, CARVED if dx == 0 else TRIM)
                    p.put(dx, 7, dz, slab("polished_blackstone") if abs(dx) == 2 else TRIM if dx else CARVED)
                p.put(0, 8, dz, slab("polished_blackstone"))
    p.put(0, 5, 9, LANTERN)
    # the yard: a path, two lamps, and graves on either side (and nothing of the hill in the way)
    for dz in range(14, C + COURT + 1):
        for dx in range(-6, 7):
            for y in range(1, 7):
                p.put(dx, y, dz, AIR)
        for dx in (-1, 0, 1):
            p.put(dx, 0, dz, p.mix((B("cobbled_deepslate"), 60), (B("deepslate_tiles"), 20), (B("gravel"), 20)))
    for dx in (-3, 3):
        p.put(dx, 0, 14, p.mix(*DARK))
        for y, b in ((1, CARVED), (2, B("polished_blackstone")), (3, LAMP)):
            p.put(dx, y, 14, b)
    for dx, dz in ((-5, 14), (-5, 17), (5, 14), (5, 17), (-3, 17), (3, 17)):
        p.put(dx, 0, dz, B("coarse_dirt"))
        p.put(dx, 0, dz + 1, B("coarse_dirt"))
        p.put(dx, 1, dz, p.mix((B("cobbled_deepslate"), 1), (B("polished_deepslate"), 1)))
        p.put(dx, 2, dz, slab("cobbled_deepslate"))


def build(seed=1312):
    p = Plan(seed)
    shaft(p)
    rooms(p)
    chamber(p)
    stairs(p)
    furnish(p)
    roof(p)
    entrance(p)
    return p


# ---- writing it down -------------------------------------------------------------------------
# little-endian NBT: (tag, how it's packed)
BYTE, INT, STRING, LIST, COMPOUND = 1, 3, 8, 9, 10
# the game brings a block's name and states up to date from the version a template was saved in
VERSION = (1 << 24) | (21 << 16) | (90 << 8) | 3


def text(s):
    b = s.encode("utf-8")
    return struct.pack("<H", len(b)) + b


def named(tag, name, payload):
    return struct.pack("<B", tag) + text(name) + payload


def compound(*entries):
    return b"".join(entries) + b"\0"


def listed(tag, payloads):
    return struct.pack("<Bi", tag if payloads else 0, len(payloads)) + b"".join(payloads)


def ints(values):
    return struct.pack("<Bi", INT, len(values)) + np.asarray(values, "<i4").tobytes()


def states_nbt(states):
    out = []
    for k, v in states:
        if isinstance(v, bool):
            out.append(named(BYTE, k, struct.pack("<b", int(v))))
        elif isinstance(v, int):
            out.append(named(INT, k, struct.pack("<i", v)))
        else:
            out.append(named(STRING, k, text(v)))
    return compound(*out)


def jigsaw_data(x, y, z):
    """The data of a jigsaw block that joins nothing, and turns into the stone round it."""
    strings = {"id": "JigsawBlock", "name": "minecraft:empty", "target": "minecraft:empty", "target_pool": "minecraft:empty",
               "final_state": "minecraft:cobbled_deepslate", "joint": "rollable"}
    entries = [named(STRING, k, text(v)) for k, v in strings.items()]
    entries += [named(INT, k, struct.pack("<i", v)) for k, v in (("x", x), ("y", y), ("z", z), ("placement_priority", 0), ("selection_priority", 0))]
    entries.append(named(BYTE, "isMovable", b"\1"))
    return compound(*entries)


# deep in the foot of the wall, away from the first stair: the generator starts from a jigsaw
# block where a template has one, as all the game's own do
JIGSAW = (7, 0, 6)


def write(p, path):
    p.put(*JIGSAW, B("jigsaw", facing_direction=1, rotation=0))
    sx, sy, sz = SIZE
    palette, index = [], {}
    grid = np.full((sx, sy, sz), -1, "<i4")          # -1: leaves what's there
    for (x, y, z), b in sorted(p.cells.items()):
        if b not in index:
            index[b] = len(palette)
            palette.append(b)
        grid[x, y, z] = index[b]
    jx, jy, jz = JIGSAW[0] + C, JIGSAW[1], JIGSAW[2] + C
    at = (jx * sy + jy) * sz + jz
    entries = [compound(named(STRING, "name", text(name)), named(COMPOUND, "states", states_nbt(states)),
                        named(INT, "version", struct.pack("<i", VERSION))) for name, states in palette]
    data = compound(named(COMPOUND, str(at), compound(named(COMPOUND, "block_entity_data", jigsaw_data(jx, jy, jz)))))
    structure = compound(
        named(LIST, "block_indices", listed(LIST, [ints(grid.ravel()), ints(np.full(grid.size, -1, "<i4"))])),
        named(LIST, "entities", listed(COMPOUND, [])),
        named(COMPOUND, "palette", compound(named(COMPOUND, "default", compound(
            named(LIST, "block_palette", listed(COMPOUND, entries)),
            named(COMPOUND, "block_position_data", data))))))
    root = named(COMPOUND, "", compound(
        named(INT, "format_version", struct.pack("<i", 1)),
        named(LIST, "size", ints(SIZE)),
        named(COMPOUND, "structure", structure),
        named(LIST, "structure_world_origin", ints((0, 0, 0)))))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(root)
    return palette


# ---- where towers stand ----------------------------------------------------------------------
# dry, fairly level land (each biome's own tags): no seas, rivers, shores, swamps or bare peaks
LAND = ("plains", "forest", "flower_forest", "taiga", "savanna", "desert", "ice_plains", "jungle", "mesa",
        "meadow", "cherry_grove", "pale_garden")


def dump(rel, data):
    path = os.path.join(BP, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, indent="\t")
        f.write("\n")


def worldgen():
    fmt = "1.21.20"
    dump("worldgen/structures/dungeon_tower.json", {"format_version": fmt, "minecraft:jigsaw": {
        "description": {"identifier": IDENT},
        "biome_filters": [{"any_of": [{"test": "has_biome_tag", "operator": "==", "value": t} for t in LAND]}],
        "step": "surface_structures",
        "terrain_adaptation": "beard_thin",
        "start_pool": IDENT,
        "max_depth": 1,
        # (a number, not {horizontal, vertical}: every version that has jigsaw structures reads that)
        "max_distance_from_center": 80,
        "start_height": {"type": "constant", "value": {"absolute": 0}},
        "heightmap_projection": "world_surface",
        "liquid_settings": "ignore_waterlogging",
    }})
    dump("worldgen/structure_sets/dungeon_tower.json", {"format_version": fmt, "minecraft:structure_set": {
        "description": {"identifier": IDENT},
        "placement": {"type": "minecraft:random_spread", "salt": 418230597, "separation": 10, "spacing": 28, "spread_type": "linear"},
        "structures": [{"structure": IDENT, "weight": 1}],
    }})
    dump("worldgen/template_pools/dungeon_tower.json", {"format_version": fmt, "minecraft:template_pool": {
        "description": {"identifier": IDENT},
        "elements": [{"element": {"element_type": "minecraft:single_pool_element", "location": "zt/dungeon_tower", "projection": "rigid"},
                      "weight": 1}],
    }})


def main():
    p = build()
    palette = write(p, os.path.join(BP, "structures", "zt", "dungeon_tower.mcstructure"))
    worldgen()
    print("dungeon tower written: %d x %d x %d, %d blocks, %d kinds" % (*SIZE, len(p.cells), len(palette)))


if __name__ == "__main__":
    main()
