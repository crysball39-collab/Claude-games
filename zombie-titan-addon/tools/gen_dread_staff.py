"""Generates the Dreaded Staff, which the Dread Lich leaves when he falls, and the undead it calls up:

  zt:dreaded_staff       the item: his own staff, held upright in the hand, the green orb turning
                         between its claws. dreaded_staff.js runs its four abilities, which are his
                         own (crouch to switch, use to cast)
  zt:dread_ally_zombie, zt:dread_ally_skeleton, zt:dread_ally_knight
                         the allies it raises: the Necromancer's, turned green, tougher and harder
                         hitting; and a Dread Knight of the player's own. Tame, all of them
                         (gen_staff.py: loyal)

    python3 tools/gen_dread_staff.py      (after gen_staff.py and gen_dread_data.py: it borrows from both)
"""
import math
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
import holdpose  # noqa: E402
from geobuild import Geo, geometry_file  # noqa: E402
from gen_dread_art import big_staff, big_staff_skin, staff_parts  # noqa: E402
from gen_dread_data import KNIGHT_SCALE  # noqa: E402
from gen_fallout_data import register  # noqa: E402
from gen_nuke_data import dump, event, item, name_key  # noqa: E402
from gen_staff import bows, looks_of, loyal, swords  # noqa: E402
from gen_tower_art import CLEAR, out  # noqa: E402
from gen_tower_data import one  # noqa: E402
from texlib import Canvas, Painter  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")

ITEM = "zt:dreaded_staff"
ALLY = "zt:dread_ally_"

# =============================================================================
# The staff in the hand: the Lich's own, held lower down (it turns about the hand's bone, 24 up)
# =============================================================================
GRIP, BASE = 24, 10
CLAWS = BASE + 48.6
TOP = CLAWS + 9.5                       # the orb's middle


def staff_geometry():
    g = Geo("geometry.zt.dreaded_staff", 64, None, 4, 5, (0, 1.8, 0))
    staff_parts(g, 49)
    g.bone("staff", pivot=(0, GRIP, 0), cubes=big_staff(g, 0, 0, BASE, CLAWS, TOP))
    g.bones[-1]["binding"] = "q.item_slot_to_bone_name(c.item_slot)"
    o = (0, TOP, 0)
    g.bone("orb", "staff", o, cubes=[g.cube("orb", (-3.5, TOP - 3.5, -3.5))])
    g.bone("halo", "orb", o, cubes=[g.cube("halo", (-5.5, TOP - 5.5, -5.5))])
    g.bone("motes", "staff", o, cubes=[g.cube("mote", (6.6, TOP, 0)), g.cube("mote", (-7.4, TOP - 2, -2)),
                                      g.cube("mote", (-0.5, TOP + 4.6, 5)), g.cube("mote", (1, TOP - 4, -6))])
    return g


def staff_texture(g):
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    big_staff_skin(c, Painter(c, 9901), g, S)
    return c


