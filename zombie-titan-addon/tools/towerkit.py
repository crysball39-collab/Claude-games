"""What the round towers are built with (gen_tower.py: the Dungeon Tower; gen_dread.py: the Dread
Tower): a plan to set blocks in, circles, the stair that winds up inside a wall, and writing it all
down as a structure file the world generator can place.

A tower stands on its middle column, the door to the south. The game turns it at random when it
places it, so towers use only blocks whose look doesn't hang on their neighbours (no fences, bars,
walls or panes, no stair blocks) and none that hold data of their own (no chests).
"""
import json
import math
import os
import struct

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
AIR = "air"
FLAT = 14                                             # a stair's landings (degrees either side of its ends)


# ---- blocks ----------------------------------------------------------------------------------
def B(name, **states):
    """A block and its states (minecraft's unless it says otherwise)."""
    return (name if ":" in name else "minecraft:" + name, tuple(sorted(states.items())))


def slab(kind, top=False):
    return B(kind + "_slab", **{"minecraft:vertical_half": "top" if top else "bottom"})


def pillar(kind, axis="y"):
    old = {"deprecated": 0} if kind in ("bone_block", "hay_block") else {}      # (a state these two still carry)
    return B(kind, pillar_axis=axis, **old)


def candles(n, color="blue"):
    return B(color + "_candle", candles=n - 1, lit=True)


class Plan:
    """The blocks of a tower, set by where they are from its middle."""

    def __init__(self, seed, size, c):
        self.cells = {}
        self.size, self.c = size, c
        self.rng = np.random.default_rng(seed)

    def put(self, dx, y, dz, block):
        x, z = dx + self.c, dz + self.c
        if 0 <= x < self.size[0] and 0 <= y < self.size[1] and 0 <= z < self.size[2]:
            self.cells[(x, y, z)] = B(AIR) if block == AIR else block

    def get(self, dx, y, dz):
        return self.cells.get((dx + self.c, y, dz + self.c))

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


# ---- circles ---------------------------------------------------------------------------------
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


def stair_height(a, start, step):
    """How far up a stair has come at an angle, in half blocks (None: not there). It starts at an
    angle, and comes out a floor higher, half way round."""
    t = turn(a, start)
    if t > 270:
        t -= 360
    if t < -10.5 or t > 190.5:
        return None
    rise = min(1.0, max(0.0, (t - FLAT) / (180 - 2 * FLAT)))
    return int(rise * step * 2 + 0.5) / 2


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


def jigsaw_data(x, y, z, final):
    """The data of a jigsaw block that joins nothing, and turns into the stone round it."""
    strings = {"id": "JigsawBlock", "name": "minecraft:empty", "target": "minecraft:empty", "target_pool": "minecraft:empty",
               "final_state": final, "joint": "rollable"}
    entries = [named(STRING, k, text(v)) for k, v in strings.items()]
    entries += [named(INT, k, struct.pack("<i", v)) for k, v in (("x", x), ("y", y), ("z", z), ("placement_priority", 0), ("selection_priority", 0))]
    entries.append(named(BYTE, "isMovable", b"\1"))
    return compound(*entries)


def write(p, path, jigsaw, final="minecraft:cobbled_deepslate"):
    """Writes a plan as a structure file. jigsaw: where its jigsaw block goes, deep in a wall (the
    generator starts from one where a template has one, as all the game's own do); final: the stone
    that one turns into. Without one (None) it's a structure for scripts to set down."""
    if jigsaw:
        p.put(*jigsaw, B("jigsaw", facing_direction=1, rotation=0))
    sx, sy, sz = p.size
    palette, index = [], {}
    grid = np.full((sx, sy, sz), -1, "<i4")          # -1: leaves what's there
    for (x, y, z), b in sorted(p.cells.items()):
        if b not in index:
            index[b] = len(palette)
            palette.append(b)
        grid[x, y, z] = index[b]
    entries = [compound(named(STRING, "name", text(name)), named(COMPOUND, "states", states_nbt(states)),
                        named(INT, "version", struct.pack("<i", VERSION))) for name, states in palette]
    data = compound()
    if jigsaw:
        jx, jy, jz = jigsaw[0] + p.c, jigsaw[1], jigsaw[2] + p.c
        data = compound(named(COMPOUND, str((jx * sy + jy) * sz + jz), compound(named(COMPOUND, "block_entity_data", jigsaw_data(jx, jy, jz, final)))))
    structure = compound(
        named(LIST, "block_indices", listed(LIST, [ints(grid.ravel()), ints(np.full(grid.size, -1, "<i4"))])),
        named(LIST, "entities", listed(COMPOUND, [])),
        named(COMPOUND, "palette", compound(named(COMPOUND, "default", compound(
            named(LIST, "block_palette", listed(COMPOUND, entries)),
            named(COMPOUND, "block_position_data", data))))))
    root = named(COMPOUND, "", compound(
        named(INT, "format_version", struct.pack("<i", 1)),
        named(LIST, "size", ints(p.size)),
        named(COMPOUND, "structure", structure),
        named(LIST, "structure_world_origin", ints((0, 0, 0)))))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(root)
    return palette


# ---- where towers stand ----------------------------------------------------------------------
def dump(rel, data):
    path = os.path.join(BP, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, indent="\t")
        f.write("\n")


def tag(value, there=True):
    return {"test": "has_biome_tag", "operator": "==" if there else "!=", "value": value}


def worldgen(ident, biomes, salt, spacing, separation, reach=80):
    """The three files that make the world grow towers, one to about spacing x spacing chunks, in the
    biomes a filter lets through. reach: how far a tower may go from where it starts (128 at most)."""
    fmt = "1.21.20"
    name = ident.split(":")[1]
    dump("worldgen/structures/%s.json" % name, {"format_version": fmt, "minecraft:jigsaw": {
        "description": {"identifier": ident},
        "biome_filters": biomes,
        "step": "surface_structures",
        "terrain_adaptation": "beard_thin",
        "start_pool": ident,
        "max_depth": 1,
        # (a number, not {horizontal, vertical}: every version that has jigsaw structures reads that)
        "max_distance_from_center": reach,
        "start_height": {"type": "constant", "value": {"absolute": 0}},
        "heightmap_projection": "world_surface",
        "liquid_settings": "ignore_waterlogging",
    }})
    dump("worldgen/structure_sets/%s.json" % name, {"format_version": fmt, "minecraft:structure_set": {
        "description": {"identifier": ident},
        "placement": {"type": "minecraft:random_spread", "salt": salt, "separation": separation, "spacing": spacing, "spread_type": "linear"},
        "structures": [{"structure": ident, "weight": 1}],
    }})
    dump("worldgen/template_pools/%s.json" % name, {"format_version": fmt, "minecraft:template_pool": {
        "description": {"identifier": ident},
        "elements": [{"element": {"element_type": "minecraft:single_pool_element", "location": "zt/" + name, "projection": "rigid"},
                      "weight": 1}],
    }})
