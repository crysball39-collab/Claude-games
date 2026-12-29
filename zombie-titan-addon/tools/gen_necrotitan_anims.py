"""Builds the Necromancer Titan's animations and animation controller, and those of the hand he calls up, his
obelisks, his orbs, his beam and his acolytes.

The attacks are timelines of poses (gen_animations.py), deltas from the way he hangs in the air: his staff
upright in his right fist, its foot just off the ground. What his arms do is written down here; how the staff
must turn in his hand to stand the way a pose asks for (hold), and how his left arm reaches it when he takes it
in both hands (grasp), is worked out from the model, so it's right in every pose. clearance.py, which
validate.py runs, measures that it never goes through him.

Rotation conventions: negative X raises a hanging limb forward and leans something upright backward, positive Y
turns right, positive Z swings a hanging right arm out from its side. Rendered 16x, one unit is one block.

Timings (ticks) match necromancer_titan.js: staff sweep 26, orbs 28, beam 36 to 136, the dead 24 and 62, hands
30, 46, 62, slam 36, nova 116, the drain 26 to 110, obelisks 48, and gone from 10 to 16 as he goes elsewhere.

    python3 tools/gen_necrotitan_anims.py      (after gen_necrotitan_art.py: it reads the model)
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from clearance import geometry, matrices  # noqa: E402
from gen_animations import P, build_timeline, merge  # noqa: E402
from preview import bone_rot_matrix, to_preview, tr  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
A = "animation.zt.necromancer_titan."

BONES = ["root", "robe", "hem", "skirt", "body", "stoleR", "stoleL", "charmR", "charmL", "mantle", "cape", "train", "head", "jaw", "rightArm",
         "rightForearm", "rightHand", "staff", "leftArm", "leftForearm", "leftHand", "leftFingers", "leftNails", "leftThumb"]
BASE = {
    "robe": [0, 0, 0], "body": [2, 0, 0], "head": [6, 0, 0], "jaw": [4, 0, 0], "cape": [4, 0, 0], "train": [3, 0, 0],
    "rightArm": [-16, 0, 12], "rightForearm": [-54, 0, 0], "rightHand": [0, 0, 0], "staff": [90, 0, 0], "leftArm": [-8, 0, -9],
    "leftForearm": [-34, 0, 0], "leftHand": [0, 0, 0], "leftFingers": [0, 0, 0], "leftNails": [0, 0, 0], "leftThumb": [0, 0, 0],
}
GEO = geometry(("models", "entity", "necromancer_titan.geo.json"), "geometry.zt.necromancer_titan")
PIVOT = {b["name"]: b["pivot"] for b in GEO["bones"]}
# where the staff lies in either hand, in the model's own space (gen_necrotitan_art.py), and how far a wrist bends
STAFF_X, STAFF_Z, GRIP = -11.3, 0.0, 15.0
PALM = {"right": (STAFF_X, GRIP, STAFF_Z), "left": (-STAFF_X, GRIP, STAFF_Z)}
BEND = 36
SHORT = []         # (places a hand of his was sent to and couldn't reach: main() stops at any)


def posed(pose):
    """The model's bones, with this pose's deltas on top of BASE: name -> matrix."""
    p = {}
    for b in BONES:
        base, d = BASE.get(b, [0, 0, 0]), pose.get(b, [0, 0, 0])
        p[b.lower()] = {"rot": [base[i] + d[i] for i in range(3)], "pos": pose.get("root_pos", [0, 0, 0]) if b == "root" else [0, 0, 0], "scale": [1, 1, 1]}
    return matrices(GEO, p)[1]


def wrist(way, near=0):
    """How a hand turns so that something lying this way (seen from its forearm) lies across its palm, thumb toward the
    way it points: ([bend, roll, 0], and how far that something still has to tilt in it, the wrist being bent all it can)."""
    x, y, z = way
    roll = near if math.hypot(x, z) < 0.12 else -math.degrees(math.atan2(-x, -z))
    roll += 360 * round((near - roll) / 360)
    tilt = math.degrees(math.asin(max(-1, min(1, y))))
    bend = max(-BEND, min(BEND, tilt))
    return [-bend, roll, 0], tilt - bend


def hold(pose, forward=0, side=0, yaw=0, near=0):
    """The pose, with the staff in his fist leaning so far forward (90: level, its orb ahead of him) and to his right,
    the whole of it turned by yaw. Whatever his arm does, it's the staff that's told where to be, and his hand follows it."""
    way = posed(pose)["rightforearm"][:3, :3].T @ staff_way((forward, side, yaw))
    hand, more = wrist(way, near)
    return {**pose, "rightHand": hand, "staff": [-more, 0, 0]}


def point(mats, bone, at):
    v = mats[bone.lower()] @ np.array([*to_preview(at), 1.0])
    return np.array([-v[0], v[1], v[2]])


def staff_way(lean):
    """The way the staff points, held like this (forward, side, yaw), in the previewer's axes."""
    return bone_rot_matrix([lean[0], lean[2], -lean[1]])[:3, :3] @ np.array([0.0, 1.0, 0.0])


