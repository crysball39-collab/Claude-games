"""Writes the Gum Gum Fruit's item and client files:

- the fruit (a food) and the ability items it gives: five moves, Gear 2,
  and the five Jet moves Gear 2 swaps in (hidden from the creative menu)
- what is drawn while one of them is held (an attachable). Its bones carry the names of the
  player's own bones, so they follow the player's arms and legs, the way armor does:
    - for the player's own eyes, a pair of rubber arms and a leg, which gen_gum_anims.py's moves
      stretch (the game doesn't draw your own arms while you hold an item)
    - for everybody else nothing: they see the player's own arms stretch, barehanded. A Jet move
      is only ever held in Gear 2, so holding one also lights the whole body up pink

The pack must never bring its own copy of the player's file (entity/player.entity.json): one
that's older than the game breaks every player's skin and whatever they hold. validate.py checks.

    python3 tools/gen_gum_data.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from geobuild import Geo, geometry_file  # noqa: E402
from texlib import Canvas, Painter  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
FORMAT = "1.21.90"

MOVES = ["pistol", "bazooka", "gatling", "stamp", "rocket"]
ABILITIES = ["zt:gum_" + m for m in MOVES] + ["zt:gum_gear2"] + ["zt:gum_jet_" + m for m in MOVES]
TAG = "zt:gum_ability"


def dump(root, rel, data):
    p = os.path.join(root, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        json.dump(data, f, indent="\t")
        f.write("\n")


def icon_of(ident):
    return ident.replace("zt:", "zt_")


def fruit_item():
    return {"format_version": FORMAT, "minecraft:item": {
        "description": {"identifier": "zt:gum_gum_fruit", "menu_category": {"category": "nature"}},
        "components": {
            "minecraft:icon": "zt_gum_gum_fruit",
            "minecraft:display_name": {"value": "item.zt:gum_gum_fruit.name"},
            "minecraft:max_stack_size": 16,
            "minecraft:food": {"nutrition": 4, "saturation_modifier": 0.6, "can_always_eat": True},
            "minecraft:use_modifiers": {"use_duration": 1.6, "movement_modifier": 0.35},
            "minecraft:use_animation": "eat",
            "minecraft:rarity": "epic",
        },
    }}


def ability_item(ident):
    move = ident.replace("zt:gum_", "").replace("jet_", "")
    return {"format_version": FORMAT, "minecraft:item": {
        # only the fruit hands these out, so they stay out of the creative menu
        "description": {"identifier": ident, "menu_category": {"category": "none"}},
        "components": {
            "minecraft:icon": icon_of(ident),
            "minecraft:display_name": {"value": "item.%s.name" % ident},
            "minecraft:max_stack_size": 1,
            "minecraft:hand_equipped": True,
            "minecraft:can_destroy_in_creative": False,
            "minecraft:rarity": "epic" if ("jet" in ident or move == "gear2") else "rare",
            "minecraft:tags": {"tags": [TAG]},
            "minecraft:use_modifiers": {"use_duration": 0.25, "movement_modifier": 1.0},
            # Normal and Jet versions share a cooldown, so swapping in or out of Gear 2 can't skip it
            "minecraft:cooldown": {"category": "zt_gum_" + move, "duration": 0.25, "type": "use"},
        },
    }}


# =============================================================================
# What's drawn while a move is held
# =============================================================================
S = 4                      # texels per model pixel
SKIN = ((204, 146, 104), (240, 190, 146), (254, 218, 180))
PINK = ((212, 78, 106), (252, 132, 154), (255, 190, 200))
SHORTS = ((34, 62, 138), (52, 92, 190), (92, 136, 228))
STRAW = ((116, 78, 40), (156, 110, 60), (196, 150, 92))
LIMBS = ("limb_right_arm", "limb_left_arm", "limb_right_leg")
GLOWS = ("glow_head", "glow_body", "glow_right_arm", "glow_left_arm", "glow_right_leg", "glow_left_leg")


def hands_geometry(jet):
    """Limbs (and, in Gear 2, a glow over the whole body) on the player's own bones."""
    g = Geo("geometry.zt.gum_hands" + ("_jet" if jet else ""), 64, 32 if not jet else 64, 4, 4, (0, 1, 0))
    g.part("arm", 4, 12, 4)
    g.part("leg", 4, 12, 4)
    if jet:
        g.part("glow_head", 8, 8, 8)
        g.part("glow_body", 8, 12, 4)
        g.part("glow_limb", 4, 12, 4)
    # (names and pivots exactly as the game's armor has them)
    g.bone("waist", pivot=(0, 12, 0))
    g.bone("body", "waist", (0, 24, 0))
    if jet:
        g.bone("glow_body", "body", (0, 18, 0), cubes=[g.cube("glow_body", (-4, 12, -2), inflate=0.32)])
        g.bone("head", "body", (0, 24, 0))
        g.bone("glow_head", "head", (0, 28, 0), cubes=[g.cube("glow_head", (-4, 24, -4), inflate=0.56)])
    for bone, side, pivot, origin, part in (
            ("rightArm", "right_arm", (-5, 22, 0), (-8, 12, -2), "arm"), ("leftArm", "left_arm", (5, 22, 0), (4, 12, -2), "arm"),
            ("rightLeg", "right_leg", (-1.9, 12, 0), (-3.9, 0, -2), "leg"), ("leftLeg", "left_leg", (1.9, 12, 0), (-0.1, 0, -2), "leg")):
        g.bone(bone, "body", pivot)
        mirror = bone.startswith("left")
        if "limb_" + side in LIMBS:
            g.bone("limb_" + side, bone, pivot, cubes=[g.cube(part, origin, mirror=mirror)])
        if jet:
            g.bone("glow_" + side, bone, pivot, cubes=[g.cube("glow_limb", origin, inflate=0.32, mirror=mirror)])
    return g


