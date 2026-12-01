/* =============================================================================
   VG3D (Voxel Gun 3D) - entry point. The code lock comes first; nothing else
   is built until the right code is entered. Then log in or sign up, then the
   menu (with the base slowly turning behind it and a few zombies wandering
   about), and Arena mode.
   ========================================================================== */
import * as THREE from 'three';
import { el, pick, rand } from './util.js';
import { settings, onSettingsChange, quality } from './settings.js';
import { sound } from './audio.js';
import { UI } from './ui.js';
import { appIconCanvas } from './pixelart.js';
import { buildMilitaryMap } from './map.js';
import { Effects } from './effects.js';
import { Zombies, TYPE_IDS } from './zombies.js';
import { Player } from './player.js';
import { Weapons } from './weapons.js';
import { Gadgets } from './gadgets.js';
import { HUD } from './hud.js';
import { Input } from './input.js';
import { Arena } from './arena.js';
import { accounts } from './accounts.js';
import { Armory } from './armory.js';
import { Secret } from './secret.js';

const app = document.getElementById('app');
setIcons();
const ui = new UI(app);
ui.buildLock(() => {
  ui.buildMenus();
  ui.buildAccount((user) => {
    ui.setUser(user);
    if (G) {
      G.arena.best = accounts.best();
      ui.show('menu');
    } else boot();
  });
  const user = accounts.current();
  if (user) { ui.setUser(user); boot(); } else ui.showAccount();
});

function boot() {
  ui.show('loading');
  // let the loading screen paint before the heavy lifting
  requestAnimationFrame(() => setTimeout(init, 30));
}

function setIcons() {
  try {
    const head = document.head;
    const fav = document.querySelector('link[rel="icon"]') || el('link', '', head);
    fav.rel = 'icon';
    fav.href = appIconCanvas(32).toDataURL('image/png');
    const touch = el('link', '', head);
    touch.rel = 'apple-touch-icon';
    touch.href = appIconCanvas(180).toDataURL('image/png');
  } catch (e) { /* icons are a nicety */ }
}

let G = null;
const _size = new THREE.Vector2();

