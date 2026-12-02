/* =============================================================================
   Everything on the screen that is not the city: the buttons under the
   thumbs, the sandbox menu, the talk bar, pause and settings.
   ========================================================================== */
import { ST } from '../human/human.js';
import { WEAPONS } from '../combat/weapons.js';
import { ABILITIES, ABILITY } from '../combat/powers.js';
import { CLIPS } from '../human/anim.js';
import { MODELS } from '../mind/voices.js';
import { LINE_COUNT } from '../mind/lines.js';
import { KERB, groundHeight } from '../world/city.js';
import { MAX_BOTS } from '../mind/bots.js';
import { BOT_MODEL_NAME } from '../mind/botminds.js';
import { $, $$, el, put, keyed, store, clamp, rand, IS_TOUCH } from '../core/util.js';

export class UI {
  constructor(game, deps) {
    this.g = game;
    Object.assign(this, deps);            // input, weapons, speech, voices, doctor, sound, settings, save, apply
    this.toastT = 0; this.moveT = 0; this.hitT = 0; this.deadT = 0; this.slow = 0;
    this.playing = false;
    this._wire();
    this.weaponsChanged();
    this._syncSettings();
    this._aiStatus();
    this.voices.onChange = () => this._aiStatus();
  }

  /* -------------------------------- wiring -------------------------------- */

