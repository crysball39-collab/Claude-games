"""Moves Magmatizm (gen_magmatizm_art.py models him), his small shards and what he shoots, and
writes down for magmatizm.js what it has to know of that (scripts/magmatizm_shape.js): when each
thing happens in each of his attacks, and where his shards are then. So the light that bounces from
shard to shard is heard when it's seen to, and a shard flies off from where it's drawn.

    python3 tools/gen_magmatizm_anims.py          --look: draws some moments of him into $LOOK
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from gen_magmatizm_art import CY, RING, SCALE, STAR, TIP, star  # noqa: E402
from gen_nuke_data import is_at, not_at  # noqa: E402
from gen_tower_anims import dump, keys  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SHAPE = os.path.join(ROOT, "packs", "ZombieTitan_BP", "scripts", "magmatizm_shape.js")
A = "animation.zt.magmatizm."
K = SCALE / 16                                              # blocks to a unit
FIVE = range(5)

# zt:anim: 0, or one of these and one (and his mark variant says the same)
ACTS = ("bullets", "impale", "beam", "summon", "rise", "roar")

# ---------------------------------------------------------------- when (ticks)
BULLETS = {"shots": [[14, 17, 20], [30, 33, 36], [46, 49, 52]], "end": 62}
IMPALE = {"leave": [16, 22, 28, 34, 40]}
SUMMON = {"call": 24, "end": 46}
RISE = {"up": 72, "shards": [58, 63, 68, 73, 78], "open": 92, "roar": 98, "end": 124}
ROAR = {"at": 10, "end": 40}
DEATH = {"shards": [22, 29, 36, 43, 50], "split": 56, "shut": 66, "burst": 88, "gone": 94}
# how long the light takes from each shard to the next: a beat, and less and less of one
FLIGHTS = [8, 7, 6, 5, 5, 4, 4, 3, 3, 3, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
BEAM = {"star": 14, "begin": 20}
BEAM["bounces"] = [[BEAM["begin"] + sum(FLIGHTS[:n]), (2 * n) % 5] for n in range(len(FLIGHTS) + 1)]
BEAM["joined"] = BEAM["bounces"][-1][0]                     # it's so fast it's a line of light
BEAM["fire"] = BEAM["joined"] + 18
BEAM["stop"] = BEAM["fire"] + 80
BEAM["end"] = BEAM["stop"] + 16


def s(tick):
    return round(tick / 20, 3)


def line(*frames):
    """{time: value} keyframes, straight from one to the next. (Times in ticks.)"""
    out = {}
    for t, v in frames:
        out["%.3f" % s(t)] = v
    return out


def eased(*frames):
    return keys(*((s(t), v) for t, v in frames))


def steps(*frames):
    """The same, but each value holds till the next."""
    out, last = {}, None
    for t, v in frames:
        out["%.3f" % s(t)] = v if last is None else {"pre": last, "post": v}
        last = v
    return out


# ---------------------------------------------------------------- what's always there
def floating():
    """He's never still: he bobs, his four pieces breathe apart, and the five go round him. (v.calm is 0
    while the script has to know where they are; v.ring is how far round they've gone.)"""
    bones = {
        "body": {"position": [0, "math.sin(q.life_time * 72) * 2.6 * v.calm", 0],
                 "rotation": ["v.aim + math.sin(q.life_time * 51) * 2.0 * v.calm", "math.sin(q.life_time * 37) * 4.0 * v.calm", "math.sin(q.life_time * 43) * 2.4 * v.calm"]},
        "corner": {"position": ["1.0 + math.sin(q.life_time * 80) * 0.7", "1.0 + math.sin(q.life_time * 80) * 0.7", "math.sin(q.life_time * 60) * 0.5"],
                   "rotation": [0, 0, "-1.2 - math.sin(q.life_time * 80) * 0.9"]},
        "chip": {"position": ["-1.2 - math.sin(q.life_time * 95 + 80) * 0.7", "-0.4 + math.sin(q.life_time * 95) * 0.6", "math.sin(q.life_time * 70) * 0.6"],
                 "rotation": [0, 0, "2.0 + math.sin(q.life_time * 95 + 80) * 1.6"]},
        "point": {"position": [0, "-1.3 - math.sin(q.life_time * 87 + 200) * 0.7", 0], "rotation": [0, 0, "math.sin(q.life_time * 87) * 1.4"]},
        "ring": {"position": [0, "math.sin(q.life_time * 72 - 40) * 1.8 * v.calm", 0], "rotation": ["v.aim", 0, "v.ring"]},
    }
    for i in FIVE:
        bones["shard%d" % i] = {"position": [0, "math.sin(q.life_time * 110 + %d) * 1.8 * v.calm" % (72 * i), 0],
                                "rotation": ["math.sin(q.life_time * 90 + %d) * 7 * v.calm" % (100 * i), "math.sin(q.life_time * 70 + %d) * 16 * v.calm" % (130 * i), 0]}
    return {"loop": True, "bones": bones}


