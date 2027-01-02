"""Moves Asmodeus (gen_asmodeus_art.py models him), and writes down for asmodeus.js what it has to know of
that (scripts/asmodeus_shape.js): when each thing happens in each of his attacks, and where his gun, his
mouth and his blades are then.

His legs aren't posed by hand: how each has to bend for his blade to be where it is is worked out for
every tick (legs.py).

    python3 tools/gen_asmodeus_anims.py          --look: draws some moments of him into $LOOK
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from gen_asmodeus_art import ARM, COXA, GLOW, GUN, LEGS, MUZZLE, PIVOT, RIM, SHELL, THIGH, TIP  # noqa: E402
import legs  # noqa: E402
from legs import Stand, Strike, around, dump, finder, frames, secs, track, write_shape  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
SHAPE = os.path.join(ROOT, "packs", "ZombieTitan_BP", "scripts", "asmodeus_shape.js")
A = "animation.zt.asmodeus."

# zt:anim (and his mark variant says the same)
ACTS = {1: "gatling", 2: "stream", 3: "leap", 4: "stab", 5: "call", 6: "slam", 7: "orb", 8: "stun", 11: "roar", 13: "arrive", 15: "shift"}
# those with one more of what they're made of in each of his phases
BY_PHASE = ("stab",)

# ---------------------------------------------------------------- when (ticks)
TURN = {"cycle": 24, "step": 20.0}                          # (degrees in half a cycle: one and two thirds a tick)
GATLING = {"fire": 20, "burst": 10, "gap": 6, "bursts": 7, "cool": 34, "spin": 38, "body": [0, -2.4, 1.0]}
STREAM = {"open": 24, "first": 30, "every": 10, "most": 10, "rest": 24}
LEAP = {"crouch": 18, "off": 24, "land": 54, "end": 80, "high": 19}
STAB = {"hits": [30, 56, 82], "lock": 15, "rest": 24, "body": [0, -2, -3], "near": 12, "far": 38, "inner": -42, "outer": 100}
CALL = {"beats": [16, 30], "end": 54}
SLAM = {"up": 20, "hit": 30, "off": 42, "end": 64}
ORB = {"open": 14, "spit": 46, "end": 68}
STUN_AT = {"down": 10, "up": 98, "end": 120}
ROAR = {"at": 16, "end": 60}
SHIFT = {"burst": 42, "end": 88}
ARRIVE = {"blades": [8, 13, 19, 24], "pulls": [56, 84], "roar": 112, "end": 156, "from": -47, "hold": 1.26}
DEATH = {"legs": [14, 32, 50, 64], "down": 78, "swell": 100, "burst": 190, "still": 232, "end": 345}

HIM = Stand(LEGS, COXA, THIGH, TIP, PIVOT, ("1R", "2L"), ("hull", "brain", "arm"))      # (the two that step together; and the other two)
FEET, HIPS, FOUR, off = HIM.feet, HIM.hips, HIM.all, HIM.off


class Move(legs.Move):
    me, slips = HIM, {}


STRIKE = Strike(HIM, "1R", STAB["near"], STAB["far"], STAB["body"], high=25)

# =============================================================================
# what's always there
# =============================================================================
# what his client file works out before anything's drawn, for these animations: the pace of his phase; his heartbeat (so many degrees a second:
# v.beat) and his eyelids; his gun and his front blades, on their way to where the script has them, without jumps; and how much there is of his shield
SMOOTH = {"turn": ("zt:turn", 10), "aim": ("zt:aim", 9), "far_r": ("zt:far_r", 14), "swing_r": ("zt:swing_r", 14), "far_l": ("zt:far_l", 14), "swing_l": ("zt:swing_l", 14)}
START = {"turn": 0.0, "aim": 0.0, "far_r": 25.0, "swing_r": 0.0, "far_l": 25.0, "swing_l": 0.0}
INITIALIZE = ["v.%s = %.1f;" % kv for kv in START.items()] + ["v.act = 0.0;", "v.look = 0.0;", "v.phase = 0.0;", "v.shielded = 0.0;", "v.shield = 0.0;", "v.go = 0.0;", "v.pace = 1.0;", "v.beat = 160.0;", "v.pulse = 0.0;", "v.blink = 0.0;",
                                                            "v.u_r = 0.0;", "v.u_l = 0.0;"]
PRE = [
    # (his look: which phase he's in, and three more when he has his shield)
    "v.phase = math.mod(v.look, 3);", "v.shielded = v.look > 2.5 ? 1.0 : 0.0;",
    "v.shield = math.lerp(v.shield, v.shielded, math.min(1.0, q.delta_time * 4.0));",
    "v.pace = v.phase == 2 ? 1.3 : v.phase == 1 ? 1.12 : 1.0;",
    "v.beat = v.phase == 2 ? 420.0 : v.phase == 1 ? 260.0 : 160.0;",
    "v.pulse = math.pow(math.max(0.0, math.sin(q.life_time * v.beat)), 6) + 0.55 * math.pow(math.max(0.0, math.sin(q.life_time * v.beat - 70.0)), 6);",
    "v.blink = math.min(1.0, math.max(0.0, 1.0 - math.abs(math.mod(q.life_time, 5.7) - 1.9) * 9.0) + math.max(0.0, 1.0 - math.abs(math.mod(q.life_time, 5.7) - 4.6) * 9.0));",
    *("v.%s = math.lerp(v.%s, q.property('%s'), math.min(1.0, q.delta_time * %.1f));" % (v, v, prop, how) for v, (prop, how) in SMOOTH.items()),
    STRIKE.says("r"), STRIKE.says("l"),
]


def alive():
    """His brain beats, faster in each phase; he blinks, his jaw and his brows are never quite still."""
    b = {}
    for side, s in (("R", 1), ("L", -1)):
        b["lobe" + side] = {"scale": ["1.0 + v.pulse * 0.016", "1.0 + v.pulse * 0.012", "1.0 + v.pulse * 0.016"]}
        b["eye" + side] = {"scale": [1, "1.0 - v.blink * 0.94", 1]}
        b["brow" + side] = {"position": [0, "v.blink * -1.1 + math.sin(q.life_time * 53) * 0.1", 0], "rotation": [0, 0, "%d * math.sin(q.life_time * 41) * 1.6" % s]}
    b["jaw"] = {"rotation": ["1.5 + math.sin(q.life_time * 78) * 1.6", 0, 0]}
    return {"loop": True, "bones": b}


def aiming():
    """His gun turns on its arm after whom he's after, and goes up and down (the script says how far: v.turn, v.aim); his face turns a little with it."""
    return {"loop": True, "bones": {"arm": {"rotation": [0, "v.turn", 0]}, "gun": {"rotation": ["v.aim", 0, 0]}, "brain": {"rotation": [0, "v.turn * 0.16", 0]}}}


