"""Generates the Necromancer's Staff, which he leaves when he falls, and the undead it calls up:

  zt:necromancer_staff   the item: his own staff, a size smaller, held upright in the hand, the blue
                         orb floating and turning between its claws. staff.js runs its two
                         abilities (crouch to switch, use to cast)
  zt:ally_zombie, zt:ally_skeleton
                         the allies it raises: dead men in his black hood and cape, his orb burning
                         on them, one with a sword and one with a bow. They're tame (as a wolf is):
                         they follow whoever raised them, and fight whatever hurts them, whatever
                         they hurt, and any monster that comes near
  zt:soul_shot, zt:soul_arrow
                         what an ally's bow looses, and the blue arrow the script makes of it (it
                         flies past everyone it shouldn't hurt)

    python3 tools/gen_staff.py      (after gen_tower_data.py: it borrows from the tower's art and data)
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import holdpose  # noqa: E402
from geobuild import Geo, geometry_file  # noqa: E402
from gen_crab_data import billboard, particle  # noqa: E402
from gen_fallout_art import arrow_geometry, arrow_texture  # noqa: E402
from gen_fallout_data import bow_shot, register, several, walker  # noqa: E402
from gen_glowite_data import bow_attack, client_mob, fade  # noqa: E402
from gen_nuke_data import ENTITY_FORMAT, drifting, dump, event, int_prop, is_family, item, name_key  # noqa: E402
from gen_tower_art import (BONE_FACE, CLEAR, DEAD_FACE, GLOW, GLOW_DIM, GLOW_HOT, GLOW_SOFT, ORB_OVER, ROBE,  # noqa: E402
                           ROBE_EDGE, dead_geometry, face, folds, out, rag, staff_cubes, staff_skin, tatter)
from gen_tower_data import one  # noqa: E402
from texlib import Canvas, Painter  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")

ITEM = "zt:necromancer_staff"
ZOMBIE, SKELETON = "zt:ally_zombie", "zt:ally_skeleton"
SHOT, ARROW = "zt:soul_shot", "zt:soul_arrow"

# =============================================================================
# The staff in the hand: it's held where the bound bone turns (24 up)
# =============================================================================
GRIP, BASE, FOOT = 24, 13, 40


def staff_geometry():
    g = Geo("geometry.zt.necromancer_staff", 32, None, 3, 4, (0, 1.5, 0))
    g.part("shaft", 1, FOOT - BASE, 1)
    g.part("collar", 2, 2, 2)
    g.part("ferrule", 2, 1, 2)
    g.part("claw", 1, 5, 1)
    g.part("claw_tip", 1, 3, 1)
    g.part("orb", 4, 4, 4)
    g.part("halo", 6, 6, 6)
    g.part("mote", 1, 1, 1)
    g.bone("staff", pivot=(0, GRIP, 0), cubes=staff_cubes(g, 0, 0, BASE, FOOT, GRIP + 3))
    g.bones[-1]["binding"] = "q.item_slot_to_bone_name(c.item_slot)"
    oy = FOOT + ORB_OVER
    g.bone("orb", "staff", (0, oy, 0), cubes=[g.cube("orb", (-2, oy - 2, -2))])
    g.bone("halo", "orb", (0, oy, 0), cubes=[g.cube("halo", (-3, oy - 3, -3))])
    g.bone("motes", "staff", (0, oy, 0), cubes=[g.cube("mote", (4.2, oy, 0)), g.cube("mote", (-4.8, oy - 1.5, -1.5)),
                                               g.cube("mote", (-0.5, oy + 2.8, 3))])
    return g


def staff_texture(g):
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    staff_skin(c, Painter(c, 9501), g, S)
    return c


def staff_icon():
    """32 x 32, pixel by pixel: the staff from bottom left to top right, the orb between its claws."""
    c = Canvas(32, 32, CLEAR)
    dark, mid, lit = (20, 20, 28), (40, 40, 52), (84, 86, 108)
    steel, blue, pale, white = (150, 156, 180), (58, 132, 255), (140, 204, 255), (238, 248, 255)
    # the shaft, three pixels wide, a thread of light winding up it
    for t in range(3, 18):
        for o, col in ((-1, lit), (0, mid), (1, dark)):
            c.px(t + o, 31 - t + o, col)
    for t in (5, 6, 10, 11, 15):
        c.px(t, 31 - t, blue)
    for x, y in ((2, 29), (1, 28), (3, 30), (2, 30), (1, 29)):              # its foot
        c.px(x, y, lit if y < 29 else mid)
    # the collar the claws spring from, a light in it
    for x in range(16, 20):
        for y in range(12, 16):
            c.px(x, y, lit if x == 16 or y == 12 else mid)
    for x, y in ((17, 13), (18, 13), (17, 14), (18, 14)):
        c.px(x, y, pale if (x, y) == (17, 13) else blue)
    # the orb
    cx, cy, r = 22.5, 8.5, 4.6
    for y in range(32):
        for x in range(32):
            d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
            if d <= r:
                e = math.hypot(x + 0.5 - cx + 1.3, y + 0.5 - cy + 1.3) / r       # (lit from the top left)
                c.px(x, y, white if e < 0.34 else pale if e < 0.72 else blue if e < 1.12 else (26, 78, 214))
    # two claws closing round it: one, and the same across the staff
    claw = ((16, 11), (15, 10), (15, 9), (15, 8), (15, 7), (15, 6), (16, 5), (17, 4), (18, 3))
    for k, (x, y) in enumerate(claw):
        c.px(x, y, steel if k > 6 else lit)
        c.px(30 - y, 30 - x, steel if k > 6 else mid)
    # motes that circle it
    for x, y in ((11, 4), (28, 2), (29, 18)):
        c.px(x, y, pale)
    # a dark outline round it all
    mask = c.a[..., 3] > 0
    pad = np.pad(mask, 1)
    edge = (pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]) & ~mask
    for y, x in zip(*np.nonzero(edge)):
        c.px(int(x), int(y), (8, 12, 30))
    return c


# =============================================================================
# The allies: the tower's dead men, in his hood and cape
# =============================================================================
def ally_geometry(ident, skeleton):
    g = dead_geometry(ident, skeleton)
    g.part("hood", 9, 9, 9)
    g.part("peak", 5, 3, 5)
    g.part("tail", 3, 2, 4)
    g.part("mantle", 10, 3, 6)
    g.part("cape", 9, 15, 1)
    bones = {b["name"]: b for b in g.bones}
    bones["head"]["cubes"] += [
        g.cube("hood", (-4.5, 23.7, -4.6)),
        g.cube("peak", (-2.5, 30.9, -0.8), rotation=(-24, 0, 0), pivot=(0, 32, 0)),
        g.cube("tail", (-1.5, 31.6, 2.9), rotation=(-46, 0, 0), pivot=(0, 32.4, 3)),
    ]
    bones["body"]["cubes"].append(g.cube("mantle", (-5, 21.5, -3)))
    g.bone("cape", "body", (0, 23, 2.6), rotation=(7, 0, 0), cubes=[g.cube("cape", (-4.5, 8.2, 2.6))])
    return g


def robes(c, p, g, S, seed):
    """The hood, the mantle and the cape: black, torn at the hem, blue fire along their edges."""
    rng = np.random.default_rng(seed)
    for part in ("hood", "peak", "tail", "mantle", "cape"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if w < 1 or h < 1:
                continue
            p.material(x, y, w, h, *ROBE, contrast=0.9)
            if side not in ("top", "bottom") and h > 6:
                folds(c, x, y, w, h, S, rng)
            p.shade_edges(x, y, w, h, 0.2)
    x, y, w, h = g.faces("hood", S)["front"]
    for yy in range(int(h)):
        for xx in range(int(w)):                                         # it's open in front, like a pointed arch
            u = abs(xx + 0.5 - w / 2) / (w / 2 - 1)
            top = 1.6 + 4 * u ** 2.6
            if u <= 1 and yy >= top:
                c.px(x + xx, y + yy, CLEAR)
            elif yy >= top - 1.6:
                c.px(x + xx, y + yy, GLOW if (xx + yy) % 3 else GLOW_SOFT)
    x, y, w, h = g.faces("hood", S)["bottom"]
    c.rect(x + S, y, w - 2 * S, h, CLEAR)
    for side, (x, y, w, h) in g.faces("mantle", S).items():
        if side not in ("top", "bottom"):
            c.rect(x, y, w, 1, ROBE_EDGE[2])
            for xx in range(int(x), int(x + w)):
                c.px(xx, y + h - 1 - (xx % 4 == 0), GLOW if xx % 4 else GLOW_SOFT)
    for side in ("front", "back"):
        x, y, w, h = g.faces("cape", S)[side]
        emblem(c, x + w / 2, y + 6.4 * S)
        c.rect(x, y, 1, h, GLOW_DIM)
        c.rect(x + w - 1, y, 1, h, GLOW_DIM)
        tatter(c, x, y, w, h, 3 * S, rng)
    for side, (x, y, w, h) in g.faces("cape", S).items():                # (its edges stop short of the torn hem)
        if side == "bottom":
            c.rect(x, y, w, h, CLEAR)
        elif side in ("left", "right"):
            c.rect(x, y + h - 3 * S, w, 3 * S, CLEAR)


def emblem(c, cx, cy, r=3.2):
    """His sign: the orb, and four claws round it."""
    for yy in range(int(cy - 8), int(cy + 8)):
        for xx in range(int(cx - 8), int(cx + 8)):
            d = math.hypot(xx + 0.5 - cx, yy + 0.5 - cy)
            a = math.degrees(math.atan2(yy + 0.5 - cy, xx + 0.5 - cx)) % 90
            if d <= r * 0.72:
                c.px(xx, yy, GLOW_HOT if d < r * 0.4 else GLOW)
            elif r * 1.3 < d <= r * 1.75 and 14 < a < 76:
                c.px(xx, yy, GLOW)


def ally_zombie():
    g = ally_geometry("geometry.zt.ally_zombie", False)
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9511)
    skin = ((58, 82, 112), (88, 120, 152), (128, 164, 190))              # cold and blue, the life in it his
    cloth = ((20, 20, 34), (32, 34, 54), (50, 54, 80))
    for part in ("head", "arm_r", "arm_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *skin, contrast=1.0)
            p.shade_edges(x, y, w, h, 0.2)
    face(c, g.faces("head", S)["front"], DEAD_FACE, {"K": (12, 15, 26), "G": GLOW, "H": GLOW_HOT, "t": (188, 196, 204)})
    for part in ("body", "leg_r", "leg_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *cloth, contrast=0.9)
            p.shade_edges(x, y, w, h, 0.2)
    # a sleeve to the elbow with a band of light round it, and bound wrists
    for part in ("arm_r", "arm_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if side == "top":
                p.material(x, y, w, h, *cloth, contrast=0.8)
            elif side != "bottom":
                p.material(x, y, w, 6 * S, *cloth, contrast=0.9)
                c.rect(x, y + 6 * S - 2, w, 1, GLOW)
                c.rect(x, y + 6 * S - 1, w, 1, (12, 12, 20))
                for k in range(3):
                    c.rect(x, y + (8.4 + k * 1.1) * S, w, 1, (150, 146, 134))
    for part in ("leg_r", "leg_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            if side not in ("top", "bottom"):
                for k in range(3):
                    c.rect(x, y + (7 + k * 1.6) * S, w, S * 0.5, (96, 100, 110))
    x, y, w, h = g.faces("body", S)["front"]
    emblem(c, x + w / 2, y + 6.8 * S)
    rag(c, g, S, 9512)
    robes(c, p, g, S, 9513)
    c.save(out("textures", "entity", "zt_ally_zombie.png"))
    return g


def ally_skeleton():
    g = ally_geometry("geometry.zt.ally_skeleton", True)
    S = 2
    c = Canvas(g.tw * S, g.th * S, CLEAR)
    p = Painter(c, 9521)
    bone, dark = ((92, 116, 146), (142, 170, 200), (196, 218, 238)), (16, 20, 36)
    for part in ("head", "body", "arm_r", "arm_l", "leg_r", "leg_l"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, *bone, contrast=0.9)
            p.shade_edges(x, y, w, h, 0.2)
    face(c, g.faces("head", S)["front"], BONE_FACE, {"K": dark, "G": GLOW, "H": GLOW_HOT, "t": (214, 226, 238)})
    for side, (x, y, w, h) in g.faces("body", S).items():                # open ribs, his light burning in them
        if side in ("top", "bottom"):
            continue
        for j in range(5):
            top = y + (1 + j * 1.9) * S
            if side in ("front", "back"):
                for gx in (x + S, x + w / 2 + S * 0.75):
                    c.rect(gx, top, w / 2 - 1.75 * S, S, CLEAR)
            else:
                c.rect(x + S * 0.5, top, w - S, S, CLEAR)
    for side, (x, y, w, h) in g.faces("soul", S).items():
        c.rect(x, y, w, h, GLOW)
        if w > 2 and h > 2:
            c.rect(x + 1, y + 1, w - 2, h - 2, GLOW_HOT)
    for part in ("arm_r", "arm_l", "leg_r", "leg_l"):                    # and in every joint
        for side, (x, y, w, h) in g.faces(part, S).items():
            if side not in ("top", "bottom"):
                c.rect(x, y + 5.5 * S, w, 1, GLOW)
                c.rect(x, y + 5.5 * S + 1, w, 1, dark)
    rag(c, g, S, 9522)
    robes(c, p, g, S, 9523)
    c.save(out("textures", "entity", "zt_ally_skeleton.png"))
    return g


def soul_arrow():
    """A Radioactive Skeleton's arrow, its green turned to his blue."""
    g = arrow_geometry()
    g.ident = "geometry.zt.soul_arrow"
    c = arrow_texture(g)
    r, gr, b = (c.a[..., k].copy() for k in range(3))
    c.a[..., 0], c.a[..., 1], c.a[..., 2] = b * 0.8, (r + gr) * 0.42, gr
    c.save(out("textures", "entity", "zt_soul_arrow.png"))
    return g