def reach(pose, side, goal, way, start, near=0):
    """An arm turned so that its palm is at a place in the model, round a staff that lies `way`: as near as can be to the
    way the arm's asked to be held (start: the upper arm's three angles, then the elbow's) without bending his wrist
    too far. The pose with that arm in it, and by how much it falls short."""
    arm, fore, hand = side + "Arm", side + "Forearm", side + "Hand"
    keep, goal = np.array(start, float), np.array(goal, float)
    body = posed(pose)["body"]
    (to_a, back_a), (to_f, back_f), (to_h, back_h) = ((tr(to_preview(PIVOT[b])), tr(-to_preview(PIVOT[b]))) for b in (arm, fore, hand))
    held = np.array([*to_preview(PALM[side]), 1.0])

    def miss(v):
        m = body @ to_a @ bone_rot_matrix(v[:3]) @ back_a @ to_f @ bone_rot_matrix([v[3], 0, 0]) @ back_f
        turn, more = wrist(m[:3, :3].T @ way, near)
        at = m @ to_h @ bone_rot_matrix(turn) @ back_h @ held
        return np.concatenate([np.array([-at[0], at[1], at[2]]) - goal, (v - keep) * 0.012, [more * 0.06]])
    v, damp = keep.copy(), 1.0
    r = miss(v)
    for _ in range(160):
        J = np.stack([(miss(v + d) - r) / 0.5 for d in np.eye(4) * 0.5], 1)
        new = v + np.clip(np.linalg.solve(J.T @ J + damp * np.eye(4) * 0.02, -J.T @ r), -20, 20)
        new[3] = min(-3, max(-130, new[3]))
        rn = miss(new)
        if rn @ rn < r @ r - 1e-9:
            v, r, damp = new, rn, damp * 0.6
        else:
            damp *= 3
            if damp > 1e7:
                break
    short = float(np.linalg.norm(r[:3]))
    if short > 0.8:
        SHORT.append("his %s hand is %.1f blocks short of %s" % (side, short, [round(float(k), 1) for k in goal]))
    return {**pose, arm: [v[i] - BASE[arm][i] for i in range(3)], fore: [v[3] - BASE[fore][0], 0, 0]}


def left_too(pose, lean, along, start, near=0):
    """And his left hand on the staff, `along` units above his right."""
    way = staff_way(lean)
    pose = reach(pose, "left", point(posed(pose), "staff", (STAFF_X, GRIP + along, STAFF_Z)), way, start, near)
    turn, _ = wrist(posed(pose)["leftforearm"][:3, :3].T @ way, near)
    return {**pose, "leftHand": turn, "leftFingers": [0, 0, 74], "leftNails": [0, 0, 78], "leftThumb": [30, 0, 60]}


def right(x, y=0, z=9, fore=-52):
    """His right arm to an absolute rotation, as a delta."""
    b = BASE["rightArm"]
    return {"rightArm": [x - b[0], y - b[1], z - b[2]], "rightForearm": [fore - BASE["rightForearm"][0], 0, 0]}


def left(x, y=0, z=8, fore=-30, close=0, hand=(0, 0, 0)):
    """His left arm to an absolute rotation (z: out from his side), how far his fingers close (from -1, flung open, to 1,
    clenched), and how his hand's turned at the wrist (its roll second: 90 turns his palm down, once his arm's raised)."""
    b = BASE["leftArm"]
    return {"leftArm": [x - b[0], y - b[1], -z - b[2]], "leftForearm": [fore - BASE["leftForearm"][0], 0, 0], "leftHand": list(hand),
            "leftFingers": [0, 0, close * (80 if close > 0 else 26)], "leftNails": [0, 0, close * (86 if close > 0 else 30)],
            "leftThumb": [close * 30, 0, close * (50 if close > 0 else 20)]}


# (at rest it stands upright)
BASE["rightHand"] = hold(P())["rightHand"]


def fix(pose):
    """hold() gives his wrist's angles outright: as deltas from the way he holds it at rest."""
    return {**pose, "rightHand": [pose["rightHand"][i] - BASE["rightHand"][i] for i in range(3)]}


def stand(pose, near, near_left=0):
    """A pose as it's written down (staff(), fist(), both()), with all of its angles worked out."""
    pose = dict(pose)
    lean, at, too = pose.pop("_lean", (0, 0, 0)), pose.pop("_at", None), pose.pop("_left", None)
    if at:
        pose = reach(pose, "right", at[0], staff_way(lean), at[1], near)
    pose = hold(pose, *lean, near=near)
    # (posed() adds BASE on: his wrist's angles have to go in as deltas by then)
    return {**left_too(fix(pose), lean, *too, near_left), "rightHand": pose["rightHand"]} if too else pose


def attack(frames, speed=2.0, extra=None):
    """Frames whose staffs are held (or stand as they do at rest), each turning on from where the last left off."""
    out, near, left_near = [], BASE["rightHand"][1], 0
    for f in frames:
        pose = stand(f[1], near, left_near)
        near, left_near = pose["rightHand"][1], pose.get("leftHand", [0, 0, 0])[1]
        out.append((f[0], fix(pose), *f[2:]))
    a = build_timeline(out, enrage_speed=speed, bone_list=BONES, base_pose=BASE)
    for bone, ch in (extra or {}).items():
        a["bones"].setdefault(bone, {}).update(ch)
    return a


def palm(back, roll):
    """His free hand: rolled on his wrist (90: his palm down, once his arm's raised), then bent back so far."""
    m = bone_rot_matrix([-back, 0, 0])[:3, :3] @ bone_rot_matrix([0, roll, 0])[:3, :3]
    if abs(m[2, 0]) > 0.9999:
        m = bone_rot_matrix([-back, 0, 0])[:3, :3] @ bone_rot_matrix([0, roll - 1, 0])[:3, :3]
    b = math.asin(max(-1, min(1, -m[2, 0])))
    return (-math.degrees(math.atan2(m[2, 1], m[2, 2])), -math.degrees(b), math.degrees(math.atan2(m[1, 0], m[0, 0])))


# his free hand: palm out, palm down, palm up
OUT, DOWN, UP = palm(62, 90), palm(8, 90), palm(10, -80)


def about(at, yaw):
    """A place beside him, once he's turned right by so much."""
    s, c = math.sin(math.radians(yaw)), math.cos(math.radians(yaw))
    return (at[0] * c + at[2] * s, at[1], -at[0] * s + at[2] * c)


def staff(forward=0, side=0, yaw=0):
    return {"_lean": (forward, side, yaw)}


def fist(at, start=(-30, 0, 12, -40)):
    """His right hand (with the staff) at this place in the model, his arm as near as can be to `start`."""
    return {"_at": (at, start)}


def both(at, along=6.5, start_r=(-60, -26, 0, -50), start_l=(-66, 30, 0, -40)):
    """The staff in both hands, the right one at this place in the model (so: how high it's held)."""
    return {"_at": (at, start_r), "_left": (along, start_l)}


def keys(*frames):
    """{time: value} keyframes, eased."""
    return {"%.2f" % t: {"post": v, "lerp_mode": "catmullrom"} for t, v in frames}


