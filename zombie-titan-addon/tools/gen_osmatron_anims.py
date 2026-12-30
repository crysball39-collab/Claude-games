"""Moves Osmatron (gen_osmatron_art.py models him) and what he shoots, and writes down for osmatron.js
what it has to know of that (scripts/osmatron_shape.js): when each thing happens in each of his
attacks, and where his guns, his lens and his claws are then.

His legs aren't posed by hand. A move says where his body goes and where his claws stand, and how each
leg has to bend for that is worked out for every tick (reach). So a claw that's on the ground stays
where it is, whatever the rest of him does, and is under him where he's been when he walks or turns.

    python3 tools/gen_osmatron_anims.py          --look: draws some moments of him into $LOOK
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from gen_osmatron_art import COXA, GUN, LASER, LEGS, LENS, MUZZLE, POD, THIGH, TIP, reach  # noqa: E402
from preview import bone_rot_matrix, to_preview, tr  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SHAPE = os.path.join(ROOT, "packs", "ZombieTitan_BP", "scripts", "osmatron_shape.js")
A = "animation.zt.osmatron."
PIVOT = (0, 14.5, 0)                                        # what his body turns about

# zt:anim (and his mark variant says the same)
ACTS = {1: "impale", 2: "sweep", 3: "quake", 4: "guns", 5: "rockets", 6: "laser", 7: "ram", 8: "stun", 9: "rain", 10: "crush", 11: "roar", 12: "storm", 13: "arrive", 15: "shift"}
# those with one more of what they're made of in each of his phases
BY_PHASE = ("impale", "sweep", "quake")

# ---------------------------------------------------------------- when (ticks)
WALK = {"cycle": 36, "stride": 5.4}                         # (so far in half a cycle: three tenths of a block a tick)
TURN = {"cycle": 24, "step": 18.0}                          # (degrees in half a cycle: one and a half a tick)
IMPALE = {"hits": [32, 58, 84], "lock": 18, "rest": 22, "body": [0, -1.5, -2.5], "near": 12.5, "far": 35.5, "inner": -35, "outer": 100}
SWEEP = {"starts": [30, 66, 102], "long": 12, "rest": 24, "reach": 37.5, "from": 118, "to": -38, "body": [0, -5, 0]}
QUAKE = {"hits": [28, 54, 80], "rest": 24}
GUNS = {"fire": 22, "stop": 94, "end": 112, "spin": 36}
ROCKETS = {"first": 18, "every": 4, "most": 12, "tilt": -52, "rest": 18}
LASER_AT = {"charge": 6, "fire": 34, "stop": 98, "end": 114}
RAM = {"lock": 10, "go": 40, "speed": 1.1, "cycle": 14, "end": 100}
STUN_AT = {"down": 9, "up": 176, "end": 200}
RAIN = {"first": 24, "every": 5, "most": 11, "rest": 20}
CRUSH = {"mark": 8, "lift": 44, "slam": 68, "end": 90}
ROAR = {"at": 16, "end": 62}
STORM = {"deploy": 20, "fire": 66, "stop": 170, "turns": 3, "hot": 176, "cool": 266, "end": 284}
ARRIVE = {"seen": 10, "land": 36, "roar": 66, "end": 112, "from": 118}
SHIFT = {"burst": 42, "end": 84}
DEATH = {"legs": [16, 34, 52, 70], "down": 84, "swell": 110, "burst": 200, "still": 236, "end": 345}


def secs(tick):
    return round(tick / 20, 3)


# =============================================================================
# from one thing to the next
# =============================================================================
def ease(how, u):
    if how == "line":
        return u
    if how == "in":
        return u ** 2.6
    if how == "out":
        return 1 - (1 - u) ** 2.6
    if how == "hold":
        return 0.0 if u < 1 else 1.0
    return u * u * (3 - 2 * u)


def track(frames):
    """A value on its way from frame to frame: (tick, value[, how it gets there])."""
    pts = [(f[0], np.array(f[1], float), f[2] if len(f) > 2 else "soft") for f in frames]
    assert all(a[0] < b[0] for a, b in zip(pts, pts[1:])), ("out of order", [p[0] for p in pts])

    def at(t):
        if t <= pts[0][0]:
            return pts[0][1]
        for (t0, a, _), (t1, b, how) in zip(pts, pts[1:]):
            if t <= t1:
                return a + (b - a) * ease(how, (t - t0) / (t1 - t0))
        return pts[-1][1]
    return at


def thin(samples, much):
    """As few of them as it takes to be no further from any of the rest than so much."""
    ts, vs = np.array([s[0] for s in samples], float), np.array([s[1] for s in samples], float)
    keep, todo = {0, len(ts) - 1}, [(0, len(ts) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        k = ((ts[a + 1:b] - ts[a]) / (ts[b] - ts[a]))[:, None]
        off = np.abs(vs[a + 1:b] - (vs[a] + (vs[b] - vs[a]) * k)).max(axis=1)
        w = int(off.argmax())
        if off[w] > much:
            keep.add(a + 1 + w)
            todo += [(a, a + 1 + w), (a + 1 + w, b)]
    return [samples[i] for i in sorted(keep)]


def frames_of(samples, much, places=2):
    if all(np.abs(np.array(s[1]) - np.array(samples[0][1])).max() < much * 0.5 for s in samples):
        return [round(float(v), places) for v in samples[0][1]]
    return {"%.3f" % secs(t): [round(float(x), places) for x in v] for t, v in thin(samples, much)}


# =============================================================================
# his legs
# =============================================================================
FEET, HIPS = {}, {}
for _n, _hip, _foot in LEGS:
    for _side, _s in (("R", 1), ("L", -1)):
        FEET[_n + _side] = np.array([_foot[0] * _s, _foot[1], _foot[2]], float)
        HIPS[_n + _side] = np.array([_hip[0] * _s, _hip[1], _hip[2]], float)
SIX = tuple(FEET)
A_SIDE = ("1R", "2L", "3R")                                 # the three that step together (and the other three)


def placed(pos, rot):
    """Where his body is, as what it does to a point of it (in the previewer's way of counting)."""
    piv = to_preview(PIVOT)
    return tr(to_preview(pos)) @ tr(piv) @ bone_rot_matrix(rot) @ tr(-piv)


def bent(leg, foot, body):
    """How its joints have to turn from how they're modelled for its claw to be there: hip, thigh, shin."""
    p = (np.linalg.inv(body) @ np.append(to_preview(foot), 1))[:3]
    f = np.array([-p[0], p[1], p[2]])
    s = 1 if leg[1] == "R" else -1
    hip = HIPS[leg] * [s, 1, 1]
    now = reach(hip, f * [s, 1, 1])
    rest = reach(hip, FEET[leg] * [s, 1, 1])
    return [s * (a - b) for a, b in zip(now, rest)]


def tip_of(leg, angles, body):
    """And where its claw is then: what it's all checked with."""
    s = 1 if leg[1] == "R" else -1
    rest = reach(HIPS[leg] * [s, 1, 1], FEET[leg] * [s, 1, 1])
    yaw, lift, bend = (math.radians(s * a + r) for a, r in zip(angles, rest))
    out = COXA + THIGH * math.cos(lift) + TIP[0] * math.cos(lift + bend) - TIP[1] * math.sin(lift + bend)
    up = THIGH * math.sin(lift) + TIP[0] * math.sin(lift + bend) + TIP[1] * math.cos(lift + bend)
    hx, hy, hz = HIPS[leg] * [s, 1, 1]
    p = [(hx - out * math.cos(yaw)) * s, hy + up, hz + out * math.sin(yaw)]
    v = (body @ np.append(to_preview(p), 1))[:3]
    return np.array([-v[0], v[1], v[2]])


def turned(p, deg):
    """A point turned about the upright through his middle, to his right."""
    a = math.radians(deg)
    return np.array([p[0] * math.cos(a) + p[2] * math.sin(a), p[1], -p[0] * math.sin(a) + p[2] * math.cos(a)])


def around(hip, deg, far, high):
    """The point so far from a hip, so many degrees to the right of straight ahead of it."""
    a = math.radians(deg)
    return np.array([hip[0] - math.sin(a) * far, high, hip[2] - math.cos(a) * far])


class Move:
    """One thing he does: where his body goes, where his claws stand, and what the rest of him does meanwhile."""

    def __init__(self, end, loop=False, every=1, paced=True):
        self.end, self.loop, self.every, self.paced = end, loop, every, paced
        self.pos = self.rot = track([(0, [0, 0, 0])])
        self.feet = {}                                      # leg -> where its claw is at a tick (left out: it stands)
        self.up = {}                                        # leg -> from when to when it isn't on the ground
        self.bones, self.said = {}, {}
        self.legs = {}                                      # leg -> its joints as formulas, for one that goes for somebody

    def body(self, pos=None, rot=None):
        self.pos, self.rot = pos and track(pos) or self.pos, rot and track(rot) or self.rot
        return self

    def turn(self, bone, *frames):
        self.bones.setdefault(bone, {})["rotation"] = track(frames)

    def move(self, bone, *frames):
        self.bones.setdefault(bone, {})["position"] = track(frames)

    def size(self, bone, *frames):
        self.bones.setdefault(bone, {})["scale"] = track([(f[0], [f[1]] * 3 if isinstance(f[1], (int, float)) else f[1], *f[2:]) for f in frames])

    def both(self, what, bones, *frames):
        """For the one at his right as it's written, and mirrored for the one at his left."""
        for bone in (bones,) if isinstance(bones, str) else bones:
            getattr(self, what)(bone + "R", *frames)
            flip = [1, 1, 1] if what == "size" else [-1, 1, 1] if what == "move" else [1, -1, -1]
            getattr(self, what)(bone + "L", *((f[0], [a * b for a, b in zip(f[1], flip)], *f[2:]) if not isinstance(f[1], (int, float)) else f for f in frames))

    def tremble(self, much, since, until, grows=False):
        """His hull and what's on it tremble between two moments (his legs don't: so his claws stay where they are)."""
        when = "math.clamp((q.anim_time - %.2f) * %.2f, 0, 1) * math.clamp((%.2f - q.anim_time) * 6, 0, 1) * %.3f" % (secs(since), 1 / secs(until - since) if grows else 6, secs(until), much)
        way = ["math.sin(q.anim_time * 2310) * %s" % when, "math.sin(q.anim_time * 2870 + 50) * %s" % when, "math.sin(q.anim_time * 1970 + 130) * %s" % when]
        for bone in ("hull", "top"):
            self.said.setdefault(bone, {})["position"] = way

    def step(self, leg, *frames, to=None):
        """A claw that's lifted and put down: where it is, from tick to tick. (It's off the ground from the first to the last, but for the ticks in `to`.)"""
        self.feet[leg] = track(frames)
        self.up[leg] = [(frames[0][0], frames[-1][0])] if to is None else to

    def foot(self, leg, t):
        return self.feet[leg](t) if leg in self.feet else FEET[leg]

    def bake(self, name):
        ticks = list(range(0, self.end + 1, self.every))
        out, spots = {}, {}
        place = {t: placed(self.pos(t), self.rot(t)) for t in ticks}
        body = {}
        for what, at, much in (("position", self.pos, 0.05), ("rotation", self.rot, 0.12)):
            v = frames_of([(t, at(t)) for t in ticks], much)
            if v != [0, 0, 0]:
                body[what] = v
        if body:
            out["body"] = body
        for leg in SIX:
            if leg in self.legs:
                for bone, v in self.legs[leg].items():
                    out[bone] = {"rotation": v}
                continue
            joints = {t: bent(leg, self.foot(leg, t), place[t]) for t in ticks}
            for n, (bone, axis) in enumerate((("hip", 1), ("thigh", 2), ("shin", 2))):
                v = frames_of([(t, [joints[t][n] if k == axis else 0 for k in range(3)]) for t in ticks], 0.3)
                if v != [0, 0, 0]:
                    out[bone + leg] = {"rotation": v}
            spots[leg] = joints
        for bone, does in self.bones.items():
            out[bone] = {what: frames_of([(t, at(t)) for t in ticks], {"rotation": 0.15, "position": 0.04, "scale": 0.006}[what], 3) for what, at in does.items()}
        for bone, does in self.said.items():
            out.setdefault(bone, {}).update(does)
        self.check(name, out, place, ticks, spots)
        anim = {"animation_length": secs(self.end), "loop": True if self.loop else "hold_on_last_frame", "bones": out}
        if self.paced:
            anim["anim_time_update"] = "q.anim_time + q.delta_time * v.pace"
        return anim

    def check(self, name, out, place, ticks, spots):
        """A claw that's on the ground is where it stands, also between the ticks that are written down."""
        def value(ch, t):
            if isinstance(ch, list):
                return np.array(ch)
            ks = sorted((float(k) * 20, v) for k, v in ch.items())
            for (t0, a), (t1, b) in zip(ks, ks[1:]):
                if t0 <= t <= t1:
                    return np.array(a) + (np.array(b) - np.array(a)) * (t - t0) / (t1 - t0)
            return np.array(ks[-1][1] if t >= ks[-1][0] else ks[0][1])
        worst = (0, None)
        for leg in spots:
            for t in ticks:
                if any(a < t < b for a, b in self.up.get(leg, [])):
                    continue
                angles = [value(out.get(b + leg, {}).get("rotation", [0, 0, 0]), t)[k] for b, k in (("hip", 1), ("thigh", 2), ("shin", 2))]
                off = np.linalg.norm(tip_of(leg, angles, place[t]) - self.foot(leg, t))
                worst = max(worst, (round(float(off), 2), (leg, t)), key=lambda w: w[0])
        assert worst[0] < 0.75, ("a claw slips", name, worst)
        OFF[name] = worst


OFF = {}


# =============================================================================
# a leg that goes for somebody: its joints as formulas of where that is (v.far_r, v.swing_r: how far from its
# hip, and how many degrees to the right of straight ahead; v.far_l and v.swing_l for the left one)
# =============================================================================
def fitted(high, body):
    """The lift of its thigh and the bend of its knee for a claw that's so high over the ground, as polynomials of how far off it is."""
    fars = np.linspace(IMPALE["near"], IMPALE["far"], 40)
    hip = np.array([0, HIPS["1R"][1] + body[1], 0])
    at = np.array([reach(hip, (-f, high, 0))[1:] for f in fars])
    u = (fars - 24) / 12
    return [np.polyfit(u, at[:, k], 5)[::-1] for k in (0, 1)]


def going(leg, strikes, end):
    """Its joints all through an impaling: at rest, up over somebody, down, stuck, and back."""
    s, low = (1, "r") if leg == "1R" else (-1, "l")
    rest = reach(HIPS["1R"], FEET["1R"])
    over, down = fitted(27, [0, 1.0, 0]), fitted(-0.6, IMPALE["body"])
    zero = np.zeros(6)
    # (each a polynomial: how far it is from how it's modelled)
    stand = [zero, zero]
    raised, struck = ([c - np.eye(6)[0] * r for c, r in zip(p, rest[1:])] for p in (over, down))
    # (cocked back before it comes down)
    drawn = [raised[0] + np.eye(6)[0] * 9, raised[1] + np.eye(6)[0] * 4]
    out = {"hip": [(0, [0, 0])], "thigh": [(0, stand[0])], "shin": [(0, stand[1])]}
    # (hip: [how much of the bearing, and what's added])
    aimed = [1, -90 - rest[0]] if s > 0 else [1, 90 + rest[0]]
    for hit in strikes:
        for t, hip, pose, how in ((hit - 28, [0, 0], stand, "soft"), (hit - 13, aimed, raised, "soft"), (hit - 4, aimed, drawn, "soft"), (hit, aimed, struck, "in"),
                                  (hit + 7, aimed, struck, "soft"), (hit + 14, aimed, raised, "soft"), (hit + 21, [0, 0], stand, "soft")):
            if t <= out["hip"][-1][0]:
                continue
            for bone, v in (("hip", hip), ("thigh", pose[0]), ("shin", pose[1])):
                out[bone].append((t, v, how))
    said = {}
    for bone, frames in out.items():
        at = track(frames)
        ticks = list(range(0, end + 1))
        if bone == "hip":
            kept = thin([(t, np.array([at(t)[0] * 90, at(t)[0] * -35 + at(t)[1], at(t)[1]])) for t in ticks], 0.35)
            said["hip" + leg] = {"%.3f" % secs(t): [0, "%.2f + %.3f * v.swing_%s" % (at(t)[1], at(t)[0], low) if at(t)[0] else 0, 0] for t, _ in kept}
            continue
        powers = np.array([[k ** n for n in range(6)] for k in np.linspace(-0.95, 0.95, 5)])
        kept = thin([(t, powers @ at(t)) for t in ticks], 0.5)
        horner = lambda c: "%.2f + %s * (%.2f + %s * (%.2f + %s * (%.2f + %s * (%.2f + %s * %.2f))))" % (c[0], "v.u_" + low, c[1], "v.u_" + low, c[2], "v.u_" + low, c[3], "v.u_" + low, c[4], "v.u_" + low, c[5])  # noqa: E731
        said[bone + leg] = {"%.3f" % secs(t): [0, 0, "%s(%s)" % ("" if s > 0 else "-", horner(at(t))) if np.abs(at(t)).max() > 0 else 0] for t, _ in kept}
    return said


# =============================================================================
# what's always there
# =============================================================================
# what his client file works out before anything's drawn, for these animations: the pace of his phase; his heartbeat (so many degrees a second, faster in
# each phase: v.beat) and his eyelids; and his weapons and his front claws, on their way to where the script has them, without jumps
SMOOTH = {"turn": ("zt:turn", 10), "aim": ("zt:aim", 9), "toe": ("zt:toe", 9), "beam": ("zt:beam", 10), "far_r": ("zt:far_r", 14), "swing_r": ("zt:swing_r", 14), "far_l": ("zt:far_l", 14), "swing_l": ("zt:swing_l", 14)}
START = {"turn": 0.0, "aim": 0.0, "toe": 0.0, "beam": 0.0, "far_r": 24.0, "swing_r": 0.0, "far_l": 24.0, "swing_l": 0.0}
INITIALIZE = ["v.%s = %.1f;" % kv for kv in START.items()] + ["v.act = 0.0;", "v.phase = 0.0;", "v.go = 0.0;", "v.pace = 1.0;", "v.beat = 200.0;", "v.pulse = 0.0;", "v.blink = 0.0;", "v.u_r = 0.0;", "v.u_l = 0.0;"]
PRE = [
    "v.pace = v.phase == 2 ? 1.35 : v.phase == 1 ? 1.15 : 1.0;",
    "v.beat = v.phase == 2 ? 460.0 : v.phase == 1 ? 310.0 : 200.0;",
    "v.pulse = math.pow(math.max(0.0, math.sin(q.life_time * v.beat)), 6) + 0.55 * math.pow(math.max(0.0, math.sin(q.life_time * v.beat - 70.0)), 6);",
    "v.blink = math.min(1.0, math.max(0.0, 1.0 - math.abs(math.mod(q.life_time, 6.3) - 2.2) * 9.0) + math.max(0.0, 1.0 - math.abs(math.mod(q.life_time, 6.3) - 5.1) * 9.0));",
    *("v.%s = math.lerp(v.%s, q.property('%s'), math.min(1.0, q.delta_time * %.1f));" % (v, v, prop, how) for v, (prop, how) in SMOOTH.items()),
    "v.u_r = (v.far_r - 24.0) / 12.0;", "v.u_l = (v.far_l - 24.0) / 12.0;",
]


def alive():
    """His brain beats, faster in each phase; he blinks, his jaw and his brows are never quite still."""
    b = {}
    for side, s in (("R", 1), ("L", -1)):
        b["lobe" + side] = {"scale": ["1.0 + v.pulse * 0.022", "1.0 + v.pulse * 0.012", "1.0 + v.pulse * 0.022"]}
        b["eye" + side] = {"scale": [1, "1.0 - v.blink * 0.94", 1]}
        b["brow" + side] = {"position": [0, "v.blink * -1.6 + math.sin(q.life_time * 61) * 0.12", 0], "rotation": [0, 0, "%d * math.sin(q.life_time * 47) * 1.4" % s]}
        b["bag" + side] = {"position": [0, "v.blink * 1.1", 0]}
    b["jaw"] = {"rotation": ["1.2 + math.sin(q.life_time * 90) * 1.2", 0, 0]}
    return {"loop": True, "bones": b}


def aiming():
    """His upper half turns after whom he's after, and his weapons go up and down (the script says how far: v.turn, v.aim, v.beam);
    and his guns, a good way apart, turn in for both to hit the same spot (v.toe)."""
    return {"loop": True, "bones": {"top": {"rotation": [0, "v.turn", 0]}, "gunR": {"rotation": ["v.aim", "-v.toe", 0]}, "gunL": {"rotation": ["v.aim", "v.toe", 0]}, "laser": {"rotation": ["v.beam", 0, 0]}}}


def idle():
    m = Move(80, loop=True, every=2, paced=False)
    a = lambda t: 2 * math.pi * t / 80  # noqa: E731
    m.pos = lambda t: np.array([0.25 * math.sin(a(t)), 0.45 * math.sin(2 * a(t)) - 0.3, 0.15 * math.cos(a(t))])
    m.rot = lambda t: np.array([0.7 * math.sin(2 * a(t) + 1), 0.8 * math.sin(a(t)), 0.6 * math.cos(a(t))])
    m.bones["top"] = {"rotation": lambda t: np.array([0.5 * math.sin(2 * a(t)), 1.6 * math.sin(a(t) + 2), 0])}
    for s, side in ((1, "R"), (-1, "L")):
        m.bones["pod" + side] = {"rotation": lambda t, s=s: np.array([1.2 * math.sin(a(t) + s), 0, 0])}
        m.bones["gun" + side] = {"position": lambda t, s=s: np.array([0, 0.12 * math.sin(2 * a(t) + s), 0])}
    return m


def gait(m, begin, cycle, stride, lift, turn=0.0, grow=0):
    """Three of his claws on the ground while the other three step, by turns: along, or round him."""
    def foot(leg):
        first = leg in A_SIDE

        def at(t):
            if t < begin:
                return FEET[leg]
            much = min(1.0, (t - begin) / grow) if grow else 1.0
            u = ((t - begin) / cycle + (0.0 if first else 0.5) + 0.25) % 1.0
            if u < 0.5:
                k, high = -1 + 4 * u, 0.0                   # (on the ground: it falls behind)
            else:
                k, high = 1 - 2 * ease("soft", (u - 0.5) * 2), math.sin(math.pi * (u - 0.5) * 2) ** 0.8 * lift
            p = FEET[leg] + np.array([0, high * much, k * stride / 2 * much])
            return turned(p, -k * turn / 2 * much) if turn else p
        return at
    for leg in SIX:
        first = leg in A_SIDE
        m.feet[leg] = foot(leg)
        ups = []
        # (it's off the ground for the second half of its own round)
        t0 = begin - (0.25 + (0.0 if first else 0.5)) * cycle
        while t0 < m.end:
            ups.append((t0 + 0.5 * cycle - 0.01, t0 + cycle + 0.01))
            t0 += cycle
        m.up[leg] = ups


def walk():
    c = WALK["cycle"]
    m = Move(c, loop=True)
    gait(m, 0, c, WALK["stride"], 4.6)
    a = lambda t: 2 * math.pi * t / c  # noqa: E731
    m.pos = lambda t: np.array([0.5 * math.sin(a(t)), 0.35 * math.cos(2 * a(t)) - 0.4, 0.2 * math.sin(2 * a(t))])
    m.rot = lambda t: np.array([0.9 * math.sin(2 * a(t)), 1.4 * math.sin(a(t)), 1.5 * math.sin(a(t) + 0.6)])
    m.bones["top"] = {"rotation": lambda t: np.array([0.8 * math.sin(2 * a(t) - 0.8), -1.4 * math.sin(a(t)), -1.2 * math.sin(a(t) + 0.3)])}
    return m


def turning(way):
    c = TURN["cycle"]
    m = Move(c, loop=True)
    gait(m, 0, c, 0, 3.8, turn=way * TURN["step"])
    a = lambda t: 2 * math.pi * t / c  # noqa: E731
    m.pos = lambda t: np.array([0, 0.3 * math.cos(2 * a(t)) - 0.4, 0])
    m.rot = lambda t: np.array([0.6 * math.sin(2 * a(t)), 0, 1.0 * math.sin(a(t) + 0.6)])
    return m


# =============================================================================
# his attacks
# =============================================================================
def off(leg, x=0.0, y=0.0, z=0.0, wide=1.0):
    """A place for a claw, from where it stands (x: to its own side)."""
    s = -1 if leg[1] == "R" else 1
    return FEET[leg] * [wide, 1, wide] + [s * x, y, z]


def impale(times):
    """One of his front claws over somebody, and down through them. One, two or three times."""
    hits = IMPALE["hits"][:times]
    end = hits[-1] + IMPALE["rest"]
    m = Move(end)
    pos, rot = [(0, [0, 0, 0])], [(0, [0, 0, 0])]
    for n, hit in enumerate(hits):
        s = 1 if n % 2 == 0 else -1                         # (his weight goes to the other side)
        pos += [(hit - 13, [1.2 * s, 1.0, 1.8]), (hit - 4, [1.4 * s, 1.6, 2.6]), (hit, IMPALE["body"], "in"), (hit + 6, IMPALE["body"])]
        rot += [(hit - 13, [-4, 0, 2.5 * s]), (hit - 4, [-7, 0, 3.5 * s]), (hit, [0, 0, 0], "in"), (hit + 6, [0, 0, 0])]
    m.body(pos + [(end, [0, 0, 0])], rot + [(end, [0, 0, 0])])
    for leg, mine in (("1R", hits[0::2]), ("1L", hits[1::2])):
        if mine:
            m.legs[leg] = going(leg, mine, end)
    jaw, nod = [(0, [0, 0, 0])], [(0, [0, 0, 0])]
    for hit in hits:
        jaw += [(hit - 5, [3, 0, 0]), (hit, [15, 0, 0], "in"), (hit + 9, [4, 0, 0])]
        nod += [(hit - 4, [-3, 0, 0]), (hit + 1, [6, 0, 0], "in"), (hit + 10, [0, 0, 0])]
    m.turn("jaw", *jaw, (end, [0, 0, 0]))
    m.turn("top", *nod, (end, [0, 0, 0]))
    return m


def sweeping(n):
    """How far round it is (degrees to its own side of straight ahead) from tick to tick of a sweep."""
    t0, long = SWEEP["starts"][n], SWEEP["long"]
    return track([(t0, [SWEEP["from"]]), (t0 + long, [SWEEP["to"]], "soft")])


def sweep(times):
    """He crouches, stretches a front leg out along the ground, and mows with it. One, two or three times."""
    starts = SWEEP["starts"][:times]
    end = starts[-1] + SWEEP["long"] + SWEEP["rest"]
    m = Move(end)
    pos, rot, top, jaw = [(0, [0, 0, 0])], [(0, [0, 0, 0])], [(0, [0, 0, 0])], [(0, [0, 0, 0])]
    paths = {"1R": [], "1L": []}
    long, far = SWEEP["long"], SWEEP["reach"]
    for n, t0 in enumerate(starts):
        s = 1 if n % 2 == 0 else -1
        pos += [(t0 - 9, [0, -3.8, 1.5]), (t0, SWEEP["body"]), (t0 + long, SWEEP["body"]), (t0 + long + 6, [0, -4, 0])]
        rot += [(t0 - 9, [0, 16 * s, 0]), (t0, [0, 18 * s, 0]), (t0 + long, [0, -16 * s, 0]), (t0 + long + 6, [0, -12 * s, 0])]
        top += [(t0 - 9, [0, -10 * s, 0]), (t0, [0, -14 * s, 0]), (t0 + long, [0, 13 * s, 0]), (t0 + long + 6, [0, 8 * s, 0])]
        jaw += [(t0 - 2, [2, 0, 0]), (t0 + 4, [16, 0, 0]), (t0 + long + 6, [4, 0, 0])]
        paths["1R" if s > 0 else "1L"].append((t0, n))
    m.body(pos + [(end, [0, 0, 0])], rot + [(end, [0, 0, 0])])
    m.turn("top", *top, (end, [0, 0, 0]))
    m.turn("jaw", *jaw, (end, [0, 0, 0]))
    for leg, mine in paths.items():
        if not mine:
            continue
        s = 1 if leg[1] == "R" else -1

        def where(t, mine=mine, s=s, leg=leg):
            for t0, n in mine:
                if t < t0 - 26 or t > t0 + long + 20:
                    continue
                hip = HIPS[leg] * [1, 0, 1]
                if t <= t0:                                 # (up, out and back)
                    k = ease("soft", (t - t0 + 26) / 26)
                    a = around(hip, s * SWEEP["from"], 30 + (far - 30) * k, 0.6 + 11 * math.sin(math.pi * k) ** 0.8)
                    return FEET[leg] + (a - FEET[leg]) * ease("soft", min(1, (t - t0 + 26) / 17))
                if t <= t0 + long:
                    return around(hip, s * float(sweeping(n)(t)[0]), far, 0.6)
                k = ease("soft", (t - t0 - long) / 20)
                a = around(hip, s * SWEEP["to"], far, 0.6)
                return a + (FEET[leg] - a) * k + np.array([0, 9 * math.sin(math.pi * k), 0])
            return FEET[leg]
        m.feet[leg] = where
        m.up[leg] = [(t0 - 26, t0 + long + 20) for t0, _ in mine]
    return m


def quake(times):
    """He rears, and comes down on his front claws. A ring runs out through the ground from under him each time."""
    hits = QUAKE["hits"][:times]
    end = hits[-1] + QUAKE["rest"]
    m = Move(end)
    pos, rot, jaw = [(0, [0, 0, 0])], [(0, [0, 0, 0])], [(0, [0, 0, 0])]
    feet = {leg: [(0, off(leg))] for leg in ("1R", "1L")}
    for n, hit in enumerate(hits):
        pos += [(hit - 6, [0, 5.0, 4.0]), (hit, [0, -4.2, -1.0], "in"), (hit + 5, [0, -3.8, -1.0]), (hit + 12, [0, -0.5, 0])]
        rot += [(hit - 6, [-20, 0, 0]), (hit, [5, 0, 0], "in"), (hit + 5, [4, 0, 0]), (hit + 12, [0, 0, 0])]
        jaw += [(hit - 6, [20, 0, 0]), (hit + 2, [4, 0, 0], "in")]
        for leg in feet:
            last = feet[leg][-1][0]
            if hit - 22 > last:
                feet[leg].append((hit - 22, off(leg)))
            feet[leg] += [(hit - 9, off(leg, -3, 25, -7)), (hit - 5, off(leg, -3, 27, -6)), (hit, off(leg, -2, 0, -4), "in"), (hit + 6, off(leg, -2, 0, -4)), (hit + 12, off(leg, -1, 3, -2)), (hit + 16, off(leg))]
    for leg in feet:
        # (only what's in order of time)
        kept = [feet[leg][0]]
        for f in feet[leg][1:]:
            if f[0] > kept[-1][0]:
                kept.append(f)
        m.step(leg, *kept, to=[(hit - 23, hit + 18) for hit in hits])
    m.body(pos + [(end, [0, 0, 0])], rot + [(end, [0, 0, 0])])
    m.turn("jaw", *jaw, (end, [0, 0, 0]))
    m.turn("top", *sum(([(hit - 6, [-6, 0, 0]), (hit + 1, [9, 0, 0], "in"), (hit + 12, [0, 0, 0])] for hit in hits), [(0, [0, 0, 0])]), (end, [0, 0, 0]))
    return m


FIRE = "(q.anim_time > %.2f && q.anim_time < %.2f ? 1 : 0)"


def spun(m, begin, full, slow, end, much, start=0.0):
    """His barrels spin: up to so many degrees a tick, and down again."""
    def angle(t):
        if t <= begin:
            return 0.0
        a = min(t, full) - begin
        v = 0.5 * much * a * a / (full - begin)
        if t > full:
            v += much * (min(t, slow) - full)
        if t > slow:
            k = min(t, end) - slow
            v += much * k - 0.5 * much * k * k / (end - slow)
        return v
    last = angle(end)
    # (it ends at a sixth of a round, where it began)
    fix = round(last / 60) * 60 / last
    for side, s in (("R", 1), ("L", -1)):
        m.bones.setdefault("barrels" + side, {})["rotation"] = lambda t, s=s: np.array([0, 0, s * angle(t) * fix])


def kicking(m, fire, stop):
    """His guns kick as they fire."""
    for side, late in (("R", 0), ("L", 90)):
        m.said["gun" + side] = {"position": [0, 0, "%s * (0.55 + 0.4 * math.sin(q.anim_time * 2650 + %d))" % (FIRE % (secs(fire), secs(stop)), late)]}


def flashes(m, fire, stop):
    on = FIRE % (secs(fire), secs(stop))
    for side, late in (("R", 0), ("L", 90)):
        f = "%s * (0.55 + 0.65 * math.abs(math.sin(q.anim_time * 1777 + %d)))" % (on, late)
        m.said["flash" + side] = {"scale": [f, f, "%s * (0.5 + 0.8 * math.abs(math.sin(q.anim_time * 1391 + %d)))" % (on, late)], "rotation": [0, 0, "q.anim_time * 2300"]}


def guns():
    """His barrels spin up, and he sweeps whoever it is with both of them."""
    fire, stop, end = GUNS["fire"], GUNS["stop"], GUNS["end"]
    m = Move(end)
    m.body([(0, [0, 0, 0]), (fire - 6, [0, -1.8, -0.5]), (fire + 2, [0, -1.8, 0.7], "out"), (stop, [0, -1.8, 0.7]), (end, [0, 0, 0])],
           [(0, [0, 0, 0]), (fire - 6, [2.5, 0, 0]), (fire + 2, [-1, 0, 0]), (stop, [-1, 0, 0]), (end, [0, 0, 0])])
    m.tremble(0.12, fire, stop)
    spun(m, 2, fire - 2, stop, end, GUNS["spin"])
    kicking(m, fire, stop)
    m.turn("jaw", (0, [0, 0, 0]), (fire, [14, 0, 0]), (stop, [12, 0, 0]), (end, [0, 0, 0]))
    flashes(m, fire, stop)
    return m


def rockets():
    """His pods tip back, and the rockets leave them, one from the right, one from the left."""
    first, every, most = ROCKETS["first"], ROCKETS["every"], ROCKETS["most"]
    end = first + every * most + ROCKETS["rest"]
    m = Move(end)
    last = first + every * (most - 1)
    m.body([(0, [0, 0, 0]), (first - 4, [0, -2.4, 0.5]), (last + 4, [0, -2.2, 0.5]), (end, [0, 0, 0])], [(0, [0, 0, 0]), (first - 4, [-4, 0, 0]), (last + 4, [-4, 0, 0]), (end, [0, 0, 0])])
    for side, odd in (("R", 0), ("L", 1)):
        kick, tip = [(0, [0, 0, 0]), (first - 6, [0, 0.5, 0])], [(0, [0, 0, 0]), (first - 6, [ROCKETS["tilt"], 0, 0])]
        for n in range(odd, most, 2):
            t = first + every * n
            kick += [(t - 0.5, [0, 0.5, 0]), (t + 1.5, [0, -0.35, 0.85], "out")]
            tip += [(t - 0.5, [ROCKETS["tilt"], 0, 0]), (t + 1.5, [ROCKETS["tilt"] - 5, 0, 0], "out")]
        m.move("pod" + side, *kick, (last + 6, [0, 0.5, 0]), (end - 2, [0, 0, 0]))
        m.turn("pod" + side, *tip, (last + 6, [ROCKETS["tilt"], 0, 0]), (end - 2, [0, 0, 0]))
    m.turn("jaw", (0, [0, 0, 0]), (first, [9, 0, 0]), (last, [9, 0, 0]), (end, [0, 0, 0]))
    return m


def glaring(m, charge, fire, stop):
    grow = "math.clamp((q.anim_time - %.2f) / %.2f, 0, 1)" % (secs(charge), secs(fire - charge))
    f = "(q.anim_time < %.2f ? %s * (0.75 + 0.2 * math.sin(q.anim_time * 2400)) : q.anim_time < %.2f ? 1.25 + 0.2 * math.sin(q.anim_time * 2900) : 0)" % (secs(fire), grow, secs(stop))
    m.said["glare"] = {"scale": [f, f, f], "rotation": [0, 0, "q.anim_time * 140"]}


def laser():
    """His cannon gathers light, and lets it go."""
    charge, fire, stop, end = (LASER_AT[k] for k in ("charge", "fire", "stop", "end"))
    m = Move(end)
    m.body([(0, [0, 0, 0]), (charge + 10, [0, -2.2, 0.4]), (fire - 1, [0, -2.8, -0.8]), (fire + 2, [0, -2.2, 1.6], "out"), (stop, [0, -2.2, 1.4]), (end, [0, 0, 0])],
           [(0, [0, 0, 0]), (fire - 1, [3, 0, 0]), (fire + 2, [-3, 0, 0], "out"), (stop, [-2.5, 0, 0]), (end, [0, 0, 0])])
    m.tremble(0.14, charge + 8, stop)
    m.move("laser", (0, [0, 0, 0]), (charge + 8, [0, 0.8, -1.2]), (fire - 1, [0, 0.8, -1.2]), (fire + 2, [0, 0.8, 1.2], "out"), (stop, [0, 0.8, 0.9]), (end - 4, [0, 0, 0]))
    m.both("turn", "lobe", (0, [0, 0, 0]), (fire - 2, [0, 0, 3.5]), (fire + 3, [0, 0, 1]), (stop, [0, 0, 1.5]), (end, [0, 0, 0]))
    m.turn("jaw", (0, [0, 0, 0]), (fire - 3, [4, 0, 0]), (fire + 2, [20, 0, 0], "out"), (stop, [17, 0, 0]), (end, [0, 0, 0]))
    glaring(m, charge, fire, stop)
    return m


def ram():
    """He crouches back, paws the ground, and runs at them with his head down (till he hits something, or the script has had enough)."""
    go, end, c = RAM["go"], RAM["end"], RAM["cycle"]
    m = Move(end)
    gait(m, go, c, RAM["speed"] * c / 2, 3.4, grow=5)
    run = lambda t: 2 * math.pi * (t - go) / c  # noqa: E731
    back = track([(0, [0, 0, 0]), (18, [0, -3.4, 5.0]), (go - 3, [0, -4.0, 6.0]), (go + 4, [0, -2.4, -2.5], "out"), (end, [0, -2.4, -2.5])])
    nose = track([(0, [0, 0, 0]), (18, [7, 0, 0]), (go - 3, [9, 0, 0]), (go + 4, [8, 0, 0]), (end, [8, 0, 0])])
    m.pos = lambda t: back(t) + (np.array([0.3 * math.sin(run(t)), 0.6 * math.cos(2 * run(t)), 0]) if t > go + 2 else 0)
    m.rot = lambda t: nose(t) + (np.array([1.6 * math.sin(2 * run(t)), 1.2 * math.sin(run(t)), 2.0 * math.sin(run(t))]) if t > go + 2 else 0)
    # (he paws with his right front claw, twice)
    walked = m.feet["1R"]
    p = lambda t: go - 30 + t  # noqa: E731
    paw = track([(p(3), off("1R")), (p(8), off("1R", 0, 5, -5)), (p(12), off("1R", 0, 0.4, -4)), (p(16), off("1R", 0, 0.4, 4), "in"), (p(20), off("1R", 0, 5, -5)), (p(23), off("1R", 0, 0.4, -4)), (p(27), off("1R", 0, 0.4, 3), "in"), (p(29.5), off("1R"))])
    m.feet["1R"] = lambda t: paw(t) if t < go else walked(t)
    m.up["1R"] = [(p(3), go)] + m.up["1R"]
    m.turn("jaw", (0, [0, 0, 0]), (go - 2, [6, 0, 0]), (go + 5, [24, 0, 0]), (end, [22, 0, 0]))
    m.turn("top", (0, [0, 0, 0]), (go - 3, [6, 0, 0]), (go + 5, [3, 0, 0]), (end, [3, 0, 0]))
    m.both("turn", "gun", (0, [0, 0, 0]), (go, [-14, 10, 0]), (end, [-14, 10, 0]))
    return m


def stun():
    """He's run into something: his legs give, his head hangs, and it's a while till he's himself again."""
    down, up, end = STUN_AT["down"], STUN_AT["up"], STUN_AT["end"]
    m = Move(end, paced=False)
    low = [0, -6.6, 1.5]
    dizzy = lambda t, much: min(1, max(0, (t - 26) / 20), max(0, (up - t) / 14)) * much  # noqa: E731
    fall = track([(0, [0, 0.5, -1]), (down, low, "in"), (down + 5, [0, -5.2, 2], "out"), (down + 11, low), (up, low), (end - 4, [0, 0.4, 0]), (end, [0, 0, 0])])
    lean = track([(0, [-7, 0, 0]), (down, [6, 0, -6], "in"), (down + 5, [3, 0, -3], "out"), (down + 11, [5, 0, -6]), (up, [5, 0, -5]), (end - 4, [-2, 0, 0]), (end, [0, 0, 0])])
    m.pos = lambda t: fall(t) + np.array([0, 0.25 * math.sin(t * 0.16), 0]) * dizzy(t, 1)
    m.rot = lambda t: lean(t) + np.array([1.2 * math.sin(t * 0.13), 1.5 * math.sin(t * 0.08), 1.8 * math.cos(t * 0.08)]) * dizzy(t, 1)
    m.bones["top"] = {"rotation": lambda t: track([(0, [-8, 0, 0]), (down, [11, 0, -5], "in"), (up, [8, 0, -4]), (end - 4, [-4, 0, 0]), (end, [0, 0, 0])])(t) + np.array([2 * math.cos(t * 0.09), 7 * math.sin(t * 0.09), 2.5 * math.sin(t * 0.09)]) * dizzy(t, 1)}
    m.turn("jaw", (0, [22, 0, 0]), (down, [6, 0, 0], "in"), (down + 8, [19, 0, 0]), (up, [17, 0, 0]), (end - 6, [0, 0, 0]))
    m.both("turn", "gun", (0, [0, 0, 0]), (down, [16, 0, 0], "in"), (down + 6, [11, 0, 0]), (up, [13, 0, 0]), (end - 4, [0, 0, 0]))
    m.both("turn", "brow", (0, [0, 0, 0]), (down, [0, 0, 21]), (up, [0, 0, 21]), (end - 6, [0, 0, 0]))
    m.turn("laser", (0, [0, 0, 0]), (down, [14, 0, 0], "in"), (up, [12, -9, 0]), (end - 4, [0, 0, 0]))
    m.both("turn", "pod", (0, [0, 0, 0]), (down, [9, 0, 4], "in"), (up, [8, 0, 4]), (end - 4, [0, 0, 0]))
    return m


def rain():
    """The two halves of his brain come apart, and he spits blight up out of it."""
    first, every, most = RAIN["first"], RAIN["every"], RAIN["most"]
    last = first + every * (most - 1)
    end = last + every + RAIN["rest"]
    m = Move(end)
    pos, size, wide = [(0, [0, 0, 0]), (first - 3, [0, -4.6, 0])], [(0, 1.0), (first - 4, [1.05, 1.02, 1.05])], [(0, [0, 0, 0]), (first - 4, [0, 0, 7])]
    for n in range(most):
        t = first + every * n
        pos += [(t, [0, -4.6, 0]), (t + 1.5, [0, -5.6, 0], "out")]
        size += [(t - 0.5, [1.09, 1.03, 1.06]), (t + 1.5, [0.95, 1.0, 0.97], "out")]
        wide += [(t - 0.5, [0, 0, 7]), (t + 1.5, [0, 0, 11], "out")]
    m.body(pos + [(last + every, [0, -4.4, 0]), (end, [0, 0, 0])], [(0, [0, 0, 0]), (first - 3, [-7, 0, 0]), (last + every, [-7, 0, 0]), (end, [0, 0, 0])])
    m.both("size", "lobe", *size, (last + every, 1.0), (end, 1.0))
    m.both("turn", "lobe", *wide, (last + every, [0, 0, 7]), (end - 3, [0, 0, 0]))
    m.move("laser", (0, [0, 0, 0]), (first - 4, [0, 2.5, 4]), (last + every, [0, 2.5, 4]), (end - 2, [0, 0, 0]))
    m.turn("jaw", (0, [0, 0, 0]), (first - 4, [10, 0, 0]), (last, [12, 0, 0]), (end, [0, 0, 0]))
    return m


def crush():
    """His mind takes hold of them: it lifts them up, and throws them down."""
    mark, lift, slam, end = (CRUSH[k] for k in ("mark", "lift", "slam", "end"))
    m = Move(end, paced=False)
    m.tremble(0.16, mark + 6, slam - 3, grows=True)
    m.body([(0, [0, 0, 0]), (mark + 8, [0, -2, 1]), (lift, [0, 3.6, 0.5]), (slam - 4, [0, 5.0, 1.0]), (slam, [0, -3.2, -1], "in"), (slam + 6, [0, -2.6, -1]), (end, [0, 0, 0])], [(0, [0, 0, 0]), (mark + 8, [5, 0, 0]), (lift, [-9, 0, 0]), (slam - 4, [-13, 0, 0]), (slam, [6, 0, 0], "in"), (end, [0, 0, 0])])
    throb = [(0, 1.0)] + [(mark + 3 * n, 1.0 + (0.02 + 0.006 * n) * (1 if n % 2 else -0.2)) for n in range(1, (slam - mark) // 3)] + [(slam, 0.96, "in"), (end, 1.0)]
    m.both("size", "lobe", *throb)
    m.both("turn", "brow", (0, [0, 0, 0]), (lift - 8, [0, 0, -9]), (slam - 4, [0, 0, 11]), (slam, [0, 0, -9], "in"), (end, [0, 0, 0]))
    m.both("size", "eye", (0, 1.0), (lift - 6, [1.0, 0.7, 1.0]), (lift, [1.08, 1.2, 1.0]), (slam, [1.08, 1.2, 1.0]), (end, 1.0))
    m.turn("jaw", (0, [0, 0, 0]), (lift, [5, 0, 0]), (slam - 4, [8, 0, 0]), (slam, [22, 0, 0], "in"), (end, [0, 0, 0]))
    # (his front claws go up with them)
    for leg in ("1R", "1L"):
        m.step(leg, (mark, off(leg)), (lift, off(leg, -1, 13, -5)), (slam - 4, off(leg, -1, 19, -5)), (slam, off(leg, 0, 0, -2), "in"), (slam + 6, off(leg, 0, 0, -2)), (slam + 10, off(leg, 0, 2, -1)), (slam + 14, off(leg)), to=[(mark, slam + 15)])
    return m


def roaring(m, at, stop, end, lead):
    """Up on his four back legs, his front claws in the air, his mouth wide open."""
    for leg, late in (("1R", 0), ("1L", 3)):
        wave = [(at + 6 + 6 * n + late, off(leg, 3 if n % 2 else -2, 19 if n % 2 else 15, -8)) for n in range((stop - at - 12) // 6)]
        m.step(leg, (lead, off(leg)), (at, off(leg, 1, 17, -7)), *wave, (stop + 4, off(leg, 0, 0, 0), "in"), to=[(lead, stop + 5)])
    m.both("turn", "brow", (lead, [0, 0, 0]), (at, [0, 0, -7]), (stop, [0, 0, -7]), (end, [0, 0, 0]))
    m.both("turn", "gun", (lead, [0, 0, 0]), (at, [-16, 14, 0]), (stop, [-16, 14, 0]), (end, [0, 0, 0]))
    m.both("turn", "lobe", (lead, [0, 0, 0]), (at, [0, 0, 4]), (stop, [0, 0, 4]), (end, [0, 0, 0]))
    m.turn("jaw", (lead, [0, 0, 0]), (at, [27, 0, 0], "out"), *((at + 3 * n, [29 if n % 2 else 23, 0, 0]) for n in range(1, (stop - at) // 3)), (stop, [24, 0, 0]), (end, [0, 0, 0]))
    m.turn("top", (lead, [0, 0, 0]), (at - 4, [7, 0, 0]), (at, [-9, 0, 0], "out"), *((at + 4 * n, [-8, 3 if n % 2 else -3, 1.5 if n % 2 else -1.5]) for n in range(1, (stop - at) // 4)), (stop, [-8, 0, 0]), (end, [0, 0, 0]))
    m.tremble(0.2, at, stop)


def roar():
    at, end = ROAR["at"], ROAR["end"]
    m = Move(end)
    m.body([(0, [0, 0, 0]), (at - 5, [0, -3.6, 2]), (at, [0, 3.8, 1.5], "out"), (end - 14, [0, 3.4, 1.5]), (end - 9, [0, -2, 0], "in"), (end, [0, 0, 0])], [(0, [0, 0, 0]), (at - 5, [6, 0, 0]), (at, [-15, 0, 0], "out"), (end - 14, [-14, 0, 0]), (end - 9, [3, 0, 0], "in"), (end, [0, 0, 0])])
    roaring(m, at, end - 14, end, at - 6)
    return m


def storm():
    """All of it at once: he rises, his pods tip, his barrels spin, his cannon gathers, and he turns on the spot with everything firing. Then he has to cool down."""
    deploy, fire, stop, hot, cool, end = (STORM[k] for k in ("deploy", "fire", "stop", "hot", "cool", "end"))
    m = Move(end, paced=False)
    m.tremble(0.17, fire, stop)
    kicking(m, fire, stop)
    m.body([(0, [0, 0, 0]), (deploy, [0, -3.4, 0]), (fire - 4, [0, 5.0, 0]), (stop, [0, 5.0, 0]), (hot + 6, [0, -5.8, 0], "in"), (hot + 12, [0, -5.2, 0]), (cool, [0, -5.4, 0]), (end, [0, 0, 0])], [(0, [0, 0, 0]), (stop, [0, 0, 0]), (hot + 6, [6, 0, 3], "in"), (cool, [5, 0, 3]), (end, [0, 0, 0])])
    m.turn("top", (0, [0, 0, 0]), (fire, [0, 0, 0]), (stop, [0, 360 * STORM["turns"], 0], "line"), (hot + 6, [9, 360 * STORM["turns"], -3], "in"), (cool, [8, 360 * STORM["turns"], -3]), (end, [0, 360 * STORM["turns"], 0]))
    spun(m, deploy, fire - 2, stop, hot + 20, GUNS["spin"])
    flashes(m, fire, stop)
    glaring(m, deploy, fire, stop)
    m.both("turn", "pod", (0, [0, 0, 0]), (deploy, [0, 0, 0]), (fire - 6, [ROCKETS["tilt"] - 14, 0, 0]), (stop, [ROCKETS["tilt"] - 14, 0, 0]), (hot + 8, [8, 0, 0], "in"), (cool, [6, 0, 0]), (end, [0, 0, 0]))
    m.both("turn", "gun", (0, [0, 0, 0]), (stop, [0, 0, 0]), (hot + 8, [13, 0, 0], "in"), (cool, [11, 0, 0]), (end, [0, 0, 0]))
    m.turn("laser", (0, [0, 0, 0]), (stop, [0, 0, 0]), (hot + 8, [12, 0, 0], "in"), (cool, [10, 0, 0]), (end, [0, 0, 0]))
    m.both("turn", "lobe", (0, [0, 0, 0]), (deploy, [0, 0, 0]), (fire, [0, 0, 6]), (stop, [0, 0, 6]), (hot + 6, [0, 0, 1]), (end, [0, 0, 0]))
    m.turn("jaw", (0, [0, 0, 0]), (deploy, [4, 0, 0]), (fire, [25, 0, 0]), (stop, [25, 0, 0]), (hot + 8, [11, 0, 0]), (cool, [9, 0, 0]), (end, [0, 0, 0]))
    return m


def arrive():
    """Down out of the sky, onto his claws; and then he lets them know who's there."""
    seen, land, at, end = (ARRIVE[k] for k in ("seen", "land", "roar", "end"))
    m = Move(end, paced=False)
    m.move("root", (0, [0, ARRIVE["from"], 0]), (seen, [0, ARRIVE["from"], 0]), (land, [0, 0, 0], "in"))
    m.body([(0, [0, 0, 0]), (land - 1, [0, 1.5, 0]), (land + 4, [0, -8.2, 0], "out"), (land + 12, [0, -7.4, 0]), (at - 8, [0, -2, 1]), (at, [0, 3.8, 1.5], "out"), (end - 14, [0, 3.4, 1.5]), (end - 9, [0, -2, 0], "in"), (end, [0, 0, 0])], [(0, [-6, 0, 0]), (land - 1, [-4, 0, 0]), (land + 4, [3, 0, 0], "out"), (at - 8, [6, 0, 0]), (at, [-15, 0, 0], "out"), (end - 14, [-14, 0, 0]), (end - 9, [3, 0, 0], "in"), (end, [0, 0, 0])])
    roaring(m, at, end - 14, end, at - 8)
    # (his legs drawn up as he falls)
    for leg in SIX:
        air = [(0, off(leg, 0, 9, 0, wide=0.8)), (land - 6, off(leg, 0, 8, 0, wide=0.84)), (land, off(leg), "in")]
        if leg in m.feet:
            after = m.feet[leg]
            fall = track(air)
            m.feet[leg] = lambda t, fall=fall, after=after: fall(t) if t <= land else after(t)
            m.up[leg] = [(-1, land)] + m.up[leg]
        else:
            m.step(leg, *air, to=[(-1, land)])
    return m


def shift():
    """What's under his armour changes: he sinks, shakes, and it bursts out of him."""
    burst, end = SHIFT["burst"], SHIFT["end"]
    m = Move(end, paced=False)
    m.body([(0, [0, 0, 0]), (10, [0, -5.6, 0]), (burst - 4, [0, -6.6, 0]), (burst, [0, 5.4, 0], "in"), (end - 20, [0, 4.6, 0]), (end, [0, 0, 0])],
           [(0, [0, 0, 0]), (10, [9, 0, 0]), (burst - 4, [12, 0, 0]), (burst, [-12, 0, 0], "in"), (end - 20, [-10, 0, 0]), (end, [0, 0, 0])])
    m.tremble(0.45, 8, end - 20, grows=False)
    m.both("size", "lobe", (0, 1.0), (12, 0.97), (burst - 3, 1.1), (burst + 1, 1.16, "in"), (burst + 8, 1.0), (end, 1.0))
    m.both("turn", "lobe", (0, [0, 0, 0]), (burst - 3, [0, 0, 1]), (burst, [0, 0, 10], "in"), (burst + 12, [0, 0, 3]), (end, [0, 0, 0]))
    m.turn("jaw", (0, [0, 0, 0]), (burst - 3, [3, 0, 0]), (burst, [28, 0, 0], "in"), (end - 20, [24, 0, 0]), (end, [0, 0, 0]))
    m.both("turn", "gun", (0, [0, 0, 0]), (12, [12, 0, 0]), (burst - 3, [14, 0, 0]), (burst, [-18, 18, 0], "in"), (end - 20, [-14, 14, 0]), (end, [0, 0, 0]))
    m.both("turn", "pod", (0, [0, 0, 0]), (burst - 3, [6, 0, 0]), (burst, [-24, 0, 0], "in"), (end - 16, [0, 0, 0]))
    return m


def death():
    """His corpse: his legs give way one after another, his brain swells and swells and bursts, and what's left of him sinks down."""
    legs, down, swell, burst, still, end = (DEATH[k] for k in ("legs", "down", "swell", "burst", "still", "end"))
    m = Move(end, paced=False)
    low = [0, -8.4, 0]
    m.tremble(0.3, swell, burst, grows=True)
    m.body([(0, [0, 0, 0]), (6, [0, 2.4, 2]), (legs[0], [-1, -1.5, 0], "in"), (legs[1] - 4, [-0.5, -1, 0]), (legs[1], [1, -3.4, 1], "in"), (legs[2] - 4, [0.5, -3, 0.5]), (legs[2], [-1, -5, -0.5], "in"),
            (legs[3] - 4, [0, -4.4, 0]), (legs[3], [0, -6.4, 0], "in"), (down, low, "in"), (down + 4, [0, -7.6, 0], "out"), (down + 9, low), (burst, low), (burst + 3, [0, -8.8, 0], "out"), (end, [0, -8.8, 0])],
           [(0, [0, 0, 0]), (6, [-9, 0, 0]), (legs[0], [6, 0, -7], "in"), (legs[1] - 4, [4, 0, -5]), (legs[1], [-3, 0, 7], "in"), (legs[2] - 4, [-2, 0, 5]), (legs[2], [7, 0, -4], "in"), (legs[3] - 4, [5, 0, -3]),
            (legs[3], [2, 0, 3], "in"), (down, [3, 0, -3], "in"), (end, [3, 0, -3])])
    # (they slide out from under him)
    for leg, t in (("1R", legs[0]), ("3L", legs[1]), ("1L", legs[2]), ("3R", legs[3]), ("2R", down - 2), ("2L", down)):
        m.step(leg, (t - 6, off(leg)), (t + 4, off(leg, 0, 0, 0, wide=1.13), "in"), to=[(t - 6, t + 4)])
    fall = lambda s: (burst + 14, [6, 0, 62 * s], "in")  # noqa: E731
    m.turn("top", (0, [0, 0, 0]), (6, [-12, 0, 0]), (legs[0], [9, 10, 0], "in"), (legs[1], [6, -12, 0], "in"), (legs[2], [10, 8, 0], "in"), (down, [9, 0, 0], "in"), (burst - 1, [6, 0, 0]), (burst + 3, [13, 0, 0], "out"), (end, [13, 0, 0]))
    pulse = [(0, 1.0), (swell, 1.0)]
    t, gap = swell + 8, 15.0                                # (each beat bigger than the last, and sooner after it)
    for n in range(20):
        if t > burst - 6:
            break
        pulse += [(t, 1.03 + 0.012 * n), (t + gap * 0.4, 1.0 + 0.009 * n)]
        t, gap = t + gap, max(4.0, gap * 0.86)
    m.both("size", "lobe", *pulse, (burst - 1, 1.2), (burst + 2, 1.0, "out"), (end, 1.0))
    m.both("turn", "lobe", (0, [0, 0, 0]), (burst - 1, [0, 0, 4]), (burst + 3, [-4, 0, 26], "out"), fall(1), (burst + 19, [6, 0, 57], "out"), (burst + 24, [6, 0, 62], "in"), (end, [6, 0, 62]))
    m.both("move", "lobe", (0, [0, 0, 0]), (burst - 1, [0, 0, 0]), (burst + 3, [-3, 5, 0], "out"), (burst + 14, [-9, -4.5, -1], "in"), (end, [-9, -4.5, -1]))
    m.turn("jaw", (0, [0, 0, 0]), (6, [28, 0, 0]), (down, [8, 0, 0]), (swell, [12, 0, 0]), (burst, [30, 0, 0]), (burst + 10, [34, 0, 0]), (end, [34, 0, 0]))
    m.size("cleft", (0, [1, 1, 1]), (burst, [1, 1, 1]), (burst + 6, [1, 0.12, 1], "out"), (end, [1, 0.12, 1]))
    m.both("turn", "gun", (0, [0, 0, 0]), (down, [10, 0, 0], "in"), (down + 6, [6, 0, 0]), (burst, [9, 0, 0]), (burst + 4, [2, 0, 4], "out"), (burst + 16, [30, 0, 24], "in"), (end, [30, 0, 24]))
    m.both("move", "gun", (0, [0, 0, 0]), (burst, [0, 0, 0]), (burst + 4, [-2, 1.5, 0], "out"), (burst + 16, [-4.5, -8.5, -1], "in"), (end, [-4.5, -8.5, -1]))
    m.both("turn", "seat", (0, [0, 0, 0]), (burst, [0, 0, 0]), (burst + 15, [20, 0, 80], "in"), (end, [20, 0, 80]))
    m.both("move", "seat", (0, [0, 0, 0]), (burst, [0, 0, 0]), (burst + 4, [-2, 4, 0], "out"), (burst + 15, [-6, -13, 0], "in"), (end, [-6, -13, 0]))
    m.turn("seat", (0, [0, 0, 0]), (burst, [0, 0, 0]), (burst + 15, [22, 18, 0], "in"), (end, [22, 18, 0]))
    m.move("seat", (0, [0, 0, 0]), (burst, [0, 0, 0]), (burst + 4, [0, 5, 0], "out"), (burst + 15, [0, -12, 0], "in"), (end, [0, -12, 0]))
    m.both("turn", "pod", (0, [0, 0, 0]), (down, [6, 0, 0], "in"), (burst, [8, 0, 0]), (burst + 5, [-14, 0, 18], "out"), (burst + 18, [16, 0, 58], "in"), (end, [16, 0, 58]))
    m.both("move", "pod", (0, [0, 0, 0]), (burst, [0, 0, 0]), (burst + 5, [-3, 5, 1], "out"), (burst + 18, [-7, -12, 1], "in"), (end, [-7, -12, 1]))
    m.turn("laser", (0, [0, 0, 0]), (down, [10, 0, 0], "in"), (burst, [12, 0, 0]), (burst + 4, [-20, 14, 0], "out"), (burst + 16, [30, 32, 0], "in"), (end, [30, 32, 0]))
    m.move("laser", (0, [0, 0, 0]), (burst, [0, 0, 0]), (burst + 4, [0, 7, 0], "out"), (burst + 16, [0, -11, -2], "in"), (end, [0, -11, -2]))
    m.both("turn", "brow", (0, [0, 0, 0]), (6, [0, 0, 20]), (burst, [0, 0, 24]), (end, [0, 0, 24]))
    for b in ("flashR", "flashL", "glare"):
        m.said[b] = {"scale": 0.0}
    return m


# =============================================================================
# what flies
# =============================================================================
def flights():
    P, T, R = "q.property('zt:pitch')", "q.property('zt:thick') / 10.0", "q.property('zt:reach') / 16.0"
    wave = lambda f, much: "%s * (1 + math.sin(q.life_time * %d) * %.2f)" % (T, f, much)  # noqa: E731
    lens = [0, 0, -(-LENS[2] + 1.4)]
    return {
        # (its nose where it's going: the script says which way that is)
        "animation.zt.osma_rocket.fly": {"loop": True, "bones": {
            "all": {"rotation": [P, "q.property('zt:yaw') - q.body_y_rotation", 0]}, "rocket": {"rotation": [0, 0, "q.life_time * 420"]},
            "flame": {"scale": [1, 1, "0.8 + math.abs(math.sin(q.life_time * 2100)) * 0.7"]}}},
        # (it's put over his middle, and begins at his lens: so it goes round with him)
        "animation.zt.osma_laser.shine": {"loop": True, "bones": {
            "all": {"rotation": [P, 0, 0]},
            "beam": {"position": lens, "scale": [T, T, R], "rotation": [0, 0, "q.life_time * 300"]},
            "mid": {"position": lens, "scale": [wave(1500, 0.1), wave(1500, 0.1), R], "rotation": [0, 0, "-q.life_time * 180"]},
            "wide": {"position": lens, "scale": [wave(1100, 0.14), wave(1100, 0.14), R], "rotation": [0, 0, "q.life_time * 90"]}}},
        "animation.zt.blight_glob.tumble": {"loop": True, "bones": {"all": {
            "rotation": ["q.life_time * 230", "q.life_time * 170", 0], "scale": ["1.0 + math.sin(q.life_time * 900) * 0.09", "1.0 - math.sin(q.life_time * 900) * 0.09", "1.0 + math.sin(q.life_time * 900 + 120) * 0.08"]}}},
        # (it spreads, lies there and shivers, and dries up as the script says: zt:left is how much there's left of it)
        "animation.zt.blight_pool.lie": {"loop": True, "bones": {"all": {
            "scale": ["math.min(1, q.life_time * 3.4) * v.left * (1 + math.sin(q.life_time * 210) * 0.025)", "1.0", "math.min(1, q.life_time * 3.4) * v.left * (1 + math.sin(q.life_time * 170 + 90) * 0.025)"]}}},
    }


# =============================================================================
# all of it
# =============================================================================
def moves():
    out = {"idle": idle(), "walk": walk(), "turn_right": turning(1), "turn_left": turning(-1), "guns": guns(), "rockets": rockets(), "laser": laser(), "ram": ram(), "stun": stun(),
           "rain": rain(), "crush": crush(), "roar": roar(), "storm": storm(), "arrive": arrive(), "shift": shift(), "death": death()}
    for name, how in (("impale", impale), ("sweep", sweep), ("quake", quake)):
        for n in (1, 2, 3):
            out["%s%d" % (name, n)] = how(n)
    return out


def anims():
    out = {A + "alive": alive(), A + "aim": aiming()}
    for name, m in moves().items():
        out[A + name] = m.bake(name)
    return out


def controllers():
    """What he's doing (v.act), or else whether he stands, walks or turns (v.go)."""
    acts = [{n: "v.act == %d" % k} for k, n in ACTS.items()]
    going_ = {"stand": ("idle", 0), "walk": ("walk", 1), "right": ("turn_right", 2), "left": ("turn_left", 3)}
    # (he comes down out of the sky: so he isn't to be seen standing there for even a moment before that)
    states = {"begin": {"transitions": [{"arrive": "v.act == 13"}, {"stand": "1.0"}]}}
    for name, (anim, k) in going_.items():
        states[name] = {"animations": [anim], "transitions": acts + [{other: "v.act == 0 && v.go == %d" % j} for other, (_, j) in going_.items() if j != k], "blend_transition": 0.3}
    for k, n in ACTS.items():
        which = [{"%s%d" % (n, p + 1): "v.phase == %d" % p} for p in range(3)] if n in BY_PHASE else [n]
        # (after his storm he's gone round twice, and his barrels many times: they mustn't wind back)
        states[n] = {"animations": which, "transitions": [{"stand": "v.act != %d" % k}], "blend_transition": {"storm": 0.0, "guns": 0.0, "arrive": 0.0, "stun": 0.15, "ram": 0.3}.get(n, 0.25)}
    return {"controller.animation.zt.osmatron": {"initial_state": "begin", "states": states}}


# =============================================================================
# what the script has to know
# =============================================================================
def finder():
    """Where a point of a bone is in a pose, from the poses themselves: ahead of him, up, and to his right."""
    from gen_osmatron_art import boss
    from preview import sc
    bones = {b["name"].lower(): b for b in boss().g.json()["bones"]}

    def at(pose, bone, point):
        def m(name):
            b = bones[name]
            piv = to_preview(b.get("pivot", [0, 0, 0]))
            p = pose.get(name, {"rot": [0, 0, 0], "pos": [0, 0, 0], "scale": [1, 1, 1]})
            bind = b.get("rotation", [0, 0, 0])
            own = tr(to_preview(p["pos"])) @ tr(piv) @ bone_rot_matrix([bind[i] + p["rot"][i] for i in range(3)]) @ sc(p["scale"]) @ tr(-piv)
            return (m(b["parent"].lower()) if "parent" in b else np.eye(4)) @ own
        v = m(bone.lower()) @ np.append(to_preview(point), 1)
        return np.array([float(np.dot(v[:3], to_preview([0, 0, -1]))), float(v[1]), float(v[0])])
    return at


CALM = {"v.turn": 0, "v.aim": 0, "v.toe": 0, "v.beam": 0, "v.pace": 1, "v.pulse": 0, "v.blink": 0, "life_time": 0}


def shape(all_):
    from preview import pose_from_anims
    at = finder()

    def pose(name, tick, **more):
        return pose_from_anims([(all_[A + name], secs(tick))], {**CALM, "v.u_r": (more.get("v.far_r", 24) - 24) / 12, "v.u_l": (more.get("v.far_l", 24) - 24) / 12, **more})
    # a claw that goes for somebody comes down where they are: wherever that is, from either hip
    for leg, low, s, when in (("1R", "r", 1, IMPALE["hits"][0]), ("1L", "l", -1, IMPALE["hits"][1])):
        hip = HIPS[leg] + np.array(IMPALE["body"])
        for far in (IMPALE["near"], 18, 24, 30, IMPALE["far"]):
            for swing in (IMPALE["inner"], 0, 50, IMPALE["outer"]):
                p = pose("impale3", when, **{"v.far_" + low: far, "v.swing_" + low: swing * s})
                k = COXA + THIGH + TIP[0]
                got = at(p, "shin" + leg, [HIPS[leg][0] - s * k, HIPS[leg][1] + TIP[1], HIPS[leg][2]])
                want = around(hip, swing * s, far, 0)
                off_ = math.hypot(got[0] + want[2], got[2] + want[0])
                assert off_ < 0.6 and -2.2 < got[1] < 0.6, ("a claw misses", leg, far, swing, got, want)
    swept = [[round(float(sweeping(0)(SWEEP["starts"][0] + t)[0]), 1)] for t in range(SWEEP["long"] + 1)]
    return {
        "GUN": [-GUN[2], GUN[1], -GUN[0]], "MUZZLE": round(GUN[2] - MUZZLE[2], 2), "POD": [-POD[2], POD[1] + 3.5, -POD[0]], "TUBE": 5.0,
        "LENS": [round(-LASER[2], 2), LENS[1]], "LENS_OUT": round(LASER[2] - LENS[2], 2), "BRAIN": [0, 34], "MOUTH": [15, 19], "HIP": [-HIPS["1R"][2], -HIPS["1R"][0]],
        "FEET": [[round(-FEET[leg][2], 1), round(-FEET[leg][0], 1)] for leg in SIX], "WALK": WALK, "TURN": TURN, "IMPALE": IMPALE, "SWEEP": {**SWEEP, "path": [p[0] for p in swept]}, "QUAKE": QUAKE, "GUNS": GUNS, "ROCKETS": ROCKETS,
        "LASER": LASER_AT, "RAM": RAM, "STUN": STUN_AT, "RAIN": RAIN, "CRUSH": CRUSH, "ROAR": ROAR, "STORM": STORM, "ARRIVE": ARRIVE, "SHIFT": SHIFT, "DEATH": DEATH,
    }


ABOUT = {
    "GUN": "what his right gun goes up and down about, when his upper half looks straight ahead: blocks ahead, up, to his right (the left one's mirrored)", "MUZZLE": "from there to the ends of its barrels",
    "POD": "the middle of the mouths of his right pod", "TUBE": "how far out of it a rocket's first seen",
    "LENS": "what his cannon goes up and down about: ahead, up", "LENS_OUT": "from there to its lens", "BRAIN": "the top of his brain: ahead, up", "MOUTH": "his mouth: ahead, up",
    "HIP": "the hip of his right front leg: ahead, to his right", "FEET": "where his six claws stand: ahead, to his right",
    "WALK": "how he walks: ticks a round, and how far he comes in half of one", "TURN": "how he turns on the spot: ticks a round, and degrees in half of one",
    "IMPALE": "his claw comes down on these ticks (one, two or three of them, by his phase); it's made up its mind where so many before; how his body's moved then; how far from its hip it reaches, and how far round (degrees to its own side)",
    "SWEEP": "when his leg starts to mow, for how long, how far it reaches, and how far round it is tick by tick (degrees to its own side of straight ahead)", "QUAKE": "when he comes down", "GUNS": "from when to when his guns fire",
    "ROCKETS": "when the first rocket goes, how long after it each of the next", "LASER": "when his cannon starts to gather light, and from when to when the beam's there", "RAM": "when he's made up his mind which way, when he starts to run, and how fast (blocks a tick)",
    "STUN": "down, and up again", "RAIN": "when he spits", "CRUSH": "when he marks them, lifts them, throws them down", "ROAR": "", "STORM": "everything at once: from when to when, how many times round, and till when he has to cool down",
    "ARRIVE": "when he can be seen, lands, roars", "SHIFT": "when it bursts out of him", "DEATH": "his end",
}


def write_shape(data):
    lines = ["// Made by tools/gen_osmatron_anims.py from the way Osmatron moves: when things happen in what he does (ticks from its", "// start, at his first phase's pace), and where the parts of him are. Don't change it here.", ""]
    for k, v in data.items():
        if ABOUT[k]:
            lines.append("/** %s */" % (ABOUT[k][0].upper() + ABOUT[k][1:] + "."))
        lines.append("export const %s = %s;" % (k, json.dumps(v).replace('"', "") if isinstance(v, dict) else json.dumps(v)))
    with open(SHAPE, "w") as f:
        f.write("\n".join(lines) + "\n")


FAR = {"v.far_r": 30, "v.swing_r": 12, "v.far_l": 26, "v.swing_l": -20}
LOOKS = (("walk", 8, -40, 8), ("walk", 28, -40, 8), ("turn_right", 8, 0, 60), ("impale1", 28, -50, 8), ("impale1", 32, -50, 8), ("impale3", 57, -30, 10),
         ("sweep1", 30, 0, 50), ("sweep1", 36, 0, 50), ("sweep1", 42, -30, 14), ("quake1", 23, -50, 6), ("quake1", 29, -50, 6), ("guns", 50, -40, 8),
         ("rockets", 34, -40, 8), ("laser", 60, -50, 8), ("ram", 27, -70, 6), ("ram", 52, -60, 6), ("stun", 90, -35, 10), ("rain", 46, -35, 14),
         ("crush", 64, -35, 6), ("roar", 34, -35, 6), ("storm", 60, -35, 10), ("storm", 200, -35, 10), ("arrive", 30, -35, 4), ("arrive", 41, -35, 8),
         ("shift", 38, -35, 8), ("shift", 44, -35, 8), ("death", 40, -35, 8), ("death", 100, -35, 10), ("death", 204, -35, 10), ("death", 320, -35, 14))


def draw(job):
    from PIL import Image
    from preview import pose_from_anims, render
    n, (name, tick, yaw, pitch), all_ = job
    R = os.path.join(ROOT, "packs", "ZombieTitan_RP")
    ctx = {**CALM, **FAR, "v.u_r": (FAR["v.far_r"] - 24) / 12, "v.u_l": (FAR["v.far_l"] - 24) / 12}
    pose = pose_from_anims([(all_[A + name], secs(tick))], ctx)
    if name == "arrive" and tick < ARRIVE["land"]:
        pose["root"]["pos"] = [0, 0, 0]
    skin = 3 if name == "death" and tick > DEATH["burst"] else n % 3
    p = os.path.join(os.environ["LOOK"], "pose_%02d.png" % n)
    hidden = {"flashr", "flashl"} if name not in ("guns", "storm") else set()
    render(os.path.join(R, "models/entity/osmatron.geo.json"), os.path.join(R, "textures/entity/osmatron/osmatron_%d.png" % skin), p, pose, yaw=yaw, pitch=pitch, size=460,
           hidden=hidden | (set() if name in ("laser", "storm") and tick < 100 else {"glare"}), scale_px=4.6)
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
        w.save(os.path.join(os.environ["LOOK"], "poses_%d.png" % (page // 12)))


def dump(rel, data):
    """A line for each bone: there are too many frames for a line each."""
    def lay(v, depth):
        if depth and isinstance(v, dict) and v:
            pad = "\t" * (5 - depth)
            return "{\n%s\n%s}" % (",\n".join("%s%s: %s" % (pad, json.dumps(k), lay(x, depth - 1)) for k, x in v.items()), pad[1:])
        return json.dumps(v, separators=(",", ":"))
    path = os.path.join(ROOT, "packs", "ZombieTitan_RP", rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write(lay(data, 4) + "\n")


def main():
    all_ = anims()
    # (a phase's own cadence is in v.pace, and a leg's reach in v.u_r and v.u_l: osmatron's client file works them out)
    dump("animations/osmatron.animation.json", {"format_version": "1.8.0", "animations": {**all_, **flights()}})
    dump("animation_controllers/osmatron.animation_controllers.json", {"format_version": "1.10.0", "animation_controllers": controllers()})
    write_shape(shape(all_))
    frames = sum(len(c) if isinstance(c, dict) else 1 for a in all_.values() for b in a["bones"].values() for c in b.values())
    print("osmatron moves: %d animations, %d frames; the claw that slips most: %s" % (len(all_), frames, max(OFF.items(), key=lambda o: o[1][0])))
    if "--look" in sys.argv:
        look(all_)


if __name__ == "__main__":
    main()
