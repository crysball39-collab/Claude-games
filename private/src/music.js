/* =============================================================================
   The chase music: an original piece made in code for the log monster chase.
   It is written in the mood of a dark horror chase theme - about 158 beats a
   minute, a heavy sub-bass and booming drums, and a tense minor key centred
   on D, full of clashing half steps (D against E-flat, B-flat against B).

   A two-bar intro, then a 16-bar loop that keeps building:
     A   driving four-on-the-floor kicks and a distorted 8th-note bass riff
     A'  the same, with a high tremolo line creeping down by half steps
     B   a heavy half-time drop with long bass notes and a dissonant pad
     C   the climax: double-time drums, pulsing bass and a rising riser
   ========================================================================== */

const BPM = 158;
const STEP = 60 / BPM / 4;                       // one sixteenth note, in seconds
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12); // MIDI note number to Hz

// the bass riff, one 8th note per entry (MIDI numbers: 38 = D2)
const RIFF_A = [
  [38, 38, 38, 39, 38, 38, 35, 38],
  [38, 38, 38, 39, 38, 38, 34, 34],
  [38, 38, 41, 39, 38, 38, 35, 38],
  [34, 34, 35, 35, 36, 36, 37, 37],
];
const PAD_A = [[50, 58], [51, 58], [50, 57], [47, 58]];
const HIGH_A2 = [70, 71, 70, 69];          // B-flat, B, B-flat, A: creeping by half steps
const BASS_B = [38, 39, 34, 35];           // long notes: D, E-flat, B-flat, B
const BASS_C = [38, 39, 41, 40];           // D, E-flat, F, E
const HIGH_C = [74, 75, 70, 71];
const CLUSTER = [62, 63, 70];              // D, E-flat and B-flat together

export class ChaseMusic {
  constructor(sound) {
    this.sound = sound;
    this.on = false;
  }

  get ok() { return this.sound.ok; }

  /** Starts the music, from the top or (after a pause) from a later sixteenth step. */
  start(fromStep = 0) {
    const s = this.sound;
    if (!s.ok || this.on) return;
    const ctx = s.ctx;
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.out.gain.exponentialRampToValueAtTime(0.6, ctx.currentTime + 0.6);
    // a little glue, and a dark top end like the mood it is going for
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -18;
    this.comp.ratio.value = 4;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 5200;
    this.out.connect(this.tone);
    this.tone.connect(this.comp);
    this.comp.connect(s.master);
    this.curve = makeCurve(6);
    this.step = fromStep;
    this.next = ctx.currentTime + 0.08;
    this.timer = setInterval(() => this._tick(), 40);
    this.on = true;
  }

