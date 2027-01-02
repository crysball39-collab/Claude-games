"""Makes the game's own villagers smart. There's no new mob: these are the game's files for its villager and its iron golem (tools/vanilla,
Mojang's bedrock-samples 1.26.70.3), to which this adds what it needs and takes nothing away:

  minecraft:villager_v2  three more jobs (builder, guard, miner), and a group, zt:smart, that while it's on holds the game's own goals back,
                         so that a script can walk it, turn its head and move its arms (villagers.js and its fellows). With it off, it's
                         the game's villager in every way. Its trades, its name, its children and its bed are the game's either way
  minecraft:iron_golem   a seat on its shoulders, put on it for as long as a smith rides it
  zt:recruiting_board    what the barracks have instead of a table to work at: whoever wants to be a guard applies there
  zt:villager_settings   a creative item: villagers Smart or Vanilla, and how they speak
  zt:bolt                what the guards' crossbows shoot: flown and landed by script (bullets.js)

When the game changes these files, take its new ones from github.com/Mojang/bedrock-samples into tools/vanilla, and build again.

    python3 tools/gen_villager_data.py      (after gen_villager_art.py)
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_fallout_data import register  # noqa: E402
from gen_glowite_data import block, box, entry, loot, mat, shaped  # noqa: E402
from gen_nuke_data import acting, drifting, dump, is_family, item, name_key, told  # noqa: E402
from gen_villager_art import ACTS, POSES  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BP = os.path.join(ROOT, "packs", "ZombieTitan_BP")
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
VANILLA = os.path.join(ROOT, "tools", "vanilla")
# the jobs as the game numbers them (minecraft:variant), and the groups it gives them; then ours (villager_data.js has the same list)
JOBS = ("unskilled", "farmer", "fisherman", "shepherd", "fletcher", "librarian", "cartographer", "cleric", "armorer", "weaponsmith", "toolsmith", "butcher", "leatherworker",
        "mason", "nitwit")
NEW = ("builder", "guard", "miner")
MOODS = ("calm", "happy", "sad", "afraid", "angry")


def original(name):
    """One of the game's own files, as it is (they have comments in them)."""
    with open(os.path.join(VANILLA, name), encoding="utf-8-sig") as f:
        text = f.read()
    text = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*.*?\*/', lambda m: m.group(1) or "", text, flags=re.S)
    return json.loads(re.sub(r",(\s*[}\]])", r"\1", text))


def ints(lo, hi, sync=True):
    return {"type": "int", "range": [lo, hi], "default": lo, "client_sync": sync}


def degrees(far):
    return {"type": "float", "range": [-far, far], "default": 0.0, "client_sync": True}


# =============================================================================
# What the new jobs buy and sell
# =============================================================================
def deal(want, give, uses=12, xp=2):
    def side(name, n=1):
        return {"item": "minecraft:" + name, "quantity": {"min": n, "max": n}}
    w = [want] if isinstance(want[0], str) else list(want)
    return {"wants": [{**side(*x), "price_multiplier": 0.05} for x in w], "gives": [side(*give)], "trader_exp": xp, "max_uses": uses, "reward_exp": True}


