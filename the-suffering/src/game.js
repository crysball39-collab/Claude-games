/* =============================================================================
   The game: one scene, one physics world, and the order things happen in.
   ========================================================================== */
import * as THREE from 'three';
import { World, Body, Island } from './physics/world.js';
import { City, groundHeight, KERB, LIMIT } from './world/city.js';
import { Boxes } from './render/boxes.js';
import { Quads, cellUV } from './render/quads.js';
import { decalAtlas, FaceAtlas, crateTexture, DECAL, ATLAS_COLS, ATLAS_ROWS } from './render/textures.js';
import { Human, ST } from './human/human.js';
import { playerLook, randomLook, officerLook, swatLook, soldierLook } from './human/looks.js';
import { P } from './human/rig.js';
import { Gore } from './combat/gore.js';
import { Voxels } from './world/voxels.js';
import { Things } from './world/things.js';
import { Ropes } from './world/ropes.js';
import { Grab } from './combat/grab.js';
import { Powers } from './combat/powers.js';
import { Lights } from './render/lights.js';
import { Torches } from './render/torches.js';
import { Scenes } from './world/scenes.js';
import { Fire } from './combat/fire.js';
import { Frost } from './combat/frost.js';
import { Arrows } from './combat/arrows.js';
import { Grenades } from './combat/grenades.js';
import { Air } from './world/heli.js';
import { Army } from './world/army.js';
import { Power } from './world/power.js';
import { Daylight } from './world/daylight.js';
import { clamp, clamp01, damp, dampAngle, lerp, rand, wrapAngle } from './core/util.js';

export const QUALITY = {
  low: { ratio: 1, shadows: false, substeps: 6, particles: 450, antialias: false, people: 8, cars: 5 },
  medium: { ratio: 1.5, shadows: false, substeps: 7, particles: 800, antialias: true, people: 12, cars: 6 },
  high: { ratio: 2, shadows: true, substeps: 8, particles: 1200, antialias: true, people: 15, cars: 8 },
};

const _v = [0, 0, 0], _n = [0, 0, 0];
/** How fast the city runs in slow motion. */
export const SLOWMO = 0.3;
const SHADOW_UV = cellUV(DECAL.shadow[0], DECAL.shadow[1], ATLAS_COLS, ATLAS_ROWS);
const RING_UV = cellUV(DECAL.ring[0], DECAL.ring[1], ATLAS_COLS, ATLAS_ROWS);

export class Game {
  constructor(viewport, settings, input) {
    this.viewport = viewport;
    this.settings = settings;
    this.input = input;
    const q = this.q = QUALITY[settings.quality] || QUALITY.medium;
    this.shadows = settings.shadows ?? q.shadows;

    const r = this.renderer = new THREE.WebGLRenderer({ antialias: q.antialias, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
    r.shadowMap.enabled = this.shadows;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    viewport.appendChild(r.domElement);

    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x9da2a3, 55, 210);
    scene.background = new THREE.Color(0x9da2a3);
    this.camera = new THREE.PerspectiveCamera(settings.fov || 64, 1, 0.08, 500);
    this.camera.rotation.order = 'YXZ';

    scene.add(this.hemi = new THREE.HemisphereLight(0xb7c4d2, 0x4a4640, 1.25));
    const sun = this.sun = new THREE.DirectionalLight(0xffe9cf, 1.9);
    sun.position.set(30, 55, 18);
    if (this.shadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const c = sun.shadow.camera;
      c.left = -34; c.right = 34; c.top = 34; c.bottom = -34; c.near = 5; c.far = 140;
      sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    }
    scene.add(sun, sun.target);

    this.world = new World();
    this.world.substeps = q.substeps;
    this.city = new City(scene, this.world, { shadows: this.shadows });

    this.atlas = decalAtlas();
    this.faces = new FaceAtlas();
    this.boxes = new Boxes(scene, 4096, new THREE.MeshLambertMaterial({ color: 0xffffff }), { shadows: this.shadows });
    this.crateBoxes = new Boxes(scene, 96, new THREE.MeshLambertMaterial({ map: crateTexture() }), { shadows: this.shadows });
    // see-through boxes: visors, and anything else made of glass that rides on a person
    this.glass = new Boxes(scene, 64, new THREE.MeshPhongMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, shininess: 120, specular: 0xc8d8e8, depthWrite: false }), { shadows: false });
    this.glass.mesh.renderOrder = 5;
    this.faceQuads = new Quads(scene, 64, this.faces.texture, { offset: -2, renderOrder: 4, alphaTest: 0.08 });
    this.under = new Quads(scene, 96, this.atlas, { offset: -1, renderOrder: 0, alphaTest: 0.005 });

    this.humans = [];
    this.props = [];
    this.pieces = [];
    this.time = 0; this.dt = 1 / 60;
    this.camX = 0; this.camZ = 0;
    this.gore = new Gore(this, { particles: q.particles });
    this.gore.enabled = settings.gore !== false;
    this.voxels = new Voxels(this);
    this.things = new Things(this);
    this.ropes = new Ropes(this);
    this.grab = new Grab(this);
    this.powers = new Powers(this);
    this.lights = new Lights(this);
    this.torches = new Torches(this);
    this.scenes = new Scenes(this);
    this.fire = new Fire(this);
    this.frost = new Frost(this);
    this.arrows = new Arrows(this);
    this.grenades = new Grenades(this);
    this.air = new Air(this);
    this.army = new Army(this);
    this.power = new Power(this);
    this.daylight = new Daylight(this);
    this.daylight.set(settings.tod || 'day');

