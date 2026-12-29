"""Poses for things held in the hand, worked out from where they should be seen.

A held item (an attachable whose root bone is bound to the hand) hangs from the player's rightItem
bone, with the model's origin, (0, 24, 0), on that bone's pivot: the game's own trident and shield
both show it. Two views need two poses:

- In third person the item follows the arm as it hangs, a little forward.
- In first person the game puts the right arm up in front of the eyes by itself
  (animation.player.first_person.empty_hand). The camera is 1.62 blocks up and looks along the
  model's +z, which is the model's BACK: "forward" for the player's own eyes is the other way round
  than for everybody else. A pose that raises the arm forward in third person swings it behind the
  camera in first person, so every gesture needs its own first-person half.

The camera was measured from screenshots of the game (1.26.70, a phone): eye height 27.65 model
pixels, 70 degrees high, no tilt, to within 4 of 2340 pixels.

Places are given as (right, up, forward) in model pixels: from the eyes in first person, from the
feet in third person. The functions give the numbers an animation wants.

    python3 tools/holdpose.py      checks the arithmetic
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preview import bone_rot_matrix, rx, ry, sc, to_preview, tr  # noqa: E402

EYE = 1.62 * 16 / 0.9375                        # the player is drawn at 0.9375
ORIGIN = (0, 24, 0)
ARM = {"right": (-5, 22, 0), "left": (5, 22, 0)}   # the shoulders' pivots
ITEM = (-6, 15, 1)                              # rightItem's
FIRST_ARM = ((95, -45, 115), (13.5, -10, 12))   # the game's own first-person right arm
FIRST_ITEM = (0, 0, -1)
THIRD_ARM = ((-18, 0, 2.9), (0, 0, 0))          # the arm of somebody holding something

_CAMERA = ry(math.pi) @ tr((0, -EYE, 0))
_FROM_CAMERA = np.linalg.inv(_CAMERA)


def _bone(pivot, rotation=(0, 0, 0), position=(0, 0, 0), scale=1.0):
    p = to_preview(pivot)
    return tr(to_preview(position)) @ tr(p) @ bone_rot_matrix(rotation) @ sc((scale,) * 3) @ tr(-p)


def _at(m, v):
    return (m @ np.append(np.array(v, float), 1))[:3]


def _seen(place, first):
    """(right, up, forward) -> the renderer's space."""
    r, u, f = place
    return _at(_FROM_CAMERA, (r, u, -f)) if first else np.array([r, u, -f], float)


def _angles(m):
    """A rotation -> the [x, y, z] a bone takes."""
    b = math.asin(max(-1.0, min(1.0, -m[2, 0])))
    return [round(-math.degrees(math.atan2(m[2, 1], m[2, 2])), 1), round(-math.degrees(b), 1),
            round(math.degrees(math.atan2(m[1, 0], m[0, 0])), 1)]


def _frame(axis, twist, first):
    """The turn that stands a model's y along an axis; twist turns it about that axis, 0 showing its front."""
    up = np.array(axis, float) / np.linalg.norm(axis)
    # its front (-z) faces the eyes in first person; in third person it faces ahead
    back = np.array([0, 0, 1.0]) if not first else _FROM_CAMERA[:3, :3] @ np.array([0, 0, -1.0])
    if abs(up @ back) > 0.98:                   # it points straight at us: any side will do
        back = np.array([0, -1.0, 0])
    x = np.cross(up, back)
    x /= np.linalg.norm(x)
    z = np.cross(x, up)
    t = math.radians(twist)
    return np.stack([x * math.cos(t) - z * math.sin(t), up, z * math.cos(t) + x * math.sin(t)], axis=1)


def _tidy(v):
    v = [round(float(x), 2) for x in v]
    return [0 if x == 0 else x for x in v]


def _arm(first, arm):
    rot, pos = arm or (FIRST_ARM if first else THIRD_ARM)
    return _bone(ARM["right"], rot, pos)