E = "emerald"
TRADES = {
    "builder": ((0, 2, (deal(("oak_log", 16), (E, 1), 16), deal(("cobblestone", 32), (E, 1), 16), deal((E, 1), ("ladder", 12)), deal((E, 1), ("scaffolding", 12)))),
                (10, 2, (deal(("glass", 11), (E, 1), 16, 10), deal((E, 1), ("brick_block", 4), 16, 5), deal((E, 1), ("oak_door", 3), 12, 5), deal((E, 2), ("lantern", 2), 12, 5))),
                (70, 2, (deal(("iron_ingot", 4), (E, 1), 12, 20), deal((E, 1), ("stone_bricks", 12), 16, 10), deal((E, 3), ("campfire", 1), 12, 10))),
                (150, 1, (deal((E, 1), ("polished_deepslate", 8), 16, 15), deal((E, 2), ("bookshelf", 1), 12, 15))),
                (250, 1, (deal((E, 12), ("bell", 1), 6, 30), deal((E, 10), ("iron_axe", 1), 6, 30)))),
    "guard": ((0, 2, (deal(("stick", 32), (E, 1), 16), deal(("leather", 6), (E, 1), 16), deal((E, 1), ("arrow", 16)), deal((E, 2), ("bread", 8)))),
              (10, 1, (deal(("rotten_flesh", 32), (E, 1), 16, 10), deal(("bone", 24), (E, 1), 16, 10), deal((E, 3), ("leather_chestplate", 1), 12, 5))),
              (70, 1, (deal(("string", 14), (E, 1), 16, 20), deal(("gunpowder", 8), (E, 1), 16, 20), deal((E, 5), ("shield", 1), 12, 10))),
              (150, 1, (deal((E, 4), ("crossbow", 1), 6, 15), deal((E, 4), ("iron_sword", 1), 6, 15))),
              (250, 1, (deal((E, 6), ("iron_horse_armor", 1), 4, 30), deal((E, 8), ("golden_apple", 1), 4, 30)))),
    "miner": ((0, 2, (deal(("torch", 32), (E, 1), 16), deal(("bread", 6), (E, 1), 16), deal((E, 1), ("coal", 10)), deal((E, 1), ("cobblestone", 32)))),
              (10, 2, (deal((E, 1), ("raw_copper", 12), 16, 5), deal((E, 1), ("raw_iron", 4), 12, 5), deal((E, 1), ("rail", 8), 12, 5))),
              (70, 2, (deal((E, 1), ("redstone", 4), 12, 10), deal((E, 1), ("lapis_lazuli", 2), 12, 10), deal((E, 2), ("raw_gold", 3), 12, 10))),
              (150, 1, (deal((E, 4), ("iron_pickaxe", 1), 6, 15), deal((E, 3), ("amethyst_shard", 6), 12, 15))),
              (250, 1, (deal((E, 14), ("diamond", 1), 6, 30), deal((E, 6), ("minecart", 1), 6, 30)))),
}


def trades():
    for job, tiers in TRADES.items():
        dump(BP, "trading/zt_%s_trades.json" % job, {"tiers": [
            {"total_exp_required": xp, "groups": [{"num_to_select": n, "trades": list(deals)}]} for xp, n, deals in tiers]})


# =============================================================================
# The villager
# =============================================================================
# what its day is made of, in the game's own way: none of it's on while it goes its own ways
GOALS = ("basic_schedule", "jobless_schedule", "work_schedule", "farmer_schedule", "fisher_schedule", "librarian_schedule", "child_schedule",
         "work_schedule_villager", "work_schedule_farmer", "work_schedule_fisher", "work_schedule_librarian", "wander_schedule_villager", "gather_schedule_villager",
         "home_schedule_villager", "bed_schedule_villager", "play_schedule_villager", "job_specific_goals", "make_and_receive_love", "trade_resupply_component_group", "minecraft:celebrate")
SCHEDULE = {"unskilled": "basic_schedule", "nitwit": "jobless_schedule", "farmer": "farmer_schedule", "fisherman": "fisher_schedule", "librarian": "librarian_schedule"}
LAST = 30          # (the priority of a goal that never gets its turn)


def nobody():
    return [{"filters": {"test": "is_family", "subject": "other", "value": "zt_nobody"}, "max_dist": 1}]


