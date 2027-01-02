"""Writes Gilded Netherite (gen_gilded_art.py draws it, gilded.js runs what an item's or a block's own file can't say):

  zt:block_extractor   draws the gold out of a block that has traces of it: the plain block's left, and a Gilded Nugget
  zt:extractor_load    the block that turns in the middle of it while it's at work
  zt:gilded_nugget, zt:gilded_ingot, zt:gilded_upgrade_smithing_template
  zt:gilded_netherite_...   a sword, four tools, a spear and four pieces of armor, made at a smithing table (gilded.js: the
                       game's own recipes for it take nothing but a netherite ingot on top)

    python3 tools/gen_gilded_data.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_crab_data import billboard, particle  # noqa: E402
from gen_fallout_data import register, several  # noqa: E402
from gen_gilded_art import ICONS  # noqa: E402
from gen_glowite_data import PICK, block, box, bs, cube, entry, fade, geo, loot, mat, name_key, shaped, shapeless, state  # noqa: E402
from gen_nuke_data import ENTITY_FORMAT, UNHURT, acting, dump, event, item, load, told  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
NUGGET, INGOT, TEMPLATE = "zt:gilded_nugget", "zt:gilded_ingot", "zt:gilded_upgrade_smithing_template"
EXTRACTOR, LOAD = "zt:block_extractor", "zt:extractor_load"
SET = "zt:gilded_netherite_"
# (lava doesn't burn a thing that says so in this format; a spear says what it is in this format too)
GEAR_FORMAT = "1.26.30"

TOOL_DURABILITY = 3000           # netherite: 2031; Glowite: 2800
DIG_SPEED = 12                   # gold's: netherite 9, Glowite 10
# name: (extra damage: netherite's and two more; enchantments' slot; tags; what it digs, or None; group in the creative inventory)
TOOLS = {
    "sword": (10, "sword", ["minecraft:is_sword", "minecraft:is_tool"], None, "sword"),
    "pickaxe": (8, "pickaxe", ["minecraft:is_pickaxe", "minecraft:digger", "minecraft:is_tool"], "minecraft:is_pickaxe_item_destructible", "pickaxe"),
    "axe": (9, "axe", ["minecraft:is_axe", "minecraft:digger", "minecraft:is_tool"], "minecraft:is_axe_item_destructible", "axe"),
    "shovel": (7, "shovel", ["minecraft:is_shovel", "minecraft:digger", "minecraft:is_tool"], "minecraft:is_shovel_item_destructible", "shovel"),
    "hoe": (7, "hoe", ["minecraft:is_hoe", "minecraft:digger", "minecraft:is_tool"], "minecraft:is_hoe_item_destructible", "hoe"),
    "spear": (7, "melee_spear", ["minecraft:is_spear"], None, None),
}
# name: (where it's worn; enchantments' slot; armor; durability; which layer of the worn skin; what of the player it hides)
# (netherite: 3, 8, 6 and 3 of armor, that last 407, 592, 555 and 481; Glowite: 4, 9, 6 and 3, that last 500, 730, 680 and 590)
ARMOR = {
    "helmet": ("slot.armor.head", "armor_head", 5, 560, 1, "helmet_layer_visible"),
    "chestplate": ("slot.armor.chest", "armor_torso", 10, 820, 1, "chest_layer_visible"),
    "leggings": ("slot.armor.legs", "armor_legs", 7, 760, 2, "leg_layer_visible"),
    "boots": ("slot.armor.feet", "armor_feet", 4, 660, 1, "boot_layer_visible"),
}


# =============================================================================
# The gear
# =============================================================================
def gear(name, components, group):
    ident = SET + name
    d = item(ident, {
        "minecraft:icon": ident.replace(":", "_"),
        "minecraft:display_name": name_key(ident),
        "minecraft:max_stack_size": 1,
        "minecraft:repairable": {"repair_items": [
            {"items": [INGOT], "repair_amount": "query.max_durability * 0.25"},
            {"items": [ident], "repair_amount": "context.other->query.remaining_durability + 0.05 * context.other->query.max_durability"}]},
        "minecraft:fire_resistant": {"value": True},
        "minecraft:rarity": "epic",
        **components}, "equipment", group and "minecraft:itemGroup.name." + group)
    d["format_version"] = GEAR_FORMAT
    dump(BP, "items/%s.json" % ident.split(":")[1], d)


def tools():
    for name, (damage, slot, tags, digs, group) in TOOLS.items():
        c = {
            "minecraft:hand_equipped": True,
            "minecraft:damage": damage,
            "minecraft:durability": {"max_durability": TOOL_DURABILITY},
            "minecraft:enchantable": {"slot": slot, "value": 15},
            "minecraft:tags": {"tags": tags + ["minecraft:netherite_tier"]},
        }
        if digs:
            c["minecraft:digger"] = {"use_efficiency": True, "destroy_speeds": [{"block": {"tags": "query.any_tag('%s')" % digs}, "speed": DIG_SPEED}]}
        if name == "spear":
            c.update(spear())
        gear(name, c, group)


def spear():
    """What makes a spear of it, as the game's own netherite one has it: a jab through everything in line, and a charge with it
    lowered (which hits a fifth harder than netherite's)."""
    reach = {"reach": {"min": 2.0, "max": 4.5}, "creative_reach": {"min": 2.0, "max": 7.5}, "hitbox_margin": 0.25}
    return {
        "minecraft:use_modifiers": {"use_duration": 72000, "emit_vibrations": False, "start_sound": "item.netherite_spear.use", "movement_modifier": 1.0},
        "minecraft:cooldown": {"category": "spear", "duration": 1.15, "type": "attack"},
        "minecraft:swing_duration": {"value": 1.15},
        "minecraft:swing_sounds": {"attack_miss": "item.netherite_spear.attack_miss", "attack_hit": "item.netherite_spear.attack_hit"},
        "minecraft:piercing_weapon": reach,
        "minecraft:kinetic_weapon": {
            "delay": 8, **reach, "damage_multiplier": 1.45,
            "damage_conditions": {"max_duration": 175, "min_relative_speed": 4.6},
            "knockback_conditions": {"max_duration": 110, "min_speed": 5.1},
            "dismount_conditions": {"max_duration": 50, "min_speed": 9.0}},
    }


def armor():
    for name, (slot, enchants, protection, durability, layer, hides) in ARMOR.items():
        gear(name, {
            "minecraft:wearable": {"slot": slot, "protection": protection},
            "minecraft:durability": {"max_durability": durability},
            "minecraft:enchantable": {"slot": enchants, "value": 15},
            "minecraft:tags": {"tags": ["minecraft:is_armor", "minecraft:netherite_tier"]},
        }, name)
        # two of them for each piece, as the game's own armor has: one for mobs and armor stands, one that fits the player
        ident = SET + name
        skin = {
            "materials": {"default": "armor", "enchanted": "armor_enchanted"},
            "textures": {"default": "textures/models/armor/zt_gilded_netherite_%d" % layer, "enchanted": "textures/misc/enchanted_actor_glint"},
            "render_controllers": ["controller.render.armor"]}
        hide = "variable.%s = 0.0;" % hides
        dump(RP, "attachables/gilded_netherite_%s.json" % name, {"format_version": "1.8.0", "minecraft:attachable": {"description": {
            "identifier": ident, **skin, "geometry": {"default": "geometry.humanoid.armor." + name}, "scripts": {"parent_setup": hide}}}})
        dump(RP, "attachables/gilded_netherite_%s.player.json" % name, {"format_version": "1.10.0", "minecraft:attachable": {"description": {
            "identifier": ident + ".player", "item": {ident: "query.owner_identifier == 'minecraft:player'"}, **skin,
            "geometry": {"default": "geometry.player.armor." + name},
            "scripts": {"parent_setup": hide, "animate": ["offset"]}, "animations": {"offset": "animation.armor.%s.offset" % name}}}})
    # the spear as it's held: the game's own model and moves for one, which go by the tag minecraft:is_spear
    dump(RP, "attachables/gilded_netherite_spear.json", {"format_version": "1.10.0", "minecraft:attachable": {"description": {
        "identifier": SET + "spear",
        "materials": {"default": "entity_alphatest", "enchanted": "entity_alphatest_glint"},
        "textures": {"default": "textures/entity/zt_gilded_netherite_spear", "enchanted": "textures/misc/enchanted_item_glint"},
        "geometry": {"default": "geometry.spear"},
        "animations": {"held": "controller.animation.spear.held", "struck": "controller.animation.spear.hit",
                       "held_first_person": "animation.spear.held_first_person", "held_third_person": "animation.spear.held_third_person",
                       "hit": "animation.spear.hit"},
        "sound_effects": {"hit": "item.spear.hit"},
        "scripts": {"animate": ["held", "struck"]},
        "render_controllers": ["controller.render.item_default"]}}})


# =============================================================================
# What it's made of
# =============================================================================
def materials():
    for ident, rarity in ((NUGGET, None), (INGOT, "uncommon"), (TEMPLATE, "rare")):
        dump(BP, "items/%s.json" % ident.split(":")[1], item(ident, {
            "minecraft:icon": ident.replace(":", "_"), "minecraft:display_name": name_key(ident), "minecraft:max_stack_size": 64,
            **({"minecraft:rarity": rarity} if rarity else {})}))
    dump(BP, "recipes/gilded_ingot.json", shaped(INGOT, ["###", "###", "###"], {"#": {"item": NUGGET}}, INGOT))
    dump(BP, "recipes/gilded_nugget.json", shapeless(NUGGET, [{"item": INGOT}], NUGGET, 9))
    # a template makes another, as any of the game's does
    dump(BP, "recipes/gilded_upgrade_smithing_template.json", shaped(TEMPLATE, ["DTD", "DGD", "DDD"], {
        "D": {"item": "minecraft:diamond"}, "T": {"item": TEMPLATE}, "G": {"item": "minecraft:gilded_blackstone"}}, TEMPLATE, 2, TEMPLATE))
    dump(BP, "recipes/block_extractor.json", shaped(EXTRACTOR, ["AIA", "IRI", "AIA"], {
        "A": {"item": "minecraft:amethyst_shard"}, "I": {"item": "minecraft:iron_ingot"}, "R": {"item": "minecraft:redstone"}}, EXTRACTOR, 1, "minecraft:amethyst_shard"))


# =============================================================================
# The Block Extractor
# =============================================================================
def crystal(origin, size):
    c = cube(origin, size)
    for uv in c["uv"].values():
        uv["material_instance"] = "crystal"
    return c


def corner(sx, sz):
    """A post, the crystal that stands on it, and the prong that points in at what's being worked on. (sx, sz: which corner, -1 or 1)"""
    def at(near, far, y, h):
        """A box between two distances from the middle, out toward the corner."""
        return (near if sx > 0 else -far, y, near if sz > 0 else -far), (far - near, h, far - near)
    return [cube(*at(5, 8, 3, 8)), crystal(*at(5.5, 7.5, 11, 3)), crystal(*at(6, 7, 14, 1.5)), crystal(*at(3.9, 5, 7.6, 2.8)), crystal(*at(3.1, 3.9, 8.4, 1.2))]


def extractor():
    foot = cube((-8, 0, -8), (16, 3, 16))
    foot["uv"]["up"]["material_instance"] = "core"
    dump(RP, "models/blocks/block_extractor.geo.json", {"format_version": "1.21.0", "minecraft:geometry": [
        geo("geometry.zt.block_extractor", [("frame", [foot] + [c for sx in (-1, 1) for sz in (-1, 1) for c in corner(sx, sz)])])]})
    solid = box((-8, 0, -8), (16, 14, 16))
    lit = {"face_dimming": False, "ambient_occlusion": 0}
    block(EXTRACTOR, {
        "minecraft:geometry": "geometry.zt.block_extractor",
        "minecraft:material_instances": {"*": mat("zt_extractor_iron"), "crystal": mat("zt_extractor_crystal"), "core": mat("zt_extractor_core")},
        "minecraft:collision_box": solid,
        "minecraft:selection_box": solid,
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 3.5},
        "minecraft:destructible_by_explosion": {"explosion_resistance": 6},
        "minecraft:light_emission": 2,
        "minecraft:light_dampening": 0,
        "minecraft:map_color": "#b0b2b8",
        "minecraft:tags": [PICK],
        "minecraft:loot": loot("block_extractor", [{"rolls": 1, "entries": [entry(EXTRACTOR)]}]),
        # (gilded.js: a tap sets it to work; once a second it's seen to that none's left running with nobody at it)
        "minecraft:tick": {"interval_range": [20, 20], "looping": True},
        "zt:block_extractor": {},
    }, states={"zt:working": state(2)}, permutations=[{"condition": "%s == 1" % bs("zt:working"), "components": {
        "minecraft:material_instances": {"*": mat("zt_extractor_iron"), "crystal": mat("zt_extractor_crystal_lit", **lit), "core": mat("zt_extractor_core_lit", **lit)},
        "minecraft:light_emission": 11}}], category="items")