def art():
    g = staff_geometry()
    staff_texture(g).save(out("textures", "entity", "zt_necromancer_staff.png"))
    staff_icon().save(out("textures", "items", "zt_necromancer_staff.png"))
    held = geometry_file(g)
    held["format_version"] = "1.16.0"    # (a bone bound to the item slot)
    dump(RP, "models/entity/necromancer_staff.geo.json", held)
    dump(RP, "models/entity/staff_allies.geo.json", geometry_file(ally_zombie(), ally_skeleton(), soul_arrow()))


# =============================================================================
# Animations: the staff in the hand, and the player's poses as they cast
# =============================================================================
FP = "c.is_first_person"


TOP = FOOT + ORB_OVER                       # the orb's middle
# the staff's upper half in the lower right of the player's own view, its orb a little over the
# middle; others see it carried upright beside them, its foot just off the floor
HELD = {
    "first": holdpose.hold((13.2, -14.5, 15), (10.5, 2.4, 18.5), GRIP, TOP, True, twist=20, scale=0.8),
    "third": {"position": [0, -1.0, -1.5], "rotation": [28, 0, 0], "scale": 0.85},
}
REST = (None, None)


def gesture(seconds, first, third, bodies=None):
    return holdpose.gesture(HELD, GRIP, TOP, seconds, first, third, bodies)


