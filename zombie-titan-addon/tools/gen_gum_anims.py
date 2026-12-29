"""Builds the Gum Gum Fruit's player animations: the stretching arms and leg of each move, and Gear 2.

The scripts play these on the player with Entity.playAnimation, so every
player nearby sees them. An arm stretches by scaling its bone along its
length; the arm's cube starts 2 px above the shoulder pivot, so each stretch
also slides the bone back along the arm by 2 * (scale - 1) px to keep the
shoulder end in place.

For everybody else the arms point where the player looks, the way the vanilla bow pose aims
(-90 + target_x_rotation). The player's own eyes look along the model's back (see holdpose.py), so
in first person the same move has its own poses, worked out from where the shoulder and the fist
should be seen. The arms seen there are the ones gen_gum_data.py puts in the hand.

The reach of an arm is chosen per throw from a few lengths (the script picks
the one that reaches the target), since playAnimation can't pass a length.

    python3 tools/gen_gum_anims.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import holdpose  # noqa: E402
from gen_gum_data import GLOWS, LIMBS  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")

PX_PER_BLOCK = 16 / 0.9375  # the player model is drawn at 0.9375 scale
PUNCH_REACH = [4, 7, 10, 13, 16]
ROCKET_REACH = [6, 10, 14, 18, 22]
FP = "v.is_first_person"
AIM_X, AIM_Y = "-90 + q.target_x_rotation", "q.target_y_rotation"
HIP = (-1.9, 12, 0)                          # the right leg's pivot


def arm_scale(reach):
    """Scale that makes an arm reach `reach` blocks from the shoulder."""
    return round((reach * PX_PER_BLOCK + 2) / 12, 3)


def sel(fp, tp):
    return fp if fp == tp else "(%s ? (%s) : (%s))" % (FP, fp, tp)


def arm_key(x, y, s, at=(0, 0, 0)):
    """Rotation, position and scale of a stretched arm. x, y: Molang rotation; s: scale (number or Molang)."""
    rot = [x, y, 0]
    if isinstance(s, (int, float)) and abs(s - 1) < 1e-6:
        return rot, list(at), [1, 1, 1]
    k = "(2 * ((%s) - 1))" % s if isinstance(s, str) else "%g" % round(2 * (s - 1), 3)
    pos = [
        "%s * math.sin(%s) * math.sin(%s)" % (k, x, y),
        "-%s * math.cos(%s)" % (k, x),
        "%s * math.sin(%s) * math.cos(%s)" % (k, x, y),
    ]
    return rot, ["%g + %s" % (a, p) if a else p for a, p in zip(at, pos)], [1, s, 1]


def between(a, b, u):
    if a == b:
        return a
    if not isinstance(a, str) and not isinstance(b, str):
        return round(a + (b - a) * u, 3)
    return "math.lerp(%s, %s, %g)" % (a, b, round(u, 3))


def at_time(keys, t):
    """keys: [(t, [values])] -> the values at t."""
    for (ta, a), (tb, b) in zip(keys, keys[1:]):
        if abs(t - ta) < 1e-6:
            return a
        if t < tb - 1e-6:
            return [between(x, y, (t - ta) / (tb - ta)) for x, y in zip(a, b)]
    return keys[-1][1]


def track(first, third):
    """One limb. first: what holdpose.own_limb gives, for the player's own eyes; third: [(t, x, y,
    stretch, slides)] for everybody else, x and y being Molang."""
    a = [(round(t, 2), list(r) + list(p) + [1, k, 1]) for t, r, p, k in first]
    b = []
    for t, x, y, s, slides in third:
        r, p, c = arm_key(x, y, s)
        b.append((round(t, 2), r + (p if slides else [0, 0, 0]) + c))
    out = {"rotation": {}, "position": {}, "scale": {}}
    for t in sorted({k[0] for k in a + b}):
        v = [sel(p, q) for p, q in zip(at_time(a, t), at_time(b, t))]
        for i, ch in enumerate(("rotation", "position", "scale")):
            out[ch]["%.2f" % t] = v[3 * i:3 * i + 3]
    return out


def move(length, bones):
    return {"animation_length": length, "override_previous_animation": True, "bones": bones}


def throw_keys(w, p, h, e, s, back):
    """Pull the arm back stretched, swing it to the aim while short, shoot it out to full length,
    hold, then shrink it back along the aim before it drops (so a long arm never sweeps the ground)."""
    return [
        (0.0, 0, 0, 1, True),
        (w, 55, 0, back, True),
        (w + (p - w) * 0.45, AIM_X, AIM_Y, 1.2, True),
        (p, AIM_X, AIM_Y, s, True),
        (h, AIM_X, AIM_Y, s, True),
        (h + (e - h) * 0.6, AIM_X, AIM_Y, 1.0, True),
        (e, 0, 0, 1, True),
    ]


def own_throw(side, w, p, h, e, blocks, apart=0.0):
    """The same for the player's own eyes: the fist leaves the picture as it's pulled back past them,
    then shoots out to what they look at. side: 1 right, -1 left; apart: how far off the middle it lands."""
    rest = (None, None, 1.0) if side > 0 else ((side * 8, -9, 0), (side * 8, -40, 1), 1.0)
    shoulder, goal = (side * 7.2, -8.5, 0), (side * apart, -apart * 0.4, blocks * PX_PER_BLOCK)
    return holdpose.own_limb([
        (0.0, *rest),
        (w, (side * 9.5, -8.5, -9), (side * 4, -6, 40), 1.0),
        (w + (p - w) * 0.45, shoulder, goal, 1.2),
        (p, shoulder, goal, None),
        (h, shoulder, goal, None),
        (h + (e - h) * 0.6, shoulder, goal, 1.0),
        (e, *rest),
    ], pivot=holdpose.ARM["right" if side > 0 else "left"])


def pistol(reach, jet):
    s = arm_scale(reach)
    w, p, h, e = (0.12, 0.17, 0.25, 0.4) if jet else (0.35, 0.45, 0.6, 0.9)
    return move(e, {"rightArm": track(own_throw(1, w, p, h, e, reach), throw_keys(w, p, h, e, s, 1.7))})


def both_arms(times, reach, back, apart):
    keys = throw_keys(*times, arm_scale(reach), back)
    return move(times[-1], {"rightArm": track(own_throw(1, *times, reach, apart), keys),
                            "leftArm": track(own_throw(-1, *times, reach, apart), keys)})


def bazooka(reach, jet):
    return both_arms((0.15, 0.21, 0.31, 0.5) if jet else (0.5, 0.62, 0.8, 1.15), reach, 2.0, 3.2)


def rocket(reach, jet):
    # (the arms pull back in as the player flies to what they grabbed)
    return both_arms((0.06, 0.12, 0.18, 0.4) if jet else (0.15, 0.3, 0.42, 0.85), reach, 1.3, 4.0)


def gatling(jet):
    freq = 4320 if jet else 2160   # degrees per second: each arm punches 6 (12) times a second
    bones = {}
    for bone, side, phase in (("rightArm", 1, 0), ("leftArm", -1, 180)):
        stretch = "(1 + 3.2 * math.max(0, math.sin(q.anim_time * %d + %d)))" % (freq, phase)
        up = "math.sin(q.anim_time * %d) * 8" % (freq // 3)
        across = "math.cos(q.anim_time * %d + %d) * 10" % (freq // 2, phase)
        third = arm_key("%s + %s" % (AIM_X, up), "%s + %s" % (AIM_Y, across), stretch)
        turn, at = holdpose.limb((side * 7.5, -9, 2), (0, 0, 75), pivot=holdpose.ARM["right" if side > 0 else "left"])
        x, y, _ = holdpose._nearest(turn, (90, 0, 0))
        first = arm_key("%g + math.sin(q.anim_time * %d) * 5" % (x, freq // 3),
                        "%g + math.cos(q.anim_time * %d + %d) * 6" % (y, freq // 2, phase), stretch, at)
        r, p, sc = ([sel(a, b) for a, b in zip(f, t)] for f, t in zip(first, third))
        bones[bone] = {"rotation": r, "position": p, "scale": sc}
    return move(7.0, bones)


def stamp(jet):
    up, slam, hold, end = (0.15, 0.25, 0.35, 0.55) if jet else (0.45, 0.6, 0.75, 1.1)
    # up: the leg stretches straight up; slam: it snaps down onto the ground 3 blocks ahead
    third = [(0.0, 0, 0, 1, False), (up, -170, 0, 3.6, False), (slam, -78, 0, 4.4, False), (hold, -78, 0, 4.4, False), (end, 0, 0, 1, False)]
    hip, ground = (3.5, -14, 6), (1.5, -holdpose.EYE + 1, 3 * PX_PER_BLOCK)
    away = ((3, -17, -2), (3, -60, -2), 1.0)
    first = holdpose.own_limb([(0.0, *away), (up, hip, (1, 62, 50), 3.6), (slam, hip, ground, None), (hold, hip, ground, None), (end, *away)],
                              pivot=HIP, top=0.0, step=0.04)
    return move(end, {"rightLeg": track(first, third)})


def gear2():
    """Crouches into a lunge and stretches a fist down to the ground (gumgum.js starts Gear 2 at 0.8 s)."""
    third = [(0.0, 0, 0, 1, True), (0.5, -12, 0, 2.0, True), (1.0, -12, 0, 2.0, True), (1.4, 0, 0, 1, True)]
    fist = ((8.5, -7.5, 3), (3, -holdpose.EYE + 1, 46), None)
    first = holdpose.own_limb([(0.0, None, None, 1), (0.5, *fist), (1.0, *fist), (1.4, None, None, 1)])
    # (the player's own view leans with their eyes, as the game has it)
    eyes = ("q.target_x_rotation", "q.target_y_rotation")
    lean = {t: [sel(eyes[0], x), sel(eyes[1], 0), 0] for t, x in (("0.00", 0), ("0.50", 28), ("1.00", 28), ("1.40", 0))}

    def down(*v):
        return {"0.00": [0, 0, 0], "0.50": list(v), "1.00": list(v), "1.40": [0, 0, 0]}
    return move(1.4, {
        "body": {"rotation": lean},
        "rightArm": track(first, third),
        "leftArm": {"rotation": down(35, 0, -12)},
        "rightLeg": {"rotation": down(-38, 0, 0)},
        "leftLeg": {"rotation": down(28, 0, 0)},
    })


def animations():
    A = {}
    for jet in (False, True):
        pre = "animation.zt.gum.jet_" if jet else "animation.zt.gum."
        for r in PUNCH_REACH:
            A["%spistol_%d" % (pre, r)] = pistol(r, jet)
            A["%sbazooka_%d" % (pre, r)] = bazooka(r, jet)
        for r in ROCKET_REACH:
            A["%srocket_%d" % (pre, r)] = rocket(r, jet)
        A[pre + "gatling"] = gatling(jet)
        A[pre + "stamp"] = stamp(jet)
    A["animation.zt.gum.gear2"] = gear2()
    # what's drawn in the hand while a move is held: arms for the player's own eyes only, the glow for the others'
    A["animation.zt.gum.held_own_eyes"] = {"loop": True, "bones": {b: {"scale": 0.0} for b in GLOWS}}
    A["animation.zt.gum.held_others_eyes"] = {"loop": True, "bones": {b: {"scale": 0.0} for b in LIMBS}}
    return {"format_version": "1.8.0", "animations": A}


def main():
    p = os.path.join(RP, "animations", "gum_gum.animation.json")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        json.dump(animations(), f, indent="\t")
        f.write("\n")
    print("gum gum animations written:", len(animations()["animations"]))


if __name__ == "__main__":
    main()