# which block it is: the game's own skins
LOOKS = ("textures/blocks/gilded_blackstone", "textures/blocks/nether_gold_ore", "textures/blocks/gold_ore", "textures/blocks/deepslate/deepslate_gold_ore")


def load_entity():
    groups, events = acting(len(LOOKS), "zt:look", "minecraft:variant")
    dump(BP, "entities/extractor_load.json", {"format_version": ENTITY_FORMAT, "minecraft:entity": {
        "description": {"identifier": LOAD, "is_spawnable": False, "is_summonable": True,
                        "properties": {"zt:look": {"type": "int", "range": [0, len(LOOKS) - 1], "default": 0, "client_sync": True}}},
        "component_groups": groups,
        "components": {
            "minecraft:type_family": {"family": ["zt_extractor_load", "inanimate"]},
            "minecraft:collision_box": {"width": 0.01, "height": 0.01},      # (a tap goes past it to the extractor)
            "minecraft:physics": {"has_gravity": False, "has_collision": False},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:damage_sensor": UNHURT,
            "minecraft:fire_immune": {},
            "minecraft:persistent": {},
        },
        "events": events}})
    dump(RP, "models/entity/extractor_load.geo.json", {"format_version": "1.12.0", "minecraft:geometry": [{
        "description": {"identifier": "geometry.zt.extractor_load", "texture_width": 16, "texture_height": 16,
                        "visible_bounds_width": 2, "visible_bounds_height": 2, "visible_bounds_offset": [0, 0.5, 0]},
        "bones": [{"name": "load", "pivot": [0, 3, 0], "cubes": [{"origin": [-3, 0, -3], "size": [6, 6, 6], "uv": {
            f: {"uv": [0, 0], "uv_size": [16, 16]} for f in ("north", "south", "east", "west", "up", "down")}}]}]}]})
    dump(RP, "animations/extractor_load.animation.json", {"format_version": "1.10.0", "animations": {"animation.zt.extractor_load.turn": {
        "loop": True, "bones": {"load": {"rotation": [0, "q.life_time * 100", 0], "position": [0, "math.sin(q.life_time * 200) * 0.35", 0],
                                         "scale": "math.min(1.0, 0.2 + q.life_time * 3.0)"}}}}})
    dump(RP, "render_controllers/extractor_load.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {
        "controller.render.zt.extractor_load": {
            "arrays": {"textures": {"Array.looks": ["Texture.look%d" % n for n in range(len(LOOKS))]}},
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Array.looks[v.look]"]}}})
    dump(RP, "entity/extractor_load.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": LOAD, "materials": {"default": "entity"}, "textures": {"look%d" % n: t for n, t in enumerate(LOOKS)},
        "geometry": {"default": "geometry.zt.extractor_load"},
        "scripts": {"pre_animation": told("zt:look", "look", "q.variant"), "animate": ["turn"]},
        "animations": {"turn": "animation.zt.extractor_load.turn"}, "render_controllers": ["controller.render.zt.extractor_load"]}}})


