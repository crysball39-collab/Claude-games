"""Makes what's heard as Asmodeus is called up:

  asmodeus_theme.ogg     his theme: slow, heavy metal in D minor, 91 beats a minute, 32 bars that loop without a seam
  asmodeus_shout.ogg     "ASMODEUS! THE DEMONIC MASTERMIND!", yelled by a rock singer over a crash of guitars

The theme is an original piece, and every sound in it is made here: plucked strings (Karplus-Strong) through an
amplifier that's turned up too far and the speaker it hangs on, drums, a church bell, a choir and an organ.
The words are in tools/voice/asmodeus_shout.flac: shouted by a free voice model (Qwen3-TTS 1.7B VoiceDesign, Apache 2.0) that
was asked for a rock star yelling to a stadium, the best of 32 takes. What he said is left as he said it: nothing's drawn out
or pitched up (that's what makes a voice sound like a robot's). It's only played a little slower, as a tape is, which makes
a bigger man of him, and then put through what a singer's voice goes through: a microphone that's pushed, a hall, and a band.

    python3 tools/gen_asmodeus_audio.py
"""
import os
import shutil
import subprocess
import sys

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SOUNDS = os.path.join(ROOT, "packs", "ZombieTitan_RP", "sounds", "zt")
VOICE = os.path.join(ROOT, "tools", "voice", "asmodeus_shout.flac")
SR = 32000
BARS = 32
N = 2700000                                                 # (a length that's quick to work with: 91 beats a minute)
BEAT = N / SR / (BARS * 4)
NAMES = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def hz(name):
    """"Ab3" -> 207.65"""
    return 440.0 * 2 ** ((NAMES[name[:-1]] + 12 * int(name[-1]) - 57) / 12)


def secs(t):
    return np.arange(int(t * SR)) / SR


class Track:
    """As long as the theme; what's put in near its end goes on at its beginning."""
    def __init__(self, n=N):
        self.buf = np.zeros(n)

    def add(self, start, wave, gain=1.0):
        n = len(self.buf)
        i = int(round(start * SR)) % n
        while len(wave):
            k = min(len(wave), n - i)
            self.buf[i:i + k] += wave[:k] * gain
            wave, i = wave[k:], 0


def nice(n):
    """The next length a Fourier transform is quick with."""
    while True:
        m = n
        for p in (2, 3, 5):
            while m % p == 0:
                m //= p
        if m == 1:
            return n
        n += 1


def shaped(x, curve):
    """Through a filter: curve says how much is let through at each frequency. (Round and round: what loops still does.)"""
    n = nice(len(x))
    f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x, n) * curve(np.maximum(f, 1.0)), n)[:len(x)]


def peak(f, at, wide, db):
    """A hill (or a dip) of so many octaves about a frequency."""
    return 10 ** (db / 20 * np.exp(-(np.log2(f / at) / wide) ** 2))


def low(f, cut, order=2):
    return 1 / np.sqrt(1 + (f / cut) ** (2 * order))


def high(f, cut, order=2):
    return 1 / np.sqrt(1 + (cut / f) ** (2 * order))


def speaker(f):
    """What a guitar's speaker makes of it: no lows to speak of, a hollow in the middle, a bite, and nothing on top."""
    return high(f, 82, 3) * low(f, 4700, 5) * peak(f, 125, 0.55, 3.5) * peak(f, 480, 0.7, -5) * peak(f, 2500, 0.6, 6)


_strings = {}


