"""Builds the Ultima Iron Golem's animations and animation controller, the flying fist's and the
falling iron's, and the iron golem minions'.

The attacks are timelines of poses (gen_animations.py), deltas from the way it stands: arms hanging
nearly to the ground, elbows a little bent. Rotation conventions: negative X raises a hanging limb
forward and leans something upright backward, positive Y turns right, positive Z swings a hanging
right arm out from its side (a raised one in over its head). Rendered 16x, one unit is one block.

Timings (ticks) match ultima_golem.js: uppercut 22, hammer 42, stomps 30 and 62, rocket fist 28,
the clap 82, iron torn out 20 and thrown 52, its chest opens on 24 to mend itself, the cyclone
spins from 20 to 92, chest blows 16, 28, 40 and the call 64.

    python3 tools/gen_golem_anims.py
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_animations import P, build_timeline, merge  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")

BONES = ["root", "waist", "torso", "core", "doorR", "doorL", "head", "rightArm", "rightForearm", "rightFist", "leftArm",
         "leftForearm", "leftFist", "rightLeg", "rightShin", "leftLeg", "leftShin", "vines", "vineR", "vineL"]
BASE = {
    "waist": [2, 0, 0], "torso": [3, 0, 0], "head": [-4, 0, 0], "doorR": [0, 0, 0], "doorL": [0, 0, 0],
    "rightArm": [-2, 0, 4], "leftArm": [-2, 0, -4], "rightForearm": [-12, 0, 0], "leftForearm": [-12, 0, 0],
    "rightFist": [0, 0, 0], "leftFist": [0, 0, 0], "rightLeg": [0, 0, 0], "leftLeg": [0, 0, 0],
    "rightShin": [0, 0, 0], "leftShin": [0, 0, 0],
}
REST = P()


def arms(x, y=0, z=0, fore=0):
    """Both arms to an absolute rotation (the left one mirrored), as deltas from how they hang."""
    rb, lb = BASE["rightArm"], BASE["leftArm"]
    return {"rightArm": [x - rb[0], y - rb[1], z - rb[2]], "leftArm": [x - lb[0], -y - lb[1], -z - lb[2]],
            "rightForearm": [fore + 12, 0, 0], "leftForearm": [fore + 12, 0, 0]}


def one(side, x, y=0, z=0, fore=0):
    """One arm to an absolute rotation (y in, z out: signs as for the right arm)."""
    s = 1 if side == "right" else -1
    b = BASE[side + "Arm"]
    return {side + "Arm": [x - b[0], s * y - b[1], s * z - b[2]], side + "Forearm": [fore + 12, 0, 0]}


THIGH = 6.5                                                              # from its hip down to its knee


def crouch(bend):
    """Both knees bent, its shins upright and its feet flat on the ground."""
    return {"rightLeg": [-bend, 0, 0], "leftLeg": [-bend, 0, 0], "rightShin": [bend, 0, 0], "leftShin": [bend, 0, 0],
            "root_pos": [0, -THIGH * (1 - math.cos(math.radians(bend))), 0]}


def doors(deg):
    return {"doorR": [0, deg, 0], "doorL": [0, -deg, 0]}


def attack(frames, speed=2.0):
    return build_timeline(frames, enrage_speed=speed, bone_list=BONES, base_pose=BASE)


def animations():
    A = {}
    A["pose"] = {"loop": True, "bones": {b: {"rotation": v} for b, v in BASE.items() if any(v)}}
    A["idle"] = {"loop": True, "animation_length": 8.0, "bones": {
        "torso": {"rotation": ["math.sin(q.anim_time * 90) * 0.8", 0, 0]},
        "head": {"rotation": ["math.sin(q.anim_time * 45 + 40) * 2", "math.sin(q.anim_time * 45) * 12", 0]},
        "rightArm": {"rotation": ["math.sin(q.anim_time * 90 + 60) * 1.6", 0, "math.cos(q.anim_time * 90) * 1.2"]},
        "leftArm": {"rotation": ["math.sin(q.anim_time * 90) * 1.6", 0, "-math.cos(q.anim_time * 90) * 1.2"]},
        "vines": {"rotation": ["math.sin(q.anim_time * 135) * 2", 0, "math.sin(q.anim_time * 90) * 1.5"]},
        "vineR": {"rotation": ["math.sin(q.anim_time * 135 + 60) * 3", 0, 0]},
        "vineL": {"rotation": ["math.sin(q.anim_time * 135 + 150) * 3", 0, 0]},
    }}
    ph = "q.anim_time * 112.5"                                             # (a stride of 3.2 s: a footfall every 32 ticks)
    A["walk"] = {
        "loop": True, "animation_length": 3.2,
        "anim_time_update": "q.anim_time + q.delta_time * (q.property('zt:enraged') ? 1.5 : 1.0)",
        "bones": {
            "root": {"position": [0, "0.35 * math.abs(math.cos(%s))" % ph, 0], "rotation": [0, 0, "math.sin(%s) * 2.4" % ph]},
            "waist": {"rotation": [3, 0, 0]},
            "torso": {"rotation": [0, "math.cos(%s) * 7" % ph, "-math.sin(%s) * 1.6" % ph]},
            "head": {"rotation": ["math.cos(%s * 2) * 1.4" % ph, "-math.cos(%s) * 6" % ph, 0]},
            "rightArm": {"rotation": ["math.cos(%s) * 24" % ph, 0, 0]},
            "leftArm": {"rotation": ["-math.cos(%s) * 24" % ph, 0, 0]},
            "rightForearm": {"rotation": ["-8 + math.cos(%s) * 8" % ph, 0, 0]},
            "leftForearm": {"rotation": ["-8 - math.cos(%s) * 8" % ph, 0, 0]},
            "rightLeg": {"rotation": ["-math.cos(%s) * 22 - math.max(0, -math.sin(%s)) * 25" % (ph, ph), 0, 0]},
            "leftLeg": {"rotation": ["math.cos(%s) * 22 - math.max(0, math.sin(%s)) * 25" % (ph, ph), 0, 0]},
            "rightShin": {"rotation": ["math.max(0, -math.sin(%s)) * 33" % ph, 0, 0]},
            "leftShin": {"rotation": ["math.max(0, math.sin(%s)) * 33" % ph, 0, 0]},
            "vineR": {"rotation": ["math.sin(%s * 2) * 6" % ph, 0, 0]},
            "vineL": {"rotation": ["-math.sin(%s * 2) * 6" % ph, 0, 0]},
        },
    }
    # 1 uppercut (50 ticks, lands on 22): the blow every iron golem deals, up from the ground
    A["uppercut"] = attack([
        (0.0, REST),
        (0.8, merge(crouch(22), P(torso=[14, 30, 0], waist=[6, 8, 0], head=[-14, -30, 0]), one("right", 40, 0, 14, -34),
                    one("left", -34, 10, 6, -40))),
        (1.1, merge(P(torso=[-12, -30, 0], waist=[-4, -8, 0], head=[-14, 24, 0], root_pos=[0, 0.6, 0], rightLeg=[8, 0, 0], leftLeg=[-8, 0, 0]),
                    one("right", -146, 0, 4, -16), one("left", 26, 0, 14, -20)), "linear"),
        (1.5, merge(P(torso=[-10, -26, 0], waist=[-4, -6, 0], head=[-12, 20, 0], root_pos=[0, 0.4, 0]), one("right", -140, 0, 6, -20),
                    one("left", 22, 0, 12, -20))),
        (2.5, REST),
    ])
    # 2 hammer (84 ticks, lands on 42): both fists over its head, then into the ground
    up = merge(P(torso=[-16, 0, 0], waist=[-6, 0, 0], head=[-10, 0, 0], root_pos=[0, 0.3, 0]), arms(-164, 0, 15, -14))
    down = merge(crouch(30), P(waist=[22, 0, 0], torso=[20, 0, 0], head=[-26, 0, 0]), arms(-60, -12, 0, -6))
    A["hammer"] = attack([
        (0.0, REST),
        (1.3, up),
        (1.85, merge(up, P(torso=[-19, 0, 0]), arms(-170, 0, 16, -18))),
        (2.1, down, "linear"),
        (2.4, merge(down, arms(-56, -12, 0, -8))),
        (3.0, merge(down, P(waist=[18, 0, 0]))),
        (4.2, REST),
    ])
    # 3 stomp (94 ticks: the right foot on 30, the left on 62)

    def stomp(side):
        other = "left" if side == "right" else "right"
        lean = 5 if side == "right" else -5
        lift = merge(P(torso=[-6, 0, -lean], waist=[-4, 0, 0], head=[14, 0, 0], root_pos=[0, 0.4, 0], root=[0, 0, lean]), arms(-30, 0, 46, -30),
                     {side + "Leg": [-78, 0, 0], side + "Shin": [70, 0, 0]})
        hit = merge(crouch(24), P(torso=[8, 0, 0], waist=[6, 0, 0], head=[10, 0, 0]), arms(-22, 0, 26, -18), {side + "Leg": [-30, 0, 0], side + "Shin": [30, 0, 0]})
        return lift, hit
    (lr, hr), (ll, hl) = stomp("right"), stomp("left")
    A["stomp"] = attack([(0.0, REST), (1.2, lr), (1.5, hr, "linear"), (1.9, hr), (2.8, ll), (3.1, hl, "linear"),
                         (3.5, hl), (4.7, REST)])
    # 4 rocket fist (fired on 28; it holds its arm out until the fist is back)
    aim = merge(crouch(10), P(torso=[2, 20, 0], head=[0, -20, 0], waist=[0, 4, 0]), one("right", -92, -18, 0, 0), one("left", -62, -30, 0, -52))
    kick = merge(crouch(14), P(torso=[-10, 26, 0], head=[8, -26, 0], waist=[-4, 6, 0]), one("right", -108, -18, 0, -8), one("left", -48, -24, 6, -48))
    A["rocket"] = attack([(0.0, REST), (0.9, aim), (1.25, merge(aim, one("right", -88, -18, 0, -10))), (1.45, kick, "linear"), (2.1, aim), (4.0, aim), (12.0, aim)])
    # 12 both fists (on 28 and 44)
    both = merge(crouch(12), P(torso=[2, 0, 0]), arms(-92, 0, 4, 0))
    A["rocket_both"] = attack([
        (0.0, REST), (1.0, both),
        (1.45, merge(both, P(torso=[-7, 14, 0], head=[4, -14, 0]), one("right", -108, 0, 4, -8), one("left", -90, 0, 4, 0)), "linear"),
        (1.95, merge(both, P(torso=[2, -4, 0]))),
        (2.25, merge(both, P(torso=[-7, -14, 0], head=[4, 14, 0]), one("left", -108, 0, 4, -8), one("right", -90, 0, 4, 0)), "linear"),
        (3.0, both), (12.0, both)])
    # 5 magnet (122 ticks, the clap on 82): its arms spread, everything is dragged in, and its hands meet
    wide = merge(crouch(12), P(torso=[-8, 0, 0], head=[-2, 0, 0]), arms(-34, 0, 72, -10))
    clap = merge(crouch(16), P(torso=[12, 0, 0], waist=[6, 0, 0], head=[-6, 0, 0]), arms(-88, -24, 0, 0))
    A["magnet"] = attack([
        (0.0, REST), (0.8, wide), (1.6, merge(wide, arms(-36, 0, 78, -12))), (2.4, merge(wide, arms(-32, 0, 72, -12))), (3.2, merge(wide, arms(-36, 0, 78, -12))),
        (3.9, merge(wide, P(torso=[-13, 0, 0]), arms(-30, 0, 86, -16))), (4.1, clap, "linear"), (4.5, merge(clap, arms(-86, -20, 0, 0))), (6.1, REST),
    ])
    # 6 iron hail (108 ticks: fists into the ground on 20, thrown on 52)
    dig = merge(crouch(36), P(waist=[26, 0, 0], torso=[24, 0, 0], head=[-26, 0, 0]), arms(-64, 0, 8, -8))
    thrown = merge(P(torso=[-20, 0, 0], waist=[-8, 0, 0], head=[-22, 0, 0], root_pos=[0, 0.6, 0]), arms(-172, 0, -8, 0))
    A["hail"] = attack([
        (0.0, REST), (0.7, merge(P(torso=[-10, 0, 0], root_pos=[0, 0.2, 0]), arms(-110, 0, 10, -20))), (1.0, dig, "linear"),
        (1.5, merge(dig, arms(-60, 0, 10, -14))), (1.9, merge(dig, P(waist=[22, 0, 0]), arms(-62, 0, 6, -20))),
        (2.6, thrown, "linear"), (3.3, merge(thrown, arms(-166, 0, -14, 0))), (4.2, merge(P(head=[-20, 0, 0]), arms(-60, 0, 20, -10))), (5.4, REST),
    ])
    # 7 repair (170 ticks): down on one knee, its fists on the ground, the doors of its chest open
    knee = merge(P(root_pos=[0, -5.9, 0], waist=[10, 0, 0], torso=[8, 0, 0], head=[14, 0, 0], leftLeg=[-86, 0, 0], leftShin=[86, 0, 0],
                   rightLeg=[0, 0, 0], rightShin=[90, 0, 0]), arms(-26, 0, 20, -46))
    A["repair"] = attack([
        (0.0, REST), (0.9, knee), (1.3, merge(knee, doors(118)), "linear"), (1.6, merge(knee, doors(108))),
        (3.0, merge(knee, doors(112), P(torso=[5, 0, 0]))), (4.5, merge(knee, doors(108), P(torso=[8, 0, 0]))),
        (6.0, merge(knee, doors(112), P(torso=[5, 0, 0]))), (7.1, merge(knee, doors(110))), (7.4, merge(knee, doors(0)), "linear"), (8.5, REST),
    ], speed=1.0)
    # 8 stunned (240 ticks): thrown back, its doors swing loose, it sways, smoke pouring out of it
    loose = merge(crouch(18), P(waist=[8, 0, 0], torso=[14, 0, 0], head=[26, 0, 8]), arms(4, 0, 10, -10), doors(120))

    def sway(k):
        return merge(loose, P(root=[0, 0, 3 * k], torso=[14, 0, 4 * k], head=[24, 0, -12 * k]), arms(4 + 3 * k, 0, 10, -10), doors(120 - 14 * k))
    A["stun"] = attack([
        (0.0, REST),
        (0.3, merge(P(torso=[-26, 0, 0], waist=[-10, 0, 0], head=[-24, 0, 0], root_pos=[0, -0.3, 0], rightLeg=[16, 0, 0], leftLeg=[-14, 0, 0]),
                    arms(38, 0, 34, -30), doors(130)), "linear"),
        (1.1, loose), (2.4, sway(1)), (4.0, sway(-1)), (5.6, sway(1)), (7.2, sway(-1)), (8.8, sway(1)), (10.2, loose),
        (10.9, merge(P(torso=[-6, 0, 0], head=[-8, 16, 0]), arms(-20, 0, 16, -40), doors(100))), (11.2, merge(P(head=[-4, -16, 0]), arms(-30, 0, 4, -60), doors(0)), "linear"),
        (12.0, REST),
    ], speed=1.0)
    # 9 cyclone (112 ticks): its body spins on its hips, both arms out
    out = arms(-6, 0, 82, -2)
    turn = lambda deg: merge(crouch(12), P(torso=[0, deg, 0], head=[0, 0, 0]), out)                 # noqa: E731
    A["cyclone"] = attack([
        (0.0, REST), (0.7, turn(50)), (1.0, turn(60)), (1.4, turn(-120), "linear"), (2.0, turn(-540), "linear"), (2.6, turn(-980), "linear"), (3.2, turn(-1420), "linear"),
        (3.8, turn(-1860), "linear"), (4.4, turn(-2220), "linear"), (4.8, merge(P(torso=[0, -2380, 0]), arms(-6, 0, 60, -14))),
        (5.2, merge(P(torso=[0, -2520, 0]), arms(-6, 0, 24, -14))), (5.6, P(torso=[0, -2520, 0])),
    ])
    # 10 the call (100 ticks: it beats its chest on 16, 28 and 40, then roars on 64)

    def beat(side):
        other = "left" if side == "right" else "right"
        return merge(P(torso=[-4, -8 if side == "right" else 8, 0], head=[-10, 0, 0]), one(side, -56, -40, 0, -88), one(other, -30, 0, 34, -96))
    call = merge(P(torso=[-18, 0, 0], waist=[-6, 0, 0], head=[-26, 0, 0], root_pos=[0, 0.4, 0]), arms(-40, 0, 96, -40))
    A["call"] = attack([
        (0.0, REST), (0.45, merge(P(torso=[-6, 0, 0]), arms(-30, 0, 34, -96))), (0.8, beat("right"), "linear"), (1.4, beat("left"), "linear"), (2.0, beat("right"), "linear"),
        (2.5, merge(P(torso=[10, 0, 0], head=[8, 0, 0]), arms(-30, -10, 10, -90))), (3.2, call, "linear"), (3.8, merge(call, arms(-42, 0, 100, -36))), (5.0, REST),
    ])
    # 11 awake (100 ticks): it unbends, looks about, and strikes one fist into the other
    slump = merge(crouch(24), P(waist=[16, 0, 0], torso=[18, 0, 0], head=[30, 0, 0]), arms(-4, 0, 6, -6))
    A["awaken"] = attack([
        (0.0, slump), (1.2, P(torso=[-6, 0, 0], head=[-10, 0, 0])), (1.8, P(head=[-4, 28, 0])), (2.6, P(head=[-4, -28, 0])),
        (3.2, merge(P(torso=[-6, 0, 0], head=[-6, 0, 0]), one("right", -58, 10, 30, -60), one("left", -60, -14, 0, -44))),
        (3.5, merge(P(torso=[4, 0, 0], head=[4, 0, 0]), one("right", -62, -34, 0, -40), one("left", -60, -22, 0, -44)), "linear"), (4.0, merge(P(), one("right", -60, -32, 0, -42), one("left", -60, -20, 0, -44))),
        (5.0, REST),
    ])
    # 13 rising: slumped in on itself while it grows, straightening a little with every breath
    birth = {k: [BASE.get(k, [0, 0, 0])[i] + slump.get(k, [0, 0, 0])[i] for i in range(3)] for k in dict.fromkeys([*BASE, *slump]) if k != "root_pos"}
    b = {k: {"rotation": v} for k, v in birth.items() if any(v)}
    b["torso"]["rotation"] = ["21 + math.sin(q.anim_time * 90) * 3", 0, 0]
    b["head"]["rotation"] = ["26 + math.sin(q.anim_time * 45) * 5", "math.sin(q.anim_time * 45) * 8", 0]
    b["root"] = {"position": slump["root_pos"]}
    A["birth"] = {"loop": True, "animation_length": 8.0, "bones": b}
    # 14 leap (50 ticks: up on 12, down on 38; it doesn't hurry)
    A["leap"] = attack([
        (0.0, REST), (0.6, merge(crouch(52), P(waist=[20, 0, 0], torso=[12, 0, 0], head=[-22, 0, 0]), arms(34, 0, 14, -10))),
        (0.75, merge(P(torso=[-12, 0, 0], head=[-8, 0, 0], root_pos=[0, 0.5, 0], rightLeg=[10, 0, 0], leftLeg=[6, 0, 0]), arms(-150, 0, 12, -10)), "linear"),
        (1.3, merge(P(torso=[-6, 0, 0], rightLeg=[-46, 0, 0], leftLeg=[-46, 0, 0], rightShin=[60, 0, 0], leftShin=[60, 0, 0]), arms(-160, 0, 16, -20))),
        (1.9, merge(crouch(48), P(waist=[20, 0, 0], torso=[16, 0, 0], head=[-20, 0, 0]), arms(-58, 0, 12, -6)), "linear"),
        (2.5, REST),
    ], speed=1.0)
    # its end (300 ticks): it stops, sinks to its knees, its chest falls open, and it goes over like a tower
    kneel = merge(P(root_pos=[0, -5.9, 0], waist=[6, 0, 0], torso=[10, 0, 0], head=[30, 0, 0], rightShin=[90, 0, 0], leftShin=[90, 0, 0]), arms(-6, 0, 16, -52))
    fallen = merge(P(root=[87, 0, 0], root_pos=[0, 7.0, 0], head=[-12, 24, 0], waist=[-2, 0, 0], torso=[-3, 0, 0], rightLeg=[2, 0, 3], leftLeg=[-3, 0, -5], rightShin=[4, 0, 0],
                     leftShin=[2, 0, 0]), arms(2, 0, 12, -6))
    death = attack([
        (0.0, REST), (0.6, merge(P(torso=[-10, 0, 0], head=[-16, 0, 0]), arms(-20, 0, 30, -40))), (1.4, P(head=[20, 0, 10], torso=[6, 0, 4])), (1.9, P(head=[24, 0, -10], torso=[8, 0, -4])),
        (2.5, kneel, "linear"), (2.7, merge(kneel, P(root_pos=[0, -5.5, 0]))), (3.0, merge(kneel, doors(125)), "linear"), (4.6, merge(kneel, doors(110), P(head=[36, 0, 0], torso=[16, 0, 0]))),
        (5.4, merge(kneel, doors(60), P(root=[14, 0, 0], root_pos=[0, -5.2, 0]), arms(4, 0, 14, -30))), (6.4, fallen, "linear"), (6.8, merge(fallen, P(root=[84, 0, 0], root_pos=[0, 7.8, 0]))), (7.2, fallen),
        (12.5, fallen), (15.0, merge(fallen, P(root_pos=[0, -6.0, 0]))),
    ], speed=1.0)
    death.pop("anim_time_update")
    A["death"] = death
    return {"format_version": "1.8.0", "animations": {"animation.zt.ultima_golem." + k: v for k, v in A.items()}}


ATTACKS = {1: "uppercut", 2: "hammer", 3: "stomp", 4: "rocket", 5: "magnet", 6: "hail", 7: "repair", 8: "stun", 9: "cyclone", 10: "call",
           11: "awaken", 12: "rocket_both", 14: "leap"}


def controller():
    anim = "q.property('zt:anim')"
    states = {
        "default": {
            "animations": ["pose", "idle"],
            "transitions": [{"birth": "%s == 13" % anim}, {"walk": "%s == 0 && q.property('zt:moving')" % anim}]
            + [{name: "%s == %d" % (anim, i)} for i, name in ATTACKS.items()],
            "blend_transition": 0.35,
        },
        "walk": {"animations": ["pose", "walk"], "transitions": [{"default": "%s != 0 || !q.property('zt:moving')" % anim}], "blend_transition": 0.35},
        "birth": {"animations": ["birth"], "transitions": [{"default": "%s != 13" % anim}], "blend_transition": 0.6},
    }
    for i, name in ATTACKS.items():
        # (the cyclone ends seven turns round from where it began: it must not wind back)
        states[name] = {"animations": [name], "transitions": [{"default": "%s != %d" % (anim, i)}], "blend_transition": 0.0 if name == "cyclone" else 0.25}
    return {"format_version": "1.10.0", "animation_controllers": {
        "controller.animation.zt.ultima_golem.main": {"initial_state": "default", "states": states}}}


def small():
    """The fist in flight, the falling iron, and the minions' walk, blows and casting."""
    swing = "math.sin(math.clamp((v.attack_time ?? 0) * 1.6, 0, 1) * 180)"
    walk = "math.cos(q.modified_distance_moved * 30)"
    speed = "math.min(1, q.modified_move_speed * 1.6)"
    return {"format_version": "1.8.0", "animations": {
        "animation.zt.iron_fist.fly": {"loop": True, "bones": {
            # (it noses up and down as it flies: ultima_golem.js says how far. Held before its prey, it shivers, and its fire dies down)
            "all": {"rotation": ["q.property('zt:pitch')", 0, 0]},
            "fist": {"rotation": [0, "math.sin(q.life_time * 700) * (q.property('zt:held') ? 9 : 4)", 0]},
            "fire": {"scale": "(q.property('zt:held') ? 0.45 : q.property('zt:home') ? 0.7 : 1.1) + math.sin(q.life_time * 1800) * 0.18"}}},
        "animation.zt.iron_lump.tumble": {"loop": True, "bones": {"all": {"rotation": ["q.life_time * 260", "q.life_time * 140", 0]}}},
        "animation.zt.iron_golem_minion.look": {"loop": True, "bones": {"head": {"rotation": ["q.target_x_rotation", "q.target_y_rotation", 0]}}},
        "animation.zt.iron_golem_minion.walk": {"loop": True, "bones": {
            "root": {"rotation": [0, 0, "%s * 3 * %s" % (walk, speed)]},
            "rightLeg": {"rotation": ["%s * 38 * %s" % (walk, speed), 0, 0]}, "leftLeg": {"rotation": ["-%s * 38 * %s" % (walk, speed), 0, 0]},
            "rightArm": {"rotation": ["-%s * 26 * %s" % (walk, speed), 0, "1.5 + math.sin(q.life_time * 70) * 0.8"]},
            "leftArm": {"rotation": ["%s * 26 * %s" % (walk, speed), 0, "-1.5 - math.sin(q.life_time * 70) * 0.8"]}}},
        # (both arms thrown up in front, as iron golems strike)
        "animation.zt.iron_golem_minion.strike": {"loop": True, "bones": {
            "body": {"rotation": ["(%s) * -6" % swing, 0, 0]},
            "rightArm": {"rotation": ["(%s) * -118" % swing, 0, 0]}, "leftArm": {"rotation": ["(%s) * -118" % swing, 0, 0]}}},
        "animation.zt.iron_golem_minion.cast": {"loop": True, "bones": {
            "rightArm": {"rotation": ["-150 + math.sin(q.life_time * 400) * 6", 0, 12]}, "leftArm": {"rotation": ["-150 - math.sin(q.life_time * 400) * 6", 0, -12]},
            "head": {"rotation": [-18, 0, 0]}}},
    }}


def write(rel, data):
    p = os.path.join(RP, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        json.dump(data, f, indent="\t")
        f.write("\n")


def main():
    write("animations/ultima_golem.animation.json", animations())
    write("animation_controllers/ultima_golem.animation_controllers.json", controller())
    write("animations/iron_golem_minion.animation.json", small())
    print("golem animations written")


if __name__ == "__main__":
    main()