def staff_icon():
    """32 x 32, pixel by pixel: a thick black staff from bottom left to top right, a skull on it, and
    the green orb in the grip of four hooked claws."""
    c = Canvas(32, 32, CLEAR)
    dark, mid, lit, edge = (13, 16, 16), (30, 36, 35), (66, 78, 73), (112, 128, 119)
    gold = (150, 132, 66)
    green, pale, white, deep = (44, 206, 96), (150, 255, 164), (236, 255, 232), (12, 96, 46)
    # the shaft, four pixels across, a thread of light winding up it
    for t in range(2, 17):
        for o, col in ((-1, edge if t % 5 == 0 else lit), (0, mid), (1, mid), (2, dark)):
            c.px(t + (o + 1) // 2, 31 - t + o // 2, col)
            c.px(t + o // 2, 31 - t + (o + 1) // 2, col)
    for t in (4, 5, 9, 10, 14):
        c.px(t, 31 - t, green)
        c.px(t + 1, 31 - t, pale if t % 2 else green)
    for t in (7, 12):                                                    # its bands
        for o in (-1, 0, 1):
            c.px(t + o, 31 - t + o, gold)
    for x, y in ((1, 29), (1, 30), (2, 30), (0, 30), (1, 31), (2, 31), (3, 31), (0, 29)):      # its foot
        c.px(x, y, lit if y < 30 else mid)
    # the skull the claws spring from
    for y, row in enumerate(("..XXX.", ".XXXXX", "XXXXXX", "XXXXXX", ".XXXX.", "..X.X.")):
        for x, ch in enumerate(row):
            if ch == "X":
                c.px(13 + x, 12 + y, edge if x + y < 5 else lit if x + y < 8 else mid)
    for x, y in ((14, 14), (17, 14)):
        c.px(x, y, pale)
        c.px(x, y + 1, green)
    # the orb
    cx, cy, r = 22.5, 8.5, 5.4
    for y in range(32):
        for x in range(32):
            d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
            if d <= r:
                e = math.hypot(x + 0.5 - cx + 1.4, y + 0.5 - cy + 1.4) / r       # (lit from the top left)
                c.px(x, y, white if e < 0.32 else pale if e < 0.68 else green if e < 1.12 else deep)
    # the claws that close round it: one, and the same across the staff
    claw = ((16, 12), (15, 11), (14, 10), (14, 9), (14, 8), (14, 7), (14, 6), (15, 5), (15, 4), (16, 3), (17, 2), (18, 2), (13, 8), (12, 7))
    for k, (x, y) in enumerate(claw):
        c.px(x, y, edge if k > 7 else lit)
        c.px(31 - y, 31 - x, lit if k > 7 else mid)
    for x, y in ((15, 9), (15, 8), (15, 7)):
        c.px(x, y, mid)
        c.px(31 - y, 31 - x, dark)
    for x, y in ((10, 3), (29, 2), (29, 21), (23, 1)):                    # motes that circle it
        c.px(x, y, pale)
    # a dark outline round it all
    mask = c.a[..., 3] > 0
    pad = np.pad(mask, 1)
    rim = (pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]) & ~mask
    for y, x in zip(*np.nonzero(rim)):
        c.px(int(x), int(y), (4, 14, 9))
    return c


# =============================================================================
# The allies
# =============================================================================
def recolored(source, name, turn):
    """A texture of ours in other colors (its see-through and glowing parts as they were)."""
    im = np.array(Image.open(out("textures", "entity", source + ".png")).convert("RGBA")).astype(float)
    rgb = im[..., :3]
    im[..., :3] = np.clip(turn(rgb[..., 0], rgb[..., 1], rgb[..., 2]), 0, 255)
    Image.fromarray(im.round().astype(np.uint8), "RGBA").save(out("textures", "entity", name + ".png"))


def green_for_blue(r, g, b):
    """The Necromancer's blue, turned to the Lich's green (what's gray stays gray, and darkens)."""
    much = np.clip((b - np.maximum(r, g)) / 60, 0, 1)                       # how blue it is
    green = np.stack([r * 0.8, b * 1.0, g * 0.62 + r * 0.1], -1)
    gray = np.stack([r * 0.94, g * 1.0, b * 0.84], -1)
    return green * much[..., None] + gray * (1 - much[..., None])


def polished(r, g, b):
    """A knight of the player's own: its steel cleaned to a pale green silver, its cloth bright."""
    level = np.maximum(np.maximum(r, g), b)
    cloth = (g > r * 1.35) & (g > b * 1.15) & (level < 170)
    steel = np.stack([r * 1.45 + 14, g * 1.62 + 22, b * 1.5 + 18], -1)
    bright = np.stack([r * 1.3 + 4, g * 1.75 + 14, b * 1.5 + 8], -1)
    glow = np.stack([r, g, b], -1)
    return np.where((level > 175)[..., None], glow, np.where(cloth[..., None], bright, steel))


def allies():
    recolored("zt_ally_zombie", "zt_dread_ally_zombie", green_for_blue)
    recolored("zt_ally_skeleton", "zt_dread_ally_skeleton", green_for_blue)
    recolored("zt_dread_knight", "zt_dread_ally_knight", polished)
    gear = "loot_tables/equipment/zt_dread_ally_%s.json"
    loyal(ALLY + "zombie", 50, swords(7), gear % "zombie", ("creeper",))
    loyal(ALLY + "skeleton", 40, bows(), gear % "skeleton")
    # (a creeper's blast is nothing much to a knight)
    loyal(ALLY + "knight", 90, {**swords(13), "minecraft:knockback_resistance": {"value": 0.8}}, None, (), 0.27, height=2.5, width=0.85)
    dump(BP, gear % "zombie", {"pools": [{"rolls": 1, "entries": [one("diamond_sword")]}]})
    dump(BP, gear % "skeleton", {"pools": [{"rolls": 1, "entries": [one("bow")]}]})
    colors = ("#0c1f14", "#3ee870")
    for kind in ("zombie", "skeleton"):
        looks_of(ALLY + kind, "zt_dread_ally_" + kind, "geometry.zt.ally_" + kind, colors, kind == "skeleton")
    dump(RP, "entity/dread_ally_knight.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": ALLY + "knight",
        "materials": {"default": "entity_emissive_alpha"},
        "textures": {"default": "textures/entity/zt_dread_ally_knight"},
        "geometry": {"default": "geometry.zt.dread_knight"},
        "scripts": {"scale": str(KNIGHT_SCALE), "animate": ["move", "look"]},
        "animations": {"move": "animation.zt.dread_knight.move", "look": "animation.common.look_at_target"},
        "render_controllers": ["controller.render.zt.glowite_default"],
    }}})


