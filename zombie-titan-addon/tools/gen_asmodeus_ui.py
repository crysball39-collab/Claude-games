"""Draws what shows Asmodeus on the screen and in the bag:

  textures/ui/zt/asmodeus_icon         his picture, which comes down on the screen when his key's been turned
                                       (ui/hud_screen.json puts it over the title that names him): himself, as he's
                                       modelled, rearing up before a burning star
  textures/ui/zt/asmodeus_bar_*        his boss bar
  textures/items/zt_soul_of_misery     what he leaves
  textures/items/zt_asmodeus_egg

    python3 tools/gen_asmodeus_ui.py             (after gen_asmodeus_art.py and gen_asmodeus_anims.py)
"""
import math
import os
import sys
import tempfile

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(__file__))
from gen_asmodeus_anims import CALM, moves, reaching  # noqa: E402
from gen_asmodeus_art import GUNMETAL, IVORY, MIND, RP  # noqa: E402
from gen_golem_art import egg  # noqa: E402
from gen_hotel_art import BAR_H, BAR_W, FRAME_H, FRAME_W, HX0, HY0, K, bar_back  # noqa: E402
from gen_magmatizm_art import lay, tones  # noqa: E402
from gen_tower_art import out  # noqa: E402
from legs import secs  # noqa: E402
from preview import pose_from_anims, render  # noqa: E402
from texlib import Canvas, fbm, to_image  # noqa: E402

CLEAR = (0, 0, 0, 0)
N = 256
FIRE = ((120, 14, 8), (226, 54, 14), (255, 138, 26), (255, 232, 140))
HELL = ((8, 40, 14), (28, 120, 36), (90, 220, 70), (220, 255, 190))


def seen(tick, size):
    """Himself, in the middle of his roar, from a little below."""
    sky = np.array((120, 160, 200))
    pose = pose_from_anims([(moves()["roar"].bake("roar"), secs(tick))], {**CALM, **reaching()})
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "him.png")
        render(os.path.join(RP, "models/entity/asmodeus.geo.json"), os.path.join(RP, "textures/entity/asmodeus/asmodeus_0.png"), p, pose, yaw=-17, pitch=-5, size=size, hidden={"flash", "glow"}, scale_px=size / 76)
        im = np.array(Image.open(p).convert("RGBA"))
    im[..., 3] = np.where(np.all(im[..., :3] == sky, axis=2), 0, 255)
    im[im[..., 3] == 0] = 0
    return Image.fromarray(im)


def star(x, y, r, wide):
    """How near a point is to the lines of a five-pointed star, its point up."""
    tips = [(math.sin(math.radians(144 * k)) * r, -math.cos(math.radians(144 * k)) * r) for k in range(6)]
    d = np.full(x.shape, 1e9)
    for (ax, ay), (bx, by) in zip(tips, tips[1:]):
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
        d = np.minimum(d, np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)))
    return np.clip(1 - d / wide, 0, 1)


def icon():
    big = N * 2
    yy, xx = (np.mgrid[0:big, 0:big] + 0.5) / big * 2 - 1
    r, a = np.hypot(xx, yy), np.arctan2(xx, -yy)
    n, m = fbm(big, big, 20001, cell=34, octaves=4), fbm(big, big, 20002, cell=90, octaves=3)
    im = np.zeros((big, big, 4))
    # tongues of fire all round a dark disc
    tongue = 0.80 + 0.13 * np.abs(np.sin(a * 9 + m * 9)) ** 1.6 * (0.55 + 0.9 * n) + 0.03 * np.sin(a * 23 + n * 7)
    heat = np.clip((tongue - r) / 0.16, 0, 1)
    fire = tones(np.clip(heat * 0.95 + (n - 0.5) * 0.5, 0, 1), FIRE)
    on = r < tongue
    im[on] = fire[on]
    im[..., 3] = np.where(on, 255, 0)
    dark = r < 0.765
    im[dark] = np.append(np.array((30, 9, 8)), 255) + np.dstack([(n - 0.4) * k for k in (34, 9, 8, 0)])[dark]
    glow = np.clip(1 - np.abs(r - 0.70) / 0.05, 0, 1)
    glow = np.maximum(glow, star(xx, yy, 0.70, 0.055))
    halo = np.maximum(np.clip(1 - np.abs(r - 0.70) / 0.16, 0, 1), star(xx, yy, 0.70, 0.17)) ** 2
    lit = np.clip(im[..., :3] + halo[..., None] * np.array((190, 44, 8)), 0, 255)
    im[..., :3] = np.where((dark & (halo > 0))[..., None], lit, im[..., :3])
    core = tones(np.clip(glow * 1.1 + (n - 0.5) * 0.4, 0, 1), FIRE)
    hot = (glow > 0.12) & dark
    im[hot] = core[hot]
    back = to_image(im)
    # and he before it, with a dark edge and the fire's light round him
    him = seen(30, big)
    shape = him.getchannel("A")
    wide = shape.filter(ImageFilter.MaxFilter(13))
    light = Image.new("RGBA", him.size, (255, 120, 30, 0))
    light.putalpha(wide.filter(ImageFilter.GaussianBlur(13)).point(lambda v: int(v * 0.8)))
    edge = Image.new("RGBA", him.size, (12, 5, 6, 0))
    edge.putalpha(shape.filter(ImageFilter.MaxFilter(7)))
    for layer in (light, edge, him):
        back.alpha_composite(layer)
    back = back.resize((N, N), Image.LANCZOS)
    px = np.array(back).astype(float)
    px[..., :3] = np.clip((px[..., :3] - 118) * 1.12 + 126, 0, 255)
    to_image(px).save(out("textures", "ui", "zt", "asmodeus_icon.png"))