def hold(grip, head, grip_y, head_y, first, twist=0.0, scale=None, pivot=ORIGIN, arm=None):
    """How the item's root bone stands so that its grip (the point grip_y up its shaft) is at `grip`
    and it points at `head`. With no scale given it's made as long as it takes to reach there."""
    g, h = _seen(grip, first), _seen(head, first)
    k = scale if scale is not None else float(np.linalg.norm(h - g)) / (head_y - grip_y)
    a = _arm(first, arm) @ (_bone(ITEM, position=FIRST_ITEM) if first else np.eye(4)) @ tr(to_preview(ITEM) - to_preview(ORIGIN))
    want = _frame(h - g, twist, first)
    r = a[:3, :3].T @ want
    piv = to_preview(pivot)
    p = _at(np.linalg.inv(a), g) - piv - k * (r @ (np.array([0.0, grip_y, 0.0]) - piv))
    out = {"position": _tidy(to_preview(p)), "rotation": _angles(r)}
    if abs(k - 1) > 1e-6:
        out["scale"] = round(k, 3)
    return out


def _held(pose, pivot=ORIGIN):
    return tr(to_preview(ITEM) - to_preview(ORIGIN)) @ _bone(pivot, pose["rotation"], pose["position"], pose.get("scale", 1.0))


def move(pose, grip, head, grip_y, first, twist=0.0, pivot=ORIGIN, arm=None):
    """The rightItem bone's rotation and position, on top of the game's own, that carry an item held
    as `pose` to where its grip is at `grip` and it points at `head` (grip None: it stays in the fist)."""
    a = _arm(first, arm)
    x = _held(pose, pivot)
    k = pose.get("scale", 1.0)
    at = _at(x, (0, grip_y, 0))                 # the grip, in the hand's own space
    base = np.array(to_preview(FIRST_ITEM)) if first else np.zeros(3)
    g = _seen(grip, first) if grip is not None else _at(a, at + base)
    r = a[:3, :3].T @ _frame(_seen(head, first) - g, twist, first) @ (x[:3, :3] / k).T
    piv = to_preview(ITEM)
    p = _at(np.linalg.inv(a), g) - piv - r @ (at - piv) - base
    return {"rotation": _angles(r), "position": _tidy(to_preview(p))}


def where(pose, y, first, moved=None, pivot=ORIGIN, arm=None):
    """Where a point y up the item ends up: (right, up, forward)."""
    moved = moved or {"rotation": (0, 0, 0), "position": (0, 0, 0)}
    base = np.array(FIRST_ITEM if first else (0, 0, 0), float)
    m = _arm(first, arm) @ _bone(ITEM, moved["rotation"], base + np.array(moved["position"], float)) @ _held(pose, pivot)
    p = _at(m, (0, y, 0))
    if first:
        p = _at(_CAMERA, p)
    return [round(float(v), 2) for v in (p[0], p[1], -p[2])]


def _turn(a, b):
    """The shortest turn that carries direction a to b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), float(a @ b)
    if c < -0.9999:
        v = np.cross(a, [1.0, 0, 0] if abs(a[0]) < 0.9 else [0, 1.0, 0])
        v /= np.linalg.norm(v)
        return 2 * np.outer(v, v) - np.eye(3)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def _nearest(angles, last):
    """The same turn, written with the angles nearest the last key's (so the game goes the short way round)."""
    x, y, z = angles
    best = None
    for a in ((x, y, z), (x + 180, 180 - y, z + 180)):
        a = [v - 360 * round((v - w) / 360) for v, w in zip(a, last)]
        d = sum((v - w) ** 2 for v, w in zip(a, last))
        if best is None or d < best[0]:
            best = (d, a)
    return [round(v, 1) for v in best[1]]


def _spread(keys, blend, step):
    """Key moments -> evenly filled in moments; still stretches need none in between."""
    out = [keys[0]]
    for a, b in zip(keys, keys[1:]):
        n = 1 if a[1:] == b[1:] else max(1, round((b[0] - a[0]) / step))
        for i in range(1, n + 1):
            t = i / n
            out.append((a[0] + (b[0] - a[0]) * t,) + (b[1:] if i == n else blend(a[1:], b[1:], t)))
    return out


