/* =============================================================================
   Visual effects: square pixel particles (blood, sparks, fire, smoke, voxel
   bits), bullet tracers, decals on walls and floor, and a small pool of real
   lights for muzzle flashes, flames and explosions. Everything is pooled so
   nothing is allocated while you play.
   ========================================================================== */
import * as THREE from 'three';
import { rand, clamp } from './util.js';
import { quality } from './settings.js';

const VERT = /* glsl */`
  attribute float size;
  attribute vec4 color;
  uniform float scale;
  uniform float fogNear;
  uniform float fogFar;
  varying vec4 vColor;
  varying float vFog;
  void main() {
    vColor = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(size * scale / max(0.05, -mv.z), 1.0, 180.0);
    // particles right in front of the lens would fill the screen: fade them out
    vColor.a *= smoothstep(0.25, 1.1, -mv.z);
    vFog = smoothstep(fogNear, fogFar, -mv.z);
  }`;

const FRAG = /* glsl */`
  uniform vec3 fogColor;
  uniform float additive;
  varying vec4 vColor;
  varying float vFog;
  void main() {
    if (additive > 0.5) {
      gl_FragColor = vec4(vColor.rgb * (1.0 - vFog), vColor.a);
    } else {
      gl_FragColor = vec4(mix(vColor.rgb, fogColor, vFog), vColor.a);
    }
  }`;

const KIND_PLAIN = 0, KIND_FIRE = 1, KIND_SMOKE = 2;

/** One pool of point-sprite particles. Dead particles are swapped out of the live range. */
class ParticlePool {
  constructor(scene, cap, additive) {
    this.cap = cap;
    this.count = 0;
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 4);
    this.size = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3);
    this.base = new Float32Array(cap * 4);   // r g b alpha
    this.life = new Float32Array(cap);
    this.max = new Float32Array(cap);
    this.s0 = new Float32Array(cap);
    this.s1 = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.kind = new Uint8Array(cap);
    this.bounce = new Uint8Array(cap);

    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('color', this.aCol);
    g.setAttribute('size', this.aSize);
    g.setDrawRange(0, 0);
    this.uniforms = {
      scale: { value: 400 }, fogNear: { value: 22 }, fogFar: { value: 95 },
      fogColor: { value: new THREE.Color(0x0d1a33) }, additive: { value: additive ? 1 : 0 },
    };
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
  }

  add(x, y, z, vx, vy, vz, r, g, b, a, s0, s1, life, grav, drag, kind = KIND_PLAIN, bounce = 0) {
    let i = this.count;
    if (i >= this.cap) i = Math.floor(Math.random() * this.cap); else this.count++;
    const i3 = i * 3, i4 = i * 4;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.base[i4] = r; this.base[i4 + 1] = g; this.base[i4 + 2] = b; this.base[i4 + 3] = a;
    this.life[i] = life; this.max[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.grav[i] = grav; this.drag[i] = drag;
    this.kind[i] = kind; this.bounce[i] = bounce;
  }

  _copy(from, to) {
    const f3 = from * 3, t3 = to * 3, f4 = from * 4, t4 = to * 4;
    for (let k = 0; k < 3; k++) { this.pos[t3 + k] = this.pos[f3 + k]; this.vel[t3 + k] = this.vel[f3 + k]; }
    for (let k = 0; k < 4; k++) this.base[t4 + k] = this.base[f4 + k];
    this.life[to] = this.life[from]; this.max[to] = this.max[from];
    this.s0[to] = this.s0[from]; this.s1[to] = this.s1[from];
    this.grav[to] = this.grav[from]; this.drag[to] = this.drag[from];
    this.kind[to] = this.kind[from]; this.bounce[to] = this.bounce[from];
  }

  update(dt) {
    let i = 0;
    while (i < this.count) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.count--;
        if (i !== this.count) this._copy(this.count, i);
        continue;
      }
      const i3 = i * 3, i4 = i * 4;
      const drag = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= drag; this.vel[i3 + 2] *= drag;
      this.vel[i3 + 1] = this.vel[i3 + 1] * drag - this.grav[i] * dt;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.bounce[i] && this.pos[i3 + 1] < 0.03) {
        this.pos[i3 + 1] = 0.03;
        this.vel[i3 + 1] *= -0.25;
        this.vel[i3] *= 0.5; this.vel[i3 + 2] *= 0.5;
      }
      const t = 1 - this.life[i] / this.max[i];   // 0 -> 1 over the life
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      let r = this.base[i4], g = this.base[i4 + 1], b = this.base[i4 + 2], a = this.base[i4 + 3];
      if (this.kind[i] === KIND_FIRE) {
        // white-yellow -> orange -> deep red, fading out
        if (t < 0.25) { const k = t / 0.25; r = 1; g = 0.95 - 0.35 * k; b = 0.6 - 0.5 * k; }
        else if (t < 0.6) { const k = (t - 0.25) / 0.35; r = 1; g = 0.6 - 0.35 * k; b = 0.1; }
        else { const k = (t - 0.6) / 0.4; r = 1 - 0.55 * k; g = 0.25 - 0.2 * k; b = 0.08; }
        a *= (1 - t) * (1.35 - t);
      } else if (this.kind[i] === KIND_SMOKE) {
        a *= (1 - t) * Math.min(1, t * 6);
      } else {
        a *= t > 0.7 ? (1 - t) / 0.3 : 1;
      }
      this.col[i4] = r; this.col[i4 + 1] = g; this.col[i4 + 2] = b; this.col[i4 + 3] = a;
      i++;
    }
    this.points.geometry.setDrawRange(0, this.count);
    if (this.count) {
      this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true;
      this.aPos.updateRanges && (this.aPos.clearUpdateRanges(), this.aPos.addUpdateRange(0, this.count * 3));
      this.aCol.updateRanges && (this.aCol.clearUpdateRanges(), this.aCol.addUpdateRange(0, this.count * 4));
      this.aSize.updateRanges && (this.aSize.clearUpdateRanges(), this.aSize.addUpdateRange(0, this.count));
    }
  }

  clear() { this.count = 0; this.points.geometry.setDrawRange(0, 0); }
}