OPEN_UP, OPEN_LO, SHUT = 0.42, 0.26, 1.27


def looking():
    """His eye: open, and shut for a moment every now and then; its pupil goes where he looks, and is never quite the same width."""
    # (twice in seven seconds)
    blink = "math.max(0, 1 - math.abs(math.mod(q.life_time, 7.1) - 3.0) * 7.5) + math.max(0, 1 - math.abs(math.mod(q.life_time, 7.1) - 5.2) * 7.5)"
    return {"loop": True, "bones": {
        "lid_up": {"scale": [1, "%.2f + (%s) * %.2f" % (OPEN_UP, blink, SHUT - OPEN_UP), 1]},
        "lid_lo": {"scale": [1, "%.2f + (%s) * %.2f" % (OPEN_LO, blink, SHUT - OPEN_LO), 1]},
        "eye": {"position": ["math.sin(q.life_time * 33) * 0.35", "math.sin(q.life_time * 47) * 0.25", 0]},
        "pupil": {"scale": ["1.0 + math.sin(q.life_time * 64) * 0.16", 1, 1]},
    }}


LIGHT = ["spark"] + ["%s%d" % (n, i) for n in ("line", "line_halo", "spoke", "spoke_halo") for i in FIVE] + ["dot"]


def dark():
    return {"loop": True, "bones": {b: {"scale": 0.0} for b in LIGHT}}


# ---------------------------------------------------------------- his attacks
def bullets():
    wide, gaze = [(0, [1, 1, 1])], [(0, [1, 1, 1])]
    back, nod = [(0, [0, 0, 0]), (8, [0, 0, 3])], [(0, [0, 0, 0]), (8, [-4, 0, 0])]
    wide += [(9, [1, 0.55, 1])]
    for burst in BULLETS["shots"]:
        gaze += [(burst[0] - 8, [1.7, 1, 1]), (burst[0] - 1, [0.55, 1.04, 1])]
        for t in burst:
            gaze += [(t, [2.3, 1.05, 1]), (t + 1.5, [0.7, 1, 1])]
            back += [(t - 0.5, [0, 0, 1.5]), (t + 1, [0, 0.5, 6.5])]
            nod += [(t - 0.5, [-1, 0, 0]), (t + 1, [-5, 0, 0])]
        back.append((burst[2] + 6, [0, 0, 2]))
        nod.append((burst[2] + 6, [-2, 0, 0]))
    end = BULLETS["end"]
    wide += [(end - 8, [1, 0.55, 1]), (end, [1, 1, 1])]
    for f, v in ((gaze, [1, 1, 1]), (back, [0, 0, 0]), (nod, [0, 0, 0])):
        f.append((end, v))
    b = {"pupil": {"scale": line(*gaze)}, "body": {"position": line(*back), "rotation": line(*nod)}, "lid_up": {"scale": line(*wide)}, "lid_lo": {"scale": line(*wide)}}
    # (the five draw in behind him, out of the way)
    for i in FIVE:
        b["shard%d" % i] = {"position": eased((0, [0, 0, 0]), (10, [0, -4, 6]), (end - 8, [0, -4, 6]), (end, [0, 0, 0]))}
    return {"animation_length": s(end), "loop": "hold_on_last_frame", "bones": b}


# how the five hang as he holds them ready to throw: their points forward, out a little before him
AIMED = {"at": [0, 0, -6], "turned": [90, 0, 0]}


