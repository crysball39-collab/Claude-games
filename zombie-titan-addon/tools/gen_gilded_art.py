"""Draws Gilded Netherite: netherite's dark plates with gold run into every edge of them.

  items    the nugget, the ingot, the upgrade template, five tools, the spear and four pieces of armor
  worn     the armor's two layers, and the spear as it's held
  blocks   the Block Extractor's iron, its amethyst (asleep and lit) and its redstone heart (likewise)

    python3 tools/gen_gilded_art.py [--look DIR]     (--look: everything on one sheet, for whoever draws it)
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import gearart as G  # noqa: E402
from gen_tower_art import out  # noqa: E402
from texlib import Canvas, box_faces, fbm, lerp  # noqa: E402

CLEAR = (0, 0, 0, 0)
INK = {
    # netherite, from its outline to where the light falls on it
    "o": (24, 18, 22), "d": (48, 40, 45), "m": (74, 66, 72), "l": (104, 95, 102), "h": (142, 131, 138),
    # gold, the same way
    "D": (118, 62, 14), "G": (184, 112, 24), "g": (236, 168, 44), "y": (255, 216, 88), "w": (255, 246, 186),
    # the handles
    "r": (112, 66, 58), "R": (66, 38, 38),
}

SWORD = """
.............ooo
............oywo
...........oyhlo
..........oghmo.
.........oghmo..
........oghmo...
..oo...oghmo....
.oywo.oghmo.....
.oGgyoghmo......
..oGgygmo.......
...oGgGo........
...orGgGo.......
..orRoGgGo......
.orRo.oGgo......
oygo...oo.......
oGo.............
"""
PICKAXE = """
................
.....ooooo......
....oywggyoo....
....ohhllmgGoo..
.....oooodmRgGo.
.........orRlgo.
........orRoogyo
.......orRo.olgo
......orRo..olgo
.....orRo...omgo
....orRo....omgo
...orRo.....omyo
..orRo.......oo.
.orRo...........
.oGo............
..o.............
"""
AXE = """
................
.......ooo......
......oywgo.....
.....oywhlgoo...
....oywhhlmrRo..
....oyhhlmrRmo..
....oyhllrRmdo..
....oyglrRmdo...
.....oyoRodo....
......orRoo.....
.....orRo.......
....orRo........
...orRo.........
..orRo..........
..oGo...........
...o............
"""
SHOVEL = """
................
...........ooo..
..........oywgo.
.........oyhhlgo
........oyhhllgo
........oghllmgo
.........ogmmgo.
........orRggo..
.......orRooo...
......orRo......
.....orRo.......
....orRo........
...orRo.........
..orRo..........
..oGo...........
...o............
"""
HOE = """
................
.......ooooo....
......oywgggoo..
......ohhllmRgo.
.......ooodrRGo.
.........orRomgo
........orRo.oyo
.......orRo...o.
......orRo......
.....orRo.......
....orRo........
...orRo.........
..orRo..........
.orRo...........
.oGo............
..o.............
"""
SPEAR = """
.............ooo
...........oogyo
.........ooywhyo
........oywhhlo.
.......oyghhlgo.
........ogllmgo.
.........ommgo..
........orRgo...
.......orRoo....
......oygo......
.....orGo.......
....orRo........
...orRo.........
..orRo..........
.orRo...........
.oGo............
"""
HELMET = """
................
................
................
.....oooooo.....
....oywggggo....
...oglhllmmGo...
...olhlggmmdo...
...ollgyygmdo...
...olmoggodmo...
...ogm.oo.mgo...
...oyo....ogo...
...ooo....ooo...
"""
CHESTPLATE = """
................
.oooo......oooo.
oywggo....oggGGo
oghllmooooommdGo
ohllmmgggggmmddo
.ollmmlyywlmmdo.
..oolmlggglmoo..
....ollmgmmdo...
...ogllmmmmdGo..
...oygllmmdgGo..
...olmggggGmdo..
...ollmmmmmddo..
...oygggggggGo..
....ooooooooo...
"""
LEGGINGS = """
................
...oooooooooo...
...oywgwyggGo...
...ohlmmmmmdo...
...ohlmoommdo...
...ohlmoolmdo...
...ohlmoolmdo...
...oyggooggGo...
...ogwgoogyGo...
...oyggooggGo...
...ohlmoolmdo...
...ohlmoolmdo...
...ollmoolmdo...
...oyggooggGo...
...oooo..oooo...
"""
BOOTS = """
................
................
................
................
..oooo....oooo..
..oygo....oggo..
..ohlo....olmo..
..ohlo....olmo..
..ollo....olmo..
..olmoo..oolmo..
.ohhlmo..olllmo.
ohhllmo..olllmmo
oywgggo..oyggggo
oooooo....oooooo
"""
NUGGET = """
................
................
................
.....ooo........
....oywyo.......
...oywygGoo.....
...oyygGdgGo....
...ogGdmgyGGo...
....odmdgGGdo...
.....oddGGdo....
......ooddo.....
........oo......
"""
INGOT = """
................
................
................
................
..........ooo...
.......ooowwyoo.
....ooowwyyygGdo
.ooowwyyyyggGdmo
oyyyyyyyggGmdgdo
olwyyyyggGmdgddo
olmlwyygGmggddo.
omgmmlwGmdgdoo..
.odgmmmddgdoo...
..oodgmddoo.....
....ooooo.......
"""
# a slab of blackstone with gold beaten into it; the arrow says up, as the game's own says
TEMPLATE = """
................
...oooooooooo...
..oygllllllgGo..
..ogllowwollgo..
..olloywygollo..
..oloywyygGolo..
..ooywyyyggGoo..
..ooooyygGoooo..
..ommoyygGommo..
..ommoyygGommo..
..ommoyggGomdo..
..ommmoooommdo..
..ogmmmmmmddGo..
..oyGmmddddGgo..
...oooooooooo...
................
"""
SPRITES = {"gilded_netherite_sword": SWORD, "gilded_netherite_pickaxe": PICKAXE, "gilded_netherite_axe": AXE, "gilded_netherite_shovel": SHOVEL,
           "gilded_netherite_hoe": HOE, "gilded_netherite_spear": SPEAR, "gilded_netherite_helmet": HELMET, "gilded_netherite_chestplate": CHESTPLATE,
           "gilded_netherite_leggings": LEGGINGS, "gilded_netherite_boots": BOOTS, "gilded_nugget": NUGGET, "gilded_ingot": INGOT,
           "gilded_upgrade_smithing_template": TEMPLATE}
ICONS = ["zt_" + name for name in SPRITES]


def sprite(rows, ink=INK):
    c = Canvas(16, 16, CLEAR)
    for y, row in enumerate(rows.strip("\n").split("\n")):
        for x, k in enumerate(row):
            if k != ".":
                c.px(x, y, ink[k])
    return c


# =============================================================================
# As it's worn
# =============================================================================
PLATE = {"outline": INK["o"], "deep": (36, 29, 34), "dark": INK["d"], "mid": (70, 62, 68), "light": (98, 89, 96), "glint": INK["h"]}


def worn(layer):
    """The plates in netherite, and gold along each edge a smith could reach: the brow, the collar, the hem, the cuffs."""
    c = G.armor_layer(layer, PLATE, 19000 + layer)
    mask = G.coverage(layer)
    noise = fbm(64, 32, 19010 + layer, cell=3, octaves=2)
    gold = (INK["G"], INK["g"], INK["y"], INK["w"])

    def gild(x, y, k=0.0):
        """One pixel of it, brighter here and there."""
        t = min(2.99, max(0.0, noise[y, x] * 2.6 + k))
        c.px(x, y, lerp(gold[int(t)], gold[int(t) + 1], t % 1))

    def face(box, name):
        x, y, w, h = (int(v) for v in box_faces(*box)[name])
        return x, y, w, h

    def edge(box, name, last=False, k=0.0, cols=None):
        """The top row a face has (or its last)."""
        x, y, w, h = face(box, name)
        for q in range(w):
            rows = [r for r in range(h) if mask[y + r, x + q]]
            if rows and (cols is None or q in cols):
                gild(x + q, y + (rows[-1] if last else rows[0]), k)
    sides = ("front", "back", "right", "left")
    if layer == 1:
        # the helmet: a band about the brow, a ridge over the crown, a stone of gold in the middle of it
        x, y, w, h = face(G.HEAD, "front")
        for q in range(w):
            gild(x + q, y + 2, 0.4)
        for px, py in ((3, 1), (4, 1), (3, 3), (4, 3)):
            c.px(x + px, y + py, INK["y"] if py == 1 else INK["G"])
            mask[y + py, x + px] = True
        for side in ("right", "left", "back"):
            x, y, w, h = face(G.HEAD, side)
            for q in range(w):
                gild(x + q, y + 2)
        x, y, w, h = face(G.HEAD, "top")
        for r in range(h):
            for q in (3, 4):
                gild(x + q, y + r, 0.3 if q == 3 else -0.4)
        # the chest: a collar, a plate over the heart, the hem
        for side in sides:
            edge(G.BODY, side)
            edge(G.BODY, side, last=True, k=-0.3)
        x, y, w, h = face(G.BODY, "front")
        for r, row in enumerate(("...ww...", "..gyyg..", "..GggG..", "...GG...")):
            for q, k in enumerate(row):
                if k != ".":
                    c.px(x + q, y + 2 + r, INK[k])
        x, y, w, h = face(G.BODY, "back")
        for r in range(1, 9):
            gild(x + 3 + (r % 2), y + r, -0.2)
        for side in sides:
            edge(G.ARM, side, last=True)
        x, y, w, h = face(G.ARM, "top")
        for r in range(h):
            for q in range(w):
                if r in (0, h - 1) or q in (0, w - 1):
                    gild(x + q, y + r)
        # the boots: a cuff, and the toes
        for side in sides:
            edge(G.LEG, side, k=0.2)
        x, y, w, h = face(G.LEG, "front")
        for q in range(w):
            gild(x + q, y + h - 1, 0.2)
    else:
        for side in sides:
            edge(G.BODY, side, k=0.3)
        x, y, w, h = face(G.BODY, "front")
        c.px(x + 3, y + 9, INK["w"])
        c.px(x + 4, y + 9, INK["y"])
        # the knees
        x, y, w, h = face(G.LEG, "front")
        for r, row in enumerate((".yg.", "gwyg", ".gG.")):
            for q, k in enumerate(row):
                if k != ".":
                    c.px(x + q, y + 4 + r, INK[k])
        for side in sides:
            edge(G.LEG, side, last=True, k=-0.2)
    return c


SPEAR_HEAD = """
owoo........
oywyoo......
oyhhgyoo....
.oghhhhgyo..
.oyhhlllgyo.
..oghlllllgo
..oyglllmgo.
...oglmmgGo.
...oyglgGoRo
....ogmgo...
.....ooo....
"""


def held_spear():
    """The spear at twice the icon's size, its tip in the corner, as the game's own are laid out."""
    c = Canvas(32, 32, CLEAR)
    for k in range(8, 31):
        # (gold wound about it where it's held, and at its foot)
        band = 17 <= k <= 21 or k >= 29
        a, b = ("y", "G") if band and k % 2 else ("g", "D") if band else ("r", "R") if k % 3 else ("R", "R")
        c.px(k + 1, k, INK[a])
        c.px(k, k + 1, INK[b])
        c.px(k, k, INK["g"] if band else INK["r"])
    c.px(31, 31, INK["y"])
    for y, row in enumerate(SPEAR_HEAD.strip("\n").split("\n")):
        for x, k in enumerate(row):
            if k != ".":
                c.px(x, y, INK[k])
    return c


# =============================================================================
# The Block Extractor
# =============================================================================
IRON = ((96, 98, 104), (150, 152, 158), (196, 198, 202), (232, 233, 236))
STONE = ((58, 34, 92), (112, 72, 168), (164, 118, 214), (226, 196, 252))
LIT = ((150, 92, 216), (194, 142, 244), (228, 192, 255), (255, 246, 255))
REDSTONE = ((62, 6, 6), (116, 12, 10), (170, 24, 16), (214, 52, 36))
REDSTONE_LIT = ((150, 16, 10), (226, 40, 22), (255, 92, 52), (255, 206, 160))


def tone(stops, t):
    t = max(0.0, min(0.999, t)) * (len(stops) - 1)
    return lerp(stops[int(t)], stops[int(t) + 1], t % 1)


def iron():
    """Brushed iron: grained along, lit at its upper edges, a rivet in each corner."""
    c = Canvas(16, 16, CLEAR)
    grain = np.random.default_rng(19100).random((16, 16))
    soft = fbm(16, 16, 19101, cell=6, octaves=2)
    for y in range(16):
        for x in range(16):
            row = (grain[y, 0] + grain[y, x // 5]) / 2
            t = 0.42 + (row - 0.5) * 0.3 + (soft[y, x] - 0.5) * 0.35
            if y == 0 or x == 0:
                t += 0.3
            if y == 15 or x == 15:
                t -= 0.34
            c.px(x, y, tone(IRON, t))
    for x, y in ((2, 2), (13, 2), (2, 13), (13, 13)):
        c.px(x, y, IRON[3])
        c.px(x, y + 1, IRON[0])
    return c


def crystal(stops, seed):
    """Amethyst, cut: facets that lean, one bright edge between each two."""
    c = Canvas(16, 16, CLEAR)
    soft = fbm(16, 16, seed, cell=5, octaves=2)
    for y in range(16):
        for x in range(16):
            f = (x * 1.0 + y * 0.5) % 5
            t = 0.2 + f * 0.13 + (soft[y, x] - 0.5) * 0.5
            if f < 1:
                t += 0.45
            c.px(x, y, tone(stops, t))
    return c


def core(stops, seed):
    """What drives it: a plate of redstone let into the iron, with its lines running out to the four posts."""
    c = iron()
    soft = fbm(16, 16, seed, cell=3, octaves=2)
    for y in range(16):
        for x in range(16):
            dx, dy = abs(x - 7.5), abs(y - 7.5)
            d = math.hypot(dx, dy)
            line = abs(dx - dy) < 0.6 and d < 8.6
            if d < 4.4 or line:
                t = 0.95 - d / 7.5 + (soft[y, x] - 0.5) * 0.5 if d < 4.4 else 0.4 + (soft[y, x] - 0.5) * 0.5
                c.px(x, y, tone(stops, t))
            elif d < 5.4:
                c.px(x, y, IRON[0])
    return c


def particle_mote():
    """A fleck of gold: four sides, bright in the middle."""
    c = Canvas(8, 8, CLEAR)
    for y in range(8):
        for x in range(8):
            d = abs(x - 3.5) + abs(y - 3.5)
            if d <= 3:
                c.px(x, y, (255, 255, 255, 255) if d <= 1 else (255, 236, 170, 235) if d <= 2 else (255, 206, 110, 150))
    return c


def main():
    for name, rows in SPRITES.items():
        sprite(rows).save(out("textures", "items", "zt_%s.png" % name))
    for layer in (1, 2):
        worn(layer).save(out("textures", "models", "armor", "zt_gilded_netherite_%d.png" % layer))
    held_spear().save(out("textures", "entity", "zt_gilded_netherite_spear.png"))
    iron().save(out("textures", "blocks", "zt_extractor_iron.png"))
    crystal(STONE, 19110).save(out("textures", "blocks", "zt_extractor_crystal.png"))
    crystal(LIT, 19110).save(out("textures", "blocks", "zt_extractor_crystal_lit.png"))
    core(REDSTONE, 19120).save(out("textures", "blocks", "zt_extractor_core.png"))
    core(REDSTONE_LIT, 19120).save(out("textures", "blocks", "zt_extractor_core_lit.png"))
    particle_mote().save(out("textures", "particle", "zt_gold_fleck.png"))
    print("gilded netherite and the extractor drawn")
    if "--look" in sys.argv:
        look(sys.argv[sys.argv.index("--look") + 1])


def look(folder):
    from PIL import Image
    os.makedirs(folder, exist_ok=True)
    sheet = Image.new("RGBA", (1240, 860), (120, 120, 128, 255))
    for i, name in enumerate(SPRITES):
        im = Image.open(out("textures", "items", "zt_%s.png" % name)).resize((160, 160), 0)
        sheet.alpha_composite(im, (10 + (i % 7) * 174, 10 + (i // 7) * 174))
    for i in (1, 2):
        sheet.alpha_composite(Image.open(out("textures", "models", "armor", "zt_gilded_netherite_%d.png" % i)).resize((512, 256), 0), (10 + (i - 1) * 530, 360))
    sheet.alpha_composite(Image.open(out("textures", "entity", "zt_gilded_netherite_spear.png")).resize((224, 224), 0), (10, 626))
    for i, n in enumerate(("iron", "crystal", "crystal_lit", "core", "core_lit")):
        sheet.alpha_composite(Image.open(out("textures", "blocks", "zt_extractor_%s.png" % n)).resize((176, 176), 0), (250 + i * 190, 640))
    sheet.save(os.path.join(folder, "gilded.png"))


if __name__ == "__main__":
    main()