# =============================================================================
# Animations: the staff in the hand, and the player's poses as they cast
# =============================================================================
# its skull and its orb in the lower right of the player's own view; others see it carried upright
# beside them, a head taller than they are, its foot just off the floor
HELD = {
    "first": holdpose.hold((16.5, -27, 15), (11.5, 1.6, 19.5), GRIP, TOP, True, twist=20, scale=0.64),
    "third": {"position": [0, -1.0, -1.6], "rotation": [26, 0, 0], "scale": 0.7},
}
REST = (None, None)
SPIN = 5.0                              # seconds (dreaded_staff.js: CFG.spinTicks)
TURNS = 11                              # how often it goes round in that time


def gesture(seconds, first, third, bodies=None, step=0.05):
    return holdpose.gesture(HELD, GRIP, TOP, seconds, first, third, bodies, step=step)


def volley():
    """Triple Orb Shots: three thrusts, half a second apart (dreaded_staff.js: CFG.volleyEvery)."""
    first, third, left = [(0, *REST)], [(0, *REST)], [(0, (0, 0, 0))]
    for k in range(3):
        t = k * 0.5
        thrust = ((10.5, -15, 13), (4.5, -3, 46))
        out_ = ((-66, 0, 0), (0, 0.9, 0.8))
        drawn = ((13.5, -21, 13), (8, 3, 26))
        back = ((-38, 0, 4), (0, 1, 0.35))
        first += [(t + 0.08, *thrust), (t + 0.2, *thrust)]
        third += [(t + 0.08, *out_), (t + 0.2, *out_)]
        left += [(t + 0.08, (18, 0, -10)), (t + 0.2, (18, 0, -10))]
        if k < 2:
            first.append((t + 0.4, *drawn))
            third.append((t + 0.4, *back))
            left.append((t + 0.4, (4, 0, -4)))
    return gesture(1.5, first + [(1.5, *REST)], third + [(1.5, *REST)], {"leftArm": left + [(1.5, (0, 0, 0))]})