def _mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def _own_eyes(pose, keys, grip_y, head_y, step, pivot):
    """[(t, grip, head)] in the player's own view (None: at rest) -> [(t, rotation, position)] of rightItem."""
    a, x, k = _arm(True, None), _held(pose, pivot), pose.get("scale", 1.0)
    base = np.array(to_preview(FIRST_ITEM))
    at, piv = _at(x, (0, grip_y, 0)), to_preview(ITEM)
    rest = tuple(where(pose, grip_y, True, pivot=pivot)), tuple(where(pose, head_y, True, pivot=pivot))
    keys = [(t, *(rest if g is None else (tuple(g), tuple(h)))) for t, g, h in keys]
    still = a[:3, :3] @ x[:3, :3] / k
    out, last = [], [0, 0, 0]
    for t, g, h in _spread(keys, lambda p, q, u: (_mix(p[0], q[0], u), _mix(p[1], q[1], u)), step):
        gw, hw = _seen(g, True), _seen(h, True)
        r = a[:3, :3].T @ _turn(still[:, 1], hw - gw) @ still @ (x[:3, :3] / k).T
        last = _nearest(_angles(r), last)
        out.append((t, last, _tidy(to_preview(_at(np.linalg.inv(a), gw) - piv - r @ (at - piv) - base))))
    return out


def _others_eyes(pose, keys, grip_y, step, pivot):
    """[(t, right arm's turn, where the item points)] seen from outside (None: as it rests in the hand;
    a turn is on top of the arm's own) -> [(t, rotation, position)] of rightItem."""
    x, k = _held(pose, pivot), pose.get("scale", 1.0)
    at, piv = _at(x, (0, grip_y, 0)), to_preview(ITEM)
    held = x[:3, :3] / k

    def arm(turn):
        return _arm(False, ([p + q for p, q in zip(THIRD_ARM[0], turn)], (0, 0, 0)))[:3, :3]

    still = arm((0, 0, 0)) @ held
    full = []
    for t, turn, way in keys:
        turn = tuple(turn or (0, 0, 0))
        d = arm(turn) @ held[:, 1] if way is None else np.array([way[0], way[1], -way[2]], float)
        full.append((t, turn, tuple(d / np.linalg.norm(d)), way is None))
    out, last = [], [0, 0, 0]
    for t, turn, d, loose in _spread(full, lambda p, q, u: (_mix(p[0], q[0], u), _mix(p[1], q[1], u), p[2] and q[2]), step):
        if loose:
            r = np.eye(3)
        else:
            r = arm(turn).T @ _turn(still[:, 1], np.array(d)) @ still @ held.T
        last = _nearest(_angles(r), last)
        out.append((t, last, _tidy(to_preview(at - piv - r @ (at - piv)))))
    return out


def _between(keys, t):
    for a, b in zip(keys, keys[1:]):
        if t <= b[0] + 1e-9:
            u = 0 if b[0] == a[0] else max(0.0, (t - a[0]) / (b[0] - a[0]))
            return [_mix(p, q, u) for p, q in zip(a[1:], b[1:])]
    return list(keys[-1][1:])


def two_views(first, third):
    """A value for the player's own eyes, and one for everybody else's."""
    return [a if a == b else "v.is_first_person ? %s : %s" % (a, b) for a, b in zip(first, third)]


def gesture(pose, grip_y, head_y, seconds, first, third, bodies=None, follow=False, step=0.05, pivot=ORIGIN):
    """An animation for the player's own bones while holding an item as `pose` is {"first": ..., "third": ...}.

    first: [(t, grip, head)] in the player's own view, None for the resting place.
    third: [(t, right arm's turn, where the item points)] for everybody else, None as above.
    bodies: {bone: [(t, turn)]} for the other bones, third person only.
    follow: the right arm also follows where the player looks, while it's away from rest."""
    a = _own_eyes(pose["first"], first, grip_y, head_y, step, pivot)
    b = _others_eyes(pose["third"], third, grip_y, step, pivot)
    times = sorted({round(k[0], 3) for k in a + b})
    rot, pos = {}, {}
    for t in times:
        (ra, pa), (rb, pb) = _between(a, t), _between(b, t)
        rot["%.2f" % t] = two_views(*([round(v, 1) + 0.0 for v in x] for x in (ra, rb)))
        pos["%.2f" % t] = two_views(_tidy(pa), _tidy(pb))
    bones = {"rightItem": {"rotation": rot, "position": pos}}
    moving = {"rightArm": [(t, turn or (0, 0, 0)) for t, turn, _ in third], **(bodies or {})}
    for bone, keys in moving.items():
        ch = {}
        for t, turn in keys:
            v = [round(x, 1) for x in turn]
            if follow and bone == "rightArm" and any(v):
                v = ["%s + q.target_x_rotation" % v[0], "%s + q.target_y_rotation" % v[1], v[2]]
            ch["%.2f" % t] = two_views((0, 0, 0), v)
        bones[bone] = {"rotation": ch}
    return {"animation_length": seconds, "bones": bones}


