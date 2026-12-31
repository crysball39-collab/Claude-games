"""Moves what Soul Magmatizm (gen_soul_magmatizm_art.py models him) has and does that Magmatizm doesn't: his
crown and his flames, his four attacks more, and the column of a geyser. All else is the other's
(gen_magmatizm_anims.py). And writes down for soul_magmatizm.js when things happen in those attacks, and
where his shards are as they fly off (scripts/soul_magmatizm_shape.js).

    python3 tools/gen_soul_magmatizm_anims.py     --look: draws some moments of him into $LOOK
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_magmatizm_anims import A as OTHER, ACTS as THEIRS, AIMED, CALM, FIVE, OPEN_LO, OPEN_UP, RING, RISE, DEATH, ROAR, SHUT, TIP, anims as theirs, eased, finder, line, s  # noqa: E402
from gen_magmatizm_art import CY  # noqa: E402
from gen_soul_magmatizm_art import CROWN, FLAMES, LIGHT  # noqa: E402
from gen_tower_anims import dump, keys  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SHAPE = os.path.join(ROOT, "packs", "ZombieTitan_BP", "scripts", "soul_magmatizm_shape.js")
A = "animation.zt.soul_magmatizm."
# zt:anim goes on from the other's
MINE = ("geysers", "wheel", "rain", "gaze")
ACTS = THEIRS + MINE
CROWNS, BURNS = range(len(CROWN)), range(len(FLAMES))

# ---------------------------------------------------------------- when (ticks)
GEYSERS = {"slam": 14, "marks": [16, 32, 48], "wait": 20, "end": 80}
WHEEL = {"leave": 20}
RAIN = {"up": 14, "first": 26}
GAZE = {"shut": 9, "gather": 12, "open": 52, "end": 78}
GEYSER = {"up": 3, "falls": 16, "gone": 22}


# ---------------------------------------------------------------- what's always there
def crown():
    """The five splinters hang over his rim, each turning a little; and his flames are never still."""
    b = {}
    for i in CROWNS:
        b["crown%d" % i] = {"position": [0, "math.sin(q.life_time * 96 + %d) * 1.4" % (70 * i), 0],
                            "rotation": ["math.sin(q.life_time * 61 + %d) * 4" % (50 * i), "math.sin(q.life_time * 47 + %d) * 26" % (90 * i), "math.sin(q.life_time * 53 + %d) * 2" % (40 * i)]}
    for i in BURNS:
        fast = 430 + 37 * (i * 7 % 10)
        b["flame%d" % i] = {"scale": ["0.92 + math.sin(q.life_time * %d + %d) * 0.14" % (fast // 2, 80 * i), "0.9 + math.sin(q.life_time * %d + %d) * 0.26 + math.sin(q.life_time * %d) * 0.12" % (fast, 47 * i, fast * 2 + 31), 1],
                            "rotation": [0, 0, "math.sin(q.life_time * %d + %d) * 8" % (fast // 3, 60 * i)]}
    return {"loop": True, "bones": b}


def on_top(crown_, flames_):
    """The same keyframes for each splinter, and for each flame."""
    return {**{"crown%d" % i: dict(crown_) for i in CROWNS}, **{"flame%d" % i: dict(flames_) for i in BURNS}}


def crown_rise():
    """There's neither crown nor flame on him till he's opened his eye."""
    grows = lambda late: {"scale": eased((0, [0, 0, 0]), (RISE["open"] + late, [0, 0, 0]), (RISE["roar"] + 2 + late, [1.3, 1.5, 1.3]), (RISE["end"], [1, 1, 1]))}  # noqa: E731
    return {"animation_length": s(RISE["end"]), "loop": "hold_on_last_frame", "bones": on_top(grows(0), grows(-6))}


def crown_roar():
    at, end = ROAR["at"], ROAR["end"]
    return {"animation_length": s(end), "loop": "hold_on_last_frame", "bones": on_top(
        {"position": eased((0, [0, 0, 0]), (at - 4, [0, -4, 0]), (at + 1, [0, 9, 0]), (end - 8, [0, 5, 0]), (end, [0, 0, 0]))},
        {"scale": eased((0, [1, 1, 1]), (at - 4, [0.8, 0.5, 1]), (at + 1, [1.3, 2.1, 1]), (end - 8, [1.2, 1.6, 1]), (end, [1, 1, 1]))})}


def crown_death():
    """His crown falls off him with his shards; his flames go out."""
    b = {"flame%d" % i: {"scale": eased((0, [1, 1, 1]), (DEATH["split"], [0.8, 0.5, 1]), (DEATH["shut"], [0, 0, 0]))} for i in BURNS}
    for n, i in enumerate((4, 0, 3, 1, 2)):
        t, way = 14 + 9 * n, 1 if CROWN[i][0] > 0 else -1
        b["crown%d" % i] = {"position": line((0, [0, 0, 0]), (t, [0, 0, 0]), (t + 4, [way * 2, -2, -5]), (t + 9, [way * 5, -28, -10]), (t + 14, [way * 8, -80, -14]), (t + 18, [way * 10, -140, -16])),
                            "rotation": line((0, [0, 0, 0]), (t, [0, 0, 0]), (t + 18, [-160, 40 * way, 130 * way])), "scale": line((0, [1, 1, 1]), (t + 17, [1, 1, 1]), (t + 18, [0, 0, 0]))}
    return {"animation_length": s(DEATH["gone"]), "loop": "hold_on_last_frame", "bones": b}


# ---------------------------------------------------------------- his four attacks more
def geysers():
    """He rears up, drives his point at the ground, and stays bent over it; and it stabs down once more as each lot of them goes up."""
    slam, end = GEYSERS["slam"], GEYSERS["end"]
    ups = [t + GEYSERS["wait"] for t in GEYSERS["marks"]]
    stab, bend, sink, out = [(slam - 5, [0, 4, 0]), (slam, [0, -16, 0]), (slam + 6, [0, -10, 0])], [], [], []
    for t in ups:
        stab += [(t - 5, [0, -7, 0]), (t, [0, -16, 0]), (t + 5, [0, -10, 0])]
        bend += [(t - 5, [9, 0, 0]), (t, [15, 0, 0])]
        sink += [(t - 5, [0, -4, 0]), (t, [0, -9, 0])]
        out += [(t - 5, [0, -11, 0]), (t + 1, [0, 7, 0])]
    zero = [0, 0, 0]
    b = {"body": {"position": eased((0, zero), (slam - 5, [0, 10, 0]), (slam, [0, -9, 0]), (slam + 8, [0, -5, 0]), *sink, (end, zero)),
                  "rotation": eased((0, zero), (slam - 5, [-12, 0, 0]), (slam, [16, 0, 0]), *bend, (end, zero))},
         "point": {"position": eased((0, zero), *stab, (end, zero))},
         "pupil": {"scale": eased((0, [1, 1, 1]), (slam, [0.4, 1.04, 1]), (end - 8, [0.5, 1, 1]), (end, [1, 1, 1]))},
         "lid_up": {"scale": eased((0, [1, 1, 1]), (slam, [1, 1.5, 1]), (end - 6, [1, 1.3, 1]), (end, [1, 1, 1]))}}
    for i in FIVE:
        b["shard%d" % i] = {"position": eased((0, zero), (slam - 5, [0, 8, 0]), (slam, [0, -10, 0]), *out, (end, zero))}
    b.update(on_top({"position": eased((0, zero), (slam - 5, [0, -3, 0]), (slam, [0, 5, 0]), (end, zero))},
                    {"scale": eased((0, [1, 1, 1]), (slam, [1.1, 1.6, 1]), *((t, [1.2, 1.9, 1]) for t in ups), (end, [1, 1, 1]))}))
    return {"animation_length": s(end), "loop": "hold_on_last_frame", "bones": b}


def spun(t):
    """How far round the five are, t ticks into the wheel (degrees): faster and faster."""
    return round(max(0, t - 5) ** 2 * 0.62, 2)


def wheel():
    """The ring of his shards tips over till it's flat, each turns its point the way it goes, and round they go; off him, they're the script's (and come home as those he's thrown do)."""
    off = WHEEL["leave"]
    zero = [0, 0, 0]
    b = {"ring": {"rotation": eased((0, zero), (10, [90, 0, 0]), (off + 4, [90, 0, 0]), (off + 10, zero))},
         "body": {"rotation": ["6 * math.min(1, q.anim_time * 2)", "math.sin(q.anim_time * 120) * 9 * math.min(1, q.anim_time)", "math.sin(q.anim_time * 230) * 3 * math.min(1, q.anim_time)"],
                  "position": [0, "math.sin(q.anim_time * 230) * 2", 0]},
         "pupil": {"scale": eased((0, [1, 1, 1]), (off, [2.0, 1.02, 1]))}, "lid_up": {"scale": eased((0, [1, 1, 1]), (off, [1, 0.6, 1]))}}
    for i in FIVE:
        b["arm%d" % i] = {"rotation": line(*((t, [0, 0, spun(t)]) for t in range(0, off + 5)), (off + 10, zero))}
        b["shard%d" % i] = {"rotation": eased((0, zero), (4, zero), (13, [0, 0, 90]), (off + 4, [0, 0, 90]), (off + 10, AIMED["turned"]), (off + 200, AIMED["turned"])),
                            "position": eased((0, zero), (off + 4, zero), (off + 10, AIMED["at"]), (off + 200, AIMED["at"]))}
    b.update(on_top({"rotation": eased((0, zero), (off, [0, 180, 0]))}, {"scale": eased((0, [1, 1, 1]), (off, [1.2, 1.8, 1]))}))
    return {"animation_length": s(off + 200), "loop": "hold_on_last_frame", "bones": b}


def rain():
    """He looks up, and throws his crown after his look: it's gone in the dark. (It grows again as he's done.)"""
    up = RAIN["up"]
    zero = [0, 0, 0]
    b = {"body": {"rotation": eased((0, zero), (up - 4, [12, 0, 0]), (up, [-30, 0, 0]), (up + 10, [-25, 0, 0]), (up + 200, [-25, 0, 0])),
                  "position": eased((0, zero), (up - 4, [0, -6, 0]), (up, [0, 7, 0]), (up + 10, [0, 3, 0]), (up + 200, [0, 3, 0]))},
         "eye": {"position": eased((0, zero), (up, [0, 2.2, 0]), (up + 200, [0, 2.2, 0]))},
         "pupil": {"scale": eased((0, [1, 1, 1]), (up, [0.4, 1.04, 1]), (up + 14, [1.5, 1.02, 1]), (up + 200, [1.5, 1.02, 1]))},
         "lid_up": {"scale": eased((0, [1, 1, 1]), (up, [1, 0.3, 1]), (up + 200, [1, 0.3, 1]))}, "lid_lo": {"scale": eased((0, [1, 1, 1]), (up, [1, 1.9, 1]), (up + 200, [1, 1.9, 1]))}}
    for i in FIVE:
        b["shard%d" % i] = {"position": eased((0, zero), (up - 4, [0, -10, 0]), (up, [0, 9, 0]), (up + 12, [0, 5, 0]), (up + 200, [0, 5, 0])),
                            "rotation": eased((0, zero), (up, zero), (up + 14, [0, 360, 0]), (up + 200, [0, 360, 0]))}
    for n, i in enumerate((2, 1, 3, 0, 4)):
        t = up - 1 + n
        b["crown%d" % i] = {"position": line((0, zero), (up - 4, [0, -5, 0]), (t, [0, 0, 0]), (t + 4, [0, 70, 0]), (t + 8, [0, 190, 0]), (t + 9, zero)),
                            "scale": line((0, [1, 1, 1]), (t + 8, [1, 1.5, 1]), (t + 8.5, zero), (up + 200, zero))}
    for i in BURNS:
        b["flame%d" % i] = {"scale": eased((0, [1, 1, 1]), (up - 4, [0.8, 0.5, 1]), (up + 1, [1.4, 2.6, 1]), (up + 14, [1.1, 1.4, 1]), (up + 200, [1.1, 1.4, 1]))}
    return {"animation_length": s(up + 200), "loop": "hold_on_last_frame", "bones": b}


def gaze():
    """His eye shuts, the points of all five closing in on it; it all trembles, more and more; and it opens as wide as it goes."""
    shut, on, open_, end = GAZE["shut"], GAZE["gather"], GAZE["open"], GAZE["end"]
    zero, ones = [0, 0, 0], [1, 1, 1]
    shake = [(t, [0, 0, (1 if (t // 2) % 2 else -1) * 2.6 * (t - on) / (open_ - on)]) for t in range(on + 6, open_ - 1, 2)]
    b = {"body": {"position": eased((0, zero), (shut, [0, -3, 6]), (open_ - 1, [0, -4, 10]), (open_ + 1, [0, 3, -11]), (open_ + 12, [0, 2, -8]), (end, zero)),
                  "rotation": eased((0, zero), (shut, [8, 0, 0]), *((t, [8, 0, v[2]]) for t, v in shake), (open_, [-7, 0, 0]), (open_ + 12, [-4, 0, 0]), (end, zero))},
         "ring": {"position": eased((0, zero), (on, [0, 0, -17]), (open_ - 1, [0, 0, -19]), (open_ + 3, [0, 0, -5]), (end, zero))},
         "lid_up": {"scale": eased((0, [1, OPEN_UP, 1]), (shut, [1, SHUT, 1]), (open_ - 1, [1, SHUT, 1]), (open_ + 1, [1, 0.04, 1]), (end - 8, [1, 0.12, 1]), (end, [1, OPEN_UP, 1]))},
         "lid_lo": {"scale": eased((0, [1, OPEN_LO, 1]), (shut, [1, SHUT, 1]), (open_ - 1, [1, SHUT, 1]), (open_ + 1, [1, 0.04, 1]), (end - 8, [1, 0.1, 1]), (end, [1, OPEN_LO, 1]))},
         "pupil": {"scale": eased((0, ones), (open_ - 1, [3.4, 1.04, 1]), (open_ + 1, [0.25, 1.08, 1]), (open_ + 12, [0.25, 1.08, 1]), (end, ones))},
         "eye": {"scale": eased((0, ones), (open_ - 1, ones), (open_ + 1, [1.1, 1.1, 1]), (end, ones))}}
    for i in FIVE:
        b["shard%d" % i] = {"position": eased((0, zero), (on, [0, -9, 0]), (open_ - 1, [0, -15, 0]), (open_ + 2, [0, 13, 0]), (open_ + 12, [0, 10, 0]), (end, zero)),
                            "rotation": eased((0, zero), (on, [0, 0, 180]), *((t, [0, 0, 180 + 2 * v[2]]) for t, v in shake), (open_ - 1, [0, 0, 180]), (open_ + 3, zero), (end, zero))}
    b.update(on_top({"rotation": eased((0, zero), (on, [28, 0, 0]), (open_ - 1, [34, 0, 0]), (open_ + 2, [-16, 0, 0]), (end, zero))},
                    {"scale": eased((0, ones), (on, [0.8, 0.45, 1]), (open_ - 1, [0.6, 0.25, 1]), (open_ + 1, [1.5, 2.6, 1]), (end - 8, [1.2, 1.5, 1]), (end, ones))}))
    return {"animation_length": s(end), "loop": "hold_on_last_frame", "bones": b}


# ---------------------------------------------------------------- the geyser
def column():
    """Up out of the ground in no time, turning, and down into it again."""
    up, falls, gone = GEYSER["up"], GEYSER["falls"], GEYSER["gone"]
    tall = [(0, [0.5, 0.0, 0.5]), (up, [1.1, 1.12, 1.1])] + [(t, [1.0 + (0.08 if t % 4 else -0.06), 0.96 + (0.07 if t % 4 else -0.03), 1.0 - (0.06 if t % 4 else -0.08)]) for t in range(up + 2, falls, 2)]
    tall += [(gone - 2, [0.55, 0.22, 0.55]), (gone, [0.0, 0.0, 0.0])]
    b = {"all": {"scale": line(*tall)}, "core": {"rotation": [0, "q.life_time * 540", 0]}, "skin": {"rotation": [0, "-q.life_time * 760", 0]}, "halo": {"rotation": [0, "q.life_time * 300", 0]}}
    for i in range(8):
        b["splash%d" % i] = {"position": line((0, [0, 0, 0]), (up, [0, 1, -4 - i % 3]), (falls, [0, -3, -9 - i % 3]), (gone, [0, -9, -10])), "scale": line((0, [0.4, 0.4, 0.4]), (up, [1.2, 1.4, 1.2]), (falls, [0.8, 0.6, 0.8]), (gone, [0.2, 0.1, 0.2]))}
    return {"animation_length": s(gone), "loop": "hold_on_last_frame", "bones": b}


# ---------------------------------------------------------------- what the script has to know
def shape(mine):
    from preview import pose_from_anims
    at = finder()
    base = theirs()[OTHER + "float"]
    still = lambda name, tick: pose_from_anims([(base, 0), (mine[A + name], s(tick))], {**CALM, "anim_time": s(tick)})  # noqa: E731
    middle = at({}, "main", [0, CY, 0])
    off = lambda p: [round(a - b, 2) for a, b in zip(p, middle)]  # noqa: E731
    leave = WHEEL["leave"]
    here = [off(at(still("wheel", leave), "shard%d" % i, [0, CY + RING, 0])) for i in FIVE]
    then = [off(at(still("wheel", leave + 1), "shard%d" % i, [0, CY + RING, 0])) for i in FIVE]
    tips = [off(at(still("wheel", leave), "shard%d" % i, [0, CY + RING + TIP, 0])) for i in FIVE]
    ways = set()
    for a, b, c in zip(here, then, tips):
        assert abs(a[1]) < 0.02, ("the wheel isn't flat", a)
        go, point = (b[0] - a[0], b[2] - a[2]), (c[0] - a[0], c[2] - a[2])
        assert (go[0] * point[0] + go[1] * point[1]) / math.hypot(*go) / math.hypot(*point) > 0.95, ("they don't point the way they go", a, b, c)
        # which way round: from ahead of him to his right, or to his left
        ways.add(1 if a[0] * go[1] - a[2] * go[0] > 0 else -1)
    assert len(ways) == 1
    return {"GEYSERS": GEYSERS, "WHEEL": {**WHEEL, "at": here, "way": ways.pop()}, "RAIN": RAIN, "GAZE": GAZE, "COLUMN": GEYSER}


ABOUT = {
    "GEYSERS": "When his point comes down, when each lot of geysers is seen to come, how long after that it's there, and when he's done",
    "WHEEL": "When the five fly off him, where each is then from the middle of his eye (ahead, up, to his right), and which way round they go (1: from ahead of him to his right)",
    "RAIN": "When he throws his crown, and when the first of it's seen to come down", "GAZE": "When his eye's shut, when the souls come, when it opens, and when he's done",
    "COLUMN": "A geyser: when it's up, when it falls, and when it's gone",
}


def write_shape(data):
    lines = ["// Made by tools/gen_soul_magmatizm_anims.py from the way Soul Magmatizm moves: when things happen in what only he does (ticks", "// from its start), and where his shards are then. Don't change it here.", ""]
    for k, v in data.items():
        lines += ["/** %s. */" % ABOUT[k], "export const %s = %s;" % (k, json.dumps(v).replace('"', ""))]
    with open(SHAPE, "w") as f:
        f.write("\n".join(lines) + "\n")


def anims():
    return {A + "crown": crown(), A + "crown_rise": crown_rise(), A + "crown_roar": crown_roar(), A + "crown_death": crown_death(),
            A + "geysers": geysers(), A + "wheel": wheel(), A + "rain": rain(), A + "gaze": gaze()}


def controllers():
    """As the other's, with his crown always about, and what he does besides."""
    states = {"float": {"animations": ["float", "look", "dark", "crown"], "transitions": [{n: "v.act == %d" % (k + 1)} for k, n in enumerate(ACTS)], "blend_transition": 0.3}}
    for k, n in enumerate(ACTS):
        with_ = ["float", "crown"] + ([] if n in ("rise", "gaze") else ["look"]) + ([] if n == "beam" else ["dark"]) + [n] + (["crown_" + n] if n in ("rise", "roar") else [])
        states[n] = {"animations": with_, "transitions": [{"float": "v.act != %d" % (k + 1)}], "blend_transition": 0.2 if n == "beam" else 0.3}
    return {"controller.animation.zt.soul_magmatizm": {"initial_state": "float", "states": states}}