def animations():
    p = "animation.zt.staff."
    dump(RP, "animations/staff.animation.json", {"format_version": "1.10.0", "animations": {
        p + "first_person": {"loop": True, "bones": {"staff": HELD["first"]}},
        p + "third_person": {"loop": True, "bones": {"staff": HELD["third"]}},
        # the orb bobs and turns, its halo flickers, three motes go round it
        p + "float": {"loop": True, "bones": {
            "orb": {"position": [0, "math.sin(q.life_time * 150) * 0.4", 0], "rotation": ["math.sin(q.life_time * 45) * 18", "q.life_time * 70", 0]},
            "halo": {"rotation": ["q.life_time * 40", "-q.life_time * 130", "q.life_time * 25"], "scale": "1.0 + math.sin(q.life_time * 200) * 0.1"},
            "motes": {"rotation": ["math.sin(q.life_time * 90) * 14", "q.life_time * 190", 0]},
        }},
        # Triple Blue Orbs: its head thrust at what the player looks at
        p + "cast": gesture(0.45, [(0, *REST), (0.08, (9.5, -11, 14), (4, -2, 40)), (0.2, (9.5, -11, 14), (4, -2, 40)), (0.45, *REST)],
                            [(0, *REST), (0.08, (-64, 0, 0), (0, 1, 0.7)), (0.2, (-64, 0, 0), (0, 1, 0.7)), (0.45, *REST)],
                            {"leftArm": [(0, (0, 0, 0)), (0.08, (14, 0, -8)), (0.2, (14, 0, -8)), (0.45, (0, 0, 0))]}),
        # Summon Undead Allies: held up over the head in both hands
        p + "summon": gesture(1.5, [(0, *REST), (0.25, (8.5, -9, 20), (7.5, 40, 20)), (1.15, (8.5, -9, 20), (7.5, 40, 20)), (1.5, *REST)],
                              [(0, *REST), (0.25, (-140, 0, -20), (0, 1, 0)), (1.15, (-140, 0, -20), (0, 1, 0)), (1.5, *REST)],
                              {"leftArm": [(0, (0, 0, 0)), (0.25, (-150, 0, 24)), (1.15, (-150, 0, 24)), (1.5, (0, 0, 0))]}),
    }})
    dump(RP, "animation_controllers/staff.animation_controllers.json", {"format_version": "1.10.0", "animation_controllers": {
        "controller.animation.zt.staff.wield": {"initial_state": "first_person", "states": {
            "first_person": {"animations": ["first_person"], "transitions": [{"third_person": "!%s" % FP}]},
            "third_person": {"animations": ["third_person"], "transitions": [{"first_person": FP}]}}}}})


