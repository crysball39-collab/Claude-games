"""Draws and writes what Asmodeus is called up with, and what his arena is made of
(asmodeus_altar.js runs it all):

  zt:asmodeus_keyhole    obsidian with his face on every side, and the hole in his mouth (zt:key: the key's in it)
  zt:asmodeus_key        his head on a black shaft; Osmatron drops both of them
  zt:demonstone_tile     the floor of his arena
  zt:demonstone_brick    its walls and pillars
  zt:demon_crystal       what lights it
  zt:hellfire            the green flames along the top, that never go out

His altar's five high, with the keyhole third, the rest of it obsidian; and a block away from each
of its four sides stands a post of three obsidian with a diamond block on it.

    python3 tools/gen_asmodeus_blocks.py            --look: a sheet of them, enlarged, into $LOOK
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import pickaxe_pool  # noqa: E402
from gen_dread_art import swirl  # noqa: E402
from gen_fallout_art import bevel  # noqa: E402
from gen_fallout_data import register  # noqa: E402
from gen_glowite_data import PICK, block, bs, full, loot, mat, shaped, state  # noqa: E402
from gen_nuke_data import dump, load  # noqa: E402
from gen_osmatron_blocks import bricks, face, plate  # noqa: E402
from gen_soul_lava import fireproof  # noqa: E402
from gen_tower_art import out  # noqa: E402
from texlib import Canvas, Painter, lerp  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP, RP = (os.path.join(ROOT, "packs", "ZombieTitan_" + p) for p in ("BP", "RP"))
CLEAR = (0, 0, 0, 0)
KEYHOLE, TILE, BRICK, CRYSTAL, FIRE = "zt:asmodeus_keyhole", "zt:demonstone_tile", "zt:demonstone_brick", "zt:demon_crystal", "zt:hellfire"
KEY = "zt:asmodeus_key"
FRAMES = 16

STONE = ((33, 28, 36), (54, 46, 57), (80, 69, 83))          # a stone as dark as a burnt-out coal
SHEEN, GAP = (120, 105, 124), (14, 11, 17)
GLASS = ((12, 8, 20), (24, 16, 38), (42, 30, 64))           # obsidian
HOT, GREEN, DIM, OUT = (226, 255, 186), (124, 244, 72), (44, 150, 40), (16, 66, 24)     # his fire
BRAIN = ((132, 70, 30), (196, 116, 54), (238, 174, 102))    # and he himself
FURROW, EYE, GLINT = (74, 34, 14), (255, 52, 24), (255, 196, 132)
IRON = ((18, 17, 21), (38, 36, 43), (68, 64, 76))


# =============================================================================
# The blocks' faces
# =============================================================================
def tile():
    """One great slab, a little worn, with a sign cut into it that hardly shows."""
    c = face(GAP)
    p = Painter(c, 20001)
    p.material(0, 0, 16, 16, STONE[0], (47, 40, 50), (64, 55, 67), contrast=0.7, grain=0.1)
    bevel(c, 0, 0, 16, 16, (90, 78, 94), (21, 17, 24))
    for x in range(3, 13):                                  # a square on its point
        for y in range(3, 13):
            if abs(x - 7.5) + abs(y - 7.5) == 5:
                c.blend_px(x, y, GAP, 0.55)
                c.blend_px(x + 1, y + 1, (98, 86, 102), 0.3)
    for x, y in ((2, 11), (3, 12), (3, 13), (12, 2), (13, 3)):      # cracks
        c.blend_px(x, y, GAP, 0.7)
    return c


def brick():
    c = bricks(STONE, 20011, ((0, 8, [0, 8]), (8, 8, [4, 12])), SHEEN, (16, 13, 19), GAP, 0.85)
    for x, y in ((3, 4), (12, 3), (8, 12), (1, 13)):        # it's been near his fire
        c.blend_px(x, y, DIM, 0.35)
    return c


def crystal():
    """Splinters of green glass, grown into each other."""
    c = face(OUT)
    at = ((3.2, 3.0, 0.9), (10.6, 2.2, 0.5), (14.6, 7.4, 1.0), (6.8, 8.2, 0.2), (1.2, 10.4, 0.6), (11.4, 12.2, 0.8), (5.6, 14.6, 0.95))
    for y in range(16):
        for x in range(16):
            near = []
            for sx, sy, lit in at:                          # (it goes on beyond its edges)
                for ox in (-16, 0, 16):
                    for oy in (-16, 0, 16):
                        near.append((math.hypot((x - sx - ox) * 1.15 + (y - sy - oy) * 0.35, (y - sy - oy) * 0.8), lit, sx + ox, sy + oy))
            near.sort()
            (d, lit, sx, sy), (d2, *_) = near[0], near[1]
            slope = (x - sx) * 0.5 + (y - sy)
            col = lerp(DIM, GREEN, max(0, min(1, 0.45 + lit * 0.45 - slope * 0.09)))
            if d < 1.5:
                col = HOT
            elif d2 - d < 0.75:
                col = lerp(OUT, DIM, 0.35)
            c.px(x, y, (*(int(v) for v in col), 255))
    return c


# (his brain's two halves, and his face below them: the right half is the left one's mirror image)
HALF = (
    "kkkkkkkk",
    "kiiiiooo",
    "kiioobBf",
    "kiobBfBf",
    "kibBffBf",
    "kobfBBBf",
    "kobrrbbB",
    "kibeRrob",
    "kiobeebk",
    "kiiobbkh",
    "kiiowkkh",
    "kiiobkwh",
    "kiiiobkh",
    "kiiiiokh",
    "kiiiiiok",
    "kkkkkkkk",
)
FACE = tuple(h + h[::-1] for h in HALF)


def keyhole_side(turned):
    c = face(GLASS[0])
    p = Painter(c, 20021)
    p.material(0, 0, 16, 16, *GLASS, contrast=0.95, grain=0.12)
    glow = {"h": (GREEN, HOT)[turned] if turned else (6, 4, 6), "k": None}
    look = {"o": FURROW, "b": BRAIN[1], "B": BRAIN[2], "f": lerp(FURROW, BRAIN[0], 0.35), "r": (108, 22, 12), "e": BRAIN[0], "R": EYE, "w": (246, 236, 206), **glow}
    for y, row in enumerate(FACE):
        for x, ch in enumerate(row):
            if look.get(ch):
                c.px(x, y, (*(int(v) for v in look[ch][:3]), 255))
            elif ch == "k" and 5 < x < 11 and 7 < y < 15:
                c.px(x, y, (GREEN if y < 13 else DIM) if turned else (12, 8, 12))
    for x, y in ((3, 7), (12, 7)):
        c.px(x, y, HOT if turned else GLINT)
    if turned:                                              # (he's awake: it shines out of his mouth and his eyes)
        for x, y in ((3, 6), (4, 6), (12, 6), (13, 6), (4, 7), (11, 7)):
            c.px(x, y, GREEN)
        for x, y in ((4, 9), (4, 11), (12, 9), (11, 10), (5, 13), (10, 13), (4, 12)):
            c.blend_px(x, y, GREEN, 0.4)
    bevel(c, 0, 0, 16, 16, GREEN if turned else (64, 48, 92), DIM if turned else (8, 5, 14))
    for x, y in ((0, 0), (15, 0), (0, 15), (15, 15)):
        c.px(x, y, HOT if turned else IRON[2])
    return c


def keyhole_top(turned):
    c = face(GLASS[0])
    p = Painter(c, 20031)
    p.material(0, 0, 16, 16, *GLASS, contrast=0.95, grain=0.12)
    bevel(c, 0, 0, 16, 16, GREEN if turned else (64, 48, 92), DIM if turned else (8, 5, 14))
    # a star of five points in a ring: the one he throws
    lit, low = (HOT, GREEN) if turned else (BRAIN[1], BRAIN[0])
    ends = [(7.5 + 5.4 * math.sin(k * 0.8 * math.pi), 7.5 - 5.4 * math.cos(k * 0.8 * math.pi)) for k in range(6)]
    for (x0, y0), (x1, y1) in zip(ends, ends[1:]):
        for k in range(30):
            c.px(round(x0 + (x1 - x0) * k / 29), round(y0 + (y1 - y0) * k / 29), lit)
    for k in range(64):
        a = k * math.pi / 32
        c.blend_px(round(7.5 + 6.3 * math.cos(a)), round(7.5 + 6.3 * math.sin(a)), low, 0.85)
    return c


def hellfire():
    """Green flames, in a strip of frames that loops: tongues that lick upward and tear off."""
    c = Canvas(16, 16 * FRAMES, CLEAR)
    n, m = swirl(16, 16, FRAMES, 20041), swirl(16, 16, FRAMES, 20047)
    for f in range(FRAMES):
        up2 = int(round(f * 16 / FRAMES)) * 2               # (it rises twice its height each time round)
        for y in range(16):
            for x in range(16):
                u = abs(x + 0.5 - 8) / 8
                up = 1 - (y + 0.5) / 16
                v = n[f, (y + up2) % 16, x] * 0.6 + m[f, (y + up2) % 16, (x + 5) % 16] * 0.4
                heat = 1.3 - up * 1.0 - u ** 3 * (0.3 + up * 0.75) + (v - 0.5) * 1.5
                if heat < 0.26:
                    continue
                col = HOT if heat > 1.12 else (186, 252, 98) if heat > 0.86 else GREEN if heat > 0.5 else DIM
                c.px(x, f * 16 + y, col)
    return c


KEY_ART = (
    "................",
    ".h.....h........",
    ".hh...hh........",
    ".ohobfboho......",
    "..obBfBbo.......",
    ".obfBfBfbo......",
    ".obBfffBbo......",
    ".oRrbfbrRo......",
    ".obeRbRebo......",
    "..obbfbbos......",
    "..owowowosSs....",
    "...oooooosSss...",
    "..........sSsG..",
    ".........gGsSsG.",
    "........G.gssSs.",
    "...........G.ss.",
)


def icon():
    c = Canvas(16, 16, CLEAR)
    look = {"o": (44, 20, 12), "b": BRAIN[1], "B": BRAIN[2], "f": lerp(FURROW, BRAIN[0], 0.4), "r": (120, 24, 14), "R": EYE, "e": GLINT, "w": (248, 240, 214),
            "h": (70, 64, 78), "s": IRON[1], "S": (112, 106, 124), "G": GREEN, "g": DIM}
    for y, row in enumerate(KEY_ART):
        for x, ch in enumerate(row):
            if ch != ".":
                c.px(x, y, (*(int(v) for v in look[ch][:3]), 255))
    for x, y in ((1, 1), (7, 1)):
        c.px(x, y, (196, 188, 204))
    return c


FACES = {
    "zt_demonstone_tile": tile, "zt_demonstone_brick": brick, "zt_demon_crystal": crystal, "zt_hellfire": hellfire,
    "zt_asmodeus_keyhole_side": lambda: keyhole_side(False), "zt_asmodeus_keyhole_side_on": lambda: keyhole_side(True),
    "zt_asmodeus_keyhole_top": lambda: keyhole_top(False), "zt_asmodeus_keyhole_top_on": lambda: keyhole_top(True),
}


# =============================================================================
# What the game has to know of them
# =============================================================================
def flame_model():
    """Four sheets of flame that lean in to each other, and two across: whichever side one looks from, it's full."""
    def sheet(turn, z, lean):
        up = {"uv": [0, 0], "uv_size": [16, 16], "material_instance": "fire"}
        back = {"uv": [16, 0], "uv_size": [-16, 16], "material_instance": "fire"}
        return {"origin": [-8, 0, z], "size": [16, 16, 0], "pivot": [0, 0, z], "rotation": [lean, turn, 0], "uv": {"north": up, "south": back}}
    bones = [{"name": "across", "pivot": [0, 0, 0], "cubes": [sheet(45, 0, 0), sheet(-45, 0, 0)]}]
    for name, turn in (("north", 0), ("east", 90), ("south", 180), ("west", 270)):
        bones.append({"name": name, "pivot": [0, 0, 0], "rotation": [0, turn, 0], "cubes": [sheet(0, -6.5, 14)]})
    dump(RP, "models/blocks/hellfire.geo.json", {"format_version": "1.21.0", "minecraft:geometry": [{
        "description": {"identifier": "geometry.zt.hellfire", "texture_width": 16, "texture_height": 16, "visible_bounds_width": 2, "visible_bounds_height": 2, "visible_bounds_offset": [0, 0.5, 0]},
        "bones": bones}]})


