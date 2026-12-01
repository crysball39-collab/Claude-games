/* =============================================================================
   Menus: the code lock, log in / sign up, the main menu (PLAY, ARMORY and
   SETTINGS), settings, pause and game over. Built from pixel-font labels and
   chunky outlined buttons.
   ========================================================================== */
import { el, clamp, store } from './util.js';
import { textCanvas, PixelLabel } from './pixelfont.js';
import { ICONS, spriteCanvas, logoCanvas, appIconCanvas } from './pixelart.js';
import { settings, updateSetting } from './settings.js';
import { sha256Hex } from './sha256.js';
import { sound } from './audio.js';
import { uiScale } from './hud.js';
import { accounts } from './accounts.js';

// SHA-256 of the salted access code. The code itself is not stored anywhere.
const LOCK_SALT = 'private-lock-v1:';
const LOCK_HASH = 'e2f0e68b411d6f7dc7bf9530be55417efa2674791a50231b91f31ba270f281aa';
const CODE_LEN = 6;

export function pixelButton(label, { icon = null, variant = 'orange', scale = 3, onClick = null, cls = '' } = {}) {
  const b = el('button', `pbtn pbtn-${variant} ${cls}`);
  if (icon) b.appendChild(spriteCanvas(ICONS[icon], scale));
  if (label) b.appendChild(textCanvas(label, { scale, color: '#ffffff' }));
  b.setAttribute('aria-label', label || icon || 'button');
  if (onClick) {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      sound.unlock();
      sound.ui(variant === 'grey' ? 'back' : 'click');
      onClick(e);
    });
  }
  return b;
}

export class UI {
  constructor(root) {
    this.root = root;
    this.S = uiScale();
    this.screens = {};
    this.current = null;
    this.handlers = {};
  }

  on(name, fn) { this.handlers[name] = fn; }
  emit(name, ...args) { if (this.handlers[name]) this.handlers[name](...args); }

  show(name) {
    for (const [k, s] of Object.entries(this.screens)) s.classList.toggle('on', k === name);
    this.current = name;
    if (name === 'menu') {
      // coins, level and best run as they are now (a game may just have added to them)
      this._refreshProfile();
      // once a visit, say so if this browser can't keep progress
      if (!store.persistent && !this._noticeShown && this.noticeEl) {
        this._noticeShown = true;
        this.noticeEl.classList.add('on');
      }
    }
  }

  /* ---------------------------------- lock ---------------------------------- */