def smart_group():
    """Its own mind: one goal that never ends, and holds its legs and its head. All the game's other goals wait for it in vain, but for floating and trading, which come
    before it. Those that would come before it as well are put behind it, and have nothing to do besides."""
    return {
        # (when it's interrupted, somebody's trading with it: the script lets it be until they're done)
        "minecraft:behavior.timer_flag_1": {"priority": 3, "control_flags": ["move", "look"], "duration_range": {"min": 1000000.0, "max": 1000000.0}, "cooldown_range": {"min": 0.0, "max": 0.0},
                                            "on_start": {"event": "zt:free", "target": "self"}, "on_end": {"event": "zt:held", "target": "self"}},
        "minecraft:behavior.panic": {"priority": LAST, "speed_multiplier": 0.6, "damage_sources": ["self_destruct"], "ignore_mob_damage": True},
        "minecraft:behavior.hide": {"priority": LAST, "duration": 0.0, "poi_type": "bed", "speed_multiplier": 0.0},
        "minecraft:behavior.avoid_mob_type": {"priority": LAST, "entity_types": nobody()},
        "minecraft:behavior.pickup_items": {"priority": LAST, "max_dist": 0.0, "goal_radius": 0.0, "speed_multiplier": 0.0, "can_pickup_to_hand_or_equipment": False},
        "minecraft:behavior.move_indoors": {"priority": LAST, "speed_multiplier": 0.0, "timeout_cooldown": 1000000.0},
        "minecraft:behavior.random_stroll": {"priority": LAST, "speed_multiplier": 0.0, "interval": 1000000},
        "minecraft:behavior.move_towards_dwelling_restriction": {"priority": LAST, "speed_multiplier": 0.0},
        "minecraft:behavior.look_at_player": {"priority": LAST, "probability": 0.0, "look_distance": 0.5},
        "minecraft:behavior.share_items": {"priority": LAST, "max_dist": 0.0, "goal_radius": 0.0, "speed_multiplier": 0.0, "entity_types": nobody()},
        # it walks up a block without a jump, as iron golems do
        "minecraft:variable_max_auto_step": {"base_value": 1.0625, "controlled_value": 1.0625, "jump_prevented_value": 1.0625},
        # (what it says is written over its head)
        "minecraft:nameable": {"always_show": True, "allow_name_tag_renaming": True},
    }


def own_job(job, variant):
    return {
        "minecraft:variant": {"value": variant},
        "minecraft:type_family": {"family": ["villager", "zt_" + job, "mob"]},
        # (the game would find it a table to work at, and with it another job)
        "minecraft:dweller": {"dwelling_type": "village", "dweller_role": "inhabitant", "can_find_poi": False, "can_migrate": True, "first_founding_reward": 5,
                              "update_interval_base": 60, "update_interval_variant": 40},
        "minecraft:economy_trade_table": {"display_name": "entity.villager.zt_" + job, "table": "trading/zt_%s_trades.json" % job, "new_screen": True, "persist_trades": True},
    }