# =============================================================================
# The item
# =============================================================================
def staff_item():
    dump(BP, "items/necromancer_staff.json", item(ITEM, {
        "minecraft:icon": "zt_necromancer_staff",
        "minecraft:display_name": name_key(ITEM),
        "minecraft:max_stack_size": 1,
        "minecraft:hand_equipped": True,
        "minecraft:damage": 5,
        "minecraft:can_destroy_in_creative": False,
        "minecraft:fire_resistant": {"value": True},
        "minecraft:rarity": "epic",
        "minecraft:tags": {"tags": ["minecraft:is_sword"]},
        # (a use, so that tapping or holding use with it reaches staff.js)
        "minecraft:use_modifiers": {"use_duration": 0.25, "movement_modifier": 1.0},
        "minecraft:cooldown": {"category": "zt_necromancer_staff", "duration": 0.25, "type": "use"},
    }, "equipment", "minecraft:itemGroup.name.sword"))
    dump(RP, "attachables/necromancer_staff.json", {"format_version": "1.10.0", "minecraft:attachable": {"description": {
        "identifier": ITEM,
        "materials": {"default": "entity_emissive_alpha", "halo": "entity_beam_additive"},
        "textures": {"default": "textures/entity/zt_necromancer_staff"},
        "geometry": {"default": "geometry.zt.necromancer_staff"},
        "animations": {"wield": "controller.animation.zt.staff.wield",
                       **{n: "animation.zt.staff." + n for n in ("first_person", "third_person", "float")}},
        "scripts": {"animate": ["wield", "float"]},
        # (the Necromancer's own: the halo is light, drawn over what's behind it)
        "render_controllers": ["controller.render.zt.necromancer"],
    }}})


