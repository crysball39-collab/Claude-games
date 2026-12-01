/* =============================================================================
   Input. On phones: a floating stick on the left, drag anywhere on the right
   to look, and on-screen buttons (FIRE also looks while you hold it). On a
   computer: WASD, mouse look with pointer lock, left click to fire, right
   click to scope, 1-6 or the wheel for weapons, R to reload, Space to jump,
   G to throw a grenade and H to use the medkit.
   ========================================================================== */
import { IS_TOUCH, clamp } from './util.js';

export class Input {
  constructor() {
    this.enabled = false;
    this.touch = IS_TOUCH;
    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };        // pixels this frame
    this.fireHeld = false;
    this.aimHeld = false;              // desktop: right mouse held
    this.jumpHeld = false;
    this._edges = new Set();
    this.edges = new Set();            // this frame's presses: jump reload aim next prev last slot0..5 gadget0..1
    this.keys = Object.create(null);
    this.pointerLocked = false;
    this.lockTarget = null;
    this.onPause = null;
    this.stick = { id: -1, ox: 0, oy: 0, x: 0, y: 0, radius: 56 };
    this.lookId = -1;
    this.fireId = -1;
    this.last = new Map();
  }

  /** Called once per frame by the game before reading. */
  poll() {
    this.edges = this._edges;
    this._edges = new Set();
    if (!this.touch || this.stick.id < 0) {
      let x = 0, y = 0;
      const k = this.keys;
      if (k.KeyW || k.ArrowUp) y += 1;
      if (k.KeyS || k.ArrowDown) y -= 1;
      if (k.KeyD || k.ArrowRight) x += 1;
      if (k.KeyA || k.ArrowLeft) x -= 1;
      const l = Math.hypot(x, y);
      this.move.x = l ? x / l : 0;
      this.move.y = l ? y / l : 0;
    }
    if (this.keys.Space) this.jumpHeld = true;
  }

  /** Called after the game consumed this frame's look delta. */
  consumeLook() { this.look.x = 0; this.look.y = 0; }

  press(name) { if (this.enabled) this._edges.add(name); }

  reset() {
    this.move.x = this.move.y = 0;
    this.look.x = this.look.y = 0;
    this.fireHeld = false;
    this.aimHeld = false;
    this.jumpHeld = false;
    this.stick.id = -1;
    this.lookId = -1;
    this.fireId = -1;
    this._edges.clear();
    this.edges.clear();
    if (this.stickBase) this.stickBase.classList.remove('active');
  }

  /* --------------------------------- wiring -------------------------------- */

  attach({ viewport, stickZone, stickBase, stickKnob, fire, jump, reload, aim }) {
    this.viewport = viewport;
    this.stickZone = stickZone;
    this.stickBase = stickBase;
    this.stickKnob = stickKnob;
    this.lockTarget = viewport;

    window.addEventListener('keydown', (e) => this._key(e, true));
    window.addEventListener('keyup', (e) => this._key(e, false));
    window.addEventListener('blur', () => { this.keys = Object.create(null); this.fireHeld = false; this.aimHeld = false; });

    // look: any pointer that starts on the 3D view
    viewport.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') {
        if (!this.pointerLocked) { this.requestLock(); return; }
        if (e.button === 0) this.fireHeld = true;
        if (e.button === 2) { this.aimHeld = true; this.press('aim'); }
        return;
      }
      if (this.lookId < 0) {
        this.lookId = e.pointerId;
        this.last.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
    });
    window.addEventListener('pointermove', (e) => this._move(e), { passive: true });
    window.addEventListener('pointerup', (e) => this._up(e));
    window.addEventListener('pointercancel', (e) => this._up(e));
    viewport.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fireHeld = false;
      if (e.button === 2) this.aimHeld = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled || !this.pointerLocked) return;
      this.look.x += e.movementX || 0;
      this.look.y += e.movementY || 0;
    });
    window.addEventListener('wheel', (e) => {
      if (!this.enabled || !this.pointerLocked) return;
      this.press(e.deltaY > 0 ? 'next' : 'prev');
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.pointerLocked;
      this.pointerLocked = document.pointerLockElement === this.lockTarget;
      if (was && !this.pointerLocked) {
        this.fireHeld = false; this.aimHeld = false;
        if (this.enabled && this.onPause) this.onPause();
      }
    });

    // floating stick
    if (stickZone) {
      stickZone.addEventListener('pointerdown', (e) => {
        if (!this.enabled || this.stick.id >= 0) return;
        e.preventDefault();
        e.stopPropagation();
        const s = this.stick;
        s.id = e.pointerId;
        s.ox = e.clientX; s.oy = e.clientY;
        stickBase.style.left = s.ox + 'px';
        stickBase.style.top = s.oy + 'px';
        stickBase.classList.add('active');
        this._stickTo(e.clientX, e.clientY);
      });
    }

    // FIRE: fires while held, and dragging from it aims
    const hold = (btn, down, up) => {
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('down');
        down(e);
      });
      const release = (e) => { btn.classList.remove('down'); if (up) up(e); };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') release(e); });
    };
    hold(fire, (e) => {
      this.fireHeld = true;
      this.fireId = e.pointerId;
      this.last.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }, null);
    hold(jump, () => { this.jumpHeld = true; this.press('jump'); }, () => { this.jumpHeld = false; });
    hold(reload, () => this.press('reload'));
    hold(aim, () => this.press('aim'));
  }

  bindButton(btn, name) {
    btn.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      e.stopPropagation();
      this.press(name);
    });
  }

  requestLock() {
    if (this.touch || !this.lockTarget || !this.lockTarget.requestPointerLock) return;
    try {
      const p = this.lockTarget.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* ignore */ }
  }

  exitLock() {
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  }

  /* -------------------------------- internals ------------------------------ */

  _stickTo(x, y) {
    const s = this.stick;
    let dx = x - s.ox, dy = y - s.oy;
    const l = Math.hypot(dx, dy);
    if (l > s.radius) { dx *= s.radius / l; dy *= s.radius / l; }
    this.stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    const nx = dx / s.radius, ny = -dy / s.radius;
    const m = Math.hypot(nx, ny);
    const dead = 0.12;
    const k = m < dead ? 0 : (m - dead) / (1 - dead) / (m || 1);
    this.move.x = clamp(nx * k, -1, 1);
    this.move.y = clamp(ny * k, -1, 1);
  }

  _move(e) {
    if (e.pointerId === this.stick.id) { this._stickTo(e.clientX, e.clientY); return; }
    if (e.pointerId === this.lookId || e.pointerId === this.fireId) {
      const p = this.last.get(e.pointerId);
      if (p) {
        this.look.x += e.clientX - p.x;
        this.look.y += e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
      }
    }
  }

  _up(e) {
    if (e.pointerId === this.stick.id) {
      this.stick.id = -1;
      this.move.x = this.move.y = 0;
      this.stickKnob.style.transform = '';
      this.stickBase.classList.remove('active');
      // the faint stick goes back to its resting spot
      if (this.stickHome) { this.stickBase.style.left = this.stickHome.left; this.stickBase.style.top = this.stickHome.top; }
    }
    if (e.pointerId === this.lookId) this.lookId = -1;
    if (e.pointerId === this.fireId) { this.fireId = -1; this.fireHeld = false; }
    this.last.delete(e.pointerId);
  }

  _key(e, down) {
    if (e.repeat && down) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    this.keys[e.code] = down;
    if (!down) {
      if (e.code === 'Space') this.jumpHeld = false;
      return;
    }
    if (!this.enabled) return;
    switch (e.code) {
      case 'Space': this.jumpHeld = true; this.press('jump'); e.preventDefault(); break;
      case 'KeyR': this.press('reload'); break;
      case 'KeyQ': this.press('last'); break;
      case 'KeyF': this.press('aim'); break;
      case 'KeyG': this.press('gadget0'); break;
      case 'KeyH': this.press('gadget1'); break;
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': case 'Digit6':
        this.press('slot' + (Number(e.code.slice(5)) - 1)); break;
      case 'KeyP': if (this.onPause) this.onPause(); break;
      default: break;
    }
  }
}