def limb(shoulder, toward, first=True, pivot=ARM["right"]):
    """A hanging limb (an arm or a leg) put with its pivot at `shoulder`, pointing at `toward`:
    its rotation and position. For limbs drawn in the player's own view."""
    s, t = _seen(shoulder, first), _seen(toward, first)
    d = (t - s) / np.linalg.norm(t - s)
    # hanging is -y; turned by x then y: d = ry(-y) rx(-x) (0, -1, 0)
    x = -math.degrees(math.acos(max(-1.0, min(1.0, -d[1]))))          # raised forward (-z)
    y = -math.degrees(math.atan2(-d[0], -d[2]))
    return [round(x, 1), round(y, 1), 0], _tidy(to_preview(s - to_preview(pivot)))


def _slerp(a, b, t):
    """Part of the way from one turn to another."""
    r = a.T @ b
    c = max(-1.0, min(1.0, (np.trace(r) - 1) / 2))
    w = math.acos(c)
    if w < 1e-6:
        return b
    if w > math.pi - 1e-3:                      # half a turn: any axis will do
        r = r @ rx(1e-2)
        w = math.acos(max(-1.0, min(1.0, (np.trace(r) - 1) / 2)))
    k = (r - r.T) / (2 * math.sin(w))
    u = w * t
    return a @ (np.eye(3) + math.sin(u) * k + (1 - math.cos(u)) * k @ k)


def reach(length, top=2.0, limb_length=12.0):
    """How far a limb must be stretched so its end is `length` from its pivot (its cube starts
    `top` above the pivot, and is slid along so that its near end stays where it was)."""
    return (length + top) / limb_length


def own_limb(keys, pivot=ARM["right"], top=2.0, step=0.05, near=(90, 0, 0)):
    """A stretching limb in the player's own view. keys: [(t, shoulder, toward, stretch)]; a stretch
    of None reaches all the way there; a shoulder of None is where the game itself holds the right
    arm. -> [(t, rotation, position, stretch)], the bone's own values (nothing of the game's added)."""
    full = []
    for t, shoulder, toward, k in keys:
        if shoulder is None:
            full.append((t, bone_rot_matrix(FIRST_ARM[0])[:3, :3], np.array(to_preview(FIRST_ARM[1])), 1.0))
            continue
        if k is None:
            k = reach(float(np.linalg.norm(np.array(toward, float) - shoulder)), top)
        r, p = limb(shoulder, toward, True, pivot)
        full.append((t, bone_rot_matrix(r)[:3, :3], np.array(to_preview(p)), k))
    out, last = [], list(near)
    for t, r, p, k in _spread_limb(full, step):
        last = _nearest(_angles(r), last)
        slide = r @ np.array([0, -top * (k - 1), 0])
        out.append((round(t, 3), last, _tidy(to_preview(p + slide)), round(k, 3)))
    return out


def _spread_limb(keys, step):
    out = [keys[0]]
    for a, b in zip(keys, keys[1:]):
        turns = np.trace(a[1].T @ b[1]) < 3 - 1e-6
        n = max(1, round((b[0] - a[0]) / step)) if turns else 1
        for i in range(1, n + 1):
            t = i / n
            out.append((a[0] + (b[0] - a[0]) * t, _slerp(a[1], b[1], t), a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t))
    return out


def limb_end(rotation, position, length, first=True, pivot=ARM["right"]):
    m = _bone(pivot, rotation, position)
    p = _at(m, to_preview(np.array(pivot, float)) + np.array([0, -length, 0.0]))
    if first:
        p = _at(_CAMERA, p)
    return [round(float(v), 2) for v in (p[0], p[1], -p[2])]


