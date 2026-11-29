/* =============================================================================
   The in-game HUD: health, wave, zombies left, score, ammo, the weapon bar,
   crosshair and hit markers, banners, the sniper scope, damage feedback and
   (on phones) the on-screen controls.
   ========================================================================== */
import { el, clamp } from './util.js';
import { PixelLabel, textCanvas } from './pixelfont.js';
import { ICONS, spriteCanvas } from './pixelart.js';
import { WEAPONS } from './weapons.js';

export function uiScale() {
  const s = Math.min(innerWidth, innerHeight);
  return s < 520 ? 2 : 3;
}

export class HUD {
  constructor(root, input) {
    this.input = input;
    const S = this.S = uiScale();
    this.root = el('div', 'hud', root);
    this.root.style.setProperty('--s', S);

    // top left: health
    const hp = el('div', 'hud-hp', this.root);
    hp.appendChild(spriteCanvas(ICONS.heart, S + 1));
    const barWrap = el('div', 'hud-bar', hp);
    this.hpFill = el('div', 'hud-bar-fill', barWrap);
    this.hpLabel = new PixelLabel('100', { scale: S });
    hp.appendChild(this.hpLabel.canvas);

    // top centre: wave + zombies left
    const mid = el('div', 'hud-mid', this.root);
    this.waveLabel = new PixelLabel('WAVE 1', { scale: S, color: '#ffd23f', shade: '#e09a1a' });
    mid.appendChild(this.waveLabel.canvas);
    const left = el('div', 'hud-left', mid);
    left.appendChild(spriteCanvas(ICONS.zombie, S));
    this.leftLabel = new PixelLabel('0', { scale: S });
    left.appendChild(this.leftLabel.canvas);

    // top right: score + pause
    const tr = el('div', 'hud-tr', this.root);
    this.scoreLabel = new PixelLabel('0', { scale: S, color: '#ffffff' });
    tr.appendChild(this.scoreLabel.canvas);
    this.pauseBtn = el('button', 'pbtn pbtn-steel pbtn-icon hud-pause', tr);
    this.pauseBtn.appendChild(spriteCanvas(ICONS.pause, S));
    this.pauseBtn.setAttribute('aria-label', 'Pause');

    // centre: crosshair, hit marker, reload bar, toast
    this.cross = el('div', 'hud-cross', this.root);
    this.crossCanvas = document.createElement('canvas');
    this.crossCanvas.className = 'picon';
    this.cross.appendChild(this.crossCanvas);
    this.hitCanvas = document.createElement('canvas');
    this.hitCanvas.className = 'picon hud-hit';
    this.cross.appendChild(this.hitCanvas);
    this._drawHit();
    this.reloadWrap = el('div', 'hud-reload', this.root);
    this.reloadFill = el('div', 'hud-reload-fill', this.reloadWrap);
    this.toastEl = el('div', 'hud-toast', this.root);
    this.toastLabel = new PixelLabel('', { scale: S, color: '#ffffff' });
    this.toastEl.appendChild(this.toastLabel.canvas);
    this.toastT = 0;

    // banner
    this.bannerEl = el('div', 'hud-banner', this.root);
    this.bannerT = 0;

    // bottom: weapon bar
    const bar = el('div', 'hud-weapons', this.root);
    this.weaponName = new PixelLabel('SMG', { scale: S, color: '#ffffff' });
    const nameWrap = el('div', 'hud-wname', bar);
    nameWrap.appendChild(this.weaponName.canvas);
    const slots = el('div', 'hud-slots', bar);
    this.slots = WEAPONS.map((w, i) => {
      const b = el('button', 'hud-slot', slots);
      // phones draw the icons at 1x and show them at 1.5x; bigger screens at 2x
      const icon = spriteCanvas(ICONS[w.id], S >= 3 ? 2 : 1);
      if (S < 3) { icon.style.width = icon.width * 1.5 + 'px'; icon.style.height = icon.height * 1.5 + 'px'; }
      b.appendChild(icon);
      const num = textCanvas(String(i + 1), { scale: Math.max(1, S - 1), color: '#ffd23f', shadow: null });
      num.classList.add('hud-slot-num');
      b.appendChild(num);
      b.setAttribute('aria-label', w.name);
      input.bindButton(b, 'slot' + i);
      return b;
    });

    // ammo
    this.ammoEl = el('div', 'hud-ammo', this.root);
    this.ammoLabel = new PixelLabel('', { scale: S + 1, color: '#ffffff' });
    this.ammoEl.appendChild(this.ammoLabel.canvas);
    this.reserveLabel = new PixelLabel('', { scale: S, color: '#b8c0cc' });
    this.ammoEl.appendChild(this.reserveLabel.canvas);

    // overlays
    // damage and slime overlays are low-res canvases blown up, so they come out as big blocks
    this.vignette = document.createElement('canvas');
    this.vignette.className = 'hud-vignette';
    this.root.appendChild(this.vignette);
    this.slimeEl = document.createElement('canvas');
    this.slimeEl.className = 'hud-slime';
    this.root.appendChild(this.slimeEl);
    this.dirEl = el('div', 'hud-dir', this.root);
    const arrow = spriteCanvas(ICONS.arrowUp, S + 1);
    arrow.classList.add('hud-dir-arrow');
    this.dirEl.appendChild(arrow);
    this.scopeCanvas = document.createElement('canvas');
    this.scopeCanvas.className = 'hud-scope';
    this.root.appendChild(this.scopeCanvas);
    this.scopeOn = false;
    this.fpsLabel = new PixelLabel('', { scale: 2, color: '#9fe870' });
    this.fpsLabel.canvas.classList.add('hud-fps');
    this.root.appendChild(this.fpsLabel.canvas);

    // desktop: click to play
    this.clickEl = el('div', 'hud-click', this.root);
    this.clickEl.appendChild(textCanvas('CLICK TO PLAY', { scale: S + 1, color: '#ffd23f', shade: '#e09a1a' }));
    this.clickEl.appendChild(textCanvas('WASD MOVE - MOUSE AIM - 1-6 GUNS - R RELOAD - RIGHT CLICK SCOPE', { scale: Math.max(1, S - 1), color: '#dfe6ee' }));

    // touch controls
    this.touch = el('div', 'touch', this.root);
    this.stickZone = el('div', 'stick-zone', this.touch);
    this.stickBase = el('div', 'stick-base', this.touch);
    this.stickKnob = el('div', 'stick-knob', this.stickBase);
    const tbtn = (cls, icon, scale) => {
      const b = el('button', 'tbtn ' + cls, this.touch);
      b.appendChild(spriteCanvas(ICONS[icon], scale));
      return b;
    };
    this.fireBtn = tbtn('tbtn-fire', 'crosshair', S + 1);
    this.jumpBtn = tbtn('tbtn-jump', 'jump', S);
    this.reloadBtn = tbtn('tbtn-reload', 'reload', S);
    this.aimBtn = tbtn('tbtn-aim', 'scope', S);

    this.lastAmmo = '';
    this.hitT = 0;
    this.hurtV = 0;
    this.drawCrosshair('smg');
    this.resize();
    this.show(false);
  }