# =============================================================================
# The allies
# =============================================================================
def isnt(family):
    return {**is_family(family), "operator": "!="}


# whoever they never turn on, whatever happens; and the monsters they leave be unless it comes to a fight
FRIENDS = ("player", "undead_ally", "villager", "wandering_trader", "irongolem", "snowgolem", "allay", "inanimate")
LET_BE = ("enderman", "zombie_pigman", "piglin", "warden", "zt_figure", "zt_seek")


def loyal(ident, health, fights, gear=None, wary=(), speed=0.3, **body):
    """One of a staff's dead. It's tame to whoever raised it (as a wolf is): it follows them, and
    fights whatever hurts it, whatever hurts them, whatever they hurt, and any monster near by.
    fights: the components it does it with; gear: the loot table of what it holds; wary: families it
    keeps away from; body: how tall and how wide it is."""
    fair = {"all_of": [isnt(f) for f in FRIENDS]}
    prey = {"all_of": [is_family("monster")] + [isnt(f) for f in LET_BE + tuple(wary)]}
    c = walker(health, [], "loot_tables/entities/dungeon_nothing.json", speed, 0, **body)
    for gone in ("minecraft:despawn", "minecraft:experience_reward"):
        del c[gone]
    c.update({
        # (not "monster": golems, turrets and the like leave them alone)
        "minecraft:type_family": {"family": ["undead_ally", "undead", "mob"]},
        "minecraft:breathable": {"breathes_air": True, "breathes_water": True, "total_supply": 15, "suffocate_time": 0},
        "minecraft:fire_immune": {},
        **({"minecraft:equipment": {"table": gear, "slot_drop_chance": [{"slot": "slot.weapon.mainhand", "drop_chance": 0.0}]}} if gear else {}),
        # allies.js tames each to whoever raised it, the moment it's up. (Something has to be named here
        # that would do it by hand; not the staff, for it'd be used up)
        "minecraft:tameable": {"probability": 1.0, "tame_items": "bone", "tame_event": {"event": "zt:bind", "target": "self"}},
        "minecraft:damage_sensor": {"triggers": [
            {"on_damage": {"filters": {"any_of": [is_family("player"), is_family("undead_ally")]}}, "deals_damage": "no"}]},
        "minecraft:behavior.hurt_by_target": {"priority": 3, "entity_types": [{"filters": fair, "max_dist": 32}]},
        "minecraft:behavior.nearest_attackable_target": {
            "priority": 4, "must_see": True, "reselect_targets": True, "within_radius": 20, "entity_types": [{"filters": prey, "max_dist": 20}]},
        "minecraft:behavior.random_stroll": {"priority": 8, "speed_multiplier": 0.8},
        "minecraft:behavior.look_at_player": {"priority": 9, "look_distance": 8},
        "minecraft:behavior.random_look_around": {"priority": 10},
        # (they're gone long before this, unless the script has lost sight of them)
        "minecraft:timer": {"looping": False, "time": 100, "time_down_event": {"event": "zt:fade"}},
        **fights,
    })
    bound = {
        "minecraft:is_tamed": {},
        "minecraft:behavior.teleport_to_owner": {"priority": 1, "filters": {"all_of": [
            {"test": "owner_distance", "operator": ">", "value": 24}, {"test": "has_target"}]}},
        "minecraft:behavior.owner_hurt_by_target": {"priority": 1, "entity_types": [{"filters": fair, "max_dist": 32}]},
        "minecraft:behavior.owner_hurt_target": {"priority": 2, "entity_types": [{"filters": fair, "max_dist": 32}]},
        "minecraft:behavior.follow_owner": {"priority": 6, "speed_multiplier": 1.2, "start_distance": 8, "stop_distance": 3},
    }
    dump(BP, "entities/%s.json" % ident.split(":")[1], {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": ident, "is_spawnable": False, "is_summonable": True},
        "component_groups": {"zt:bound": bound, "zt:fade": {"minecraft:instant_despawn": {}}},
        "components": c,
        "events": {"zt:bind": {"add": {"component_groups": ["zt:bound"]}}, "zt:fade": {"add": {"component_groups": ["zt:fade"]}}},
    }})


