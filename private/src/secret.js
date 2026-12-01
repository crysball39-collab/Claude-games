/* =============================================================================
   The secret behind the 07 gate.

   A codepad sits beside the big hangar gate marked 07. Shoot it 25 times with
   any gun and it blows out: the gate rolls up, the waves stop, and the dark
   doorway leads somewhere else - a brown dirt trail between the trees, in
   rain and thunder.

   Down the trail is a big clearing where the path splits around a small
   circle and joins up again. Cut-down aspen trees stand around it, their pale
   bark covered in black eye markings, and in the circle one aspen log lies
   next to a lamppost. Walk to the door on the far side and the log wakes:
   vines wrap it, it stands up on two vine legs, with a vine for one arm and a
   small log on vines for the other, and it chases you through eight rooms
   full of things to dodge, to its own music.

   After the eighth room you jump a broken bridge; it jumps after you and
   falls. Further on, a white, glitching light shaped like a door gives 1000
   coins and takes you back to the arena, where the waves start again.

   The whole place is built when the game starts, far past the arena where
   the fog hides it, and stays hidden until it is needed.
   ========================================================================== */
import * as THREE from 'three';
import { rand, clamp, lerp, seeded } from './util.js';
import { tiledBox, MeshBucket } from './voxel.js';
import { canvasTexture, shade } from './textures.js';
import { raycastWorld } from './map.js';
import { drawText, measure } from './pixelfont.js';
import { accounts } from './accounts.js';
import { ChaseMusic } from './music.js';
import { RUN } from './player.js';

const OZ = -600;                             // the secret is built here, far past the arena
const TRAIL_END = -60;                       // local z; going forward is -z
const CLEAR_END = -100;                      // the far side of the clearing, with the door
const ISLAND = { x: 0, z: -78, r: 3.1 };     // the circle the path splits around
const LAMP = { x: 1.6, z: -78 };             // the lamppost in the circle
const ROOM_LEN = 24, ROOMS = 8;
const ROOM0 = CLEAR_END;                     // room i (0-7) runs from ROOM0 - i * ROOM_LEN to the next
const LEDGE = ROOM0 - ROOMS * ROOM_LEN;      // -292: the end of room 8
const PIT0 = LEDGE - 8, PIT1 = PIT0 - 10;    // the chasm: -300 to -310
const WHITE_DOOR = PIT1 - 26;                // -336
const CODE_HITS = 25;
const HALF = 4.5;                            // half the width of the trail and the rooms
const FOG = 0x0c121c;
const HEMI = 1.1, MOON = 0.35;               // how bright it is out there
const LOG_H = 2.4, LEG = 0.5, HIP_Y = 1.5;   // the monster: its log, each vine leg segment, its hips
const PAD_X = 7.25;

const W = (z) => OZ + z;                     // local z to world z
const ease = (k) => k * k * (3 - 2 * k);

export class Secret {
  constructor({ scene, camera, map, player, weapons, gadgets, zombies, arena, hud, effects, sound }) {
    Object.assign(this, { scene, camera, map, player, weapons, gadgets, zombies, arena, hud, effects, sound });
    // where things are (for the tests)
    this.OZ = OZ;
    this.Z = { TRAIL_END, CLEAR_END, ISLAND: ISLAND.z, ROOM0, ROOM_LEN, ROOMS, LEDGE, PIT0, PIT1, WHITE_DOOR };
    this.music = new ChaseMusic(sound);
    this.noInput = { move: { x: 0, y: 0 }, edges: new Set(), fireHeld: false, jumpHeld: false, aimHeld: false, touch: false };
    this.timers = [];
    this.inWorld = false;
    this._bg = new THREE.Color();
    this._flashCol = new THREE.Color(0x9aacd0);
    this._textures();
    this._materials();
    this._buildGateSide();
    this._buildLevel();
    this._buildMonster();
    this._buildRain();
    // the lamppost's light, only switched on while you are out there
    this.lampLight = new THREE.PointLight(0xffc070, 0, 16, 1.2);
    this.lampLight.position.set(LAMP.x - 0.44, 2.9, W(LAMP.z));
    this.lampLight.visible = false;
    scene.add(this.lampLight);
    this.reset();
  }

  /** Back to how a new game starts: the gate shut, the codepad whole, nothing of the secret showing. */
  reset() {
    this.timers = [];
    this._leaveWorld();
    this.state = 'idle';
    this.hits = 0;
    this.hitIds = new Set();
    this.done = false;
    this.locked = false;
    this.padShake = 0;
    this.gateT = null;
    this.weapons.hidden = false;
    this.weapons.zoomFov = null;
    this.hud.letterbox(false);
    this.hud.secretMode(null);
    this.hud.fade(0, 0.01);
    this.music.stop();
    this.musicPaused = false;
    this.codeMesh.visible = true;
    this.codeMesh.position.x = PAD_X;
    this.brokenPad.visible = false;
    this.codeLed.material.color.setHex(0xff3020);
    this.codeGlow.material.color.setHex(0xff3020);
    this._setGate(0);
    this.gateDark.visible = false;
    this._gateColliders(false);
    if (!this.map.colliders.includes(this.codeCollider)) this.map.colliders.push(this.codeCollider);
    this._resetLevel();
  }

  /** Runs `fn` after `sec` seconds of game time. */
  after(sec, fn) { this.timers.push({ t: sec, fn }); }

  /* =============================== the arena side =============================== */