def villager():
    data = original("villager_v2.json")
    e = data["minecraft:entity"]
    groups, events = e["component_groups"], e["events"]
    missing = [g for g in GOALS + tuple(JOBS) + ("baby", "adult", "behavior_peasant", "behavior_non_peasant") if g not in groups]
    if missing:
        raise SystemExit("the game's villager has changed: no " + ", ".join(missing))
    acts, as_act = acting(len(ACTS), "zt:act", "minecraft:skin_id")
    e["description"]["properties"] = {
        "zt:smart": ints(0, 1),
        # trading with somebody
        "zt:busy": ints(0, 1, False),
        # how it holds itself (POSES) and what it's seen doing (ACTS), both in gen_villager_art.py
        "zt:pose": ints(0, len(POSES) - 1), "zt:act": ints(0, len(ACTS) - 1),
        "zt:mood": ints(0, len(MOODS) - 1),
        "zt:say": ints(0, 1),
        # counts up each blow, and each block it breaks or lays
        "zt:swing": ints(0, 7),
        # where its head looks: pitch, and yaw from its body
        "zt:look_x": degrees(80.0), "zt:look_y": degrees(80.0),
    }
    own = {"zt:" + job: own_job(job, len(JOBS) + n) for n, job in enumerate(NEW)}
    own["zt:guard"]["minecraft:health"] = {"value": 40, "max": 40}
    own["zt:guard"]["minecraft:knockback_resistance"] = {"value": 0.35}
    groups.update({
        "zt:smart": smart_group(), **own, **acts,
        # On a touch screen a mob that has nothing to offer can only be hit: one that doesn't trade offers to talk
        # asleep, it's no taller than its bed
        "zt:lying": {"minecraft:collision_box": {"width": 0.6, "height": 0.45}},
        "zt:talks": {"minecraft:interact": {"interactions": [{"on_interact": {"filters": is_family("player"), "event": "zt:tap", "target": "self"}, "swing": False,
                                                              "interact_text": "action.interact.zt_talk"}]}},
    })
    child = {"test": "has_component", "value": "minecraft:is_baby"}
    grown = {"test": "has_component", "operator": "!=", "value": "minecraft:is_baby"}
    mine = ["zt:" + job for job in NEW]
    jobless = {"add": {"component_groups": ["unskilled", "behavior_peasant"]}, "remove": {"component_groups": mine}}
    events.update({
        "zt:smart_on": {"remove": {"component_groups": list(GOALS)}, "add": {"component_groups": ["zt:smart"]}, "set_property": {"zt:smart": 1, "zt:busy": 0}},
        # back to the game's own ways: the day its job has
        "zt:smart_off": {"sequence": [
            {"remove": {"component_groups": ["zt:smart", "zt:talks", "zt:lying", *acts]}, "set_property": {"zt:smart": 0}},
            {"filters": {"any_of": [{"test": "is_family", "subject": "self", "value": "zt_" + job} for job in NEW]}, **jobless},
            {"filters": child, "add": {"component_groups": ["child_schedule"]}},
            {"filters": grown, "add": {"component_groups": ["make_and_receive_love"]}},
            *[{"filters": {"all_of": [grown, {"test": "is_variant", "value": n}]}, "add": {"component_groups": [SCHEDULE.get(job, "work_schedule")]}} for n, job in enumerate(JOBS)],
        ]},
        **{"zt:become_" + job: {"remove": {"component_groups": ["unskilled", "nitwit", "behavior_peasant"] + [m for m in mine if m != "zt:" + job]},
                                "add": {"component_groups": ["zt:" + job, "behavior_non_peasant"]}} for job in NEW},
        "zt:leave_job": jobless,
        # a grown one with no trade (whatever the game's dice made of it), and one that never will have
        "zt:become_nobody": {"remove": {"component_groups": ["baby", "child_schedule", "nitwit", *mine]}, "add": {"component_groups": ["adult", "unskilled", "behavior_peasant"]}},
        "zt:become_nitwit": {"remove": {"component_groups": ["baby", "child_schedule", "unskilled", *mine]}, "add": {"component_groups": ["adult", "nitwit", "behavior_peasant"]}},
        "zt:talks": {"add": {"component_groups": ["zt:talks"]}}, "zt:talks_no_more": {"remove": {"component_groups": ["zt:talks"]}},
        # (the game fills its trades up when it gets this group: so that it can get it again)
        "zt:resupplied": {"remove": {"component_groups": ["trade_resupply_component_group"]}},
        "zt:free": {"set_property": {"zt:busy": 0}}, "zt:held": {"set_property": {"zt:busy": 1}},
        "zt:lie_down": {"add": {"component_groups": ["zt:lying"]}},
        "zt:get_up": {"remove": {"component_groups": ["zt:lying"]}},
        "zt:tap": {},
        **as_act,
    })
    return data


