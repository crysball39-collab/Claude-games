/* =============================================================================
   The in-game HUD: health and armor, level, wave, zombies left, score, ammo,
   the weapon bar, the two gadget buttons, crosshair and hit markers, banners,
   the sniper scope, damage feedback and (on phones) the on-screen controls.
   ========================================================================== */
import { el, clamp, CANVAS_2D } from './util.js';
import { PixelLabel, textCanvas } from './pixelfont.js';
import { ICONS, spriteCanvas } from './pixelart.js';
import { WEAPONS, GUNS, RARITY_COLORS, iconKey } from './weapons.js';
import { GADGET_SLOTS, GADGET_KEYS, gadgetDefs } from './gadgets.js';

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

    // top left, one under the other: health, armor, level and XP
    const stats = this.statsEl = el('div', 'hud-stats', this.root);
    const hp = el('div', 'hud-hp', stats);
    hp.appendChild(spriteCanvas(ICONS.heart, S + 1));
    const barWrap = el('div', 'hud-bar', hp);
    this.hpFill = el('div', 'hud-bar-fill', barWrap);
    this.hpLabel = new PixelLabel('100', { scale: S });
    hp.appendChild(this.hpLabel.canvas);

    const ar = this.armorEl = el('div', 'hud-armor', stats);
    const shield = spriteCanvas(ICONS.shield, S + 1);
    shield.classList.add('hud-armor-icon');
    ar.appendChild(shield);
    const arWrap = el('div', 'hud-bar hud-armor-bar', ar);
    this.armorFill = el('div', 'hud-armor-fill', arWrap);
    this.armorLabel = new PixelLabel('100', { scale: S, color: '#b8e4ff' });
    ar.appendChild(this.armorLabel.canvas);
    this.lastArmor = '';

    const xp = this.xpEl = el('div', 'hud-xp', stats);
    this.lvLabel = new PixelLabel('LV 1', { scale: 2, color: '#7fdcff' });
    xp.appendChild(this.lvLabel.canvas);
    const xpBar = el('div', 'hud-xp-bar', xp);
    this.xpFill = el('div', 'hud-xp-fill', xpBar);

    // LEVEL UP! pops up in the middle
    this.lvlUpEl = el('div', 'hud-levelup', this.root);
    this.lvlUpT = 0;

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
    // how far the bow is drawn
    this.chargeWrap = el('div', 'hud-reload hud-charge', this.root);
    this.chargeFill = el('div', 'hud-charge-fill', this.chargeWrap);
    this.chargeShown = -1;
    this.toastEl = el('div', 'hud-toast', this.root);
    this.toastLabel = new PixelLabel('', { scale: S, color: '#ffffff' });
    this.toastEl.appendChild(this.toastLabel.canvas);
    this.toastT = 0;

    // cutscenes: black bars top and bottom, and a full-screen fade
    el('div', 'hud-letterbox top', this.root);
    el('div', 'hud-letterbox bottom', this.root);
    this.fadeEl = el('div', 'hud-fade', this.root);

    // banner
    this.bannerEl = el('div', 'hud-banner', this.root);
    this.bannerT = 0;
    this.popQueue = [];

    // bottom: weapon bar
    const bar = this.weaponsEl = el('div', 'hud-weapons', this.root);
    this.weaponName = new PixelLabel('SMG', { scale: S, color: '#ffffff' });
    const nameWrap = el('div', 'hud-wname', bar);
    nameWrap.appendChild(this.weaponName.canvas);
    const slots = el('div', 'hud-slots', bar);
    this.loadout = WEAPONS.slice();
    this.slots = WEAPONS.map((w, i) => {
      const b = el('button', 'hud-slot', slots);
      // phones draw the icons at 1x and show them at 1.5x; bigger screens at 2x
      // icons are drawn at 2x; layout() sizes them to fit their slot
      const icon = spriteCanvas(ICONS[w.id], 2);
      icon.classList.add('hud-slot-icon');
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

    // the two gadgets: a button each (keys G and H), shaded while they recharge
    this.gadgetsEl = el('div', 'hud-gadgets', this.root);
    const gdefs = gadgetDefs();
    this.gadgets = GADGET_SLOTS.map((slot, i) => {
      const b = el('button', 'hud-gadget', this.gadgetsEl);
      const icon = spriteCanvas(ICONS[gdefs[i].id], 2);
      icon.classList.add('hud-gadget-icon');
      b.appendChild(icon);
      const shade = el('div', 'hud-gadget-cd', b);
      const key = textCanvas(GADGET_KEYS[i], { scale: Math.max(1, S - 1), color: '#ffd23f', shadow: null });
      key.classList.add('hud-gadget-key');
      b.appendChild(key);
      const secs = new PixelLabel(' ', { scale: S, color: '#ffffff' });
      secs.canvas.classList.add('hud-gadget-secs');
      b.appendChild(secs.canvas);
      b.dataset.gadget = gdefs[i].id;
      b.setAttribute('aria-label', gdefs[i].name);
      input.bindButton(b, 'gadget' + i);
      return { b, icon, shade, secs, last: null };
    });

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
    this.healEl = document.createElement('canvas');
    this.healEl.className = 'hud-heal';
    this.root.appendChild(this.healEl);
    this.healT = 0;
    this.fpsLabel = new PixelLabel('', { scale: 2, color: '#9fe870' });
    this.fpsLabel.canvas.classList.add('hud-fps');
    stats.appendChild(this.fpsLabel.canvas);

    // desktop: click to play
    this.clickEl = el('div', 'hud-click', this.root);
    this.clickEl.appendChild(textCanvas('CLICK TO PLAY', { scale: S + 1, color: '#ffd23f', shade: '#e09a1a' }));
    this.clickEl.appendChild(textCanvas('WASD MOVE - MOUSE AIM - 1-6 GUNS - R RELOAD - RIGHT CLICK SCOPE', { scale: Math.max(1, S - 1), color: '#dfe6ee' }));
    this.clickEl.appendChild(textCanvas('G GRENADE - H MEDKIT - Q LAST GUN - SPACE JUMP', { scale: Math.max(1, S - 1), color: '#dfe6ee' }));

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
    this._fade = {};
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
    this.layout();
    this.touch.style.display = on ? '' : 'none';
    this.root.classList.toggle('touch-on', !!on);
  }

  resize() {
    this.layout();
    this._drawOverlays();
    const c = this.scopeCanvas;
    const w = Math.max(60, Math.round(innerWidth / 7)), h = Math.max(40, Math.round(innerHeight / 7));
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', CANVAS_2D);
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

  /* ------------------------------- layout ---------------------------------- */

  /** Safe-area insets (the notch and rounded corners), read from a CSS probe. */
  _safe() {
    if (!this._probe) this._probe = el('div', 'safe-probe', document.body);
    const cs = getComputedStyle(this._probe);
    const n = (v) => parseFloat(v) || 0;
    return { l: n(cs.paddingLeft), r: n(cs.paddingRight), t: n(cs.paddingTop), b: n(cs.paddingBottom) };
  }

  /**
   * Places the phone controls for this exact screen size so nothing overlaps:
   * the button cluster in the bottom-right corner, the stick area in the
   * bottom-left, and the weapon bar in the gap between them - or along the
   * top when that gap is too narrow. On a computer the stylesheet decides.
   */
  layout() {
    const slotIcons = this.slots.map((b) => b.querySelector('.hud-slot-icon'));
    const gadgetBtns = this.gadgets.map((g) => g.b);
    const moved = [this.fireBtn, this.jumpBtn, this.reloadBtn, this.aimBtn, this.stickZone, this.stickBase, this.stickKnob, this.weaponsEl, this.ammoEl, ...this.slots, ...gadgetBtns];
    if (!this.input.touch) {
      for (const e of moved) e.removeAttribute('style');
      slotIcons.forEach((c) => { c.style.width = c.width + 'px'; c.style.height = c.height + 'px'; });
      this.gadgets.forEach(({ icon: c }) => { c.style.width = c.width + 'px'; c.style.height = c.height + 'px'; });
      return;
    }
    const W = innerWidth, H = innerHeight;
    const safe = this._safe();
    const u = clamp(H / 390, 0.8, 1.15);
    const fire = Math.round(86 * u), small = Math.round(58 * u), gap = Math.round(10 * u);
    const padL = safe.l + 10, padR = safe.r + 10, padT = safe.t + 8, padB = safe.b + 8;
    const px = (n) => Math.round(n) + 'px';
    const place = (e, right, bottom, size) => Object.assign(e.style, {
      left: 'auto', top: 'auto', right: px(right), bottom: px(bottom), width: px(size), height: px(size),
    });

    // the button cluster
    const fireR = padR + 12, fireB = padB + 12;
    const reloadR = fireR + fire + gap, reloadB = padB + 6;
    const jumpR = padR + 6, jumpB = fireB + fire + gap;
    place(this.fireBtn, fireR, fireB, fire);
    place(this.reloadBtn, reloadR, reloadB, small);
    place(this.jumpBtn, jumpR, jumpB, small);
    place(this.aimBtn, reloadR, reloadB + small + gap, small);
    const clusterLeft = W - (reloadR + small);


    // the stick lives in the lower-left and stops short of the weapon bar
    const stickW = clamp(W * 0.3, 150, 250);
    const base = Math.round(116 * u), knob = Math.round(base * 0.46);
    Object.assign(this.stickBase.style, {
      width: px(base), height: px(base), margin: `${-base / 2}px 0 0 ${-base / 2}px`,
      left: px(padL + 14 + base / 2), top: px(H - padB - 14 - base / 2),
    });
    Object.assign(this.stickKnob.style, { width: px(knob), height: px(knob), margin: `${-knob / 2}px 0 0 ${-knob / 2}px` });
    this.input.stick.radius = base * 0.48;
    this.input.stickHome = { left: this.stickBase.style.left, top: this.stickBase.style.top };

    // the weapon bar: in the gap along the bottom if it fits, otherwise along the top
    const slotGap = 4;
    const x0 = stickW + gap, x1 = clusterLeft - gap;
    let slotW = Math.floor((x1 - x0 - slotGap * 5) / 6);
    let top = false;
    // up top, the bar stops short of the ammo column on the right
    const AMMO_W = 84;
    const topRight = W - padR - 4 - AMMO_W - gap;
    if (slotW < 40) {
      top = true;
      slotW = Math.floor((topRight - (padL + 4) - slotGap * 5) / 6);
    }
    slotW = Math.min(64, slotW);
    const slotH = Math.round(slotW * 0.72);
    this.slots.forEach((b, i) => {
      Object.assign(b.style, { width: px(slotW), minWidth: '0px', height: px(slotH), padding: '0px' });
      const c = slotIcons[i];
      const k = Math.min((slotW - 8) / c.width, (slotH - 10) / c.height);
      c.style.width = px(c.width * k);
      c.style.height = px(c.height * k);
    });
    const barW = slotW * 6 + slotGap * 5;
    const left = top ? Math.max(padL + 4, Math.min((W - barW) / 2, topRight - barW)) : (x0 + x1) / 2 - barW / 2;
    // up top, the bar starts below the health, armor and level column
    const sb = this.statsEl.getBoundingClientRect().bottom;
    const barTop = Math.max(padT + 58, (sb > 0 ? sb : padT + 84) + 6);
    Object.assign(this.weaponsEl.style, {
      left: px(left), right: 'auto', transform: 'none', width: px(barW),
      top: top ? px(barTop) : 'auto', bottom: top ? 'auto' : px(padB),
      flexDirection: top ? 'column-reverse' : 'column',
    });
    // the stick area fills the lower left, starting below the weapon bar when that is up top
    const barBottom = barTop + slotH + 4 + this.weaponName.canvas.height;
    const stickH = top ? H - barBottom - 6 : H * 0.7;
    Object.assign(this.stickZone.style, { left: '0px', top: 'auto', bottom: '0px', width: px(stickW), height: px(stickH) });

    // the gadgets: a row above the aim button when the weapon bar runs along the
    // bottom, or along the bottom left of the reload button when the bar is up top
    const gRight = top ? reloadR + small + gap : reloadR;
    const gBottom = top ? reloadB : reloadB + 2 * (small + gap);
    gadgetBtns.forEach((b, i) => {
      place(b, gRight + i * (small + gap), gBottom, small);
      const c = this.gadgets[i].icon;
      const k = Math.min((small - 14) / c.width, (small - 14) / c.height);
      c.style.width = px(c.width * k);
      c.style.height = px(c.height * k);
    });

    // the ammo count sits on the right, above the jump button and clear of the gadgets
    const ammoB = Math.max(jumpB + small, top ? 0 : gBottom + small) + 8;
    Object.assign(this.ammoEl.style, { left: 'auto', top: 'auto', right: px(padR + 4), bottom: px(ammoB) });
  }

  /** The red damage frame and the slime splats, in chunky square blocks. */
  _drawOverlays() {
    const cols = 40, rows = Math.max(12, Math.round(40 * innerHeight / innerWidth));
    for (const c of [this.vignette, this.slimeEl, this.healEl]) { c.width = cols; c.height = rows; }
    const v = this.vignette.getContext('2d', CANVAS_2D), hv = this.healEl.getContext('2d', CANVAS_2D);
    v.clearRect(0, 0, cols, rows);
    hv.clearRect(0, 0, cols, rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const e = Math.max(Math.abs(x + 0.5 - cols / 2) / (cols / 2), Math.abs(y + 0.5 - rows / 2) / (rows / 2));
      const a = e > 0.9 ? 0.78 : e > 0.78 ? 0.5 : e > 0.64 ? 0.26 : e > 0.5 ? 0.1 : 0;
      if (a) { v.fillStyle = `rgba(200,20,10,${a})`; v.fillRect(x, y, 1, 1); }
      if (a) { hv.fillStyle = `rgba(70,230,110,${a * 0.8})`; hv.fillRect(x, y, 1, 1); }
    }
    const g = this.slimeEl.getContext('2d', CANVAS_2D);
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
    const ctx = c.getContext('2d', CANVAS_2D);
    ctx.clearRect(0, 0, c.width, c.height);
    const dot = (x, y, col) => { ctx.fillStyle = col; ctx.fillRect(x * S, y * S, S, S); };
    const plot = (pts) => {
      for (const [x, y] of pts) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(x + dx, y + dy, 'rgba(0,0,0,0.7)');
      for (const [x, y] of pts) dot(x, y, '#ffffff');
    };
    const pts = [];
    const kind = GUNS[id] && GUNS[id].kind;
    if (kind === 'melee') {
      for (const [x, y] of [[5, 5], [9, 5], [5, 9], [9, 9], [7, 7]]) pts.push([x, y]);
    } else if (kind === 'bow') {
      // an arrowhead pointing up at the spot
      pts.push([7, 7]);
      for (let i = 1; i <= 4; i++) pts.push([7 - i, 7 + i], [7 + i, 7 + i]);
    } else if (kind === 'burst') {
      // three dots, one for each fireball
      for (const [x, y] of [[4, 5], [10, 5], [7, 10], [7, 7]]) pts.push([x, y]);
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
    const ctx = c.getContext('2d', CANVAS_2D);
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

  armor(a, max) {
    const k = clamp(a / max, 0, 1);
    const key = Math.ceil(a) + '/' + max;
    if (key === this.lastArmor) return;
    this.lastArmor = key;
    this.armorFill.style.width = (k * 100).toFixed(1) + '%';
    this.armorLabel.set(Math.ceil(a), a > 0 ? '#b8e4ff' : '#6a7380');
    this.armorEl.classList.toggle('empty', a <= 0);
  }

  wave(n) { this.waveLabel.set('WAVE ' + n); }
  left(n) { this.leftLabel.set(String(n)); }
  score(n) { this.scoreLabel.set(String(n)); }

  selectWeapon(i) {
    this.slots.forEach((b, k) => b.classList.toggle('on', k === i));
    const w = this.loadout[i];
    this.weaponName.set(w.name + ' - ' + w.slot, RARITY_COLORS[w.rarity] || '#ffffff');
    this.drawCrosshair(w.id);
    this.aimBtn.classList.toggle('off', !w.scope);
    this.reloadBtn.classList.toggle('off', w.kind === 'melee' || w.kind === 'bow');
  }

  ammo(w, st) {
    let main = '', res = '';
    if (w.kind === 'melee' || w.kind === 'bow') { main = ''; res = ''; }
    else if (w.kind === 'flame') { main = Math.ceil(st.mag) + '%'; res = '/ ' + Math.ceil(st.reserve); }
    else { main = String(st.mag); res = st.reserve === Infinity ? '/ ~' : '/ ' + st.reserve; }
    const key = main + res;
    if (key === this.lastAmmo) return;
    this.lastAmmo = key;
    const low = w.kind !== 'melee' && (w.kind === 'flame' ? st.mag < 20 : st.mag <= Math.max(1, Math.floor(w.mag * 0.25)));
    this.ammoLabel.set(main || ' ', low ? '#ff6050' : '#ffffff');
    this.reserveLabel.set(res || ' ');
    this.ammoEl.style.visibility = w.kind === 'melee' || w.kind === 'bow' ? 'hidden' : '';
  }

  /** The bow's draw, 0..1 (full shows green); below 0 hides it. */
  charge(p) {
    const k = p < 0 ? -1 : Math.round(clamp(p, 0, 1) * 40) / 40;
    if (k === this.chargeShown) return;
    this.chargeShown = k;
    this.chargeWrap.style.display = k < 0 ? 'none' : 'block';
    if (k < 0) return;
    this.chargeFill.style.width = (k * 100).toFixed(1) + '%';
    this.chargeFill.classList.toggle('full', k >= 1);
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

  /** Swaps the weapon bar to the guns this player carries (one per slot). */
  setLoadout(defs) {
    this.loadout = defs.slice();
    defs.forEach((w, i) => {
      const b = this.slots[i];
      const old = b.querySelector('.hud-slot-icon');
      const icon = spriteCanvas(ICONS[iconKey(w.id, w.stars)], 2);
      icon.classList.add('hud-slot-icon');
      b.replaceChild(icon, old);
      b.setAttribute('aria-label', w.name);
      b.dataset.icon = iconKey(w.id, w.stars);
    });
    this.layout();
  }

  /** Shows the gadgets this player carries (one per gadget slot). */
  setGadgets(defs) {
    defs.forEach((d, i) => {
      const G = this.gadgets[i];
      const icon = spriteCanvas(ICONS[d.id], 2);
      icon.classList.add('hud-gadget-icon');
      G.b.replaceChild(icon, G.icon);
      G.icon = icon;
      G.b.dataset.gadget = d.id;
      G.b.setAttribute('aria-label', d.name);
      G.last = null;
    });
    this.layout();
  }

  /** Shades a gadget button while it recharges, with the seconds left on it. */
  gadgetCooldown(i, left, total) {
    const G = this.gadgets[i];
    const k = total > 0 ? clamp(left / total, 0, 1) : 0;
    const key = k > 0 ? Math.round(k * 200) + '|' + Math.ceil(left) : '0';
    if (key === G.last) return;
    G.last = key;
    G.shade.style.height = (k * 100).toFixed(1) + '%';
    G.secs.set(k > 0 ? String(Math.ceil(left)) : ' ');
    G.b.classList.toggle('cooling', k > 0);
  }

  /** A gadget has recharged: the button flashes. */
  gadgetReady(i) {
    const b = this.gadgets[i].b;
    b.classList.remove('ready');
    void b.offsetWidth;
    b.classList.add('ready');
  }

  healFlash() {
    this.healT = 0.7;
  }

  /** Sets an overlay's opacity, hiding it outright when it is clear so it costs nothing to draw. */
  _fadeTo(elm, key, v) {
    const s = v > 0.002 ? v.toFixed(3) : '0';
    if (this._fade[key] === s) return;
    this._fade[key] = s;
    elm.style.opacity = s;
    elm.style.visibility = s === '0' ? 'hidden' : 'visible';
  }

  xp(level, xp, need) {
    this.lvLabel.set('LV ' + level);
    this.xpFill.style.width = (clamp(xp / need, 0, 1) * 100).toFixed(1) + '%';
  }

  /** LEVEL UP! with the coins it paid and any gun it unlocked in the Gun Shop. */
  levelUp(level, coins, unlocked = []) {
    this.lvlUpEl.dataset.unlocked = unlocked.map((g) => g.id).join(',');
    this._pop(() => {
      this.lvlUpEl.innerHTML = '';
      this.lvlUpEl.appendChild(textCanvas('LEVEL UP!', { scale: this.S + 2, color: '#7fdcff', shade: '#3fa0d0' }));
      this.lvlUpEl.appendChild(textCanvas('LEVEL ' + level + '   +' + coins + ' COINS', { scale: this.S, color: '#ffd23f' }));
      if (unlocked.length === 1) {
        const g = unlocked[0];
        this.lvlUpEl.appendChild(textCanvas(g.name + ' UNLOCKED IN THE GUN SHOP!', { scale: this.S, color: RARITY_COLORS[g.rarity] || '#ffffff' }));
      } else if (unlocked.length > 1) {
        this.lvlUpEl.appendChild(textCanvas(unlocked.length + ' NEW GUNS UNLOCKED IN THE GUN SHOP!', { scale: this.S, color: '#7dff6a' }));
      }
      this.lvlUpT = unlocked.length ? 3.6 : 2.8;
      this.lvlUpEl.style.opacity = '1';
      this.lvlUpEl.classList.remove('pop');
      void this.lvlUpEl.offsetWidth;
      this.lvlUpEl.classList.add('pop');
    });
  }

  /**
   * Banners and LEVEL UP! share one spot near the top and take turns, so they
   * never cover each other. `now` clears the queue and shows this one at once.
   */
  _pop(show, now = false) {
    if (now) this.clearPopups();
    if (!now && (this.bannerT > 0 || this.lvlUpT > 0)) {
      this.popQueue.push(show);
      if (this.popQueue.length > 4) this.popQueue.shift();
    } else show();
  }

  /** Hides any banner or LEVEL UP! and forgets the ones waiting (a new game). */
  clearPopups() {
    this.popQueue = [];
    this.bannerT = 0;
    this.bannerEl.style.opacity = '0';
    this.lvlUpT = 0;
    this.lvlUpEl.style.opacity = '0';
  }

  toast(text, dur = 1.6) {
    this.toastLabel.set(text);
    this.toastT = dur;
    this.toastEl.style.opacity = '1';
  }

  banner(text, sub = '', dur = 2.6, color = '#ffd23f', shadeCol = '#e09a1a', now = false) {
    this._pop(() => {
      this.bannerEl.innerHTML = '';
      this.bannerEl.appendChild(textCanvas(text, { scale: this.S + 3, color, shade: shadeCol }));
      if (sub) this.bannerEl.appendChild(textCanvas(sub, { scale: this.S, color: '#ffffff' }));
      this.bannerT = dur;
      this.bannerEl.style.opacity = '1';
      this.bannerEl.classList.remove('pop');
      void this.bannerEl.offsetWidth;
      this.bannerEl.classList.add('pop');
    }, now);
  }

  /** Fades the whole screen to `alpha` (0 clear, 1 solid) over `dur` seconds. */
  fade(alpha, dur = 0.6, color = '#000000') {
    const f = this.fadeEl;
    f.style.transition = `opacity ${dur}s linear`;
    f.style.background = color;
    f.style.opacity = String(alpha);
  }

  /** Cutscene look: black bars, no controls or crosshair. */
  letterbox(on) { this.root.classList.toggle('cine', !!on); }

  /**
   * The top-centre counters in the secret: null is the normal wave and
   * zombies; 'quiet' hides them; a number shows ROOM n/8 for the chase.
   */
  secretMode(mode) {
    this.root.classList.toggle('secret-quiet', mode === 'quiet');
    this.root.classList.toggle('secret-room', typeof mode === 'number');
    if (typeof mode === 'number') this.waveLabel.set('ROOM ' + mode + '/8', '#c8f070');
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
    if (this.lvlUpT > 0) { this.lvlUpT -= dt; if (this.lvlUpT <= 0.4) this.lvlUpEl.style.opacity = String(Math.max(0, this.lvlUpT / 0.4)); }
    if (this.bannerT <= 0 && this.lvlUpT <= 0 && this.popQueue.length) this.popQueue.shift()();
    if (this.healT > 0) this.healT = Math.max(0, this.healT - dt);
    this._fadeTo(this.healEl, 'heal', this.healT / 0.7);
    const lowHp = player.health / player.maxHealth < 0.3 && !player.dead;
    const target = Math.max(player.hurtT > 0 ? player.hurtT / 0.45 : 0, lowHp ? 0.35 + Math.sin(performance.now() / 180) * 0.12 : 0, player.dead ? 0.8 : 0);
    this.hurtV += (target - this.hurtV) * Math.min(1, dt * 12);
    this._fadeTo(this.vignette, 'hurt', this.hurtV);
    this._fadeTo(this.slimeEl, 'slime', clamp(player.slimeT / 2.2, 0, 1));
    if (player.hurtT > 0.2 && player.hurtDir != null) {
      const fwd = player.yaw + Math.PI;
      const rel = player.hurtDir - fwd;
      this._fadeTo(this.dirEl, 'dir', (player.hurtT - 0.2) / 0.25);
      this.dirEl.style.transform = `rotate(${(-rel * 180) / Math.PI}deg)`;
    } else this._fadeTo(this.dirEl, 'dir', 0);
    this.health(player.health, player.maxHealth);
    this.armor(player.armor, player.maxArmor);
  }
}
