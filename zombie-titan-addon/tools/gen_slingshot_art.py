"""Draws the Slingshot (slingshot.js) and what flies from it:

  the slingshot in the hand     a forked branch, its handle bound in leather, two bands and a leather pouch. Its pouch
                                is drawn back as long as it's being used, and lets go (v.pull: 0 at rest, 1 drawn)
  its picture                   16 x 16
  what flies                    a nugget of copper, iron or gold, a lump of resin, a splinter of amethyst
  particles' pictures           chips, a drop of resin
  how it's held and drawn       for the player's own eyes, and for everybody else's

    python3 tools/gen_slingshot_art.py           write everything
    python3 tools/gen_slingshot_art.py --look D  and draw how it looks into the folder D
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import holdpose  # noqa: E402
from gen_nuke_data import dump  # noqa: E402
from gen_tower_art import out  # noqa: E402
from geobuild import Geo, geometry_file  # noqa: E402
from preview import to_preview  # noqa: E402
from texlib import Canvas, Painter, lerp  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
CLEAR = (0, 0, 0, 0)

BARK = ((58, 38, 20), (98, 68, 38), (136, 100, 60))
WOOD = ((132, 98, 56), (176, 136, 84), (206, 170, 114))          # where the bark's been cut off
LEATHER = ((92, 44, 22), (142, 74, 40), (186, 106, 62))
CORD = ((170, 166, 158), (214, 210, 202), (244, 242, 236))
# dark, middle, light, and a glint
METALS = {
    "copper": ((132, 58, 36), (210, 110, 74), (248, 164, 122), (255, 214, 184)),
    "iron": ((116, 116, 120), (186, 186, 190), (228, 228, 230), (255, 255, 255)),
    "gold": ((170, 104, 16), (240, 184, 44), (255, 228, 104), (255, 252, 204)),
    "amethyst": ((84, 52, 150), (146, 96, 218), (202, 158, 250), (246, 226, 255)),
    "resin": ((152, 52, 8), (232, 104, 18), (255, 156, 52), (255, 218, 140)),
}

# =============================================================================
# The slingshot in the hand: it's held where the bound bone turns (24 up)
# =============================================================================
GRIP, TOP = 21, 36                      # the middle of its handle; the tips of its fork
LEAN, ARM = 38, 6                       # how far its two arms lean out from where they part (degrees), and how long they are
TIP = (ARM * math.sin(math.radians(LEAN)) + 0.15, 34.4, 0.9)    # where a band's tied to the left one
HANG = 8                                # how long a band is
REST, DRAWN = (0, 27.9, 2.4), (0, 32.6, 14.5)                   # the pouch
REACH = 0.4                             # how much of that others see
S = 2                                   # texture pixels to a unit


def sling_geometry():
    g = Geo("geometry.zt.slingshot", 32, None, 3, 3, (0, 1.5, 0))
    g.gap = 1
    g.part("handle", 2, 10, 2)
    g.part("bound", 3, 5, 3)
    g.part("foot", 3, 1, 3)
    g.part("arm", 2, ARM, 2)
    g.part("prong", 2, 5, 2)
    g.part("knot", 3, 1, 3)
    g.part("band", 1, HANG, 1)
    g.part("pouch", 4, 3, 1)
    g.part("shot", 2, 2, 2)
    g.bone("sling", pivot=(0, 24, 0), cubes=[
        g.cube("handle", (-1, 18, -1)), g.cube("bound", (-1.5, 18.6, -1.5), inflate=-0.15), g.cube("foot", (-1.5, 17.3, -1.5), inflate=-0.1)])
    g.bones[-1]["binding"] = "q.item_slot_to_bone_name(c.item_slot)"
    x = ARM * math.sin(math.radians(LEAN))
    y = 27.2 + ARM * math.cos(math.radians(LEAN))
    for side, sign in (("left", 1), ("right", -1)):
        g.bone("fork_" + side, "sling", (0, 27.2, 0), cubes=[
            # (a cube's turn about z: the model's left is +x)
            g.cube("arm", (-1, 26.7, -1), rotation=(0, 0, sign * LEAN), pivot=(0, 27.2, 0)),
            g.cube("prong", (sign * x - 1, y - 0.9, -1), rotation=(0, 0, sign * 5), pivot=(sign * x, y, 0)),
            g.cube("knot", (sign * (x + 0.15) - 1.5, 33.9, -1.5), rotation=(0, 0, sign * 5), pivot=(sign * x, y, 0), inflate=-0.22)])
        tip = (sign * TIP[0], TIP[1], TIP[2])
        g.bone("band_" + side, "sling", tip, cubes=[g.cube("band", (tip[0] - 0.5, tip[1] - HANG, tip[2] - 0.5), inflate=-0.2)])
    g.bone("pouch", "sling", REST, cubes=[g.cube("pouch", (-2, REST[1] - 1.5, REST[2] - 0.5)),])
    g.bone("shot", "pouch", (0, REST[1], REST[2] - 1), cubes=[g.cube("shot", (-1, REST[1] - 1, REST[2] - 2.2))])
    return g


def sling_texture(g):
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 20011)
    for part in ("handle", "arm", "prong", "foot"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            cut = part == "foot" or (side in ("top", "bottom"))
            p.material(x, y, w, h, *(WOOD if cut else BARK), contrast=1.2, grain=0.3)
            if cut and side in ("top", "bottom"):                 # its rings
                c.rect(x + w // 2 - 1, y + h // 2 - 1, 2, 2, WOOD[0])
            elif part != "foot":                                  # the bark runs along it
                for i in range(int(w)):
                    for j in range(int(h)):
                        if (i * 3 + j // 3 * 5) % 7 == 0:
                            c.blend_px(x + i, y + j, BARK[0], 0.55)
                        elif (i * 5 + j // 4 * 3) % 9 == 0:
                            c.blend_px(x + i, y + j, BARK[2], 0.5)
            p.shade_edges(x, y, w, h, 0.12)
    # a patch of bare wood where the two arms part
    for side in ("front", "back"):
        x, y, w, h = g.faces("handle", S)[side]
        for k, (i, j) in enumerate(((1, 2), (2, 2), (1, 3), (2, 3), (2, 4), (1, 4), (2, 5))):
            c.px(x + i, y + j, WOOD[1 + k % 2])
    # leather wound round the handle, its edges lighter
    for side, (x, y, w, h) in g.faces("bound", S).items():
        p.material(x, y, w, h, *LEATHER, contrast=0.8, grain=0.25)
        if side in ("top", "bottom"):
            continue
        for j in range(int(h)):
            for i in range(int(w)):
                t = (j + (i + 1) // 3) % 3
                if t == 0:
                    c.blend_px(x + i, y + j, (58, 26, 12), 0.75)
                elif t == 1:
                    c.blend_px(x + i, y + j, LEATHER[2], 0.5)
    for side, (x, y, w, h) in g.faces("knot", S).items():
        p.material(x, y, w, h, *CORD, contrast=0.9, grain=0.2)
        if side not in ("top", "bottom"):
            for i in range(0, int(w), 2):
                c.blend_px(x + i, y + 1, (120, 114, 104), 0.7)
    for side, (x, y, w, h) in g.faces("band", S).items():
        p.material(x, y, w, h, *CORD, contrast=0.6, grain=0.12)
        for j in range(0, int(h), 3):
            for i in range(int(w)):
                c.blend_px(x + i, y + j, (150, 144, 134), 0.5)
    for side, (x, y, w, h) in g.faces("pouch", S).items():
        p.material(x, y, w, h, *LEATHER, contrast=0.9, grain=0.25)
        p.shade_edges(x, y, w, h, 0.3)
        if side in ("front", "back"):
            for i in (1, int(w) - 2):                             # stitches, where the bands go through
                for j in (1, 3, 4):
                    c.px(x + i, y + j, CORD[1])
    for side, (x, y, w, h) in g.faces("shot", S).items():
        p.material(x, y, w, h, (96, 92, 92), (146, 142, 142), (196, 194, 192), contrast=1.0)
        c.px(x + 1, y + 1, (236, 234, 232))
    return c


ICON = (
    "................",
    "..cc.......cc...",
    "..bBs.....sBb...",
    "..bBs.....sBb...",
    "..bB.s...s.Bb...",
    "..dBb.s.s.bBd...",
    "...bB.lLl.Bb....",
    "...dBblllbBd....",
    "....bBb.bBb.....",
    ".....bBBBb......",
    "......bBd.......",
    "......lLk.......",
    "......kLl.......",
    "......lLk.......",
    "......bBd.......",
    "......ddd.......",
)


def sling_icon():
    """The fork, the cord hanging from its tips, and the pouch in it."""
    ink = {"b": BARK[1], "B": BARK[2], "d": BARK[0], "c": CORD[1], "s": CORD[2], "l": LEATHER[1], "L": LEATHER[2], "k": LEATHER[0]}
    c = Canvas(16, 16, CLEAR)
    for y, row in enumerate(ICON):
        for x, ch in enumerate(row):
            if ch != ".":
                c.px(x + 1, y, ink[ch])
    # a dark line round it, as the game's own things have
    mask = c.a[..., 3] > 0
    pad = np.pad(mask, 1)
    edge = (pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]) & ~mask
    for y, x in zip(*np.nonzero(edge)):
        near = [c.a[j, i, :3] for j, i in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)) if 0 <= j < 16 and 0 <= i < 16 and mask[j, i]]
        cord = max(float(v.mean()) for v in near) > 195
        if not cord:
            c.px(int(x), int(y), (38, 24, 14))
    return c


# =============================================================================
# How it's drawn. Its moves are worked out here, at eleven moments from rest (0) to drawn (1)
# =============================================================================
def pouch_at(u):
    """First the bands go taut, then it comes back."""
    up = min(1.0, u * 2.4)
    return tuple(a + (b - a) * (up if k == 1 else u) for k, (a, b) in enumerate(zip(REST, DRAWN)))


def toward(tip, to):
    """How a band that hangs down from `tip` turns to end at `to`, and how long it has to be."""
    d = to_preview(np.array(to, float) - np.array(tip, float))
    long = float(np.linalg.norm(d))
    return holdpose._angles(holdpose._turn(np.array([0, -1.0, 0]), d)), long


def draw_animation():
    bones = {"band_left": {"rotation": {}, "scale": {}}, "band_right": {"rotation": {}, "scale": {}}, "pouch": {"position": {}, "rotation": {}}, "shot": {"scale": {}}}
    last = {"left": [0, 0, 0], "right": [0, 0, 0]}
    for k in range(11):
        u = k / 10
        t = "%.1f" % u
        at = pouch_at(u)
        for side, sign in (("left", 1), ("right", -1)):
            turn, long = toward((sign * TIP[0], TIP[1], TIP[2]), (sign * 1.7, at[1] + 0.2, at[2] - 0.1))
            last[side] = holdpose._nearest(turn, last[side])
            bones["band_" + side]["rotation"][t] = last[side]
            bones["band_" + side]["scale"][t] = [1, round(long / HANG, 3), 1]
        bones["pouch"]["position"][t] = [round(a - b, 2) for a, b in zip(at, REST)]
        bones["pouch"]["rotation"][t] = [round(-18 * (1 - min(1.0, u * 2.4)), 1), 0, 0]
        # (a key frame is always a list of three, for its scale too: with a single number there the game throws out the whole
        # file, and everything else that's in it: in 1.20.0 it was held just anyhow)
        bones["shot"]["scale"][t] = [1, 1, 1] if u > 0.05 else [0, 0, 0]
    # (not by its time: by how far it's drawn. To others not as far: the left hand has to get there. And it's longer than that, or
    # it might begin again the moment it's drawn)
    return {"loop": True, "animation_length": 1.5, "anim_time_update": "v.pull * (c.is_first_person ? 1.0 : %s)" % REACH, "bones": bones}


# In the player's own view it stands at the lower right, and as it's drawn it comes to the middle, its fork just under what
# they're looking at. Others see it stick out of the fist like a sword: with the arm raised it stands up
OWN = {
    "rest": holdpose.hold((11.5, -14.5, 20), (9.0, -1.5, 23.5), GRIP, TOP, True, twist=196, scale=0.86),
    "drawn": holdpose.hold((5.4, -15.4, 21.5), (4.4, -3.0, 23.5), GRIP, TOP, True, twist=166, scale=0.86),
}
OWN["drawn"]["rotation"] = holdpose._nearest(OWN["drawn"]["rotation"], OWN["rest"]["rotation"])
FIST = holdpose.limb_end(holdpose.THIRD_ARM[0], holdpose.THIRD_ARM[1], 9.6, first=False)
OTHERS = holdpose.hold(FIST, (FIST[0] + 0.5, FIST[1] + 15, FIST[2] + 30), GRIP, TOP, False, twist=0, scale=0.86)


def onward(a, b, shake=0.0):
    """What's to be added to the one value to come to the other, as far as it's drawn; held there, it trembles a little."""
    v = "%s * v.pull" % round(b - a, 2)
    return v + (" + (v.pull >= 1.0 ? math.sin(q.life_time * 1900.0) * %s : 0.0)" % shake if shake else "")


def animations():
    p = "animation.zt.slingshot."
    rest, drawn = OWN["rest"], OWN["drawn"]
    # how it's held has a file to itself, with nothing but numbers in it (as the staff's has): whatever else should ever be wrong
    # with it, it's in the hand the right way up
    dump(RP, "animations/slingshot_hold.animation.json", {"format_version": "1.10.0", "animations": {
        p + "first_person": {"loop": True, "bones": {"sling": rest}},
        p + "third_person": {"loop": True, "bones": {"sling": OTHERS}}}})
    # what's added to that as it's drawn, and the pouch and its bands
    dump(RP, "animations/slingshot_draw.animation.json", {"format_version": "1.10.0", "animations": {
        p + "first_person_draw": {"loop": True, "bones": {"sling": {
            "position": [onward(a, b, 0.05 if k == 0 else 0) for k, (a, b) in enumerate(zip(rest["position"], drawn["position"]))],
            "rotation": [onward(a, b) for a, b in zip(rest["rotation"], drawn["rotation"])]}}},
        p + "pull": draw_animation()}})
    # and the player's own arms
    dump(RP, "animations/slingshot_body.animation.json", {"format_version": "1.10.0", "animations": bodies()})
    dump(RP, "animation_controllers/slingshot.animation_controllers.json", {"format_version": "1.10.0", "animation_controllers": {
        "controller.animation.zt.slingshot.wield": {"initial_state": "first_person", "states": {
            "first_person": {"animations": ["first_person", "first_person_draw"], "transitions": [{"third_person": "!c.is_first_person"}]},
            "third_person": {"animations": ["third_person"], "transitions": [{"first_person": "c.is_first_person"}]}}}}})


# how the player stands as others see them: the right arm out straight, the left hand at the pouch, and then back with it
AIM, NEAR, BACK = (-62, -20, 0), (-98, 38, 0), (-114, 48, 0)


def bodies():
    def arm(turn, follow=True):
        v = ["%s + q.target_x_rotation" % turn[0], "%s + q.target_y_rotation * 0.6" % turn[1], turn[2]] if follow else list(turn)
        return ["v.is_first_person ? 0 : (%s)" % x if x else 0 for x in v]

    nil = [0, 0, 0]
    return {
        # up, and back with the pouch in 0.6 seconds: and so it's held
        "animation.zt.slingshot.draw": {"animation_length": 0.6, "loop": "hold_on_last_frame", "bones": {
            "rightArm": {"rotation": {"0.0": nil, "0.12": arm(AIM), "0.6": arm(AIM)}},
            "leftArm": {"rotation": {"0.0": nil, "0.12": arm(NEAR), "0.6": arm(BACK)}}}},
        # let go of: the left hand flies back, the right one jerks
        "animation.zt.slingshot.loose": {"animation_length": 0.4, "bones": {
            "rightArm": {"rotation": {"0.0": arm(AIM), "0.06": arm((AIM[0] - 9, AIM[1], 0)), "0.16": arm(AIM), "0.4": nil}},
            "leftArm": {"rotation": {"0.0": arm(BACK), "0.08": arm((-62, 8, -14)), "0.18": arm((-50, 6, -12)), "0.4": nil}}}},
    }


# =============================================================================
# What flies
# =============================================================================
def nugget_geometry():
    """A lump, whichever metal it is (or resin)."""
    g = Geo("geometry.zt.sling_nugget", 16, 16, 1, 1, (0, 0.1, 0))
    g.part("lump", 2, 2, 3)
    g.part("side", 3, 1, 2)
    g.bone("shot", None, (0, 1.5, 0), cubes=[g.cube("lump", (-1, 0.5, -1.5)), g.cube("side", (-1.5, 1, -1), inflate=0.05)])
    return g


def splinter_geometry():
    """A splinter of amethyst: it flies point first."""
    g = Geo("geometry.zt.sling_splinter", 16, 16, 1, 1, (0, 0.1, 0))
    g.part("long", 1, 1, 6)
    g.part("thick", 2, 2, 3)
    g.bone("shot", None, (0, 1.5, 0), cubes=[g.cube("long", (-0.5, 1, -3.5), inflate=-0.05), g.cube("thick", (-1, 0.5, -1), inflate=-0.1)])
    return g


def shot_texture(g, metal, seed):
    dark, mid, light, glint = METALS[metal]
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, seed)
    for part in g.parts:
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, dark, mid, light, contrast=1.1, grain=0.15)
            tone = {"top": 0.35, "bottom": -0.5}.get(side, 0)
            for i in range(int(w)):
                for j in range(int(h)):
                    if tone:
                        c.blend_px(x + i, y + j, light if tone > 0 else dark, abs(tone))
            if side in ("top", "front", "left"):
                c.px(x + 1, y + (1 if h > 2 else 0), glint)
    return c


def chips():
    """Four chips in a row, 8 x 8 each: white, so that they take whatever color they're given."""
    c = Canvas(32, 8, CLEAR)
    for k, rows in enumerate((("..##..", ".####.", ".###..", "..#..."), (".##...", "#####.", ".####.", "...#.."), ("..#...", ".###..", "####..", ".##..."), ("....#.", "..###.", ".###..", "##...."))):
        for y, row in enumerate(rows):
            for x, ch in enumerate(row):
                if ch == "#":
                    v = 255 if y < 2 else 196
                    c.px(k * 8 + 1 + x, 2 + y, (v, v, v))
    return c


