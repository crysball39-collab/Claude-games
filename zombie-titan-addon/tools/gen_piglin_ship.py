"""Builds the Obsidian Piglin ship that lies on the lava oceans of the Nether (nether_gen.js finds
the place, sets it down, and brings its crew and what's in its chests), and what lets
/locate structure zt:piglin_ship find one: a structure of the world's own that is nothing but the
mark such a ship is raised on.

    python3 tools/gen_piglin_ship.py            --look draws it to /tmp for a look

She is 37 blocks from the end of her keel to the tip of her bowsprit, 13 across: an obsidian hull,
weeping here and there, a deck of crimson planks, a cabin aft with the captain's chest in it and the
helm on its roof, a hold below the main deck with the rest of the plunder, two masts, and sails of
nether wart, the greater one with a golden snout on it. Nothing in her burns.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from towerkit import AIR, B, BP, Plan, dump, pillar, tag, write  # noqa: E402

L, H, W = 37, 27, 15                   # along, up, across
MID = 7                                # the middle, across
SINK = 4                               # how far the lava comes up her side: her lowest block lies this far under its surface
DECK = 6                               # the blocks the main deck is made of
CABIN = 10                             # the blocks the cabin's roof (the poop) is made of
FORE = 7                               # and the forecastle

OBS, CRY = B("obsidian"), B("crying_obsidian")
BRICK, POL = B("polished_blackstone_bricks"), B("polished_blackstone")
CRACK, CHISEL = B("cracked_polished_blackstone_bricks"), B("chiseled_polished_blackstone")
GILD, GOLD, RAW = B("gilded_blackstone"), B("gold_block"), B("raw_gold_block")
PLANK, WARP = B("crimson_planks"), B("stripped_crimson_hyphae", pillar_axis="x")
WART, SHROOM = B("nether_wart_block"), B("shroomlight")
FENCE, CFENCE = B("nether_brick_fence"), B("crimson_fence")
HANG, STAND = B("lantern", hanging=True), B("lantern", hanging=False)
SOUL = B("soul_lantern", hanging=False)
EAST, WEST, SOUTH, NORTH = 0, 1, 2, 3  # the way stairs climb


def stairs(way, kind="polished_blackstone_brick_stairs", top=False):
    return B(kind, weirdo_direction=way, upside_down_bit=top)


def chest(way):
    return B("chest", **{"minecraft:cardinal_direction": way})


def beam(x, y):
    """How far her side is from the middle, x along and y up (less than 0: no hull there)."""
    if x < 1 or x > 33:
        return -1
    half = 5.6
    if x < 5:
        half -= (5 - x) * 0.35                             # the stern
    if x > 21:
        half -= ((x - 21) / 12.5) ** 2 * 6.2               # and the bow
    half -= {0: 3.4, 1: 1.9, 2: 0.9, 3: 0.3}.get(y, 0)     # rounder below
    if y < 4 and x > 27:
        half -= (4 - y) * (x - 27) * 0.4                   # the stem rakes forward
    if y >= 5:
        half += 0.35
    return half


def ship():
    p = Plan(6161, (L, H, W), 0)
    crew, brutes, chests = [], [], []

    def put(x, y, z, b):
        p.put(x, y, z, b)

    def within(x, y, z):
        return 0 <= y and abs(z - MID) <= beam(x, y) and beam(x, y) >= 0

    def side(x):
        return int(math.floor(beam(x, DECK)))

    hull = lambda: p.mix((OBS, 12), (CRY, 1))
    # the hull, hollow
    for x in range(L):
        for y in range(0, DECK + 1):
            for z in range(W):
                if not within(x, y, z):
                    continue
                skin = y == 0 or not (within(x - 1, y, z) and within(x + 1, y, z) and within(x, y, z - 1) and within(x, y, z + 1)
                                      and within(x, y - 1, z))
                if skin:
                    put(x, y, z, POL if y == 0 and z == MID else GILD if y == DECK - 1 and x % 4 == 1 else hull())
                elif y == 1:
                    put(x, y, z, p.mix((BRICK, 6), (CRACK, 2), (POL, 1)))
                elif y == DECK:
                    put(x, y, z, PLANK if (z + (x // 5) * 2) % 5 else WARP)
                else:
                    put(x, y, z, AIR)
    # air over her, whatever hung there
    for x in range(L):
        for z in range(W):
            if beam(min(33, max(1, x)), DECK) + 1.2 >= abs(z - MID):
                for y in range(DECK + 1, H):
                    put(x, y, z, AIR)

    # the bulwark: a wall round the deck, and a rail on that
    for x in range(1, 34):
        for z in range(W):
            if within(x, DECK, z) and not (within(x - 1, DECK, z) and within(x + 1, DECK, z) and within(x, DECK, z - 1) and within(x, DECK, z + 1)):
                put(x, DECK + 1, z, hull())
                put(x, DECK + 2, z, FENCE)
                if x % 6 == 3 and x < 30:
                    put(x, DECK + 2, z, POL)
                    put(x, DECK + 3, z, STAND)

    # the forecastle: a step up, and the bowsprit out from it
    for x in range(28, 34):
        for z in range(W):
            if within(x, DECK, z):
                inner = within(x - 1, DECK, z) and within(x + 1, DECK, z) and within(x, DECK, z - 1) and within(x, DECK, z + 1)
                put(x, FORE, z, POL if inner else hull())
                if not inner:
                    put(x, FORE + 1, z, hull())
                    put(x, FORE + 2, z, FENCE)
    for z in range(MID - 2, MID + 3):
        put(27, FORE, z, stairs(EAST))
    for i, x in enumerate(range(32, L)):
        put(x, FORE + 1 + (i + 1) // 2, MID, pillar("crimson_stem", "x"))
    put(L - 1, FORE + 2, MID, HANG)
    # her figurehead: a snout of gold, under the bowsprit
    for dy in (0, 1):
        for dz in (-1, 0, 1):
            put(34, DECK - 1 + dy, MID + dz, GOLD if dz else GILD)
    put(34, DECK + 1, MID, GOLD)
    put(34, DECK + 1, MID - 1, CHISEL)
    put(34, DECK + 1, MID + 1, CHISEL)

    # the cabin, aft, the poop on its roof
    x0, x1 = 1, 9
    for x in range(x0, x1 + 1):
        s = side(x)
        for z in range(MID - s, MID + s + 1):
            edge = x in (x0, x1) or abs(z - MID) == s
            for y in range(DECK + 1, CABIN):
                put(x, y, z, (hull() if x == x0 or abs(z - MID) == s else BRICK) if edge else AIR)
            put(x, CABIN, z, hull() if edge else (PLANK if z % 5 else WARP))
            put(x, CABIN + 1, z, (hull() if x < 8 else POL) if edge and not (x == x1 and abs(z - MID) in (3, 4)) else AIR)
            put(x, CABIN + 2, z, FENCE if edge and x < 9 else AIR)
            put(x, CABIN + 3, z, AIR)
    for y in (DECK + 1, DECK + 2):                         # its door, two wide, and windows of light
        put(x1, y, MID, AIR)
        put(x1, y, MID + 1, AIR)
    put(x1, DECK + 3, MID, stairs(WEST, top=True))
    put(x1, DECK + 3, MID + 1, stairs(WEST, top=True))
    for z in (MID - 3, MID + 3):
        put(x0, DECK + 2, z, SHROOM)
        put(x0, DECK + 3, z, GOLD)
    put(x0, DECK + 2, MID, SHROOM)
    put(x0, DECK + 3, MID, GILD)
    for z in (MID - 4, MID + 4):                           # stairs up to the poop, either side of the door
        for i in range(4):
            x = x1 + 4 - i
            for y in range(DECK + 1, DECK + 1 + i):
                put(x, y, z, BRICK)
            put(x, DECK + 1 + i, z, stairs(WEST))
        put(x1, CABIN, z, BRICK)
    # in it: the captain's gold
    put(3, DECK + 1, MID, GOLD)
    put(3, DECK + 1, MID - 1, chest("east"))
    chests.append((3, DECK + 1, MID - 1, 1))
    put(3, DECK + 1, MID + 1, GILD)
    put(3, DECK + 2, MID, SOUL)
    put(2, DECK + 1, MID - 3, RAW)
    put(2, DECK + 1, MID + 3, GOLD)
    put(5, CABIN - 1, MID - 2, HANG)
    put(5, CABIN - 1, MID + 2, HANG)
    brutes += [(5, DECK + 1, MID + 1), (6, DECK + 1, MID - 2)]
    # on it: the helm
    put(6, CABIN + 1, MID, CFENCE)
    put(6, CABIN + 2, MID, B("crimson_trapdoor", direction=1, open_bit=True, upside_down_bit=False))
    put(2, CABIN + 1, MID, CHISEL)
    put(2, CABIN + 2, MID, GOLD)
    put(2, CABIN + 3, MID, STAND)
    crew += [(4, CABIN + 1, MID + 2), (5, CABIN + 1, MID - 2), (7, CABIN + 1, MID + 1)]

    # the masts, their yards, and the sails that hang from them
    def mast(x, top, sails):
        for y in range(1, top):
            put(x, y, MID, pillar("crimson_stem"))
        for lo, hi, half, badge in sails:
            for z in range(MID - half - 1, MID + half + 2):
                put(x, hi + 1, z, pillar("crimson_stem", "z"))
                if abs(z - MID) <= half and hi - lo > 4:
                    put(x, lo - 1, z, pillar("crimson_stem", "z"))
            for y in range(lo, hi + 1):
                for z in range(MID - half, MID + half + 1):
                    u = (z - MID) / (half + 0.5)
                    v = (y - lo) / max(1, hi - lo)
                    belly = 1 + (1 if (1 - u * u) * math.sin(math.pi * min(1, v * 0.9 + 0.12)) > 0.55 else 0)
                    if p.rng.random() < 0.05 + (0.22 if y == lo else 0):              # moth-eaten
                        continue
                    face = badge and badge.get((z - MID, y - lo))
                    put(x + belly, y, z, {"g": GOLD, "k": B("blackstone"), "c": CRY}.get(face, WART))

    snout = {(dz, 2): "g" for dz in (-1, 0, 1)}
    snout.update({(dz, 3): "g" for dz in (-1, 1)})
    snout[(0, 3)] = "g"
    snout.update({(-1, 2): "k", (1, 2): "k", (-3, 4): "c", (3, 4): "c", (-2, 5): "g", (2, 5): "g", (-3, 1): "g", (3, 1): "g"})
    mast(16, 25, [(11, 17, 5, snout), (20, 22, 3, None)])
    mast(25, 21, [(11, 16, 4, snout)])
    for dx in (-1, 0, 1):                                  # the crow's nest
        for dz in (-1, 0, 1):
            if dx or dz:
                put(16 + dx, 24, MID + dz, PLANK)
                put(16 + dx, 25, MID + dz, CFENCE)
    put(16, 24, MID, PLANK)
    put(16, 25, MID, AIR)
    put(16, 26, MID, AIR)
    crew.append((16, 25, MID))

    # the way down, before the main mast, and the hold
    for z in (MID - 2, MID - 3):
        for i in range(DECK - 1):
            x = 12 + i
            put(x, DECK - i, z, stairs(WEST))
            for y in range(DECK - i + 1, DECK + 1):
                put(x, y, z, AIR)
            for y in range(2, DECK - i):
                put(x, y, z, BRICK)
        put(12 + DECK - 1, DECK, z, AIR)
    for x in range(13, 18):                                # a rail round the hole
        put(x, DECK + 1, MID - 1, CFENCE)
    put(18, DECK + 1, MID - 1, CFENCE)
    put(18, DECK + 1, MID - 2, CFENCE)
    put(18, DECK + 1, MID - 3, CFENCE)
    for x, z in ((8, MID), (14, MID + 2), (21, MID), (24, MID + 1)):
        put(x, DECK - 1, z, HANG)
    for x, z, way, kind in ((5, MID - 1, "east", 0), (20, MID + 3, "north", 0), (27, MID, "west", 0), (12, MID + 3, "north", 0)):
        put(x, 2, z, chest(way))
        chests.append((x, 2, z, kind))
    for x, y, z, b in ((4, 2, MID + 1, GOLD), (5, 2, MID + 1, RAW), (4, 3, MID + 1, RAW), (4, 2, MID, GOLD), (21, 2, MID + 3, GILD), (19, 2, MID + 3, GOLD),
                       (22, 2, MID - 3, CRY), (23, 2, MID - 3, OBS), (23, 3, MID - 3, CRY), (26, 2, MID - 1, RAW), (26, 2, MID + 1, GOLD),
                       (11, 2, MID + 3, RAW), (9, 2, MID - 3, OBS), (10, 2, MID - 3, OBS), (9, 3, MID - 3, GILD)):
        put(x, y, z, b)
    crew += [(8, 2, MID + 2), (23, 2, MID + 1), (18, 2, MID + 2)]                                                                       # below
    crew += [(12, DECK + 1, MID + 2), (15, DECK + 1, MID + 3), (20, DECK + 1, MID - 3), (20, DECK + 1, MID + 1), (22, DECK + 1, MID + 3),    # on deck
             (23, DECK + 1, MID - 2), (26, DECK + 1, MID + 1), (30, FORE + 1, MID)]
    return p, chests, crew, brutes


# ---- the same ship, her bow to the south instead of the east --------------------------------------
TURN = {0: 2, 2: 0, 1: 3, 3: 1}
WAY = {"east": "south", "south": "east", "west": "north", "north": "west"}


def turned(p):
    q = Plan(1, (W, H, L), 0)
    for (x, y, z), (name, states) in p.cells.items():
        st = dict(states)
        if "weirdo_direction" in st:
            st["weirdo_direction"] = TURN[st["weirdo_direction"]]
        if "minecraft:cardinal_direction" in st:
            st["minecraft:cardinal_direction"] = WAY[st["minecraft:cardinal_direction"]]
        if st.get("pillar_axis") in ("x", "z"):
            st["pillar_axis"] = "z" if st["pillar_axis"] == "x" else "x"
        if name.endswith("trapdoor"):
            st["direction"] = {0: 2, 2: 0, 1: 3, 3: 1}[st["direction"]]
        q.cells[(z, y, x)] = (name, tuple(st.items()))
    return q


# ---- her rails -----------------------------------------------------------------------------------
NOT_WHOLE = ("air", "fence", "stairs", "slab", "lantern", "chest", "trapdoor", "chain", "carpet", "button", "rod")


def rails(p):
    """Which sides each fence joins on: [x, y, z, 1 if it's a wooden one, sides (1 north, 2 east, 4 south, 8 west)].
    Since 26.50 a fence keeps that itself; a template saved before leaves it to be told."""
    out_ = []
    kind = lambda b: "wood" if b == "minecraft:crimson_fence" else "brick" if b == "minecraft:nether_brick_fence" else None
    for (x, y, z), (name, _) in sorted(p.cells.items()):
        k = kind(name)
        if not k:
            continue
        sides = 0
        for bit, dx, dz in ((1, 0, -1), (2, 1, 0), (4, 0, 1), (8, -1, 0)):
            n = p.cells.get((x + dx, y, z + dz), (AIR,))[0]
            if kind(n) == k or not (kind(n) or n.endswith(NOT_WHOLE)):
                sides |= bit
        out_.append([x, y, z, 1 if k == "wood" else 0, sides])
    return out_


def straight(p):
    """Every flight of stairs aboard runs straight: a corner would have to be told the script as well."""
    ahead = {0: (1, 0), 1: (-1, 0), 2: (0, 1), 3: (0, -1)}
    for (x, y, z), (name, states) in p.cells.items():
        if name.endswith("stairs"):
            way = dict(states)["weirdo_direction"]
            for s in (1, -1):
                other = p.cells.get((x + ahead[way][0] * s, y, z + ahead[way][1] * s), (AIR, ()))
                if other[0].endswith("stairs") and way // 2 != dict(other[1])["weirdo_direction"] // 2:
                    return False
    return True


def look(p):
    from PIL import Image
    col = {"obsidian": (28, 20, 44), "crying": (92, 30, 160), "blackstone": (52, 46, 54), "gold": (246, 208, 62), "gilded": (150, 110, 50), "crimson": (120, 48, 72),
           "wart": (128, 12, 14), "shroom": (255, 170, 90), "lantern": (255, 210, 120), "fence": (60, 28, 32), "chest": (190, 130, 50)}
    k = 12
    def c(b):
        for n, v in col.items():
            if n in b[0]:
                return v
        return (150, 150, 150)
    solid = {q: b for q, b in p.cells.items() if b[0] != AIR and not b[0].endswith(":air")}
    img = Image.new("RGB", ((L + W + 2) * k, (H + W * 2 + 3) * k), (255, 120, 40))
    def cell(cx, cy, colr):
        for i in range(k):
            for j in range(k):
                img.putpixel((cx * k + i, cy * k + j), tuple(int(v * (0.8 if i == 0 or j == 0 else 1)) for v in colr))
    for x in range(L):
        for y in range(H):
            zs = [z for z in range(W) if (x, y, z) in solid]
            if zs:
                cell(x, H - 1 - y, c(solid[(x, y, max(zs))]))
            if (x, y, MID) in solid:
                pass
    for z in range(W):
        for y in range(H):
            xs = [x for x in range(L) if (x, y, z) in solid]
            if xs:
                cell(L + 1 + z, H - 1 - y, c(solid[(max(xs), y, z)]))
    for x in range(L):
        for z in range(W):
            ys = [y for y in range(9) if (x, y, z) in solid]
            if ys:
                cell(x, H + 1 + z, c(solid[(x, max(ys), z)]))
            ys = [y for y in range(5) if (x, y, z) in solid]
            if ys:
                cell(x, H + 2 + W + z, c(solid[(x, max(ys), z)]))
    out = os.environ.get("LOOK", "/tmp") + "/ship.png"
    img.save(out)
    print("drawn to", out)


def main():
    p, chests, crew, brutes = ship()
    if "--look" in sys.argv:
        look(p)
    q = turned(p)
    assert straight(p) and straight(q), "a stair turns a corner"
    write(p, os.path.join(BP, "structures/zt/piglin_ship_x.mcstructure"), None)
    write(q, os.path.join(BP, "structures/zt/piglin_ship_z.mcstructure"), None)
    # nothing but the mark, for the world's generator to leave about the Nether
    m = Plan(1, (2, 1, 1), 0)
    m.put(1, 0, 0, ("zt:nether_heart_ship", ()))
    write(m, os.path.join(BP, "structures/zt/piglin_ship_mark.mcstructure"), (0, 0, 0), "minecraft:netherrack")
    fmt = "1.21.20"
    dump("worldgen/structures/piglin_ship.json", {"format_version": fmt, "minecraft:jigsaw": {
        "description": {"identifier": "zt:piglin_ship"},
        "biome_filters": [tag("nether")],
        "step": "underground_structures",
        "terrain_adaptation": "none",
        "start_pool": "zt:piglin_ship",
        "max_depth": 1,
        "max_distance_from_center": 16,
        # (under the lava oceans. The game sets its first piece down a block lower than this)
        "start_height": {"type": "constant", "value": {"absolute": 8}},
        "liquid_settings": "ignore_waterlogging",
    }})
    dump("worldgen/structure_sets/piglin_ship.json", {"format_version": fmt, "minecraft:structure_set": {
        "description": {"identifier": "zt:piglin_ship"},
        "placement": {"type": "minecraft:random_spread", "salt": 730116443, "separation": 7, "spacing": 18, "spread_type": "linear"},
        "structures": [{"structure": "zt:piglin_ship", "weight": 1}],
    }})
    dump("worldgen/template_pools/piglin_ship.json", {"format_version": fmt, "minecraft:template_pool": {
        "description": {"identifier": "zt:piglin_ship"},
        "elements": [{"element": {"element_type": "minecraft:single_pool_element", "location": "zt/piglin_ship_mark", "projection": "rigid"},
                      "weight": 1}],
    }})

    def flip(spots):
        return [[s[2], s[1], s[0], *s[3:]] for s in spots]

    def rows(spots):
        return "[" + ", ".join(json.dumps([int(v) for v in s]).replace(" ", "") for s in spots) + "]"
    with open(os.path.join(BP, "scripts/piglin_ship.js"), "w") as f:
        f.write("// Written by tools/gen_piglin_ship.py: where things are in the Obsidian Piglin ship, from the lowest\n"
                "// corner of her structure. x: her bow to the east; z: to the south.\n"
                "/** @typedef {{ name: string, size: number[], chests: number[][], crew: number[][], brutes: number[][], rails: number[][] }} Ship */\n"
                "/** How far under the lava's surface her lowest blocks lie. */\n"
                "export const SINK = %d;\n"
                "/** (each chest: x, y, z, and what's in it: 0 the crew's plunder, 1 the captain's; each fence of her rails: x, y, z,\n"
                " * whether it's a wooden one, and the sides it joins on: 1 north, 2 east, 4 south, 8 west) @type {{ x: Ship, z: Ship }} */\n"
                "export const SHIP = {\n" % SINK)
        for key, size, turn, plan in (("x", (L, H, W), list, p), ("z", (W, H, L), flip, q)):
            f.write("  %s: { name: \"zt:piglin_ship_%s\", size: [%s],\n    chests: %s,\n    crew: %s,\n    brutes: %s,\n    rails: %s },\n" % (
                key, key, ", ".join(map(str, size)), rows(turn(chests)), rows(turn(crew)), rows(turn(brutes)), rows(rails(plan))))
        f.write("};\n")
    print("ship: %d blocks set, %d chests, %d of a crew, %d brutes" % (len(p.cells), len(chests), len(crew), len(brutes)))


if __name__ == "__main__":
    main()