def slam():
    """Ground Slam: lifted in both hands, and its foot driven into the floor (at CFG.slamAt)."""
    up, down = ((7.5, -7, 21), (6.5, 42, 24)), ((7, -30, 20), (6, 9, 23))
    first = [(0, *REST), (0.2, *up), (0.3, *up), (0.4, *down), (0.75, *down), (1.1, *REST)]
    third = [(0, *REST), (0.2, (-150, 0, -16), (0, 1, -0.1)), (0.3, (-150, 0, -16), (0, 1, -0.1)), (0.4, (-44, 0, -12), (0, 1, 0.12)),
             (0.75, (-44, 0, -12), (0, 1, 0.12)), (1.1, *REST)]
    left = [(0, (0, 0, 0)), (0.2, (-152, 0, 20)), (0.3, (-152, 0, 20)), (0.4, (-48, 0, 22)), (0.75, (-48, 0, 22)), (1.1, (0, 0, 0))]
    return gesture(1.1, first, third, {"leftArm": left})


def spin():
    """Staff Spin: held straight out, and round and round. Others see the player whirl with it (all
    but the head, which the game keeps turned where they look); they themselves see it sweep past."""
    lift, still = 0.25, SPIN - 0.3
    keys = [(0, *REST)]
    n = TURNS * 12
    for k in range(n + 1):
        a = math.radians(-60 + 360 * k / 12)                                   # (it starts off to the right, and comes in from the right)
        t = lift + (still - lift) * k / n
        keys.append((t, (-9 * math.sin(a), -15, 9 * math.cos(a)), (-52 * math.sin(a), -9, 52 * math.cos(a))))
    out_ = ((0, 0, 84), (1, 0.12, 0))
    third = [(0, *REST), (lift, *out_), (still, *out_), (SPIN, *REST)]
    left = [(0, (0, 0, 0)), (lift, (0, 0, -74)), (still, (0, 0, -74)), (SPIN, (0, 0, 0))]
    a = holdpose.gesture(HELD, GRIP, TOP, SPIN, keys + [(SPIN, *REST)], third, {"leftArm": left}, step=1.0)
    turn = "math.mod(math.clamp((q.anim_time - %s) / %s, 0, 1) * %d, 360)" % (lift, round(still - lift, 3), 360 * TURNS)
    a["bones"]["root"] = {"rotation": [0, "v.is_first_person ? 0 : " + turn, 0]}
    return a


def animations():
    p = "animation.zt.dreaded."
    dump(RP, "animations/dreaded_staff.animation.json", {"format_version": "1.10.0", "animations": {
        p + "first_person": {"loop": True, "bones": {"staff": HELD["first"]}},
        p + "third_person": {"loop": True, "bones": {"staff": HELD["third"]}},
        # the orb bobs and turns, its halo flickers, four motes go round it
        p + "float": {"loop": True, "bones": {
            "orb": {"position": [0, "math.sin(q.life_time * 130) * 0.5", 0], "rotation": ["math.sin(q.life_time * 40) * 20", "q.life_time * 60", 0]},
            "halo": {"rotation": ["q.life_time * 35", "-q.life_time * 115", "q.life_time * 22"], "scale": "1.0 + math.sin(q.life_time * 190) * 0.1"},
            "motes": {"rotation": ["math.sin(q.life_time * 80) * 16", "q.life_time * 170", 0]},
        }},
        p + "volley": volley(),
        # Summon Undead: held up over the head in both hands
        p + "summon": gesture(1.5, [(0, *REST), (0.25, (9, -13, 21), (8, 40, 22)), (1.15, (9, -13, 21), (8, 40, 22)), (1.5, *REST)],
                              [(0, *REST), (0.25, (-140, 0, -20), (0, 1, 0)), (1.15, (-140, 0, -20), (0, 1, 0)), (1.5, *REST)],
                              {"leftArm": [(0, (0, 0, 0)), (0.25, (-150, 0, 24)), (1.15, (-150, 0, 24)), (1.5, (0, 0, 0))]}),
        p + "slam": slam(),
        p + "spin": spin(),
    }})