/* ------------------------------- light pool ---------------------------------- */

/**
 * A fixed set of point lights (so shaders never recompile). Short flashes and
 * sustained sources (a flamethrower, a burning flare) borrow a slot.
 */
class LightPool {
  constructor(scene, n = 3) {
    this.slots = [];
    for (let i = 0; i < n; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 12, 1.4);
      light.position.set(0, -50, 0);
      scene.add(light);
      this.slots.push({ light, t: 0, dur: 0, peak: 0, key: null, hold: 0 });
    }
  }

  _slot(key) {
    if (key) {
      const s = this.slots.find((s) => s.key === key);
      if (s) return s;
    }
    let best = null, bestScore = Infinity;
    for (const s of this.slots) {
      const score = s.hold > 0 ? 1e6 : s.peak * Math.max(0, s.dur - s.t);
      if (score < bestScore) { bestScore = score; best = s; }
    }
    return best;
  }

  flash(pos, color, intensity, dur = 0.08, distance = 12) {
    const s = this._slot(null);
    if (!s || s.hold > 0) return;
    s.key = null; s.t = 0; s.dur = dur; s.peak = intensity;
    s.light.color.set(color);
    s.light.distance = distance;
    s.light.position.copy(pos);
  }

  sustain(key, pos, color, intensity, distance = 10) {
    const s = this._slot(key);
    if (!s) return;
    s.key = key; s.hold = 0.12; s.peak = intensity; s.t = 0; s.dur = 0;
    s.light.color.set(color);
    s.light.distance = distance;
    s.light.position.copy(pos);
    s.light.intensity = intensity;
  }

  update(dt) {
    for (const s of this.slots) {
      if (s.hold > 0) {
        s.hold -= dt;
        if (s.hold <= 0) { s.key = null; s.light.intensity = 0; }
        continue;
      }
      s.t += dt;
      s.light.intensity = s.t < s.dur ? s.peak * (1 - s.t / s.dur) : 0;
    }
  }

  clear() { for (const s of this.slots) { s.hold = 0; s.t = s.dur = 1; s.light.intensity = 0; s.key = null; } }
}

/* ---------------------------------- effects ---------------------------------- */

const _c = new THREE.Color();
const _v = new THREE.Vector3();

