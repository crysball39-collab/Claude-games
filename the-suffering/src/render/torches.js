/* =============================================================================
   Flashlights that are on.

   A flashlight throws its light where its lens points: one of the few real
   spotlights (Lights, nearest the camera first, your own before anybody
   else's), and at dusk or at night a faint cone of it in the air, the way a
   beam is seen in the dark. In daylight there is nothing to see of it.
   ========================================================================== */
import * as THREE from 'three';

const LENGTH = 7.5, SPREAD = 1.25;
const _q = new THREE.Quaternion(), _v = new THREE.Vector3();

export class Torches {
  constructor(game) {
    this.g = game;
    this.beams = new Map();          // flashlight -> its cone in the air
    // a cone with its point at the lens and its open end LENGTH ahead (along +Z)
    this.geo = new THREE.ConeGeometry(1, 1, 18, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({ color: 0xfff0cc, transparent: true, opacity: 0.075, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.stats = { lit: 0 };
  }

  update() {
    const g = this.g, W = g.weapons;
    if (!W) return;
    const dark = !!g.daylight && g.daylight.mode !== 'day', night = dark && g.daylight.mode === 'night';
    let lit = 0;
    for (const it of W.items) {
      if (!it.def.torch || !it.on || it.removed || (it.holder && it.holder.hidden)) continue;
      // (put away, it is switched off)
      if (it.holder && it.holder.weapon !== it) { it.on = false; continue; }
      lit++;
      const q = it.q, d = it.def;
      _q.set(q[0], q[1], q[2], q[3]);
      // the lens, and the way it faces
      _v.set(d.muzzle[0], d.muzzle[1], d.muzzle[2]).applyQuaternion(_q);
      const x = it.px + _v.x, y = it.py + _v.y, z = it.pz + _v.z;
      _v.set(0, 0, 1).applyQuaternion(_q);
      g.lights?.ask('spot', x, y, z, 0xfff1d6, night ? 11 : dark ? 7 : 3, 26, _v.x, _v.y, _v.z, it.holder && it.holder.isPlayer ? 3 : 1);
      let m = this.beams.get(it);
      if (!dark) { if (m) m.visible = false; continue; }
      if (!m) { m = new THREE.Mesh(this.geo, this.mat); m.renderOrder = 7; m.frustumCulled = false; g.scene.add(m); this.beams.set(it, m); }
      m.visible = true;
      m.position.set(x, y, z);
      m.quaternion.copy(_q);
      m.scale.set(SPREAD, SPREAD, LENGTH);
    }
    this.stats.lit = lit;
    // the beams of flashlights that are off, or gone
    for (const [it, m] of this.beams) {
      if (it.on && !it.removed && W.items.includes(it)) continue;
      m.visible = false;
      if (it.removed || !W.items.includes(it)) { g.scene.remove(m); this.beams.delete(it); }
    }
  }
}