def size(*frames):
    return {"scale": keys(*[(t, [v, v, v]) for t, v in frames])}


def animations():
    out = {}
    sway = "math.sin(q.life_time * 50)"
    go = "math.clamp(q.property('zt:moving') ? 1 : 0, 0, 1)"
    out["pose"] = {"loop": True, "bones": {b: {"rotation": [round(x, 3) for x in v]} for b, v in BASE.items() if any(v)}}
    # always, whatever else he does: he hangs in the air, and never quite still; his cloth stirs, the ring turns, the fire in him beats
    out["drift"] = {"loop": True, "bones": {
        "root": {"position": [0, "2.2 + %s * 0.9" % sway, 0]},
        "robe": {"rotation": ["math.sin(q.life_time * 34) * 0.9", 0, "math.sin(q.life_time * 27) * 1.0"]},
        "skirt": {"rotation": ["math.sin(q.life_time * 50 - 40) * 1.4", 0, "math.sin(q.life_time * 31) * 1.0"]},
        "hem": {"rotation": ["math.sin(q.life_time * 50 - 70) * 2.6", 0, "math.sin(q.life_time * 31 - 40) * 2.2"]},
        "stoleR": {"rotation": ["math.sin(q.life_time * 55) * 2", 0, "math.sin(q.life_time * 40) * 1.2"]},
        "stoleL": {"rotation": ["math.sin(q.life_time * 55 + 60) * 2", 0, "math.sin(q.life_time * 40 + 80) * 1.2"]},
        "charmR": {"rotation": ["math.sin(q.life_time * 80) * 5", 0, "math.sin(q.life_time * 63) * 5"]},
        "charmL": {"rotation": ["math.sin(q.life_time * 74 + 50) * 5", 0, "math.sin(q.life_time * 66 + 90) * 5"]},
        "mantle": {"position": [0, "%s * 0.16" % sway, 0]},
        "cape": {"rotation": ["math.sin(q.life_time * 45) * 2.5", 0, "math.sin(q.life_time * 33) * 1.2"]},
        "train": {"rotation": ["math.sin(q.life_time * 45 - 60) * 5", 0, "math.sin(q.life_time * 33 - 50) * 2"]},
        "ring": {"rotation": [0, 0, "q.life_time * 9"]},
        "ward": {"rotation": [0, "q.life_time * 14", 0], "scale": [1, "math.min(1, 1.0 + math.sin(q.life_time * 90) * 0.02)", 1]},
        "heart": {"scale": "1.0 + math.pow(math.max(0, math.sin(q.life_time * 190)), 4) * 0.14"},
        "orb": {"position": [0, "math.sin(q.life_time * 80) * 0.5", 0], "rotation": ["math.sin(q.life_time * 30) * 14", "q.life_time * 40", 0]},
        "halo": {"rotation": ["q.life_time * 24", "-q.life_time * 80", "q.life_time * 15"], "scale": "1.0 + math.sin(q.life_time * 120) * 0.08"},
        "motes": {"rotation": ["math.sin(q.life_time * 50) * 12", "q.life_time * 110", 0]},
    }}
    out["idle"] = {"loop": True, "bones": {
        "head": {"rotation": ["math.sin(q.life_time * 21) * 3", "math.sin(q.life_time * 13) * 14", 0]},
        "jaw": {"rotation": ["math.max(0, math.sin(q.life_time * 25)) * 5", 0, 0]},
        "leftArm": {"rotation": ["math.sin(q.life_time * 50 + 40) * 3", 0, "math.sin(q.life_time * 36) * 2"]},
        "leftFingers": {"rotation": ["math.sin(q.life_time * 45) * 8 - 6", 0, 0]},
        "leftNails": {"rotation": ["math.sin(q.life_time * 45 - 30) * 10 - 8", 0, 0]}}}
    # on his way he leans into it, and his cloth streams behind him
    out["glide"] = {"loop": True, "bones": {
        "robe": {"rotation": [9, 0, 0]}, "skirt": {"rotation": [6, 0, 0]}, "hem": {"rotation": ["10 + math.sin(q.life_time * 160) * 3", 0, 0]},
        "head": {"rotation": [-9, 0, 0]}, "cape": {"rotation": ["12 + math.sin(q.life_time * 130) * 3", 0, 0]},
        "train": {"rotation": ["12 + math.sin(q.life_time * 130 - 60) * 6", 0, 0]}, "staff": {"rotation": [-9, 0, 0]},
        "leftArm": {"rotation": [12, 0, -6]}}}
    # 1 the staff, swept right round before him (62 ticks, across his foe on 26)
    low = (-20, 0, 14, -30)
    out["sweep"] = attack([
        (0.0, REST_P),
        (0.42, merge(P(robe=[-2, 10, 0], body=[2, 14, 0], head=[6, -20, 0]), staff(34, 14, 24), fist(about((-19, 24, -8), 24), low), left(-24, 0, 18, -44))),
        (0.85, merge(P(robe=[-3, 26, 0], body=[2, 30, 0], head=[6, -44, 0]), staff(82, 0, 64), fist(about((-15, 21, -6), 56), low), left(-40, 0, 26, -50))),
        (1.05, merge(P(robe=[-2, 30, 0], body=[2, 34, 0], head=[6, -48, 0]), staff(84, 0, 74), fist(about((-15.5, 21, -4), 64), low), left(-44, 0, 28, -50))),
        (1.3, merge(P(robe=[6, 2, 0], body=[6, 0, 0], head=[4, -2, 0]), staff(92, 0, 0), fist((-13, 20, -13), low), left(-10, 0, 34, -30)), "linear"),
        (1.55, merge(P(robe=[4, -26, 0], body=[4, -32, 0], head=[4, 40, 0]), staff(90, 0, -92), fist(about((-12, 21, -14), -58), low), left(26, 0, 30, -20)), "linear"),
        (1.9, merge(P(robe=[2, -28, 0], body=[2, -34, 0], head=[4, 42, 0]), staff(84, 0, -98), fist(about((-12, 21, -14), -62), low), left(20, 0, 26, -20))),
        (2.5, merge(P(robe=[0, -10, 0], body=[2, -12, 0], head=[5, 16, 0]), staff(44, 0, -36), fist(about((-14, 21, -13), -22), low), left(0, 0, 14, -26))),
        (3.1, REST_P),
    ])
    # 2 his orbs (72 ticks): the staff drawn back, and thrust at his foe on 28
    bent = (-20, 0, 26, -96)
    back = merge(P(robe=[-8, 14, 0], body=[-10, 14, 0], head=[8, -26, 0], cape=[10, 0, 0]), staff(-24, 14, 10), fist(about((-18, 28, -8), 20), bent), left(-76, -10, 10, -20, -0.6, DOWN))
    thrust = merge(P(robe=[8, -8, 0], body=[14, -12, 0], head=[-8, 16, 0], cape=[16, 0, 0], train=[14, 0, 0], jaw=[18, 0, 0]), staff(48, 0, 0), fist((-13, 25, -23), (-60, 0, 10, -20)),
                   left(22, 0, 40, -20, -0.4))
    out["volley"] = attack([(0.0, REST_P), (1.0, back), (1.25, merge(back, P(body=[-13, 16, 0]))), (1.4, thrust, "linear"), (1.9, merge(thrust, staff(44))), (3.6, REST_P)],
                           extra={"orb": size((0.0, 1), (1.2, 1.55), (1.42, 0.35), (3.0, 1))})
    # 3 the beam (160 ticks, from 36 to 136): the staff leveled at his prey, and his free hand held out after it
    level = merge(P(robe=[4, 0, 0], body=[8, -14, 0], head=[-6, 14, 0], cape=[12, 0, 0]), staff(68, 0, 0), fist((-15, 22, -17), (-46, 0, 14, -30)), left(-84, 6, 26, -10, -0.9, OUT))
    shake = merge(level, left(-88, 6, 30, -8, -0.3, OUT))
    out["beam"] = attack([
        (0.0, REST_P), (1.0, merge(P(robe=[-6, 0, 0], body=[-10, 12, 0], head=[8, -14, 0]), staff(-14, 8, 0), fist((-18, 27, -8), bent), left(-70, 0, 20, -50, 0.5, DOWN))),
        (1.7, level), (1.8, merge(level, P(robe=[0, 0, 0], body=[3, -14, 0])), "linear"), (2.4, shake), (3.4, level), (4.6, merge(shake, P(body=[10, -16, 0]))), (5.8, level), (6.8, shake), (8.0, REST_P)],
        speed=1.0, extra={"orb": size((0.0, 1), (1.7, 1.9), (1.9, 1.3), (4.3, 1.5), (6.8, 1.2), (7.2, 0.6), (8.0, 1))})
    # 4 the dead rise (104 ticks: the circles on 24, the dead on 62): both arms high, the staff over his head
    raised, aloft = (-100, 0, 40, -40), (-20, 43, -9)
    high = merge(P(root_pos=[0, 3, 0], robe=[-6, 0, 0], body=[-12, 0, 0], head=[-14, 0, 0], jaw=[24, 0, 0], cape=[18, 0, 0], train=[14, 0, 0]),
                 staff(4, 8, 0), fist(aloft, raised), left(-128, 0, 34, -30, -0.6, UP))
    out["summon"] = attack([
        (0.0, REST_P), (1.1, high), (1.9, merge(high, P(root_pos=[0, 3.8, 0], body=[-9, 0, 0]), staff(-4, 8, 0))), (2.7, merge(high, staff(5, 8, 0))),
        (3.1, merge(high, P(root_pos=[0, 4.6, 0], body=[-15, 0, 0], head=[-20, 0, 0], jaw=[30, 0, 0]), staff(-3, 8, 0), left(-136, 0, 38, -20, -1, UP))), (3.6, high), (5.2, REST_P)],
        extra={"orb": size((0.0, 1), (1.1, 1.6), (2.2, 1.3), (3.1, 2.0), (4.2, 1.2), (5.2, 1))})
    # 5 hands out of the ground (100 ticks: they close on 30, 46 and 62): his free hand reaches down, opens, and is clenched
    aside = {**staff(-4, 12, 0), **fist((-20, 22, -8), (-14, 0, 24, -56))}
    grope = merge(P(robe=[8, 10, 0], body=[10, 14, 0], head=[10, -20, 0]), aside, left(-66, 14, 10, -14, -0.9, DOWN))
    clench = merge(P(robe=[4, 6, 0], body=[2, 10, 0], head=[8, -14, 0], jaw=[16, 0, 0]), aside, left(-70, 8, 12, -66, 1, palm(0, 60)))
    out["hands"] = attack([
        (0.0, REST_P), (1.0, grope), (1.35, merge(grope, left(-58, 14, 10, -10, -1, DOWN))), (1.5, clench, "linear"), (2.0, grope), (2.3, clench, "linear"), (2.8, grope), (3.1, clench, "linear"),
        (3.7, clench), (5.0, REST_P)])
    # 6 the staff driven into the ground in both hands (84 ticks, on 36)
    over = ((-100, -30, 0, -50), (-110, 30, 0, -40))
    up = merge(P(root_pos=[0, 3.5, 0], robe=[-6, 0, 0], body=[-10, 0, 0], head=[-6, 0, 0], jaw=[16, 0, 0], cape=[10, 0, 0]), staff(4, 0, 0), both((0, 37, -13.5), 6.0, *over))
    down = merge(P(root_pos=[0, -3.4, 0], robe=[6, 0, 0], body=[10, 0, 0], head=[-8, 0, 0], jaw=[10, 0, 0], cape=[22, 0, 0], train=[18, 0, 0], hem=[-6, 0, 0]), staff(10, 0, 0), both((0, 21.5, -15), 6.0))
    out["slam"] = attack([
        (0.0, REST_P), (0.6, merge(P(root_pos=[0, 1, 0], body=[-2, 0, 0]), staff(4, 0, 0), both((-3, 25, -14.5), 6.0))), (1.2, up),
        (1.6, merge(up, P(root_pos=[0, 4.6, 0], body=[-13, 0, 0]), staff(2, 0, 0), both((0, 38.5, -13), 5.4, *over))), (1.8, down, "linear"),
        (2.1, merge(down, P(root_pos=[0, -2.8, 0]))), (2.9, down), (3.6, merge(P(body=[4, 0, 0], head=[-4, 0, 0]), staff(6, 0, 0), both((-4, 24, -14), 5.0))), (4.2, REST_P)],
        extra={"orb": size((0.0, 1), (1.6, 1.5), (1.82, 2.1), (2.3, 0.7), (4.2, 1))})
    # 7 the nova (160 ticks: it goes off on 116): the staff straight up in both hands; his orb comes off it (on 27: from then on it's
    # a thing of its own, zt:titan_orb), hangs before him, and all he has goes into it
    gather = merge(P(root_pos=[0, 4, 0], robe=[-4, 0, 0], body=[-8, 0, 0], head=[-24, 0, 0], jaw=[12, 0, 0], cape=[14, 0, 0], train=[10, 0, 0]), staff(2, 0, 0), both((0, 36.5, -13), 6.0, *over))

    def strain(k):
        return merge(gather, P(root_pos=[0, 4 + 0.3 * k, 0], body=[-8 - k, 0, 0.8 * k], head=[-24 - k, 2 * k, 0]))
    burst = merge(P(root_pos=[0, 7, 0], robe=[-12, 0, 0], body=[-20, 0, 0], head=[-34, 0, 0], jaw=[36, 0, 0], cape=[40, 0, 0], train=[30, 0, 0], hem=[12, 0, 0]),
                  staff(-6, 20, 0), fist((-23, 45, -4), (-100, 0, 50, -40)), left(-118, 0, 46, -10, -1, OUT))
    out["nova"] = attack([
        (0.0, REST_P), (0.7, merge(P(root_pos=[0, 1, 0], body=[-2, 0, 0], head=[-8, 0, 0]), staff(4, 0, 0), both((-3, 25, -14.5), 6.0))), (1.3, gather), (2.2, strain(1)), (3.0, strain(-1)),
        (3.7, strain(1.5)), (4.3, strain(-1.5)), (4.8, strain(2.5)), (5.3, strain(-2)), (5.7, strain(3)), (5.85, burst, "linear"), (6.4, merge(burst, P(root_pos=[0, 6, 0]))), (8.0, REST_P)],
        speed=1.0, extra={"orb": size((0.0, 1), (1.25, 1.7), (1.4, 0.0), (6.9, 0.0), (8.0, 1))})
    # 8 stunned (280 ticks): the light goes out of him; he comes down on the ground, hanging on his staff
    hang = merge(P(root_pos=[0, -5.4, 0], robe=[10, 0, 2], body=[14, 0, 3], head=[34, -8, 14], jaw=[20, 0, 0], hem=[-12, 0, 0], skirt=[-4, 0, 0], cape=[-12, 0, 0], train=[-10, 0, 0]),
                 staff(-4, 6, 0), fist((-17, 21, -12), (-20, 0, 10, -60)), left(10, 0, 2, -8, 0.25))

    def reel(k):
        return merge(hang, P(robe=[10, 0, 2 + 2 * k], body=[14 + 2 * k, 0, 3 + 2 * k], head=[34 - 4 * k, -8 + 8 * k, 14 + 6 * k]), staff(-4, 6 + 2 * k, 0), left(10 + 8 * k, 0, 2, -8, 0.25))
    out["stun"] = attack([
        (0.0, REST_P),
        (0.35, merge(P(root_pos=[0, 3, 0], robe=[-16, 0, 0], body=[-22, 0, 0], head=[-34, 0, 12], jaw=[40, 0, 0], cape=[30, 0, 0]), staff(-14, 24, 0), fist((-22, 29, -6), (-50, 0, 46, -40)),
                     left(-60, -20, 70, -20, -1)), "linear"),
        (0.8, merge(hang, P(root_pos=[0, -1, 0], robe=[2, 0, 0], body=[4, 0, -2], head=[10, 0, 8]), staff(-6, 10, 0), fist((-18, 24, -11), (-20, 0, 20, -60)))), (1.3, hang), (3.4, reel(1)),
        (5.6, reel(-1)), (7.8, reel(1)), (10.0, reel(-1)), (12.0, hang),
        (13.0, merge(P(root_pos=[0, 2.5, 0], robe=[-6, 0, 0], body=[-10, 0, 0], head=[-22, 0, 0], jaw=[34, 0, 0], cape=[20, 0, 0]), staff(-6, 10, 0), fist((-20, 26, -10), (-30, 0, 24, -60)), left(-40, 0, 50, -30, -0.8))),
        (14.0, REST_P)], speed=1.0,
        extra={"orb": size((0.0, 1), (0.25, 1.7), (0.4, 0.55), (12.2, 0.55), (13.0, 1.7), (14.0, 1)),
               "motes": size((0.0, 1), (0.4, 0), (12.6, 0), (13.4, 1)), "heart": size((0.0, 1), (0.5, 0.35), (12.2, 0.35), (13.0, 1.3), (14.0, 1)),
               "ring": size((0.0, 1), (0.6, 0.0), (12.4, 0.0), (13.2, 1.15), (14.0, 1))})
    # 9 he drinks the life out of them (124 ticks, from 26 to 110): his free hand held out, open, and his mouth
    drink = merge(P(robe=[4, 18, 0], body=[6, 22, 0], head=[-2, -32, 0], jaw=[30, 0, 0], cape=[10, 0, 0]), staff(-8, 14, 0), fist(about((-19, 23, -4), 40), (-6, 0, 30, -60)),
                  left(-88, 30, 0, -6, -1, OUT))
    gulp = merge(drink, P(body=[2, 22, 0], jaw=[38, 0, 0]), left(-90, 30, 0, -12, -0.4, OUT))
    out["drain"] = attack([
        (0.0, REST_P), (1.1, drink), (2.0, gulp), (2.9, drink), (3.8, gulp), (4.7, drink), (5.4, merge(drink, P(jaw=[8, 0, 0]), left(-60, 24, 6, -76, 1, palm(0, 60)))), (6.2, REST_P)],
        speed=1.0, extra={"heart": size((0.0, 1), (1.2, 1.2), (3.0, 1.5), (5.2, 1.7), (6.2, 1))})
    # 10 his obelisks (120 ticks, up on 48): the staff planted beside him, his free hand raising them
    plant = merge(P(root_pos=[0, -1.2, 0], robe=[6, 0, 0], body=[10, 8, 0], head=[6, -8, 0]), staff(-2, 7, 0), fist((-17, 21, -13), (-26, 0, 14, -54)), left(-46, 0, 20, -16, -0.4, UP))
    lift = merge(P(root_pos=[0, 2.4, 0], robe=[-6, 0, 0], body=[-12, 8, 0], head=[-20, -8, 0], jaw=[30, 0, 0], cape=[20, 0, 0]), staff(0, 4, 0), fist((-16, 27, -9), (-30, 0, 16, -60)),
                 left(-134, 0, 10, -22, -0.9, UP))
    out["ward"] = attack([(0.0, REST_P), (0.9, plant), (1.4, merge(plant, left(-40, 0, 24, -14, 0.4, UP))), (2.4, lift), (3.6, merge(lift, P(root_pos=[0, 3, 0]))), (4.6, lift), (6.0, REST_P)],
                         speed=1.0, extra={"orb": size((0.0, 1), (0.9, 1.3), (2.4, 2.2), (4.6, 1.6), (6.0, 1))})
    # 11 awake (120 ticks): he unfolds, looks about him, and laughs
    fold = merge(P(root_pos=[0, -5, 0], robe=[16, 0, 0], body=[22, 0, 0], head=[38, 0, 0], cape=[-14, 0, 0], train=[-10, 0, 0], hem=[-14, 0, 0]), staff(-4, 11, 0), fist((-18.5, 21, -11), (-20, 0, 14, -60)),
                 left(-44, 30, -4, -86, 0.7))
    wide = merge(P(root_pos=[0, 3, 0], robe=[-8, 0, 0], body=[-14, 0, 0], head=[-18, 0, 0], jaw=[26, 0, 0], cape=[24, 0, 0], train=[20, 0, 0]), staff(0, 14, 0), fist((-24, 30, -8), (-46, 0, 50, -44)),
                 left(-60, 0, 58, -26, -0.9, UP))
    laugh = [(3.0 + 0.2 * k, merge(wide, P(body=[-14 + (4 if k % 2 else -2), 0, 0], head=[-18 + (8 if k % 2 else -4), 0, (-3) ** (k % 2)], jaw=[38 if k % 2 else 14, 0, 0]))) for k in range(10)]
    out["awaken"] = attack([(0.0, fold), (1.2, P(robe=[2, 0, 0], head=[-4, 0, 0])), (1.8, P(head=[2, 26, 0])), (2.4, P(head=[2, -26, 0])), (2.8, wide), *laugh, (6.0, REST_P)], speed=1.0,
                           extra={"heart": size((0.0, 0.3), (1.2, 1), (2.8, 1.5), (6.0, 1)), "ring": size((0.0, 0), (1.6, 0), (2.8, 1.2), (3.4, 1))})
    # 12 away, and back somewhere else (44 ticks: gone from 10 to 16): drawn up into a thread of light, and let down out of one
    thin, full = [0.03, 1.5, 0.03], [1, 1, 1]
    blink = attack([(0.0, REST_P), (0.5, merge(P(head=[-20, 0, 0], jaw=[20, 0, 0]), staff(0, 6, 0), fist((-17, 27, -12), bent), left(-60, 0, 30, -40, -0.6))), (0.8, REST_P), (2.2, REST_P)], speed=1.0)
    blink["bones"].setdefault("root", {}).update({"scale": keys((0.0, full), (0.14, [1.12, 0.88, 1.12]), (0.5, thin), (0.8, thin), (1.12, [1.1, 0.9, 1.1]), (1.4, full)),
                                   "rotation": keys((0.0, [0, 0, 0]), (0.5, [0, 300, 0]), (0.8, [0, -300, 0]), (1.4, [0, 0, 0]))})
    out["blink"] = blink
    # 13 rising: folded in on himself over his staff, the light in him coming and going
    f = fix(stand(fold, BASE["rightHand"][1]))
    b = {k: {"rotation": [round(BASE.get(k, [0, 0, 0])[i] + f.get(k, [0, 0, 0])[i], 3) for i in range(3)]} for k in BONES if k != "root"}
    b = {k: v for k, v in b.items() if any(v["rotation"])}
    b["root"] = {"position": fold["root_pos"]}
    b["head"]["rotation"] = ["%g + math.sin(q.anim_time * 45) * 5" % b["head"]["rotation"][0], "math.sin(q.anim_time * 30) * 8", 0]
    b["heart"] = {"scale": "0.3 + math.max(0, math.sin(q.anim_time * 90)) * 0.5"}
    b["ring"] = {"scale": 0}
    out["birth"] = {"loop": True, "animation_length": 12.0, "bones": b}
    out["death"] = death()
    return {"format_version": "1.8.0", "animations": {A + k: v for k, v in out.items()}}