  _buildGateSide() {
    const M = this.mat, root = this.map.root, gz = this.map.gate.z;
    // the codepad, on the hangar wall to the right of the gate
    this.codeMesh = new THREE.Group();
    this.codeMesh.position.set(PAD_X, 1.6, gz + 0.07);
    this.codeMesh.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.85, 0.12), [M.padSide, M.padSide, M.padSide, M.padSide, M.pad, M.padSide]));
    this.codeLed = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.02), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    this.codeLed.position.set(0, 0.3, 0.065);
    // a slow red pulse, to catch the eye of anyone near the gate
    this.codeGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: 0xff3020, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.codeGlow.scale.set(0.9, 0.9, 1);
    this.codeGlow.position.set(0, 0.3, 0.12);
    this.codeMesh.add(this.codeLed, this.codeGlow);
    root.add(this.codeMesh);
    // what is left of it once it is shot out
    this.brokenPad = new THREE.Group();
    this.brokenPad.position.copy(this.codeMesh.position);
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.85, 0.05), [M.padSide, M.padSide, M.padSide, M.padSide, M.padBroken, M.padSide]);
    shell.position.z = -0.035;
    this.brokenPad.add(shell);
    [[-0.1, 0xd23a2c, -0.25], [0.05, 0x4fa8ff, 0.1], [0.14, 0xffd23f, 0.3]].forEach(([x, c, rz]) => {
      const wire = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.3, 0.025), new THREE.MeshLambertMaterial({ color: c }));
      wire.position.set(x, -0.5, 0.01);
      wire.rotation.z = rz;
      this.brokenPad.add(wire);
    });
    root.add(this.brokenPad);
    this.codeCollider = { minX: PAD_X - 0.3, maxX: PAD_X + 0.3, minY: 1.17, top: 2.03, minZ: gz - 0.01, maxZ: gz + 0.13, kind: 'codepad' };
    // the dark behind the gate: a black opening over the wall, and a black room to walk into
    this.gateDark = new THREE.Group();
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(12, 5.4), new THREE.MeshBasicMaterial({ color: 0x020305 }));
    hole.position.set(0, 2.7, gz + 0.012);
    const inside = new THREE.Mesh(new THREE.BoxGeometry(11.9, 5.35, 4.3), new THREE.MeshBasicMaterial({ color: 0x020305, side: THREE.BackSide }));
    inside.position.set(0, 2.67, gz - 2.05);
    this.gateDark.add(hole, inside);
    root.add(this.gateDark);
    // the hangar's block, and the pieces it splits into while the gate stands open
    this.hangarCollider = this.map.colliders.find((c) => c.kind === 'hangar');
    const h = this.hangarCollider;
    this.gatePieces = [{ ...h, maxX: -6 }, { ...h, minX: 6 }, { ...h, minX: -6, maxX: 6, maxZ: gz - 4.1 }];
  }

  _gateColliders(open) {
    const cs = this.map.colliders;
    for (const c of [this.hangarCollider, ...this.gatePieces]) {
      const i = cs.indexOf(c);
      if (i >= 0) cs.splice(i, 1);
    }
    if (open) cs.push(...this.gatePieces); else cs.push(this.hangarCollider);
  }

  /** The gate door rolls up into its top: 0 shut, 1 open. */
  _setGate(k) {
    const d = this.map.gate.door, h = this.map.gate.height;
    const s = 1 - 0.95 * k;
    d.scale.y = s;
    d.position.y = h - (h * s) / 2;
  }

  /** Every shot that hits the world comes through here (see Weapons.onWorldHit). */
  onWorldHit(wh, w, id) {
    if (this.state !== 'idle' || this.done || !wh.c || wh.c.kind !== 'codepad') return;
    if (this.hitIds.has(id)) return;
    this.hitIds.add(id);
    this.hits++;
    this.effects.sparks(wh, { x: wh.nx, y: wh.ny, z: wh.nz });
    this.sound.codepadHit(wh, this.hits);
    this.padShake = 0.15;
    // its light goes from red through orange to a sick yellow as it breaks
    const k = this.hits / CODE_HITS;
    this.codeLed.material.color.setRGB(1, 0.2 + k * 0.7, 0.1);
    this.codeGlow.material.color.copy(this.codeLed.material.color);
    if (this.hits >= CODE_HITS) this._breakCodepad();
  }

  _breakCodepad() {
    const p = this.codeMesh.position;
    this.codeMesh.visible = false;
    this.brokenPad.visible = true;
    const i = this.map.colliders.indexOf(this.codeCollider);
    if (i >= 0) this.map.colliders.splice(i, 1);
    this.effects.burst(p, { count: 30, colors: [0xffe9a0, 0x4fa8ff, 0xffffff], additive: true, speed: 6, up: 0.3, gravity: 9, size: 0.05, life: 0.6 });
    this.effects.burst(p, { count: 10, colors: [0x2a2e34, 0x59616d], speed: 3, gravity: 12, size: 0.07, life: 1, bounce: true });
    this.effects.smoke(p, 0.4, 1.4);
    this.effects.lights.flash(p, 0x9fd0ff, 10, 0.2, 8);
    this.effects.shake(0.2);
    this.sound.codepadBreak(p);
    // the waves stop: everything still standing drops where it is
    this.arena.stop();
    for (const z of this.zombies.list) if (z.alive) this.zombies.damage(z, 1e9, { silent: true, dir: { x: 0, z: 1 } });
    this.hud.secretMode('quiet');
    this.state = 'opening';
    this.after(1.2, () => {
      this.gateT = 0;
      this.gateDark.visible = true;
      this.sound.gateRumble({ x: 0, z: this.map.gate.z }, 3.2);
      this.hud.banner('THE 07 GATE IS OPEN', ' ', 3.2, '#c8f070', '#6a8a30', true);
    });
  }

  /* ============================== the secret place ============================== */

  _textures() {
    const T = this.map.textures, rnd = seeded(707);
    const noise = (ctx, w, h, base, amt) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        ctx.fillStyle = shade(base, (rnd() - 0.5) * 2 * amt);
        ctx.fillRect(x, y, 1, 1);
      }
    };
    const dots = (ctx, w, h, n, colors, sw = 1, sh = 1) => {
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = colors[(rnd() * colors.length) | 0];
        ctx.fillRect((rnd() * w) | 0, (rnd() * h) | 0, sw, sh);
      }
    };
    // pale aspen bark with its dark dashes
    const bark = (ctx) => {
      noise(ctx, 32, 64, '#e2ddcf', 0.05);
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = rnd() < 0.7 ? '#55554d' : '#8a877c';
        ctx.fillRect((rnd() * 30) | 0, (rnd() * 64) | 0, 2 + ((rnd() * 3) | 0), 1);
      }
    };
    // the black, almond-shaped eye scars of a cut aspen, each with a pale pupil
    const EYE = ['....XXXXXX....', '..XXXXXXXXXX..', '.XXXXXooXXXXX.', 'XXXXXooooXXXXX', '.XXXXXooXXXXX.', '..XXXXXXXXXX..', '....XXXXXX....'];
    const eye = (ctx, cx, cy) => EYE.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] === '.') continue;
        ctx.fillStyle = row[i] === 'X' ? '#121212' : '#cfcabb';
        ctx.fillRect(cx - 7 + i, cy - 3 + j, 1, 1);
      }
    });
    this.tex = {
      needles: T.needles, bark: T.bark, wood: T.wood, glow: T.glow,
      floor: canvasTexture(32, 32, (ctx) => {
        noise(ctx, 32, 32, '#26301c', 0.12);
        dots(ctx, 32, 32, 26, ['#3a2a1c', '#1c2614', '#34401f'], 2, 1);
      }),
      dirt: canvasTexture(16, 32, (ctx) => {
        noise(ctx, 16, 32, '#6a4a2a', 0.1);
        dots(ctx, 16, 32, 14, ['#8a6a44', '#4a3018', '#5a3c22']);
      }),
      aspen: canvasTexture(32, 64, (ctx) => bark(ctx)),
      aspenEye: canvasTexture(32, 64, (ctx) => { bark(ctx); eye(ctx, 16, 12); eye(ctx, 9, 37); eye(ctx, 23, 54); }),
      rings: canvasTexture(16, 16, (ctx) => {
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const r = Math.hypot(x - 7.5, y - 7.5);
          ctx.fillStyle = r > 7 ? '#d8d2c0' : Math.floor(r) % 2 ? '#c9a46a' : '#b08a52';
          ctx.fillRect(x, y, 1, 1);
        }
      }, { repeat: false }),
      leaves: canvasTexture(16, 16, (ctx) => {
        noise(ctx, 16, 16, '#56662a', 0.18);
        dots(ctx, 16, 16, 8, ['#7a8a34', '#3a4a1a']);
      }),
      hedge: canvasTexture(16, 16, (ctx) => {
        noise(ctx, 16, 16, '#1e3418', 0.18);
        dots(ctx, 16, 16, 10, ['#2e4a22', '#14240f'], 2, 2);
      }),
      door: canvasTexture(16, 32, (ctx) => {
        noise(ctx, 16, 32, '#4a2e18', 0.08);
        for (let x = 0; x < 16; x += 4) { ctx.fillStyle = '#2e1c0e'; ctx.fillRect(x, 0, 1, 32); }
        ctx.fillStyle = '#3a3f47'; ctx.fillRect(0, 6, 16, 2); ctx.fillRect(0, 24, 16, 2);
        ctx.fillStyle = '#8d98a6'; ctx.fillRect(12, 15, 2, 3);
      }, { repeat: false }),
      mud: canvasTexture(16, 16, (ctx) => {
        noise(ctx, 16, 16, '#3a2614', 0.12);
        dots(ctx, 16, 16, 7, ['#1e140a', '#24180c'], 3, 2);
        dots(ctx, 16, 16, 6, ['#6a7a8a', '#8a9aa8'], 2, 1);
      }),
      thorns: canvasTexture(16, 16, (ctx) => {
        noise(ctx, 16, 16, '#1a2a10', 0.2);
        dots(ctx, 16, 16, 14, ['#c8382b', '#3a5a20', '#d8d0b0']);
      }),
      rock: canvasTexture(16, 16, (ctx) => { noise(ctx, 16, 16, '#3a3d42', 0.15); }),
      pad: canvasTexture(16, 24, (ctx) => {
        ctx.fillStyle = '#2a2e34'; ctx.fillRect(0, 0, 16, 24);
        ctx.fillStyle = '#16181b'; ctx.fillRect(2, 2, 12, 5);
        for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
          ctx.fillStyle = '#8d98a6'; ctx.fillRect(2 + c * 4, 9 + r * 4, 3, 3);
          ctx.fillStyle = '#c7d0da'; ctx.fillRect(2 + c * 4, 9 + r * 4, 3, 1);
        }
      }, { repeat: false }),
      padBroken: canvasTexture(16, 24, (ctx) => {
        noise(ctx, 16, 24, '#16181b', 0.2);
        ctx.fillStyle = '#5a3a1a'; ctx.fillRect(3, 5, 10, 12);
        ctx.fillStyle = '#0a0a0a'; ctx.fillRect(5, 8, 6, 7);
        dots(ctx, 16, 24, 6, ['#8d98a6', '#c7d0da']);
      }, { repeat: false }),
    };
    // the room numbers over the doorways of the chase
    this.signTex = [];
    for (let i = 1; i <= ROOMS; i++) {
      const text = '0' + i;
      this.signTex.push(canvasTexture(measure(text) + 4, 11, (ctx, w, h) => {
        ctx.fillStyle = '#1a1410'; ctx.fillRect(0, 0, w, h);
        drawText(ctx, text, 2, 2, 1, '#e8e2cc');
      }, { repeat: false }));
    }
  }

  _materials() {
    const t = this.tex;
    const lam = (map, extra = {}) => new THREE.MeshLambertMaterial({ map, ...extra });
    const onTop = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 };
    this.mat = {
      floor: lam(t.floor), dirt: lam(t.dirt, onTop), mud: lam(t.mud, onTop),
      aspen: lam(t.aspen), aspenEye: lam(t.aspenEye), rings: lam(t.rings), leaves: lam(t.leaves),
      needles: lam(t.needles), bark: lam(t.bark), hedge: lam(t.hedge), wood: lam(t.wood), door: lam(t.door),
      thorns: lam(t.thorns), pit: lam(t.rock, { side: THREE.BackSide, color: 0x5a5a5a }), rock: lam(t.rock),
      metal: new THREE.MeshLambertMaterial({ color: 0x2a2e34 }),
      vine: new THREE.MeshLambertMaterial({ color: 0x3f6a26 }), vineDark: new THREE.MeshLambertMaterial({ color: 0x2a4a1a }),
      lampHead: new THREE.MeshBasicMaterial({ color: 0xffd890 }), lantern: new THREE.MeshBasicMaterial({ color: 0xffc070 }),
      black: new THREE.MeshBasicMaterial({ color: 0x0a0a0a }), eyeLight: new THREE.MeshBasicMaterial({ color: 0xe8f0ff }),
      pad: new THREE.MeshBasicMaterial({ map: t.pad, color: 0xb8c0c8 }), padSide: new THREE.MeshLambertMaterial({ color: 0x3a3f47 }), padBroken: lam(t.padBroken),
    };
  }

  /** Everything past the gate, built under one group at OZ and hidden until it is needed. */
  _buildLevel() {
    const M = this.mat, rnd = seeded(31);
    const root = this.root = new THREE.Group();
    root.position.z = OZ;
    root.visible = false;
    this.scene.add(root);
    const B = new MeshBucket();
    const cols = this.levelColliders = [];
    // a collider in local coordinates (its z is turned into world z)
    const col = (minX, maxX, z0, z1, top, kind = 'wall') => {
      const c = { minX, maxX, minZ: W(Math.min(z0, z1)), maxZ: W(Math.max(z0, z1)), top, kind };
      cols.push(c);
      return c;
    };
    this.level = {
      colliders: cols,
      box: { minX: -16, maxX: 16, minZ: W(WHITE_DOOR - 8), maxZ: W(2) },
      raycast: (o, d, max) => raycastWorld(cols, o, d, max),
      bounds: 999,
    };

    /* ------------------------------- the ground -------------------------------- */
    const ground = (z0, z1, w = 70) => {
      const len = z0 - z1;
      const geo = new THREE.PlaneGeometry(w, len);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 2, uv.getY(i) * len / 2);
      const g = new THREE.Mesh(geo, M.floor);
      g.rotation.x = -Math.PI / 2;
      g.position.set(0, 0, (z0 + z1) / 2);
      root.add(g);
    };
    ground(12, PIT0);
    ground(PIT1, WHITE_DOOR - 20);

    /* --------------------------------- trees ----------------------------------- */
    const pine = (x, z, s) => {
      B.box(tiledBox(0.5 * s, 2.4 * s, 0.5 * s, 0.5), x, 1.2 * s, z, 'bark');
      [3.4, 2.6, 1.7].forEach((w, k) => B.box(tiledBox(w * s, 1.5 * s, w * s, 1), x, (2.4 + k * 1.4 + 0.75) * s, z, 'needles'));
    };
    const aspenTree = (x, z, s) => {
      B.box(tiledBox(0.42 * s, 6.5 * s, 0.42 * s, 0.5, 1), x, 3.25 * s, z, 'aspen');
      B.box(tiledBox(2.4 * s, 1.6 * s, 2.4 * s, 1), x, 6.6 * s, z, 'leaves');
      B.box(tiledBox(1.6 * s, 1.1 * s, 1.6 * s, 1), x + 0.3 * s, 7.7 * s, z - 0.2 * s, 'leaves');
    };
    const tree = (x, z) => (rnd() < 0.45 ? aspenTree : pine)(x, z, 0.8 + rnd() * 0.5);
    const overPit = (z) => z < PIT0 + 1.5 && z > PIT1 - 1.5;
    // along the trail, both sides, three rows deep
    for (let z = 4; z > TRAIL_END - 2; z -= 2.4) {
      for (const side of [-1, 1]) {
        for (let row = 0; row < 3; row++) tree(side * (HALF + 1.2 + row * 3 + rnd() * 1.5), z + rnd() * 1.6);
      }
    }
    for (let x = -12; x <= 12; x += 3) tree(x + rnd(), 5 + rnd() * 2);
    // all round the clearing
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2;
      const x = Math.cos(a) * (17.5 + rnd() * 4), z = -80 + Math.sin(a) * (22 + rnd() * 4);
      if (Math.abs(x) < HALF + 1 && (z > -62 || z < -98)) continue;
      tree(x, z);
    }
    // behind the walls of the rooms, and along the way to the end
    for (let z = ROOM0; z > WHITE_DOOR - 10; z -= 3) {
      for (const side of [-1, 1]) {
        const zz = z + rnd() * 2;
        if (!overPit(zz)) tree(side * (HALF + 2.5 + rnd() * 2.5), zz);
      }
    }
    for (let z = LEDGE; z > WHITE_DOOR - 6; z -= 2.2) {
      for (const side of [-1, 1]) {
        const zz = z + rnd();
        if (!overPit(zz)) tree(side * (HALF + 0.9 + rnd() * 1.2), zz);
      }
    }

    /* ------------------------------- the trail --------------------------------- */
    const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
    const strip = (x0, z0, x1, z1, w = 2.6) => {
      const len = Math.hypot(x1 - x0, z1 - z0) + 0.3;
      const geo = new THREE.PlaneGeometry(w, len);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 2, uv.getY(i) * len / 4);
      _e.set(-Math.PI / 2, Math.atan2(x0 - x1, z0 - z1), 0, 'YXZ');
      B.add(geo, new THREE.Matrix4().compose(_p.set((x0 + x1) / 2, 0.02, (z0 + z1) / 2), _q.setFromEuler(_e), _s), 'dirt');
    };
    let px = 0, pz = 2;
    for (let z = -3; z >= TRAIL_END; z -= 5) {
      const nx = Math.sin(z * 0.09) * 1.1;
      strip(px, pz, nx, z);
      px = nx; pz = z;
    }
    col(-HALF - 1, -HALF, 2, TRAIL_END, 6);
    col(HALF, HALF + 1, 2, TRAIL_END, 6);
    col(-HALF, HALF, 2, 3, 6);

    /* ------------------------------- the clearing ------------------------------ */
    // the path splits round the circle and joins up again on the other side
    const ringR = ISLAND.r + 1.6;
    strip(px, pz, 0, ISLAND.z + ringR);
    const segs = 20;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      strip(Math.cos(a0) * ringR, ISLAND.z + Math.sin(a0) * ringR, Math.cos(a1) * ringR, ISLAND.z + Math.sin(a1) * ringR, 2.2);
    }
    strip(0, ISLAND.z - ringR, 0, CLEAR_END + 0.5);
    col(-16, -15, TRAIL_END, CLEAR_END, 6);
    col(15, 16, TRAIL_END, CLEAR_END, 6);
    col(-15, -HALF, TRAIL_END, TRAIL_END + 1, 6);
    col(HALF, 15, TRAIL_END, TRAIL_END + 1, 6);
    // cut-down aspens all round, every one with the eyes on it
    const EYED = ['aspenEye', 'aspenEye', 'rings', null, 'aspenEye', 'aspenEye'];
    const stump = (x, z, h) => {
      B.box(tiledBox(0.55, h, 0.55, 0.55, 1.1), x, h / 2, z, EYED, rnd() * 1.5);
      col(x - 0.37, x + 0.37, z - 0.37, z + 0.37, h, 'stump');
    };
    const felled = (x, z, len, ry) => {
      const m = new THREE.Matrix4().makeRotationY(ry);
      m.setPosition(x, 0.25, z);
      B.add(tiledBox(0.5, 0.5, len, 0.5, 1), m, ['aspenEye', 'aspenEye', 'aspenEye', null, 'rings', 'rings']);
      const hx = Math.abs(Math.sin(ry)) * len / 2 + 0.25, hz = Math.abs(Math.cos(ry)) * len / 2 + 0.25;
      col(x - hx, x + hx, z - hz, z + hz, 0.5, 'log');
    };
    for (const [x, z, h] of [[-9, -66, 0.8], [-11.5, -74, 0.55], [-8, -88, 1.0], [-12, -94, 0.6], [9, -64, 0.7], [11.8, -72, 1.0],
      [8.5, -86, 0.55], [12, -95, 0.85], [-5.5, -70, 0.5], [6, -92, 0.6], [-13, -64, 1.1], [13, -84, 0.7], [-6.5, -84, 0.75], [6.8, -68, 0.9]]) {
      stump(x, z, h);
    }
    felled(-11, -81, 3.6, 0.4);
    felled(10.5, -79, 3.2, -0.3);
    felled(-6, -97, 2.8, 1.4);
    // the lamppost in the circle; the log lying beside it is the monster, built later
    const lx = LAMP.x, lz = LAMP.z;
    B.box(new THREE.BoxGeometry(0.16, 3.4, 0.16), lx, 1.7, lz, 'metal');
    B.box(new THREE.BoxGeometry(0.34, 0.14, 0.34), lx, 0.07, lz, 'metal');
    B.box(new THREE.BoxGeometry(0.56, 0.08, 0.1), lx - 0.22, 3.36, lz, 'metal');
    this.lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.32), M.lampHead);
    this.lampHead.position.set(lx - 0.44, 3.16, lz);
    root.add(this.lampHead);
    this.lampSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: 0xffc070, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.lampSprite.scale.set(3, 3, 1);
    this.lampSprite.position.copy(this.lampHead.position);
    root.add(this.lampSprite);
    col(lx - 0.2, lx + 0.2, lz - 0.2, lz + 0.2, 3.4, 'lamp');
    this.logCollider = col(-2.2, 0.75, lz - 0.45, lz + 0.45, 0.8, 'log');
    // the far wall and its door
    this._hedge(B, -15, -1.3, CLEAR_END, 5);
    this._hedge(B, 1.3, 15, CLEAR_END, 5);
    col(-15, -1.3, CLEAR_END - 0.5, CLEAR_END + 0.5, 6);
    col(1.3, 15, CLEAR_END - 0.5, CLEAR_END + 0.5, 6);
    this._frame(B, 0, CLEAR_END, 2.6, 0);
    this.mainDoor = this._door(0, CLEAR_END, 2.4);
    this.mainDoorCollider = col(-1.3, 1.3, CLEAR_END - 0.15, CLEAR_END + 0.15, 4, 'door');

    /* --------------------------------- the rooms -------------------------------- */
    for (const side of [-1, 1]) {
      B.box(tiledBox(1, 4.5, ROOM0 - LEDGE, 1), side * (HALF + 0.5), 2.25, (ROOM0 + LEDGE) / 2, 'hedge');
      col(side < 0 ? -HALF - 1 : HALF, side < 0 ? -HALF : HALF + 1, ROOM0, WHITE_DOOR - 8, 6);
    }
    for (let i = 0; i < ROOMS; i++) {
      const zEnd = ROOM0 - (i + 1) * ROOM_LEN;
      const sign = i < ROOMS - 1 ? i + 1 : null;     // the number of the room it leads into
      if (i === 3) {
        // two doors: one opens, the other is locked
        this._hedge(B, -HALF, -3.5, zEnd, 4.5);
        this._hedge(B, -1.7, 1.7, zEnd, 4.5);
        this._hedge(B, 3.5, HALF, zEnd, 4.5);
        col(-HALF, -3.5, zEnd - 0.5, zEnd + 0.5, 6);
        col(-1.7, 1.7, zEnd - 0.5, zEnd + 0.5, 6);
        col(3.5, HALF, zEnd - 0.5, zEnd + 0.5, 6);
        for (const x of [-2.6, 2.6]) this._frame(B, x, zEnd, 1.8, sign);
        this.twinDoors = { z: zEnd, left: this._door(-2.6, zEnd, 1.6), right: this._door(2.6, zEnd, 1.6) };
        this.twinCollider = col(0, 0, zEnd - 0.15, zEnd + 0.15, 4, 'door');
        // a lantern hangs over the one that opens
        this.lantern = new THREE.Group();
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: 0xffb060, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
        glow.scale.set(2.4, 2.4, 1);
        this.lantern.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.24), M.lantern), glow);
        root.add(this.lantern);
      } else {
        this._hedge(B, -HALF, -1.3, zEnd, 4.5);
        this._hedge(B, 1.3, HALF, zEnd, 4.5);
        col(-HALF, -1.3, zEnd - 0.5, zEnd + 0.5, 6);
        col(1.3, HALF, zEnd - 0.5, zEnd + 0.5, 6);
        this._frame(B, 0, zEnd, 2.6, sign);
      }
    }
    this._buildObstacles(B, col);

    /* ---------------------------- the bridge and the chasm ---------------------- */
    const pit = new THREE.Mesh(tiledBox(70, 40, PIT0 - PIT1, 2), M.pit);
    pit.position.set(0, -20, (PIT0 + PIT1) / 2);
    root.add(pit);
    const rr = seeded(77);
    for (const [ez, dir] of [[PIT0, -1], [PIT1, 1]]) {
      for (let x = -34.5; x < 35; x += 1.1) {
        if (Math.abs(x) < 1.5) continue;
        const h = 0.25 + rr() * 0.5, w = 0.9 + rr() * 0.5;
        B.box(tiledBox(w, h + 1.2, 0.9 + rr() * 0.6, 1), x, h / 2 - 0.6, ez + dir * (0.1 + rr() * 0.35), 'rock', rr() * 0.4);
      }
    }
    // the near half of the bridge is loose planks: they fall in after the monster
    this.nearPlanks = [];
    for (let z = PIT0 + 2; z > PIT0 - 3.2; z -= 0.42) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.36), M.wood);
      m.position.set(rand(-0.05, 0.05), 0.05, z);
      m.rotation.y = rand(-0.04, 0.04);
      if (z < PIT0 - 2.4) m.rotation.z = rand(-0.25, 0.25);
      root.add(m);
      this.nearPlanks.push({ m, y: 0.05, z, rz: m.rotation.z });
    }
    for (let z = PIT1 + 3.2; z > PIT1 - 2; z -= 0.42) B.box(new THREE.BoxGeometry(2.4, 0.1, 0.36), rand(-0.05, 0.05), 0.05, z, 'wood', rand(-0.04, 0.04));
    for (const x of [-1.25, 1.25]) {
      for (const [z0, z1] of [[PIT0 + 2, PIT0 - 3], [PIT1 + 3, PIT1 - 2]]) {
        B.box(new THREE.BoxGeometry(0.1, 0.1, z0 - z1), x, 0.9, (z0 + z1) / 2, 'wood');
        for (const z of [z0, z1]) B.box(new THREE.BoxGeometry(0.14, 1, 0.14), x, 0.5, z, 'wood');
      }
    }
    // nobody walks off the edges
    col(-HALF, HALF, PIT0 - 0.4, PIT0, 4);
    col(-HALF, -1.35, PIT1 + 3.6, PIT1, 4);
    col(1.35, HALF, PIT1 + 3.6, PIT1, 4);
    col(-1.35, 1.35, PIT1 + 3.6, PIT1 + 3.2, 4);
    col(-HALF, HALF, WHITE_DOOR - 6, WHITE_DOOR - 7, 6);
    this._hedge(B, -HALF - 1, HALF + 1, WHITE_DOOR - 6.5, 4.5);
    strip(0, LEDGE, 0, PIT0 + 2);
    strip(0, PIT1 - 1.5, 0, WHITE_DOOR + 1);

    /* -------------------------------- the white door ---------------------------- */
    this.whiteDoor = new THREE.Group();
    this.whiteDoor.position.set(0, 1.5, WHITE_DOOR);
    const glowMat = (color, opacity) => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    this.wdMain = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.9), glowMat(0xffffff, 1));
    this.wdRed = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.9), glowMat(0xff2040, 0.5));
    this.wdCyan = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.9), glowMat(0x20f0ff, 0.5));
    this.wdSlices = [];
    for (let i = 0; i < 6; i++) {
      const sl = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.18), glowMat(0xffffff, 0.9));
      sl.position.y = -1.3 + i * 0.5;
      this.wdSlices.push(sl);
      this.whiteDoor.add(sl);
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: 0xffffff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    halo.scale.set(5, 6, 1);
    this.whiteDoor.add(this.wdMain, this.wdRed, this.wdCyan, halo);
    root.add(this.whiteDoor);

    B.build(this.mat, root);
  }

  /** A wall of hedge across the way at z, from x0 to x1. */
  _hedge(B, x0, x1, z, h) {
    B.box(tiledBox(x1 - x0, h, 1, 1), (x0 + x1) / 2, h / 2, z, 'hedge');
  }

  /** A wooden doorway frame, with a room number (0-7) over it when given. */
  _frame(B, x, z, w, room = null) {
    for (const sx of [-1, 1]) B.box(tiledBox(0.24, 3.9, 1.1, 0.5), x + sx * (w / 2 + 0.12), 1.95, z, 'wood');
    B.box(tiledBox(w + 0.5, 0.3, 1.1, 0.5), x, 4.0, z, 'wood');
    if (room != null) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.42), new THREE.MeshLambertMaterial({ map: this.signTex[room] }));
      sign.position.set(x, 4.45, z + 0.56);
      this.root.add(sign);
    }
  }

  /** A door hung on its left side; turning it by +angle swings it away, into the next room. */
  _door(x, z, w) {
    const pivot = new THREE.Group();
    pivot.position.set(x - w / 2, 0, z);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(w, 3.7, 0.12), this.mat.door);
    panel.position.set(w / 2, 1.85, 0);
    pivot.add(panel);
    this.root.add(pivot);
    return pivot;
  }

  /* ------------------------------ the chase rooms ------------------------------ */

  _buildObstacles(B, col) {
    const M = this.mat, root = this.root;
    const zOf = (i, f) => ROOM0 - i * ROOM_LEN - f * ROOM_LEN;   // room i, a fraction f of the way through
    const log = (z, x0, x1, top = 0.55) => {
      B.box(tiledBox(x1 - x0, top, 0.6, 0.5, 1), (x0 + x1) / 2, top / 2, z, ['rings', 'rings', 'aspenEye', null, 'aspenEye', 'aspenEye']);
      col(x0, x1, z - 0.3, z + 0.3, top, 'log');
    };
    // room 1: fallen logs to jump
    log(zOf(0, 0.33), -HALF, HALF);
    log(zOf(0, 0.71), -HALF, HALF);
    // room 2: weave between rows of trunks
    const trunks = (z, x0, x1) => {
      for (let x = x0 + 0.45; x < x1; x += 0.9) B.box(tiledBox(0.8, 5, 0.8, 0.5, 1), x, 2.5, z, 'bark');
      col(x0, x1, z - 0.4, z + 0.4, 5, 'wall');
    };
    trunks(zOf(1, 0.25), -HALF, 0.9);
    trunks(zOf(1, 0.54), -0.9, HALF);
    trunks(zOf(1, 0.83), -HALF, 0.9);
    // room 3: deep mud slows you right down; a dry strip runs along the right
    this.mud = { x0: -HALF, x1: 2.3, z0: zOf(2, 0.15), z1: zOf(2, 0.85) };
    const mud = new THREE.Mesh(new THREE.PlaneGeometry(this.mud.x1 - this.mud.x0, this.mud.z0 - this.mud.z1), M.mud);
    const muv = mud.geometry.attributes.uv;
    for (let i = 0; i < muv.count; i++) muv.setXY(i, muv.getX(i) * (this.mud.x1 - this.mud.x0), muv.getY(i) * (this.mud.z0 - this.mud.z1));
    mud.rotation.x = -Math.PI / 2;
    mud.position.set((this.mud.x0 + this.mud.x1) / 2, 0.025, (this.mud.z0 + this.mud.z1) / 2);
    root.add(mud);
    // room 4: the two doors at its end (built with the walls)
    // room 5: thorn patches, with a winding way between them
    this.thorns = [
      { x0: -HALF, x1: 0.7, z0: zOf(4, 0.1), z1: zOf(4, 0.33) },
      { x0: -0.7, x1: HALF, z0: zOf(4, 0.45), z1: zOf(4, 0.68) },
      { x0: -HALF, x1: 0.7, z0: zOf(4, 0.8), z1: zOf(4, 0.95) },
    ];
    const rnd = seeded(55);
    for (const t of this.thorns) {
      for (let x = t.x0 + 0.3; x < t.x1; x += 0.6) {
        for (let z = t.z0 - 0.3; z > t.z1; z -= 0.6) B.box(new THREE.BoxGeometry(0.5, 0.35 + rnd() * 0.3, 0.5), x, 0.25, z, 'thorns', rnd());
      }
    }
    // room 6: trees fall across the way as you come
    this.fallers = [];
    const faller = (z, side, len, trigger) => {
      const px = side * (HALF - 0.3);
      const pivot = new THREE.Group();
      pivot.position.set(px, 0, z);
      const trunk = new THREE.Mesh(tiledBox(0.5, len, 0.5, 0.5, 1), M.aspenEye);
      trunk.position.y = len / 2;
      const crown = new THREE.Mesh(tiledBox(1.8, 1.4, 1.8, 1), M.leaves);
      crown.position.y = len + 0.5;
      pivot.add(trunk, crown);
      root.add(pivot);
      const x0 = side < 0 ? -HALF : Math.max(-HALF, px - len - 0.3), x1 = side < 0 ? Math.min(HALF, px + len + 0.3) : HALF;
      this.fallers.push({ pivot, side, z, x0, x1, trigger, t: -1, collider: null });
    };
    // each starts to fall about 6 m before you reach it, so it is down just before you get there
    faller(zOf(5, 0.25), -1, 7.2, zOf(5, 0.0));
    faller(zOf(5, 0.55), 1, 7.2, zOf(5, 0.3));
    faller(zOf(5, 0.83), -1, 9.4, zOf(5, 0.58));
    // room 7: logs roll across the way, out of one wall and into the other
    this.rollers = [0.25, 0.5, 0.75].map((f, k) => {
      const m = new THREE.Mesh(tiledBox(0.7, 0.7, 2.2, 0.5, 1), [M.aspenEye, M.aspenEye, M.aspenEye, M.aspenEye, M.rings, M.rings]);
      root.add(m);
      const z = zOf(6, f);
      return { m, z, dir: k % 2 ? -1 : 1, phase: k * 1.1, hitT: 0, collider: col(0, 0, z - 1.1, z + 1.1, 0.7, 'roller') };
    });
    // room 8: a barricade of crates, then one last log
    for (let x = -HALF + 0.45; x < HALF; x += 0.9) B.box(new THREE.BoxGeometry(0.85, 0.6, 0.85), x, 0.3, zOf(7, 0.45), 'wood', rnd() * 0.2 - 0.1);
    col(-HALF, HALF, zOf(7, 0.45) - 0.45, zOf(7, 0.45) + 0.45, 0.6, 'crate');
    log(zOf(7, 0.78), -HALF, HALF, 0.5);
  }

  /** Puts the clearing, the rooms and the monster back as they were. */
  _resetLevel() {
    this.mainDoor.rotation.y = 0;
    for (const c of [this.mainDoorCollider, this.logCollider]) if (!this.levelColliders.includes(c)) this.levelColliders.push(c);
    for (const f of this.fallers) {
      f.t = -1;
      f.pivot.rotation.z = 0;
      if (f.collider) { this.levelColliders.splice(this.levelColliders.indexOf(f.collider), 1); f.collider = null; }
    }
    for (const r of this.rollers) { r.hitT = 0; r.m.position.set(0, -5, r.z); Object.assign(r.collider, { minX: 0, maxX: 0 }); }
    for (const p of this.nearPlanks) { p.m.visible = true; p.m.position.y = p.y; p.m.rotation.z = p.rz; }
    // which of the two doors is the locked one changes every time
    this.fakeSide = Math.random() < 0.5 ? -1 : 1;
    this.realDoorX = -this.fakeSide * 2.6;
    const td = this.twinDoors;
    td.left.rotation.y = this.fakeSide < 0 ? 0 : 1.45;
    td.right.rotation.y = this.fakeSide > 0 ? 0 : 1.45;
    Object.assign(this.twinCollider, { minX: this.fakeSide * 2.6 - 0.9, maxX: this.fakeSide * 2.6 + 0.9 });
    this.lantern.position.set(this.realDoorX, 3.55, td.z + 0.72);
    this.room = 0;
    this.thornT = 0;
    this.rising = false;
    this.crashed = this.roared = this.turned = false;
    this.landed = this.fell = this.collapsed = false;
    this._poseMonster('log');
    this.monster.root.position.set(ISLAND.x + 0.3, 0, ISLAND.z);
  }

  /* ================================ the monster ================================ */

  _buildMonster() {
    const M = this.mat;
    const root = new THREE.Group(), hip = new THREE.Group(), body = new THREE.Group();
    root.add(hip);
    hip.add(body);
    const logMats = [M.aspenEye, M.aspenEye, M.rings, M.rings, M.aspenEye, M.aspenEye];
    const log = new THREE.Mesh(tiledBox(0.8, LOG_H, 0.8, 0.8, 1.6), logMats);
    log.position.y = LOG_H / 2;
    body.add(log);
    // its own two eyes: black marks that light up from inside when it wakes
    const eyeY = LOG_H - 0.45;
    const eyes = [];
    for (const sx of [-1, 1]) {
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.02), M.black);
      mark.position.set(sx * 0.19, eyeY, 0.405);
      const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), M.eyeLight);
      pupil.position.set(sx * 0.19, eyeY, 0.42);
      body.add(mark, pupil);
      eyes.push(pupil);
    }
    // the vines that wrap it, grown in one after another
    const vines = [];
    const vine = (parent, w, h, d, x, y, z, rz = 0, dark = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), dark ? M.vineDark : M.vine);
      m.position.set(x, y, z);
      m.rotation.z = rz;
      parent.add(m);
      return m;
    };
    for (let k = 0; k < 6; k++) {
      const y = 0.25 + k * (LOG_H - 0.5) / 5, tilt = (k % 2 ? 1 : -1) * 0.18;
      for (const [x, z, w, d] of [[0, 0.42, 0.86, 0.06], [0, -0.42, 0.86, 0.06], [0.42, 0, 0.06, 0.86], [-0.42, 0, 0.06, 0.86]]) {
        vines.push(vine(body, w, 0.09, d, x, y, z, w > 0.5 ? tilt : 0, k % 3 === 0));
      }
      if (k === 1 || k === 3) {
        vines.push(vine(body, 0.07, LOG_H * 0.8, 0.07, 0.43, LOG_H * 0.5, (k - 2) * 0.2, 0.1, true));
        vines.push(vine(body, 0.07, LOG_H * 0.7, 0.07, -0.43, LOG_H * 0.45, (2 - k) * 0.25, -0.12));
      }
    }
    // arms: a vine on the left; on the right a small log held on by vines
    const chain = (parent, n, w, len, dark) => {
      const segs = [];
      let p = parent;
      for (let i = 0; i < n; i++) {
        const g = new THREE.Group();
        g.position.y = i === 0 ? 0 : -len;
        vine(g, w, len, w, 0, -len / 2, 0, 0, dark && i % 2 === 1);
        p.add(g);
        segs.push(g);
        p = g;
      }
      return segs;
    };
    const armY = LOG_H - 0.5;
    const armL = new THREE.Group(); armL.position.set(-0.48, armY, 0); body.add(armL);
    const armLSegs = chain(armL, 3, 0.16, 0.5, false);
    const armR = new THREE.Group(); armR.position.set(0.48, armY, 0); body.add(armR);
    const armRSegs = chain(armR, 1, 0.12, 0.35, true);
    const club = new THREE.Group(); club.position.y = -0.35; armRSegs[0].add(club);
    const small = new THREE.Mesh(tiledBox(0.34, 0.95, 0.34, 0.34, 0.68), logMats);
    small.position.y = -0.5;
    club.add(small);
    for (const y of [-0.18, -0.62]) vine(club, 0.38, 0.07, 0.38, 0, y, 0, 0, true);
    // legs: two thick vines
    const legs = [-0.2, 0.2].map((x) => {
      const g = new THREE.Group(); g.position.set(x, 0, 0); hip.add(g);
      chain(g, 3, 0.2, LEG, false);
      return g;
    });
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: 0xcfe0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(0.9, 0.5, 1);
    glow.position.set(0, eyeY, 0.5);
    body.add(glow);
    this.root.add(root);
    this.monster = { root, hip, body, eyes, vines, armL, armR, armLSegs, club, legs, glow, phase: 0, z: 0, x: 0 };
  }

  /** 'log' lying on the ground, or 'rise': how far it has stood up (k) and how far the vines have grown (v), 0..1. */
  _poseMonster(pose, k = 0, v = 0) {
    const m = this.monster;
    if (pose === 'log') {
      k = 0; v = 0;
      m.root.rotation.set(0, 0, 0);
      for (const g of [...m.legs, m.armL, m.armR, ...m.armLSegs]) g.rotation.set(0, 0, 0);
      m.armL.rotation.z = -0.32;
      m.armR.rotation.z = 0.32;
    }
    const e = ease(clamp(k, 0, 1));
    m.body.rotation.set(0, 0, (Math.PI / 2) * (1 - e));
    m.hip.position.y = lerp(0.4, HIP_Y, e);
    for (const l of m.legs) { l.scale.y = Math.max(0.001, e); l.visible = e > 0.01; }
    for (const a of [m.armL, m.armR]) { a.scale.setScalar(Math.max(0.001, e)); a.visible = e > 0.01; }
    m.vines.forEach((vn, i) => {
      const s = clamp(v * m.vines.length - i, 0, 1);
      vn.scale.setScalar(Math.max(0.001, s));
      vn.visible = s > 0.01;
    });
    for (const p of m.eyes) p.visible = false;
    m.glow.material.opacity = 0;
  }

  /* ================================ getting there ================================ */

  _enterWorld() {
    if (this.inWorld) return;
    const m = this.map, fog = this.scene.fog;
    this.saved = {
      fog: fog.color.getHex(), near: fog.near, far: fog.far, bg: this.scene.background.getHex(),
      hemi: m.hemi.intensity, moon: m.moon.intensity,
    };
    m.root.visible = false;
    m.sky.visible = false;
    this.root.visible = true;
    fog.color.setHex(FOG);
    fog.near = 5;
    fog.far = 50;
    this.scene.background.setHex(FOG);
    this.effects.setFog(fog);
    m.hemi.intensity = HEMI;
    m.moon.intensity = MOON;
    this.lampLight.visible = true;
    this.lampLight.intensity = 8;
    this.player.map = this.weapons.map = this.gadgets.map = this.level;
    this.rain.visible = true;
    this.sound.ambientStop();
    this.sound.rainStart();
    this.thunderT = 3;
    this.flashT = 0;
    this.inWorld = true;
  }

  _leaveWorld() {
    if (!this.inWorld) return;
    const m = this.map, fog = this.scene.fog, s = this.saved;
    m.root.visible = true;
    m.sky.visible = true;
    this.root.visible = false;
    fog.color.setHex(s.fog);
    fog.near = s.near;
    fog.far = s.far;
    this.scene.background.setHex(s.bg);
    this.effects.setFog(fog);
    m.hemi.intensity = s.hemi;
    m.moon.intensity = s.moon;
    this.lampLight.visible = false;
    this.player.map = this.weapons.map = this.gadgets.map = this.map;
    this.rain.visible = false;
    this.sound.rainStop();
    this.music.stop();
    this.inWorld = false;
  }

  /** Through the open gate: a fade to black, then the trail. */
  _toTrail() {
    this.state = 'warping';
    this.locked = true;
    this.hud.fade(1, 0.6);
    this.after(0.7, () => {
      this._enterWorld();
      this.zombies.clear();
      this.effects.clear();
      const p = this.player;
      p.pos.set(0, 0, W(-1));
      p.vel.set(0, 0, 0);
      p.push.set(0, 0, 0);
      p.yaw = 0;
      p.pitch = 0;
      this.state = 'trail';
      this.locked = false;
      this.hud.fade(0, 1.6);
    });
  }

  /* ================================== the frame ================================== */

  update(dt) {
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const tm = this.timers[i];
      tm.t -= dt;
      if (tm.t <= 0) { this.timers.splice(i, 1); tm.fn(); }
    }
    const p = this.player;
    if (p.dead && this.music.on) this.music.stop(1.2);
    // the codepad shakes when it is hit, and fizzles once it is broken
    if (this.codeMesh.visible) this.codeGlow.material.opacity = 0.4 + 0.25 * Math.sin(performance.now() / 260);
    if (this.padShake > 0) {
      this.padShake -= dt;
      this.codeMesh.position.x = PAD_X + (this.padShake > 0 ? rand(-0.015, 0.015) : 0);
    }
    if (this.brokenPad.visible && !this.inWorld && Math.random() < dt * 1.5) {
      const bp = this.brokenPad.position;
      this.effects.sparks({ x: bp.x + rand(-0.15, 0.15), y: bp.y + rand(-0.2, 0.2), z: bp.z + 0.05 }, { x: 0, y: 0.3, z: 1 });
    }
    // the gate rolls up
    if (this.state === 'opening' && this.gateT != null) {
      this.gateT += dt;
      const k = clamp(this.gateT / 3.2, 0, 1);
      this._setGate(ease(k));
      this.effects.shakeAmt = Math.max(this.effects.shakeAmt, 0.08);
      if (k >= 1) { this.state = 'open'; this.gateT = null; this._gateColliders(true); }
    }
    if (this.state === 'open' && !p.dead && p.pos.z < this.map.gate.z - 1.2 && Math.abs(p.pos.x) < 5.6) this._toTrail();
    if (!this.inWorld) return;

    this._weather(dt);
    const lz = p.pos.z - OZ;   // where the player is, in local z
    // the lamp in the circle flickers, and goes wild while the log wakes
    const fl = this.rising ? (Math.random() < 0.35 ? 0.15 : 1) : 0.92 + Math.sin(performance.now() / 70) * 0.05 + (Math.random() < 0.015 ? -0.6 : 0);
    this.lampLight.intensity = 8 * fl;
    this.lampSprite.material.opacity = 0.7 * fl;
    this.lampHead.material.color.setHex(fl > 0.5 ? 0xffd890 : 0x5a4a30);

    if (this.state === 'trail' && !p.dead && lz < CLEAR_END + 3.5 && Math.abs(p.pos.x) < 3) this._startRise();
    if (this.state === 'rise') this._rise(dt);
    if (this.state === 'chase') this._chase(dt, lz);
    if (this.state === 'bridge') this._bridge(dt);
    this._whiteDoorFx(dt, lz);
    if (this.state === 'after' && !p.dead && lz < WHITE_DOOR + 0.4 && Math.abs(p.pos.x) < 0.9) this._finish();
  }

  /** While the game-over screen shows over the secret: just the weather. */
  ambient(dt) { if (this.inWorld) this._weather(dt); }

  _weather(dt) {
    // rain falls round the camera
    const c = this.camera.position, pos = this.rainPos, N = this.rainN, a = this.rain.geometry.attributes.position.array;
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      pos[j + 1] -= dt * 21;
      if (pos[j + 1] < -2) { pos[j + 1] += 16; pos[j] = rand(-12, 12); pos[j + 2] = rand(-12, 12); }
      const x = c.x + pos[j], y = c.y + pos[j + 1], z = c.z + pos[j + 2], k = i * 6;
      a[k] = x; a[k + 1] = y; a[k + 2] = z;
      a[k + 3] = x + 0.06; a[k + 4] = y + 0.55; a[k + 5] = z + 0.02;
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
    // lightning, then thunder
    this.thunderT -= dt;
    if (this.thunderT <= 0) this._lightning(rand(0.3, 1.4));
    if (this.flashT > 0) {
      this.flashT -= dt;
      const t = this.flashT;
      const k = t <= 0 ? 0 : t > 0.25 ? 1 : t > 0.18 ? 0.2 : t > 0.1 ? 0.9 : t * 4;
      const fog = this.scene.fog;
      this.map.hemi.intensity = HEMI + 2.6 * k;
      this._bg.setHex(FOG).lerp(this._flashCol, k * 0.8);
      this.scene.background.copy(this._bg);
      fog.color.copy(this._bg);
      this.effects.setFog(fog);
    }
  }

  _lightning(delay = 0.6, big = 1) {
    this.flashT = 0.32;
    this.thunderT = rand(6, 13);
    this.sound.thunder(delay, big);
  }

  _buildRain() {
    const N = this.rainN = 1100;
    this.rainPos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) this.rainPos.set([rand(-12, 12), rand(-2, 14), rand(-12, 12)], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fb4d8, transparent: true, opacity: 0.4 }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);
  }

  /* ========================== the log wakes (cutscene) ========================== */

  _startRise() {
    this.state = 'rise';
    this.rising = true;
    this.riseT = 0;
    this.locked = true;
    this.weapons.hidden = true;
    this.hud.letterbox(true);
    this.music.start();
    const p = this.player;
    p.vel.set(0, 0, 0);
    this.startYaw = p.yaw;
    this.startPitch = p.pitch;
  }

  /** Turns the player's view toward a point, k of the way from where it started. */
  _lookAt(x, y, z, k) {
    const p = this.player;
    const dx = x - p.pos.x, dz = z - p.pos.z, dy = y - (p.pos.y + 1.62);
    let yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    while (yaw - this.startYaw > Math.PI) yaw -= Math.PI * 2;
    while (yaw - this.startYaw < -Math.PI) yaw += Math.PI * 2;
    const e = ease(clamp(k, 0, 1));
    p.yaw = lerp(this.startYaw, yaw, e);
    p.pitch = lerp(this.startPitch, pitch, e);
  }

  _rise(dt) {
    this.riseT += dt;
    const t = this.riseT, m = this.monster, mx = m.root.position.x, mz = W(ISLAND.z);
    const at = { x: mx, z: mz };
    // turn round to look at the log as it wakes and stands up
    const k = clamp((t - 3.6) / 1.8, 0, 1);
    if (t < 6.4) this._lookAt(lerp(mx - 1.1, mx, k), lerp(0.5, HIP_Y + LOG_H - 0.6, k), mz, t / 1.2);
    // and the view closes in on it
    this.weapons.zoomFov = t > 0.6 && t < 6.4 ? 24 : null;
    // vines grow over it, creaking
    const v = clamp((t - 1.2) / 2.4, 0, 1);
    if (t > 1.2 && t < 3.6 && Math.random() < dt * 6) this.sound.creak(at);
    // it stands up, turning to face you
    this._poseMonster('rise', k, v);
    m.root.rotation.y = lerp(0, Math.PI, ease(k));
    if (t > 3.6 && !this.crashed) { this.crashed = true; this.sound.woodCrash(at); }
    // it wakes: the eyes light up, a roar, lightning
    if (t > 5.4) {
      for (const e of m.eyes) e.visible = true;
      m.glow.material.opacity = 0.75;
      if (!this.roared) { this.roared = true; this.sound.roar(at); this._lightning(0.1, 1.3); this.effects.shake(0.5); }
    }
    // then back to the door, which swings open
    if (t > 6.4) {
      if (!this.turned) { this.turned = true; this.startYaw = this.player.yaw; this.startPitch = this.player.pitch; this.sound.doorCreak({ x: 0, z: W(CLEAR_END) }); }
      this._lookAt(0, 1.6, W(CLEAR_END - 10), (t - 6.4) / 0.7);
      this.mainDoor.rotation.y = ease(clamp((t - 6.4) / 0.8, 0, 1)) * 1.6;
    }
    if (t > 7.3) {
      for (const c of [this.mainDoorCollider, this.logCollider]) {
        const i = this.levelColliders.indexOf(c);
        if (i >= 0) this.levelColliders.splice(i, 1);
      }
      this.rising = false;
      this.locked = false;
      this.weapons.hidden = false;
      this.weapons.zoomFov = null;
      this.hud.letterbox(false);
      this.hud.banner('RUN!', ' ', 1.6, '#ff5040', '#b8281e', true);
      this.room = 0;
      m.root.rotation.y = Math.PI;
      m.z = ISLAND.z;
      m.x = mx;
      this.chaseT = 0;
      this.caughtT = 0;
      this.state = 'chase';
    }
  }

  /* ================================== the chase ================================== */

  _chase(dt, lz) {
    const p = this.player, m = this.monster;
    this.chaseT += dt;
    const room = clamp(Math.floor((ROOM0 - lz) / ROOM_LEN) + 1, 1, ROOMS);
    if (room !== this.room) { this.room = room; this.hud.secretMode(room); }
    // it keeps up with you: when you run clean it hangs 6-14 m back, faster if you get away;
    // every mistake (a trunk, the mud, the wrong door) brings it closer
    const run = RUN * (this.weapons.def ? this.weapons.def.speed : 1);
    const gap = m.z - lz;
    const speed = this.chaseT < 1.4 ? 2.5 : run * (gap > 14 ? 1.2 : gap > 6 ? 0.97 : 0.9);
    m.z -= speed * dt;
    // it heads for the doorway when one is close, otherwise straight for you
    const nextWall = ROOM0 - Math.max(0, Math.ceil((ROOM0 - m.z) / ROOM_LEN)) * ROOM_LEN;
    const nearWall = m.z < ROOM0 + 2 && Math.abs(m.z - nextWall) < 3;
    const doorX = Math.abs(nextWall - this.twinDoors.z) < 0.5 ? this.realDoorX : 0;
    const tx = nearWall ? doorX : clamp(p.pos.x, -3.4, 3.4);
    m.x += (tx - m.x) * Math.min(1, dt * 3);
    m.root.position.set(m.x, 0, m.z);
    this._runPose(dt, speed);
    // caught
    this.caughtT = Math.max(0, this.caughtT - dt);
    if (!p.dead && this.caughtT <= 0 && Math.hypot(m.x - p.pos.x, W(m.z) - p.pos.z) < 1.3) {
      this.caughtT = 1;
      this.sound.roar({ x: m.x, z: W(m.z) }, 0.8);
      this.effects.shake(0.6);
      p.damage(9999, { x: m.x, z: W(m.z) });
    }
    this._obstacles(dt, lz);
    // out of the last room: the bridge
    if (!p.dead && lz < LEDGE - 4) this._startBridge(lz);
  }

  _runPose(dt, speed) {
    const m = this.monster;
    m.phase += dt * speed * 1.6;
    const s = Math.sin(m.phase);
    m.legs[0].rotation.x = s * 0.7;
    m.legs[1].rotation.x = -s * 0.7;
    m.armL.rotation.x = -s * 0.9;
    m.armR.rotation.x = s * 0.9;
    m.armLSegs[1].rotation.x = 0.4 + s * 0.3;
    m.hip.position.y = HIP_Y + Math.abs(Math.cos(m.phase)) * 0.1;
    m.body.rotation.x = 0.22;
    m.glow.material.opacity = 0.55 + Math.random() * 0.2;
  }

  _obstacles(dt, lz) {
    const p = this.player, px = p.pos.x;
    const inside = (r) => px > r.x0 && px < r.x1 && lz < r.z0 && lz > r.z1;
    // mud and thorns slow you down; thorns hurt
    if (inside(this.mud)) p.slowT = Math.max(p.slowT, 0.25);
    this.thornT = Math.max(0, this.thornT - dt);
    for (const t of this.thorns) {
      if (!inside(t)) continue;
      p.slowT = Math.max(p.slowT, 0.3);
      if (this.thornT <= 0 && p.pos.y < 0.4) { this.thornT = 0.45; p.damage(6, { x: px, z: p.pos.z - 1 }); }
    }
    // the locked one of the two doors only rattles
    const td = this.twinDoors;
    const fake = this.fakeSide < 0 ? td.left : td.right;
    if (Math.abs(lz - td.z) < 1.4 && Math.abs(px - this.fakeSide * 2.6) < 1.1) {
      this.sound.rattle({ x: px, z: p.pos.z });
      fake.rotation.y = Math.sin(performance.now() / 30) * 0.03;
    } else fake.rotation.y = 0;
    // falling trees
    for (const f of this.fallers) {
      if (f.t < 0 && lz < f.trigger) { f.t = 0; this.sound.creak({ x: f.side * HALF, z: W(f.z) }); }
      if (f.t < 0 || f.collider) continue;
      f.t += dt;
      const k = clamp(f.t / 0.75, 0, 1);
      f.pivot.rotation.z = f.side * (Math.PI / 2) * k * k;
      if (k >= 1) {
        f.collider = { minX: f.x0, maxX: f.x1, minZ: W(f.z) - 0.3, maxZ: W(f.z) + 0.3, top: 0.55, kind: 'log' };
        this.levelColliders.push(f.collider);
        this.sound.woodCrash({ x: (f.x0 + f.x1) / 2, z: W(f.z) });
        this.effects.shake(0.25);
        if (px > f.x0 && px < f.x1 && Math.abs(p.pos.z - W(f.z)) < 0.8) {
          p.damage(15, { x: px, z: W(f.z) + 1 });
          p.knock(px, W(f.z) - 1, 5);
        }
      }
    }
    // rolling logs
    for (const r of this.rollers) {
      const k = clamp(((this.chaseT + r.phase) % 3.2) / 2.2, 0, 1);
      const x = r.dir * lerp(-HALF - 1.6, HALF + 1.6, k);
      r.m.position.set(x, 0.35, r.z);
      r.m.rotation.z = -r.dir * k * 14;
      Object.assign(r.collider, { minX: x - 0.35, maxX: x + 0.35 });
      r.hitT = Math.max(0, r.hitT - dt);
      if (r.hitT <= 0 && Math.abs(px - x) < 0.75 && Math.abs(lz - r.z) < 1.4 && p.pos.y < 0.6) {
        r.hitT = 0.8;
        p.knock(x, p.pos.z, 7);
        p.slowT = Math.max(p.slowT, 0.6);
        p.damage(5, { x, z: p.pos.z });
        this.sound.woodCrash({ x, z: p.pos.z });
      }
    }
  }

  /* ========================== the broken bridge (cutscene) ========================== */

  _startBridge(lz) {
    this.state = 'bridge';
    this.bridgeT = 0;
    this.locked = true;
    this.weapons.hidden = true;
    this.hud.letterbox(true);
    this.hud.secretMode('quiet');
    const p = this.player;
    this.bridgeFrom = { x: p.pos.x, z: lz };
    p.vel.set(0, 0, 0);
    p.push.set(0, 0, 0);
    this.monster.z = Math.max(this.monster.z, lz + 9);
    this.landed = this.fell = this.collapsed = false;
  }

  _bridge(dt) {
    this.bridgeT += dt;
    const t = this.bridgeT, p = this.player, m = this.monster;
    const edge = PIT0 - 2.6, land = PIT1 + 1.6;
    // the run up to the broken end, and the jump across
    if (t < 0.6) {
      const k = t / 0.6;
      p.pos.set(lerp(this.bridgeFrom.x, 0, k), 0, W(lerp(this.bridgeFrom.z, edge, k)));
      p.yaw = lerp(p.yaw, 0, Math.min(1, dt * 8));
      p.pitch = lerp(p.pitch, -0.05, Math.min(1, dt * 8));
    } else if (t < 1.35) {
      const k = (t - 0.6) / 0.75;
      p.pos.set(0, Math.sin(k * Math.PI) * 1.4, W(lerp(edge, land, k)));
      p.yaw = 0;
      p.pitch = 0.15 - k * 0.4;
    } else {
      p.pos.set(0, 0, W(land));
      if (!this.landed) {
        this.landed = true;
        p.landDip = 0.2;
        this.sound.land();
        this.effects.shake(0.3);
      }
    }
    // turn round to watch it come
    if (t > 1.5 && t < 2.2) {
      const k = ease((t - 1.5) / 0.7);
      p.yaw = lerp(0, Math.PI, k);
      p.pitch = lerp(-0.25, -0.05, k);
    }
    if (t < 3.2) {
      // it runs onto the bridge...
      m.z = lerp(m.z, edge + 0.3, Math.min(1, dt * 2.2));
      m.x = lerp(m.x, 0, Math.min(1, dt * 3));
      m.root.position.set(m.x, 0, m.z);
      this._runPose(dt, 6);
    } else {
      // ...leaps, falls short, and drops into the dark
      if (!this.fell) { this.fell = true; this.sound.fallRoar({ x: 0, z: W(edge) }); this.music.stop(0.6); }
      const k = t - 3.2;
      const z = lerp(edge + 0.3, edge - 2.4, Math.min(1, k / 0.7));
      const y = k < 0.45 ? Math.sin((k / 0.45) * Math.PI / 2) * 1.8 : 1.8 - (k - 0.45) * (k - 0.45) * 14;
      m.root.position.set(0, Math.max(-60, y), z);
      m.body.rotation.x = 0.22 + k * 1.4;
      m.legs[0].rotation.x = 1.2;
      m.legs[1].rotation.x = -0.6;
      if (t < 6) p.pitch = lerp(p.pitch, clamp(Math.atan2(y + 2 - 1.62, Math.abs(W(z) - p.pos.z)), -0.55, 0.3), Math.min(1, dt * 5));
      if (k > 1.2 && !this.collapsed) {
        this.collapsed = true;
        this._lightning(0.15, 1.2);
        this.sound.woodCrash({ x: 0, z: W(PIT0) });
      }
      if (this.collapsed) {
        for (const pl of this.nearPlanks) {
          if (pl.z > PIT0 + 0.2 || !pl.m.visible) continue;
          pl.m.position.y -= dt * 6 * (1 + Math.abs(pl.z - PIT0) * 0.3);
          pl.m.rotation.z += dt * 2;
          if (pl.m.position.y < -25) pl.m.visible = false;
        }
      }
    }
    // turn back the way you were going
    if (t > 6 && t < 6.8) {
      const k = ease((t - 6) / 0.8);
      p.yaw = lerp(Math.PI, Math.PI * 2, k);
      p.pitch = lerp(p.pitch, 0, Math.min(1, dt * 6));
    }
    if (t >= 6.8) {
      p.yaw = 0;
      p.pitch = 0;
      m.root.position.y = -60;
      this.locked = false;
      this.weapons.hidden = false;
      this.hud.letterbox(false);
      this.hud.banner('YOU ESCAPED', 'KEEP WALKING...', 3, '#e8f0ff', '#8aa0c8', true);
      this.state = 'after';
    }
  }

  /* ============================ the white door, and home ============================ */

  _whiteDoorFx(dt, lz) {
    if (Math.abs(lz - WHITE_DOOR) > 60) return;
    const t = performance.now() / 1000;
    const j = (a) => (Math.random() < 0.15 ? rand(-a, a) : 0);
    this.wdMain.material.opacity = 0.75 + Math.random() * 0.25;
    this.wdRed.position.x = -0.06 + j(0.12);
    this.wdCyan.position.x = 0.06 + j(0.12);
    for (const s of this.wdSlices) {
      s.position.x = Math.random() < 0.2 ? rand(-0.35, 0.35) : 0;
      s.visible = Math.random() < 0.7;
      s.scale.x = 0.6 + Math.random() * 0.6;
    }
    this.whiteDoor.position.x = Math.sin(t * 37) * 0.01 + j(0.05);
    if (this.state === 'after' && Math.abs(lz - WHITE_DOOR) < 9 && Math.random() < dt * 4) this.sound.glitch({ x: 0, z: W(WHITE_DOOR) });
  }

  _finish() {
    this.state = 'warping';
    this.locked = true;
    this.sound.warp();
    this.hud.fade(1, 0.35, '#ffffff');
    this.after(0.6, () => {
      this._leaveWorld();
      this.sound.ambientStart();
      this.done = true;
      // the gate shuts again behind you; the codepad stays broken for the rest of this game
      this._setGate(0);
      this.gateDark.visible = false;
      this._gateColliders(false);
      const p = this.player;
      p.pos.set(0, 0, 5);
      p.vel.set(0, 0, 0);
      p.push.set(0, 0, 0);
      p.yaw = 0;
      p.pitch = 0;
      p.health = p.maxHealth;
      p.armor = p.maxArmor;
      accounts.addCoins(1000);
      this.arena.coinsEarned += 1000;
      this.locked = false;
      this.state = 'idle';
      this.hud.secretMode(null);
      this.hud.wave(Math.max(1, this.arena.wave));
      this.hud.fade(0, 1.4, '#ffffff');
      this.hud.banner('SECRET FOUND!', '+1000 COINS', 3.5, '#ffffff', '#9fd8ff', true);
      this.sound.fanfare();
      // the waves pick up again
      this.arena.running = true;
      this.arena.queue = [];
      this.arena.breakT = 5;
      this._resetLevel();
    });
  }

  /* ================================== pausing ================================== */

  onPause() { if (this.music.on) { this.music.stop(0.2); this.musicPaused = true; } }

  onResume() {
    if (this.musicPaused && (this.state === 'rise' || this.state === 'chase')) this.music.start(32);
    this.musicPaused = false;
  }
}