def blocks():
    # as hard as obsidian: not even he breaks them
    tough = {"minecraft:destructible_by_mining": {"seconds_to_destroy": 25},
             "minecraft:destructible_by_explosion": {"explosion_resistance": 3600},
             "minecraft:tags": [PICK, "minecraft:diamond_tier_destructible"]}

    def drops(ident):
        return {"minecraft:loot": loot(ident.split(":")[1], pickaxe_pool(ident))}
    block(TILE, {**full("zt_demonstone_tile"), **tough, "minecraft:map_color": "#231f26", **drops(TILE)}, category="construction")
    block(BRICK, {**full("zt_demonstone_brick"), **tough, "minecraft:map_color": "#2b252d", **drops(BRICK)}, category="construction")
    block(CRYSTAL, {**full("zt_demon_crystal"), **tough, "minecraft:light_emission": 15, "minecraft:map_color": "#6ee048", **drops(CRYSTAL)}, category="construction")
    flame_model()
    fire = mat("zt_hellfire", "alpha_test", ambient_occlusion=0, face_dimming=False)
    block(FIRE, {
        "minecraft:geometry": "geometry.zt.hellfire", "minecraft:material_instances": {"*": fire, "fire": fire},
        "minecraft:collision_box": False, "minecraft:selection_box": {"origin": [-7, 0, -7], "size": [14, 12, 14]},
        "minecraft:light_emission": 15, "minecraft:light_dampening": 0, "minecraft:map_color": "#7cf448",
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 0.2}, "minecraft:destructible_by_explosion": {"explosion_resistance": 3600},
        "minecraft:loot": loot("hellfire", [])}, category="nature")

    def lock(on):
        side, top = "zt_asmodeus_keyhole_side" + on, "zt_asmodeus_keyhole_top" + on
        return {"*": mat(side), "up": mat(top), "down": mat(top)}
    block(KEYHOLE, {
        "minecraft:geometry": "minecraft:geometry.full_block", "minecraft:material_instances": lock(""), **tough,
        "minecraft:light_emission": 5, "minecraft:map_color": "#c47436", "minecraft:tick": {"interval_range": [30, 50], "looping": True},
        "zt:asmodeus_keyhole": {}, **drops(KEYHOLE),
    }, states={"zt:key": state(2)}, permutations=[
        {"condition": "%s == 1" % bs("zt:key"), "components": {"minecraft:material_instances": lock("_on"), "minecraft:light_emission": 15}},
    ], category="construction")