  buildLock(onUnlock) {
    const S = this.S;
    const scr = el('div', 'screen screen-lock', this.root);
    this.screens.lock = scr;
    const box = el('div', 'lock-box', scr);
    const head = el('div', 'lock-head', box);
    head.appendChild(spriteCanvas(ICONS.lock, S));
    head.appendChild(textCanvas('VG3D', { scale: S + 1, color: '#ffd23f', shade: '#e09a1a' }));
    box.appendChild(textCanvas('ENTER CODE', { scale: S, color: '#dfe6ee' }));
    const slots = el('div', 'lock-slots', box);
    const slotEls = [];
    for (let i = 0; i < CODE_LEN; i++) slotEls.push(el('div', 'lock-slot', slots));
    const pad = el('div', 'lock-pad', box);
    const msg = new PixelLabel(' ', { scale: Math.max(2, S - 1), color: '#dfe6ee' });
    msg.canvas.classList.add('lock-msg');
    box.appendChild(msg.canvas);

    let code = '';
    let busy = false;
    const render = () => {
      slotEls.forEach((s, i) => {
        s.classList.toggle('filled', i < code.length);
        s.innerHTML = '';
        if (i < code.length) s.appendChild(textCanvas('*', { scale: S, color: '#ffffff', shadow: null }));
      });
    };
    const check = () => {
      busy = true;
      const ok = sha256Hex(LOCK_SALT + code) === LOCK_HASH;
      if (ok) {
        sound.ui('ok');
        scr.classList.add('granted');
        msg.set('ACCESS GRANTED', '#7dff6a');
        setTimeout(() => { busy = false; onUnlock(); }, 650);
      } else {
        sound.ui('bad');
        scr.classList.remove('shake');
        void scr.offsetWidth;
        scr.classList.add('shake', 'denied');
        msg.set('WRONG CODE', '#ff6050');
        setTimeout(() => { code = ''; render(); scr.classList.remove('denied'); busy = false; }, 600);
      }
    };
    const press = (k) => {
      if (busy) return;
      sound.unlock();
      if (k === 'C') { code = code.slice(0, -1); sound.ui('back'); msg.set(' '); }
      else if (k === 'OK') { if (code.length === CODE_LEN) check(); else { sound.ui('bad'); msg.set('ENTER ' + CODE_LEN + ' DIGITS', '#ffd23f'); } return; }
      else if (code.length < CODE_LEN) { code += k; sound.ui('key'); msg.set(' '); }
      render();
      if (code.length === CODE_LEN) check();
    };
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK']) {
      const variant = k === 'OK' ? 'green' : k === 'C' ? 'grey' : 'steel';
      const b = el('button', `pbtn pbtn-${variant} lock-key`, pad);
      b.appendChild(textCanvas(k === 'C' ? '<' : k, { scale: S + 1, color: '#ffffff' }));
      b.setAttribute('aria-label', k === 'C' ? 'Delete' : k === 'OK' ? 'Enter' : k);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); press(k); });
    }
    this._lockKeys = (e) => {
      if (this.current !== 'lock') return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('C');
      else if (e.key === 'Enter') press('OK');
    };
    window.addEventListener('keydown', this._lockKeys);
    render();
    this.show('lock');
  }

  /* ---------------------------------- menu ---------------------------------- */

  buildMenus() {
    const S = this.S;

    // MAIN MENU
    const menu = el('div', 'screen screen-menu', this.root);
    this.screens.menu = menu;
    const top = el('div', 'menu-top', menu);
    const icon = appIconCanvas(32 * (S + 1));
    icon.className = 'menu-icon picon';
    icon.style.width = icon.style.height = (S >= 3 ? 112 : 80) + 'px';
    top.appendChild(icon);
    const titles = el('div', 'menu-titles', top);
    titles.appendChild(logoCanvas('VG3D', S >= 3 ? 3 : 2));
    const ribbon = el('div', 'menu-ribbon', titles);
    ribbon.appendChild(textCanvas('VOXEL GUN 3D', { scale: S, color: '#ffd23f', shade: '#e09a1a' }));
    const btns = el('div', 'menu-buttons', menu);
    btns.appendChild(pixelButton('PLAY', { icon: 'play', variant: 'orange', scale: S, cls: 'pbtn-big menu-play', onClick: () => this.emit('play') }));
    btns.appendChild(pixelButton('ARMORY', { icon: 'star', variant: 'green', scale: S, cls: 'pbtn-big menu-armory', onClick: () => this.emit('armory') }));
    btns.appendChild(pixelButton('SETTINGS', { icon: 'gear', variant: 'steel', scale: S, cls: 'pbtn-big menu-settings', onClick: () => this.openSettings('menu') }));
    this.bestEl = el('div', 'menu-best', menu);
    // who is playing, top left, with a small LOG OUT button
    const prof = el('div', 'menu-profile', menu);
    prof.appendChild(spriteCanvas(ICONS.player, S));
    this.profileName = new PixelLabel(' ', { scale: S, color: '#ffffff' });
    prof.appendChild(this.profileName.canvas);
    this.profileLevel = new PixelLabel('LV 1', { scale: S, color: '#7fdcff' });
    prof.appendChild(this.profileLevel.canvas);
    const coinWrap = el('div', 'menu-coins', prof);
    coinWrap.appendChild(spriteCanvas(ICONS.coin, S));
    this.profileCoins = new PixelLabel('0', { scale: S, color: '#ffd23f' });
    coinWrap.appendChild(this.profileCoins.canvas);
    prof.appendChild(pixelButton('LOG OUT', { variant: 'grey', scale: Math.max(2, S - 1), cls: 'pbtn-small', onClick: () => this.emit('logout') }));
    const ver = textCanvas('V0.1', { scale: 2, color: '#8a94a3', shadow: null });
    ver.classList.add('menu-ver');
    menu.appendChild(ver);
    // shown once a visit when this browser blocks saving (see util.js)
    const notice = this.noticeEl = el('div', 'menu-notice', menu);
    const np = el('div', 'panel panel-narrow', notice);
    np.appendChild(textCanvas('SAVING IS OFF', { scale: S + 1, color: '#ffb020', shade: '#d07a10' }));
    const small = Math.max(2, S - 1);
    for (const line of ['THIS BROWSER BLOCKS SAVING FOR', 'A GAME OPENED AS A FILE. COINS,', 'LEVELS AND GUNS STILL WORK, BUT', 'RESET WHEN YOU CLOSE THE GAME.']) {
      np.appendChild(textCanvas(line, { scale: small, color: '#dfe6ee' }));
    }
    const ok = pixelButton('OK', { variant: 'green', scale: S, onClick: () => notice.classList.remove('on') });
    ok.classList.add('notice-ok');
    np.appendChild(ok);

    // SETTINGS
    const set = el('div', 'screen screen-settings', this.root);
    this.screens.settings = set;
    const panel = el('div', 'panel', set);
    const hdr = el('div', 'panel-head', panel);
    hdr.appendChild(spriteCanvas(ICONS.gear, S));
    hdr.appendChild(textCanvas('SETTINGS', { scale: S + 1, color: '#ffd23f', shade: '#e09a1a' }));
    const rows = el('div', 'panel-rows', panel);
    const row = (label, control) => {
      const r = el('div', 'set-row', rows);
      r.appendChild(textCanvas(label, { scale: S, color: '#dfe6ee' }));
      r.appendChild(control);
    };
    row('LOOK SPEED', this._slider(0.3, 2.5, 0.1, settings.sensitivity, (v) => 'X' + v.toFixed(1), (v) => updateSetting('sensitivity', v)));
    row('VOLUME', this._slider(0, 1, 0.05, settings.volume, (v) => Math.round(v * 100) + '%', (v) => { updateSetting('volume', v); sound.ui('key'); }));
    row('GRAPHICS', this._choice(['LOW', 'MEDIUM', 'HIGH'], ['low', 'medium', 'high'], settings.quality, (v) => updateSetting('quality', v)));
    row('FIELD OF VIEW', this._slider(60, 95, 1, settings.fov, (v) => String(Math.round(v)), (v) => updateSetting('fov', v)));
    row('INVERT LOOK', this._toggle(settings.invertY, (v) => updateSetting('invertY', v)));
    row('SHOW FPS', this._toggle(settings.showFps, (v) => updateSetting('showFps', v)));
    const back = pixelButton('BACK', { icon: 'back', variant: 'grey', scale: S, onClick: () => this.show(this._settingsReturn || 'menu') });
    back.classList.add('panel-back');
    panel.appendChild(back);

    // PAUSE
    const pause = el('div', 'screen screen-pause', this.root);
    this.screens.pause = pause;
    const pp = el('div', 'panel panel-narrow', pause);
    pp.appendChild(textCanvas('PAUSED', { scale: S + 2, color: '#ffd23f', shade: '#e09a1a' }));
    const pb = el('div', 'panel-buttons', pp);
    pb.appendChild(pixelButton('RESUME', { icon: 'play', variant: 'orange', scale: S, onClick: () => this.emit('resume') }));
    pb.appendChild(pixelButton('SETTINGS', { icon: 'gear', variant: 'steel', scale: S, onClick: () => this.openSettings('pause') }));
    pb.appendChild(pixelButton('QUIT', { icon: 'back', variant: 'grey', scale: S, onClick: () => this.emit('quit') }));

    // GAME OVER
    const go = el('div', 'screen screen-over', this.root);
    this.screens.over = go;
    const gp = el('div', 'panel panel-narrow', go);
    gp.appendChild(spriteCanvas(ICONS.skull, S + 2));
    gp.appendChild(textCanvas('YOU DIED', { scale: S + 2, color: '#ff5040', shade: '#b8281e' }));
    this.overStats = el('div', 'over-stats', gp);
    const gb = el('div', 'panel-buttons', gp);
    gb.appendChild(pixelButton('PLAY AGAIN', { icon: 'play', variant: 'orange', scale: S, onClick: () => this.emit('play') }));
    gb.appendChild(pixelButton('MENU', { icon: 'back', variant: 'grey', scale: S, onClick: () => this.emit('quit') }));

    // LOADING + ROTATE
    const load = el('div', 'screen screen-loading', this.root);
    this.screens.loading = load;
    load.appendChild(textCanvas('LOADING...', { scale: S + 1, color: '#ffd23f', shade: '#e09a1a' }));
    this.rotateEl = el('div', 'rotate-note', this.root);
    this.rotateEl.appendChild(textCanvas('TURN YOUR PHONE SIDEWAYS', { scale: S, color: '#ffd23f', shade: '#e09a1a' }));
  }

  openSettings(from) {
    this._settingsReturn = from;
    this.show('settings');
  }

  setBest(best) { this.best = best; this._refreshBest(); }

  _refreshBest() {
    if (!this.bestEl) return;
    this.bestEl.innerHTML = '';
    const b = this.best;
    if (b && b.wave > 0) {
      this.bestEl.appendChild(textCanvas(`BEST  WAVE ${b.wave}  -  SCORE ${b.score}`, { scale: Math.max(2, this.S - 1), color: '#dfe6ee' }));
    }
  }

  showGameOver(stats) {
    this.overStats.innerHTML = '';
    const S = this.S;
    const line = (a, b, col = '#ffffff') => {
      const r = el('div', 'over-row', this.overStats);
      r.appendChild(textCanvas(a, { scale: S, color: '#b8c0cc' }));
      r.appendChild(textCanvas(b, { scale: S, color: col }));
    };
    if (stats.player) line('PLAYER', stats.player.toUpperCase(), '#ffd23f');
    line('WAVE', String(stats.wave));
    line('KILLS', String(stats.kills));
    line('HEADSHOTS', String(stats.headshots));
    line('SCORE', String(stats.score), '#ffd23f');
    if (stats.coins != null) line('COINS', '+' + stats.coins, '#ffd23f');
    if (stats.level != null) line('LEVEL', stats.level + (stats.levelsGained ? '  (+' + stats.levelsGained + ')' : ''), '#7fdcff');
    if (stats.newBest) {
      const nb = textCanvas('NEW BEST!', { scale: S + 1, color: '#7dff6a', shade: '#3fbf3a' });
      nb.classList.add('over-best');
      this.overStats.appendChild(nb);
    }
    this.show('over');
  }

  /* ---------------------------- log in / sign up ---------------------------- */

  /**
   * The account screen. onLoggedIn(user) runs after a good log in or sign up.
   * Accounts are kept on this device (see accounts.js).
   */
  buildAccount(onLoggedIn) {
    const S = this.S;
    const scr = el('div', 'screen screen-account', this.root);
    this.screens.account = scr;
    const box = el('div', 'acc-box', scr);
    const head = el('div', 'acc-head', box);
    head.appendChild(spriteCanvas(ICONS.player, S));
    head.appendChild(textCanvas('VG3D', { scale: S + 1, color: '#ffd23f', shade: '#e09a1a' }));
    const tabs = el('div', 'acc-tabs', box);
    const tab = (label) => {
      const b = el('button', 'pbtn acc-tab', tabs);
      b.type = 'button';
      b.appendChild(textCanvas(label, { scale: S, color: '#ffffff' }));
      return b;
    };
    const tabLogin = tab('LOG IN');
    const tabSign = tab('SIGN UP');

    const form = el('form', 'acc-form', box);
    form.noValidate = true;
    const field = (labels, type, ac, max, cls) => {
      const row = el('label', 'acc-row', form);
      const tag = el('div', 'acc-label', row);
      const canv = [].concat(labels).map((l) => { const c = textCanvas(l, { scale: S, color: '#dfe6ee' }); tag.appendChild(c); return c; });
      const input = el('input', 'acc-input ' + cls, row);
      input.type = type;
      input.autocomplete = ac;
      input.maxLength = max;
      input.spellcheck = false;
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('autocorrect', 'off');
      return { row, input, labels: canv };
    };
    const fName = field(['PLAYER NAME', 'NAME OR GMAIL'], 'text', 'username', 12, 'acc-in-name');
    const fMail = field('GMAIL', 'email', 'email', 70, 'acc-in-mail');
    const fPass = field('PASSWORD', 'password', 'current-password', 32, 'acc-in-pass');
    const fConf = field('CONFIRM', 'password', 'new-password', 32, 'acc-in-conf');
    fMail.input.placeholder = 'you@gmail.com';
    const submit = el('button', 'pbtn pbtn-orange acc-submit', form);
    submit.type = 'submit';
    const msg = new PixelLabel(' ', { scale: Math.max(2, S - 1), color: '#dfe6ee' });
    msg.canvas.classList.add('acc-msg');
    box.appendChild(msg.canvas);
    const note = store.persistent
      ? textCanvas('ACCOUNTS ARE SAVED ON THIS DEVICE', { scale: 2, color: '#8a94a3', shadow: null })
      : textCanvas('THIS BROWSER BLOCKS SAVING', { scale: 2, color: '#ffb020', shadow: null });
    note.classList.add('acc-note');
    box.appendChild(note);

    let mode = 'login';
    let busy = false;
    const setMode = (m) => {
      mode = m;
      tabLogin.classList.toggle('pbtn-orange', m === 'login');
      tabLogin.classList.toggle('pbtn-steel', m !== 'login');
      tabSign.classList.toggle('pbtn-orange', m === 'signup');
      tabSign.classList.toggle('pbtn-steel', m !== 'signup');
      const sign = m === 'signup';
      fConf.row.style.display = sign ? '' : 'none';
      fMail.row.style.display = sign ? '' : 'none';
      // logging in takes a player name or a Gmail address in the first box
      fName.labels[0].style.display = sign ? '' : 'none';
      fName.labels[1].style.display = sign ? 'none' : '';
      fName.input.maxLength = sign ? 12 : 70;
      fName.input.classList.toggle('acc-name', sign);
      fPass.input.autocomplete = sign ? 'new-password' : 'current-password';
      submit.innerHTML = '';
      submit.appendChild(textCanvas(sign ? 'CREATE ACCOUNT' : 'LOG IN', { scale: S, color: '#ffffff' }));
      msg.set(sign ? 'PICK A NAME, ADD YOUR GMAIL' : 'LOG IN WITH YOUR NAME OR GMAIL', '#dfe6ee');
    };
    const pick = (m) => (e) => { e.preventDefault(); sound.unlock(); sound.ui('click'); setMode(m); };
    tabLogin.addEventListener('click', pick('login'));
    tabSign.addEventListener('click', pick('signup'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (busy) return;
      sound.unlock();
      const res = mode === 'signup'
        ? accounts.signUp(fName.input.value, fMail.input.value, fPass.input.value, fConf.input.value)
        : accounts.logIn(fName.input.value, fPass.input.value);
      if (!res.ok) {
        sound.ui('bad');
        msg.set(res.error, '#ff6050');
        box.classList.remove('shake');
        void box.offsetWidth;
        box.classList.add('shake');
        return;
      }
      busy = true;
      sound.ui('ok');
      msg.set('WELCOME, ' + res.user.name.toUpperCase() + '!', '#7dff6a');
      fPass.input.value = '';
      fConf.input.value = '';
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      setTimeout(() => { busy = false; onLoggedIn(res.user); }, 550);
    });

    this.showAccount = (m) => {
      setMode(m || (accounts.count() ? 'login' : 'signup'));
      fName.input.value = '';
      fMail.input.value = '';
      fPass.input.value = '';
      fConf.input.value = '';
      this.show('account');
    };
  }

  /** Shows who is logged in on the menu, with their level, coins and best run. */
  setUser(user) {
    this.user = user;
    if (this.profileName) this.profileName.set(user ? user.name.toUpperCase() : ' ');
    this._refreshProfile();
  }

  /** Reads the level, coins and best run again (after a game, the Armory...). */
  _refreshProfile() {
    if (this.profileCoins) this.profileCoins.set(String(accounts.coins()));
    if (this.profileLevel) this.profileLevel.set('LV ' + accounts.level().level);
    this.setBest(accounts.best());
  }

  /* -------------------------------- controls -------------------------------- */

  _slider(min, max, step, value, format, onChange) {
    const S = this.S;
    const wrap = el('div', 'pslider');
    const track = el('div', 'pslider-track', wrap);
    const fill = el('div', 'pslider-fill', track);
    const knob = el('div', 'pslider-knob', track);
    const label = new PixelLabel(format(value), { scale: S, color: '#ffd23f' });
    label.canvas.classList.add('pslider-val');
    wrap.appendChild(label.canvas);
    let cur = value;
    const set = (v, fire) => {
      v = clamp(Math.round(v / step) * step, min, max);
      const k = (v - min) / (max - min);
      fill.style.width = (k * 100) + '%';
      knob.style.left = (k * 100) + '%';
      label.set(format(v));
      if (fire && v !== cur) { cur = v; onChange(v); }
    };
    const fromEvent = (e) => {
      const r = track.getBoundingClientRect();
      set(min + clamp((e.clientX - r.left) / r.width, 0, 1) * (max - min), true);
    };
    let dragging = -1;
    track.addEventListener('pointerdown', (e) => { e.preventDefault(); dragging = e.pointerId; track.setPointerCapture(e.pointerId); fromEvent(e); });
    track.addEventListener('pointermove', (e) => { if (e.pointerId === dragging) fromEvent(e); });
    const end = (e) => { if (e.pointerId === dragging) dragging = -1; };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    set(value, false);
    return wrap;
  }

  _toggle(value, onChange) {
    const S = this.S;
    let v = value;
    const b = el('button', 'pbtn pbtn-toggle');
    const draw = () => {
      b.innerHTML = '';
      b.classList.toggle('pbtn-green', v);
      b.classList.toggle('pbtn-grey', !v);
      b.appendChild(textCanvas(v ? 'ON' : 'OFF', { scale: S, color: '#ffffff' }));
    };
    b.addEventListener('click', () => { v = !v; sound.ui('click'); draw(); onChange(v); });
    draw();
    return b;
  }

  _choice(labels, values, value, onChange) {
    const S = this.S;
    let i = Math.max(0, values.indexOf(value));
    const wrap = el('div', 'pchoice');
    const lab = new PixelLabel(labels[i], { scale: S, color: '#ffd23f' });
    const mk = (txt, d) => {
      const b = el('button', 'pbtn pbtn-steel pchoice-arrow');
      b.appendChild(textCanvas(txt, { scale: S, color: '#ffffff' }));
      b.addEventListener('click', () => {
        i = (i + d + labels.length) % labels.length;
        lab.set(labels[i]);
        sound.ui('click');
        onChange(values[i]);
      });
      return b;
    };
    wrap.appendChild(mk('<', -1));
    const mid = el('div', 'pchoice-label', wrap);
    mid.appendChild(lab.canvas);
    wrap.appendChild(mk('>', 1));
    return wrap;
  }

  updateRotate(isTouch) {
    const portrait = innerHeight > innerWidth * 1.05;
    this.rotateEl.style.display = isTouch && portrait && this.current !== 'lock' ? 'flex' : 'none';
  }
}