def shielded():
    """The Hellshield goes round him: as much of it as there is."""
    return {"loop": True, "bones": {"shield": {"scale": ["v.shield * (1.0 + math.sin(q.life_time * 140) * 0.008)"] * 3, "rotation": [0, "q.life_time * 11", 0]}}}


def idle():
    m = Move(90, loop=True, every=2, paced=False)
    a = lambda t: 2 * math.pi * t / 90  # noqa: E731
    m.pos = lambda t: np.array([0.3 * math.sin(a(t)), 0.5 * math.sin(2 * a(t)) - 0.4, 0.2 * math.cos(a(t))])
    m.rot = lambda t: np.array([0.8 * math.sin(2 * a(t) + 1), 0.7 * math.sin(a(t)), 0.7 * math.cos(a(t))])
    m.bones["gun"] = {"position": lambda t: np.array([0, 0.18 * math.sin(2 * a(t) + 1), 0]), "rotation": lambda t: np.array([1.6 * math.sin(a(t)), 2.4 * math.sin(2 * a(t)), 0])}
    return m


def turning(way):
    c = TURN["cycle"]
    m = Move(c, loop=True)
    m.gait(0, c, 0, 4.6, turn=way * TURN["step"])
    a = lambda t: 2 * math.pi * t / c  # noqa: E731
    m.pos = lambda t: np.array([0, 0.35 * math.cos(2 * a(t)) - 0.5, 0])
    m.rot = lambda t: np.array([0.9 * math.sin(2 * a(t)), 0, 1.5 * math.sin(a(t) + 0.6)])
    return m


# =============================================================================
# his attacks
# =============================================================================
def firing(start, bursts, burst, gap):
    """One while it fires, nothing between its bursts."""
    a, b = secs(start), secs(start + bursts * (burst + gap))
    return "(q.anim_time > %.2f && q.anim_time < %.2f && math.mod(q.anim_time - %.2f, %.2f) < %.2f ? 1 : 0)" % (a, b, a, secs(burst + gap), secs(burst))


def gatling():
    """The Devil Gatling spins up, and fires burst after burst, till it's too hot and smokes."""
    fire, every = GATLING["fire"], GATLING["burst"] + GATLING["gap"]
    stop = fire + GATLING["bursts"] * every - GATLING["gap"]
    end = stop + GATLING["cool"]
    low = GATLING["body"]
    m = Move(end)
    m.body([(0, [0, 0, 0]), (fire - 7, [0, -2.6, -0.6]), (fire + 1, low, "out"), (stop, low), (stop + 8, [0, -1.4, 0.4]), (end, [0, 0, 0])],
           [(0, [0, 0, 0]), (fire - 7, [3, 0, 0]), (fire + 1, [-2.5, 0, 0]), (stop, [-2.5, 0, 0]), (end, [0, 0, 0])])
    m.tremble(0.1, fire, stop)
    # its barrels: up to speed, and down again
    full = GATLING["spin"]

    def angle(t):
        up = min(max(t - 2, 0), fire - 4)
        a = 0.5 * full * up * up / (fire - 4) + full * max(0, min(t, stop) - fire + 2)
        k = max(0, min(t, end - 4) - stop)
        return a + full * k - 0.5 * full * k * k / (end - 4 - stop)
    fix = round(angle(end) / 60) * 60 / angle(end)          # (it ends at a sixth of a round, where it began)
    m.bones["barrels"] = {"rotation": lambda t: np.array([0, 0, angle(t) * fix])}
    on = firing(fire, GATLING["bursts"], GATLING["burst"], GATLING["gap"])
    m.said["gun"] = {"position": [0, 0, "%s * (0.7 + 0.5 * math.sin(q.anim_time * 2650))" % on]}
    f = "%s * (0.6 + 0.7 * math.abs(math.sin(q.anim_time * 1777)))" % on
    m.said["flash"] = {"scale": [f, f, "%s * (0.55 + 0.8 * math.abs(math.sin(q.anim_time * 1391)))" % on], "rotation": [0, 0, "q.anim_time * 2300"]}
    m.turn("jaw", (0, [0, 0, 0]), (fire, [10, 0, 0]), (stop, [9, 0, 0]), (stop + 12, [16, 0, 0]), (end, [0, 0, 0]))
    m.both("turn", "brow", (0, [0, 0, 0]), (fire, [0, 0, -5]), (stop, [0, 0, -5]), (end, [0, 0, 0]))
    return m


