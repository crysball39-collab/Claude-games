"""Synthesizes the Slingshot's own sounds, written to the resource pack's sounds/zt/ (the rest of what's heard of it
is the game's own: gen_slingshot_data.py says which):

  sling_ricochet_1..3.ogg   something small glances off something hard, and sings away
  sling_shatter_1..2.ogg    a shot that goes to pieces: a crack, and splinters that fly

Nothing is sampled; it's all sines and noise, encoded as gen_nuke_audio.py's are.

    python3 tools/gen_slingshot_audio.py
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from gen_floor1_audio import encode  # noqa: E402
from gen_nuke_audio import band, highpass, sweep, times  # noqa: E402


def ricochet(n, top, low, bend):
    """A tick as it strikes, and then a whine that sinks as it flies off, warbling as it tumbles."""
    t = times(0.62)
    rng = np.random.default_rng(20100 + n)
    f = low + (top - low) * np.exp(-t / bend)
    f = f * (1 + 0.03 * np.sin(2 * np.pi * (34 - 26 * t) * t))
    whine = sweep(f, ((1, 1.0), (2, 0.32), (3, 0.14))) * np.clip(t / 0.012, 0, 1) * np.exp(-t / 0.17)
    air = band(rng.standard_normal(len(t)), 1800, 7000) * np.exp(-t / 0.1) * 0.22
    tick = highpass(rng.standard_normal(len(t)), 2200) * np.exp(-t / 0.006) * 1.3
    ring = sum(g * np.sin(2 * np.pi * h * t) * np.exp(-t / d) for h, g, d in ((3180, 0.5, 0.03), (4710, 0.35, 0.022), (6350, 0.2, 0.015)))
    encode((whine * 0.75 + air + tick + ring) * np.clip((0.62 - t) / 0.08, 0, 1), "sling_ricochet_%d" % n, peak=0.62)


def shatter(n):
    """A hard crack, and five splinters that ring as they go."""
    t = times(0.7)
    rng = np.random.default_rng(20200 + n)
    s = highpass(rng.standard_normal(len(t)), 1400) * np.exp(-t / 0.014) * 1.5
    s += np.sin(2 * np.pi * 310 * t) * np.exp(-t / 0.02) * 0.8
    for k in range(5):
        late = 0.012 + k * 0.021 + rng.uniform(0, 0.012)
        d = t - late
        f = rng.uniform(2500, 5600)
        on = (d > 0) * np.exp(-np.maximum(d, 0) / rng.uniform(0.05, 0.13))
        s += on * (np.sin(2 * np.pi * f * d) + 0.45 * np.sin(2 * np.pi * f * 1.52 * d) + 0.25 * np.sin(2 * np.pi * f * 2.31 * d)) * rng.uniform(0.25, 0.5)
        s += on * band(rng.standard_normal(len(t)), 3000, 9000) * np.exp(-np.maximum(d, 0) / 0.01) * 0.5
    encode(s * np.clip((0.7 - t) / 0.1, 0, 1), "sling_shatter_%d" % n, peak=0.62)


def main():
    for n, how in enumerate(((3100, 900, 0.16), (2700, 760, 0.2), (3600, 1150, 0.13)), 1):
        ricochet(n, *how)
    for n in (1, 2):
        shatter(n)
    print("slingshot sounds written")


if __name__ == "__main__":
    main()