function init() {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.domElement.className = 'view';
  app.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 260);
  const viewScene = new THREE.Scene();
  const viewCamera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.01, 5);
  viewScene.add(new THREE.HemisphereLight(0xb8c6ff, 0x3a4a30, 1.7));
  const vdir = new THREE.DirectionalLight(0xfff4e0, 1.5);
  vdir.position.set(-0.6, 1, 0.7);
  viewScene.add(vdir);

  const map = buildMilitaryMap(scene);
  const effects = new Effects(scene, map.textures);
  effects.setFog(scene.fog);
  const input = new Input();
  const hud = new HUD(app, input);
  hud.viewport = renderer.domElement;
  hud.attachInput();
  const player = new Player(map, sound);
  const zombies = new Zombies(scene, effects, sound, map);
  const weapons = new Weapons({ scene, viewScene, camera, viewCamera, effects, sound, map, zombies, player, hud, textures: map.textures });
  const gadgets = new Gadgets({ scene, camera, effects, sound, map, zombies, player, hud, weapons });
  const arena = new Arena({ scene, zombies, player, weapons, hud, sound, map, effects });
  const armory = new Armory({ ui, textures: map.textures });
  // the secret behind the 07 gate (shoot the codepad beside it)
  const secret = new Secret({ scene, camera, map, player, weapons, gadgets, zombies, arena, hud, effects, sound });
  weapons.onWorldHit = (wh, w, id) => secret.onWorldHit(wh, w, id);
  ui.setBest(arena.best);

  G = {
    renderer, scene, camera, viewScene, viewCamera, map, effects, input, hud, player, zombies, weapons, gadgets, arena, armory, secret,
    state: 'menu', t: 0, menuA: 0.6, deadT: 0, fps: { n: 0, t: 0 },
  };

  const resize = () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * quality().renderScale);
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = viewCamera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    viewCamera.updateProjectionMatrix();
    renderer.getDrawingBufferSize(_size);
    effects.setView(camera, _size.y);
    hud.resize();
    ui.updateRotate(input.touch);
  };
  weapons.onFov = () => { renderer.getDrawingBufferSize(_size); effects.setView(camera, _size.y); };
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  ui.on('play', startGame);
  ui.on('resume', resume);
  ui.on('quit', quitToMenu);
  ui.on('armory', () => {
    G.state = 'armory';
    armory.open();
  });
  ui.on('armory-back', () => {
    G.state = 'menu';
    ui.setUser(accounts.current());
    ui.show('menu');
  });
  ui.on('logout', () => {
    accounts.logOut();
    ui.setUser(null);
    ui.showAccount('login');
  });
  hud.pauseBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); pause(); });
  input.onPause = () => { if (G.state === 'playing') pause(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'playing') pause(); });
  document.addEventListener('pointerlockerror', () => {
    // no pointer lock here (some embedded pages block it): fall back to the on-screen controls
    if (input.touch) return;
    input.touch = true;
    hud.setTouch(true);
    hud.showClickPrompt(false);
  });
  map.setQuality(settings.quality);
  onSettingsChange((key, v) => {
    if (key === 'quality') { resize(); map.setQuality(v); }
    if (key === 'showFps' && !v) hud.fps(null);
  });

  menuAmbient();
  ui.show('menu');
  requestAnimationFrame(frame);

  // handles for testing and tinkering from the console (only after unlocking)
  window.__vg3d = {
    G, startGame, pause, resume, quitToMenu,
    get state() { return G.state; },
    spawn: (type, x = 0, z = -8) => zombies.spawn(type, x, z, { risen: true }),
    god: (on = true) => { player.godMode = on; },
    wave: (n) => { zombies.clear(); arena.wave = n - 1; arena.queue = []; arena.breakT = 0.05; },
    coins: (n) => { accounts.addCoins(n); ui.setUser(accounts.current()); if (G.state === 'armory') armory.refresh(); },
    xp: (n) => arena._xp(n),
    select: (i) => weapons.select(i),
    gadget: (i) => gadgets.use(i),
    types: TYPE_IDS,
  };
}

/* ------------------------------- game flow --------------------------------- */

function menuAmbient() {
  const { zombies, map } = G;
  zombies.clear();
  zombies.ambient = true;
  const types = ['normal', 'normal', 'headless', 'crawler', 'spider', 'tank', 'slug', 'pigeon', 'headlessCrawler'];
  for (const t of types) {
    const c = pick(map.spawnCells);
    zombies.spawn(t, c.x * rand(0.3, 0.8), c.z * rand(0.3, 0.8), { risen: true });
  }
}

function startGame() {
  const { zombies, effects, weapons, gadgets, player, arena, hud, input, map } = G;
  sound.unlock();
  ui.show(null);
  zombies.clear();
  zombies.ambient = false;
  effects.clear();
  G.secret.reset();
  player.reset(map.playerSpawn);
  weapons.reset(accounts.loadout(), accounts.stars());
  gadgets.reset(accounts.gadgets(), accounts.stars());
  arena.start();
  hud.show(true);
  hud.update(0, player);
  hud.fps(settings.showFps ? 0 : null);
  input.reset();
  input.enabled = true;
  G.state = 'playing';
  G.deadT = 0;
  weapons.fovNow = settings.fov;
  if (!input.touch) input.requestLock();
  else tryFullscreen();
  sound.ambientStart();
}

function pause() {
  if (G.state !== 'playing') return;
  G.state = 'paused';
  G.input.enabled = false;
  G.input.reset();
  G.weapons.cancelDraw();
  G.secret.onPause();
  sound.flameStop();
  G.input.exitLock();
  ui.show('pause');
}

function resume() {
  if (G.state !== 'paused') return;
  ui.show(null);
  G.state = 'playing';
  G.input.reset();
  G.input.enabled = true;
  G.secret.onResume();
  if (!G.input.touch) G.input.requestLock();
}