def string(freq, long, muted, seed):
    """A plucked string. (Each round of it's worked out from the one before, a whole round at a time.)"""
    key = (round(freq, 3), round(long, 4), muted, seed)
    if key in _strings:
        return _strings[key]
    n = int(long * SR)
    soft = 0.42 if muted else 0.24
    period = SR / freq - soft
    p = int(period)
    frac = period - p
    keep = 0.968 if muted else 0.9985 if freq < 180 else 0.9965
    w = ((1 - soft) * (1 - frac) * keep, (soft * (1 - frac) + (1 - soft) * frac) * keep, soft * frac * keep)
    rng = np.random.default_rng(seed + int(freq * 10))
    y = np.zeros(n + 2 * p + 4)
    pluck = rng.uniform(-1, 1, p + 2)
    pluck = np.convolve(pluck, [0.25, 0.5, 0.25], "same")
    # (picked near the bridge: it lacks what's got a knot there)
    pluck -= 0.7 * np.roll(pluck, max(1, p // 8))
    y[2:p + 4] = pluck
    for i in range(p + 4, n + p + 4, p):
        a, b = i - p, i
        y[i:i + p] = (w[0] * y[a:b] + w[1] * y[a - 1:b - 1] + w[2] * y[a - 2:b - 2])[:len(y[i:i + p])]
    out = y[2:n + 2] * np.minimum(1, (n - np.arange(n)) / (0.012 * SR))
    _strings[key] = out / 0.8
    return _strings[key]


def amp(x, gain, bias=0.12):
    y = np.tanh(x * gain + bias) - np.tanh(bias)
    return np.tanh(y * 1.8)


# =============================================================================
# The drums
# =============================================================================
def kick():
    t = secs(0.3)
    body = np.sin(2 * np.pi * np.cumsum(48 + 120 * np.exp(-t * 34)) / SR) * np.exp(-t * 11)
    rng = np.random.default_rng(1)
    beater = np.convolve(rng.standard_normal(len(t)), [1, -0.9], "same") * np.exp(-t * 260) * 0.5
    return np.tanh((body * 1.2 + beater) * 1.3)


def snare():
    t = secs(0.34)
    noise = np.random.default_rng(2).standard_normal(len(t))
    noise = shaped(noise, lambda f: high(f, 900) * low(f, 9500) * peak(f, 3200, 0.8, 5))
    skin = np.sin(2 * np.pi * np.cumsum(196 + 60 * np.exp(-t * 60)) / SR) * np.exp(-t * 24) + 0.6 * np.sin(2 * np.pi * 338 * t) * np.exp(-t * 34)
    return np.tanh(noise * np.exp(-t * 15) * 0.75 + skin * 0.95)


def tom(freq):
    t = secs(0.5)
    return np.sin(2 * np.pi * np.cumsum(freq * (1 + 0.5 * np.exp(-t * 22))) / SR) * np.exp(-t * 7.5) + np.random.default_rng(3).standard_normal(len(t)) * np.exp(-t * 120) * 0.2


def cymbal(long, seed, bright=5200):
    t = secs(long)
    rng = np.random.default_rng(seed)
    x = rng.standard_normal(len(t)) * 0.8
    for f in rng.uniform(2300, 9800, 14):
        x += np.sign(np.sin(2 * np.pi * f * t + rng.uniform(0, 6))) * 0.16
    return shaped(x, lambda f: high(f, bright, 2)) * np.exp(-t * 3.4 / long) * np.minimum(1, t * 900) * np.minimum(1, (long - t) * 30)


def drums(hits):
    """hits: what's hit, on which beat, and how hard."""
    kit = {"k": kick(), "s": snare(), "h": cymbal(0.07, 5, 6800) * 0.5, "o": cymbal(0.32, 6, 6400) * 0.5, "c": cymbal(2.6, 7), "C": cymbal(3.2, 8, 4300), "1": tom(150), "2": tom(112), "3": tom(82)}
    dry, room, tops = Track(), Track(), Track()
    for what, beat, much in hits:
        w = kit[what]
        if what in "hocC":
            tops.add(beat * BEAT, w, much)
        else:
            dry.add(beat * BEAT, w, much)
            room.add(beat * BEAT, w, much * (0.2 if what == "k" else 1.0))
    return dry.buf, room.buf, tops.buf


# =============================================================================
# What isn't a guitar
# =============================================================================
def bell(freq, long=6.0):
    t = secs(long)
    parts = ((0.5, 0.9, 0.5), (1.0, 1.0, 0.8), (1.19, 0.7, 1.0), (1.5, 0.45, 1.3), (2.0, 0.65, 1.6), (2.74, 0.35, 2.4), (3.0, 0.3, 2.8), (4.07, 0.25, 4.2), (5.43, 0.16, 6.0))
    return sum(a * np.sin(2 * np.pi * freq * k * t) * np.exp(-t * d) for k, a, d in parts) * np.minimum(1, t * 700)


def choir(freq, long, seed):
    """Ten of them on a note, none of them quite on it."""
    t = secs(long + 0.5)
    rng = np.random.default_rng(seed)
    x = np.zeros(len(t))
    for _ in range(10):
        f = freq * 2 ** (rng.normal(0, 7) / 1200) * (1 + 0.0055 * np.sin(2 * np.pi * rng.uniform(4.6, 5.8) * t + rng.uniform(0, 6)))
        x += 2 * ((np.cumsum(f) / SR + rng.random()) % 1.0) - 1
    x = shaped(x, lambda f: high(f, 130) * low(f, 5200, 2) * (0.16 + peak(f, 640, 0.32, 16) * 0.16 + peak(f, 1090, 0.25, 13) * 0.14 + peak(f, 2650, 0.22, 9) * 0.1))
    return x * np.minimum(1, t / 0.28) * np.minimum(1, (long + 0.5 - t) / 0.55) * 0.1


def organ(freq, long):
    t = secs(long)
    x = sum(a * np.sin(2 * np.pi * freq * k * t + k) for k, a in ((0.5, 0.5), (1, 1.0), (1.5, 0.35), (2, 0.8), (3, 0.5), (4, 0.45), (6, 0.25), (8, 0.22)))
    return np.tanh(x * 0.7) * np.minimum(1, t / 0.006) * np.minimum(1, (long - t) / 0.02)


def lead(notes, detune, seed):
    """A sung line on a guitar that never lets go of a note: (beat, beats, note) each."""
    out = Track()
    rng = np.random.default_rng(seed)
    for beat, long, name in notes:
        t = secs(long * BEAT * 0.985)
        f = hz(name) * 2 ** (detune / 1200)
        # (each is reached for from a little below, and shakes more the longer it's held)
        bend = -0.055 * np.exp(-t * 26)
        shake = 0.010 * np.clip((t - 0.22) / 0.4, 0, 1) * np.sin(2 * np.pi * (5.5 + rng.uniform(-0.2, 0.2)) * t)
        ph = np.cumsum(f * (1 + bend + shake)) / SR
        x = (2 * (ph % 1.0) - 1) + 0.55 * np.where((ph * 1.0) % 1.0 < 0.22, 1.0, -0.28)
        pick = rng.standard_normal(len(t)) * np.exp(-t * 180) * 0.7
        out.add(beat * BEAT, (x + pick) * (0.75 + 0.25 * np.exp(-t * 3)) * np.minimum(1, t / 0.004) * np.minimum(1, (t[-1] - t) / 0.02))
    return out.buf


def hall(x, long, seed, cut=5200):
    """The room it's in: two of them, for the two ears."""
    n, full = int(long * SR), nice(len(x))
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    wave = np.fft.rfft(x, full)
    out = []
    for _ in range(2):
        h = shaped(rng.standard_normal(n), lambda f: high(f, 180) * low(f, cut, 1)) * np.exp(-t * 6.9 / long) * np.minimum(1, t / 0.012)
        out.append(np.fft.irfft(wave * np.fft.rfft(h, full), full)[:len(x)] * 0.055)
    return out


# =============================================================================
# The piece
# =============================================================================
# a riff: (on which eighth, how many, how far above the low D, whether the hand damps it)
RIFF = ((0, 3, 0, 0), (3, 1, 0, 1), (4, 1, 0, 1), (5, 1, 1, 0), (6, 2, 0, 0), (8, 2, 6, 0), (10, 1, 0, 1), (11, 1, 0, 1), (12, 2, 5, 0), (14, 1, 3, 0), (15, 1, 1, 0))
TURN = ((0, 3, 0, 0), (3, 1, 0, 1), (4, 1, 0, 1), (5, 1, 1, 0), (6, 2, 3, 0), (8, 2, 8, 0), (10, 2, 6, 0), (12, 2, 5, 0), (14, 2, 1, 0))
# the tune: what's played under it, bar by bar, and the tune itself: (beat, beats, note)
UNDER = ("D", "Bb", "G", "A", "D", "F", "Eb", "A")
OVER = (0, 8, 5, 7, 0, 3, 1, 7)
TUNE = ((0, 1.5, "A4"), (1.5, .5, "D5"), (2, 2, "F5"), (4, 1, "E5"), (5, .5, "F5"), (5.5, .5, "E5"), (6, 2, "D5"), (8, 1.5, "Bb4"), (9.5, .5, "D5"), (10, 2, "G5"),
        (12, .5, "F5"), (12.5, .5, "E5"), (13, 1, "C#5"), (14, 2, "A4"), (16, 1.5, "A4"), (17.5, .5, "D5"), (18, 2, "A5"), (20, 1, "G5"), (21, .5, "F5"), (21.5, .5, "G5"),
        (22, 1, "F5"), (23, 1, "C5"), (24, 1.5, "Eb5"), (25.5, .5, "F5"), (26, 1, "G5"), (27, 1, "Bb5"), (28, 2, "A5"), (30, .5, "G5"), (30.5, .5, "F5"), (31, .5, "E5"), (31.5, .5, "C#5"))
BELOW = {"A4": "F4", "D5": "Bb4", "F5": "D5", "E5": "C#5", "Bb4": "G4", "G5": "Eb5", "C#5": "A4", "A5": "F5", "C5": "A4", "Eb5": "Bb4", "Bb5": "G5"}
# the fast part: on which sixteenths of two bars the hand comes up, and how far above the low D
STABS = ((0, 0), (3, 1), (6, 0), (10, 3), (12, 1), (16, 6), (19, 5), (22, 6), (26, 5), (28, 3), (30, 1))
WHEEL = (("D4", "F4", "Ab4", "D5"), ("Eb4", "Gb4", "A4", "Eb5"), ("E4", "G4", "Bb4", "E5"), ("C#4", "E4", "G4", "Bb4"))


def compose():
    chords, hits, bass = [], [], []                         # (beat, beats, semitones above D2, damped); hits; (beat, beats, semitones)
    for bar in range(0, 8, 2):                              # ---- eight bars of the riff
        for at, long, up, damp in (TURN if bar in (2, 6) else RIFF):
            chords.append((bar * 4 + at / 2, long / 2, up, damp))
            bass.append((bar * 4 + at / 2, long / 2, up))
    for bar, up in enumerate(OVER):                         # ---- eight of the tune
        b = 32 + bar * 4
        for at, long, damp in ((0, 1.5, 0), (1.5, .25, 1), (1.75, .25, 1), (2, 1.5, 0), (3.5, .25, 1), (3.75, .25, 1)):
            chords.append((b + at, long, up, damp))
        bass += [(b + k / 2, 0.5, up) for k in range(8)]
    for bar in range(16, 24, 2):                            # ---- eight at twice the pace
        b = bar * 4
        lift = 0 if bar < 20 else (3 if bar == 20 else 5)
        open_ = dict(STABS)
        for k in range(32):
            up = open_.get(k)
            chords.append((b + k / 4, 0.25, lift + (up if up is not None else 0), up is None))
        bass += [(b + k / 4, 0.25, lift) for k in range(32)]
    for bar, up in enumerate((0, 6, 8, 7, 0, 6, 5, 7)):     # ---- and eight held, before it goes round
        b = 96 + bar * 4
        chords += [(b, 3.0, up, 0), (b + 3, .5, up, 1), (b + 3.5, .5, up, 1)]
        bass += [(b, 3.0, up), (b + 3, .5, up), (b + 3.5, .5, up)]
    # ---- drums
    for bar in range(BARS):
        b = bar * 4
        if bar < 8 or bar >= 24:                            # half as fast: the snare on the third beat
            hits += [("k", b, 1), ("s", b + 2, 1), ("k", b + 1.5, .7), ("k", b + 3, .8), ("k", b + 3.5, .6 if bar % 2 else 0)]
            hits += [("o" if bar >= 24 else "h", b + k, .8) for k in range(4)]
        elif bar < 16:
            hits += [("k", b + k, g) for k, g in ((0, 1), (.75, .6), (1.5, .9), (2.5, .8), (2.75, .6))] + [("s", b + 1, 1), ("s", b + 3, 1)]
            hits += [("h", b + k / 2, .9 if k % 2 == 0 else .55) for k in range(8)]
        else:
            hits += [("k", b + k / 4, .85 if k % 4 == 0 else .62) for k in range(16)] + [("s", b + k + .5, 1) for k in range(4)]
            hits += [("o", b + k, .7) for k in range(4)]
        if bar % 8 == 0:
            hits += [("C", b, 1)]
        elif bar % 4 == 0 or (16 <= bar < 24 and bar % 2 == 0):
            hits += [("c", b, .75)]
        if bar % 8 == 7:                                    # (and round the toms into the next part)
            hits += [(w, b + 2 + k / 4, .85) for k, w in enumerate("s1122333" if bar != 31 else "ss112233")]
    return chords, bass, hits


def theme():
    chords, bass, hits = compose()
    # ---- the guitars: two of them play the same, one at each side, never quite together
    sides = []
    for seed, cents, late in ((11, -4, 0.0), (23, 5, 0.007)):
        di = Track()
        for beat, long, up, damp in chords:
            f = hz("D2") * 2 ** (up / 12 + cents / 1200)
            w = sum(string(f * k, long * BEAT * (0.9 if damp else 0.985), bool(damp), seed) * g for k, g in ((1, 1.0), (1.4983, 0.8), (2, 0.55)))
            di.add(beat * BEAT + late, w, 1.25 if damp else 0.62)
        sides.append(shaped(amp(shaped(di.buf, lambda f: high(f, 95, 1) * peak(f, 900, 1.2, 4)), 9.0), speaker))
    # ---- the bass
    di = Track()
    for beat, long, up in bass:
        di.add(beat * BEAT, string(hz("D1") * 2 ** (up / 12), long * BEAT * 0.97, False, 31), 0.8)
    low_end = shaped(di.buf, lambda f: low(f, 240, 2)) * 0.9 + shaped(amp(di.buf, 5.0), lambda f: high(f, 160) * low(f, 2600, 3)) * 0.4
    # ---- the tune, in the second part alone and then in two voices, and over the last part an octave down
    first = [(32 + b, d, n) for b, d, n in TUNE]
    second = [(32 + b, d, BELOW[n]) for b, d, n in TUNE if b >= 16]
    last = [(96, 4, "D5"), (100, 4, "Ab4"), (104, 3, "Bb4"), (107, 1, "D5"), (108, 4, "C#5"), (112, 3, "F5"), (115, 1, "D5"), (116, 4, "Ab4"), (120, 3, "G4"), (123, 1, "Bb4"), (124, 2, "A4"), (126, 2, "C#5")]
    tune = shaped(amp(lead(first + last, 3, 41), 2.6), lambda f: speaker(f) * peak(f, 1300, 0.6, 5))
    other = shaped(amp(lead(second, -4, 43), 2.6), lambda f: speaker(f) * peak(f, 1300, 0.6, 5))
    # ---- the choir, the organ and the bell
    sung, played, tolled = Track(), Track(), Track()
    voices = {"D": ("D3", "A3", "D4", "F4"), "Bb": ("Bb2", "F3", "D4", "Bb3"), "G": ("G2", "G3", "D4", "Bb3"), "A": ("A2", "E3", "C#4", "A3"), "F": ("F2", "A3", "C4", "F4"),
              "Eb": ("Eb3", "G3", "Bb3", "Eb4"), "Ab": ("Ab2", "D3", "Ab3", "D4")}
    held = [(0, 8, "D"), (8, 4, "D"), (12, 4, "Ab"), (16, 8, "D"), (24, 4, "D"), (28, 4, "A")]
    held += [(32 + 4 * k, 4, c) for k, c in enumerate(UNDER)] + [(96 + 4 * k, 4, c) for k, c in enumerate(("D", "Ab", "Bb", "A", "D", "Ab", "G", "A"))]
    for beat, long, c in held:
        for k, n in enumerate(voices[c]):
            sung.add(beat * BEAT, choir(hz(n), long * BEAT, 50 + k), 1.0 if beat >= 96 else 0.62 if beat >= 32 else 0.8)
    for k in range(128):                                    # (the fast part: broken chords that turn and turn)
        notes = WHEEL[(k // 16) % 4 if k < 96 else (3 - (k // 8) % 2)]
        played.add((64 + k / 4) * BEAT, organ(hz(notes[(0, 1, 2, 3, 2, 1, 2, 3)[k % 8]]), BEAT * 0.24))
    for beat in (0, 16, 64, 96, 104, 112, 120):
        tolled.add(beat * BEAT, bell(hz("D4") if beat != 104 else hz("Bb3")))
    # ---- and all of it together
    dry, room, tops = drums(hits)
    left, right = sides
    hall_l, hall_r = hall(room * 0.8 + tune * 0.5 + other * 0.5 + sung.buf * 0.9 + played.buf * 0.35 + tolled.buf * 0.55, 1.9, 61)
    mid = dry * 1.05 + low_end * 0.80 + tune * 0.34 + sung.buf * 0.42 + tolled.buf * 0.13
    out = []
    for g, h, side, far in ((left, hall_l, 1, right), (right, hall_r, -1, left)):
        out.append(mid + g * 0.52 + far * 0.10 + other * (0.34 if side > 0 else 0.16) + played.buf * (0.12 if side > 0 else 0.19) + tops * (0.30 if side > 0 else 0.25) + h * 0.85)
    mix = np.stack(out, axis=1)
    mix = np.stack([shaped(mix[:, k], lambda f: high(f, 34, 2)) for k in (0, 1)], axis=1)
    level = np.sqrt((mix ** 2).mean())
    return np.tanh(mix / level * 0.30) / np.tanh(1.6) * 0.66        # (headroom: Vorbis overshoots what's sharp)


# =============================================================================
# The shout
# =============================================================================
def decode(path, rate):
    """A sound file's only channel, at a rate."""
    raw = subprocess.run([tool(), "-loglevel", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", str(rate), "pipe:1"], check=True, stdout=subprocess.PIPE).stdout
    return np.frombuffer(raw, dtype="<f4").astype(np.float64)


def evened(x, fast=0.006, slow=0.11, much=0.55):
    """Through a compressor: what's quiet comes up to what's loud."""
    k = np.abs(x)
    up, down = np.exp(-1 / (fast * SR)), np.exp(-1 / (slow * SR))
    # (looked at a little at a time: it's as good as every sample, and a hundred times as quick)
    step = 32
    peaks = np.maximum.reduceat(k, np.arange(0, len(k), step))
    up, down = up ** step, down ** step
    env, level = np.zeros(len(peaks)), 0.0
    for i, p in enumerate(peaks):
        level = p + (level - p) * (up if p > level else down)
        env[i] = level
    env = np.interp(np.arange(len(x)), np.arange(len(peaks)) * step + step / 2, env)
    return x * (np.maximum(env, 0.02) / env.max()) ** -much


def shout(slow=0.87, rough=0.4, band_=0.38, far=0.22):
    """slow: how fast he's played; rough: how much of the pushed microphone there is in it; band_: how loud the guitars and
    drums are; far: how much of the room there is."""
    voice = decode(VOICE, int(round(SR / slow)))              # (at the wrong rate: slower, and as much lower)
    words = len(voice)
    n = words + int(1.9 * SR)
    voice = np.concatenate([voice, np.zeros(n - words)])
    voice /= np.abs(voice).max()
    sung = evened(shaped(voice, lambda f: high(f, 95, 2) * peak(f, 210, 0.6, 2.0) * peak(f, 480, 0.6, -2.0) * peak(f, 3000, 0.7, 4.0) * peak(f, 7500, 0.7, 2.0)))
    sung /= np.abs(sung).max()
    # (only the middle of it is pushed, and it's mixed in under the clean one)
    pushed = shaped(amp(shaped(sung, lambda f: high(f, 260, 2) * low(f, 3600, 2)), 2.6, 0.18), lambda f: high(f, 220, 2) * low(f, 5600, 2))
    said = sung + pushed * rough
    # the hall sends it back once, from its far end, and that's only heard once it's all been said
    after = np.clip((np.arange(n) - words + 0.25 * SR) / (0.2 * SR), 0.16, 1)
    echo = np.zeros(n)
    for k, g in ((1, 0.34), (2, 0.15), (3, 0.06)):
        d = int(0.31 * SR * k)
        echo[d:] += shaped(said, lambda f: high(f, 250) * low(f, 3800 / k, 1))[:-d] * g
    echo *= after
    # and what it's yelled over: guitars, and the drums that hit with them, as he cries the name and once he's done (not in
    # between: a crash on "the demonic" would drown it); they give way to the voice, and swell when it's over
    loud = np.where(np.abs(voice[:words]) > 0.12)[0]
    starts = [int(loud[0]), int(loud[-1] - 0.03 * SR)]
    band = np.zeros(n)
    kit = (kick(), snare(), cymbal(3.2, 8, 4300))
    for k, s in enumerate(starts):
        long = ((starts + [n])[k + 1] - s) / SR
        f = hz("D2") * (1 if k else 2 ** (1 / 12))
        chord = sum(string(f * m * c, min(long, 4.5), False, 71 + i) * g for i, (m, g, c) in enumerate(((1, 1, 1), (1.4983, .8, 1), (2, .6, 1), (1, .8, 1.004), (2, .5, .996))))
        for w, g in ((shaped(amp(chord, 7.0), speaker), 0.5), (kit[0], 0.9), (kit[1], 0.5), (kit[2], 0.28)):
            w = w[:n - s]
            band[s:s + len(w)] += w * g
    level = np.sqrt(np.maximum(0, shaped(np.concatenate([voice ** 2, np.zeros(SR)]), lambda f: low(f, 7, 2))[:n]))
    band *= 1 - 0.74 * np.clip(level / (np.percentile(level[:words], 80) + 1e-9), 0, 1)
    x = said * 0.9 + echo + band * band_
    room = hall(np.concatenate([said + band * 0.5, np.zeros(SR)]), 1.7, 81)[0][:n]
    x = x + room * far * np.maximum(after, 0.5)
    x = np.tanh(x / np.abs(x).max() * 1.25)
    x *= np.minimum(1, (n - np.arange(n)) / (0.5 * SR))
    return x / np.abs(x).max() * 0.86


# =============================================================================
def tool():
    found = shutil.which("ffmpeg")
    if not found:
        sys.exit("ffmpeg is needed for Asmodeus's sounds")
    return found


def encode(name, x, quality):
    """(Bit for bit the same each time.)"""
    x = np.atleast_2d(x.T).T
    path = os.path.join(SOUNDS, name + ".ogg")
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    subprocess.run([tool(), "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(SR), "-ac", str(x.shape[1]), "-i", "pipe:0", "-c:a", "libvorbis", "-q:a", str(quality),
                    "-fflags", "+bitexact", "-flags:a", "+bitexact", "-map_metadata", "-1", path], input=pcm, check=True)
    print("%s: %.1f s, %d KB" % (name, len(x) / SR, os.path.getsize(path) // 1024))


def main():
    encode("asmodeus_theme", theme(), 2.5)
    encode("asmodeus_shout", shout(), 4)


if __name__ == "__main__":
    main()