# =============================================================================
# The item
# =============================================================================
def staff_item():
    dump(BP, "items/dreaded_staff.json", item(ITEM, {
        "minecraft:icon": "zt_dreaded_staff",
        "minecraft:display_name": name_key(ITEM),
        "minecraft:max_stack_size": 1,
        "minecraft:hand_equipped": True,
        "minecraft:damage": 9,
        "minecraft:can_destroy_in_creative": False,
        "minecraft:fire_resistant": {"value": True},
        "minecraft:rarity": "epic",
        "minecraft:tags": {"tags": ["minecraft:is_sword"]},
        # (a use, so that tapping or holding use with it reaches dreaded_staff.js)
        "minecraft:use_modifiers": {"use_duration": 0.25, "movement_modifier": 1.0},
        "minecraft:cooldown": {"category": "zt_dreaded_staff", "duration": 0.25, "type": "use"},
    }, "equipment", "minecraft:itemGroup.name.sword"))
    dump(RP, "attachables/dreaded_staff.json", {"format_version": "1.10.0", "minecraft:attachable": {"description": {
        "identifier": ITEM,
        "materials": {"default": "entity_emissive_alpha", "halo": "entity_beam_additive"},
        "textures": {"default": "textures/entity/zt_dreaded_staff"},
        "geometry": {"default": "geometry.zt.dreaded_staff"},
        "animations": {"wield": "controller.animation.zt.staff.wield",
                       **{n: "animation.zt.dreaded." + n for n in ("first_person", "third_person", "float")}},
        "scripts": {"animate": ["wield", "float"]},
        "render_controllers": ["controller.render.zt.necromancer"],
    }}})


# =============================================================================
# Sounds and names
# =============================================================================
SOUNDS = {
    "zt.dreaded.switch": event([{"name": "sounds/block/beacon/power1", "volume": 0.4, "pitch": 0.9}], "player", 3.0, 12.0),
    "zt.dreaded.ready": event([{"name": "sounds/block/beacon/activate", "volume": 0.4, "pitch": 0.9}], "player", 3.0, 12.0),
}
VOICE = {"volume": 0.6, "pitch": [0.5, 0.62]}
ENTITY_SOUNDS = {
    ALLY + "zombie": {**VOICE, "events": {
        "ambient": "mob.zombie.say", "hurt": "mob.zombie.hurt", "death": "mob.zombie.death", "step": {"sound": "mob.zombie.step", "volume": 0.2}}},
    ALLY + "skeleton": {**VOICE, "events": {
        "ambient": "mob.stray.ambient", "hurt": {"sound": "mob.stray.hurt", "volume": 0.5}, "death": "mob.stray.death",
        "step": {"sound": "mob.skeleton.step", "volume": 0.4, "pitch": 0.8}}},
    ALLY + "knight": {"volume": 0.7, "pitch": [0.42, 0.5], "events": {
        "ambient": "mob.zombie.say", "hurt": {"sound": "mob.irongolem.hit", "volume": 0.7, "pitch": 0.85}, "death": "mob.zombie.death",
        "step": {"sound": "mob.irongolem.walk", "volume": 0.4, "pitch": 0.95}}},
}
NAMES = {
    "item.%s.name" % ITEM: "The Dreaded Staff",
    **{"entity.%s%s.name" % (ALLY, k): "Dread %s Ally" % k.capitalize() for k in ("zombie", "skeleton", "knight")},
}


def main():
    g = staff_geometry()
    staff_texture(g).save(out("textures", "entity", "zt_dreaded_staff.png"))
    staff_icon().save(out("textures", "items", "zt_dreaded_staff.png"))
    held = geometry_file(g)
    held["format_version"] = "1.16.0"    # (a bone bound to the item slot)
    dump(RP, "models/entity/dreaded_staff.geo.json", held)
    allies()
    animations()
    staff_item()
    register("dreaded_staff", ["zt_dreaded_staff"], [], {}, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("dreaded staff written")


if __name__ == "__main__":
    main()