def drop():
    """A drop of resin, 8 x 16: it's long as it falls."""
    dark, mid, light, glint = METALS["resin"]
    c = Canvas(8, 16, CLEAR)
    for y in range(16):
        t = (y + 0.5) / 16
        r = 0.55 + 2.7 * max(0.0, math.sin(min(1.0, t * 1.06) * math.pi * 0.86)) ** 2.4 if t < 0.97 else 1.2
        for x in range(8):
            d = abs(x + 0.5 - 4)
            if d <= r:
                c.px(x, y, lerp(light, mid, min(1, d / max(r, 0.1))) if x < 4.5 else lerp(mid, dark, min(1, d / max(r, 0.1))))
    for x, y in ((3, 9), (3, 10), (2, 10)):
        c.px(x, y, glint)
    return c


def blob():
    """Resin that's landed on something, 16 x 16, seen from above."""
    dark, mid, light, glint = METALS["resin"]
    rng = np.random.default_rng(20031)
    c = Canvas(16, 16, CLEAR)
    bumps = rng.uniform(0.7, 1.15, 9)
    for y in range(16):
        for x in range(16):
            dx, dy = x + 0.5 - 8, y + 0.5 - 8
            a = (math.atan2(dy, dx) / (2 * math.pi) % 1) * 9
            k = int(a) % 9
            r = 6.4 * (bumps[k] * (1 - a % 1) + bumps[(k + 1) % 9] * (a % 1))
            d = math.hypot(dx, dy)
            if d <= r:
                c.px(x, y, dark if d > r - 1.1 else lerp(light, mid, d / r))
    for x, y in ((6, 5), (5, 6), (6, 6), (9, 9)):
        c.px(x, y, glint)
    return c


def main():
    g = sling_geometry()
    sling_texture(g).save(out("textures", "entity", "zt_slingshot.png"))
    held = geometry_file(g)
    held["format_version"] = "1.16.0"    # (a bone bound to the item slot)
    dump(RP, "models/entity/slingshot.geo.json", held)
    sling_icon().save(out("textures", "items", "zt_slingshot.png"))
    lump, splinter = nugget_geometry(), splinter_geometry()
    dump(RP, "models/entity/sling_shots.geo.json", geometry_file(lump, splinter))
    for k, metal in enumerate(METALS):
        shot_texture(splinter if metal == "amethyst" else lump, metal, 20021 + k).save(out("textures", "entity", "zt_sling_%s.png" % metal))
    chips().save(out("textures", "particle", "zt_chips.png"))
    drop().save(out("textures", "particle", "zt_resin_drop.png"))
    blob().save(out("textures", "particle", "zt_resin_blob.png"))
    animations()
    print("slingshot drawn")


if __name__ == "__main__":
    main()