def client_villager():
    data = original("villager_v2.entity.json")
    data["format_version"] = "1.10.0"
    d = data["minecraft:client_entity"]["description"]
    anim = "animation.zt.villager."
    names = ["look", "crossed", "idle", "walk", "say", "happy", "sad", "afraid", "angry", "swing"] + ["act." + a for a in ACTS if a != "none"] + ["pose." + p for p in POSES if p != "stand"]
    names += ["pose.sleep_child", "pose.sit_child"]
    d["materials"]["gear"] = "entity_emissive_alpha"
    d["textures"].update({"zt_" + j: "textures/entity/zt_villager/" + j for j in NEW})
    d["geometry"].update({"zt_smart": "geometry.zt.villager", **{"zt_" + j: "geometry.zt.villager_" + j for j in NEW}})
    d["enable_attachables"] = True
    mood = "q.property('zt:mood')"
    d["scripts"]["initialize"] = ["v.look_x = 0.0;", "v.look_y = 0.0;", "v.swing_t = 1.0;", "v.last_swing = 0;", "v.act = 0;", "v.pose = 0;", "v.smart = 0;", "v.arms = 0;", "v.crossed = 1;"]
    d["scripts"]["pre_animation"] += [
        # Smart, by either of two signs: what the script says of it, or the goal that holds the others back
        "v.smart = q.timer_flag_1;", "v.smart = v.smart > 0 ? v.smart : q.property('zt:smart');",
        *told("zt:act", "act", "v.smart ? q.skin_id : 0"),
        "v.pose = q.property('zt:pose');",
        "v.look_x = math.lerp(v.look_x, q.property('zt:look_x'), 0.3);",
        "v.look_y = math.lerp(v.look_y, q.property('zt:look_y'), 0.3);",
        "v.swing_t = (q.property('zt:swing') != v.last_swing) ? 0.0 : v.swing_t + q.delta_time;",
        "v.last_swing = q.property('zt:swing');",
        "v.swing_p = math.clamp(v.swing_t / 0.3, 0.0, 1.0);",
        "v.stride = math.cos(q.modified_distance_moved * 38.17) * math.min(q.modified_move_speed, 1.0) * 40.0;",
        # its free arms (a child has none), and its hands in its sleeves until it has something to do with them. (A guard's never are)
        "v.arms = v.smart && !q.is_baby;",
        "v.crossed = v.act == 0 && v.pose != 2 && v.pose != 4 && v.swing_t >= 0.3 && q.variant != 16 && !q.is_item_equipped(0);",
    ]
    # the game's own controllers, for as long as it goes the game's ways
    game = [next(iter(c.items())) for c in d.pop("animation_controllers")]
    d["animations"].update({"zt_game_" + n: c for n, c in game})
    d["animations"].update({"zt_" + n.replace(".", "_"): anim + n for n in names})
    d["animations"].update({"zt_act": "controller.animation.zt.villager.act", "zt_pose": "controller.animation.zt.villager.pose"})
    d["scripts"]["animate"] = [
        *[{"zt_game_" + n: "!v.smart"} for n, c in game],
        {"zt_look": "v.smart && v.pose != 2"}, {"zt_crossed": "v.arms && v.crossed"}, {"zt_idle": "v.arms && !v.crossed"}, {"zt_walk": "v.smart && v.pose < 2"},
        {"zt_say": "v.smart && q.property('zt:say')"},
        *[{"zt_" + m: "v.smart && %s == %d" % (mood, i)} for i, m in enumerate(MOODS) if i],
        {"zt_swing": "v.arms && v.swing_t < 0.3"}, {"zt_act": "v.smart"}, {"zt_pose": "v.smart"},
    ]
    d["render_controllers"] = [{c: "!v.arms"} for c in d["render_controllers"]] + [{"controller.render.zt.villager" + n: "v.arms"} for n in ("", "_clothes", "_level")]
    d["render_controllers"].append({"controller.render.zt.villager_gear": "v.arms && q.variant > 14"})
    return data