def hands_texture(g, jet):
    c = Canvas(g.tw * S, g.th * S, (0, 0, 0, 0))
    p = Painter(c, 5150 + jet)
    dark, mid, light = PINK if jet else SKIN
    crease = tuple(int(v * 0.82) for v in dark)
    for part in ("arm", "leg"):
        for side, (x, y, w, h) in g.faces(part, S).items():
            p.material(x, y, w, h, dark, mid, light, contrast=0.5, grain=0.05)
            if side in ("top", "bottom"):
                if part == "arm" and side == "bottom":       # the fist: four fingers curled in
                    for k in range(1, 4):
                        c.rect(x + k * S, y + S // 2, 1, h - S, crease)
                    c.rect(x, y + h - S - 1, w, 1, crease)
                elif part == "leg":
                    p.material(x, y, w, h, *(SHORTS if side == "top" else STRAW), contrast=0.6)
                continue
            # rounded: the long edges lie in shade, a soft light runs down the middle
            for i, t in ((0, 0.34), (1, 0.18), (w - 1, 0.34), (w - 2, 0.18)):
                for yy in range(int(y), int(y + h)):
                    c.blend_px(int(x + i), yy, dark, t)
            for yy in range(int(y), int(y + h)):
                c.blend_px(int(x + w * 0.38), yy, light, 0.5)
                c.blend_px(int(x + w * 0.38) + 1, yy, light, 0.3)
            if part == "arm":
                c.rect(x + S, y + 5.4 * S, w - 2 * S, 1, dark)            # the elbow
                c.rect(x, y + 9 * S, w, 1, dark)                          # the wrist
                for k in range(1, 4):                                     # and fingers
                    c.rect(x + k * S, y + 10 * S, 1, 2 * S, crease)
                c.rect(x, y + 10 * S - 1, w, 1, light)                    # knuckles
            else:
                p.material(x, y, w, 5 * S, *SHORTS, contrast=0.7)         # blue shorts
                c.rect(x, y + 5 * S, w, S // 2, SHORTS[2])
                c.rect(x, y + 5 * S + S // 2, w, 1, SHORTS[0])
                p.material(x, y + 11 * S, w, S, *STRAW, contrast=0.6)     # sandals
                c.rect(x, y + 10 * S, w, S // 2, STRAW[0])
            if jet:                                          # flushed and shining with heat
                for yy in range(int(y) + 3, int(y + h) - 3, 7):
                    c.px(int(x + w * 0.38) + 1, yy, (255, 236, 240))
    if jet:
        # added on top of the skin: more light toward the edges, as if it shone through
        for part in ("glow_head", "glow_body", "glow_limb"):
            for side, (x, y, w, h) in g.faces(part, S).items():
                x, y, w, h = int(x), int(y), int(w), int(h)
                for yy in range(h):
                    for xx in range(w):
                        e = min(xx, yy, w - 1 - xx, h - 1 - yy) / (min(w, h) / 2)
                        k = 0.72 + 0.28 * (1 - e) + 0.1 * p.rng.random()
                        c.px(x + xx, y + yy, (int(100 * k), int(22 * k), int(62 * k)))
    return c


def hands_attachable(jet):
    pre = "zt:gum_jet_" if jet else "zt:gum_"
    name = "zt_gum_hands" + ("_jet" if jet else "")
    held = [i for i in ABILITIES if i.startswith("zt:gum_jet_") == jet]
    return {"format_version": "1.10.0", "minecraft:attachable": {"description": {
        "identifier": pre + "pistol.hands",
        "item": {ident: "query.owner_identifier == 'minecraft:player'" for ident in held},
        "materials": {"default": "entity_alphatest", "glow": "entity_beam_additive"},
        "textures": {"default": "textures/entity/" + name},
        "geometry": {"default": "geometry.zt.gum_hands" + ("_jet" if jet else "")},
        "animations": {"others_eyes": "animation.zt.gum.held_others_eyes", **({"own_eyes": "animation.zt.gum.held_own_eyes"} if jet else {})},
        "scripts": {"animate": [{"others_eyes": "!c.is_first_person"}] + ([{"own_eyes": "c.is_first_person"}] if jet else [])},
        "render_controllers": ["controller.render.zt.gum_hands"],
    }}}


def render_controllers():
    return {"format_version": "1.8.0", "render_controllers": {"controller.render.zt.gum_hands": {
        "geometry": "Geometry.default", "materials": [{"*": "Material.default"}, {"glow_*": "Material.glow"}], "textures": ["Texture.default"]}}}


def main():
    dump(BP, "items/gum_gum_fruit.json", fruit_item())
    for ident in ABILITIES:
        dump(BP, "items/%s.json" % ident.replace("zt:", ""), ability_item(ident))
    geos = []
    for jet in (False, True):
        g = hands_geometry(jet)
        geos.append(g)
        hands_texture(g, jet).save(os.path.join(RP, "textures", "entity", "zt_gum_hands%s.png" % ("_jet" if jet else "")))
        dump(RP, "attachables/gum_hands%s.json" % ("_jet" if jet else ""), hands_attachable(jet))
    dump(RP, "models/entity/gum_hands.geo.json", geometry_file(*geos))
    dump(RP, "render_controllers/gum_hands.render_controllers.json", render_controllers())
    path = os.path.join(RP, "textures", "item_texture.json")
    with open(path) as f:
        icons = json.load(f)
    for ident in ["zt:gum_gum_fruit"] + ABILITIES:
        icons["texture_data"][icon_of(ident)] = {"textures": "textures/items/" + icon_of(ident)}
    dump(RP, "textures/item_texture.json", icons)
    print("gum gum data written")


if __name__ == "__main__":
    main()