LOOKS = (("float", 0, -30, 6), ("geysers", 14, -30, 4), ("wheel", 12, -30, 14), ("wheel", 20, -30, 24), ("rain", 17, -30, 4), ("gaze", 40, -24, 4), ("gaze", 54, -24, 4), ("rise", 100, -24, 4), ("death", 60, -20, 4))


def draw(job):
    from preview import pose_from_anims, render
    name, tick, yaw, pitch = job
    a, b = theirs(), anims()
    ctx = {**CALM, "v.calm": 0 if name in ("wheel",) else 1, "life_time": 1.2, "anim_time": s(tick)}
    use = [] if name == "death" else [(a[OTHER + "float"], 1.2), (b[A + "crown"], 1.2)] + ([] if name in ("rise", "gaze") else [(a[OTHER + "look"], 1.2)]) + [(a[OTHER + "dark"], 0)]
    use += [(x[n], s(tick)) for x, n in ((a, OTHER + name), (b, A + name), (b, A + "crown_" + name)) if n in x and name != "float"]
    RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
    render(os.path.join(RP, "models/entity/soul_magmatizm.geo.json"), os.path.join(RP, "textures/entity/zt_soul_magmatizm.png"), os.path.join(os.environ.get("LOOK", "/tmp"), "soulact_%s_%d.png" % (name, tick)),
           pose_from_anims(use, ctx), yaw=yaw, pitch=pitch, size=620, hidden=LIGHT)


def main():
    a = anims()
    data = shape(a)
    write_shape(data)
    dump("animations/soul_magmatizm.animation.json", {"format_version": "1.10.0", "animations": {**a, "animation.zt.soul_geyser.burst": column()}})
    dump("animation_controllers/soul_magmatizm.animation_controllers.json", {"format_version": "1.10.0", "animation_controllers": controllers()})
    print("soul magmatizm: %d animations; his wheel: %s" % (len(a), data["WHEEL"]))
    if "--look" in sys.argv:
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(3) as pool:
            list(pool.map(draw, LOOKS))


if __name__ == "__main__":
    main()
