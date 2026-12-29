"""Does what a model holds go through the model itself? (a dev tool, and part of validate.py)

It poses a model as its animations do, all the way through each of them, and measures how deep
the blade and guard of what it holds sink into its arm, body, head and legs. The Dread Knight's
greatsword once ran up through his own arm; this is what keeps it (and the Necromancer Titan's
staff) out of there.

    python3 tools/clearance.py            every weapon in the list, one line each
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from preview import bone_rot_matrix, pose_from_anims, sc, to_preview, tr  # noqa: E402

RP = os.path.join(os.path.dirname(__file__), "..", "packs", "ZombieTitan_RP")


def load(*path):
    with open(os.path.join(RP, *path)) as f:
        return json.load(f)


def geometry(path, ident):
    return next(g for g in load(*path)["minecraft:geometry"] if g["description"]["identifier"] == ident)


def matrices(geo, pose):
    """bone name (lower case) -> its place in the model, posed."""
    bones = {b["name"].lower(): b for b in geo["bones"]}
    out = {}

    def at(name):
        if name in out:
            return out[name]
        b = bones[name]
        up = at(b["parent"].lower()) if b.get("parent") else np.eye(4)
        piv = to_preview(b.get("pivot", [0, 0, 0]))
        p = pose.get(name, {"rot": [0, 0, 0], "pos": [0, 0, 0], "scale": [1, 1, 1]})
        rot = [b.get("rotation", [0, 0, 0])[i] + p["rot"][i] for i in range(3)]
        out[name] = up @ tr(to_preview(p["pos"])) @ tr(piv) @ bone_rot_matrix(rot) @ sc(p["scale"]) @ tr(-piv)
        return out[name]
    for name in bones:
        at(name)
    return bones, out


def cubes(bones, mats, names):
    """The posed boxes of some bones: (bone, matrix, low corner, high corner), corners in Bedrock's axes."""
    for name in names:
        for c in bones[name.lower()].get("cubes", []):
            m = mats[name.lower()]
            if "rotation" in c:
                piv = to_preview(c.get("pivot", [0, 0, 0]))
                m = m @ tr(piv) @ bone_rot_matrix(c["rotation"]) @ tr(-piv)
            o, s, i = np.array(c["origin"], float), np.array(c["size"], float), c.get("inflate", 0)
            yield name, m, o - i, o + s + i


def points(m, lo, hi, step=0.5):
    """Points all through a posed box, in the previewer's axes."""
    ax = [np.linspace(lo[k] + 0.02, hi[k] - 0.02, max(2, int(np.ceil((hi[k] - lo[k]) / step)) + 1)) for k in range(3)]
    g = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)
    g[:, 0] *= -1
    return (m @ np.hstack([g, np.ones((len(g), 1))]).T).T


def depth(pts, m, lo, hi):
    """How deep the deepest of these points lies inside a posed box (0: none is in it)."""
    q = (np.linalg.inv(m) @ pts.T).T[:, :3]
    q[:, 0] *= -1
    inside = np.minimum(q - lo, hi - q).min(axis=1)
    return max(0.0, float(inside.max()))


def worst(geo, poses, held, fist, solid, step=0.5):
    """The deepest any cube of `held` goes into any of the bones `solid`, over a list of (label, pose).
    fist: how much of what it holds, counted from the hand along the grip, is meant to be in the fist."""
    bad = (0.0, "", "")
    for label, pose in poses:
        bones, mats = matrices(geo, pose)
        body = list(cubes(bones, mats, solid))
        for name in held:
            b = bones[name.lower()]
            hand = (mats[name.lower()] @ np.array([*to_preview(b.get("pivot", [0, 0, 0])), 1.0]))[:3]
            for _, m, lo, hi in cubes(bones, mats, [name]):
                p = points(m, lo, hi, step)
                p = p[np.linalg.norm(p[:, :3] - hand, axis=1) > fist]
                if not len(p):
                    continue
                for other, mo, l2, h2 in body:
                    d = depth(p, mo, l2, h2)
                    if d > bad[0]:
                        bad = (d, other, label)
    return bad