  _wire() {
    const g = this.g, inp = this.input, w = this.weapons;
    inp.bind($('#btn-jump'), 'jump');
    inp.bind($('#btn-crouch'), 'crouch');
    inp.bind($('#btn-reload'), 'reload');
    inp.bind($('#btn-aim'), 'aim');
    inp.bind($('#btn-use'), 'use');
    inp.bind($('#btn-drop'), 'drop');
    inp.bind($('#btn-holster'), 'holster');
    inp.bind($('#btn-grab'), 'grab');
    // in a car: two pedals, a handbrake, a wheel to turn either way, a horn, a door
    inp.bind($('#btn-gas'), 'gas');
    inp.bind($('#btn-brake'), 'brake');
    inp.bind($('#btn-hand'), 'hand');
    inp.bind($('#btn-left'), 'steerL');
    inp.bind($('#btn-right'), 'steerR');
    inp.bind($('#btn-horn'), 'horn');
    inp.bind($('#btn-exit'), 'use');
    inp.bind($('#btn-vfire'), 'attack');
    inp.bind($('#btn-valt'), 'alt');
    // in a car: your own gun out of the window, or away again
    $('#btn-cgun').addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); w.carGun(); });
    inp.bind($('#btn-up'), 'jump');
    inp.bind($('#btn-down'), 'crouch');
    inp.bind($('#btn-attack'), 'attack', {
      onDown: () => { if (w.def.melee && !g.player.cuffed) { this._hints(true); } if (g.doctor) this._pickCentre(); },
      onUp: () => this._hints(false),
      // a thumb sliding off the button picks the next move by direction
      onSwipe: (dir) => { if (w.def.melee && !g.player.cuffed) { w.choice = dir; this._hints(true); } },
    });
    const tap = (id, fn) => { const b = $(id); b.addEventListener('pointerdown', (e) => e.stopPropagation()); b.addEventListener('click', (e) => { e.preventDefault(); this.sound.unlock(); fn(e); b.blur(); }); };
    tap('#btn-menu', () => this.toggleSandbox());
    tap('#botwarn-yes', () => this._spawnBot());
    tap('#botwarn-no', () => this.botWarn(false));
    tap('#btn-abilities', () => this.toggleAbilities());
    inp.bind($('#btn-power'), 'power');
    tap('#btn-doctor', () => this.toggleDoctor());
    tap('#btn-talk', () => this.openTalk());
    tap('#btn-view', () => { g.firstPerson = !g.firstPerson; $('#btn-view').classList.toggle('on', g.firstPerson); this.toast(g.firstPerson ? 'First person' : 'Third person'); });
    tap('#btn-pause', () => this.pause('main'));
    tap('#btn-slow', () => g.setSlowmo());
    tap('#btn-resume', () => this.resume());
    tap('#btn-restart', () => { g.respawn(true); this.resume(); });
    tap('#btn-quit', () => { this.pauseOff(); this.showMenu(); });
    tap('#btn-leave', () => { this.g.mp?.leave(); this.resume(); });
    tap('#btn-fullscreen', () => this._fullscreen());
    tap('#btn-respawn', () => { $('#dead').hidden = true; this.deadT = 0; g.respawn(false); inp.enabled = true; });
    tap('#btn-play', () => this.play());
    tap('#btn-settings', () => this.pause('settings', true));
    tap('#btn-help', () => this.pause('help', true));
    tap('#doc-ask', () => this.askPatient());
    tap('#doc-me', () => this.doctor.select(g.player));
    tap('#ai-test', () => this._aiTest());
    tap('#talk-cancel', () => this.closeTalk());
    for (const b of $$('[data-close]')) tap('[data-close="' + b.dataset.close + '"]', () => (b.dataset.close === 'doctor' ? this.toggleDoctor(false) : b.dataset.close === 'abilities' ? this.toggleAbilities(false) : this.toggleSandbox(false)));
    for (const b of $$('[data-spawn]')) b.addEventListener('click', () => this.spawn(b.dataset.spawn));
    for (const b of $$('[data-clean]')) b.addEventListener('click', () => { g.cleanUp(b.dataset.clean); this.toast('Cleaned up: ' + b.textContent.toLowerCase()); this._count(); });
    for (const b of $$('[data-wanted]')) b.addEventListener('click', () => { g.police?.clear('sandbox'); this.toast('Wanted level cleared'); });
    for (const b of $$('[data-heal]')) b.addEventListener('click', () => { this.healPlayer(); });
    for (const b of $$('#pause-tabs button')) b.addEventListener('click', () => this._ptab(b.dataset.ptab));
    $('#talk-bar').addEventListener('submit', (e) => { e.preventDefault(); const t = $('#talk-input'); if (this.speech.playerSay(t.value)) { t.value = ''; this.closeTalk(); } });
    $('#talk-input').addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closeTalk(); e.stopPropagation(); });

    inp.onTap = (x, y) => {
      if (!g.doctor) return;
      const h = g.pick(x, y);
      if (h) { this.doctor.select(h); this.sound.play('pickup', 0.3); }
    };
    inp.onSlot = (i) => w.select(i - 1);
    // each ability has a key of its own as well as POWER
    inp.onAbilityKey = (letter) => {
      if (!this.playing || g.paused) return;
      if (!g.auth || !g.auth.admin) { this.toast('Abilities are only for the admin account.'); return; }
      const a = ABILITIES.find((x) => x.key === letter);
      if (!a) return;
      if (!g.powers.has(a.id)) { this.toast(a.name + ' comes from the Cat-Cat Fruit. Eat it first (ABILITIES, or M).'); return; }
      g.powers.use(a.id, 'key');
    };
    inp.onCycle = (d) => w.cycle(d);
    inp.onKey = (k) => {
      if (!this.playing) return;
      if (k === 'pause') { if (!$('#botwarn').hidden) this.botWarn(false); else if (g.paused) this.resume(); else if (!$('#sandbox').hidden) this.toggleSandbox(false); else if (!$('#abilities').hidden) this.toggleAbilities(false); else if (!$('#players').hidden) this.mpui?.toggleList(false); else if (!$('#admin').hidden) this.adminui?.toggle(false); else if (g.doctor) this.toggleDoctor(false); else this.pause('main'); }
      else if (g.paused) return;
      else if (k === 'menu') this.toggleSandbox();
      else if (k === 'abilities') this.toggleAbilities();
      else if (k === 'doctor') this.toggleDoctor();
      else if (k === 'players') this.mpui?.toggleList();
      else if (k === 'admin') this.adminui?.toggle();
      else if (k === 'view') $('#btn-view').click();
      else if (k === 'slowmo') g.setSlowmo();
      else if (k === 'talk') this.openTalk();
    };
    // a mouse is captured for looking around; not while the doctor needs it for pointing
    $('#viewport').addEventListener('click', () => { this.sound.unlock(); if (!IS_TOUCH && this.playing && !g.paused && !g.doctor) inp.requestLock(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.playing && !g.paused) this.pause('main'); });

    // settings
    const s = this.settings;
    const bindSet = (id, key, kind, after) => {
      const e = $(id);
      e.addEventListener(kind === 'check' ? 'change' : 'input', () => {
        s[key] = kind === 'check' ? e.checked : kind === 'num' ? Number(e.value) : e.value;
        this.save(); this.apply(); after?.();
      });
    };
    bindSet('#set-quality', 'quality', 'text', () => this.toast('Graphics change when the game next starts'));
    bindSet('#set-shadows', 'shadows', 'check', () => this.toast('Shadows change when the game next starts'));
    bindSet('#set-gore', 'gore', 'check'); bindSet('#set-sens', 'sens', 'num'); bindSet('#set-fov', 'fov', 'num');
    bindSet('#set-invert', 'invert', 'check'); bindSet('#set-volume', 'volumePct', 'num');
    bindSet('#set-people', 'people', 'num'); bindSet('#set-cars', 'cars', 'num');
    bindSet('#set-tod', 'tod', 'text');
    bindSet('#set-cheat-hp', 'cheatHp', 'check', () => this.toast(s.cheatHp ? 'Infinite HP on' : 'Infinite HP off'));
    bindSet('#set-cheat-cops', 'cheatCops', 'check', () => { if (s.cheatCops) g.police?.clear('ignored'); this.toast(s.cheatCops ? 'The police will ignore you' : 'The police are back to normal'); });
    bindSet('#set-key', 'aiKey', 'text', () => { this.voices.reset(); this.g.bots?.minds.reset(); this._aiStatus(); this._botList(); });
    bindSet('#set-botai', 'botAi', 'check', () => { this.g.bots?.minds.reset(); this._botList(); });
    bindSet('#set-model', 'aiModel', 'text', () => this._aiStatus());
    bindSet('#set-live', 'aiLive', 'check', () => this._aiStatus());
    bindSet('#set-pace', 'aiPace', 'text'); bindSet('#set-tts', 'tts', 'check');
    const sel = $('#set-model');
    for (const m of MODELS) { const o = el('option', null, m.name); o.value = m.id; sel.appendChild(o); }
    const inClaude = typeof window !== 'undefined' && window.claude && typeof window.claude.use === 'function';
    $('#ai-note').textContent = `Everyone has ${LINE_COUNT} lines of their own to draw on. ` + (inClaude
      ? 'This page is open inside Claude, so TALK and the doctor\'s Ask are answered by Claude, and only when you use them. A key of your own does not work in here, because the page may not contact other servers; it works in the downloaded game, where people then speak unprompted.'
      : 'With a key, each request is billed to it; the key is kept in this browser and sent only to the Claude API, and people speak unprompted. Without one, people keep to their own lines.');
  }

  _syncSettings() {
    const s = this.settings;
    $('#set-quality').value = s.quality; $('#set-shadows').checked = !!s.shadows; $('#set-gore').checked = s.gore !== false;
    $('#set-sens').value = s.sens; $('#set-fov').value = s.fov; $('#set-invert').checked = !!s.invert; $('#set-volume').value = s.volumePct;
    $('#set-people').value = s.people; $('#set-cars').value = s.cars; $('#set-cheat-hp').checked = !!s.cheatHp;
    $('#set-tod').value = s.tod || 'day';
    $('#set-key').value = s.aiKey || ''; $('#set-model').value = this.voices.model; $('#set-live').checked = s.aiLive !== false;
    $('#set-pace').value = String(s.aiPace || 4); $('#set-tts').checked = !!s.tts; $('#set-botai').checked = s.botAi !== false;
  }

  _aiStatus() {
    const st = this.voices.status(), e = $('#ai-status');
    e.textContent = st.text; e.className = 'status ' + st.tone;
  }

  async _aiTest() {
    const v = this.voices, e = $('#ai-status');
    if (!v.askable) { e.textContent = 'Nothing to test: there is no key, and this page is not open inside Claude.'; e.className = 'status'; return; }
    e.textContent = 'Asking...'; e.className = 'status';
    const lines = await v.speak('It is a grey afternoon. People to speak for:\n\n#1: Rosa, 41, a woman in a yellow coat. Works as: florist. Today: on a lunch break. Habit: makes dark jokes under stress. Nature: cheerful, talkative.\nCondition: healthy, conscious. Pain 0/100, blood 100%, pulse 74. Standing about.\nFeels: fine.\nEmotions: fear 0, anger 0, sadness 0, joy 55, surprise 20, boredom 10.\nSees: the stranger (close, ahead).\nNow: the stranger has just said to them: "Testing, testing. Can you hear me?". They answer.', { asked: true });
    if (lines && lines.length && lines[0].say) { e.textContent = 'It works. Rosa says: "' + lines[0].say + '"'; e.className = 'status live'; }
    else this._aiStatus();
    if (!lines && !v.error) { e.textContent = 'No answer came back. People will use their own lines.'; e.className = 'status err'; }
  }

  /* ------------------------------ screens --------------------------------- */

  showMenu() {
    if (this.g.mp?.on) this.g.mp.leave(true);
    this.playing = false;
    $('#menu').hidden = false; $('#hud').hidden = true; $('#dead').hidden = true;
    this.toggleSandbox(false); this.toggleDoctor(false);
    this.g.paused = true; this.input.enabled = false; this.input.exitLock();
    this.sound.suspend(true);
  }
  play() {
    const g = this.g;
    // signed in or out since the last time: you are who you are now
    if (!g.mp?.on && (g.player.look.seed || 0) !== (g.lookSeed || 0)) g.respawn(true);
    $('#menu').hidden = true; $('#hud').hidden = false;
    this.playing = true;
    this.g.paused = false; this.input.enabled = true; this.input.reset(); this.input.enabled = true;
    this.sound.unlock(); this.sound.suspend(false);
    if (!this.greeted) { this.greeted = true; this.toast(IS_TOUCH ? 'Left thumb moves. Drag to look. SPAWN opens the sandbox.' : 'WASD to move, click to look around, Tab for the sandbox.', 5); }
  }
  pause(tab = 'main', fromMenu = false) {
    this.fromMenu = fromMenu;
    this.g.paused = true; this.input.enabled = false; this.input.reset(); this.input.exitLock();
    $('#pause').hidden = false;
    $('#pause-title').textContent = fromMenu ? (tab === 'help' ? 'HOW TO PLAY' : 'SETTINGS') : 'PAUSED';
    $$('#pause-tabs button')[0].hidden = fromMenu;
    $('#btn-leave').hidden = fromMenu || !this.g.mp?.on;
    this._ptab(tab);
    this.closeTalk();
    this.sound.suspend(true);
  }
  _ptab(tab) {
    for (const b of $$('#pause-tabs button')) b.classList.toggle('on', b.dataset.ptab === tab);
    for (const s of $$('#pause [data-ppane]')) s.hidden = s.dataset.ppane !== tab;
  }
  pauseOff() { $('#pause').hidden = true; }
  resume() {
    this.pauseOff();
    if (this.fromMenu) { this.fromMenu = false; return; }
    this.g.paused = false; this.input.enabled = true;
    this.sound.suspend(false);
  }

  toggleSandbox(on) {
    const p = $('#sandbox');
    const show = on === undefined ? p.hidden : on;
    // on somebody else's server the sandbox is the host's
    if (show && this.g.mp?.on && !this.g.mp.isHost) { this.toast(`Only the host (${this.g.mp.hostName}) spawns things on this server.`); return; }
    if (show) { this.toggleDoctor(false); this.toggleAbilities(false); this.mpui?.toggleList(false); this.adminui?.toggle(false); }
    p.hidden = !show;
    $('#btn-menu').classList.toggle('on', show);
    if (show) { this.input.exitLock(); this._count(); }
    this._layout();
  }
  /** The special abilities: the one technique, the fruit, and what the fruit gives. */
  toggleAbilities(on) {
    const p = $('#abilities');
    if (!p) return;
    const show = on === undefined ? p.hidden : on;
    if (show && !(this.g.auth && this.g.auth.admin)) { this.toast('Abilities are only for the admin account.'); return; }
    if (show) { this.mpui?.toggleList(false); this.adminui?.toggle(false); }
    if (show) { this.toggleDoctor(false); $('#sandbox').hidden = true; $('#btn-menu').classList.toggle('on', false); this.input.exitLock(); this._abilities(); }
    p.hidden = !show;
    $('#btn-abilities').classList.toggle('on', show);
    this._layout();
  }
  _abilities() {
    const g = this.g, P = g.powers, box = $('#abilities-body');
    if (!box || !P) return;
    box.textContent = '';
    box.appendChild(el('p', 'note', 'Choose one, and POWER uses it (B on a keyboard). Each also has a key of its own.'));
    const card = (a) => {
      const b = el('button', 'item ability' + (P.selected === a.id ? ' on' : ''));
      b.dataset.ability = a.id;
      b.appendChild(el('i', 'ic ab-' + a.id));
      b.appendChild(el('b', '', a.name + (P.form === a.id ? ' (on)' : '')));
      b.appendChild(el('small', '', a.desc + '  [' + a.key + ']'));
      b.addEventListener('click', () => { this.sound.unlock(); P.choose(a.id); this.toast('POWER: ' + a.name); this.toggleAbilities(false); });
      return b;
    };
    box.appendChild(el('h3', '', 'Technique'));
    const t = el('div', 'grid one'); t.appendChild(card(ABILITY.tempest)); box.appendChild(t);
    box.appendChild(el('h3', '', 'Hulk'));
    const hk = el('div', 'grid one');
    for (const a of ABILITIES) if (a.group === 'hulk') hk.appendChild(card(a));
    box.appendChild(hk);
    box.appendChild(el('h3', '', 'Cat-Cat Fruit, Model: Leopard'));
    if (!P.fruit) {
      const f = el('button', 'item fruit');
      f.appendChild(el('i', 'ic ab-fruit'));
      f.appendChild(el('b', '', P.eating ? 'Eating it...' : 'Eat the fruit'));
      f.appendChild(el('small', '', 'A strange swirled fruit. Eat it and the leopard\u2019s powers are yours: Finger Pistol, Leo\u2019s Flame, Swirling Kick, Full Leopard, Leopard Leap, Hybrid Transform. It tastes terrible.'));
      f.addEventListener('click', () => { this.sound.unlock(); if (g.powers.eat()) this.toggleAbilities(false); });
      box.appendChild(f);
    } else {
      const grid = el('div', 'grid one');
      for (const a of ABILITIES) if (a.fruit) grid.appendChild(card(a));
      box.appendChild(grid);
      const row = el('div', 'row');
      const lose = el('button', 'chip', 'Lose the fruit\u2019s power');
      lose.addEventListener('click', () => { P.forget(); this.toast('The power has left you.'); });
      row.appendChild(lose); box.appendChild(row);
    }
    // bots: other players in the city, played by Claude
    const B = g.bots;
    if (!B) return;
    box.appendChild(el('h3', '', 'Bots'));
    const sb = el('button', 'item ability spawnbot');
    sb.id = 'btn-spawnbot';
    sb.appendChild(el('i', 'ic ab-bot'));
    sb.appendChild(el('b', '', 'Spawn Bot'));
    sb.appendChild(el('small', '', `Another player in the city, played by ${BOT_MODEL_NAME} at medium effort: it moves, sees, hears, chats, uses items and vehicles, and plays with you and the other bots. Up to ${MAX_BOTS}.`));
    sb.addEventListener('click', () => {
      this.sound.unlock();
      if (B.locked) { this.toast('On a server, only the host brings bots in.'); return; }
      if (B.count >= MAX_BOTS) { this.toast(`${MAX_BOTS} bots at most: remove one first.`); return; }
      this.botWarn(true);
    });
    const grid = el('div', 'grid one'); grid.appendChild(sb); box.appendChild(grid);
    const st = el('p', 'status'); st.id = 'bot-status'; box.appendChild(st);
    const list = el('div', 'botlist'); list.id = 'bot-list'; box.appendChild(list);
    this._botList();
  }

  /** The bots in the abilities menu: each one's name, playstyle, score and what it is doing, and REMOVE. */
  _botList() {
    const B = this.g.bots, list = $('#bot-list'), st = $('#bot-status'), sb = $('#btn-spawnbot');
    if (!B || !list) return;
    const s = B.minds.status();
    put(st, s.text); st.className = 'status' + (s.tone ? ' ' + s.tone : '');
    if (sb) sb.classList.toggle('off', B.locked || B.count >= MAX_BOTS);
    const rows = B.list.length ? B.list : [null];
    keyed(list, rows, (b) => (b ? b.id : 'none'), (b) => {
      if (!b) return el('p', 'note', B.locked ? 'On a server, only the host brings bots in.' : 'No bots yet.');
      const row = el('div', 'botrow');
      const info = el('div', 'bi'); info.appendChild(el('b')); info.appendChild(el('small'));
      const rm = el('button', 'chip', 'REMOVE');
      rm.addEventListener('click', () => { this.sound.unlock(); if (B.remove(b)) this.toast(`${b.name} removed`); this._botList(); });
      row.appendChild(info); row.appendChild(rm);
      return row;
    }, (row, b) => {
      if (!b) return;
      const h = b.h, m = h && h.mind;
      const doing = !h || h.removed ? 'respawning' : !h.h.alive ? 'dead (back in a moment)' : !h.h.conscious ? 'out cold' : (m && m.doing) || 'playing';
      put(row.firstChild.firstChild, b.name);
      put(row.firstChild.lastChild, `${b.persona.id} · ${b.kills} kills · ${b.deaths} deaths · ${doing}`);
    });
  }

  /** The warning before a bot is spawned: SPAWN brings one in, CANCEL (or Escape) does not. */
  botWarn(on) {
    const w = $('#botwarn');
    if (!w) return;
    w.hidden = !on;
    if (on) { this.input.exitLock(); $('#botwarn-yes').focus(); }
  }
  _spawnBot() {
    const B = this.g.bots;
    this.botWarn(false);
    if (!B) return;
    const b = B.spawn();
    if (b.error) { this.toast(b.error); return; }
    this.toast(`${b.name} joined: a ${b.persona.id} bot`);
    this._botList();
  }
  /** Something about the abilities changed: what is chosen, what is had, a form put on or off. */
  abilitiesChanged() {
    const P = this.g.powers;
    if (!P) return;
    if (!$('#abilities').hidden) this._abilities();
    this._power();
  }
  _power() {
    const P = this.g.powers, b = $('#btn-power');
    if (!P || !b) return;
    const a = ABILITY[P.selected];
    b.hidden = !a || !P.has(a.id) || !!this.g.player.car || !(this.g.auth && this.g.auth.admin);
    if (b.hidden) return;
    $('#power-label').textContent = a.form && P.form === a.id ? 'TURN BACK' : a.id === 'rock' && P.carry ? 'THROW' : a.short;
    b.style.setProperty('--cd', P.coolFrac(a.id).toFixed(3));
  }
  toggleDoctor(on) {
    const show = on === undefined ? !this.g.doctor : on;
    if (show) { $('#sandbox').hidden = true; $('#btn-menu').classList.toggle('on', false); $('#abilities').hidden = true; $('#btn-abilities').classList.toggle('on', false); $('#players').hidden = true; $('#mp-chip').classList.remove('on'); $('#admin').hidden = true; $('#btn-admin').classList.remove('on'); this.input.exitLock(); }
    this.doctor.open(show);
    $('#btn-doctor').classList.toggle('on', show);
    $('#doctor-hint').hidden = !show || !!this.g.selected;
    this._layout();
  }
  /** Panels cover the thumb buttons on their side of the screen. */
  _layout() {
    const doc = !!this.g.doctor || !$('#players').hidden, box = !$('#sandbox').hidden || !$('#abilities').hidden || !$('#admin').hidden;
    const portrait = window.innerHeight > window.innerWidth;
    $('#buttons').style.visibility = doc || (box && portrait) ? 'hidden' : '';
    $('#stick-zone').style.visibility = (box && !portrait) || ((doc || box) && portrait) ? 'hidden' : '';
    $('#crosshair').style.visibility = this.g.doctor ? 'hidden' : '';
    $('#weapon-bar').style.visibility = doc || box ? 'hidden' : '';
  }

  openTalk() {
    if (!this.playing || this.g.paused) return;
    this.input.exitLock();
    $('#talk-bar').hidden = false;
    const t = $('#talk-input');
    setTimeout(() => t.focus(), 30);
  }
  closeTalk() { $('#talk-bar').hidden = true; $('#talk-input').blur(); }

  _pickCentre() {
    const r = this.g.renderer.domElement.getBoundingClientRect();
    const h = this.g.pick(r.left + r.width / 2, r.top + r.height / 2);
    if (h) this.doctor.select(h);
  }
  askPatient() {
    const h = this.g.selected;
    if (!h || h.isPlayer) { this.toast('Select somebody else first.'); return; }
    if (!this.speech.askAfter(h)) this.toast(h.h.alive ? 'They are unconscious.' : 'They are past answering.');
  }

  _fullscreen() {
    const d = document, e = d.documentElement;
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else { const p = (e.requestFullscreen || e.webkitRequestFullscreen).call(e); if (p && p.catch) p.catch(() => this.toast('Full screen is not available here.')); }
    } catch { this.toast('Full screen is not available here.'); }
  }

  /* -------------------------------- sandbox ------------------------------- */

  spawn(what) {
    const g = this.g, p = g.player;
    this.sound.unlock();
    if (g.mp?.on && !g.mp.isHost) { this.toast(`Only the host (${g.mp.hostName}) spawns things on this server.`); return; }
    if (what === 'human' || what === 'crowd') {
      const n = what === 'crowd' ? 5 : 1;
      for (let i = 0; i < n; i++) {
        const [x, z] = g.spotAhead(3 + (n > 1 ? rand(0, 2.5) : 0), n > 1 ? 1.4 : 0.2);
        const h = g.spawnHuman(x, z, Math.atan2(p.x - x, p.z - z));
        g.minds.witness({ kind: 'spawn', what: h.look.desc, x, y: h.y + 1.4, z });
        if (h.mind) { h.mind.note('felt', 'arrive', 'found myself standing in the street with no idea how I got here', 0.6); h.mind.stir('surprise', 50); h.mind.ask('sawSpawn', 40, null, rand(0.6, 2)); }
      }
      this.toast(n > 1 ? 'Five people' : 'A person');
    } else if (what === 'swat') {
      const [x, z] = g.spotAhead(4.2, 0.2);
      const team = g.spawnSwatTeam(x, z, Math.atan2(p.x - x, p.z - z));
      for (const h of team) g.minds.witness({ kind: 'spawn', what: h.look.desc, x: h.x, y: h.y + 1.4, z: h.z });
      this.toast('A S.W.A.T. team');
    } else if (what === 'officer') {
      const [x, z] = g.spotAhead(3.2, 0.3);
      const h = g.spawnOfficer(x, z, Math.atan2(p.x - x, p.z - z));
      g.minds.witness({ kind: 'spawn', what: h.look.desc, x, y: h.y + 1.4, z });
      this.toast('A police officer');
    } else if (what === 'car' || what === 'policecar' || what === 'van') {
      // across the way you are looking, a few metres off, with nobody in it
      const [x, z] = g.spotAhead(5.2, 0.05);
      const kind = what === 'policecar' ? 'police' : what;
      g.traffic.spawnParked(kind, x, z, g.camYaw + Math.PI / 2);
      g.minds.witness({ kind: 'spawn', what: what === 'van' ? 'a van' : what === 'car' ? 'a car' : 'a police car', x, y: 1, z });
      this.toast((what === 'van' ? 'Van' : what === 'car' ? 'Car' : 'Police car') + ' - walk up to the driver\'s door and DRIVE');
    } else if (what === 'armytruck' || what === 'gunjeep' || what === 'tank') {
      // the army's: across the way you are looking, further off (they are bigger), nobody in them
      const [x, z] = g.spotAhead(what === 'tank' ? 8 : 7, 0.05);
      g.traffic.spawnParked(what, x, z, g.camYaw + Math.PI / 2);
      const name = what === 'tank' ? 'Tank' : what === 'gunjeep' ? 'Gun jeep' : 'Army truck';
      g.minds.witness({ kind: 'spawn', what: what === 'tank' ? 'a tank' : what === 'gunjeep' ? 'an army jeep' : 'an army truck', x, y: 1, z });
      this.toast(name + ' - walk up to the driver\'s door and DRIVE' + (what === 'armytruck' ? '' : '; its gun goes where you look'));
    } else if (what === 'policeheli' || what === 'attackheli') {
      const [x, z] = g.spotAhead(10, 0.05);
      g.air.park(what === 'policeheli' ? 'gunner' : 'attack', x, z, g.camYaw + Math.PI / 2);
      g.minds.witness({ kind: 'spawn', what: 'a helicopter', x, y: 1, z });
      this.toast((what === 'policeheli' ? 'Police helicopter' : 'Attack helicopter') + ' - walk up to the cockpit and FLY');
    } else if (what === 'crate') {
      const [x, z] = g.spotAhead(2.6, 0.15);
      g.spawnCrate(x, groundHeight(x, z) + 1.3, z);
      g.minds.witness({ kind: 'spawn', what: 'a crate', x, y: 1, z });
      this.toast('Crate');
    } else if (what === 'woodwall' || what === 'steelwall') {
      // stood on the ground a few paces off, its face to you
      const [x, z] = g.spotAhead(3.2, 0.05);
      g.voxels.wall(what === 'woodwall' ? 'wood' : 'sheet', x, z, g.camYaw);
      g.minds.witness({ kind: 'spawnWall', x, y: 1, z });
      this.toast(what === 'woodwall' ? 'Wooden wall' : 'Steel wall');
    } else if (what === 'beam' || what === 'bigbeam') {
      // lying on the ground across the way you are looking
      const [x, z] = g.spotAhead(what === 'bigbeam' ? 3.4 : 2.6, 0.05);
      g.voxels.beam(what === 'bigbeam', x, z, g.camYaw);
      g.minds.witness({ kind: 'spawn', what: 'a steel beam', x, y: 0.5, z });
      this.toast(what === 'bigbeam' ? 'Large steel beam' : 'Short steel beam');
    } else if (what === 'bulb' || what === 'flood' || what === 'generator') {
      const [x, z] = g.spotAhead(what === 'bulb' ? 1.6 : 2.6, 0.05);
      g.things.spawn(what, x, z, g.camYaw);
      g.minds.witness({ kind: 'spawn', what: what === 'generator' ? 'a generator' : 'a light', x, y: 0.5, z });
      this.toast(what === 'generator' ? 'Generator - walk up to it and START it, then WIRE it to things' : (what === 'bulb' ? 'Light bulb' : 'Floodlight') + ' - WIRE it to a running generator');
    } else if (WEAPONS[what]) {
      const [x, z] = g.spotAhead(1.5, 0.1);
      this.weapons.spawn(what, x, groundHeight(x, z) + 1.1, z);
      const D = WEAPONS[what];
      this.toast(D.name + (D.hold === 'bow' ? ' - pick it up; hold the trigger to draw, let go to loose' : D.arrow ? ' - pick it up; after each bolt, R spans it again' : D.frost ? ' - pick it up; hold the trigger to spray' : D.wear ? ' - walk up to it and put it on' : D.wire ? ' - pick it up, WIRE a generator, then WIRE TO whatever it should power' : D.rope ? ' - pick it up, TIE one thing, then the other' : D.cuffs ? ' - pick them up, then CUFF someone who is down or has given up' : ' - walk up to it and pick it up'));
    }
    this._count();
  }

  healPlayer() {
    const g = this.g, p = g.player;
    if (!p.h.alive || p.h.missing.some((m) => m)) { g.respawn(false); $('#dead').hidden = true; this.deadT = 0; this.input.enabled = true; }
    else { p.h.heal(); g.gore.clearHuman(p); p.bloodied = 0; g.player.tased = 0; g.player.dazeT = 0; if (p.state === ST.RAGDOLL) p.startGetUp(); }
    if (g.player.cuffed) this.weapons.uncuff(g.player, null);
    this.toast('Good as new');
  }

  /** The cheat has been switched: say so on the HUD, and mend whatever was wrong when it came on. */
  /** The wanted level changed: the stars, and a word about why. */
  wantedChanged(level, why) {
    const was = this._wanted || 0;
    this._wanted = level;
    this._stars();
    // (hollow stars, and a word that they do not know who you are)
    const P = this.g.police, hollow = P && !P.face;
    if (level > was) this.toast(`WANTED ${(hollow ? '\u2606' : '\u2605').repeat(level)} - ${why}${hollow ? '. They do not know who you are' : ''}`, 3.6);
    else if (level > 0 && level < was) this.toast('They have lost sight of you. They are still looking.', 3);
    else if (level === 0 && was > 0 && why === 'lost') this.toast('The police have stopped looking for you.', 3);
  }

  /** What the police know about you changed: your face, your car. */
  knownChanged() { this._stars(); }

  _stars() {
    const P = this.g.police, n = P ? P.wanted : 0, box = $('#wanted');
    if (!box) return;
    box.querySelectorAll('b').forEach((b, i) => b.classList.toggle('on', i < n));
    box.classList.toggle('searching', n > 0 && !P.seen);
    box.classList.toggle('hollow', n > 0 && !P.face);
    // under the stars: the face they know, and the car they know you by (while you are in it)
    const kb = $('#known');
    if (kb) {
      const p = this.g.player, who = n > 0 && !!P.face, car = n > 0 && !!P.car && !!p && p.car === P.car;
      if (kb.hidden !== !n) kb.hidden = !n;
      const w = kb.querySelector('.who'), c = kb.querySelector('.car');
      if (w.classList.contains('on') !== who) w.classList.toggle('on', who);
      if (c.classList.contains('on') !== car) c.classList.toggle('on', car);
    }
    box.classList.toggle('lethal', n >= 2);
    box.classList.toggle('extreme', n >= 4);
    box.classList.toggle('army', n >= 6);
  }

  cheatChanged() {
    const on = !!this.settings.cheatHp && !!(this.g.auth && this.g.auth.admin), tag = $('#v-cheat');
    if (on && tag.hidden) { const p = this.g.player; if (!p.h.alive || p.h.missing.some((m) => m)) { this.g.respawn(false); $('#dead').hidden = true; this.deadT = 0; this.input.enabled = true; } else { const G = this.g.gore; for (let i = 0; i < G.N; i++) if (G.owner[i] === p) G.life[i] = 0; p.h.heal(); G.clearHuman(p); p.bloodied = 0; } }
    tag.hidden = !on;
    this.g.player.h.god = on;
  }

  /** Signed in or out: the abilities, the cheats and the admin menu follow who you are. */
  authChanged() {
    const g = this.g, admin = !!(g.auth && g.auth.admin);
    const ab = $('#btn-abilities');
    ab.classList.toggle('locked', !admin);
    ab.title = admin ? '' : 'Abilities are only for the admin account';
    if (!admin) { if (!$('#abilities').hidden) this.toggleAbilities(false); g.powers?.revert(true); this.botWarn(false); g.bots?.clear(); }
    $('#cheats').hidden = !admin; $('#cheats-locked').hidden = admin;
    this.cheatChanged();
    this.apply?.();
    this._power();
  }

  _count() {
    const g = this.g;
    const alive = g.humans.filter((h) => !h.isPlayer && h.h.alive).length, dead = g.humans.filter((h) => !h.isPlayer && !h.h.alive).length;
    const things = g.props.filter((p) => p.kind !== 'weapon').length;
    const arms = this.weapons.items.filter((i) => !i.def.wear).length;
    const ropes = g.ropes ? g.ropes.list.length : 0;
    $('#sandbox-count').textContent = `${alive} alive, ${dead} dead, ${things} object${things === 1 ? '' : 's'}, ${arms} weapon${arms === 1 ? '' : 's'}${ropes ? `, ${ropes} rope${ropes === 1 ? '' : 's'}` : ''}.`;
  }

  /* ------------------------------ small things ---------------------------- */

  toast(text, secs = 2.4) {
    const t = $('#toast');
    t.textContent = text; t.style.top = '';
    // clear of whatever is across the top just now (the weapons can run to two or three rows)
    const r = t.getBoundingClientRect();
    let top = r.top, moved = true;
    for (let k = 0; k < 4 && moved; k++) {
      moved = false;
      for (const el of document.querySelectorAll('#topbar .hb, #vitals, #weapon-bar > *')) {
        if (!el.offsetParent) continue;
        const b = el.getBoundingClientRect();
        if (b.right > r.left && b.left < r.right && b.bottom > top && b.top < top + r.height) { top = b.bottom + 8; moved = true; }
      }
    }
    if (top > r.top + 0.5) t.style.top = Math.round(top) + 'px';
    t.classList.add('show'); this.toastT = secs;
  }
  showMove(label) { const m = $('#move-name'); m.textContent = label; m.classList.add('show'); this.moveT = 0.5; this._label(); }
  hitMark() { $('#crosshair').classList.add('hit'); this.hitT = 0.14; }

  _hints(on) {
    const w = this.weapons, box = $('#move-hints');
    box.hidden = !on || !!w.def.gun;
    if (box.hidden) return;
    const next = w.choice >= 0 ? w.choice : w.combo;
    for (const s of $$('#move-hints span')) { const i = Number(s.dataset.i); s.textContent = CLIPS[w.def.moves[i]].label; s.classList.toggle('next', i === next); }
  }

  _label() {
    const w = this.weapons, d = w.def;
    const bound = !!this.g.player.cuffed;
    const G = this.g.grab, carrying = G && G.hold && G.hold.carry && G.hold.phase === 'hold';
    $('#attack-label').textContent = bound ? 'CUFFED' : carrying ? 'THROW' : d.rope && this.g.ropes && this.g.ropes.pending ? (d.wire ? 'WIRE TO' : 'TIE TO') : d.label;
    $('#attack-next').textContent = bound || !d.melee ? '' : CLIPS[d.moves[(w.choice >= 0 ? w.choice : this.g.time - w.lastAttack > 1.15 ? 0 : w.combo) % 4]].label;
  }

  weaponsChanged() {
    const w = this.weapons, bar = $('#weapon-bar');
    bar.textContent = '';
    const add = (name, i) => {
      const b = el('button', 'slot' + (w.current === i ? ' on' : ''), name);
      b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); w.select(i); });
      bar.appendChild(b);
    };
    add('FISTS', -1);
    w.inventory.forEach((it, i) => add((it.def.tag || it.def.name).toUpperCase(), i));
    // worn, not held: tapping one takes it off
    const worn = (name, cls, fn) => { const b = el('button', 'slot ' + cls, name); b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); fn(); }); bar.appendChild(b); };
    const pl = this.g.player;
    const tier = (a) => (a.kind === 'swat' ? 'SWAT ' : a.kind === 'medium' ? 'MED ' : '');
    if (pl.vest) worn(tier(pl.vest) + 'VEST', 'worn', () => w.shedVest());
    if (pl.helmet) worn(tier(pl.helmet) + 'HELMET', 'worn', () => w.shedHelmet());
    for (const [slot, word] of [['arms', 'ARMS'], ['legs', 'LEGS'], ['neck', 'NECK']]) if (pl.guards[slot]) worn(tier(pl.guards[slot]) + word, 'worn', () => w._shed(slot));
    // in a sandbox, handcuffs are only as locked as you want them to be
    if (pl.cuffed) worn('CUFFED', 'bound', () => { w.uncuff(pl, null); this.toast('You slip the cuffs'); });
    const d = w.def;
    $('#btn-reload').hidden = !d.gun;
    $('#btn-aim').hidden = !d.gun;
    $('#btn-drop').hidden = d.id === 'fists';
    $('#btn-holster').hidden = w.inventory.length === 0 || !!pl.cuffed;
    $('#holster-label').textContent = w.current >= 0 ? 'HOLSTER' : 'DRAW';
    $('#crosshair').classList.toggle('gun', !!d.gun || !!d.grenade);
    this._label(); this.ammoChanged(); this.nearChanged();
  }
  ammoChanged() {
    const e = this.weapons.equipped, a = $('#ammo');
    a.hidden = !(e && (e.def.gun || e.def.grenade));
    if (a.hidden) return;
    // a bow: whether an arrow is on the string, and how far it is drawn; grenades: how many are left, and how far
    // back the arm is drawn for this one
    const th = this.g.player.throwing;
    const t = e.def.hold === 'bow' ? (e.draw > 0 ? `DRAW ${Math.round(e.draw * 100)}%` : e.ammo > 0 ? 'NOCKED' : 'NOCKING')
      : e.def.grenade ? (th && th.item === e ? `THROW ${Math.round(th.k * 100)}%` : `${e.ammo} LEFT`) : `${e.ammo} / ${e.def.mag}`;
    if (a.textContent !== t) a.textContent = t;
    a.classList.toggle('low', e.def.hold === 'bow' ? e.ammo <= 0 : e.def.grenade ? e.ammo <= 1 : e.ammo <= Math.ceil(e.def.mag * 0.2));
  }
  nearChanged() {
    const n = this.weapons.near, c = this.weapons.nearCuffed, t = this.g.things && this.g.things.near, car = this.g.traffic && this.g.traffic.near, hl = this.g.air && this.g.air.near;
    $('#btn-use').hidden = !n && !c && !t && !car && !hl;
    if (n) $('#use-label').textContent = n.def.wear ? 'PUT ON' : n.holder ? 'TAKE' : 'PICK UP';
    else if (c) $('#use-label').textContent = 'UNCUFF';
    else if (t) $('#use-label').textContent = this.g.things.label(t);
    else if (car) { const d = car.seats[0]; $('#use-label').textContent = !d ? 'DRIVE' : d.h.alive && d.h.conscious ? 'CARJACK' : 'PULL OUT'; }
    else if (hl) $('#use-label').textContent = 'FLY';
  }
  /** Something has come within reach of the hands, or gone out of it, or been taken hold of. */
  grabChanged() {
    const G = this.g.grab, b = $('#btn-grab');
    if (!G || !b) return;
    const label = G.label();
    b.hidden = !label || !!this.g.player.car;
    $('#grab-label').textContent = label;
    b.classList.toggle('holding', !!G.hold);
    this._label();
  }
  /** Into a car, or out of one: the controls change over. */
  drivingChanged(on) {
    const car = on ? this.g.player.car : null, heli = !!(car && car.heli), attack = heli && car.kind === 'attack';
    const armed = !!(car && car.turretCfg && car.seats[0] === this.g.player) || attack;
    $('#hud').classList.toggle('driving', !!on);
    $('#hud').classList.toggle('armed', armed);
    $('#hud').classList.toggle('flying', heli);
    $('#drive').hidden = !on;
    // what there is to press: a gun's buttons; a helicopter's up and down (and no handbrake or horn on one)
    $('#btn-vfire').hidden = !armed && !this._gunOut;
    $('#btn-valt').hidden = !(attack || (car && car.kind === 'tank'));
    $('#btn-valt').firstElementChild.textContent = attack ? 'MISSILES' : 'MG';
    $('#btn-up').hidden = $('#btn-down').hidden = !heli;
    $('#btn-hand').hidden = $('#btn-horn').hidden = heli;
    $('#vgun').hidden = !(car && car.kind === 'tank') && !attack;
    this._vehicle = car;
    this.input.reset();
    this.nearChanged();
  }

  /** Slow motion has been turned on or off: the button, a sound and a word (quietly, when it was the game that did it). */
  slowmoChanged(quiet = false) {
    const on = !!this.g.slowmo, b = $('#btn-slow');
    if (on === this._slowOn) return;
    this._slowOn = on;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (quiet) return;
    this.sound.play(on ? 'slowIn' : 'slowOut', 0.8);
    this.toast(on ? 'Slow motion' : 'Normal speed');
  }

  update(dt) {
    const g = this.g, p = g.player;
    this._power();
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) $('#toast').classList.remove('show');
    if (this.moveT > 0 && (this.moveT -= dt) <= 0) $('#move-name').classList.remove('show');
    if (this.hitT > 0 && (this.hitT -= dt) <= 0) $('#crosshair').classList.remove('hit');
    this.doctor.update(dt);
    this.mpui?.update(dt);
    if ((this.botT = (this.botT || 0) + dt) > 1) { this.botT = 0; if (!$('#abilities').hidden) this._botList(); }
    this.adminui?.update(dt);
    // a bow in the hands: its label follows the draw
    { const e = this.weapons.equipped; if (e && (e.def.hold === 'bow' || e.def.grenade)) this.ammoChanged(); }
    // slow motion: the button lit, and the picture tinted at the edges as far as the city has slowed
    if (g.slowK !== this._slowShown) { this._slowShown = g.slowK; $('#slowfx').style.opacity = g.slowK.toFixed(3); }
    // looking through a scope: the scope's view over everything, and no crosshair of our own
    if (!!g.scoped !== this._scoped) { this._scoped = !!g.scoped; $('#scope').hidden = !this._scoped; $('#hud').classList.toggle('scoped', this._scoped); }
    if (g.slowmo !== this._slowOn) this.slowmoChanged(true);
    // aimed or not: the button lit, the crosshair closed in
    if (!!g.aiming !== this._aimShown) { this._aimShown = !!g.aiming; $('#btn-aim').classList.toggle('on', this._aimShown); $('#crosshair').classList.toggle('aim', this._aimShown); }
    this.slow += dt;
    if (this.slow > 0.2) {
      this.slow = 0;
      const c = p.h.condition;
      const bar = $('#v-cond');
      bar.style.width = c.pct + '%';
      bar.style.background = c.tone === 'good' ? 'var(--ok)' : c.tone === 'warn' ? 'var(--warn)' : 'var(--bad)';
      $('#v-blood').style.width = clamp(p.h.bloodPct, 0, 100) + '%';
      $('#v-stam').style.width = Math.round(p.h.stamina) + '%';
      $('#haze').style.opacity = p.h.alive && p.h.conscious ? clamp((88 - p.h.awareness) / 70, 0, 0.9).toFixed(2) : '0';
      $('#btn-crouch').classList.toggle('on', !!g.crouchHeld);
      if (!!p.car !== $('#hud').classList.contains('driving') || (p.car && p.car !== this._vehicle)) this.drivingChanged(!!p.car);
      if (p.car) {
        const car = p.car, sp = Math.round(Math.abs(car.speed) * 3.6);
        $('#speedo-v').textContent = sp;
        // (in the air: how high, instead of the gear)
        $('#speedo-g').textContent = car.heli ? Math.max(0, Math.round(car.y - groundHeight(car.x, car.z))) + ' M' : !car.drivable ? '!' : car.reversing ? 'R' : car.speed > 0.3 || car.gas > 0 ? 'D' : 'N';
        // a gun of your own, out of the window: FIRE, the crosshair, and what is left in it
        const W = this.weapons, e = W.equipped, out = !!(e && e.def.gun && p.weapon === e && W.seatGun(p));
        const own = !car.heli && W.seatGun(p) && W.inventory.some((it) => it.def.gun && !it.def.flame && !it.def.frost && it.def.hold !== 'bow' && !it.def.taser);
        $('#btn-cgun').hidden = !own && !out;
        if (out !== this._gunOut) {
          this._gunOut = out;
          $('#hud').classList.toggle('gunout', out);
          $('#btn-cgun').firstElementChild.textContent = out ? 'PUT AWAY' : 'GUN';
          $('#btn-vfire').hidden = !$('#hud').classList.contains('armed') && !out;
          $('#vgun').hidden = !out && !(car.kind === 'tank') && !(car.heli && car.kind === 'attack');
        }
        // a tank's main gun, loading or loaded; an attack helicopter's missiles
        const vg = $('#vgun');
        if (out) {
          const t = `${(e.def.tag || e.def.name).toUpperCase()}  ${e.ammo} / ${e.def.mag}${p.reload ? '  RELOADING' : ''}`;
          if (vg.textContent !== t) vg.textContent = t;
          vg.classList.toggle('loading', e.ammo <= 0 || !!p.reload);
        } else if (!vg.hidden) {
          const loading = car.heli ? (car.missT || 0) > 0 : (car.gunReload || 0) > 0;
          vg.textContent = car.heli ? (loading ? 'MISSILES LOADING' : 'MISSILES READY') : loading ? 'GUN LOADING' : 'GUN READY';
          vg.classList.toggle('loading', loading);
        }
        const hp = $('#car-hp').firstElementChild;
        hp.style.width = Math.round(car.hp) + '%';
        hp.style.background = car.hp > 75 ? 'var(--ok)' : car.hp > 40 ? 'var(--warn)' : 'var(--bad)';
      }
      $('#doctor-hint').hidden = !g.doctor || !!g.selected;
      // (on a server there is no slowing your own city down)
      $('#btn-slow').hidden = !!(g.mp && g.mp.on);
      this._stars();
      this._label();
      if (!$('#sandbox').hidden) this._count();
    }
    // the end
    if (!p.h.alive) {
      this.deadT += dt;
      if (this.deadT > 1.6 && $('#dead').hidden) {
        $('#dead-cause').textContent = p.h.cause || 'Cause unknown';
        $('#dead').hidden = false;
        this.input.enabled = false; this.input.reset(); this.input.exitLock();
      }
    }
  }
}