function quitToMenu() {
  const { arena, hud, input, weapons, gadgets, effects } = G;
  arena.stop();
  arena.clearPickups();
  G.secret.reset();
  weapons.reset();
  gadgets.reset();
  effects.clear();
  hud.show(false);
  input.enabled = false;
  input.reset();
  input.exitLock();
  sound.ambientStop();
  sound.flameStop();
  G.state = 'menu';
  menuAmbient();
  ui.show('menu');
}

function tryFullscreen() {
  const d = document.documentElement;
  try {
    if (!document.fullscreenElement && d.requestFullscreen) {
      d.requestFullscreen({ navigationUI: 'hide' })
        .then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}))
        .catch(() => {});
    }
  } catch (e) { /* not supported */ }
}

/* --------------------------------- frame ----------------------------------- */

let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  G.t += dt;
  const { renderer, scene, camera, viewScene, viewCamera, hud } = G;

  if (G.state === 'armory') {
    G.armory.update(dt);
    G.armory.render(renderer);
    return;
  }
  if (G.state === 'playing') playFrame(dt);
  else if (G.state === 'menu' || G.state === 'over') ambientFrame(dt);

  if (settings.showFps && G.state === 'playing') {
    G.fps.n++; G.fps.t += dt;
    if (G.fps.t >= 0.5) { hud.fps(Math.round(G.fps.n / G.fps.t)); G.fps.n = 0; G.fps.t = 0; }
  }

  renderer.autoClear = true;
  renderer.render(scene, camera);
  if ((G.state === 'playing' || G.state === 'paused') && G.weapons.holder.visible) {
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(viewScene, viewCamera);
    renderer.autoClear = true;
  }
}

function playFrame(dt) {
  const { input, player, weapons, gadgets, zombies, arena, effects, map, hud, camera, secret } = G;
  input.poll();
  // in a cutscene of the secret, the controls do nothing
  const ctl = secret.locked ? secret.noInput : input;
  const look = secret.locked ? { x: 0, y: 0 } : { x: input.look.x, y: input.look.y };
  if (!player.dead && !secret.locked) player.look(look.x, look.y, input.touch, weapons.lookMul);
  player.update(dt, ctl, weapons.speedMul);
  weapons.update(dt, ctl, look);
  gadgets.update(dt, ctl);
  zombies.update(dt, player);
  arena.update(dt);
  secret.update(dt);
  effects.update(dt);
  map.update(dt);
  hud.update(dt, player);
  hud.showClickPrompt(!input.touch && !input.pointerLocked && !player.dead);
  player.applyCamera(camera, effects.shakeAmt, G.t);
  input.consumeLook();

  if (player.dead) {
    if (G.deadT === 0) {
      sound.gameOver();
      sound.flameStop();
      input.enabled = false;
      input.reset();
      hud.banner('YOU DIED', 'WAVE ' + arena.wave, 2.2, '#ff5040', '#b8281e', true);
    }
    G.deadT += dt;
    if (G.deadT > 2.4) {
      const newBest = arena.finish();
      ui.setBest(arena.best);
      G.state = 'over';
      input.exitLock();
      hud.show(false);
      sound.ambientStop();
      const who = accounts.current();
      ui.showGameOver({
        player: who && who.name, wave: arena.wave, kills: arena.kills, headshots: arena.headshots, score: arena.score,
        coins: arena.coinsEarned, level: accounts.level().level, levelsGained: arena.levelsGained, newBest,
      });
      ui.setUser(who);
    }
  }
}

function ambientFrame(dt) {
  const { camera, zombies, effects, map, player } = G;
  G.menuA += dt * 0.05;
  if (G.state === 'menu') {
    camera.fov = 60;
    camera.updateProjectionMatrix();
    camera.position.set(Math.sin(G.menuA) * 21, 8 + Math.sin(G.t * 0.3) * 0.4, Math.cos(G.menuA) * 21);
    camera.lookAt(0, 1.2, -3);
    zombies.update(dt, null);
  } else {
    // game over: the camera stays where you fell while they wander off
    zombies.update(dt, player);
    G.secret.ambient(dt);
  }
  effects.update(dt);
  map.update(dt);
}