    const sp = this.city.spawn;
    this.player = new Human(this, playerLook(), sp.x, sp.z, sp.yaw, { player: true });
    this.humans.push(this.player);
    this.camYaw = sp.yaw; this.camPitch = -0.12;
    this.camDist = 3.3; this.camPos = new THREE.Vector3(sp.x, 2, sp.z - 3);
    this.pivot = new THREE.Vector3(sp.x, 1.5, sp.z);
    this.firstPerson = false;
    this.aim = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, ox: 0, oy: 0, oz: 0 };
    this.shake = 0;
    this.doctor = null;                 // set when doctor mode is on
    this.selected = null;
    this.paused = false;
    this.maxPeople = 38;
    this.stats = { fps: 60, ms: 0 };
    // aiming a gun (a bow, a crossbow): AIM toggles it, the right mouse button (or Q) holds it; aimK eases in and out
    this.aiming = false; this.aimToggle = false; this.aimK = 0; this.downFireT = -9;
    // a scope, looked through while aiming a gun that has one: how far into it (scopeK), and whether you are (scoped)
    this.scopeK = 0; this.scoped = false; this._zoom = 1; this._swX = 0; this._swY = 0;
    // slow motion (SLOWMO, or 0): the whole city at a fraction of its speed, eased in and out; slowK is how far in
    this.slowmo = false; this.slowK = 0; this.timeScale = 1; this.realDt = 1 / 60;
    // on somebody else's server this city shows theirs, and keeps nothing of its own but you
    this.mirror = false;

    for (const c of this.city.crateSpots) this.spawnCrate(c[0], KERB + 0.41 + (c[2] ? 0.82 : 0), c[1]);

    // filled in by main once the rest is built
    this.audio = null; this.weapons = null; this.traffic = null; this.minds = null; this.speech = null; this.ui = null; this.police = null;
    this.resize();
  }

  resize() {
    const w = this.viewport.clientWidth || window.innerWidth, h = this.viewport.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    // a tall screen needs a wider lens to see the same street
    const base = this.settings.fov || 64;
    this.camera.fov = w >= h ? base : clamp(base * (1 + (h / w - 1) * 0.42), base, 96);
    this.baseFov = this.camera.fov;
    this.camera.updateProjectionMatrix();
    this.width = w; this.height = h;
  }

  /* -------------------------------- spawning ------------------------------ */

  /** A spot a couple of paces in front of the player that nothing is standing in. */
  spotAhead(dist = 2.6, spread = 0) {
    const p = this.player;
    const a = this.camYaw + rand(-spread, spread);
    for (let k = 0; k < 8; k++) {
      const d = dist + k * 0.45;
      const x = p.x + Math.sin(a) * d + rand(-spread, spread), z = p.z + Math.cos(a) * d + rand(-spread, spread);
      if (this.city.isClear(x, z, 0.45)) return [x, z];
    }
    return [p.x + Math.sin(a) * 1.2, p.z + Math.cos(a) * 1.2];
  }

  spawnHuman(x, z, yaw = rand(-Math.PI, Math.PI), look = randomLook()) {
    // make room: the long dead go first, then whoever is furthest away; the police on duty, and anyone riding in
    // something (a car's driver, a helicopter's crew), only when there is nobody else
    while (this.humans.length >= this.maxPeople) {
      let worst = null, score = -Infinity;
      for (const h of this.humans) {
        if (h.isPlayer || h === this.selected || h.puppet || h.bot) continue;
        const d = Math.hypot(h.x - this.player.x, h.z - this.player.z);
        const s = (h.h.alive ? 0 : 500 + h.deadFor) + d - (h.h.alive && h.officer ? 300 : 0) - (h.car && h.h.alive ? 600 : 0);
        if (s > score) { score = s; worst = h; }
      }
      if (!worst) break;
      this.removeHuman(worst);
    }
    const h = new Human(this, look, x, z, yaw);
    h.officer = !!look.officer;
    this.humans.push(h);
    this.minds?.adopt(h);
    return h;
  }

  /** A police officer: uniform, light vest, an M1911 on the hip. `post` is where they stand when nothing is happening. */
  spawnOfficer(x, z, yaw = 0, post = null) {
    const h = this.spawnHuman(x, z, yaw, officerLook());
    h.wearVest('light', true);
    for (const kit of ['m1911', 'taser', 'cuffs', 'scanner', 'flashlight']) this.weapons?.give(h, kit);
    if (h.brain) h.brain.post = post || { x, z, yaw, kind: 'spot' };
    return h;
  }

  /** A S.W.A.T. officer: plate carrier, visored helmet, an M4A1 at the ready, a Glock, a taser and cuffs. */
  spawnSwat(x, z, yaw = 0, post = null) {
    const h = this.spawnHuman(x, z, yaw, swatLook());
    h.swat = true;
    h.wearVest('swat'); h.wearHelmet('swat');
    for (const kit of ['m4a1', 'glock', 'taser', 'cuffs']) this.weapons?.give(h, kit);
    if (h.brain) h.brain.post = post || { x, z, yaw, kind: 'spot' };
    return h;
  }

  /** A soldier: olive drab, medium armour all over (vest, helmet, arms, legs and neck), an AR-15 at the ready and a Glock. */
  spawnSoldier(x, z, yaw = 0, post = null) {
    const h = this.spawnHuman(x, z, yaw, soldierLook());
    h.soldier = true;
    h.wearFull('medium');
    for (const kit of ['ar15', 'glock']) this.weapons?.give(h, kit);
    if (h.brain) h.brain.post = post || { x, z, yaw, kind: 'spot' };
    return h;
  }

  /** Four of them, in a stack, a pace apart. */
  spawnSwatTeam(x, z, yaw = 0) {
    const out = [], fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (let i = 0; i < 4; i++) {
      const ox = x - fx * i * 1.0 + fz * (i % 2 ? 0.45 : -0.45), oz = z - fz * i * 1.0 - fx * (i % 2 ? 0.45 : -0.45);
      out.push(this.spawnSwat(ox, oz, yaw, { x: ox, z: oz, yaw, kind: 'spot' }));
    }
    return out;
  }

  /** Mans the station: one officer to each post that has nobody. */
  staffStation(all = false) {
    const S = this.city.police;
    if (!S) return 0;
    let made = 0;
    for (const post of S.posts) {
      if (this.humans.some((h) => h.officer && h.h.alive && h.brain && h.brain.post === post)) continue;
      // nobody comes on duty right under the player's nose
      if (!all && Math.hypot(post.x - this.player.x, post.z - this.player.z) < 30) continue;
      this.spawnOfficer(post.x, post.z, post.yaw, post);
      made++;
      if (!all) break;
    }
    return made;
  }

  /** Mans the base: a soldier at each guard post that has nobody (all of them at the start; one at a time later, not under your nose). */
  staffBase(all = false) {
    const B = this.city.base;
    if (!B || !this.spawnSoldier) return 0;
    let made = 0;
    for (const post of B.posts) {
      if (this.humans.some((h) => h.soldier && h.h.alive && h.brain && h.brain.post === post)) continue;
      if (!all && Math.hypot(post.x - this.player.x, post.z - this.player.z) < 30) continue;
      const h = this.spawnSoldier(post.x, post.z, post.yaw, post);
      h.guard = true;
      made++;
      if (!all) break;
    }
    return made;
  }

  /** The guns and the armour laid out on the base's table, where they are not already. */
  armBase() {
    const W = this.weapons;
    if (!W || this.mirror) return 0;
    let made = 0;
    for (const s of this.city.itemSpots) {
      if (W.items.some((it) => it.type === s.type && it.body && Math.hypot(it.body.px - s.x, it.body.pz - s.z) < 1.2)) continue;
      // put down still, across the table, not thrown on it
      const it = W._make(s.type);
      W._toGround(it, s.x, s.y, s.z, Math.PI / 2, null);
      it.home = s; made++;
    }
    return made;
  }

  removeHuman(h) {
    if (h.isPlayer) return;
    h.remove();
    const i = this.humans.indexOf(h);
    if (i >= 0) this.humans.splice(i, 1);
    this.pieces = this.pieces.filter((p) => p.human !== h);
    if (this.selected === h) this.selected = null;
    this.minds?.forget(h);
    this.speech?.forget(h);
  }

  spawnCrate(x, y, z) {
    if (this.props.filter((p) => p.kind === 'crate').length >= 40) {
      const old = this.props.find((p) => p.kind === 'crate');
      this.removeProp(old);
    }
    const body = new Body({ hx: 0.4, hy: 0.4, hz: 0.4, mass: 24, x, y, z, shape: 1, dense: true, kind: 'crate', friction: 0.75, bounce: 0.08, angDamp: 0.5 });
    const island = new Island(null);
    island.add(body);
    this.world.addIsland(island);
    const idx = this.crateBoxes.alloc();
    const prop = { kind: 'crate', body, island, idx, born: this.time, solid: true, wood: true };
    body.owner = prop;
    this.props.push(prop);
    return prop;
  }

  /** The city as it is when nobody else's is being shown in it: its crates, its parked cars and traffic, its police. */
  restoreCity() {
    for (const c of this.city.crateSpots) this.spawnCrate(c[0], KERB + 0.41 + (c[2] ? 0.82 : 0), c[1]);
    if (this.traffic) { this.traffic.clearCars(); this.traffic.setCount(this.traffic.want); }
    this.staffStation(true);
    this.staffBase(true);
    this.armBase();
    this.air?.pads();
  }

  removeProp(p) {
    const i = this.props.indexOf(p);
    if (i < 0) return;
    this.props.splice(i, 1);
    this.world.removeIsland(p.island);
    if (p.kind === 'crate') this.crateBoxes.release(p.idx);
    if (p.vox) p.vox.dispose();
    if (p.thing) this.things.forget(p.thing);
    if (p.fire) this.fire.crates.delete(p);
    p.dispose?.();
    this.gore.clearBody(p.body);
    p.removed = true;
    this.weapons?.onPropRemoved(p);
  }

  /* --------------------------------- frame -------------------------------- */

  frame(realDt) {
    const raw = this.realDt = clamp(realDt, 1 / 144, 1 / 30);
    // paused (a menu is open) stops this city, not the others: the servers, and your place on one, go on
    if (this.paused) { this.mp?.update(raw); this.renderer.render(this.scene, this.camera); return; }
    // slow motion: everything in the city (you too) runs slower, eased in and out over a moment; only looking about,
    // the network and the screen keep to real time. Not on a server, where the others' cities keep their own time.
    if (this.slowmo && this.mp && this.mp.on) this.slowmo = false;
    this.slowK = damp(this.slowK, this.slowmo ? 1 : 0, 7, raw);
    if (!this.slowmo && this.slowK < 0.002) this.slowK = 0;
    else if (this.slowmo && this.slowK > 0.998) this.slowK = 1;
    this.timeScale = 1 - (1 - SLOWMO) * this.slowK;
    const dt = this.dt = raw * this.timeScale;
    this.audio?.slowed?.(this.slowK);
    this.time += dt;
    const inp = this.input, p = this.player;
    inp.begin();

    this._control(dt);
    this.minds?.update(dt);
    this.bots?.update(dt);
    this.mp?.update(raw);
    this.police?.update(dt);
    this.traffic?.update(dt);
    this.air.update(dt);
    this.army.update(dt);
    this.grab.update(dt);
    this.powers.update(dt);
    for (const h of this.humans) h.update(dt);
    this.ropes.tether();
    this.weapons?.update(dt);
    this.arrows.update(dt);
    for (const o of this.props) { const b = o.body; b.preSpeed = Math.hypot(b.vx, b.vy, b.vz); b.slow = b.preSpeed < 4.2; }
    this.world.step(dt);
    for (const h of this.humans) h.late(dt);
    this.weapons?.late(dt);
    this.arrows.late(dt);
    this.grenades.update(dt);
    this.voxels.update(dt);
    this.ropes.update(dt);
    this.grab.late(dt);
    this.powers.late(dt);

    // crates
    for (const o of this.props) {
      if (o.kind !== 'crate') continue;
      const b = o.body;
      this.crateBoxes.set(o.idx, b.px, b.py, b.pz, b.qx, b.qy, b.qz, b.qw, b.hx * 2, b.hy * 2, b.hz * 2);
      if (b.hit > 2.5 && (!o.cool || this.time > o.cool)) { o.cool = this.time + 0.25; this.audio?.at('crate', b.px, b.py, b.pz, clamp01(b.hit / 9)); this.minds?.noise(b.px, b.py, b.pz, 62 + b.hit * 2, 'crash', null); }
      if (b.py < -20) { b.teleport(p.x, 3, p.z); b.vx = b.vy = b.vz = 0; }
    }
    // limbs that have lain about for a long time are cleared away
    if (this.pieces.length > 26) {
      const old = this.pieces.shift();
      if (!old.human.removed) old.human.dropPiece(old.island);
    }

    this._camera(dt);
    this.power.update(dt);
    this.things.update(dt);
    this.fire.update(dt);
    this.scenes.update(dt);
    this.frost.update(dt);
    this.gore.update(dt, this.camera);
    this.speech?.update(dt);
    this._underlay();
    this.ui?.update(raw);
    this.audio?.listen(this.camPos.x, this.camPos.y, this.camPos.z, this.camYaw);

    this.daylight.update();
    this.torches.update();
    this.lights.commit();
    this.boxes.commit(); this.crateBoxes.commit(); this.glass.commit(); this.faceQuads.commit(); this.under.commit();
    this.faces.flush(this.time);
    if (!this.headless) this.renderer.render(this.scene, this.camera);
  }

  /** Slow motion on or off (or the other way, with no argument). Not on a server. Says whether it is on. */
  setSlowmo(on = !this.slowmo) {
    if (on && this.mp && this.mp.on) { this.ui?.toast('Slow motion is for playing on your own, not on a server'); on = false; }
    this.slowmo = !!on;
    this.ui?.slowmoChanged?.();
    return this.slowmo;
  }

  /** Runs the game forward without drawing it: for tests, and for nothing else. */
  advance(seconds, step = 1 / 60) {
    this.headless = true;
    for (let i = 0, n = Math.round(seconds / step); i < n; i++) this.frame(step);
    this.headless = false;
  }

  /** The player's thumbs. */
  _control(dt) {
    const inp = this.input, p = this.player, s = this.settings;
    let [lx, ly] = inp.takeLook();
    // zoomed in to aim, the look is finer; through a scope, finer still
    const fine = (1 - 0.45 * this.aimK) / (1 + (this._zoom - 1) * this.scopeK * 0.85);
    lx *= fine; ly *= fine;
    this.camYaw = wrapAngle(this.camYaw - lx);
    this.camPitch = clamp(this.camPitch - ly, -1.2, 1.25);
    if (p.car) { this.aiming = false; this.aimToggle = false; this.aimK = damp(this.aimK, 0, 12, this.realDt); this.scopeK = 0; this.scoped = false; p.downAim = null; this._drive(dt, lx, ly); return; }
    // aiming: anything that shoots, in the hand, and somebody able to hold it up (on their feet, or down on the ground)
    const e = p.weapon, ranged = !!(e && e.def.gun && p.weapon === this.weapons?.equipped);
    const awake = p.h.alive && p.h.conscious && !p.cuffed && p.tased <= 0 && !(p.dazeT > 0) && !p.frozen;
    if (!ranged || !awake) this.aimToggle = false;
    if (inp.pressed.aim && ranged && awake) this.aimToggle = !this.aimToggle;
    const able = p.state === ST.ANIM || p.state === ST.RAGDOLL;
    this.aiming = ranged && awake && able && this.doctor == null && (inp.down.alt || this.aimToggle);
    this.aimK = damp(this.aimK, this.aiming ? 1 : 0, 12, this.realDt);
    p.pose.ads = this.aiming && p.state === ST.ANIM ? 1 : 0;
    // a scope: looked through while aiming, on your feet with the gun up (not while a bolt is worked or a magazine changed)
    const sc = this.aiming && e && e.def.scope && p.state === ST.ANIM && !p.reload && !p.swap ? e.def.scope : 0;
    this.scopeK = damp(this.scopeK, sc ? 1 : 0, 14, this.realDt);
    this.scoped = this.scopeK > 0.5;
    if (sc) this._zoom = sc;
    // and the reticle is never quite still: breathing and the heartbeat, more for tired or hurting arms, less crouched
    if (this.scoped) {
      const t = this.time, k = (p.crouching ? 0.45 : 1) * (1 + clamp01((60 - p.h.stamina) / 60) * 0.8 + clamp01(p.h.pain / 80) * 0.8) * (p.speed > 0.5 ? 2 : 1);
      const sx = (Math.sin(t * 0.9) * 0.6 + Math.sin(t * 2.3 + 1) * 0.25) * 0.0035 * k, sy = (Math.sin(t * 1.25 + 2) * 0.6 + Math.sin(t * 3.1) * 0.2) * 0.0028 * k;
      this.camYaw = wrapAngle(this.camYaw + sx - this._swX); this.camPitch = clamp(this.camPitch + sy - this._swY, -1.2, 1.25); this._swX = sx; this._swY = sy;
    } else { this._swX = 0; this._swY = 0; }
    // down on the ground with a gun: aim it (AIM, or the trigger) and the arm comes up off the ground at the crosshair
    if (inp.down.attack || inp.pressed.attack) this.downFireT = this.time;
    const downed = p.state === ST.RAGDOLL && awake && !p.handled && ranged && e.def.hold !== 'bow' && p.h.armOk(-1);
    if (downed && (this.aiming || this.time - this.downFireT < 1.6)) {
      const A = p.downAim || (p.downAim = { yaw: 0, pitch: 0, two: true, up: 0 });
      A.yaw = this.camYaw; A.pitch = this.camPitch; A.two = true;
    } else p.downAim = null;
    const sy = Math.sin(this.camYaw), cy = Math.cos(this.camYaw);
    const mx = inp.move.x, my = inp.move.y;
    const it = p.intent;
    // forward is where the camera looks; right is to the camera's right
    it.mx = sy * my - cy * mx;
    it.mz = cy * my + sy * mx;
    // aiming, you walk
    it.run = !this.aiming;
    if (inp.pressed.crouch) this.crouchHeld = !this.crouchHeld;
    if (inp.pressed.jump) { it.jump = true; this.crouchHeld = false; }
    it.crouch = !!this.crouchHeld;
    const armed = p.weapon && p.weapon.def.gun;
    it.face = armed || p.anim.action || p.guardT > 0 || this.firstPerson ? this.camYaw : null;
    p.aimPitch = armed ? this.camPitch : 0;
    p.lookYaw = clamp(wrapAngle(this.camYaw - p.yaw), -1.2, 1.2);
    p.lookPitch = this.camPitch;
    if (p.state === ST.RAGDOLL && p.h.alive && p.h.conscious && !p.h.canStand) {
      const m = Math.hypot(it.mx, it.mz);
      p.crawlDir = m > 0.3 ? [it.mx / m, it.mz / m] : null;
    } else p.crawlDir = null;
  }

  /** At the wheel: the pedals, the steering, the handbrake, the horn, the door. */
  _drive(dt, lx, ly) {
    const inp = this.input, p = this.player, car = p.car, it = p.intent;
    it.mx = 0; it.mz = 0; it.jump = false; it.crouch = false; this.crouchHeld = false;
    if (car.heli) { this._pilot(dt); return; }
    // an armed one: its gun goes where you look; FIRE fires it, and the second button a tank's machine gun
    const armed = !!car.turretCfg && car.seats[0] === p;
    car.fireMain = armed && !!inp.down.attack; car.fireAlt = armed && !!inp.down.alt;
    const mx = inp.move.x, my = inp.move.y;
    car.gas = inp.down.gas ? 1 : Math.max(0, my);
    car.brake = inp.down.brake ? 1 : Math.max(0, -my);
    car.steerIn = clamp(mx + (inp.down.steerR ? 1 : 0) - (inp.down.steerL ? 1 : 0), -1, 1);
    car.hand = inp.down.hand || inp.down.jump ? 1 : 0;
    if ((inp.pressed.horn || inp.pressed.holster) && this.traffic) { this.traffic._honk(car); if (car.kind === 'police') car.siren = !car.siren; }
    if (inp.pressed.use && this.traffic) { this.traffic.exit(p); inp.pressed.use = false; return; }
    // the view swings round behind the car again when it is not being looked about with (not when it is what you aim)
    if (Math.abs(lx) + Math.abs(ly) > 1e-5) this.lookIdle = 0; else this.lookIdle = (this.lookIdle || 0) + dt;
    const sp = Math.hypot(car.vx, car.vz);
    const gunOut = !!(p.weapon && p.weapon.def.gun && !car.heli);
    if (!armed && !gunOut && this.lookIdle > 1.1 && (sp > 1.5 || this.lookIdle > 3)) {
      const want = car.reversing && sp > 1 ? car.yaw : car.yaw;
      this.camYaw = dampAngle(this.camYaw, want, 2.6, dt);
      if (!this.firstPerson) this.camPitch = damp(this.camPitch, -0.2, 2, dt);
    }
    p.lookYaw = clamp(wrapAngle(this.camYaw - p.yaw), -1.2, 1.2);
    p.lookPitch = clamp(this.camPitch, -0.5, 0.4);
    p.aimPitch = 0;
  }

  /** At a helicopter's controls: the stick (and the pedals) fly it, UP and DOWN take it up and down, FIRE and MISSILES. */
  _pilot(dt) {
    const inp = this.input, p = this.player, hl = p.car, C = hl.ctl;
    C.fwd = clamp(inp.move.y + (inp.down.gas ? 1 : 0) - (inp.down.brake ? 1 : 0), -1, 1);
    C.turn = clamp(inp.move.x + (inp.down.steerR ? 1 : 0) - (inp.down.steerL ? 1 : 0), -1, 1);
    C.lift = (inp.down.jump ? 1 : 0) - (inp.down.crouch ? 1 : 0);
    C.fire = !!inp.down.attack; C.alt = !!inp.down.alt;
    if (inp.pressed.use) { this.air.getOut(p); inp.pressed.use = false; return; }
    p.lookYaw = clamp(wrapAngle(this.camYaw - p.yaw), -1.2, 1.2);
    p.lookPitch = clamp(this.camPitch, -0.5, 0.4);
    p.aimPitch = 0;
  }

  _camera(dt) {
    const p = this.player, cam = this.camera;
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const dx = Math.sin(this.camYaw) * cp, dy = sp, dz = Math.cos(this.camYaw) * cp;
    const rx = -Math.cos(this.camYaw), rz = Math.sin(this.camYaw);
    const chest = p.bodies[P.CHEST], head = p.bodies[P.HEAD];
    const first = this.firstPerson && p.state !== ST.RAGDOLL && p.attached[P.HEAD];
    let tx, ty, tz;
    if (first) {
      head.toWorld(0, 0.05 * p.scale, 0.06 * p.scale, _v);
      tx = _v[0]; ty = _v[1]; tz = _v[2];
      this.pivot.set(tx, ty, tz);
      this.camPos.set(tx, ty, tz);
    } else if (p.car) {
      // behind the car, over its roof, looking past it
      const car = p.car;
      // (higher over, and further back from, the big ones: a truck, a tank, a helicopter)
      const big = car.heli ? 1.7 : car.kind === 'tank' ? 1.15 : car.kind === 'armytruck' ? 0.8 : 0;
      tx = car.x; ty = car.y + 1.5 + big * 0.8; tz = car.z;
      const k = 1 - Math.exp(-dt * 12);
      this.pivot.x += (tx - this.pivot.x) * k; this.pivot.y += (ty - this.pivot.y) * k; this.pivot.z += (tz - this.pivot.z) * k;
      let dist = 6.4 + big * 3 + Math.min(2.5, Math.abs(car.speed) * 0.05);
      const hit = this.world.rayWorld(this.pivot.x, this.pivot.y, this.pivot.z, -dx, -dy, -dz, dist + 0.3);
      if (hit >= 0) dist = Math.max(1.2, hit - 0.3);
      this.camDistNow = damp(this.camDistNow ?? dist, dist, dist < (this.camDistNow ?? dist) ? 30 : 4, dt);
      this.camPos.set(this.pivot.x - dx * this.camDistNow, this.pivot.y - dy * this.camDistNow, this.pivot.z - dz * this.camDistNow);
      const gy = groundHeight(this.camPos.x, this.camPos.z) + 0.3;
      if (this.camPos.y < gy) this.camPos.y = gy;
    } else {
      const down = p.state === ST.RAGDOLL;
      tx = chest.px; tz = chest.pz;
      ty = down ? chest.py + 0.55 : p.y + (p.crouching ? 1.2 : 1.56) * p.scale;
      const k = 1 - Math.exp(-dt * (down ? 6 : 16));
      this.pivot.x += (tx - this.pivot.x) * k; this.pivot.y += (ty - this.pivot.y) * k; this.pivot.z += (tz - this.pivot.z) * k;
      const ak = this.aimK, side = 0.42 + 0.28 * ak, ox = this.pivot.x + rx * side, oy = this.pivot.y + 0.12 + 0.06 * ak, oz = this.pivot.z + rz * side;
      let dist = this.camDist + (1.7 - this.camDist) * ak;
      // nothing solid between the shoulder and the lens
      const hit = this.world.rayWorld(ox, oy, oz, -dx, -dy, -dz, dist + 0.3);
      if (hit >= 0) dist = Math.max(0.35, hit - 0.25);
      for (const o of this.props) {
        if (!o.solid) continue;
        if (o.vox) { const t = o.vox.ray(ox, oy, oz, -dx, -dy, -dz, dist + 0.3); if (t >= 0) dist = Math.max(0.35, t - 0.25); continue; }
        const b = o.body, ex = b.px - ox, ey = b.py - oy, ez = b.pz - oz;
        const t = -(ex * dx + ey * dy + ez * dz);
        if (t > 0 && t < dist && (ex + dx * t) ** 2 + (ey + dy * t) ** 2 + (ez + dz * t) ** 2 < 0.36) dist = Math.max(0.35, t - 0.5);
      }
      this.camDistNow = damp(this.camDistNow ?? dist, dist, dist < (this.camDistNow ?? dist) ? 30 : 6, dt);
      this.camPos.set(ox - dx * this.camDistNow, oy - dy * this.camDistNow, oz - dz * this.camDistNow);
      const gy = groundHeight(this.camPos.x, this.camPos.z) + 0.18;
      if (this.camPos.y < gy) this.camPos.y = gy;
    }
    // looking through a scope: from your eye, a little ahead of it (past the hands and the gun, which are not drawn)
    if (this.scopeK > 0.01 && !p.car && p.attached[P.HEAD]) {
      head.toWorld(0, 0.05 * p.scale, 0.06 * p.scale, _v);
      let ahead = 0.75;
      const hit = this.world.rayWorld(_v[0], _v[1], _v[2], dx, dy, dz, ahead + 0.12);
      if (hit >= 0) ahead = Math.max(0, hit - 0.12);
      const k = clamp01(this.scopeK * 1.6 - 0.3);
      this.camPos.set(lerp(this.camPos.x, _v[0] + dx * ahead, k), lerp(this.camPos.y, _v[1] + dy * ahead, k), lerp(this.camPos.z, _v[2] + dz * ahead, k));
    }
    // zoomed in while aiming; through a scope, as far as its power
    const sk = this.scopeK;
    const fov = (this.baseFov || cam.fov) / ((1 + 0.5 * this.aimK) * (1 - sk) + this._zoom * sk);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    this.shake = Math.max(0, this.shake - dt * 3.2);
    const sh = this.shake * this.shake * 0.05;
    cam.position.set(this.camPos.x + rand(-sh, sh), this.camPos.y + rand(-sh, sh), this.camPos.z + rand(-sh, sh));
    // dizzy: the picture tilts and drifts, slowly, never quite still
    const dzz = p.h.alive ? p.h.dizziness / 100 : 0, t = this.time;
    const roll = dzz * (Math.sin(t * 0.73) * 0.07 + Math.sin(t * 1.91) * 0.025);
    const drift = dzz * (Math.sin(t * 0.51 + 1.3) * 0.035 + Math.sin(t * 1.37) * 0.012);
    cam.rotation.set(this.camPitch + rand(-sh, sh) * 0.6 + drift, this.camYaw + Math.PI + dzz * Math.sin(t * 0.41 + 0.7) * 0.03, roll);
    this.camX = this.camPos.x; this.camZ = this.camPos.z;
    const a = this.aim;
    a.ox = cam.position.x; a.oy = cam.position.y; a.oz = cam.position.z; a.dx = dx; a.dy = dy; a.dz = dz;

    this.city.sky.position.copy(cam.position);
    if (this.shadows) {
      // the patch of city the sun casts shadows on follows the player
      const sx = Math.round(p.x / 2) * 2, sz = Math.round(p.z / 2) * 2;
      const at = this.daylight ? this.daylight.sunAt : [30, 55, 18];
      this.sun.position.set(sx + at[0], at[1], sz + at[2]);
      this.sun.target.position.set(sx, 0, sz);
    }
  }

  /** Soft shadows under people and cars when real ones are off, and the doctor's ring. */
  _underlay() {
    const u = this.under;
    let n = 0;
    if (!this.shadows) {
      for (const h of this.humans) {
        if (n >= u.capacity - 2) break;
        const b = h.bodies[P.PELVIS];
        if (h.gone[P.PELVIS]) continue;
        const gy = groundHeight(b.px, b.pz);
        const lift = clamp01((b.py - gy) / 2.5);
        const lying = h.state === ST.RAGDOLL;
        const s = (lying ? 1.5 : 0.95) * (1 + lift * 0.6);
        u.flat(n, b.px, gy + 0.011, b.pz, s, s, 0);
        u.uvRect(n, SHADOW_UV[0], SHADOW_UV[1], SHADOW_UV[2], SHADOW_UV[3]);
        u.tint(n, 1, 1, 1, 0.75 * (1 - lift * 0.7));
        n++;
      }
      if (this.traffic) for (const c of this.traffic.cars) {
        if (n >= u.capacity - 2) break;
        u.flat(n, c.x, 0.011, c.z, 2.9, 5.6, -c.yaw);
        u.uvRect(n, SHADOW_UV[0], SHADOW_UV[1], SHADOW_UV[2], SHADOW_UV[3]);
        u.tint(n, 1, 1, 1, 0.8);
        n++;
      }
      for (const o of this.props) {
        if (n >= u.capacity - 2 || o.kind !== 'crate') continue;
        const b = o.body, gy = groundHeight(b.px, b.pz);
        if (b.py - gy > 3) continue;
        u.flat(n, b.px, gy + 0.011, b.pz, 1.5, 1.5, 0);
        u.uvRect(n, SHADOW_UV[0], SHADOW_UV[1], SHADOW_UV[2], SHADOW_UV[3]);
        u.tint(n, 1, 1, 1, 0.6);
        n++;
      }
    }
    const sel = this.doctor ? this.selected : null;
    if (sel && !sel.removed) {
      const b = sel.bodies[sel.gone[P.PELVIS] ? P.CHEST : P.PELVIS];
      const gy = groundHeight(b.px, b.pz);
      const s = 1.5 + Math.sin(this.time * 4) * 0.08;
      u.flat(n, b.px, gy + 0.03, b.pz, s, s, this.time * 0.8);
      u.uvRect(n, RING_UV[0], RING_UV[1], RING_UV[2], RING_UV[3]);
      u.tint(n, 1, 1, 1, 0.95);
      n++;
    }
    for (let i = n; i < u.count; i++) u.hide(i);
    u.count = Math.max(u.count, n);
  }

  /* --------------------------------- queries ------------------------------ */

  /**
   * The first person a ray meets. Returns { human, part, t, lp, ln, exit } or
   * null. `skip` is someone to ignore; `grow` fattens every part a little.
   */
  rayPeople(ox, oy, oz, dx, dy, dz, maxT, skip = null, grow = 0, out = null) {
    let best = null, bt = maxT;
    const tmp = this._rb || (this._rb = [0, 0, 0, 0, 0, 0, 0]);
    for (const h of this.humans) {
      if (h === skip || h.removed) continue;
      // a quick rejection against a ball round the whole person
      const c = h.bodies[P.CHEST];
      const ex = c.px - ox, ey = c.py - oy, ez = c.pz - oz;
      const t0 = ex * dx + ey * dy + ez * dz;
      const d2 = ex * ex + ey * ey + ez * ez - t0 * t0;
      if (t0 < -2 || t0 > bt + 2 || (d2 > 5.5 && h.pieces.length === 0)) continue;
      for (let i = 0; i < h.bodies.length; i++) {
        if (h.gone[i]) continue;
        const b = h.bodies[i];
        const t = rayBodyLocal(b, ox, oy, oz, dx, dy, dz, bt, tmp, grow);
        if (t < 0 || t >= bt) continue;
        bt = t;
        best = best || {};
        best.human = h; best.part = i; best.t = t;
        best.lp = [tmp[0], tmp[1], tmp[2]]; best.ln = [tmp[3], tmp[4], tmp[5]]; best.exit = tmp[6];
      }
    }
    return best;
  }

  /** Who is under a point on the screen, for the doctor. */
  pick(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1, ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    const v = new THREE.Vector3(nx, ny, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    const o = this.camera.position;
    const wall = this.world.rayWorld(o.x, o.y, o.z, v.x, v.y, v.z, 120);
    const far = wall >= 0 ? wall + 0.3 : 120;
    // your own back is always in the way in third person: anyone else under the finger comes first
    let hit = this.rayPeople(o.x, o.y, o.z, v.x, v.y, v.z, far, this.player, 0.09);
    if (!hit && !this.firstPerson) hit = this.rayPeople(o.x, o.y, o.z, v.x, v.y, v.z, far, null, 0.09);
    return hit ? hit.human : null;
  }

  /** Projects a world point to the screen, in CSS pixels; z > 1 means behind the camera. */
  toScreen(x, y, z, out) {
    const v = this._sv || (this._sv = new THREE.Vector3());
    v.set(x, y, z).project(this.camera);
    out[0] = (v.x * 0.5 + 0.5) * this.width; out[1] = (-v.y * 0.5 + 0.5) * this.height; out[2] = v.z;
    return out;
  }

  /* ------------------------- things the sandbox can do ---------------------- */

  cleanUp(what) {
    if (what === 'blood' || what === 'all') this.gore.clean();
    if (what === 'bodies' || what === 'all') {
      // (the bots are players: the dead ones' bodies go, the bots themselves stay)
      for (const h of this.humans.slice()) if (!h.isPlayer && !h.puppet && !(h.bot && h.h.alive) && (!h.h.alive || what === 'all')) this.removeHuman(h);
      for (const h of this.humans) for (const pc of h.pieces.slice()) h.dropPiece(pc.island);
      this.pieces.length = 0;
    }
    if (what === 'cars' || what === 'all') this.traffic?.clearCars();
    if (what === 'things' || what === 'all') {
      this.ropes.clear();
      this.fire.clear();
      this.frost.clear();
      this.arrows.clear();
      this.grenades.clear();
      this.power.clear();
      for (const o of this.props.slice()) this.removeProp(o);
      this.voxels.clear();
    }
  }

  /** Puts the player back together where they stand, or at the start. */
  respawn(home = false) {
    const old = this.player, sp = this.city.spawn;
    const x = home ? sp.x : clamp(old.x, -LIMIT + 2, LIMIT - 2), z = home ? sp.z : clamp(old.z, -LIMIT + 2, LIMIT - 2);
    if (old.cuffed) this.weapons?.uncuff(old, null);
    this.grab.clear();
    this.weapons?.dropFrom(old, true);
    const i = this.humans.indexOf(old);
    old.remove();
    this.pieces = this.pieces.filter((pc) => pc.human !== old);
    const p = this.player = new Human(this, playerLook(this.lookSeed || 0, this.playerName || ''), x, z, this.camYaw, { player: true });
    this.humans[i] = p;
    if (this.selected === old) this.selected = p;
    this.weapons?.onRespawn(old, p);
    this.powers?.onRespawn();
    this.minds?.playerChanged(old, p);
    this.police?.reset();
    this.mp?.reapply();
    return p;
  }
}