def stream():
    """He sinks down on himself, the halves of his brain come apart a little, and with every beat of it a ring of Devilstars flies out of him."""
    first, every, most = STREAM["first"], STREAM["every"], STREAM["most"]
    last = first + every * (most - 1)
    end = last + every + STREAM["rest"]
    m = Move(end)
    pos, size, wide, jaw = [(0, [0, 0, 0]), (STREAM["open"], [0, -5.2, 0])], [(0, 1.0), (first - 5, [1.02, 1.03, 1.02])], [(0, [0, 0, 0]), (first - 5, [0, 0, 4])], [(0, [0, 0, 0]), (first - 5, [6, 0, 0])]
    for n in range(most):
        t = first + every * n
        pos += [(t - 1, [0, -5.6, 0]), (t + 2, [0, -4.0, 0], "out"), (t + 6, [0, -5.2, 0])]
        size += [(t - 1, [1.07, 1.07, 1.07]), (t + 2, [0.97, 0.98, 0.97], "out"), (t + 6, [1.02, 1.03, 1.02])]
        wide += [(t - 1, [0, 0, 5]), (t + 2, [0, 0, 8], "out"), (t + 6, [0, 0, 4])]
        jaw += [(t - 1, [6, 0, 0]), (t + 2, [15, 0, 0], "out"), (t + 6, [8, 0, 0])]
    m.body(pos + [(end, [0, 0, 0])], [(0, [0, 0, 0]), (STREAM["open"], [-5, 0, 0]), (last + every, [-5, 0, 0]), (end, [0, 0, 0])])
    m.both("size", "lobe", *size, (end, 1.0))
    m.both("turn", "lobe", *wide, (end, [0, 0, 0]))
    m.turn("jaw", *jaw, (end, [0, 0, 0]))
    m.turn("gun", (0, [0, 0, 0]), (STREAM["open"], [22, 0, 0]), (last + every, [22, 0, 0]), (end, [0, 0, 0]))
    return m


def leap():
    """He crouches, and jumps: how high, he's moved here; how far, the script moves him."""
    crouch, up, land, end, high = (LEAP[k] for k in ("crouch", "off", "land", "end", "high"))
    m = Move(end, paced=False)
    arc = lambda t: 4 * high * ((t - up) / (land - up)) * (1 - (t - up) / (land - up)) if up < t < land else 0.0  # noqa: E731
    m.bones["root"] = {"position": lambda t: np.array([0, arc(t), 0])}
    m.body([(0, [0, 0, 0]), (crouch, [0, -6.0, 0]), (up, [0, 3.5, 0], "in"), (up + 8, [0, 1, 0]), (land, [0, 2, 0]), (land + 4, [0, -9.5, 0], "out"), (land + 11, [0, -8, 0]), (end, [0, 0, 0])],
           [(0, [0, 0, 0]), (crouch, [5, 0, 0]), (up, [-8, 0, 0], "in"), (land - 10, [7, 0, 0]), (land, [-3, 0, 0]), (land + 4, [5, 0, 0], "out"), (end, [0, 0, 0])])
    for n, leg in enumerate(FOUR):
        back = 6 if leg[0] == "1" else 9
        inward = land + 10 if leg in HIM.together else land + 17
        m.step(leg, (up, off(leg)), (up + 9, off(leg, 0, 7, back, wide=0.8)), (land - 9, off(leg, 0, 6, -2, wide=0.9)), (land, off(leg, wide=1.14), "in"), (inward, off(leg, wide=1.14)),
               (inward + 4, off(leg, 0, 3, 0, wide=1.06)), (inward + 8, off(leg)), to=[(up, land), (inward, inward + 8)])
    m.turn("jaw", (0, [0, 0, 0]), (crouch, [4, 0, 0]), (up + 2, [24, 0, 0], "out"), (land - 4, [18, 0, 0]), (land + 2, [5, 0, 0], "in"), (end, [0, 0, 0]))
    m.turn("gun", (0, [0, 0, 0]), (crouch, [-10, 0, 0]), (up, [20, 0, 0]), (land, [26, 0, 0]), (land + 5, [-14, 0, 0], "out"), (end, [0, 0, 0]))
    return m


def stab(times):
    """One of his front blades over somebody, and down through them. One, two or three times."""
    hits = STAB["hits"][:times]
    end = hits[-1] + STAB["rest"]
    m = Move(end)
    pos, rot, jaw, nod = [(0, [0, 0, 0])], [(0, [0, 0, 0])], [(0, [0, 0, 0])], [(0, [0, 0, 0])]
    for n, hit in enumerate(hits):
        s = 1 if n % 2 == 0 else -1                         # (his weight goes to the other side)
        pos += [(hit - 13, [1.6 * s, 1.2, 2.2]), (hit - 4, [2.0 * s, 1.8, 3.0]), (hit, STAB["body"], "in"), (hit + 6, STAB["body"])]
        rot += [(hit - 13, [-5, 0, 3 * s]), (hit - 4, [-9, 0, 4.5 * s]), (hit, [0, 0, 0], "in"), (hit + 6, [0, 0, 0])]
        jaw += [(hit - 5, [4, 0, 0]), (hit, [17, 0, 0], "in"), (hit + 9, [4, 0, 0])]
        nod += [(hit - 4, [-4, 0, 0]), (hit + 1, [6, 0, 0], "in"), (hit + 10, [0, 0, 0])]
    m.body(pos + [(end, [0, 0, 0])], rot + [(end, [0, 0, 0])])
    for leg, mine in (("1R", hits[0::2]), ("1L", hits[1::2])):
        if mine:
            m.legs[leg] = STRIKE.going(leg, mine, end)
    m.turn("jaw", *jaw, (end, [0, 0, 0]))
    m.turn("brain", *nod, (end, [0, 0, 0]))
    return m