def render_controllers():
    """The game's three layers again, on the body with free arms: skin, the clothes of its biome and its job, the badge of its level. And what the new jobs wear."""
    arms = [{"*": True}, {"arms": "v.crossed"}, {"rightArm": "!v.crossed"}, {"leftArm": "!v.crossed"}]
    biomes = ("plains", "desert", "jungle", "savanna", "snow", "swamp", "taiga")
    jobs = ("unskilled", "farmer", "fisherman", "shepherd", "fletcher", "librarian", "cartographer", "cleric", "armorer", "weapon_smith", "tool_smith", "butcher", "leatherworker",
            "stonemason", "nitwit")
    dump(RP, "render_controllers/zt_villager.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {
        "controller.render.zt.villager": {
            "geometry": "Geometry.zt_smart", "part_visibility": arms, "materials": [{"*": "Material.default"}], "textures": ["Texture.base"]},
        "controller.render.zt.villager_clothes": {
            "arrays": {"textures": {"Array.biomes": ["Texture." + b for b in biomes], "Array.professions": ["Texture." + j for j in jobs]}},
            "geometry": "Geometry.zt_smart", "part_visibility": arms,
            "materials": [{"*": "variable.profession_index == 0 ? Material.default : Material.masked"}],
            "textures": ["Array.biomes[q.mark_variant]", "Array.professions[variable.profession_index]"]},
        "controller.render.zt.villager_level": {
            "arrays": {"textures": {"Array.levels": ["Texture.level_" + n for n in ("stone", "iron", "gold", "emerald", "diamond")]}},
            "rebuild_animation_matrices": True, "geometry": "Geometry.zt_smart",
            "part_visibility": [{"*": "variable.profession_index != 0 && variable.profession_index != 14"}, {"arms": False}, {"rightArm": False}, {"leftArm": False}],
            "materials": [{"*": "Material.default"}], "textures": ["Array.levels[variable.level_index]"]},
        "controller.render.zt.villager_gear": {
            "arrays": {"geometries": {"Array.gear": ["Geometry.zt_" + j for j in NEW]}, "textures": {"Array.gear_skins": ["Texture.zt_" + j for j in NEW]}},
            "rebuild_animation_matrices": True, "geometry": "Array.gear[math.clamp(q.variant - 15, 0, 2)]",
            # (a builder's and a miner's gloves go into their sleeves with their hands)
            "part_visibility": [{"*": True}, {"rightArm": "!v.crossed"}, {"leftArm": "!v.crossed"}],
            "materials": [{"*": "Material.gear"}], "textures": ["Array.gear_skins[math.clamp(q.variant - 15, 0, 2)]"]},
    }})


# =============================================================================
# The iron golem: a seat for a smith
# =============================================================================
def golem():
    data = original("iron_golem.json")
    e = data["minecraft:entity"]
    if "minecraft:rideable" in e["components"]:
        raise SystemExit("the game's iron golem has a seat of its own now")
    # on its shoulders, behind its head; there only while a smith's up there
    e["component_groups"]["zt:carries_smith"] = {"minecraft:rideable": {
        "seat_count": 1, "family_types": ["armorer", "weaponsmith", "toolsmith"], "pull_in_entities": False, "seats": [{"position": [0.0, 2.05, -0.28]}]}}
    e["events"]["zt:carry_smith"] = {"add": {"component_groups": ["zt:carries_smith"]}}
    e["events"]["zt:carry_nobody"] = {"remove": {"component_groups": ["zt:carries_smith"]}}
    return data