def bar():
    """A trough of black iron, a blade over each end of it and his face in the middle; what fills it is his fire, going from green to red."""
    bar_back("asmodeus", (14, 10, 12))
    h, w = BAR_H * K, BAR_W * K
    n, m = fbm(w, h, 20011, cell=8, octaves=3), fbm(w, h, 20012, cell=15, octaves=2)
    yy, xx = np.mgrid[0:h, 0:w]
    v = (n - 0.5) * 1.2 + 0.62 - np.abs(yy / h - 0.4) * 0.8
    k = np.clip(xx / w * 1.2 - 0.1 + (m - 0.5) * 0.5, 0, 1)[..., None]
    fill = tones(v, FIRE) * (1 - k) + tones(v, HELL) * k        # (what's left last of it is the fire of his last phase)
    fill[..., 3] = 255
    to_image(fill).save(out("textures", "ui", "zt", "asmodeus_bar_fill.png"))
    h, w = FRAME_H * K, FRAME_W * K
    fr = np.zeros((h, w, 4))
    yy, xx = np.mgrid[0:h, 0:w]
    ux, uy = (xx + 0.5) / K, (yy + 0.5) / K
    x0, y0, x1, y1 = HX0, HY0, HX0 + BAR_W, HY0 + BAR_H
    mid = (x0 + x1) / 2
    trough = (ux >= x0) & (ux < x1) & (uy >= y0) & (uy < y1)
    rim = (ux > x0 - 5) & (ux < x1 + 5) & (uy > y0 - 3) & (uy < y1 + 3) & ~trough
    iron = tones(np.clip(fbm(w, h, 20013, cell=10, octaves=4) * 1.1, 0, 1), GUNMETAL)
    fr[rim] = iron[rim]
    fr[rim & (uy < y0 - 2)] = (112, 110, 122, 255)
    fr[rim & (uy > y1 + 2)] = (8, 8, 10, 255)
    # rivets, and green light between the plates
    fr[rim & (np.abs((ux - x0) % 13 - 6.5) < 0.55) & (np.abs(uy - (y0 - 1.4)) < 0.55)] = (166, 164, 176, 255)
    fr[rim & ((ux - x0) % 13 < 0.9) & (uy < y0 + 1)] = (90, 224, 72, 255)
    fr[rim & ((ux - x0) % 13 < 0.9) & (uy > y1 - 1)] = (40, 130, 40, 255)
    # a blade over each end, and two more before his face
    for s in (-1, 1):
        for x, long, thick in ((mid + s * 91, 21, 3.5), (mid + s * 40, 17, 2.6)):
            t = np.clip((uy - (y1 + 6 - long)) / long, 0, 1)
            bow = x + s * (6.5 * np.sin(t * math.pi * 0.9) - 3)
            on = (np.abs(ux - bow) < thick * (1 - t) ** 0.6 + 0.15) & (uy > y1 + 6 - long) & (uy < y1 + 6)
            fr[on] = (22, 22, 26, 255)
            fr[on & ((ux - bow) * s > thick * (1 - t) ** 0.6 * 0.35)] = (132, 130, 146, 255)
            fr[on & (t < 0.18)] = (104, 62, 36, 255)
    # his face: the folds of his brain over it, brows, eyes, and his teeth
    ex, ey = ux - mid, uy - (y0 - 1.0)
    head = (np.hypot(ex / 1.28, ey * 1.0) < 12.4) & (ey < 8.4)
    rimmed = (np.hypot(ex / 1.28, ey * 1.0) < 13.5) & (ey < 9.4)
    fr[rimmed] = (14, 8, 7, 255)
    fold = np.abs(np.sin(np.abs(ex) * 0.62 + 1.9 * np.sin(ey * 0.55 + np.abs(ex) * 0.21)))
    skin = tones(np.clip(0.22 + fold * 0.62 - (ey + 2) * 0.012, 0, 1), MIND)
    skin[..., 3] = 255
    fr[head] = skin[head]
    fr[head & (np.abs(ex) < 0.6) & (ey < -3)] = (36, 20, 14, 255)
    for s in (-1, 1):
        u, v2 = ex * s - 5.4, ey + 1.2 + (ex * s - 5.4) * 0.40
        fr[head & (np.abs(u) < 4.3) & (np.abs(v2 + 1.6) < 1.1)] = (36, 20, 14, 255)
        fr[head & (np.abs(u) < 3.5) & (np.abs(v2) < 1.9 * (1 - np.abs(u) / 3.9))] = (16, 6, 6, 255)
        fr[head & (np.abs(u) < 2.9) & (np.abs(v2) < 1.4 * (1 - np.abs(u) / 3.1))] = (255, 84, 44, 255)
        fr[head & (np.abs(u) < 0.45) & (np.abs(v2) < 1.2)] = (255, 232, 190, 255)
    fr[head & (np.abs(ex) < 7.6) & (np.abs(ey - 5.0) < 2.5)] = (40, 8, 8, 255)
    tooth = np.abs((ex + 30) % 2.5 - 1.25)
    fr[head & (np.abs(ex) < 7.2) & (ey > 2.6) & (ey - 2.6 < 2.5 - tooth * 1.9)] = (*IVORY[2], 255)
    fr[head & (np.abs(ex) < 7.2) & (ey < 7.4) & (7.4 - ey < 2.1 - np.abs((ex + 31.25) % 2.5 - 1.25) * 1.7)] = (*IVORY[1], 255)
    fr[..., 3] = np.where(fr[..., 3] > 0, 255, 0)
    to_image(fr).save(out("textures", "ui", "zt", "asmodeus_bar_frame.png"))


