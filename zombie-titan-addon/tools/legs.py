"""Moves what goes on claws and is too big to be posed by hand (gen_osmatron_anims.py and gen_asmodeus_anims.py).

The legs aren't posed at all. A move says where the body goes and where the claws stand, and how each leg has to
bend for that is worked out for every tick (reach). So a claw that's on the ground stays where it is, whatever
the rest of him does, and is under him where he's been when he walks or turns.
"""
import json
import math
import os

import numpy as np

from preview import bone_rot_matrix, sc, to_preview, tr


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
# a leg
# =============================================================================
def reach(hip, foot, coxa, thigh, tip):
    """How a leg at his right has to bend to stand there: (its turn at the hip, the lift of its thigh, the bend of its knee), in degrees.
    (coxa: from the hip to where it goes up; thigh: from there to the knee; tip: the claw's point from there, along it and off it)"""
    dx, dy, dz = (b - a for a, b in zip(hip, foot))
    d = math.hypot(dx, dz) - coxa
    far, l2 = math.hypot(d, dy), math.hypot(*tip)
    far = min(far, thigh + l2 - 0.05)
    lift = math.atan2(dy, d) + math.acos(max(-1, min(1, (thigh ** 2 + far ** 2 - l2 ** 2) / (2 * thigh * far))))
    shin = math.atan2(dy - thigh * math.sin(lift), d - thigh * math.cos(lift)) - math.atan2(tip[1], tip[0])
    return math.degrees(math.atan2(dz, -dx)), math.degrees(lift), math.degrees(shin - lift)


def turned(p, deg):
    """A point turned about the upright through his middle, to his right."""
    a = math.radians(deg)
    return np.array([p[0] * math.cos(a) + p[2] * math.sin(a), p[1], -p[0] * math.sin(a) + p[2] * math.cos(a)])


def around(hip, deg, far, high):
    """The point so far from a hip, so many degrees to the right of straight ahead of it."""
    a = math.radians(deg)
    return np.array([hip[0] - math.sin(a) * far, high, hip[2] - math.cos(a) * far])


class Stand:
    """How he stands: LEGS (which, where its hip is, where its foot stands: those at his right), how long the parts of them are,
    what his body turns about, which of them step together, and which bones tremble when he does."""

    def __init__(self, legs, coxa, thigh, tip, pivot, together, trembles):
        self.coxa, self.thigh, self.tip, self.pivot, self.together, self.trembles = coxa, thigh, tip, pivot, together, trembles
        self.feet, self.hips = {}, {}
        for n, hip, foot in legs:
            for side, s in (("R", 1), ("L", -1)):
                self.feet[n + side] = np.array([foot[0] * s, foot[1], foot[2]], float)
                self.hips[n + side] = np.array([hip[0] * s, hip[1], hip[2]], float)
        self.all = tuple(self.feet)

    def reach(self, hip, foot):
        return reach(hip, foot, self.coxa, self.thigh, self.tip)

    def placed(self, pos, rot):
        """Where his body is, as what it does to a point of it (in the previewer's way of counting)."""
        piv = to_preview(self.pivot)
        return tr(to_preview(pos)) @ tr(piv) @ bone_rot_matrix(rot) @ tr(-piv)

    def bent(self, leg, foot, body):
        """How its joints have to turn from how they're modelled for its claw to be there: hip, thigh, shin."""
        p = (np.linalg.inv(body) @ np.append(to_preview(foot), 1))[:3]
        f = np.array([-p[0], p[1], p[2]])
        s = 1 if leg[1] == "R" else -1
        hip = self.hips[leg] * [s, 1, 1]
        now = self.reach(hip, f * [s, 1, 1])
        rest = self.reach(hip, self.feet[leg] * [s, 1, 1])
        return [s * (a - b) for a, b in zip(now, rest)]

    def tip_of(self, leg, angles, body):
        """And where its claw is then: what it's all checked with."""
        s = 1 if leg[1] == "R" else -1
        rest = self.reach(self.hips[leg] * [s, 1, 1], self.feet[leg] * [s, 1, 1])
        yaw, lift, bend = (math.radians(s * a + r) for a, r in zip(angles, rest))
        out = self.coxa + self.thigh * math.cos(lift) + self.tip[0] * math.cos(lift + bend) - self.tip[1] * math.sin(lift + bend)
        up = self.thigh * math.sin(lift) + self.tip[0] * math.sin(lift + bend) + self.tip[1] * math.cos(lift + bend)
        hx, hy, hz = self.hips[leg] * [s, 1, 1]
        p = [(hx - out * math.cos(yaw)) * s, hy + up, hz + out * math.sin(yaw)]
        v = (body @ np.append(to_preview(p), 1))[:3]
        return np.array([-v[0], v[1], v[2]])

    def off(self, leg, x=0.0, y=0.0, z=0.0, wide=1.0):
        """A place for a claw, from where it stands (x: to its own side)."""
        s = -1 if leg[1] == "R" else 1
        return self.feet[leg] * [wide, 1, wide] + [s * x, y, z]