def death():
    """His end (360 ticks): the orb goes first. He's drawn up by it, all the souls he took tear their way out of him (90 to 210),
    his staff falls out of his hand and he comes down in a heap of cloth and bones (250), and there's nothing in it (340)."""
    high = P(root_pos=[0, 9, 0], robe=[-10, 0, 0], body=[-20, 0, 0], head=[-44, 0, 0], jaw=[40, 0, 0], cape=[30, 0, 0], train=[24, 0, 0])
    spread = merge(high, staff(-6, 26, 0), fist((-26, 38, -4), (-40, 0, 66, -40)), left(-40, 0, 76, -26, -1, UP))

    def torn(k):
        return merge(spread, P(root_pos=[0, 9 + 0.8 * abs(k), 0], body=[-20 - 4 * k, 0, 4 * k], head=[-44 + 5 * k, 0, 10 * k], jaw=[44, 0, 0]),
                     staff(-6, 26 + 4 * k, 0), fist((-26, 38 + 2 * k, -4 - k), (-40, 0, 66, -40)), left(-44 + 8 * k, 0, 80 + 6 * k, -20, -1, UP))
    heap = P(root_pos=[0, -20, 0], robe=[16, 0, 0], body=[34, 0, 6], head=[52, 0, -16], jaw=[30, 0, 0], cape=[-30, 0, 0], train=[-20, 0, 0], hem=[-10, 0, 0], skirt=[-8, 0, 0])
    limp = merge(heap, right(4, 0, 34, -10), staff(30, 80, 0), left(6, 0, 44, -10, 0.2))
    a = attack([
        (0.0, REST_P), (0.4, merge(P(root_pos=[0, 2, 0], robe=[-14, 0, 0], body=[-20, 0, 0], head=[-30, 0, 14], jaw=[40, 0, 0]), staff(-10, 24, 0), fist((-23, 29, -6), (-50, 0, 46, -40)),
                                   left(-50, 0, 60, -30, -1)), "linear"),
        (1.6, merge(P(root_pos=[0, 0, 0], body=[14, 0, 0], head=[24, 0, -8]), staff(0, 6, 0), fist((-17, 23, -13), (-20, 0, 14, -60)), left(-56, 34, -6, -90, 0.8))),
        (4.2, spread), (5.0, torn(1)), (5.8, torn(-1)), (6.6, torn(1)), (7.4, torn(-1)), (8.2, torn(1)), (9.0, torn(-1)), (9.8, torn(1)), (10.6, spread),
        (12.0, merge(limp, P(root_pos=[0, -17, 0]), staff(20, 50, 0), left(-10, 0, 40, -20, 0.1)), "linear"),
        (12.5, limp), (17.0, merge(limp, staff(30, 82, 0))),
    ], speed=1.0, extra={
        "orb": size((0.0, 1), (0.3, 2.4), (0.5, 0.0)), "motes": size((0.0, 1), (0.5, 0)),
        "heart": size((0.0, 1), (1.6, 0.6), (4.2, 1.6), (6.0, 1.3), (8.0, 1.9), (10.4, 2.4), (10.8, 0.0)), "ring": size((0.0, 1), (4.2, 1.15), (10.6, 1.5), (11.0, 0.0))})
    a.pop("anim_time_update")
    a["bones"]["root"]["scale"] = keys((11.0, [1, 1, 1]), (12.0, [1.1, 0.74, 1.1]), (12.6, [1.16, 0.6, 1.16]), (15.0, [1.2, 0.42, 1.2]), (17.0, [1.3, 0.04, 1.3]))
    return a