/* a ray against one body's box: like physics/world rayBody, inlined to avoid a second import cycle */
function rayBodyLocal(b, ox, oy, oz, dx, dy, dz, maxT, out, grow) {
  b.toLocal(ox, oy, oz, _v);
  b.dirToLocal(dx, dy, dz, _n);
  const lox = _v[0], loy = _v[1], loz = _v[2], ldx = _n[0], ldy = _n[1], ldz = _n[2];
  const hx = b.hx + grow, hy = b.hy + grow, hz = b.hz + grow;
  const ix = 1 / (ldx || 1e-12), iy = 1 / (ldy || 1e-12), iz = 1 / (ldz || 1e-12);
  let t1 = (-hx - lox) * ix, t2 = (hx - lox) * ix;
  let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2), axis = 0;
  t1 = (-hy - loy) * iy; t2 = (hy - loy) * iy;
  let a = Math.min(t1, t2), c = Math.max(t1, t2);
  if (a > tmin) { tmin = a; axis = 1; } if (c < tmax) tmax = c;
  t1 = (-hz - loz) * iz; t2 = (hz - loz) * iz;
  a = Math.min(t1, t2); c = Math.max(t1, t2);
  if (a > tmin) { tmin = a; axis = 2; } if (c < tmax) tmax = c;
  if (tmax < 0 || tmin > tmax || tmin > maxT) return -1;
  const t = tmin < 0 ? 0 : tmin;
  out[0] = lox + ldx * t; out[1] = loy + ldy * t; out[2] = loz + ldz * t;
  out[3] = axis === 0 ? (ldx > 0 ? -1 : 1) : 0;
  out[4] = axis === 1 ? (ldy > 0 ? -1 : 1) : 0;
  out[5] = axis === 2 ? (ldz > 0 ? -1 : 1) : 0;
  out[6] = tmax - t;
  return t;
}