def swords(damage):
    return {"minecraft:attack": {"damage": damage},
            "minecraft:behavior.melee_box_attack": {"priority": 5, "speed_multiplier": 1.2, "track_target": True}}


def bows():
    """(What it looses, allies.js makes an arrow of its own of.)"""
    return {"minecraft:shooter": {"def": SHOT, "sound": "bow"}, "minecraft:behavior.ranged_attack": bow_attack(1.2, 2.0, 16.0, 5)}


def looks_of(ident, texture, geometry, colors, archer):
    """(They stand and swing as people do: the tower's own come at you with both arms out.)"""
    looks = client_mob(ident, texture, geometry, colors, {"skeleton_attack": "animation.skeleton.attack"} if archer else {},
                       [{"skeleton_attack": "controller.animation.skeleton.attack"}] if archer else [])
    del looks["minecraft:client_entity"]["description"]["spawn_egg"]
    dump(RP, "entity/%s.entity.json" % ident.split(":")[1], looks)


def ally(kind):
    zombie = kind == "zombie"
    gear = "loot_tables/equipment/zt_ally_%s.json" % kind
    # (a swordsman keeps away from creepers)
    loyal("zt:ally_" + kind, 40 if zombie else 30, swords(5) if zombie else bows(), gear, ("creeper",) if zombie else ())
    dump(BP, gear, {"pools": [{"rolls": 1, "entries": [one("iron_sword" if zombie else "bow")]}]})
    looks_of("zt:ally_" + kind, "zt_ally_" + kind, "geometry.zt.ally_" + kind, ("#14111f", "#4a96ff"), not zombie)