# =============================================================================
# Particles, sounds and names
# =============================================================================
def particles():
    fleck = "textures/particle/zt_gold_fleck"
    once = {"minecraft:emitter_lifetime_once": {"active_time": 0.05}}
    gold = fade([1.0, 0.94, 0.62, 1.0], [1.0, 0.62, 0.12, 0.0])
    P = {
        # the gold comes out of a block, a fleck at a time
        "gild_motes": particle("zt:gild_motes", "particles_add", {
            "minecraft:emitter_rate_instant": {"num_particles": 5}, **once,
            "minecraft:emitter_shape_sphere": {"radius": 0.24, "surface_only": True, "direction": "outwards"},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "0.35 + v.particle_random_1 * 0.35"},
            "minecraft:particle_initial_speed": "0.5 + v.particle_random_2 * 0.6",
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 0.8, 0], "linear_drag_coefficient": 1.2},
            "minecraft:particle_appearance_billboard": billboard("0.03 + v.particle_random_3 * 0.03", 8),
            "minecraft:particle_appearance_tinting": gold}, fleck),
        # all of it's out; or a thing's been gilded
        "gild_burst": particle("zt:gild_burst", "particles_add", {
            "minecraft:emitter_rate_instant": {"num_particles": 22}, **once,
            "minecraft:emitter_shape_sphere": {"radius": 0.16, "direction": "outwards"},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "0.5 + v.particle_random_1 * 0.6"},
            "minecraft:particle_initial_speed": "1.4 + v.particle_random_2 * 1.8",
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, -4.5, 0], "linear_drag_coefficient": 1.0},
            "minecraft:particle_appearance_billboard": billboard("0.04 + v.particle_random_3 * 0.04", 8),
            "minecraft:particle_appearance_tinting": gold}, fleck),
        # a gilded weapon strikes, and what it strikes catches fire
        "gilded_strike": particle("zt:gilded_strike", "particles_add", {
            "minecraft:emitter_rate_instant": {"num_particles": 14}, **once,
            "minecraft:emitter_shape_sphere": {"radius": 0.3, "direction": "outwards"},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "0.3 + v.particle_random_1 * 0.4"},
            "minecraft:particle_initial_speed": "2.0 + v.particle_random_2 * 2.4",
            "minecraft:particle_motion_dynamic": {"linear_acceleration": [0, 1.6, 0], "linear_drag_coefficient": 3.0},
            "minecraft:particle_appearance_billboard": billboard("(0.05 + v.particle_random_3 * 0.06) * (1 - v.particle_age / v.particle_lifetime)", 8),
            "minecraft:particle_appearance_tinting": fade([1.0, 0.92, 0.5, 1.0], [1.0, 0.3, 0.05, 0.2])}, fleck),
    }
    for name, p in P.items():
        dump(RP, "particles/%s.particle.json" % name, p)