  attachInput() {
    this.input.attach({
      viewport: this.viewport, stickZone: this.stickZone, stickBase: this.stickBase, stickKnob: this.stickKnob,
      fire: this.fireBtn, jump: this.jumpBtn, reload: this.reloadBtn, aim: this.aimBtn,
    });
  }

  show(on) {
    this.root.style.display = on ? '' : 'none';
    this.setTouch(this.input.touch);
  }

  setTouch(on) {
    this.touch.style.display = on ? '' : 'none';
    this.root.classList.toggle('touch-on', !!on);
  }

  resize() {
    this._drawOverlays();
    const c = this.scopeCanvas;
    const w = Math.max(60, Math.round(innerWidth / 7)), h = Math.max(40, Math.round(innerHeight / 7));
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    const r = Math.min(w, h) * 0.44, cx = w / 2, cy = h / 2;
    const img = ctx.getImageData(0, 0, w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d < r) img.data[(y * w + x) * 4 + 3] = d > r - 1.5 ? 255 : 0;
    }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(Math.floor(cx - r), Math.floor(cy), Math.floor(r * 2), 1);
    ctx.fillRect(Math.floor(cx), Math.floor(cy - r), 1, Math.floor(r * 2));
    ctx.fillRect(Math.floor(cx - r), Math.floor(cy) - 1, Math.floor(r * 0.5), 3);
    ctx.fillRect(Math.floor(cx + r * 0.5), Math.floor(cy) - 1, Math.ceil(r * 0.5), 3);
    ctx.fillRect(Math.floor(cx) - 1, Math.floor(cy + r * 0.5), 3, Math.ceil(r * 0.5));
    ctx.fillStyle = '#ff3020';
    ctx.fillRect(Math.floor(cx), Math.floor(cy), 1, 1);
  }

  /** The red damage frame and the slime splats, in chunky square blocks. */
  _drawOverlays() {
    const cols = 40, rows = Math.max(12, Math.round(40 * innerHeight / innerWidth));
    for (const c of [this.vignette, this.slimeEl]) { c.width = cols; c.height = rows; }
    const v = this.vignette.getContext('2d');
    v.clearRect(0, 0, cols, rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const e = Math.max(Math.abs(x + 0.5 - cols / 2) / (cols / 2), Math.abs(y + 0.5 - rows / 2) / (rows / 2));
      const a = e > 0.9 ? 0.78 : e > 0.78 ? 0.5 : e > 0.64 ? 0.26 : e > 0.5 ? 0.1 : 0;
      if (a) { v.fillStyle = `rgba(200,20,10,${a})`; v.fillRect(x, y, 1, 1); }
    }
    const g = this.slimeEl.getContext('2d');
    g.clearRect(0, 0, cols, rows);
    const splat = (cx, cy, r) => {
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        if (Math.max(Math.abs(x), Math.abs(y)) > r - (Math.abs(x) === r && Math.abs(y) === r ? 1 : 0)) continue;
        g.fillStyle = (x + y) % 3 === 0 ? 'rgba(150,240,100,0.78)' : 'rgba(95,208,74,0.72)';
        g.fillRect(cx + x, cy + y, 1, 1);
      }
      g.fillStyle = 'rgba(95,208,74,0.7)';
      g.fillRect(cx - 1, cy + r + 1, 1, 2);
      g.fillRect(cx + 1, cy + r + 1, 1, 1);
    };
    splat(6, Math.round(rows * 0.2), 3);
    splat(cols - 8, Math.round(rows * 0.3), 4);
    splat(10, rows - 6, 4);
    splat(cols - 12, rows - 5, 2);
    splat(Math.round(cols * 0.45), 3, 2);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const e = Math.max(Math.abs(x + 0.5 - cols / 2) / (cols / 2), Math.abs(y + 0.5 - rows / 2) / (rows / 2));
      if (e > 0.88) { g.fillStyle = 'rgba(60,180,40,0.45)'; g.fillRect(x, y, 1, 1); }
    }
  }

  /* ------------------------------- crosshair ------------------------------- */

  drawCrosshair(id) {
    const c = this.crossCanvas;
    const S = this.S;
    const n = 15;
    c.width = c.height = n * S;
    c.style.width = c.style.height = n * S + 'px';
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    const dot = (x, y, col) => { ctx.fillStyle = col; ctx.fillRect(x * S, y * S, S, S); };
    const plot = (pts) => {
      for (const [x, y] of pts) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(x + dx, y + dy, 'rgba(0,0,0,0.7)');
      for (const [x, y] of pts) dot(x, y, '#ffffff');
    };
    const pts = [];
    if (id === 'knife') {
      for (const [x, y] of [[5, 5], [9, 5], [5, 9], [9, 9], [7, 7]]) pts.push([x, y]);
    } else if (id === 'flamethrower') {
      for (let a = 0; a < Math.PI * 2; a += 0.3) pts.push([Math.round(7 + Math.cos(a) * 5), Math.round(7 + Math.sin(a) * 5)]);
    } else if (id === 'flaregun') {
      for (let i = 3; i <= 11; i++) pts.push([7, i]);
      for (const x of [5, 9]) pts.push([x, 9]);
      for (const x of [4, 10]) pts.push([x, 11]);
    } else {
      const gap = id === 'sniper' ? 2 : 2;
      for (let i = gap + 1; i <= 6; i++) { pts.push([7 + i, 7], [7 - i, 7], [7, 7 + i], [7, 7 - i]); }
      pts.push([7, 7]);
    }
    plot(pts);
  }

  _drawHit() {
    const S = this.S, n = 19;
    const c = this.hitCanvas;
    c.width = c.height = n * S;
    c.style.width = c.style.height = n * S + 'px';
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) {
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        ctx.fillRect((9 + sx * (4 + i)) * S, (9 + sy * (4 + i)) * S, S, S);
      }
    }
  }

  /* ------------------------------- setters --------------------------------- */

  health(h, max) {
    const k = clamp(h / max, 0, 1);
    this.hpFill.style.width = (k * 100).toFixed(1) + '%';
    this.hpFill.classList.toggle('low', k < 0.3);
    this.hpLabel.set(Math.ceil(h), k < 0.3 ? '#ff6050' : '#ffffff');
  }

  wave(n) { this.waveLabel.set('WAVE ' + n); }
  left(n) { this.leftLabel.set(String(n)); }
  score(n) { this.scoreLabel.set(String(n)); }

  selectWeapon(i) {
    this.slots.forEach((b, k) => b.classList.toggle('on', k === i));
    const w = WEAPONS[i];
    this.weaponName.set(w.name + ' - ' + w.slot);
    this.drawCrosshair(w.id);
    this.aimBtn.style.display = w.scope ? '' : 'none';
    this.reloadBtn.style.display = w.kind === 'melee' ? 'none' : '';
  }

  ammo(w, st) {
    let main = '', res = '';
    if (w.kind === 'melee') { main = ''; res = ''; }
    else if (w.kind === 'flame') { main = Math.ceil(st.mag) + '%'; res = 'FUEL ' + Math.ceil(st.reserve); }
    else { main = String(st.mag); res = st.reserve === Infinity ? '/ ~' : '/ ' + st.reserve; }
    const key = main + res;
    if (key === this.lastAmmo) return;
    this.lastAmmo = key;
    const low = w.kind !== 'melee' && (w.kind === 'flame' ? st.mag < 20 : st.mag <= Math.max(1, Math.floor(w.mag * 0.25)));
    this.ammoLabel.set(main || ' ', low ? '#ff6050' : '#ffffff');
    this.reserveLabel.set(res || ' ');
    this.ammoEl.style.visibility = w.kind === 'melee' ? 'hidden' : '';
  }

  reload(p) {
    if (p < 0) { this.reloadWrap.style.display = 'none'; return; }
    this.reloadWrap.style.display = 'block';
    this.reloadFill.style.width = (clamp(p, 0, 1) * 100).toFixed(1) + '%';
  }

  hit(head, kill) {
    this.hitT = kill ? 0.3 : 0.14;
    this.hitCanvas.classList.toggle('head', !!head);
    this.hitCanvas.classList.toggle('kill', !!kill);
    this.hitCanvas.style.opacity = '1';
  }

  toast(text, dur = 1.6) {
    this.toastLabel.set(text);
    this.toastT = dur;
    this.toastEl.style.opacity = '1';
  }

  banner(text, sub = '', dur = 2.6, color = '#ffd23f', shadeCol = '#e09a1a') {
    this.bannerEl.innerHTML = '';
    this.bannerEl.appendChild(textCanvas(text, { scale: this.S + 3, color, shade: shadeCol }));
    if (sub) this.bannerEl.appendChild(textCanvas(sub, { scale: this.S, color: '#ffffff' }));
    this.bannerT = dur;
    this.bannerEl.style.opacity = '1';
    this.bannerEl.classList.remove('pop');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('pop');
  }

  scope(on) {
    if (on === this.scopeOn) return;
    this.scopeOn = on;
    this.scopeCanvas.style.display = on ? 'block' : 'none';
    this.cross.style.display = on ? 'none' : '';
  }

  showClickPrompt(on) { this.clickEl.style.display = on ? 'flex' : 'none'; }

  fps(v) {
    if (v == null) { this.fpsLabel.canvas.style.display = 'none'; return; }
    this.fpsLabel.canvas.style.display = '';
    this.fpsLabel.set(v + ' FPS');
  }

  /** Per-frame fades and the damage feedback. */
  update(dt, player) {
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) this.hitCanvas.style.opacity = '0'; }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.toastEl.style.opacity = '0'; }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0.4) this.bannerEl.style.opacity = String(Math.max(0, this.bannerT / 0.4)); }
    const lowHp = player.health / player.maxHealth < 0.3 && !player.dead;
    const target = Math.max(player.hurtT > 0 ? player.hurtT / 0.45 : 0, lowHp ? 0.35 + Math.sin(performance.now() / 180) * 0.12 : 0, player.dead ? 0.8 : 0);
    this.hurtV += (target - this.hurtV) * Math.min(1, dt * 12);
    this.vignette.style.opacity = this.hurtV.toFixed(3);
    this.slimeEl.style.opacity = clamp(player.slimeT / 2.2, 0, 1).toFixed(3);
    if (player.hurtT > 0.2 && player.hurtDir != null) {
      const fwd = player.yaw + Math.PI;
      const rel = player.hurtDir - fwd;
      this.dirEl.style.opacity = ((player.hurtT - 0.2) / 0.25).toFixed(2);
      this.dirEl.style.transform = `rotate(${(-rel * 180) / Math.PI}deg)`;
    } else this.dirEl.style.opacity = '0';
    this.health(player.health, player.maxHealth);
  }
}