  /** Stops the music: a hard cut by default, or a fade over `fade` seconds. */
  stop(fade = 0.08) {
    if (!this.on) return;
    this.on = false;
    clearInterval(this.timer);
    const ctx = this.sound.ctx, t = ctx.currentTime;
    const g = this.out.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.0001, g.value), t);
    g.exponentialRampToValueAtTime(0.0001, t + Math.max(0.03, fade));
    const out = this.out, tone = this.tone, comp = this.comp;
    setTimeout(() => { try { out.disconnect(); tone.disconnect(); comp.disconnect(); } catch (e) { /* gone */ } }, (fade + 0.5) * 1000);
  }

  _tick() {
    const ctx = this.sound.ctx;
    while (this.next < ctx.currentTime + 0.25) {
      this._play(this.step, this.next);
      this.step++;
      this.next += STEP;
    }
  }

  _play(i, t) {
    if (i < 32) { this._intro(i, t); return; }
    const j = i - 32;
    const bar = Math.floor(j / 16) % 16, st = j % 16, b4 = bar % 4;
    const cycle = Math.floor(j / 256);
    if (bar < 8) {
      // A and A': driving
      if (st % 4 === 0) this.kick(t);
      if (bar >= 4 && st === 10) this.kick(t, 0.7);
      if (st === 4 || st === 12) this.snare(t);
      if (st % 4 === 2) this.tick(t);
      if (st % 2 === 0) this.bass(t, RIFF_A[b4][st / 2], STEP * 1.8, st % 4 === 0 ? 1 : 0.8);
      if (st === 0) this.pad(t, PAD_A[b4], STEP * 16);
      if ((b4 === 1 || b4 === 3) && st === 14) this.stab(t, CLUSTER);
      if ((bar >= 4 || cycle > 0) && st === 0) this.tremolo(t, HIGH_A2[b4], STEP * 16);
      if (bar === 0 && st === 0) this.clang(t);
    } else if (bar < 12) {
      // B: the half-time drop
      if (st === 0 || st === 6) this.kick(t, 1.1);
      if (st === 8) this.snare(t, 1.2);
      if (st === 14) this.snare(t, 0.35);
      if (st === 0) {
        this.bass(t, BASS_B[b4], STEP * 11, 1.1);
        this.pad(t, [50, 51, 58], STEP * 16);
      }
      if (st === 12) this.bass(t, BASS_B[b4] + 12, STEP * 3.5, 0.8);
      if (bar === 8 && st === 0) this.clang(t);
      if (bar === 11 && st >= 12) this.tom(t, [196, 165, 131, 110][st - 12]);
    } else {
      // C: the climax
      if (st % 2 === 0) this.kick(t, st % 4 === 0 ? 1 : 0.65);
      if (st === 4 || st === 12) this.snare(t);
      if (bar === 15 && st >= 8) this.snare(t, 0.3 + (st - 8) * 0.08);
      this.bass(t, BASS_C[b4], STEP * 0.85, st % 4 === 0 ? 1 : 0.7);
      if (st === 0) {
        this.stab(t, CLUSTER);
        this.tremolo(t, HIGH_C[b4], STEP * 16);
      }
      if (bar === 15 && st === 0) this.riser(t, STEP * 16);
    }
  }

  /** Two bars: a growing drone, a heartbeat and a snare roll into the chase. */
  _intro(i, t) {
    if (i === 0) {
      this.drone(t, 26, STEP * 32);
      this.clang(t);
    }
    if (i === 0 || i === 3 || i === 16 || i === 19) this.kick(t, i < 16 ? 0.7 : 0.9);
    if (i >= 24) this.snare(t, 0.15 + (i - 24) * 0.09);
    if (i === 16) this.riser(t, STEP * 16);
  }

  /* --------------------------------- voices --------------------------------- */

  _env(param, t, peak, attack, hold, release) {
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    if (hold > 0) param.setValueAtTime(Math.max(0.0002, peak), t + attack + hold);
    param.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  }

  _osc(type, freq, t, end) {
    const o = this.sound.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.start(t);
    o.stop(end + 0.05);
    return o;
  }

  _gain(dest = this.out) {
    const g = this.sound.ctx.createGain();
    g.connect(dest);
    return g;
  }

  kick(t, v = 1) {
    const g = this._gain();
    const o = this._osc('sine', 150, t, t + 0.4);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    o.connect(g);
    this._env(g.gain, t, 0.7 * v, 0.003, 0.02, 0.3);
    const c = this._gain();
    const n = this.sound._noiseSrc(t, 0.03);
    const hp = this.sound._filter('highpass', 2500);
    n.connect(hp); hp.connect(c);
    this._env(c.gain, t, 0.18 * v, 0.001, 0, 0.02);
  }

  snare(t, v = 1) {
    const g = this._gain();
    const n = this.sound._noiseSrc(t, 0.25);
    const bp = this.sound._filter('bandpass', 1400, 0.7);
    n.connect(bp); bp.connect(g);
    this._env(g.gain, t, 0.7 * v, 0.002, 0.01, 0.16);
    const b = this._gain();
    const o = this._osc('triangle', 190, t, t + 0.15);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    o.connect(b);
    this._env(b.gain, t, 0.25 * v, 0.002, 0, 0.08);
  }

  tick(t) {
    const g = this._gain();
    const n = this.sound._noiseSrc(t, 0.05);
    const hp = this.sound._filter('highpass', 6000);
    n.connect(hp); hp.connect(g);
    this._env(g.gain, t, 0.08, 0.001, 0, 0.03);
  }

  tom(t, f) {
    const g = this._gain();
    const o = this._osc('sine', f, t, t + 0.35);
    o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.25);
    o.connect(g);
    this._env(g.gain, t, 0.6, 0.003, 0, 0.28);
  }

  /** A distorted, resonant bass note with a sub an octave below. */
  bass(t, m, dur, v = 1) {
    const ctx = this.sound.ctx, end = t + dur + 0.08;
    const g = this._gain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3;
    lp.frequency.setValueAtTime(1500, t);
    lp.frequency.exponentialRampToValueAtTime(460, t + Math.min(dur, 0.25));
    const ws = ctx.createWaveShaper();
    ws.curve = this.curve;
    ws.connect(lp); lp.connect(g);
    const o = this._osc('sawtooth', hz(m), t, end);
    o.connect(ws);
    this._env(g.gain, t, 0.24 * v, 0.004, Math.max(0, dur - 0.06), 0.07);
    const sg = this._gain();
    const sub = this._osc('sine', hz(m - 12), t, end);
    sub.connect(sg);
    this._env(sg.gain, t, 0.3 * v, 0.004, Math.max(0, dur - 0.06), 0.08);
    // the riff an octave up through a mid band, so it still reads on a phone speaker
    const mg = this._gain();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 820;
    bp.Q.value = 0.8;
    bp.connect(mg);
    this._osc('square', hz(m + 24), t, end).connect(bp);
    this._env(mg.gain, t, 0.24 * v, 0.004, Math.max(0, dur - 0.06), 0.06);
  }

  pad(t, ms, dur) {
    const ctx = this.sound.ctx;
    const g = this._gain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1500;
    lp.connect(g);
    for (const m of ms) {
      for (const cents of [-8, 8]) {
        const o = this._osc('sawtooth', hz(m), t, t + dur + 0.6);
        o.detune.value = cents;
        o.connect(lp);
      }
    }
    this._env(g.gain, t, 0.11, dur * 0.3, dur * 0.5, 0.5);
  }

  stab(t, ms) {
    const ctx = this.sound.ctx;
    const g = this._gain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2800;
    lp.connect(g);
    for (const m of ms) this._osc('square', hz(m), t, t + 0.3).connect(lp);
    this._env(g.gain, t, 0.16, 0.003, 0.03, 0.18);
  }

  /** A high, shivering string-like line. */
  tremolo(t, m, dur) {
    const ctx = this.sound.ctx;
    const g = this._gain();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1700;
    bp.Q.value = 0.8;
    const trem = ctx.createGain();
    trem.gain.value = 0.5;
    const lfo = this._osc('square', 13, t, t + dur + 0.4);
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    lfo.connect(depth); depth.connect(trem.gain);
    bp.connect(trem); trem.connect(g);
    for (const mm of [m, m - 12]) this._osc('sawtooth', hz(mm), t, t + dur + 0.4).connect(bp);
    this._env(g.gain, t, 0.16, dur * 0.2, dur * 0.6, 0.3);
  }

  /** A metallic clang to mark a new section. */
  clang(t) {
    const ctx = this.sound.ctx;
    const g = this._gain();
    const car = this._osc('sine', 196, t, t + 1.8);
    const mod = this._osc('sine', 196 * 3.47, t, t + 1.8);
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(900, t);
    mg.gain.exponentialRampToValueAtTime(20, t + 1.4);
    mod.connect(mg); mg.connect(car.frequency);
    car.connect(g);
    this._env(g.gain, t, 0.12, 0.002, 0, 1.6);
  }

  riser(t, dur) {
    const ctx = this.sound.ctx;
    const g = this._gain();
    const n = this.sound._noiseSrc(t, dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(4500, t + dur);
    n.connect(bp); bp.connect(g);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + dur * 0.95);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.02);
  }

  drone(t, m, dur) {
    const g = this._gain();
    this._osc('sine', hz(m), t, t + dur + 0.5).connect(g);
    this._osc('triangle', hz(m + 12) * 1.003, t, t + dur + 0.5).connect(g);
    this._env(g.gain, t, 0.3, dur * 0.7, dur * 0.2, 0.4);
  }
}

function makeCurve(k) {
  const n = 512, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return c;
}
