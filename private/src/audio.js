/* =============================================================================
   Every sound is synthesised with WebAudio at the moment it plays: no sound
   files, so the single-file build stays small and works offline.
   ========================================================================== */
import { clamp, rand, pick } from './util.js';
import { settings, onSettingsChange } from './settings.js';

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.listener = { x: 0, z: 0, yaw: 0 };
    this._cool = Object.create(null);
    this._flame = null;
    this._ambient = null;
    onSettingsChange((key, v) => { if (key === 'volume') this.setVolume(v); });
  }

  /** Must run inside a user gesture the first time (browsers insist). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { return; }
      this.master = this.ctx.createGain();
      this.master.gain.value = settings.volume;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  get ok() { return !!this.ctx && this.ctx.state === 'running'; }

  setVolume(v) {
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  setListener(x, z, yaw) { this.listener.x = x; this.listener.z = z; this.listener.yaw = yaw; }

  /** Rate-limits a family of sounds so a horde doesn't turn into static. */
  _cooldown(key, sec) {
    const now = this.ctx.currentTime;
    if ((this._cool[key] || 0) > now) return false;
    this._cool[key] = now + sec;
    return true;
  }

  /* ------------------------------ building blocks -------------------------- */

  _out(pos, vol = 1) {
    const ctx = this.ctx;
    let pan = 0, gain = vol;
    if (pos) {
      const L = this.listener;
      const dx = pos.x - L.x, dz = pos.z - L.z;
      const d = Math.hypot(dx, dz);
      gain *= 1 / (1 + d * 0.11);
      if (d > 0.01) pan = clamp((dx * Math.cos(L.yaw) - dz * Math.sin(L.yaw)) / d, -1, 1) * 0.75;
    }
    const g = ctx.createGain();
    g.gain.value = gain;
    if (ctx.createStereoPanner && pan !== 0) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      p.connect(this.master);
    } else {
      g.connect(this.master);
    }
    return g;
  }

  _env(param, t, peak, attack, decay) {
    param.setValueAtTime(0.0001, t);
    param.linearRampToValueAtTime(peak, t + attack);
    param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  _noiseSrc(t, dur, loop = false) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = loop;
    src.start(t, Math.random() * 1.5);
    if (!loop) src.stop(t + dur + 0.05);
    return src;
  }

  _filter(type, freq, q = 1) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  /** Noise through a filter with an envelope. */
  _burst(out, t, { type = 'bandpass', freq = 1000, q = 1, peak = 0.5, attack = 0.002, decay = 0.1, sweepTo = null }) {
    const src = this._noiseSrc(t, attack + decay);
    const f = this._filter(type, freq, q);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + attack + decay);
    const g = this.ctx.createGain();
    this._env(g.gain, t, peak, attack, decay);
    src.connect(f); f.connect(g); g.connect(out);
  }

  /** An oscillator with a pitch glide and an envelope. */
  _tone(out, t, { type = 'sine', from = 440, to = null, peak = 0.3, attack = 0.005, decay = 0.2, glide = null }) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + (glide || attack + decay));
    const g = this.ctx.createGain();
    this._env(g.gain, t, peak, attack, decay);
    o.connect(g); g.connect(out);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
    return o;
  }

  /* --------------------------------- weapons ------------------------------- */

  shot(kind) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    switch (kind) {
      case 'smg':
        this._burst(out, t, { freq: 1700 + rand(-200, 200), q: 0.7, peak: 0.45, decay: 0.07 });
        this._tone(out, t, { from: 150, to: 55, peak: 0.42, decay: 0.08 });
        this._tone(out, t, { type: 'square', from: 3200, peak: 0.03, decay: 0.012 });
        break;
      case 'shotgun':
        this._burst(out, t, { type: 'lowpass', freq: 2200, peak: 0.95, decay: 0.22 });
        this._tone(out, t, { from: 120, to: 40, peak: 0.9, decay: 0.22 });
        this._burst(out, t, { freq: 900, q: 0.6, peak: 0.4, decay: 0.08 });
        // rack the pump
        this._click(t + 0.32, 1300, 0.14); this._click(t + 0.46, 1900, 0.14);
        break;
      case 'rifle':
        this._burst(out, t, { freq: 2300 + rand(-200, 200), q: 0.8, peak: 0.5, decay: 0.09 });
        this._tone(out, t, { from: 170, to: 60, peak: 0.5, decay: 0.1 });
        this._tone(out, t, { type: 'square', from: 3600, peak: 0.03, decay: 0.012 });
        break;
      case 'voxelgun':
        this._tone(out, t, { type: 'square', from: 1500, to: 230, peak: 0.16, decay: 0.13 });
        this._tone(out, t, { type: 'triangle', from: 760, to: 120, peak: 0.2, decay: 0.15 });
        this._burst(out, t, { type: 'highpass', freq: 4000, peak: 0.12, decay: 0.03 });
        break;
      case 'sniper': {
        this._burst(out, t, { type: 'lowpass', freq: 3800, peak: 0.95, decay: 0.32 });
        this._tone(out, t, { from: 95, to: 38, peak: 0.85, decay: 0.28 });
        const delay = this.ctx.createDelay(1);
        delay.delayTime.value = 0.19;
        const fb = this.ctx.createGain(); fb.gain.value = 0.32;
        const lp = this._filter('lowpass', 1400);
        const wet = this.ctx.createGain(); wet.gain.value = 0.45;
        out.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(wet);
        wet.connect(this.master);
        setTimeout(() => { try { wet.disconnect(); fb.disconnect(); } catch (e) { /* */ } }, 2200);
        // bolt
        this._click(t + 0.45, 2400, 0.12); this._click(t + 0.7, 1800, 0.12);
        break;
      }
      case 'flaregun':
        this._tone(out, t, { from: 230, to: 70, peak: 0.6, decay: 0.2 });
        this._burst(out, t, { type: 'lowpass', freq: 1600, peak: 0.5, decay: 0.12 });
        this._burst(out, t + 0.05, { type: 'highpass', freq: 2600, peak: 0.09, attack: 0.05, decay: 0.7 });
        break;
      case 'ak':
        this._burst(out, t, { freq: 1500 + rand(-150, 150), q: 0.6, peak: 0.6, decay: 0.11 });
        this._tone(out, t, { from: 140, to: 45, peak: 0.6, decay: 0.12 });
        this._burst(out, t, { type: 'highpass', freq: 3500, peak: 0.08, decay: 0.03 });
        break;
      case 'swat':
        // suppressed: a soft cough and the action clacking
        this._burst(out, t, { type: 'lowpass', freq: 900 + rand(-100, 100), peak: 0.38, decay: 0.05 });
        this._tone(out, t, { from: 110, to: 60, peak: 0.25, decay: 0.05 });
        this._click(t + 0.02, 3000, 0.07);
        break;
      case 'revolver':
        this._burst(out, t, { type: 'lowpass', freq: 3000, peak: 0.9, decay: 0.2 });
        this._tone(out, t, { from: 130, to: 45, peak: 0.8, decay: 0.2 });
        this._burst(out, t + 0.04, { freq: 1200, q: 0.8, peak: 0.15, attack: 0.02, decay: 0.3 });
        break;
      case 'pistol':
        this._burst(out, t, { freq: 2600 + rand(-300, 300), q: 0.9, peak: 0.38, decay: 0.05 });
        this._tone(out, t, { from: 220, to: 90, peak: 0.3, decay: 0.05 });
        break;
      case 'bow':
        this._tone(out, t, { type: 'triangle', from: 220, to: 160, peak: 0.3, decay: 0.18 });
        this._burst(out, t, { freq: 1800, sweepTo: 500, q: 1.5, peak: 0.3, attack: 0.01, decay: 0.16 });
        break;
      case 'fireball':
        this._burst(out, t, { type: 'lowpass', freq: 1400, sweepTo: 300, peak: 0.55, attack: 0.01, decay: 0.25 });
        this._tone(out, t, { type: 'sawtooth', from: 160, to: 60, peak: 0.12, decay: 0.2 });
        break;
      default: break;
    }
  }

  _click(t, freq = 2000, peak = 0.15) {
    const out = this._out(null, 1);
    this._burst(out, t, { type: 'bandpass', freq, q: 3, peak, decay: 0.025 });
  }

  empty() {
    if (!this.ok || !this._cooldown('empty', 0.2)) return;
    this._click(this.ctx.currentTime, 2800, 0.2);
  }

  reload(kind) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const seq = {
      smg: [[0.15, 1500], [0.95, 2200], [1.3, 2600]],
      assault: [[0.2, 1400], [1.1, 2100], [1.55, 2700]],
      shotgun: [[0.25, 1200], [0.5, 1250], [0.75, 1200], [1.0, 1250], [1.25, 1200], [1.75, 1900], [1.9, 1300]],
      voxelgun: [[0.1, 1800], [0.9, 2600]],
      sniper: [[0.3, 1400], [1.2, 2000], [1.9, 2400], [2.15, 1800]],
      flamethrower: [[0.2, 900], [1.6, 1200], [1.9, 700]],
      flaregun: [[0.15, 1300], [0.75, 900], [1.1, 1900]],
      combat: [[0.2, 1500], [1.1, 2200], [1.55, 2700]],
      ak: [[0.25, 1200], [1.2, 1900], [1.7, 2300], [1.85, 1500]],
      swat: [[0.15, 1600], [1.0, 2300], [1.45, 2800]],
      revolver: [[0.2, 1100], [0.5, 2400], [0.7, 2400], [0.9, 2400], [1.1, 2400], [1.6, 1300]],
      fastdeath: [[0.15, 1700], [0.9, 2500], [1.2, 3000]],
      hydra: [[0.3, 700], [1.0, 1000], [1.6, 800], [1.95, 1500]],
    }[kind] || [];
    for (const [dt, f] of seq) this._click(t + dt, f, 0.16);
    if (kind === 'voxelgun') {
      this._tone(this._out(null, 1), t + 0.2, { type: 'square', from: 200, to: 900, peak: 0.05, attack: 0.3, decay: 0.3, glide: 0.6 });
    }
    if (kind === 'flamethrower') {
      this._burst(this._out(null, 1), t + 1.65, { type: 'highpass', freq: 3000, peak: 0.08, decay: 0.3 });
    }
  }

  swap() {
    if (!this.ok) return;
    this._click(this.ctx.currentTime, 1600, 0.08);
  }

  knifeSwing() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._burst(this._out(null, 1), t, { freq: 700, sweepTo: 3400, q: 2, peak: 0.35, attack: 0.04, decay: 0.14 });
  }

  knifeHit(pos) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._burst(out, t, { type: 'lowpass', freq: 900, peak: 0.5, decay: 0.07 });
    this._tone(out, t, { from: 120, to: 60, peak: 0.4, decay: 0.09 });
  }

  /* ------------------------------ the secret ------------------------------- */

  /** A shot on the codepad: a broken electronic chirp. */
  codepadHit(pos, k) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._tone(out, t, { type: 'square', from: 900 + k * 60, to: 300, peak: 0.08, decay: 0.08 });
    this._burst(out, t, { type: 'highpass', freq: 3000, peak: 0.12, decay: 0.05 });
  }

  /** The codepad blowing out, then an alarm buzz. */
  codepadBreak(pos) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1.2);
    this._burst(out, t, { type: 'lowpass', freq: 3000, sweepTo: 300, peak: 0.8, decay: 0.4 });
    for (let i = 0; i < 3; i++) this._tone(out, t + 0.5 + i * 0.32, { type: 'square', from: 220, peak: 0.08, attack: 0.01, decay: 0.24 });
  }

  /** The big gate grinding open. */
  gateRumble(pos, dur = 3) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1.3);
    this._burst(out, t, { type: 'lowpass', freq: 220, peak: 0.6, attack: 0.3, decay: dur });
    this._burst(out, t, { type: 'bandpass', freq: 700, q: 6, peak: 0.12, attack: 0.2, decay: dur, sweepTo: 520 });
    this._tone(out, t, { type: 'sawtooth', from: 48, to: 40, peak: 0.12, attack: 0.3, decay: dur, glide: dur });
  }

  /** Steady rain: a hiss and a soft roar, looping until rainStop(). */
  rainStart() {
    if (!this.ok || this._rain) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + 1.5);
    g.connect(this.master);
    const a = this._noiseSrc(t, 0, true), b = this._noiseSrc(t, 0, true);
    const hiss = this._filter('bandpass', 2600, 0.5), roar = this._filter('lowpass', 420);
    const hg = ctx.createGain(); hg.gain.value = 0.45;
    const rg = ctx.createGain(); rg.gain.value = 0.6;
    a.connect(hiss); hiss.connect(hg); hg.connect(g);
    b.connect(roar); roar.connect(rg); rg.connect(g);
    this._rain = { g, a, b };
  }

  rainStop() {
    if (!this._rain) return;
    const { g, a, b } = this._rain, t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0.0001, t, 0.3);
    a.stop(t + 1.5); b.stop(t + 1.5);
    this._rain = null;
  }

  /** Thunder after a lightning flash: a crack, then a long rolling rumble. */
  thunder(delay = 0.5, big = 1) {
    if (!this.ok) return;
    const t = this.ctx.currentTime + delay, out = this._out(null, 1);
    this._burst(out, t, { type: 'highpass', freq: 1800, peak: 0.25 * big, decay: 0.15 });
    this._burst(out, t + 0.05, { type: 'lowpass', freq: 900, sweepTo: 90, peak: 0.85 * big, attack: 0.05, decay: 2.8 });
    this._tone(out, t, { from: 60, to: 28, peak: 0.5 * big, attack: 0.08, decay: 2.2, glide: 2.2 });
  }

  /** Vines creaking and tightening. */
  creak(pos) {
    if (!this.ok || !this._cooldown('creak', 0.12)) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._burst(out, t, { type: 'bandpass', freq: rand(260, 420), sweepTo: rand(600, 900), q: 9, peak: 0.25, attack: 0.05, decay: 0.45 });
  }

  /** The log monster's roar. */
  roar(pos, dur = 1.6) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime, out = this._out(pos, 1.5);
    const ws = ctx.createWaveShaper();
    const c = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; c[i] = Math.tanh(x * 4); }
    ws.curve = c;
    const g = ctx.createGain();
    this._env(g.gain, t, 0.5, 0.12, dur);
    ws.connect(g); g.connect(out);
    for (const f of [52, 79, 103]) {
      const o = this._tone(ws, t, { type: 'sawtooth', from: f, to: f * 0.7, peak: 0.5, attack: 0.1, decay: dur, glide: dur });
      o.detune.value = rand(-20, 20);
    }
    this._burst(out, t, { type: 'lowpass', freq: 700, peak: 0.35, attack: 0.1, decay: dur });
  }

  /** Wood crashing down: a falling tree, a log hitting the ground. */
  woodCrash(pos) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1.2);
    this._burst(out, t, { type: 'lowpass', freq: 500, peak: 0.7, decay: 0.35 });
    this._tone(out, t, { from: 80, to: 40, peak: 0.6, decay: 0.3 });
    this._burst(out, t + 0.03, { type: 'bandpass', freq: 1400, q: 1.5, peak: 0.2, decay: 0.2 });
  }

  /** A door creaking open. */
  doorCreak(pos) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._burst(out, t, { type: 'bandpass', freq: 380, sweepTo: 1200, q: 12, peak: 0.3, attack: 0.1, decay: 0.9 });
  }

  /** The locked door rattling. */
  rattle(pos) {
    if (!this.ok || !this._cooldown('rattle', 0.35)) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    for (let i = 0; i < 4; i++) this._burst(out, t + i * 0.06, { type: 'bandpass', freq: 900, q: 2, peak: 0.25, decay: 0.04 });
  }

  /** The monster's long roar as it falls away into the dark. */
  fallRoar(pos) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1.4);
    this._tone(out, t, { type: 'sawtooth', from: 120, to: 30, peak: 0.35, attack: 0.05, decay: 2.6, glide: 2.6 });
    this._burst(out, t, { type: 'lowpass', freq: 900, sweepTo: 120, peak: 0.4, decay: 2.6 });
  }

  /** The glitchy white door: buzzing, stuttering digital noise. */
  glitch(pos) {
    if (!this.ok || !this._cooldown('glitch', 0.18)) return;
    const t = this.ctx.currentTime, out = this._out(pos, 0.9);
    for (let i = 0; i < 4; i++) {
      this._tone(out, t + i * 0.035, { type: 'square', from: rand(200, 2400), peak: 0.05, attack: 0.002, decay: 0.03 });
    }
    this._burst(out, t, { type: 'highpass', freq: 4000, peak: 0.06, decay: 0.08 });
  }

  /** Going through the white door: a bright rising chord. */
  warp() {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => this._tone(out, t + i * 0.07, { type: 'triangle', from: f, peak: 0.12, decay: 0.5 }));
    this._burst(out, t, { type: 'highpass', freq: 3000, sweepTo: 9000, peak: 0.12, attack: 0.3, decay: 0.6 });
  }

  /** Drawing the bow: a creak of wood and string. */
  bowDraw() {
    if (!this.ok || !this._cooldown('bowdraw', 0.2)) return;
    const t = this.ctx.currentTime;
    this._burst(this._out(null, 1), t, { type: 'bandpass', freq: 600, sweepTo: 900, q: 4, peak: 0.12, attack: 0.15, decay: 0.3 });
  }

  /** An arrow thunking into something. */
  arrowHit(pos) {
    if (!this.ok || !this._cooldown('arrowhit', 0.05)) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._burst(out, t, { type: 'lowpass', freq: 800, peak: 0.4, decay: 0.06 });
    this._tone(out, t, { type: 'square', from: 420, to: 300, peak: 0.04, decay: 0.08 });
  }

  /** A slower, heavier whoosh for the Battle Shovel. */
  shovelSwing() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._burst(this._out(null, 1), t + 0.08, { freq: 380, sweepTo: 1700, q: 1.6, peak: 0.42, attack: 0.07, decay: 0.2 });
  }

  /** Steel on zombie: a dull thud with a ring of metal on top. */
  shovelHit(pos) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._burst(out, t, { type: 'lowpass', freq: 700, peak: 0.6, decay: 0.09 });
    this._tone(out, t, { from: 95, to: 45, peak: 0.5, decay: 0.12 });
    this._tone(out, t, { type: 'square', from: 610, peak: 0.05, decay: 0.16 });
    this._tone(out, t + 0.01, { type: 'square', from: 917, peak: 0.035, decay: 0.12 });
  }

  /** Pulling the pin and throwing a grenade. */
  throwGrenade() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._click(t, 3200, 0.14);
    this._click(t + 0.05, 2400, 0.1);
    this._burst(this._out(null, 1), t + 0.08, { freq: 500, sweepTo: 2600, q: 1.4, peak: 0.3, attack: 0.05, decay: 0.16 });
  }

  /** A grenade clinking off the ground or a wall. */
  bounce(pos) {
    if (!this.ok || !this._cooldown('bounce', 0.08)) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._tone(out, t, { type: 'square', from: 1250, peak: 0.05, decay: 0.05 });
    this._burst(out, t, { type: 'lowpass', freq: 500, peak: 0.18, decay: 0.04 });
  }

  /** The medkit: a rising, sparkly chime. */
  heal() {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    [523, 659, 784, 1046, 1318].forEach((f, i) => this._tone(out, t + i * 0.06, { type: 'triangle', from: f, peak: 0.13, decay: 0.14 }));
    this._burst(out, t + 0.05, { type: 'highpass', freq: 5000, peak: 0.05, attack: 0.05, decay: 0.3 });
  }

  /** Armor soaking a hit: a hard, short clank. */
  armorHit() {
    if (!this.ok || !this._cooldown('armor', 0.15)) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    this._tone(out, t, { type: 'square', from: 340, to: 220, peak: 0.08, decay: 0.08 });
    this._burst(out, t, { type: 'bandpass', freq: 1800, q: 2, peak: 0.25, decay: 0.05 });
  }

  /** The last of the armor breaking off. */
  armorBreak() {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    this._burst(out, t, { type: 'bandpass', freq: 2600, sweepTo: 700, q: 1.5, peak: 0.4, decay: 0.3 });
    this._tone(out, t, { type: 'square', from: 440, to: 110, peak: 0.08, decay: 0.3, glide: 0.3 });
  }

  flameStart() {
    if (!this.ok || this._flame) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(null, 1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.34, t + 0.08);
    const src = this._noiseSrc(t, 0, true);
    const lp = this._filter('lowpass', 850, 0.8);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 13;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0.09;
    lfo.connect(lfoAmt); lfoAmt.connect(g.gain); lfo.start(t);
    const src2 = this._noiseSrc(t, 0, true);
    const hp = this._filter('highpass', 3200);
    const g2 = ctx.createGain(); g2.gain.value = 0.05;
    src.connect(lp); lp.connect(g); src2.connect(hp); hp.connect(g2); g2.connect(g); g.connect(out);
    this._flame = { g, src, src2, lfo };
  }

  flameStop() {
    if (!this._flame) return;
    const { g, src, src2, lfo } = this._flame;
    const t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0.0001, t, 0.05);
    src.stop(t + 0.3); src2.stop(t + 0.3); lfo.stop(t + 0.3);
    this._flame = null;
  }

  explosion(pos, big = 1) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1.2 * big);
    this._burst(out, t, { type: 'lowpass', freq: 2600, sweepTo: 180, peak: 1, attack: 0.004, decay: 1.0 });
    this._tone(out, t, { from: 75, to: 28, peak: 0.95, decay: 0.7 });
  }

  /* --------------------------------- zombies ------------------------------- */

  groan(type, pos, mood = 'idle') {
    if (!this.ok) return;
    const key = mood === 'idle' ? 'groan' : 'groan-' + mood;
    if (!this._cooldown(key, mood === 'idle' ? 0.35 : 0.12)) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    const deep = mood === 'die' ? 0.75 : 1;
    switch (type) {
      case 'spider':
        for (let i = 0; i < 7; i++) {
          this._burst(out, t + i * rand(0.04, 0.07), { freq: rand(2800, 4200), q: 7, peak: 0.22, decay: 0.02 });
        }
        if (mood === 'die') this._tone(out, t, { type: 'sawtooth', from: 900, to: 200, peak: 0.08, decay: 0.4 });
        break;
      case 'pigeon': {
        const base = mood === 'die' ? 330 : rand(380, 440);
        this._tone(out, t, { type: 'triangle', from: base, to: base * 0.85, peak: 0.16, attack: 0.05, decay: 0.22 });
        this._tone(out, t + 0.22, { type: 'triangle', from: base * 1.05, to: base * 0.8, peak: 0.13, attack: 0.04, decay: 0.3 });
        break;
      }
      case 'slug':
        this._burst(out, t, { type: 'lowpass', freq: 500, sweepTo: 180, peak: 0.4, attack: 0.04, decay: 0.4 });
        this._tone(out, t, { from: 210 * deep, to: 80, peak: 0.22, attack: 0.05, decay: 0.35 });
        break;
      case 'tank':
        this._voice(out, t, rand(42, 52) * deep, 1.5, 0.5, true);
        break;
      case 'headless':
      case 'headlessCrawler':
        this._voice(out, t, rand(85, 120) * deep, 0.7, 0.22, false, 420);
        break;
      default:
        this._voice(out, t, rand(72, 115) * deep, mood === 'attack' ? 0.5 : 1.0, 0.26);
        break;
    }
  }

  /** A throaty zombie voice: a buzzing source through two vowel-ish filters. */
  _voice(out, t, f0, dur, peak, gritty = false, muffle = 0) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * rand(0.75, 0.95), t + dur);
    const vib = ctx.createOscillator(); vib.frequency.value = rand(5, 8);
    const vibAmt = ctx.createGain(); vibAmt.gain.value = f0 * 0.08;
    vib.connect(vibAmt); vibAmt.connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + dur * 0.2);
    g.gain.setValueAtTime(peak, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f1 = this._filter('bandpass', muffle || rand(450, 650), 3);
    const f2 = this._filter('bandpass', rand(950, 1300), 4);
    let src = o;
    if (gritty) {
      const ws = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 4); }
      ws.curve = curve;
      o.connect(ws); src = ws;
    }
    src.connect(f1); src.connect(f2); f1.connect(g); f2.connect(g); g.connect(out);
    o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
  }

  flap(pos) {
    if (!this.ok || !this._cooldown('flap', 0.18)) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._burst(out, t, { type: 'lowpass', freq: 700, peak: 0.18, attack: 0.01, decay: 0.06 });
    this._burst(out, t + 0.08, { type: 'lowpass', freq: 650, peak: 0.14, attack: 0.01, decay: 0.06 });
  }

  spit(pos) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._tone(out, t, { from: 500, to: 160, peak: 0.25, decay: 0.18 });
    this._burst(out, t, { type: 'lowpass', freq: 1200, peak: 0.25, decay: 0.12 });
  }

  splat(pos) {
    if (!this.ok || !this._cooldown('splat', 0.05)) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._burst(out, t, { type: 'lowpass', freq: 600, sweepTo: 200, peak: 0.45, decay: 0.2 });
    this._tone(out, t, { from: 260, to: 90, peak: 0.18, decay: 0.15 });
  }

  slam(pos) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1.3);
    this._tone(out, t, { from: 70, to: 24, peak: 1, decay: 0.55 });
    this._burst(out, t, { type: 'lowpass', freq: 380, peak: 0.8, decay: 0.45 });
  }

  thud(pos) {
    if (!this.ok || !this._cooldown('thud', 0.08)) return;
    const t = this.ctx.currentTime, out = this._out(pos, 1);
    this._tone(out, t, { from: 110, to: 45, peak: 0.45, decay: 0.18 });
    this._burst(out, t, { type: 'lowpass', freq: 500, peak: 0.25, decay: 0.12 });
  }

  /* ---------------------------------- player ------------------------------- */

  hurt() {
    if (!this.ok || !this._cooldown('hurt', 0.15)) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    this._tone(out, t, { from: 190, to: 95, peak: 0.45, decay: 0.18 });
    this._burst(out, t, { type: 'lowpass', freq: 600, peak: 0.35, decay: 0.08 });
  }

  step() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._burst(this._out(null, 1), t, { type: 'lowpass', freq: rand(260, 360), peak: 0.16, attack: 0.004, decay: 0.05 });
  }

  land() {
    if (!this.ok) return;
    this._burst(this._out(null, 1), this.ctx.currentTime, { type: 'lowpass', freq: 300, peak: 0.3, decay: 0.09 });
  }

  hit(head) {
    if (!this.ok || !this._cooldown('hit', 0.04)) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    this._tone(out, t, { type: 'square', from: head ? 2600 : 1900, peak: 0.07, decay: 0.025 });
    if (head) this._tone(out, t + 0.03, { type: 'square', from: 1300, peak: 0.06, decay: 0.03 });
  }

  kill() {
    if (!this.ok || !this._cooldown('kill', 0.05)) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    this._tone(out, t, { type: 'triangle', from: 880, peak: 0.12, decay: 0.05 });
    this._tone(out, t + 0.05, { type: 'triangle', from: 1320, peak: 0.12, decay: 0.08 });
  }

  pickup(kind) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    const notes = kind === 'health' ? [523, 659, 784, 1046] : [660, 880, 1320];
    notes.forEach((f, i) => this._tone(out, t + i * 0.055, { type: 'square', from: f, peak: 0.07, decay: 0.06 }));
  }

  siren() {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime, out = this._out(null, 0.5);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(480, t);
    for (let i = 0; i < 2; i++) {
      o.frequency.linearRampToValueAtTime(760, t + i * 0.9 + 0.45);
      o.frequency.linearRampToValueAtTime(480, t + i * 0.9 + 0.9);
    }
    const lp = this._filter('lowpass', 1800);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.2, t + 0.1);
    g.gain.setValueAtTime(0.2, t + 1.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    o.connect(lp); lp.connect(g); g.connect(out);
    o.start(t); o.stop(t + 2);
  }

  fanfare() {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    [523, 659, 784, 1046].forEach((f, i) => this._tone(out, t + i * 0.1, { type: 'triangle', from: f, peak: 0.16, decay: 0.16 }));
  }

  gameOver() {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    [392, 330, 262, 196].forEach((f, i) => this._tone(out, t + i * 0.22, { type: 'square', from: f, peak: 0.09, decay: 0.25 }));
  }

  /* ------------------------------------ UI --------------------------------- */

  ui(kind = 'click') {
    if (!this.ok) return;
    const t = this.ctx.currentTime, out = this._out(null, 1);
    if (kind === 'key') this._tone(out, t, { from: 1046, peak: 0.12, decay: 0.07 });
    else if (kind === 'ok') [784, 1046, 1568].forEach((f, i) => this._tone(out, t + i * 0.08, { type: 'square', from: f, peak: 0.08, decay: 0.09 }));
    else if (kind === 'bad') this._tone(out, t, { type: 'square', from: 150, peak: 0.13, attack: 0.01, decay: 0.35 });
    else if (kind === 'back') this._tone(out, t, { type: 'square', from: 620, peak: 0.07, decay: 0.04 });
    else this._tone(out, t, { type: 'square', from: 880, peak: 0.07, decay: 0.04 });
  }

  /* --------------------------------- ambience ------------------------------ */

  ambientStart() {
    if (!this.ok || this._ambient) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, t);
    bus.gain.linearRampToValueAtTime(1, t + 2);
    bus.connect(this.master);
    const nodes = [];
    // crickets: a high tone chopped by a fast square and a slow one
    for (const [freq, chirp, group, pan] of [[4400, 31, 0.63, -0.6], [4750, 27, 0.41, 0.55]]) {
      const o = ctx.createOscillator(); o.frequency.value = freq;
      const a = ctx.createGain(); a.gain.value = 0;
      const l1 = ctx.createOscillator(); l1.type = 'square'; l1.frequency.value = chirp;
      const l1g = ctx.createGain(); l1g.gain.value = 0.5;
      l1.connect(l1g); l1g.connect(a.gain);
      const b = ctx.createGain(); b.gain.value = 0;
      const l2 = ctx.createOscillator(); l2.type = 'square'; l2.frequency.value = group;
      const l2g = ctx.createGain(); l2g.gain.value = 0.5;
      l2.connect(l2g); l2g.connect(b.gain);
      const v = ctx.createGain(); v.gain.value = 0.012;
      let last = v;
      if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; v.connect(p); last = p; }
      o.connect(a); a.connect(b); b.connect(v); last.connect(bus);
      o.start(t); l1.start(t); l2.start(t);
      nodes.push(o, l1, l2);
    }
    // wind
    const src = this._noiseSrc(t, 0, true);
    const lp = this._filter('lowpass', 380, 0.7);
    const wl = ctx.createOscillator(); wl.frequency.value = 0.09;
    const wlg = ctx.createGain(); wlg.gain.value = 160;
    wl.connect(wlg); wlg.connect(lp.frequency);
    const wg = ctx.createGain(); wg.gain.value = 0.05;
    src.connect(lp); lp.connect(wg); wg.connect(bus);
    wl.start(t);
    nodes.push(src, wl);
    this._ambient = { bus, nodes };
  }

  ambientStop() {
    if (!this._ambient) return;
    const { bus, nodes } = this._ambient;
    const t = this.ctx.currentTime;
    bus.gain.setTargetAtTime(0.0001, t, 0.3);
    for (const n of nodes) { try { n.stop(t + 1.5); } catch (e) { /* */ } }
    this._ambient = null;
  }

  randomGroanType(types) { return pick(types); }
}

export const sound = new Sound();