def call():
    """He drums on the floor with his front blades, and they come."""
    a, b = CALL["beats"]
    end = CALL["end"]
    m = Move(end)
    for leg, late in (("1R", 0), ("1L", 3)):
        m.step(leg, (2 + late, off(leg)), (a - 6, off(leg, 1, 13, -4)), (a + late, off(leg, 0, 0, -3), "in"), (a + 3 + late, off(leg, 0, 0, -3)), (b - 6, off(leg, 1, 15, -5)),
               (b + late, off(leg, 0, 0, -3), "in"), (b + 6, off(leg, 0, 0, -3)), (b + 11, off(leg, 0, 2, -2)), (b + 15, off(leg)), to=[(0, b + 16)])
    m.body([(0, [0, 0, 0]), (a - 6, [0, 2.4, 2]), (a + 1, [0, -2.8, -1], "in"), (b - 6, [0, 2.8, 2.4]), (b + 1, [0, -3.4, -1.2], "in"), (b + 8, [0, -2.8, -1]), (end, [0, 0, 0])],
           [(0, [0, 0, 0]), (a - 6, [-8, 0, 0]), (a + 1, [5, 0, 0], "in"), (b - 6, [-10, 0, 0]), (b + 1, [6, 0, 0], "in"), (end, [0, 0, 0])])
    m.turn("jaw", (0, [0, 0, 0]), (a, [8, 0, 0]), (b - 4, [12, 0, 0]), (b + 2, [26, 0, 0], "out"), (b + 14, [22, 0, 0]), (end, [0, 0, 0]))
    return m


def slam():
    """For those who stand under him: he pushes himself up, and drops his bowl on them."""
    up, hit, rise, end = (SLAM[k] for k in ("up", "hit", "off", "end"))
    m = Move(end)
    for leg in FOUR:
        a, b = (1, rise + 4) if leg in HIM.together else (9, rise + 12)
        m.step(leg, (a, off(leg)), (a + 4, off(leg, 0, 3.5, 0, wide=1.12)), (a + 8, off(leg, wide=1.24)), (b, off(leg, wide=1.24)), (b + 4, off(leg, 0, 3, 0, wide=1.12)), (b + 8, off(leg)), to=[(a, a + 8), (b, b + 8)])
    m.body([(0, [0, 0, 0]), (up, [0, 7.0, 0]), (up + 4, [0, 7.3, 0]), (hit, [0, -12.8, 0], "in"), (hit + 4, [0, -11.6, 0], "out"), (rise, [0, -12.4, 0]), (end - 4, [0, 0, 0])],
           [(0, [0, 0, 0]), (up, [-2, 0, 0]), (hit, [2, 0, 0], "in"), (end, [0, 0, 0])])
    m.turn("gun", (0, [0, 0, 0]), (up, [-26, 0, 0]), (rise, [-26, 0, 0]), (end, [0, 0, 0]))
    m.move("gun", (0, [0, 0, 0]), (up, [0, 3.5, 2]), (rise, [0, 3.5, 2]), (end, [0, 0, 0]))
    m.turn("jaw", (0, [0, 0, 0]), (up, [14, 0, 0]), (hit, [2, 0, 0], "in"), (end, [0, 0, 0]))
    m.turn("brain", (0, [0, 0, 0]), (up, [-3, 0, 0]), (hit + 1, [7, 0, 0], "in"), (end, [0, 0, 0]))
    return m


def orb():
    """It gathers in his mouth, and he spits it out: the Chaos Orb."""
    open_, spit, end = (ORB[k] for k in ("open", "spit", "end"))
    m = Move(end)
    m.body([(0, [0, 0, 0]), (open_, [0, -1.5, 1.5]), (spit - 4, [0, 2.0, 4.0]), (spit + 1, [0, -2.4, -3.0], "in"), (spit + 8, [0, -2, -2.6]), (end, [0, 0, 0])],
           [(0, [0, 0, 0]), (open_, [-3, 0, 0]), (spit - 4, [-12, 0, 0]), (spit + 1, [7, 0, 0], "in"), (spit + 8, [5, 0, 0]), (end, [0, 0, 0])])
    m.turn("jaw", (0, [0, 0, 0]), (open_, [26, 0, 0]), (spit - 4, [30, 0, 0]), (spit + 1, [34, 0, 0], "in"), (spit + 10, [26, 0, 0]), (end, [0, 0, 0]))
    m.both("turn", "brow", (0, [0, 0, 0]), (spit - 4, [0, 0, -10]), (spit + 8, [0, 0, -10]), (end, [0, 0, 0]))
    m.tremble(0.16, open_, spit, grows=True)
    grow = "math.clamp((q.anim_time - %.2f) / %.2f, 0, 1) * (q.anim_time < %.2f ? 1 : 0)" % (secs(open_), secs(spit - open_), secs(spit + 1))
    s = "%s * (1.0 + math.sin(q.anim_time * 1900) * 0.14)" % grow
    m.said["glow"] = {"scale": [s, s, s], "rotation": [0, 0, "q.anim_time * 260"]}
    return m


def stun():
    """His shield's burst: his legs give, his head hangs, and it's a while till he's himself again."""
    down, up, end = STUN_AT["down"], STUN_AT["up"], STUN_AT["end"]
    m = Move(end, paced=False)
    low = [0, -8.4, 1.0]
    for n, leg in enumerate(FOUR):                          # (they slide out from under him; and then he gathers them again)
        b = up + (2 if leg in HIM.together else 10)
        m.step(leg, (1 + n % 3, off(leg)), (down + n % 2, off(leg, wide=1.16), "in"), (b, off(leg, wide=1.16)), (b + 4, off(leg, 0, 3, 0, wide=1.08)), (b + 8, off(leg)), to=[(1 + n % 3, down + n % 2), (b, b + 8)])
    dizzy = lambda t, much: min(1, max(0, (t - 26) / 20), max(0, (up - t) / 14)) * much  # noqa: E731
    fall = track([(0, [0, 1.5, 0]), (down, low, "in"), (down + 5, [0, -7.2, 1.4], "out"), (down + 11, low), (up, low), (end - 5, [0, 0.6, 0]), (end, [0, 0, 0])])
    lean = track([(0, [-8, 0, 0]), (down, [7, 0, 5], "in"), (down + 5, [4, 0, 3], "out"), (down + 11, [6, 0, 5]), (up, [6, 0, 4]), (end - 5, [-3, 0, 0]), (end, [0, 0, 0])])
    m.pos = lambda t: fall(t) + np.array([0, 0.3 * math.sin(t * 0.16), 0]) * dizzy(t, 1)
    m.rot = lambda t: lean(t) + np.array([1.3 * math.sin(t * 0.13), 1.6 * math.sin(t * 0.08), 1.9 * math.cos(t * 0.08)]) * dizzy(t, 1)
    m.turn("jaw", (0, [26, 0, 0]), (down, [8, 0, 0], "in"), (down + 8, [22, 0, 0]), (up, [20, 0, 0]), (end - 6, [0, 0, 0]))
    m.turn("gun", (0, [0, 0, 0]), (down, [34, 0, 0], "in"), (down + 6, [28, 8, 0]), (up, [30, -6, 0]), (end - 4, [0, 0, 0]))
    m.both("turn", "brow", (0, [0, 0, 0]), (down, [0, 0, 24]), (up, [0, 0, 24]), (end - 6, [0, 0, 0]))
    m.both("size", "eye", (0, 1.0), (down, [1, 0.35, 1]), (up, [1, 0.45, 1]), (end - 8, 1.0))
    return m


