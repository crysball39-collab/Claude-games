/* =============================================================================
   Sound, all of it synthesised: there are no audio files.

   Each sound is a recipe of a few bursts of filtered noise and a few tones.
   Sounds in the world get quieter with distance and are panned by where they
   are relative to the camera. Voices are a run of pitched blips at the
   speaker's own pitch - a murmur rather than words - and a scream is a scream.
   ========================================================================== */
import { clamp, clamp01, rand } from './util.js';

export class Sound {
  constructor() {
    this.ctx = null; this.master = null; this.noiseBuf = null;
    this.volume = 0.7;
    this.lx = 0; this.ly = 0; this.lz = 0; this.yaw = 0;
    this.budget = 0; this.budgetT = 0;
    this.hum = null;
    this.played = 0;
    this.loops = new Map();      // sounds that go on while something keeps asking for them
  }

  /** Browsers only let sound start from a touch or a click. */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = this.ctx = new AC();
        this.master = ctx.createGain();
        this.master.gain.value = this.volume;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
        // slow motion closes this down: the world goes thick and muffled (see slowed)
        this.slowF = ctx.createBiquadFilter(); this.slowF.type = 'lowpass'; this.slowF.frequency.value = 20000; this.slowF.Q.value = 0.6;
        this.master.connect(this.slowF); this.slowF.connect(comp); comp.connect(ctx.destination);
        const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
        this._ambience();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch { this.ctx = null; }
  }
  /** How far into slow motion the game is (0..1): everything heard through a closing low-pass. */
  slowed(k) {
    if (!this.slowF || Math.abs(k - (this.slowK || 0)) < 0.01) return;
    this.slowK = k;
    this.slowF.frequency.setTargetAtTime(20000 * Math.pow(700 / 20000, k), this.ctx.currentTime, 0.04);
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  suspend(on) { if (this.ctx) { try { on ? this.ctx.suspend() : this.ctx.resume(); } catch { /* fine */ } } }
  listen(x, y, z, yaw) { if (Number.isFinite(x + y + z + yaw)) { this.lx = x; this.ly = y; this.lz = z; this.yaw = yaw; } if (this.ctx) this._tickLoops(); }

  /* ------------------------------- primitives ----------------------------- */

  _out(vol, pan) {
    const ctx = this.ctx, g = ctx.createGain();
    g.gain.value = vol;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(this.master); } else g.connect(this.master);
    return g;
  }
  /** A burst of noise through a filter that can sweep. */
  _n(dest, t, dur, peak, type, f0, f1 = f0, q = 0.8, attack = 0.002) {
    const ctx = this.ctx, src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random()); src.stop(t + dur + 0.02);
  }
  /** A tone that can glide. */
  _t(dest, t, dur, peak, wave, f0, f1 = f0, attack = 0.003) {
    const ctx = this.ctx, o = ctx.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.02);
    return o;
  }

  /* --------------------------------- recipes ------------------------------ */

  _make(name, d, t) {
    switch (name) {
      case 'pistol': this._n(d, t, 0.2, 1.1, 'lowpass', 3200, 500, 0.6); this._t(d, t, 0.13, 0.9, 'sine', 170, 48); this._n(d, t, 0.03, 0.6, 'highpass', 3000); this._n(d, t + 0.04, 0.5, 0.16, 'bandpass', 900, 300, 0.4); break;
      case 'glock': this._n(d, t, 0.16, 1.0, 'lowpass', 4300, 620, 0.6); this._t(d, t, 0.1, 0.7, 'sine', 205, 60); this._n(d, t, 0.025, 0.75, 'highpass', 3700); this._n(d, t + 0.035, 0.42, 0.14, 'bandpass', 1100, 340, 0.4); break;
      case 'rifle': this._n(d, t, 0.24, 1.2, 'lowpass', 4200, 600, 0.5); this._t(d, t, 0.14, 1.0, 'sine', 130, 40); this._n(d, t, 0.025, 0.8, 'highpass', 4000); this._n(d, t + 0.05, 0.6, 0.2, 'bandpass', 700, 250, 0.4); break;
      case 'carbine': this._n(d, t, 0.19, 1.15, 'lowpass', 5400, 700, 0.5); this._t(d, t, 0.1, 0.8, 'sine', 165, 52); this._n(d, t, 0.02, 0.95, 'highpass', 5200); this._n(d, t + 0.04, 0.55, 0.18, 'bandpass', 950, 300, 0.4); break;
      case 'musket':
        // black powder: a deep, rounded boom rather than a crack, and a long roll after it
        this._n(d, t, 0.55, 1.45, 'lowpass', 2300, 150, 0.6); this._t(d, t, 0.34, 1.25, 'sine', 92, 30); this._n(d, t, 0.03, 0.55, 'highpass', 2300);
        this._n(d, t + 0.06, 1.5, 0.34, 'lowpass', 620, 85, 0.5, 0.08); this._n(d, t + 0.05, 0.9, 0.2, 'bandpass', 480, 170, 0.5);
        break;
      case 'blunderbuss':
        this._n(d, t, 0.5, 1.55, 'lowpass', 3100, 190, 0.6); this._t(d, t, 0.3, 1.3, 'sine', 78, 27); this._n(d, t, 0.06, 0.85, 'bandpass', 1500, 520, 0.7);
        this._n(d, t + 0.05, 1.35, 0.36, 'lowpass', 720, 90, 0.5, 0.08); for (let i = 0; i < 4; i++) this._n(d, t + 0.02 + rand(0, 0.06), 0.03, 0.3, 'highpass', 2400 + rand(0, 2000));
        break;
      case 'sniper':
        // a full-power rifle round: a hard supersonic crack, a heavy boom under it, and the echo off the buildings after
        this._n(d, t, 0.32, 1.5, 'lowpass', 5600, 480, 0.5); this._t(d, t, 0.2, 1.3, 'sine', 112, 32); this._n(d, t, 0.018, 1.1, 'highpass', 5200);
        this._n(d, t + 0.07, 1.3, 0.3, 'lowpass', 900, 110, 0.5, 0.05); this._n(d, t + 0.38, 0.8, 0.13, 'bandpass', 620, 210, 0.4, 0.04);
        break;
      case 'shotgun':
        // a twelve-gauge: a deep, wide boom, rougher than a rifle's crack
        this._n(d, t, 0.42, 1.55, 'lowpass', 3500, 220, 0.6); this._t(d, t, 0.26, 1.3, 'sine', 86, 30); this._n(d, t, 0.045, 0.9, 'bandpass', 1800, 600, 0.7);
        this._n(d, t + 0.05, 1.0, 0.3, 'lowpass', 780, 100, 0.5, 0.06);
        break;
      case 'pump':
        // the forend back (the empty out), and forward: chk-chk
        this._n(d, t, 0.05, 0.55, 'bandpass', 2200, 1400, 2.5); this._t(d, t, 0.04, 0.2, 'square', 900, 600);
        this._n(d, t + 0.17, 0.05, 0.6, 'bandpass', 2600, 1600, 2.5); this._t(d, t + 0.17, 0.04, 0.22, 'square', 1100, 700);
        break;
      case 'bolt':
        // a bolt lifted, drawn back, pushed home and turned down
        this._n(d, t, 0.035, 0.4, 'bandpass', 3000, 1800, 3); this._n(d, t + 0.2, 0.07, 0.35, 'bandpass', 2400, 1500, 2.5);
        this._n(d, t + 0.45, 0.05, 0.45, 'bandpass', 2800, 1700, 3); this._t(d, t + 0.52, 0.03, 0.2, 'square', 1300, 900);
        break;
      case 'shell': this._n(d, t, 0.04, 0.35, 'bandpass', 1800, 1200, 2); this._t(d, t + 0.03, 0.03, 0.16, 'triangle', 700, 500); break;
      case 'flint': this._n(d, t, 0.014, 0.75, 'highpass', 3600); this._t(d, t, 0.02, 0.25, 'square', 2300, 1400); this._n(d, t + 0.018, 0.1, 0.5, 'bandpass', 2600, 1100, 1.1, 0.01); break;
      case 'match': this._n(d, t, 0.025, 0.35, 'bandpass', 1500, 900, 2); this._n(d, t + 0.025, 0.24, 0.45, 'highpass', 3000, 1700, 0.8, 0.015); break;
      case 'ram': this._t(d, t, 0.07, 0.45, 'triangle', 320, 190); this._n(d, t, 0.05, 0.4, 'bandpass', 1300, 700, 2); this._t(d, t, 0.18, 0.06, 'sine', 2100, 2050, 0.002); break;
      case 'bar': this._t(d, t, 0.13, 0.75, 'sine', 140, 58); this._n(d, t, 0.08, 0.7, 'lowpass', 1500, 380); this._t(d, t, 0.32, 0.15, 'sine', 1640, 1600, 0.002); this._t(d, t, 0.24, 0.1, 'sine', 2710, 2660, 0.002); break;
      case 'tempest':
        // a kick that cuts the air: a rising rip, and a thin whistle as the slash flies off
        this._n(d, t, 0.32, 0.8, 'bandpass', 1200, 6200, 2.5, 0.02); this._n(d, t + 0.05, 0.5, 0.35, 'highpass', 3000, 8000, 1, 0.03);
        this._t(d, t, 0.5, 0.12, 'sine', 900, 2600, 0.02);
        break;
      case 'swirl': for (let i = 0; i < 6; i++) this._n(d, t + i * 0.07, 0.13, 0.45, 'bandpass', 650 + i * 160, 1700, 2, 0.03); this._t(d, t, 0.45, 0.1, 'sine', 300, 700, 0.03); break;
      case 'fireball': this._n(d, t, 0.5, 0.6, 'lowpass', 1800, 380, 0.7, 0.03); this._n(d, t, 0.32, 0.32, 'bandpass', 2600, 900, 1.5, 0.02); for (let i = 0; i < 3; i++) this._n(d, t + 0.05 + rand(0, 0.2), 0.02, 0.25, 'highpass', 2200 + rand(0, 1500)); break;
      case 'roar': this._t(d, t, 0.95, 0.5, 'sawtooth', 118, 68, 0.08); this._t(d, t, 0.95, 0.3, 'sawtooth', 180, 104, 0.08); this._n(d, t, 0.95, 0.45, 'bandpass', 480, 250, 1.4, 0.08); break;
      case 'growl': this._t(d, t, 0.55, 0.32, 'sawtooth', 86, 74, 0.05); this._n(d, t, 0.55, 0.3, 'bandpass', 300, 220, 3, 0.05); this._t(d, t, 0.55, 0.12, 'square', 43, 38, 0.05); break;
      case 'chomp': this._n(d, t, 0.06, 0.85, 'lowpass', 1400, 500); this._t(d, t, 0.05, 0.3, 'square', 220, 120); this._n(d, t + 0.07, 0.05, 0.5, 'bandpass', 1800, 900, 2); break;
      case 'tasershot': this._n(d, t, 0.05, 0.8, 'highpass', 1800, 900, 1); this._t(d, t, 0.05, 0.3, 'square', 260, 90); this._n(d, t + 0.04, 0.2, 0.25, 'bandpass', 5200, 2600, 3); break;
      case 'taser': for (let i = 0; i < 9; i++) { this._n(d, t + i * 0.046 + rand(0, 0.006), 0.012, 0.8, 'highpass', 2600 + rand(0, 900)); this._t(d, t + i * 0.046, 0.014, 0.25, 'square', 1900, 700); } break;
      case 'cuff': for (let i = 0; i < 5; i++) this._n(d, t + i * 0.03, 0.012, 0.6, 'highpass', 3600 + i * 300); this._t(d, t + 0.17, 0.05, 0.3, 'triangle', 2300, 1500); break;
      case 'click': this._n(d, t, 0.02, 0.5, 'highpass', 2500); this._t(d, t, 0.02, 0.2, 'square', 1500); break;
      case 'reload': this._n(d, t, 0.04, 0.5, 'bandpass', 2600, 1800, 3); this._n(d, t + 0.28, 0.05, 0.5, 'bandpass', 1900, 1400, 3); this._n(d, t + 0.62, 0.035, 0.6, 'bandpass', 3200, 2200, 3); this._t(d, t + 0.62, 0.03, 0.2, 'square', 900); break;
      case 'pickup': this._n(d, t, 0.05, 0.4, 'bandpass', 1800, 1200, 2); this._t(d, t, 0.06, 0.15, 'triangle', 420, 520); break;
      case 'punch': this._n(d, t, 0.07, 0.9, 'lowpass', 900, 300); this._t(d, t, 0.1, 0.8, 'sine', 120, 55); break;
      case 'whoosh': this._n(d, t, 0.2, 0.3, 'bandpass', 500, 1500, 1.2, 0.06); break;
      // into slow motion, a deep falling sweep; out of it, a rising one
      case 'slowIn': this._n(d, t, 0.75, 0.42, 'lowpass', 2400, 120, 1.6, 0.04); this._t(d, t, 0.75, 0.14, 'sine', 240, 52, 0.03); break;
      case 'slowOut': this._n(d, t, 0.45, 0.34, 'lowpass', 150, 2600, 1.4, 0.03); this._t(d, t, 0.45, 0.09, 'sine', 58, 260, 0.03); break;
      case 'swish': this._n(d, t, 0.15, 0.35, 'bandpass', 2200, 5200, 2, 0.04); break;
      case 'slash': this._n(d, t, 0.12, 0.4, 'bandpass', 3000, 6000, 2, 0.02); this._n(d, t + 0.02, 0.1, 0.7, 'lowpass', 1500, 500); break;
      case 'chop': this._n(d, t, 0.11, 0.9, 'lowpass', 1100, 350); this._t(d, t, 0.1, 0.7, 'sine', 150, 65); this._n(d, t + 0.02, 0.12, 0.5, 'bandpass', 900, 400, 1); break;
      case 'stab': this._n(d, t, 0.13, 0.7, 'bandpass', 1000, 380, 1.4); this._t(d, t, 0.06, 0.3, 'sine', 180, 90); break;
      case 'flesh': this._n(d, t, 0.09, 0.8, 'lowpass', 1300, 400); this._n(d, t, 0.05, 0.3, 'bandpass', 2400, 1200, 2); break;
      case 'thud': this._t(d, t, 0.17, 0.9, 'sine', 95, 42); this._n(d, t, 0.1, 0.5, 'lowpass', 420, 180); break;
      case 'land': this._t(d, t, 0.12, 0.5, 'sine', 110, 55); this._n(d, t, 0.07, 0.3, 'lowpass', 600, 250); break;
      case 'step': this._n(d, t, 0.04, 0.2, 'lowpass', 700, 300); break;
      case 'crack': for (let i = 0; i < 3; i++) this._n(d, t + i * 0.022 + rand(0, 0.006), 0.014, 0.9, 'highpass', 1800 + i * 500); this._t(d, t, 0.05, 0.3, 'square', 240, 120); break;
      case 'crate': this._t(d, t, 0.09, 0.7, 'triangle', 190, 110); this._n(d, t, 0.06, 0.5, 'bandpass', 850, 500, 1.5); break;
      case 'impact': this._n(d, t, 0.06, 0.7, 'highpass', 1600); this._t(d, t, 0.05, 0.3, 'triangle', 900, 400); break;
      case 'ricochet': { const o = this._t(d, t, 0.34, 0.35, 'sine', 2600, 650, 0.01); const l = this.ctx.createOscillator(), lg = this.ctx.createGain(); l.frequency.value = 38; lg.gain.value = 120; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + 0.36); this._n(d, t, 0.04, 0.5, 'highpass', 2500); break; }
      case 'sever': this._n(d, t, 0.14, 0.9, 'lowpass', 1600, 350); this._n(d, t + 0.01, 0.02, 0.8, 'highpass', 2200); this._t(d, t, 0.09, 0.5, 'sine', 140, 60); this._n(d, t + 0.06, 0.25, 0.4, 'bandpass', 700, 300, 1); break;
      case 'burst': this._n(d, t, 0.32, 1.1, 'lowpass', 1800, 260); this._t(d, t, 0.16, 0.9, 'sine', 110, 38); this._n(d, t + 0.05, 0.3, 0.5, 'bandpass', 600, 250, 0.8); for (let i = 0; i < 2; i++) this._n(d, t + i * 0.03, 0.015, 0.7, 'highpass', 2000); break;
      case 'vomit': for (let i = 0; i < 4; i++) this._n(d, t + i * 0.13, 0.16, 0.5, 'bandpass', 500 + rand(-120, 200), 280, 2.2, 0.03); this._t(d, t, 0.3, 0.25, 'sawtooth', 150, 90, 0.05); break;
      case 'carhit': this._t(d, t, 0.22, 1.1, 'sine', 85, 34); this._n(d, t, 0.26, 0.9, 'lowpass', 2200, 300); this._n(d, t + 0.02, 0.1, 0.5, 'highpass', 1800); break;
      case 'horn': this._t(d, t, 0.55, 0.3, 'sawtooth', 415, 415, 0.02); this._t(d, t, 0.55, 0.3, 'sawtooth', 523, 523, 0.02); break;
      case 'splinter': for (let i = 0; i < 4; i++) this._n(d, t + i * 0.018 + rand(0, 0.01), 0.035, 0.7, 'bandpass', 1300 + rand(0, 1700), 800, 1.2); this._t(d, t, 0.08, 0.45, 'triangle', 230, 120); this._n(d, t, 0.13, 0.4, 'lowpass', 900, 280); break;
      case 'clang': this._t(d, t, 0.7, 0.32, 'sine', 1180, 1150, 0.002); this._t(d, t, 0.55, 0.24, 'sine', 1870, 1835, 0.002); this._t(d, t, 0.4, 0.18, 'sine', 2960, 2900, 0.002); this._t(d, t, 0.9, 0.2, 'sine', 410, 400, 0.002); this._n(d, t, 0.04, 0.7, 'highpass', 3000); break;
      case 'creak': this._t(d, t, 0.55, 0.22, 'sawtooth', 92, 68, 0.08); this._n(d, t, 0.5, 0.22, 'bandpass', 420, 240, 3, 0.1); break;
      case 'glass': for (let i = 0; i < 8; i++) this._n(d, t + i * 0.014 + rand(0, 0.02), 0.05 + rand(0, 0.09), 0.5, 'highpass', 4000 + rand(0, 3500)); this._t(d, t, 0.16, 0.16, 'sine', 3300, 2500); this._n(d, t, 0.05, 0.6, 'bandpass', 1800, 900, 1); break;
      case 'snap': this._n(d, t, 0.03, 0.9, 'highpass', 2000); this._t(d, t, 0.13, 0.45, 'triangle', 620, 140); this._n(d, t + 0.02, 0.2, 0.25, 'bandpass', 500, 200, 1); break;
      case 'whump': this._n(d, t, 0.42, 0.9, 'lowpass', 340, 110, 0.7, 0.04); this._t(d, t, 0.3, 0.6, 'sine', 85, 38); this._n(d, t + 0.05, 0.4, 0.3, 'bandpass', 900, 400, 0.8); break;
      case 'switch': this._n(d, t, 0.012, 0.6, 'highpass', 3600); this._t(d, t, 0.018, 0.2, 'square', 1900); this._n(d, t + 0.05, 0.01, 0.4, 'highpass', 4200); break;
      case 'start': this._n(d, t, 0.22, 0.45, 'bandpass', 760, 300, 1.5, 0.02); this._n(d, t + 0.28, 0.2, 0.45, 'bandpass', 700, 280, 1.5, 0.02); for (let i = 0; i < 6; i++) this._t(d, t + 0.55 + i * 0.07, 0.06, 0.4, 'sawtooth', 74, 52); break;
      case 'stop': for (let i = 0; i < 5; i++) this._t(d, t + i * 0.11, 0.08, 0.35 - i * 0.05, 'sawtooth', 60 - i * 5, 40); break;
      case 'zap': for (let i = 0; i < 6; i++) this._n(d, t + i * 0.012 + rand(0, 0.008), 0.02, 0.9, 'highpass', 2500 + rand(0, 3000)); this._t(d, t, 0.25, 0.4, 'sawtooth', 100, 98, 0.005); this._t(d, t, 0.2, 0.25, 'square', 200, 196, 0.005); break;
      case 'tie': this._n(d, t, 0.18, 0.35, 'bandpass', 1500, 700, 1.5, 0.03); this._n(d, t + 0.2, 0.12, 0.3, 'bandpass', 1100, 600, 1.5, 0.02); break;
      case 'screech': this._n(d, t, 0.7, 0.45, 'bandpass', 3100, 2300, 9, 0.05); this._n(d, t, 0.7, 0.2, 'bandpass', 1500, 1200, 5, 0.05); break;
      case 'crash':
        // a car into something: the thump of the mass, crumpling sheet, and the ring of it
        this._t(d, t, 0.32, 1.2, 'sine', 72, 28); this._n(d, t, 0.5, 1.1, 'lowpass', 2600, 240, 0.7);
        for (let i = 0; i < 7; i++) this._n(d, t + i * 0.028 + rand(0, 0.02), 0.05 + rand(0, 0.05), 0.7, 'bandpass', 1300 + rand(0, 2600), 800, 2);
        this._t(d, t + 0.02, 0.55, 0.16, 'sine', 930, 880, 0.002); this._t(d, t + 0.02, 0.4, 0.1, 'sine', 1410, 1370, 0.002);
        break;
      case 'explosion':
        this._n(d, t, 1.7, 1.7, 'lowpass', 1100, 55, 0.6, 0.004); this._t(d, t, 0.95, 1.5, 'sine', 64, 22);
        this._n(d, t, 0.14, 1.3, 'highpass', 1400); this._n(d, t + 0.08, 2.4, 0.55, 'lowpass', 420, 70, 0.5, 0.25);
        for (let i = 0; i < 5; i++) this._n(d, t + 0.15 + rand(0, 0.9), 0.04, 0.3, 'bandpass', 2000 + rand(0, 2500), 1200, 2);
        break;
      // the army's: a heavy machine gun's hammer, a tank's gun, a missile leaving its pod
      case 'mg': this._n(d, t, 0.22, 1.25, 'lowpass', 3600, 420, 0.5); this._t(d, t, 0.15, 1.1, 'sine', 96, 34); this._n(d, t, 0.03, 0.9, 'highpass', 3000); this._n(d, t + 0.05, 0.5, 0.22, 'bandpass', 520, 220, 0.4); break;
      case 'cannon':
        this._t(d, t, 0.7, 1.6, 'sine', 58, 24); this._n(d, t, 0.06, 1.5, 'highpass', 1300); this._n(d, t, 1.1, 1.5, 'lowpass', 1600, 70, 0.6, 0.003);
        this._n(d, t + 0.1, 1.8, 0.45, 'lowpass', 380, 60, 0.5, 0.2);
        break;
      // a rocket launcher: the booster's crack out of both ends of the tube, and the roar of the motor going away
      case 'rpg':
        this._n(d, t, 0.1, 1.45, 'highpass', 1500); this._t(d, t, 0.42, 1.3, 'sine', 82, 30); this._n(d, t, 0.6, 1.3, 'lowpass', 2600, 160, 0.6, 0.003);
        this._n(d, t + 0.06, 1.1, 0.6, 'bandpass', 700, 2200, 0.9, 0.04); this._n(d, t + 0.1, 1.6, 0.34, 'lowpass', 500, 80, 0.5, 0.15);
        break;
      // a grenade: the ring and pin pulled out, the lever flying off, and the iron egg landing on something hard
      case 'pin': this._n(d, t, 0.06, 0.35, 'bandpass', 3200, 2400, 3); this._t(d, t + 0.04, 0.25, 0.18, 'sine', 2600, 2550, 0.002); this._t(d, t + 0.04, 0.2, 0.1, 'sine', 3900, 3850, 0.002); break;
      case 'lever': this._t(d, t, 0.3, 0.2, 'sine', 1700, 1650, 0.002); this._n(d, t, 0.03, 0.3, 'highpass', 3500); break;
      case 'nadehit': this._t(d, t, 0.12, 0.3, 'triangle', 900, 700); this._n(d, t, 0.03, 0.4, 'bandpass', 2000, 1200, 2); break;
      case 'missile': this._n(d, t, 0.08, 0.9, 'highpass', 1800); this._n(d, t, 0.9, 0.7, 'bandpass', 900, 2400, 0.9, 0.02); this._n(d, t, 1.2, 0.45, 'lowpass', 700, 200, 0.7, 0.05); this._t(d, t, 0.3, 0.35, 'sine', 110, 50); break;
      // the string: a bow's twang and the hiss of the arrow leaving; a crossbow's snap; and where they land
      case 'bow': this._t(d, t, 0.2, 0.5, 'triangle', 230, 118); this._n(d, t, 0.05, 0.55, 'bandpass', 1500, 700, 1.5); this._n(d, t + 0.01, 0.22, 0.22, 'bandpass', 700, 1800, 1.2, 0.03); break;
      case 'crossbow': this._n(d, t, 0.03, 0.9, 'highpass', 2400); this._t(d, t, 0.12, 0.6, 'triangle', 300, 90); this._n(d, t, 0.08, 0.6, 'lowpass', 900, 300); this._t(d, t + 0.01, 0.22, 0.22, 'sine', 160, 110); break;
      case 'draw': this._n(d, t, 0.45, 0.14, 'bandpass', 950, 650, 4, 0.12); this._t(d, t, 0.45, 0.05, 'sawtooth', 72, 92, 0.12); break;
      case 'arrowhit': this._n(d, t, 0.06, 0.8, 'lowpass', 1100, 300); this._t(d, t, 0.07, 0.42, 'sine', 160, 70); this._n(d, t, 0.03, 0.4, 'bandpass', 2200, 1100, 2); break;
      case 'arrowwood': this._t(d, t, 0.09, 0.6, 'triangle', 260, 140); this._n(d, t, 0.05, 0.6, 'bandpass', 900, 500, 1.5); this._t(d, t + 0.02, 0.32, 0.12, 'sine', 212, 198, 0.004); break;
      case 'arrowglance': this._n(d, t, 0.03, 0.6, 'highpass', 2200); this._t(d, t, 0.06, 0.25, 'triangle', 900, 500); this._n(d, t + 0.06, 0.04, 0.3, 'highpass', 2600); this._n(d, t + 0.12, 0.03, 0.2, 'highpass', 2600); break;
      case 'clink': this._t(d, t, 0.16, 0.25, 'sine', 3400, 3300, 0.002); this._n(d, t, 0.02, 0.4, 'highpass', 4000); break;
      case 'span': this._n(d, t, 0.02, 0.7, 'highpass', 2800); this._t(d, t, 0.05, 0.45, 'square', 700, 300); this._t(d, t + 0.01, 0.2, 0.15, 'triangle', 180, 120); break;
      // the cold: frost taking hold with a crackle, and something frozen through breaking like ice
      case 'freeze': for (let i = 0; i < 7; i++) this._n(d, t + i * 0.03 + rand(0, 0.02), 0.02, 0.55, 'highpass', 3000 + rand(0, 3000)); this._n(d, t, 0.28, 0.22, 'bandpass', 5000, 2500, 2, 0.02); break;
      case 'shatter': for (let i = 0; i < 10; i++) this._n(d, t + i * 0.012 + rand(0, 0.02), 0.04 + rand(0, 0.06), 0.6, 'highpass', 2500 + rand(0, 4000)); this._t(d, t, 0.12, 0.6, 'sine', 140, 60); this._n(d, t, 0.1, 0.5, 'lowpass', 1500, 400); break;
      case 'door': this._t(d, t, 0.09, 0.6, 'sine', 150, 70); this._n(d, t, 0.07, 0.6, 'lowpass', 1300, 420); this._n(d, t + 0.012, 0.03, 0.3, 'highpass', 2600); break;
      default: return false;
    }
    return true;
  }

  _allowed() {
    const now = performance.now();
    if (now - this.budgetT > 250) { this.budgetT = now; this.budget = 0; }
    return this.ctx && this.ctx.state === 'running' && this.budget++ < 9;
  }

  /** A sound with no place: your own gun, a button. */
  play(name, vol = 1) {
    if (!this._allowed()) return;
    this.played++;
    this._make(name, this._out(vol * 0.6, 0), this.ctx.currentTime + 0.001);
  }

  /** A sound at a point in the city. */
  at(name, x, y, z, vol = 1) {
    if (!this.ctx) return;
    const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz, d = Math.hypot(dx, dy, dz);
    // (somewhere that is not a number is nowhere to be heard from: the page's audio throws on it)
    if (!(d <= 85) || !Number.isFinite(vol)) return;
    const gain = vol * 0.6 / (1 + Math.pow(d / 7, 1.7));
    if (gain < 0.004 || !this._allowed()) return;
    this.played++;
    // to the camera's right is positive
    const pan = d < 0.5 ? 0 : (dx * -Math.cos(this.yaw) + dz * Math.sin(this.yaw)) / d;
    this._make(name, this._out(gain, pan * 0.85), this.ctx.currentTime + 0.001);
  }

  /** Somebody's voice: a murmur, a shout or a scream, at their own pitch. */
  voice(human, kind, text, x, y, z) {
    if (!this.ctx) return;
    const dx = x - this.lx, dz = z - this.lz, d = Math.hypot(dx, y - this.ly, dz);
    if (!(d <= 60)) return;
    const loud = kind === 'talk' ? 0.22 : kind === 'shout' ? 0.42 : 0.5;
    const gain = human.isPlayer ? loud * 0.5 : loud / (1 + Math.pow(d / 6, 1.7));
    if (gain < 0.004 || !this._allowed()) return;
    const pan = d < 0.5 || human.isPlayer ? 0 : (dx * -Math.cos(this.yaw) + dz * Math.sin(this.yaw)) / d;
    const out = this._out(gain, pan * 0.85), ctx = this.ctx, t = ctx.currentTime + 0.005;
    const base = 128 * human.look.pitch;
    // the mouth: a band of the spectrum that the voice is pushed through
    const mouth = ctx.createBiquadFilter(); mouth.type = 'bandpass'; mouth.frequency.value = kind === 'talk' ? 900 : 1400; mouth.Q.value = 0.9;
    mouth.connect(out);
    if (kind === 'scream') {
      const dur = rand(0.45, 0.8);
      const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * 2.3, t); o.frequency.linearRampToValueAtTime(base * 3.2, t + dur * 0.25); o.frequency.exponentialRampToValueAtTime(base * 1.8, t + dur);
      l.frequency.value = 11; lg.gain.value = base * 0.14; l.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 0.03); g.gain.setValueAtTime(0.9, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(mouth);
      o.start(t); l.start(t); o.stop(t + dur + 0.02); l.stop(t + dur + 0.02);
      this._n(out, t, dur * 0.8, 0.25, 'bandpass', 2600, 2000, 1.5, 0.02);
      return;
    }
    const words = clamp(Math.round((text || '').length / 5), 2, kind === 'shout' ? 7 : 9);
    let at = t;
    for (let i = 0; i < words; i++) {
      const f = base * (kind === 'shout' ? 1.45 : 1) * (0.86 + Math.random() * 0.36);
      const dur = kind === 'shout' ? rand(0.09, 0.15) : rand(0.055, 0.1);
      this._t(mouth, at, dur, 0.9, i % 3 ? 'triangle' : 'sawtooth', f, f * (0.9 + Math.random() * 0.22), 0.012);
      at += dur + rand(0.025, 0.07);
    }
  }

  /* -------------------------------- loops --------------------------------- */

  /**
   * A sound that keeps going for as long as something asks for it, once a
   * frame: a generator running, a flamethrower, a fire. When nothing has
   * asked for a moment it fades out.
   */
  loop(key, kind, x, y, z, vol = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    let L = this.loops.get(key);
    if (!L) { L = this._loop(kind); if (!L) return; this.loops.set(key, L); }
    L.seen = performance.now();
    const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz, d = Math.hypot(dx, dy, dz);
    if (!Number.isFinite(d) || !Number.isFinite(vol)) return;
    const gain = d > 90 ? 0 : vol * 0.6 / (1 + Math.pow(d / 7, 1.7));
    const pan = d < 0.5 ? 0 : (dx * -Math.cos(this.yaw) + dz * Math.sin(this.yaw)) / d;
    const t = this.ctx.currentTime;
    L.g.gain.setTargetAtTime(gain * L.base, t, 0.06);
    if (L.p) L.p.pan.setTargetAtTime(clamp(pan * 0.85, -1, 1), t, 0.06);
    // a fire crackles: now and then a snap of noise on top of the roar
    if ((kind === 'fire' && Math.random() < 0.3) || (kind === 'zap' && Math.random() < 0.6)) this._n(L.g, t + rand(0, 0.03), rand(0.008, 0.03), rand(0.4, 1.2), 'highpass', rand(1500, 4500));
  }
  _loop(kind) {
    const ctx = this.ctx, g = ctx.createGain();
    g.gain.value = 0;
    let p = null;
    if (ctx.createStereoPanner) { p = ctx.createStereoPanner(); g.connect(p); p.connect(this.master); } else g.connect(this.master);
    const nodes = [];
    const noise = (type, f, q, v) => { const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gg = ctx.createGain(); gg.gain.value = v; s.connect(fl); fl.connect(gg); gg.connect(g); s.start(0, Math.random()); nodes.push(s); return gg; };
    let base = 1;
    if (kind === 'engine') {
      // a small four-stroke: a low buzz that putters, and the rattle of the frame
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 31;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 280;
      const am = ctx.createGain(); am.gain.value = 0.55;
      const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 12.5; const lg = ctx.createGain(); lg.gain.value = 0.4;
      lfo.connect(lg); lg.connect(am.gain);
      o.connect(f); f.connect(am); am.connect(g); o.start(); lfo.start(); nodes.push(o, lfo);
      noise('bandpass', 900, 1.2, 0.18);
      base = 0.55;
    } else if (kind === 'flame') {
      noise('lowpass', 260, 0.7, 0.9);
      noise('bandpass', 900, 0.6, 0.45);
      noise('highpass', 3000, 0.5, 0.08);
      base = 0.8;
    } else if (kind === 'frost') {
      // liquid nitrogen out of a nozzle: a hard hiss, and the rush of the cold air behind it
      noise('highpass', 2600, 0.6, 0.55);
      noise('bandpass', 1200, 0.8, 0.3);
      noise('lowpass', 320, 0.7, 0.22);
      base = 0.65;
    } else if (kind === 'fire') {
      noise('lowpass', 420, 0.6, 0.5);
      noise('bandpass', 1300, 0.8, 0.12);
      base = 0.5;
    } else if (kind === 'zap') {
      // mains hum through a body: a hard buzz, and crackling on top
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 100;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
      o.connect(f); f.connect(g); o.start(); nodes.push(o);
      noise('highpass', 3500, 0.7, 0.35);
      base = 0.6;
    } else if (kind === 'siren') {
      // a wail that climbs and falls, through a horn
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 760;
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.32; const lg = ctx.createGain(); lg.gain.value = 330;
      lfo.connect(lg); lg.connect(o.frequency);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 0.7;
      o.connect(f); f.connect(g); o.start(); lfo.start(); nodes.push(o, lfo);
      base = 0.22;
    } else if (kind === 'rotor') {
      // a helicopter: the thud of the blades (noise, chopped at the rate they pass), the turbine's whine, the tail's buzz
      const chop = ctx.createGain(); chop.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 18; const lg = ctx.createGain(); lg.gain.value = 0.5;
      lfo.connect(lg); lg.connect(chop.gain);
      const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 220; fl.Q.value = 0.9;
      s.connect(fl); fl.connect(chop); chop.connect(g); s.start(0, Math.random()); lfo.start(); nodes.push(s, lfo);
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 2350; const og = ctx.createGain(); og.gain.value = 0.025; o.connect(og); og.connect(g); o.start(); nodes.push(o);
      noise('bandpass', 950, 2.5, 0.07);
      base = 0.9;
    } else if (kind === 'tracks') {
      // a tank: a big diesel's throb, and the clatter of the tracks over their wheels
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 24;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 190;
      const am = ctx.createGain(); am.gain.value = 0.6;
      const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 7.5; const lg = ctx.createGain(); lg.gain.value = 0.35;
      lfo.connect(lg); lg.connect(am.gain);
      o.connect(f); f.connect(am); am.connect(g); o.start(); lfo.start(); nodes.push(o, lfo);
      const clank = noise('bandpass', 1500, 2.2, 0.0);
      const cl = ctx.createOscillator(); cl.type = 'square'; cl.frequency.value = 11; const cg = ctx.createGain(); cg.gain.value = 0.14;
      cl.connect(cg); cg.connect(clank.gain); cl.start(); nodes.push(cl);
      noise('lowpass', 140, 0.8, 0.35);
      base = 0.85;
    } else if (kind === 'buzz') {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 120; o.connect(g); o.start(); nodes.push(o);
      base = 0.04;
    } else return null;
    return { g, p, nodes, base, seen: performance.now() };
  }
  /** Loops nobody has asked for lately fade and stop. */
  _tickLoops() {
    if (!this.loops.size) return;
    const now = performance.now(), t = this.ctx.currentTime;
    for (const [key, L] of this.loops) {
      if (now - L.seen < 220) continue;
      L.g.gain.setTargetAtTime(0, t, 0.08);
      for (const n of L.nodes) { try { n.stop(t + 0.5); } catch { /* gone */ } }
      this.loops.delete(key);
    }
  }

  /** A steady bed of city under everything: distant traffic and wind. */
  _ambience() {
    const ctx = this.ctx, src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = ctx.createGain(); g.gain.value = 0.05;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start();
    // and one engine, which is whichever car is nearest
    const o = ctx.createOscillator(), og = ctx.createGain(), of = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = 58; of.type = 'lowpass'; of.frequency.value = 220; og.gain.value = 0;
    o.connect(of); of.connect(og); og.connect(this.master); o.start();
    this.hum = { o, g: og };
  }
  engine(dist, speed) {
    if (!this.hum || !this.ctx) return;
    // (a number that is not one is no sound at all, never an error: the page's audio will not take it)
    if (!Number.isFinite(dist)) dist = 99;
    if (!Number.isFinite(speed)) speed = 0;
    const t = this.ctx.currentTime;
    this.hum.g.gain.setTargetAtTime(clamp01(1 - dist / 30) * 0.09, t, 0.15);
    this.hum.o.frequency.setTargetAtTime(48 + speed * 7, t, 0.2);
  }
}