REST_P = P()


ATTACKS = {1: "sweep", 2: "volley", 3: "beam", 4: "summon", 5: "hands", 6: "slam", 7: "nova", 8: "stun", 9: "drain", 10: "ward", 11: "awaken", 12: "blink"}


def controllers():
    anim = "q.property('zt:anim')"
    states = {
        "default": {
            "animations": ["pose", "drift", "idle"],
            "transitions": [{"birth": "%s == 13" % anim}, {"glide": "%s == 0 && q.property('zt:moving')" % anim}] + [{n: "%s == %d" % (anim, i)} for i, n in ATTACKS.items()],
            "blend_transition": 0.4},
        "glide": {"animations": ["pose", "drift", "glide"], "transitions": [{"default": "%s != 0 || !q.property('zt:moving')" % anim}], "blend_transition": 0.6},
        "birth": {"animations": ["birth", "drift"], "transitions": [{"default": "%s != 13" % anim}], "blend_transition": 0.4},
    }
    for i, name in ATTACKS.items():
        states[name] = {"animations": [name, "drift"], "transitions": [{"default": "%s != %d" % (anim, i)}], "blend_transition": 0.3}
    # (the sparks that fly from his orb, while there's light in it)
    lit = "%s != 8 && %s != 13" % (anim, anim)
    return {"format_version": "1.10.0", "animation_controllers": {
        "controller.animation.zt.necromancer_titan.main": {"initial_state": "default", "states": states},
        "controller.animation.zt.necromancer_titan.orb": {"initial_state": "dark", "states": {
            "dark": {"transitions": [{"lit": lit}]},
            "lit": {"particle_effects": [{"effect": "sparks", "locator": "orb"}], "transitions": [{"dark": "!(%s)" % lit}]}}}}}


