"""Builds the animations of what lives in the Dungeon Tower (gen_tower_art.py makes the models):
the Necromancer hanging in the air, his staff upright in his right hand, the orb bobbing and
turning between its claws; casting (the staff thrust at his foe), summoning (both arms high),
laughing, vanishing and coming back, and dying; and the blue orb in flight.

His idle pose runs all the time, and the others add to it: an arm that hangs at -32 and is to
reach -95 turns by -63 more. Whatever the arm does, the staff turns the other way in his hand.

    python3 tools/gen_tower_anims.py
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
P = "animation.zt.necromancer."
# how his right arm hangs (degrees: raised, out to the side)
ARM, OUT = -32, 7


def keys(*frames):
    """{time: value} keyframes, eased."""
    return {"%.2f" % t: {"post": v, "lerp_mode": "catmullrom"} for t, v in frames}


def staff_arm(*frames, hang=ARM, aside=OUT):
    """His right arm and the staff, from (time, how far the arm is raised, how far the staff leans
    forward, and how far the arm leans out to the side, if not as it hangs) in the world, as changes
    from the idle pose. (What leans an arm out while it hangs leans it in once it's over his head.)"""
    frames = [(*f, aside)[:4] for f in frames]
    arm = [(t, [-(up + hang), 0, out - aside]) for t, up, _, out in frames]
    staff = [(t, [lean + up + hang, 0, aside - out]) for t, up, lean, out in frames]
    return {"rightArm": {"rotation": keys(*arm)}, "staff": {"rotation": keys(*staff)}}


def necromancer():
    sway = "math.sin(q.life_time * 95)"
    idle = {
        # he hangs a hand over the floor, and never quite still
        "root": {"position": [0, "0.8 + %s * 0.7" % sway, 0]},
        "robe": {"rotation": ["math.clamp(q.modified_move_speed, 0, 1) * 9", 0, "math.sin(q.life_time * 60) * 1.2"]},
        "hem": {"rotation": ["math.sin(q.life_time * 95 - 60) * 2.4 + math.clamp(q.modified_move_speed, 0, 1) * 12", 0,
                             "math.sin(q.life_time * 60 - 70) * 2.2"]},
        "skirt": {"rotation": ["math.sin(q.life_time * 95 - 30) * 1.2 + math.clamp(q.modified_move_speed, 0, 1) * 5", 0, 0]},
        "cape": {"rotation": ["5 + math.sin(q.life_time * 80) * 2.5 + math.clamp(q.modified_move_speed, 0, 1) * 24", 0,
                              "math.sin(q.life_time * 55) * 1.5"]},
        "mantle": {"position": [0, "%s * 0.15" % sway, 0]},
        "jaw": {"rotation": ["3 + math.max(0, math.sin(q.life_time * 40)) * 3", 0, 0]},
        "rightArm": {"rotation": ["%d + %s * 2" % (ARM, sway), 0, OUT]},
        "staff": {"rotation": ["%d - %s * 2" % (-ARM, sway), 0, -OUT]},
        "leftArm": {"rotation": ["-14 + math.sin(q.life_time * 95 + 50) * 4", 0, "-9 + math.sin(q.life_time * 70) * 2"]},
        "orb": {"position": [0, "math.sin(q.life_time * 150) * 0.7", 0], "rotation": ["math.sin(q.life_time * 45) * 18", "q.life_time * 70", 0]},
        "halo": {"rotation": ["q.life_time * 40", "-q.life_time * 130", "q.life_time * 25"],
                 "scale": "1.0 + math.sin(q.life_time * 200) * 0.1"},
        "motes": {"rotation": ["math.sin(q.life_time * 90) * 14", "q.life_time * 190", 0]},
    }
    cast = {
        **staff_arm((0.0, 32, 0), (0.25, 70, -22), (0.4, 96, 48), (0.55, 92, 42), (0.85, 32, 0)),
        "robe": {"rotation": keys((0.0, [0, 0, 0]), (0.25, [-9, 8, 0]), (0.4, [12, -10, 0]), (0.55, [9, -8, 0]), (0.85, [0, 0, 0]))},
        "leftArm": {"rotation": keys((0.0, [0, 0, 0]), (0.25, [-20, 0, -14]), (0.4, [22, 0, -24]), (0.85, [0, 0, 0]))},
        "jaw": {"rotation": keys((0.0, [0, 0, 0]), (0.38, [16, 0, 0]), (0.85, [0, 0, 0]))},
        "orb": {"scale": keys((0.0, [1, 1, 1]), (0.3, [1.7, 1.7, 1.7]), (0.42, [0.3, 0.3, 0.3]), (0.85, [1, 1, 1]))},
    }
    # both arms up, the staff high over his head, the orb blazing
    summon = {
        **staff_arm((0.0, 32, 0), (0.4, 150, 4, -14), (0.7, 162, -4, -16), (1.0, 156, 3, -14), (1.3, 162, -3, -16), (1.6, 156, 0, -14), (2.0, 32, 0)),
        "root": {"position": keys((0.0, [0, 0, 0]), (0.5, [0, 5, 0]), (1.6, [0, 6, 0]), (2.0, [0, 0, 0]))},
        "robe": {"rotation": keys((0.0, [0, 0, 0]), (0.5, [-8, 0, 0]), (1.6, [-8, 0, 0]), (2.0, [0, 0, 0]))},
        "leftArm": {"rotation": keys((0.0, [0, 0, 0]), (0.4, [-130, 0, 36]), (1.0, [-140, 0, 44]), (1.6, [-130, 0, 36]), (2.0, [0, 0, 0]))},
        "head": {"rotation": keys((0.0, [0, 0, 0]), (0.5, [-16, 0, 0]), (1.6, [-16, 0, 0]), (2.0, [0, 0, 0]))},
        "jaw": {"rotation": keys((0.0, [0, 0, 0]), (0.5, [20, 0, 0]), (1.6, [18, 0, 0]), (2.0, [0, 0, 0]))},
        "cape": {"rotation": keys((0.0, [0, 0, 0]), (0.5, [16, 0, 0]), (1.0, [24, 0, 0]), (1.6, [16, 0, 0]), (2.0, [0, 0, 0]))},
        "orb": {"scale": keys((0.0, [1, 1, 1]), (0.6, [1.9, 1.9, 1.9]), (1.0, [1.5, 1.5, 1.5]), (1.4, [2.1, 2.1, 2.1]), (2.0, [1, 1, 1]))},
    }
    # drawn up into a thread of light, and let down out of one
    thin, full = [0.04, 1.7, 0.04], [1, 1, 1]
    vanish = {"root": {"scale": keys((0.0, full), (0.12, [1.15, 0.85, 1.15]), (0.35, thin)), "rotation": keys((0.0, [0, 0, 0]), (0.35, [0, 260, 0]))}}
    appear = {"root": {"scale": keys((0.0, thin), (0.25, [1.12, 0.9, 1.12]), (0.4, full)), "rotation": keys((0.0, [0, -260, 0]), (0.4, [0, 0, 0]))}}
    laugh = {
        "head": {"rotation": ["-14 + math.sin(q.anim_time * 1100) * 5", 0, "math.sin(q.anim_time * 300) * 5"]},
        "jaw": {"rotation": ["14 + math.sin(q.anim_time * 1100) * 11", 0, 0]},
        "mantle": {"position": [0, "math.abs(math.sin(q.anim_time * 550)) * 0.8", 0]},
        "leftArm": {"rotation": keys((0.0, [0, 0, 0]), (0.3, [-46, 0, -34]), (1.3, [-46, 0, -34]), (1.7, [0, 0, 0]))},
        "orb": {"scale": "1.2 + math.sin(q.anim_time * 550) * 0.25"},
    }
    # the orb goes first: it swells, bursts, and what it held up falls in on itself
    shake = "math.sin(q.anim_time * 2100) * math.max(0, 1.7 - q.anim_time) * 2.2"
    death = {
        "root": {"position": keys((0.0, [0, 1, 0]), (0.5, [0, 7, 0]), (1.6, [0, 9, 0]), (1.9, [0, 0, 0]), (2.6, [0, -1, 0])),
                 "scale": keys((1.7, [1, 1, 1]), (2.0, [1.15, 0.55, 1.15]), (2.6, [1.3, 0.05, 1.3]))},
        "robe": {"rotation": [0, 0, shake]},
        "head": {"rotation": keys((0.0, [0, 0, 0]), (0.5, [-38, 0, 8]), (1.6, [-46, 0, -8]), (1.9, [40, 0, 0]))},
        "jaw": {"rotation": keys((0.0, [0, 0, 0]), (0.4, [34, 0, 0]), (1.6, [38, 0, 0]))},
        "rightArm": {"rotation": keys((0.0, [ARM, 0, OUT]), (0.5, [-70, 0, 62]), (1.6, [-80, 0, 74]), (1.9, [10, 0, 20]))},
        "staff": {"rotation": keys((0.0, [-ARM, 0, -OUT]), (0.5, [70, 0, -50]), (1.6, [78, 0, -56]), (2.0, [-20, 0, 40]))},
        "leftArm": {"rotation": keys((0.0, [-14, 0, -9]), (0.5, [-60, 0, -70]), (1.6, [-76, 0, -84]), (1.9, [8, 0, -20]))},
        "cape": {"rotation": keys((0.0, [5, 0, 0]), (0.6, [48, 0, 0]), (1.6, [60, 0, 0]), (2.0, [0, 0, 0]))},
        "orb": {"scale": keys((0.0, [1, 1, 1]), (0.8, [1.6, 1.6, 1.6]), (1.0, [1.2, 1.2, 1.2]), (1.5, [2.8, 2.8, 2.8]), (1.6, [0, 0, 0])),
                "rotation": [0, "q.anim_time * 900", 0]},
        "motes": {"rotation": [0, "q.anim_time * 1300", 0], "scale": keys((1.4, [1, 1, 1]), (1.6, [0, 0, 0]))},
    }
    return {
        P + "idle": {"loop": True, "bones": idle},
        P + "cast": {"animation_length": 0.85, "bones": cast},
        P + "summon": {"animation_length": 2.0, "bones": summon},
        P + "vanish": {"loop": "hold_on_last_frame", "animation_length": 0.35, "bones": vanish},
        P + "appear": {"animation_length": 0.4, "bones": appear},
        P + "laugh": {"animation_length": 1.7, "bones": laugh},
        P + "death": {"loop": "hold_on_last_frame", "animation_length": 2.6, "bones": death},
    }


# zt:anim, and what plays while it's that (necromancer.js: ANIM)
STATES = ("rest", "cast", "summon", "vanish", "appear", "laugh")


def controllers():
    anim = "q.property('zt:anim')"
    states = {}
    for k, name in enumerate(STATES):
        s = {"transitions": [{other: "%s == %d" % (anim, j)} for j, other in enumerate(STATES) if j != k], "blend_transition": 0.1}
        if k:
            s["animations"] = [name]
        states[name] = s
    return {
        "controller.animation.zt.necromancer.main": {"initial_state": "rest", "states": states},
        # the sparks that fly from the orb (not while he's gone)
        "controller.animation.zt.necromancer.orb": {"initial_state": "lit", "states": {
            "lit": {"particle_effects": [{"effect": "sparks", "locator": "orb"}], "transitions": [{"dark": "%s == 3" % anim}]},
            "dark": {"transitions": [{"lit": "%s != 3" % anim}]}}},
        "controller.animation.zt.blue_orb": {"initial_state": "default", "states": {"default": {
            "animations": ["spin"], "particle_effects": [{"effect": "trail"}]}}},
    }


def dump(rel, data):
    path = os.path.join(RP, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, indent="\t")
        f.write("\n")


def main():
    anims = necromancer()
    anims["animation.zt.blue_orb.spin"] = {"loop": True, "bones": {
        "orb": {"rotation": ["q.life_time * 420", "q.life_time * 300", 0]},
        "halo": {"rotation": ["-q.life_time * 160", "q.life_time * 220", 0], "scale": "1.0 + math.sin(q.life_time * 900) * 0.12"},
        "motes": {"rotation": ["q.life_time * 200", "q.life_time * 640", 0]}}}
    dump("animations/tower.animation.json", {"format_version": "1.10.0", "animations": anims})
    dump("animation_controllers/tower.animation_controllers.json", {"format_version": "1.10.0", "animation_controllers": controllers()})
    print("dungeon tower animations written")


if __name__ == "__main__":
    main()