def items():
    # (so a tap reaches the scripts on a phone too)
    fireproof(KEY, {"minecraft:use_modifiers": {"use_duration": 0.3, "movement_modifier": 1.0}, "minecraft:hand_equipped": False, "minecraft:rarity": "epic"}, 16)
    # (there's more than enough of it in his arena: and each can be cut into the other)
    dump(BP, "recipes/demonstone_tile.json", shaped(TILE, ["BB", "BB"], {"B": {"item": BRICK}}, TILE, 4, unlock=BRICK))
    dump(BP, "recipes/demonstone_brick.json", shaped(BRICK, ["BB", "BB"], {"B": {"item": TILE}}, BRICK, 4, unlock=TILE))


def flipbook():
    path = "textures/flipbook_textures.json"
    flips = [f for f in load(RP, path) if f["atlas_tile"] != "zt_hellfire"]
    flips.append({"flipbook_texture": "textures/blocks/zt_hellfire", "atlas_tile": "zt_hellfire", "ticks_per_frame": 2, "frames": list(range(FRAMES))})
    dump(RP, path, flips)


NAMES = {
    "tile.zt:asmodeus_keyhole.name": "Asmodeus Keyhole",
    "tile.zt:demonstone_tile.name": "Demonstone Tile",
    "tile.zt:demonstone_brick.name": "Demonstone Brick",
    "tile.zt:demon_crystal.name": "Demon Crystal",
    "tile.zt:hellfire.name": "Hellfire",
    "item.zt:asmodeus_key.name": "Asmodeus Key",
}
BLOCK_SOUNDS = {KEYHOLE: "heavy_core", TILE: "deepslate_tiles", BRICK: "deepslate_bricks", CRYSTAL: "amethyst_block", FIRE: "cloth"}