def arrows():
    dump(BP, "entities/soul_shot.json", bow_shot(SHOT, ["soul_arrow"]))
    dump(BP, "entities/soul_arrow.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": ARROW, "is_spawnable": False, "is_summonable": True, "properties": {
            "zt:yaw": int_prop(-180, 180), "zt:pitch": int_prop(-90, 90)}},
        **drifting(["soul_arrow", "inanimate"], 6, (0.3, 0.3))}})
    for ident, way in ((SHOT, "still"), (ARROW, "face")):
        dump(RP, "entity/%s.entity.json" % ident.split(":")[1], {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
            "identifier": ident,
            "materials": {"default": "entity_emissive_alpha"},
            "textures": {"default": "textures/entity/zt_soul_arrow"},
            "geometry": {"default": "geometry.zt.soul_arrow"},
            "scripts": {"animate": ["controller"]},
            "animations": {"spin": "animation.zt.radioactive_arrow." + way, "controller": "controller.animation.zt.spore_bullet"},
            "particle_effects": {"trail": "zt:soul_trail"},
            "render_controllers": ["controller.render.zt.glowite_default"],
        }}})


# =============================================================================
# Particles, sounds and names
# =============================================================================
def particles():
    age = "v.particle_age / v.particle_lifetime"
    hot, blue, gone = [0.75, 0.9, 1.0, 1.0], [0.15, 0.45, 1.0, 0.9], [0.05, 0.15, 0.7, 0.0]
    P = {
        # a few sparks off the orb in the hand, off an arrow's hit, off an ally whose time is up
        "staff_spark": particle("zt:staff_spark", "particles_add", {
            "minecraft:emitter_rate_instant": {"num_particles": 4},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_sphere": {"radius": 0.12, "direction": "outwards"},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "0.4 + v.particle_random_1 * 0.5"},
            "minecraft:particle_initial_speed": "0.3 + v.particle_random_2 * 0.7",
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.6, 0], "linear_drag_coefficient": 0.8},
            "minecraft:particle_appearance_billboard": billboard("(0.05 + v.particle_random_3 * 0.05) * (1 - %s)" % age),
            "minecraft:particle_appearance_tinting": fade(hot, gone),
        }),
        "soul_trail": particle("zt:soul_trail", "particles_add", {
            "minecraft:emitter_rate_steady": {"spawn_rate": 30, "max_particles": 40},
            "minecraft:emitter_lifetime_looping": {"active_time": 1},
            "minecraft:emitter_shape_sphere": {"offset": [0, 0.12, 0], "radius": 0.06, "direction": "outwards"},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "0.2 + v.particle_random_1 * 0.25"},
            "minecraft:particle_initial_speed": 0.2,
            "minecraft:particle_motion_dynamic": {},
            "minecraft:particle_appearance_billboard": billboard("0.12 * (1 - %s)" % age),
            "minecraft:particle_appearance_tinting": fade(blue, gone),
        }),
    }
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