# =============================================================================
# What a titan takes from it
# =============================================================================
GIANTS = ("zombie_titan", "skeleton_titan", "creeper_titan", "spider_titan", "omegafish", "ultima_iron_golem", "necromancer_titan", "osmatron", "asmodeus")
TIMES = 25.0


def giants():
    """A titan takes 25 times what a blow with anything of the set does: a rule in each one's own file, before those for the Dark Fists
    (the first that fits counts). What shields a titan altogether comes before it, and still does. The game's own spears strike with the
    same cause as a sword. (gilded.js keeps what the pack's scripts do in somebody's name out of it; validate.py sees that all have it.)"""
    held = [{"test": "has_equipment", "subject": "other", "domain": "hand", "value": SET + n} for n in TOOLS]
    rule = {"cause": "entity_attack", "on_damage": {"filters": {"all_of": [
        {"test": "is_family", "subject": "other", "value": "player"}, {"any_of": held}]}}, "damage_multiplier": TIMES}
    for name in GIANTS:
        d = load(BP, "entities/%s.json" % name)
        rules = d["minecraft:entity"]["components"]["minecraft:damage_sensor"]["triggers"]
        if rule in rules:
            continue
        rules[:] = [r for r in rules if SET not in repr(r)]
        rules.insert(next(i for i, r in enumerate(rules) if "dark_fists" in repr(r)), rule)
        dump(BP, "entities/%s.json" % name, d)


