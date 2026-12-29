"""Builds the animations of what lives in the Dread Tower (gen_dread_art.py makes the models): the
Dread Knight's heavy stride, and its greatsword coming down off its shoulder; the Dread Lich,
afloat, the tail of his robe trailing behind him; and his orb in flight.

What the Lich does, as dread_lich.js times it: three thrusts of the staff, an orb leaving it with
each (three, in truth); his dead called up, both arms high; a leap, and the staff driven into the
floor; and the whirl: he comes down, holds the staff out level by its foot, and turns, the orb
drawing a circle four blocks out while his skull goes on looking at whoever he's after. His idle
pose runs all the time, and the others add to it. In his second phase all but that run half as
fast again, and he stands a fifth taller.

    python3 tools/gen_dread_anims.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_tower_anims import dump, keys, staff_arm  # noqa: E402

P = "animation.zt.dread_lich."
ARM, OUT = -30, 8                      # how his right arm hangs (degrees: raised, out to the side)
FLOAT = 7                              # how far over the floor the end of his robe hangs
WHIRL = 820                            # degrees a second
FASTER = 1.5                           # his second phase (dread_lich.js: FASTER)
HASTE = "q.anim_time + q.delta_time * (q.property('zt:phase') ? %s : 1.0)" % FASTER


def lich_arm(*frames):
    return staff_arm(*frames, hang=ARM, aside=OUT)


def lich():
    sway = "math.sin(q.life_time * 85)"
    run = "math.clamp(q.modified_move_speed, 0, 1)"

    def trail(lag, swing, blown):
        """One length of what hangs below him: it does what the one above did, a little later."""
        return {"rotation": ["math.sin(q.life_time * 85 - %d) * %s + %s * %s" % (lag, swing, run, blown), 0,
                             "math.sin(q.life_time * 52 - %d) * %s" % (lag, swing * 0.8)]}
    idle = {
        "root": {"position": ["math.sin(q.life_time * 40) * 0.8", "%d + %s * 1.2" % (FLOAT, sway), 0]},
        "robe": {"rotation": ["%s * 11" % run, 0, "math.sin(q.life_time * 52) * 1.4"]},
        "skirt": trail(30, 1.4, 5), "skirt2": trail(65, 3, 8), "tail1": trail(105, 5.5, 11), "tail2": trail(150, 8.5, 13), "tail3": trail(195, 12, 15),
        "strips": {"rotation": ["math.sin(q.life_time * 85 - 45) * 2 + %s * 6" % run, 0, 0]},
        "mist": {"rotation": [0, "q.life_time * 60", 0], "scale": "1.0 + math.sin(q.life_time * 130) * 0.12"},
        "cape": {"rotation": ["4 + math.sin(q.life_time * 70) * 2.2 + %s * 20" % run, 0, "math.sin(q.life_time * 48) * 1.2"]},
        "cape_lo": {"rotation": ["3 + math.sin(q.life_time * 70 - 60) * 4.5 + %s * 12" % run, 0, "math.sin(q.life_time * 48 - 60) * 2"]},
        "mantle": {"position": [0, "%s * 0.2" % sway, 0]},
        "crown": {"position": [0, "0.35 + math.sin(q.life_time * 100) * 0.3", 0]},
        "jaw": {"rotation": ["3 + math.max(0, math.sin(q.life_time * 38)) * 4", 0, 0]},
        "rightArm": {"rotation": ["%d + %s * 2" % (ARM, sway), 0, OUT]},
        "staff": {"rotation": ["%d - %s * 2" % (-ARM, sway), 0, -OUT]},
        "leftArm": {"rotation": ["-26 + math.sin(q.life_time * 85 + 50) * 5", 0, "-15 + math.sin(q.life_time * 60) * 3"]},
        "orb": {"position": [0, "math.sin(q.life_time * 140) * 0.7", 0], "rotation": ["math.sin(q.life_time * 45) * 18", "q.life_time * 65", 0]},
        "halo": {"rotation": ["q.life_time * 40", "-q.life_time * 120", "q.life_time * 25"], "scale": "1.0 + math.sin(q.life_time * 190) * 0.1"},
        "motes": {"rotation": ["math.sin(q.life_time * 90) * 14", "q.life_time * 170", 0]},
        "soul": {"scale": ["1.0 + math.sin(q.life_time * 410) * 0.07", "1.0 + math.sin(q.life_time * 530) * 0.12", "1.0 + math.sin(q.life_time * 370) * 0.07"]},
        "soul_glow": {"scale": "1.0 + math.sin(q.life_time * 230) * 0.14"},
    }
    # three thrusts, at 0.45, 1.05 and 1.65 seconds, each drawn back from the one before
    still, back, forth = [0, 0, 0], [-10, 10, 0], [13, -12, 0]
    shoot = {
        **lich_arm((0.0, 30, 0), (0.28, 74, -24), (0.45, 97, 50), (0.6, 92, 42), (0.88, 72, -20), (1.05, 97, 50), (1.2, 92, 42),
                   (1.48, 72, -22), (1.65, 99, 54), (1.85, 92, 44), (2.25, 30, 0)),
        "robe": {"rotation": keys((0.0, still), (0.28, back), (0.45, forth), (0.6, [9, -9, 0]), (0.88, back), (1.05, forth), (1.2, [9, -9, 0]),
                                  (1.48, back), (1.65, [15, -14, 0]), (1.85, [11, -10, 0]), (2.25, still))},
        "leftArm": {"rotation": keys((0.0, still), (0.28, [-24, 0, -18]), (0.45, [26, 0, -30]), (0.88, [-20, 0, -16]), (1.05, [26, 0, -30]),
                                     (1.48, [-20, 0, -16]), (1.65, [30, 0, -34]), (2.25, still))},
        "jaw": {"rotation": keys((0.0, still), (0.44, [18, 0, 0]), (0.8, [4, 0, 0]), (1.04, [18, 0, 0]), (1.4, [4, 0, 0]), (1.64, [22, 0, 0]), (2.25, still))},
        "orb": {"scale": keys((0.0, [1, 1, 1]), (0.36, [1.6, 1.6, 1.6]), (0.47, [0.35, 0.35, 0.35]), (0.96, [1.6, 1.6, 1.6]), (1.07, [0.35, 0.35, 0.35]),
                              (1.56, [1.8, 1.8, 1.8]), (1.67, [0.3, 0.3, 0.3]), (2.25, [1, 1, 1]))},
    }
    # both arms up, the staff high over his head, the orb blazing
    summon = {
        **lich_arm((0.0, 30, 0), (0.45, 150, 4, -14), (0.8, 163, -5, -17), (1.15, 156, 4, -14), (1.45, 163, -4, -17), (1.75, 156, 0, -14), (2.2, 30, 0)),
        "root": {"position": keys((0.0, still), (0.5, [0, 6, 0]), (1.75, [0, 8, 0]), (2.2, still))},
        "robe": {"rotation": keys((0.0, still), (0.5, [-9, 0, 0]), (1.75, [-9, 0, 0]), (2.2, still))},
        "leftArm": {"rotation": keys((0.0, still), (0.45, [-118, 0, 40]), (1.1, [-130, 0, 48]), (1.75, [-118, 0, 40]), (2.2, still))},
        "head": {"rotation": keys((0.0, still), (0.5, [-18, 0, 0]), (1.75, [-18, 0, 0]), (2.2, still))},
        "jaw": {"rotation": keys((0.0, still), (0.5, [22, 0, 0]), (1.75, [20, 0, 0]), (2.2, still))},
        "cape": {"rotation": keys((0.0, still), (0.5, [18, 0, 0]), (1.1, [28, 0, 0]), (1.75, [18, 0, 0]), (2.2, still))},
        "orb": {"scale": keys((0.0, [1, 1, 1]), (0.6, [1.55, 1.55, 1.55]), (1.1, [1.3, 1.3, 1.3]), (1.5, [1.65, 1.65, 1.65]), (2.2, [1, 1, 1]))},
        "soul": {"scale": keys((0.0, [1, 1, 1]), (0.7, [1.3, 1.3, 1.3]), (1.75, [1.3, 1.3, 1.3]), (2.2, [1, 1, 1]))},
    }
    # up, the staff over his head in both hands, and down: at 0.9 seconds its foot goes into the floor
    slam = {
        **lich_arm((0.0, 30, 0), (0.35, 120, -12, 0), (0.62, 158, -16, -10), (0.78, 128, 6, -4), (0.9, 42, 0, 4), (1.35, 44, 0, 4), (1.8, 30, 0)),
        "root": {"position": keys((0.0, still), (0.35, [0, 9, 1]), (0.62, [0, 17, 2]), (0.78, [0, 8, 0]), (0.9, [0, -FLOAT - 4.5, -2]),
                                  (1.35, [0, -FLOAT - 4, -2]), (1.8, still))},
        "robe": {"rotation": keys((0.0, still), (0.35, [-10, 0, 0]), (0.62, [-20, 0, 0]), (0.9, [17, 0, 0]), (1.35, [14, 0, 0]), (1.8, still))},
        "leftArm": {"rotation": keys((0.0, still), (0.35, [-94, 0, 40]), (0.62, [-132, 0, 52]), (0.9, [-22, 0, 48]), (1.35, [-20, 0, 44]), (1.8, still))},
        "head": {"rotation": keys((0.0, still), (0.62, [-14, 0, 0]), (0.9, [10, 0, 0]), (1.35, [6, 0, 0]), (1.8, still))},
        "jaw": {"rotation": keys((0.0, still), (0.62, [24, 0, 0]), (0.9, [30, 0, 0]), (1.35, [10, 0, 0]), (1.8, still))},
        "cape": {"rotation": keys((0.0, still), (0.62, [10, 0, 0]), (0.82, [70, 0, 0]), (1.0, [46, 0, 0]), (1.4, [6, 0, 0]), (1.8, still))},
        "skirt2": {"rotation": keys((0.0, still), (0.62, [14, 0, 0]), (0.9, [-26, 0, 0]), (1.35, [-22, 0, 0]), (1.8, still))},
        "tail1": {"rotation": keys((0.0, still), (0.62, [18, 0, 0]), (0.9, [70, 0, 0]), (1.35, [66, 0, 0]), (1.8, still))},
        "orb": {"scale": keys((0.0, [1, 1, 1]), (0.62, [1.65, 1.65, 1.65]), (0.9, [0.7, 0.7, 0.7]), (1.0, [1.6, 1.6, 1.6]), (1.8, [1, 1, 1]))},
    }
    # down on the floor, the staff held out level by its foot, and round
    # (never more than one turn's worth, so that nothing whips round as this is blended in and out)
    turn = "math.mod(q.life_time * %d, 360)" % WHIRL
    spin = {
        "root": {"position": [0, -FLOAT - 5, 0], "rotation": [0, "-" + turn, 0]},
        "robe": {"rotation": [0, 0, 6]},
        # (the arm out to his side, and the staff on from it, falling away: the orb goes round at the
        # height of a man's chest)
        "rightArm": {"rotation": [-ARM, 0, 70 - OUT]},
        "staff": {"rotation": [ARM, 0, 174 + OUT]},
        "leftArm": {"rotation": [16, 0, -62]},
        "head": {"rotation": [0, turn, 0]},
        "jaw": {"rotation": ["16 + math.sin(q.life_time * 700) * 8", 0, 0]},
        "cape": {"rotation": [38, "math.sin(q.life_time * 300) * 6", 24]},
        "cape_lo": {"rotation": [18, 0, 10]},
        "strips": {"scale": [1.25, 0.9, 1.25]},
        "skirt": {"scale": [1.12, 0.96, 1.12]},
        "skirt2": {"rotation": [0, 24, 0], "scale": [1.2, 0.9, 1.2]},
        "tail1": {"rotation": [34, 30, 0]}, "tail2": {"rotation": [30, 30, 0]}, "tail3": {"rotation": [30, 30, 0]},
        "mist": {"scale": 1.5},
        "orb": {"scale": 1.4},
    }
    # drawn up into a thread of light, and let down out of one
    thin, full = [0.04, 1.6, 0.04], [1, 1, 1]
    vanish = {"root": {"scale": keys((0.0, full), (0.12, [1.15, 0.85, 1.15]), (0.35, thin)), "rotation": keys((0.0, still), (0.35, [0, 260, 0]))}}
    appear = {"root": {"scale": keys((0.0, thin), (0.25, [1.12, 0.9, 1.12]), (0.4, full)), "rotation": keys((0.0, [0, -260, 0]), (0.4, still))}}
    laugh = {
        "head": {"rotation": ["-15 + math.sin(q.anim_time * 1000) * 5", 0, "math.sin(q.anim_time * 280) * 6"]},
        "jaw": {"rotation": ["16 + math.sin(q.anim_time * 1000) * 13", 0, 0]},
        "mantle": {"position": [0, "math.abs(math.sin(q.anim_time * 500)) * 0.9", 0]},
        "leftArm": {"rotation": keys((0.0, still), (0.35, [-44, 0, -44]), (1.6, [-44, 0, -44]), (2.0, still))},
        "orb": {"scale": "1.2 + math.sin(q.anim_time * 500) * 0.25"},
        "soul": {"scale": "1.15 + math.sin(q.anim_time * 1000) * 0.15"},
    }
    # half his health gone: he folds up on himself, and bursts open again, burning
    shake = "math.sin(q.anim_time * 2300) * (q.anim_time > 0.95 && q.anim_time < 2.7 ? 2.2 : 0)"
    roar = {
        **lich_arm((0.0, 30, 0), (0.5, 62, 24, -18), (0.9, 66, 28, -20), (1.1, 108, -26, 62), (2.5, 112, -30, 66), (3.2, 30, 0)),
        "root": {"position": keys((0.0, still), (0.5, [0, -5, 0]), (0.9, [0, -6, 0]), (1.1, [0, 12, 0]), (2.5, [0, 15, 0]), (3.2, still)),
                 "rotation": [0, 0, shake]},
        "robe": {"rotation": keys((0.0, still), (0.5, [34, 0, 0]), (0.9, [38, 0, 0]), (1.1, [-22, 0, 0]), (2.5, [-24, 0, 0]), (3.2, still))},
        "leftArm": {"rotation": keys((0.0, still), (0.5, [-46, 0, 50]), (0.9, [-50, 0, 54]), (1.1, [-62, 0, -66]), (2.5, [-68, 0, -72]), (3.2, still))},
        "head": {"rotation": keys((0.0, still), (0.5, [30, 0, 0]), (0.9, [34, 0, 0]), (1.1, [-32, 0, 0]), (2.5, [-34, 0, 0]), (3.2, still))},
        "jaw": {"rotation": keys((0.0, still), (0.9, still), (1.1, [40, 0, 0]), (2.5, [36, 0, 0]), (3.2, still))},
        "cape": {"rotation": keys((0.0, still), (0.9, [-4, 0, 0]), (1.15, [84, 0, 0]), (1.7, [60, 0, 0]), (2.5, [66, 0, 0]), (3.2, still))},
        "orb": {"scale": keys((0.0, [1, 1, 1]), (0.9, [0.4, 0.4, 0.4]), (1.1, [2.1, 2.1, 2.1]), (2.5, [1.7, 1.7, 1.7]), (3.2, [1, 1, 1]))},
        "soul": {"scale": keys((0.0, [1, 1, 1]), (0.9, [0.3, 0.3, 0.3]), (1.1, [1.9, 1.7, 1.9]), (2.5, [1.6, 1.5, 1.6]), (3.2, [1, 1, 1]))},
        "soul_glow": {"scale": keys((0.0, [1, 1, 1]), (0.9, [0.4, 0.4, 0.4]), (1.1, [3.2, 3.2, 3.2]), (2.5, [2.4, 2.4, 2.4]), (3.2, [1, 1, 1]))},
    }
    rage = {"all": {"scale": 1.2}, "soul_glow": {"scale": 1.25}, "mist": {"scale": 1.2}, "orb": {"scale": 1.12}}
    # the end of him: the fire in his ribs gets out. (The corpse plays nothing else: all of the pose is here.)
    jolt = "math.sin(q.anim_time * 2300) * math.clamp(q.anim_time * 0.9, 0, 1) * (q.anim_time < 2.9 ? 2.4 : 0)"
    death = {
        "all": {"scale": [1.2, "q.anim_time < 2.9 ? 1.2 : math.max(0.05, 1.2 - (q.anim_time - 2.9) * 2.2)", 1.2]},
        "root": {"position": keys((0.0, [0, FLOAT, 0]), (0.4, [0, FLOAT - 5, 3]), (1.2, [0, 16, 0]), (2.7, [0, 20, 0]), (3.05, [0, 2, 0]), (3.6, [0, 0, 0])),
                 "rotation": [0, 0, jolt]},
        "robe": {"rotation": keys((0.0, still), (0.35, [26, 0, 0]), (1.1, [-20, 0, 0]), (2.7, [-28, 0, 0]), (3.1, [10, 0, 0]))},
        "head": {"rotation": keys((0.0, still), (0.35, [22, 0, 0]), (1.1, [-40, 0, 8]), (1.9, [-46, 0, -8]), (2.7, [-50, 0, 4]), (3.1, [34, 0, 0]))},
        "jaw": {"rotation": keys((0.0, still), (0.35, [10, 0, 0]), (1.0, [40, 0, 0]), (2.7, [44, 0, 0]))},
        # his crown comes off him, and hangs over his head till there's no head to hang over
        "crown": {"position": keys((0.0, still), (1.2, [0, 3, 0]), (2.0, [0, 9, 0]), (2.8, [0, 12, 0]), (3.3, [0, -20, -4])),
                  "rotation": keys((0.0, still), (1.2, [6, 30, 4]), (2.0, [-8, 120, -6]), (2.8, [10, 220, 8]), (3.3, [70, 300, 40]))},
        "rightArm": {"rotation": keys((0.0, [ARM, 0, OUT]), (0.35, [-20, 0, 12]), (1.1, [-64, 0, 64]), (2.7, [-74, 0, 76]), (3.1, [10, 0, 20]))},
        "staff": {"rotation": keys((0.0, [-ARM, 0, -OUT]), (0.35, [20, 0, -12]), (1.1, [64, 0, -52]), (2.7, [72, 0, -58]), (3.1, [-20, 0, 40]))},
        "leftArm": {"rotation": keys((0.0, [-26, 0, -15]), (0.35, [-50, 0, 40]), (1.1, [-64, 0, -70]), (2.7, [-76, 0, -84]), (3.1, [8, 0, -20]))},
        "cape": {"rotation": keys((0.0, [4, 0, 0]), (0.35, [0, 0, 0]), (1.0, [56, 0, 0]), (2.7, [74, 0, 0]), (3.1, [0, 0, 0]))},
        "cape_lo": {"rotation": keys((0.0, [3, 0, 0]), (1.0, [20, 0, 0]), (2.7, [26, 0, 0]), (3.1, [0, 0, 0]))},
        "tail1": {"rotation": keys((0.0, still), (1.0, [16, 0, 0]), (2.7, [20, 0, 0]))},
        "tail2": {"rotation": ["math.sin(q.anim_time * 400) * 18", 0, 0]},
        "tail3": {"rotation": ["math.sin(q.anim_time * 400 - 60) * 24", 0, 0]},
        "soul": {"scale": keys((0.0, [1, 1, 1]), (0.6, [1.2, 1.2, 1.2]), (1.6, [1.8, 1.6, 1.8]), (2.6, [2.6, 2.1, 2.6]), (2.85, [3.4, 2.6, 3.4]), (2.95, [0, 0, 0]))},
        "soul_glow": {"scale": keys((0.0, [1, 1, 1]), (0.6, [1.5, 1.5, 1.5]), (1.6, [2.6, 2.6, 2.6]), (2.6, [4, 4, 4]), (2.85, [6, 6, 6]), (2.95, [0, 0, 0]))},
        "orb": {"scale": keys((0.0, [1, 1, 1]), (1.0, [1.7, 1.7, 1.7]), (1.4, [1.2, 1.2, 1.2]), (2.6, [2.6, 2.6, 2.6]), (2.85, [3.4, 3.4, 3.4]), (2.95, [0, 0, 0])),
                "rotation": [0, "q.anim_time * 900", 0]},
        "motes": {"rotation": [0, "q.anim_time * 1300", 0], "scale": keys((2.7, [1, 1, 1]), (2.95, [0, 0, 0]))},
        "mist": {"scale": keys((0.0, [1, 1, 1]), (2.6, [2, 2, 2]), (3.1, [2.6, 0.4, 2.6]))},
    }

    def quick(length, bones, loop=None):
        a = {"animation_length": length, "anim_time_update": HASTE, "bones": bones}
        if loop:
            a["loop"] = loop
        return a
    return {
        P + "idle": {"loop": True, "bones": idle},
        P + "rage": {"loop": True, "bones": rage},
        P + "shoot": quick(2.25, shoot),
        P + "summon": quick(2.2, summon),
        P + "slam": quick(1.8, slam),
        P + "spin": {"loop": True, "bones": spin},
        P + "vanish": {"loop": "hold_on_last_frame", "animation_length": 0.35, "bones": vanish},
        P + "appear": {"animation_length": 0.4, "bones": appear},
        P + "laugh": {"animation_length": 2.0, "bones": laugh},
        P + "roar": {"animation_length": 3.2, "bones": roar},
        P + "death": {"loop": "hold_on_last_frame", "animation_length": 3.6, "bones": death},
    }


# zt:anim, and what plays while it's that (dread_lich.js: ANIM)
STATES = ("rest", "shoot", "summon", "slam", "spin", "vanish", "appear", "laugh", "roar")


def knight():
    """The Dread Knight: a long heavy stride, the greatsword held up before him; and its blow, swung
    up over his head and brought down. (tools/clearance.py checks that the blade keeps clear of him.)"""
    gait = "math.cos(q.modified_distance_moved * 30) * math.clamp(q.modified_move_speed * 1.5, 0, 1)"
    step = "math.abs(math.sin(q.modified_distance_moved * 30)) * math.clamp(q.modified_move_speed * 1.5, 0, 1)"
    breath = "math.sin(q.life_time * 80)"
    # a blow: up it goes, over his head (the first third), and down before him (the rest)
    lift = "math.sin(math.clamp(v.attack_time * 2.7, 0, 1) * 180)"
    chop = "math.sin(math.clamp((v.attack_time - 0.2) * 1.25, 0, 1) * 180)"
    return {
        "animation.zt.dread_knight.move": {"loop": True, "bones": {
            "root": {"position": [0, "%s * 0.9" % step, 0]},
            "body": {"rotation": ["3 + %s * 0.6 - %s * 8 + %s * 16" % (breath, lift, chop), "%s * 6 + %s * 10 - %s * 14" % (gait, lift, chop), "%s * 2" % gait]},
            "head": {"rotation": ["-3 - %s * 0.6 + %s * 6 - %s * 10" % (breath, lift, chop), 0, 0]},
            "rightLeg": {"rotation": ["%s * 34" % gait, 0, 2]},
            "leftLeg": {"rotation": ["%s * -34" % gait, 0, -2]},
            "leftArm": {"rotation": ["-6 + %s * 26 - %s * 20" % (gait, chop), 0, "-6 - %s * 1.2" % breath]},
            # the blade stands across his arm, as anyone holds a sword: his hand a little before him,
            # the greatsword up and forward from it. It never lies back along the arm (it would go
            # through it): over his head it leans back past his shoulder, and it lands pointing on
            # from his fist
            "rightArm": {"rotation": ["-46 - %s * 6 - %s * 96 + %s * 8" % (gait, lift, chop), "8 - %s * 18" % chop, "9 + %s * 1.2 - %s * 44" % (breath, lift)]},
            "sword": {"rotation": ["62 + %s * 5 + %s * 52 + %s * 64" % (gait, lift, chop), 0, "-12 - %s * 6 + %s * 10" % (lift, chop)]},
            "cape": {"rotation": ["5 + math.sin(q.life_time * 60) * 2 + math.clamp(q.modified_move_speed, 0, 1) * 26 + %s * 12" % chop, 0,
                                  "math.sin(q.life_time * 42) * 1.4"]},
        }},
    }


def controllers():
    anim = "q.property('zt:anim')"
    # how long he takes from one pose into the next: he settles into the whirl, and out of it
    ease = {"spin": 0.35, "rest": 0.25}
    states = {}
    for k, name in enumerate(STATES):
        s = {"transitions": [{other: "%s == %d" % (anim, j)} for j, other in enumerate(STATES) if j != k], "blend_transition": ease.get(name, 0.12)}
        if k:
            s["animations"] = [name]
        states[name] = s
    gone = "%s == %d" % (anim, STATES.index("vanish"))
    return {
        "controller.animation.zt.dread_lich.main": {"initial_state": "rest", "states": states},
        # half his health gone, he's bigger, and burns
        "controller.animation.zt.dread_lich.phase": {"initial_state": "first", "states": {
            "first": {"transitions": [{"second": "q.property('zt:phase') == 1"}], "blend_transition": 0.5},
            "second": {"animations": ["rage"], "particle_effects": [{"effect": "embers", "locator": "tail"}],
                       "transitions": [{"first": "q.property('zt:phase') != 1"}], "blend_transition": 0.5}}},
        # the sparks that fly from the orb, and the mist that falls from his robe (not while he's gone)
        "controller.animation.zt.dread_lich.orb": {"initial_state": "lit", "states": {
            "lit": {"particle_effects": [{"effect": "sparks", "locator": "orb"}, {"effect": "mist", "locator": "tail"}], "transitions": [{"dark": gone}]},
            "dark": {"transitions": [{"lit": "!(%s)" % gone}]}}},
        "controller.animation.zt.dread_orb": {"initial_state": "default", "states": {"default": {
            "animations": ["spin"], "particle_effects": [{"effect": "trail"}]}}},
    }


def main():
    anims = {**lich(), **knight()}
    anims["animation.zt.dread_orb.spin"] = {"loop": True, "bones": {
        # (in his second phase, and off a staff that's been given the time, they're bigger)
        "all": {"scale": "q.property('zt:big') ? 1.7 : 1.0"},
        "orb": {"rotation": ["q.life_time * 420", "q.life_time * 300", 0]},
        "halo": {"rotation": ["-q.life_time * 160", "q.life_time * 220", 0], "scale": "1.0 + math.sin(q.life_time * 900) * 0.12"},
        "motes": {"rotation": ["q.life_time * 200", "q.life_time * 640", 0]}}}
    dump("animations/dread.animation.json", {"format_version": "1.10.0", "animations": anims})
    dump("animation_controllers/dread.animation_controllers.json", {"format_version": "1.10.0", "animation_controllers": controllers()})
    print("dread tower animations written")


if __name__ == "__main__":
    main()