# =============================================================================
# a move
# =============================================================================
class Move:
    """One thing he does: where his body goes, where his claws stand, and what the rest of him does meanwhile.
    (Whoever it is makes his own kind of it, that knows how he stands.)"""
    me = None                                               # a Stand
    slips = None                                            # name -> the claw of it that slips most, and when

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
        for bone in self.me.trembles:
            self.said.setdefault(bone, {})["position"] = way

    def step(self, leg, *frames, to=None):
        """A claw that's lifted and put down: where it is, from tick to tick. (It's off the ground from the first to the last, but for the ticks in `to`.)"""
        self.feet[leg] = track(frames)
        self.up[leg] = [(frames[0][0], frames[-1][0])] if to is None else to

    def foot(self, leg, t):
        return self.feet[leg](t) if leg in self.feet else self.me.feet[leg]

    def bake(self, name):
        ticks = list(range(0, self.end + 1, self.every))
        out, spots = {}, {}
        place = {t: self.me.placed(self.pos(t), self.rot(t)) for t in ticks}
        body = {}
        for what, at, much in (("position", self.pos, 0.05), ("rotation", self.rot, 0.12)):
            v = frames_of([(t, at(t)) for t in ticks], much)
            if v != [0, 0, 0]:
                body[what] = v
        if body:
            out["body"] = body
        for leg in self.me.all:
            if leg in self.legs:
                for bone, v in self.legs[leg].items():
                    out[bone] = {"rotation": v}
                continue
            joints = {t: self.me.bent(leg, self.foot(leg, t), place[t]) for t in ticks}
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
                off = np.linalg.norm(self.me.tip_of(leg, angles, place[t]) - self.foot(leg, t))
                worst = max(worst, (round(float(off), 2), (leg, t)), key=lambda w: w[0])
        assert worst[0] < 0.75, ("a claw slips", name, worst)
        self.slips[name] = worst

    def gait(self, begin, cycle, stride, lift, turn=0.0, grow=0):
        """Half of his claws on the ground while the others step, by turns: along, or round him."""
        me = self.me

        def foot(leg):
            first = leg in me.together

            def at(t):
                if t < begin:
                    return me.feet[leg]
                much = min(1.0, (t - begin) / grow) if grow else 1.0
                u = ((t - begin) / cycle + (0.0 if first else 0.5) + 0.25) % 1.0
                if u < 0.5:
                    k, high = -1 + 4 * u, 0.0               # (on the ground: it falls behind)
                else:
                    k, high = 1 - 2 * ease("soft", (u - 0.5) * 2), math.sin(math.pi * (u - 0.5) * 2) ** 0.8 * lift
                p = me.feet[leg] + np.array([0, high * much, k * stride / 2 * much])
                return turned(p, -k * turn / 2 * much) if turn else p
            return at
        for leg in me.all:
            first = leg in me.together
            self.feet[leg] = foot(leg)
            ups = []
            # (it's off the ground for the second half of its own round)
            t0 = begin - (0.25 + (0.0 if first else 0.5)) * cycle
            while t0 < self.end:
                ups.append((t0 + 0.5 * cycle - 0.01, t0 + cycle + 0.01))
                t0 += cycle
            self.up[leg] = ups


# =============================================================================
# a leg that goes for somebody: its joints as formulas of where that is (v.far_r, v.swing_r: how far from its
# hip, and how many degrees to the right of straight ahead; v.far_l and v.swing_l for the left one)
# =============================================================================
class Strike:
    """leg: the one of his that does it ("1R": and its image on the other side); near, far: how far from its hip it can come down;
    body: how he's moved as it does; high: how high it's held over them before that."""

    def __init__(self, me, leg, near, far, body, high=27):
        self.me, self.leg, self.near, self.far, self.body, self.high = me, leg, near, far, body, high
        self.mid, self.half = round((near + far) / 2), math.ceil((far - near) / 2)

    def says(self, low):
        """What his client file has to work out for it, each time: v.u_r and v.u_l, how far off it is as the formulas want it."""
        return "v.u_%s = (v.far_%s - %.1f) / %.1f;" % (low, low, self.mid, self.half)

    def fitted(self, high, body):
        """The lift of its thigh and the bend of its knee for a claw that's so high over the ground, as polynomials of how far off it is."""
        fars = np.linspace(self.near, self.far, 40)
        hip = np.array([0, self.me.hips[self.leg][1] + body[1], 0])
        at = np.array([self.me.reach(hip, (-f, high, 0))[1:] for f in fars])
        u = (fars - self.mid) / self.half
        return [np.polyfit(u, at[:, k], 5)[::-1] for k in (0, 1)]

    def going(self, leg, strikes, end):
        """Its joints all through an impaling: at rest, up over somebody, down, stuck, and back."""
        s, low = (1, "r") if leg == self.leg else (-1, "l")
        rest = self.me.reach(self.me.hips[self.leg], self.me.feet[self.leg])
        over, down = self.fitted(self.high, [0, 1.0, 0]), self.fitted(-0.6, self.body)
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
# what's made of it
# =============================================================================
def finder(geo):
    """Where a point of a bone is in a pose, from the poses themselves: ahead of him, up, and to his right."""
    bones = {b["name"].lower(): b for b in geo.json()["bones"]}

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


def write_shape(path, whose, by, data, about):
    """What the script has to know, with a line about each thing."""
    lines = ["// Made by tools/%s from the way %s moves: when things happen in what he does (ticks from its" % (by, whose), "// start, at his first phase's pace), and where the parts of him are. Don't change it here.", ""]
    for k, v in data.items():
        if about[k]:
            lines.append("/** %s */" % (about[k][0].upper() + about[k][1:] + "."))
        lines.append("export const %s = %s;" % (k, json.dumps(v).replace('"', "") if isinstance(v, dict) else json.dumps(v)))
    with open(path, "w") as f:
        f.write("\n".join(lines) + "\n")


def dump(path, data):
    """A line for each bone: there are too many frames for a line each."""
    def lay(v, depth):
        if depth and isinstance(v, dict) and v:
            pad = "\t" * (5 - depth)
            return "{\n%s\n%s}" % (",\n".join("%s%s: %s" % (pad, json.dumps(k), lay(x, depth - 1)) for k, x in v.items()), pad[1:])
        return json.dumps(v, separators=(",", ":"))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write(lay(data, 4) + "\n")


def frames(all_):
    return sum(len(c) if isinstance(c, dict) else 1 for a in all_.values() for b in a["bones"].values() for c in b.values())