SOUNDS = {
    "zt.extractor.start": event([{"name": "sounds/block/respawn_anchor/charge1", "volume": 0.5, "pitch": 1.7}], "block", 4.0, 16.0),
    "zt.extractor.work": event(several("sounds/block/amethyst/step", (1, 2, 3, 4), 0.55, 1.5), "block", 4.0, 16.0),
    "zt.extractor.done": event([{"name": "sounds/block/amethyst/shimmer", "volume": 0.8, "pitch": 1.4}], "block", 4.0, 16.0),
    "zt.extractor.stop": event([{"name": "sounds/block/respawn_anchor/charge2", "volume": 0.4, "pitch": 0.7}], "block", 4.0, 16.0),
    "zt.gilded.smith": event(several("sounds/random/smithing_table", (1, 2, 3), 1.0, 0.9) + [{"name": "sounds/random/anvil_use", "volume": 0.6, "pitch": 1.3}], "player", 4.0, 20.0),
    "zt.gilded.strike": event([{"name": "sounds/fire/ignite", "volume": 0.45, "pitch": 1.5}], "player", 4.0, 18.0),
}
NAMES = {
    "tile.zt:block_extractor.name": "Block Extractor",
    "entity.zt:extractor_load.name": "Block in an Extractor",
    "item.zt:gilded_nugget.name": "Gilded Nugget",
    "item.zt:gilded_ingot.name": "Gilded Ingot",
    "item.zt:gilded_upgrade_smithing_template.name": "Gilded Upgrade Template",
    **{"item.%s%s.name" % (SET, n): "Gilded Netherite " + n.capitalize() for n in (*TOOLS, *ARMOR)},
}
BLOCK_TEXTURES = ["zt_extractor_iron", "zt_extractor_crystal", "zt_extractor_crystal_lit", "zt_extractor_core", "zt_extractor_core_lit"]


def main():
    tools()
    armor()
    materials()
    extractor()
    load_entity()
    particles()
    giants()
    register("gilded", ICONS, BLOCK_TEXTURES, {EXTRACTOR: "metal"}, SOUNDS, {}, NAMES)
    print("gilded netherite and the extractor written")


if __name__ == "__main__":
    main()