def impale():
    b = {"body": {"position": eased((0, [0, 0, 0]), (13, [0, 0, 7])), "rotation": eased((0, [0, 0, 0]), (13, [-5, 0, 0]))},
         "pupil": {"scale": eased((0, [1, 1, 1]), (12, [0.45, 1.05, 1]))}, "lid_up": {"scale": eased((0, [1, 1, 1]), (12, [1, 1.35, 1]))}}
    for i, t in enumerate(IMPALE["leave"]):
        x, y, z = AIMED["at"]
        # it draws back before it goes (what's drawn from then on is the one that flies: magma_shard)
        b["shard%d" % i] = {"position": eased((0, [0, 0, 0]), (10, [x, y, z]), (t - 6, [x, y, z]), (t - 2, [x, y, z + 7]), (t, [x, y, z]), (t + 40, [x, y, z])),
                            "rotation": eased((0, [0, 0, 0]), (3 + i, [0, 0, 0]), (11 + i // 2, AIMED["turned"]), (t + 40, AIMED["turned"]))}
    return {"animation_length": s(max(IMPALE["leave"]) + 40), "loop": "hold_on_last_frame", "bones": b}


def beam():
    tips = star(STAR["radius"], STAR["turned"])
    out = BEAM["star"]
    stop, end = BEAM["stop"], BEAM["end"]
    drawn = [0, STAR["radius"] - RING, 0]
    b = {"ring": {"position": eased((0, [0, 0, 0]), (out, [0, 0, -STAR["ahead"]]), (stop + 2, [0, 0, -STAR["ahead"]]), (end, [0, 0, 0]))}}
    for i in FIVE:
        turned = [0, 0, 180 + STAR["turned"]]
        b["shard%d" % i] = {"position": eased((0, [0, 0, 0]), (out, drawn), (stop + 2, drawn), (end, [0, 0, 0])),
                            "rotation": eased((0, [0, 0, 0]), (2, [0, 0, 0]), (out, turned), (stop + 2, turned), (end - 2, [0, 0, 0]))}
    # the light: from the point of one to the point of the next
    hops = BEAM["bounces"]
    b["spark"] = {"position": line(*((t, [round(tips[n][0], 3), round(tips[n][1], 3), 0]) for t, n in hops)),
                  "rotation": [0, 0, "q.anim_time * 700"],
                  "scale": line((0, [0, 0, 0]), (BEAM["begin"] - 7, [0, 0, 0]), (BEAM["begin"] - 2, [1.5, 1.5, 1.5]), (BEAM["begin"], [1, 1, 1]), (hops[-1][0] - 1, [1, 1, 1]), (hops[-1][0], [0, 0, 0]))}
    # and what's left of it behind: more each time, till it never goes out
    for i in FIVE:
        glow = [(0, 0.0)]
        for k in range(len(FLIGHTS)):
            if hops[k][1] != i:
                continue
            much = 0.18 + 0.72 * (k / (len(FLIGHTS) - 1)) ** 1.4
            glow += [(hops[k][0], round(glow[-1][1] * 0.55, 3)), (hops[k + 1][0], round(much, 3)), (hops[k + 1][0] + 6, round(much * 0.4, 3))]
        glow = [g for n, g in enumerate(glow) if n == len(glow) - 1 or g[0] < glow[n + 1][0]]
        glow = [g for g in glow if g[0] < BEAM["joined"]] + [(BEAM["joined"], 1.0), (BEAM["fire"], 1.25), (stop, 1.25), (stop + 5, 0.0)]
        way = line(*((t, [v, 1, v]) for t, v in glow))
        b["line%d" % i] = {"scale": way}
        b["line_halo%d" % i] = {"scale": way}
        long = line((0, [0, 0, 0]), (BEAM["joined"], [1, 0, 1]), (BEAM["joined"] + 7, [1, 1, 1]), (stop, [1.2, 1, 1.2]), (stop + 5, [0, 1, 0]))
        b["spoke%d" % i] = {"scale": long}
        b["spoke_halo%d" % i] = {"scale": long}
    big = [(0, 0.0), (BEAM["joined"] + 5, 0.0), (BEAM["joined"] + 9, 0.8), (BEAM["fire"] - 3, 0.55), (BEAM["fire"], 1.25)]
    big += [(t, 1.0 if (t // 4) % 2 else 1.16) for t in range(BEAM["fire"] + 4, stop, 4)] + [(stop, 1.1), (stop + 6, 0.0)]
    b["dot"] = {"scale": line(*((t, [v, v, v]) for t, v in big)), "rotation": ["q.anim_time * 160", "q.anim_time * 220", "q.anim_time * 90"]}
    b["body"] = {"position": eased((0, [0, 0, 0]), (out, [0, 0, 9]), (BEAM["fire"], [0, 0, 5]), (BEAM["fire"] + 4, [0, 0, 11]), (stop, [0, 0, 11]), (end, [0, 0, 0]))}
    b["pupil"] = {"scale": eased((0, [1, 1, 1]), (BEAM["begin"], [1.4, 1, 1]), (BEAM["joined"], [2.6, 1.03, 1]), (BEAM["fire"], [0.35, 1.05, 1]), (stop, [0.35, 1.05, 1]), (end, [1, 1, 1]))}
    b["lid_up"] = b["lid_lo"] = {"scale": eased((0, [1, 1, 1]), (BEAM["joined"], [1, 0.6, 1]), (BEAM["fire"], [1, 1.5, 1]), (stop, [1, 1.5, 1]), (end, [1, 1, 1]))}
    return {"animation_length": s(end), "loop": "hold_on_last_frame", "bones": b}


def summon():
    call, end = SUMMON["call"], SUMMON["end"]
    b = {"body": {"rotation": eased((0, [0, 0, 0]), (call - 8, [-12, 0, 0]), (call, [16, 0, 0]), (call + 10, [12, 0, 0]), (end, [0, 0, 0])),
                  "position": eased((0, [0, 0, 0]), (call - 8, [0, 6, 0]), (call, [0, -5, 0]), (end, [0, 0, 0]))},
         "pupil": {"scale": eased((0, [1, 1, 1]), (call - 6, [0.5, 1, 1]), (call, [2.6, 1.05, 1]), (end, [1, 1, 1]))},
         "lid_up": {"scale": eased((0, [1, 1, 1]), (call, [1, 0.5, 1]), (end, [1, 1, 1]))}}
    # flung out, all together, and back
    for i in FIVE:
        b["shard%d" % i] = {"position": eased((0, [0, 0, 0]), (call - 7, [0, -12, 0]), (call, [0, 13, 0]), (call + 9, [0, 9, 0]), (end, [0, 0, 0])),
                            "rotation": eased((0, [0, 0, 0]), (call - 7, [0, 180, 0]), (call + 2, [0, 540, 0]), (end, [0, 720, 0]))}
    return {"animation_length": s(end), "loop": "hold_on_last_frame", "bones": b}


def rise():
    """Up out of the lava, his eye shut and his pieces still apart (the script lifts him); the five shoot up after him; and he opens his eye."""
    up, opened, roar_, end = RISE["up"], RISE["open"], RISE["roar"], RISE["end"]
    shake = [(roar_ + 2 * n, [0, 0, (3.4 if n % 2 else -3.4) * (1 - n / 13)]) for n in range(1, 13)]
    b = {
        "body": {"rotation": eased((0, [24, 0, 10]), (up * 0.5, [14, 0, -7]), (up, [6, 0, 0]), (opened - 2, [9, 0, 0]), (roar_, [-14, 0, 0]), *shake, (end, [0, 0, 0])),
                 "position": eased((0, [0, 0, 0]), (roar_ - 3, [0, 0, 0]), (roar_ + 3, [0, 3, -5]), (end, [0, 0, 0]))},
        "corner": {"position": eased((0, [9, 5, 0]), (up * 0.6, [9, 5, 0]), (up + 6, [0, 0, 0])), "rotation": eased((0, [0, 0, -24]), (up * 0.6, [0, 0, -24]), (up + 6, [0, 0, 0]))},
        "chip": {"position": eased((0, [-11, -3, 0]), (up * 0.6, [-11, -3, 0]), (up + 10, [0, 0, 0])), "rotation": eased((0, [0, 0, 34]), (up * 0.6, [0, 0, 34]), (up + 10, [0, 0, 0]))},
        "point": {"position": eased((0, [0, -11, 0]), (up * 0.6, [0, -11, 0]), (up + 2, [0, 0, 0]))},
        "lid_up": {"scale": eased((0, [1, SHUT, 1]), (opened, [1, SHUT, 1]), (roar_, [1, 0.2, 1]), (end, [1, OPEN_UP, 1]))},
        "lid_lo": {"scale": eased((0, [1, SHUT, 1]), (opened, [1, SHUT, 1]), (roar_, [1, 0.14, 1]), (end, [1, OPEN_LO, 1]))},
        "pupil": {"scale": eased((0, [3.2, 1, 1]), (opened + 2, [3.2, 1.04, 1]), (roar_, [0.4, 1.04, 1]), (end - 8, [0.6, 1, 1]), (end, [1, 1, 1]))},
    }
    for i, t in enumerate(RISE["shards"]):
        # (in the ring's own frame: from far down under him, whichever way out from the middle that is)
        a = math.radians(72 * i)
        down = lambda d: [round(math.sin(a) * d, 2), round(-math.cos(a) * d, 2), 0]  # noqa: E731
        b["shard%d" % i] = {"position": eased((0, down(92)), (t, down(92)), (t + 7, down(-9)), (t + 12, [0, 0, 0])),
                            "rotation": eased((0, [0, 0, -72 * i]), (t, [0, 0, -72 * i]), (t + 7, [0, 360, -72 * i]), (t + 14, [0, 720, 0]))}
    return {"animation_length": s(end), "loop": "hold_on_last_frame", "bones": b}


def roar():
    at, end = ROAR["at"], ROAR["end"]
    shake = [(at + 2 * n, [-12, 0, (4 if n % 2 else -4) * (1 - n / 12)]) for n in range(1, 11)]
    b = {"body": {"rotation": eased((0, [0, 0, 0]), (at - 4, [16, 0, 0]), (at, [-14, 0, 0]), *shake, (end, [0, 0, 0])),
                  "position": eased((0, [0, 0, 0]), (at - 4, [0, -4, 5]), (at, [0, 4, -5]), (end, [0, 0, 0]))},
         "lid_up": {"scale": eased((0, [1, 1, 1]), (at - 4, [1, 2.4, 1]), (at, [1, 0.4, 1]), (end - 6, [1, 0.4, 1]), (end, [1, 1, 1]))},
         "lid_lo": {"scale": eased((0, [1, 1, 1]), (at - 4, [1, 3.4, 1]), (at, [1, 0.4, 1]), (end - 6, [1, 0.4, 1]), (end, [1, 1, 1]))},
         "pupil": {"scale": eased((0, [1, 1, 1]), (at, [0.35, 1.05, 1]), (end - 6, [0.5, 1.05, 1]), (end, [1, 1, 1]))}}
    for n, way in (("corner", [7, 5, 0]), ("chip", [-8, -2, 0]), ("point", [0, -7, 0])):
        b[n] = {"position": eased((0, [0, 0, 0]), (at - 4, [-0.3 * v for v in way]), (at + 1, way), (end - 8, [0.6 * v for v in way]), (end, [0, 0, 0]))}
    for i in FIVE:
        b["shard%d" % i] = {"position": eased((0, [0, 0, 0]), (at - 4, [0, -13, 0]), (at + 1, [0, 15, 0]), (end - 8, [0, 9, 0]), (end, [0, 0, 0]))}
    return {"animation_length": s(end), "loop": "hold_on_last_frame", "bones": b}


def death():
    """His corpse: he shakes, the five fall out of the air one by one, his cracks open, his eye shuts, and he goes to pieces."""
    split, shut, burst, gone = DEATH["split"], DEATH["shut"], DEATH["burst"], DEATH["gone"]
    worse = "math.min(1, q.anim_time / %.1f)" % s(burst)
    b = {b: {"scale": 0.0} for b in LIGHT}
    b["body"] = {"rotation": ["math.sin(q.anim_time * 1900) * 2.6 * %s + q.anim_time * 1.6" % worse, "math.sin(q.anim_time * 260) * 5", "math.sin(q.anim_time * 2300) * 3.0 * %s" % worse],
                 "position": ["math.sin(q.anim_time * 2700) * 1.1 * %s" % worse, "-q.anim_time * 1.4", 0]}
    for n, way, roll in (("corner", [15, 11, 0], -34), ("chip", [-17, -5, 0], 46), ("point", [3, -17, 0], 16)):
        b[n] = {"position": eased((0, [0, 0, 0]), (split, [0.16 * v for v in way]), (split + 5, [0.5 * v for v in way]), (burst, [0.8 * v for v in way]), (gone, [2.4 * v for v in way])),
                "rotation": eased((0, [0, 0, 0]), (split, [0, 0, roll * 0.1]), (burst, [0, 0, roll]), (gone, [0, 0, roll * 2.6]))}
    b["main"] = {"scale": eased((0, [1, 1, 1]), (burst - 6, [1, 1, 1]), (burst, [1.12, 1.12, 1.12]), (gone, [0, 0, 0]))}
    wild = [(0, [1, 1, 1])] + [(6 + 6 * n, [0.3 if n % 2 else 2.4, 1.04, 1]) for n in range(9)] + [(shut, [0.5, 1, 1])]
    b["pupil"] = {"scale": line(*wild)}
    b["eye"] = {"position": line(*[(6 * n, [1.6 * math.sin(n * 2.4), 1.1 * math.sin(n * 1.7), 0]) for n in range(11)])}
    for n, rest in (("lid_up", OPEN_UP), ("lid_lo", OPEN_LO)):
        b[n] = {"scale": eased((0, [1, rest * 0.5, 1]), (split, [1, rest * 0.5, 1]), (shut, [1, SHUT, 1]))}
    for i, t in enumerate(DEATH["shards"]):
        a = math.radians(72 * i)
        fall = lambda d: [round(math.sin(a) * d, 2), round(-math.cos(a) * d, 2), 0]  # noqa: E731
        b["shard%d" % i] = {"position": line((0, [0, 0, 0]), (t, [0, 0, 0]), (t + 4, fall(8)), (t + 8, fall(32)), (t + 12, fall(72)), (t + 16, fall(130))),
                            "rotation": line((0, [0, 0, 0]), (t, [0, 0, 0]), (t + 16, [150, 60 - 40 * i, 80 * (1 if i % 2 else -1)])),
                            "scale": steps((0, [1, 1, 1]), (t + 16, [0, 0, 0]))}
    return {"animation_length": s(gone), "loop": "hold_on_last_frame", "bones": b}


# ---------------------------------------------------------------- the small ones, and what flies
def minis():
    M = "animation.zt.mini_shard."
    move = "math.clamp(q.modified_move_speed * 1.6, 0, 1)"
    hop = "math.abs(math.sin(q.modified_distance_moved * 78))"
    return {
        M + "idle": {"loop": True, "bones": {
            "body": {"position": [0, "(1.2 + math.sin(q.life_time * 130) * 0.8) * (1 - %s) + %s * %s * 5.5" % (move, hop, move), 0],
                     "rotation": ["%s * (14 - %s * 18)" % (move, hop), 0, "math.sin(q.life_time * 85) * 3.5"]},
            "eye": {"position": ["math.sin(q.life_time * 40) * 0.3", 0, 0]},
            "lid_up": {"scale": [1, "0.4 + math.max(0, 1 - math.abs(math.mod(q.life_time, 3.7) - 1.4) * 8) * 1.4", 1]},
            "hand_r": {"position": ["-0.6 - math.sin(q.life_time * 120) * 0.6", "math.sin(q.life_time * 150) * 1.1", 0], "rotation": ["-%s * 26" % move, 0, "math.sin(q.life_time * 100) * 8"]},
            "hand_l": {"position": ["0.6 + math.sin(q.life_time * 120 + 60) * 0.6", "math.sin(q.life_time * 150 + 90) * 1.1", 0], "rotation": ["-%s * 26" % move, 0, "-math.sin(q.life_time * 100 + 40) * 8"]}}},
        # it throws itself at somebody, splinters first
        M + "attack": {"loop": True, "bones": {
            "body": {"rotation": ["math.sin(v.attack_time * 180) * 38", 0, 0], "position": [0, "math.sin(v.attack_time * 180) * 3", "-math.sin(v.attack_time * 180) * 7"]},
            "hand_r": {"position": [0, 0, "-math.sin(v.attack_time * 180) * 9"], "rotation": ["-math.sin(v.attack_time * 180) * 80", 0, 0]},
            "hand_l": {"position": [0, 0, "-math.sin(v.attack_time * 180) * 9"], "rotation": ["-math.sin(v.attack_time * 180) * 80", 0, 0]}}},
        # up out of the ground
        M + "rise": {"loop": "hold_on_last_frame", "animation_length": 0.9, "bones": {
            "root": {"position": keys((0, [0, -26, 0]), (0.5, [0, 5, 0]), (0.9, [0, 0, 0])), "rotation": keys((0, [0, -400, 0]), (0.9, [0, 0, 0]))},
            "lid_up": {"scale": keys((0, [1, 2.4, 1]), (0.7, [1, 2.4, 1]), (0.9, [1, 1, 1]))}}},
    }


def flights():
    P, T, R = "q.property('zt:pitch')", "q.property('zt:thick') / 10.0", "q.property('zt:reach') / 4.0"
    wave = lambda f, much: "%s * (1 + math.sin(q.life_time * %d) * %.2f)" % (T, f, much)  # noqa: E731
    return {
        # (it's pulled home the way it went, its point still where it was: only its pitch and its trembling are drawn here)
        "animation.zt.magma_shard.fly": {"loop": True, "bones": {"all": {
            "rotation": ["%s + (q.property('zt:shake') ? math.sin(q.life_time * 2400) * 5 : 0)" % P, 0, "q.property('zt:shake') ? math.sin(q.life_time * 3100) * 5 : 0"]}}},
        "animation.zt.laser_bullet.fly": {"loop": True, "bones": {
            "all": {"rotation": [P, "q.property('zt:yaw') - q.body_y_rotation", 0]},
            "bolt": {"rotation": [0, 0, "q.life_time * 900"]},
            "halo": {"rotation": [0, 0, "-q.life_time * 500"], "scale": "1.0 + math.sin(q.life_time * 2600) * 0.16"}}},
        "animation.zt.light_beam.shine": {"loop": True, "bones": {
            "all": {"rotation": [P, 0, 0]},
            "beam": {"scale": [T, T, R], "rotation": [0, 0, "q.life_time * 300"]},
            "mid": {"scale": [wave(1500, 0.1), wave(1500, 0.1), R], "rotation": [0, 0, "-q.life_time * 180"]},
            "wide": {"scale": [wave(1100, 0.14), wave(1100, 0.14), R], "rotation": [0, 0, "q.life_time * 90"]}}},
    }


# ---------------------------------------------------------------- where things are
def finder():
    """Where a point of a bone is in a pose, from the poses themselves: blocks ahead of him, up, and to his right."""
    from gen_magmatizm_art import boss
    from preview import bone_rot_matrix, sc, to_preview, tr
    bones = {b["name"].lower(): b for b in boss().g.json()["bones"]}

    def at(pose, bone, point):
        def m(name):
            b = bones[name]
            piv = to_preview(b.get("pivot", [0, 0, 0]))
            p = pose.get(name, {"rot": [0, 0, 0], "pos": [0, 0, 0], "scale": [1, 1, 1]})
            bind = b.get("rotation", [0, 0, 0])
            own = tr(to_preview(p["pos"])) @ tr(piv) @ bone_rot_matrix([bind[i] + p["rot"][i] for i in range(3)]) @ sc(p["scale"]) @ tr(-piv)
            return (m(b["parent"].lower()) if "parent" in b else np.eye(4)) @ own
        v = m(bone) @ np.append(to_preview(point), 1)
        return [round(float(np.dot(v[:3], to_preview([0, 0, -1]))) * K, 3), round(float(v[1]) * K, 3), round(float(v[0]) * K, 3)]
    return at


CALM = {"v.calm": 0, "v.ring": 0, "v.aim": 0, "life_time": 0}


def shape(anims):
    """What the script has to know, taken from the poses."""
    from preview import pose_from_anims
    at = finder()
    still = lambda name, tick: pose_from_anims([(anims[A + "float"], 0), (anims[A + name], s(tick))], {**CALM, "anim_time": s(tick)})  # noqa: E731
    eye = [0, CY, 0]
    tip = lambda i: [0, CY + RING + TIP, 0]  # noqa: E731
    mid = lambda i: [0, CY + RING, 0]  # noqa: E731
    impaled, starred = [still("impale", t) for t in IMPALE["leave"]], still("beam", BEAM["begin"] + 4)
    middle = at({}, "main", eye)
    off = lambda p: [round(a - b, 2) for a, b in zip(p, middle)]  # noqa: E731
    shards = [off(at(impaled[i], "shard%d" % i, mid(i))) for i in FIVE]
    tips = [off(at(starred, "shard%d" % i, tip(i))) for i in FIVE]
    dot = off(at(starred, "light", eye))
    for i in FIVE:
        # their points are forward as he throws them,
        far = off(at(impaled[i], "shard%d" % i, tip(i)))
        assert abs(far[0] - shards[i][0] - TIP * K) < 0.02, ("not pointing ahead", i, far, shards[i])
        # and where the light turns as it goes round is at the point of each
        for t, n in BEAM["bounces"]:
            if n == i and t < BEAM["joined"]:
                here = off(at(still("beam", t), "spark", eye))
                assert max(abs(a - b) for a, b in zip(here, tips[i])) < 0.02, ("the light isn't at the shard's point", t, here, tips[i])
    return {"EYE": middle[1], "PUPIL": 1.15, "SHARDS": shards, "TIPS": tips, "DOT": dot, "SHARD_TIP": round(TIP * K, 2),
            "BULLETS": BULLETS, "IMPALE": IMPALE, "BEAM": BEAM, "SUMMON": SUMMON, "RISE": RISE, "ROAR": ROAR, "DEATH": DEATH}


ABOUT = {
    "EYE": "how high the middle of his eye is (blocks)", "PUPIL": "how far before that the front of it is",
    "SHARDS": "where each of his five shards is from the middle of his eye as he's about to throw it (ahead, up, to his right)",
    "TIPS": "and where the point of each is while the light goes round", "DOT": "where the light gathers, and his beam starts",
    "SHARD_TIP": "from the middle of a shard to its point",
    "BULLETS": "when his eye shoots", "IMPALE": "when each shard leaves him",
    "BEAM": "his beam: when the shards are in their places, when the light's at which of them, when it's so fast that it's one with them all, and from when to when the beam's there",
    "SUMMON": "when the small ones come", "RISE": "how he comes: up, his shards after him, his eye open, his roar",
    "ROAR": "", "DEATH": "his end: his shards fall, he cracks, his eye shuts, he bursts",
}


def write_shape(data):
    lines = ["// Made by tools/gen_magmatizm_anims.py from the way Magmatizm moves: when things happen in what he does (ticks from its", "// start), and where he and his shards are then. Don't change it here.", ""]
    for k, v in data.items():
        if ABOUT[k]:
            lines.append("/** %s */" % (ABOUT[k][0].upper() + ABOUT[k][1:] + "."))
        lines.append("export const %s = %s;" % (k, json.dumps(v).replace('"', "") if isinstance(v, dict) else json.dumps(v)))
    with open(SHAPE, "w") as f:
        f.write("\n".join(lines) + "\n")


def anims():
    out = {A + "float": floating(), A + "look": looking(), A + "dark": dark(), A + "bullets": bullets(), A + "impale": impale(), A + "beam": beam(),
           A + "summon": summon(), A + "rise": rise(), A + "roar": roar(), A + "death": death()}
    return out


def controllers():
    states = {"float": {"animations": ["float", "look", "dark"], "transitions": [{n: is_at("zt:anim", k + 1)} for k, n in enumerate(ACTS)], "blend_transition": 0.3}}
    for k, n in enumerate(ACTS):
        with_ = ["float"] + ([] if n == "rise" else ["look"]) + ([] if n == "beam" else ["dark"]) + [n]
        states[n] = {"animations": with_, "transitions": [{"float": not_at("zt:anim", k + 1)}], "blend_transition": 0.2 if n == "beam" else 0.3}
    return {"controller.animation.zt.magmatizm": {"initial_state": "float", "states": states}}


LOOKS = (("bullets", 17, -30, 6), ("impaling", 15, -40, 10), ("star", 27, -14, 4), ("joined", 100, -30, 6), ("rising", 50, -20, 4), ("roaring", 101, -24, 4), ("dying", 74, -20, 4), ("floating", 0, -30, 6))


def draw(job):
    from preview import pose_from_anims, render
    name, tick, yaw, pitch = job
    act = {"impaling": "impale", "star": "beam", "joined": "beam", "rising": "rise", "roaring": "rise", "dying": "death", "floating": None}.get(name, name)
    a = anims()
    ctx = {**CALM, "v.calm": 1 if act not in ("impale", "beam") else 0, "life_time": 1.2, "anim_time": s(tick)}
    use = [] if act == "death" else [(a[A + "float"], 1.2)] + ([] if act == "rise" else [(a[A + "look"], 1.2)]) + ([] if act == "beam" else [(a[A + "dark"], 0)])
    pose = pose_from_anims(use + ([(a[A + act], s(tick))] if act else []), ctx)
    RP = os.path.join(ROOT, "packs", "ZombieTitan_RP")
    render(os.path.join(RP, "models/entity/magmatizm.geo.json"), os.path.join(RP, "textures/entity/zt_magmatizm.png"), os.path.join(os.environ.get("LOOK", "/tmp"), "act_%s.png" % name),
           pose, yaw=yaw, pitch=pitch, size=620, hidden={"spark_halo", "dot_halo", *("%s%d" % (n, i) for n in ("line_halo", "spoke_halo") for i in FIVE)})


def main():
    a = anims()
    write_shape(shape(a))
    dump("animations/magmatizm.animation.json", {"format_version": "1.10.0", "animations": {**a, **minis(), **flights()}})
    dump("animation_controllers/magmatizm.animation_controllers.json", {"format_version": "1.10.0", "animation_controllers": controllers()})
    print("magmatizm: %d animations; his beam: %d bounces in %.1f s" % (len(a), len(FLIGHTS), sum(FLIGHTS) / 20))
    if "--look" in sys.argv:
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(3) as pool:
            list(pool.map(draw, LOOKS))


if __name__ == "__main__":
    main()