EVOKER = "sounds/mob/evocation_illager/"
SOUNDS = {
    "zt.staff.switch": event([{"name": "sounds/block/beacon/power1", "volume": 0.4, "pitch": 1.7}], "player", 3.0, 12.0),
    "zt.staff.ready": event([{"name": "sounds/block/beacon/activate", "volume": 0.4, "pitch": 1.5}], "player", 3.0, 12.0),
    "zt.staff.shoot": event([{"name": "sounds/mob/wither/shoot", "volume": 0.4, "pitch": 1.7}] + several(EVOKER + "cast", (1, 2), 0.9, 1.1),
                            "player", 6.0, 28.0),
    "zt.staff.summon": event([{"name": EVOKER + "prepare_summon", "volume": 0.9, "pitch": 0.85}], "player", 8.0, 32.0),
}
ENTITY_SOUNDS = {
    ZOMBIE: {"volume": 0.6, "pitch": [0.55, 0.7], "events": {
        "ambient": "mob.zombie.say", "hurt": "mob.zombie.hurt", "death": "mob.zombie.death", "step": {"sound": "mob.zombie.step", "volume": 0.2}}},
    SKELETON: {"volume": 0.6, "pitch": [0.6, 0.75], "events": {
        "ambient": "mob.skeleton.say", "hurt": {"sound": "mob.skeleton.hurt", "volume": 0.5}, "death": "mob.skeleton.death",
        "step": {"sound": "mob.skeleton.step", "volume": 0.4, "pitch": 0.9}}},
}
NAMES = {
    "item.%s.name" % ITEM: "Necromancer's Staff",
    "entity.%s.name" % ZOMBIE: "Zombie Ally",
    "entity.%s.name" % SKELETON: "Skeleton Ally",
    "entity.%s.name" % SHOT: "Soul Arrow",
    "entity.%s.name" % ARROW: "Soul Arrow",
}


def main():
    art()
    animations()
    staff_item()
    ally("zombie")
    ally("skeleton")
    arrows()
    particles()
    register("staff", ["zt_necromancer_staff"], [], {}, SOUNDS, ENTITY_SOUNDS, NAMES)
    print("necromancer's staff written")


if __name__ == "__main__":
    main()