INK = {".": None, "k": (22, 8, 30), "d": (58, 16, 84), "v": (110, 30, 156), "V": (172, 62, 226), "p": (232, 138, 255), "P": (255, 224, 255),
       "b": (54, 32, 24), "c": (126, 82, 54), "C": (190, 132, 90), "g": (96, 236, 76), "w": (236, 222, 188), "r": (70, 10, 14)}
# violet fire in three tongues, and his face in the heart of it
SOUL = (
    "..d.....d....d..",
    "..vd...dVd..dv..",
    "..Vv.d.vVv.dvV..",
    ".dpVdvdVpVdvVpd.",
    ".vVpVVvppVvVpVv.",
    "dVpPpcCccCcpPpVd",
    "vVpPcCbCCbCcPpVv",
    "vVpPCbbCCbbCPpVv",
    "vVpPCgbccbgCPpVv",
    "dVpPcCggCggcPpVd",
    "dvVpccCbbCccpVvd",
    ".vVpPwrwrwrPpVv.",
    ".dvVprwrwrwpVvd.",
    "..dvVVpppPVVvd..",
    "...ddvvVVvvdd...",
    "......dddd......",
)


def sprite(rows):
    c = Canvas(16, 16, CLEAR)
    for y, row in enumerate(rows):
        for x, k in enumerate(row):
            if INK[k]:
                c.px(x, y, INK[k])
    return c


def main():
    icon()
    bar()
    sprite(SOUL).save(out("textures", "items", "zt_soul_of_misery.png"))
    egg(out("textures", "items", "zt_asmodeus_egg.png"), (150, 99, 67), ((34, 31, 34), (96, 236, 76), (226, 54, 14)), 20021)


if __name__ == "__main__":
    main()