# =============================================================================
# The recruiting board and the settings
# =============================================================================
def board():
    turn = {"north": 0, "south": 180, "west": 90, "east": -90}
    block("zt:recruiting_board", {
        "minecraft:geometry": "geometry.zt.recruiting_board",
        "minecraft:material_instances": {"*": mat("zt_recruiting_board_side"), "side": mat("zt_recruiting_board_side"), "front": mat("zt_recruiting_board_front"),
                                         "top": mat("zt_recruiting_board_top"), "ink": mat("zt_recruiting_board_ink")},
        "minecraft:collision_box": box((-8, 0, -4), (16, 16, 6)),
        "minecraft:selection_box": box((-8, 0, -4), (16, 16, 6)),
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 2.5},
        "minecraft:destructible_by_explosion": {"explosion_resistance": 2.5},
        "minecraft:flammable": {"catch_chance_modifier": 5, "destroy_chance_modifier": 20},
        "minecraft:light_dampening": 0,
        "minecraft:map_color": "#8f7748",
        "minecraft:tags": ["minecraft:is_axe_item_destructible"],
        "minecraft:loot": loot("recruiting_board", [{"rolls": 1, "entries": [entry("zt:recruiting_board")]}]),
        "zt:recruiting_board": {},
    }, traits={"minecraft:placement_direction": {"enabled_states": ["minecraft:cardinal_direction"], "y_rotation_offset": 180}},
        permutations=[{"condition": "q.block_state('minecraft:cardinal_direction') == '%s'" % d, "components": {"minecraft:transformation": {"rotation": [0, a, 0]}}} for d, a in turn.items()],
        category="items", fmt="1.26.20")
    dump(BP, "recipes/recruiting_board.json", shaped("zt:recruiting_board", ["SIS", "SPS", "SLS"], {
        "S": {"item": "minecraft:stick"}, "I": {"item": "minecraft:iron_ingot"}, "P": {"item": "minecraft:paper"}, "L": {"tag": "minecraft:planks"}}, "zt:recruiting_board", unlock="minecraft:paper"))


def settings():
    dump(BP, "items/villager_settings.json", item("zt:villager_settings", {
        "minecraft:icon": "zt_villager_settings",
        "minecraft:display_name": name_key("zt:villager_settings"),
        "minecraft:max_stack_size": 1,
        "minecraft:can_destroy_in_creative": False,
        "minecraft:rarity": "epic",
        "minecraft:use_modifiers": {"use_duration": 0.25, "movement_modifier": 1.0},
        "minecraft:cooldown": {"category": "zt_villager_settings", "duration": 0.5, "type": "use"},
    }))


def bolt():
    turn = {k: {"type": "int", "range": [-n, n], "default": 0, "client_sync": True} for k, n in (("zt:yaw", 180), ("zt:pitch", 90))}
    dump(BP, "entities/bolt.json", {"format_version": "1.21.90", "minecraft:entity": {
        "description": {"identifier": "zt:bolt", "is_spawnable": False, "is_summonable": True, "properties": turn}, **drifting(["bolt", "inanimate"], 6, (0.3, 0.3))}})
    dump(RP, "entity/bolt.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": "zt:bolt",
        "materials": {"default": "entity_alphatest"},
        "textures": {"default": "textures/entity/zt_villager/bolt"},
        "geometry": {"default": "geometry.zt.bolt"},
        "scripts": {"animate": ["face"]},
        "animations": {"face": "animation.zt.radioactive_arrow.face"},
        "render_controllers": ["controller.render.zt.glowite_default"],
    }}})


NAMES = {
    "item.zt:villager_settings.name": "Villager Settings",
    "entity.zt:bolt.name": "Bolt",
    "tile.zt:recruiting_board.name": "Recruiting Board",
    "action.interact.zt_talk": "Talk",
    **{"entity.villager.zt_" + j: j.capitalize() for j in NEW},
}


def main():
    trades()
    dump(BP, "entities/villager_v2.json", villager())
    dump(BP, "entities/iron_golem.json", golem())
    dump(RP, "entity/villager_v2.entity.json", client_villager())
    render_controllers()
    board()
    settings()
    bolt()
    register("villagers", ["zt_villager_settings"], ["zt_recruiting_board_" + n for n in ("side", "front", "top", "ink")], {"zt:recruiting_board": "wood"}, {}, {}, NAMES)
    print("villager data written")


if __name__ == "__main__":
    main()