def look():
    from PIL import Image
    from texlib import to_image
    where = os.environ.get("LOOK", "/tmp")
    names = [*FACES, "key"]
    sheet = Image.new("RGBA", (5 * 208, 2 * 208), (120, 160, 200, 255))
    for n, name in enumerate(names):
        im = to_image((icon() if name == "key" else FACES[name]()).a).crop((0, 0, 16, 16)).resize((192, 192), Image.NEAREST)
        sheet.paste(im, (n % 5 * 208 + 8, n // 5 * 208 + 8), im)
    sheet.save(os.path.join(where, "asmo_blocks.png"))
    # and how they look laid out: four by four of each; and the flames, frame by frame
    wall = Image.new("RGBA", (4 * 272, 272), (120, 160, 200, 255))
    for n, name in enumerate(("zt_demonstone_tile", "zt_demonstone_brick", "zt_demon_crystal", "zt_hellfire")):
        whole = to_image(FACES[name]().a)
        for k in range(16):
            im = whole.crop((0, 16 * k, 16, 16 * k + 16) if name == "zt_hellfire" else (0, 0, 16, 16)).resize((64, 64), Image.NEAREST)
            wall.paste(im, (n * 272 + 8 + k % 4 * 64, 8 + k // 4 * 64), im)
    wall.save(os.path.join(where, "asmo_walls.png"))


def main():
    for name, draw in FACES.items():
        draw().save(out("textures", "blocks", name + ".png"))
    icon().save(out("textures", "items", "zt_asmodeus_key.png"))
    blocks()
    items()
    flipbook()
    register("asmodeus_blocks", ["zt_asmodeus_key"], list(FACES), BLOCK_SOUNDS, {}, {}, NAMES)
    print("asmodeus's blocks: %d faces drawn" % len(FACES))
    if "--look" in sys.argv:
        look()


if __name__ == "__main__":
    main()