def knight():
    """The Dread Knight and his greatsword: at rest, walking, and all through a blow."""
    geo = geometry(("models", "entity", "dread.geo.json"), "geometry.zt.dread_knight")
    move = load("animations", "dread.animation.json")["animations"]["animation.zt.dread_knight.move"]
    poses = []
    for walk in (0.0, 1.0):
        for k in range(12):
            ctx = {"q.modified_move_speed": walk, "q.modified_distance_moved": k, "v.attack_time": 0}
            poses.append(("walk %d" % k if walk else "rest %d" % k, pose_from_anims([(move, k * 0.4)], ctx)))
        for k in range(1, 30):
            ctx = {"q.modified_move_speed": walk, "q.modified_distance_moved": 3, "v.attack_time": k / 30}
            poses.append(("blow %.2f" % (k / 30), pose_from_anims([(move, 0.7)], ctx)))
    return worst(geo, poses, ["sword"], 3.6, ["rightArm", "leftArm", "body", "head", "rightLeg", "leftLeg"])


def necromancer():
    """The Necromancer and his staff: hanging in the air, gliding, and through everything he casts."""
    geo = geometry(("models", "entity", "tower.geo.json"), "geometry.zt.necromancer")
    anims = load("animations", "tower.animation.json")["animations"]
    poses = []
    idle = anims["animation.zt.necromancer.idle"]                                   # (it never stops: the others play over it)
    for name, a in anims.items():
        kind = name.split(".")[-1]
        if not name.startswith("animation.zt.necromancer.") or kind == "death":
            continue
        for k in range(24):
            t = a.get("animation_length", 4.8) * k / 23
            ctx = {"q.modified_move_speed": k % 2, "q.life_time": t, "q.anim_time": t}
            poses.append(("%s %.1f" % (kind, t), pose_from_anims([(idle, t)] + ([(a, t)] if kind != "idle" else []), ctx)))
    return worst(geo, poses, ["staff"], 3.4, ["rightArm", "leftArm", "body", "head"])


def necromancer_titan():
    """The Necromancer Titan and his, forty-nine blocks tall: every attack from end to end."""
    geo = geometry(("models", "entity", "necromancer_titan.geo.json"), "geometry.zt.necromancer_titan")
    anims = load("animations", "necromancer_titan.animation.json")["animations"]
    A = "animation.zt.necromancer_titan."
    poses = []
    for name, a in anims.items():
        kind = name[len(A):]
        if kind in ("pose", "drift"):
            continue
        # (as his controller plays them: the way he hangs, his drifting, and the attack over them)
        length = a.get("animation_length", 7.0) if kind != "death" else 10.6            # (after that he's in a heap)
        n = int(length / 0.14) if kind not in ("idle", "glide", "birth") else 10
        for k in range(n):
            t = length * k / max(1, n - 1)
            ctx = {"q.life_time": t, "q.anim_time": t}
            parts = [(anims[A + "drift"], t), (a, t)] + ([(anims[A + "pose"], 0)] if kind in ("idle", "glide") else [])
            poses.append(("%s %.1f s" % (kind, t), pose_from_anims(parts, ctx)))
    return worst(geo, poses, ["staff", "orb"], 3.6, ["rightArm", "rightForearm", "rightHand", "leftArm", "leftForearm", "body", "robe", "skirt", "hem", "head", "jaw", "mantle"], 1.0)


# what is measured, and how deep (in model pixels) a hair's breadth is let pass
WEAPONS = {"Dread Knight's greatsword": (knight, 0.25), "Necromancer's staff": (necromancer, 0.55), "Necromancer Titan's staff": (necromancer_titan, 0.85)}


def check():
    """[(name, depth, bone, when, ok)]"""
    out = []
    for name, (test, allowed) in WEAPONS.items():
        d, bone, when = test()
        out.append((name, d, bone, when, d <= allowed))
    return out


if __name__ == "__main__":
    ok = True
    for name, d, bone, when, fine in check():
        ok = ok and fine
        print("%-34s %s" % (name, "clear of its body" if not d else "%.2f px into %s (%s)%s" % (d, bone, when, "" if fine else "  <-- TOO DEEP")))
    sys.exit(0 if ok else 1)