def small():
    """The hand, the obelisks, the orbs and the beam; and the acolytes."""
    # the hand (72 ticks): it bursts out of the ground open, closes on 22 (necromancer_titan.js: GRASP), and sinks with what it has
    fingers = {}
    for k in range(4):
        turn = (k - 1.5) * 6
        for j, (opened, shut) in enumerate(((14, -34), (10, -62), (6, -56))):
            fingers["f%d%s" % (k, "abc"[j])] = {"rotation": keys(*[(t, [v, 0, 0 if j else turn * m]) for t, v, m in (
                (0.0, shut * 0.6, 0.2), (0.35, opened, 0.6), (0.95, opened * 1.5, 0.8), (1.1, shut, -0.3), (2.4, shut * 1.05, -0.3), (3.6, shut, -0.3))])}
    hand = {
        "arm": {"position": keys((0.0, [0, -15, 0]), (0.3, [0, 0.8, 0]), (0.5, [0, 0, 0]), (0.95, [0, 0.6, 0]), (1.12, [0, -1.2, 0]), (2.2, [0, -1.0, 0]), (3.5, [0, -17, 0])),
                "rotation": keys((0.0, [0, 0, 0]), (0.5, [-8, 0, 4]), (0.95, [-12, 0, -3]), (1.12, [10, 0, 0]), (2.2, [8, 0, 3]), (3.5, [0, 0, 0]))},
        "palm": {"rotation": keys((0.0, [0, 0, 0]), (0.95, [-16, 0, 0]), (1.12, [22, 0, 0]), (3.5, [24, 0, 0]))},
        "t0": {"rotation": keys((0.0, [0, 0, -30]), (0.4, [0, 0, 10]), (0.95, [0, 0, 16]), (1.1, [-46, 20, -46]), (3.5, [-46, 20, -46]))},
        "t1": {"rotation": keys((0.0, [0, 0, 0]), (0.95, [0, 0, 6]), (1.1, [-50, 0, -20]), (3.5, [-50, 0, -20]))}, **fingers}
    M = "animation.zt.necromancer_minion."
    move = "math.clamp(q.modified_move_speed, 0, 1)"
    return {"format_version": "1.8.0", "animations": {
        "animation.zt.grave_hand.grasp": {"loop": "hold_on_last_frame", "animation_length": 3.6, "bones": hand},
        # an obelisk grinds up out of the ground; its stone turns over it (and faster, as it's worn down)
        "animation.zt.soul_obelisk.stand": {"loop": True, "bones": {
            "stone": {"position": ["math.sin(q.life_time * 2300) * math.max(0, 1.1 - q.life_time) * 0.12", "math.min(0, -17 + q.life_time * 14)", 0]},
            "gem": {"position": [0, "math.sin(q.life_time * 70) * 0.35", 0], "rotation": [0, "q.life_time * (q.property('zt:cracked') ? 260 : 60)", 0]},
            "glow": {"rotation": ["q.life_time * 40", "-q.life_time * 90", 0], "scale": "1.0 + math.sin(q.life_time * 160) * 0.12"}}},
        "animation.zt.titan_orb.spin": {"loop": True, "bones": {
            "root": {"scale": "q.property('zt:size') / 10.0"},
            "orb": {"rotation": ["q.life_time * 220", "q.life_time * 160", 0]},
            "halo": {"rotation": ["-q.life_time * 90", "q.life_time * 120", 0], "scale": "1.0 + math.sin(q.life_time * 700) * 0.1"},
            "motes": {"rotation": ["q.life_time * 120", "q.life_time * 360", 0]}}},
        # the beam: as long as it reaches (zt:reach, in blocks), as thick as it is by now (zt:thick, in tenths), pitched as it falls
        "animation.zt.soul_beam.shine": {"loop": True, "bones": {
            "all": {"rotation": ["q.property('zt:pitch')", 0, 0]},
            "beam": {"scale": ["q.property('zt:thick') / 10.0", "q.property('zt:thick') / 10.0", "q.property('zt:reach') / 16.0"], "rotation": [0, 0, "q.life_time * 300"]},
            "mid": {"scale": ["q.property('zt:thick') / 10.0 * (1 + math.sin(q.life_time * 1500) * 0.1)", "q.property('zt:thick') / 10.0 * (1 + math.sin(q.life_time * 1500) * 0.1)",
                              "q.property('zt:reach') / 16.0"], "rotation": [0, 0, "-q.life_time * 180"]},
            "wide": {"scale": ["q.property('zt:thick') / 10.0 * (1 + math.sin(q.life_time * 1100) * 0.14)", "q.property('zt:thick') / 10.0 * (1 + math.sin(q.life_time * 1100) * 0.14)",
                               "q.property('zt:reach') / 16.0"], "rotation": [0, 0, "q.life_time * 90"]}}},
        M + "look": {"loop": True, "bones": {"head": {"rotation": ["q.target_x_rotation", "q.target_y_rotation", 0]}}},
        M + "hover": {"loop": True, "bones": {
            "root": {"position": [0, "0.6 + math.sin(q.life_time * 110) * 0.7", 0], "rotation": ["%s * 9" % move, 0, 0]},
            "skirt": {"rotation": ["math.sin(q.life_time * 110 - 60) * 3 + %s * 12" % move, 0, "math.sin(q.life_time * 70) * 2.4"]},
            "rightArm": {"rotation": ["-38 + math.sin(q.life_time * 90) * 2", 0, 8]}, "staff": {"rotation": ["38 - math.sin(q.life_time * 90) * 2 - %s * 9" % move, 0, -8]},
            "leftArm": {"rotation": ["-16 + math.sin(q.life_time * 90 + 60) * 5", 0, -10]},
            "orb": {"position": [0, "math.sin(q.life_time * 170) * 0.4", 0], "rotation": [0, "q.life_time * 90", "q.life_time * 40"]},
            "priest_head": {"rotation": [0, 0, "q.life_time * 40"]}}},
        # (its staff thrown up and forward, the other arm out)
        M + "cast": {"loop": "hold_on_last_frame", "animation_length": 0.9, "bones": {
            "body": {"rotation": keys((0.0, [0, 0, 0]), (0.25, [-10, 8, 0]), (0.4, [12, -8, 0]), (0.9, [0, 0, 0]))},
            "rightArm": {"rotation": keys((0.0, [0, 0, 0]), (0.25, [-46, 0, 4]), (0.4, [-54, 0, 0]), (0.6, [-52, 0, 0]), (0.9, [0, 0, 0]))},
            "staff": {"rotation": keys((0.0, [0, 0, 0]), (0.25, [30, 0, -4]), (0.4, [92, 0, 0]), (0.6, [88, 0, 0]), (0.9, [0, 0, 0]))},
            "leftArm": {"rotation": keys((0.0, [0, 0, 0]), (0.25, [-30, 0, -16]), (0.4, [26, 0, -26]), (0.9, [0, 0, 0]))},
            "orb": {"scale": keys((0.0, [1, 1, 1]), (0.3, [1.7, 1.7, 1.7]), (0.42, [0.3, 0.3, 0.3]), (0.9, [1, 1, 1]))}}},
    }}


def write(rel, data):
    p = os.path.join(RP, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        json.dump(data, f, indent="\t")
        f.write("\n")


def main():
    made = animations()
    if SHORT:
        raise SystemExit("\n".join(SHORT))
    write("animations/necromancer_titan.animation.json", made)
    write("animation_controllers/necromancer_titan.animation_controllers.json", controllers())
    write("animations/necromancer_minion.animation.json", small())
    print("necromancer titan animations written")


if __name__ == "__main__":
    main()