export class Effects {
  constructor(scene, textures) {
    this.scene = scene;
    this.normal = new ParticlePool(scene, 1600, false);
    this.glow = new ParticlePool(scene, 1400, true);
    this.lights = new LightPool(scene, 3);
    this.shakeAmt = 0;

    // tracers: thin glowing boxes stretched from muzzle to impact
    this.tracers = [];
    const tg = new THREE.BoxGeometry(1, 1, 1);
    tg.translate(0, 0, -0.5);
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({
        color: 0xffd070, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, fog: false,
      }));
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.tracers.push({ m, t: 0, dur: 0 });
    }

    // decals: bullet marks, blood and slime puddles, scorch marks
    this.decals = [];
    const dg = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(dg, new THREE.MeshLambertMaterial({
        map: textures.decal, transparent: true, depthWrite: false, alphaTest: 0.05,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }));
      m.visible = false;
      m.renderOrder = 2;
      scene.add(m);
      this.decals.push({ m, life: 0, max: 1, alpha: 1 });
    }
    this._decalNext = 0;
  }

  setView(camera, heightPx) {
    const scale = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.normal.uniforms.scale.value = scale;
    this.glow.uniforms.scale.value = scale;
  }

  get density() { return quality().particles; }

  /* ------------------------------- particles ------------------------------- */

  /** Generic burst. colors: array of hex numbers. */
  burst(p, o) {
    const n = Math.max(1, Math.round((o.count || 10) * (o.noScale ? 1 : this.density)));
    const pool = o.additive ? this.glow : this.normal;
    const cols = o.colors || [o.color || 0xffffff];
    for (let i = 0; i < n; i++) {
      _c.setHex(cols[(Math.random() * cols.length) | 0]);
      const sp = (o.speed || 3) * rand(0.4, 1);
      let dx = rand(-1, 1), dy = rand(-1, 1), dz = rand(-1, 1);
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      if (o.dir) {
        const s = o.spread ?? 0.6;
        dx = o.dir.x + dx * s; dy = o.dir.y + dy * s; dz = o.dir.z + dz * s;
      }
      dy += o.up || 0;
      const life = (o.life || 0.6) * rand(0.6, 1.2);
      const size = (o.size || 0.08) * rand(0.7, 1.3);
      pool.add(
        p.x + rand(-1, 1) * (o.jitter || 0), p.y + rand(-1, 1) * (o.jitter || 0), p.z + rand(-1, 1) * (o.jitter || 0),
        dx * sp, dy * sp, dz * sp, _c.r, _c.g, _c.b, o.alpha ?? 1,
        size, o.size1 != null ? o.size1 * rand(0.7, 1.3) : size, life,
        o.gravity ?? 9, o.drag ?? 1, o.kind || KIND_PLAIN, o.bounce ? 1 : 0,
      );
    }
  }

  blood(p, dir, color = 0x8a1410, amount = 1) {
    this.burst(p, {
      count: 12 * amount, colors: [color, shiftHex(color, -0.3), shiftHex(color, 0.15)],
      speed: 3.2, dir, spread: 0.8, up: 0.4, gravity: 12, size: 0.07, life: 0.7, bounce: true,
    });
  }

  sparks(p, n) {
    this.burst(p, {
      count: 7, colors: [0xffe9a0, 0xffc040, 0xffffff], additive: true, speed: 4.5,
      dir: n, spread: 0.9, gravity: 10, size: 0.045, life: 0.28, drag: 2,
    });
    this.burst(p, { count: 5, colors: [0x8a8a80, 0x6a6a62], speed: 1.4, dir: n, spread: 0.8, gravity: 3, size: 0.12, size1: 0.3, life: 0.6, kind: KIND_SMOKE, alpha: 0.5 });
  }

  dirt(p, n) {
    this.burst(p, { count: 9, colors: [0x5e472e, 0x3f7a2e, 0x6b5236], speed: 3, dir: n, spread: 0.7, up: 0.6, gravity: 12, size: 0.07, life: 0.6, bounce: true });
  }

  voxelBurst(p, n) {
    this.burst(p, {
      count: 10, colors: [0x3ff0ff, 0xc4ffff, 0x18a8c0], additive: true, speed: 3.6,
      dir: n, spread: 1, gravity: 6, size: 0.09, life: 0.45, drag: 1.5,
    });
  }

  flame(p, vx, vy, vz, size = 0.4, life = 0.55) {
    this.glow.add(p.x, p.y, p.z, vx, vy, vz, 1, 0.8, 0.3, 0.85, size * 0.5, size * 2.6, life * rand(0.8, 1.2), -2.2, 2.4, KIND_FIRE);
  }

  smoke(p, size = 0.5, life = 1.4) {
    const g = rand(0.12, 0.22);
    this.normal.add(p.x, p.y, p.z, rand(-0.3, 0.3), rand(0.8, 1.6), rand(-0.3, 0.3), g, g, g * 1.05, 0.55, size * 0.6, size * 2.4, life, -0.3, 0.8, KIND_SMOKE);
  }

  explosion(p, radius = 4) {
    for (let i = 0; i < 64 * this.density; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9, s = rand(2, 7) * radius / 4;
      this.flame(p, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 1.2, Math.sin(a) * Math.cos(e) * s, rand(0.24, 0.46), rand(0.4, 0.7));
    }
    for (let i = 0; i < 12 * this.density; i++) this.smoke(_v.set(p.x + rand(-1, 1), p.y + rand(0, 1), p.z + rand(-1, 1)), 0.55, 1.8);
    this.burst(p, { count: 26, colors: [0xffe9a0, 0xff9a30, 0xffffff], additive: true, speed: 11, up: 0.4, gravity: 12, size: 0.06, life: 0.6, drag: 1 });
    this.burst(p, { count: 14, colors: [0x3a2a1a, 0x5e472e, 0x2a2a2a], speed: 7, up: 0.8, gravity: 14, size: 0.12, life: 1, bounce: true });
    this.lights.flash(p, 0xff9040, 30, 0.5, 18);
    this.shake(0.45);
  }

  /* -------------------------------- tracers -------------------------------- */

  tracer(from, to, color = 0xffd070, width = 0.025, dur = 0.06) {
    const t = this.tracers.find((t) => !t.m.visible) || this.tracers[0];
    const len = from.distanceTo(to);
    if (len < 0.1) return;
    t.m.position.copy(from);
    t.m.lookAt(to);
    t.m.scale.set(width, width, len);
    t.m.material.color.setHex(color);
    t.m.material.opacity = 1;
    t.m.visible = true;
    t.t = 0; t.dur = dur;
  }

  /* -------------------------------- decals --------------------------------- */

  decal(p, n, size, color, life = 12, alpha = 1) {
    const d = this.decals[this._decalNext];
    this._decalNext = (this._decalNext + 1) % this.decals.length;
    d.m.position.set(p.x + n.x * 0.01, p.y + n.y * 0.01, p.z + n.z * 0.01);
    _v.set(p.x + n.x, p.y + n.y, p.z + n.z);
    d.m.lookAt(_v);
    d.m.rotateZ(Math.floor(Math.random() * 4) * Math.PI / 2);   // square splats stay square to the grid
    d.m.scale.set(size, size, 1);
    d.m.material.color.setHex(color);
    d.m.material.opacity = alpha;
    d.m.visible = true;
    d.life = life; d.max = life; d.alpha = alpha;
  }

  /* --------------------------------- misc ---------------------------------- */

  shake(amount) { this.shakeAmt = Math.min(1.2, this.shakeAmt + amount); }

  update(dt) {
    this.normal.update(dt);
    this.glow.update(dt);
    this.lights.update(dt);
    for (const t of this.tracers) {
      if (!t.m.visible) continue;
      t.t += dt;
      if (t.t >= t.dur) t.m.visible = false;
      else t.m.material.opacity = 1 - t.t / t.dur;
    }
    for (const d of this.decals) {
      if (!d.m.visible) continue;
      d.life -= dt;
      if (d.life <= 0) d.m.visible = false;
      else if (d.life < 2) d.m.material.opacity = d.alpha * (d.life / 2);
    }
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.2);
  }

  clear() {
    this.normal.clear();
    this.glow.clear();
    this.lights.clear();
    for (const t of this.tracers) t.m.visible = false;
    for (const d of this.decals) d.m.visible = false;
    this.shakeAmt = 0;
  }

  setFog(fog) {
    for (const p of [this.normal, this.glow]) {
      p.uniforms.fogNear.value = fog.near;
      p.uniforms.fogFar.value = fog.far;
      p.uniforms.fogColor.value.copy(fog.color);
    }
  }
}

function shiftHex(hex, amt) {
  _c.setHex(hex);
  if (amt < 0) _c.multiplyScalar(1 + amt);
  else _c.lerp(new THREE.Color(1, 1, 1), amt);
  return _c.getHex();
}

export const PARTICLE_KIND = { PLAIN: KIND_PLAIN, FIRE: KIND_FIRE, SMOKE: KIND_SMOKE };
export { clamp };