def main():
    # the two poses of the game's own trident come back out of where they put it
    first = {"rotation": (152, -9, 25), "position": (-7, -3, -2)}
    third = {"rotation": (97, -1.5, -49), "position": (1.5, -2.5, -10.5)}
    for pose, view in ((first, True), (third, False)):
        g, h = where(pose, 5, view), where(pose, 27, view)
        for twist in range(0, 360, 5):
            again = hold(g, h, 5, 27, view, twist=twist)
            assert max(abs(a - b) for y in (5, 27) for a, b in zip(where(again, y, view), where(pose, y, view))) < 0.1, (view, twist, again)
        want = [(6, -6, -14), (0, 4, -40)] if view else [(8, 14, 6), (3, 44, 10)]
        m = move(pose, want[0], want[1], 5, view)
        got = where(pose, 5, view, m)
        assert max(abs(a - b) for a, b in zip(got, want[0])) < 0.1, (got, want)
        tip = np.array(where(pose, 27, view, m)) - got
        line = np.array(want[1], float) - want[0]
        assert np.linalg.norm(np.cross(tip, line)) / np.linalg.norm(tip) / np.linalg.norm(line) < 0.01
    for toward in ((0, 0, 200), (-20, 30, 40), (10, -30, 20)):
        r, p = limb((6.5, -8, 2), toward)
        end = np.array(limb_end(r, p, 100)) - (6.5, -8, 2)
        line = np.array(toward, float) - (6.5, -8, 2)
        assert np.linalg.norm(np.cross(end, line)) / np.linalg.norm(end) / np.linalg.norm(line) < 0.01, (toward, r, p, end)
        assert end @ line > 0
    # a limb that's told to reach a place gets there, with its near end where it was put
    for t, r, p, k in own_limb([(0, None, None, 1), (0.2, (7, -8, 0), (4, -5, 30), 1.0), (0.3, (7, -8, 0), (0, 0, 120), None)]):
        m = _bone(ARM["right"], r, p) @ tr(to_preview(ARM["right"])) @ np.diag([1, k, 1, 1])
        end = _at(_CAMERA, _at(m, (0, -10, 0)))
        near = _at(_CAMERA, _at(m, (0, 2, 0)))
        if t == 0:
            assert np.allclose(r, [95, -45, 115]) or np.allclose(bone_rot_matrix(r), bone_rot_matrix((95, -45, 115)), atol=0.01)
    assert np.linalg.norm(end - (0, 0, -120)) < 1.0, end
    assert abs(np.linalg.norm(near - (7, -8, 0)) - 2) < 0.1, near
    # a gesture starts and ends exactly at rest, and passes through its key moments
    both = {"first": first, "third": third}
    g = gesture(both, 5, 27, 0.8, [(0, None, None), (0.3, (6, 2, 15), (4, 20, 10)), (0.8, None, None)],
                [(0, None, None), (0.3, (-150, 0, 8), (0, 1, -0.2)), (0.8, None, None)])
    keys = g["bones"]["rightItem"]
    for ch in keys.values():
        for t in ("0.00", "0.80"):
            assert all(v == 0 for v in ch[t]), (t, ch[t])

    def side(ch, view):
        return [float(v) if not isinstance(v, str) else float(v.split("?")[1].split(":")[0 if view else 1]) for v in ch]

    m = {"rotation": side(keys["rotation"]["0.30"], True), "position": side(keys["position"]["0.30"], True)}
    got = where(first, 5, True, m)
    assert max(abs(a - b) for a, b in zip(got, (6, 2, 15))) < 0.1, got
    m = {"rotation": side(keys["rotation"]["0.30"], False), "position": side(keys["position"]["0.30"], False)}
    arm = ([a + b for a, b in zip(THIRD_ARM[0], (-150, 0, 8))], (0, 0, 0))
    way = np.array(where(third, 27, False, m, arm=arm)) - where(third, 5, False, m, arm=arm)
    want = np.array((0, 1, -0.2)) / np.linalg.norm((0, 1, -0.2))
    assert np.linalg.norm(way / np.linalg.norm(way) - want) < 0.02, way
    print("hold poses check out")


if __name__ == "__main__":
    main()