def roaring(m, at, stop, end, lead):
    """Up on his back legs, his front blades in the air, his mouth wide open."""
    for leg, late in (("1R", 0), ("1L", 3)):
        wave = [(at + 6 + 6 * n + late, off(leg, 6 if n % 2 else -2, 31 if n % 2 else 24, -12)) for n in range((stop - at - 12) // 6)]
        m.step(leg, (lead, off(leg)), (at, off(leg, 2, 27, -11)), *wave, (stop + 4, off(leg, 0, 0, 0), "in"), to=[(lead, stop + 5)])
    m.both("turn", "brow", (lead, [0, 0, 0]), (at, [0, 0, -8]), (stop, [0, 0, -8]), (end, [0, 0, 0]))
    m.both("turn", "lobe", (lead, [0, 0, 0]), (at, [0, 0, 3]), (stop, [0, 0, 3]), (end, [0, 0, 0]))
    m.turn("jaw", (lead, [0, 0, 0]), (at, [30, 0, 0], "out"), *((at + 3 * n, [32 if n % 2 else 26, 0, 0]) for n in range(1, (stop - at) // 3)), (stop, [26, 0, 0]), (end, [0, 0, 0]))
    m.turn("brain", (lead, [0, 0, 0]), (at - 4, [6, 0, 0]), (at, [-8, 0, 0], "out"), *((at + 4 * n, [-7, 3 if n % 2 else -3, 1.5 if n % 2 else -1.5]) for n in range(1, (stop - at) // 4)), (stop, [-7, 0, 0]), (end, [0, 0, 0]))
    m.turn("gun", (lead, [0, 0, 0]), (at, [-20, 0, 0]), (stop, [-20, 0, 0]), (end, [0, 0, 0]))
    m.tremble(0.2, at, stop)


def roar():
    at, end = ROAR["at"], ROAR["end"]
    m = Move(end)
    m.body([(0, [0, 0, 0]), (at - 5, [0, -4, 2]), (at, [0, 4.4, 2.5], "out"), (end - 14, [0, 4.0, 2.5]), (end - 9, [0, -2, 0], "in"), (end, [0, 0, 0])],
           [(0, [0, 0, 0]), (at - 5, [7, 0, 0]), (at, [-17, 0, 0], "out"), (end - 14, [-16, 0, 0]), (end - 9, [3, 0, 0], "in"), (end, [0, 0, 0])])
    roaring(m, at, end - 14, end, at - 6)
    return m


def arrive():
    """Up out of the fire: first his blades, one after another; on them he pulls himself up, twice; and then he lets them know who's there."""
    blades, (one, two), at, end = ARRIVE["blades"], ARRIVE["pulls"], ARRIVE["roar"], ARRIVE["end"]
    deep = ARRIVE["from"]
    m = Move(end, paced=False)
    m.body([(0, [0, deep, 0]), (one - 12, [0, deep, 0]), (one, [0, deep * 0.5, 0], "out"), (two - 14, [0, deep * 0.56, 0]), (two, [0, -2.5, 0], "out"), (at - 8, [0, -4, 2]), (at, [0, 4.4, 2.5], "out"), (end - 14, [0, 4.0, 2.5]),
            (end - 9, [0, -2, 0], "in"), (end, [0, 0, 0])],
           [(0, [-8, 0, 0]), (one - 12, [-8, 0, 0]), (one, [-16, 0, 6], "out"), (two - 14, [-10, 0, 3]), (two, [-4, 0, -4], "out"), (at - 8, [7, 0, 0]), (at, [-17, 0, 0], "out"), (end - 14, [-16, 0, 0]), (end - 9, [3, 0, 0], "in"), (end, [0, 0, 0])])
    roaring(m, at, end - 14, end, at - 7)
    far = ARRIVE["hold"]
    for leg, t in zip(("1R", "1L", "2L", "2R"), blades):
        b = at - 23 if leg in HIM.together else at - 15         # (once he's up, he gathers them under him, two and two)
        come = track([(0, off(leg, 0, -34, 0, wide=0.9)), (t, off(leg, 0, -30, 0, wide=0.9)), (t + 7, off(leg, 0, 13, 0, wide=1.1)), (t + 9, off(leg, 0, 13.5, 0, wide=1.12)), (t + 14, off(leg, wide=far), "in"),
                      (b, off(leg, wide=far)), (b + 4, off(leg, 0, 4, 0, wide=(1 + far) / 2)), (b + 8, off(leg))])
        after, later = m.feet.get(leg, lambda u, leg=leg: FEET[leg]), m.up.get(leg, [])
        m.feet[leg] = lambda u, come=come, after=after, b=b: come(u) if u <= b + 8 else after(u)
        m.up[leg] = [(-1, t + 14), (b, b + 8)] + later
    return m


def shift():
    """What's in his furrows changes: he sinks, shakes, and it bursts out of him."""
    burst, end = SHIFT["burst"], SHIFT["end"]
    m = Move(end, paced=False)
    m.body([(0, [0, 0, 0]), (10, [0, -4.4, 0]), (burst - 4, [0, -4.9, 0]), (burst, [0, 6.0, 0], "in"), (end - 20, [0, 5.2, 0]), (end, [0, 0, 0])],
           [(0, [0, 0, 0]), (10, [7, 0, 0]), (burst - 4, [8, 0, 0]), (burst, [-13, 0, 0], "in"), (end - 20, [-11, 0, 0]), (end, [0, 0, 0])])
    m.tremble(0.45, 8, end - 20)
    m.both("size", "lobe", (0, 1.0), (12, 0.97), (burst - 3, 1.07), (burst + 1, 1.12, "in"), (burst + 8, 1.0), (end, 1.0))
    m.both("turn", "lobe", (0, [0, 0, 0]), (burst - 3, [0, 0, 1]), (burst, [0, 0, 9], "in"), (burst + 12, [0, 0, 3]), (end, [0, 0, 0]))
    m.turn("jaw", (0, [0, 0, 0]), (burst - 3, [3, 0, 0]), (burst, [33, 0, 0], "in"), (end - 20, [28, 0, 0]), (end, [0, 0, 0]))
    m.turn("gun", (0, [0, 0, 0]), (12, [22, 0, 0]), (burst - 3, [26, 0, 0]), (burst, [-28, 0, 0], "in"), (end - 20, [-22, 0, 0]), (end, [0, 0, 0]))
    return m


def death():
    """His corpse: his legs give way one after another, his brain swells and swells and bursts, his face falls off the front of him, and his bowl sinks down."""
    legs_, down, swell, burst, still, end = (DEATH[k] for k in ("legs", "down", "swell", "burst", "still", "end"))
    m = Move(end, paced=False)
    low = [0, -11.0, 0]
    m.tremble(0.34, swell, burst, grows=True)
    m.body([(0, [0, 0, 0]), (6, [0, 2.6, 2]), (legs_[0], [-1, -2, 0], "in"), (legs_[1] - 5, [-0.5, -1.4, 0]), (legs_[1], [1, -4.4, 1], "in"), (legs_[2] - 5, [0.5, -4, 0.5]), (legs_[2], [-1, -6.4, -0.5], "in"),
            (legs_[3] - 4, [0, -5.8, 0]), (legs_[3], [0, -8.4, 0], "in"), (down, low, "in"), (down + 4, [0, -10.0, 0], "out"), (down + 9, low), (burst, low), (burst + 3, [0, -11.6, 0], "out"), (end, [0, -11.6, 0])],
           [(0, [0, 0, 0]), (6, [-10, 0, 0]), (legs_[0], [7, 0, -8], "in"), (legs_[1] - 5, [5, 0, -6]), (legs_[1], [-3, 0, 8], "in"), (legs_[2] - 5, [-2, 0, 6]), (legs_[2], [8, 0, -4], "in"), (legs_[3] - 4, [6, 0, -3]),
            (legs_[3], [2, 0, 3], "in"), (down, [3, 0, -3], "in"), (end, [3, 0, -3])])
    # (they slide out from under him)
    for leg, t in zip(("1R", "2L", "1L", "2R"), legs_):
        m.step(leg, (t - 6, off(leg)), (t + 4, off(leg, wide=1.24), "in"), to=[(t - 6, t + 4)])
    m.turn("brain", (0, [0, 0, 0]), (6, [-10, 0, 0]), (legs_[0], [7, 6, 0], "in"), (legs_[1], [5, -7, 0], "in"), (legs_[2], [8, 5, 0], "in"), (down, [7, 0, 0], "in"), (burst - 1, [5, 0, 0]), (burst + 3, [0, 0, 0], "out"), (end, [0, 0, 0]))
    pulse = [(0, 1.0), (swell, 1.0)]
    t, gap = swell + 8, 15.0                                # (each beat bigger than the last, and sooner after it)
    for n in range(20):
        if t > burst - 6:
            break
        pulse += [(t, 1.03 + 0.011 * n), (t + gap * 0.4, 1.0 + 0.008 * n)]
        t, gap = t + gap, max(4.0, gap * 0.86)
    m.both("size", "lobe", *pulse, (burst - 1, 1.17), (burst + 2, 1.0, "out"), (end, 1.0))
    m.both("turn", "lobe", (0, [0, 0, 0]), (burst - 1, [0, 0, 4]), (burst + 3, [-3, 0, 24], "out"), (burst + 15, [5, 0, 66], "in"), (burst + 20, [5, 0, 61], "out"), (burst + 25, [5, 0, 66], "in"), (end, [5, 0, 66]))
    m.both("move", "lobe", (0, [0, 0, 0]), (burst - 1, [0, 0, 0]), (burst + 3, [-3, 5, 1], "out"), (burst + 15, [-11, -6.5, 2], "in"), (end, [-11, -6.5, 2]))
    m.size("cleft", (0, [1, 1, 1]), (burst, [1, 1, 1]), (burst + 6, [1, 0.1, 1], "out"), (end, [1, 0.1, 1]))
    # (his face, off the front of him, and onto it)
    m.turn("face", (0, [0, 0, 0]), (burst, [0, 0, 0]), (burst + 4, [-14, 4, 0], "out"), (burst + 18, [72, 10, -6], "in"), (burst + 22, [66, 10, -6], "out"), (burst + 26, [74, 10, -6], "in"), (end, [74, 10, -6]))
    m.move("face", (0, [0, 0, 0]), (burst, [0, 0, 0]), (burst + 4, [0, 5, -3], "out"), (burst + 18, [1, -17, -12], "in"), (end, [1, -17, -12]))
    m.turn("jaw", (0, [0, 0, 0]), (6, [30, 0, 0]), (down, [10, 0, 0]), (swell, [14, 0, 0]), (burst, [34, 0, 0]), (burst + 10, [22, 0, 0]), (end, [22, 0, 0]))
    m.both("turn", "brow", (0, [0, 0, 0]), (6, [0, 0, 22]), (burst, [0, 0, 26]), (end, [0, 0, 26]))
    m.both("size", "eye", (0, 1.0), (burst, 1.0), (burst + 12, [1, 0.1, 1]), (end, [1, 0.1, 1]))
    m.turn("arm", (0, [0, 0, 0]), (down, [0, 0, 0]), (burst, [0, 0, 0]), (burst + 12, [0, 24, 0], "in"), (end, [0, 24, 0]))
    m.turn("gun", (0, [0, 0, 0]), (legs_[1], [12, 0, 0], "in"), (down - 2, [18, 0, 0], "in"), (down, [3, 0, 0]), (end, [3, 0, 0]))
    m.move("gun", (0, [0, 0, 0]), (down - 6, [0, 0, 0]), (down, [0, 4.2, 0], "in"), (end, [0, 4.2, 0]))
    for b in ("flash", "glow"):
        m.said[b] = {"scale": 0.0}
    return m


# =============================================================================
# all of it
# =============================================================================
def moves():
    out = {"idle": idle(), "turn_right": turning(1), "turn_left": turning(-1), "gatling": gatling(), "stream": stream(), "leap": leap(), "call": call(), "slam": slam(), "orb": orb(),
           "stun": stun(), "roar": roar(), "arrive": arrive(), "shift": shift(), "death": death()}
    for n in (1, 2, 3):
        out["stab%d" % n] = stab(n)
    return out


def anims():
    out = {A + "alive": alive(), A + "aim": aiming(), A + "shielded": shielded()}
    for name, m in moves().items():
        out[A + name] = m.bake(name)
    return out


def controllers():
    """What he's doing (v.act), or else whether he stands or turns (v.go)."""
    acts = [{n: "v.act == %d" % k} for k, n in ACTS.items()]
    going_ = {"stand": ("idle", 0), "right": ("turn_right", 2), "left": ("turn_left", 3)}
    # (he comes up out of the floor: so he isn't to be seen standing there for even a moment before that)
    states = {"begin": {"transitions": [{"arrive": "v.act == 13"}, {"stand": "1.0"}]}}
    for name, (anim, k) in going_.items():
        states[name] = {"animations": [anim], "transitions": acts + [{other: "v.act == 0 && v.go == %d" % j} for other, (_, j) in going_.items() if j != k], "blend_transition": 0.3}
    for k, n in ACTS.items():
        which = [{"%s%d" % (n, p + 1): "v.phase == %d" % p} for p in range(3)] if n in BY_PHASE else [n]
        # (his barrels go round many times: they mustn't wind back)
        states[n] = {"animations": which, "transitions": [{"stand": "v.act != %d" % k}], "blend_transition": {"gatling": 0.0, "arrive": 0.0, "stun": 0.15, "leap": 0.1}.get(n, 0.25)}
    return {"controller.animation.zt.asmodeus": {"initial_state": "begin", "states": states}}


# =============================================================================
# what the script has to know
# =============================================================================
CALM = {"v.turn": 0, "v.aim": 0, "v.pace": 1, "v.pulse": 0, "v.blink": 0, "v.shield": 0, "life_time": 0}


def reaching(far_r=25, swing_r=0, far_l=25, swing_l=0):
    return {"v.swing_r": swing_r, "v.swing_l": swing_l, "v.u_r": (far_r - STRIKE.mid) / STRIKE.half, "v.u_l": (far_l - STRIKE.mid) / STRIKE.half}


def shape(all_):
    from gen_asmodeus_art import boss
    from preview import pose_from_anims
    at = finder(boss().g)

    def pose(name, tick, **more):
        return pose_from_anims([(all_[A + name], secs(tick)), (all_[A + "aim"], 0)], {**CALM, **reaching(), **more})
    # a blade that goes for somebody comes down where they are: wherever that is, from either hip
    for leg, low, s, when in (("1R", "r", 1, STAB["hits"][0]), ("1L", "l", -1, STAB["hits"][1])):
        hip = HIPS[leg] + np.array(STAB["body"])
        for far in (STAB["near"], 18, 25, 32, STAB["far"]):
            for swing in (STAB["inner"], 0, 50, STAB["outer"]):
                p = pose("stab3", when, **reaching(**{"far_" + low: far, "swing_" + low: swing * s}))
                k = COXA + THIGH + TIP[0]
                got = at(p, "shin" + leg, [HIPS[leg][0] - s * k, HIPS[leg][1] + TIP[1], HIPS[leg][2]])
                want = around(hip, swing * s, far, 0)
                off_ = math.hypot(got[0] + want[2], got[2] + want[0])
                assert off_ < 0.7 and -2.4 < got[1] < 0.7, ("a blade misses", leg, far, swing, got, want)
    # his gun's ends are where the script will think they are, which way he points it
    for turn, aim in ((0, 0), (50, 20), (-60, -25)):
        p = pose("gatling", GATLING["fire"] + 4, **{"v.turn": turn, "v.aim": aim})
        got = at(p, "barrels", MUZZLE)
        y, d = math.radians(turn), math.radians(aim - 2.5)
        ahead = ARM[2] - GUN[2] + math.cos(d) * (GUN[2] - MUZZLE[2])
        want = (ahead * math.cos(y) - ARM[2] - GATLING["body"][2], GUN[1] + GATLING["body"][1] - math.sin(d) * (GUN[2] - MUZZLE[2]), ahead * math.sin(y))
        assert math.dist(got, want) < 1.6, ("his gun isn't where it should be", turn, aim, got, want)
    (_, c, _), r = SHELL
    return {
        "ARM": [-ARM[2], GUN[1]], "GUN": ARM[2] - GUN[2], "MUZZLE": GUN[2] - MUZZLE[2], "CORE": RIM, "HEART": 21.0, "CROWN": 47.0, "MOUTH": [-GLOW[2], GLOW[1]], "HIP": [-HIPS["1R"][2], -HIPS["1R"][0]], "SHELL": [c, r],
        "FEET": [[round(-FEET[leg][2], 1), round(-FEET[leg][0], 1)] for leg in FOUR], "TURN": TURN, "GATLING": GATLING, "STREAM": STREAM, "LEAP": LEAP, "STAB": STAB, "CALL": CALL, "SLAM": SLAM, "ORB": ORB,
        "STUN": STUN_AT, "ROAR": ROAR, "SHIFT": SHIFT, "ARRIVE": ARRIVE, "DEATH": DEATH,
    }


ABOUT = {
    "ARM": "what his gun's arm turns about: blocks ahead, and how high his gun is", "GUN": "how far before that it goes up and down", "MUZZLE": "from there to the ends of its barrels",
    "CORE": "how high the edge of his bowl is", "HEART": "how high what he sends out all round him comes out of him", "CROWN": "how high he is", "MOUTH": "his mouth: ahead, up",
    "HIP": "the hip of his right front leg: ahead, to his right", "SHELL": "the middle of his shield, and how far it is from there", "FEET": "where his four blades stand: ahead, to his right",
    "TURN": "how he turns on the spot: ticks a round, and degrees in half of one", "GATLING": "his gun: from when it fires, for how long at a time and how long not, how many times, and how long it smokes after that",
    "STREAM": "the Devilstar Stream: when the first ring flies, how long after it each of the next, how many", "LEAP": "when he crouches, jumps, lands, and how high he gets",
    "STAB": "his blade comes down on these ticks (one, two or three of them, by his phase); it's made up its mind where so many before; how his body's moved then; how far from its hip it reaches, and how far round (degrees to its own side)",
    "CALL": "when he drums on the floor", "SLAM": "when he pushes himself up, and drops on them", "ORB": "when it begins to gather in his mouth, and when he spits it out", "STUN": "down, and up again", "ROAR": "", "SHIFT": "when it bursts out of him",
    "ARRIVE": "when each of his blades comes up out of the floor, when he's pulled himself up a bit more, roars; how deep he begins; and how much wider than he stands he holds on", "DEATH": "his end",
}

LOOKS = (("idle", 20, -40, 8), ("turn_right", 8, 0, 60), ("gatling", 24, -40, 8), ("stream", 32, -40, 10), ("leap", 18, -40, 8), ("leap", 38, -50, 4), ("leap", 58, -40, 8), ("stab1", 26, -50, 8), ("stab1", 30, -50, 8), ("stab3", 56, -20, 10),
         ("call", 10, -40, 8), ("call", 31, -40, 8), ("slam", 20, -40, 4), ("slam", 30, -40, 4), ("orb", 42, -50, 6), ("orb", 48, -50, 6), ("stun", 60, -35, 10), ("roar", 34, -35, 6),
         ("arrive", 30, -35, 14), ("arrive", 62, -35, 14), ("arrive", 120, -35, 8), ("shift", 38, -35, 8), ("shift", 46, -35, 8), ("death", 52, -35, 8), ("death", 96, -35, 10), ("death", 194, -35, 10), ("death", 320, -35, 14), ("death", 320, 40, 30))


def draw(job):
    from PIL import Image
    from preview import pose_from_anims, render
    n, (name, tick, yaw, pitch), all_ = job
    ctx = {**CALM, **reaching(30, 12, 27, 20), "v.turn": 20 if name == "gatling" else 0, "v.aim": 14 if name == "gatling" else 0}
    pose = pose_from_anims([(all_[A + name], secs(tick)), (all_[A + "aim"], 0)], ctx)
    skin = 3 if name == "death" and tick > DEATH["burst"] else 2 if name in ("orb", "stab3", "death") else n % 2
    p = os.path.join(os.environ["LOOK"], "pose_%02d.png" % n)
    render(os.path.join(RP, "models/entity/asmodeus.geo.json"), os.path.join(RP, "textures/entity/asmodeus/asmodeus_%d.png" % skin), p, pose, yaw=yaw, pitch=pitch, size=460,
           hidden=(set() if name == "gatling" else {"flash"}) | (set() if name == "orb" and tick < 46 else {"glow"}), scale_px=4.9)
    return Image.open(p).convert("RGB")


def look(all_):
    from concurrent.futures import ProcessPoolExecutor
    from PIL import Image
    with ProcessPoolExecutor(4) as pool:
        ims = list(pool.map(draw, [(n, lk, all_) for n, lk in enumerate(LOOKS)]))
    for page in range(0, len(ims), 12):
        w = Image.new("RGB", (460 * 4, 460 * 3))
        for k, im in enumerate(ims[page:page + 12]):
            w.paste(im, (460 * (k % 4), 460 * (k // 4)))
        w.save(os.path.join(os.environ["LOOK"], "asmo_poses_%d.png" % (page // 12)))


def main():
    all_ = anims()
    # (a phase's own cadence is in v.pace, and a leg's reach in v.u_r and v.u_l: his client file works them out)
    dump(os.path.join(RP, "animations/asmodeus.animation.json"), {"format_version": "1.8.0", "animations": all_})
    dump(os.path.join(RP, "animation_controllers/asmodeus.animation_controllers.json"), {"format_version": "1.10.0", "animation_controllers": controllers()})
    write_shape(SHAPE, "Asmodeus", "gen_asmodeus_anims.py", shape(all_), ABOUT)
    print("asmodeus moves: %d animations, %d frames; the blade that slips most: %s" % (len(all_), frames(all_), max(Move.slips.items(), key=lambda o: o[1][0])))
    if "--look" in sys.argv:
        look(all_)


if __name__ == "__main__":
    main()
